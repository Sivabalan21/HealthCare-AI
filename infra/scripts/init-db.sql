-- ============================================================
-- Healthcare Platform - PostgreSQL Schema Initialization
-- Creates all schemas and enables required extensions
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Create all service schemas
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS patient;
CREATE SCHEMA IF NOT EXISTS appointment;
CREATE SCHEMA IF NOT EXISTS clinical;
CREATE SCHEMA IF NOT EXISTS lab;
CREATE SCHEMA IF NOT EXISTS imaging;
CREATE SCHEMA IF NOT EXISTS billing;
CREATE SCHEMA IF NOT EXISTS alerts;
CREATE SCHEMA IF NOT EXISTS rag;
CREATE SCHEMA IF NOT EXISTS notifications;
CREATE SCHEMA IF NOT EXISTS approvals;

-- Grant all privileges on schemas to the app user
-- Ensure the application role exists, create with a default password if missing
DO
$$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hcadmin') THEN
		CREATE ROLE hcadmin LOGIN PASSWORD 'hcadmin_password';
	END IF;
END
$$;

GRANT ALL ON SCHEMA auth TO hcadmin;
GRANT ALL ON SCHEMA patient TO hcadmin;
GRANT ALL ON SCHEMA appointment TO hcadmin;
GRANT ALL ON SCHEMA clinical TO hcadmin;
GRANT ALL ON SCHEMA lab TO hcadmin;
GRANT ALL ON SCHEMA imaging TO hcadmin;
GRANT ALL ON SCHEMA billing TO hcadmin;
GRANT ALL ON SCHEMA alerts TO hcadmin;
GRANT ALL ON SCHEMA rag TO hcadmin;
GRANT ALL ON SCHEMA notifications TO hcadmin;
GRANT ALL ON SCHEMA approvals TO hcadmin;

-- Set default search path
ALTER DATABASE healthcare SET search_path TO public, auth, patient, appointment, clinical, lab, imaging, billing, alerts, rag, notifications, approvals;

SELECT 'Database initialized successfully' AS status;
