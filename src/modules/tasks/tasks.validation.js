const { z } = require('zod');

const TASK_STATUSES = ['To Do', 'In Progress', 'Review', 'Done'];
const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

const listTasks = z.object({
  query: z.object({
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
  }),
});

const createTask = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).optional().nullable(),
    assignee: z.string().trim().optional().nullable(),
    assigneeId: z.string().uuid().optional().nullable(),
    priority: z.enum(TASK_PRIORITIES).default('Medium'),
    status: z.enum(TASK_STATUSES).default('To Do'),
    dueDate: z.string().trim().optional().nullable(),
  }),
});

const updateTaskStatus = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    status: z.enum(TASK_STATUSES),
  }),
});

const idParam = z.object({
  params: z.object({ id: z.string().uuid() }),
});

module.exports = { TASK_STATUSES, TASK_PRIORITIES, listTasks, createTask, updateTaskStatus, idParam };
