const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const leaveService = require('./leave.service');

const getBalance = asyncHandler(async (req, res) => {
  const balance = await leaveService.getBalance(req.query, req.user);
  res.status(StatusCodes.OK).json(balance);
});

const listRequests = asyncHandler(async (req, res) => {
  const requests = await leaveService.listRequests(req.validated?.query || req.query, req.user);
  res.status(StatusCodes.OK).json(requests);
});

const createRequest = asyncHandler(async (req, res) => {
  const request = await leaveService.createRequest(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(request);
});

const updateStatus = asyncHandler(async (req, res) => {
  const request = await leaveService.updateStatus(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(request);
});

const listHolidays = asyncHandler(async (_req, res) => {
  const holidays = await leaveService.listHolidays();
  res.status(StatusCodes.OK).json(holidays);
});

const createHoliday = asyncHandler(async (req, res) => {
  const holiday = await leaveService.createHoliday(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(holiday);
});

module.exports = { getBalance, listRequests, createRequest, updateStatus, listHolidays, createHoliday };
