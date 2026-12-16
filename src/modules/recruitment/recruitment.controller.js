const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const recruitmentService = require('./recruitment.service');

const listJobs = asyncHandler(async (_req, res) => {
  const jobs = await recruitmentService.listJobs();
  res.status(StatusCodes.OK).json(jobs);
});

const createJob = asyncHandler(async (req, res) => {
  const job = await recruitmentService.createJob(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(job);
});

const listCandidates = asyncHandler(async (req, res) => {
  const candidates = await recruitmentService.listCandidates(req.validated?.query || req.query);
  res.status(StatusCodes.OK).json(candidates);
});

const createCandidate = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.createCandidate(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(candidate);
});

const updateCandidateStage = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.updateCandidateStage(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(candidate);
});

module.exports = { listJobs, createJob, listCandidates, createCandidate, updateCandidateStage };
