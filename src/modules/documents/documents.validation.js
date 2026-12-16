const { z } = require('zod');

const createDocument = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(200),
    category: z.string().trim().min(1).max(100).default('Policy'),
    version: z.string().trim().max(30).default('1.0'),
    content: z.string().trim().max(10000).optional().nullable(),
    mandatory: z.coerce.boolean().default(true),
  }),
});

const createCourse = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(200),
    category: z.string().trim().min(1).max(100).default('Compliance'),
    instructor: z.string().trim().min(2).max(120).default('HR Learning Team'),
    durationMins: z.coerce.number().int().min(1).max(2000).default(45),
    description: z.string().trim().max(4000).optional().nullable(),
    mandatory: z.coerce.boolean().default(false),
  }),
});

const updateCourseProgress = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    progress: z.coerce.number().int().min(0).max(100),
  }),
});

const idParam = z.object({
  params: z.object({ id: z.string().uuid() }),
});

module.exports = { createDocument, createCourse, updateCourseProgress, idParam };
