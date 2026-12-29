const multer = require('multer');
const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');

function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error.';
  let details = err.details;

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = `File exceeds the maximum allowed size of ${env.uploads.maxFileSizeMb} MB.`;
    } else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Only a single file can be uploaded at a time using the "file" field.';
    } else {
      message = err.message;
    }
  } else if (err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    message = 'A record with this unique value already exists.';
  } else if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    statusCode = 400;
    message = 'Referenced resource does not exist.';
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON payload.';
  }

  if (statusCode >= 500 && !env.isTest) {
    console.error('[ERROR]', err);
  }

  const response = {
    success: false,
    message: statusCode >= 500 && env.nodeEnv === 'production' ? 'Internal server error.' : message,
  };

  if (details) {
    response.details = details;
  }

  res.status(statusCode).json(response);
}

module.exports = { notFoundHandler, errorHandler };
