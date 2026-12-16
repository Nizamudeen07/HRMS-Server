const dayjs = require('dayjs');
const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatLeaveRequest, formatDate } = require('../../utils/formatters');
const {
  findEmployeeForUser,
  provisionEmployeeForUser,
  resolveTargetEmployee,
} = require('../../utils/employeeLookup');
const { addNotificationJob } = require('../../jobs/queues');
const { emitToUser, emitToRole } = require('../../sockets/notification.socket');

const normalizeLeaveTypeKey = (rawType) => {
  const val = (rawType || '').trim().toLowerCase();
  if (val.includes('sick') || val === 'sl') return 'sick';
  if (val.includes('casual') || val === 'cl') return 'casual';
  return 'annual';
};

const ensureLeaveBalance = async (tx, employeeId, year) => {
  return tx.leaveBalance.upsert({
    where: { employeeId_year: { employeeId, year } },
    update: {},
    create: { employeeId, year, annualEntitled: 18, sickEntitled: 12, casualEntitled: 8 },
  });
};

const toBalanceSummary = (bal) => ({
  annual: Math.max(0, Number(bal.annualEntitled) - Number(bal.annualUsed)),
  sick: Math.max(0, Number(bal.sickEntitled) - Number(bal.sickUsed)),
  casual: Math.max(0, Number(bal.casualEntitled) - Number(bal.casualUsed)),
});

const getBalance = async (query, user) => {
  let emp = null;
  if (query?.employeeId) {
    emp = await resolveTargetEmployee({
      employeeId: query.employeeId,
      user,
      allowCrossEmployee: user.roleName !== 'employee',
    });
  } else {
    emp = (await findEmployeeForUser(user)) || (await provisionEmployeeForUser(user));
    if (!emp) {
      return { annual: 0, sick: 0, casual: 0 };
    }
  }
  const year = Number(query?.year) || new Date().getFullYear();
  const bal = await ensureLeaveBalance(prisma, emp.id, year);
  return toBalanceSummary(bal);
};

const listRequests = async (query, user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee') {
    if (!user.employee?.id) return [];
    where.employeeId = user.employee.id;
  } else if (query.employeeId) {
    where.employeeId = query.employeeId;
  }
  if (query.status) where.status = query.status;

  const rows = await prisma.leaveRequest.findMany({
    where,
    include: { employee: { include: { department: true } } },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map(formatLeaveRequest);
};

const createRequest = async (payload, user) => {
  const emp = await resolveTargetEmployee({
    employeeId: payload.employeeId,
    employee: payload.employee,
    user,
    allowCrossEmployee: user.roleName !== 'employee',
  });

  const from = dayjs(payload.fromDate).startOf('day');
  const to = dayjs(payload.toDate).startOf('day');
  if (!from.isValid() || !to.isValid() || to.isBefore(from)) {
    throw new AppError('Invalid leave date range', StatusCodes.BAD_REQUEST);
  }

  const days = payload.days || to.diff(from, 'day') + 1;
  const typeKey = normalizeLeaveTypeKey(payload.type);
  const year = from.year();

  const bal = await ensureLeaveBalance(prisma, emp.id, year);
  const available = toBalanceSummary(bal)[typeKey];
  if (days > available) {
    throw new AppError(
      `Insufficient ${typeKey} leave balance (${available} days available, requested ${days})`,
      StatusCodes.BAD_REQUEST
    );
  }

  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId: emp.id,
      deletedAt: null,
      status: { in: ['Pending', 'Approved'] },
      fromDate: { lte: to.toDate() },
      toDate: { gte: from.toDate() },
    },
  });
  if (overlap) {
    throw new AppError('An overlapping leave request already exists for these dates', StatusCodes.CONFLICT);
  }

  const created = await prisma.leaveRequest.create({
    data: {
      employeeId: emp.id,
      type: payload.type,
      fromDate: from.toDate(),
      toDate: to.toDate(),
      days,
      reason: payload.reason || '',
      status: 'Pending',
    },
    include: { employee: { include: { department: true } } },
  });

  const formatted = formatLeaveRequest(created);
  emitToRole('hr', 'leave:new', formatted);
  emitToRole('manager', 'leave:new', formatted);

  return formatted;
};

const updateStatus = async (id, { status, decisionNote }, actor) => {
  const updated = await prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findFirst({
      where: { id, deletedAt: null },
      include: { employee: { include: { department: true, user: true } } },
    });
    if (!request) throw new AppError('Leave request not found', StatusCodes.NOT_FOUND);
    if (request.status !== 'Pending') {
      throw new AppError(`Leave request has already been ${request.status.toLowerCase()}`, StatusCodes.CONFLICT);
    }

    if (status === 'Approved') {
      const year = dayjs(request.fromDate).year();
      const bal = await ensureLeaveBalance(tx, request.employeeId, year);
      const typeKey = normalizeLeaveTypeKey(request.type);
      const days = Number(request.days);
      const summary = toBalanceSummary(bal);

      if (days > summary[typeKey]) {
        throw new AppError(
          `Insufficient ${typeKey} leave balance to approve (${summary[typeKey]} days remaining)`,
          StatusCodes.BAD_REQUEST
        );
      }

      const usedField = `${typeKey}Used`;
      await tx.leaveBalance.update({
        where: { id: bal.id },
        data: { [usedField]: { increment: days } },
      });
    }

    return tx.leaveRequest.update({
      where: { id },
      data: {
        status,
        decisionNote: decisionNote || null,
        approverId: actor?.employee?.id || actor?.id || null,
        decidedAt: new Date(),
      },
      include: { employee: { include: { department: true, user: true } } },
    });
  });

  if (updated.employee?.userId) {
    await addNotificationJob('leave-decision', {
      userId: updated.employee.userId,
      title: `Leave ${status}`,
      message: `Your ${updated.type} leave request (${formatDate(updated.fromDate)} to ${formatDate(updated.toDate)}) was ${status.toLowerCase()}.`,
      type: 'leave',
      metadata: { leaveRequestId: updated.id, status },
    });
    emitToUser(updated.employee.userId, 'leave:decision', formatLeaveRequest(updated));
  }

  await audit({
    actorId: actor?.id,
    action: `leave.${status.toLowerCase()}`,
    entity: 'LeaveRequest',
    entityId: updated.id,
    metadata: { status, days: Number(updated.days) },
  });

  return formatLeaveRequest(updated);
};

const listHolidays = async () => {
  const rows = await prisma.holiday.findMany({
    where: { deletedAt: null },
    orderBy: { date: 'asc' },
  });
  return rows.map((h) => ({
    id: h.id,
    name: h.name,
    date: formatDate(h.date),
    type: h.type,
    location: h.location || 'All',
    description: h.description || '',
  }));
};

const createHoliday = async (payload, actor) => {
  const created = await prisma.holiday.create({
    data: {
      name: payload.name,
      date: dayjs(payload.date).startOf('day').toDate(),
      type: payload.type,
      location: payload.location,
      description: payload.description,
    },
  });
  await audit({
    actorId: actor?.id,
    action: 'holiday.create',
    entity: 'Holiday',
    entityId: created.id,
  });
  return {
    id: created.id,
    name: created.name,
    date: formatDate(created.date),
    type: created.type,
    location: created.location || 'All',
    description: created.description || '',
  };
};

module.exports = { getBalance, listRequests, createRequest, updateStatus, listHolidays, createHoliday };
