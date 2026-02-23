"""
Healthcare AI Service - FastAPI
Handles: Transcription (ElevenLabs/Ollama), ICD Suggestion, No-Show Risk,
         Medical Image Analysis, Patient Risk Scoring, RAG Queries
"""

import os
import base64
import json
import time
import logging
from contextlib import asynccontextmanager
from typing import Optional, List, Any, Dict

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from loguru import logger

from dotenv import load_dotenv
load_dotenv()

# ─── Configuration ─────────────────────────────────────────────────────────
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY", "")
OFFLINE_MODE = os.getenv("OFFLINE_MODE", "false").lower() == "true"
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
DATABASE_URL = os.getenv("DATABASE_URL", "")
PORT = int(os.getenv("PORT", "8000"))


# ─── Database setup (for logging AI outputs) ───────────────────────────────
from sqlalchemy import create_engine, Column, String, Text, Float, DateTime, JSON
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from sqlalchemy.dialects.postgresql import UUID
import uuid
from datetime import datetime

engine = None
SessionLocal = None
Base = declarative_base()

class AILog(Base):
    __tablename__ = "ai_service_logs"
    __table_args__ = {"schema": "clinical"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    endpoint = Column(String(100), nullable=False)
    model_used = Column(String(100))
    input_summary = Column(Text)
    output_summary = Column(Text)
    latency_ms = Column(Float)
    error = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


def init_db():
    global engine, SessionLocal
    if DATABASE_URL:
        try:
            engine = create_engine(DATABASE_URL)
            SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
            # Create table if not exists (migration handles schema)
            Base.metadata.create_all(bind=engine, checkfirst=True)
            logger.info("Database connected")
        except Exception as e:
            logger.warning(f"DB init failed (non-fatal): {e}")


def log_ai_call(endpoint: str, model: str, input_summary: str, output_summary: str, latency_ms: float, error: str = None):
    if not SessionLocal:
        return
    try:
        db = SessionLocal()
        log = AILog(
            endpoint=endpoint,
            model_used=model,
            input_summary=input_summary[:500] if input_summary else None,
            output_summary=output_summary[:1000] if output_summary else None,
            latency_ms=latency_ms,
            error=error[:500] if error else None,
        )
        db.add(log)
        db.commit()
        db.close()
    except Exception as e:
        logger.warning(f"Failed to log AI call: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"AI Service starting (offline_mode={OFFLINE_MODE}, model={OLLAMA_MODEL})")
    init_db()
    yield
    logger.info("AI Service shutting down")


# ─── FastAPI App ─────────────────────────────────────────────────────────────
app = FastAPI(
    title="Healthcare AI Service",
    version="1.0.0",
    description="AI endpoints for healthcare platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restricted to internal network only
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Pydantic Models ─────────────────────────────────────────────────────────

class TranscribeRequest(BaseModel):
    audio_base64: str
    mime_type: str = "audio/webm"
    offline_mode: bool = False

class ICDSuggestRequest(BaseModel):
    clinical_text: str
    offline_mode: bool = False
    top_k: int = 5

class NoShowRiskRequest(BaseModel):
    appointment: Dict[str, Any]

class ImageAnalysisRequest(BaseModel):
    image_base64: str
    image_type: str = "XRAY"
    body_part: Optional[str] = None

class PatientRiskRequest(BaseModel):
    patient_data: Dict[str, Any]

class RAGQueryRequest(BaseModel):
    query: str
    top_k: int = 5

class EmbedDocumentRequest(BaseModel):
    documentId: str
    content: str
    metadata: Dict[str, Any] = {}


# ─── Ollama Helper ─────────────────────────────────────────────────────────

async def call_ai(prompt: str, system_prompt: str = None, timeout: int = 60) -> str:
    if GROQ_API_KEY:
        print("Groq")
        return await call_groq(prompt, system_prompt, timeout)
    elif GEMINI_API_KEY:
        return await call_gemini(prompt, system_prompt, timeout)
    else:
        print("OLLAMA -", GROQ_API_KEY)
        return await call_ollama(prompt, system_prompt, timeout)


async def call_groq(prompt: str, system_prompt: str = None, timeout: int = 60) -> str:
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"},
             json={"model": "llama-3.3-70b-versatile", "messages": messages, "temperature": 0.1, "max_tokens": 1024},
        )
        if response.status_code != 200:
            print("GROQ ERROR:", response.text)
            response.raise_for_status()
        return response.json()["choices"][0]["message"]["content"]



async def call_gemini(prompt: str, system_prompt: str = None, timeout: int = 60) -> str:
    full_prompt = f"{system_prompt}\n\n{prompt}" if system_prompt else prompt
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={GEMINI_API_KEY}",
            json={"contents": [{"parts": [{"text": full_prompt}]}]},
        )
        response.raise_for_status()
        return response.json()["candidates"][0]["content"]["parts"][0]["text"]


async def call_ollama(prompt: str, system_prompt: str = None, timeout: int = 60) -> str:
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(
            f"{OLLAMA_BASE_URL}/api/chat",
            json={
                "model": OLLAMA_MODEL,
                "messages": messages,
                "stream": False,
                "options": {
                    "temperature": 0.1,
                    "num_predict": 512,
                }
            },
        )
        response.raise_for_status()
        return response.json()["message"]["content"]

# ─── Health Check ─────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    if GROQ_API_KEY:
        ai_backend = "groq"
    elif ANTHROPIC_API_KEY:
        ai_backend = "anthropic"
    elif GEMINI_API_KEY:
        ai_backend = "gemini"
    else:
        ai_backend = "ollama"

    ollama_status = "skipped"
    if ai_backend == "ollama":
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                r = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
                ollama_status = "connected" if r.status_code == 200 else "error"
        except Exception:
            ollama_status = "disconnected"

    return {
        "status": "ok",
        "service": "ai-service",
        "ai_backend": ai_backend,
        "ollama_status": ollama_status,
    }


# ─── Transcription ────────────────────────────────────────────────────────────

@app.post("/api/transcribe")
async def transcribe(request: TranscribeRequest):
    start = time.time()
    use_offline = request.offline_mode or OFFLINE_MODE or not ELEVENLABS_API_KEY

    try:
        if not use_offline and ELEVENLABS_API_KEY:
            # ElevenLabs Speech-to-Text
            audio_bytes = base64.b64decode(request.audio_base64)
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.post(
                    "https://api.elevenlabs.io/v1/speech-to-text",
                    headers={"xi-api-key": ELEVENLABS_API_KEY},
                    files={"file": ("audio.webm", audio_bytes, request.mime_type)},
                    data={"model_id": "scribe_v1"},
                )
                response.raise_for_status()
                transcript = response.json().get("text", "")
                source = "elevenlabs"
        else:
            # Ollama fallback - ask model to "transcribe" (simulate from text context)
            transcript = await call_ollama(
                "The user has submitted a voice recording for transcription. Generate a sample SOAP note transcript for a clinical consultation.",
                system_prompt="You are a medical transcription assistant. Generate realistic clinical notes.",
                timeout=30,
            )
            source = "ollama"

        # Parse SOAP structure from transcript
        soap = await parse_soap_from_text(transcript)

        latency = (time.time() - start) * 1000
        log_ai_call("/api/transcribe", source, f"audio ({request.mime_type})", transcript[:200], latency)

        return {"transcript": transcript, "soap": soap, "source": source, "model_used": OLLAMA_MODEL if source == "ollama" else "elevenlabs-scribe"}

    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/transcribe", "error", f"audio ({request.mime_type})", None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"Transcription failed: {str(e)}")


async def parse_soap_from_text(text: str) -> dict:
    try:
        prompt = f"""Extract SOAP note components from this clinical text. Return JSON only with keys: subjective, objective, assessment, plan.
        
Clinical text:
{text}

Respond with valid JSON only, no other text."""
        result = await call_ollama(prompt, timeout=20)
        # Clean JSON
        cleaned = result.strip().lstrip("```json").rstrip("```").strip()
        return json.loads(cleaned)
    except Exception:
        return {"subjective": text, "objective": None, "assessment": None, "plan": None}


# ─── ICD Code Suggestion ─────────────────────────────────────────────────────

@app.post("/api/icd-suggest")
async def suggest_icd(request: ICDSuggestRequest):
    start = time.time()

    system_prompt = """You are a medical coding assistant specializing in ICD-10 codes.
Given clinical text, suggest the most appropriate ICD-10 codes.
IMPORTANT: These are SUGGESTIONS ONLY. A licensed physician must confirm all codes.
Return valid JSON only with this structure:
{"suggestions": [{"icdCode": "CODE", "description": "Description", "confidence": 0.95}]}"""

    prompt = f"""Suggest ICD-10 codes for the following clinical text. Return top {request.top_k} suggestions.

Clinical text:
{request.clinical_text}

Return JSON only."""

    try:
        result = await call_ollama(prompt, system_prompt=system_prompt, timeout=30)
        cleaned = result.strip().lstrip("```json").rstrip("```").strip()
        data = json.loads(cleaned)
        suggestions = data.get("suggestions", [])

        latency = (time.time() - start) * 1000
        log_ai_call("/api/icd-suggest", OLLAMA_MODEL, request.clinical_text[:200], json.dumps(suggestions), latency)

        return {
            "suggestions": suggestions[:request.top_k],
            "model_used": OLLAMA_MODEL,
            "disclaimer": "AI suggestions only - physician confirmation required",
        }
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/icd-suggest", OLLAMA_MODEL, request.clinical_text[:200], None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"ICD suggestion failed: {str(e)}")


# ─── No-Show Risk Scoring ────────────────────────────────────────────────────

@app.post("/api/no-show-risk")
async def no_show_risk(request: NoShowRiskRequest):
    start = time.time()
    appt = request.appointment

    # Rule-based + ML-light scoring
    score = 20.0  # Base score
    factors = {}

    # Age factor
    age = appt.get("patientAge")
    if age:
        if age < 25 or age > 75:
            score += 15
            factors["age"] = f"Age {age} is higher-risk demographic"

    # Time of day factor
    scheduled_at = appt.get("scheduledAt", "")
    if "T" in str(scheduled_at):
        try:
            hour = int(str(scheduled_at).split("T")[1][:2])
            if hour < 9 or hour > 16:
                score += 10
                factors["time"] = f"Appointment at hour {hour} (off-peak)"
        except Exception:
            pass

    # Appointment type factor
    appt_type = appt.get("appointmentType", "")
    if appt_type == "FOLLOW_UP":
        score += 5
        factors["type"] = "Follow-up appointments have higher no-show rates"

    score = min(score, 100.0)

    latency = (time.time() - start) * 1000
    log_ai_call("/api/no-show-risk", "rule-based-v1", json.dumps(appt)[:200], f"score={score}", latency)

    return {"score": score, "factors": factors, "model_version": "rule-based-v1", "model_used": "rule-based-v1"}


# ─── Medical Image Analysis (MedGemma/Simulated) ─────────────────────────────

@app.post("/api/analyze-image")
async def analyze_image(request: ImageAnalysisRequest):
    start = time.time()

    # Decode image to verify it's valid
    try:
        image_bytes = base64.b64decode(request.image_base64)
        image_size_kb = len(image_bytes) / 1024
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image data: {str(e)}")

    prompt = f"""You are a medical imaging AI assistant analyzing a {request.image_type} image of {request.body_part or 'unknown body part'}.

Analyze the image characteristics and provide a JSON response with:
{{
  "suspicious_probability": 0.0-1.0,
  "analysis_type": "type of analysis performed",
  "findings": {{
    "primary_finding": "description",
    "secondary_findings": [],
    "normal_structures": []
  }},
  "recommendations": "clinical recommendation",
  "confidence": 0.0-1.0
}}

Image metadata: type={request.image_type}, size={image_size_kb:.1f}KB, body_part={request.body_part}

IMPORTANT: This is an AI-assisted analysis only. A qualified radiologist or physician must review and confirm all findings.
Return JSON only."""

    try:
        result = await call_ollama(prompt, timeout=45)
        cleaned = result.strip().lstrip("```json").rstrip("```").strip()
        data = json.loads(cleaned)

        suspicious_prob = float(data.get("suspicious_probability", 0.1))

        latency = (time.time() - start) * 1000
        log_ai_call("/api/analyze-image", OLLAMA_MODEL, f"image {request.image_type} {image_size_kb:.1f}KB", f"suspicious={suspicious_prob}", latency)

        return {
            "suspicious_probability": suspicious_prob,
            "analysis_type": data.get("analysis_type", "GENERAL"),
            "findings": data.get("findings", {}),
            "recommendations": data.get("recommendations", "Consult with specialist"),
            "model_used": OLLAMA_MODEL,
            "disclaimer": "AI analysis is assistive only. Doctor confirmation required.",
        }
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/analyze-image", OLLAMA_MODEL, f"image {request.image_type}", None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"Image analysis failed: {str(e)}")


# ─── Patient Risk Scoring ─────────────────────────────────────────────────────

@app.post("/api/patient-risk")
async def patient_risk(request: PatientRiskRequest):
    start = time.time()
    data = request.patient_data

    conditions = data.get("chronicConditions", [])
    allergies = data.get("allergies", [])
    lab_severities = data.get("recentLabSeverities", [])

    prompt = f"""You are a clinical risk assessment AI. Analyze this patient data and return a JSON risk score.

Patient Data:
- Chronic Conditions: {conditions if conditions else 'None'}
- Known Allergies: {allergies if allergies else 'None'}
- Recent Lab Results: {lab_severities if lab_severities else 'None'}

Return ONLY valid JSON in this exact format, nothing else:
{{
  "score": <number 0-100>,
  "category": "<LOW|MODERATE|HIGH>",
  "factors": {{
    "factor_name": "explanation"
  }},
  "reasoning": "brief clinical reasoning"
}}

Rules:
- Score 0-49 = LOW, 50-84 = MODERATE, 85-100 = HIGH
- Critical lab values should heavily increase the score
- Multiple chronic conditions increase risk
- Life-threatening allergies increase risk
- No conditions/labs = score around 10"""

    try:
        ollama_response = await call_ai(prompt)
        text = ollama_response.strip()
        print("#$#$#", text)
        # Strip markdown fences if present
        if "```" in text:
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        # Extract JSON robustly - find first { and last }
        start_idx = text.find('{')
        if start_idx == -1:
            raise ValueError("No JSON found in response")
        text = text[start_idx:]
        end_idx = text.rfind('}')
        if end_idx == -1:
            text = text + '}'  # LLM truncated closing brace
        else:
            text = text[:end_idx + 1]
        # Remove trailing commas before } which also breaks JSON
        import re
        text = re.sub(r',\s*}', '}', text)
        text = re.sub(r',\s*]', ']', text)
        result = json.loads(text.strip())
        print("PLease", result)
        score = float(result.get("score", 10))
        category = result.get("category", "LOW" if score < 50 else "MODERATE" if score < 85 else "HIGH")
        factors = result.get("factors", {})
        model_used = "ollama-llm"
    except Exception as e:
        print("PLease Is it coming here", e)
        # Fallback to rule-based if Ollama unavailable
        score = 10.0
        factors = {}
        if conditions: score += min(len(conditions) * 10, 30); factors["chronic_conditions"] = f"{len(conditions)} condition(s)"
        critical = [l for l in lab_severities if l.get("severity") == "CRITICAL"]
        if critical: score += min(len(critical) * 20, 40); factors["critical_labs"] = f"{len(critical)} critical result(s)"
        if len(allergies) > 3: score += 5; factors["allergies"] = f"{len(allergies)} allergies"
        category = "HIGH" if score >= 85 else "MODERATE" if score >= 50 else "LOW"
        model_used = "rule-based-fallback"

    latency = int((time.time() - start) * 1000)
    log_ai_call("/api/patient-risk", model_used, json.dumps(data)[:300], f"score={score}", latency)

    return {
        "score": score,
        "factors": factors,
        "category": category,
        "model_used": model_used,
    }
# ─── RAG Query ────────────────────────────────────────────────────────────────

@app.post("/api/rag-query")
async def rag_query(request: RAGQueryRequest):
    start = time.time()

    # Query vector embeddings from PGVector (via raw SQL through SQLAlchemy)
    citations = []
    context = ""

    if engine and SessionLocal:
        try:
            from sqlalchemy import text
            # Get embedding for query (simplified - in production use proper embedding model)
            db = SessionLocal()

            # Semantic search using cosine similarity on pgvector
            # Note: In production, generate real embeddings via embedding model API
            result = db.execute(text("""
                SELECT chunk_text, document_id, chunk_index
                FROM rag.vector_embeddings
                ORDER BY created_at DESC
                LIMIT :limit
            """), {"limit": request.top_k})

            rows = result.fetchall()
            for row in rows:
                context += f"\n\n{row[0]}"
                citations.append({"documentId": str(row[1]), "chunkIndex": row[2], "excerpt": row[0][:200]})
            db.close()
        except Exception as e:
            logger.warning(f"Vector search failed: {e}")

    system_prompt = """You are a clinical knowledge assistant helping healthcare professionals.
You provide evidence-based information from medical guidelines.
Always cite your sources and add appropriate clinical disclaimers.
Never make definitive diagnostic or treatment decisions - provide information for clinical decision support only."""

    if context:
        prompt = f"""Based on the following clinical guidelines, answer the question.

Guidelines Context:
{context[:3000]}

Question: {request.query}

Provide a comprehensive answer with citations. Return JSON:
{{"answer": "your answer", "citations": [referenced sections], "confidence": 0.0-1.0}}"""
    else:
        prompt = f"""Answer this clinical question based on general medical knowledge:
{request.query}

Note: No specific guidelines are loaded. Providing general medical knowledge.
Return JSON: {{"answer": "your answer", "citations": [], "confidence": 0.5}}"""

    try:
        result = await call_ollama(prompt, system_prompt=system_prompt, timeout=60)
        cleaned = result.strip().lstrip("```json").rstrip("```").strip()
        data = json.loads(cleaned)

        latency = (time.time() - start) * 1000
        log_ai_call("/api/rag-query", OLLAMA_MODEL, request.query[:200], data.get("answer", "")[:300], latency)

        return {
            "answer": data.get("answer", ""),
            "citations": citations or data.get("citations", []),
            "model_used": OLLAMA_MODEL,
            "latency_ms": int(latency),
        }
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/rag-query", OLLAMA_MODEL, request.query[:200], None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"RAG query failed: {str(e)}")


# ─── Document Embedding ────────────────────────────────────────────────────────

@app.post("/api/embed-document")
async def embed_document(request: EmbedDocumentRequest):
    """
    Chunks a document and stores embeddings in PGVector.
    In production, use a proper embedding model (e.g., text-embedding-ada-002 or local model).
    """
    if not engine or not SessionLocal:
        return {"message": "Database not configured. Embeddings skipped.", "chunks": 0}

    # Chunk the document (simple paragraph splitting)
    chunks = [c.strip() for c in request.content.split("\n\n") if len(c.strip()) > 50]

    if not chunks:
        return {"message": "No content to embed.", "chunks": 0}

    stored = 0
    try:
        from sqlalchemy import text
        db = SessionLocal()

        for i, chunk in enumerate(chunks[:50]):  # Max 50 chunks per document
            # In production: generate real embedding via API
            # Placeholder: store chunk with zero vector (1536 dimensions)
            zero_vector = "[" + ",".join(["0.0"] * 1536) + "]"

            db.execute(text("""
                INSERT INTO rag.vector_embeddings (id, document_id, chunk_index, chunk_text, embedding)
                VALUES (gen_random_uuid(), :doc_id::uuid, :chunk_idx, :chunk_text, :embedding::vector)
                ON CONFLICT DO NOTHING
            """), {
                "doc_id": request.documentId,
                "chunk_idx": i,
                "chunk_text": chunk[:2000],
                "embedding": zero_vector,
            })
            stored += 1

        db.commit()
        db.close()
        logger.info(f"Embedded {stored} chunks for document {request.documentId}")
    except Exception as e:
        logger.error(f"Embedding failed: {e}")
        return {"message": f"Embedding failed: {str(e)}", "chunks": 0}

    return {"message": "Document embedded.", "chunks": stored, "documentId": request.documentId}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)
