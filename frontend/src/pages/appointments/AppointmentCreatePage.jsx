import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { appointmentAPI, patientAPI } from '../../api';
import { ArrowLeft, Loader2, CheckCircle2, AlertCircle, Calendar } from 'lucide-react';

export default function AppointmentCreatePage() {
  const navigate = useNavigate();
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [patientSearch, setPatientSearch] = useState('');
  const [date, setDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [appointmentType, setAppointmentType] = useState('GENERAL');
  const [reason, setReason] = useState('');
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Fetch patients for search
  const { data: patientsData } = useQuery({
    queryKey: ['patients-search', patientSearch],
    queryFn: () => patientAPI.list({ search: patientSearch, limit: 10 }),
    enabled: patientSearch.length > 1,
  });

  // Fetch doctors from auth service
  const { data: doctorsData } = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const res = await fetch('http://localhost:3001/api/users?limit=50', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      return data?.data?.filter(u => u.roles?.some(r => r.name === 'Doctor' || r.name === 'Senior Doctor')) || [];
    },
  });

  // Fetch available slots when doctor + date selected
  const { data: slotsData, isLoading: slotsLoading } = useQuery({
    queryKey: ['slots', selectedDoctor?.id, date],
    queryFn: () => appointmentAPI.getSlots({ doctorId: selectedDoctor.id, date }),
    enabled: !!selectedDoctor && !!date,
  });

  const availableSlots = slotsData?.slots?.filter(s => s.isAvailable) || [];

  const handleBook = async () => {
    if (!selectedPatient || !selectedDoctor || !selectedSlot || !date) {
      setError('Please select patient, doctor, date and time slot.');
      return;
    }
    setLoading(true); setError('');
    try {
      const [hour, minute] = selectedSlot.time.split(':');
      const scheduledAt = new Date(`${date}T${hour}:${minute}:00`).toISOString();
      const result = await appointmentAPI.create({
        patientId: selectedPatient.id,
        doctorId: selectedDoctor.id,
        scheduledAt,
        duration: 30,
        type: appointmentType,
        reason,
      });
      setSuccess(result);
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.errors?.[0]?.message || 'Booking failed.');
    } finally {
      setLoading(false);
    }
  };

  const today = new Date().toISOString().split('T')[0];

  if (success) return (
    <div className="max-w-lg">
      <div className="card text-center space-y-4">
        <CheckCircle2 size={48} className="text-success-500 mx-auto" />
        <h2 className="text-xl font-bold">Appointment Booked!</h2>
        <div className="text-sm text-gray-600 space-y-1">
          <p>Patient: <strong>{selectedPatient?.firstName} {selectedPatient?.lastName}</strong></p>
          <p>Doctor: <strong>Dr. {selectedDoctor?.firstName} {selectedDoctor?.lastName}</strong></p>
          <p>Date: <strong>{date} at {selectedSlot?.time}</strong></p>
          <p>Type: <strong>{appointmentType}</strong></p>
        </div>
        <div className="flex gap-3 justify-center">
          <button onClick={() => navigate('/appointments')} className="btn-primary">View Appointments</button>
          <button onClick={() => { setSuccess(null); setSelectedPatient(null); setSelectedDoctor(null); setSelectedSlot(null); setDate(''); }} className="btn-secondary">Book Another</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <h1 className="text-2xl font-bold text-gray-900">Book Appointment</h1>
      </div>

      {error && <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg text-sm"><AlertCircle size={16} />{error}</div>}

      <div className="card space-y-6">
        {/* Patient Selection */}
        <div>
          <label className="form-label">Select Patient *</label>
          {selectedPatient ? (
            <div className="flex items-center justify-between p-3 bg-primary-50 rounded-lg border border-primary-200">
              <div>
                <p className="font-medium">{selectedPatient.firstName} {selectedPatient.lastName}</p>
                <p className="text-xs text-gray-500 font-mono">{selectedPatient.mrn}</p>
              </div>
              <button onClick={() => setSelectedPatient(null)} className="text-xs text-danger-500 hover:text-danger-700">Change</button>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                placeholder="Search by name, MRN or email..."
                className="form-input"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
              />
              {patientsData?.data?.length > 0 && (
                <div className="border rounded-lg divide-y max-h-48 overflow-y-auto">
                  {patientsData.data.map((p) => (
                    <button key={p.id} onClick={() => { setSelectedPatient(p); setPatientSearch(''); }}
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm">
                      <span className="font-medium">{p.firstName} {p.lastName}</span>
                      <span className="text-gray-400 ml-2 font-mono text-xs">{p.mrn}</span>
                    </button>
                  ))}
                </div>
              )}
              {patientSearch.length > 1 && patientsData?.data?.length === 0 && (
                <p className="text-sm text-gray-400 px-2">No patients found</p>
              )}
            </div>
          )}
        </div>

        {/* Doctor Selection */}
        <div>
          <label className="form-label">Select Doctor *</label>
          {selectedDoctor ? (
            <div className="flex items-center justify-between p-3 bg-primary-50 rounded-lg border border-primary-200">
              <div>
                <p className="font-medium">Dr. {selectedDoctor.firstName} {selectedDoctor.lastName}</p>
                <p className="text-xs text-gray-500">{selectedDoctor.roles?.map(r => r.name).join(', ')}</p>
              </div>
              <button onClick={() => { setSelectedDoctor(null); setSelectedSlot(null); }} className="text-xs text-danger-500">Change</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {doctorsData?.map((doc) => (
                <button key={doc.id} onClick={() => setSelectedDoctor(doc)}
                  className="text-left p-3 border rounded-lg hover:border-primary-400 hover:bg-primary-50 transition-colors">
                  <p className="font-medium text-sm">Dr. {doc.firstName} {doc.lastName}</p>
                  <p className="text-xs text-gray-400">{doc.roles?.map(r => r.name).join(', ')}</p>
                </button>
              ))}
              {!doctorsData?.length && <p className="text-sm text-gray-400 col-span-2">No doctors found</p>}
            </div>
          )}
        </div>

        {/* Date + Appointment Type */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="form-label">Date *</label>
            <input type="date" min={today} className="form-input"
              value={date} onChange={(e) => { setDate(e.target.value); setSelectedSlot(null); }} />
          </div>
          <div>
            <label className="form-label">Type</label>
            <select className="form-input" value={appointmentType} onChange={(e) => setAppointmentType(e.target.value)}>
              {['GENERAL', 'FOLLOW_UP', 'SPECIALIST', 'EMERGENCY', 'ROUTINE_CHECKUP', 'PROCEDURE'].map(t => (
                <option key={t} value={t}>{t.replace('_', ' ')}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Time Slots */}
        {selectedDoctor && date && (
          <div>
            <label className="form-label flex items-center gap-2"><Calendar size={14} />Available Time Slots</label>
            {slotsLoading ? (
              <div className="flex items-center gap-2 text-gray-400 text-sm"><Loader2 size={14} className="animate-spin" />Loading slots...</div>
            ) : availableSlots.length > 0 ? (
              <div className="grid grid-cols-4 gap-2">
                {availableSlots.map((slot) => (
                  <button key={slot.time} onClick={() => setSelectedSlot(slot)}
                    className={`py-2 px-3 text-sm rounded-lg border font-medium transition-colors ${selectedSlot?.time === slot.time ? 'bg-primary-600 text-white border-primary-600' : 'hover:border-primary-400 hover:bg-primary-50'}`}>
                    {slot.time}
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-3 bg-gray-50 rounded-lg text-sm text-gray-500">
                No available slots for this date. The doctor may not have slots configured yet.
                <br/>
                <span className="text-xs">An admin can create slots via the appointments API.</span>
              </div>
            )}
          </div>
        )}

        {/* Reason */}
        <div>
          <label className="form-label">Reason for Visit</label>
          <textarea rows={2} className="form-input" placeholder="Brief description of the visit reason..."
            value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>

        <div className="flex gap-3">
          <button onClick={handleBook} disabled={loading || !selectedPatient || !selectedDoctor || !date}
            className="btn-primary flex items-center gap-2">
            {loading ? <><Loader2 size={16} className="animate-spin" />Booking...</> : 'Book Appointment'}
          </button>
          <button onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
        </div>
      </div>
    </div>
  );
}