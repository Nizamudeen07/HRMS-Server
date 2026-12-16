const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const attendanceService = require('./attendance.service');

const list = asyncHandler(async (req, res) => {
  const records = await attendanceService.list(req.validated?.query || req.query, req.user);
  res.status(StatusCodes.OK).json(records);
});

const checkIn = asyncHandler(async (req, res) => {
  const record = await attendanceService.checkIn(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(record);
});

const checkOut = asyncHandler(async (req, res) => {
  const record = await attendanceService.checkOut(req.validated.body, req.user);
  res.status(StatusCodes.OK).json(record);
});

const regularize = asyncHandler(async (req, res) => {
  const record = await attendanceService.regularize(req.validated.body, req.user);
  res.status(StatusCodes.OK).json(record);
});

const updateStatus = asyncHandler(async (req, res) => {
  const record = await attendanceService.updateStatus(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(record);
});

module.exports = { list, checkIn, checkOut, regularize, updateStatus };
