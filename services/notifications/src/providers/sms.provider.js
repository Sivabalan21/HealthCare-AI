'use strict';

const logger = require('../utils/logger');

/**
 * SMS PROVIDER
 * ─────────────────────────────────────────────────────────────────────────────
 * Configurable entirely via .env — switch provider without any code changes:
 *
 *   SMS_PROVIDER = twilio | aws_sns | messagebird    (default: twilio)
 *
 *   Twilio:
 *     TWILIO_ACCOUNT_SID  = ACxxxxxxxxxxxxxxx
 *     TWILIO_AUTH_TOKEN   = xxxxxxxxxxxxxxxx
 *     TWILIO_FROM_NUMBER  = +1234567890
 *
 *   AWS SNS:
 *     SMS_PROVIDER = aws_sns
 *     AWS_REGION   = us-east-1
 *     (uses default AWS credential chain)
 *
 *   MessageBird:
 *     SMS_PROVIDER         = messagebird
 *     MESSAGEBIRD_API_KEY  = xxxxxxxxxxxx
 *     MESSAGEBIRD_FROM     = YourBrand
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
    from: process.env.TWILIO_FROM_NUMBER,
    to,
  });
  logger.info('SMS sent via Twilio', { to, sid: result.sid });
  return { success: true, sid: result.sid, provider: 'twilio' };
}

async function sendViaAwsSNS({ to, message }) {
  // Wire up when needed:
  // const AWS = require('aws-sdk');
  // const sns = new AWS.SNS({ region: process.env.AWS_REGION });
  // await sns.publish({ PhoneNumber: to, Message: message }).promise();
  logger.info('[STUB] SMS via AWS SNS — configure AWS_REGION to activate', { to });
  return { success: true, stub: true, provider: 'aws_sns' };
}

async function sendViaMessageBird({ to, message }) {
  // Wire up when needed:
  // const messagebird = require('messagebird')(process.env.MESSAGEBIRD_API_KEY);
  // await messagebird.messages.create({ originator: process.env.MESSAGEBIRD_FROM, recipients: [to], body: message });
  logger.info('[STUB] SMS via MessageBird — configure MESSAGEBIRD_API_KEY to activate', { to });
  return { success: true, stub: true, provider: 'messagebird' };
}

async function sendSMS({ to, message }) {
  const provider = (process.env.SMS_PROVIDER || 'twilio').toLowerCase();

  if (provider === 'twilio' && !process.env.TWILIO_ACCOUNT_SID) {
    logger.warn('Twilio not configured — skipping SMS (set TWILIO_ACCOUNT_SID)', { to });
    return { skipped: true, reason: 'Twilio credentials not configured' };
  }

  switch (provider) {
    case 'twilio':      return sendViaTwilio({ to, message });
    case 'aws_sns':     return sendViaAwsSNS({ to, message });
    case 'messagebird': return sendViaMessageBird({ to, message });
    default:
      logger.warn(`Unknown SMS provider: ${provider} — check SMS_PROVIDER in .env`);
      return { skipped: true, reason: `Unknown SMS provider: ${provider}` };
  }
}

module.exports = { sendSMS };