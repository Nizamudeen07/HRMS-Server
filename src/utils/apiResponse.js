const success = (res, message, data = {}, statusCode = 200) =>
  res.status(statusCode).json({ success: true, message, data, errors: [] });

const failure = (res, message, errors = [], statusCode = 500) =>
  res.status(statusCode).json({ success: false, message, data: {}, errors });

module.exports = { success, failure };
