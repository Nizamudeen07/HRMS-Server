const { z } = require('zod');

const uuidParam = z.object({
  params: z.object({ id: z.uuid() }),
});

const paginationQuery = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    search: z.string().trim().optional(),
  }),
});

module.exports = { uuidParam, paginationQuery };
