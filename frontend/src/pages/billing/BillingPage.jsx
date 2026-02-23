import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { billingAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Plus, ChevronLeft, ChevronRight, DollarSign, AlertTriangle } from 'lucide-react';

const STATUS_COLORS = {
  DRAFT: 'badge-info',
  PENDING_APPROVAL: 'badge-warning',
  FINALIZED: 'bg-blue-100 text-blue-700 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
  PAID: 'badge-success',
  CANCELLED: 'badge-critical',
};

export default function BillingPage() {
  const { hasRole } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', page, status],
    queryFn: () => billingAPI.listInvoices({ page, limit: 20, status: status || undefined }),
  });

  const finalizeMutation = useMutation({
    mutationFn: billingAPI.finalizeInvoice,
    onSuccess: () => { qc.invalidateQueries(['invoices']); setSelected(null); },
  });

  const { data: claimsData } = useQuery({
    queryKey: ['claims'],
    queryFn: () => billingAPI.listClaims({ limit: 5 }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <DollarSign size={24} className="text-success-600" /> Billing & Claims
        </h1>
        {hasRole('Admin', 'Billing') && (
          <Link to="/billing/invoice/new" className="btn-primary flex items-center gap-2">
            <Plus size={16} /> New Invoice
          </Link>
        )}
      </div>

      {/* Finalize modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-semibold">Finalize Invoice?</h3>
            <p className="text-sm text-gray-600">Total: <span className="font-mono font-bold">${selected.totalAmount?.toFixed(2)}</span></p>
            <p className="text-xs text-gray-400">This will move the invoice from Draft to Finalized status.</p>
            <div className="flex gap-3">
              <button onClick={() => finalizeMutation.mutate(selected.id)}
                disabled={finalizeMutation.isPending}
                className="btn-primary text-sm flex-1">
                {finalizeMutation.isPending ? 'Finalizing...' : 'Confirm Finalize'}
              </button>
              <button onClick={() => setSelected(null)} className="btn-secondary text-sm">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card text-center">
          <p className="text-sm text-gray-500">Total Invoices</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{data?.pagination?.total ?? '—'}</p>
        </div>
        <div className="card text-center">
          <p className="text-sm text-gray-500">Pending Approval</p>
          <p className="text-2xl font-bold text-warning-600 mt-1">
            {data?.data?.filter(i => i.status === 'PENDING_APPROVAL').length ?? '—'}
          </p>
        </div>
        <div className="card text-center">
          <p className="text-sm text-gray-500">Open Claims</p>
          <p className="text-2xl font-bold text-primary-600 mt-1">{claimsData?.pagination?.total ?? '—'}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="form-input w-auto">
          <option value="">All Statuses</option>
          {['DRAFT', 'PENDING_APPROVAL', 'FINALIZED', 'PAID', 'CANCELLED'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {status && <button onClick={() => { setStatus(''); setPage(1); }} className="btn-secondary text-sm">Clear</button>}
      </div>

      {/* Invoices table */}
      <div className="card p-0">
        <div className="px-6 py-4 border-b">
          <h2 className="font-semibold">Invoices</h2>
        </div>
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice ID</th>
                <th>Patient</th>
                <th>Items</th>
                <th>Subtotal</th>
                <th>Tax</th>
                <th>Total</th>
                <th>Status</th>
                <th>Approval</th>
                <th>Created</th>
                {hasRole('Admin', 'Billing') && <th>Actions</th>}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={10} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={10} className="text-center py-8 text-gray-400">No invoices found.</td></tr>
              ) : data?.data?.map((inv) => (
                <tr key={inv.id}>
                  <td className="font-mono text-xs">{inv.id.substring(0, 8)}...</td>
                  <td className="font-mono text-xs">{inv.patientId.substring(0, 8)}...</td>
                  <td className="text-center">{inv.lineItems?.length || 0}</td>
                  <td className="font-mono">${parseFloat(inv.subtotal || 0).toFixed(2)}</td>
                  <td className="font-mono">${parseFloat(inv.taxAmount || 0).toFixed(2)}</td>
                  <td className="font-mono font-semibold">${parseFloat(inv.totalAmount || 0).toFixed(2)}</td>
                  <td><span className={STATUS_COLORS[inv.status] || 'badge-info'}>{inv.status}</span></td>
                  <td>
                    {inv.approvalStatus ? (
                      <span className={`text-xs ${inv.approvalStatus === 'APPROVED' ? 'text-success-600' : inv.approvalStatus === 'REJECTED' ? 'text-danger-600' : 'text-warning-600'}`}>
                        {inv.approvalStatus}
                      </span>
                    ) : '—'}
                    {inv.requiresApproval && inv.approvalStatus !== 'APPROVED' && (
                      <AlertTriangle size={12} className="text-warning-500 inline ml-1" title="Approval required" />
                    )}
                  </td>
                  <td className="text-xs text-gray-400">{new Date(inv.createdAt).toLocaleDateString()}</td>
                  {hasRole('Admin', 'Billing') && (
                    <td>
                      <div className="flex gap-2">
                        {inv.status === 'DRAFT' && (
                          <button onClick={() => setSelected(inv)}
                            className="text-primary-600 hover:text-primary-800 text-xs font-medium">
                            Finalize
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pagination && (
          <div className="flex items-center justify-between px-6 py-4 border-t">
            <p className="text-sm text-gray-500">{data.pagination.total} invoices</p>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2">
                <ChevronLeft size={16} />
              </button>
              <span className="flex items-center px-3 text-sm text-gray-600">Page {page} of {data.pagination.pages}</span>
              <button onClick={() => setPage(p => p + 1)} disabled={page >= data.pagination.pages} className="btn-secondary p-2">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recent Claims */}
      {claimsData?.data?.length > 0 && (
        <div className="card">
          <h2 className="font-semibold mb-4">Recent Claims</h2>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr><th>Claim ID</th><th>Invoice</th><th>Payer</th><th>Amount</th><th>Status</th><th>Submitted</th></tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {claimsData.data.map((claim) => (
                  <tr key={claim.id}>
                    <td className="font-mono text-xs">{claim.id.substring(0, 8)}...</td>
                    <td className="font-mono text-xs">{claim.invoiceId.substring(0, 8)}...</td>
                    <td>{claim.payerName || '—'}</td>
                    <td className="font-mono">${parseFloat(claim.claimAmount || 0).toFixed(2)}</td>
                    <td>
                      <span className={claim.status === 'PAID' ? 'badge-success' : claim.status === 'DENIED' ? 'badge-critical' : 'badge-info'}>
                        {claim.status}
                      </span>
                    </td>
                    <td className="text-xs">{new Date(claim.submittedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
