const { z } = require('zod');

const listRecords = z.object({
  query: z.object({
    month: z.string().trim().optional(),
    cycleId: z.string().uuid().optional(),
    status: z.enum(['Pending Review', 'Verified', 'Paid']).optional(),
  }),
});

const verifyRecord = z.object({
  params: z.object({ id: z.string().uuid() }),
});

const runPayroll = z.object({
  body: z
    .object({
      cycleId: z.string().uuid().optional(),
      month: z.string().trim().optional(),
    })
    .optional(),
});

const listPayslips = z.object({
  query: z.object({
    month: z.string().trim().optional(),
    employeeId: z.string().trim().optional(),
  }),
});

module.exports = { listRecords, verifyRecord, runPayroll, listPayslips };
