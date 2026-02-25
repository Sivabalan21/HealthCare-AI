import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { appointmentAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  Plus, Calendar, ChevronLeft, ChevronRight,
  CheckCircle2, XCircle, UserX, Stethoscope,
  AlertCircle, Loader2, Filter, User
} from 'lucide-react';

const STATUS_COLORS = {
  SCHEDULED:   'bg-blue-100 text-blue-700',
  CONFIRMED:   'bg-green-100 text-green-700',
  RESCHEDULED: 'bg-yellow-100 text-yellow-700',
  CANCELLED:   'bg-red-100 text-red-700',
  COMPLETED:   'bg-gray-100 text-gray-600',
  NO_SHOW:     'bg-orange-100 text-orange-700',
};

const TYPE_COLORS = {
  CONSULTATION: 'bg-primary-50 text-primary-700',
  FOLLOW_UP:    'bg-purple-50 text-purple-700',
  EMERGENCY:    'bg-red-50 text-red-700',
  PROCEDURE:    'bg-orange-50 text-orange-700',
  CHECKUP:      'bg-green-50 text-green-700',
};

export default function AppointmentsPage() {
  const { user, hasRole } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const isDoctor = hasRole('Doctor', 'Senior Doctor');

  const [page, setPage]               = useState(1);
  const [filterStatus, setFilterStatus] = useState('');
  // Get today's date in local timezone as YYYY-MM-DD
  const todayLocal = (() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  })();

  const [filterDate, setFilterDate]   = useState(todayLocal);
  // Doctors see only their own by default; admins/nurses see all
  const [myOnly, setMyOnly]           = useState(isDoctor);
  const [busy, setBusy]               = useState({});
  const [busyError, setBusyError]     = useState({});
  const [confirmCancel, setConfirmCancel] = useState(null);

  // ── Query ─────────────────────────────────────────────────────────────────
  const queryParams = {
    page,
    limit: 20,
    status:       filterStatus || undefined,
    date:         filterDate   || undefined,
    // For doctors: filter by their own ID if myOnly is on
    doctorUserId: myOnly && user?.id ? user.id : undefined,
  };

  const { data, isLoading } = useQuery({
    queryKey: ['appointments', queryParams],
    queryFn:  () => appointmentAPI.list(queryParams),
  });

  // ── Cancel ────────────────────────────────────────────────────────────────
  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }) => appointmentAPI.cancel(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      setConfirmCancel(null);
    },
  });

  // ── Attendance actions ────────────────────────────────────────────────────
  const handleAttendance = async (appt, status) => {
    const apptId = appt.id;
    setBusy((b)  => ({ ...b, [apptId]: status }));
    setBusyError((e) => ({ ...e, [apptId]: '' }));
    try {
      const res = await appointmentAPI.recordAttendance(apptId, { status });
      await qc.invalidateQueries({ queryKey: ['appointments'] });

      // Both CHECKED_IN and NO_SHOW just refresh — no navigation.
      // Staff stays on Appointments. Doctor goes to Clinical Notes separately.
    } catch (err) {
      const msg = err?.response?.data?.error || 'Action failed — try again';
      setBusyError((e) => ({ ...e, [apptId]: msg }));
    } finally {
      setBusy((b) => ({ ...b, [apptId]: undefined }));
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Appointments</h1>
          {isDoctor && (
            <p className="text-sm text-gray-500 mt-0.5">
              {myOnly ? 'Showing your appointments only' : 'Showing all appointments'}
            </p>
          )}
        </div>
        <Link to="/appointments/new" className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Book Appointment
        </Link>
      </div>

      {/* ── Filters ─────────────────────────────────────────────────────── */}
      <div className="flex gap-3 flex-wrap items-center">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-gray-400" />
          <input type="date" value={filterDate}
            onChange={(e) => { setFilterDate(e.target.value); setPage(1); }}
            className="form-input w-auto text-sm" />
        </div>
        <select value={filterStatus}
          onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
          className="form-input w-auto text-sm">
          <option value="">All Statuses</option>
          {['SCHEDULED','CONFIRMED','RESCHEDULED','CANCELLED','COMPLETED','NO_SHOW'].map((s) => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
        {isDoctor && (
          <label className="flex items-center gap-2 cursor-pointer select-none text-sm text-gray-700">
            <input type="checkbox" checked={myOnly}
              onChange={(e) => { setMyOnly(e.target.checked); setPage(1); }}
              className="w-4 h-4 accent-primary-600" />
            <Filter size={13} className="text-gray-400" />
            My appointments only
          </label>
        )}
        {(filterDate || filterStatus) && (
          <button onClick={() => { setFilterDate(''); setFilterStatus(''); setPage(1); }}
            className="btn-secondary text-sm">Clear</button>
        )}
      </div>

      {/* ── Cancel confirm ───────────────────────────────────────────────── */}
      {confirmCancel && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmCancel(null); }}>
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full">
            <div className="flex items-start gap-3 mb-5">
              <AlertCircle size={22} className="text-red-500 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-gray-900">Cancel appointment?</h3>
                <p className="text-sm text-gray-500 mt-1">This cannot be undone. The time slot will be freed.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => cancelMutation.mutate({ id: confirmCancel, reason: 'Cancelled by staff' })}
                disabled={cancelMutation.isPending}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl font-medium text-sm transition-colors">
                {cancelMutation.isPending && <Loader2 size={14} className="animate-spin" />}
                Yes, Cancel
              </button>
              <button onClick={() => setConfirmCancel(null)} className="flex-1 btn-secondary text-sm">Keep It</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Table ───────────────────────────────────────────────────────── */}
      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table min-w-full">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Scheduled</th>
                <th>Doctor</th>
                <th>Type</th>
                <th>Status</th>
                <th>Risk</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="text-center py-14 text-gray-400">
                    <Loader2 size={22} className="animate-spin inline-block mr-2" />
                    Loading appointments…
                  </td>
                </tr>
              ) : !data?.data?.length ? (
                <tr>
                  <td colSpan={7} className="text-center py-14 text-gray-400">
                    <Calendar size={36} className="mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No appointments found</p>
                    <p className="text-sm mt-1 text-gray-400">Try adjusting the date or status filter</p>
                  </td>
                </tr>
              ) : data.data.map((appt) => {
                const isBusy   = !!busy[appt.id];
                const rowError = busyError[appt.id];

                // Action availability
                const isScheduled = appt.status === 'SCHEDULED';
                const isConfirmed = appt.status === 'CONFIRMED';

                // Check In: only for SCHEDULED appointments
                const canCheckIn = isScheduled;
                // No Show: only for SCHEDULED appointments
                const canNoShow  = isScheduled;
                // Cancel: for SCHEDULED or CONFIRMED
                const canCancel  = isScheduled || isConfirmed;
                // Consult: doctor can consult when CONFIRMED (after check-in)
                const canConsult = isConfirmed && isDoctor;

                return (
                  <React.Fragment key={appt.id}>
                    <tr className="hover:bg-gray-50 transition-colors">
                      {/* Patient */}
                      <td>
                        <Link to={`/patients/${appt.patientId}`}
                          className="text-primary-600 hover:underline text-sm font-medium">
                          {appt.patientName || appt.patientId.slice(0, 8) + '…'}
                        </Link>
                        {appt.patientMrn && <p className="text-xs text-gray-400 font-mono">MRN: {appt.patientMrn}</p>}
                        {appt.reason && (
                          <p className="text-xs text-gray-400 mt-0.5 truncate max-w-[9rem]">{appt.reason}</p>
                        )}
                      </td>

                      {/* Scheduled time */}
                      <td className="whitespace-nowrap">
                        <p className="text-sm font-medium text-gray-800">
                          {new Date(appt.scheduledAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </p>
                        <p className="text-xs text-gray-400">
                          {new Date(appt.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </td>

                      {/* Doctor */}
                      <td className="text-sm text-gray-600">
                        {appt.doctorName || (appt.doctorUserId?.slice(0, 8) + '…')}
                      </td>

                      {/* Type */}
                      <td>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_COLORS[appt.type] || 'bg-gray-100 text-gray-500'}`}>
                          {(appt.type || '').replace('_', ' ')}
                        </span>
                      </td>

                      {/* Status */}
                      <td>
                        <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLORS[appt.status] || 'bg-gray-100 text-gray-500'}`}>
                          {(appt.status || '').replace('_', ' ')}
                        </span>
                      </td>

                      {/* No-show risk */}
                      <td>
                        {appt.noShowRiskScore ? (
                          <span className={`text-xs font-bold ${
                            appt.noShowRiskScore.score > 70 ? 'text-red-600'
                            : appt.noShowRiskScore.score > 40 ? 'text-yellow-600'
                            : 'text-green-600'}`}>
                            {appt.noShowRiskScore.score.toFixed(0)}%
                          </span>
                        ) : <span className="text-gray-300 text-xs">—</span>}
                      </td>

                      {/* Actions */}
                      <td>
                        <div className="flex items-center gap-1.5 flex-wrap">

                          {/* Check In → creates consultation, navigates to it */}
                          {canCheckIn && (
                            <button
                              disabled={isBusy}
                              onClick={() => handleAttendance(appt, 'CHECKED_IN')}
                              title="Check In — creates consultation for doctor"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold
                                bg-green-50 text-green-700 border border-green-200
                                hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                              {busy[appt.id] === 'CHECKED_IN'
                                ? <Loader2 size={12} className="animate-spin" />
                                : <CheckCircle2 size={13} />}
                              Check In
                            </button>
                          )}

                          {/* No Show → marks appointment as NO_SHOW */}
                          {canNoShow && (
                            <button
                              disabled={isBusy}
                              onClick={() => handleAttendance(appt, 'NO_SHOW')}
                              title="Mark as No-Show"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold
                                bg-orange-50 text-orange-700 border border-orange-200
                                hover:bg-orange-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                              {busy[appt.id] === 'NO_SHOW'
                                ? <Loader2 size={12} className="animate-spin" />
                                : <UserX size={13} />}
                              No Show
                            </button>
                          )}

                          {/* Cancel */}
                          {canCancel && (
                            <button
                              disabled={isBusy}
                              onClick={() => setConfirmCancel(appt.id)}
                              title="Cancel appointment"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold
                                bg-red-50 text-red-700 border border-red-200
                                hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                              <XCircle size={13} /> Cancel
                            </button>
                          )}

                          {/* Consult — visible to doctors when status = CONFIRMED */}
                          {canConsult && (
                            <button
                              onClick={() => navigate('/clinical', { state: { patientId: appt.patientId } })}
                              title="Open consultation"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold
                                bg-primary-600 text-white hover:bg-primary-700 transition-colors">
                              <Stethoscope size={13} /> Consult
                            </button>
                          )}

                          {/* Done/cancelled — no actions */}
                          {!canCheckIn && !canNoShow && !canCancel && !canConsult && (
                            <span className="text-xs text-gray-400 italic">—</span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Per-row error */}
                    {rowError && (
                      <tr>
                        <td colSpan={7} className="py-1 px-4">
                          <p className="text-xs text-red-600 flex items-center gap-1">
                            <AlertCircle size={11} /> {rowError}
                          </p>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {data?.pagination && data.pagination.pages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
            <p className="text-sm text-gray-500">{data.pagination.total} appointments</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}
                className="btn-secondary p-2"><ChevronLeft size={16} /></button>
              <span className="text-sm text-gray-600">Page {page} of {data.pagination.pages}</span>
              <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.pagination.pages}
                className="btn-secondary p-2"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
