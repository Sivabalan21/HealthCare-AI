'use strict';

const axios = require('axios');
const { prisma } = require('../utils/prisma');
const { dequeueNotification, acknowledgeNotification, requeueNotification } = require('../utils/redis');
const logger = require('../utils/logger');

const MAX_RETRY_ATTEMPTS = parseInt(process.env.NOTIFICATION_RETRY_ATTEMPTS || '3');
const OFFLINE_MODE = process.env.OFFLINE_MODE === 'true';
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';

// PHI fields that must be redacted before voice alerts
const PHI_REDACT_FIELDS = ['firstName', 'lastName', 'mrn', 'dob', 'ssn', 'phone', 'email', 'address'];

function redactPHIFromText(text) {
  if (!text) return text;
  // Remove common PHI patterns: MRN numbers, dates, phone numbers
  return text
    .replace(/MRN-[A-Z0-9-]+/g, 'MRN-REDACTED')
    .replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, '[PHONE-REDACTED]')
    .replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, '[DATE-REDACTED]')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '[DATE-REDACTED]');
}

async function sendVoiceAlert(text) {
  if (OFFLINE_MODE || !ELEVENLABS_API_KEY) {
    logger.info('Voice alert skipped - offline mode or no API key');
    return false;
  }

  const redactedText = redactPHIFromText(text);

  try {
    await axios.post(
      `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
      {
        text: redactedText,
        model_id: 'eleven_monolingual_v1',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      },
      {
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
        responseType: 'arraybuffer',
      }
    );
    logger.info('Voice alert sent via ElevenLabs (PHI redacted)');
    return true;
  } catch (err) {
    logger.error('ElevenLabs voice alert failed:', { error: err.message });
    return false;
  }
}

async function processInAppNotification(notification, deliveryLog) {
  // In-app notifications are stored in DB and read via API
  // Mark as delivered immediately since it's just a DB record
  await prisma.notificationDeliveryLog.update({
    where: { id: deliveryLog.id },
    data: {
      status: 'DELIVERED',
      deliveredAt: new Date(),
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
  return true;
}

async function processVoiceNotification(notification, deliveryLog) {
  if (OFFLINE_MODE) {
    await prisma.notificationDeliveryLog.update({
      where: { id: deliveryLog.id },
      data: {
        status: 'SKIPPED',
        errorMessage: 'Voice alerts disabled in offline mode.',
        attemptCount: { increment: 1 },
        lastAttemptAt: new Date(),
      },
    });
    return true;
  }

  const success = await sendVoiceAlert(notification.body);
  await prisma.notificationDeliveryLog.update({
    where: { id: deliveryLog.id },
    data: {
      status: success ? 'DELIVERED' : 'FAILED',
      deliveredAt: success ? new Date() : undefined,
      errorMessage: success ? null : 'ElevenLabs API call failed',
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
  return success;
}

async function processNotification(job) {
  const { notificationId, channel, attemptNumber = 1 } = job;

  logger.info('Processing notification', { notificationId, channel, attempt: attemptNumber });

  // Get delivery log
  const deliveryLog = await prisma.notificationDeliveryLog.findFirst({
    where: { notificationId, channel },
  });

  if (!deliveryLog) {
    logger.error('Delivery log not found', { notificationId, channel });
    return;
  }

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notification) {
    logger.error('Notification not found', { notificationId });
    return;
  }

  try {
    let success = false;

    if (channel === 'IN_APP') {
      success = await processInAppNotification(notification, deliveryLog);
    } else if (channel === 'VOICE') {
      success = await processVoiceNotification(notification, deliveryLog);
    } else {
      // Unknown channel - mark as failed
      await prisma.notificationDeliveryLog.update({
        where: { id: deliveryLog.id },
        data: { status: 'FAILED', errorMessage: `Unknown channel: ${channel}` },
      });
    }

    if (!success && attemptNumber < MAX_RETRY_ATTEMPTS) {
      logger.warn('Notification delivery failed, will retry', { notificationId, attempt: attemptNumber });
      // Exponential backoff delay
      setTimeout(() => {
        const { enqueueNotification } = require('../utils/redis');
        enqueueNotification({ notificationId, channel, attemptNumber: attemptNumber + 1 });
      }, Math.pow(2, attemptNumber) * 1000);
    } else if (!success && attemptNumber >= MAX_RETRY_ATTEMPTS) {
      logger.error('Notification permanently failed after max retries', { notificationId, channel });
      await prisma.notificationDeliveryLog.update({
        where: { id: deliveryLog.id },
        data: { status: 'PERMANENTLY_FAILED' },
      });
    }
  } catch (err) {
    logger.error('Notification processing error:', { notificationId, error: err.message });
    await prisma.notificationDeliveryLog.update({
      where: { id: deliveryLog.id },
      data: {
        status: attemptNumber >= MAX_RETRY_ATTEMPTS ? 'PERMANENTLY_FAILED' : 'FAILED',
        errorMessage: err.message,
        attemptCount: { increment: 1 },
        lastAttemptAt: new Date(),
      },
    });
  }
}

let workerRunning = false;

async function startWorker() {
  if (workerRunning) return;
  workerRunning = true;
  logger.info('Notification worker started');

  while (workerRunning) {
    try {
      const job = await dequeueNotification(5);
      if (job) {
        await processNotification(job);
        await acknowledgeNotification(job);
      }
    } catch (err) {
      logger.error('Worker loop error:', { error: err.message });
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function stopWorker() {
  workerRunning = false;
  logger.info('Notification worker stopped');
}

module.exports = { startWorker, stopWorker };
