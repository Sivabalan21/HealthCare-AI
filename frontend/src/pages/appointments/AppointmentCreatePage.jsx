import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { appointmentAPI, patientAPI } from '../../api';
import {
  ArrowLeft, Search, CheckCircle2, AlertCircle, Loader2,
  User, Stethoscope, Calendar, Clock, Sparkles, ChevronRight,
  Star, DollarSign, Languages, Award, X
} from 'lucide-react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const APPOINTMENT_TYPES = ['CONSULTATION', 'FOLLOW_UP', 'EMERGENCY', 'PROCEDURE', 'CHECKUP'];

function Steps({ current }) {
  const steps = ['Patient', 'Reason', 'Doctor', 'Time Slot', 'Confirm'];
  return (
    <div className="flex items-center gap-0 mb-8">
      {steps.map((s, i) => (
        <React.Fragment key={s}>
          <div className="flex flex-col items-center">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold
              ${i < current ? 'bg-primary-600 text-white'
              : i === current ? 'bg-primary-100 text-primary-700 border-2 border-primary-600'
              : 'bg-gray-100 text-gray-400'}`}>
              {i < current ? <CheckCircle2 size={16} /> : i + 1}
            </div>
            <span className={`text-xs mt-1 whitespace-nowrap ${i === current ? 'text-primary-700 font-medium' : 'text-gray-400'}`}>{s}</span>
          </div>
          {i < steps.length - 1 && (
            <div className={`flex-1 h-0.5 mb-5 mx-1 ${i < current ? 'bg-primary-600' : 'bg-gray-200'}`} />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function StepPatient({ selected, onSelect }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['patients-search', query],
    queryFn: () => patientAPI.list({ search: query, limit: 10 }),
    enabled: query.length >= 2,
  });
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-800">Select Patient</h2>
      {selected ? (
        <div className="flex items-center justify-between p-4 bg-primary-50 border border-primary-200 rounded-xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center">
              <User size={18} className="text-primary-600" />
            </div>
            <div>
              <p className="font-semibold text-gray-900">{selected.firstName} {selected.lastName}</p>
              <p className="text-xs text-gray-500">MRN: {selected.mrn}</p>
            </div>
          </div>
          <button onClick={() => onSelect(null)} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className="form-input pl-9" placeholder="Search by name or MRN..."
              value={search} onChange={(e) => { setSearch(e.target.value); setQuery(e.target.value); }} />
          </div>
          {isLoading && <div className="text-sm text-gray-400 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Searching...</div>}
          {data?.data?.map((p) => (
            <button key={p.id} onClick={() => onSelect(p)}
              className="w-full text-left p-3 border border-gray-200 rounded-lg hover:border-primary-400 hover:bg-primary-50 transition-colors">
              <p className="font-medium text-gray-900">{p.firstName} {p.lastName}</p>
              <p className="text-xs text-gray-500">MRN: {p.mrn}</p>
            </button>
          ))}
          {query.length >= 2 && !isLoading && !data?.data?.length && (
            <p className="text-sm text-gray-400 text-center py-4">No patients found</p>
          )}
          {query.length < 2 && <p className="text-sm text-gray-400 text-center py-4">Type at least 2 characters to search</p>}
        </div>
      )}
    </div>
  );
}

function StepReason({ reason, setReason, type, setType }) {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-800">Reason for Visit</h2>
      <p className="text-sm text-gray-500">This helps us recommend the right doctor and specialty.</p>
      <div>
        <label className="form-label">Appointment Type</label>
        <div className="grid grid-cols-3 gap-2">
          {APPOINTMENT_TYPES.map((t) => (
            <button key={t} type="button" onClick={() => setType(t)}
              className={`p-2 text-xs rounded-lg border text-center font-medium transition-colors
                ${type === t ? 'bg-primary-600 text-white border-primary-600' : 'border-gray-200 text-gray-600 hover:border-primary-300'}`}>
              {t.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="form-label">Describe the Reason *</label>
        <textarea rows={4} className="form-input"
          placeholder="e.g. Chest pain and shortness of breath, recurring headaches, diabetes follow-up..."
          value={reason} onChange={(e) => setReason(e.target.value)} />
        <p className="text-xs text-gray-400 mt-1">Be specific — our AI will match you with the right specialist</p>
      </div>
    </div>
  );
}

function StepDoctor({ patient, reason, selected, onSelect }) {
  const [filter, setFilter] = useState('');
  const { data: recommended, isLoading } = useQuery({
    queryKey: ['recommend-doctors', patient?.id, reason],
    queryFn: () => appointmentAPI.recommendDoctors({ patientId: patient?.id, reason }),
  });
  const doctors = recommended?.data || [];
  const recSpecialties = recommended?.recommendedSpecialties || [];
  const filtered = filter
    ? doctors.filter((d) => `${d.first_name} ${d.last_name} ${d.specialty || ''}`.toLowerCase().includes(filter.toLowerCase()))
    : doctors;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-800">Select Doctor</h2>
        {recSpecialties.length > 0 && (
          <div className="flex items-center gap-1 text-xs text-primary-600 bg-primary-50 px-2 py-1 rounded-full">
            <Sparkles size={12} /> AI Matched
          </div>
        )}
      </div>

      {recSpecialties.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm">
          <p className="font-medium text-amber-800 flex items-center gap-1"><Sparkles size={14} /> Recommended specialties for this visit:</p>
          <div className="flex flex-wrap gap-1 mt-1">
            {recSpecialties.map((s) => (
              <span key={s.specialty} className="bg-amber-100 text-amber-700 text-xs px-2 py-0.5 rounded-full">{s.specialty}</span>
            ))}
          </div>
        </div>
      )}

      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input className="form-input pl-8 text-sm" placeholder="Filter by name or specialty..."
          value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-400 flex flex-col items-center gap-2">
          <Loader2 size={20} className="animate-spin" />
          <span className="text-sm">Finding the right doctors...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-8 text-gray-400">
          <Stethoscope size={32} className="mx-auto mb-2 opacity-40" />
          <p className="text-sm font-medium">No doctors found.</p>
          <p className="text-xs mt-1">Register doctors in Administration and add their specialty profile.</p>
        </div>
      ) : (
        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
          {filtered.map((doc) => (
            <button key={doc.user_id} onClick={() => onSelect(doc)}
              className={`w-full text-left p-4 border rounded-xl transition-all
                ${selected?.user_id === doc.user_id ? 'border-primary-500 bg-primary-50 shadow-sm'
                : doc.isRecommended ? 'border-amber-300 bg-amber-50 hover:border-amber-400'
                : 'border-gray-200 hover:border-primary-300 hover:bg-gray-50'}`}>
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0
                    ${doc.isRecommended ? 'bg-amber-100' : 'bg-primary-100'}`}>
                    <Stethoscope size={18} className={doc.isRecommended ? 'text-amber-600' : 'text-primary-600'} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900">Dr. {doc.first_name} {doc.last_name}</p>
                      {doc.isRecommended && (
                        <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full flex items-center gap-1">
                          <Star size={10} /> Best Match
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-primary-600 font-medium">{doc.specialty || 'General Medicine'}</p>
                    {doc.sub_specialty && <p className="text-xs text-gray-500">{doc.sub_specialty}</p>}
                    {doc.qualifications && (
                      <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5"><Award size={10} /> {doc.qualifications}</p>
                    )}
                    {doc.bio && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{doc.bio}</p>}
                    {doc.languages?.length > 0 && (
                      <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1"><Languages size={10} /> {doc.languages.join(', ')}</p>
                    )}
                  </div>
                </div>
                <div className="text-right flex flex-col items-end gap-1 ml-2 flex-shrink-0">
                  {doc.consultation_fee > 0 && (
                    <span className="text-xs text-gray-600 flex items-center gap-0.5"><DollarSign size={10} />{doc.consultation_fee}</span>
                  )}
                  {doc.consultation_duration_minutes && (
                    <span className="text-xs text-gray-400">{doc.consultation_duration_minutes} min</span>
                  )}
                  {selected?.user_id === doc.user_id && <CheckCircle2 size={16} className="text-primary-600" />}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StepSlot({ doctor, selectedDate, setSelectedDate, selectedSlot, setSelectedSlot }) {
  const toLocalDate = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };
  const today = toLocalDate(new Date());
  const dates = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i);
    return toLocalDate(d);
  });

  const { data: slotsData, isLoading } = useQuery({
    queryKey: ['doctor-slots', doctor?.user_id, selectedDate],
    queryFn: () => appointmentAPI.getDoctorSlots(doctor.user_id, selectedDate),
    enabled: !!doctor && !!selectedDate,
  });
  const slots = slotsData?.data || [];

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-800">Choose Date & Time</h2>
      <p className="text-sm text-gray-500">Dr. {doctor?.first_name} {doctor?.last_name} — {doctor?.specialty || 'General Medicine'}</p>

      <div>
        <label className="form-label">Select Date</label>
        <div className="flex gap-2 overflow-x-auto pb-2">
          {dates.map((d) => {
            const date = new Date(d + 'T12:00:00');
            const isSelected = d === selectedDate;
            const isToday = d === today;
            return (
              <button key={d} onClick={() => { setSelectedDate(d); setSelectedSlot(null); }}
                className={`flex-shrink-0 flex flex-col items-center p-2 w-14 rounded-xl border transition-all
                  ${isSelected ? 'bg-primary-600 text-white border-primary-600' : 'border-gray-200 hover:border-primary-400 text-gray-600'}`}>
                <span className="text-xs">{DAYS[date.getDay()]}</span>
                <span className="text-lg font-bold">{date.getDate()}</span>
                {isToday && <span className="text-xs opacity-70">Today</span>}
              </button>
            );
          })}
        </div>
      </div>

      {selectedDate && (
        <div>
          <label className="form-label">Available Slots on {new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</label>
          {isLoading ? (
            <div className="flex items-center gap-2 text-gray-400 text-sm py-4">
              <Loader2 size={16} className="animate-spin" /> Loading available slots...
            </div>
          ) : slots.length === 0 ? (
            <div className="text-center py-6 text-gray-400 border border-dashed border-gray-200 rounded-xl">
              <Clock size={24} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium">No slots available</p>
              <p className="text-xs mt-1">{slotsData?.message || 'Try another date, or ask the doctor to set their availability schedule.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {slots.map((slot) => (
                <button key={slot.startTime} onClick={() => setSelectedSlot(slot)}
                  className={`p-3 rounded-xl border text-sm font-medium transition-all
                    ${selectedSlot?.startTime === slot.startTime
                      ? 'bg-primary-600 text-white border-primary-600'
                      : 'border-gray-200 hover:border-primary-400 hover:bg-primary-50 text-gray-700'}`}>
                  {slot.label}
                  <span className="block text-xs opacity-70">{slot.durationMinutes} min</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StepConfirm({ patient, doctor, reason, type, date, slot }) {
  const rows = [
    { label: 'Patient', value: `${patient?.firstName} ${patient?.lastName} (${patient?.mrn})` },
    { label: 'Doctor', value: `Dr. ${doctor?.first_name} ${doctor?.last_name}` },
    { label: 'Specialty', value: doctor?.specialty || 'General Medicine' },
    { label: 'Type', value: type?.replace('_', ' ') },
    { label: 'Date', value: new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) },
    { label: 'Time', value: slot?.label },
    { label: 'Duration', value: `${slot?.durationMinutes} minutes` },
    { label: 'Reason', value: reason || '—' },
    ...(doctor?.consultation_fee > 0 ? [{ label: 'Consultation Fee', value: `$${doctor.consultation_fee}` }] : []),
  ];
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-800">Confirm Appointment</h2>
      <div className="bg-gray-50 rounded-xl border border-gray-200 divide-y divide-gray-200">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex justify-between px-4 py-3">
            <span className="text-sm text-gray-500">{label}</span>
            <span className="text-sm font-medium text-gray-900 text-right max-w-xs">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AppointmentCreatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const [patient, setPatient] = useState(null);
  const [reason, setReason] = useState('');
  const [type, setType] = useState('CONSULTATION');
  const [doctor, setDoctor] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  const prefilledId = searchParams.get('patientId');
  useEffect(() => {
    if (prefilledId && !patient) {
      patientAPI.get(prefilledId).then(setPatient).catch(() => {});
    }
  }, [prefilledId]);

  const canNext = [!!patient, !!reason.trim(), !!doctor, !!selectedDate && !!selectedSlot, true];

  const handleSubmit = async () => {
    setSubmitting(true); setError('');
    try {
      const res = await appointmentAPI.create({
        patientId: patient.id, doctorUserId: doctor.user_id,
        scheduledAt: selectedSlot.startTime, durationMinutes: selectedSlot.durationMinutes,
        type, reason,
      });
      setSuccess(res.appointment);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to book appointment.');
    } finally { setSubmitting(false); }
  };

  if (success) {
    return (
      <div className="max-w-xl">
        <div className="text-center py-12 card">
          <div className="w-16 h-16 bg-success-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={32} className="text-success-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Appointment Booked!</h2>
          <p className="text-gray-500 mb-1">Dr. {doctor?.first_name} {doctor?.last_name}</p>
          <p className="text-gray-500">{new Date(success.scheduledAt).toLocaleString()}</p>
          <div className="flex gap-3 justify-center mt-6">
            <button onClick={() => navigate('/appointments')} className="btn-primary">View Appointments</button>
            <button onClick={() => { setSuccess(null); setStep(0); setPatient(null); setDoctor(null); setSelectedSlot(null); setReason(''); }} className="btn-secondary">Book Another</button>
          </div>
        </div>
      </div>
    );
  }

  const steps = [
    <StepPatient selected={patient} onSelect={(p) => { setPatient(p); if (p) setStep(1); }} />,
    <StepReason reason={reason} setReason={setReason} type={type} setType={setType} />,
    <StepDoctor patient={patient} reason={reason} selected={doctor} onSelect={(d) => { setDoctor(d); setStep(3); }} />,
    <StepSlot doctor={doctor} selectedDate={selectedDate} setSelectedDate={setSelectedDate} selectedSlot={selectedSlot} setSelectedSlot={setSelectedSlot} />,
    <StepConfirm patient={patient} doctor={doctor} reason={reason} type={type} date={selectedDate} slot={selectedSlot} />,
  ];

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Book Appointment</h1>
          <p className="text-sm text-gray-500">AI-assisted doctor matching & smart scheduling</p>
        </div>
      </div>

      <Steps current={step} />

      {error && (
        <div className="flex items-center gap-3 bg-danger-100 text-danger-700 p-3 rounded-lg">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      <div className="card min-h-64">{steps[step]}</div>

      <div className="flex justify-between">
        <button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}
          className="btn-secondary disabled:opacity-40">Back</button>
        {step < 4 ? (
          <button onClick={() => setStep((s) => s + 1)} disabled={!canNext[step]}
            className="btn-primary flex items-center gap-2 disabled:opacity-40">
            Continue <ChevronRight size={16} />
          </button>
        ) : (
          <button onClick={handleSubmit} disabled={submitting}
            className="btn-primary flex items-center gap-2">
            {submitting ? <><Loader2 size={16} className="animate-spin" /> Booking...</> : <><CheckCircle2 size={16} /> Confirm Booking</>}
          </button>
        )}
      </div>
    </div>
  );
}
