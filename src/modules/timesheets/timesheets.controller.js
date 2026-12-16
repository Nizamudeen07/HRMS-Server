const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const timesheetsService = require('./timesheets.service');

const listTimesheets = asyncHandler(async (req, res) => {
  const items = await timesheetsService.listTimesheets(req.validated?.query || req.query, req.user);
  res.status(StatusCodes.OK).json(items);
});

const createTimesheet = asyncHandler(async (req, res) => {
  const item = await timesheetsService.createTimesheet(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(item);
});

const updateTimesheetStatus = asyncHandler(async (req, res) => {
  const item = await timesheetsService.updateTimesheetStatus(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(item);
});

const listShifts = asyncHandler(async (_req, res) => {
  const shifts = await timesheetsService.listShifts();
  res.status(StatusCodes.OK).json(shifts);
});

const createShift = asyncHandler(async (req, res) => {
  const shift = await timesheetsService.createShift(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(shift);
});

module.exports = { listTimesheets, createTimesheet, updateTimesheetStatus, listShifts, createShift };
