'use strict';

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function seed() {
  console.log('🌱 Seeding notification templates...');

  const templates = [
    { name: 'CRITICAL_LAB_ALERT', type: 'ALERT', subject: 'Critical Lab Result Alert', body: 'A critical lab result requires immediate attention for patient reference {{entity_id}}.', variables: { entity_id: 'string' } },
    { name: 'HIGH_RISK_ALERT', type: 'ALERT', subject: 'High-Risk Patient Alert', body: 'A patient has been identified as high risk (score > 85). Immediate review required.', variables: {} },
    { name: 'APPROVAL_APPROVED', type: 'APPROVAL', subject: 'Action Approved', body: 'Your {{entity_type}} request has been approved.', variables: { entity_type: 'string' } },
    { name: 'APPROVAL_REJECTED', type: 'APPROVAL', subject: 'Action Rejected', body: 'Your {{entity_type}} request has been rejected. Please review and resubmit if necessary.', variables: { entity_type: 'string' } },
    { name: 'APPOINTMENT_REMINDER', type: 'REMINDER', subject: 'Appointment Reminder', body: 'You have an upcoming appointment scheduled.', variables: {} },
    { name: 'IMAGE_HIGH_RISK', type: 'ALERT', subject: 'Medical Image Review Required', body: 'AI analysis has flagged a medical image with high suspicious probability. Doctor confirmation required.', variables: {} },
  ];

  for (const t of templates) {
    await prisma.notificationTemplate.upsert({
      where: { name: t.name },
      update: {},
      create: t,
    });
  }

  console.log(`✓ ${templates.length} notification templates created`);
  console.log('✅ Notifications seed complete!');
}

seed()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
