'use strict';

require('dotenv').config();
require('express-async-errors');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const logger = require('./utils/logger');
const { prisma } = require('./utils/prisma');
const { startWorker, stopWorker } = require('./workers/notification.worker');
const notificationRoutes = require('./routes/notification.routes');

const app = express();
const PORT = process.env.PORT || 3004;

app.use(helmet());
app.use(cors({
  origin: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(','),
  credentials: true,
}));

app.use(rateLimit({ windowMs: 900000, max: 200, message: { error: 'Too many requests.' } }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('combined', { stream: { write: (m) => logger.info(m.trim()) }, skip: (r) => r.url === '/health' }));

app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', service: 'notifications-service', offline: process.env.OFFLINE_MODE === 'true' });
  } catch {
    res.status(503).json({ status: 'error' });
  }
});

app.use('/api/notifications', notificationRoutes);

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  logger.error('Error:', { message: err.message, stack: err.stack });
  res.status(err.statusCode || 500).json({ error: err.isOperational ? err.message : 'Internal error.' });
});

const shutdown = async (signal) => {
  logger.info(`${signal} received`);
  stopWorker();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { logger.error('Unhandled rejection:', { reason }); process.exit(1); });

app.listen(PORT, '0.0.0.0', async () => {
  logger.info(`Notifications service running on port ${PORT}`);
  // Start worker after slight delay to allow DB connection
  setTimeout(() => startWorker(), 3000);
});

module.exports = app;
