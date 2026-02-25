-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "approvals";

-- CreateTable
CREATE TABLE "approvals"."approval_mirror" (
    "id" TEXT NOT NULL,
    "approval_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_reference_id" TEXT NOT NULL,
    "required_role_ids" TEXT[],
    "requested_by_role" TEXT NOT NULL,
    "initiated_by_user_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "current_step" TEXT,
    "sent_to_vibeflow" BOOLEAN NOT NULL DEFAULT false,
    "vibeflow_sent_at" TIMESTAMP(3),
    "vibeflow_error" TEXT,
    "offline_mode" BOOLEAN NOT NULL DEFAULT false,
    "decision_timestamp" TIMESTAMP(3),
    "decided_by_role_id" TEXT,
    "escalation_flag" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approval_mirror_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals"."approval_events" (
    "id" TEXT NOT NULL,
    "approval_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processed_at" TIMESTAMP(3),
    "is_idempotent" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals"."role_mismatch_logs" (
    "id" TEXT NOT NULL,
    "approval_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_mismatch_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "approval_mirror_approval_id_key" ON "approvals"."approval_mirror"("approval_id");

-- AddForeignKey
ALTER TABLE "approvals"."approval_events" ADD CONSTRAINT "approval_events_approval_id_fkey" FOREIGN KEY ("approval_id") REFERENCES "approvals"."approval_mirror"("approval_id") ON DELETE RESTRICT ON UPDATE CASCADE;
