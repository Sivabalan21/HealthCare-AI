import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { labAPI } from '../../api';
import { ArrowLeft, AlertCircle, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';

export default function LabSubmitPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const { register, handleSubmit, formState: { errors }, reset } = useForm();

  const onSubmit = async (data) => {
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await labAPI.submit({
        patientId: data.patientId,
        testName: data.testName,
        value: parseFloat(data.value),
        unit: data.unit,
        referenceRange: data.referenceRange,
        collectedAt: new Date(data.collectedAt).toISOString(),
        notes: data.notes,
      });
      setResult(res);
      reset();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to submit lab result.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <h1 className="text-2xl font-bold text-gray-900">Submit Lab Result</h1>
      </div>

      {error && <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg"><AlertCircle size={16} />{error}</div>}

      {result && (
        <div className={`p-4 rounded-lg border ${result.severity === 'CRITICAL' ? 'bg-danger-100 border-danger-400' : result.severity === 'ABNORMAL' ? 'bg-warning-100 border-warning-400' : 'bg-success-100 border-success-400'}`}>
          <div className="flex items-center gap-2 font-semibold mb-2">
            {result.severity === 'CRITICAL' ? <AlertTriangle className="text-danger-600" size={18} /> : <CheckCircle2 className="text-success-600" size={18} />}
            Result Submitted — Severity: {result.severity}
          </div>
          {result.severity === 'CRITICAL' && <p className="text-sm text-danger-700">⚠️ Critical value detected. Approval escalation triggered: {result.labResult?.approvalStatus}</p>}
          <p className="text-sm mt-1">Lab Result ID: <span className="font-mono text-xs">{result.labResult?.id}</span></p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="card space-y-4">
        <div>
          <label className="form-label">Patient ID *</label>
          <input className={`form-input ${errors.patientId ? 'border-danger-500' : ''}`}
            placeholder="Patient UUID"
            {...register('patientId', { required: 'Patient ID required' })} />
          {errors.patientId && <p className="form-error">{errors.patientId.message}</p>}
        </div>
        <div>
          <label className="form-label">Test Name *</label>
          <input className={`form-input ${errors.testName ? 'border-danger-500' : ''}`}
            placeholder="e.g. Hemoglobin, Glucose"
            {...register('testName', { required: 'Test name required' })} />
          {errors.testName && <p className="form-error">{errors.testName.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="form-label">Value *</label>
            <input type="number" step="any" className={`form-input ${errors.value ? 'border-danger-500' : ''}`}
              {...register('value', { required: 'Value required' })} />
            {errors.value && <p className="form-error">{errors.value.message}</p>}
          </div>
          <div>
            <label className="form-label">Unit</label>
            <input className="form-input" placeholder="e.g. g/dL" {...register('unit')} />
          </div>
        </div>
        <div>
          <label className="form-label">Reference Range</label>
          <input className="form-input" placeholder="e.g. 12.0–17.5" {...register('referenceRange')} />
        </div>
        <div>
          <label className="form-label">Collection Date *</label>
          <input type="datetime-local" className={`form-input ${errors.collectedAt ? 'border-danger-500' : ''}`}
            {...register('collectedAt', { required: 'Collection date required' })} />
          {errors.collectedAt && <p className="form-error">{errors.collectedAt.message}</p>}
        </div>
        <div>
          <label className="form-label">Notes</label>
          <textarea rows={2} className="form-input" {...register('notes')} />
        </div>
        <div className="flex gap-3">
          <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2">
            {loading ? <><Loader2 size={16} className="animate-spin" />Submitting...</> : 'Submit Lab Result'}
          </button>
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  );
}
