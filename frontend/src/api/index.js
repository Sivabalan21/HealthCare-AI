import { authClient, hcClient, notifClient, approvalsClient } from './client';

// ─── Auth API ──────────────────────────────────────────────────────────────
export const authAPI = {
  login: async (email, password) => {
    const res = await authClient.post('/login', { email, password });
    return res.data;
  },
  logout: async (refreshToken) => {
    await authClient.post('/logout', { refreshToken });
  },
  register: async (data) => {
    const res = await authClient.post('/register', data);
    return res.data;
  },
  me: async () => {
    const res = await authClient.get('/me');
    return res.data;
  },
};

// ─── Patient API ───────────────────────────────────────────────────────────
export const patientAPI = {
  list: async (params) => { const r = await hcClient.get('/patients', { params }); return r.data; },
  get: async (id) => { const r = await hcClient.get(`/patients/${id}`); return r.data; },
  create: async (data) => { const r = await hcClient.post('/patients', data); return r.data; },
  update: async (id, data) => { const r = await hcClient.put(`/patients/${id}`, data); return r.data; },
  delete: async (id) => { const r = await hcClient.delete(`/patients/${id}`); return r.data; },
  // Allergies
  addAllergy: async (id, data) => { const r = await hcClient.post(`/patients/${id}/allergies`, data); return r.data; },
  deleteAllergy: async (id, allergyId) => { const r = await hcClient.delete(`/patients/${id}/allergies/${allergyId}`); return r.data; },
  // Conditions
  addCondition: async (id, data) => { const r = await hcClient.post(`/patients/${id}/conditions`, data); return r.data; },
  updateCondition: async (id, conditionId, data) => { const r = await hcClient.put(`/patients/${id}/conditions/${conditionId}`, data); return r.data; },
  deleteCondition: async (id, conditionId) => { const r = await hcClient.delete(`/patients/${id}/conditions/${conditionId}`); return r.data; },
  // Insurance
  addInsurance: async (id, data) => { const r = await hcClient.post(`/patients/${id}/insurance`, data); return r.data; },
  updateInsurance: async (id, insuranceId, data) => { const r = await hcClient.put(`/patients/${id}/insurance/${insuranceId}`, data); return r.data; },
  deleteInsurance: async (id, insuranceId) => { const r = await hcClient.delete(`/patients/${id}/insurance/${insuranceId}`); return r.data; },
  // Documents & History
  uploadDocument: async (id, formData) => { const r = await hcClient.post(`/patients/${id}/documents`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }); return r.data; },
  getHistory: async (id) => { const r = await hcClient.get(`/patients/${id}/history`); return r.data; },
};

// ─── Appointment API ───────────────────────────────────────────────────────
export const appointmentAPI = {
  list: async (params) => { const r = await hcClient.get('/appointments', { params }); return r.data; },
  get: async (id) => { const r = await hcClient.get(`/appointments/${id}`); return r.data; },
  create: async (data) => { const r = await hcClient.post('/appointments', data); return r.data; },
  reschedule: async (id, data) => { const r = await hcClient.patch(`/appointments/${id}/reschedule`, data); return r.data; },
  cancel: async (id, reason) => { const r = await hcClient.patch(`/appointments/${id}/cancel`, { reason }); return r.data; },
  recordAttendance: async (id, data) => { const r = await hcClient.post(`/appointments/${id}/attendance`, data); return r.data; },
  getSlots: async (params) => { const r = await hcClient.get('/appointments/slots', { params }); return r.data; },
  createSlot: async (data) => { const r = await hcClient.post('/appointments/slots', data); return r.data; },
  addToWaitlist: async (data) => { const r = await hcClient.post('/appointments/waitlist', data); return r.data; },
  // Smart scheduling
  listDoctors: async (params) => { const r = await hcClient.get('/appointments/doctors', { params }); return r.data; },
  getDoctorSlots: async (doctorUserId, date) => { const r = await hcClient.get(`/appointments/doctors/${doctorUserId}/slots`, { params: { date } }); return r.data; },
  recommendDoctors: async (data) => { const r = await hcClient.post('/appointments/recommend-doctors', data); return r.data; },
};

// ─── Clinical API ──────────────────────────────────────────────────────────
export const clinicalAPI = {
  createConsultation: async (data) => { const r = await hcClient.post('/clinical/consultations', data); return r.data; },
  listConsultations: async (params) => { const r = await hcClient.get('/clinical/consultations', { params }); return r.data; },
  getConsultation: async (id) => { const r = await hcClient.get(`/clinical/consultations/${id}`); return r.data; },
  saveNote: async (id, data) => { const r = await hcClient.post(`/clinical/consultations/${id}/notes`, data); return r.data; },
  generateSummary: async (patientId) => { const r = await hcClient.get(`/clinical/summary/${patientId}`); return r.data; },
  transcribe: async (id, data) => { const r = await hcClient.post(`/clinical/consultations/${id}/notes/transcribe`, data); return r.data; },
  confirmNote: async (id) => { const r = await hcClient.post(`/clinical/consultations/${id}/notes/confirm`); return r.data; },
  suggestICD: async (id, clinicalText) => { const r = await hcClient.post(`/clinical/consultations/${id}/icd-suggest`, { clinicalText }); return r.data; },
  saveDiagnoses: async (id, codes) => { const r = await hcClient.post(`/clinical/consultations/${id}/diagnoses`, { codes }); return r.data; },
  addPrescription: async (id, data) => { const r = await hcClient.post(`/clinical/consultations/${id}/prescriptions`, data); return r.data; },
};

// ─── Lab API ───────────────────────────────────────────────────────────────
export const labAPI = {
  // V2 — Catalog
  listCatalog:     async (params)      => { const r = await hcClient.get('/lab/catalog', { params }); return r.data; },
  listCategories:  async ()            => { const r = await hcClient.get('/lab/catalog/categories'); return r.data; },
  upsertCatalog:   async (data)        => { const r = await hcClient.post('/lab/catalog', data); return r.data; },

  // V2 — Reports
  uploadReport:    async (formData)    => { const r = await hcClient.post('/lab/reports/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }); return r.data; },
  listReports:     async (params)      => { const r = await hcClient.get('/lab/reports', { params }); return r.data; },
  getReport:       async (id)          => { const r = await hcClient.get(`/lab/reports/${id}`); return r.data; },
  retryExtraction: async (id)          => { const r = await hcClient.post(`/lab/reports/${id}/retry-extraction`); return r.data; },
  confirmReport:   async (id)          => { const r = await hcClient.post(`/lab/reports/${id}/confirm`); return r.data; },

  // V2 — Result Items
  addItem:         async (reportId, data)           => { const r = await hcClient.post(`/lab/reports/${reportId}/items`, data); return r.data; },
  reviewItem:      async (reportId, itemId, data)   => { const r = await hcClient.patch(`/lab/reports/${reportId}/items/${itemId}`, data); return r.data; },
  deleteItem:      async (reportId, itemId)         => { const r = await hcClient.delete(`/lab/reports/${reportId}/items/${itemId}`); return r.data; },

  // Legacy
  submit:          async (data)        => { const r = await hcClient.post('/lab/results', data); return r.data; },
  list:            async (params)      => { const r = await hcClient.get('/lab/results', { params }); return r.data; },
  get:             async (id)          => { const r = await hcClient.get(`/lab/results/${id}`); return r.data; },
  listThresholds:  async ()            => { const r = await hcClient.get('/lab/thresholds'); return r.data; },
  upsertThreshold: async (data)        => { const r = await hcClient.post('/lab/thresholds', data); return r.data; },
  resolveFlag:     async (id)          => { const r = await hcClient.patch(`/lab/flags/${id}/resolve`); return r.data; },
};

// ─── Imaging API ───────────────────────────────────────────────────────────
export const imagingAPI = {
  // V2 — Studies
  createStudy:       async (formData)    => { const r = await hcClient.post('/imaging/studies', formData, { headers: { 'Content-Type': 'multipart/form-data' } }); return r.data; },
  listStudies:       async (params)      => { const r = await hcClient.get('/imaging/studies', { params }); return r.data; },
  getStudy:          async (id)          => { const r = await hcClient.get(`/imaging/studies/${id}`); return r.data; },
  attachReport:      async (id, formData) => { const r = await hcClient.post(`/imaging/studies/${id}/attach-report`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }); return r.data; },
  retryExtraction:   async (id)          => { const r = await hcClient.post(`/imaging/studies/${id}/retry-extraction`); return r.data; },
  analyzeImage:      async (id)          => { const r = await hcClient.post(`/imaging/studies/${id}/analyze-image`); return r.data; },
  confirmExtraction: async (id, data)    => { const r = await hcClient.patch(`/imaging/extractions/${id}/confirm`, data); return r.data; },

  // Legacy
  upload:  async (formData)  => { const r = await hcClient.post('/imaging/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }); return r.data; },
  list:    async (params)    => { const r = await hcClient.get('/imaging/images', { params }); return r.data; },
  get:     async (id)        => { const r = await hcClient.get(`/imaging/images/${id}`); return r.data; },
  analyze: async (id)        => { const r = await hcClient.post(`/imaging/images/${id}/analyze`); return r.data; },
  confirm: async (id)        => { const r = await hcClient.post(`/imaging/analysis/${id}/confirm`); return r.data; },
};

// ─── Billing API ───────────────────────────────────────────────────────────
export const billingAPI = {
  createInvoice: async (data) => { const r = await hcClient.post('/billing/invoices', data); return r.data; },
  listInvoices: async (params) => { const r = await hcClient.get('/billing/invoices', { params }); return r.data; },
  getInvoice: async (id) => { const r = await hcClient.get(`/billing/invoices/${id}`); return r.data; },
  finalizeInvoice: async (id) => { const r = await hcClient.post(`/billing/invoices/${id}/finalize`); return r.data; },
  recordPayment: async (id, data) => { const r = await hcClient.post(`/billing/invoices/${id}/payments`, data); return r.data; },
  submitClaim: async (data) => { const r = await hcClient.post('/billing/claims', data); return r.data; },
  listClaims: async (params) => { const r = await hcClient.get('/billing/claims', { params }); return r.data; },
  recordDenial: async (id, data) => { const r = await hcClient.post(`/billing/claims/${id}/denial`, data); return r.data; },
};

// ─── Alerts API ────────────────────────────────────────────────────────────
export const alertsAPI = {
  computeRisk: async (patientId) => { const r = await hcClient.post(`/alerts/compute-risk/${patientId}`); return r.data; },
  list: async (params) => { const r = await hcClient.get('/alerts', { params }); return r.data; },
  get: async (id) => { const r = await hcClient.get(`/alerts/${id}`); return r.data; },
  acknowledge: async (id, notes) => { const r = await hcClient.post(`/alerts/${id}/acknowledge`, { notes }); return r.data; },
  resolve: async (id, notes) => { const r = await hcClient.post(`/alerts/${id}/resolve`, { notes }); return r.data; },
  getRiskHistory: async (patientId) => { const r = await hcClient.get(`/alerts/risk-scores/${patientId}`); return r.data; },
};

// ─── RAG API ───────────────────────────────────────────────────────────────
export const ragAPI = {
  query: async (query, topK) => { const r = await hcClient.post('/rag/query', { query, topK }); return r.data; },
  uploadDocument: async (formData) => {
    const r = await hcClient.post('/rag/documents', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
    return r.data;
  },
  listDocuments: async (params) => { const r = await hcClient.get('/rag/documents', { params }); return r.data; },
  getQueryLogs: async () => { const r = await hcClient.get('/rag/query-logs'); return r.data; },
};

// ─── Notifications API ─────────────────────────────────────────────────────
export const notificationsAPI = {
  list: async (params) => { const r = await notifClient.get('/', { params }); return r.data; },
  getUnreadCount: async () => { const r = await notifClient.get('/unread-count'); return r.data; },
  markRead: async (id) => { const r = await notifClient.patch(`/${id}/read`); return r.data; },
  markAllRead: async () => { const r = await notifClient.post('/mark-all-read'); return r.data; },
  sendFeedbackLink: async (data) => { const r = await notifClient.post('/send-feedback-link', data); return r.data; },
  getChannelConfig: async () => { const r = await notifClient.get('/channels'); return r.data; },
};

// ─── Users API ─────────────────────────────────────────────────────────────
export const usersAPI = {
  list: async (params) => { const r = await authClient.get('/users', { params }); return r.data; },
  get: async (id) => { const r = await authClient.get(`/users/${id}`); return r.data; },
  create: async (data) => { const r = await authClient.post('/users', data); return r.data; },
  update: async (id, data) => { const r = await authClient.patch(`/users/${id}`, data); return r.data; },
  delete: async (id) => { const r = await authClient.delete(`/users/${id}`); return r.data; },
  unlock: async (id) => { const r = await authClient.post(`/users/${id}/unlock`); return r.data; },
  resetPassword: async (id, newPassword) => { const r = await authClient.post(`/users/${id}/reset-password`, { newPassword }); return r.data; },
  getAuditLogs: async (params) => { const r = await authClient.get('/users/audit-logs', { params }); return r.data; },
  listRoles: async () => { const r = await authClient.get('/roles'); return r.data; },
};

// ─── Roles & Permissions API ────────────────────────────────────────────────
export const rolesAPI = {
  // Roles
  list: async () => { const r = await authClient.get('/roles'); return r.data; },
  get: async (id) => { const r = await authClient.get(`/roles/${id}`); return r.data; },
  create: async (data) => { const r = await authClient.post('/roles', data); return r.data; },
  update: async (id, data) => { const r = await authClient.put(`/roles/${id}`, data); return r.data; },
  delete: async (id) => { const r = await authClient.delete(`/roles/${id}`); return r.data; },
  setPermissions: async (id, permissionIds) => { const r = await authClient.put(`/roles/${id}/permissions`, { permissionIds }); return r.data; },
  // Permissions
  listPermissions: async () => { const r = await authClient.get('/roles/permissions'); return r.data; },
  createPermission: async (data) => { const r = await authClient.post('/roles/permissions', data); return r.data; },
  updatePermission: async (id, data) => { const r = await authClient.put(`/roles/permissions/${id}`, data); return r.data; },
  deletePermission: async (id) => { const r = await authClient.delete(`/roles/permissions/${id}`); return r.data; },
};

// ─── Doctors API ───────────────────────────────────────────────────────────
export const doctorsAPI = {
  list: async (params) => { const r = await authClient.get('/doctors', { params }); return r.data; },
  get: async (userId) => { const r = await authClient.get(`/doctors/${userId}`); return r.data; },
  upsertProfile: async (userId, data) => { const r = await authClient.put(`/doctors/${userId}/profile`, data); return r.data; },
  getAvailability: async (userId) => { const r = await authClient.get(`/doctors/${userId}/availability`); return r.data; },
  setAvailability: async (userId, data) => { const r = await authClient.put(`/doctors/${userId}/availability`, data); return r.data; },
};

// ─── Discharge API ─────────────────────────────────────────────────────────
export const dischargeAPI = {
  getSummary: async (patientId, params) => { const r = await hcClient.get(`/discharge/summary/${patientId}`, { params }); return r.data; },
  createFollowUp: async (data) => { const r = await hcClient.post('/discharge/follow-up', data); return r.data; },
};