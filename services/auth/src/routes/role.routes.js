'use strict';

const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');
const {
  listRoles, getRolesForSync, getRole, createRole, updateRole, deleteRole,
  setRolePermissions, listPermissions, createPermission, updatePermission, deletePermission,
} = require('../controllers/role.controller');

const router = express.Router();

// ── Public sync endpoint (authenticated, not admin-only) ───────────────────
router.get('/sync', authenticate, getRolesForSync);

// ── All other routes require auth ──────────────────────────────────────────
router.use(authenticate);

// ── Permissions sub-resource ───────────────────────────────────────────────
router.get('/permissions', listPermissions);

router.post('/permissions', requireAdmin, [
  body('name').trim().notEmpty().withMessage('Permission name required'),
  body('resource').trim().notEmpty().withMessage('Resource required'),
  body('action').trim().notEmpty().withMessage('Action required'),
  body('description').optional().trim(),
], validate, createPermission);

router.put('/permissions/:id', requireAdmin, [
  param('id').isUUID(),
  body('name').optional().trim().notEmpty(),
  body('resource').optional().trim().notEmpty(),
  body('action').optional().trim().notEmpty(),
  body('description').optional().trim(),
], validate, updatePermission);

router.delete('/permissions/:id', requireAdmin, [param('id').isUUID()], validate, deletePermission);

// ── Role CRUD ──────────────────────────────────────────────────────────────
router.get('/', listRoles);

router.get('/:id', [param('id').isUUID()], validate, getRole);

router.post('/', requireAdmin, [
  body('name').trim().notEmpty().withMessage('Role name required'),
  body('description').optional().trim(),
  body('permissionIds').optional().isArray(),
], validate, createRole);

router.put('/:id', requireAdmin, [
  param('id').isUUID(),
  body('name').optional().trim().notEmpty(),
  body('description').optional().trim(),
], validate, updateRole);

router.delete('/:id', requireAdmin, [param('id').isUUID()], validate, deleteRole);

// ── Role permissions matrix ────────────────────────────────────────────────
router.put('/:id/permissions', requireAdmin, [
  param('id').isUUID(),
  body('permissionIds').isArray().withMessage('permissionIds must be an array'),
], validate, setRolePermissions);

module.exports = router;