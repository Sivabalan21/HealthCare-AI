'use strict';

const axios = require('axios');
const logger = require('../utils/logger');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://ai-service:8000';
const OFFLINE_MODE = process.env.OFFLINE_MODE === 'true';

async function callAI(endpoint, payload, timeoutMs = 30000) {
  try {
    const response = await axios.post(`${AI_SERVICE_URL}${endpoint}`, payload, { timeout: timeoutMs });
    return { success: true, data: response.data };
  } catch (err) {
    logger.error('AI service call failed:', { endpoint, error: err.message });
    return { success: false, error: err.message, data: null };
  }
}

/**
 * Transcribes audio using ElevenLabs (online) or Ollama (offline)
 */
async function transcribeAudio(audioBase64, mimeType) {
  return callAI('/api/transcribe', { audio_base64: audioBase64, mime_type: mimeType, offline_mode: OFFLINE_MODE });
}

/**
 * Generates ICD code suggestions from clinical note text
 */
async function suggestICDCodes(clinicalText) {
  return callAI('/api/icd-suggest', { clinical_text: clinicalText, offline_mode: OFFLINE_MODE });
}

/**
 * Computes no-show risk score for an appointment
 */
async function computeNoShowRisk(appointmentData) {
  return callAI('/api/no-show-risk', { appointment: appointmentData });
}

/**
 * Analyzes a medical image (MedGemma)
 */
async function analyzeImage(imageBase64, imageType, bodyPart) {
  return callAI('/api/analyze-image', { image_base64: imageBase64, image_type: imageType, body_part: bodyPart }, 60000);
}

/**
 * Computes patient risk score from vitals and history
 */
async function computePatientRisk(patientData) {
  return callAI('/api/patient-risk', { patient_data: patientData });
}

/**
 * Queries RAG knowledge base
 */
async function queryRAG(query, topK = 5) {
  return callAI('/api/rag-query', { query, top_k: topK });
}

/**
 * Generates a holistic AI patient summary from all available data
 */
async function generatePatientSummary(patientData) {
  return callAI('/api/patient-summary', { patient_data: patientData }, 45000);
}

module.exports = { transcribeAudio, suggestICDCodes, computeNoShowRisk, analyzeImage, computePatientRisk, queryRAG, generatePatientSummary };