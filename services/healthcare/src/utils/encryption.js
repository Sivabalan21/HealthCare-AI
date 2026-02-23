'use strict';

const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';

function getKey() {
  const key = process.env.PHI_ENCRYPTION_KEY;
  if (!key || key.length < 32) throw new Error('PHI_ENCRYPTION_KEY must be at least 32 chars');
  return Buffer.from(key.slice(0, 32), 'utf8');
}

function encrypt(text) {
  if (text === null || text === undefined) return text;
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  let encrypted = cipher.update(String(text), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`;
}

function decrypt(encryptedText) {
  if (!encryptedText || !String(encryptedText).includes(':')) return encryptedText;
  const [ivHex, encrypted] = String(encryptedText).split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

function encryptPatient(data) {
  return {
    firstNameEncrypted: data.firstName ? encrypt(data.firstName) : undefined,
    lastNameEncrypted: data.lastName ? encrypt(data.lastName) : undefined,
    dobEncrypted: data.dob ? encrypt(data.dob) : undefined,
    genderEncrypted: data.gender ? encrypt(data.gender) : undefined,
    phoneEncrypted: data.phone ? encrypt(data.phone) : undefined,
    emailEncrypted: data.email ? encrypt(data.email) : undefined,
    addressEncrypted: data.address ? encrypt(data.address) : undefined,
  };
}

function decryptPatient(patient) {
  if (!patient) return null;
  return {
    ...patient,
    firstName: patient.firstNameEncrypted ? decrypt(patient.firstNameEncrypted) : null,
    lastName: patient.lastNameEncrypted ? decrypt(patient.lastNameEncrypted) : null,
    dob: patient.dobEncrypted ? decrypt(patient.dobEncrypted) : null,
    gender: patient.genderEncrypted ? decrypt(patient.genderEncrypted) : null,
    phone: patient.phoneEncrypted ? decrypt(patient.phoneEncrypted) : null,
    email: patient.emailEncrypted ? decrypt(patient.emailEncrypted) : null,
    address: patient.addressEncrypted ? decrypt(patient.addressEncrypted) : null,
    // Remove encrypted fields from response
    firstNameEncrypted: undefined,
    lastNameEncrypted: undefined,
    dobEncrypted: undefined,
    genderEncrypted: undefined,
    phoneEncrypted: undefined,
    emailEncrypted: undefined,
    addressEncrypted: undefined,
  };
}

function redactPHI(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const phi = ['firstName', 'lastName', 'dob', 'phone', 'email', 'address', 'mrn',
    'firstNameEncrypted', 'lastNameEncrypted', 'dobEncrypted', 'phoneEncrypted', 'emailEncrypted', 'addressEncrypted'];
  const redacted = { ...obj };
  phi.forEach((f) => { if (f in redacted) redacted[f] = '[REDACTED]'; });
  return redacted;
}

module.exports = { encrypt, decrypt, encryptPatient, decryptPatient, redactPHI };
