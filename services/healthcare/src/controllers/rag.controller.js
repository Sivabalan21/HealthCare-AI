'use strict';

const path = require('path');
const fs = require('fs');
const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { queryRAG } = require('../services/ai.service');
const logger = require('../utils/logger');

/**
 * GET /api/rag/query - Doctor-only RAG query endpoint
 */
async function queryKnowledge(req, res) {
  if (!req.user.roles.some((r) => ['Doctor', 'Senior Doctor', 'Admin'].includes(r))) {
    throw new AppError('Only doctors can query the clinical knowledge base.', 403, 'FORBIDDEN');
  }

  const { query, topK } = req.body;
  if (!query || !query.trim()) throw new AppError('Query text required.', 400, 'MISSING_QUERY');

  const startTime = Date.now();
  const result = await queryRAG(query.trim(), parseInt(topK || '5'));
  const latencyMs = Date.now() - startTime;

  // Log the query regardless of result
  const logEntry = await prisma.ragQueryLog.create({
    data: {
      queriedByUser: req.user.userId,
      query: query.trim(),
      response: result.success ? (result.data.answer || '') : `ERROR: ${result.error}`,
      citations: result.success ? (result.data.citations || []) : [],
      modelUsed: result.data?.model_used || 'unknown',
      latencyMs,
    },
  });

  if (!result.success) {
    return res.status(502).json({ error: 'RAG query failed.', detail: result.error });
  }

  return res.json({
    answer: result.data.answer,
    citations: result.data.citations || [],
    queryId: logEntry.id,
    latencyMs,
    disclaimer: 'Information is for clinical reference only. Always apply clinical judgment.',
  });
}

/**
 * POST /api/rag/documents - Upload clinical guideline document
 */
async function uploadDocument(req, res) {
  if (!req.user.roles.some((r) => ['Admin', 'Senior Doctor'].includes(r))) {
    throw new AppError('Insufficient permissions to upload guidelines.', 403, 'FORBIDDEN');
  }

  const { title, source, category, version, publishedAt } = req.body;

  let contentText = null;
  let filePath = null;

  if (req.file) {
    filePath = req.file.path;
    // For .txt files, read content directly
    if (req.file.mimetype === 'text/plain') {
      contentText = fs.readFileSync(req.file.path, 'utf8');
    }
  } else if (req.body.contentText) {
    contentText = req.body.contentText;
  }

  if (!contentText && !filePath) {
    throw new AppError('Either file or contentText is required.', 400, 'MISSING_CONTENT');
  }

  const doc = await prisma.guidelineDocument.create({
    data: {
      title,
      source,
      category: category || 'GENERAL',
      version,
      publishedAt: publishedAt ? new Date(publishedAt) : undefined,
      uploadedByUser: req.user.userId,
      filePath,
      contentText,
    },
  });

  // Trigger embedding via AI service (async)
  if (contentText) {
    const { queryRAG: embedDoc } = require('../services/ai.service');
    const axios = require('axios');
    const AI_URL = process.env.AI_SERVICE_URL || 'http://ai-service:8000';

    axios.post(`${AI_URL}/api/embed-document`, {
      documentId: doc.id,
      content: contentText,
      metadata: { title, source, category },
    }).then(() => {
      logger.info('Document embedding triggered', { documentId: doc.id });
    }).catch((err) => {
      logger.error('Document embedding failed:', { documentId: doc.id, error: err.message });
    });
  }

  return res.status(201).json({ message: 'Guideline document uploaded.', document: doc });
}

/**
 * GET /api/rag/documents
 */
async function listDocuments(req, res) {
  const { category, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = { isActive: true };
  if (category) where.category = category;

  const [docs, total] = await Promise.all([
    prisma.guidelineDocument.findMany({
      where,
      skip,
      take: parseInt(limit),
      select: { id: true, title: true, source: true, category: true, version: true, publishedAt: true, createdAt: true, _count: { select: { embeddings: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.guidelineDocument.count({ where }),
  ]);

  return res.json({ data: docs, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

/**
 * GET /api/rag/query-logs
 */
async function getQueryLogs(req, res) {
  const { page = 1, limit = 50 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  // Non-admin users can only see their own logs
  if (!req.user.roles.includes('Admin')) {
    where.queriedByUser = req.user.userId;
  }

  const [logs, total] = await Promise.all([
    prisma.ragQueryLog.findMany({ where, skip, take: parseInt(limit), orderBy: { createdAt: 'desc' } }),
    prisma.ragQueryLog.count({ where }),
  ]);

  return res.json({ data: logs, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

/**
 * DELETE /api/rag/documents/:id (soft delete)
 */
async function deactivateDocument(req, res) {
  const doc = await prisma.guidelineDocument.findUnique({ where: { id: req.params.id } });
  if (!doc) throw new AppError('Document not found.', 404, 'NOT_FOUND');

  await prisma.guidelineDocument.update({ where: { id: req.params.id }, data: { isActive: false } });
  return res.json({ message: 'Document deactivated.' });
}

module.exports = { queryKnowledge, uploadDocument, listDocuments, getQueryLogs, deactivateDocument };
