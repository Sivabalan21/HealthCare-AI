import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { labAPI, patientAPI } from '../../api';
import {
  Upload, ChevronLeft, ChevronRight, AlertTriangle, CheckCircle2,
  Loader2, RefreshCw, Eye, Filter, FileText, Plus, Clock,
  AlertCircle, FlaskConical, Search, ChevronDown, ChevronUp,
  Edit3, Trash2, Check, X, User
} from 'lucide-react';

// ─── Status helpers ────────────────────────────────────────────────────────────
const STATUS_CONFIG = {
  PENDING_REVIEW: { label: 'Pending Review', cls: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  REVIEWED:       { label: 'Reviewed',       cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  CONFIRMED:      { label: 'Confirmed',      cls: 'bg-green-100 text-green-800 border-green-200' },
  REJECTED:       { label: 'Rejected',       cls: 'bg-red-100 text-red-800 border-red-200' },
};

const EXTRACT_CONFIG = {
  PENDING:    { label: 'Queued',      cls: 'text-gray-500',  icon: <Clock size={12} /> },
  PROCESSING: { label: 'Extracting…', cls: 'text-blue-600',  icon: <Loader2 size={12} className="animate-spin" /> },
  DONE:       { label: 'Extracted',   cls: 'text-green-600', icon: <CheckCircle2 size={12} /> },
  FAILED:     { label: 'Failed',      cls: 'text-red-600',   icon: <AlertCircle size={12} /> },
};

const SEV_CONFIG = {
  CRITICAL: { cls: 'bg-red-100 text-red-800 border border-red-300 font-bold',    dot: 'bg-red-500' },
  ABNORMAL: { cls: 'bg-yellow-100 text-yellow-800 border border-yellow-300',     dot: 'bg-yellow-500' },
  NORMAL:   { cls: 'bg-green-50  text-green-700  border border-green-200',       dot: 'bg-green-400' },
};

const FLAG_MAP = { HH: '⬆⬆ Critically High', H: '⬆ High', L: '⬇ Low', LL: '⬇⬇ Critically Low' };

function SeverityBadge({ severity, flag }) {
  const cfg = SEV_CONFIG[severity] || SEV_CONFIG.NORMAL;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${cfg.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {flag ? FLAG_MAP[flag] || severity : severity}
    </span>
  );
}

// ─── Result Item row (inside expanded report) ──────────────────────────────────
function ResultItemRow({ item, reportId, onRefresh }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [editVal, setEditVal] = useState({ severity: item.severity, reviewNote: item.reviewNote || '' });

  const reviewMutation = useMutation({
    mutationFn: (data) => labAPI.reviewItem(reportId, item.id, data),
    onSuccess: () => { onRefresh(); setEditing(false); },
  });

  const deleteMutation = useMutation({
    mutationFn: () => labAPI.deleteItem(reportId, item.id),
    onSuccess: onRefresh,
  });

  return (
    <tr className={`text-sm ${item.severity === 'CRITICAL' ? 'bg-red-50' : item.severity === 'ABNORMAL' ? 'bg-yellow-50/40' : ''}`}>
      <td className="px-4 py-2 font-medium text-gray-800 whitespace-nowrap">
        {item.testName}
        {item.loincCode && <span className="ml-1.5 text-xs text-gray-400 font-normal">{item.loincCode}</span>}
      </td>
      <td className="px-4 py-2 font-mono text-sm">
        <span className={`font-semibold ${item.severity === 'CRITICAL' ? 'text-red-700' : item.severity === 'ABNORMAL' ? 'text-yellow-700' : 'text-gray-800'}`}>
          {item.valueText}
        </span>
        {item.unit && <span className="text-gray-400 ml-1 text-xs">{item.unit}</span>}
      </td>
      <td className="px-4 py-2 text-xs text-gray-500">
        {item.normalRange || (item.normalMin != null && item.normalMax != null ? `${item.normalMin}–${item.normalMax}` : '—')}
      </td>
      <td className="px-4 py-2">
        <SeverityBadge severity={item.severity} flag={item.abnormalFlag} />
      </td>
      <td className="px-4 py-2">
        {item.isReviewed
          ? <span className="flex items-center gap-1 text-xs text-green-600"><CheckCircle2 size={12} /> Reviewed</span>
          : <span className="text-xs text-gray-400">Pending</span>}
        {item.aiConfidence && (
          <span className="text-xs text-gray-400 block">{(item.aiConfidence * 100).toFixed(0)}% AI</span>
        )}
      </td>
      <td className="px-4 py-2">
        {editing ? (
          <div className="flex items-center gap-2">
            <select value={editVal.severity}
              onChange={(e) => setEditVal((p) => ({ ...p, severity: e.target.value }))}
              className="text-xs border border-gray-200 rounded px-1.5 py-1">
              {['NORMAL', 'ABNORMAL', 'CRITICAL'].map((s) => <option key={s}>{s}</option>)}
            </select>
            <input value={editVal.reviewNote}
              onChange={(e) => setEditVal((p) => ({ ...p, reviewNote: e.target.value }))}
              placeholder="Note…" className="text-xs border border-gray-200 rounded px-1.5 py-1 w-28" />
            <button onClick={() => reviewMutation.mutate(editVal)} disabled={reviewMutation.isPending}
              className="text-green-600 hover:text-green-700">
              {reviewMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            </button>
            <button onClick={() => setEditing(false)} className="text-gray-400 hover:text-gray-600"><X size={13} /></button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button onClick={() => setEditing(true)} className="text-gray-400 hover:text-primary-600 transition-colors" title="Review"><Edit3 size={13} /></button>
            <button onClick={() => { if (window.confirm('Remove this result?')) deleteMutation.mutate(); }}
              disabled={deleteMutation.isPending} className="text-gray-400 hover:text-red-600 transition-colors" title="Delete">
              {deleteMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

// ─── Report card (collapsed/expanded) ─────────────────────────────────────────
function ReportCard({ report, onRefresh }) {
  const [expanded, setExpanded] = useState(false);
  const [showAddItem, setShowAddItem] = useState(false);
  const qc = useQueryClient();

  const extractStatus = EXTRACT_CONFIG[report.extractionStatus] || EXTRACT_CONFIG.PENDING;
  const reportStatus  = STATUS_CONFIG[report.status] || STATUS_CONFIG.PENDING_REVIEW;

  const retryMutation = useMutation({
    mutationFn: () => labAPI.retryExtraction(report.id),
    onSuccess: () => { setTimeout(onRefresh, 1000); },
  });
  const confirmMutation = useMutation({
    mutationFn: () => labAPI.confirmReport(report.id),
    onSuccess: onRefresh,
  });

  const criticalItems = (report.resultItems || []).filter((i) => i.severity === 'CRITICAL');
  const abnormalItems = (report.resultItems || []).filter((i) => i.severity === 'ABNORMAL');

  // Auto-poll while extracting
  const intervalRef = useRef(null);
  useEffect(() => {
    if (['PENDING', 'PROCESSING'].includes(report.extractionStatus)) {
      intervalRef.current = setInterval(onRefresh, 4000);
    }
    return () => clearInterval(intervalRef.current);
  }, [report.extractionStatus]);

  return (
    <div className={`bg-white rounded-xl border shadow-sm overflow-hidden transition-all
      ${criticalItems.length > 0 ? 'border-red-200' : 'border-gray-200'}`}>
      {/* Header */}
      <div className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-gray-50 transition-colors"
           onClick={() => setExpanded(!expanded)}>
        <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center flex-shrink-0">
          <FileText size={16} className="text-blue-600" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-sm text-gray-900 truncate">{report.fileName}</p>
            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${reportStatus.cls}`}>
              {reportStatus.label}
            </span>
            <span className={`flex items-center gap-1 text-xs ${extractStatus.cls}`}>
              {extractStatus.icon} {extractStatus.label}
            </span>
          </div>
          <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400 flex-wrap">
            {report.patientName && (
              <span className="flex items-center gap-1 text-primary-600 font-medium">
                <User size={11} /> {report.patientName}
                {report.patientMrn && <span className="text-gray-400 font-normal">· MRN: {report.patientMrn}</span>}
              </span>
            )}
            <span>{new Date(report.reportDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            {report._count?.resultItems > 0 && (
              <span className="flex items-center gap-1">
                <FlaskConical size={11} /> {report._count.resultItems} tests
                {criticalItems.length > 0 && <span className="text-red-600 font-semibold ml-1">• {criticalItems.length} CRITICAL</span>}
                {abnormalItems.length > 0 && <span className="text-yellow-600 ml-1">• {abnormalItems.length} abnormal</span>}
              </span>
            )}
            {report.extractionModel && <span className="text-gray-300">{report.extractionModel}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {report.extractionStatus === 'FAILED' && (
            <button onClick={(e) => { e.stopPropagation(); retryMutation.mutate(); }}
              disabled={retryMutation.isPending}
              className="text-xs text-primary-600 hover:text-primary-700 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-primary-50 transition-colors">
              {retryMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
              Retry
            </button>
          )}
          {report.status === 'PENDING_REVIEW' && report.extractionStatus === 'DONE' && (
            <button onClick={(e) => { e.stopPropagation(); confirmMutation.mutate(); }}
              disabled={confirmMutation.isPending}
              className="text-xs bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors">
              {confirmMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
              Confirm
            </button>
          )}
          {expanded ? <ChevronUp size={15} className="text-gray-400" /> : <ChevronDown size={15} className="text-gray-400" />}
        </div>
      </div>

      {/* Extraction error */}
      {report.extractionStatus === 'FAILED' && report.extractionError && (
        <div className="px-4 py-2 bg-red-50 border-t border-red-100 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle size={13} className="flex-shrink-0 mt-0.5" /> {report.extractionError}
        </div>
      )}

      {/* Expanded: result items table */}
      {expanded && (
        <div className="border-t border-gray-100">
          {report.extractionStatus === 'PROCESSING' && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-blue-600">
              <Loader2 size={16} className="animate-spin" />
              AI is extracting lab values from report…
            </div>
          )}

          {report.extractionStatus === 'DONE' && report.resultItems?.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-gray-400">
              <FlaskConical size={16} /> No structured results extracted. Add items manually.
            </div>
          )}

          {report.resultItems && report.resultItems.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    <th className="px-4 py-2 text-left">Test</th>
                    <th className="px-4 py-2 text-left">Value</th>
                    <th className="px-4 py-2 text-left">Normal Range</th>
                    <th className="px-4 py-2 text-left">Severity</th>
                    <th className="px-4 py-2 text-left">Review</th>
                    <th className="px-4 py-2 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {report.resultItems.map((item) => (
                    <ResultItemRow key={item.id} item={item} reportId={report.id} onRefresh={onRefresh} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Add item manually */}
          <div className="px-4 py-3 border-t border-gray-100">
            {!showAddItem ? (
              <button onClick={() => setShowAddItem(true)}
                className="text-xs text-primary-600 hover:text-primary-700 flex items-center gap-1.5 hover:bg-primary-50 px-2 py-1.5 rounded-lg transition-colors">
                <Plus size={13} /> Add result manually
              </button>
            ) : (
              <AddItemForm reportId={report.id} onDone={() => { setShowAddItem(false); onRefresh(); }} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AddItemForm({ reportId, onDone }) {
  const [form, setForm] = useState({ testName: '', valueText: '', unit: '', normalRange: '', normalMin: '', normalMax: '' });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!form.testName || !form.valueText) { setErr('Test name and value required.'); return; }
    setLoading(true); setErr('');
    try {
      await labAPI.addItem(reportId, {
        ...form,
        normalMin: form.normalMin ? parseFloat(form.normalMin) : undefined,
        normalMax: form.normalMax ? parseFloat(form.normalMax) : undefined,
      });
      onDone();
    } catch (e) { setErr(e.response?.data?.error || 'Failed to add item.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="bg-gray-50 rounded-xl p-3 space-y-2 border border-gray-200">
      <p className="text-xs font-semibold text-gray-700">Add Result Manually</p>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {[
          ['testName',  'Test Name *',     'text', 'Hemoglobin'],
          ['valueText', 'Value *',         'text', '13.5'],
          ['unit',      'Unit',            'text', 'g/dL'],
          ['normalMin', 'Normal Min',      'number', '12.0'],
          ['normalMax', 'Normal Max',      'number', '17.5'],
          ['normalRange','Range Display',  'text', '12.0–17.5'],
        ].map(([k, l, t, p]) => (
          <div key={k}>
            <label className="text-xs text-gray-500">{l}</label>
            <input type={t} placeholder={p} className="form-input text-xs py-1.5 mt-0.5"
              value={form[k]} onChange={(e) => setForm((prev) => ({ ...prev, [k]: e.target.value }))} />
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={submit} disabled={loading}
          className="btn-primary text-xs flex items-center gap-1.5">
          {loading ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Add
        </button>
        <button onClick={onDone} className="btn-secondary text-xs">Cancel</button>
      </div>
    </div>
  );
}

// ─── MAIN PAGE ─────────────────────────────────────────────────────────────────
export default function LabResultsPage() {
  const navigate   = useNavigate();
  const qc         = useQueryClient();
  const [page, setPage]                     = useState(1);
  const [filterStatus, setFilterStatus]     = useState('');
  const [filterExtract, setFilterExtract]   = useState('');
  const [patientSearch, setPatientSearch]   = useState('');
  const [selectedPatient, setSelectedPatient] = useState(null);

  // Patient typeahead
  const { data: patientResults } = useQuery({
    queryKey: ['lab-patient-search', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 6 }),
    enabled: patientSearch.length > 1 && !selectedPatient,
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['lab-reports', page, filterStatus, filterExtract, selectedPatient?.id],
    queryFn: () => labAPI.listReports({
      page, limit: 10,
      status:           filterStatus  || undefined,
      extractionStatus: filterExtract || undefined,
      patientId:        selectedPatient?.id || undefined,
    }),
    refetchInterval: 8000,
  });

  const reports    = data?.data || [];
  const pagination = data?.pagination;

  const totalCritical = reports.reduce((acc, r) =>
    acc + (r.resultItems || []).filter((i) => i.severity === 'CRITICAL').length, 0);

  return (
    <div className="space-y-5">
      {/* ── Header ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Lab Results</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {selectedPatient ? `Showing results for ${selectedPatient.firstName} ${selectedPatient.lastName}` : 'All patients — filter by patient below'}
          </p>
        </div>
        <button onClick={() => navigate('/lab/upload')}
          className="btn-primary flex items-center gap-2">
          <Upload size={15} /> Upload Lab Report
        </button>
      </div>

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

      {/* Critical alert banner */}
      {totalCritical > 0 && (
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800">
          <AlertTriangle size={16} className="flex-shrink-0 text-red-600" />
          <span className="font-semibold">{totalCritical} critical lab value{totalCritical > 1 ? 's' : ''} require immediate physician review.</span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
          className="form-input w-auto text-sm py-1.5">
          <option value="">All Statuses</option>
          <option value="PENDING_REVIEW">Pending Review</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select value={filterExtract} onChange={(e) => { setFilterExtract(e.target.value); setPage(1); }}
          className="form-input w-auto text-sm py-1.5">
          <option value="">All Extraction States</option>
          <option value="DONE">Extracted</option>
          <option value="PROCESSING">Extracting</option>
          <option value="FAILED">Failed</option>
          <option value="PENDING">Queued</option>
        </select>
        <button onClick={() => refetch()} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* Reports list */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-gray-400 gap-2">
            <Loader2 size={20} className="animate-spin" /> Loading reports…
          </div>
        ) : reports.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
            <FlaskConical size={40} strokeWidth={1} />
            <p className="font-medium">No lab reports found</p>
            <p className="text-sm">Upload a PDF or image to get started</p>
            <button onClick={() => navigate('/lab/upload')} className="btn-primary text-sm mt-2 flex items-center gap-2">
              <Upload size={14} /> Upload First Report
            </button>
          </div>
        ) : reports.map((report) => (
          <ReportCard key={report.id} report={report} onRefresh={refetch} />
        ))}
      </div>

      {/* Pagination */}
      {pagination && pagination.pages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-sm text-gray-500">{pagination.total} reports</p>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2">
              <ChevronLeft size={15} />
            </button>
            <span className="px-3 py-2 text-sm text-gray-600">Page {page} of {pagination.pages}</span>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= pagination.pages} className="btn-secondary p-2">
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
