import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { appointmentAPI } from '../../api';
import { Plus, Calendar, ChevronLeft, ChevronRight, CheckCircle, XCircle, Clock } from 'lucide-react';

const STATUS_COLORS = {
  SCHEDULED: 'badge-info',
  CONFIRMED: 'badge-success',
  RESCHEDULED: 'badge-warning',
  CANCELLED: 'badge-critical',
  COMPLETED: 'badge-success',
  NO_SHOW: 'badge-critical',
};

export default function AppointmentsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['appointments', page, status, date],
    queryFn: () => appointmentAPI.list({ page, limit: 20, status: status || undefined, date: date || undefined }),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }) => appointmentAPI.cancel(id, reason),
    onSuccess: () => qc.invalidateQueries(['appointments']),
  });

  const attendanceMutation = useMutation({
    mutationFn: ({ id, status }) => appointmentAPI.recordAttendance(id, { status }),
    onSuccess: () => qc.invalidateQueries(['appointments']),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Appointments</h1>
        <Link to="/appointments/new" className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Book Appointment
        </Link>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }}
          className="form-input w-auto" />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="form-input w-auto">
          <option value="">All Statuses</option>
          {['SCHEDULED', 'CONFIRMED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button onClick={() => { setDate(''); setStatus(''); setPage(1); }} className="btn-secondary text-sm">Clear Filters</button>
      </div>

      <div className="card p-0">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Patient ID</th>
                <th>Type</th>
                <th>Scheduled</th>
                <th>Duration</th>
                <th>Status</th>
                <th>Risk Score</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">No appointments found.</td></tr>
              ) : data?.data?.map((appt) => (
                <tr key={appt.id}>
                  <td><Link to={`/patients/${appt.patientId}`} className="text-primary-600 hover:underline font-mono text-xs">{appt.patientId.substring(0, 8)}...</Link></td>
                  <td>{appt.type}</td>
                  <td className="whitespace-nowrap">{new Date(appt.scheduledAt).toLocaleString()}</td>
                  <td>{appt.durationMinutes} min</td>
                  <td><span className={STATUS_COLORS[appt.status] || 'badge-info'}>{appt.status}</span></td>
                  <td>
                    {appt.noShowRiskScore ? (
                      <span className={`text-xs font-medium ${appt.noShowRiskScore.score > 70 ? 'text-danger-600' : appt.noShowRiskScore.score > 40 ? 'text-warning-600' : 'text-success-600'}`}>
                        {appt.noShowRiskScore.score.toFixed(0)}%
                      </span>
                    ) : '—'}
                  </td>
                  <td>
                    <div className="flex gap-2">
                      {appt.status === 'SCHEDULED' && (
                        <>
                          <button onClick={() => attendanceMutation.mutate({ id: appt.id, status: 'CHECKED_IN' })}
                            className="text-success-600 hover:text-success-800 text-xs" title="Check in">
                            <CheckCircle size={16} />
                          </button>
                          <button onClick={() => attendanceMutation.mutate({ id: appt.id, status: 'NO_SHOW' })}
                            className="text-warning-600 hover:text-warning-800 text-xs" title="No show">
                            <Clock size={16} />
                          </button>
                          <button onClick={() => { if (confirm('Cancel this appointment?')) cancelMutation.mutate({ id: appt.id, reason: 'Cancelled by staff' }); }}
                            className="text-danger-600 hover:text-danger-800 text-xs" title="Cancel">
                            <XCircle size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pagination && (
          <div className="flex items-center justify-between px-6 py-4 border-t">
            <p className="text-sm text-gray-500">{data.pagination.total} total appointments</p>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2"><ChevronLeft size={16} /></button>
              <button onClick={() => setPage(p => p + 1)} disabled={page >= data.pagination.pages} className="btn-secondary p-2"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
