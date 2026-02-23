import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clinicalAPI, patientAPI } from '../../api';
import { Plus, ChevronRight, FileText, AlertCircle, Loader2, X, Search } from 'lucide-react';
import { useForm } from 'react-hook-form';

export default function ClinicalNotesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();

  // Pre-fill patient from navigation state (e.g. from patient detail page)
  const prefilledPatientId = location.state?.patientId;
  const prefilledPatientName = location.state?.patientName;

  const [showNew, setShowNew] = useState(!!prefilledPatientId);
  const [error, setError] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(
    prefilledPatientId ? { id: prefilledPatientId, name: prefilledPatientName || 'Selected Patient' } : null
  );
  const [patientSearch, setPatientSearch] = useState('');

  const { register, handleSubmit, formState: { errors }, reset, setValue } = useForm();

  // Search patients
  const { data: searchResults } = useQuery({
    queryKey: ['patient-search-clinical', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 8 }),
    enabled: patientSearch.length > 1 && !selectedPatient,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['consultations'],
    queryFn: () => clinicalAPI.listConsultations({ limit: 20 }),
  });

  // Fetch selected patient name if only ID available
  const { data: prefilledPatient } = useQuery({
    queryKey: ['patient', prefilledPatientId],
    queryFn: () => patientAPI.get(prefilledPatientId),
    enabled: !!prefilledPatientId && !prefilledPatientName,
  });

  useEffect(() => {
    if (prefilledPatient && !selectedPatient?.name?.includes(' ')) {
      setSelectedPatient({ id: prefilledPatientId, name: `${prefilledPatient.firstName} ${prefilledPatient.lastName}` });
    }
  }, [prefilledPatient]);

  const createMutation = useMutation({
    mutationFn: clinicalAPI.createConsultation,
    onSuccess: (data) => { navigate(`/clinical/consultation/${data.consultation.id}`); },
    onError: (e) => setError(e.response?.data?.error || e.response?.data?.errors?.[0]?.message || 'Failed to create consultation'),
  });

  const handleCreate = (formData) => {
    if (!selectedPatient) { setError('Please select a patient'); return; }
    setError('');
    createMutation.mutate({ ...formData, patientId: selectedPatient.id });
  };

  const selectPatient = (p) => {
    setSelectedPatient({ id: p.id, name: `${p.firstName} ${p.lastName}` });
    setPatientSearch('');
    setValue('patientId', p.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Clinical Notes</h1>
        <button onClick={() => { setShowNew(!showNew); setSelectedPatient(prefilledPatientId ? selectedPatient : null); setError(''); }}
          className="btn-primary flex items-center gap-2">
          <Plus size={16} /> New Consultation
        </button>
      </div>

      {showNew && (
        <div className="card">
          <h2 className="font-semibold mb-4">Start New Consultation</h2>
          {error && <div className="flex items-center gap-2 text-danger-500 mb-3 text-sm bg-danger-50 p-2 rounded"><AlertCircle size={14} />{error}</div>}
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-4">

            {/* Patient Selection */}
            <div>
              <label className="form-label">Patient *</label>
              {selectedPatient ? (
                <div className="flex items-center justify-between p-3 bg-primary-50 rounded-lg border border-primary-200">
                  <div>
                    <p className="font-medium text-sm">{selectedPatient.name}</p>
                    <p className="text-xs text-gray-400 font-mono">{selectedPatient.id}</p>
                  </div>
                  {!prefilledPatientId && (
                    <button type="button" onClick={() => setSelectedPatient(null)} className="text-xs text-danger-500 hover:text-danger-700 flex items-center gap-1"><X size={12} />Change</button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search patient by name or MRN..."
                      className="form-input pl-8"
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                    />
                  </div>
                  {searchResults?.data?.length > 0 && (
                    <div className="border rounded-lg divide-y max-h-48 overflow-y-auto shadow-sm">
                      {searchResults.data.map((p) => (
                        <button key={p.id} type="button" onClick={() => selectPatient(p)}
                          className="w-full text-left px-4 py-2.5 hover:bg-primary-50 transition-colors">
                          <span className="font-medium text-sm">{p.firstName} {p.lastName}</span>
                          <span className="text-gray-400 ml-2 font-mono text-xs">{p.mrn}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {patientSearch.length > 1 && searchResults?.data?.length === 0 && (
                    <p className="text-sm text-gray-400 px-2">No patients found</p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="form-label">Chief Complaint</label>
              <input className="form-input" placeholder="Main reason for visit (e.g. chest pain, fever, follow-up)..." {...register('chiefComplaint')} />
            </div>

            <div>
              <label className="form-label">Appointment Type</label>
              <select className="form-input" {...register('type')}>
                {['GENERAL', 'FOLLOW_UP', 'SPECIALIST', 'EMERGENCY', 'ROUTINE_CHECKUP', 'PROCEDURE'].map(t => (
                  <option key={t} value={t}>{t.replace('_', ' ')}</option>
                ))}
              </select>
            </div>

            <div className="flex gap-3">
              <button type="submit" disabled={createMutation.isPending || !selectedPatient} className="btn-primary flex items-center gap-2">
                {createMutation.isPending ? <><Loader2 size={14} className="animate-spin" />Creating...</> : 'Start Consultation'}
              </button>
              <button type="button" onClick={() => { setShowNew(false); setError(''); }} className="btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="card p-0">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr><th>Patient</th><th>Date</th><th>Chief Complaint</th><th>Type</th><th>Status</th><th>Notes</th><th></th></tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8"><Loader2 className="animate-spin mx-auto text-gray-400" /></td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">No consultations yet. Start one above.</td></tr>
              ) : data?.data?.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-gray-50" onClick={() => navigate(`/clinical/consultation/${c.id}`)}>
                  <td><span className="font-mono text-xs bg-gray-100 px-1.5 py-0.5 rounded">{c.patientId.substring(0, 8)}...</span></td>
                  <td className="whitespace-nowrap text-sm">{new Date(c.consultedAt).toLocaleDateString()}</td>
                  <td className="text-sm max-w-48 truncate">{c.chiefComplaint || '—'}</td>
                  <td className="text-xs text-gray-500">{c.type || '—'}</td>
                  <td><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c.status === 'COMPLETED' ? 'bg-success-100 text-success-700' : 'bg-blue-100 text-blue-700'}`}>{c.status}</span></td>
                  <td className="text-sm text-gray-500">{c.clinicalNotes?.length || 0}</td>
                  <td><ChevronRight size={16} className="text-gray-400" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
