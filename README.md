# HealthcareAI: AI Clinical Platform

An AI-powered clinical platform that helps clinicians document visits, code diagnoses and review patient data faster, with patient data protected by RBAC, encryption and audit logs.

🏆 *Finalist among 40 teams, Columbia AI for Good Hackathon (Feb 2026)*

**▶ [Watch the demo](https://drive.google.com/file/d/1OiIDwSPLL_ERhFLOwCrS6dDnd58co5BT/view?usp=sharing)**

## Highlights

- **React app over 5 microservices** with **140+ REST endpoints** (auth, healthcare, approvals, notifications, AI)
- **5 LLM providers** (Groq, Gemini, Claude, MedGemma, Ollama) behind a single routing layer; set `AI_PROVIDER` to switch, or `OFFLINE_MODE=true` to run everything on local Ollama models
- **12 AI features** across the clinical workflow (listed below)
- **Security:** JWT authentication with role/permission-based access control (RBAC), AES-256 encryption of patient health data, and audit logs
- **Reliability:** a Redis-backed notification queue with exponential-backoff retries, and an approval workflow for high-risk actions (large invoices, high risk scores, suspicious imaging findings)

## AI features

| # | Feature | What it does | Model |
|---|---|---|---|
| 1 | Voice-to-note transcription | Records the consultation and transcribes it to text | ElevenLabs Scribe |
| 2 | SOAP note generation | Turns the transcript into a structured SOAP note (Subjective, Objective, Assessment, Plan) for the doctor to confirm | Configured LLM |
| 3 | ICD-10 code suggestions | Suggests the top diagnosis codes with confidence scores; the physician confirms | Configured LLM |
| 4 | Pre-visit patient summary | Summarizes conditions, labs, imaging and past visits into a briefing before the consultation | Configured LLM |
| 5 | Patient risk scoring | Scores 0–100 from conditions, labs, imaging and missed follow-ups, and raises alerts; falls back to clinical rules if the LLM is unavailable | Configured LLM + rules |
| 6 | No-show risk prediction | Predicts the chance a patient misses an appointment, with factors and suggestions | Configured LLM + rules |
| 7 | Medical image analysis | Reads X-ray, CT, MRI, ultrasound and mammogram images and flags suspicious findings for radiologist review | MedGemma 4B / Llama 4 Scout (Groq) |
| 8 | Lab report extraction | Reads an uploaded lab report PDF and extracts each test, value, unit, reference range and flag | Configured LLM |
| 9 | Radiology report extraction | Extracts findings, impression, measurements, follow-up and risk level from a radiology report | Configured LLM |
| 10 | Clinical guideline Q&A | Answers clinical questions using the uploaded guideline documents, with citations | Configured LLM |
| 11 | Guideline document ingestion | Splits uploaded guidelines into chunks and stores them in PostgreSQL (pgvector) for Q&A | – |
| 12 | AI voice alerts | Converts urgent alerts to speech, with patient identifiers (MRNs, phone numbers, dates) redacted first | ElevenLabs text-to-speech |

All AI output is assistive: SOAP notes and ICD codes are confirmed by the doctor, and suspicious imaging findings go to a radiologist through the approval workflow.

## Architecture

```mermaid
flowchart LR
    U[Clinician browser] --> N[nginx reverse proxy]
    N --> F[React frontend]
    N --> A[auth-service<br/>Node.js / Express]
    N --> H[healthcare-service<br/>Node.js / Express]
    N --> P[approvals-service<br/>Node.js / Express]
    N --> O[notifications-service<br/>Node.js / Express]
    N --> AI[ai-service<br/>Python / FastAPI]

    H --> AI
    H --> P
    H --> O
    P --> O

    A --> DB[(PostgreSQL + pgvector)]
    H --> DB
    P --> DB
    O --> DB
    AI --> DB

    A --> R[(Redis)]
    H --> R
    O --> R

    AI --> LLM{{LLM router}}
    LLM --> G[Groq]
    LLM --> GM[Gemini]
    LLM --> C[Claude]
    LLM --> MG[MedGemma<br/>Hugging Face]
    LLM --> OL[Ollama<br/>local / offline]

    AI --> EL[ElevenLabs<br/>speech-to-text]
    O --> ELT[ElevenLabs TTS,<br/>email, SMS, WhatsApp]
    P --> VF[VibeFlow approvals]
```

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Query, Recharts |
| Backend services | Node.js, Express, Prisma ORM |
| AI service | Python, FastAPI, httpx, pdfminer.six |
| Data | PostgreSQL 16 with pgvector, Redis 7 |
| AI providers | Groq, Google Gemini, Anthropic Claude, MedGemma (Hugging Face), Ollama, ElevenLabs |
| Infrastructure | Docker Compose, nginx; AWS (ECS, RDS, ElastiCache) for production |

<!--
## Screenshots

| Login | Patient list |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Patient list](docs/screenshots/patient-list.png) |

| Consultation with AI notes | ICD suggestions |
|---|---|
| ![Consultation](docs/screenshots/consultation-ai-notes.png) | ![ICD suggestions](docs/screenshots/icd-suggestions.png) |

| Admin and approvals |
|---|
| ![Admin and approvals](docs/screenshots/admin-approvals.png) |
-->

## Run locally

- **Docker (all services):** see [Quick Start](#quick-start) below.
- **Windows without Docker:** see [LOCAL_SETUP_WINDOWS.md](LOCAL_SETUP_WINDOWS.md).

Copy `.env.example` to `.env` and add your own API keys. Never commit `.env`.

---

## Deployment guide

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                         nginx (port 80)                           │
│  /api/auth  →  auth-service:3001                                 │
│  /api/*     →  healthcare-service:3002                           │
│  /api/appr  →  approvals-service:3003                            │
│  /api/notif →  notifications-service:3004                        │
│  /ai/*      →  ai-service:8000                                   │
│  /*         →  frontend:80                                        │
└──────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────┐    ┌─────────────┐    ┌───────────┐
│  PostgreSQL (5432)  │    │ Redis (6379) │    │ Ollama    │
│  + pgvector ext     │    │  Queue+Cache │    │ (11434)   │
│  11 schemas         │    └─────────────┘    └───────────┘
└─────────────────────┘
```

## Services

| Service | Port | Language | Purpose |
|---------|------|----------|---------|
| auth-service | 3001 | Node.js | JWT auth, users, roles, audit |
| healthcare-service | 3002 | Node.js | All clinical modules |
| approvals-service | 3003 | Node.js | VibeFlow mirror, webhooks |
| notifications-service | 3004 | Node.js | Redis queue, in-app + voice |
| ai-service | 8000 | Python | Transcription, ICD, imaging AI |
| frontend | 5173/80 | React/Vite | Unified web UI |
| postgres | 5432 | - | Primary database |
| redis | 6379 | - | Queue + cache |
| ollama | 11434 | - | Local LLM (offline mode) |
| nginx | 80 | - | Reverse proxy |

## Quick Start

### 1. Copy environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in:
- `JWT_SECRET` — random 64-char string
- `PHI_ENCRYPTION_KEY` — exactly 32 chars (AES-256)
- `ELEVENLABS_API_KEY` — from elevenlabs.io (optional for offline mode)
- `VIBEFLOW_API_URL` — VibeFlow API endpoint (optional)
- `VIBEFLOW_WEBHOOK_SECRET` — VibeFlow HMAC secret (optional)

### 2. Start all services

```bash
docker compose up --build
```

First boot takes ~3-5 minutes (pulls images, runs migrations, seeds data).

### 3. Access the platform

| URL | Service |
|-----|---------|
| http://localhost | Web UI |
| http://localhost/api/auth/me | Auth API |
| http://localhost:3001/health | Auth health |
| http://localhost:3002/health | Healthcare health |
| http://localhost:3003/health | Approvals health |
| http://localhost:3004/health | Notifications health |
| http://localhost:8000/health | AI service health |

### 4. Demo login credentials

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@healthcare.local | Admin@123456 |
| Doctor | doctor@healthcare.local | Doctor@123456 |
| Senior Doctor | seniordoctor@healthcare.local | SeniorDoc@123456 |
| Nurse | nurse@healthcare.local | Nurse@123456 |
| Billing | billing@healthcare.local | Billing@123456 |
| Radiologist | radiologist@healthcare.local | Radiology@123456 |

---

## Offline Mode

Set `OFFLINE_MODE=true` in `.env` to run without internet:

- **Transcription**: Falls back to Ollama (llama3.2:3b)
- **ICD suggestions**: Uses Ollama locally
- **Image analysis**: Uses Ollama locally
- **Approvals**: Stored locally, not sent to VibeFlow
- **Voice alerts**: Disabled (ElevenLabs not called)

To pull the Ollama model before going offline:
```bash
docker exec -it hc-ollama ollama pull llama3.2:3b
```

---

## AWS Deployment

### Prerequisites
- AWS account with ECR, ECS (or EKS), RDS, ElastiCache, S3
- AWS CLI configured
- Domain with SSL certificate in ACM

### Step 1: Push images to ECR

```bash
export AWS_ACCOUNT_ID=123456789012
export AWS_REGION=us-east-1
export ECR_BASE=$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com

# Login
aws ecr get-login-password --region $AWS_REGION | \
  docker login --username AWS --password-stdin $ECR_BASE

# Create repos
for svc in auth healthcare approvals notifications ai frontend; do
  aws ecr create-repository --repository-name hc-$svc --region $AWS_REGION
done

# Build & push
docker compose build
for svc in auth healthcare approvals notifications ai frontend; do
  docker tag hc-${svc}-service:latest $ECR_BASE/hc-$svc:latest
  docker push $ECR_BASE/hc-$svc:latest
done
```

### Step 2: Set up RDS PostgreSQL

```bash
aws rds create-db-instance \
  --db-instance-identifier hc-postgres \
  --db-instance-class db.t3.medium \
  --engine postgres \
  --engine-version "15.4" \
  --master-username hcadmin \
  --master-user-password YOUR_SECURE_PASSWORD \
  --allocated-storage 100 \
  --storage-type gp3 \
  --multi-az \
  --vpc-security-group-ids sg-XXXXX \
  --db-subnet-group-name hc-subnet-group
```

Enable pgvector extension after RDS is available:
```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Step 3: Set up ElastiCache Redis

```bash
aws elasticache create-replication-group \
  --replication-group-id hc-redis \
  --description "Healthcare Platform Redis" \
  --cache-node-type cache.t3.micro \
  --num-cache-clusters 2 \
  --engine redis \
  --engine-version "7.0"
```

### Step 4: Deploy to ECS

Use ECS task definitions with the following environment variables per service:

**All services:**
```
DATABASE_URL=postgresql://hcadmin:PASSWORD@rds-endpoint:5432/healthcare
JWT_SECRET=your-64-char-secret
```

**Healthcare + Auth:**
```
PHI_ENCRYPTION_KEY=exactly-32-char-key
```

**Notifications:**
```
REDIS_URL=redis://elasticache-endpoint:6379
ELEVENLABS_API_KEY=your-key
```

**Approvals:**
```
VIBEFLOW_API_URL=https://api.vibeflow.com
VIBEFLOW_WEBHOOK_SECRET=your-webhook-secret
AUTH_SERVICE_URL=https://internal-auth-alb
```

**AI Service:**
```
OLLAMA_BASE_URL=http://ollama-service:11434
ELEVENLABS_API_KEY=your-key
OFFLINE_MODE=false
```

### Step 5: ALB & HTTPS

Configure an Application Load Balancer with:
- HTTPS listener (port 443) → SSL cert from ACM
- HTTP→HTTPS redirect
- Target groups per service with health check paths:
  - `/health` for all Node.js services
  - `/health` for Python AI service

### Step 6: Auto-scaling

```bash
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --resource-id service/hc-cluster/healthcare-service \
  --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 2 \
  --max-capacity 10
```

---

## Database Schema Reference

| Schema | Purpose |
|--------|---------|
| auth | Users, roles, permissions, refresh tokens, audit logs |
| patient | Patients, allergies, conditions, documents |
| appointment | Appointments, time slots, waitlist |
| clinical | Consultations, notes, prescriptions, diagnoses |
| lab | Lab results, flags, thresholds |
| imaging | Medical images, AI analysis results |
| billing | Invoices, claims, payments, denials |
| alerts | Risk scores, high-risk alerts |
| rag | Guideline documents, vector embeddings, query logs |
| notifications | Notifications, templates, delivery logs |
| approvals | VibeFlow mirror, events, role mismatch logs |

---

## Approval Workflow

Approvals are triggered automatically when:

| Event | Threshold | Approval Route |
|-------|-----------|----------------|
| Lab result | `severity = CRITICAL` | Senior Doctor required |
| Medical image | `suspicious_probability >= 0.75` | Senior Doctor or Radiologist |
| Invoice | `totalAmount > $10,000` | Admin or Senior Doctor |
| Invoice override | Any manual override | Admin required |
| Patient risk | `risk_score >= 85` | Senior Doctor required |

**Offline mode:** Approvals are stored locally and marked `offline_disabled`. They are NOT sent to VibeFlow. When connectivity is restored, re-trigger via the approvals API.

**VibeFlow webhook format expected:**
```json
{
  "approval_id": "uuid",
  "status": "APPROVED|REJECTED|ESCALATED",
  "workflow_step": "step name",
  "role_id": "uuid of approving role",
  "escalation_flag": false,
  "decision_timestamp": "2024-01-01T12:00:00Z"
}
```

Headers required: `x-vibeflow-signature: sha256=HMAC_SHA256_HEX`

---

## Security Notes

1. **PHI Encryption**: All patient PII fields encrypted at rest with AES-256-CBC using field-level encryption. Key stored in environment variable.

2. **JWT Tokens**: 15-minute access tokens + 7-day refresh tokens with rotation. Tokens are invalidated on logout.

3. **Account Lockout**: 5 failed login attempts locks account for 30 minutes.

4. **Rate Limiting**: 100 req/15min global, 20 req/15min for auth endpoints.

5. **Audit Trail**: Every data modification is logged to `auth.audit_logs` with user, IP, resource, and timestamp.

6. **HIPAA Compliance**: PHI redaction in logs, encrypted storage, role-based access, comprehensive audit trails.

---

## Development Notes

### Running individual services

```bash
# Auth service
cd services/auth && npm install && npm run dev

# Healthcare service
cd services/healthcare && npm install && npm run dev

# AI service
cd services/ai && pip install -r requirements.txt && uvicorn src.main:app --reload

# Frontend
cd frontend && npm install && npm run dev
```

### Database migrations

```bash
# Create new migration
cd services/healthcare
npx prisma migrate dev --name add_new_table

# Apply migrations
npx prisma migrate deploy

# View DB in browser
npx prisma studio
```

### Resetting the database

```bash
docker compose down -v  # removes volumes
docker compose up --build
```
