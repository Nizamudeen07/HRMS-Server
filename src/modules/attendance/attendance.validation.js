const { z } = require('zod');

const ATTENDANCE_STATUSES = ['Present', 'Working', 'Late', 'Regularized', 'Leave'];

const list = z.object({
  query: z.object({
    status: z.enum(ATTENDANCE_STATUSES).optional(),
    date: z.string().trim().optional(),
    employeeId: z.string().trim().optional(),
  }),
});

const punch = z.object({
  body: z.object({
    employeeId: z.string().trim().optional().nullable(),
    employee: z.string().trim().optional().nullable(),
    note: z.string().trim().max(500).optional(),
    source: z.string().trim().max(50).optional(),
  }),
});

const regularize = z.object({
  body: z.object({
    employeeId: z.string().trim().optional().nullable(),
    employee: z.string().trim().optional().nullable(),
    department: z.string().trim().optional(),
    date: z.string().trim().min(1, 'Date is required'),
    checkIn: z.string().trim().min(1, 'Check-in time is required'),
    checkOut: z.string().trim().min(1, 'Check-out time is required'),
    note: z.string().trim().max(500).optional(),
  }),
});

const updateStatus = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    status: z.enum(ATTENDANCE_STATUSES),
    note: z.string().trim().max(500).optional(),
  }),
});

module.exports = { ATTENDANCE_STATUSES, list, punch, regularize, updateStatus };
