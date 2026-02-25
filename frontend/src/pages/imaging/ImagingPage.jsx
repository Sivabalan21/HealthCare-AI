import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { imagingAPI, patientAPI } from '../../api';
import {
  Plus, ChevronLeft, ChevronRight, Loader2, Activity,
  RefreshCw, FileText, Image, AlertTriangle, CheckCircle2,
  ChevronDown, ChevronUp, Scan, Clock, AlertCircle, User, Search, X
} from 'lucide-react';

const MODALITY_COLORS = {
  XRAY:       'bg-blue-100 text-blue-800',
  MRI:        'bg-purple-100 text-purple-800',
  CT:         'bg-orange-100 text-orange-800',
  PET:        'bg-pink-100 text-pink-800',
  MAMMOGRAM:  'bg-rose-100 text-rose-800',
  ULTRASOUND: 'bg-cyan-100 text-cyan-800',
  OTHER:      'bg-gray-100 text-gray-800',
};

const STATUS_CONFIG = {
  UPLOADED:       { label: 'Uploaded',       cls: 'text-gray-500',  icon: <Clock size={11} /> },
  REPORT_ATTACHED:{ label: 'Report Ready',   cls: 'text-blue-600',  icon: <FileText size={11} /> },
  AI_PROCESSING:  { label: 'AI Extracting…', cls: 'text-purple-600',icon: <Loader2 size={11} className="animate-spin" /> },
  AI_DONE:        { label: 'Extracted',      cls: 'text-amber-600', icon: <Activity size={11} /> },
  PENDING_REVIEW: { label: 'Needs Review',   cls: 'text-orange-600',icon: <AlertCircle size={11} /> },
  CONFIRMED:      { label: 'Confirmed',      cls: 'text-green-600', icon: <CheckCircle2 size={11} /> },
  REJECTED:       { label: 'Rejected',       cls: 'text-red-600',   icon: <AlertTriangle size={11} /> },
};

const RISK_CONFIG = {
  LOW:      { cls: 'text-green-700 bg-green-50 border-green-200',  label: 'Low Risk'      },
  MODERATE: { cls: 'text-yellow-700 bg-yellow-50 border-yellow-200',label: 'Moderate Risk' },
  HIGH:     { cls: 'text-red-700 bg-red-50 border-red-200',        label: 'High Risk'     },
  CRITICAL: { cls: 'text-red-900 bg-red-100 border-red-300',       label: 'CRITICAL'      },
};

function StudyCard({ study }) {
  const navigate = useNavigate();
  const qc       = useQueryClient();
  const [expanded, setExpanded] = useState(false);

  const extraction = study.extractions?.[0];
  const hasReport  = study.files?.some((f) => f.fileRole === 'RADIOLOGY_REPORT');
  const imageFiles = study.files?.filter((f) => f.fileRole === 'IMAGE') || [];
  const status     = STATUS_CONFIG[study.status] || STATUS_CONFIG.UPLOADED;
  const riskCfg    = extraction?.riskLevel ? RISK_CONFIG[extraction.riskLevel] : null;

  const retryMutation = useMutation({
    mutationFn: () => imagingAPI.retryExtraction(study.id),
    onSuccess: () => setTimeout(() => qc.invalidateQueries(['imaging-studies']), 1000),
  });

  const confirmMutation = useMutation({
    mutationFn: (data) => imagingAPI.confirmExtraction(extraction?.id, data),
    onSuccess: () => qc.invalidateQueries(['imaging-studies']),
  });

  const analyzeMutation = useMutation({
    mutationFn: () => imagingAPI.analyzeImage(study.id),
    onSuccess: () => qc.invalidateQueries(['imaging-studies']),
  });

  return (
    <div className={`bg-white rounded-xl border shadow-sm overflow-hidden
      ${extraction?.riskLevel === 'CRITICAL' || extraction?.riskLevel === 'HIGH' ? 'border-red-200' : 'border-gray-200'}`}>
      {/* Card header */}
      <div className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-gray-50 transition-colors"
           onClick={() => setExpanded(!expanded)}>
        <div className="w-10 h-10 bg-gray-100 rounded-xl flex items-center justify-center flex-shrink-0">
          <Scan size={18} className="text-gray-600" />
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${MODALITY_COLORS[study.modality] || MODALITY_COLORS.OTHER}`}>
              {study.modality}
            </span>
            {study.bodyRegion && <span className="text-xs text-gray-500">{study.bodyRegion}</span>}
            <span className={`flex items-center gap-1 text-xs ${status.cls}`}>
              {status.icon} {status.label}
            </span>
            {riskCfg && (
              <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${riskCfg.cls}`}>
                {riskCfg.label}
              </span>
            )}
            {study.priority === 'STAT' && (
              <span className="text-xs bg-red-600 text-white px-2 py-0.5 rounded-full font-bold">STAT</span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-400">
            {study.patientName && (
              <span className="flex items-center gap-1 text-primary-600 font-medium">
                <User size={11} /> {study.patientName}
                {study.patientMrn && <span className="text-gray-400 font-normal">· MRN: {study.patientMrn}</span>}
              </span>
            )}
            <span>{study.studyDate ? new Date(study.studyDate).toLocaleDateString('en-GB') : new Date(study.createdAt).toLocaleDateString('en-GB')}</span>
            <span>{imageFiles.length} image{imageFiles.length !== 1 ? 's' : ''}{hasReport ? ' + report' : ''}</span>
            {extraction?.confidenceScore && <span>{(extraction.confidenceScore * 100).toFixed(0)}% AI confidence</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {study.status === 'AI_DONE' && extraction && !extraction.isConfirmed && (
            <button onClick={(e) => { e.stopPropagation(); confirmMutation.mutate({}); }}
              disabled={confirmMutation.isPending}
              className="text-xs bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors">
              {confirmMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
              Confirm
            </button>
          )}
          {imageFiles.length > 0 && !extraction && (
            <button onClick={(e) => { e.stopPropagation(); analyzeMutation.mutate(); }}
              disabled={analyzeMutation.isPending}
              className="text-xs text-purple-600 hover:bg-purple-50 border border-purple-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors">
              {analyzeMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <Activity size={12} />}
              Analyze Image
            </button>
          )}
          {expanded ? <ChevronUp size={15} className="text-gray-400" /> : <ChevronDown size={15} className="text-gray-400" />}
        </div>
      </div>

      {/* Expanded extraction results */}
      {expanded && (
        <div className="border-t border-gray-100 px-4 py-4 space-y-4">
          {study.clinicalIndication && (
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Clinical Indication</p>
              <p className="text-sm text-gray-700">{study.clinicalIndication}</p>
            </div>
          )}

          {study.status === 'AI_PROCESSING' && (
            <div className="flex items-center gap-2 py-4 justify-center text-purple-600 text-sm">
              <Loader2 size={16} className="animate-spin" /> Extracting from radiology report…
            </div>
          )}

          {extraction && extraction.extractionStatus === 'DONE' && (
            <div className="space-y-4">
              {/* Impression */}
              {extraction.impression && (
                <div className={`rounded-xl p-4 border ${riskCfg?.cls || 'bg-gray-50 border-gray-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-widest mb-2 opacity-70">Impression</p>
                  <p className="text-sm leading-relaxed">{extraction.impression}</p>
                </div>
              )}

              {/* Critical findings alert */}
              {extraction.criticalFindings && (
                <div className="bg-red-50 border border-red-300 rounded-xl p-4">
                  <p className="text-xs font-bold uppercase tracking-widest text-red-700 mb-1">⚠ Critical Findings</p>
                  <p className="text-sm text-red-800">{extraction.criticalFindings}</p>
                </div>
              )}

              {/* Findings */}
              {extraction.findings && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 mb-1.5">Findings</p>
                  <p className="text-sm text-gray-700 leading-relaxed bg-gray-50 rounded-xl p-3 border border-gray-100">{extraction.findings}</p>
                </div>
              )}

              {/* Measurements */}
              {extraction.measurements && Array.isArray(extraction.measurements) && extraction.measurements.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 mb-2">Measurements</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {extraction.measurements.map((m, i) => (
                      <div key={i} className={`text-xs px-3 py-2 rounded-lg border
                        ${m.significance === 'critical' ? 'bg-red-50 border-red-200 text-red-800' :
                          m.significance === 'abnormal' ? 'bg-yellow-50 border-yellow-200 text-yellow-800' :
                          'bg-white border-gray-200 text-gray-700'}`}>
                        <span className="font-semibold">{m.structure}</span>: {m.measurement}
                        {m.location && <span className="text-xs opacity-70 ml-1">({m.location})</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Follow-up */}
              {extraction.followUp && (
                <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-blue-600 mb-1">Recommended Follow-up</p>
                  <p className="text-sm text-blue-800">{extraction.followUp}</p>
                </div>
              )}

              {/* Technique & model */}
              <div className="flex items-center gap-4 pt-1 text-xs text-gray-400 flex-wrap">
                {extraction.technique && <span>Technique: {extraction.technique}</span>}
                {extraction.modelUsed && <span>Model: {extraction.modelUsed}</span>}
                {extraction.processingMs && <span>{extraction.processingMs}ms</span>}
              </div>

              {/* Confirm form */}
              {!extraction.isConfirmed && (
                <ConfirmForm extractionId={extraction.id} onConfirm={() => qc.invalidateQueries(['imaging-studies'])} />
              )}
              {extraction.isConfirmed && (
                <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                  <CheckCircle2 size={13} /> Confirmed by radiologist/doctor
                  {extraction.confirmedAt && ` • ${new Date(extraction.confirmedAt).toLocaleDateString()}`}
                  {extraction.radiologistNotes && <span className="italic ml-1">"{extraction.radiologistNotes}"</span>}
                </div>
              )}
            </div>
          )}

          {extraction?.extractionStatus === 'FAILED' && (
            <div className="space-y-2">
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                <p className="font-semibold">Extraction failed</p>
                <p className="mt-0.5">{extraction.extractionError}</p>
              </div>
              <button onClick={() => retryMutation.mutate()} disabled={retryMutation.isPending}
                className="btn-secondary text-xs flex items-center gap-1.5">
                {retryMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                Retry Extraction
              </button>
            </div>
          )}

          {/* Attach report if not attached yet */}
          {!hasReport && study.status === 'UPLOADED' && (
            <AttachReportForm studyId={study.id} />
          )}
        </div>
      )}
    </div>
  );
}

function ConfirmForm({ extractionId, onConfirm }) {
  const [notes, setNotes]   = useState('');
  const [risk, setRisk]     = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr]       = useState('');

  const handleConfirm = async () => {
    setLoading(true); setErr('');
    try {
      await imagingAPI.confirmExtraction(extractionId, {
        radiologistNotes: notes || undefined,
        overriddenRiskLevel: risk || undefined,
      });
      onConfirm();
    } catch (e) { setErr(e.response?.data?.error || 'Confirm failed.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="border border-gray-200 rounded-xl p-3 space-y-2 bg-gray-50">
      <p className="text-xs font-semibold text-gray-700">Radiologist / Doctor Review</p>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-gray-500">Override Risk Level (optional)</label>
          <select value={risk} onChange={(e) => setRisk(e.target.value)}
            className="form-input text-xs py-1.5 mt-0.5">
            <option value="">Keep AI assessment</option>
            <option value="LOW">LOW</option>
            <option value="MODERATE">MODERATE</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-gray-500">Notes (optional)</label>
          <input className="form-input text-xs py-1.5 mt-0.5" placeholder="Clinical notes…"
            value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <button onClick={handleConfirm} disabled={loading}
        className="btn-primary text-xs flex items-center gap-1.5">
        {loading ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
        Confirm & Close
      </button>
    </div>
  );
}

function AttachReportForm({ studyId }) {
  const qc = useQueryClient();
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  const handleAttach = async () => {
    if (!file) return;
    setLoading(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('report', file);
      await imagingAPI.attachReport(studyId, fd);
      setDone(true);
      setTimeout(() => qc.invalidateQueries(['imaging-studies']), 1000);
    } catch (e) { setErr(e.response?.data?.error || 'Attach failed.'); }
    finally { setLoading(false); }
  };

  if (done) return <p className="text-xs text-green-600 flex items-center gap-1"><CheckCircle2 size={12} /> Report attached. Extraction started.</p>;

  return (
    <div className="border border-dashed border-blue-200 rounded-xl p-3 space-y-2 bg-blue-50/50">
      <p className="text-xs font-semibold text-blue-700 flex items-center gap-1.5"><FileText size={12} /> Attach Radiology Report PDF</p>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex items-center gap-2">
        <input type="file" accept="application/pdf,image/*" className="text-xs" onChange={(e) => setFile(e.target.files[0])} />
        {file && (
          <button onClick={handleAttach} disabled={loading} className="btn-primary text-xs flex items-center gap-1 py-1.5">
            {loading ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />} Attach
          </button>
        )}
      </div>
    </div>
  );
}

export default function ImagingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [page, setPage]                       = useState(1);
  const [filterModality, setFilterModality]   = useState('');
  const [filterStatus, setFilterStatus]       = useState('');
  const [patientSearch, setPatientSearch]     = useState('');
  const [selectedPatient, setSelectedPatient] = useState(null);

  // Patient typeahead
  const { data: patientResults } = useQuery({
    queryKey: ['imaging-patient-search', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 6 }),
    enabled: patientSearch.length > 1 && !selectedPatient,
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['imaging-studies', page, filterModality, filterStatus, selectedPatient?.id],
    queryFn: () => imagingAPI.listStudies({
      page, limit: 10,
      modality:  filterModality || undefined,
      status:    filterStatus   || undefined,
      patientId: selectedPatient?.id || undefined,
    }),
    refetchInterval: 8000,
  });

  const studies    = data?.data || [];
  const pagination = data?.pagination;
  const highRisk   = studies.filter((s) => s.extractions?.[0]?.riskLevel === 'HIGH' || s.extractions?.[0]?.riskLevel === 'CRITICAL');

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Medical Imaging</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {selectedPatient ? `Showing studies for ${selectedPatient.firstName} ${selectedPatient.lastName}` : 'All patients — filter by patient below'}
          </p>
        </div>
        <button onClick={() => navigate('/imaging/upload')} className="btn-primary flex items-center gap-2">
          <Plus size={15} /> New Study
        </button>
      </div>

      {highRisk.length > 0 && (
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800">
          <AlertTriangle size={16} className="flex-shrink-0 text-red-600" />
          <span className="font-semibold">{highRisk.length} high-risk finding{highRisk.length > 1 ? 's' : ''} awaiting radiologist confirmation.</span>
        </div>
      )}

      {/* ── Patient filter ── */}
      <div className="card py-3 px-4">
        <p className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-1"><User size={12} /> Filter by Patient</p>
        {selectedPatient ? (
          <div className="flex items-center justify-between bg-primary-50 border border-primary-200 rounded-xl px-3 py-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-primary-100 rounded-full flex items-center justify-center"><User size={13} className="text-primary-600" /></div>
              <div>
                <p className="text-sm font-semibold text-gray-900">{selectedPatient.firstName} {selectedPatient.lastName}</p>
                <p className="text-xs text-gray-400 font-mono">MRN: {selectedPatient.mrn}</p>
              </div>
            </div>
            <button onClick={() => { setSelectedPatient(null); setPatientSearch(''); setPage(1); }}
              className="text-gray-400 hover:text-gray-600"><X size={15} /></button>
          </div>
        ) : (
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input type="text" placeholder="Search patient by name or MRN…"
              className="form-input pl-8 text-sm py-1.5" value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)} />
            {patientResults?.data?.length > 0 && (
              <div className="absolute z-10 top-full mt-1 w-full border border-gray-200 bg-white rounded-xl shadow-lg divide-y overflow-hidden">
                {patientResults.data.map((p) => (
                  <button key={p.id} type="button"
                    onClick={() => { setSelectedPatient(p); setPatientSearch(''); setPage(1); }}
                    className="w-full text-left px-3 py-2 hover:bg-primary-50 flex items-center gap-2 text-sm">
                    <User size={13} className="text-gray-400" />
                    <span className="font-medium">{p.firstName} {p.lastName}</span>
                    <span className="text-xs text-gray-400 font-mono ml-auto">MRN: {p.mrn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <select value={filterModality} onChange={(e) => { setFilterModality(e.target.value); setPage(1); }}
          className="form-input w-auto text-sm py-1.5">
          <option value="">All Modalities</option>
          {['XRAY','MRI','CT','PET','MAMMOGRAM','ULTRASOUND'].map((m) => <option key={m}>{m}</option>)}
        </select>
        <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
          className="form-input w-auto text-sm py-1.5">
          <option value="">All Statuses</option>
          {Object.entries(STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <button onClick={() => refetch()} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div className="space-y-3">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-gray-400 gap-2">
            <Loader2 size={20} className="animate-spin" /> Loading studies…
          </div>
        ) : studies.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
            <Scan size={40} strokeWidth={1} />
            <p className="font-medium">No imaging studies found</p>
            <button onClick={() => navigate('/imaging/upload')} className="btn-primary text-sm mt-2 flex items-center gap-2">
              <Plus size={14} /> Create First Study
            </button>
          </div>
        ) : studies.map((s) => <StudyCard key={s.id} study={s} />)}
      </div>

      {pagination && pagination.pages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-sm text-gray-500">{pagination.total} studies</p>
          <div className="flex gap-2 items-center">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2"><ChevronLeft size={15} /></button>
            <span className="text-sm text-gray-500">Page {page} of {pagination.pages}</span>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= pagination.pages} className="btn-secondary p-2"><ChevronRight size={15} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
