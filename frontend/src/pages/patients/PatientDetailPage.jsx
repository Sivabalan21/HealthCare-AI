import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { patientAPI, alertsAPI, clinicalAPI, notificationsAPI } from '../../api';
import {
  ArrowLeft, AlertTriangle, Pill, Activity, FileText, Plus, Loader2,
  Edit2, Trash2, X, Shield, Save, Sparkles, MessageSquare, CheckCircle2,
} from 'lucide-react';
import { useForm } from 'react-hook-form';

// ── Confirm Delete Button ─────────────────────────────────────────────────────
function DeleteButton({ onDelete }) {
  const [confirm, setConfirm] = useState(false);
  if (confirm) return (
    <div className="flex items-center gap-1 text-xs">
      <span className="text-danger-600">Sure?</span>
      <button onClick={() => { onDelete(); setConfirm(false); }} className="text-danger-600 font-bold hover:underline">Yes</button>
      <button onClick={() => setConfirm(false)} className="text-gray-400 hover:underline">No</button>
    </div>
  );
  return (
    <button onClick={() => setConfirm(true)}
      className="text-gray-400 hover:text-danger-500 p-1 rounded hover:bg-danger-50 transition-colors">
      <Trash2 size={13} />
    </button>
  );
}

// ── Patient Info Card (inline edit) ──────────────────────────────────────────
function PatientInfoCard({ patient }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const { register, handleSubmit, reset } = useForm({
    defaultValues: {
      firstName: patient.firstName, lastName: patient.lastName,
      gender: patient.gender, bloodGroup: patient.bloodGroup || '',
      phone: patient.phone || '', email: patient.email || '', address: patient.address || '',
    },
  });

  const mutation = useMutation({
    mutationFn: (data) => patientAPI.update(patient.id, data),
    onSuccess: () => { qc.invalidateQueries(['patient', patient.id]); setEditing(false); setErr(''); },
    onError: (e) => setErr(e.response?.data?.error || 'Update failed'),
  });

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold">Patient Information</h2>
        {!editing
          ? <button onClick={() => setEditing(true)} className="btn-secondary text-xs flex items-center gap-1"><Edit2 size={12} />Edit</button>
          : <div className="flex gap-2">
              <button onClick={handleSubmit(d => mutation.mutate(d))} disabled={mutation.isPending}
                className="btn-primary text-xs flex items-center gap-1">
                <Save size={12} />{mutation.isPending ? 'Saving...' : 'Save'}
              </button>
              <button onClick={() => { setEditing(false); reset(); setErr(''); }} className="btn-secondary text-xs"><X size={12} /></button>
            </div>
        }
      </div>
      {err && <p className="text-danger-500 text-xs mb-2 bg-danger-50 p-2 rounded">{err}</p>}
      {editing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div><label className="form-label text-xs">First Name</label><input className="form-input text-sm" {...register('firstName', { required: true })} /></div>
            <div><label className="form-label text-xs">Last Name</label><input className="form-input text-sm" {...register('lastName', { required: true })} /></div>
            <div><label className="form-label text-xs">Gender</label>
              <select className="form-input text-sm" {...register('gender')}>
                <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
              </select>
            </div>
            <div><label className="form-label text-xs">Blood Group</label>
              <select className="form-input text-sm" {...register('bloodGroup')}>
                {['','A+','A-','B+','B-','AB+','AB-','O+','O-'].map(b => <option key={b} value={b}>{b || 'Unknown'}</option>)}
              </select>
            </div>
            <div><label className="form-label text-xs">Phone</label><input className="form-input text-sm" {...register('phone')} /></div>
            <div><label className="form-label text-xs">Email</label><input className="form-input text-sm" type="email" {...register('email')} /></div>
          </div>
          <div><label className="form-label text-xs">Address</label><textarea rows={2} className="form-input text-sm" {...register('address')} /></div>
        </div>
      ) : (
        <dl className="space-y-2 text-sm">
          {[
            ['DOB', patient.dob ? new Date(patient.dob).toLocaleDateString() : '—'],
            ['Gender', patient.gender],
            ['Blood Group', patient.bloodGroup || '—'],
            ['Phone', patient.phone || '—'],
            ['Email', patient.email || '—'],
            ['Address', patient.address || '—'],
          ].map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <dt className="text-gray-500 w-24 shrink-0">{label}:</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

// ── Allergies Section ─────────────────────────────────────────────────────────
function AllergiesSection({ patient }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const { register, handleSubmit, reset, setValue } = useForm();

  const addMutation = useMutation({
    mutationFn: (data) => patientAPI.addAllergy(patient.id, data),
    onSuccess: () => { qc.invalidateQueries(['patient', patient.id]); reset(); setShowForm(false); },
  });
  const deleteMutation = useMutation({
    mutationFn: (allergyId) => patientAPI.deleteAllergy(patient.id, allergyId),
    onSuccess: () => qc.invalidateQueries(['patient', patient.id]),
  });

  const severityColors = {
    LIFE_THREATENING: 'bg-danger-100 text-danger-700',
    SEVERE: 'bg-warning-100 text-warning-700',
    MODERATE: 'bg-orange-100 text-orange-700',
    MILD: 'bg-gray-100 text-gray-600',
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold flex items-center gap-2"><AlertTriangle size={16} className="text-warning-500" />Allergies</h2>
        <button onClick={() => { setShowForm(!showForm); setEditingId(null); }} className="btn-secondary text-xs flex items-center gap-1"><Plus size={12} />Add</button>
      </div>
      {!patient.allergies?.length && !showForm && <p className="text-gray-400 text-sm">No known allergies</p>}
      <div className="space-y-2">
        {patient.allergies?.map(a => (
          <div key={a.id} className="p-2 rounded-lg bg-gray-50 border border-gray-100">
            {editingId === a.id ? (
              <form onSubmit={handleSubmit(d => {
                patientAPI.deleteAllergy(patient.id, a.id)
                  .then(() => patientAPI.addAllergy(patient.id, d))
                  .then(() => { qc.invalidateQueries(['patient', patient.id]); setEditingId(null); });
              })} className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input placeholder="Allergen *" className="form-input text-sm" {...register('allergen', { required: true })} />
                  <input placeholder="Reaction" className="form-input text-sm" {...register('reaction')} />
                  <select className="form-input text-sm" {...register('severity')}>
                    <option value="MILD">Mild</option><option value="MODERATE">Moderate</option>
                    <option value="SEVERE">Severe</option><option value="LIFE_THREATENING">Life-Threatening</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button type="submit" className="btn-primary text-xs py-1">Save</button>
                  <button type="button" onClick={() => setEditingId(null)} className="btn-secondary text-xs py-1">Cancel</button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{a.allergen}</p>
                  {a.reaction && <p className="text-xs text-gray-400">{a.reaction}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${severityColors[a.severity] || 'bg-gray-100 text-gray-600'}`}>{a.severity}</span>
                  <button onClick={() => { setEditingId(a.id); setValue('allergen', a.allergen); setValue('reaction', a.reaction || ''); setValue('severity', a.severity); }}
                    className="text-gray-400 hover:text-primary-600 p-1 rounded hover:bg-primary-50"><Edit2 size={13} /></button>
                  <DeleteButton onDelete={() => deleteMutation.mutate(a.id)} />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {showForm && (
        <form onSubmit={handleSubmit(d => addMutation.mutate(d))} className="mt-3 p-3 bg-gray-50 rounded-lg border space-y-2">
          <div className="flex items-center justify-between"><p className="text-sm font-medium">Add Allergy</p><button type="button" onClick={() => setShowForm(false)}><X size={14} /></button></div>
          <div className="grid grid-cols-3 gap-2">
            <input placeholder="Allergen *" className="form-input text-sm" {...register('allergen', { required: true })} />
            <input placeholder="Reaction" className="form-input text-sm" {...register('reaction')} />
            <select className="form-input text-sm" {...register('severity')}>
              <option value="MILD">Mild</option><option value="MODERATE">Moderate</option>
              <option value="SEVERE">Severe</option><option value="LIFE_THREATENING">Life-Threatening</option>
            </select>
          </div>
          <button type="submit" disabled={addMutation.isPending} className="btn-primary text-sm">{addMutation.isPending ? 'Adding...' : 'Add Allergy'}</button>
        </form>
      )}
    </div>
  );
}

// ── Chronic Conditions Section ────────────────────────────────────────────────
function ConditionsSection({ patient }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const { register: regAdd, handleSubmit: hsAdd, reset: resetAdd } = useForm();
  const { register: regEdit, handleSubmit: hsEdit, setValue } = useForm();

  const addMutation = useMutation({
    mutationFn: (data) => patientAPI.addCondition(patient.id, data),
    onSuccess: () => { qc.invalidateQueries(['patient', patient.id]); resetAdd(); setShowForm(false); },
  });
  const updateMutation = useMutation({
    mutationFn: ({ conditionId, data }) => patientAPI.updateCondition(patient.id, conditionId, data),
    onSuccess: () => { qc.invalidateQueries(['patient', patient.id]); setEditingId(null); },
  });
  const deleteMutation = useMutation({
    mutationFn: (conditionId) => patientAPI.deleteCondition(patient.id, conditionId),
    onSuccess: () => qc.invalidateQueries(['patient', patient.id]),
  });

  const startEdit = (c) => {
    setEditingId(c.id);
    setValue('name', c.name); setValue('icdCode', c.icdCode || ''); setValue('status', c.status);
  };

  const statusColors = {
    ACTIVE: 'bg-warning-100 text-warning-700',
    MANAGED: 'bg-blue-100 text-blue-700',
    RESOLVED: 'bg-success-100 text-success-700',
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold flex items-center gap-2"><Pill size={16} />Chronic Conditions</h2>
        <button onClick={() => { setShowForm(!showForm); setEditingId(null); }} className="btn-secondary text-xs flex items-center gap-1"><Plus size={12} />Add</button>
      </div>
      {!patient.chronicConditions?.length && !showForm && <p className="text-gray-400 text-sm">No chronic conditions recorded</p>}
      <div className="space-y-2">
        {patient.chronicConditions?.map(c => (
          <div key={c.id} className="p-2 rounded-lg bg-gray-50 border border-gray-100">
            {editingId === c.id ? (
              <form onSubmit={hsEdit(d => updateMutation.mutate({ conditionId: c.id, data: d }))} className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input placeholder="Condition name *" className="form-input text-sm" {...regEdit('name', { required: true })} />
                  <input placeholder="ICD Code" className="form-input text-sm" {...regEdit('icdCode')} />
                  <select className="form-input text-sm" {...regEdit('status')}>
                    <option value="ACTIVE">Active</option><option value="MANAGED">Managed</option><option value="RESOLVED">Resolved</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={updateMutation.isPending} className="btn-primary text-xs py-1">{updateMutation.isPending ? 'Saving...' : 'Save'}</button>
                  <button type="button" onClick={() => setEditingId(null)} className="btn-secondary text-xs py-1">Cancel</button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{c.name}</p>
                  {c.icdCode && <p className="text-xs text-gray-400 font-mono">ICD: {c.icdCode}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[c.status] || 'bg-gray-100 text-gray-600'}`}>{c.status}</span>
                  <button onClick={() => startEdit(c)} className="text-gray-400 hover:text-primary-600 p-1 rounded hover:bg-primary-50"><Edit2 size={13} /></button>
                  <DeleteButton onDelete={() => deleteMutation.mutate(c.id)} />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {showForm && (
        <form onSubmit={hsAdd(d => addMutation.mutate(d))} className="mt-3 p-3 bg-gray-50 rounded-lg border space-y-2">
          <div className="flex items-center justify-between"><p className="text-sm font-medium">Add Condition</p><button type="button" onClick={() => setShowForm(false)}><X size={14} /></button></div>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Condition name *" className="form-input text-sm" {...regAdd('name', { required: true })} />
            <input placeholder="ICD Code (e.g. E11)" className="form-input text-sm" {...regAdd('icdCode')} />
            <input type="date" className="form-input text-sm" {...regAdd('diagnosedAt')} />
            <select className="form-input text-sm" {...regAdd('status')}>
              <option value="ACTIVE">Active</option><option value="MANAGED">Managed</option><option value="RESOLVED">Resolved</option>
            </select>
          </div>
          <button type="submit" disabled={addMutation.isPending} className="btn-primary text-sm">{addMutation.isPending ? 'Adding...' : 'Add Condition'}</button>
        </form>
      )}
    </div>
  );
}

// ── Insurance Section ─────────────────────────────────────────────────────────
function InsuranceSection({ patient }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const { register: regAdd, handleSubmit: hsAdd, reset: resetAdd } = useForm();
  const { register: regEdit, handleSubmit: hsEdit, setValue } = useForm();

  const addMutation = useMutation({
    mutationFn: (data) => patientAPI.addInsurance(patient.id, data),
    onSuccess: () => { qc.invalidateQueries(['patient', patient.id]); resetAdd(); setShowForm(false); },
  });
  const updateMutation = useMutation({
    mutationFn: ({ insuranceId, data }) => patientAPI.updateInsurance(patient.id, insuranceId, data),
    onSuccess: () => { qc.invalidateQueries(['patient', patient.id]); setEditingId(null); },
  });
  const deleteMutation = useMutation({
    mutationFn: (insuranceId) => patientAPI.deleteInsurance(patient.id, insuranceId),
    onSuccess: () => qc.invalidateQueries(['patient', patient.id]),
  });

  const startEdit = (ins) => {
    setEditingId(ins.id);
    setValue('provider', ins.provider); setValue('policyNumber', ins.policyNumber);
    setValue('groupNumber', ins.groupNumber || ''); setValue('holderName', ins.holderName || '');
    setValue('isPrimary', ins.isPrimary);
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold flex items-center gap-2"><Shield size={16} />Insurance</h2>
        <button onClick={() => { setShowForm(!showForm); setEditingId(null); }} className="btn-secondary text-xs flex items-center gap-1"><Plus size={12} />Add</button>
      </div>
      {!patient.insuranceDetails?.length && !showForm && <p className="text-gray-400 text-sm">No insurance details</p>}
      <div className="space-y-2">
        {patient.insuranceDetails?.map(ins => (
          <div key={ins.id} className="p-3 rounded-lg bg-gray-50 border border-gray-100">
            {editingId === ins.id ? (
              <form onSubmit={hsEdit(d => updateMutation.mutate({ insuranceId: ins.id, data: d }))} className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Provider *" className="form-input text-sm" {...regEdit('provider', { required: true })} />
                  <input placeholder="Policy Number *" className="form-input text-sm" {...regEdit('policyNumber', { required: true })} />
                  <input placeholder="Group Number" className="form-input text-sm" {...regEdit('groupNumber')} />
                  <input placeholder="Holder Name" className="form-input text-sm" {...regEdit('holderName')} />
                  <input type="date" className="form-input text-sm" {...regEdit('validUntil')} />
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" {...regEdit('isPrimary')} className="rounded" /><span>Primary</span>
                  </label>
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={updateMutation.isPending} className="btn-primary text-xs py-1">{updateMutation.isPending ? 'Saving...' : 'Save'}</button>
                  <button type="button" onClick={() => setEditingId(null)} className="btn-secondary text-xs py-1">Cancel</button>
                </div>
              </form>
            ) : (
              <div className="flex items-start justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold">{ins.provider}</p>
                    {ins.isPrimary && <span className="text-xs bg-success-100 text-success-700 px-2 py-0.5 rounded-full">Primary</span>}
                  </div>
                  <p className="text-xs text-gray-500">Policy: {ins.policyNumber}</p>
                  {ins.groupNumber && <p className="text-xs text-gray-500">Group: {ins.groupNumber}</p>}
                  {ins.holderName && <p className="text-xs text-gray-500">Holder: {ins.holderName}</p>}
                  {ins.validUntil && <p className="text-xs text-gray-500">Valid until: {new Date(ins.validUntil).toLocaleDateString()}</p>}
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => startEdit(ins)} className="text-gray-400 hover:text-primary-600 p-1 rounded hover:bg-primary-50"><Edit2 size={13} /></button>
                  <DeleteButton onDelete={() => deleteMutation.mutate(ins.id)} />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {showForm && (
        <form onSubmit={hsAdd(d => addMutation.mutate(d))} className="mt-3 p-3 bg-gray-50 rounded-lg border space-y-2">
          <div className="flex items-center justify-between"><p className="text-sm font-medium">Add Insurance</p><button type="button" onClick={() => setShowForm(false)}><X size={14} /></button></div>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Provider *" className="form-input text-sm" {...regAdd('provider', { required: true })} />
            <input placeholder="Policy Number *" className="form-input text-sm" {...regAdd('policyNumber', { required: true })} />
            <input placeholder="Group Number" className="form-input text-sm" {...regAdd('groupNumber')} />
            <input placeholder="Holder Name" className="form-input text-sm" {...regAdd('holderName')} />
            <input type="date" className="form-input text-sm" {...regAdd('validUntil')} />
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" {...regAdd('isPrimary')} className="rounded" /><span>Set as Primary</span>
            </label>
          </div>
          <button type="submit" disabled={addMutation.isPending} className="btn-primary text-sm">{addMutation.isPending ? 'Adding...' : 'Add Insurance'}</button>
        </form>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function PatientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [computingRisk, setComputingRisk]   = useState(false);
  const [riskResult, setRiskResult]         = useState(null);
  const [feedbackSent, setFeedbackSent]     = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError]   = useState('');
  const [deleteConfirm, setDeleteConfirm]   = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryResult, setSummaryResult]   = useState(null);
  const [showSummary, setShowSummary]       = useState(false);

  const { data: patient, isLoading, error } = useQuery({
    queryKey: ['patient', id],
    queryFn: () => patientAPI.get(id),
  });

  const deleteMutation = useMutation({
    mutationFn: () => patientAPI.delete(id),
    onSuccess: () => navigate('/patients'),
  });

  const handleComputeRisk = async () => {
    setComputingRisk(true);
    try { const result = await alertsAPI.computeRisk(id); setRiskResult(result); }
    catch (e) { console.error('Risk failed', e); }
    setComputingRisk(false);
  };

  const handleSendFeedbackLink = async () => {
    const email = patient?.email || patient?.emailEncrypted;
    if (!email) { setFeedbackError('No email address found for this patient.'); return; }
    setFeedbackLoading(true); setFeedbackError(''); setFeedbackSent(false);
    try {
      await notificationsAPI.sendFeedbackLink({
        patientId:   patient.id,
        patientName: `${patient.firstName} ${patient.lastName}`,
        patientEmail: email,
        mrn: patient.mrn,
      });
      setFeedbackSent(true);
      setTimeout(() => setFeedbackSent(false), 5000);
    } catch (e) {
      setFeedbackError(e.response?.data?.error || 'Failed to send feedback link.');
    } finally { setFeedbackLoading(false); }
  };

  const handleGetSummary = async () => {
    setSummaryLoading(true); setSummaryResult(null); setShowSummary(true);
    try { const result = await clinicalAPI.generateSummary(id); setSummaryResult(result); }
    catch (e) { setSummaryResult({ error: 'Summary generation failed. ' + (e.response?.data?.error || e.message) }); }
    setSummaryLoading(false);
  };

  if (isLoading) return (
    <div className="flex items-center justify-center h-64">
      <Loader2 className="animate-spin text-primary-600" size={32} />
    </div>
  );
  if (error)   return <div className="text-danger-500 p-4">Failed to load patient</div>;
  if (!patient) return null;

  const riskColor = riskResult?.riskScore?.category === 'HIGH'
    ? 'bg-danger-50 border-danger-300 text-danger-800'
    : riskResult?.riskScore?.category === 'MODERATE'
    ? 'bg-warning-50 border-warning-300 text-warning-800'
    : 'bg-success-50 border-success-300 text-success-800';

  return (
    <div className="max-w-4xl space-y-6">

      {/* ── Header ── */}
      <div className="flex items-center gap-4 flex-wrap">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{patient.firstName} {patient.lastName}</h1>
          <p className="text-gray-500 text-sm font-mono">
            MRN: {patient.mrn} ·{' '}
            <span className={patient.isActive ? 'text-success-600' : 'text-danger-500'}>
              {patient.isActive ? 'Active' : 'Inactive'}
            </span>
          </p>
        </div>

        {/* Action buttons */}
        <div className="ml-auto flex gap-2 flex-wrap">
          {/* AI Summary */}
          <button onClick={handleGetSummary} disabled={summaryLoading}
            className="btn-secondary flex items-center gap-1 text-sm bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100">
            {summaryLoading
              ? <><Loader2 size={13} className="animate-spin" />Generating...</>
              : <><Sparkles size={13} />AI Summary</>}
          </button>

          {/* Discharge */}
          <button onClick={() => navigate('/discharge', { state: { patient } })}
            className="btn-secondary flex items-center gap-1 text-sm">
            <FileText size={13} /> Discharge Summary
          </button>

          {/* Risk */}
          <button onClick={handleComputeRisk} disabled={computingRisk}
            className="btn-secondary flex items-center gap-1 text-sm">
            {computingRisk
              ? <><Loader2 size={13} className="animate-spin" />Computing...</>
              : <><Activity size={13} />Compute Risk</>}
          </button>

          {/* Send Feedback Link — violet branded */}
          <button onClick={handleSendFeedbackLink} disabled={feedbackLoading}
            className="btn-secondary flex items-center gap-1 text-sm bg-violet-50 border-violet-200 text-violet-700 hover:bg-violet-100">
            {feedbackLoading
              ? <><Loader2 size={13} className="animate-spin" />Sending...</>
              : feedbackSent
              ? <><CheckCircle2 size={13} className="text-green-600" />Email Sent!</>
              : <><MessageSquare size={13} />Send Feedback Link</>}
          </button>

          {/* Consultation */}
          <button
            onClick={() => navigate('/clinical', { state: { patientId: id, patientName: `${patient.firstName} ${patient.lastName}` } })}
            className="btn-primary text-sm">
            Start Consultation
          </button>

          {/* Delete */}
          {!deleteConfirm
            ? <button onClick={() => setDeleteConfirm(true)}
                className="p-2 rounded border border-danger-200 text-danger-500 hover:bg-danger-50">
                <Trash2 size={14} />
              </button>
            : <div className="flex items-center gap-1 border border-danger-300 rounded px-2 py-1 bg-danger-50">
                <span className="text-xs text-danger-700">Delete patient?</span>
                <button onClick={() => deleteMutation.mutate()} className="text-xs text-danger-700 font-bold hover:underline">Yes</button>
                <button onClick={() => setDeleteConfirm(false)} className="text-xs text-gray-500 hover:underline">No</button>
              </div>
          }
        </div>
      </div>

      {/* ── Feedback error banner ── */}
      {feedbackError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center gap-2">
          <X size={14} className="flex-shrink-0" />
          {feedbackError}
          <button onClick={() => setFeedbackError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={12} /></button>
        </div>
      )}

      {/* ── Feedback success info ── */}
      {feedbackSent && (
        <div className="p-3 bg-violet-50 border border-violet-200 rounded-xl text-sm text-violet-700 flex items-center gap-2">
          <CheckCircle2 size={14} className="flex-shrink-0 text-violet-600" />
          Feedback link sent to <strong>{patient.firstName}</strong> — they can fill it in at their convenience. View responses in the <strong>Patient Feedback</strong> section.
        </div>
      )}

      {/* ── Risk Banner ── */}
      {riskResult && (
        <div className={`p-4 rounded-lg border ${riskColor}`}>
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Activity size={16} />
            AI Risk Score: {riskResult.riskScore?.score?.toFixed(1)} — {riskResult.riskScore?.category}
            <span className="text-xs font-normal opacity-60">({riskResult.riskScore?.model_used || 'ai'})</span>
            {riskResult.isHighRisk && (
              <span className="ml-2 bg-danger-600 text-white text-xs px-2 py-0.5 rounded-full">HIGH RISK — ALERT CREATED</span>
            )}
          </div>
          {riskResult.riskScore?.factors && Object.keys(riskResult.riskScore.factors).length > 0 && (
            <div className="mt-2 space-y-0.5">
              {Object.values(riskResult.riskScore.factors).map((v, i) => <p key={i} className="text-xs">• {v}</p>)}
            </div>
          )}
          {riskResult.dataSources && (
            <p className="text-xs mt-2 opacity-60">
              Analyzed: {riskResult.dataSources.labCount} lab results · {riskResult.dataSources.imagingCount} imaging · {riskResult.dataSources.notesCount} notes · {riskResult.dataSources.missedFollowups} missed follow-ups
            </p>
          )}
        </div>
      )}

      {/* ── AI Summary Panel ── */}
      {showSummary && (
        <div className="card border border-purple-200 bg-purple-50">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-purple-900 flex items-center gap-2">
              <Sparkles size={16} className="text-purple-600" /> AI Patient Summary
              {summaryResult && <span className="text-xs font-normal text-purple-500">· {summaryResult.model_used}</span>}
            </h3>
            <button onClick={() => { setShowSummary(false); setSummaryResult(null); }}
              className="text-purple-400 hover:text-purple-700"><X size={16} /></button>
          </div>
          {summaryLoading && (
            <div className="flex items-center gap-2 text-purple-600 text-sm">
              <Loader2 size={16} className="animate-spin" /> Analyzing patient data...
            </div>
          )}
          {summaryResult?.error && <p className="text-danger-600 text-sm">{summaryResult.error}</p>}
          {summaryResult?.summary && (
            <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{summaryResult.summary}</div>
          )}
          {summaryResult && (
            <p className="text-xs text-purple-400 mt-3">
              Generated at {new Date(summaryResult.generatedAt).toLocaleTimeString()} · {summaryResult.processing_ms}ms
            </p>
          )}
        </div>
      )}

      {/* ── Cards Grid ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <PatientInfoCard patient={patient} />
        <AllergiesSection patient={patient} />
        <ConditionsSection patient={patient} />
        <InsuranceSection patient={patient} />
      </div>
    </div>
  );
}
