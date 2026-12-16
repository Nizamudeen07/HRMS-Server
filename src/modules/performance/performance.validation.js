const { z } = require('zod');

const GOAL_STATUSES = ['In Progress', 'On Track', 'Exceeding', 'Completed'];

const createGoal = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(200),
    owner: z.string().trim().min(1).max(120).optional(),
    ownerId: z.string().uuid().optional(),
    department: z.string().trim().min(1).max(100).default('General'),
    cycle: z.string().trim().min(2).max(60),
    progress: z.coerce.number().int().min(0).max(100).default(0),
    rating: z.coerce.number().min(0).max(5).optional().nullable(),
    status: z.enum(GOAL_STATUSES).default('In Progress'),
  }),
});

const updateGoal = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    progress: z.coerce.number().int().min(0).max(100).optional(),
    rating: z.coerce.number().min(0).max(5).optional().nullable(),
    status: z.enum(GOAL_STATUSES).optional(),
  }),
});

const createFeedback = z.object({
  body: z.object({
    to: z.string().trim().min(1, 'Recipient is required').max(150),
    type: z.string().trim().min(2).max(60).default('Peer'),
    comment: z.string().trim().min(2, 'Comment is required').max(2000),
  }),
});

module.exports = { GOAL_STATUSES, createGoal, updateGoal, createFeedback };
