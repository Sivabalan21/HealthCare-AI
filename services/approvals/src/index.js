'use strict';

require('dotenv').config();
require('express-async-errors');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const logger = require('./utils/logger');
const { errorHandler } = require('./middleware/errorHandler');
const approvalRoutes = require('./routes/approval.routes');
const { prisma } = require('./utils/prisma');

const app = express();
const PORT = process.env.PORT || 3003;

app.use(helmet());
app.use(cors({
  origin: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(','),
  credentials: true,
}));

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max: 200,
  message: { error: 'Too many requests.' },
});
app.use(limiter);

app.use(express.json({ limit: '1mb' }));
app.use(morgan('combined', { stream: { write: (m) => logger.info(m.trim()) }, skip: (r) => r.url === '/health' }));

app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', service: 'approvals-service', offlineMode: process.env.OFFLINE_MODE === 'true' });
  } catch {
    res.status(503).json({ status: 'error' });
  }
});

app.use('/api/approvals', approvalRoutes);

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use(errorHandler);

const shutdown = async (signal) => {
  logger.info(`${signal} received`);
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { logger.error('Unhandled rejection:', { reason }); process.exit(1); });

app.listen(PORT, '0.0.0.0', () => {
  logger.info(`Approvals service running on port ${PORT}`, { offlineMode: process.env.OFFLINE_MODE });
});

module.exports = app;
