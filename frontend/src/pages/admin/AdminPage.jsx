import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersAPI } from '../../api';
import { Users, ShieldCheck, FileText, Search, Lock, Unlock, Loader2, AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react';

function UsersTab() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', page, search],
    queryFn: () => usersAPI.list({ page, limit: 20, search: search || undefined }),
  });

  const unlockMutation = useMutation({
    mutationFn: usersAPI.unlock,
    onSuccess: () => qc.invalidateQueries(['admin-users']),
  });

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); setSearch(searchInput); setPage(1); }} className="flex gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search users..." className="form-input pl-8 text-sm" />
        </div>
        <button type="submit" className="btn-primary text-sm">Search</button>
        {search && <button type="button" onClick={() => { setSearch(''); setSearchInput(''); }} className="btn-secondary text-sm">Clear</button>}
      </form>

      <div className="table-container">
        <table className="table">
          <thead>
            <tr><th>User</th><th>Roles</th><th>Status</th><th>Last Login</th><th>Failed Logins</th><th>Actions</th></tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Loading...</td></tr>
            ) : data?.data?.map((user) => (
              <tr key={user.id}>
                <td>
                  <p className="font-medium">{user.firstName} {user.lastName}</p>
                  <p className="text-xs text-gray-400">{user.email}</p>
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {user.roles?.map((r) => <span key={r.id} className="badge-info text-xs">{r.name}</span>)}
                  </div>
                </td>
                <td>
                  <div className="flex flex-col gap-1">
                    <span className={user.isActive ? 'badge-success' : 'badge-critical'}>{user.isActive ? 'Active' : 'Inactive'}</span>
                    {user.isLocked && <span className="badge-critical flex items-center gap-1"><Lock size={10} />Locked</span>}
                  </div>
                </td>
                <td className="text-xs text-gray-400">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}</td>
                <td>
                  <span className={`text-sm font-medium ${user.failedLoginCount > 0 ? 'text-warning-600' : 'text-gray-400'}`}>
                    {user.failedLoginCount || 0}
                  </span>
                </td>
                <td>
                  {user.isLocked && (
                    <button onClick={() => unlockMutation.mutate(user.id)}
                      disabled={unlockMutation.isPending}
                      className="text-primary-600 hover:text-primary-800 text-xs flex items-center gap-1">
                      <Unlock size={12} /> Unlock
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data?.pagination && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{data.pagination.total} users</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2"><ChevronLeft size={16} /></button>
            <button onClick={() => setPage(p => p + 1)} disabled={page >= data.pagination.pages} className="btn-secondary p-2"><ChevronRight size={16} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

function RolesTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: usersAPI.listRoles,
  });

  return (
    <div className="space-y-4">
      {isLoading ? <p className="text-gray-400 text-sm">Loading...</p> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data?.data?.map((role) => (
            <div key={role.id} className="border rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold">{role.name}</h3>
                {role.isSystem && <span className="badge-info text-xs">System</span>}
              </div>
              {role.description && <p className="text-sm text-gray-500 mb-3">{role.description}</p>}
              {role.permissions?.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-600 mb-1">Permissions ({role.permissions.length}):</p>
                  <div className="flex flex-wrap gap-1">
                    {role.permissions.slice(0, 8).map((p) => (
                      <span key={p.id} className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{p.resource}:{p.action}</span>
                    ))}
                    {role.permissions.length > 8 && <span className="text-xs text-gray-400">+{role.permissions.length - 8} more</span>}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AuditLogsTab() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', page],
    queryFn: () => usersAPI.getAuditLogs({ page, limit: 50 }),
  });

  return (
    <div className="space-y-4">
      <div className="table-container">
        <table className="table">
          <thead>
            <tr><th>Action</th><th>Resource</th><th>User</th><th>IP</th><th>Timestamp</th></tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">Loading...</td></tr>
            ) : data?.data?.map((log) => (
              <tr key={log.id}>
                <td>
                  <span className={`text-xs px-2 py-0.5 rounded font-medium font-mono ${
                    log.action.includes('FAIL') || log.action.includes('LOCK') ? 'bg-danger-100 text-danger-700' :
                    log.action.includes('DELETE') ? 'bg-warning-100 text-warning-700' :
                    'bg-gray-100 text-gray-600'
                  }`}>
                    {log.action}
                  </span>
                </td>
                <td className="text-sm">{log.resource}{log.resourceId ? ` (${log.resourceId.substring(0, 8)}...)` : ''}</td>
                <td className="font-mono text-xs">{log.userId?.substring(0, 8)}...</td>
                <td className="text-xs text-gray-400 font-mono">{log.ipAddress || '—'}</td>
                <td className="text-xs text-gray-400 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.pagination && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{data.pagination.total} entries</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary p-2"><ChevronLeft size={16} /></button>
            <button onClick={() => setPage(p => p + 1)} disabled={page >= data.pagination.pages} className="btn-secondary p-2"><ChevronRight size={16} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  const [tab, setTab] = useState('users');

  const tabs = [
    { id: 'users', label: 'Users', icon: Users },
    { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Administration</h1>
        <p className="text-gray-500 text-sm mt-1">User management, roles, and system audit logs</p>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-6">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}>
              <t.icon size={15} />
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      <div className="card">
        {tab === 'users' && <UsersTab />}
        {tab === 'roles' && <RolesTab />}
        {tab === 'audit' && <AuditLogsTab />}
      </div>
    </div>
  );
}
