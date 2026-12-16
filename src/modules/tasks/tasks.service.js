const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const { formatDate, parseOptionalDate } = require('../../utils/formatters');
const { findEmployeeByIdentifier } = require('../../utils/employeeLookup');

const formatTask = (task) => ({
  id: task.id,
  title: task.title,
  description: task.description || '',
  status: task.status,
  priority: task.priority,
  assignee: task.assignee?.name || task.assigneeName || null,
  assigneeId: task.assigneeId || null,
  dueDate: formatDate(task.dueDate),
  createdAt: task.createdAt,
});

const list = async (query, user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee' && user.employee?.id) {
    where.OR = [{ assigneeId: user.employee.id }, { creatorId: user.id }];
  }
  if (query.status) where.status = query.status;
  if (query.priority) where.priority = query.priority;

  const rows = await prisma.task.findMany({
    where,
    include: { assignee: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(formatTask);
};

const create = async (payload, user) => {
  const assigneeEmp = payload.assigneeId
    ? await findEmployeeByIdentifier(payload.assigneeId)
    : payload.assignee
    ? await findEmployeeByIdentifier(payload.assignee)
    : null;

  const created = await prisma.task.create({
    data: {
      title: payload.title,
      description: payload.description || null,
      status: payload.status || 'To Do',
      priority: payload.priority || 'Medium',
      assigneeId: assigneeEmp?.id || null,
      assigneeName: assigneeEmp?.name || (typeof payload.assignee === 'string' ? payload.assignee : null),
      creatorId: user.id,
      dueDate: parseOptionalDate(payload.dueDate, 'dueDate'),
    },
    include: { assignee: true },
  });

  return formatTask(created);
};

const updateStatus = async (id, { status }) => {
  const existing = await prisma.task.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Task not found', StatusCodes.NOT_FOUND);

  const updated = await prisma.task.update({
    where: { id },
    data: { status },
    include: { assignee: true },
  });

  return formatTask(updated);
};

const remove = async (id) => {
  const existing = await prisma.task.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Task not found', StatusCodes.NOT_FOUND);

  await prisma.task.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
};

module.exports = { list, create, updateStatus, remove };
