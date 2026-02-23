import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clinicalAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useForm } from 'react-hook-form';
import { ArrowLeft, Loader2, CheckCircle2, AlertCircle, Lightbulb, Mic, MicOff, FileCheck, Pill } from 'lucide-react';

export default function ConsultationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const qc = useQueryClient();

  const [icdSuggestions, setIcdSuggestions] = useState([]);
  const [selectedICDs, setSelectedICDs] = useState([]);
  const [suggestingICD, setSuggestingICD] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [confirmingNote, setConfirmingNote] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['consultation', id],
    queryFn: () => clinicalAPI.getConsultation(id),
  });

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm();
  const noteValues = watch();

  const saveMutation = useMutation({
    mutationFn: (d) => clinicalAPI.saveNote(id, d),
    onSuccess: () => { qc.invalidateQueries(['consultation', id]); setSuccess('Note saved.'); setTimeout(() => setSuccess(''), 3000); },
    onError: (e) => setError(e.response?.data?.error || 'Failed to save note'),
  });

  const prescriptionForm = useForm();
  const addRxMutation = useMutation({
    mutationFn: (d) => clinicalAPI.addPrescription(id, d),
    onSuccess: () => { qc.invalidateQueries(['consultation', id]); prescriptionForm.reset(); setSuccess('Prescription added.'); setTimeout(() => setSuccess(''), 3000); },
    onError: (e) => setError(e.response?.data?.error || 'Failed to add prescription'),
  });

  const handleSuggestICD = async () => {
    const text = `${noteValues.subjective || ''} ${noteValues.assessment || ''} ${noteValues.plan || ''}`.trim();
    if (!text) return setError('Please fill in some note fields first.');
    setSuggestingICD(true); setError('');
    try {
      const res = await clinicalAPI.suggestICD(id, text);
      setIcdSuggestions(res.suggestions || []);
    } catch (e) { setError('ICD suggestion failed.'); }
    setSuggestingICD(false);
  };

  const handleConfirmNote = async () => {
    if (!confirm('Confirm this SOAP note? This action is logged and cannot be undone.')) return;
    setConfirmingNote(true);
    try {
      await clinicalAPI.confirmNote(id);
      qc.invalidateQueries(['consultation', id]);
      setSuccess('Note confirmed by doctor.');
    } catch (e) { setError(e.response?.data?.error || 'Failed to confirm note'); }
    setConfirmingNote(false);
  };

  const handleSaveICDs = async () => {
    if (selectedICDs.length === 0) return setError('Select at least one ICD code.');
    try {
      await clinicalAPI.saveDiagnoses(id, selectedICDs.map((c, i) => ({ ...c, isPrimary: i === 0, isAiSuggested: true })));
      setIcdSuggestions([]);
      setSelectedICDs([]);
      qc.invalidateQueries(['consultation', id]);
      setSuccess('Diagnoses saved.');
    } catch (e) { setError('Failed to save diagnoses.'); }
  };

  if (isLoading) return <div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin text-primary-600" /></div>;
  if (!data) return null;

  const note = data.clinicalNotes?.[0];
  const isConfirmed = note?.isConfirmedByDoctor;
  const isDoctor = hasRole('Doctor', 'Senior Doctor');

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Consultation Notes</h1>
          <p className="text-gray-500 text-sm">{data.chiefComplaint && `Chief Complaint: ${data.chiefComplaint}`}</p>
        </div>
        <div className="ml-auto flex gap-2">
          {isDoctor && note && !isConfirmed && (
            <button onClick={handleConfirmNote} disabled={confirmingNote} className="btn-primary flex items-center gap-2 bg-success-600 hover:bg-success-700">
              {confirmingNote ? <Loader2 size={14} className="animate-spin" /> : <FileCheck size={14} />}
              Confirm Note
            </button>
          )}
        </div>
      </div>

      {error && <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg text-sm"><AlertCircle size={16} />{error}</div>}
      {success && <div className="flex items-center gap-2 bg-success-100 text-success-700 p-3 rounded-lg text-sm"><CheckCircle2 size={16} />{success}</div>}
      {isConfirmed && <div className="flex items-center gap-2 bg-success-100 text-success-700 p-3 rounded-lg text-sm"><CheckCircle2 size={16} />Note confirmed by doctor on {new Date(note.confirmedAt).toLocaleString()}</div>}

      {/* SOAP Note Form */}
      <form onSubmit={handleSubmit((d) => saveMutation.mutate(d))} className="card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">SOAP Note</h2>
          <div className="flex gap-2">
            <button type="button" onClick={handleSuggestICD} disabled={suggestingICD} className="btn-secondary text-xs flex items-center gap-1">
              {suggestingICD ? <Loader2 size={12} className="animate-spin" /> : <Lightbulb size={12} />}
              Suggest ICD Codes
            </button>
          </div>
        </div>

        {[
          { key: 'subjective', label: 'S — Subjective', placeholder: "Patient's chief complaint, history, symptoms..." },
          { key: 'objective', label: 'O — Objective', placeholder: 'Vital signs, physical examination findings, test results...' },
          { key: 'assessment', label: 'A — Assessment', placeholder: 'Diagnosis, differential diagnoses...' },
          { key: 'plan', label: 'P — Plan', placeholder: 'Treatment plan, medications, follow-up, referrals...' },
        ].map(({ key, label, placeholder }) => (
          <div key={key}>
            <label className="form-label text-primary-700 font-semibold">{label}</label>
            <textarea rows={3} className="form-input font-mono text-sm"
              defaultValue={note?.[key] || ''}
              placeholder={placeholder}
              {...register(key)}
              disabled={isConfirmed}
            />
          </div>
        ))}

        {!isConfirmed && (
          <div className="flex gap-3">
            <button type="submit" disabled={saveMutation.isPending} className="btn-primary flex items-center gap-2">
              {saveMutation.isPending ? <><Loader2 size={14} className="animate-spin" />Saving...</> : 'Save Note'}
            </button>
          </div>
        )}
      </form>

      {/* ICD Suggestions */}
      {icdSuggestions.length > 0 && (
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Lightbulb size={16} className="text-warning-500" />
            <h3 className="font-semibold">AI ICD Code Suggestions</h3>
            <span className="badge-warning text-xs">AI Assistive — Doctor Confirmation Required</span>
          </div>
          <div className="space-y-2">
            {icdSuggestions.map((s) => (
              <label key={s.icdCode} className="flex items-center gap-3 p-2 border rounded-lg cursor-pointer hover:bg-gray-50">
                <input type="checkbox" className="rounded"
                  checked={selectedICDs.some((x) => x.icdCode === s.icdCode)}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedICDs((prev) => [...prev, s]);
                    else setSelectedICDs((prev) => prev.filter((x) => x.icdCode !== s.icdCode));
                  }}
                />
                <span className="font-mono text-sm bg-primary-100 text-primary-700 px-1.5 rounded">{s.icdCode}</span>
                <span className="text-sm flex-1">{s.description}</span>
                {s.confidence && <span className="text-xs text-gray-400">{(s.confidence * 100).toFixed(0)}% confidence</span>}
              </label>
            ))}
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={handleSaveICDs} className="btn-primary text-sm">Save Selected Diagnoses</button>
            <button onClick={() => setIcdSuggestions([])} className="btn-secondary text-sm">Dismiss</button>
          </div>
        </div>
      )}

      {/* Saved Diagnoses */}
      {note?.diagnosisCodes?.length > 0 && (
        <div className="card">
          <h3 className="font-semibold mb-3">Confirmed Diagnoses</h3>
          <div className="space-y-2">
            {note.diagnosisCodes.map((d) => (
              <div key={d.id} className="flex items-center gap-3 py-2 border-b last:border-0">
                <span className="font-mono text-sm bg-primary-100 text-primary-700 px-2 py-0.5 rounded">{d.icdCode}</span>
                <span className="text-sm flex-1">{d.description}</span>
                {d.isPrimary && <span className="badge-info">Primary</span>}
                {d.isAiSuggested && <span className="text-xs text-gray-400">AI-suggested</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Prescriptions */}
      {isDoctor && (
        <div className="card">
          <h3 className="font-semibold mb-4 flex items-center gap-2"><Pill size={16} /> Add Prescription</h3>
          <form onSubmit={prescriptionForm.handleSubmit((d) => addRxMutation.mutate(d))} className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="form-label">Medication Name *</label>
              <input className="form-input" placeholder="e.g. Metformin" {...prescriptionForm.register('medicationName', { required: true })} />
            </div>
            <div>
              <label className="form-label">Dosage *</label>
              <input className="form-input" placeholder="e.g. 500mg" {...prescriptionForm.register('dosage', { required: true })} />
            </div>
            <div>
              <label className="form-label">Frequency *</label>
              <input className="form-input" placeholder="e.g. Twice daily" {...prescriptionForm.register('frequency', { required: true })} />
            </div>
            <div>
              <label className="form-label">Duration *</label>
              <input className="form-input" placeholder="e.g. 30 days" {...prescriptionForm.register('duration', { required: true })} />
            </div>
            <div>
              <label className="form-label">Instructions</label>
              <input className="form-input" placeholder="e.g. Take with food" {...prescriptionForm.register('instructions')} />
            </div>
            <div className="col-span-2">
              <button type="submit" disabled={addRxMutation.isPending} className="btn-primary text-sm flex items-center gap-2">
                {addRxMutation.isPending ? <><Loader2 size={14} className="animate-spin" />Adding...</> : 'Add Prescription'}
              </button>
            </div>
          </form>

          {data.prescriptions?.length > 0 && (
            <div className="mt-4 space-y-2 border-t pt-4">
              <h4 className="text-sm font-medium text-gray-700">Current Prescriptions</h4>
              {data.prescriptions.map((rx) => (
                <div key={rx.id} className="text-sm border rounded-lg p-3">
                  <p className="font-semibold">{rx.medicationName} — {rx.dosage}</p>
                  <p className="text-gray-500">{rx.frequency} × {rx.duration}</p>
                  {rx.instructions && <p className="text-gray-400 text-xs">{rx.instructions}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
