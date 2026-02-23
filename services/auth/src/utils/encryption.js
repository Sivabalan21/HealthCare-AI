'use strict';

const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = parseInt(process.env.PHI_ENCRYPTION_IV_LENGTH || '16');

function getKey() {
  const key = process.env.PHI_ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error('PHI_ENCRYPTION_KEY must be at least 32 characters');
  }
  return Buffer.from(key.slice(0, 32), 'utf8');
}

/**
 * Encrypts a string value using AES-256-CBC
 * @param {string} text - Plain text to encrypt
 * @returns {string} - Encrypted hex string in format: iv:encrypted
 */
function encrypt(text) {
  if (!text) return text;
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  let encrypted = cipher.update(String(text), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`;
}

/**
 * Decrypts an AES-256-CBC encrypted string
 * @param {string} encryptedText - Encrypted hex string in format: iv:encrypted
 * @returns {string} - Decrypted plain text
 */
function decrypt(encryptedText) {
  if (!encryptedText || !encryptedText.includes(':')) return encryptedText;
  const [ivHex, encrypted] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/**
 * Redacts PHI fields from an object for logging/external transmission
 * @param {Object} obj - Object potentially containing PHI
 * @param {string[]} phiFields - Fields to redact
 * @returns {Object} - Object with PHI fields redacted
 */
function redactPHI(obj, phiFields = ['ssn', 'dob', 'address', 'phone', 'email', 'firstName', 'lastName', 'medicalRecordNumber']) {
  if (!obj || typeof obj !== 'object') return obj;
  const redacted = { ...obj };
  for (const field of phiFields) {
    if (field in redacted) {
      redacted[field] = '[REDACTED]';
    }
  }
  return redacted;
}

module.exports = { encrypt, decrypt, redactPHI };
