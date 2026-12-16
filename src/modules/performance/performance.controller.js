const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const performanceService = require('./performance.service');

const listGoals = asyncHandler(async (_req, res) => {
  const goals = await performanceService.listGoals();
  res.status(StatusCodes.OK).json(goals);
});

const createGoal = asyncHandler(async (req, res) => {
  const goal = await performanceService.createGoal(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(goal);
});

const updateGoal = asyncHandler(async (req, res) => {
  const goal = await performanceService.updateGoal(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(goal);
});

const listFeedback = asyncHandler(async (_req, res) => {
  const feedback = await performanceService.listFeedback();
  res.status(StatusCodes.OK).json(feedback);
});

const createFeedback = asyncHandler(async (req, res) => {
  const feedback = await performanceService.createFeedback(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(feedback);
});

module.exports = { listGoals, createGoal, updateGoal, listFeedback, createFeedback };
