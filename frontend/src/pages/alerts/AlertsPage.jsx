import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { alertsAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  AlertTriangle, CheckCircle, XCircle, ChevronLeft, ChevronRight,
  Activity, Loader2, Bell, UserCheck, Calendar, ChevronDown, ChevronUp, Eye,
} from 'lucide-react';

const SEVERITY_STYLES = {
  CRITICAL: 'badge-critical',
  HIGH: 'bg-orange-100 text-orange-700 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
  MODERATE: 'badge-warning',
  LOW: 'badge-success',
};

const STATUS_STYLES = {
  OPEN: 'badge-critical',
  ACKNOWLEDGED: 'badge-warning',
  RESOLVED: 'badge-success',
};

function AlertRow({ alert, onAction }) {
  const [expanded, setExpanded] = useState(false);
  const currentStatus = alert.alertStatus?.[0]?.status || alert.status || 'OPEN';
  const factors = alert.riskScore?.factors || alert.metadata?.factors || {};
  const imagingRisks = alert.metadata?.imagingRisks || [];
  const labSummary = alert.metadata?.labSummary || [];
  const missedFollowups = alert.metadata?.missedFollowups || 0;

  return (
    <>
      <tr className={alert.severity === 'CRITICAL' ? 'bg-red-50' : alert.severity === 'HIGH' ? 'bg-orange-50' : ''}>
        <td>
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className={`mt-0.5 shrink-0 ${alert.severity === 'CRITICAL' || alert.severity === 'HIGH' ? 'text-danger-500' : 'text-warning-500'}`} />
            <div>
              <p className="font-medium text-sm">{alert.title}</p>
              {alert.description && <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">{alert.description}</p>}
            </div>
          </div>
        </td>
        <td className="font-mono text-xs">{alert.patientId?.substring(0, 8)}...</td>
        <td><span className={SEVERITY_STYLES[alert.severity] || 'badge-info'}>{alert.severity}</span></td>
        <td><span className={STATUS_STYLES[currentStatus] || 'badge-info'}>{currentStatus}</span></td>
        <td>
          {alert.riskScore ? (
            <div className="flex items-center gap-1">
              <Activity size={12} className="text-gray-400" />
              <span className={`font-mono text-sm font-medium ${alert.riskScore.score >= 85 ? 'text-danger-600' : alert.riskScore.score >= 50 ? 'text-warning-600' : 'text-success-600'}`}>
                {alert.riskScore.score?.toFixed(1)}
              </span>
            </div>
          ) : '—'}
        </td>
        <td className="text-xs whitespace-nowrap">{new Date(alert.createdAt).toLocaleDateString()}</td>
        <td>
          <div className="flex items-center gap-1">
            <button onClick={() => setExpanded(!expanded)}
              className="text-gray-400 hover:text-primary-600 p-1 rounded hover:bg-primary-50 transition-colors" title="View details">
              {expanded ? <ChevronUp size={14} /> : <Eye size={14} />}
            </button>
            {currentStatus !== 'RESOLVED' && (
              <button onClick={() => onAction(alert, currentStatus)}
                className="text-primary-600 hover:text-primary-800 text-xs font-medium whitespace-nowrap">
                Update →
              </button>
            )}
          </div>
        </td>
      </tr>

      {/* Expanded detail row */}
      {expanded && (
        <tr className="bg-gray-50">
          <td colSpan={7} className="px-6 py-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              {/* Risk Factors */}
              {Object.keys(factors).length > 0 && (
                <div>
                  <p className="font-semibold text-gray-700 mb-2">Risk Factors</p>
                  <ul className="space-y-1">
                    {Object.values(factors).map((v, i) => (
                      <li key={i} className="text-xs text-gray-600 flex items-start gap-1">
                        <span className="text-warning-500 mt-0.5">•</span>{v}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Lab Summary */}
              {labSummary.length > 0 && (
                <div>
                  <p className="font-semibold text-gray-700 mb-2">Lab Flags</p>
                  <ul className="space-y-1">
                    {labSummary.map((l, i) => (
                      <li key={i} className={`text-xs flex items-center gap-1 ${l.severity === 'CRITICAL' ? 'text-danger-700 font-medium' : l.severity === 'ABNORMAL' ? 'text-warning-700' : 'text-gray-600'}`}>
                        <span>{l.severity === 'CRITICAL' ? '🔴' : l.severity === 'ABNORMAL' ? '🟡' : '🟢'}</span>
                        {l.test}: {l.severity}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Imaging Risks */}
              {imagingRisks.length > 0 && (
                <div>
                  <p className="font-semibold text-gray-700 mb-2">Imaging Findings</p>
                  <ul className="space-y-1">
                    {imagingRisks.map((ir, i) => (
                      <li key={i} className={`text-xs ${['HIGH','CRITICAL'].includes(ir.riskLevel) ? 'text-danger-700 font-medium' : 'text-gray-600'}`}>
                        {ir.modality} {ir.bodyRegion}: <span className="font-mono">{ir.riskLevel}</span>
                        {ir.criticalFindings && <span className="block text-danger-600 mt-0.5">⚠ {ir.criticalFindings}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {missedFollowups > 0 && (
                <div>
                  <p className="font-semibold text-gray-700 mb-1">Missed Follow-ups</p>
                  <p className="text-xs text-warning-700">{missedFollowups} overdue consultation(s)</p>
                </div>
              )}
            </div>

            {/* Actionable Buttons */}
            {currentStatus !== 'RESOLVED' && (
              <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-gray-200">
                <p className="text-xs text-gray-500 w-full mb-1 font-medium">Actions:</p>
                <button
                  onClick={() => alert('Notification sent to patient. (Integrate with SMS/Email service)')}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200 transition-colors font-medium">
                  <Bell size={12} /> Notify Patient
                </button>
                <button
                  onClick={() => onAction(alert, currentStatus)}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-orange-100 text-orange-700 hover:bg-orange-200 transition-colors font-medium">
                  <UserCheck size={12} /> Flag for Doctor Review
                </button>
                <button
                  onClick={() => alert('Redirecting to appointment booking... (Wire up to /appointments/new?patientId=' + alert.patientId + ')')}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-green-100 text-green-700 hover:bg-green-200 transition-colors font-medium">
                  <Calendar size={12} /> Schedule Follow-up
                </button>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

export default function AlertsPage() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [selected, setSelected] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState('OPEN');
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

  const openCount = data?.data?.filter((a) => (a.alertStatus?.[0]?.status || a.status) === 'OPEN').length || 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <AlertTriangle size={24} className="text-warning-500" /> Risk Alerts
          </h1>
          {openCount > 0 && (
            <p className="text-sm text-danger-600 mt-1 font-medium">
              {openCount} open alert{openCount > 1 ? 's' : ''} requiring attention
            </p>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="form-input w-auto">
          <option value="">All Statuses</option>
          <option value="OPEN">Open</option>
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

      {/* Update modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-semibold text-lg">Update Alert</h3>
            <p className="text-sm text-gray-600">{selected.title}</p>
            <div>
              <label className="form-label">Notes (optional)</label>
              <textarea rows={3} className="form-input" value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="Add context or resolution notes..." />
            </div>
            <div className="flex gap-3 flex-wrap">
              {selectedStatus === 'OPEN' && (
                <button onClick={() => ackMutation.mutate({ id: selected.id, notes })}
                  disabled={ackMutation.isPending}
                  className="btn-secondary flex items-center gap-2 text-sm">
                  {ackMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} className="text-warning-500" />}
                  Acknowledge
                </button>
              )}
              {hasRole('Doctor', 'Senior Doctor', 'Admin') && selectedStatus !== 'RESOLVED' && (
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
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400"><Loader2 className="animate-spin inline" size={20} /></td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">No alerts found.</td></tr>
              ) : data?.data?.map((alert) => (
                <AlertRow key={alert.id} alert={alert}
                  onAction={(a, s) => { setSelected(a); setSelectedStatus(s); setNotes(''); }} />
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
