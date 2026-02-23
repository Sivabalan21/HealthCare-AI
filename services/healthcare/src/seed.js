'use strict';

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function seed() {
  console.log('🌱 Starting healthcare service seed...');

  // Seed lab thresholds
  const thresholds = [
    { testName: 'Hemoglobin', unit: 'g/dL', normalMin: 12.0, normalMax: 17.5, criticalMin: 7.0, criticalMax: 20.0 },
    { testName: 'White Blood Cell Count', unit: 'x10³/µL', normalMin: 4.5, normalMax: 11.0, criticalMin: 2.0, criticalMax: 30.0 },
    { testName: 'Platelet Count', unit: 'x10³/µL', normalMin: 150.0, normalMax: 400.0, criticalMin: 50.0, criticalMax: 1000.0 },
    { testName: 'Glucose', unit: 'mg/dL', normalMin: 70.0, normalMax: 100.0, criticalMin: 40.0, criticalMax: 500.0 },
    { testName: 'Creatinine', unit: 'mg/dL', normalMin: 0.6, normalMax: 1.2, criticalMin: null, criticalMax: 10.0 },
    { testName: 'Sodium', unit: 'mEq/L', normalMin: 136.0, normalMax: 145.0, criticalMin: 120.0, criticalMax: 160.0 },
    { testName: 'Potassium', unit: 'mEq/L', normalMin: 3.5, normalMax: 5.0, criticalMin: 2.5, criticalMax: 6.5 },
    { testName: 'Troponin I', unit: 'ng/mL', normalMin: null, normalMax: 0.04, criticalMin: null, criticalMax: 0.1 },
    { testName: 'INR', unit: '', normalMin: 0.8, normalMax: 1.2, criticalMin: null, criticalMax: 5.0 },
    { testName: 'pH', unit: '', normalMin: 7.35, normalMax: 7.45, criticalMin: 7.2, criticalMax: 7.6 },
  ];

  for (const t of thresholds) {
    await prisma.abnormalThresholdConfig.upsert({
      where: { testName: t.testName },
      update: {},
      create: t,
    });
  }
  console.log(`✓ ${thresholds.length} lab thresholds seeded`);

  // Seed sample guideline documents
  const sampleDocs = [
    {
      title: 'Hypertension Management Guidelines 2024',
      source: 'American Heart Association',
      category: 'CARDIOLOGY',
      version: '2024.1',
      contentText: `Hypertension Management Guidelines\n\nDefinition: Blood pressure ≥130/80 mmHg defines hypertension.\n\nStage 1 Hypertension: SBP 130-139 or DBP 80-89 mmHg\nStage 2 Hypertension: SBP ≥140 or DBP ≥90 mmHg\n\nFirst-line treatment options:\n1. ACE inhibitors (e.g., lisinopril 10-40mg daily)\n2. ARBs (e.g., losartan 50-100mg daily)\n3. Calcium channel blockers (e.g., amlodipine 5-10mg daily)\n4. Thiazide diuretics (e.g., hydrochlorothiazide 12.5-25mg daily)\n\nLifestyle modifications:\n- Reduce sodium intake to <2.4g/day\n- DASH diet\n- Regular aerobic exercise 30min/day\n- Weight reduction if BMI >25\n- Limit alcohol consumption`,
      uploadedByUser: '00000000-0000-0000-0000-000000000001',
    },
    {
      title: 'Type 2 Diabetes Management Protocol',
      source: 'American Diabetes Association',
      category: 'ENDOCRINOLOGY',
      version: '2024.2',
      contentText: `Type 2 Diabetes Management Protocol\n\nDiagnosis Criteria:\n- Fasting glucose ≥126 mg/dL\n- 2-hour glucose ≥200 mg/dL during OGTT\n- HbA1c ≥6.5%\n\nGlycemic Targets:\n- HbA1c: <7% for most adults\n- Fasting glucose: 80-130 mg/dL\n- Post-meal glucose: <180 mg/dL\n\nPharmacological Management:\nFirst-line: Metformin 500-2000mg daily\nAdd-on options:\n- GLP-1 agonists (liraglutide, semaglutide)\n- SGLT-2 inhibitors (empagliflozin, dapagliflozin)\n- DPP-4 inhibitors (sitagliptin)\n\nMonitoring:\n- HbA1c every 3 months until stable\n- Annual eye and foot exams\n- Kidney function monitoring`,
      uploadedByUser: '00000000-0000-0000-0000-000000000001',
    },
  ];

  for (const doc of sampleDocs) {
    await prisma.guidelineDocument.upsert({
      where: { id: '00000000-0000-0000-0000-000000000099' },
      update: {},
      create: doc,
    }).catch(() => {
      // If UUID collision, just create
      return prisma.guidelineDocument.create({ data: doc });
    });
  }
  console.log(`✓ ${sampleDocs.length} sample guidelines seeded`);

  console.log('\n✅ Healthcare service seed complete!');
}

seed()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
