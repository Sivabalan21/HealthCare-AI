import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clinicalAPI, patientAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  Plus, ChevronRight, FileText, AlertCircle, Loader2,
  X, Search, Stethoscope, User, Clock, CheckCircle2,
  Calendar, Activity
} from 'lucide-react';

const STATUS_STYLE = {
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
  COMPLETED:   'bg-green-100 text-green-700',
};

export default function ClinicalNotesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, hasRole } = useAuth();
  const qc = useQueryClient();

  const isDoctor = hasRole('Doctor', 'Senior Doctor');
  const prefilledPatientId = location.state?.patientId;

  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const [creating, setCreating] = useState(false);

  // Load consultations — doctors see only their own via backend filter
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['consultations', user?.id],
    queryFn: () => clinicalAPI.listConsultations({ limit: 50 }),
  });

  // Patient search
  const { data: searchResults } = useQuery({
    queryKey: ['patient-search-clinical', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 8 }),
    enabled: patientSearch.length > 1 && !selectedPatient,
  });

  // Pre-fill patient if coming from appointment check-in
  useEffect(() => {
    if (prefilledPatientId) {
      patientAPI.get(prefilledPatientId)
        .then((p) => {
          setSelectedPatient(p);
          setShowNew(true);
        })
        .catch(() => {});
    }
    // If redirected from check-in, auto-open new form
    if (location.state?.justCheckedIn) {
      refetch();
    }
  }, [prefilledPatientId]);

  const handleCreate = async () => {
    if (!selectedPatient) { setError('Please select a patient'); return; }
    setCreating(true); setError('');
    try {
      const res = await clinicalAPI.createConsultation({
        patientId: selectedPatient.id,
        chiefComplaint: chiefComplaint || undefined,
      });
      navigate(`/clinical/consultation/${res.consultation.id}`);
    } catch (e) {
      setError(e.response?.data?.error || e.response?.data?.errors?.[0]?.message || 'Failed to create consultation');
    } finally { setCreating(false); }
  };

  // Backend returns decrypted firstName/lastName in patient object
  const patientName = (c) => {
    if (c.patient) {
      const fn = c.patient.firstName || '';
      const ln = c.patient.lastName || '';
      if (fn || ln) return `${fn} ${ln}`.trim();
      return `MRN: ${c.patient.mrn}`;
    }
    return c.patientId?.substring(0, 8) + '...';
  };

  const consultations = data?.data || [];
  // Separate in-progress (today's checked-in patients) from completed
  const inProgress = consultations.filter((c) => c.status === 'IN_PROGRESS');
  const completed  = consultations.filter((c) => c.status !== 'IN_PROGRESS');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Clinical Notes</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isDoctor ? 'Your consultations — in-progress patients appear at the top' : 'All consultations'}
          </p>
        </div>
        <button onClick={() => { setShowNew(!showNew); setError(''); }}
          className="btn-primary flex items-center gap-2">
          <Plus size={16} /> New Consultation
        </button>
      </div>

      {/* New Consultation Form */}
      {showNew && (
        <div className="card border-2 border-primary-200">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Stethoscope size={18} className="text-primary-600" />
            Start New Consultation
          </h2>
          {error && (
            <div className="flex items-center gap-2 text-danger-600 mb-4 text-sm bg-danger-50 p-3 rounded-lg">
              <AlertCircle size={14} />{error}
            </div>
          )}

          {/* Patient selector */}
          <div className="mb-4">
            <label className="form-label">Patient *</label>
            {selectedPatient ? (
              <div className="flex items-center justify-between p-3 bg-primary-50 rounded-xl border border-primary-200">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary-100 rounded-full flex items-center justify-center">
                    <User size={16} className="text-primary-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-gray-900">
                      {selectedPatient.firstName} {selectedPatient.lastName}
                    </p>
                    <p className="text-xs text-gray-500">MRN: {selectedPatient.mrn}</p>
                  </div>
                </div>
                <button onClick={() => { setSelectedPatient(null); setPatientSearch(''); }}
                  className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" placeholder="Search patient by name or MRN..."
                    className="form-input pl-9" value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)} autoFocus />
                </div>
                {searchResults?.data?.length > 0 && (
                  <div className="border border-gray-200 rounded-xl divide-y shadow-sm overflow-hidden">
                    {searchResults.data.map((p) => (
                      <button key={p.id} type="button"
                        onClick={() => { setSelectedPatient(p); setPatientSearch(''); }}
                        className="w-full text-left px-4 py-3 hover:bg-primary-50 transition-colors flex items-center gap-3">
                        <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                          <User size={14} className="text-gray-500" />
                        </div>
                        <div>
                          <p className="font-medium text-sm">{p.firstName} {p.lastName}</p>
                          <p className="text-xs text-gray-400">MRN: {p.mrn}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {patientSearch.length > 1 && !searchResults?.data?.length && (
                  <p className="text-sm text-gray-400 px-2">No patients found</p>
                )}
              </div>
            )}
          </div>

          <div className="mb-4">
            <label className="form-label">Chief Complaint</label>
            <input className="form-input" placeholder="e.g. Chest pain, fever, routine check-up..."
              value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} />
          </div>

          <div className="flex gap-3">
            <button onClick={handleCreate} disabled={creating || !selectedPatient}
              className="btn-primary flex items-center gap-2 disabled:opacity-50">
              {creating ? <Loader2 size={14} className="animate-spin" /> : <Stethoscope size={14} />}
              Start Consultation
            </button>
            <button onClick={() => { setShowNew(false); setError(''); setSelectedPatient(null); setChiefComplaint(''); }}
              className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-12 text-gray-400">
          <Loader2 size={24} className="animate-spin mx-auto mb-2" />Loading consultations...
        </div>
      ) : (
        <>
          {/* In-Progress — checked-in patients waiting */}
          {inProgress.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <Activity size={14} className="text-blue-500" />
                In Progress ({inProgress.length})
              </h2>
              <div className="space-y-2">
                {inProgress.map((c) => (
                  <div key={c.id}
                    className="card border-l-4 border-l-blue-500 hover:shadow-md transition-shadow cursor-pointer p-4"
                    onClick={() => navigate(`/clinical/consultation/${c.id}`)}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                          <User size={18} className="text-blue-600" />
                        </div>
                        <div>
                          <p className="font-semibold text-gray-900">
                            <button
                              onClick={(e) => { e.stopPropagation(); navigate(`/patients/${c.patientId}`); }}
                              className="hover:text-primary-600 hover:underline transition-colors">
                              {patientName(c)}
                            </button>
                          </p>
                          <p className="text-sm text-gray-500">{c.chiefComplaint || 'No complaint noted'}</p>
                          <p className="text-xs text-gray-400 mt-0.5">
                            Started: {new Date(c.consultedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="bg-blue-100 text-blue-700 text-xs px-2 py-1 rounded-full font-medium">
                          In Progress
                        </span>
                        <button
                          onClick={(e) => { e.stopPropagation(); navigate(`/clinical/consultation/${c.id}`); }}
                          className="btn-primary text-sm flex items-center gap-1.5">
                          <Stethoscope size={14} /> Consult
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Completed / past consultations */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <FileText size={14} />
              Past Consultations ({completed.length})
            </h2>
            {completed.length === 0 && inProgress.length === 0 ? (
              <div className="text-center py-12 text-gray-400 card">
                <Stethoscope size={32} className="mx-auto mb-3 opacity-40" />
                <p className="font-medium">No consultations yet</p>
                <p className="text-sm mt-1">Start a consultation from above, or check in a patient from the Appointments page.</p>
              </div>
            ) : (
              <div className="card p-0 overflow-hidden">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Patient</th>
                      <th>Chief Complaint</th>
                      <th>Date & Time</th>
                      <th>Notes</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-100">
                    {completed.map((c) => (
                      <tr key={c.id} className="hover:bg-gray-50 cursor-pointer"
                        onClick={() => navigate(`/clinical/consultation/${c.id}`)}>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                              <User size={14} className="text-gray-500" />
                            </div>
                            <div>
                              <button
                                onClick={(e) => { e.stopPropagation(); navigate(`/patients/${c.patientId}`); }}
                                className="font-medium text-sm text-primary-600 hover:text-primary-800 hover:underline transition-colors">
                                {patientName(c)}
                              </button>
                              {c.patient?.mrn && <p className="text-xs text-gray-400">MRN: {c.patient.mrn}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="text-sm text-gray-600 max-w-48">
                          <p className="truncate">{c.chiefComplaint || '—'}</p>
                        </td>
                        <td className="whitespace-nowrap">
                          <p className="text-sm">{new Date(c.consultedAt).toLocaleDateString()}</p>
                          <p className="text-xs text-gray-400">
                            {new Date(c.consultedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </td>
                        <td>
                          <div className="flex items-center gap-1">
                            <span className="text-sm font-medium text-gray-700">{c.clinicalNotes?.length || 0}</span>
                            {c.clinicalNotes?.some((n) => n.isConfirmedByDoctor) && (
                              <CheckCircle2 size={13} className="text-green-500" title="Doctor confirmed" />
                            )}
                          </div>
                        </td>
                        <td>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLE[c.status] || 'bg-gray-100 text-gray-600'}`}>
                            {c.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td><ChevronRight size={16} className="text-gray-400" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
