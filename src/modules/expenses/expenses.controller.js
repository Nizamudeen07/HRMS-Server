const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const expensesService = require('./expenses.service');

const listExpenses = asyncHandler(async (req, res) => {
  const items = await expensesService.listExpenses(req.validated?.query || req.query, req.user);
  res.status(StatusCodes.OK).json(items);
});

const createExpense = asyncHandler(async (req, res) => {
  const item = await expensesService.createExpense(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(item);
});

const updateExpenseStatus = asyncHandler(async (req, res) => {
  const item = await expensesService.updateExpenseStatus(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(item);
});

const listAssets = asyncHandler(async (req, res) => {
  const assets = await expensesService.listAssets(req.user);
  res.status(StatusCodes.OK).json(assets);
});

const createAsset = asyncHandler(async (req, res) => {
  const asset = await expensesService.createAsset(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(asset);
});

const assignAsset = asyncHandler(async (req, res) => {
  const asset = await expensesService.assignAsset(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(asset);
});

module.exports = { listExpenses, createExpense, updateExpenseStatus, listAssets, createAsset, assignAsset };
