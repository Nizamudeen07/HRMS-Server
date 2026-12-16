const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const payrollService = require('./payroll.service');

const getSummary = asyncHandler(async (_req, res) => {
  const summary = await payrollService.getSummary();
  res.status(StatusCodes.OK).json(summary);
});

const listCycles = asyncHandler(async (_req, res) => {
  const cycles = await payrollService.listCycles();
  res.status(StatusCodes.OK).json(cycles);
});

const listRecords = asyncHandler(async (req, res) => {
  const records = await payrollService.listRecords(req.validated?.query || req.query);
  res.status(StatusCodes.OK).json(records);
});

const verifyRecord = asyncHandler(async (req, res) => {
  const record = await payrollService.verifyRecord(req.params.id, req.user);
  res.status(StatusCodes.OK).json(record);
});

const runPayroll = asyncHandler(async (req, res) => {
  const result = await payrollService.runPayroll(req.validated?.body || req.body || {}, req.user);
  res.status(StatusCodes.OK).json(result);
});

const listPayslips = asyncHandler(async (req, res) => {
  const payslips = await payrollService.listPayslips(req.validated?.query || req.query, req.user);
  res.status(StatusCodes.OK).json(payslips);
});

const getStatutory = asyncHandler(async (req, res) => {
  const filings = await payrollService.getStatutory();
  if (req.query.format === 'csv' || req.query.export === 'challan') {
    const csv = payrollService.formatStatutoryCsv(filings);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="statutory-challans.csv"');
    return res.status(StatusCodes.OK).send(csv);
  }
  return res.status(StatusCodes.OK).json(filings);
});

module.exports = { getSummary, listCycles, listRecords, verifyRecord, runPayroll, listPayslips, getStatutory };
