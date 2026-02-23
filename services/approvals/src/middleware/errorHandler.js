'use strict';
const logger = require('../utils/logger');
class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}
function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) logger.error('Error:', { message: err.message, stack: err.stack });
  else logger.warn('Error:', { message: err.message, statusCode });
  if (err.code === 'P2002') return res.status(409).json({ error: 'Duplicate record.', code: 'DUPLICATE_ENTRY' });
  if (err.code === 'P2025') return res.status(404).json({ error: 'Record not found.', code: 'NOT_FOUND' });
  if (err.isOperational) return res.status(statusCode).json({ error: err.message, code: err.code });
  return res.status(500).json({ error: 'Internal error.', code: 'INTERNAL_ERROR' });
}
module.exports = { AppError, errorHandler };
