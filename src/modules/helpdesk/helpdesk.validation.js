const { z } = require('zod');

const TICKET_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];

const createTicket = z.object({
  body: z.object({
    category: z.string().trim().min(2).max(100).default('General HR'),
    subject: z.string().trim().min(3).max(200),
    description: z.string().trim().min(3).max(4000),
    priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
  }),
});

const updateTicket = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    status: z.enum(TICKET_STATUSES).optional(),
    resolution: z.string().trim().max(2000).optional().nullable(),
  }),
});

const createAnnouncement = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(200),
    content: z.string().trim().min(2).max(5000),
    category: z.string().trim().max(80).default('General'),
    priority: z.enum(['Low', 'Normal', 'High']).default('Normal'),
    pinned: z.coerce.boolean().default(false),
    department: z.string().trim().max(100).default('All'),
  }),
});

module.exports = { TICKET_STATUSES, createTicket, updateTicket, createAnnouncement };
