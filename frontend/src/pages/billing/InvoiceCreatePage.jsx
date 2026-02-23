import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm, useFieldArray } from 'react-hook-form';
import { billingAPI } from '../../api';
import { ArrowLeft, Plus, Trash2, AlertCircle, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';

export default function InvoiceCreatePage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const { register, handleSubmit, control, watch, formState: { errors } } = useForm({
    defaultValues: { lineItems: [{ description: '', unitPrice: '', quantity: 1 }] }
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'lineItems' });
  const lineItems = watch('lineItems');

  const subtotal = lineItems.reduce((sum, item) => {
    const price = parseFloat(item.unitPrice) || 0;
    const qty = parseInt(item.quantity) || 0;
    return sum + (price * qty);
  }, 0);

  const APPROVAL_THRESHOLD = 10000;

  const onSubmit = async (data) => {
    setLoading(true); setError(''); setResult(null);
    try {
      const payload = {
        patientId: data.patientId,
        lineItems: data.lineItems.map((item) => ({
          description: item.description,
          unitPrice: parseFloat(item.unitPrice),
          quantity: parseInt(item.quantity),
        })),
        taxAmount: parseFloat(data.taxAmount) || 0,
        dueDate: data.dueDate ? new Date(data.dueDate).toISOString() : undefined,
        isManualOverride: data.isManualOverride,
        overrideReason: data.overrideReason,
      };
      const res = await billingAPI.createInvoice(payload);
      setResult(res);
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.errors?.[0]?.message || 'Failed to create invoice.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <h1 className="text-2xl font-bold text-gray-900">Create Invoice</h1>
      </div>

      {error && <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg text-sm"><AlertCircle size={16} />{error}</div>}

      {result && (
        <div className={`p-4 rounded-lg border ${result.requiresApproval ? 'bg-warning-100 border-warning-400' : 'bg-success-100 border-success-400'}`}>
          <div className="flex items-center gap-2 font-semibold mb-2">
            {result.requiresApproval ? <AlertTriangle size={18} className="text-warning-600" /> : <CheckCircle2 size={18} className="text-success-600" />}
            {result.message}
          </div>
          <p className="text-sm">Total: <span className="font-mono font-bold">${result.invoice?.totalAmount?.toFixed(2)}</span></p>
          {result.requiresApproval && <p className="text-sm text-warning-700 mt-1">⚠️ Approval required — awaiting senior doctor/admin review</p>}
          <button onClick={() => navigate('/billing')} className="btn-primary mt-3 text-sm">View All Invoices →</button>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="card space-y-4">
          <div>
            <label className="form-label">Patient ID *</label>
            <input className={`form-input ${errors.patientId ? 'border-danger-500' : ''}`}
              placeholder="Patient UUID"
              {...register('patientId', { required: 'Patient ID required' })} />
            {errors.patientId && <p className="form-error">{errors.patientId.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="form-label mb-0">Line Items *</label>
              <button type="button" onClick={() => append({ description: '', unitPrice: '', quantity: 1 })}
                className="btn-secondary text-xs flex items-center gap-1"><Plus size={12} />Add Item</button>
            </div>
            <div className="space-y-3">
              {fields.map((field, index) => (
                <div key={field.id} className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-6">
                    <input placeholder="Description *" className="form-input text-sm"
                      {...register(`lineItems.${index}.description`, { required: true })} />
                  </div>
                  <div className="col-span-3">
                    <input type="number" step="0.01" placeholder="Unit Price *" className="form-input text-sm"
                      {...register(`lineItems.${index}.unitPrice`, { required: true, min: 0 })} />
                  </div>
                  <div className="col-span-2">
                    <input type="number" placeholder="Qty" className="form-input text-sm"
                      {...register(`lineItems.${index}.quantity`, { required: true, min: 1 })} />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    {fields.length > 1 && (
                      <button type="button" onClick={() => remove(index)} className="text-danger-400 hover:text-danger-600 p-2">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="form-label">Tax Amount</label>
              <input type="number" step="0.01" className="form-input" placeholder="0.00" {...register('taxAmount')} />
            </div>
            <div>
              <label className="form-label">Due Date</label>
              <input type="date" className="form-input" {...register('dueDate')} />
            </div>
          </div>

          {/* Subtotal preview */}
          <div className="bg-gray-50 rounded-lg p-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-600">Subtotal:</span><span className="font-mono">${subtotal.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-gray-600">Tax:</span><span className="font-mono">${(parseFloat(watch('taxAmount')) || 0).toFixed(2)}</span></div>
            <div className="flex justify-between font-semibold text-base border-t pt-2">
              <span>Total:</span>
              <span className={`font-mono ${subtotal > APPROVAL_THRESHOLD ? 'text-warning-600' : ''}`}>
                ${(subtotal + (parseFloat(watch('taxAmount')) || 0)).toFixed(2)}
              </span>
            </div>
            {subtotal > APPROVAL_THRESHOLD && (
              <p className="text-warning-600 text-xs flex items-center gap-1"><AlertTriangle size={12} />Total exceeds ${APPROVAL_THRESHOLD.toLocaleString()} — approval required</p>
            )}
          </div>

          <div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="rounded" {...register('isManualOverride')} />
              <span className="form-label mb-0">Manual Override (requires approval)</span>
            </label>
          </div>

          {watch('isManualOverride') && (
            <div>
              <label className="form-label">Override Reason *</label>
              <textarea rows={2} className="form-input" placeholder="Reason for manual override..."
                {...register('overrideReason', { required: watch('isManualOverride') })} />
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2">
            {loading ? <><Loader2 size={16} className="animate-spin" />Creating...</> : 'Create Invoice'}
          </button>
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  );
}
