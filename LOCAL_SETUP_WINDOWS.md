# Local Setup Guide (Windows — No Docker)

## What You Need to Install

### 1. Node.js (v20)
- Download: https://nodejs.org/en/download
- Choose "LTS" → Windows Installer (.msi)
- Install with defaults — this also installs `npm`
- Verify: open CMD → `node -v` → should show v20.x.x

### 2. Python 3.11
- Download: https://www.python.org/downloads/
- Choose Python 3.11.x → Windows installer (64-bit)
- ⚠️ IMPORTANT: Check "Add Python to PATH" during install
- Verify: open CMD → `python --version`

### 3. PostgreSQL 16
- Download: https://www.enterprisedb.com/downloads/postgres-postgresql-downloads
- Choose version 16 → Windows x86-64
- During install:
  - Password: set to `postgres` (or your choice — note it down)
  - Port: 5432 (default)
  - Keep pgAdmin checked (useful GUI)
- Verify: open CMD → `psql -U postgres -W` → enter your password

### 4. Redis (Windows)
- Download Memurai (Redis-compatible for Windows):
  https://www.memurai.com/get-memurai
- OR use Redis via Windows Subsystem for Linux (WSL2)
- Easiest option — Memurai: install with defaults, runs as a Windows service automatically
- Verify: open CMD → `memurai-cli ping` → should respond `PONG`

### 5. pgvector extension for PostgreSQL
- Open pgAdmin (installed with PostgreSQL)
- Connect to your PostgreSQL server
- Open Query Tool and run:
  ```sql
  CREATE EXTENSION IF NOT EXISTS vector;
  ```
  (do this after creating the database in step below)

---

## Database Setup

Open **pgAdmin** or **psql** and run these commands:

```sql
-- Connect as postgres user
-- Create the database
CREATE DATABASE healthcare;

-- Create the app user
CREATE USER hcadmin WITH PASSWORD 'hcadmin_password';

-- Grant access
GRANT ALL PRIVILEGES ON DATABASE healthcare TO hcadmin;

-- Connect to the new database
\c healthcare

-- Enable pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Create all schemas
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

-- Grant schema access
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
```

---

## Environment Variables

You need a `.env` file in each service folder. Here are the values for local dev:

**For `services/auth/.env`:**
```env
DATABASE_URL="postgresql://hcadmin:hcadmin_password@localhost:5432/healthcare"
JWT_SECRET="local-dev-jwt-secret-change-in-production-64chars-min"
JWT_REFRESH_SECRET="local-dev-refresh-secret-change-in-production-64chars"
PHI_ENCRYPTION_KEY="localdevkey12345678901234567890!!"
REDIS_URL="redis://localhost:6379"
PORT=3001
NODE_ENV=development
RATE_LIMIT_WINDOW_MS=900000
ALLOWED_ORIGINS="http://localhost:5173"
```

**For `services/healthcare/.env`:**
```env
DATABASE_URL="postgresql://hcadmin:hcadmin_password@localhost:5432/healthcare"
JWT_SECRET="local-dev-jwt-secret-change-in-production-64chars-min"
PHI_ENCRYPTION_KEY="localdevkey12345678901234567890!!"
REDIS_URL="redis://localhost:6379"
PORT=3002
NODE_ENV=development
AUTH_SERVICE_URL="http://localhost:3001"
AI_SERVICE_URL="http://localhost:8000"
APPROVALS_SERVICE_URL="http://localhost:3003"
NOTIFICATIONS_SERVICE_URL="http://localhost:3004"
UPLOAD_PATH="./uploads"
OFFLINE_MODE=true
APPROVALS_ENABLED=false
ALLOWED_ORIGINS="http://localhost:5173"
```

**For `services/approvals/.env`:**
```env
DATABASE_URL="postgresql://hcadmin:hcadmin_password@localhost:5432/healthcare"
JWT_SECRET="local-dev-jwt-secret-change-in-production-64chars-min"
PORT=3003
NODE_ENV=development
AUTH_SERVICE_URL="http://localhost:3001"
NOTIFICATIONS_SERVICE_URL="http://localhost:3004"
OFFLINE_MODE=true
APPROVALS_ENABLED=false
ALLOWED_ORIGINS="http://localhost:5173"
```

**For `services/notifications/.env`:**
```env
DATABASE_URL="postgresql://hcadmin:hcadmin_password@localhost:5432/healthcare"
JWT_SECRET="local-dev-jwt-secret-change-in-production-64chars-min"
REDIS_URL="redis://localhost:6379"
PORT=3004
NODE_ENV=development
OFFLINE_MODE=true
ALLOWED_ORIGINS="http://localhost:5173"
```

**For `services/ai/.env`:**
```env
DATABASE_URL="postgresql://hcadmin:hcadmin_password@localhost:5432/healthcare"
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="llama3.2:3b"
PORT=8000
OFFLINE_MODE=true
```

**For `frontend/.env`:**
```env
VITE_AUTH_API_URL="http://localhost:3001/api/auth"
VITE_HEALTHCARE_API_URL="http://localhost:3002/api"
VITE_APPROVALS_API_URL="http://localhost:3003/api/approvals"
VITE_NOTIFICATIONS_API_URL="http://localhost:3004/api/notifications"
```

---

## Starting Everything

You need **6 separate Command Prompt / PowerShell windows**.

### Terminal 1 — Auth Service
```cmd
cd path\to\healthcare-platform\services\auth
npm install
npx prisma migrate dev --name init
node src/seed.js
npm run dev
```
Wait for: `Auth service running on port 3001`

### Terminal 2 — Healthcare Service
```cmd
cd path\to\healthcare-platform\services\healthcare
npm install
npx prisma migrate dev --name init
node src/seed.js
npm run dev
```
Wait for: `Healthcare service running on port 3002`

### Terminal 3 — Approvals Service
```cmd
cd path\to\healthcare-platform\services\approvals
npm install
npx prisma migrate dev --name init
npm run dev
```
Wait for: `Approvals service running on port 3003`

### Terminal 4 — Notifications Service
```cmd
cd path\to\healthcare-platform\services\notifications
npm install
npx prisma migrate dev --name init
node src/seed.js
npm run dev
```
Wait for: `Notifications service running on port 3004`

### Terminal 5 — AI Service
```cmd
cd path\to\healthcare-platform\services\ai
pip install -r requirements.txt
python -m uvicorn src.main:app --reload --port 8000
```
Wait for: `Uvicorn running on http://0.0.0.0:8000`

### Terminal 6 — Frontend
```cmd
cd path\to\healthcare-platform\frontend
npm install
npm run dev
```
Wait for: `Local: http://localhost:5173`

---

## Open in Browser

Go to: **http://localhost:5173**

Login with:
- admin@healthcare.local / Admin@123456
- doctor@healthcare.local / Doctor@123456
- nurse@healthcare.local / Nurse@123456

---

## Quick Verification Checklist

After starting all services, check these URLs in your browser:

| URL | Expected |
|-----|----------|
| http://localhost:3001/health | `{"status":"ok","service":"auth-service"}` |
| http://localhost:3002/health | `{"status":"ok","service":"healthcare-service"}` |
| http://localhost:3003/health | `{"status":"ok","service":"approvals-service"}` |
| http://localhost:3004/health | `{"status":"ok","service":"notifications-service"}` |
| http://localhost:8000/health | `{"status":"ok","service":"ai-service"}` |
| http://localhost:5173 | Login page |

---

## Troubleshooting

**"prisma: command not found"**
→ Run `npx prisma` instead of just `prisma`

**"Cannot connect to database"**
→ Make sure PostgreSQL is running: open Services (Win+R → services.msc) → find "postgresql-x64-16" → Start

**"Redis connection refused"**
→ Make sure Memurai is running: open Services → find "Memurai" → Start
→ Or set `REDIS_URL` issues are non-fatal — the app still works without Redis for dev

**"Port 3001 already in use"**
→ Run: `netstat -ano | findstr :3001` → find the PID → `taskkill /PID <number> /F`

**Prisma migration errors**
→ Make sure all 11 schemas exist in PostgreSQL (re-run the SQL above)
→ Run `npx prisma migrate reset` to start fresh

**Python import errors**
→ Run `pip install -r requirements.txt --upgrade`
→ If pip not found: `python -m pip install -r requirements.txt`

**Frontend can't reach backend**
→ Check your `frontend/.env` — make sure all URLs point to localhost with correct ports
→ The frontend `.env` file must be named exactly `.env` (not `.env.example`)

---

## Ollama (Optional — for AI features)

The AI service works in offline mode without Ollama, but if you want real AI responses:

1. Download Ollama: https://ollama.com/download/windows
2. Install and run it
3. Open CMD: `ollama pull llama3.2:3b`
4. Change `OFFLINE_MODE=false` in `services/ai/.env`

---

## Shortcut: Start Script

Save this as `start-all.bat` in the `healthcare-platform` folder:

```bat
@echo off
echo Starting Healthcare Platform...

start "Auth Service" cmd /k "cd services\auth && npm run dev"
timeout /t 5

start "Healthcare Service" cmd /k "cd services\healthcare && npm run dev"
timeout /t 3

start "Approvals Service" cmd /k "cd services\approvals && npm run dev"
timeout /t 3

start "Notifications Service" cmd /k "cd services\notifications && npm run dev"
timeout /t 3

start "AI Service" cmd /k "cd services\ai && python -m uvicorn src.main:app --reload --port 8000"
timeout /t 3

start "Frontend" cmd /k "cd frontend && npm run dev"

echo All services started! Opening browser in 10 seconds...
timeout /t 10
start http://localhost:5173
```

Run it once with: `start-all.bat`
(Only works after you've done `npm install` and migrations in each folder first)
