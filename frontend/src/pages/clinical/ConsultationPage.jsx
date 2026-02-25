import React, { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clinicalAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  ArrowLeft, Loader2, CheckCircle2, AlertCircle, Lightbulb,
  Mic, Square, FileCheck, Pill, User, Clock, Save,
  FileText, ChevronDown, ChevronUp, Hash, NotebookPen, Sparkles, X
} from 'lucide-react';

// ─── Recording states ──────────────────────────────────────────────────────────
const REC = { IDLE: 'IDLE', RECORDING: 'RECORDING', PROCESSING: 'PROCESSING', DONE: 'DONE' };

// ─── SOAP field config ─────────────────────────────────────────────────────────
const SOAP_CONFIG = [
  {
    key: 'subjective', label: 'S — Subjective', color: 'text-blue-700',
    border: 'border-l-blue-400',
    placeholder: "Patient's symptoms, history, and complaints in their own words…",
  },
  {
    key: 'objective', label: 'O — Objective', color: 'text-purple-700',
    border: 'border-l-purple-400',
    placeholder: 'Vitals, physical exam findings, lab results, observations…',
  },
  {
    key: 'assessment', label: 'A — Assessment', color: 'text-orange-700',
    border: 'border-l-orange-400',
    placeholder: 'Diagnosis, differential diagnoses, clinical impression…',
  },
  {
    key: 'plan', label: 'P — Plan', color: 'text-green-700',
    border: 'border-l-green-400',
    placeholder: 'Treatment plan, medications, investigations ordered, follow-up…',
  },
];

function fmt(s) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function PlusIcon({ size = 16, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" className={className}>
      <path d="M5 12h14M12 5v14" />
    </svg>
  );
}

export default function ConsultationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const isDoctor = hasRole('Doctor', 'Senior Doctor');

  // ── SOAP state ──────────────────────────────────────────────────────────────
  const [soap, setSoap]           = useState({ subjective: '', objective: '', assessment: '', plan: '' });
  const [doctorNotes, setDoctorNotes] = useState('');
  const [soapInit, setSoapInit]   = useState(false);

  // ── Recording state ─────────────────────────────────────────────────────────
  const [recState, setRecState]   = useState(REC.IDLE);
  const [recSecs, setRecSecs]     = useState(0);
  const [transcript, setTranscript] = useState('');
  const [recError, setRecError]   = useState('');
  const mrRef    = useRef(null);
  const chunks   = useRef([]);
  const timerRef = useRef(null);

  // ── ICD state ───────────────────────────────────────────────────────────────
  const [icdList, setIcdList]       = useState([]);
  const [pickedICDs, setPickedICDs] = useState([]);
  const [loadingICD, setLoadingICD] = useState(false);

  // ── UI state ────────────────────────────────────────────────────────────────
  const [saving, setSaving]         = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [alert, setAlert]           = useState({ type: '', msg: '' });
  const [showRx, setShowRx]         = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryResult, setSummaryResult]   = useState(null);
  const [showSummary, setShowSummary]       = useState(false);
  const [rxForm, setRxForm]         = useState({
    medicationName: '', dosage: '', frequency: '', duration: '', instructions: '',
  });

  const flash = (type, msg) => {
    setAlert({ type, msg });
    if (type === 'success') setTimeout(() => setAlert({ type: '', msg: '' }), 5000);
  };

  // ── Load consultation ───────────────────────────────────────────────────────
  const { data, isLoading } = useQuery({
    queryKey: ['consultation', id],
    queryFn:  () => clinicalAPI.getConsultation(id),
  });

  // Pre-populate SOAP from saved note (run once)
  useEffect(() => {
    if (data && !soapInit) {
      const note = data.clinicalNotes?.[0];
      if (note) {
        setSoap({
          subjective: note.subjective || '',
          objective:  note.objective  || '',
          assessment: note.assessment || '',
          plan:       note.plan       || '',
        });
        setDoctorNotes(note.doctorNotes || '');
      }
      setSoapInit(true);
    }
  }, [data, soapInit]);

  const note        = data?.clinicalNotes?.[0];
  const isConfirmed = !!note?.isConfirmedByDoctor;
  const patient     = data?.patient;

  // ── Recording ───────────────────────────────────────────────────────────────
  const startRec = async () => {
    setRecError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime   = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']
        .find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.current.push(e.data); };
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); processAudio(mime || 'audio/webm'); };
      mr.start(250);
      mrRef.current = mr;
      setRecState(REC.RECORDING);
      setRecSecs(0);
      timerRef.current = setInterval(() => setRecSecs((s) => s + 1), 1000);
    } catch {
      setRecError('Microphone access denied. Please allow microphone in your browser and try again.');
    }
  };

  const stopRec = () => {
    clearInterval(timerRef.current);
    if (mrRef.current?.state === 'recording') mrRef.current.stop();
    setRecState(REC.PROCESSING);
  };

  const processAudio = async (mime) => {
    try {
      const blob   = new Blob(chunks.current, { type: mime });
      const base64 = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload  = () => res(r.result.split(',')[1]);
        r.onerror = rej;
        r.readAsDataURL(blob);
      });
      const res = await clinicalAPI.transcribe(id, { audioBase64: base64, mimeType: mime });
      setTranscript(res.transcript || '');
      if (res.parsedSOAP) {
        setSoap((p) => ({
          subjective: res.parsedSOAP.subjective || p.subjective,
          objective:  res.parsedSOAP.objective  || p.objective,
          assessment: res.parsedSOAP.assessment || p.assessment,
          plan:       res.parsedSOAP.plan       || p.plan,
        }));
        flash('success', '✓ Recording transcribed via ElevenLabs. SOAP fields pre-populated — review and edit as needed.');
      } else {
        setSoap((p) => ({ ...p, subjective: [p.subjective, res.transcript].filter(Boolean).join('\n') }));
        flash('success', '✓ Transcription complete. Raw text added to Subjective field.');
      }
      setRecState(REC.DONE);
    } catch (e) {
      setRecError(e.response?.data?.detail || e.response?.data?.error || 'Transcription failed. Check AI service is running and ElevenLabs key is set.');
      setRecState(REC.IDLE);
    }
  };

  // ── Save note ────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    setSaving(true);
    try {
      await clinicalAPI.saveNote(id, { ...soap, doctorNotes });
      qc.invalidateQueries({ queryKey: ['consultation', id] });
      flash('success', '✓ Note saved at consultation and patient level.');
    } catch (e) {
      flash('error', e.response?.data?.error || 'Failed to save note.');
    } finally { setSaving(false); }
  };

  // ── Confirm note ─────────────────────────────────────────────────────────────
  const handleConfirm = async () => {
    if (!window.confirm('Confirm this SOAP note as the official clinical record? This marks the consultation complete.')) return;
    setConfirming(true);
    try {
      await clinicalAPI.saveNote(id, { ...soap, doctorNotes });
      await clinicalAPI.confirmNote(id);
      qc.invalidateQueries({ queryKey: ['consultation', id] });
      flash('success', '✓ Note confirmed. Consultation marked complete.');
    } catch (e) {
      flash('error', e.response?.data?.error || 'Failed to confirm note.');
    } finally { setConfirming(false); }
  };

  // ── ICD suggestion ───────────────────────────────────────────────────────────
  const suggestICD = async () => {
    const text = [soap.subjective, soap.objective, soap.assessment, soap.plan, doctorNotes]
      .filter(Boolean).join('\n');
    if (!text.trim()) { flash('error', 'Fill in at least one SOAP field before requesting ICD suggestions.'); return; }
    setLoadingICD(true);
    try {
      const res = await clinicalAPI.suggestICD(id, text);
      setIcdList(res.suggestions || []);
      if (!res.suggestions?.length) flash('error', 'No ICD codes found for this text. Add more clinical detail.');
    } catch { flash('error', 'ICD suggestion failed — check AI service is running.'); }
    finally { setLoadingICD(false); }
  };

  const saveICDs = async () => {
    if (!pickedICDs.length) { flash('error', 'Select at least one code first.'); return; }
    try {
      await clinicalAPI.saveDiagnoses(id, pickedICDs.map((c, i) => ({ ...c, isPrimary: i === 0, isAiSuggested: true })));
      setIcdList([]); setPickedICDs([]);
      qc.invalidateQueries({ queryKey: ['consultation', id] });
      flash('success', `✓ ${pickedICDs.length} diagnosis code(s) saved.`);
    } catch { flash('error', 'Failed to save diagnoses.'); }
  };

  // ── Prescriptions ────────────────────────────────────────────────────────────
  const rxMutation = useMutation({
    mutationFn: (d) => clinicalAPI.addPrescription(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['consultation', id] });
      setRxForm({ medicationName: '', dosage: '', frequency: '', duration: '', instructions: '' });
      flash('success', '✓ Prescription added.');
    },
    onError: (e) => flash('error', e.response?.data?.error || 'Failed to add prescription.'),
  });

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (isLoading) return (
    <div className="flex justify-center items-center h-64">
      <Loader2 size={28} className="animate-spin text-primary-600" />
    </div>
  );
  if (!data) return null;

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="max-w-4xl space-y-4">

      {/* ── Header ── */}
      <div className="flex items-start gap-3 flex-wrap">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2 flex-shrink-0">
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Consultation</h1>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-gray-500">
            {patient && (
              <span className="flex items-center gap-1.5 font-medium text-gray-700">
                <User size={14} className="text-primary-500" />
                {patient.firstName} {patient.lastName}
                <span className="text-gray-400 font-normal text-xs">MRN: {patient.mrn}</span>
              </span>
            )}
            <span className="flex items-center gap-1 text-xs">
              <Clock size={12} /> {new Date(data.consultedAt).toLocaleString()}
            </span>
            {data.chiefComplaint && (
              <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full border border-blue-100">
                {data.chiefComplaint}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {patient && (
            <button
              onClick={async () => {
                setSummaryLoading(true); setSummaryResult(null); setShowSummary(true);
                try { const r = await clinicalAPI.generateSummary(patient.id); setSummaryResult(r); }
                catch (e) { setSummaryResult({ error: e.response?.data?.error || e.message }); }
                setSummaryLoading(false);
              }}
              disabled={summaryLoading}
              className="btn-secondary flex items-center gap-1 text-sm bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100">
              {summaryLoading ? <><Loader2 size={13} className="animate-spin" />Loading...</> : <><Sparkles size={13} />Patient Summary</>}
            </button>
          )}
          {isDoctor && !isConfirmed && (
            <button onClick={handleConfirm} disabled={confirming}
              className="btn-primary bg-green-600 hover:bg-green-700 border-0 flex items-center gap-2 text-sm">
              {confirming ? <Loader2 size={14} className="animate-spin" /> : <FileCheck size={14} />}
              Confirm & Close
            </button>
          )}
        </div>
      </div>

      {/* ── AI Patient Summary Panel ── */}
      {showSummary && (
        <div className="card border border-purple-200 bg-purple-50">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-purple-900 flex items-center gap-2">
              <Sparkles size={16} className="text-purple-600" /> AI Patient Summary
              {summaryResult?.model_used && <span className="text-xs font-normal text-purple-500">· {summaryResult.model_used}</span>}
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
        </div>
      )}

      {/* ── Alert banner ── */}
      {alert.msg && (
        <div className={`flex items-center gap-2 p-3 rounded-xl text-sm border
          ${alert.type === 'success'
            ? 'bg-green-50 border-green-200 text-green-800'
            : 'bg-red-50 border-red-200 text-red-700'}`}>
          {alert.type === 'success'
            ? <CheckCircle2 size={15} className="flex-shrink-0" />
            : <AlertCircle size={15} className="flex-shrink-0" />}
          {alert.msg}
        </div>
      )}

      {/* Confirmed banner */}
      {isConfirmed && (
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-800 p-3 rounded-xl text-sm">
          <CheckCircle2 size={15} className="flex-shrink-0" />
          Note confirmed by doctor on {new Date(note.confirmedAt).toLocaleString()} — read only.
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          VOICE RECORDING CARD — always visible, full width at top
      ══════════════════════════════════════════════════════════ */}
      <div className="card border border-gray-200">
        {/* Card header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center">
              <Mic size={16} className="text-red-600" />
            </div>
            <div>
              <h2 className="font-semibold text-gray-900 text-sm">Voice Recording → SOAP</h2>
              <p className="text-xs text-gray-400">Powered by ElevenLabs Scribe</p>
            </div>
          </div>
          {recState === REC.RECORDING && (
            <div className="flex items-center gap-2 text-red-600 text-sm font-medium">
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              Recording {fmt(recSecs)}
            </div>
          )}
        </div>

        {recError && (
          <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 p-3 rounded-lg mb-3">
            <AlertCircle size={14} className="flex-shrink-0" /> {recError}
          </div>
        )}

        {/* Record / Stop / Processing / Record Again */}
        <div className="flex items-center gap-3 flex-wrap">
          {recState === REC.IDLE && (
            <button onClick={startRec} disabled={isConfirmed}
              className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-40 shadow-sm">
              <Mic size={18} /> Start Recording
            </button>
          )}
          {recState === REC.RECORDING && (
            <button onClick={stopRec}
              className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-sm">
              <Square size={18} /> Stop Recording — {fmt(recSecs)}
            </button>
          )}
          {recState === REC.PROCESSING && (
            <div className="flex items-center gap-2 px-5 py-2.5 bg-gray-100 text-gray-600 rounded-xl font-semibold text-sm">
              <Loader2 size={18} className="animate-spin" /> Transcribing with ElevenLabs…
            </div>
          )}
          {recState === REC.DONE && (
            <button onClick={() => { setRecState(REC.IDLE); setTranscript(''); }}
              className="flex items-center gap-2 px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-semibold text-sm transition-colors">
              <Mic size={18} /> Record Again
            </button>
          )}

          {/* Shortcut tip when idle */}
          {recState === REC.IDLE && !isConfirmed && (
            <p className="text-xs text-gray-400">
              Record the full doctor–patient conversation. AI extracts S, O, A, P automatically.
            </p>
          )}
        </div>

        {/* Raw transcript (shown after processing) */}
        {transcript && (
          <div className="mt-4 p-3 bg-gray-50 rounded-xl border border-gray-200">
            <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-1.5">Raw Transcript</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{transcript}</p>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════
          SOAP NOTE + DOCTOR NOTES + ACTIONS
      ══════════════════════════════════════════════════════════ */}
      <div className="card border border-gray-200">
        {/* SOAP header with ICD button */}
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-semibold text-gray-900 flex items-center gap-2">
            <FileText size={16} className="text-primary-600" /> SOAP Note
          </h2>
          <button onClick={suggestICD} disabled={loadingICD || isConfirmed}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-600 hover:border-amber-400 hover:text-amber-700 hover:bg-amber-50 transition-colors disabled:opacity-40">
            {loadingICD ? <Loader2 size={12} className="animate-spin" /> : <Lightbulb size={12} />}
            Suggest ICD Codes
          </button>
        </div>

        {/* ICD suggestions panel */}
        {icdList.length > 0 && (
          <div className="mb-5 p-4 bg-amber-50 border border-amber-200 rounded-xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Lightbulb size={15} className="text-amber-600" />
                <span className="font-semibold text-sm text-amber-900">AI ICD-10 Suggestions</span>
                <span className="text-xs bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded-full">Review required</span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto mb-3">
              {icdList.map((s) => (
                <label key={s.icdCode}
                  className="flex items-start gap-2.5 p-2.5 bg-white border border-amber-200 rounded-lg cursor-pointer hover:bg-amber-50 transition-colors">
                  <input type="checkbox" className="mt-0.5 accent-amber-600 flex-shrink-0"
                    checked={pickedICDs.some((x) => x.icdCode === s.icdCode)}
                    onChange={(e) => {
                      if (e.target.checked) setPickedICDs((p) => [...p, s]);
                      else setPickedICDs((p) => p.filter((x) => x.icdCode !== s.icdCode));
                    }} />
                  <div>
                    <span className="font-mono text-xs font-bold bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">{s.icdCode}</span>
                    <p className="text-xs text-gray-800 mt-0.5">{s.description}</p>
                    {s.confidence != null && (
                      <p className="text-xs text-gray-400">{(s.confidence * 100).toFixed(0)}% confidence</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={saveICDs}
                className="btn-primary text-xs flex items-center gap-1.5">
                <CheckCircle2 size={12} />
                Save {pickedICDs.length > 0 ? `${pickedICDs.length} Selected` : 'Selected'}
              </button>
              <button onClick={() => { setIcdList([]); setPickedICDs([]); }}
                className="btn-secondary text-xs">Dismiss</button>
            </div>
          </div>
        )}

        {/* Confirmed diagnoses */}
        {note?.diagnosisCodes?.length > 0 && (
          <div className="mb-5 p-3 bg-gray-50 rounded-xl border border-gray-200">
            <h3 className="text-xs font-bold uppercase tracking-widest text-gray-500 mb-2 flex items-center gap-1.5">
              <Hash size={12} /> Confirmed Diagnoses
            </h3>
            <div className="flex flex-wrap gap-2">
              {note.diagnosisCodes.map((d) => (
                <div key={d.id} className="flex items-center gap-1.5 text-xs bg-white border border-gray-200 rounded-lg px-2 py-1.5">
                  <span className="font-mono font-bold text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded">{d.icdCode}</span>
                  <span className="text-gray-700">{d.description}</span>
                  {d.isPrimary && <span className="text-primary-600 font-semibold">•Primary</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SOAP fields */}
        <div className="space-y-4">
          {SOAP_CONFIG.map(({ key, label, color, border, placeholder }) => (
            <div key={key}>
              <label className={`text-xs font-bold uppercase tracking-widest ${color} block mb-1.5`}>{label}</label>
              <textarea
                rows={4}
                className={`w-full px-3 py-2.5 border border-gray-200 border-l-4 ${border} rounded-xl font-mono text-sm resize-y
                  focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400
                  disabled:bg-gray-50 disabled:text-gray-500 transition-colors`}
                value={soap[key]}
                onChange={(e) => setSoap((p) => ({ ...p, [key]: e.target.value }))}
                placeholder={placeholder}
                disabled={isConfirmed}
              />
            </div>
          ))}
        </div>

        {/* Doctor's additional notes */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-gray-600 mb-1.5">
            <NotebookPen size={13} /> Doctor's Additional Notes
          </label>
          <textarea
            rows={3}
            className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm resize-y
              focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-gray-50 transition-colors"
            value={doctorNotes}
            onChange={(e) => setDoctorNotes(e.target.value)}
            placeholder="Anything not in SOAP — patient concerns, family history, risk factors, clinical intuition, follow-up reminders…"
            disabled={isConfirmed}
          />
          <p className="text-xs text-gray-400 mt-1">
            Used for ICD suggestions, appointment summaries, and patient-level analytics.
          </p>
        </div>

        {/* Save button */}
        {!isConfirmed && (
          <div className="flex items-center gap-4 mt-5 pt-4 border-t border-gray-100">
            <button onClick={handleSave} disabled={saving}
              className="btn-primary flex items-center gap-2">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save Note
            </button>
            <p className="text-xs text-gray-400">Saved at patient + consultation level</p>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════
          PRESCRIPTIONS (doctors only)
      ══════════════════════════════════════════════════════════ */}
      {isDoctor && (
        <div className="card border border-gray-200">
          <button onClick={() => setShowRx(!showRx)}
            className="w-full flex items-center justify-between text-sm font-semibold text-gray-800">
            <span className="flex items-center gap-2">
              <Pill size={15} className="text-primary-600" />
              Prescriptions ({data.prescriptions?.length || 0})
            </span>
            {showRx ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showRx && (
            <div className="mt-4 space-y-3">
              {/* Existing */}
              {data.prescriptions?.map((rx) => (
                <div key={rx.id} className="text-xs bg-gray-50 border border-gray-200 rounded-xl p-3">
                  <p className="font-semibold text-gray-800">{rx.medicationName} — {rx.dosage}</p>
                  <p className="text-gray-500 mt-0.5">{rx.frequency} × {rx.duration}</p>
                  {rx.instructions && <p className="text-gray-400 mt-0.5 italic">{rx.instructions}</p>}
                </div>
              ))}

              {/* Add new */}
              {!isConfirmed && (
                <div className="pt-3 border-t border-gray-100 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500">Add Prescription</p>
                  {[
                    { k: 'medicationName', l: 'Medication *',  p: 'e.g. Metformin'       },
                    { k: 'dosage',         l: 'Dosage *',      p: 'e.g. 500mg'            },
                    { k: 'frequency',      l: 'Frequency *',   p: 'e.g. Twice daily'      },
                    { k: 'duration',       l: 'Duration *',    p: 'e.g. 30 days'          },
                    { k: 'instructions',   l: 'Instructions',  p: 'e.g. Take with food'   },
                  ].map(({ k, l, p }) => (
                    <div key={k}>
                      <label className="text-xs text-gray-500">{l}</label>
                      <input className="form-input text-sm py-1.5 mt-0.5" placeholder={p}
                        value={rxForm[k]}
                        onChange={(e) => setRxForm((prev) => ({ ...prev, [k]: e.target.value }))} />
                    </div>
                  ))}
                  <button disabled={rxMutation.isPending}
                    onClick={() => {
                      if (!rxForm.medicationName || !rxForm.dosage || !rxForm.frequency || !rxForm.duration) {
                        flash('error', 'Fill all required prescription fields (*)'); return;
                      }
                      rxMutation.mutate(rxForm);
                    }}
                    className="btn-primary text-xs w-full flex items-center justify-center gap-2 mt-1">
                    {rxMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <PlusIcon size={12} />}
                    Add Prescription
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          NOTE VERSION HISTORY
      ══════════════════════════════════════════════════════════ */}
      {note?.versions?.length > 0 && (
        <div className="card border border-gray-200">
          <button onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between text-sm font-semibold text-gray-800">
            <span className="flex items-center gap-2">
              <FileText size={15} className="text-gray-500" />
              Note History ({note.versions.length} versions)
            </span>
            {showHistory ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {showHistory && (
            <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
              {note.versions.map((v) => (
                <div key={v.id} className="text-xs border border-gray-100 rounded-lg p-2.5 text-gray-600 bg-gray-50">
                  <p className="font-semibold">Version {v.version}</p>
                  <p className="text-gray-400">{new Date(v.createdAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
