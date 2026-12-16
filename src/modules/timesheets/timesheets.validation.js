const { z } = require('zod');

const TIMESHEET_STATUSES = ['Submitted', 'Approved', 'Rejected'];

const listTimesheets = z.object({
  query: z.object({
    status: z.enum(TIMESHEET_STATUSES).optional(),
    employeeId: z.string().trim().optional(),
  }),
});

const createTimesheet = z.object({
  body: z.object({
    employeeId: z.string().trim().optional().nullable(),
    employee: z.string().trim().optional().nullable(),
    project: z.string().trim().min(1, 'Project is required').max(150),
    task: z.string().trim().min(1, 'Task is required').max(250),
    date: z.string().trim().min(1, 'Date is required'),
    hours: z.coerce.number().positive('Hours must be greater than 0').max(24),
    billable: z.coerce.boolean().default(true),
  }),
});

const updateTimesheetStatus = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    status: z.enum(TIMESHEET_STATUSES),
  }),
});

const createShift = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Shift name is required').max(100),
    timing: z.string().trim().min(3, 'Timing is required').max(100),
    department: z.string().trim().min(1).max(100).default('All'),
    graceMins: z.coerce.number().int().min(0).max(120).default(15),
    assignedCount: z.coerce.number().int().min(0).default(0),
  }),
});

module.exports = { TIMESHEET_STATUSES, listTimesheets, createTimesheet, updateTimesheetStatus, createShift };
