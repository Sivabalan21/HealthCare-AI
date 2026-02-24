-- =============================================================================
-- MIGRATION: Lab + Imaging V2 — Production-Grade Schema
-- Run this AFTER the original setup-database.sql
-- Safe to re-run: all statements use IF NOT EXISTS / ON CONFLICT DO NOTHING
-- =============================================================================

-- ─── LAB SCHEMA ADDITIONS ────────────────────────────────────────────────────

-- 1. Lab Test Master Catalog
CREATE TABLE IF NOT EXISTS lab.lab_test_catalog (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    test_code       TEXT        NOT NULL UNIQUE,          -- internal code e.g. "CBC_HGB"
    test_name       TEXT        NOT NULL,                 -- human name "Hemoglobin"
    category        TEXT        NOT NULL,                 -- CBC | Lipid Panel | Renal | LFT | Thyroid | Coagulation | Urinalysis | Other
    unit            TEXT,                                  -- g/dL, mmol/L, etc.
    normal_min      NUMERIC(10,4),
    normal_max      NUMERIC(10,4),
    critical_min    NUMERIC(10,4),
    critical_max    NUMERIC(10,4),
    loinc_code      TEXT,                                 -- optional LOINC code
    description     TEXT,
    is_active       BOOLEAN     NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lab_catalog_category ON lab.lab_test_catalog(category);
CREATE INDEX IF NOT EXISTS idx_lab_catalog_name ON lab.lab_test_catalog(test_name);
GRANT ALL ON lab.lab_test_catalog TO hcadmin;

-- 2. Lab Reports (one report = one PDF/image upload)
CREATE TABLE IF NOT EXISTS lab.lab_reports (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id      UUID        NOT NULL REFERENCES patient.patients(id) ON DELETE RESTRICT,
    ordered_by_user TEXT        NOT NULL,                 -- user_id from auth service
    consultation_id UUID,                                 -- optional link to consultation
    report_date     TIMESTAMPTZ NOT NULL DEFAULT now(),
    status          TEXT        NOT NULL DEFAULT 'PENDING_REVIEW',
                                                          -- PENDING_REVIEW | REVIEWED | CONFIRMED | REJECTED
    file_name       TEXT        NOT NULL,
    file_path       TEXT        NOT NULL,
    mime_type       TEXT        NOT NULL,
    file_size_bytes INTEGER     NOT NULL,
    storage_type    TEXT        NOT NULL DEFAULT 'local', -- local | s3 | gcs | azure
    storage_url     TEXT,                                 -- cloud URL if applicable
    extraction_status TEXT      NOT NULL DEFAULT 'PENDING',
                                                          -- PENDING | PROCESSING | DONE | FAILED | SKIPPED
    extraction_model TEXT,                                -- medgemma-27b / groq / etc.
    extraction_raw  TEXT,                                 -- raw AI output before parsing
    extraction_error TEXT,                                -- error if extraction failed
    extraction_confidence NUMERIC(4,3),                   -- 0.000–1.000
    confirmed_by_user TEXT,                               -- user who confirmed
    confirmed_at    TIMESTAMPTZ,
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lab_reports_patient ON lab.lab_reports(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_reports_status ON lab.lab_reports(status);
CREATE INDEX IF NOT EXISTS idx_lab_reports_date ON lab.lab_reports(report_date DESC);
GRANT ALL ON lab.lab_reports TO hcadmin;

-- 3. Structured Lab Result Items (linked to a LabReport, replaces old flat LabResult)
--    Keep old lab.lab_results as-is for backward compat; this is the new structured table
CREATE TABLE IF NOT EXISTS lab.lab_result_items (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_report_id   UUID        NOT NULL REFERENCES lab.lab_reports(id) ON DELETE CASCADE,
    patient_id      UUID        NOT NULL REFERENCES patient.patients(id) ON DELETE RESTRICT,
    catalog_test_id UUID        REFERENCES lab.lab_test_catalog(id),  -- nullable: AI-extracted might not match catalog
    test_name       TEXT        NOT NULL,                 -- verbatim from report or catalog
    value_text      TEXT        NOT NULL,                 -- raw extracted value e.g. "13.5"
    value_numeric   NUMERIC(12,4),                        -- parsed numeric, NULL if non-numeric
    unit            TEXT,
    normal_range    TEXT,                                 -- "12.0–17.5" as shown in report
    normal_min      NUMERIC(10,4),                        -- parsed from report or catalog
    normal_max      NUMERIC(10,4),                        -- parsed from report or catalog
    severity        TEXT        NOT NULL DEFAULT 'NORMAL', -- NORMAL | ABNORMAL | CRITICAL
    abnormal_flag   TEXT,                                 -- 'H' high | 'L' low | 'HH' critical high | 'LL' critical low | null
    is_ai_extracted BOOLEAN     NOT NULL DEFAULT true,    -- false = manually entered
    ai_confidence   NUMERIC(4,3),
    is_reviewed     BOOLEAN     NOT NULL DEFAULT false,   -- doctor reviewed this item
    review_note     TEXT,
    reviewed_by     TEXT,
    reviewed_at     TIMESTAMPTZ,
    loinc_code      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_result_items_report ON lab.lab_result_items(lab_report_id);
CREATE INDEX IF NOT EXISTS idx_result_items_patient ON lab.lab_result_items(patient_id);
CREATE INDEX IF NOT EXISTS idx_result_items_severity ON lab.lab_result_items(severity);
GRANT ALL ON lab.lab_result_items TO hcadmin;

-- ─── IMAGING SCHEMA ADDITIONS ────────────────────────────────────────────────

-- 4. Radiology Studies (one study = one patient encounter: may have multiple files)
CREATE TABLE IF NOT EXISTS imaging.radiology_studies (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id          UUID        NOT NULL REFERENCES patient.patients(id) ON DELETE RESTRICT,
    ordered_by_user     TEXT        NOT NULL,
    modality            TEXT        NOT NULL,             -- XRAY | MRI | CT | PET | MAMMOGRAM | ULTRASOUND | OTHER
    body_region         TEXT,                             -- CHEST | BRAIN | ABDOMEN | SPINE | etc.
    clinical_indication TEXT,                             -- reason for study
    study_date          TIMESTAMPTZ,
    accession_number    TEXT,                             -- hospital accession if available
    referring_physician TEXT,
    radiologist_user_id TEXT,                             -- assigned radiologist
    status              TEXT        NOT NULL DEFAULT 'UPLOADED',
                                                          -- UPLOADED | REPORT_ATTACHED | AI_PROCESSING | AI_DONE | PENDING_REVIEW | CONFIRMED | REJECTED
    priority            TEXT        NOT NULL DEFAULT 'ROUTINE', -- STAT | URGENT | ROUTINE
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_studies_patient ON imaging.radiology_studies(patient_id);
CREATE INDEX IF NOT EXISTS idx_studies_status ON imaging.radiology_studies(status);
CREATE INDEX IF NOT EXISTS idx_studies_date ON imaging.radiology_studies(study_date DESC);
GRANT ALL ON imaging.radiology_studies TO hcadmin;

-- 5. Study Files (images + radiology report PDF — multiple files per study)
CREATE TABLE IF NOT EXISTS imaging.study_files (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id        UUID        NOT NULL REFERENCES imaging.radiology_studies(id) ON DELETE CASCADE,
    file_role       TEXT        NOT NULL,                 -- IMAGE | RADIOLOGY_REPORT | DICOM | OTHER
    file_name       TEXT        NOT NULL,
    file_path       TEXT        NOT NULL,
    mime_type       TEXT        NOT NULL,
    file_size_bytes INTEGER     NOT NULL,
    storage_type    TEXT        NOT NULL DEFAULT 'local',
    storage_url     TEXT,
    sequence_number INTEGER     DEFAULT 1,               -- for ordering multiple images
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_study_files_study ON imaging.study_files(study_id);
GRANT ALL ON imaging.study_files TO hcadmin;

-- 6. AI Radiology Extraction (structured output from report text via MedGemma/LLM)
CREATE TABLE IF NOT EXISTS imaging.radiology_extractions (
    id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id                UUID        NOT NULL REFERENCES imaging.radiology_studies(id) ON DELETE CASCADE,
    report_file_id          UUID        REFERENCES imaging.study_files(id),
    extraction_status       TEXT        NOT NULL DEFAULT 'PENDING',
                                                          -- PENDING | PROCESSING | DONE | FAILED
    model_used              TEXT,
    extraction_source       TEXT        NOT NULL DEFAULT 'REPORT_TEXT',
                                                          -- REPORT_TEXT (LLM on text) | IMAGE (MedGemma vision)
    -- Structured fields extracted from radiology report
    findings                TEXT,                         -- narrative findings paragraph
    impression              TEXT,                         -- radiologist impression / conclusion
    measurements            JSONB,                        -- [{"structure": "lesion", "value": "1.2cm", "location": "RUL"}]
    follow_up               TEXT,                         -- recommended follow-up
    technique               TEXT,                         -- imaging technique used
    comparison              TEXT,                         -- comparison to prior studies
    critical_findings       TEXT,                         -- any critical/urgent findings
    -- Risk assessment
    suspicious_probability  NUMERIC(4,3),                 -- 0.000–1.000
    risk_level              TEXT,                         -- LOW | MODERATE | HIGH | CRITICAL
    -- Metadata
    confidence_score        NUMERIC(4,3),
    raw_extraction          TEXT,                         -- raw AI JSON before parse
    extraction_error        TEXT,
    processing_ms           INTEGER,
    -- Review
    is_confirmed            BOOLEAN     NOT NULL DEFAULT false,
    confirmed_by_user       TEXT,
    confirmed_at            TIMESTAMPTZ,
    radiologist_override    TEXT,                         -- radiologist corrections
    radiologist_notes       TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_extractions_study ON imaging.radiology_extractions(study_id);
CREATE INDEX IF NOT EXISTS idx_extractions_status ON imaging.radiology_extractions(extraction_status);
CREATE INDEX IF NOT EXISTS idx_extractions_risk ON imaging.radiology_extractions(risk_level);
GRANT ALL ON imaging.radiology_extractions TO hcadmin;

-- ─── LAB TEST CATALOG SEED DATA ──────────────────────────────────────────────

INSERT INTO lab.lab_test_catalog (test_code, test_name, category, unit, normal_min, normal_max, critical_min, critical_max, loinc_code, description)
VALUES
-- CBC
('CBC_HGB',   'Hemoglobin',             'CBC',         'g/dL',     12.0,  17.5,  6.0,   20.0,  '718-7',   'Oxygen-carrying protein in red blood cells'),
('CBC_HCT',   'Hematocrit',             'CBC',         '%',        36.0,  52.0,  18.0,  60.0,  '4544-3',  'Percentage of red blood cells in blood'),
('CBC_RBC',   'Red Blood Cells',         'CBC',        '×10⁶/µL',  4.2,   5.9,   2.0,   7.0,   '789-8',   'Count of red blood cells'),
('CBC_WBC',   'White Blood Cells',       'CBC',        '×10³/µL',  4.5,   11.0,  2.0,   30.0,  '6690-2',  'Count of white blood cells'),
('CBC_PLT',   'Platelets',              'CBC',         '×10³/µL',  150.0, 400.0, 50.0,  1000.0,'777-3',   'Blood clotting cells'),
('CBC_MCV',   'Mean Corpuscular Volume', 'CBC',        'fL',       80.0,  100.0, NULL,  NULL,  '787-2',   'Average red blood cell size'),
('CBC_MCH',   'Mean Corpuscular Hemoglobin','CBC',     'pg',       27.0,  33.0,  NULL,  NULL,  '785-6',   'Average hemoglobin per red cell'),
-- Lipid Panel
('LIP_CHOL',  'Total Cholesterol',       'Lipid Panel','mg/dL',   NULL,  200.0, NULL,  NULL,  '2093-3',  'Total blood cholesterol'),
('LIP_LDL',   'LDL Cholesterol',         'Lipid Panel','mg/dL',   NULL,  100.0, NULL,  NULL,  '18262-6', 'Low-density lipoprotein'),
('LIP_HDL',   'HDL Cholesterol',         'Lipid Panel','mg/dL',   40.0,  NULL,  NULL,  NULL,  '2085-9',  'High-density lipoprotein'),
('LIP_TRIG',  'Triglycerides',           'Lipid Panel','mg/dL',   NULL,  150.0, NULL,  500.0, '2571-8',  'Blood fat levels'),
-- Renal
('REN_CREAT', 'Creatinine',              'Renal',      'mg/dL',   0.6,   1.2,   NULL,  10.0,  '2160-0',  'Kidney waste filtration marker'),
('REN_BUN',   'Blood Urea Nitrogen',     'Renal',      'mg/dL',   7.0,   20.0,  NULL,  100.0, '3094-0',  'Nitrogen waste product from protein'),
('REN_GFR',   'eGFR',                    'Renal',      'mL/min',  60.0,  NULL,  15.0,  NULL,  '62238-1', 'Estimated glomerular filtration rate'),
('REN_UA',    'Uric Acid',               'Renal',      'mg/dL',   2.4,   7.0,   NULL,  NULL,  '3084-1',  'Gout-related waste product'),
-- Liver Function
('LFT_ALT',   'ALT (SGPT)',              'LFT',        'U/L',     7.0,   56.0,  NULL,  500.0, '1742-6',  'Liver enzyme: alanine aminotransferase'),
('LFT_AST',   'AST (SGOT)',              'LFT',        'U/L',     10.0,  40.0,  NULL,  500.0, '1920-8',  'Liver enzyme: aspartate aminotransferase'),
('LFT_ALP',   'Alkaline Phosphatase',    'LFT',        'U/L',     44.0,  147.0, NULL,  NULL,  '6768-6',  'Bone and liver enzyme'),
('LFT_TBIL',  'Total Bilirubin',         'LFT',        'mg/dL',   0.2,   1.2,   NULL,  15.0,  '1975-2',  'Liver processing marker'),
('LFT_ALB',   'Albumin',                 'LFT',        'g/dL',    3.5,   5.0,   NULL,  NULL,  '1751-7',  'Liver-produced protein'),
-- Thyroid
('THY_TSH',   'TSH',                     'Thyroid',    'µIU/mL',  0.4,   4.0,   NULL,  NULL,  '3016-3',  'Thyroid stimulating hormone'),
('THY_FT4',   'Free T4',                 'Thyroid',    'ng/dL',   0.8,   1.8,   NULL,  NULL,  '3024-7',  'Free thyroxine'),
('THY_FT3',   'Free T3',                 'Thyroid',    'pg/mL',   2.3,   4.2,   NULL,  NULL,  '3051-0',  'Free triiodothyronine'),
-- Glucose
('META_GLU',  'Fasting Glucose',         'Metabolic',  'mg/dL',   70.0,  100.0, 40.0,  500.0, '2345-7',  'Blood sugar level'),
('META_HBA1C','HbA1c',                   'Metabolic',  '%',       NULL,  5.7,   NULL,  NULL,  '4548-4',  'Average 3-month blood sugar'),
-- Electrolytes
('ELEC_NA',   'Sodium',                  'Electrolytes','mEq/L',  136.0, 145.0, 120.0, 160.0, '2951-2',  'Electrolyte balance'),
('ELEC_K',    'Potassium',               'Electrolytes','mEq/L',  3.5,   5.0,   2.5,   6.5,   '2823-3',  'Heart rhythm electrolyte'),
('ELEC_CL',   'Chloride',                'Electrolytes','mEq/L',  96.0,  106.0, NULL,  NULL,  '2075-0',  'Fluid balance electrolyte'),
('ELEC_CO2',  'CO2 (Bicarbonate)',        'Electrolytes','mEq/L', 22.0,  29.0,  10.0,  40.0,  '1963-8',  'Acid-base balance'),
-- Cardiac
('CAR_TROP',  'Troponin I',              'Cardiac',    'ng/mL',   NULL,  0.04,  NULL,  NULL,  '10839-9', 'Heart muscle damage marker'),
('CAR_CK',    'CK-MB',                   'Cardiac',    'ng/mL',   NULL,  5.0,   NULL,  NULL,  '20569-0', 'Cardiac enzyme'),
('CAR_BNP',   'BNP',                     'Cardiac',    'pg/mL',   NULL,  100.0, NULL,  NULL,  '30934-4', 'Heart failure marker'),
-- Coagulation
('COAG_PT',   'Prothrombin Time',        'Coagulation','seconds', 11.0,  13.5,  NULL,  NULL,  '5902-2',  'Blood clotting time'),
('COAG_INR',  'INR',                     'Coagulation','ratio',   0.8,   1.2,   NULL,  5.0,   '6301-6',  'Anticoagulation monitoring'),
('COAG_APTT', 'aPTT',                    'Coagulation','seconds', 25.0,  35.0,  NULL,  NULL,  '14979-9', 'Intrinsic coagulation pathway')
ON CONFLICT (test_code) DO NOTHING;

-- =============================================================================
-- END OF MIGRATION
-- =============================================================================
