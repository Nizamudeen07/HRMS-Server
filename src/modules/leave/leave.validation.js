const { z } = require('zod');

const LEAVE_STATUSES = ['Pending', 'Approved', 'Rejected'];

const listRequests = z.object({
  query: z.object({
    status: z.enum(LEAVE_STATUSES).optional(),
    employeeId: z.string().trim().optional(),
  }),
});

const createRequest = z.object({
  body: z.object({
    employeeId: z.string().trim().optional().nullable(),
    employee: z.string().trim().optional().nullable(),
    type: z.string().trim().min(2, 'Leave type is required').max(50),
    fromDate: z.string().trim().min(1, 'From date is required'),
    toDate: z.string().trim().min(1, 'To date is required'),
    days: z.coerce.number().positive().max(365).optional(),
    reason: z.string().trim().max(500).optional(),
  }),
});

const updateStatus = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    status: z.enum(['Approved', 'Rejected']),
    decisionNote: z.string().trim().max(500).optional(),
  }),
});

const createHoliday = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120),
    date: z.string().trim().min(1),
    type: z.enum(['National', 'Company', 'Optional']).default('Company'),
    location: z.string().trim().max(100).optional().default('All'),
    description: z.string().trim().max(500).optional(),
  }),
});

module.exports = { LEAVE_STATUSES, listRequests, createRequest, updateStatus, createHoliday };
