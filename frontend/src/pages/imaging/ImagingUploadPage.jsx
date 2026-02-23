import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { imagingAPI } from '../../api';
import { ArrowLeft, Upload, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export default function ImagingUploadPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const { register, handleSubmit, formState: { errors }, reset, watch } = useForm();

  const onSubmit = async (data) => {
    setLoading(true); setError(''); setResult(null);
    try {
      const formData = new FormData();
      formData.append('image', data.image[0]);
      formData.append('patientId', data.patientId);
      formData.append('imageType', data.imageType);
      if (data.bodyPart) formData.append('bodyPart', data.bodyPart);
      if (data.studyDate) formData.append('studyDate', new Date(data.studyDate).toISOString());
      if (data.notes) formData.append('notes', data.notes);
      const res = await imagingAPI.upload(formData);
      setResult(res.image);
      reset();
      setPreview(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => setPreview(ev.target.result);
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="max-w-lg space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary p-2"><ArrowLeft size={16} /></button>
        <h1 className="text-2xl font-bold text-gray-900">Upload Medical Image</h1>
      </div>

      {error && <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg"><AlertCircle size={16} />{error}</div>}
      {result && (
        <div className="bg-success-100 border border-success-500 p-4 rounded-lg">
          <div className="flex items-center gap-2 text-success-700 font-semibold"><CheckCircle2 size={18} />Image uploaded successfully</div>
          <p className="text-sm mt-1">Image ID: <span className="font-mono text-xs">{result.id}</span></p>
          <button onClick={() => navigate('/imaging')} className="btn-primary mt-3 text-sm">View All Images →</button>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="card space-y-4">
        <div>
          <label className="form-label">Image File * <span className="text-xs text-gray-400">(JPEG, PNG, WebP, DICOM)</span></label>
          <div className={`border-2 border-dashed rounded-lg p-6 text-center ${errors.image ? 'border-danger-400' : 'border-gray-300'}`}>
            {preview ? (
              <img src={preview} alt="Preview" className="max-h-40 mx-auto rounded mb-2 object-contain" />
            ) : (
              <Upload size={32} className="mx-auto text-gray-300 mb-2" />
            )}
            <input type="file" accept="image/jpeg,image/png,image/webp"
              className="hidden" id="file-upload"
              {...register('image', { required: 'Image file required', onChange: handleFileChange })} />
            <label htmlFor="file-upload" className="cursor-pointer text-primary-600 hover:underline text-sm">
              {preview ? 'Change image' : 'Click to select image'}
            </label>
          </div>
          {errors.image && <p className="form-error">{errors.image.message}</p>}
        </div>

        <div>
          <label className="form-label">Patient ID *</label>
          <input className={`form-input ${errors.patientId ? 'border-danger-500' : ''}`}
            placeholder="Patient UUID"
            {...register('patientId', { required: 'Patient ID required' })} />
          {errors.patientId && <p className="form-error">{errors.patientId.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="form-label">Image Type</label>
            <select className="form-input" {...register('imageType')}>
              {['XRAY', 'MRI', 'CT', 'ULTRASOUND', 'MAMMOGRAM', 'PET', 'OTHER'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="form-label">Body Part</label>
            <input className="form-input" placeholder="e.g. Chest, Brain, Knee" {...register('bodyPart')} />
          </div>
        </div>

        <div>
          <label className="form-label">Study Date</label>
          <input type="date" className="form-input" {...register('studyDate')} />
        </div>

        <div>
          <label className="form-label">Notes</label>
          <textarea rows={2} className="form-input" placeholder="Clinical context, findings..." {...register('notes')} />
        </div>

        <div className="flex gap-3">
          <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2">
            {loading ? <><Loader2 size={16} className="animate-spin" />Uploading...</> : <><Upload size={14} />Upload Image</>}
          </button>
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  );
}
