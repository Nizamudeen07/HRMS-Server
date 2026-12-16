const { Prisma } = require('@prisma/client');
const { StatusCodes } = require('http-status-codes');
const multer = require('multer');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const notFound = (req, _res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, StatusCodes.NOT_FOUND));
};

const sendError = (res, status, message, details = [], req = {}) =>
  res.status(status).json({
    success: false,
    message,
    status,
    details,
    errors: details,
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });

const errorMiddleware = (error, req, res, _next) => {
  logger.error({
    requestId: req?.requestId,
    method: req?.method,
    url: req?.originalUrl,
    message: error.message,
    stack: error.stack,
  });

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return sendError(
        res,
        StatusCodes.CONFLICT,
        'A record with the provided unique value already exists',
        [{ field: error.meta?.target, message: 'Already exists' }],
        req
      );
    }
    if (error.code === 'P2025') {
      return sendError(res, StatusCodes.NOT_FOUND, 'Requested resource was not found', [], req);
    }
    if (error.code === 'P2003') {
      return sendError(
        res,
        StatusCodes.BAD_REQUEST,
        'Invalid reference: related record does not exist',
        [{ field: error.meta?.field_name, message: 'Foreign key constraint failed' }],
        req
      );
    }
  }

  if (error instanceof multer.MulterError) {
    return sendError(res, StatusCodes.BAD_REQUEST, error.message, [{ field: error.field, message: error.code }], req);
  }

  if (error.type === 'entity.parse.failed' || error instanceof SyntaxError) {
    return sendError(res, StatusCodes.BAD_REQUEST, 'Malformed JSON request body', [], req);
  }

  if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    return sendError(res, StatusCodes.UNAUTHORIZED, 'Invalid or expired authentication token', [], req);
  }

  const statusCode = error.statusCode || StatusCodes.INTERNAL_SERVER_ERROR;
  const message = error.isOperational ? error.message : 'Internal server error';
  const details = error.errors || [];
  return sendError(res, statusCode, message, details, req);
};

module.exports = { notFound, errorMiddleware };
