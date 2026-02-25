import React, { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { patientAPI, dischargeAPI } from '../../api';
import { generateDischargePDF } from '../../utils/dischargePDF';
import {
  FileDown, Printer, User, Search, X, Calendar, Loader2,
  AlertCircle, CheckCircle2, Stethoscope, FlaskConical,
  Scan, CreditCard, AlertTriangle, Pill, ClipboardList,
  ChevronDown, ChevronUp, Plus, Download,
} from 'lucide-react';

// ─── Section wrapper ──────────────────────────────────────────────────────────
function Section({ title, icon: Icon, color = 'text-gray-700', children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors">
        <span className={`flex items-center gap-2 font-semibold text-sm ${color}`}>
          <Icon size={15} /> {title}
        </span>
        {open ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
      </button>
      {open && <div className="px-4 py-3 text-sm">{children}</div>}
    </div>
  );
}

// ─── Severity badge ───────────────────────────────────────────────────────────
const SEV = {
  CRITICAL: 'bg-red-100 text-red-700 border-red-200',
  ABNORMAL: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  NORMAL:   'bg-green-100 text-green-700 border-green-200',
};

// ─── Printable summary ────────────────────────────────────────────────────────
function PrintableSummary({ data, ref: printRef }) {
  if (!data) return null;
  const { patient, allergies, chronicConditions, consultations, diagnoses,
    prescriptions, labResults, imaging, riskAlerts, billing,
    admissionDate, dischargeDate, generatedAt } = data;

  return (
    <div ref={printRef} className="space-y-5 print:text-black print:p-8">
      {/* Header */}
      <div className="text-center border-b pb-4 print:border-black">
        <h1 className="text-2xl font-bold text-gray-900">Discharge Summary</h1>
        <p className="text-sm text-gray-500 mt-1">
          Generated: {new Date(generatedAt).toLocaleString()}
        </p>
      </div>

      {/* Patient */}
      <Section title="Patient Information" icon={User} color="text-blue-700">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {[
            ['Name', `${patient.firstName} ${patient.lastName}`],
            ['MRN', patient.mrn],
            ['Gender', patient.gender],
            ['DOB', patient.dob ? new Date(patient.dob).toLocaleDateString() : '—'],
            ['Blood Group', patient.bloodGroup || '—'],
            ['Phone', patient.phone || '—'],
            ['Admission', admissionDate ? new Date(admissionDate).toLocaleDateString() : '—'],
            ['Discharge', dischargeDate ? new Date(dischargeDate).toLocaleDateString() : '—'],
          ].map(([label, val]) => (
            <div key={label} className="bg-gray-50 rounded-lg p-2">
              <p className="text-xs text-gray-400">{label}</p>
              <p className="font-medium text-gray-800">{val}</p>
            </div>
          ))}
        </div>
        {allergies.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-red-600 mb-1">⚠ Known Allergies</p>
            <div className="flex flex-wrap gap-1">
              {allergies.map((a, i) => (
                <span key={i} className="text-xs bg-red-50 border border-red-200 text-red-700 px-2 py-0.5 rounded-full">
                  {a.allergen} {a.severity ? `(${a.severity})` : ''}
                </span>
              ))}
            </div>
          </div>
        )}
        {chronicConditions.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-gray-600 mb-1">Chronic Conditions</p>
            <div className="flex flex-wrap gap-1">
              {chronicConditions.map((c, i) => (
                <span key={i} className="text-xs bg-blue-50 border border-blue-200 text-blue-700 px-2 py-0.5 rounded-full">
                  {c.name} {c.icdCode ? `· ${c.icdCode}` : ''}
                </span>
              ))}
            </div>
          </div>
        )}
      </Section>

      {/* Consultations & SOAP */}
      <Section title={`Consultations (${consultations.length})`} icon={Stethoscope} color="text-indigo-700">
        {consultations.length === 0
          ? <p className="text-gray-400">No consultations in this episode.</p>
          : consultations.map((c, i) => (
            <div key={c.id} className={`${i > 0 ? 'mt-4 pt-4 border-t' : ''}`}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-medium">
                  {new Date(c.date).toLocaleDateString()}
                </span>
                <span className="text-xs text-gray-500">{c.chiefComplaint || 'No complaint'}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${c.status === 'COMPLETED' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                  {c.status}
                </span>
              </div>
              {c.notes.map((n, j) => (
                <div key={j} className="ml-2 space-y-1 text-xs text-gray-700">
                  {n.subjective && <p><span className="font-semibold">S:</span> {n.subjective}</p>}
                  {n.objective  && <p><span className="font-semibold">O:</span> {n.objective}</p>}
                  {n.assessment && <p><span className="font-semibold">A:</span> {n.assessment}</p>}
                  {n.plan       && <p><span className="font-semibold">P:</span> {n.plan}</p>}
                  {n.doctorNotes && <p><span className="font-semibold">Notes:</span> {n.doctorNotes}</p>}
                </div>
              ))}
            </div>
          ))
        }
      </Section>

      {/* Diagnoses */}
      {diagnoses.length > 0 && (
        <Section title={`Diagnoses (${diagnoses.length})`} icon={ClipboardList} color="text-purple-700">
          <div className="space-y-1">
            {diagnoses.map((d, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                {d.isPrimary && <span className="bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded text-xs font-medium">Primary</span>}
                <span className="font-mono text-gray-500">{d.icdCode}</span>
                <span className="text-gray-700">{d.description}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Prescriptions */}
      {prescriptions.length > 0 && (
        <Section title={`Prescriptions (${prescriptions.length})`} icon={Pill} color="text-teal-700">
          <div className="space-y-2">
            {prescriptions.map((p, i) => (
              <div key={i} className="bg-teal-50 border border-teal-100 rounded-lg p-2 text-xs">
                <p className="font-semibold text-teal-800">{p.medication}</p>
                <p className="text-gray-600">{p.dosage} · {p.frequency} · {p.duration}</p>
                {p.instructions && <p className="text-gray-500 mt-0.5 italic">{p.instructions}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Lab Results */}
      {labResults.length > 0 && (
        <Section title={`Lab Results (${labResults.length} reports)`} icon={FlaskConical} color="text-orange-700">
          {labResults.map((r, i) => (
            <div key={r.id} className={`${i > 0 ? 'mt-3 pt-3 border-t' : ''}`}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-medium text-gray-700">{r.fileName}</span>
                <span className="text-xs text-gray-400">{new Date(r.date).toLocaleDateString()}</span>
                <span className={`text-xs px-1.5 py-0.5 rounded ${r.status === 'CONFIRMED' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                  {r.status}
                </span>
              </div>
              {r.items.length > 0 && (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="text-left py-1 px-2 text-gray-500">Test</th>
                      <th className="text-left py-1 px-2 text-gray-500">Value</th>
                      <th className="text-left py-1 px-2 text-gray-500">Range</th>
                      <th className="text-left py-1 px-2 text-gray-500">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {r.items.map((item, j) => (
                      <tr key={j}>
                        <td className="py-1 px-2 font-medium">{item.testName}</td>
                        <td className="py-1 px-2 font-mono">{item.value} {item.unit}</td>
                        <td className="py-1 px-2 text-gray-400">{item.normalRange || '—'}</td>
                        <td className="py-1 px-2">
                          <span className={`px-1.5 py-0.5 rounded border text-xs ${SEV[item.severity] || SEV.NORMAL}`}>
                            {item.severity} {item.abnormalFlag ? `(${item.abnormalFlag})` : ''}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </Section>
      )}

      {/* Imaging */}
      {imaging.length > 0 && (
        <Section title={`Medical Imaging (${imaging.length} studies)`} icon={Scan} color="text-cyan-700">
          {imaging.map((s, i) => (
            <div key={s.id} className={`${i > 0 ? 'mt-3 pt-3 border-t' : ''}`}>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold bg-cyan-100 text-cyan-700 px-2 py-0.5 rounded-full">{s.modality}</span>
                {s.bodyRegion && <span className="text-xs text-gray-500">{s.bodyRegion}</span>}
                {s.studyDate && <span className="text-xs text-gray-400">{new Date(s.studyDate).toLocaleDateString()}</span>}
              </div>
              {s.extraction && (
                <div className="ml-2 space-y-1 text-xs text-gray-700">
                  {s.extraction.impression && <p><span className="font-semibold">Impression:</span> {s.extraction.impression}</p>}
                  {s.extraction.findings   && <p><span className="font-semibold">Findings:</span> {s.extraction.findings}</p>}
                  {s.extraction.criticalFindings && (
                    <p className="text-red-600"><span className="font-semibold">⚠ Critical:</span> {s.extraction.criticalFindings}</p>
                  )}
                  {s.extraction.riskLevel && (
                    <span className={`inline-block px-2 py-0.5 rounded-full border text-xs ${SEV[s.extraction.riskLevel === 'LOW' ? 'NORMAL' : s.extraction.riskLevel === 'MODERATE' ? 'ABNORMAL' : 'CRITICAL']}`}>
                      Risk: {s.extraction.riskLevel}
                    </span>
                  )}
                </div>
              )}
              {s.files.length > 0 && (
                <p className="text-xs text-gray-400 mt-1 ml-2">{s.files.length} file(s): {s.files.map((f) => f.fileName).join(', ')}</p>
              )}
            </div>
          ))}
        </Section>
      )}

      {/* Risk Alerts */}
      {riskAlerts.length > 0 && (
        <Section title={`Risk Alerts (${riskAlerts.length})`} icon={AlertTriangle} color="text-red-700">
          <div className="space-y-2">
            {riskAlerts.map((a) => (
              <div key={a.id} className="flex items-center gap-3 text-xs p-2 bg-orange-50 border border-orange-100 rounded-lg">
                <AlertTriangle size={12} className={a.severity === 'HIGH' || a.severity === 'CRITICAL' ? 'text-red-500' : 'text-yellow-500'} />
                <div className="flex-1">
                  <p className="font-medium">{a.title}</p>
                  <p className="text-gray-500">{new Date(a.createdAt).toLocaleDateString()} · Status: {a.status}</p>
                </div>
                {a.riskScore && (
                  <span className="font-mono font-bold text-red-600">{a.riskScore.toFixed(1)}</span>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Billing */}
      <Section title="Billing Summary" icon={CreditCard} color="text-green-700">
        {billing.invoices.length === 0
          ? <p className="text-gray-400 text-xs">No billing records for this episode.</p>
          : (
            <>
              {billing.invoices.map((inv, i) => (
                <div key={inv.id} className={`${i > 0 ? 'mt-3 pt-3 border-t' : ''} text-xs`}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`px-1.5 py-0.5 rounded ${inv.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>{inv.status}</span>
                    {inv.isManualOverride && <span className="bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded">Manual Override</span>}
                  </div>
                  <table className="w-full">
                    <thead><tr className="bg-gray-50"><th className="text-left py-1 px-2 text-gray-500">Description</th><th className="text-right py-1 px-2 text-gray-500">Qty</th><th className="text-right py-1 px-2 text-gray-500">Price</th></tr></thead>
                    <tbody className="divide-y divide-gray-100">
                      {inv.lineItems.map((li, j) => (
                        <tr key={j}><td className="py-1 px-2">{li.description}</td><td className="py-1 px-2 text-right">{li.quantity}</td><td className="py-1 px-2 text-right font-mono">${(li.unitPrice * li.quantity).toFixed(2)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-right font-semibold mt-1">Total: ${inv.totalAmount?.toFixed(2)}</p>
                </div>
              ))}
              <div className="mt-4 pt-3 border-t grid grid-cols-3 gap-2 text-center">
                {[['Total Charged', `$${billing.totalCharged.toFixed(2)}`],
                  ['Total Paid',    `$${billing.totalPaid.toFixed(2)}`],
                  ['Balance',       `$${billing.balance.toFixed(2)}`]].map(([lbl, val]) => (
                  <div key={lbl} className="bg-gray-50 rounded-lg p-2">
                    <p className="text-xs text-gray-400">{lbl}</p>
                    <p className="font-bold text-gray-800">{val}</p>
                  </div>
                ))}
              </div>
            </>
          )
        }
      </Section>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function DischargePage() {
  const location  = useLocation();
  const printRef  = useRef();
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientSearch,   setPatientSearch]   = useState('');
  const [admissionDate,   setAdmissionDate]   = useState('');
  const [dischargeDate,   setDischargeDate]   = useState(new Date().toISOString().split('T')[0]);
  const [followUpDate,    setFollowUpDate]     = useState('');
  const [followUpReason,  setFollowUpReason]   = useState('Post-discharge follow-up');
  const [summary,         setSummary]          = useState(null);
  const [loading,         setLoading]          = useState(false);
  const [error,           setError]            = useState('');
  const [followUpLoading, setFollowUpLoading]  = useState(false);
  const [followUpDone,    setFollowUpDone]     = useState(null);
  const [pdfLoading,      setPdfLoading]       = useState(false);

  const handleDownloadPDF = async () => {
    if (!summary) return;
    setPdfLoading(true);
    try {
      await generateDischargePDF(summary);
    } catch (e) {
      setError('PDF generation failed: ' + e.message);
    } finally {
      setPdfLoading(false);
    }
  };

  // Pre-fill patient if navigated from PatientDetailPage
  useEffect(() => {
    if (location.state?.patient) {
      setSelectedPatient(location.state.patient);
    }
  }, []);

  // Patient search
  const { data: searchResults } = useQuery({
    queryKey: ['patient-search-discharge', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 8 }),
    enabled: patientSearch.length > 1 && !selectedPatient,
  });

  const handleGenerate = async () => {
    if (!selectedPatient) { setError('Please select a patient.'); return; }
    setLoading(true); setError(''); setSummary(null);
    try {
      const params = {};
      if (admissionDate) params.admissionDate = admissionDate;
      if (dischargeDate) params.dischargeDate = dischargeDate;
      const result = await dischargeAPI.getSummary(selectedPatient.id, params);
      setSummary(result);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to generate summary.');
    } finally {
      setLoading(false);
    }
  };

  const handleFollowUp = async () => {
    if (!selectedPatient || !followUpDate) return;
    setFollowUpLoading(true);
    try {
      const res = await dischargeAPI.createFollowUp({
        patientId: selectedPatient.id,
        followUpDate: new Date(followUpDate).toISOString(),
        reason: followUpReason,
        doctorUserId: summary?.primaryDoctorId || undefined,
      });
      setFollowUpDone({ appointment: res.appointment, slotLabel: res.slotLabel, message: res.message });
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to create follow-up appointment.');
    } finally {
      setFollowUpLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <FileDown size={24} className="text-primary-600" /> Discharge Summary
        </h1>
        <p className="text-sm text-gray-500 mt-1">Generate a complete patient discharge summary from all clinical data</p>
      </div>

      {/* Input Form */}
      <div className="card space-y-4">
        <h2 className="font-semibold text-gray-800">Generate Summary</h2>

        {error && (
          <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg text-sm">
            <AlertCircle size={15} />{error}
          </div>
        )}

        {/* Patient selector */}
        <div>
          <label className="form-label">Patient *</label>
          {selectedPatient ? (
            <div className="flex items-center justify-between p-3 bg-primary-50 rounded-xl border border-primary-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-primary-100 rounded-full flex items-center justify-center">
                  <User size={16} className="text-primary-600" />
                </div>
                <div>
                  <p className="font-semibold text-sm text-gray-900">{selectedPatient.firstName} {selectedPatient.lastName}</p>
                  <p className="text-xs text-gray-500 font-mono">MRN: {selectedPatient.mrn}</p>
                </div>
              </div>
              <button onClick={() => { setSelectedPatient(null); setPatientSearch(''); setSummary(null); }}
                className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type="text" placeholder="Search patient by name or MRN..."
                  className="form-input pl-9" value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)} />
              </div>
              {searchResults?.data?.length > 0 && (
                <div className="border border-gray-200 rounded-xl divide-y shadow-sm overflow-hidden">
                  {searchResults.data.map((p) => (
                    <button key={p.id} type="button"
                      onClick={() => { setSelectedPatient(p); setPatientSearch(''); setSummary(null); }}
                      className="w-full text-left px-4 py-3 hover:bg-primary-50 transition-colors flex items-center gap-3">
                      <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                        <User size={14} className="text-gray-500" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{p.firstName} {p.lastName}</p>
                        <p className="text-xs text-gray-400 font-mono">MRN: {p.mrn}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Dates */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="form-label">Admission Date</label>
            <input type="date" className="form-input" value={admissionDate}
              onChange={(e) => setAdmissionDate(e.target.value)} />
            <p className="text-xs text-gray-400 mt-1">Leave blank for all history</p>
          </div>
          <div>
            <label className="form-label">Discharge Date</label>
            <input type="date" className="form-input" value={dischargeDate}
              onChange={(e) => setDischargeDate(e.target.value)} />
          </div>
        </div>

        {/* Follow-up */}
        <div className="border border-dashed border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50">
          <p className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
            <Calendar size={14} className="text-green-600" /> Follow-up Appointment (optional)
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="form-label text-xs">Follow-up Date</label>
              <input type="date" className="form-input" value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)} />
            </div>
            <div>
              <label className="form-label text-xs">Reason</label>
              <input type="text" className="form-input" value={followUpReason}
                onChange={(e) => setFollowUpReason(e.target.value)} />
            </div>
          </div>
          {followUpDate && selectedPatient && !followUpDone && (
            <button onClick={handleFollowUp} disabled={followUpLoading}
              className="btn-secondary text-sm flex items-center gap-2">
              {followUpLoading ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Schedule Follow-up Appointment
            </button>
          )}
          {followUpDone && (
            <div className="flex items-start gap-2 text-green-700 text-sm bg-green-50 border border-green-200 rounded-xl p-3">
              <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-semibold">{followUpDone.message || 'Follow-up scheduled'}</p>
                {followUpDone.slotLabel && (
                  <p className="text-xs text-green-600 mt-0.5">Booked slot: {followUpDone.slotLabel}</p>
                )}
                <p className="text-xs text-gray-500 mt-0.5">Visible in Appointments listing</p>
              </div>
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button onClick={handleGenerate} disabled={loading || !selectedPatient}
            className="btn-primary flex items-center gap-2 disabled:opacity-50">
            {loading ? <><Loader2 size={15} className="animate-spin" />Generating...</> : <><FileDown size={15} />Generate Summary</>}
          </button>
          {summary && (
            <>
              <button onClick={handleDownloadPDF} disabled={pdfLoading}
                className="btn-primary flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50">
                {pdfLoading ? <><Loader2 size={15} className="animate-spin" />Generating PDF...</> : <><Download size={15} />Download PDF</>}
              </button>
              <button onClick={handlePrint} className="btn-secondary flex items-center gap-2">
                <Printer size={15} /> Print
              </button>
            </>
          )}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="card flex items-center gap-3 text-gray-500">
          <Loader2 size={20} className="animate-spin text-primary-500" />
          <span>Aggregating all patient data…</span>
        </div>
      )}

      {/* Summary */}
      {summary && !loading && (
        <div className="card">
          {/* Stats bar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6 pb-4 border-b">
            {[
              ['Consultations', summary.consultations.length, 'text-indigo-600'],
              ['Lab Reports',   summary.labResults.length,    'text-orange-600'],
              ['Imaging',       summary.imaging.length,       'text-cyan-600'],
              ['Invoices',      summary.billing.invoices.length, 'text-green-600'],
            ].map(([label, val, cls]) => (
              <div key={label} className="text-center bg-gray-50 rounded-xl p-3">
                <p className={`text-2xl font-bold ${cls}`}>{val}</p>
                <p className="text-xs text-gray-500 mt-0.5">{label}</p>
              </div>
            ))}
          </div>

          <PrintableSummary data={summary} ref={printRef} />
        </div>
      )}
    </div>
  );
}
