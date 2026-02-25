'use strict';

const { prisma } = require('../utils/prisma');
const { dequeueNotification, acknowledgeNotification } = require('../utils/redis');
const { sendEmail }    = require('../providers/email.provider');
const { sendSMS }      = require('../providers/sms.provider');
const { sendWhatsApp } = require('../providers/whatsapp.provider');
const logger           = require('../utils/logger');

const MAX_RETRY_ATTEMPTS = parseInt(process.env.NOTIFICATION_RETRY_ATTEMPTS || '3');
const OFFLINE_MODE       = process.env.OFFLINE_MODE === 'true';
const ELEVENLABS_API_KEY  = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';

// ─────────────────────────────────────────────────────────────────────────────
// PHI redaction for voice channel
// Strips MRNs, phone numbers and dates before sending text to ElevenLabs
// ─────────────────────────────────────────────────────────────────────────────
function redactPHI(text) {
  if (!text) return text;
  return text
    .replace(/MRN-[A-Z0-9-]+/g, 'MRN-REDACTED')
    .replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, '[PHONE-REDACTED]')
    .replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, '[DATE-REDACTED]')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '[DATE-REDACTED]');
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers — update delivery log status
// ─────────────────────────────────────────────────────────────────────────────
async function markDelivered(deliveryLogId) {
  await prisma.notificationDeliveryLog.update({
    where: { id: deliveryLogId },
    data: {
      status: 'DELIVERED',
      deliveredAt: new Date(),
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
}

async function markFailed(deliveryLogId, errorMessage) {
  await prisma.notificationDeliveryLog.update({
    where: { id: deliveryLogId },
    data: {
      status: 'FAILED',
      errorMessage,
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
}

async function markSkipped(deliveryLogId, reason) {
  await prisma.notificationDeliveryLog.update({
    where: { id: deliveryLogId },
    data: {
      status: 'SKIPPED',
      errorMessage: reason,
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Channel processors
// ─────────────────────────────────────────────────────────────────────────────

// IN_APP — just mark delivered; frontend polls via /api/notifications
async function processInApp(notification, deliveryLog) {
  await markDelivered(deliveryLog.id);
  logger.info('In-app notification delivered', { notificationId: notification.id });
  return true;
}

// EMAIL — HTML email via configured provider (SMTP / SendGrid / SES)
async function processEmail(notification, deliveryLog) {
  const meta = notification.metadata || {};
  const to   = meta.recipientEmail || meta.email;

  if (!to) {
    await markFailed(deliveryLog.id, 'No recipientEmail in metadata');
    logger.warn('EMAIL: no recipient', { notificationId: notification.id });
    return false;
  }

  const result = await sendEmail({
    to,
    subject: notification.title,
    html: meta.html || `<p>${notification.body}</p>`,
    text: notification.body,
  });

  if (result.skipped) {
    await markSkipped(deliveryLog.id, result.reason);
    logger.warn('EMAIL skipped', { notificationId: notification.id, reason: result.reason });
    return true; // skipped is not a failure — don't retry
  }

  if (result.success) {
    await markDelivered(deliveryLog.id);
    logger.info('EMAIL delivered', { notificationId: notification.id, to, messageId: result.messageId });
    return true;
  }

  await markFailed(deliveryLog.id, 'Email send failed');
  return false;
}

// SMS — text message via configured provider (Twilio / AWS SNS / MessageBird)
async function processSMS(notification, deliveryLog) {
  const meta = notification.metadata || {};
  const to   = meta.recipientPhone || meta.phone;

  if (!to) {
    await markFailed(deliveryLog.id, 'No recipientPhone in metadata');
    logger.warn('SMS: no recipient phone', { notificationId: notification.id });
    return false;
  }

  const result = await sendSMS({ to, message: notification.body });

  if (result.skipped) {
    await markSkipped(deliveryLog.id, result.reason);
    return true;
  }

  if (result.success) {
    await markDelivered(deliveryLog.id);
    logger.info('SMS delivered', { notificationId: notification.id, to, provider: result.provider });
    return true;
  }

  await markFailed(deliveryLog.id, 'SMS send failed');
  return false;
}

// WHATSAPP — via configured provider (Twilio / Meta / WATI)
async function processWhatsApp(notification, deliveryLog) {
  const meta = notification.metadata || {};
  const to   = meta.recipientPhone || meta.phone;

  if (!to) {
    await markFailed(deliveryLog.id, 'No recipientPhone in metadata');
    logger.warn('WhatsApp: no recipient phone', { notificationId: notification.id });
    return false;
  }

  const result = await sendWhatsApp({ to, message: notification.body });

  if (result.skipped) {
    await markSkipped(deliveryLog.id, result.reason);
    return true;
  }

  if (result.success) {
    await markDelivered(deliveryLog.id);
    logger.info('WhatsApp delivered', { notificationId: notification.id, to, provider: result.provider });
    return true;
  }

  await markFailed(deliveryLog.id, 'WhatsApp send failed');
  return false;
}

// VOICE — AI voice via ElevenLabs (PHI auto-redacted before sending)
async function processVoice(notification, deliveryLog) {
  if (OFFLINE_MODE || !ELEVENLABS_API_KEY) {
    await markSkipped(deliveryLog.id, OFFLINE_MODE ? 'Offline mode' : 'ELEVENLABS_API_KEY not set');
    logger.info('Voice skipped', { notificationId: notification.id });
    return true;
  }

  const axios = require('axios');
  const safeText = redactPHI(notification.body);

  try {
    await axios.post(
      `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
      {
        text: safeText,
        model_id: 'eleven_monolingual_v1',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      },
      {
        headers: { 'xi-api-key': ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
        timeout: 10000,
        responseType: 'arraybuffer',
      }
    );

    await markDelivered(deliveryLog.id);
    logger.info('Voice alert delivered via ElevenLabs', { notificationId: notification.id });
    return true;
  } catch (err) {
    await markFailed(deliveryLog.id, `ElevenLabs error: ${err.message}`);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main processor — routes to correct channel handler
// ─────────────────────────────────────────────────────────────────────────────
async function processNotification(job) {
  const { notificationId, channel, attemptNumber = 1 } = job;
  logger.info('Processing notification', { notificationId, channel, attempt: attemptNumber });

  // Fetch delivery log and notification from DB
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

  // Skip if already successfully delivered
  if (deliveryLog.status === 'DELIVERED') {
    logger.info('Already delivered — skipping', { notificationId });
    return;
  }

  let success = false;

  try {
    switch (channel) {
      case 'IN_APP':    success = await processInApp(notification, deliveryLog);    break;
      case 'EMAIL':     success = await processEmail(notification, deliveryLog);    break;
      case 'SMS':       success = await processSMS(notification, deliveryLog);      break;
      case 'WHATSAPP':  success = await processWhatsApp(notification, deliveryLog); break;
      case 'VOICE':     success = await processVoice(notification, deliveryLog);    break;
      default:
        logger.warn(`Unknown channel: ${channel}`);
        await markFailed(deliveryLog.id, `Unknown channel: ${channel}`);
        return;
    }

    // ── Retry logic ──────────────────────────────────────────────────────────
    // If failed and still under max attempts, re-enqueue with exponential backoff
    if (!success && attemptNumber < MAX_RETRY_ATTEMPTS) {
      const delayMs = Math.pow(2, attemptNumber) * 1000; // 2s, 4s, 8s
      logger.warn('Delivery failed — scheduling retry', {
        notificationId,
        channel,
        attempt: attemptNumber,
        retryInMs: delayMs,
      });

      setTimeout(async () => {
        const { enqueueNotification } = require('../utils/redis');
        await enqueueNotification({
          notificationId,
          channel,
          attemptNumber: attemptNumber + 1,
        });
      }, delayMs);

    } else if (!success && attemptNumber >= MAX_RETRY_ATTEMPTS) {
      // Permanently failed after all retries
      logger.error('Permanently failed after max retries', {
        notificationId,
        channel,
        maxAttempts: MAX_RETRY_ATTEMPTS,
      });
      await prisma.notificationDeliveryLog.update({
        where: { id: deliveryLog.id },
        data: { status: 'PERMANENTLY_FAILED' },
      });
    }

  } catch (err) {
    // Unexpected error during processing
    logger.error('Unexpected error processing notification', {
      notificationId,
      channel,
      attempt: attemptNumber,
      error: err.message,
    });

    const finalStatus = attemptNumber >= MAX_RETRY_ATTEMPTS ? 'PERMANENTLY_FAILED' : 'FAILED';

    await prisma.notificationDeliveryLog.update({
      where: { id: deliveryLog.id },
      data: {
        status: finalStatus,
        errorMessage: err.message,
        attemptCount: { increment: 1 },
        lastAttemptAt: new Date(),
      },
    });

    // Retry if not exhausted
    if (attemptNumber < MAX_RETRY_ATTEMPTS) {
      const delayMs = Math.pow(2, attemptNumber) * 1000;
      setTimeout(async () => {
        const { enqueueNotification } = require('../utils/redis');
        await enqueueNotification({
          notificationId,
          channel,
          attemptNumber: attemptNumber + 1,
        });
      }, delayMs);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Worker loop — continuously polls Redis queue
// Uses BRPOPLPUSH so it blocks until a job arrives (no busy-wait)
// ─────────────────────────────────────────────────────────────────────────────
let workerRunning = false;

async function startWorker() {
  if (workerRunning) return;
  workerRunning = true;

  logger.info('Notification worker started', {
    channels: 'IN_APP, EMAIL, SMS, WHATSAPP, VOICE',
    maxRetries: MAX_RETRY_ATTEMPTS,
    offlineMode: OFFLINE_MODE,
  });

  while (workerRunning) {
    try {
      // Blocks for up to 5 seconds waiting for a job — efficient, no busy-wait
      const job = await dequeueNotification(5);

      if (job) {
        await processNotification(job);
        await acknowledgeNotification(job);
      }
    } catch (err) {
      logger.error('Worker loop error', { error: err.message });
      // Brief pause before continuing to avoid tight error loop
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

function stopWorker() {
  workerRunning = false;
  logger.info('Notification worker stopped');
}

module.exports = { startWorker, stopWorker };