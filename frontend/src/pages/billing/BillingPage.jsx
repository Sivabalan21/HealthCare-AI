import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { billingAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Plus, ChevronLeft, ChevronRight, DollarSign, AlertTriangle, X, FileText, CreditCard, CheckCircle2, Clock, User } from 'lucide-react';

const STATUS_COLORS = {
  DRAFT: 'badge-info',
  PENDING_APPROVAL: 'badge-warning',
  FINALIZED: 'bg-blue-100 text-blue-700 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
  PAID: 'badge-success',
  CANCELLED: 'badge-critical',
};

// ─── Invoice Detail Modal ──────────────────────────────────────────────────────
function InvoiceDetailModal({ invoiceId, onClose }) {
  const { data: inv, isLoading } = useQuery({
    queryKey: ['invoice-detail', invoiceId],
    queryFn: () => billingAPI.getInvoice(invoiceId),
    enabled: !!invoiceId,
  });

  if (!invoiceId) return null;

  const lineItems = Array.isArray(inv?.lineItems) ? inv.lineItems : [];
  const payments  = Array.isArray(inv?.payments)  ? inv.payments  : [];
  const subtotal  = lineItems.reduce((s, li) => s + (li.unitPrice * li.quantity), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b sticky top-0 bg-white rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-green-100 rounded-xl flex items-center justify-center">
              <FileText size={16} className="text-green-600" />
            </div>
            <div>
              <p className="font-bold text-gray-900">Invoice Details</p>
              <p className="text-xs text-gray-400 font-mono">{invoiceId}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-gray-400 gap-2">
            <Clock size={16} className="animate-spin" /> Loading…
          </div>
        ) : inv ? (
          <div className="px-6 py-5 space-y-5">

            {/* Status row */}
            <div className="flex flex-wrap items-center gap-3">
              <span className={`${STATUS_COLORS[inv.status] || 'badge-info'} text-xs`}>{inv.status}</span>
              {inv.isManualOverride && (
                <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full border border-orange-200">Manual Override</span>
              )}
              {inv.requiresApproval && (
                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full border border-yellow-200 flex items-center gap-1">
                  <AlertTriangle size={10} /> Requires Approval
                </span>
              )}
              {inv.approvalStatus && (
                <span className={`text-xs px-2 py-0.5 rounded-full border ${inv.approvalStatus === 'APPROVED' ? 'bg-green-100 text-green-700 border-green-200' : inv.approvalStatus === 'REJECTED' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                  Approval: {inv.approvalStatus}
                </span>
              )}
            </div>

            {/* Patient + dates */}
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Patient', inv.patientName || inv.patientId?.substring(0, 8) + '…'],
                ['MRN', inv.patientMrn || '—'],
                ['Created', inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'],
                ['Due Date', inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'],
              ].map(([label, val]) => (
                <div key={label} className="bg-gray-50 rounded-xl p-3">
                  <p className="text-xs text-gray-400 mb-0.5">{label}</p>
                  <p className="text-sm font-semibold text-gray-800">{val}</p>
                </div>
              ))}
            </div>

            {/* Line Items */}
            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
                <FileText size={13} /> Line Items
              </h3>
              {lineItems.length === 0 ? (
                <p className="text-sm text-gray-400">No line items recorded.</p>
              ) : (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left px-4 py-2 text-xs text-gray-500 font-semibold">Description</th>
                        <th className="text-right px-4 py-2 text-xs text-gray-500 font-semibold">Qty</th>
                        <th className="text-right px-4 py-2 text-xs text-gray-500 font-semibold">Unit Price</th>
                        <th className="text-right px-4 py-2 text-xs text-gray-500 font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {lineItems.map((li, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="px-4 py-2.5">{li.description}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{li.quantity}</td>
                          <td className="px-4 py-2.5 text-right font-mono">${parseFloat(li.unitPrice).toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-medium">${(li.unitPrice * li.quantity).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Totals */}
            <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between text-gray-500"><span>Subtotal</span><span className="font-mono">${subtotal.toFixed(2)}</span></div>
              <div className="flex justify-between text-gray-500"><span>Tax</span><span className="font-mono">${parseFloat(inv.taxAmount || 0).toFixed(2)}</span></div>
              {inv.discountAmount > 0 && (
                <div className="flex justify-between text-green-600"><span>Discount</span><span className="font-mono">-${parseFloat(inv.discountAmount).toFixed(2)}</span></div>
              )}
              <div className="flex justify-between font-bold text-base border-t border-gray-200 pt-2">
                <span>Total</span>
                <span className="font-mono text-gray-900">${parseFloat(inv.totalAmount || 0).toFixed(2)}</span>
              </div>
            </div>

            {/* Override reason */}
            {inv.overrideReason && (
              <div className="bg-orange-50 border border-orange-100 rounded-xl p-3 text-sm">
                <p className="text-xs font-semibold text-orange-700 mb-1">Override Reason</p>
                <p className="text-gray-700">{inv.overrideReason}</p>
              </div>
            )}

            {/* Payments */}
            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
                <CreditCard size={13} /> Payments
              </h3>
              {payments.length === 0 ? (
                <p className="text-sm text-gray-400">No payments recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {payments.map((p, i) => (
                    <div key={i} className="flex items-center justify-between bg-green-50 border border-green-100 rounded-xl px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={14} className="text-green-500" />
                        <span className="text-sm font-medium">{p.paymentMethod || 'Payment'}</span>
                        {p.paidAt && <span className="text-xs text-gray-400">{new Date(p.paidAt).toLocaleDateString()}</span>}
                      </div>
                      <span className="font-mono font-bold text-green-700">${parseFloat(p.amount).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        ) : (
          <p className="text-center py-12 text-gray-400">Invoice not found.</p>
        )}
      </div>
    </div>
  );
}

export default function BillingPage() {
  const { hasRole } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null);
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
                  <td>
                    <button onClick={() => setSelectedInvoiceId(inv.id)}
                      className="font-mono text-xs text-primary-600 hover:text-primary-800 hover:underline transition-colors">
                      {inv.id.substring(0, 8)}...
                    </button>
                  </td>
                  <td>
                    {inv.patientName
                      ? <Link to={`/patients/${inv.patientId}`} className="text-primary-600 hover:underline text-sm font-medium">{inv.patientName}</Link>
                      : <span className="font-mono text-xs text-gray-400">{inv.patientId.substring(0, 8)}...</span>
                    }
                    {inv.patientMrn && <p className="text-xs text-gray-400 font-mono">MRN: {inv.patientMrn}</p>}
                  </td>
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

      {/* Invoice Detail Modal */}
      {selectedInvoiceId && (
        <InvoiceDetailModal invoiceId={selectedInvoiceId} onClose={() => setSelectedInvoiceId(null)} />
      )}
    </div>
  );
}
