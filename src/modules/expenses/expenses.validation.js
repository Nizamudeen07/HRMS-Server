const { z } = require('zod');

const EXPENSE_STATUSES = ['Pending', 'Approved', 'Rejected', 'Reimbursed'];

const listExpenses = z.object({
  query: z.object({
    status: z.enum(EXPENSE_STATUSES).optional(),
    employeeId: z.string().trim().optional(),
  }),
});

const createExpense = z.object({
  body: z.object({
    employeeId: z.string().trim().optional().nullable(),
    employee: z.string().trim().optional().nullable(),
    category: z.string().trim().min(1, 'Category is required').max(100),
    title: z.string().trim().min(2, 'Title is required').max(150),
    amount: z.coerce.number().positive('Amount must be greater than 0'),
    date: z.string().trim().min(1, 'Date is required'),
    notes: z.string().trim().max(500).optional(),
  }),
});

const updateExpenseStatus = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    status: z.enum(['Approved', 'Rejected', 'Reimbursed', 'Pending']),
  }),
});

const createAsset = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(150),
    category: z.string().trim().min(2).max(100),
    serial: z.string().trim().min(2).max(100),
    condition: z.string().trim().max(50).default('Good'),
    assignedTo: z.string().trim().optional().nullable(),
    notes: z.string().trim().max(500).optional(),
  }),
});

const assignAsset = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    assignedTo: z.string().trim().optional().nullable(),
    employeeId: z.string().trim().optional().nullable(),
    condition: z.string().trim().max(50).optional(),
  }),
});

module.exports = { EXPENSE_STATUSES, listExpenses, createExpense, updateExpenseStatus, createAsset, assignAsset };
