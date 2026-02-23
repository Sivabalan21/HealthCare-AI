import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { patientAPI } from '../../api';
import { Search, Plus, ChevronLeft, ChevronRight, User, AlertCircle } from 'lucide-react';

export default function PatientsListPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['patients', page, search],
    queryFn: () => patientAPI.list({ page, limit: 20, search: search || undefined }),
  });

  const handleSearch = (e) => {
    e.preventDefault();
    setSearch(searchInput);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Patients</h1>
        <Link to="/patients/new" className="btn-primary flex items-center gap-2">
          <Plus size={16} /> New Patient
        </Link>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, MRN, or email..."
            className="form-input pl-9"
          />
        </div>
        <button type="submit" className="btn-primary">Search</button>
        {search && <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }} className="btn-secondary">Clear</button>}
      </form>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 text-danger-700 bg-danger-100 p-4 rounded-lg">
          <AlertCircle size={16} /> {error.response?.data?.error || 'Failed to load patients.'}
        </div>
      )}

      {/* Table */}
      <div className="card p-0">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>MRN</th>
                <th>Blood Group</th>
                <th>Allergies</th>
                <th>Conditions</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : data?.data?.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">No patients found.</td></tr>
              ) : data?.data?.map((patient) => (
                <tr key={patient.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-primary-100 rounded-full flex items-center justify-center">
                        <User size={14} className="text-primary-600" />
                      </div>
                      <div>
                        <p className="font-medium">{patient.firstName} {patient.lastName}</p>
                        <p className="text-xs text-gray-400">{patient.email || 'No email'}</p>
                      </div>
                    </div>
                  </td>
                  <td><span className="font-mono text-xs bg-gray-100 px-2 py-0.5 rounded">{patient.mrn}</span></td>
                  <td>{patient.bloodGroup || '—'}</td>
                  <td>
                    <span className={patient.allergies?.length > 0 ? 'badge-warning' : 'text-gray-400 text-xs'}>
                      {patient.allergies?.length > 0 ? `${patient.allergies.length} allergy` : 'None'}
                    </span>
                  </td>
                  <td>
                    <span className={patient.chronicConditions?.length > 0 ? 'badge-info' : 'text-gray-400 text-xs'}>
                      {patient.chronicConditions?.length > 0 ? `${patient.chronicConditions.length} condition${patient.chronicConditions.length > 1 ? 's' : ''}` : 'None'}
                    </span>
                  </td>
                  <td>
                    <span className={patient.isActive ? 'badge-success' : 'badge-critical'}>
                      {patient.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <Link to={`/patients/${patient.id}`} className="text-primary-600 hover:text-primary-800 text-sm font-medium">
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data?.pagination && (
          <div className="flex items-center justify-between px-6 py-4 border-t">
            <p className="text-sm text-gray-500">
              Showing {((page - 1) * 20) + 1}–{Math.min(page * 20, data.pagination.total)} of {data.pagination.total}
            </p>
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
    </div>
  );
}
