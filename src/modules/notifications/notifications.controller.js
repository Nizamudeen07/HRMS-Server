const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const notificationsService = require('./notifications.service');

const list = asyncHandler(async (req, res) => {
  const items = await notificationsService.listForUser(req.user.id);
  res.status(StatusCodes.OK).json(items);
});

const markRead = asyncHandler(async (req, res) => {
  const item = await notificationsService.markRead(req.params.id, req.user.id);
  res.status(StatusCodes.OK).json(item);
});

const markAllRead = asyncHandler(async (req, res) => {
  const result = await notificationsService.markAllRead(req.user.id);
  res.status(StatusCodes.OK).json(result);
});

const remove = asyncHandler(async (req, res) => {
  await notificationsService.remove(req.params.id, req.user.id);
  res.status(StatusCodes.OK).json({ message: 'Notification deleted' });
});

module.exports = { list, markRead, markAllRead, remove };
