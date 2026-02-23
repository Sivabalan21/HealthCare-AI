import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { alertsAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { AlertTriangle, CheckCircle, XCircle, ChevronLeft, ChevronRight, Activity, Loader2 } from 'lucide-react';

const SEVERITY_STYLES = {
  CRITICAL: 'badge-critical',
  HIGH: 'bg-orange-100 text-orange-700 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
  MODERATE: 'badge-warning',
  LOW: 'badge-success',
};

const STATUS_STYLES = {
  ACTIVE: 'badge-critical',
  ACKNOWLEDGED: 'badge-warning',
  RESOLVED: 'badge-success',
};

export default function AlertsPage() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['alerts', page, severity, status],
    queryFn: () => alertsAPI.list({ page, limit: 20, severity: severity || undefined, status: status || undefined }),
  });

  const ackMutation = useMutation({
    mutationFn: ({ id, notes }) => alertsAPI.acknowledge(id, notes),
    onSuccess: () => { qc.invalidateQueries(['alerts']); setSelected(null); setNotes(''); },
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, notes }) => alertsAPI.resolve(id, notes),
    onSuccess: () => { qc.invalidateQueries(['alerts']); setSelected(null); setNotes(''); },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <AlertTriangle size={24} className="text-warning-500" /> Risk Alerts
        </h1>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="form-input w-auto">
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="ACKNOWLEDGED">Acknowledged</option>
          <option value="RESOLVED">Resolved</option>
        </select>
        <select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className="form-input w-auto">
          <option value="">All Severities</option>
          <option value="CRITICAL">Critical</option>
          <option value="HIGH">High</option>
          <option value="MODERATE">Moderate</option>
          <option value="LOW">Low</option>
        </select>
        <button onClick={() => { setStatus(''); setSeverity(''); setPage(1); }} className="btn-secondary text-sm">Clear</button>
      </div>

      {/* Action modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-semibold text-lg">Update Alert: {selected.title}</h3>
            <div>
              <label className="form-label">Notes (optional)</label>
              <textarea rows={3} className="form-input" value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="Add context or resolution notes..." />
            </div>
            <div className="flex gap-3">
              {selected.status === 'ACTIVE' && (
                <button onClick={() => ackMutation.mutate({ id: selected.id, notes })}
                  disabled={ackMutation.isPending}
                  className="btn-secondary flex items-center gap-2 text-sm">
                  {ackMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} className="text-warning-500" />}
                  Acknowledge
                </button>
              )}
              {hasRole('Doctor', 'Senior Doctor') && selected.status !== 'RESOLVED' && (
                <button onClick={() => resolveMutation.mutate({ id: selected.id, notes })}
                  disabled={resolveMutation.isPending}
                  className="btn-primary flex items-center gap-2 text-sm bg-success-600 hover:bg-success-700">
                  {resolveMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                  Resolve
                </button>
              )}
              <button onClick={() => { setSelected(null); setNotes(''); }} className="btn-secondary text-sm ml-auto">Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="card p-0">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Alert</th>
                <th>Patient</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Risk Score</th>
                <th>Factors</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">No alerts found.</td></tr>
              ) : data?.data?.map((alert) => (
                <tr key={alert.id}>
                  <td>
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={14} className={`mt-0.5 shrink-0 ${alert.severity === 'CRITICAL' ? 'text-danger-500' : 'text-warning-500'}`} />
                      <p className="font-medium text-sm">{alert.title}</p>
                    </div>
                    {alert.message && <p className="text-xs text-gray-400 mt-0.5 ml-5 line-clamp-1">{alert.message}</p>}
                  </td>
                  <td className="font-mono text-xs">{alert.patientId.substring(0, 8)}...</td>
                  <td><span className={SEVERITY_STYLES[alert.severity] || 'badge-info'}>{alert.severity}</span></td>
                  <td><span className={STATUS_STYLES[alert.status] || 'badge-info'}>{alert.status}</span></td>
                  <td>
                    {alert.riskScore ? (
                      <div className="flex items-center gap-1">
                        <Activity size={12} className="text-gray-400" />
                        <span className={`font-mono text-sm font-medium ${alert.riskScore.score >= 85 ? 'text-danger-600' : alert.riskScore.score >= 50 ? 'text-warning-600' : 'text-success-600'}`}>
                          {alert.riskScore.score.toFixed(1)}
                        </span>
                      </div>
                    ) : '—'}
                  </td>
                  <td>
                    {alert.riskScore?.factors ? (
                      <div className="text-xs text-gray-500 max-w-32">
                        {Object.keys(alert.riskScore.factors).slice(0, 2).join(', ')}
                        {Object.keys(alert.riskScore.factors).length > 2 && '...'}
                      </div>
                    ) : '—'}
                  </td>
                  <td className="text-xs whitespace-nowrap">{new Date(alert.createdAt).toLocaleDateString()}</td>
                  <td>
                    {alert.status !== 'RESOLVED' && (
                      <button onClick={() => setSelected(alert)}
                        className="text-primary-600 hover:text-primary-800 text-xs font-medium">
                        Update →
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pagination && (
          <div className="flex items-center justify-between px-6 py-4 border-t">
            <p className="text-sm text-gray-500">{data.pagination.total} alerts</p>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2"><ChevronLeft size={16} /></button>
              <span className="flex items-center px-3 text-sm text-gray-600">Page {page} of {data.pagination.pages}</span>
              <button onClick={() => setPage(p => p + 1)} disabled={page >= data.pagination.pages} className="btn-secondary p-2"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
