import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { imagingAPI, patientAPI } from '../../api';
import {
  ArrowLeft, Upload, FileText, Image, CheckCircle2,
  AlertCircle, Loader2, X, Scan, Info, Search, Plus
} from 'lucide-react';

const MODALITIES = ['XRAY', 'MRI', 'CT', 'PET', 'MAMMOGRAM', 'ULTRASOUND', 'OTHER'];
const BODY_REGIONS = ['', 'CHEST', 'BRAIN', 'ABDOMEN', 'PELVIS', 'SPINE', 'KNEE', 'HIP', 'SHOULDER', 'HAND', 'FOOT', 'NECK', 'WHOLE BODY'];

export default function ImagingUploadPage() {
  const navigate = useNavigate();

  // Patient
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(null);

  // Files
  const [imageFiles, setImageFiles] = useState([]);
  const [reportFile, setReportFile] = useState(null);
  const [imageDragOver, setImageDragOver] = useState(false);

  // Form
  const [modality, setModality]     = useState('XRAY');
  const [bodyRegion, setBodyRegion] = useState('');
  const [indication, setIndication] = useState('');
  const [studyDate, setStudyDate]   = useState(new Date().toISOString().slice(0, 10));
  const [priority, setPriority]     = useState('ROUTINE');
  const [notes, setNotes]           = useState('');

  // State
  const [uploading, setUploading] = useState(false);
  const [result, setResult]       = useState(null);
  const [error, setError]         = useState('');

  const { data: patients, isLoading: searchingPatients } = useQuery({
    queryKey: ['patient-search-imaging', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 8 }),
    enabled: patientSearch.length >= 2,
  });

  const handleImageDrop = useCallback((e) => {
    e.preventDefault(); setImageDragOver(false);
    const dropped = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    setImageFiles((p) => [...p, ...dropped]);
  }, []);

  const handleSubmit = async () => {
    if (!selectedPatient) { setError('Select a patient.'); return; }
    if (imageFiles.length === 0 && !reportFile) { setError('Upload at least one image or a report PDF.'); return; }
    setUploading(true); setError(''); setResult(null);
    try {
      const fd = new FormData();
      fd.append('patientId',  selectedPatient.id);
      fd.append('modality',   modality);
      fd.append('priority',   priority);
      fd.append('autoExtract','true');
      if (bodyRegion)  fd.append('bodyRegion',         bodyRegion);
      if (indication)  fd.append('clinicalIndication',  indication);
      if (studyDate)   fd.append('studyDate',           new Date(studyDate).toISOString());
      if (notes)       fd.append('notes',               notes);
      imageFiles.forEach((f) => fd.append('images', f));
      if (reportFile)  fd.append('report', reportFile);

      const res = await imagingAPI.createStudy(fd);
      setResult(res);
    } catch (e) {
      setError(e.response?.data?.error || 'Upload failed. Check file types and try again.');
    } finally { setUploading(false); }
  };

  if (result) {
    return (
      <div className="max-w-lg space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/imaging')} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
          <h1 className="text-xl font-bold text-gray-900">Study Created</h1>
        </div>
        <div className="card border border-green-200 bg-green-50 space-y-3">
          <div className="flex items-center gap-2 text-green-800 font-semibold">
            <CheckCircle2 size={18} /> Study uploaded successfully
          </div>
          {result.extractionTriggered && (
            <p className="text-sm text-green-700">
              AI extraction has started from the radiology report. Findings will appear in 30–90 seconds.
            </p>
          )}
          {!result.extractionTriggered && result.study?.files?.some((f) => f.fileRole === 'IMAGE') && (
            <p className="text-sm text-green-700">
              Images uploaded. Use <strong>"Analyze Image"</strong> on the study to run AI pixel analysis (requires AI_PROVIDER=medgemma).
            </p>
          )}
          <div className="text-xs text-green-600 font-mono bg-green-100 rounded-lg px-3 py-2">
            Study ID: {result.study?.id}
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={() => navigate('/imaging')} className="btn-primary text-sm flex items-center gap-2">
              <Scan size={14} /> View Studies
            </button>
            <button onClick={() => { setImageFiles([]); setReportFile(null); setSelectedPatient(null); setResult(null); setIndication(''); }}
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
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/imaging')} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">New Radiology Study</h1>
          <p className="text-sm text-gray-500 mt-0.5">Upload images + report — AI extracts findings from report text</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">
          <AlertCircle size={15} className="flex-shrink-0" /> {error}
        </div>
      )}

      {/* Architecture note */}
      <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl p-3 text-sm text-blue-800">
        <Info size={15} className="flex-shrink-0 mt-0.5 text-blue-500" />
        <div className="text-xs">
          <p className="font-semibold text-sm">Two AI analysis paths</p>
          <p className="mt-1"><strong>Radiology Report (PDF) →</strong> MedGemma 27B text model extracts: Findings, Impression, Measurements, Follow-up. Works with any AI provider online.</p>
          <p className="mt-1"><strong>Raw Image pixels →</strong> MedGemma 4B vision (requires AI_PROVIDER=medgemma). Performs direct visual analysis. Use "Analyze Image" button after upload.</p>
        </div>
      </div>

      {/* Patient */}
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
            <button onClick={() => setSelectedPatient(null)} className="text-gray-400 hover:text-red-500"><X size={16} /></button>
          </div>
        ) : (
          <div className="relative">
            <Search size={14} className="absolute left-3 top-3 text-gray-400" />
            <input className="form-input pl-9" placeholder="Search patient…"
              value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} />
            {searchingPatients && <Loader2 size={14} className="absolute right-3 top-3 text-gray-400 animate-spin" />}
            {patients?.data?.length > 0 && (
              <div className="absolute top-full left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-lg z-10 mt-1 overflow-hidden">
                {patients.data.map((p) => (
                  <button key={p.id} onClick={() => { setSelectedPatient(p); setPatientSearch(''); }}
                    className="w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0">
                    <p className="font-medium text-sm">{p.firstName} {p.lastName}</p>
                    <p className="text-xs text-gray-400">MRN: {p.mrn}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Study details */}
      <div className="card space-y-4">
        <h2 className="font-semibold text-gray-800 flex items-center gap-2">
          <span className="w-6 h-6 bg-primary-100 text-primary-700 rounded-full text-xs flex items-center justify-center font-bold">2</span>
          Study Details
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="form-label">Modality *</label>
            <select className="form-input" value={modality} onChange={(e) => setModality(e.target.value)}>
              {MODALITIES.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">Body Region</label>
            <select className="form-input" value={bodyRegion} onChange={(e) => setBodyRegion(e.target.value)}>
              <option value="">Select…</option>
              {BODY_REGIONS.slice(1).map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">Priority</label>
            <select className="form-input" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="ROUTINE">Routine</option>
              <option value="URGENT">Urgent</option>
              <option value="STAT">STAT</option>
            </select>
          </div>
          <div className="col-span-2 sm:col-span-3">
            <label className="form-label">Clinical Indication</label>
            <input className="form-input" placeholder="e.g. Chest pain, rule out pneumonia…"
              value={indication} onChange={(e) => setIndication(e.target.value)} />
          </div>
          <div>
            <label className="form-label">Study Date</label>
            <input type="date" className="form-input" value={studyDate} onChange={(e) => setStudyDate(e.target.value)} />
          </div>
        </div>
      </div>

      {/* Files */}
      <div className="card space-y-4">
        <h2 className="font-semibold text-gray-800 flex items-center gap-2">
          <span className="w-6 h-6 bg-primary-100 text-primary-700 rounded-full text-xs flex items-center justify-center font-bold">3</span>
          Upload Files
        </h2>

        {/* Images */}
        <div>
          <label className="form-label flex items-center gap-1.5"><Image size={13} /> Images (JPEG, PNG, DICOM)</label>
          <div
            className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer
              ${imageDragOver ? 'border-primary-400 bg-primary-50' : 'border-gray-200 hover:border-gray-300'}`}
            onDragOver={(e) => { e.preventDefault(); setImageDragOver(true); }}
            onDragLeave={() => setImageDragOver(false)}
            onDrop={handleImageDrop}
            onClick={() => document.getElementById('img-upload').click()}
          >
            {imageFiles.length > 0 ? (
              <div className="space-y-1">
                {imageFiles.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-white border border-gray-100 rounded-lg px-3 py-1.5">
                    <span className="text-gray-700 truncate">{f.name}</span>
                    <button onClick={(e) => { e.stopPropagation(); setImageFiles((p) => p.filter((_, j) => j !== i)); }}
                      className="text-gray-400 hover:text-red-500 ml-2 flex-shrink-0"><X size={12} /></button>
                  </div>
                ))}
                <p className="text-xs text-gray-400 mt-2">Click to add more images</p>
              </div>
            ) : (
              <>
                <Image size={28} className="mx-auto text-gray-300 mb-2" />
                <p className="text-sm text-gray-500">Drop images here or click to browse</p>
                <p className="text-xs text-gray-400 mt-0.5">Multiple files supported</p>
              </>
            )}
            <input id="img-upload" type="file" className="hidden" multiple
              accept="image/jpeg,image/png,image/webp,image/tiff,application/dicom"
              onChange={(e) => setImageFiles((p) => [...p, ...Array.from(e.target.files)])} />
          </div>
        </div>

        {/* Radiology Report PDF */}
        <div>
          <label className="form-label flex items-center gap-1.5">
            <FileText size={13} /> Radiology Report PDF
            <span className="text-xs font-normal text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">AI reads this</span>
          </label>
          <div className="border border-gray-200 rounded-xl p-3 cursor-pointer hover:border-gray-300 transition-colors"
               onClick={() => document.getElementById('report-upload').click()}>
            {reportFile ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={16} className="text-primary-600" />
                  <div>
                    <p className="text-sm font-medium text-gray-800">{reportFile.name}</p>
                    <p className="text-xs text-gray-400">{(reportFile.size / 1024).toFixed(1)} KB</p>
                  </div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); setReportFile(null); }} className="text-gray-400 hover:text-red-500"><X size={15} /></button>
              </div>
            ) : (
              <div className="flex items-center gap-3 text-gray-500">
                <FileText size={20} className="text-gray-300" />
                <p className="text-sm">Click to attach radiology report PDF (optional but enables AI extraction)</p>
              </div>
            )}
            <input id="report-upload" type="file" className="hidden" accept="application/pdf"
              onChange={(e) => setReportFile(e.target.files[0])} />
          </div>
        </div>
      </div>

      {notes !== undefined && (
        <div className="card">
          <label className="form-label">Notes</label>
          <textarea rows={2} className="form-input resize-none" placeholder="Additional clinical context…"
            value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      )}

      {/* Submit */}
      <div className="flex items-center gap-3">
        <button onClick={handleSubmit} disabled={uploading || !selectedPatient || (imageFiles.length === 0 && !reportFile)}
          className="btn-primary flex items-center gap-2 disabled:opacity-40">
          {uploading ? <><Loader2 size={15} className="animate-spin" /> Uploading…</> : <><Upload size={15} /> Create Study</>}
        </button>
        <button onClick={() => navigate('/imaging')} className="btn-secondary">Cancel</button>
      </div>
    </div>
  );
}
