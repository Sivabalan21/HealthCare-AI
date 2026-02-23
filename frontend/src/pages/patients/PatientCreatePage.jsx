import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { patientAPI } from '../../api';
import { AlertCircle, CheckCircle2, Loader2, ArrowLeft } from 'lucide-react';

export default function PatientCreatePage() {
  const navigate = useNavigate();
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { register, handleSubmit, formState: { errors }, reset, watch } = useForm({
    defaultValues: { gender: 'MALE', bloodGroup: '' }
  });

  const onSubmit = async (data) => {
    setLoading(true);
    setError('');
    setSuccess(null);
    try {
      const payload = {
        firstName: data.firstName,
        lastName: data.lastName,
        dob: data.dob,
        gender: data.gender,
        phone: data.phone || undefined,
        email: data.email || undefined,
        address: data.address || undefined,
        bloodGroup: data.bloodGroup || undefined,
      };

      if (data.insuranceProvider) {
        payload.insurance = {
          provider: data.insuranceProvider,
          policyNumber: data.policyNumber,
          groupNumber: data.groupNumber,
          holderName: data.holderName || `${data.firstName} ${data.lastName}`,
          validUntil: data.validUntil || undefined,
        };
      }

      const res = await patientAPI.create(payload);
      setSuccess(res.patient);
      reset();
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.errors?.[0]?.message || 'Failed to create patient.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2">
          <ArrowLeft size={16} />
        </button>
        <h1 className="text-2xl font-bold text-gray-900">Register New Patient</h1>
      </div>

      {error && (
        <div className="flex items-center gap-3 bg-danger-100 text-danger-700 px-4 py-3 rounded-lg">
          <AlertCircle size={18} /><p className="text-sm">{error}</p>
        </div>
      )}

      {success && (
        <div className="bg-success-100 border border-success-500 rounded-lg p-4">
          <div className="flex items-center gap-2 text-success-700 font-semibold mb-2">
            <CheckCircle2 size={18} /> Patient registered successfully
          </div>
          <div className="text-sm text-gray-700 space-y-1">
            <p><strong>Name:</strong> {success.firstName} {success.lastName}</p>
            <p><strong>MRN:</strong> <span className="font-mono">{success.mrn}</span></p>
            <p><strong>ID:</strong> <span className="font-mono text-xs">{success.id}</span></p>
          </div>
          <button onClick={() => navigate(`/patients/${success.id}`)} className="btn-primary mt-3 text-sm">
            View Patient Record →
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Personal Information */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-800 mb-4">Personal Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">First Name *</label>
              <input className={`form-input ${errors.firstName ? 'border-danger-500' : ''}`}
                {...register('firstName', { required: 'First name is required', minLength: { value: 2, message: 'Min 2 characters' } })} />
              {errors.firstName && <p className="form-error">{errors.firstName.message}</p>}
            </div>
            <div>
              <label className="form-label">Last Name *</label>
              <input className={`form-input ${errors.lastName ? 'border-danger-500' : ''}`}
                {...register('lastName', { required: 'Last name is required', minLength: { value: 2, message: 'Min 2 characters' } })} />
              {errors.lastName && <p className="form-error">{errors.lastName.message}</p>}
            </div>
            <div>
              <label className="form-label">Date of Birth *</label>
              <input type="date" className={`form-input ${errors.dob ? 'border-danger-500' : ''}`}
                max={new Date().toISOString().split('T')[0]}
                {...register('dob', { required: 'Date of birth is required' })} />
              {errors.dob && <p className="form-error">{errors.dob.message}</p>}
            </div>
            <div>
              <label className="form-label">Gender *</label>
              <select className={`form-input ${errors.gender ? 'border-danger-500' : ''}`}
                {...register('gender', { required: 'Gender is required' })}>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="form-label">Blood Group</label>
              <select className="form-input" {...register('bloodGroup')}>
                <option value="">Unknown</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Phone Number</label>
              <input type="tel" className="form-input" placeholder="+1 (555) 000-0000"
                {...register('phone')} />
            </div>
            <div className="md:col-span-2">
              <label className="form-label">Email</label>
              <input type="email" className={`form-input ${errors.email ? 'border-danger-500' : ''}`}
                placeholder="patient@example.com"
                {...register('email', {
                  validate: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Valid email required'
                })} />
              {errors.email && <p className="form-error">{errors.email.message}</p>}
            </div>
            <div className="md:col-span-2">
              <label className="form-label">Address</label>
              <textarea rows={2} className="form-input" placeholder="Street, City, State, ZIP"
                {...register('address')} />
            </div>
          </div>
        </div>

        {/* Insurance (Optional) */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-800 mb-4">Insurance Details <span className="text-sm font-normal text-gray-400">(Optional)</span></h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Insurance Provider</label>
              <input className="form-input" placeholder="e.g. Blue Cross Blue Shield" {...register('insuranceProvider')} />
            </div>
            <div>
              <label className="form-label">Policy Number</label>
              <input className="form-input" {...register('policyNumber')} />
            </div>
            <div>
              <label className="form-label">Group Number</label>
              <input className="form-input" {...register('groupNumber')} />
            </div>
            <div>
              <label className="form-label">Policy Holder Name</label>
              <input className="form-input" {...register('holderName')} />
            </div>
            <div>
              <label className="form-label">Valid Until</label>
              <input type="date" className="form-input" {...register('validUntil')} />
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2">
            {loading ? <><Loader2 size={16} className="animate-spin" /> Registering...</> : 'Register Patient'}
          </button>
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  );
}
