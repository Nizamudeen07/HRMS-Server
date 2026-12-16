const { StatusCodes } = require('http-status-codes');
const AppError = require('../utils/AppError');

const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse({
    body: req.body,
    params: req.params,
    query: req.query,
  });

  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw new AppError('Validation failed', StatusCodes.BAD_REQUEST, errors);
  }

  req.validated = result.data;
  next();
};

module.exports = validate;
