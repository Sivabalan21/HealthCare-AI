'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');
const { createUser, listUsers, getUser, updateUser, unlockUser, getAuditLogs, deleteUser, resetPassword } = require('../controllers/user.controller');

const router = express.Router();

router.use(authenticate);

router.post('/', requireAdmin, [
  body('email').isEmail().withMessage('Valid email required'),
  body('firstName').trim().notEmpty().withMessage('First name required'),
  body('lastName').trim().notEmpty().withMessage('Last name required'),
  body('password').optional().isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('roleNames').optional().isArray(),
], validate, createUser);

router.get('/', requireAdmin, [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
], validate, listUsers);

router.get('/audit-logs', requireAdmin, getAuditLogs);

router.get('/:id', [param('id').isUUID()], validate, getUser);

router.patch('/:id', requireAdmin, [
  param('id').isUUID(),
  body('firstName').optional().trim().notEmpty(),
  body('lastName').optional().trim().notEmpty(),
  body('isActive').optional().isBoolean(),
  body('roleNames').optional().isArray(),
], validate, updateUser);

router.post('/:id/unlock', requireAdmin, [param('id').isUUID()], validate, unlockUser);

router.delete('/:id', requireAdmin, [param('id').isUUID()], validate, deleteUser);

router.post('/:id/reset-password', requireAdmin, [
  param('id').isUUID(),
  body('newPassword').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
], validate, resetPassword);

module.exports = router;