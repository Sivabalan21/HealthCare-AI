'use strict';

const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { encryptPatient, decryptPatient, encrypt, decrypt } = require('../utils/encryption');
const logger = require('../utils/logger');

function generateMRN() {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `MRN-${timestamp}-${random}`;
}

async function createPatient(req, res) {
  const { firstName, lastName, dob, gender, phone, email, address, bloodGroup, insurance } = req.body;
  const encrypted = encryptPatient({ firstName, lastName, dob, gender, phone, email, address });
  const patient = await prisma.patient.create({
    data: {
      mrn: generateMRN(),
      ...encrypted,
      bloodGroup,
      createdByUserId: req.user.userId,
      insuranceDetails: insurance ? {
        create: [{
          provider: insurance.provider,
          policyNumber: insurance.policyNumber,
          groupNumber: insurance.groupNumber,
          holderName: insurance.holderName,
          validUntil: insurance.validUntil ? new Date(insurance.validUntil) : undefined,
          isPrimary: true,
        }],
      } : undefined,
    },
    include: { insuranceDetails: true, allergies: true, chronicConditions: true },
  });
  logger.info('Patient created', { patientId: patient.id, createdBy: req.user.userId });
  return res.status(201).json({ message: 'Patient created successfully.', patient: decryptPatient(patient) });
}

async function listPatients(req, res) {
  const { page = 1, limit = 20, search, bloodGroup } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where = { isDeleted: false };
  if (bloodGroup) where.bloodGroup = bloodGroup;
  const [patients, total] = await Promise.all([
    prisma.patient.findMany({
      where, skip, take: parseInt(limit),
      include: { allergies: true, chronicConditions: true, insuranceDetails: { where: { isPrimary: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.patient.count({ where }),
  ]);
  let decrypted = patients.map(decryptPatient);
  if (search) {
    const s = search.toLowerCase();
    decrypted = decrypted.filter(p =>
      p.firstName?.toLowerCase().includes(s) ||
      p.lastName?.toLowerCase().includes(s) ||
      p.mrn?.toLowerCase().includes(s) ||
      p.email?.toLowerCase().includes(s)
    );
  }
  return res.json({ data: decrypted, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

async function getPatient(req, res) {
  const patient = await prisma.patient.findFirst({
    where: { id: req.params.id, isDeleted: false },
    include: { allergies: true, chronicConditions: true, insuranceDetails: true, documents: true },
  });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  return res.json(decryptPatient(patient));
}

async function updatePatient(req, res) {
  const existing = await prisma.patient.findFirst({ where: { id: req.params.id, isDeleted: false } });
  if (!existing) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  const { firstName, lastName, dob, gender, phone, email, address, bloodGroup } = req.body;
  const encryptedUpdates = {};
  const historyEntries = [];
  const fieldsToCheck = { firstName, lastName, dob, gender, phone, email, address };
  const encryptedFieldMap = {
    firstName: 'firstNameEncrypted', lastName: 'lastNameEncrypted', dob: 'dobEncrypted',
    gender: 'genderEncrypted', phone: 'phoneEncrypted', email: 'emailEncrypted', address: 'addressEncrypted',
  };
  for (const [field, value] of Object.entries(fieldsToCheck)) {
    if (value !== undefined) {
      encryptedUpdates[encryptedFieldMap[field]] = encrypt(value);
      historyEntries.push({ changedByUser: req.user.userId, changeType: 'FIELD_UPDATE', fieldChanged: field, oldValue: '[ENCRYPTED]', newValue: '[ENCRYPTED]' });
    }
  }
  if (bloodGroup !== undefined) {
    encryptedUpdates.bloodGroup = bloodGroup;
    historyEntries.push({ changedByUser: req.user.userId, changeType: 'FIELD_UPDATE', fieldChanged: 'bloodGroup', oldValue: existing.bloodGroup, newValue: bloodGroup });
  }
  const updated = await prisma.patient.update({
    where: { id: req.params.id },
    data: { ...encryptedUpdates, version: { increment: 1 }, updatedByUserId: req.user.userId, history: { create: historyEntries } },
    include: { allergies: true, chronicConditions: true, insuranceDetails: true },
  });
  return res.json({ message: 'Patient updated.', patient: decryptPatient(updated) });
}

async function deletePatient(req, res) {
  const patient = await prisma.patient.findFirst({ where: { id: req.params.id, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  await prisma.patient.update({
    where: { id: req.params.id },
    data: { isDeleted: true, isActive: false, deletedAt: new Date(), history: { create: [{ changedByUser: req.user.userId, changeType: 'SOFT_DELETE', fieldChanged: 'isDeleted', oldValue: 'false', newValue: 'true' }] } },
  });
  return res.json({ message: 'Patient deleted.' });
}

async function addAllergy(req, res) {
  const { allergen, reaction, severity, notes } = req.body;
  const patient = await prisma.patient.findFirst({ where: { id: req.params.id, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  const allergy = await prisma.allergy.create({
    data: { patientId: req.params.id, allergen, reaction, severity: severity || 'MODERATE', notes },
  });
  return res.status(201).json({ message: 'Allergy added.', allergy });
}

async function deleteAllergy(req, res) {
  const allergy = await prisma.allergy.findFirst({ where: { id: req.params.allergyId, patientId: req.params.id } });
  if (!allergy) throw new AppError('Allergy not found.', 404, 'NOT_FOUND');
  await prisma.allergy.delete({ where: { id: req.params.allergyId } });
  return res.json({ message: 'Allergy removed.' });
}

async function addChronicCondition(req, res) {
  const { name, icdCode, diagnosedAt, status, notes } = req.body;
  const patient = await prisma.patient.findFirst({ where: { id: req.params.id, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  const condition = await prisma.chronicCondition.create({
    data: { patientId: req.params.id, name, icdCode, diagnosedAt: diagnosedAt ? new Date(diagnosedAt) : undefined, status: status || 'ACTIVE', notes },
  });
  return res.status(201).json({ message: 'Chronic condition added.', condition });
}

async function updateChronicCondition(req, res) {
  const { name, icdCode, status, notes } = req.body;
  const condition = await prisma.chronicCondition.findFirst({ where: { id: req.params.conditionId, patientId: req.params.id } });
  if (!condition) throw new AppError('Condition not found.', 404, 'NOT_FOUND');
  const updated = await prisma.chronicCondition.update({
    where: { id: req.params.conditionId },
    data: { name, icdCode, status, notes },
  });
  return res.json({ message: 'Condition updated.', condition: updated });
}

async function deleteChronicCondition(req, res) {
  const condition = await prisma.chronicCondition.findFirst({ where: { id: req.params.conditionId, patientId: req.params.id } });
  if (!condition) throw new AppError('Condition not found.', 404, 'NOT_FOUND');
  await prisma.chronicCondition.delete({ where: { id: req.params.conditionId } });
  return res.json({ message: 'Condition removed.' });
}

async function addInsurance(req, res) {
  const { provider, policyNumber, groupNumber, holderName, validUntil, isPrimary } = req.body;
  const patient = await prisma.patient.findFirst({ where: { id: req.params.id, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  if (isPrimary) {
    await prisma.insuranceDetail.updateMany({ where: { patientId: req.params.id }, data: { isPrimary: false } });
  }
  const insurance = await prisma.insuranceDetail.create({
    data: { patientId: req.params.id, provider, policyNumber, groupNumber, holderName, validUntil: validUntil ? new Date(validUntil) : undefined, isPrimary: isPrimary || false },
  });
  return res.status(201).json({ message: 'Insurance added.', insurance });
}

async function updateInsurance(req, res) {
  const { provider, policyNumber, groupNumber, holderName, validUntil, isPrimary } = req.body;
  const insurance = await prisma.insuranceDetail.findFirst({ where: { id: req.params.insuranceId, patientId: req.params.id } });
  if (!insurance) throw new AppError('Insurance not found.', 404, 'NOT_FOUND');
  if (isPrimary) {
    await prisma.insuranceDetail.updateMany({ where: { patientId: req.params.id }, data: { isPrimary: false } });
  }
  const updated = await prisma.insuranceDetail.update({
    where: { id: req.params.insuranceId },
    data: { provider, policyNumber, groupNumber, holderName, validUntil: validUntil ? new Date(validUntil) : undefined, isPrimary },
  });
  return res.json({ message: 'Insurance updated.', insurance: updated });
}

async function deleteInsurance(req, res) {
  const insurance = await prisma.insuranceDetail.findFirst({ where: { id: req.params.insuranceId, patientId: req.params.id } });
  if (!insurance) throw new AppError('Insurance not found.', 404, 'NOT_FOUND');
  await prisma.insuranceDetail.delete({ where: { id: req.params.insuranceId } });
  return res.json({ message: 'Insurance removed.' });
}

async function uploadDocument(req, res) {
  if (!req.file) throw new AppError('No file uploaded.', 400, 'NO_FILE');
  const patient = await prisma.patient.findFirst({ where: { id: req.params.id, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  const doc = await prisma.patientDocument.create({
    data: { patientId: req.params.id, documentType: req.body.documentType || 'OTHER', fileName: req.file.originalname, filePath: req.file.path, mimeType: req.file.mimetype, fileSizeBytes: req.file.size, uploadedBy: req.user.userId },
  });
  return res.status(201).json({ message: 'Document uploaded.', document: doc });
}

async function getPatientHistory(req, res) {
  const history = await prisma.patientHistory.findMany({ where: { patientId: req.params.id }, orderBy: { createdAt: 'desc' } });
  return res.json({ data: history });
}

module.exports = {
  createPatient, listPatients, getPatient, updatePatient, deletePatient,
  addAllergy, deleteAllergy,
  addChronicCondition, updateChronicCondition, deleteChronicCondition,
  addInsurance, updateInsurance, deleteInsurance,
  uploadDocument, getPatientHistory,
};