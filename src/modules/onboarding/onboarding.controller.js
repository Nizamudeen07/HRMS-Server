const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const onboardingService = require('./onboarding.service');

const listOnboarding = asyncHandler(async (_req, res) => {
  const rows = await onboardingService.listOnboarding();
  res.status(StatusCodes.OK).json(rows);
});

const createOnboarding = asyncHandler(async (req, res) => {
  const row = await onboardingService.createOnboarding(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(row);
});

const toggleChecklist = asyncHandler(async (req, res) => {
  const row = await onboardingService.toggleOnboardingItem(
    req.params.id,
    req.params.itemId,
    req.validated?.body || req.body,
    req.user
  );
  res.status(StatusCodes.OK).json(row);
});

const listOffboarding = asyncHandler(async (_req, res) => {
  const rows = await onboardingService.listOffboarding();
  res.status(StatusCodes.OK).json(rows);
});

const createOffboarding = asyncHandler(async (req, res) => {
  const row = await onboardingService.createOffboarding(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(row);
});

const toggleClearance = asyncHandler(async (req, res) => {
  const row = await onboardingService.toggleOffboardingItem(
    req.params.id,
    req.params.itemId,
    req.validated?.body || req.body,
    req.user
  );
  res.status(StatusCodes.OK).json(row);
});

module.exports = {
  listOnboarding,
  createOnboarding,
  toggleChecklist,
  listOffboarding,
  createOffboarding,
  toggleClearance,
};
