'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { requestApproval, getRoleIds } = require('../services/approvals.service');
const logger = require('../utils/logger');

const BILLING_THRESHOLD = parseFloat(process.env.BILLING_APPROVAL_THRESHOLD || '10000');

/**
 * POST /api/billing/invoices
 */
async function createInvoice(req, res) {
  const { patientId, lineItems, taxAmount, dueDate, isManualOverride, overrideReason } = req.body;

  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  const subtotal = lineItems.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
  const totalAmount = subtotal + (taxAmount || 0);

  const invoice = await prisma.invoice.create({
    data: {
      patientId,
      createdByUser: req.user.userId,
      lineItems,
      subtotal,
      taxAmount: taxAmount || 0,
      totalAmount,
      isManualOverride: isManualOverride || false,
      overrideReason,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      status: 'DRAFT',
    },
  });

  // Trigger approval for high-value invoices or manual overrides
  const needsApproval = totalAmount > BILLING_THRESHOLD || isManualOverride;

  if (needsApproval) {
    const roleIds = await getRoleIds(['Admin', 'Senior Doctor']);
    const approval = await requestApproval({
      entityType: 'BILLING_OVERRIDE',
      entityReferenceId: invoice.id,
      requiredRoleIds: roleIds,
      requestedByRole: req.user.roles[0] || 'Billing',
      initiatedByUserId: req.user.userId,
    });

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        approvalId: approval.approvalId,
        approvalStatus: approval.status,
        status: 'PENDING_APPROVAL',
      },
    });

    logger.info('Invoice requires approval', {
      invoiceId: invoice.id,
      totalAmount,
      isManualOverride,
      approvalStatus: approval.status,
    });

    return res.status(201).json({
      message: 'Invoice created. Approval required.',
      invoice: { ...invoice, approvalId: approval.approvalId, approvalStatus: approval.status },
      requiresApproval: true,
    });
  }

  return res.status(201).json({ message: 'Invoice created.', invoice, requiresApproval: false });
}

/**
 * GET /api/billing/invoices
 */
async function listInvoices(req, res) {
  const { patientId, status, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (patientId) where.patientId = patientId;
  if (status) where.status = status;

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: {
        payments: true,
        claims: { select: { id: true, status: true } },
        patient: { select: { id: true, mrn: true, firstNameEncrypted: true, lastNameEncrypted: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.invoice.count({ where }),
  ]);

  const enc = require('../utils/encryption');
  const data = invoices.map((inv) => ({
    ...inv,
    patientName: inv.patient ? (() => {
      const fn = inv.patient.firstNameEncrypted ? (() => { try { return enc.decrypt(inv.patient.firstNameEncrypted); } catch { return ''; } })() : '';
      const ln = inv.patient.lastNameEncrypted ? (() => { try { return enc.decrypt(inv.patient.lastNameEncrypted); } catch { return ''; } })() : '';
      return `${fn} ${ln}`.trim() || `MRN: ${inv.patient.mrn}`;
    })() : null,
    patientMrn: inv.patient?.mrn,
  }));

  return res.json({
    data,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * GET /api/billing/invoices/:id
 */
async function getInvoice(req, res) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: req.params.id },
    include: {
      payments: true,
      claims: { include: { denialLogs: true } },
      patient: { select: { id: true, mrn: true, firstNameEncrypted: true, lastNameEncrypted: true } },
    },
  });
  if (!invoice) throw new AppError('Invoice not found.', 404, 'NOT_FOUND');
  const enc = require('../utils/encryption');
  const patientName = invoice.patient ? (() => {
    const fn = invoice.patient.firstNameEncrypted ? (() => { try { return enc.decrypt(invoice.patient.firstNameEncrypted); } catch { return ''; } })() : '';
    const ln = invoice.patient.lastNameEncrypted ? (() => { try { return enc.decrypt(invoice.patient.lastNameEncrypted); } catch { return ''; } })() : '';
    return `${fn} ${ln}`.trim() || `MRN: ${invoice.patient.mrn}`;
  })() : null;
  return res.json({ ...invoice, patientName, patientMrn: invoice.patient?.mrn });
}

/**
 * POST /api/billing/invoices/:id/finalize
 */
async function finalizeInvoice(req, res) {
  const invoice = await prisma.invoice.findUnique({ where: { id: req.params.id } });
  if (!invoice) throw new AppError('Invoice not found.', 404, 'NOT_FOUND');
  if (!['DRAFT', 'PENDING_APPROVAL'].includes(invoice.status)) {
    throw new AppError('Only draft or pending invoices can be finalized.', 400, 'INVALID_STATE');
  }

  const updated = await prisma.invoice.update({
    where: { id: req.params.id },
    data: { status: 'FINALIZED' },
  });

  return res.json({ message: 'Invoice finalized.', invoice: updated });
}

/**
 * POST /api/billing/invoices/:id/payments
 */
async function recordPayment(req, res) {
  const { amount, method, reference, paidAt, notes } = req.body;

  const invoice = await prisma.invoice.findUnique({ where: { id: req.params.id } });
  if (!invoice) throw new AppError('Invoice not found.', 404, 'NOT_FOUND');

  const payment = await prisma.payment.create({
    data: {
      invoiceId: req.params.id,
      amount: parseFloat(amount),
      method,
      reference,
      paidAt: paidAt ? new Date(paidAt) : new Date(),
      recordedByUser: req.user.userId,
      notes,
    },
  });

  // Check if fully paid
  const allPayments = await prisma.payment.aggregate({
    where: { invoiceId: req.params.id },
    _sum: { amount: true },
  });

  if ((allPayments._sum.amount || 0) >= invoice.totalAmount) {
    await prisma.invoice.update({
      where: { id: req.params.id },
      data: { status: 'PAID', paidAt: new Date() },
    });
  }

  return res.status(201).json({ message: 'Payment recorded.', payment });
}

/**
 * POST /api/billing/claims
 */
async function submitClaim(req, res) {
  const { invoiceId, insuranceProvider, claimNumber, isResubmission, parentClaimId } = req.body;

  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw new AppError('Invoice not found.', 404, 'NOT_FOUND');

  let approvalId = null, approvalStatus = null;

  // Resubmissions require approval
  if (isResubmission) {
    const roleIds = await getRoleIds(['Admin', 'Billing']);
    const approval = await requestApproval({
      entityType: 'BILLING_OVERRIDE',
      entityReferenceId: invoiceId,
      requiredRoleIds: roleIds,
      requestedByRole: req.user.roles[0] || 'Billing',
      initiatedByUserId: req.user.userId,
    });
    approvalId = approval.approvalId;
    approvalStatus = approval.status;
  }

  const claim = await prisma.claimSubmission.create({
    data: {
      invoiceId,
      submittedByUser: req.user.userId,
      insuranceProvider,
      claimNumber,
      status: 'SUBMITTED',
      submittedAt: new Date(),
      isResubmission: isResubmission || false,
      parentClaimId,
      approvalId,
      approvalStatus,
    },
  });

  return res.status(201).json({ message: 'Claim submitted.', claim });
}

/**
 * GET /api/billing/claims
 */
async function listClaims(req, res) {
  const { invoiceId, status, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (invoiceId) where.invoiceId = invoiceId;
  if (status) where.status = status;

  const [claims, total] = await Promise.all([
    prisma.claimSubmission.findMany({ where, skip, take: parseInt(limit), include: { denialLogs: true }, orderBy: { submittedAt: 'desc' } }),
    prisma.claimSubmission.count({ where }),
  ]);

  return res.json({ data: claims, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

/**
 * POST /api/billing/claims/:id/denial
 */
async function recordDenial(req, res) {
  const { denialCode, denialReason, appealDeadline } = req.body;

  const claim = await prisma.claimSubmission.findUnique({ where: { id: req.params.id } });
  if (!claim) throw new AppError('Claim not found.', 404, 'NOT_FOUND');

  await prisma.claimSubmission.update({
    where: { id: req.params.id },
    data: { status: 'DENIED', responseAt: new Date(), denialReason },
  });

  const denial = await prisma.denialLog.create({
    data: {
      claimId: req.params.id,
      denialCode,
      denialReason,
      appealDeadline: appealDeadline ? new Date(appealDeadline) : undefined,
    },
  });

  return res.status(201).json({ message: 'Denial recorded.', denial });
}

module.exports = { createInvoice, listInvoices, getInvoice, finalizeInvoice, recordPayment, submitClaim, listClaims, recordDenial };