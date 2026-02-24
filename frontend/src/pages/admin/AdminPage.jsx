import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersAPI, doctorsAPI } from '../../api';
import {
  Users, ShieldCheck, FileText, Search, Lock, Unlock, Loader2,
  AlertCircle, ChevronLeft, ChevronRight, Plus, X, Stethoscope,
  CheckCircle2, Clock, Calendar, Eye, EyeOff
} from 'lucide-react';

const SPECIALTIES = [
  'General Medicine', 'Cardiology', 'Dermatology', 'Orthopedics',
  'Neurology', 'Gastroenterology', 'Psychiatry', 'Pediatrics',
  'Gynecology', 'Oncology', 'Endocrinology', 'Nephrology',
  'Pulmonology', 'Ophthalmology', 'ENT', 'Radiology',
  'Pathology', 'Anesthesiology', 'Emergency Medicine', 'Urology'
];
const ALL_ROLES = ['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing', 'Receptionist'];
const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5]; // Mon-Fri

// ── Create User Modal ─────────────────────────────────────────────────────────
function CreateUserModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', password: '', roleNames: ['Nurse']
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleRole = (role) => setForm((f) => ({
    ...f,
    roleNames: f.roleNames.includes(role)
      ? f.roleNames.filter((r) => r !== role)
      : [...f.roleNames, role],
  }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.firstName || !form.lastName || !form.email) {
      setError('First name, last name and email are required');
      return;
    }
    setLoading(true); setError('');
    try {
      const user = await usersAPI.create(form);
      onCreated(user);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to create user');
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Create New User</h2>
            <p className="text-xs text-gray-500 mt-0.5">Add a staff member, doctor, or admin</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="text-sm text-danger-600 bg-danger-50 border border-danger-200 p-3 rounded-lg flex items-center gap-2">
              <AlertCircle size={14} className="flex-shrink-0" />{error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">First Name *</label>
              <input className="form-input" value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            </div>
            <div>
              <label className="form-label">Last Name *</label>
              <input className="form-input" value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="form-label">Email *</label>
            <input type="email" className="form-input" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Password <span className="text-gray-400 font-normal">(default: ChangeMe@123)</span></label>
            <div className="relative">
              <input type={showPassword ? 'text' : 'password'} className="form-input pr-10"
                placeholder="Min 8 characters" value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <button type="button" onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
          <div>
            <label className="form-label">Assign Roles</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {ALL_ROLES.map((r) => (
                <button key={r} type="button" onClick={() => toggleRole(r)}
                  className={`px-3 py-1.5 text-xs rounded-full border font-medium transition-all
                    ${form.roleNames.includes(r)
                      ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                      : 'border-gray-300 text-gray-600 hover:border-primary-400 hover:text-primary-600'}`}>
                  {r}
                </button>
              ))}
            </div>
          </div>
          {(form.roleNames.includes('Doctor') || form.roleNames.includes('Senior Doctor')) && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
              <strong>Tip:</strong> After creating this doctor, click the "Profile" button in the users table to set their specialty and weekly availability schedule.
            </div>
          )}
          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2 flex-1 justify-center">
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Create User
            </button>
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Doctor Profile Modal ──────────────────────────────────────────────────────
function DoctorProfileModal({ user, onClose, onSaved }) {
  const [tab, setTab] = useState('profile');
  const [error, setError] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Profile state
  const [profile, setProfile] = useState({
    specialty: '', subSpecialty: '', qualifications: '', bio: '',
    consultationFee: 0, consultationDurationMinutes: 30,
    isAcceptingPatients: true, languages: '',
  });

  // Availability: one entry per day, with active flag
  const [availability, setAvailability] = useState(
    DAYS_FULL.map((_, i) => ({
      dayOfWeek: i,
      startTime: '09:00',
      endTime: '17:00',
      slotDuration: 30,
      active: DEFAULT_WORK_DAYS.includes(i),
    }))
  );

  // Load existing profile — React Query v5 (no onSuccess)
  const { data: existingProfile, isLoading: loadingProfile } = useQuery({
    queryKey: ['doctor-profile', user.id],
    queryFn: () => doctorsAPI.get(user.id),
    retry: false,
  });

  const { data: existingAvail, isLoading: loadingAvail } = useQuery({
    queryKey: ['doctor-availability', user.id],
    queryFn: () => doctorsAPI.getAvailability(user.id),
    retry: false,
  });

  // Sync existing data into state when loaded (React Query v5 way)
  useEffect(() => {
    if (existingProfile?.specialty) {
      setProfile({
        specialty: existingProfile.specialty || '',
        subSpecialty: existingProfile.sub_specialty || '',
        qualifications: existingProfile.qualifications || '',
        bio: existingProfile.bio || '',
        consultationFee: existingProfile.consultation_fee || 0,
        consultationDurationMinutes: existingProfile.consultation_duration_minutes || 30,
        isAcceptingPatients: existingProfile.is_accepting_patients !== false,
        languages: Array.isArray(existingProfile.languages)
          ? existingProfile.languages.join(', ')
          : (existingProfile.languages || ''),
      });
    }
  }, [existingProfile]);

  useEffect(() => {
    if (existingAvail?.data?.length) {
      const updated = DAYS_FULL.map((_, i) => ({
        dayOfWeek: i,
        startTime: '09:00',
        endTime: '17:00',
        slotDuration: 30,
        active: false,
      }));
      for (const row of existingAvail.data) {
        updated[row.day_of_week] = {
          dayOfWeek: row.day_of_week,
          startTime: (row.start_time || '09:00').slice(0, 5),
          endTime: (row.end_time || '17:00').slice(0, 5),
          slotDuration: row.slot_duration || 30,
          active: true,
        };
      }
      setAvailability(updated);
    }
  }, [existingAvail]);

  const handleSaveProfile = async () => {
    if (!profile.specialty) { setError('Specialty is required'); return; }
    setLoading(true); setError(''); setSaveMsg('');
    try {
      await doctorsAPI.upsertProfile(user.id, {
        ...profile,
        languages: profile.languages
          ? profile.languages.split(',').map((l) => l.trim()).filter(Boolean)
          : [],
      });
      setSaveMsg('Profile saved!');
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save profile');
    } finally { setLoading(false); }
  };

  const handleSaveAvailability = async () => {
    setLoading(true); setError(''); setSaveMsg('');
    try {
      const activeSlots = availability.filter((a) => a.active);
      if (!activeSlots.length) {
        setError('Please enable at least one working day');
        setLoading(false);
        return;
      }
      await doctorsAPI.setAvailability(user.id, { availability: activeSlots });
      setSaveMsg(`Availability saved! ${activeSlots.length} working day(s) set.`);
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save availability');
    } finally { setLoading(false); }
  };

  const updateAvail = (idx, field, value) => {
    setAvailability((prev) => {
      const a = [...prev];
      a[idx] = { ...a[idx], [field]: value };
      return a;
    });
  };

  const isLoadingData = loadingProfile || loadingAvail;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100 flex-shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Doctor Setup</h2>
            <p className="text-sm text-gray-500">Dr. {user.firstName} {user.lastName}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100">
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100 px-6 flex-shrink-0">
          {[
            { id: 'profile', label: 'Profile & Specialty', icon: Stethoscope },
            { id: 'availability', label: 'Schedule', icon: Calendar },
          ].map((t) => (
            <button key={t.id} onClick={() => { setTab(t.id); setError(''); setSaveMsg(''); }}
              className={`flex items-center gap-2 py-3 px-1 mr-6 text-sm border-b-2 transition-colors
                ${tab === t.id
                  ? 'border-primary-600 text-primary-600 font-medium'
                  : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <t.icon size={14} /> {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoadingData && (
            <div className="flex items-center gap-2 text-gray-400 text-sm py-4">
              <Loader2 size={16} className="animate-spin" /> Loading existing data...
            </div>
          )}

          {error && (
            <div className="text-sm text-danger-600 bg-danger-50 border border-danger-200 p-3 rounded-lg flex items-center gap-2">
              <AlertCircle size={14} className="flex-shrink-0" />{error}
            </div>
          )}
          {saveMsg && (
            <div className="text-sm text-success-700 bg-success-50 border border-success-200 p-3 rounded-lg flex items-center gap-2">
              <CheckCircle2 size={14} className="flex-shrink-0" />{saveMsg}
            </div>
          )}

          {/* ── Profile Tab ── */}
          {tab === 'profile' && (
            <>
              <div>
                <label className="form-label">Specialty *</label>
                <select className="form-input" value={profile.specialty}
                  onChange={(e) => setProfile({ ...profile, specialty: e.target.value })}>
                  <option value="">Select specialty...</option>
                  {SPECIALTIES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Sub-Specialty <span className="text-gray-400 font-normal">(optional)</span></label>
                <input className="form-input" placeholder="e.g. Interventional Cardiology"
                  value={profile.subSpecialty}
                  onChange={(e) => setProfile({ ...profile, subSpecialty: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Qualifications</label>
                <input className="form-input" placeholder="e.g. MBBS, MD, FRCS"
                  value={profile.qualifications}
                  onChange={(e) => setProfile({ ...profile, qualifications: e.target.value })} />
              </div>
              <div>
                <label className="form-label">Bio</label>
                <textarea rows={3} className="form-input" placeholder="Brief professional summary..."
                  value={profile.bio}
                  onChange={(e) => setProfile({ ...profile, bio: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="form-label">Consultation Fee ($)</label>
                  <input type="number" min={0} step={0.01} className="form-input"
                    value={profile.consultationFee}
                    onChange={(e) => setProfile({ ...profile, consultationFee: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="form-label">Slot Duration</label>
                  <select className="form-input" value={profile.consultationDurationMinutes}
                    onChange={(e) => setProfile({ ...profile, consultationDurationMinutes: parseInt(e.target.value) })}>
                    {[15, 20, 30, 45, 60].map((d) => (
                      <option key={d} value={d}>{d} minutes</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="form-label">Languages <span className="text-gray-400 font-normal">(comma-separated)</span></label>
                <input className="form-input" placeholder="e.g. English, Tamil, Hindi"
                  value={profile.languages}
                  onChange={(e) => setProfile({ ...profile, languages: e.target.value })} />
              </div>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={profile.isAcceptingPatients}
                  onChange={(e) => setProfile({ ...profile, isAcceptingPatients: e.target.checked })}
                  className="w-4 h-4 accent-primary-600" />
                <span className="text-sm text-gray-700">Accepting new patients</span>
              </label>
              <button onClick={handleSaveProfile} disabled={loading}
                className="btn-primary w-full flex items-center gap-2 justify-center">
                {loading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Save Profile
              </button>
            </>
          )}

          {/* ── Availability Tab ── */}
          {tab === 'availability' && (
            <>
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
                <strong>How it works:</strong> Enable working days and set hours. Time slots are auto-generated at booking time based on this schedule, minus already-booked appointments.
              </div>

              <div className="space-y-2">
                {availability.map((avail, idx) => (
                  <div key={idx}
                    className={`p-3 rounded-xl border transition-all
                      ${avail.active
                        ? 'border-primary-200 bg-primary-50'
                        : 'border-gray-200 bg-gray-50'}`}>
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <input type="checkbox" checked={avail.active}
                          onChange={(e) => updateAvail(idx, 'active', e.target.checked)}
                          className="w-4 h-4 accent-primary-600 flex-shrink-0" />
                        <span className={`text-sm font-medium w-20 ${avail.active ? 'text-primary-800' : 'text-gray-500'}`}>
                          {DAYS_FULL[idx]}
                        </span>
                      </label>

                      {avail.active && (
                        <div className="flex items-center gap-2 flex-1 flex-wrap">
                          <input type="time" value={avail.startTime}
                            onChange={(e) => updateAvail(idx, 'startTime', e.target.value)}
                            className="form-input text-sm py-1 px-2 w-28" />
                          <span className="text-gray-400 text-xs">to</span>
                          <input type="time" value={avail.endTime}
                            onChange={(e) => updateAvail(idx, 'endTime', e.target.value)}
                            className="form-input text-sm py-1 px-2 w-28" />
                          <select value={avail.slotDuration}
                            onChange={(e) => updateAvail(idx, 'slotDuration', parseInt(e.target.value))}
                            className="form-input text-sm py-1 px-2 w-24">
                            {[15, 20, 30, 45, 60].map((d) => (
                              <option key={d} value={d}>{d}m slots</option>
                            ))}
                          </select>
                          <span className="text-xs text-gray-400">
                            (~{Math.floor(
                              (parseInt(avail.endTime.split(':')[0]) * 60 + parseInt(avail.endTime.split(':')[1]) -
                              parseInt(avail.startTime.split(':')[0]) * 60 - parseInt(avail.startTime.split(':')[1]))
                              / avail.slotDuration
                            )} slots/day)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <button onClick={handleSaveAvailability} disabled={loading}
                className="btn-primary w-full flex items-center gap-2 justify-center">
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Clock size={14} />}
                Save Schedule
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Users Tab ─────────────────────────────────────────────────────────────────
function UsersTab() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [doctorModal, setDoctorModal] = useState(null);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', page, search],
    queryFn: () => usersAPI.list({ page, limit: 20, search: search || undefined }),
  });

  const unlockMutation = useMutation({
    mutationFn: usersAPI.unlock,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const isDoctor = (user) =>
    user.roles?.some((r) => ['Doctor', 'Senior Doctor'].includes(typeof r === 'string' ? r : r.name));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <form onSubmit={(e) => { e.preventDefault(); setSearch(searchInput); setPage(1); }}
          className="flex gap-2 flex-1 min-w-0">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search users..." className="form-input pl-8 text-sm" />
          </div>
          <button type="submit" className="btn-primary text-sm">Search</button>
          {search && (
            <button type="button" onClick={() => { setSearch(''); setSearchInput(''); }}
              className="btn-secondary text-sm">Clear</button>
          )}
        </form>
        <button onClick={() => setShowCreate(true)}
          className="btn-primary flex items-center gap-2 text-sm flex-shrink-0">
          <Plus size={14} /> Add User
        </button>
      </div>

      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Roles</th>
              <th>Status</th>
              <th>Last Login</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="text-center py-8 text-gray-400">
                  <Loader2 size={20} className="animate-spin inline-block mr-2" />Loading...
                </td>
              </tr>
            ) : !data?.data?.length ? (
              <tr>
                <td colSpan={5} className="text-center py-8 text-gray-400">No users found</td>
              </tr>
            ) : data.data.map((user) => (
              <tr key={user.id}>
                <td>
                  <p className="font-medium text-gray-900">{user.firstName} {user.lastName}</p>
                  <p className="text-xs text-gray-400">{user.email}</p>
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {user.roles?.map((r) => {
                      const name = typeof r === 'string' ? r : r.name;
                      return (
                        <span key={name}
                          className={`text-xs px-2 py-0.5 rounded-full font-medium
                            ${['Doctor', 'Senior Doctor'].includes(name)
                              ? 'bg-blue-100 text-blue-700'
                              : name === 'Admin' ? 'bg-purple-100 text-purple-700'
                              : 'bg-gray-100 text-gray-600'}`}>
                          {name}
                        </span>
                      );
                    })}
                  </div>
                </td>
                <td>
                  <div className="flex flex-col gap-1">
                    <span className={user.isActive ? 'badge-success' : 'badge-critical'}>
                      {user.isActive ? 'Active' : 'Inactive'}
                    </span>
                    {user.isLocked && (
                      <span className="badge-critical flex items-center gap-1 text-xs">
                        <Lock size={10} /> Locked
                      </span>
                    )}
                  </div>
                </td>
                <td className="text-xs text-gray-400">
                  {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}
                </td>
                <td>
                  <div className="flex items-center gap-3">
                    {user.isLocked && (
                      <button onClick={() => unlockMutation.mutate(user.id)}
                        disabled={unlockMutation.isPending}
                        className="text-primary-600 hover:text-primary-800 text-xs flex items-center gap-1">
                        <Unlock size={12} /> Unlock
                      </button>
                    )}
                    {isDoctor(user) && (
                      <button onClick={() => setDoctorModal(user)}
                        className="text-blue-600 hover:text-blue-800 text-xs flex items-center gap-1 font-medium">
                        <Stethoscope size={12} /> Profile & Schedule
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data?.pagination && data.pagination.pages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{data.pagination.total} users total</p>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}
              className="btn-secondary p-2"><ChevronLeft size={16} /></button>
            <span className="text-sm text-gray-500 self-center">Page {page} of {data.pagination.pages}</span>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.pagination.pages}
              className="btn-secondary p-2"><ChevronRight size={16} /></button>
          </div>
        </div>
      )}

      {showCreate && (
        <CreateUserModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            qc.invalidateQueries({ queryKey: ['admin-users'] });
          }}
        />
      )}

      {doctorModal && (
        <DoctorProfileModal
          user={doctorModal}
          onClose={() => setDoctorModal(null)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['admin-users'] });
            qc.invalidateQueries({ queryKey: ['doctor-profile', doctorModal.id] });
            qc.invalidateQueries({ queryKey: ['doctor-availability', doctorModal.id] });
          }}
        />
      )}
    </div>
  );
}

// ── Roles Tab ─────────────────────────────────────────────────────────────────
function RolesTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: usersAPI.listRoles,
  });
  return (
    <div className="space-y-3">
      {isLoading ? (
        <div className="text-center py-8 text-gray-400">
          <Loader2 size={20} className="animate-spin inline-block mr-2" />Loading...
        </div>
      ) : (
        (data?.data || []).map((role) => (
          <div key={role.id} className="p-4 border border-gray-200 rounded-xl hover:border-gray-300 transition-colors">
            <div className="flex items-center gap-3 mb-1">
              <span className="font-semibold text-gray-900">{role.name}</span>
              {role.isSystem && (
                <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">System</span>
              )}
            </div>
            {role.description && <p className="text-sm text-gray-500 mb-2">{role.description}</p>}
            {role.rolePermissions?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {role.rolePermissions.map((rp) => (
                  <span key={rp.id || rp.permission?.name}
                    className="text-xs bg-primary-50 text-primary-700 px-2 py-0.5 rounded-full">
                    {rp.permission?.name || rp.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ── Audit Logs Tab ────────────────────────────────────────────────────────────
function AuditLogsTab() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', page],
    queryFn: () => usersAPI.getAuditLogs({ page, limit: 20 }),
  });
  return (
    <div className="space-y-4">
      <div className="table-container">
        <table className="table">
          <thead>
            <tr><th>Action</th><th>User</th><th>Resource</th><th>Time</th><th>IP</th></tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">
                <Loader2 size={20} className="animate-spin inline-block mr-2" />Loading...
              </td></tr>
            ) : !data?.data?.length ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">No audit logs yet</td></tr>
            ) : data.data.map((log) => (
              <tr key={log.id}>
                <td><span className="badge-info text-xs">{log.action}</span></td>
                <td className="text-xs text-gray-700">
                  {log.user ? `${log.user.firstName} ${log.user.lastName}` : <span className="text-gray-400">—</span>}
                </td>
                <td className="text-xs text-gray-500">
                  {log.resource}
                  {log.resourceId ? ` (${log.resourceId.slice(0, 8)}...)` : ''}
                </td>
                <td className="text-xs text-gray-400">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="text-xs text-gray-400">{log.ipAddress || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.pagination && data.pagination.pages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{data.pagination.total} entries</p>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}
              className="btn-secondary p-2"><ChevronLeft size={16} /></button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.pagination.pages}
              className="btn-secondary p-2"><ChevronRight size={16} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main AdminPage ────────────────────────────────────────────────────────────
export default function AdminPage() {
  const [tab, setTab] = useState('users');
  const tabs = [
    { id: 'users', label: 'Users & Doctors', icon: Users },
    { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
  ];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Administration</h1>
        <p className="text-gray-500 text-sm mt-1">
          Create users, set doctor profiles, configure weekly schedules
        </p>
      </div>
      <div className="border-b border-gray-200">
        <nav className="flex gap-6">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors
                ${tab === t.id
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <t.icon size={15} />{t.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="card">
        {tab === 'users' && <UsersTab />}
        {tab === 'roles' && <RolesTab />}
        {tab === 'audit' && <AuditLogsTab />}
      </div>
    </div>
  );
}
