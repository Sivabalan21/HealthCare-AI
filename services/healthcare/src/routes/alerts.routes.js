'use strict';

const express = require('express');
const { param, query, body } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const { computeRisk, listAlerts, getAlert, acknowledgeAlert, resolveAlert, getRiskHistory } = require('../controllers/alerts.controller');

const router = express.Router();

router.post('/compute-risk/:patientId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('patientId').isUUID()], validate, computeRisk);

router.get('/', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  query('page').optional().isInt({ min: 1 }),
  query('severity').optional().isIn(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']),
  query('patientId').optional().isUUID(),
], validate, listAlerts);

router.get('/risk-scores/:patientId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('patientId').isUUID()], validate, getRiskHistory);

router.get('/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('id').isUUID()], validate, getAlert);

router.post('/:id/acknowledge', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('id').isUUID()], validate, acknowledgeAlert);

router.post('/:id/resolve', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'),
  [param('id').isUUID()], validate, resolveAlert);

module.exports = router;
