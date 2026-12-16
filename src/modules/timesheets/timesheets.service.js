const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatTimesheet, formatShift, parseDateOrThrow } = require('../../utils/formatters');
const { resolveTargetEmployee } = require('../../utils/employeeLookup');

const listTimesheets = async (query, user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee') {
    if (!user.employee?.id) return [];
    where.employeeId = user.employee.id;
  } else if (query.employeeId) {
    where.employeeId = query.employeeId;
  }
  if (query.status) where.status = query.status;

  const rows = await prisma.timesheet.findMany({
    where,
    include: { employee: { include: { department: true } } },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });

  return rows.map(formatTimesheet);
};

const createTimesheet = async (payload, user) => {
  const emp = await resolveTargetEmployee({
    employeeId: payload.employeeId,
    employee: payload.employee,
    user,
    allowCrossEmployee: user.roleName !== 'employee',
  });

  const created = await prisma.timesheet.create({
    data: {
      employeeId: emp.id,
      project: payload.project,
      task: payload.task,
      date: parseDateOrThrow(payload.date, 'date'),
      hours: payload.hours,
      billable: payload.billable,
      status: 'Submitted',
    },
    include: { employee: { include: { department: true } } },
  });

  return formatTimesheet(created);
};

const updateTimesheetStatus = async (id, { status }, actor) => {
  const existing = await prisma.timesheet.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Timesheet entry not found', StatusCodes.NOT_FOUND);

  const updated = await prisma.timesheet.update({
    where: { id },
    data: {
      status,
      reviewedById: actor.id,
      reviewedAt: new Date(),
    },
    include: { employee: { include: { department: true } } },
  });

  await audit({
    actorId: actor.id,
    action: 'timesheet.status',
    entity: 'Timesheet',
    entityId: updated.id,
    metadata: { status },
  });

  return formatTimesheet(updated);
};

const listShifts = async () => {
  const shifts = await prisma.shift.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  return shifts.map(formatShift);
};

const createShift = async (payload, actor) => {
  const created = await prisma.shift.create({
    data: {
      name: payload.name,
      timing: payload.timing,
      department: payload.department,
      graceMins: payload.graceMins,
      assignedCount: payload.assignedCount || 0,
    },
  });

  await audit({
    actorId: actor.id,
    action: 'shift.create',
    entity: 'Shift',
    entityId: created.id,
  });

  return formatShift(created);
};

module.exports = { listTimesheets, createTimesheet, updateTimesheetStatus, listShifts, createShift };
