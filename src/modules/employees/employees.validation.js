const { z } = require('zod');
const { strongPassword } = require('../auth/auth.validation');

const EMPLOYEE_STATUSES = ['Active', 'On Leave', 'Inactive'];
const EMPLOYMENT_TYPES = ['Full-Time', 'Contract', 'Part-Time', 'Intern'];

const list = z.object({
  query: z.object({
    status: z.enum(EMPLOYEE_STATUSES).optional(),
    department: z.string().trim().optional(),
    search: z.string().trim().optional(),
  }),
});

const idParam = z.object({
  params: z.object({
    id: z.string().trim().min(1, 'Employee ID is required'),
  }),
});

const baseEmployeeBody = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Employee ID must contain only letters, numbers, and hyphens')
    .transform((v) => v.toUpperCase())
    .optional(),
  name: z.string().trim().min(2).max(120).optional(),
  firstName: z.string().trim().min(1).max(60).optional(),
  lastName: z.string().trim().min(1).max(60).optional(),
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(30).optional().nullable(),
  role: z.string().trim().min(2).max(100).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  department: z.string().trim().min(1).max(100).default('General'),
  location: z.string().trim().max(100).optional().default('Remote'),
  employmentType: z.enum(EMPLOYMENT_TYPES).default('Full-Time'),
  manager: z.string().trim().optional().nullable(),
  managerId: z.string().uuid().optional().nullable(),
  status: z.enum(EMPLOYEE_STATUSES).default('Active'),
  joining: z.string().trim().optional(),
  joiningDate: z.string().trim().optional(),
  salary: z.coerce.number().min(0).default(0),
  rbacRole: z.enum(['admin', 'hr', 'manager', 'employee']).optional(),
  password: strongPassword.optional(),
});

const create = z.object({
  body: baseEmployeeBody.refine((data) => Boolean(data.name || data.firstName), {
    message: 'Employee name is required',
    path: ['name'],
  }),
});

const update = z.object({
  params: z.object({
    id: z.string().trim().min(1),
  }),
  body: baseEmployeeBody.partial(),
});

const setPassword = z.object({
  params: z.object({
    id: z.string().trim().min(1),
  }),
  body: z
    .object({
      password: strongPassword.optional(),
    })
    .optional(),
});

module.exports = { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, list, idParam, create, update, setPassword };
