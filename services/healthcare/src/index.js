'use strict';

require('dotenv').config();
require('express-async-errors');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');

const logger = require('./utils/logger');
const { errorHandler } = require('./middleware/errorHandler');
const { authenticate } = require('./middleware/auth.middleware');

// Route modules (10 feature modules)
const patientRoutes = require('./routes/patient.routes');
const appointmentRoutes = require('./routes/appointment.routes');
const clinicalRoutes = require('./routes/clinical.routes');
const labRoutes = require('./routes/lab.routes');
const imagingRoutes = require('./routes/imaging.routes');
const billingRoutes = require('./routes/billing.routes');
const alertsRoutes = require('./routes/alerts.routes');
const ragRoutes = require('./routes/rag.routes');
const dischargeRoutes = require('./routes/discharge.routes');

const { prisma } = require('./utils/prisma');

const app = express();
const PORT = process.env.PORT || 3002;

// ─── Security ─────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(','),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
}));

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '10000'),
  message: { error: 'Too many requests.' },
});
app.use(limiter);

// ─── Parsing ──────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Uploads ──────────────────────────────────────────────────
app.use('/uploads', express.static(process.env.UPLOAD_PATH || '/app/uploads'));

// ─── Logging ─────────────────────────────────────────────────
app.use(morgan('combined', {
  stream: { write: (msg) => logger.info(msg.trim()) },
  skip: (req) => req.url === '/health',
}));

// ─── Health Check ─────────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', service: 'healthcare-service', db: 'connected', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'error', db: 'disconnected' });
  }
});

// ─── All routes require authentication ───────────────────────
app.use('/api', authenticate);

// ─── Feature Module Routes ───────────────────────────────────
app.use('/api/patients', patientRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/clinical', clinicalRoutes);
app.use('/api/lab', labRoutes);
app.use('/api/imaging', imagingRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/alerts', alertsRoutes);
app.use('/api/rag', ragRoutes);
app.use('/api/discharge', dischargeRoutes);

// ─── 404 ──────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// ─── Error Handler ────────────────────────────────────────────
app.use(errorHandler);

// ─── Shutdown ─────────────────────────────────────────────────
const shutdown = async (signal) => {
  logger.info(`${signal} received. Shutting down...`);
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection:', { reason });
  process.exit(1);
});

app.listen(PORT, '0.0.0.0', () => {
  logger.info(`Healthcare service running on port ${PORT}`, { service: 'healthcare-service' });
});

module.exports = app;