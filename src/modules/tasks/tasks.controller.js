const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const tasksService = require('./tasks.service');

const list = asyncHandler(async (req, res) => {
  const tasks = await tasksService.list(req.validated?.query || req.query, req.user);
  res.status(StatusCodes.OK).json(tasks);
});

const create = asyncHandler(async (req, res) => {
  const task = await tasksService.create(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(task);
});

const updateStatus = asyncHandler(async (req, res) => {
  const task = await tasksService.updateStatus(req.params.id, req.validated.body);
  res.status(StatusCodes.OK).json(task);
});

const remove = asyncHandler(async (req, res) => {
  await tasksService.remove(req.params.id);
  res.status(StatusCodes.OK).json({ message: 'Task deleted successfully' });
});

module.exports = { list, create, updateStatus, remove };
