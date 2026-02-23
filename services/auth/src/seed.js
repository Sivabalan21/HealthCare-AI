'use strict';

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const ROLES = [
  { name: 'Admin', description: 'System administrator with full access', isSystem: true },
  { name: 'Doctor', description: 'Licensed physician', isSystem: true },
  { name: 'Senior Doctor', description: 'Senior physician with approval authority', isSystem: true },
  { name: 'Nurse', description: 'Registered nurse', isSystem: true },
  { name: 'Billing', description: 'Billing and claims staff', isSystem: true },
  { name: 'Radiologist', description: 'Medical imaging specialist', isSystem: true },
];

const PERMISSIONS = [
  // Patient module
  { name: 'patient:create', resource: 'patient', action: 'create', description: 'Create patient records' },
  { name: 'patient:read', resource: 'patient', action: 'read', description: 'View patient records' },
  { name: 'patient:update', resource: 'patient', action: 'update', description: 'Update patient records' },
  { name: 'patient:delete', resource: 'patient', action: 'delete', description: 'Soft delete patient records' },
  // Appointment module
  { name: 'appointment:create', resource: 'appointment', action: 'create', description: 'Book appointments' },
  { name: 'appointment:read', resource: 'appointment', action: 'read', description: 'View appointments' },
  { name: 'appointment:update', resource: 'appointment', action: 'update', description: 'Modify appointments' },
  { name: 'appointment:cancel', resource: 'appointment', action: 'cancel', description: 'Cancel appointments' },
  // Clinical module
  { name: 'clinical:create', resource: 'clinical', action: 'create', description: 'Create clinical notes' },
  { name: 'clinical:read', resource: 'clinical', action: 'read', description: 'View clinical notes' },
  { name: 'clinical:update', resource: 'clinical', action: 'update', description: 'Edit clinical notes' },
  // Lab module
  { name: 'lab:create', resource: 'lab', action: 'create', description: 'Submit lab results' },
  { name: 'lab:read', resource: 'lab', action: 'read', description: 'View lab results' },
  // Imaging module
  { name: 'imaging:create', resource: 'imaging', action: 'create', description: 'Upload medical images' },
  { name: 'imaging:read', resource: 'imaging', action: 'read', description: 'View medical images' },
  { name: 'imaging:analyze', resource: 'imaging', action: 'analyze', description: 'Run AI image analysis' },
  // Billing module
  { name: 'billing:create', resource: 'billing', action: 'create', description: 'Create invoices' },
  { name: 'billing:read', resource: 'billing', action: 'read', description: 'View billing records' },
  { name: 'billing:override', resource: 'billing', action: 'override', description: 'Override billing decisions' },
  // Alerts module
  { name: 'alerts:read', resource: 'alerts', action: 'read', description: 'View patient alerts' },
  { name: 'alerts:acknowledge', resource: 'alerts', action: 'acknowledge', description: 'Acknowledge alerts' },
  // RAG module
  { name: 'rag:query', resource: 'rag', action: 'query', description: 'Query clinical knowledge base' },
  { name: 'rag:upload', resource: 'rag', action: 'upload', description: 'Upload clinical guidelines' },
  // Admin module
  { name: 'admin:users', resource: 'admin', action: 'users', description: 'Manage users' },
  { name: 'admin:roles', resource: 'admin', action: 'roles', description: 'Manage roles' },
  { name: 'admin:audit', resource: 'admin', action: 'audit', description: 'View audit logs' },
];

const ROLE_PERMISSION_MAP = {
  Admin: PERMISSIONS.map((p) => p.name),
  Doctor: [
    'patient:create', 'patient:read', 'patient:update',
    'appointment:create', 'appointment:read', 'appointment:update', 'appointment:cancel',
    'clinical:create', 'clinical:read', 'clinical:update',
    'lab:read', 'imaging:read', 'imaging:analyze',
    'alerts:read', 'alerts:acknowledge',
    'rag:query',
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
  ],
  Nurse: [
    'patient:create', 'patient:read', 'patient:update',
    'appointment:create', 'appointment:read', 'appointment:update',
    'clinical:read',
    'lab:create', 'lab:read',
    'alerts:read',
  ],
  Billing: [
    'patient:read',
    'billing:create', 'billing:read', 'billing:override',
    'appointment:read',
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
      update: {},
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
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }
  console.log('✓ Role permissions assigned');

  // Create default admin user
  console.log('Creating admin user...');
  const adminPasswordHash = await bcrypt.hash('Admin@123456', 12);
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@healthcare.local' },
    update: {},
    create: {
      email: 'admin@healthcare.local',
      passwordHash: adminPasswordHash,
      firstName: 'System',
      lastName: 'Administrator',
      isActive: true,
      userRoles: { create: [{ roleId: roleMap['Admin'] }] },
    },
  });
  console.log(`✓ Admin user: admin@healthcare.local / Admin@123456`);

  // Create sample doctor
  const doctorPasswordHash = await bcrypt.hash('Doctor@123456', 12);
  await prisma.user.upsert({
    where: { email: 'doctor@healthcare.local' },
    update: {},
    create: {
      email: 'doctor@healthcare.local',
      passwordHash: doctorPasswordHash,
      firstName: 'John',
      lastName: 'Smith',
      isActive: true,
      userRoles: { create: [{ roleId: roleMap['Doctor'] }] },
    },
  });
  console.log(`✓ Doctor user: doctor@healthcare.local / Doctor@123456`);

  // Create sample senior doctor
  const seniorDrHash = await bcrypt.hash('SeniorDoc@123456', 12);
  await prisma.user.upsert({
    where: { email: 'seniordoctor@healthcare.local' },
    update: {},
    create: {
      email: 'seniordoctor@healthcare.local',
      passwordHash: seniorDrHash,
      firstName: 'Sarah',
      lastName: 'Johnson',
      isActive: true,
      userRoles: { create: [{ roleId: roleMap['Senior Doctor'] }] },
    },
  });
  console.log(`✓ Senior Doctor: seniordoctor@healthcare.local / SeniorDoc@123456`);

  // Create sample nurse
  const nurseHash = await bcrypt.hash('Nurse@123456', 12);
  await prisma.user.upsert({
    where: { email: 'nurse@healthcare.local' },
    update: {},
    create: {
      email: 'nurse@healthcare.local',
      passwordHash: nurseHash,
      firstName: 'Emily',
      lastName: 'Davis',
      isActive: true,
      userRoles: { create: [{ roleId: roleMap['Nurse'] }] },
    },
  });
  console.log(`✓ Nurse user: nurse@healthcare.local / Nurse@123456`);

  // Create sample billing user
  const billingHash = await bcrypt.hash('Billing@123456', 12);
  await prisma.user.upsert({
    where: { email: 'billing@healthcare.local' },
    update: {},
    create: {
      email: 'billing@healthcare.local',
      passwordHash: billingHash,
      firstName: 'Michael',
      lastName: 'Brown',
      isActive: true,
      userRoles: { create: [{ roleId: roleMap['Billing'] }] },
    },
  });
  console.log(`✓ Billing user: billing@healthcare.local / Billing@123456`);

  // Create sample radiologist
  const radioHash = await bcrypt.hash('Radiology@123456', 12);
  await prisma.user.upsert({
    where: { email: 'radiologist@healthcare.local' },
    update: {},
    create: {
      email: 'radiologist@healthcare.local',
      passwordHash: radioHash,
      firstName: 'Lisa',
      lastName: 'Wilson',
      isActive: true,
      userRoles: { create: [{ roleId: roleMap['Radiologist'] }] },
    },
  });
  console.log(`✓ Radiologist: radiologist@healthcare.local / Radiology@123456`);

  console.log('\n✅ Auth service seed complete!');
  console.log('\nDefault credentials:');
  console.log('  Admin:         admin@healthcare.local / Admin@123456');
  console.log('  Doctor:        doctor@healthcare.local / Doctor@123456');
  console.log('  Senior Doctor: seniordoctor@healthcare.local / SeniorDoc@123456');
  console.log('  Nurse:         nurse@healthcare.local / Nurse@123456');
  console.log('  Billing:       billing@healthcare.local / Billing@123456');
  console.log('  Radiologist:   radiologist@healthcare.local / Radiology@123456');
}

seed()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
