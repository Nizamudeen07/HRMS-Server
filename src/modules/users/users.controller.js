const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const usersService = require('./users.service');

const list = asyncHandler(async (req, res) => {
  const result = await usersService.list(req.validated?.query || req.query);
  res.status(StatusCodes.OK).json(result.items);
});

const get = asyncHandler(async (req, res) => {
  const user = await usersService.get(req.params.id);
  res.status(StatusCodes.OK).json(user);
});

const create = asyncHandler(async (req, res) => {
  const user = await usersService.create(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(user);
});

const update = asyncHandler(async (req, res) => {
  const user = await usersService.update(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(user);
});

const remove = asyncHandler(async (req, res) => {
  await usersService.remove(req.params.id, req.user);
  res.status(StatusCodes.OK).json({ message: 'User deleted successfully' });
});

module.exports = { list, get, create, update, remove };
