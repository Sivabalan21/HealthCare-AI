import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { imagingAPI } from '../../api';
import { Plus, ChevronLeft, ChevronRight, Loader2, Activity } from 'lucide-react';

export default function ImagingPage() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['images', page],
    queryFn: () => imagingAPI.list({ page, limit: 20 }),
  });
  const analyzeMutation = useMutation({
    mutationFn: imagingAPI.analyze,
    onSuccess: () => qc.invalidateQueries(['images']),
  });
  const confirmMutation = useMutation({
    mutationFn: imagingAPI.confirm,
    onSuccess: () => qc.invalidateQueries(['images']),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Medical Imaging</h1>
        <Link to="/imaging/upload" className="btn-primary flex items-center gap-2"><Plus size={16} />Upload Image</Link>
      </div>
      <div className="card p-0">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr><th>Type</th><th>Body Part</th><th>Patient</th><th>Date</th><th>AI Analysis</th><th>Suspicious %</th><th>Confirmed</th><th>Actions</th></tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">No images uploaded.</td></tr>
              ) : data?.data?.map((img) => {
                const analysis = img.analysisResults?.[0];
                return (
                  <tr key={img.id}>
                    <td><span className="badge-info">{img.imageType}</span></td>
                    <td>{img.bodyPart || '—'}</td>
                    <td className="font-mono text-xs">{img.patientId.substring(0, 8)}...</td>
                    <td className="text-xs">{img.studyDate ? new Date(img.studyDate).toLocaleDateString() : new Date(img.createdAt).toLocaleDateString()}</td>
                    <td>{analysis ? 'Done' : 'Not analyzed'}</td>
                    <td>
                      {analysis ? (
                        <span className={`font-mono text-sm font-medium ${analysis.suspiciousProbability > 0.75 ? 'text-danger-600' : analysis.suspiciousProbability > 0.5 ? 'text-warning-600' : 'text-success-600'}`}>
                          {(analysis.suspiciousProbability * 100).toFixed(1)}%
                          {analysis.suspiciousProbability > 0.75 && <span className="ml-1 badge-critical">HIGH RISK</span>}
                        </span>
                      ) : '—'}
                    </td>
                    <td>{analysis?.isConfirmedByDoctor ? <span className="badge-success">Confirmed</span> : '—'}</td>
                    <td>
                      <div className="flex gap-2">
                        {!analysis && (
                          <button onClick={() => analyzeMutation.mutate(img.id)} disabled={analyzeMutation.isPending}
                            className="text-xs text-primary-600 hover:underline flex items-center gap-1">
                            {analyzeMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <Activity size={12} />}
                            Analyze
                          </button>
                        )}
                        {analysis && !analysis.isConfirmedByDoctor && (
                          <button onClick={() => confirmMutation.mutate(analysis.id)} className="text-xs text-success-600 hover:underline">Confirm</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data?.pagination && (
          <div className="flex items-center justify-between px-6 py-4 border-t">
            <p className="text-sm text-gray-500">{data.pagination.total} images</p>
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
