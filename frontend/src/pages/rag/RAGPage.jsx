import React, { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ragAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Search, BookOpen, Upload, Loader2, AlertCircle, FileText, ChevronDown, ChevronUp } from 'lucide-react';

function QueryResult({ result }) {
  const [showCitations, setShowCitations] = useState(false);
  return (
    <div className="card border-l-4 border-primary-500">
      <div className="flex items-start gap-3 mb-3">
        <BookOpen size={18} className="text-primary-500 mt-0.5 shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-medium text-gray-500 mb-2">AI Response <span className="badge-info ml-2">{result.model_used}</span></p>
          <div className="prose prose-sm max-w-none">
            <p className="text-gray-800 leading-relaxed whitespace-pre-wrap">{result.answer}</p>
          </div>
        </div>
      </div>
      {result.citations?.length > 0 && (
        <div>
          <button onClick={() => setShowCitations(!showCitations)}
            className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 mt-3">
            {showCitations ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {result.citations.length} citation(s)
          </button>
          {showCitations && (
            <div className="mt-2 space-y-2">
              {result.citations.map((c, i) => (
                <div key={i} className="bg-gray-50 rounded p-3 text-xs text-gray-600">
                  <p className="font-medium mb-1">Source: {c.documentId?.substring(0, 8) || 'Unknown'}</p>
                  {c.excerpt && <p className="italic">{c.excerpt}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-gray-400 mt-3">Latency: {result.latency_ms}ms</p>
    </div>
  );
}

export default function RAGPage() {
  const { hasRole } = useAuth();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [uploadMode, setUploadMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState('');
  const fileRef = useRef();

  const { data: docs } = useQuery({
    queryKey: ['rag-docs'],
    queryFn: () => ragAPI.listDocuments({ limit: 10 }),
    enabled: hasRole('Admin', 'Senior Doctor'),
  });

  const handleQuery = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await ragAPI.query(query, 5);
      setResult(res);
    } catch (err) {
      setError(err.response?.data?.error || 'Query failed. The AI service may be unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    const form = e.target;
    setUploading(true); setError(''); setUploadSuccess('');
    try {
      const formData = new FormData(form);
      await ragAPI.uploadDocument(formData);
      setUploadSuccess('Document uploaded and queued for embedding.');
      form.reset();
      setUploadMode(false);
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const sampleQueries = [
    'What are the first-line treatments for hypertension?',
    'What are the diagnostic criteria for Type 2 diabetes?',
    'When should a patient be referred to a cardiologist?',
    'What are the contraindications for metformin?',
  ];

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <BookOpen size={24} className="text-primary-600" /> Clinical Knowledge Base
          </h1>
          <p className="text-gray-500 text-sm mt-1">AI-powered search across clinical guidelines and protocols</p>
        </div>
        {hasRole('Admin', 'Senior Doctor') && (
          <button onClick={() => setUploadMode(!uploadMode)} className="btn-secondary flex items-center gap-2 text-sm">
            <Upload size={14} /> {uploadMode ? 'Cancel Upload' : 'Upload Guideline'}
          </button>
        )}
      </div>

      {/* Upload form */}
      {uploadMode && hasRole('Admin', 'Senior Doctor') && (
        <div className="card">
          <h2 className="font-semibold mb-4">Upload Clinical Guideline</h2>
          {uploadSuccess && <div className="flex items-center gap-2 bg-success-100 text-success-700 p-3 rounded-lg mb-3 text-sm">{uploadSuccess}</div>}
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="form-label">Title *</label>
                <input name="title" required className="form-input" placeholder="Guideline title..." />
              </div>
              <div>
                <label className="form-label">Source *</label>
                <input name="source" required className="form-input" placeholder="e.g. AHA, ADA, WHO..." />
              </div>
              <div>
                <label className="form-label">Category</label>
                <select name="category" className="form-input">
                  {['GENERAL', 'CARDIOLOGY', 'ENDOCRINOLOGY', 'ONCOLOGY', 'NEUROLOGY', 'PEDIATRICS', 'EMERGENCY', 'OTHER'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Version</label>
                <input name="version" className="form-input" placeholder="e.g. 2024.1" />
              </div>
            </div>
            <div>
              <label className="form-label">Content (paste text or upload file)</label>
              <textarea name="contentText" rows={5} className="form-input font-mono text-sm"
                placeholder="Paste guideline content here..." />
            </div>
            <div>
              <label className="form-label">Or upload PDF/TXT file</label>
              <input type="file" name="file" accept=".pdf,.txt,.md" className="form-input" />
            </div>
            <div className="flex gap-3">
              <button type="submit" disabled={uploading} className="btn-primary text-sm flex items-center gap-2">
                {uploading ? <><Loader2 size={14} className="animate-spin" />Uploading...</> : <><Upload size={14} />Upload Document</>}
              </button>
            </div>
          </form>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg text-sm">
          <AlertCircle size={16} />{error}
        </div>
      )}

      {/* Query interface */}
      <div className="card">
        <form onSubmit={handleQuery} className="space-y-4">
          <div>
            <label className="form-label text-base font-semibold">Ask a Clinical Question</label>
            <div className="flex gap-3">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. First-line treatment for hypertension in diabetic patients..."
                  className="form-input pl-9"
                />
              </div>
              <button type="submit" disabled={loading || !query.trim()} className="btn-primary flex items-center gap-2 whitespace-nowrap">
                {loading ? <><Loader2 size={16} className="animate-spin" />Searching...</> : <><Search size={14} />Ask AI</>}
              </button>
            </div>
          </div>

          {/* Sample queries */}
          <div>
            <p className="text-xs text-gray-500 mb-2">Sample questions:</p>
            <div className="flex flex-wrap gap-2">
              {sampleQueries.map((q) => (
                <button key={q} type="button" onClick={() => setQuery(q)}
                  className="text-xs bg-gray-100 hover:bg-primary-100 hover:text-primary-700 text-gray-600 px-3 py-1.5 rounded-full transition-colors">
                  {q}
                </button>
              ))}
            </div>
          </div>
        </form>

        <div className="mt-2 pt-3 border-t">
          <p className="text-xs text-gray-400 flex items-center gap-1">
            <AlertCircle size={12} className="text-warning-500" />
            AI responses are for clinical decision support only. Always apply clinical judgment.
          </p>
        </div>
      </div>

      {/* Result */}
      {loading && (
        <div className="card flex items-center gap-3 text-gray-500">
          <Loader2 className="animate-spin text-primary-500" size={20} />
          <span>Searching knowledge base and generating response...</span>
        </div>
      )}

      {result && !loading && <QueryResult result={result} />}

      {/* Available documents */}
      {docs?.data?.length > 0 && (
        <div className="card">
          <h3 className="font-semibold mb-3 flex items-center gap-2"><FileText size={16} />Loaded Guidelines ({docs.pagination.total})</h3>
          <div className="space-y-2">
            {docs.data.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between py-2 border-b last:border-0">
                <div>
                  <p className="text-sm font-medium">{doc.title}</p>
                  <p className="text-xs text-gray-400">{doc.source} {doc.version ? `• v${doc.version}` : ''} {doc.category ? `• ${doc.category}` : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400">{doc._count?.vectorEmbeddings || 0} chunks</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${doc.isActive ? 'bg-success-100 text-success-700' : 'bg-gray-100 text-gray-500'}`}>
                    {doc.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
