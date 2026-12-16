const { z } = require('zod');

const checklistItem = z.object({
  id: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).max(200),
  done: z.boolean().default(false),
});

const createOnboarding = z.object({
  body: z.object({
    employeeId: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(120),
    role: z.string().trim().min(2).max(100),
    department: z.string().trim().min(1).max(100),
    joiningDate: z.string().trim().min(1),
    buddy: z.string().trim().max(120).optional().nullable(),
    checklist: z.array(checklistItem).optional(),
  }),
});

const toggleChecklist = z.object({
  params: z.object({
    id: z.string().uuid(),
    itemId: z.string().trim().min(1),
  }),
  body: z
    .object({
      done: z.boolean().optional(),
    })
    .optional(),
});

const createOffboarding = z.object({
  body: z.object({
    employeeId: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(120),
    role: z.string().trim().min(2).max(100),
    department: z.string().trim().min(1).max(100),
    lastWorkingDay: z.string().trim().min(1),
    reason: z.string().trim().max(500).optional().nullable(),
    clearance: z.array(checklistItem).optional(),
  }),
});

module.exports = { createOnboarding, toggleChecklist, createOffboarding };
