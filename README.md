# Healthcare AI Platform — Deployment Guide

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
