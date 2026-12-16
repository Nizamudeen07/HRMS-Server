const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatDate, parseDateOrThrow } = require('../../utils/formatters');
const { findEmployeeByIdentifier, resolveTargetEmployee } = require('../../utils/employeeLookup');

const formatExpense = (exp) => ({
  id: exp.id,
  employeeId: exp.employeeId,
  employeeCode: exp.employee?.employeeCode || null,
  employee: exp.employee?.name || 'Unknown',
  department: exp.employee?.department?.name || exp.employee?.departmentName || 'General',
  category: exp.category,
  title: exp.title,
  amount: Number(exp.amount || 0),
  date: formatDate(exp.date),
  status: exp.status,
  notes: exp.notes || '',
});

const formatAsset = (asset) => ({
  id: asset.id,
  name: asset.name,
  category: asset.category,
  serial: asset.serial,
  assignedTo: asset.assignedTo?.name || 'Unassigned',
  assignedToId: asset.assignedToId || null,
  condition: asset.condition,
  status: asset.status,
});

const listExpenses = async (query, user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee') {
    if (!user.employee?.id) return [];
    where.employeeId = user.employee.id;
  } else if (query.employeeId) {
    where.employeeId = query.employeeId;
  }
  if (query.status) where.status = query.status;

  const rows = await prisma.expense.findMany({
    where,
    include: { employee: { include: { department: true } } },
    orderBy: { date: 'desc' },
  });
  return rows.map(formatExpense);
};

const createExpense = async (payload, user) => {
  const emp = await resolveTargetEmployee({
    employeeId: payload.employeeId,
    employee: payload.employee,
    user,
    allowCrossEmployee: user.roleName !== 'employee',
  });

  const created = await prisma.expense.create({
    data: {
      employeeId: emp.id,
      category: payload.category,
      title: payload.title,
      amount: payload.amount,
      date: parseDateOrThrow(payload.date, 'date'),
      notes: payload.notes || null,
      status: 'Pending',
    },
    include: { employee: { include: { department: true } } },
  });

  return formatExpense(created);
};

const updateExpenseStatus = async (id, { status }, actor) => {
  const existing = await prisma.expense.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Expense claim not found', StatusCodes.NOT_FOUND);

  const updated = await prisma.expense.update({
    where: { id },
    data: {
      status,
      approverId: actor.id,
      decidedAt: new Date(),
    },
    include: { employee: { include: { department: true } } },
  });

  await audit({
    actorId: actor.id,
    action: 'expense.status',
    entity: 'Expense',
    entityId: updated.id,
    metadata: { status },
  });

  return formatExpense(updated);
};

const listAssets = async (user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee') {
    if (!user.employee?.id) return [];
    where.assignedToId = user.employee.id;
  }

  const rows = await prisma.asset.findMany({
    where,
    include: { assignedTo: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(formatAsset);
};

const createAsset = async (payload, actor) => {
  const assignee =
    payload.assignedTo && payload.assignedTo.toLowerCase() !== 'unassigned'
      ? await findEmployeeByIdentifier(payload.assignedTo)
      : null;

  const created = await prisma.asset.create({
    data: {
      name: payload.name,
      category: payload.category,
      serial: payload.serial,
      condition: payload.condition || 'Good',
      assignedToId: assignee?.id || null,
      status: assignee ? 'Assigned' : 'Available',
      assignedAt: assignee ? new Date() : null,
      notes: payload.notes || null,
    },
    include: { assignedTo: true },
  });

  await audit({
    actorId: actor.id,
    action: 'asset.create',
    entity: 'Asset',
    entityId: created.id,
  });

  return formatAsset(created);
};

const assignAsset = async (id, payload, actor) => {
  const existing = await prisma.asset.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Asset not found', StatusCodes.NOT_FOUND);

  const targetIdentifier = payload.employeeId || payload.assignedTo;
  const isUnassign = !targetIdentifier || String(targetIdentifier).trim().toLowerCase() === 'unassigned';

  let assignee = null;
  if (!isUnassign) {
    assignee = await findEmployeeByIdentifier(targetIdentifier);
    if (!assignee) throw new AppError('Target employee not found', StatusCodes.NOT_FOUND);
  }

  const updated = await prisma.asset.update({
    where: { id },
    data: {
      assignedToId: assignee?.id || null,
      status: assignee ? 'Assigned' : 'Available',
      assignedAt: assignee ? new Date() : null,
      ...(payload.condition ? { condition: payload.condition } : {}),
    },
    include: { assignedTo: true },
  });

  await audit({
    actorId: actor.id,
    action: assignee ? 'asset.assign' : 'asset.unassign',
    entity: 'Asset',
    entityId: updated.id,
    metadata: { assignedToId: assignee?.id || null },
  });

  return formatAsset(updated);
};

module.exports = { listExpenses, createExpense, updateExpenseStatus, listAssets, createAsset, assignAsset };
