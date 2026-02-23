import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { labAPI } from '../../api';
import { Plus, ChevronLeft, ChevronRight, AlertTriangle, CheckCircle } from 'lucide-react';

const SEVERITY_STYLES = { CRITICAL: 'badge-critical', ABNORMAL: 'badge-warning', NORMAL: 'badge-success' };

export default function LabResultsPage() {
  const [page, setPage] = useState(1);
  const [severity, setSeverity] = useState('');
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['lab-results', page, severity],
    queryFn: () => labAPI.list({ page, limit: 20, severity: severity || undefined }),
  });

  const resolveMutation = useMutation({
    mutationFn: labAPI.resolveFlag,
    onSuccess: () => qc.invalidateQueries(['lab-results']),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Lab Results</h1>
        <Link to="/lab/submit" className="btn-primary flex items-center gap-2"><Plus size={16} /> Submit Result</Link>
      </div>

      <div className="flex gap-3">
        <select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className="form-input w-auto">
          <option value="">All Severities</option>
          <option value="CRITICAL">Critical</option>
          <option value="ABNORMAL">Abnormal</option>
          <option value="NORMAL">Normal</option>
        </select>
      </div>

      <div className="card p-0">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr><th>Test</th><th>Value</th><th>Reference</th><th>Severity</th><th>Collected</th><th>Patient</th><th>Flags</th></tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">No lab results found.</td></tr>
              ) : data?.data?.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.testName}</td>
                  <td className="font-mono">{r.value} {r.unit}</td>
                  <td className="text-gray-400 text-xs">{r.referenceRange || '—'}</td>
                  <td><span className={SEVERITY_STYLES[r.severity]}>{r.severity}</span></td>
                  <td className="text-xs">{new Date(r.collectedAt).toLocaleString()}</td>
                  <td className="font-mono text-xs">{r.patientId.substring(0, 8)}...</td>
                  <td>
                    {r.labFlags?.filter((f) => !f.resolvedAt).map((flag) => (
                      <div key={flag.id} className="flex items-center gap-1">
                        <AlertTriangle size={12} className="text-warning-500" />
                        <span className="text-xs text-warning-700">{flag.flagType}</span>
                        <button onClick={() => resolveMutation.mutate(flag.id)}
                          className="text-xs text-primary-600 hover:underline ml-1">Resolve</button>
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pagination && (
          <div className="flex items-center justify-between px-6 py-4 border-t">
            <p className="text-sm text-gray-500">{data.pagination.total} results</p>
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
