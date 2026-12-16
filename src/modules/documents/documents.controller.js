const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const documentsService = require('./documents.service');

const listDocuments = asyncHandler(async (req, res) => {
  const docs = await documentsService.listDocuments(req.user);
  res.status(StatusCodes.OK).json(docs);
});

const createDocument = asyncHandler(async (req, res) => {
  const doc = await documentsService.createDocument(req.validated.body, req.file, req.user);
  res.status(StatusCodes.CREATED).json(doc);
});

const acknowledgeDocument = asyncHandler(async (req, res) => {
  const doc = await documentsService.acknowledgeDocument(req.params.id, req.user);
  res.status(StatusCodes.OK).json(doc);
});

const listCourses = asyncHandler(async (req, res) => {
  const courses = await documentsService.listCourses(req.user);
  res.status(StatusCodes.OK).json(courses);
});

const createCourse = asyncHandler(async (req, res) => {
  const course = await documentsService.createCourse(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(course);
});

const updateCourseProgress = asyncHandler(async (req, res) => {
  const course = await documentsService.updateCourseProgress(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(course);
});

module.exports = {
  listDocuments,
  createDocument,
  acknowledgeDocument,
  listCourses,
  createCourse,
  updateCourseProgress,
};
