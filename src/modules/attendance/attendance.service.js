const dayjs = require('dayjs');
const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatAttendance } = require('../../utils/formatters');
const { resolveTargetEmployee } = require('../../utils/employeeLookup');
const { emitToRole } = require('../../sockets/notification.socket');

const parseTimeOnDate = (dateStr, timeOrIso) => {
  if (!timeOrIso) return null;
  if (timeOrIso.includes('T') || timeOrIso.includes('-')) {
    const parsed = new Date(timeOrIso);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const baseDate = dayjs(dateStr).format('YYYY-MM-DD');
  const combined = new Date(`${baseDate}T${timeOrIso.length === 5 ? `${timeOrIso}:00` : timeOrIso}`);
  if (Number.isNaN(combined.getTime())) {
    throw new AppError(`Invalid time value: ${timeOrIso}`, StatusCodes.BAD_REQUEST);
  }
  return combined;
};

const list = async (query, user) => {
  const where = { deletedAt: null };

  if (user.roleName === 'employee') {
    if (!user.employee?.id) return [];
    where.employeeId = user.employee.id;
  } else if (query.employeeId) {
    where.employeeId = query.employeeId;
  }

  if (query.status) where.status = query.status;
  if (query.date) {
    const start = dayjs(query.date).startOf('day').toDate();
    const end = dayjs(query.date).endOf('day').toDate();
    where.date = { gte: start, lte: end };
  }

  const rows = await prisma.attendance.findMany({
    where,
    include: { employee: { include: { department: true } } },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });

  return rows.map(formatAttendance);
};

const checkIn = async (payload, user) => {
  const emp = await resolveTargetEmployee({
    employeeId: payload.employeeId,
    employee: payload.employee,
    user,
    allowCrossEmployee: user.roleName !== 'employee',
  });

  const today = dayjs().startOf('day').toDate();
  const now = new Date();

  const existing = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId: emp.id, date: today } },
  });
  if (existing && existing.checkIn && !existing.checkOut) {
    throw new AppError('Employee is already checked in for today', StatusCodes.CONFLICT);
  }

  const attendance = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: emp.id, date: today } },
    update: {
      checkIn: existing?.checkIn || now,
      status: 'Working',
      source: payload.source || 'web',
      note: payload.note ?? existing?.note ?? null,
    },
    create: {
      employeeId: emp.id,
      date: today,
      checkIn: now,
      status: 'Working',
      source: payload.source || 'web',
      note: payload.note || null,
    },
    include: { employee: { include: { department: true } } },
  });

  const formatted = formatAttendance(attendance);
  emitToRole('hr', 'attendance:check-in', formatted);
  emitToRole('admin', 'attendance:check-in', formatted);
  return formatted;
};

const checkOut = async (payload, user) => {
  const emp = await resolveTargetEmployee({
    employeeId: payload.employeeId,
    employee: payload.employee,
    user,
    allowCrossEmployee: user.roleName !== 'employee',
  });

  const today = dayjs().startOf('day').toDate();
  const existing = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId: emp.id, date: today } },
  });

  if (!existing || !existing.checkIn) {
    throw new AppError('No active check-in found for today', StatusCodes.BAD_REQUEST);
  }

  const outTime = new Date();
  const workMinutes = Math.max(0, dayjs(outTime).diff(existing.checkIn, 'minute'));
  const hours = Number((workMinutes / 60).toFixed(2));
  const overtimeMinutes = Math.max(0, workMinutes - 480);

  const attendance = await prisma.attendance.update({
    where: { id: existing.id },
    data: {
      checkOut: outTime,
      workMinutes,
      overtimeMinutes,
      hours,
      status: 'Present',
    },
    include: { employee: { include: { department: true } } },
  });

  return formatAttendance(attendance);
};

const regularize = async (payload, actor) => {
  const parsedDate = dayjs(payload.date);
  if (!parsedDate.isValid()) {
    throw new AppError(`Invalid date: ${payload.date}`, StatusCodes.BAD_REQUEST);
  }

  const emp = await resolveTargetEmployee({
    employeeId: payload.employeeId,
    employee: payload.employee,
    user: actor,
    allowCrossEmployee: true,
  });

  const targetDate = parsedDate.startOf('day').toDate();
  const checkIn = parseTimeOnDate(payload.date, payload.checkIn);
  const checkOut = parseTimeOnDate(payload.date, payload.checkOut);

  if (checkOut < checkIn) {
    throw new AppError('Check-out time must be after check-in time', StatusCodes.BAD_REQUEST);
  }

  const workMinutes = Math.max(0, dayjs(checkOut).diff(checkIn, 'minute'));
  const hours = Number((workMinutes / 60).toFixed(2));

  const record = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: emp.id, date: targetDate } },
    update: {
      checkIn,
      checkOut,
      workMinutes,
      hours,
      overtimeMinutes: Math.max(0, workMinutes - 480),
      status: 'Regularized',
      source: 'regularization',
      note: payload.note || 'Regularized by manager/HR',
    },
    create: {
      employeeId: emp.id,
      date: targetDate,
      checkIn,
      checkOut,
      workMinutes,
      hours,
      overtimeMinutes: Math.max(0, workMinutes - 480),
      status: 'Regularized',
      source: 'regularization',
      note: payload.note || 'Regularized by manager/HR',
    },
    include: { employee: { include: { department: true } } },
  });

  await audit({
    actorId: actor?.id,
    action: 'attendance.regularize',
    entity: 'Attendance',
    entityId: record.id,
  });

  return formatAttendance(record);
};

const updateStatus = async (id, { status, note }, actor) => {
  const existing = await prisma.attendance.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Attendance record not found', StatusCodes.NOT_FOUND);

  const updated = await prisma.attendance.update({
    where: { id },
    data: {
      status,
      ...(note !== undefined ? { note } : {}),
    },
    include: { employee: { include: { department: true } } },
  });

  await audit({
    actorId: actor?.id,
    action: 'attendance.status',
    entity: 'Attendance',
    entityId: updated.id,
    metadata: { status },
  });

  return formatAttendance(updated);
};

module.exports = { list, checkIn, checkOut, regularize, updateStatus };
