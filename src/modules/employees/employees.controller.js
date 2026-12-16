const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const employeesService = require('./employees.service');

const list = asyncHandler(async (req, res) => {
  const employees = await employeesService.list(req.validated?.query || req.query);
  res.status(StatusCodes.OK).json(employees);
});

const get = asyncHandler(async (req, res) => {
  const employee = await employeesService.getById(req.params.id);
  res.status(StatusCodes.OK).json(employee);
});

const create = asyncHandler(async (req, res) => {
  const employee = await employeesService.create(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(employee);
});

const update = asyncHandler(async (req, res) => {
  const employee = await employeesService.update(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(employee);
});

const remove = asyncHandler(async (req, res) => {
  await employeesService.remove(req.params.id, req.user);
  res.status(StatusCodes.OK).json({ message: 'Employee removed successfully' });
});

const uploadDocument = asyncHandler(async (req, res) => {
  const doc = await employeesService.attachDocument(req.params.id, req.file, req.body.type);
  res.status(StatusCodes.CREATED).json(doc);
});

const orgChart = asyncHandler(async (_req, res) => {
  const chart = await employeesService.getOrgChart();
  res.status(StatusCodes.OK).json(chart);
});

const setPassword = asyncHandler(async (req, res) => {
  const result = await employeesService.setPassword(req.params.id, req.validated?.body || req.body, req.user);
  res.status(StatusCodes.OK).json(result);
});

module.exports = { list, get, create, update, setPassword, remove, uploadDocument, orgChart };
