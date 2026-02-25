'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/** GET /api/auth/roles */
async function listRoles(req, res) {
  const roles = await prisma.role.findMany({
    include: {
      rolePermissions: { include: { permission: true } },
      _count: { select: { userRoles: true } },
    },
    orderBy: { name: 'asc' },
  });
  return res.json({
    data: roles.map((r) => ({
      id: r.id, name: r.name, description: r.description,
      isSystem: r.isSystem, createdAt: r.createdAt,
      userCount: r._count.userRoles,
      permissions: r.rolePermissions.map((rp) => ({
        id: rp.permission.id, name: rp.permission.name,
        resource: rp.permission.resource, action: rp.permission.action,
        description: rp.permission.description,
      })),
    })),
  });
}

/** GET /api/auth/roles/sync — lightweight for integrations */
async function getRolesForSync(req, res) {
  const roles = await prisma.role.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return res.json({ roles });
}

/** GET /api/auth/roles/:id */
async function getRole(req, res) {
  const role = await prisma.role.findUnique({
    where: { id: req.params.id },
    include: {
      rolePermissions: { include: { permission: true } },
      _count: { select: { userRoles: true } },
    },
  });
  if (!role) throw new AppError('Role not found.', 404, 'NOT_FOUND');
  return res.json({
    id: role.id, name: role.name, description: role.description,
    isSystem: role.isSystem, createdAt: role.createdAt,
    userCount: role._count.userRoles,
    permissions: role.rolePermissions.map((rp) => rp.permission),
  });
}

/** POST /api/auth/roles */
async function createRole(req, res) {
  const { name, description, permissionIds } = req.body;
  const existing = await prisma.role.findUnique({ where: { name } });
  if (existing) throw new AppError('Role name already exists.', 409, 'DUPLICATE_ENTRY');

  const role = await prisma.role.create({
    data: {
      name, description,
      rolePermissions: permissionIds?.length
        ? { create: permissionIds.map((pid) => ({ permissionId: pid })) }
        : undefined,
    },
    include: { rolePermissions: { include: { permission: true } } },
  });

  logger.info('Role created', { by: req.user.userId, role: role.id });
  return res.status(201).json({
    id: role.id, name: role.name, description: role.description,
    isSystem: role.isSystem,
    permissions: role.rolePermissions.map((rp) => rp.permission),
  });
}

/** PUT /api/auth/roles/:id */
async function updateRole(req, res) {
  const { name, description } = req.body;
  const role = await prisma.role.findUnique({ where: { id: req.params.id } });
  if (!role) throw new AppError('Role not found.', 404, 'NOT_FOUND');
  if (role.isSystem && name && name !== role.name) {
    throw new AppError('Cannot rename a system role.', 400, 'SYSTEM_ROLE');
  }

  const updated = await prisma.role.update({
    where: { id: req.params.id },
    data: {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
    },
    include: { rolePermissions: { include: { permission: true } }, _count: { select: { userRoles: true } } },
  });

  logger.info('Role updated', { by: req.user.userId, role: req.params.id });
  return res.json({
    id: updated.id, name: updated.name, description: updated.description,
    isSystem: updated.isSystem, userCount: updated._count.userRoles,
    permissions: updated.rolePermissions.map((rp) => rp.permission),
  });
}

/** DELETE /api/auth/roles/:id */
async function deleteRole(req, res) {
  const role = await prisma.role.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { userRoles: true } } },
  });
  if (!role) throw new AppError('Role not found.', 404, 'NOT_FOUND');
  if (role.isSystem) throw new AppError('System roles cannot be deleted.', 400, 'SYSTEM_ROLE');
  if (role._count.userRoles > 0) {
    throw new AppError(`Cannot delete — ${role._count.userRoles} user(s) have this role. Reassign them first.`, 400, 'ROLE_IN_USE');
  }

  await prisma.role.delete({ where: { id: req.params.id } });
  logger.info('Role deleted', { by: req.user.userId, role: req.params.id });
  return res.json({ message: 'Role deleted.' });
}

/** PUT /api/auth/roles/:id/permissions — replace all permissions for a role */
async function setRolePermissions(req, res) {
  const { permissionIds } = req.body; // full replacement array
  const role = await prisma.role.findUnique({ where: { id: req.params.id } });
  if (!role) throw new AppError('Role not found.', 404, 'NOT_FOUND');

  // Validate all permission IDs exist
  if (permissionIds.length) {
    const found = await prisma.permission.findMany({ where: { id: { in: permissionIds } } });
    if (found.length !== permissionIds.length) {
      throw new AppError('One or more permission IDs are invalid.', 400, 'INVALID_PERMISSIONS');
    }
  }

  // Replace
  await prisma.rolePermission.deleteMany({ where: { roleId: req.params.id } });
  if (permissionIds.length) {
    await prisma.rolePermission.createMany({
      data: permissionIds.map((pid) => ({ roleId: req.params.id, permissionId: pid })),
    });
  }

  const updated = await prisma.role.findUnique({
    where: { id: req.params.id },
    include: { rolePermissions: { include: { permission: true } } },
  });

  logger.info('Role permissions updated', { by: req.user.userId, role: req.params.id, count: permissionIds.length });
  return res.json({
    id: updated.id, name: updated.name,
    permissions: updated.rolePermissions.map((rp) => rp.permission),
  });
}

/** GET /api/auth/roles/permissions — list all permissions */
async function listPermissions(req, res) {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ resource: 'asc' }, { action: 'asc' }],
  });
  return res.json({ data: permissions });
}

/** POST /api/auth/roles/permissions — create new permission */
async function createPermission(req, res) {
  const { name, resource, action, description } = req.body;
  const existing = await prisma.permission.findUnique({ where: { name } });
  if (existing) throw new AppError('Permission name already exists.', 409, 'DUPLICATE_ENTRY');

  const permission = await prisma.permission.create({
    data: { name, resource, action, description },
  });

  logger.info('Permission created', { by: req.user.userId, permission: permission.id });
  return res.status(201).json(permission);
}

/** PUT /api/auth/roles/permissions/:id — edit permission */
async function updatePermission(req, res) {
  const { name, resource, action, description } = req.body;
  const permission = await prisma.permission.findUnique({ where: { id: req.params.id } });
  if (!permission) throw new AppError('Permission not found.', 404, 'NOT_FOUND');

  const updated = await prisma.permission.update({
    where: { id: req.params.id },
    data: {
      ...(name !== undefined && { name }),
      ...(resource !== undefined && { resource }),
      ...(action !== undefined && { action }),
      ...(description !== undefined && { description }),
    },
  });

  logger.info('Permission updated', { by: req.user.userId, permission: req.params.id });
  return res.json(updated);
}

/** DELETE /api/auth/roles/permissions/:id */
async function deletePermission(req, res) {
  const permission = await prisma.permission.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { rolePermissions: true } } },
  });
  if (!permission) throw new AppError('Permission not found.', 404, 'NOT_FOUND');
  if (permission._count.rolePermissions > 0) {
    throw new AppError(`Permission is assigned to ${permission._count.rolePermissions} role(s). Remove from roles first.`, 400, 'PERMISSION_IN_USE');
  }

  await prisma.permission.delete({ where: { id: req.params.id } });
  logger.info('Permission deleted', { by: req.user.userId, permission: req.params.id });
  return res.json({ message: 'Permission deleted.' });
}

module.exports = {
  listRoles, getRolesForSync, getRole, createRole, updateRole, deleteRole,
  setRolePermissions, listPermissions, createPermission, updatePermission, deletePermission,
};