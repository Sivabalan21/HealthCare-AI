import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { labAPI, patientAPI } from '../../api';
import {
  ArrowLeft, Upload, FileText, CheckCircle2, AlertCircle,
  Loader2, Search, X, FlaskConical, Info
} from 'lucide-react';

export default function LabUploadPage() {
  const navigate = useNavigate();

  // Patient search
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(null);

  // File state
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  // Form state
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // Submission state
  const [uploading, setUploading] = useState(false);
  const [result, setResult]       = useState(null);
  const [error, setError]         = useState('');

  // Patient search query
  const { data: patients, isLoading: searchingPatients } = useQuery({
    queryKey: ['patient-search', patientSearch],
    queryFn:  () => patientAPI.list({ search: patientSearch, limit: 8 }),
    enabled:  patientSearch.length >= 2,
  });

  const handleDrop = useCallback((e) => {
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) setFile(f);
  }, []);

  const handleSubmit = async () => {
    if (!selectedPatient) { setError('Please select a patient.'); return; }
    if (!file) { setError('Please upload a lab report file.'); return; }
    setUploading(true); setError(''); setResult(null);
    try {
      const fd = new FormData();
      fd.append('report',    file);
      fd.append('patientId', selectedPatient.id);
      fd.append('reportDate', new Date(reportDate).toISOString());
      if (notes) fd.append('notes', notes);
      const res = await labAPI.uploadReport(fd);
      setResult(res);
    } catch (e) {
      setError(e.response?.data?.error || 'Upload failed.');
    } finally { setUploading(false); }
  };

  if (result) {
    return (
      <div className="max-w-lg space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/lab')} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
          <h1 className="text-xl font-bold text-gray-900">Lab Report Uploaded</h1>
        </div>
        <div className="card border border-green-200 bg-green-50 space-y-3">
          <div className="flex items-center gap-2 text-green-800 font-semibold">
            <CheckCircle2 size={18} /> Report Uploaded Successfully
          </div>
          <p className="text-sm text-green-700">
            AI extraction has started. The system will automatically extract structured lab values from the report.
            Results will appear in the Lab Results page within 30–60 seconds.
          </p>
          <div className="text-xs text-green-600 font-mono bg-green-100 rounded-lg px-3 py-2">
            Report ID: {result.reportId}
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={() => navigate('/lab')} className="btn-primary text-sm flex items-center gap-2">
              <FlaskConical size={14} /> View Lab Results
            </button>
            <button onClick={() => { setFile(null); setSelectedPatient(null); setResult(null); setNotes(''); }}
              className="btn-secondary text-sm">
              Upload Another
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/lab')} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Upload Lab Report</h1>
          <p className="text-sm text-gray-500 mt-0.5">Upload PDF or image — AI will extract structured values</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">
          <AlertCircle size={15} className="flex-shrink-0" /> {error}
        </div>
      )}

      {/* AI info banner */}
      <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl p-3 text-sm text-blue-800">
        <Info size={15} className="flex-shrink-0 mt-0.5 text-blue-500" />
        <div>
          <p className="font-medium">How AI extraction works</p>
          <p className="text-blue-700 text-xs mt-0.5">
            Upload any PDF or image lab report. Our AI extracts test names, values, units, and normal ranges — then automatically
            flags abnormal values. Review and confirm before finalizing.
          </p>
        </div>
      </div>

      {/* Patient search */}
      <div className="card space-y-3">
        <h2 className="font-semibold text-gray-800 flex items-center gap-2">
          <span className="w-6 h-6 bg-primary-100 text-primary-700 rounded-full text-xs flex items-center justify-center font-bold">1</span>
          Select Patient *
        </h2>
        {selectedPatient ? (
          <div className="flex items-center justify-between bg-primary-50 border border-primary-100 rounded-xl px-4 py-3">
            <div>
              <p className="font-semibold text-gray-800">{selectedPatient.firstName} {selectedPatient.lastName}</p>
              <p className="text-xs text-gray-500 mt-0.5">MRN: {selectedPatient.mrn}</p>
            </div>
            <button onClick={() => setSelectedPatient(null)} className="text-gray-400 hover:text-red-500 transition-colors">
              <X size={16} />
            </button>
          </div>
        ) : (
          <div className="relative">
            <Search size={14} className="absolute left-3 top-3 text-gray-400" />
            <input
              className="form-input pl-9"
              placeholder="Search patient by name or MRN…"
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
            />
            {searchingPatients && <Loader2 size={14} className="absolute right-3 top-3 text-gray-400 animate-spin" />}
            {patients?.data?.length > 0 && !selectedPatient && (
              <div className="absolute top-full left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-lg z-10 mt-1 overflow-hidden">
                {patients.data.map((p) => (
                  <button key={p.id}
                    onClick={() => { setSelectedPatient(p); setPatientSearch(''); }}
                    className="w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0">
                    <p className="font-medium text-sm text-gray-800">{p.firstName} {p.lastName}</p>
                    <p className="text-xs text-gray-400">MRN: {p.mrn}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* File upload */}
      <div className="card space-y-3">
        <h2 className="font-semibold text-gray-800 flex items-center gap-2">
          <span className="w-6 h-6 bg-primary-100 text-primary-700 rounded-full text-xs flex items-center justify-center font-bold">2</span>
          Upload Report File *
        </h2>
        <div
          className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer
            ${dragOver ? 'border-primary-400 bg-primary-50' : file ? 'border-green-300 bg-green-50' : 'border-gray-200 hover:border-gray-300'}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => document.getElementById('lab-file-input').click()}
        >
          {file ? (
            <div className="flex items-center justify-center gap-3">
              <FileText size={24} className="text-green-600" />
              <div className="text-left">
                <p className="font-medium text-sm text-gray-800">{file.name}</p>
                <p className="text-xs text-gray-400">{(file.size / 1024).toFixed(1)} KB • {file.type}</p>
              </div>
              <button onClick={(e) => { e.stopPropagation(); setFile(null); }} className="ml-2 text-gray-400 hover:text-red-500">
                <X size={15} />
              </button>
            </div>
          ) : (
            <>
              <Upload size={32} className="mx-auto text-gray-300 mb-3" />
              <p className="text-sm font-medium text-gray-600">Drop file here or click to browse</p>
              <p className="text-xs text-gray-400 mt-1">Supports PDF, JPEG, PNG, WebP • Max 50MB</p>
            </>
          )}
          <input id="lab-file-input" type="file" className="hidden"
            accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff"
            onChange={(e) => setFile(e.target.files[0])} />
        </div>
      </div>

      {/* Additional fields */}
      <div className="card space-y-3">
        <h2 className="font-semibold text-gray-800 flex items-center gap-2">
          <span className="w-6 h-6 bg-primary-100 text-primary-700 rounded-full text-xs flex items-center justify-center font-bold">3</span>
          Report Details
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="form-label">Report / Collection Date</label>
            <input type="date" className="form-input" value={reportDate}
              onChange={(e) => setReportDate(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="form-label">Notes / Clinical Context</label>
          <textarea rows={2} className="form-input resize-none" placeholder="e.g. Pre-operative CBC, fasting sample…"
            value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      {/* Submit */}
      <div className="flex items-center gap-3">
        <button onClick={handleSubmit} disabled={uploading || !selectedPatient || !file}
          className="btn-primary flex items-center gap-2 disabled:opacity-40">
          {uploading
            ? <><Loader2 size={15} className="animate-spin" /> Uploading…</>
            : <><Upload size={15} /> Upload & Extract</>}
        </button>
        <button onClick={() => navigate('/lab')} className="btn-secondary">Cancel</button>
      </div>
    </div>
  );
}
