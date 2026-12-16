const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatDate } = require('../../utils/formatters');

const formatJob = (job) => ({
  id: job.id,
  title: job.title,
  department: job.department,
  location: job.location,
  type: job.type,
  openings: job.openings,
  status: job.status,
  description: job.description || '',
  applicants: job._count?.candidates ?? job.candidates?.length ?? 0,
});

const formatCandidate = (c) => ({
  id: c.id,
  jobPostingId: c.jobPostingId || null,
  name: c.name,
  email: c.email,
  phone: c.phone || '',
  role: c.role,
  experience: c.experience,
  stage: c.stage,
  score: c.score,
  appliedAt: formatDate(c.appliedAt),
});

const listJobs = async () => {
  const jobs = await prisma.jobPosting.findMany({
    where: { deletedAt: null },
    include: { _count: { select: { candidates: { where: { deletedAt: null } } } } },
    orderBy: { createdAt: 'desc' },
  });
  return jobs.map(formatJob);
};

const createJob = async (payload, actor) => {
  const job = await prisma.jobPosting.create({
    data: {
      title: payload.title,
      department: payload.department,
      location: payload.location,
      type: payload.type,
      openings: payload.openings,
      description: payload.description || '',
      status: payload.status || 'Open',
    },
    include: { _count: { select: { candidates: true } } },
  });

  await audit({
    actorId: actor.id,
    action: 'recruitment.job.create',
    entity: 'JobPosting',
    entityId: job.id,
  });

  return formatJob(job);
};

const listCandidates = async (query) => {
  const where = { deletedAt: null };
  if (query.stage) where.stage = query.stage;
  if (query.role) where.role = { contains: query.role, mode: 'insensitive' };

  const candidates = await prisma.candidate.findMany({
    where,
    orderBy: { appliedAt: 'desc' },
  });
  return candidates.map(formatCandidate);
};

const createCandidate = async (payload, actor) => {
  let jobPostingId = payload.jobPostingId || null;
  if (!jobPostingId) {
    const matchingJob = await prisma.jobPosting.findFirst({
      where: { title: { equals: payload.role, mode: 'insensitive' }, deletedAt: null },
    });
    jobPostingId = matchingJob?.id || null;
  }

  const created = await prisma.candidate.create({
    data: {
      jobPostingId,
      name: payload.name,
      email: payload.email,
      phone: payload.phone || null,
      role: payload.role,
      experience: String(payload.experience ?? '0 years'),
      stage: payload.stage || 'Applied',
      score: payload.score || 0,
    },
  });

  await audit({
    actorId: actor.id,
    action: 'recruitment.candidate.create',
    entity: 'Candidate',
    entityId: created.id,
  });

  return formatCandidate(created);
};

const updateCandidateStage = async (id, { stage }, actor) => {
  const existing = await prisma.candidate.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Candidate not found', StatusCodes.NOT_FOUND);

  const updated = await prisma.candidate.update({
    where: { id },
    data: { stage },
  });

  await audit({
    actorId: actor.id,
    action: 'recruitment.candidate.stage',
    entity: 'Candidate',
    entityId: updated.id,
    metadata: { stage },
  });

  return formatCandidate(updated);
};

module.exports = { listJobs, createJob, listCandidates, createCandidate, updateCandidateStage };
