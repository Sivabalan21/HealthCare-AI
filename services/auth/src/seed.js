'use strict';

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const ROLES = [
  { name: 'Admin',         description: 'System administrator with full access',        isSystem: true },
  { name: 'Doctor',        description: 'Licensed physician',                            isSystem: true },
  { name: 'Senior Doctor', description: 'Senior physician with approval authority',      isSystem: true },
  { name: 'Nurse',         description: 'Registered nurse',                              isSystem: true },
  { name: 'Billing',       description: 'Billing and claims staff',                      isSystem: true },
  { name: 'Radiologist',   description: 'Medical imaging specialist',                    isSystem: true },
];

const PERMISSIONS = [
  // Patient
  { name: 'patient:create',  resource: 'patient',  action: 'create',  description: 'Create patient records' },
  { name: 'patient:read',    resource: 'patient',  action: 'read',    description: 'View patient records' },
  { name: 'patient:update',  resource: 'patient',  action: 'update',  description: 'Update patient records' },
  { name: 'patient:delete',  resource: 'patient',  action: 'delete',  description: 'Soft delete patient records' },
  // Appointment
  { name: 'appointment:create', resource: 'appointment', action: 'create', description: 'Book appointments' },
  { name: 'appointment:read',   resource: 'appointment', action: 'read',   description: 'View appointments' },
  { name: 'appointment:update', resource: 'appointment', action: 'update', description: 'Modify appointments' },
  { name: 'appointment:cancel', resource: 'appointment', action: 'cancel', description: 'Cancel appointments' },
  // Clinical
  { name: 'clinical:create', resource: 'clinical', action: 'create', description: 'Create clinical notes' },
  { name: 'clinical:read',   resource: 'clinical', action: 'read',   description: 'View clinical notes' },
  { name: 'clinical:update', resource: 'clinical', action: 'update', description: 'Edit clinical notes' },
  // Lab
  { name: 'lab:create', resource: 'lab', action: 'create', description: 'Submit lab results' },
  { name: 'lab:read',   resource: 'lab', action: 'read',   description: 'View lab results' },
  // Imaging
  { name: 'imaging:create',  resource: 'imaging', action: 'create',  description: 'Upload medical images' },
  { name: 'imaging:read',    resource: 'imaging', action: 'read',    description: 'View medical images' },
  { name: 'imaging:analyze', resource: 'imaging', action: 'analyze', description: 'Run AI image analysis' },
  // Billing
  { name: 'billing:create',   resource: 'billing', action: 'create',   description: 'Create invoices' },
  { name: 'billing:read',     resource: 'billing', action: 'read',     description: 'View billing records' },
  { name: 'billing:override', resource: 'billing', action: 'override', description: 'Override billing decisions' },
  // Alerts
  { name: 'alerts:read',        resource: 'alerts', action: 'read',        description: 'View patient alerts' },
  { name: 'alerts:acknowledge', resource: 'alerts', action: 'acknowledge', description: 'Acknowledge alerts' },
  // Knowledge Base (RAG)
  { name: 'rag:query',  resource: 'rag', action: 'query',  description: 'Query clinical knowledge base' },
  { name: 'rag:upload', resource: 'rag', action: 'upload', description: 'Upload clinical guidelines' },
  // Discharge
  { name: 'discharge:read',      resource: 'discharge', action: 'read',      description: 'View discharge summaries' },
  { name: 'discharge:write',     resource: 'discharge', action: 'write',     description: 'Create discharge summaries' },
  { name: 'discharge:follow_up', resource: 'discharge', action: 'follow_up', description: 'Schedule follow-up appointments' },
  // Feedback (VibeFlow integration)
  { name: 'feedback:read',  resource: 'feedback', action: 'read',  description: 'View patient feedback dashboard' },
  { name: 'feedback:send',  resource: 'feedback', action: 'send',  description: 'Send feedback link to patients' },
  // Admin
  { name: 'admin:users', resource: 'admin', action: 'users', description: 'Manage users' },
  { name: 'admin:roles', resource: 'admin', action: 'roles', description: 'Manage roles' },
  { name: 'admin:audit', resource: 'admin', action: 'audit', description: 'View audit logs' },
];

const ROLE_PERMISSION_MAP = {
  Admin: PERMISSIONS.map((p) => p.name), // Admin gets everything

  Doctor: [
    'patient:create', 'patient:read', 'patient:update',
    'appointment:create', 'appointment:read', 'appointment:update', 'appointment:cancel',
    'clinical:create', 'clinical:read', 'clinical:update',
    'lab:read', 'imaging:read', 'imaging:analyze',
    'alerts:read', 'alerts:acknowledge',
    'rag:query',
    'discharge:read', 'discharge:write', 'discharge:follow_up',
    'feedback:send',
  ],

  'Senior Doctor': [
    'patient:create', 'patient:read', 'patient:update', 'patient:delete',
    'appointment:create', 'appointment:read', 'appointment:update', 'appointment:cancel',
    'clinical:create', 'clinical:read', 'clinical:update',
    'lab:create', 'lab:read',
    'imaging:create', 'imaging:read', 'imaging:analyze',
    'billing:read',
    'alerts:read', 'alerts:acknowledge',
    'rag:query', 'rag:upload',
    'discharge:read', 'discharge:write', 'discharge:follow_up',
    'feedback:read', 'feedback:send',
  ],

  Nurse: [
    'patient:create', 'patient:read', 'patient:update',
    'appointment:create', 'appointment:read', 'appointment:update',
    'clinical:read',
    'lab:create', 'lab:read',
    'alerts:read',
    'discharge:read',
  ],

  Billing: [
    'patient:read',
    'billing:create', 'billing:read', 'billing:override',
    'appointment:read',
    'discharge:read',
  ],

  Radiologist: [
    'patient:read',
    'imaging:create', 'imaging:read', 'imaging:analyze',
    'lab:read',
  ],
};

async function seed() {
  console.log('🌱 Starting auth service seed...');

  // Create permissions
  console.log('Creating permissions...');
  const permissionMap = {};
  for (const perm of PERMISSIONS) {
    const created = await prisma.permission.upsert({
      where: { name: perm.name },
      update: { description: perm.description },
      create: perm,
    });
    permissionMap[created.name] = created.id;
  }
  console.log(`✓ ${PERMISSIONS.length} permissions created`);

  // Create roles
  console.log('Creating roles...');
  const roleMap = {};
  for (const role of ROLES) {
    const created = await prisma.role.upsert({
      where: { name: role.name },
      update: {},
      create: role,
    });
    roleMap[created.name] = created.id;
  }
  console.log(`✓ ${ROLES.length} roles created`);

  // Assign permissions to roles
  console.log('Assigning permissions to roles...');
  for (const [roleName, permNames] of Object.entries(ROLE_PERMISSION_MAP)) {
    const roleId = roleMap[roleName];
    for (const permName of permNames) {
      const permissionId = permissionMap[permName];
      if (!permissionId) { console.warn(`  ⚠ Permission not found: ${permName}`); continue; }
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }
  console.log('✓ Role permissions assigned');

  // ── Default users ──────────────────────────────────────────────────────────
  console.log('Creating users...');

  const users = [
    { email: 'admin@healthcare.local',       pass: 'Admin@123456',      first: 'System',  last: 'Administrator', role: 'Admin' },
    { email: 'doctor@healthcare.local',      pass: 'Doctor@123456',     first: 'John',    last: 'Smith',         role: 'Doctor' },
    { email: 'seniordoctor@healthcare.local',pass: 'SeniorDoc@123456',  first: 'Sarah',   last: 'Johnson',       role: 'Senior Doctor' },
    { email: 'nurse@healthcare.local',       pass: 'Nurse@123456',      first: 'Emily',   last: 'Davis',         role: 'Nurse' },
    { email: 'billing@healthcare.local',     pass: 'Billing@123456',    first: 'Michael', last: 'Brown',         role: 'Billing' },
    { email: 'radiologist@healthcare.local', pass: 'Radiology@123456',  first: 'Lisa',    last: 'Wilson',        role: 'Radiologist' },
  ];

  for (const u of users) {
    const hash = await bcrypt.hash(u.pass, 12);
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        passwordHash: hash,
        firstName: u.first,
        lastName: u.last,
        isActive: true,
        userRoles: { create: [{ roleId: roleMap[u.role] }] },
      },
    });
    console.log(`  ✓ ${u.role}: ${u.email} / ${u.pass}`);
  }

  console.log('\n✅ Auth service seed complete!');
  console.log('\nDefault credentials:');
  console.log('  Admin:         admin@healthcare.local        / Admin@123456');
  console.log('  Doctor:        doctor@healthcare.local       / Doctor@123456');
  console.log('  Senior Doctor: seniordoctor@healthcare.local / SeniorDoc@123456');
  console.log('  Nurse:         nurse@healthcare.local        / Nurse@123456');
  console.log('  Billing:       billing@healthcare.local      / Billing@123456');
  console.log('  Radiologist:   radiologist@healthcare.local  / Radiology@123456');
}

seed()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());