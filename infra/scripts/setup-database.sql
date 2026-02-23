-- ============================================================
-- Run this ENTIRE script in pgAdmin Query Tool
-- Steps: pgAdmin → Servers → PostgreSQL → right-click → 
--        Query Tool → paste this → F5 to run
-- ============================================================

-- 1. Create database (run this part first, connected as postgres)
CREATE DATABASE healthcare;

-- 2. Create app user
CREATE USER hcadmin WITH PASSWORD 'hcadmin_password';
GRANT ALL PRIVILEGES ON DATABASE healthcare TO hcadmin;

-- ============================================================
-- NOW: In pgAdmin, click on the "healthcare" database in the 
-- left panel, then open a NEW Query Tool and run the rest:
-- ============================================================

-- 3. Enable pgvector (may fail if extension not installed - that's OK for now)
CREATE EXTENSION IF NOT EXISTS vector;

-- 4. Create all schemas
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

-- 5. Grant schema permissions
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

-- 6. Grant future table permissions
ALTER DEFAULT PRIVILEGES IN SCHEMA auth GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA patient GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA appointment GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA clinical GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA lab GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA imaging GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA billing GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA alerts GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA rag GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA notifications GRANT ALL ON TABLES TO hcadmin;
ALTER DEFAULT PRIVILEGES IN SCHEMA approvals GRANT ALL ON TABLES TO hcadmin;

-- 7. Grant database-level create permission
GRANT CREATE ON DATABASE healthcare TO hcadmin;

-- Done! You should see no errors.
SELECT 'Database setup complete!' as status;
