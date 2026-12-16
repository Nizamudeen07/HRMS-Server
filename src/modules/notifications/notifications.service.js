const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');

const formatNotification = (n) => ({
  id: n.id,
  title: n.title,
  message: n.message,
  type: n.type,
  metadata: n.metadata || {},
  read: Boolean(n.readAt),
  readAt: n.readAt,
  createdAt: n.createdAt,
});

const listForUser = async (userId) => {
  const rows = await prisma.notification.findMany({
    where: { userId, deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(formatNotification);
};

const markRead = async (id, userId) => {
  const existing = await prisma.notification.findFirst({ where: { id, userId, deletedAt: null } });
  if (!existing) throw new AppError('Notification not found', StatusCodes.NOT_FOUND);

  const updated = await prisma.notification.update({
    where: { id },
    data: { readAt: existing.readAt || new Date() },
  });
  return formatNotification(updated);
};

const markAllRead = async (userId) => {
  const result = await prisma.notification.updateMany({
    where: { userId, deletedAt: null, readAt: null },
    data: { readAt: new Date() },
  });
  return { message: 'All notifications marked as read', updatedCount: result.count };
};

const remove = async (id, userId) => {
  const existing = await prisma.notification.findFirst({ where: { id, userId, deletedAt: null } });
  if (!existing) throw new AppError('Notification not found', StatusCodes.NOT_FOUND);

  await prisma.notification.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
};

module.exports = { listForUser, markRead, markAllRead, remove };
