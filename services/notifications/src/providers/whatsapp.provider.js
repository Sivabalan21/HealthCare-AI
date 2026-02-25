'use strict';

const logger = require('../utils/logger');

/**
 * WHATSAPP PROVIDER
 * ─────────────────────────────────────────────────────────────────────────────
 * Configurable entirely via .env — switch provider without any code changes:
 *
 *   WHATSAPP_PROVIDER = twilio | meta | wati    (default: twilio)
 *
 *   Twilio WhatsApp:
 *     TWILIO_ACCOUNT_SID    = ACxxxxxxxxxxxxxxx
 *     TWILIO_AUTH_TOKEN     = xxxxxxxxxxxxxxxx
 *     TWILIO_WHATSAPP_FROM  = +14155238886   (Twilio sandbox or approved number)
 *
 *   Meta Cloud API:
 *     WHATSAPP_PROVIDER        = meta
 *     META_WHATSAPP_TOKEN      = EAAxxxxxx
 *     META_PHONE_NUMBER_ID     = 123456789
 *
 *   WATI:
 *     WHATSAPP_PROVIDER = wati
 *     WATI_API_ENDPOINT = https://live-mt-server.wati.io/your-account
 *     WATI_API_TOKEN    = xxxxxxxxxxxxxxxx
 *
 * To add a new provider in future:
 *   1. Add sendViaNewProvider() below
 *   2. Add a case in the switch
 *   3. Add credentials to .env
 */

async function sendViaTwilio({ to, message }) {
  const twilio = require('twilio');
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const result = await client.messages.create({
    body: message,
    from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
    to: `whatsapp:${to}`,
  });
  logger.info('WhatsApp sent via Twilio', { to, sid: result.sid });
  return { success: true, sid: result.sid, provider: 'twilio' };
}

async function sendViaMeta({ to, message }) {
  // Wire up when needed:
  // POST https://graph.facebook.com/v17.0/{META_PHONE_NUMBER_ID}/messages
  // Authorization: Bearer META_WHATSAPP_TOKEN
  // Body: { messaging_product: "whatsapp", to, type: "text", text: { body: message } }
  logger.info('[STUB] WhatsApp via Meta Cloud API — configure META_WHATSAPP_TOKEN to activate', { to });
  return { success: true, stub: true, provider: 'meta' };
}

async function sendViaWATI({ to, message }) {
  // Wire up when needed:
  // POST {WATI_API_ENDPOINT}/api/v1/sendSessionMessage/{to}
  // Authorization: Bearer WATI_API_TOKEN
  logger.info('[STUB] WhatsApp via WATI — configure WATI_API_ENDPOINT to activate', { to });
  return { success: true, stub: true, provider: 'wati' };
}

async function sendWhatsApp({ to, message }) {
  const provider = (process.env.WHATSAPP_PROVIDER || 'twilio').toLowerCase();

  if (provider === 'twilio' && !process.env.TWILIO_ACCOUNT_SID) {
    logger.warn('Twilio not configured — skipping WhatsApp (set TWILIO_ACCOUNT_SID)', { to });
    return { skipped: true, reason: 'Twilio credentials not configured' };
  }

  switch (provider) {
    case 'twilio': return sendViaTwilio({ to, message });
    case 'meta':   return sendViaMeta({ to, message });
    case 'wati':   return sendViaWATI({ to, message });
    default:
      logger.warn(`Unknown WhatsApp provider: ${provider} — check WHATSAPP_PROVIDER in .env`);
      return { skipped: true, reason: `Unknown WhatsApp provider: ${provider}` };
  }
}

module.exports = { sendWhatsApp };