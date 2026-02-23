'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const { createInvoice, listInvoices, getInvoice, finalizeInvoice, recordPayment, submitClaim, listClaims, recordDenial } = require('../controllers/billing.controller');

const router = express.Router();

router.post('/invoices', requireAnyRole('Admin', 'Billing'), [
  body('patientId').isUUID(),
  body('lineItems').isArray({ min: 1 }).withMessage('Line items required'),
  body('lineItems.*.description').notEmpty(),
  body('lineItems.*.unitPrice').isNumeric(),
  body('lineItems.*.quantity').isInt({ min: 1 }),
  body('taxAmount').optional().isNumeric(),
], validate, createInvoice);

router.get('/invoices', requireAnyRole('Admin', 'Billing', 'Doctor', 'Senior Doctor'), [
  query('page').optional().isInt({ min: 1 }),
  query('patientId').optional().isUUID(),
], validate, listInvoices);

router.get('/invoices/:id', requireAnyRole('Admin', 'Billing', 'Doctor', 'Senior Doctor'),
  [param('id').isUUID()], validate, getInvoice);

router.post('/invoices/:id/finalize', requireAnyRole('Admin', 'Billing'),
  [param('id').isUUID()], validate, finalizeInvoice);

router.post('/invoices/:id/payments', requireAnyRole('Admin', 'Billing'), [
  param('id').isUUID(),
  body('amount').isNumeric().withMessage('Amount required'),
  body('method').isIn(['CASH', 'CARD', 'INSURANCE', 'BANK_TRANSFER', 'CHECK']).withMessage('Valid payment method required'),
], validate, recordPayment);

router.post('/claims', requireAnyRole('Admin', 'Billing'), [
  body('invoiceId').isUUID(),
  body('insuranceProvider').trim().notEmpty(),
  body('isResubmission').optional().isBoolean(),
], validate, submitClaim);

router.get('/claims', requireAnyRole('Admin', 'Billing', 'Doctor', 'Senior Doctor'), listClaims);

router.post('/claims/:id/denial', requireAnyRole('Admin', 'Billing'), [
  param('id').isUUID(),
  body('denialCode').trim().notEmpty(),
  body('denialReason').trim().notEmpty(),
], validate, recordDenial);

module.exports = router;
