const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const settingsService = require('./settings.service');

const getAll = asyncHandler(async (_req, res) => {
  const settings = await settingsService.getAll();
  res.status(StatusCodes.OK).json(settings);
});

const updateOrganization = asyncHandler(async (req, res) => {
  const organization = await settingsService.updateSection('organization', req.validated.body, req.user);
  res.status(StatusCodes.OK).json(organization);
});

const updatePolicies = asyncHandler(async (req, res) => {
  const policies = await settingsService.updateSection('policies', req.validated.body, req.user);
  res.status(StatusCodes.OK).json(policies);
});

const updateSecurity = asyncHandler(async (req, res) => {
  const security = await settingsService.updateSection('security', req.validated.body, req.user);
  res.status(StatusCodes.OK).json(security);
});

module.exports = { getAll, updateOrganization, updatePolicies, updateSecurity };
