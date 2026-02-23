'use strict';

const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');
const { listRoles, getRolesForSync, getRole, createRole, listPermissions } = require('../controllers/role.controller');

const router = express.Router();

// VibeFlow sync endpoint - requires auth but not admin (used by VibeFlow integration)
router.get('/sync', authenticate, getRolesForSync);

router.use(authenticate);

router.get('/', listRoles);
router.get('/permissions', listPermissions);
router.get('/:id', [param('id').isUUID()], validate, getRole);

router.post('/', requireAdmin, [
  body('name').trim().notEmpty().withMessage('Role name required'),
  body('description').optional().trim(),
  body('permissionIds').optional().isArray(),
], validate, createRole);

module.exports = router;
