-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "alerts";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "appointment";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "billing";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "clinical";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "imaging";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "lab";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "patient";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "rag";

-- CreateTable
CREATE TABLE "patient"."patients" (
    "id" TEXT NOT NULL,
    "mrn" TEXT NOT NULL,
    "first_name_encrypted" TEXT NOT NULL,
    "last_name_encrypted" TEXT NOT NULL,
    "dob_encrypted" TEXT NOT NULL,
    "gender_encrypted" TEXT NOT NULL,
    "phone_encrypted" TEXT,
    "email_encrypted" TEXT,
    "address_encrypted" TEXT,
    "blood_group" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" TEXT NOT NULL,
    "updated_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient"."patient_history" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "changed_by_user" TEXT NOT NULL,
    "change_type" TEXT NOT NULL,
    "field_changed" TEXT NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient"."allergies" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "allergen" TEXT NOT NULL,
    "reaction" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'MODERATE',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient"."chronic_conditions" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "icd_code" TEXT,
    "name" TEXT NOT NULL,
    "diagnosed_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chronic_conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient"."insurance_details" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "policy_number" TEXT NOT NULL,
    "group_number" TEXT,
    "holder_name" TEXT NOT NULL,
    "valid_until" TIMESTAMP(3),
    "is_primary" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "insurance_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient"."patient_documents" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "document_type" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment"."time_slots" (
    "id" TEXT NOT NULL,
    "doctor_user_id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment"."appointments" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_user_id" TEXT NOT NULL,
    "time_slot_id" TEXT,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "type" TEXT NOT NULL DEFAULT 'CONSULTATION',
    "reason" TEXT,
    "notes" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by" TEXT,
    "rescheduled_from" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment"."waitlist" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_user_id" TEXT NOT NULL,
    "appointment_id" TEXT,
    "requested_date" TIMESTAMP(3) NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 5,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment"."attendance_records" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "checked_in_at" TIMESTAMP(3),
    "checked_out_at" TIMESTAMP(3),
    "recorded_by_user" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment"."reminder_logs" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "sent_at" TIMESTAMP(3),
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment"."no_show_risk_scores" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "factors" JSONB NOT NULL,
    "ai_model_version" TEXT NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "no_show_risk_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical"."consultations" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_user_id" TEXT NOT NULL,
    "consulted_at" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "chief_complaint" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical"."clinical_notes" (
    "id" TEXT NOT NULL,
    "consultation_id" TEXT NOT NULL,
    "subjective" TEXT,
    "objective" TEXT,
    "assessment" TEXT,
    "plan" TEXT,
    "raw_transcript" TEXT,
    "transcription_source" TEXT,
    "is_confirmed_by_doctor" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_at" TIMESTAMP(3),
    "confirmed_by_user" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinical_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical"."diagnosis_codes" (
    "id" TEXT NOT NULL,
    "clinical_note_id" TEXT NOT NULL,
    "icd_code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_ai_suggested" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_by_doc" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagnosis_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical"."prescriptions" (
    "id" TEXT NOT NULL,
    "consultation_id" TEXT NOT NULL,
    "medication_name" TEXT NOT NULL,
    "dosage" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "duration" TEXT NOT NULL,
    "instructions" TEXT,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doctor_user_id" TEXT NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical"."note_versions" (
    "id" TEXT NOT NULL,
    "clinical_note_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "saved_by_user" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "note_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical"."ai_recommendation_logs" (
    "id" TEXT NOT NULL,
    "consultation_id" TEXT,
    "module" TEXT NOT NULL,
    "input_summary" TEXT NOT NULL,
    "ai_output" JSONB NOT NULL,
    "model_used" TEXT NOT NULL,
    "was_accepted" BOOLEAN,
    "accepted_by_user" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_recommendation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab"."abnormal_threshold_config" (
    "id" TEXT NOT NULL,
    "test_name" TEXT NOT NULL,
    "unit" TEXT,
    "normal_min" DOUBLE PRECISION,
    "normal_max" DOUBLE PRECISION,
    "critical_min" DOUBLE PRECISION,
    "critical_max" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "abnormal_threshold_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab"."lab_results" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "ordered_by_user" TEXT NOT NULL,
    "test_name" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'NORMAL',
    "reference_range" TEXT,
    "collected_at" TIMESTAMP(3) NOT NULL,
    "reported_at" TIMESTAMP(3),
    "notes" TEXT,
    "approval_id" TEXT,
    "approval_status" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab"."lab_flags" (
    "id" TEXT NOT NULL,
    "lab_result_id" TEXT NOT NULL,
    "flag_type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "resolved_at" TIMESTAMP(3),
    "resolved_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imaging"."medical_images" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "uploaded_by_user" TEXT NOT NULL,
    "image_type" TEXT NOT NULL,
    "body_part" TEXT,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "study_date" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medical_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imaging"."image_analysis_results" (
    "id" TEXT NOT NULL,
    "medical_image_id" TEXT NOT NULL,
    "analysis_type" TEXT NOT NULL,
    "suspicious_probability" DOUBLE PRECISION NOT NULL,
    "findings" JSONB NOT NULL,
    "recommendations" TEXT,
    "model_used" TEXT NOT NULL,
    "is_confirmed_by_doctor" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_by_user" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "approval_id" TEXT,
    "approval_status" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "image_analysis_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."invoices" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "created_by_user" TEXT NOT NULL,
    "line_items" JSONB NOT NULL,
    "subtotal" DOUBLE PRECISION NOT NULL,
    "tax_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "is_manual_override" BOOLEAN NOT NULL DEFAULT false,
    "override_reason" TEXT,
    "approval_id" TEXT,
    "approval_status" TEXT,
    "due_date" TIMESTAMP(3),
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."claim_submissions" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "submitted_by_user" TEXT NOT NULL,
    "claim_number" TEXT,
    "insurance_provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "submitted_at" TIMESTAMP(3) NOT NULL,
    "response_at" TIMESTAMP(3),
    "response_code" TEXT,
    "paid_amount" DOUBLE PRECISION,
    "denial_reason" TEXT,
    "approval_id" TEXT,
    "approval_status" TEXT,
    "is_resubmission" BOOLEAN NOT NULL DEFAULT false,
    "parent_claim_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."payments" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "paid_at" TIMESTAMP(3) NOT NULL,
    "recorded_by_user" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."denial_logs" (
    "id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "denial_code" TEXT NOT NULL,
    "denial_reason" TEXT NOT NULL,
    "appeal_deadline" TIMESTAMP(3),
    "appeal_status" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "denial_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts"."risk_scores" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "category" TEXT NOT NULL,
    "factors" JSONB NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "model_used" TEXT NOT NULL,
    "approval_id" TEXT,

    CONSTRAINT "risk_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts"."alerts" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "risk_score_id" TEXT,
    "alert_type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "approval_id" TEXT,
    "approval_status" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts"."alert_status" (
    "id" TEXT NOT NULL,
    "alert_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "updated_by_user" TEXT NOT NULL,
    "notes" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_status_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rag"."guideline_documents" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "version" TEXT,
    "published_at" TIMESTAMP(3),
    "uploaded_by_user" TEXT NOT NULL,
    "file_path" TEXT,
    "content_text" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guideline_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rag"."vector_embeddings" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "chunk_text" TEXT NOT NULL,
    "embedding" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vector_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rag"."rag_query_logs" (
    "id" TEXT NOT NULL,
    "queried_by_user" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "citations" JSONB NOT NULL,
    "model_used" TEXT NOT NULL,
    "latency_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rag_query_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "patients_mrn_key" ON "patient"."patients"("mrn");

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_appointment_id_key" ON "appointment"."waitlist"("appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_records_appointment_id_key" ON "appointment"."attendance_records"("appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "no_show_risk_scores_appointment_id_key" ON "appointment"."no_show_risk_scores"("appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "abnormal_threshold_config_test_name_key" ON "lab"."abnormal_threshold_config"("test_name");

-- AddForeignKey
ALTER TABLE "patient"."patient_history" ADD CONSTRAINT "patient_history_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient"."allergies" ADD CONSTRAINT "allergies_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient"."chronic_conditions" ADD CONSTRAINT "chronic_conditions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient"."insurance_details" ADD CONSTRAINT "insurance_details_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient"."patient_documents" ADD CONSTRAINT "patient_documents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment"."appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment"."appointments" ADD CONSTRAINT "appointments_time_slot_id_fkey" FOREIGN KEY ("time_slot_id") REFERENCES "appointment"."time_slots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment"."waitlist" ADD CONSTRAINT "waitlist_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointment"."appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment"."attendance_records" ADD CONSTRAINT "attendance_records_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointment"."appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment"."reminder_logs" ADD CONSTRAINT "reminder_logs_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointment"."appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment"."no_show_risk_scores" ADD CONSTRAINT "no_show_risk_scores_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointment"."appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical"."consultations" ADD CONSTRAINT "consultations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical"."clinical_notes" ADD CONSTRAINT "clinical_notes_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "clinical"."consultations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical"."diagnosis_codes" ADD CONSTRAINT "diagnosis_codes_clinical_note_id_fkey" FOREIGN KEY ("clinical_note_id") REFERENCES "clinical"."clinical_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical"."prescriptions" ADD CONSTRAINT "prescriptions_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "clinical"."consultations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical"."note_versions" ADD CONSTRAINT "note_versions_clinical_note_id_fkey" FOREIGN KEY ("clinical_note_id") REFERENCES "clinical"."clinical_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical"."ai_recommendation_logs" ADD CONSTRAINT "ai_recommendation_logs_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "clinical"."consultations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab"."lab_results" ADD CONSTRAINT "lab_results_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab"."lab_flags" ADD CONSTRAINT "lab_flags_lab_result_id_fkey" FOREIGN KEY ("lab_result_id") REFERENCES "lab"."lab_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imaging"."medical_images" ADD CONSTRAINT "medical_images_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imaging"."image_analysis_results" ADD CONSTRAINT "image_analysis_results_medical_image_id_fkey" FOREIGN KEY ("medical_image_id") REFERENCES "imaging"."medical_images"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."invoices" ADD CONSTRAINT "invoices_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."claim_submissions" ADD CONSTRAINT "claim_submissions_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "billing"."invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."payments" ADD CONSTRAINT "payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "billing"."invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."denial_logs" ADD CONSTRAINT "denial_logs_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "billing"."claim_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts"."risk_scores" ADD CONSTRAINT "risk_scores_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"."patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts"."alerts" ADD CONSTRAINT "alerts_risk_score_id_fkey" FOREIGN KEY ("risk_score_id") REFERENCES "alerts"."risk_scores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts"."alert_status" ADD CONSTRAINT "alert_status_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "alerts"."alerts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rag"."vector_embeddings" ADD CONSTRAINT "vector_embeddings_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "rag"."guideline_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
