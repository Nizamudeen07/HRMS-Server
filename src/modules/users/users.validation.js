const { z } = require('zod');
const { paginationQuery } = require('../../validators/common.validation');
const { strongPassword } = require('../auth/auth.validation');

const create = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().email().transform((value) => value.toLowerCase()),
      password: strongPassword,
      role: z.enum(['admin', 'hr', 'manager', 'employee']).optional(),
      roleId: z.string().uuid().optional(),
      department: z.string().trim().max(100).optional(),
      avatar: z.string().trim().optional().nullable(),
      status: z.enum(['ACTIVE', 'INVITED', 'SUSPENDED']).default('ACTIVE'),
    })
    .refine((data) => Boolean(data.role || data.roleId), {
      message: 'Either role or roleId is required',
      path: ['role'],
    }),
});

const update = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().transform((value) => value.toLowerCase()).optional(),
    password: strongPassword.optional(),
    role: z.enum(['admin', 'hr', 'manager', 'employee']).optional(),
    roleId: z.string().uuid().optional(),
    department: z.string().trim().max(100).optional(),
    avatar: z.string().trim().optional().nullable(),
    status: z.enum(['ACTIVE', 'INVITED', 'SUSPENDED']).optional(),
  }),
});

module.exports = { list: paginationQuery, create, update };
