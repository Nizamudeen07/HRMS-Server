const { z } = require('zod');
const { paginationQuery } = require('../../validators/common.validation');

const body = z.object({
  userId: z.uuid(),
  title: z.string().min(2),
  message: z.string().min(2),
  type: z.string().min(2),
  metadata: z.record(z.string(), z.any()).optional(),
});

module.exports = {
  list: paginationQuery,
  create: z.object({ body }),
  update: z.object({ params: z.object({ id: z.uuid() }), body: body.partial().extend({ readAt: z.coerce.date().nullable().optional() }) }),
};
