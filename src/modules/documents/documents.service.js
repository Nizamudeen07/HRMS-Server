const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatDate } = require('../../utils/formatters');

const formatDocument = (doc, userId) => {
  const userAck = doc.acknowledgements?.find((a) => a.userId === userId);
  return {
    id: doc.id,
    title: doc.title,
    category: doc.category,
    version: doc.version,
    content: doc.content || '',
    filePath: doc.filePath || null,
    mandatory: doc.mandatory,
    publishedAt: formatDate(doc.publishedAt),
    acknowledged: Boolean(userAck),
    acknowledgedAt: userAck?.acknowledgedAt || null,
    acknowledgementCount: doc._count?.acknowledgements ?? doc.acknowledgements?.length ?? 0,
  };
};

const formatCourse = (course, userId) => {
  const enrollment = course.enrollments?.find((e) => e.userId === userId);
  const progress = enrollment?.progress ?? 0;
  return {
    id: course.id,
    title: course.title,
    category: course.category,
    instructor: course.instructor,
    durationMins: course.durationMins,
    description: course.description || '',
    mandatory: course.mandatory,
    progress,
    completed: progress >= 100 || Boolean(enrollment?.completedAt),
    completedAt: enrollment?.completedAt || null,
  };
};

const listDocuments = async (user) => {
  const docs = await prisma.policyDocument.findMany({
    where: { deletedAt: null },
    include: {
      acknowledgements: { where: { userId: user.id } },
      _count: { select: { acknowledgements: true } },
    },
    orderBy: { publishedAt: 'desc' },
  });
  return docs.map((d) => formatDocument(d, user.id));
};

const createDocument = async (payload, file, actor) => {
  const created = await prisma.policyDocument.create({
    data: {
      title: payload.title,
      category: payload.category,
      version: payload.version,
      content: payload.content || null,
      filePath: file?.path || null,
      mandatory: payload.mandatory,
    },
    include: {
      acknowledgements: true,
      _count: { select: { acknowledgements: true } },
    },
  });

  await audit({
    actorId: actor.id,
    action: 'document.create',
    entity: 'PolicyDocument',
    entityId: created.id,
  });

  return formatDocument(created, actor.id);
};

const acknowledgeDocument = async (documentId, user) => {
  const doc = await prisma.policyDocument.findFirst({ where: { id: documentId, deletedAt: null } });
  if (!doc) throw new AppError('Document not found', StatusCodes.NOT_FOUND);

  await prisma.documentAcknowledgement.upsert({
    where: { documentId_userId: { documentId, userId: user.id } },
    update: { acknowledgedAt: new Date() },
    create: { documentId, userId: user.id },
  });

  const updated = await prisma.policyDocument.findUnique({
    where: { id: documentId },
    include: {
      acknowledgements: { where: { userId: user.id } },
      _count: { select: { acknowledgements: true } },
    },
  });

  return formatDocument(updated, user.id);
};

const listCourses = async (user) => {
  const courses = await prisma.lmsCourse.findMany({
    where: { deletedAt: null },
    include: { enrollments: { where: { userId: user.id } } },
    orderBy: { createdAt: 'desc' },
  });
  return courses.map((c) => formatCourse(c, user.id));
};

const createCourse = async (payload, actor) => {
  const created = await prisma.lmsCourse.create({
    data: {
      title: payload.title,
      category: payload.category,
      instructor: payload.instructor,
      durationMins: payload.durationMins,
      description: payload.description || null,
      mandatory: payload.mandatory,
    },
    include: { enrollments: true },
  });

  await audit({
    actorId: actor.id,
    action: 'lms.course.create',
    entity: 'LmsCourse',
    entityId: created.id,
  });

  return formatCourse(created, actor.id);
};

const updateCourseProgress = async (courseId, { progress }, user) => {
  const course = await prisma.lmsCourse.findFirst({ where: { id: courseId, deletedAt: null } });
  if (!course) throw new AppError('Course not found', StatusCodes.NOT_FOUND);

  const completedAt = progress >= 100 ? new Date() : null;
  await prisma.lmsEnrollment.upsert({
    where: { courseId_userId: { courseId, userId: user.id } },
    update: { progress, completedAt },
    create: { courseId, userId: user.id, progress, completedAt },
  });

  const updated = await prisma.lmsCourse.findUnique({
    where: { id: courseId },
    include: { enrollments: { where: { userId: user.id } } },
  });

  return formatCourse(updated, user.id);
};

module.exports = {
  listDocuments,
  createDocument,
  acknowledgeDocument,
  listCourses,
  createCourse,
  updateCourseProgress,
};
