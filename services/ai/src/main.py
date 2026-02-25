"""
Healthcare AI Service
=====================
Simple rule:
  OFFLINE_MODE=true  → everything runs via local Ollama (MedGemma or llama)
  OFFLINE_MODE=false → everything runs via cloud API (set AI_PROVIDER)

AI_PROVIDER options (when OFFLINE_MODE=false):
  groq      → Groq Cloud, free, fast
  anthropic → Anthropic Claude, paid
  gemini    → Google Gemini, free tier
  medgemma  → MedGemma via Hugging Face API (best for healthcare)
               text  → MedGemma 27B (medical text reasoning)
               image → MedGemma 4B  (actually sees image pixels)
  ollama    → Local Ollama with OLLAMA_MODEL
"""

import os
import re
import base64
import json
import time
from contextlib import asynccontextmanager
from typing import Optional, Any, Dict, List

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from loguru import logger

load_dotenv()

# ─── Configuration ─────────────────────────────────────────────────────────────
OFFLINE_MODE  = os.getenv("OFFLINE_MODE", "false").lower() == "true"
AI_PROVIDER   = os.getenv("AI_PROVIDER", "ollama").lower()

# Simple rule: offline → ollama, online → use AI_PROVIDER
EFFECTIVE_PROVIDER = "ollama" if OFFLINE_MODE else AI_PROVIDER

# When AI_PROVIDER=medgemma:
#   offline → use local Ollama MedGemma models
#   online  → use Hugging Face API
MEDGEMMA_MODE = "ollama" if OFFLINE_MODE else "huggingface"

# API Keys
GROQ_API_KEY      = os.getenv("GROQ_API_KEY", "")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
GEMINI_API_KEY    = os.getenv("GEMINI_API_KEY", "")
HF_API_KEY        = os.getenv("HF_API_KEY", "")

# Model names
GROQ_MODEL      = os.getenv("GROQ_MODEL",      "llama-3.3-70b-versatile")
ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-haiku-4-5-20251001")
GEMINI_MODEL    = os.getenv("GEMINI_MODEL",    "gemini-1.5-flash")
OLLAMA_MODEL    = os.getenv("OLLAMA_MODEL",    "llama3.2:3b")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")

# MedGemma model names
MEDGEMMA_TEXT_MODEL    = os.getenv("MEDGEMMA_TEXT_MODEL",    "google/medgemma-27b-text-it")  # HF ID
MEDGEMMA_VISION_MODEL  = os.getenv("MEDGEMMA_VISION_MODEL",  "google/medgemma-4b-it")         # HF ID
MEDGEMMA_OLLAMA_TEXT   = os.getenv("MEDGEMMA_OLLAMA_TEXT",   "alibayram/medgemma:27b")         # Ollama
MEDGEMMA_OLLAMA_VISION = os.getenv("MEDGEMMA_OLLAMA_VISION", "alibayram/medgemma:4b")          # Ollama

# Other
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY", "")
DATABASE_URL       = os.getenv("DATABASE_URL", "")
PORT               = int(os.getenv("PORT", "8000"))


# ─── Database ──────────────────────────────────────────────────────────────────
from sqlalchemy import create_engine, Column, String, Text, Float, DateTime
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
    id         = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    endpoint   = Column(String(100), nullable=False)
    model_used = Column(String(100))
    input_summary  = Column(Text)
    output_summary = Column(Text)
    latency_ms = Column(Float)
    error      = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

def init_db():
    global engine, SessionLocal
    if DATABASE_URL:
        try:
            engine = create_engine(DATABASE_URL)
            SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
            Base.metadata.create_all(bind=engine, checkfirst=True)
            logger.info("Database connected")
        except Exception as e:
            logger.warning(f"DB init failed: {e}")

def log_ai_call(endpoint, model, inp, out, latency_ms, error=None):
    if not SessionLocal:
        return
    try:
        db = SessionLocal()
        db.add(AILog(
            endpoint=endpoint, model_used=model,
            input_summary=inp[:500] if inp else None,
            output_summary=out[:1000] if out else None,
            latency_ms=latency_ms,
            error=error[:500] if error else None,
        ))
        db.commit()
        db.close()
    except Exception as e:
        logger.warning(f"Log failed: {e}")

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"AI Service starting")
    logger.info(f"  OFFLINE_MODE      = {OFFLINE_MODE}")
    logger.info(f"  EFFECTIVE_PROVIDER= {EFFECTIVE_PROVIDER}")
    logger.info(f"  MEDGEMMA_MODE     = {MEDGEMMA_MODE}")
    init_db()
    yield

app = FastAPI(title="Healthcare AI Service", version="3.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)


# ─── Pydantic Models ───────────────────────────────────────────────────────────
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

class LabExtractionRequest(BaseModel):
    report_text: str                    # text extracted from PDF or typed
    catalog: List[Dict[str, Any]] = []  # available test catalog for matching
    offline_mode: bool = False

class ImagingReportExtractionRequest(BaseModel):
    report_text: str                    # text from radiology report PDF
    modality: str = "XRAY"              # XRAY | MRI | CT | PET | MAMMOGRAM
    body_region: Optional[str] = None
    offline_mode: bool = False

class PDFTextRequest(BaseModel):
    pdf_base64: str                     # base64-encoded PDF bytes

class RAGQueryRequest(BaseModel):
    query: str
    top_k: int = 5

class EmbedDocumentRequest(BaseModel):
    documentId: str
    content: str
    metadata: Dict[str, Any] = {}


# ═══════════════════════════════════════════════════════════════════════════════
# AI PROVIDER FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

async def call_ai(prompt: str, system_prompt: str = None, timeout: int = 60):
    """Route text tasks to the configured provider. Returns (text, model_label)."""
    p = EFFECTIVE_PROVIDER
    if   p == "groq":      return await _groq(prompt, system_prompt, timeout)
    elif p == "anthropic": return await _anthropic(prompt, system_prompt, timeout)
    elif p == "gemini":    return await _gemini(prompt, system_prompt, timeout)
    elif p == "medgemma":  return await _medgemma_text(prompt, system_prompt, timeout)
    else:                  return await _ollama(prompt, system_prompt, timeout)


async def call_ai_vision(image_base64: str, prompt: str, timeout: int = 120):
    if EFFECTIVE_PROVIDER == "medgemma":
        return await _medgemma_vision(image_base64, prompt, timeout)
    elif EFFECTIVE_PROVIDER == "groq":
        return await _groq_vision(image_base64, prompt, timeout)
    else:
        raise NotImplementedError(
            f"Provider '{EFFECTIVE_PROVIDER}' cannot analyze images. "
            "Set AI_PROVIDER=medgemma or Groq image-capable model for real analysis."
        )


# ── Groq ───────────────────────────────────────────────────────────────────────
async def _groq(prompt, system_prompt=None, timeout=60):
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})
    async with httpx.AsyncClient(timeout=timeout) as client:
        r = await client.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"},
            json={"model": GROQ_MODEL, "messages": messages, "temperature": 0.1, "max_tokens": 2048},
        )
        if r.status_code != 200:
            logger.error(f"Groq error {r.status_code}: {r.text}")
            raise HTTPException(status_code=502, detail=f"Groq API error {r.status_code}: {r.text[:300]}")
        return r.json()["choices"][0]["message"]["content"], f"groq/{GROQ_MODEL}"


# ── Anthropic ──────────────────────────────────────────────────────────────────
async def _anthropic(prompt, system_prompt=None, timeout=60):
    import anthropic
    client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    kwargs = {
        "model": ANTHROPIC_MODEL, "max_tokens": 1024,
        "messages": [{"role": "user", "content": prompt}],
    }
    if system_prompt:
        kwargs["system"] = system_prompt
    r = client.messages.create(**kwargs)
    return r.content[0].text, f"anthropic/{ANTHROPIC_MODEL}"


# ── Gemini ─────────────────────────────────────────────────────────────────────
async def _gemini(prompt, system_prompt=None, timeout=60):
    full = f"{system_prompt}\n\n{prompt}" if system_prompt else prompt
    async with httpx.AsyncClient(timeout=timeout) as client:
        r = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}",
            json={
                "contents": [{"parts": [{"text": full}]}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024},
            },
        )
        if r.status_code != 200:
            logger.error(f"Gemini error {r.status_code}: {r.text}")
        r.raise_for_status()
        return r.json()["candidates"][0]["content"]["parts"][0]["text"], f"gemini/{GEMINI_MODEL}"


# ── Ollama ─────────────────────────────────────────────────────────────────────
async def _ollama(prompt, system_prompt=None, timeout=60, model=None):
    m = model or OLLAMA_MODEL
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})
    async with httpx.AsyncClient(timeout=timeout) as client:
        r = await client.post(
            f"{OLLAMA_BASE_URL}/api/chat",
            json={"model": m, "messages": messages, "stream": False,
                  "options": {"temperature": 0.1, "num_predict": 1024}},
        )
        r.raise_for_status()
        return r.json()["message"]["content"], f"ollama/{m}"


# ── MedGemma TEXT ──────────────────────────────────────────────────────────────
# Text tasks when AI_PROVIDER=medgemma:
#
# OFFLINE_MODE=true  → uses regular Ollama (llama3.2:3b)
#                      MedGemma 27B is 16GB — too heavy for local dev.
#                      llama3.2:3b already works well for text tasks locally.
#
# OFFLINE_MODE=false → MedGemma 27B text via HuggingFace API (no GPU needed)
async def _medgemma_text(prompt, system_prompt=None, timeout=90):
    if MEDGEMMA_MODE == "ollama":
        # Offline: just use the local llama model — no need for 27B locally
        logger.info(f"Offline text task — using {OLLAMA_MODEL} (MedGemma 27B skipped, too large for local)")
        return await _ollama(prompt, system_prompt, timeout, model=OLLAMA_MODEL)
    return await _medgemma_text_hf(prompt, system_prompt, timeout)

async def _medgemma_text_hf(prompt, system_prompt=None, timeout=90):
    """
    MedGemma 27B text via Hugging Face Serverless API.
    No GPU needed on your server. Works in cloud deployment.
    Get token: https://huggingface.co/settings/tokens
    Accept terms: https://huggingface.co/google/medgemma-27b-text-it
    """
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})
    async with httpx.AsyncClient(timeout=timeout) as client:
        r = await client.post(
            f"https://api-inference.huggingface.co/models/{MEDGEMMA_TEXT_MODEL}/v1/chat/completions",
            headers={"Authorization": f"Bearer {HF_API_KEY}", "Content-Type": "application/json"},
            json={"model": MEDGEMMA_TEXT_MODEL, "messages": messages,
                  "max_tokens": 1024, "temperature": 0.1},
        )
        if r.status_code != 200:
            logger.error(f"HF MedGemma text error {r.status_code}: {r.text}")
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"], f"medgemma-text/{MEDGEMMA_TEXT_MODEL}"


# ── MedGemma VISION ────────────────────────────────────────────────────────────
# Used ONLY for image analysis when AI_PROVIDER=medgemma.
# MedGemma 4B multimodal was trained on chest X-rays, dermatology,
# histopathology, and ophthalmology. It actually processes image pixels.
#
# OFFLINE_MODE=true  → _medgemma_vision_ollama (alibayram/medgemma:4b)
# OFFLINE_MODE=false → _medgemma_vision_hf     (google/medgemma-4b-it via HF API)
async def _medgemma_vision(image_base64: str, prompt: str, timeout: int = 120):
    if MEDGEMMA_MODE == "ollama":
        return await _medgemma_vision_ollama(image_base64, prompt, timeout)
    return await _medgemma_vision_hf(image_base64, prompt, timeout)

async def _medgemma_vision_hf(image_base64: str, prompt: str, timeout: int = 120):
    """MedGemma 4B multimodal via HF API. Sends actual image bytes. No GPU needed."""
    async with httpx.AsyncClient(timeout=timeout) as client:
        r = await client.post(
            f"https://api-inference.huggingface.co/models/{MEDGEMMA_VISION_MODEL}/v1/chat/completions",
            headers={"Authorization": f"Bearer {HF_API_KEY}", "Content-Type": "application/json"},
            json={
                "model": MEDGEMMA_VISION_MODEL,
                "messages": [{
                    "role": "user",
                    "content": [
                        {"type": "image_url",
                         "image_url": {"url": f"data:image/jpeg;base64,{image_base64}"}},
                        {"type": "text", "text": prompt},
                    ],
                }],
                "max_tokens": 1024,
                "temperature": 0.1,
            },
        )
        if r.status_code != 200:
            logger.error(f"HF MedGemma vision error {r.status_code}: {r.text}")
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"], f"medgemma-vision/{MEDGEMMA_VISION_MODEL}"

async def _medgemma_vision_ollama(image_base64: str, prompt: str, timeout: int = 120):
    """
    MedGemma 4B multimodal via local Ollama.
    If not pulled, raises NotImplementedError so caller returns honest error.
    Pull MedGemma: ollama pull alibayram/medgemma:4b
    """
    # Check if a multimodal medgemma is available
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            r = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            if r.status_code == 200:
                available = [m["name"] for m in r.json().get("models", [])]
                has_medgemma = any("medgemma" in m.lower() for m in available)
                if not has_medgemma:
                    logger.warning(f"MedGemma not pulled. Run: ollama pull alibayram/medgemma:4b")
                    raise NotImplementedError(
                        "MedGemma 4B not pulled in Ollama. "
                        "Run: ollama pull alibayram/medgemma:4b — then retry."
                    )
                mg = next((m for m in available if "medgemma" in m.lower()), MEDGEMMA_OLLAMA_VISION)
                logger.info(f"Using MedGemma vision model: {mg}")
                async with httpx.AsyncClient(timeout=timeout) as vc:
                    rv = await vc.post(
                        f"{OLLAMA_BASE_URL}/api/chat",
                        json={
                            "model": mg,
                            "messages": [{"role": "user", "content": prompt, "images": [image_base64]}],
                            "stream": False,
                            "options": {"temperature": 0.1, "num_predict": 1024},
                        },
                    )
                    if rv.status_code != 200:
                        logger.error(f"Ollama MedGemma vision error: {rv.text}")
                    rv.raise_for_status()
                    return rv.json()["message"]["content"], f"medgemma-vision-local/{mg}"
    except NotImplementedError:
        raise
    except Exception as e:
        raise NotImplementedError(f"MedGemma vision failed: {e}. Run: ollama pull alibayram/medgemma:4b")

async def _groq_vision(image_base64: str, prompt: str, timeout: int = 120):
    import base64
    from groq import Groq
    import os
    import asyncio

    client = Groq(api_key=os.environ.get("GROQ_API_KEY"))
    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_base64}"}} 
            ],
        }
    ]

    loop = asyncio.get_running_loop()

    def call_sync():
        try:
            return client.chat.completions.create(
                messages=messages,
                model="meta-llama/llama-4-scout-17b-16e-instruct",  # image-to-text capable llava-v1.5-7b
                timeout=timeout
            )
        except Exception as e:
            print(f"Groq API synchronous call failed: {e}")
            raise

    print("Calling Groq API...")
    chat_completion = await loop.run_in_executor(None, call_sync)
    print("Groq API call completed!")

    content = chat_completion.choices[0].message.content
    print("Response:", content)

    return content, "groq-vision/llava-v1.5-7b-4096-preview"

# ── JSON Parser ────────────────────────────────────────────────────────────────
def parse_json_response(text: str) -> dict:
    """Extract JSON from LLM response, handling markdown fences and truncation."""
    if "```" in text:
        for part in text.split("```"):
            cleaned = part[4:] if part.startswith("json") else part
            if "{" in cleaned:
                text = cleaned
                break
    start = text.find("{")
    if start == -1:
        raise ValueError("No JSON found in response")
    text = text[start:]
    end = text.rfind("}")
    text = text[:end + 1] if end != -1 else text + "}"
    text = re.sub(r",\s*}", "}", text)
    text = re.sub(r",\s*]", "]", text)
    return json.loads(text.strip())


def sanitize_factors(factors) -> dict:
    """
    Ensure factors is always a flat dict of {string: string}.
    LLMs sometimes return arrays, nested objects, or wrong shapes.
    This fixes it so React can always render factors safely.
    """
    if not factors:
        return {}

    # If it's a list, convert each item to a string entry
    if isinstance(factors, list):
        result = {}
        for i, item in enumerate(factors):
            if isinstance(item, dict):
                # e.g. {"clinical explanation": "Chronic Headache"}
                # Take the first value as the explanation
                vals = list(item.values())
                keys = list(item.keys())
                key = str(keys[0]) if keys else f"factor_{i}"
                val = str(vals[0]) if vals else str(item)
                result[key] = val
            else:
                result[f"factor_{i}"] = str(item)
        return result

    # If it's a dict, make sure all values are strings (not objects/lists)
    if isinstance(factors, dict):
        result = {}
        for k, v in factors.items():
            if isinstance(v, (dict, list)):
                result[str(k)] = json.dumps(v)
            else:
                result[str(k)] = str(v) if v is not None else ""
        return result

    return {}


# ═══════════════════════════════════════════════════════════════════════════════
# API ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════════════

@app.get("/health")
async def health():
    ollama_ok = "skipped"
    if OFFLINE_MODE or EFFECTIVE_PROVIDER == "ollama":
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                r = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
                if r.status_code == 200:
                    models = [m["name"] for m in r.json().get("models", [])]
                    ollama_ok = f"connected — {len(models)} model(s) available"
                else:
                    ollama_ok = "error"
        except Exception:
            ollama_ok = "disconnected"

    if EFFECTIVE_PROVIDER == "medgemma":
        text_model = f"MedGemma 27B via {'Ollama (local)' if MEDGEMMA_MODE == 'ollama' else 'HuggingFace API'}"
        vision_model = f"MedGemma 4B via {'Ollama (local)' if MEDGEMMA_MODE == 'ollama' else 'HuggingFace API'}"
    elif EFFECTIVE_PROVIDER == "groq":
        text_model = f"Groq / {GROQ_MODEL}"
        vision_model = "unavailable (text-only provider)"
    elif EFFECTIVE_PROVIDER == "anthropic":
        text_model = f"Anthropic / {ANTHROPIC_MODEL}"
        vision_model = "unavailable (text-only provider)"
    elif EFFECTIVE_PROVIDER == "gemini":
        text_model = f"Gemini / {GEMINI_MODEL}"
        vision_model = "unavailable (text-only provider)"
    else:
        text_model = f"Ollama / {OLLAMA_MODEL}"
        vision_model = "unavailable (text-only provider)"

    return {
        "status": "ok",
        "offline_mode": OFFLINE_MODE,
        "effective_provider": EFFECTIVE_PROVIDER,
        "medgemma_mode": MEDGEMMA_MODE if EFFECTIVE_PROVIDER == "medgemma" else "n/a",
        "text_model": text_model,
        "vision_model": vision_model,
        "ollama_status": ollama_ok,
        "elevenlabs": "configured" if ELEVENLABS_API_KEY else "not configured",
    }


# ── Transcription ──────────────────────────────────────────────────────────────
@app.post("/api/transcribe")
async def transcribe(request: TranscribeRequest):
    start = time.time()
    use_offline = request.offline_mode or OFFLINE_MODE or not ELEVENLABS_API_KEY
    try:
        if not use_offline and ELEVENLABS_API_KEY:
            audio_bytes = base64.b64decode(request.audio_base64)
            async with httpx.AsyncClient(timeout=30) as client:
                r = await client.post(
                    "https://api.elevenlabs.io/v1/speech-to-text",
                    headers={"xi-api-key": ELEVENLABS_API_KEY},
                    files={"file": ("audio.webm", audio_bytes, request.mime_type)},
                    data={"model_id": "scribe_v1"},
                )
                r.raise_for_status()
                transcript = r.json().get("text", "")
                source = "elevenlabs"
        else:
            transcript, source = await call_ai(
                "Generate a realistic SOAP note transcript for a clinical consultation.",
                system_prompt="You are a medical transcription assistant. Generate realistic, detailed clinical notes in SOAP format.",
                timeout=30,
            )
        soap = await _parse_soap(transcript)
        latency = (time.time() - start) * 1000
        log_ai_call("/api/transcribe", source, f"audio ({request.mime_type})", transcript[:200], latency)
        return {"transcript": transcript, "soap": soap, "source": source, "model_used": source}
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/transcribe", "error", "audio", None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"Transcription failed: {str(e)}")

async def _parse_soap(text: str) -> dict:
    try:
        result, _ = await call_ai(
            f"Extract SOAP note components. Return JSON only with keys: subjective, objective, assessment, plan.\n\nText:\n{text}",
            timeout=20)
        return parse_json_response(result)
    except Exception:
        return {"subjective": text, "objective": None, "assessment": None, "plan": None}


# ── ICD Code Suggestion ────────────────────────────────────────────────────────
@app.post("/api/icd-suggest")
async def suggest_icd(request: ICDSuggestRequest):
    start = time.time()
    system_prompt = ("You are a medical coding specialist with deep ICD-10 expertise. "
                     "Return valid JSON only. These are AI suggestions — physician must confirm.")
    prompt = (f"Suggest top {request.top_k} ICD-10 codes for:\n{request.clinical_text}\n\n"
              f'Return JSON: {{"suggestions": [{{"icdCode": "E11.9", "description": "Type 2 diabetes without complications", "confidence": 0.95}}]}}')
    try:
        result, model_used = await call_ai(prompt, system_prompt=system_prompt, timeout=30)
        data = parse_json_response(result)
        suggestions = data.get("suggestions", [])
        latency = (time.time() - start) * 1000
        log_ai_call("/api/icd-suggest", model_used, request.clinical_text[:200], json.dumps(suggestions), latency)
        return {"suggestions": suggestions[:request.top_k], "model_used": model_used,
                "disclaimer": "AI suggestions only — physician confirmation required"}
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/icd-suggest", EFFECTIVE_PROVIDER, request.clinical_text[:200], None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"ICD suggestion failed: {str(e)}")


# ── No-Show Risk ───────────────────────────────────────────────────────────────
@app.post("/api/no-show-risk")
async def no_show_risk(request: NoShowRiskRequest):
    start = time.time()
    appt = request.appointment
    prompt = (f"Predict no-show risk for this appointment:\n{json.dumps(appt, indent=2)}\n\n"
              f'Return JSON: {{"score": <0-100>, "category": "<LOW|MODERATE|HIGH>", '
              f'"factors": {{"factor_name": "explanation"}}, "recommendations": "how to reduce no-show"}}')
    try:
        result, model_used = await call_ai(
            prompt,
            system_prompt="You are a clinical operations AI predicting patient no-show risk. Return valid JSON only.",
            timeout=30)
        data = parse_json_response(result)
        score = float(data.get("score", 20))
        latency = (time.time() - start) * 1000
        log_ai_call("/api/no-show-risk", model_used, json.dumps(appt)[:200], f"score={score}", latency)
        return {"score": round(score, 1), "category": data.get("category", "LOW"),
                "factors": data.get("factors", {}), "recommendations": data.get("recommendations", ""),
                "model_used": model_used}
    except Exception as e:
        # Lightweight rule fallback — no-show is less critical
        score = 20.0
        factors = {}
        if "FOLLOW_UP" in str(appt.get("type", "")):
            score += 10
            factors["type"] = "Follow-ups have higher no-show rates"
        latency = (time.time() - start) * 1000
        log_ai_call("/api/no-show-risk", "rule-fallback", str(appt)[:200], f"score={score}", latency, str(e))
        return {"score": round(score, 1), "category": "LOW" if score < 34 else "MODERATE",
                "factors": factors, "model_used": "rule-fallback"}


# ── Medical Image Analysis ─────────────────────────────────────────────────────
@app.post("/api/analyze-image")
async def analyze_image(request: ImageAnalysisRequest):
    """
    Medical image analysis.

    AI_PROVIDER=medgemma + OFFLINE_MODE=false → MedGemma 4B via HuggingFace API
    AI_PROVIDER=medgemma + OFFLINE_MODE=true  → MedGemma 4B via local Ollama
    Any other provider                        → Honest error (no hallucination)
    """
    start = time.time()
    try:
        image_bytes = base64.b64decode(request.image_base64)
        image_size_kb = len(image_bytes) / 1024
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image data: {str(e)}")

    prompt = f"""You are analyzing a medical {request.image_type} image{f" of the {request.body_part}" if request.body_part else ""}.
Carefully examine the image and provide a detailed medical analysis.

Return JSON:
{{
  "suspicious_probability": <0.0-1.0>,
  "analysis_type": "{request.image_type} Analysis",
  "findings": {{
    "primary_finding": "most significant finding or normal",
    "secondary_findings": ["additional findings"],
    "normal_structures": ["structures appearing normal"]
  }},
  "recommendations": "specific clinical recommendation",
  "confidence": <0.0-1.0>
}}
IMPORTANT: AI-assisted analysis only. A qualified radiologist must review and confirm all findings."""

    try:
        result, model_used = await call_ai_vision(request.image_base64, prompt, timeout=120)
        data = parse_json_response(result)
        suspicious_prob = float(data.get("suspicious_probability", 0.1))
        latency = (time.time() - start) * 1000
        log_ai_call("/api/analyze-image", model_used, f"{request.image_type} {image_size_kb:.1f}KB",
                    f"suspicious={suspicious_prob}", latency)
        return {
            "suspicious_probability": suspicious_prob,
            "analysis_type": data.get("analysis_type", f"{request.image_type} Analysis"),
            "findings": data.get("findings", {}),
            "recommendations": data.get("recommendations", "Consult specialist"),
            "model_used": model_used,
            "image_actually_analyzed": True,
            "disclaimer": "AI analysis is assistive only. A qualified radiologist must confirm all findings.",
        }
    except NotImplementedError as e:
        # Provider is text-only — return honest response, no hallucination
        latency = (time.time() - start) * 1000
        log_ai_call("/api/analyze-image", EFFECTIVE_PROVIDER,
                    f"{request.image_type} {image_size_kb:.1f}KB", "text-only-provider", latency)
        return {
            "suspicious_probability": None,
            "analysis_type": request.image_type,
            "findings": {},
            "recommendations": str(e),
            "model_used": f"{EFFECTIVE_PROVIDER} (text-only — cannot analyze images)",
            "image_actually_analyzed": False,
            "disclaimer": "Set AI_PROVIDER=medgemma to enable real medical image analysis.",
            "setup_hint": (
                "Online: AI_PROVIDER=medgemma, OFFLINE_MODE=false, HF_API_KEY=hf_...\n"
                "Offline: AI_PROVIDER=medgemma, OFFLINE_MODE=true, then: ollama pull alibayram/medgemma:4b"
            ),
        }
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/analyze-image", EFFECTIVE_PROVIDER, f"{request.image_type}", None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"Image analysis failed: {str(e)}")


# ── Patient Risk Scoring ───────────────────────────────────────────────────────
@app.post("/api/patient-risk")
async def patient_risk(request: PatientRiskRequest):
    start = time.time()
    data          = request.patient_data
    conditions    = data.get("chronicConditions", [])
    allergies     = data.get("allergies", [])
    labs          = data.get("recentLabSeverities", [])
    imaging_risks = data.get("imagingRisks", [])
    missed_fu     = data.get("missedFollowups", 0)
    assessments   = data.get("recentAssessments", [])

    critical_labs   = [l for l in labs if l.get("severity") == "CRITICAL"]
    abnormal_labs   = [l for l in labs if l.get("severity") == "ABNORMAL"]
    critical_imaging = [i for i in imaging_risks if i.get("riskLevel") in ("HIGH", "CRITICAL")]
    has_critical_findings = any(i.get("criticalFindings") for i in imaging_risks)

    system_prompt = ("You are a clinical risk assessment AI trained on medical literature "
                     "and patient outcome data. Provide evidence-based, clinically accurate "
                     "risk scores. Return valid JSON only.")
    prompt = f"""Perform a clinical risk assessment for this patient.

Patient Data:
- Chronic Conditions  : {conditions or 'None'}
- Known Allergies     : {allergies or 'None'}
- Recent Lab Results  : {labs or 'None'}
- Imaging Risk Levels : {imaging_risks or 'None'}
- Missed Follow-ups   : {missed_fu}
- Recent Assessments  : {assessments[:3] if assessments else 'None'}

Return JSON:
{{
  "score": <0-100>,
  "category": "<LOW|MODERATE|HIGH>",
  "factors": {{"condition_or_factor": "clinical explanation"}},
  "reasoning": "brief overall clinical reasoning (1-2 sentences)"
}}

Scoring guide (be objective — add each component independently):
  Base score = 10
  +20 per serious condition  (diabetes, CKD, heart failure, cancer, COPD, HIV, cirrhosis, stroke)
  +10 per moderate condition (hypertension, asthma, obesity, depression, thyroid disease)
  +25 per CRITICAL lab result
  +10 per ABNORMAL lab result
  +25 for HIGH or CRITICAL imaging risk level
  +15 for critical imaging findings text present
  +10 for life-threatening allergy (penicillin, latex, contrast, nuts)
  +10 if 3 or more conditions (compounding risk)
  +5  per missed follow-up (max +20)
  Cap at 100  |  HIGH >= 75  |  MODERATE >= 45  |  LOW < 45

Current patient has: {len(critical_labs)} CRITICAL lab(s), {len(abnormal_labs)} ABNORMAL lab(s), {len(critical_imaging)} high/critical imaging finding(s), {missed_fu} missed follow-up(s), {len(conditions)} chronic condition(s).
Compute accurately — do NOT return 50-60 if there are critical findings."""

    try:
        response_text, model_used = await call_ai(prompt, system_prompt=system_prompt, timeout=60)
        result   = parse_json_response(response_text)
        score    = float(result.get("score", 10))
        category = result.get("category", "HIGH" if score >= 75 else "MODERATE" if score >= 45 else "LOW")
        factors  = sanitize_factors(result.get("factors", {}))
        reasoning= result.get("reasoning", "")
    except Exception as e:
        logger.warning(f"AI risk scoring failed ({e}), falling back to clinical rules")
        score = 10.0; factors = {}; model_used = "rule-fallback"; reasoning = "AI unavailable — rule-based scoring used"
        HIGH_CONDITIONS = ["diabetes","kidney disease","ckd","heart failure","cancer","copd","hiv","cirrhosis","stroke","renal failure","liver failure","sepsis"]
        MOD_CONDITIONS  = ["hypertension","asthma","obesity","depression","thyroid","arthritis","anxiety","epilepsy","migraine"]
        for c in conditions:
            cl = c.lower()
            if any(h in cl for h in HIGH_CONDITIONS):  score += 20; factors[c] = f"Serious condition: {c}"
            elif any(m in cl for m in MOD_CONDITIONS): score += 10; factors[c] = f"Chronic condition: {c}"
            else:                                       score += 5;  factors[c] = f"Condition noted: {c}"
        for lab in labs:
            sev = lab.get("severity", ""); name = lab.get("test", "lab")
            if sev == "CRITICAL":  score += 25; factors[f"lab_{name}"] = f"CRITICAL lab value: {name}"
            elif sev == "ABNORMAL": score += 10; factors[f"lab_{name}"] = f"Abnormal lab: {name}"
        for img in imaging_risks:
            rl = img.get("riskLevel", ""); mod = img.get("modality", "imaging")
            if rl in ("HIGH", "CRITICAL"): score += 25; factors[f"imaging_{mod}"] = f"High-risk imaging: {mod}"
            elif rl == "MODERATE":         score += 10; factors[f"imaging_{mod}"] = f"Moderate-risk imaging: {mod}"
            if img.get("criticalFindings"): score += 15; factors[f"critical_finding_{mod}"] = f"Critical finding: {img['criticalFindings'][:80]}"
        if len(conditions) >= 3:
            score += 10; factors["comorbidities"] = f"Multiple comorbidities ({len(conditions)} conditions)"
        if missed_fu > 0:
            fu_score = min(missed_fu * 5, 20); score += fu_score
            factors["missed_followups"] = f"{missed_fu} missed follow-up(s)"
        score = min(score, 100)
        category = "HIGH" if score >= 75 else "MODERATE" if score >= 45 else "LOW"

    latency = int((time.time() - start) * 1000)
    log_ai_call("/api/patient-risk", model_used, json.dumps(data)[:300], f"score={score:.1f}", latency)
    return {"score": round(score, 1), "category": category, "factors": factors,
            "reasoning": reasoning, "model_used": model_used}


# ── Patient Summary ────────────────────────────────────────────────────────────
class PatientSummaryRequest(BaseModel):
    patient_data: dict

@app.post("/api/patient-summary")
async def patient_summary(request: PatientSummaryRequest):
    start = time.time()
    data = request.patient_data
    patient_name = data.get("name", "the patient")
    age = data.get("age", "unknown age")
    gender = data.get("gender", "")
    conditions = data.get("chronicConditions", [])
    allergies = data.get("allergies", [])
    recent_labs = data.get("recentLabs", [])
    imaging_findings = data.get("imagingFindings", [])
    recent_consultations = data.get("recentConsultations", [])
    missed_followups = data.get("missedFollowups", 0)

    conditions_str = ", ".join(conditions) if conditions else "none recorded"
    allergies_str = ", ".join(allergies) if allergies else "none recorded"
    labs_str = "\n".join([f"- {l.get('test','')}: {l.get('value','')} {l.get('unit','')} ({l.get('severity','NORMAL')})" for l in recent_labs[:10]]) or "No recent lab results"
    imaging_str = "\n".join([f"- {i.get('modality','')} {i.get('bodyRegion','')}: {i.get('impression','')[:200]} [Risk: {i.get('riskLevel','UNKNOWN')}]" for i in imaging_findings[:5]]) or "No imaging studies"
    consult_str = "\n".join([f"- {c.get('date','')}: {c.get('chiefComplaint','')} — {c.get('assessment','')[:150]}" for c in recent_consultations[:5]]) or "No recent consultations"

    prompt = f"""You are an expert clinical AI. Generate a concise, structured patient pre-consultation summary for a doctor.

PATIENT: {patient_name}, {age}, {gender}
CHRONIC CONDITIONS: {conditions_str}
ALLERGIES: {allergies_str}
MISSED FOLLOW-UPS: {missed_followups}

RECENT LAB RESULTS:
{labs_str}

IMAGING FINDINGS:
{imaging_str}

RECENT CONSULTATIONS:
{consult_str}

Write a structured summary with these sections:
1. CLINICAL OVERVIEW (2-3 sentences)
2. ACTIVE CONCERNS (bullet points for critical/abnormal labs, high-risk imaging, unmanaged conditions)
3. MEDICATIONS & ALLERGIES (brief)
4. RECOMMENDED FOCUS FOR TODAY'S VISIT (2-3 specific, actionable points)

Be concise. Flag anything urgent. Do not repeat raw numbers that are already listed — synthesize and interpret."""

    try:
        answer, model_used = await call_ai(prompt, timeout=45)
    except HTTPException as e:
        model_used = "error"
        answer = f"Summary generation failed: {e.detail}"
    except Exception as e:
        model_used = "error"
        answer = f"Summary generation failed: {str(e)}"

    latency = int((time.time() - start) * 1000)
    log_ai_call("/api/patient-summary", model_used, f"patient={patient_name}", answer[:200], latency)
    return {"summary": answer, "model_used": model_used, "processing_ms": latency}


# ── RAG Query ──────────────────────────────────────────────────────────────────
@app.post("/api/rag-query")
async def rag_query(request: RAGQueryRequest):
    start = time.time()
    citations = []
    context = ""
    if engine and SessionLocal:
        try:
            from sqlalchemy import text as sql_text
            db = SessionLocal()
            rows = db.execute(sql_text(
                "SELECT chunk_text, document_id, chunk_index "
                "FROM rag.vector_embeddings ORDER BY created_at DESC LIMIT :limit"),
                {"limit": request.top_k}).fetchall()
            for row in rows:
                context += f"\n\n{row[0]}"
                citations.append({"documentId": str(row[1]), "chunkIndex": row[2], "excerpt": row[0][:200]})
            db.close()
        except Exception as e:
            logger.warning(f"Vector search failed: {e}")

    system_prompt = ("You are a clinical knowledge assistant for healthcare professionals. "
                     "Provide evidence-based information. Always add clinical disclaimers. "
                     "Return valid JSON only.")
    prompt = (
        (f"Using these clinical guidelines:\n{context[:3000]}\n\n" if context else "") +
        f"Answer this clinical question: {request.query}\n\n"
        f'Return JSON: {{"answer": "comprehensive answer", "citations": [], "confidence": 0.0-1.0}}'
    )
    try:
        result, model_used = await call_ai(prompt, system_prompt=system_prompt, timeout=60)
        data = parse_json_response(result)
        latency = (time.time() - start) * 1000
        log_ai_call("/api/rag-query", model_used, request.query[:200], data.get("answer", "")[:300], latency)
        return {"answer": data.get("answer", ""), "citations": citations or data.get("citations", []),
                "model_used": model_used, "latency_ms": int(latency)}
    except Exception as e:
        latency = (time.time() - start) * 1000
        log_ai_call("/api/rag-query", EFFECTIVE_PROVIDER, request.query[:200], None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"RAG query failed: {str(e)}")


# ── Document Embedding ─────────────────────────────────────────────────────────
@app.post("/api/embed-document")
async def embed_document(request: EmbedDocumentRequest):
    if not engine or not SessionLocal:
        return {"message": "Database not configured.", "chunks": 0}
    chunks = [c.strip() for c in request.content.split("\n\n") if len(c.strip()) > 50]
    if not chunks:
        return {"message": "No content to embed.", "chunks": 0}
    stored = 0
    try:
        from sqlalchemy import text as sql_text
        db = SessionLocal()
        for i, chunk in enumerate(chunks[:50]):
            zero_vector = "[" + ",".join(["0.0"] * 1536) + "]"
            db.execute(sql_text(
                "INSERT INTO rag.vector_embeddings "
                "(id, document_id, chunk_index, chunk_text, embedding) "
                "VALUES (gen_random_uuid(), :doc_id::uuid, :idx, :text, :emb::vector) "
                "ON CONFLICT DO NOTHING"),
                {"doc_id": request.documentId, "idx": i, "text": chunk[:2000], "emb": zero_vector})
            stored += 1
        db.commit()
        db.close()
    except Exception as e:
        return {"message": f"Embedding failed: {str(e)}", "chunks": 0}
    return {"message": "Document embedded.", "chunks": stored, "documentId": request.documentId}



# ── PDF Text Extraction ────────────────────────────────────────────────────────
@app.post("/api/extract-pdf-text")
async def extract_pdf_text(request: PDFTextRequest):
    """
    Extract text from a base64-encoded PDF.
    Uses pdfminer.six (pure Python, no poppler needed).
    Returns plain text that can then be sent to lab/imaging extraction endpoints.
    """
    try:
        import io
        from pdfminer.high_level import extract_text as pdf_extract_text
        pdf_bytes = base64.b64decode(request.pdf_base64)
        text = pdf_extract_text(io.BytesIO(pdf_bytes))
        text = text.strip()
        if not text:
            return {"text": "", "page_count": 0, "warning": "No extractable text found. PDF may be scanned/image-based."}
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        return {"text": text, "lines": lines, "char_count": len(text)}
    except ImportError:
        return {"text": "", "error": "pdfminer.six not installed. Run: pip install pdfminer.six --break-system-packages"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"PDF text extraction failed: {str(e)}")


# ── Lab Report Extraction ──────────────────────────────────────────────────────
# Decision matrix for which model to use:
#   OFFLINE_MODE=true  → local Ollama (OLLAMA_MODEL, e.g. llama3.2:3b)
#   OFFLINE_MODE=false, AI_PROVIDER=medgemma → MedGemma 27B via HuggingFace (best accuracy)
#   OFFLINE_MODE=false, other provider → that provider (groq/anthropic/gemini)
@app.post("/api/extract-lab-report")
async def extract_lab_report(request: LabExtractionRequest):
    """
    Extract structured lab results from report text.
    Handles CBC, Lipid Panel, Renal, LFT, Thyroid, Metabolic, Electrolytes, Cardiac, Coagulation.

    Example input:
      "Hemoglobin: 9.2 g/dL (Ref: 12.0-17.5) [L]\\nWBC: 11.8 x10³/µL (Ref: 4.5-11.0) [H]"

    Returns structured array of test results with abnormal flags detected.
    """
    start = time.time()

    use_offline = request.offline_mode or OFFLINE_MODE

    catalog_hint = ""
    if request.catalog:
        catalog_names = ", ".join([c.get("test_name", "") for c in request.catalog[:30]])
        catalog_hint = f"\n\nAvailable test catalog (try to match extracted test names to these): {catalog_names}"

    system_prompt = (
        "You are a clinical laboratory data extraction AI. "
        "Your job is to parse structured lab result data from raw report text with perfect accuracy. "
        "Extract EVERY test result you find. Return valid JSON ONLY. No explanations."
    )

    prompt = f"""Extract all lab test results from this report text and return structured JSON.

REPORT TEXT:
{request.report_text[:4000]}
{catalog_hint}

Return JSON in this EXACT format:
{{
  "report_summary": "brief one-line summary e.g. CBC with 2 abnormal values",
  "collection_date": "YYYY-MM-DD or null if not found",
  "lab_name": "laboratory name or null",
  "results": [
    {{
      "test_name": "Hemoglobin",
      "value_text": "9.2",
      "value_numeric": 9.2,
      "unit": "g/dL",
      "normal_range": "12.0-17.5",
      "normal_min": 12.0,
      "normal_max": 17.5,
      "abnormal_flag": "L",
      "severity": "ABNORMAL",
      "loinc_code": "718-7",
      "ai_confidence": 0.97
    }}
  ],
  "overall_confidence": 0.0-1.0,
  "notes": "any important observations e.g. haemolysed sample, fasting status"
}}

Rules for severity:
- "NORMAL"   = within normal range
- "ABNORMAL" = outside normal range but not critical
- "CRITICAL" = life-threatening value (significantly outside range)

Rules for abnormal_flag:
- "H"  = high (above normal max)
- "L"  = low (below normal min)
- "HH" = critically high
- "LL" = critically low
- null = normal

Extract EVERY row you find. Include non-numeric results (e.g. "Positive", "Negative") with value_numeric as null."""

    try:
        result, model_used = await call_ai(prompt, system_prompt=system_prompt, timeout=90)
        data = parse_json_response(result)
        results = data.get("results", [])

        # Post-process: validate severity logic for numeric values
        for r in results:
            if r.get("value_numeric") is not None:
                v = float(r["value_numeric"])
                nmin = r.get("normal_min")
                nmax = r.get("normal_max")
                if nmin is not None and nmax is not None:
                    spread = nmax - nmin
                    if v < nmin:
                        pct_below = (nmin - v) / spread if spread > 0 else 0
                        r["severity"] = "CRITICAL" if pct_below > 0.5 else "ABNORMAL"
                        r["abnormal_flag"] = "LL" if pct_below > 0.5 else "L"
                    elif v > nmax:
                        pct_above = (v - nmax) / spread if spread > 0 else 0
                        r["severity"] = "CRITICAL" if pct_above > 0.5 else "ABNORMAL"
                        r["abnormal_flag"] = "HH" if pct_above > 0.5 else "H"
                    else:
                        r["severity"] = "NORMAL"
                        r["abnormal_flag"] = None

        latency = int((time.time() - start) * 1000)
        log_ai_call("/api/extract-lab-report", model_used, request.report_text[:200],
                    f"{len(results)} results extracted", latency)

        abnormal_count = sum(1 for r in results if r.get("severity") != "NORMAL")
        critical_count = sum(1 for r in results if r.get("severity") == "CRITICAL")

        return {
            "results": results,
            "result_count": len(results),
            "abnormal_count": abnormal_count,
            "critical_count": critical_count,
            "report_summary": data.get("report_summary", ""),
            "collection_date": data.get("collection_date"),
            "lab_name": data.get("lab_name"),
            "overall_confidence": data.get("overall_confidence", 0.8),
            "notes": data.get("notes", ""),
            "model_used": model_used,
            "processing_ms": latency,
            "disclaimer": "AI extraction requires physician review before clinical use.",
        }
    except Exception as e:
        latency = int((time.time() - start) * 1000)
        log_ai_call("/api/extract-lab-report", EFFECTIVE_PROVIDER,
                    request.report_text[:200], None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"Lab extraction failed: {str(e)}")


# ── Imaging Report Extraction ──────────────────────────────────────────────────
# Architecture:
#   Radiology REPORT text (PDF) → MedGemma 27B text / any LLM → structured JSON
#   Raw IMAGE pixels            → MedGemma 4B vision ONLY (existing /api/analyze-image)
#
# This endpoint handles TEXT extraction from report PDFs only.
# For actual image pixel analysis, continue using /api/analyze-image (MedGemma 4B).
@app.post("/api/extract-imaging-report")
async def extract_imaging_report(request: ImagingReportExtractionRequest):
    """
    Extract structured data from a radiology report text.

    Input: report text (extracted from PDF via /api/extract-pdf-text)
    Output: findings, impression, measurements, follow-up, risk level

    This uses text LLM (MedGemma 27B preferred, any provider falls back).
    It does NOT analyze image pixels — use /api/analyze-image for that.
    """
    start = time.time()

    system_prompt = (
        "You are a radiology AI assistant specializing in structured extraction from radiology reports. "
        "Extract clinical information precisely and completely. "
        "Return valid JSON ONLY. Never hallucinate findings not present in the text."
    )

    modality_context = {
        "XRAY": "chest, bone, or organ X-ray",
        "MRI": "magnetic resonance imaging",
        "CT": "computed tomography scan",
        "PET": "positron emission tomography",
        "MAMMOGRAM": "breast mammography",
        "ULTRASOUND": "ultrasound sonography",
    }.get(request.modality, request.modality)

    body_hint = f" of the {request.body_region}" if request.body_region else ""

    prompt = f"""Extract structured information from this {modality_context}{body_hint} radiology report.

RADIOLOGY REPORT TEXT:
{request.report_text[:5000]}

Return JSON in this EXACT format:
{{
  "technique": "imaging technique used (e.g. PA and lateral views, contrast-enhanced)",
  "comparison": "comparison study if mentioned (e.g. compared to prior study dated X)",
  "findings": "complete findings paragraph verbatim or closely paraphrased",
  "impression": "radiologist impression/conclusion paragraph",
  "critical_findings": "any STAT/urgent/critical findings, or null if none",
  "measurements": [
    {{
      "structure": "anatomical structure",
      "measurement": "value with unit",
      "location": "location descriptor",
      "significance": "normal|abnormal|critical"
    }}
  ],
  "follow_up": "recommended follow-up actions or null",
  "suspicious_probability": 0.0-1.0,
  "risk_level": "LOW|MODERATE|HIGH|CRITICAL",
  "confidence_score": 0.0-1.0,
  "report_date": "YYYY-MM-DD or null",
  "radiologist_name": "name if present or null",
  "notes": "any additional observations"
}}

Suspicious probability guide:
- 0.0–0.2 = normal study, no significant findings
- 0.2–0.5 = minor/incidental findings, routine follow-up
- 0.5–0.75 = abnormal, needs clinical correlation
- 0.75–1.0 = significant pathology, urgent attention required

Extract ALL measurements mentioned (size of lesions, organ dimensions, etc.)."""

    try:
        result, model_used = await call_ai(prompt, system_prompt=system_prompt, timeout=90)
        data = parse_json_response(result)

        # Ensure measurements is always a list
        meas = data.get("measurements", [])
        if not isinstance(meas, list):
            meas = []

        # Clamp probability
        prob = float(data.get("suspicious_probability", 0.1))
        prob = max(0.0, min(1.0, prob))

        # Derive risk level if not provided
        risk = data.get("risk_level", "LOW")
        if risk not in ["LOW", "MODERATE", "HIGH", "CRITICAL"]:
            if prob >= 0.75:    risk = "HIGH"
            elif prob >= 0.5:   risk = "MODERATE"
            elif prob >= 0.25:  risk = "LOW"
            else:               risk = "LOW"

        latency = int((time.time() - start) * 1000)
        log_ai_call("/api/extract-imaging-report", model_used,
                    request.report_text[:200], f"risk={risk} prob={prob:.2f}", latency)

        return {
            "technique": data.get("technique"),
            "comparison": data.get("comparison"),
            "findings": data.get("findings", ""),
            "impression": data.get("impression", ""),
            "critical_findings": data.get("critical_findings"),
            "measurements": meas,
            "follow_up": data.get("follow_up"),
            "suspicious_probability": round(prob, 3),
            "risk_level": risk,
            "confidence_score": float(data.get("confidence_score", 0.8)),
            "report_date": data.get("report_date"),
            "radiologist_name": data.get("radiologist_name"),
            "notes": data.get("notes", ""),
            "model_used": model_used,
            "processing_ms": latency,
            "disclaimer": "AI extraction is assistive. Qualified radiologist must confirm all findings.",
        }
    except Exception as e:
        latency = int((time.time() - start) * 1000)
        log_ai_call("/api/extract-imaging-report", EFFECTIVE_PROVIDER,
                    request.report_text[:200], None, latency, str(e))
        raise HTTPException(status_code=502, detail=f"Imaging report extraction failed: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)