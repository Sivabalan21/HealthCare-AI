import React, { useState } from 'react';
import { Search, BookOpen, Loader2, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { ragAPI } from '../../api';

function QueryResult({ result }) {
  const [showCitations, setShowCitations] = useState(false);
  return (
    <div className="card border-l-4 border-primary-500">
      <div className="flex items-start gap-3 mb-3">
        <BookOpen size={18} className="text-primary-500 mt-0.5 shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-medium text-gray-500 mb-2">
            AI Response <span className="badge-info ml-2">{result.model_used}</span>
          </p>
          <p className="text-gray-800 leading-relaxed whitespace-pre-wrap">{result.answer}</p>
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

const SAMPLE_QUERIES = [
  'What are the first-line treatments for hypertension?',
  'What are the diagnostic criteria for Type 2 diabetes?',
  'When should a patient be referred to a cardiologist?',
  'What are the contraindications for metformin?',
  'How do you interpret elevated troponin levels?',
  'What are the warning signs of sepsis?',
];

export default function RAGPage() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <BookOpen size={24} className="text-primary-600" /> Clinical AI Guidance
        </h1>
        <p className="text-gray-500 text-sm mt-1">Ask clinical questions — AI answers based on medical knowledge</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-danger-100 text-danger-700 p-3 rounded-lg text-sm">
          <AlertCircle size={16} />{error}
        </div>
      )}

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
              <button type="submit" disabled={loading || !query.trim()}
                className="btn-primary flex items-center gap-2 whitespace-nowrap">
                {loading ? <><Loader2 size={16} className="animate-spin" />Thinking...</> : <><Search size={14} />Ask AI</>}
              </button>
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-2">Sample questions:</p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_QUERIES.map((q) => (
                <button key={q} type="button" onClick={() => setQuery(q)}
                  className="text-xs bg-gray-100 hover:bg-primary-100 hover:text-primary-700 text-gray-600 px-3 py-1.5 rounded-full transition-colors">
                  {q}
                </button>
              ))}
            </div>
          </div>
        </form>
        <div className="mt-3 pt-3 border-t">
          <p className="text-xs text-gray-400 flex items-center gap-1">
            <AlertCircle size={12} className="text-warning-500" />
            AI responses are for clinical decision support only. Always apply clinical judgment.
          </p>
        </div>
      </div>

      {loading && (
        <div className="card flex items-center gap-3 text-gray-500">
          <Loader2 className="animate-spin text-primary-500" size={20} />
          <span>Generating clinical guidance...</span>
        </div>
      )}

      {result && !loading && <QueryResult result={result} />}
    </div>
  );
}
