const { z } = require('zod');

const CANDIDATE_STAGES = ['Applied', 'Screening', 'Interview', 'Offer', 'Hired', 'Rejected'];

const createJob = z.object({
  body: z.object({
    title: z.string().trim().min(2).max(150),
    department: z.string().trim().min(1).max(100),
    location: z.string().trim().max(100).default('Remote'),
    type: z.string().trim().max(50).default('Full-Time'),
    openings: z.coerce.number().int().min(1).default(1),
    description: z.string().trim().max(4000).optional().default(''),
    status: z.enum(['Open', 'Closed', 'Paused']).default('Open'),
  }),
});

const listCandidates = z.object({
  query: z.object({
    stage: z.enum(CANDIDATE_STAGES).optional(),
    role: z.string().trim().optional(),
  }),
});

const createCandidate = z.object({
  body: z.object({
    jobPostingId: z.string().uuid().optional().nullable(),
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().transform((v) => v.toLowerCase()),
    phone: z.string().trim().max(30).optional().nullable(),
    role: z.string().trim().min(2).max(150),
    experience: z.union([z.string().trim(), z.number()]).optional().default('0 years'),
    stage: z.enum(CANDIDATE_STAGES).default('Applied'),
    score: z.coerce.number().int().min(0).max(100).default(0),
  }),
});

const updateCandidateStage = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    stage: z.enum(CANDIDATE_STAGES),
  }),
});

module.exports = { CANDIDATE_STAGES, createJob, listCandidates, createCandidate, updateCandidateStage };
