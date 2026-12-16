const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { findEmployeeByIdentifier } = require('../../utils/employeeLookup');

const formatGoal = (goal) => ({
  id: goal.id,
  title: goal.title,
  owner: goal.owner?.name || goal.ownerName,
  ownerId: goal.ownerId || null,
  department: goal.department,
  cycle: goal.cycle,
  progress: goal.progress,
  rating: goal.rating !== null && goal.rating !== undefined ? Number(goal.rating) : null,
  status: goal.status,
});

const formatFeedback = (fb) => ({
  id: fb.id,
  from: fb.fromUser?.name || fb.fromName,
  to: fb.toEmployee?.name || fb.toName,
  type: fb.type,
  comment: fb.comment,
  createdAt: fb.createdAt,
});

const deriveGoalStatus = (progress, requestedStatus) => {
  if (requestedStatus) return requestedStatus;
  if (progress >= 100) return 'Completed';
  if (progress >= 80) return 'Exceeding';
  if (progress >= 50) return 'On Track';
  return 'In Progress';
};

const listGoals = async () => {
  const rows = await prisma.performanceGoal.findMany({
    where: { deletedAt: null },
    include: { owner: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(formatGoal);
};

const createGoal = async (payload, actor) => {
  const ownerEmp = payload.ownerId
    ? await findEmployeeByIdentifier(payload.ownerId)
    : payload.owner
    ? await findEmployeeByIdentifier(payload.owner)
    : actor.employee || null;

  const progress = payload.progress ?? 0;
  const created = await prisma.performanceGoal.create({
    data: {
      title: payload.title,
      ownerId: ownerEmp?.id || null,
      ownerName: ownerEmp?.name || payload.owner || actor.name,
      department: payload.department || ownerEmp?.departmentName || 'General',
      cycle: payload.cycle,
      progress,
      rating: payload.rating ?? null,
      status: deriveGoalStatus(progress, payload.status),
    },
    include: { owner: true },
  });

  await audit({
    actorId: actor.id,
    action: 'performance.goal.create',
    entity: 'PerformanceGoal',
    entityId: created.id,
  });

  return formatGoal(created);
};

const updateGoal = async (id, payload, actor) => {
  const existing = await prisma.performanceGoal.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Performance goal not found', StatusCodes.NOT_FOUND);

  const progress = payload.progress !== undefined ? payload.progress : existing.progress;
  const status = payload.status || deriveGoalStatus(progress);

  const updated = await prisma.performanceGoal.update({
    where: { id },
    data: {
      ...(payload.progress !== undefined ? { progress: payload.progress } : {}),
      ...(payload.rating !== undefined ? { rating: payload.rating } : {}),
      status,
    },
    include: { owner: true },
  });

  await audit({
    actorId: actor.id,
    action: 'performance.goal.update',
    entity: 'PerformanceGoal',
    entityId: updated.id,
  });

  return formatGoal(updated);
};

const listFeedback = async () => {
  const rows = await prisma.feedback.findMany({
    where: { deletedAt: null },
    include: { fromUser: true, toEmployee: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(formatFeedback);
};

const createFeedback = async (payload, actor) => {
  const toEmp = await findEmployeeByIdentifier(payload.to);

  const created = await prisma.feedback.create({
    data: {
      fromUserId: actor.id,
      fromName: actor.name,
      toEmployeeId: toEmp?.id || null,
      toName: toEmp?.name || payload.to,
      type: payload.type,
      comment: payload.comment,
    },
    include: { fromUser: true, toEmployee: true },
  });

  return formatFeedback(created);
};

module.exports = { listGoals, createGoal, updateGoal, listFeedback, createFeedback };
