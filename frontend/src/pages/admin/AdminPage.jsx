import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersAPI, rolesAPI, doctorsAPI } from '../../api';
import {
  Users, ShieldCheck, FileText, Search, Lock, Unlock, Loader2,
  AlertCircle, ChevronLeft, ChevronRight, Plus, X, Stethoscope,
  CheckCircle2, Clock, Calendar, Eye, EyeOff, Edit2, Trash2,
  Key, UserX, Shield, Settings,
} from 'lucide-react';

const SPECIALTIES = [
  'General Medicine','Cardiology','Dermatology','Orthopedics','Neurology',
  'Gastroenterology','Psychiatry','Pediatrics','Gynecology','Oncology',
  'Endocrinology','Nephrology','Pulmonology','Ophthalmology','ENT',
  'Radiology','Pathology','Anesthesiology','Emergency Medicine','Urology',
];
const ALL_ROLES   = ['Admin','Doctor','Senior Doctor','Nurse','Billing','Receptionist'];
const DAYS_FULL   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DEFAULT_WORK_DAYS = [1,2,3,4,5];

// ─── Confirm Dialog ────────────────────────────────────────────────────────────
function ConfirmDialog({ title, message, danger, onConfirm, onCancel, loading }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <h3 className={`font-semibold text-lg mb-2 ${danger ? 'text-red-700' : 'text-gray-900'}`}>{title}</h3>
        <p className="text-sm text-gray-600 mb-6">{message}</p>
        <div className="flex gap-3">
          <button onClick={onConfirm} disabled={loading}
            className={`flex-1 py-2 rounded-xl font-medium text-sm flex items-center justify-center gap-2 ${danger ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-primary-600 hover:bg-primary-700 text-white'}`}>
            {loading && <Loader2 size={14} className="animate-spin"/>} Confirm
          </button>
          <button onClick={onCancel} className="flex-1 py-2 rounded-xl font-medium text-sm border border-gray-300 hover:bg-gray-50">Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ─── Edit User Modal ───────────────────────────────────────────────────────────
function EditUserModal({ user, onClose, onSaved }) {
  const [form, setForm]     = useState({ firstName: user.firstName||'', lastName: user.lastName||'', isActive: user.isActive!==false, roleNames: user.roles?.map(r=>typeof r==='string'?r:r.name)||[] });
  const [resetPwd, setResetPwd] = useState('');
  const [showPwd,  setShowPwd]  = useState(false);
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);
  const [msg,      setMsg]      = useState('');

  const toggleRole = (role) => setForm(f => ({ ...f, roleNames: f.roleNames.includes(role) ? f.roleNames.filter(r=>r!==role) : [...f.roleNames, role] }));

  const handleSave = async () => {
    setLoading(true); setError(''); setMsg('');
    try {
      await usersAPI.update(user.id, { firstName: form.firstName, lastName: form.lastName, isActive: form.isActive, roleNames: form.roleNames });
      setMsg('User updated.'); onSaved();
    } catch (e) { setError(e.response?.data?.error || 'Failed to update'); }
    finally { setLoading(false); }
  };

  const handleResetPwd = async () => {
    if (resetPwd.length < 8) { setError('Min 8 characters'); return; }
    setLoading(true); setError(''); setMsg('');
    try {
      await usersAPI.resetPassword(user.id, resetPwd);
      setMsg('Password reset.'); setResetPwd('');
    } catch (e) { setError(e.response?.data?.error || 'Failed to reset password'); }
    finally { setLoading(false); }
  };

  const roleBadge = (r) => {
    if (r==='Admin') return 'bg-purple-100 text-purple-700';
    if (['Doctor','Senior Doctor'].includes(r)) return 'bg-blue-100 text-blue-700';
    return 'bg-gray-100 text-gray-600';
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b sticky top-0 bg-white rounded-t-2xl z-10">
          <div><h2 className="text-lg font-semibold">Edit User</h2><p className="text-xs text-gray-400">{user.email}</p></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"><X size={20}/></button>
        </div>
        <div className="p-6 space-y-4">
          {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg flex items-center gap-2"><AlertCircle size={14}/>{error}</div>}
          {msg   && <div className="text-sm text-green-700 bg-green-50 border border-green-200 p-3 rounded-lg flex items-center gap-2"><CheckCircle2 size={14}/>{msg}</div>}

          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">First Name</label><input className="form-input" value={form.firstName} onChange={e=>setForm({...form,firstName:e.target.value})}/></div>
            <div><label className="form-label">Last Name</label><input className="form-input" value={form.lastName} onChange={e=>setForm({...form,lastName:e.target.value})}/></div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-xl hover:bg-gray-50">
            <input type="checkbox" checked={form.isActive} onChange={e=>setForm({...form,isActive:e.target.checked})} className="w-4 h-4 accent-primary-600"/>
            <div><p className="text-sm font-medium text-gray-700">Account Active</p><p className="text-xs text-gray-400">Inactive users cannot log in</p></div>
            <span className={`ml-auto text-xs font-semibold px-2 py-0.5 rounded-full ${form.isActive?'bg-green-100 text-green-700':'bg-red-100 text-red-700'}`}>{form.isActive?'Active':'Inactive'}</span>
          </label>

          <div>
            <label className="form-label">Roles</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {ALL_ROLES.map(r=>(
                <button key={r} type="button" onClick={()=>toggleRole(r)}
                  className={`px-3 py-1.5 text-xs rounded-full border font-medium transition-all ${form.roleNames.includes(r)?'bg-primary-600 text-white border-primary-600':'border-gray-300 text-gray-600 hover:border-primary-400'}`}>{r}</button>
              ))}
            </div>
          </div>

          <button onClick={handleSave} disabled={loading} className="btn-primary w-full flex items-center gap-2 justify-center">
            {loading?<Loader2 size={14} className="animate-spin"/>:<CheckCircle2 size={14}/>} Save Changes
          </button>

          <div className="border-t pt-4">
            <p className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5"><Key size={13}/> Reset Password</p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input type={showPwd?'text':'password'} className="form-input pr-10 text-sm" placeholder="New password (min 8 chars)" value={resetPwd} onChange={e=>setResetPwd(e.target.value)}/>
                <button type="button" onClick={()=>setShowPwd(!showPwd)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">{showPwd?<EyeOff size={14}/>:<Eye size={14}/>}</button>
              </div>
              <button onClick={handleResetPwd} disabled={loading||!resetPwd} className="btn-secondary text-sm flex items-center gap-1 whitespace-nowrap"><Key size={13}/> Reset</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Create User Modal ─────────────────────────────────────────────────────────
function CreateUserModal({ onClose, onCreated }) {
  const [form, setForm]           = useState({ firstName:'', lastName:'', email:'', password:'', roleNames:['Nurse'] });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError]         = useState('');
  const [loading, setLoading]     = useState(false);

  const toggleRole = (role) => setForm(f=>({ ...f, roleNames: f.roleNames.includes(role)?f.roleNames.filter(r=>r!==role):[...f.roleNames,role] }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.firstName||!form.lastName||!form.email) { setError('First name, last name and email are required'); return; }
    setLoading(true); setError('');
    try { await usersAPI.create(form); onCreated(); onClose(); }
    catch (err) { setError(err.response?.data?.error||err.message||'Failed to create user'); }
    finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-6 border-b">
          <div><h2 className="text-lg font-semibold">Create New User</h2><p className="text-xs text-gray-500 mt-0.5">Add staff, doctor, or admin</p></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"><X size={20}/></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg flex items-center gap-2"><AlertCircle size={14}/>{error}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">First Name *</label><input className="form-input" value={form.firstName} onChange={e=>setForm({...form,firstName:e.target.value})}/></div>
            <div><label className="form-label">Last Name *</label><input className="form-input" value={form.lastName} onChange={e=>setForm({...form,lastName:e.target.value})}/></div>
          </div>
          <div><label className="form-label">Email *</label><input type="email" className="form-input" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></div>
          <div>
            <label className="form-label">Password <span className="text-gray-400 font-normal">(default: ChangeMe@123)</span></label>
            <div className="relative">
              <input type={showPassword?'text':'password'} className="form-input pr-10" placeholder="Min 8 characters" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>
              <button type="button" onClick={()=>setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button>
            </div>
          </div>
          <div>
            <label className="form-label">Assign Roles</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {ALL_ROLES.map(r=>(
                <button key={r} type="button" onClick={()=>toggleRole(r)}
                  className={`px-3 py-1.5 text-xs rounded-full border font-medium transition-all ${form.roleNames.includes(r)?'bg-primary-600 text-white border-primary-600 shadow-sm':'border-gray-300 text-gray-600 hover:border-primary-400'}`}>{r}</button>
              ))}
            </div>
          </div>
          {(form.roleNames.includes('Doctor')||form.roleNames.includes('Senior Doctor')) && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700"><strong>Tip:</strong> After creating, use Edit → Schedule to set availability.</div>
          )}
          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={loading} className="btn-primary flex items-center gap-2 flex-1 justify-center">
              {loading?<Loader2 size={14} className="animate-spin"/>:<Plus size={14}/>} Create User
            </button>
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Doctor Profile Modal ──────────────────────────────────────────────────────
function DoctorProfileModal({ user, onClose, onSaved }) {
  const [tab, setTab]       = useState('profile');
  const [error, setError]   = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState({ specialty:'', subSpecialty:'', qualifications:'', bio:'', consultationFee:0, consultationDurationMinutes:30, isAcceptingPatients:true, languages:'' });
  const [availability, setAvailability] = useState(DAYS_FULL.map((_,i)=>({ dayOfWeek:i, startTime:'09:00', endTime:'17:00', slotDuration:30, active:DEFAULT_WORK_DAYS.includes(i) })));

  const { data: existingProfile, isLoading: loadingProfile } = useQuery({ queryKey:['doctor-profile',user.id], queryFn:()=>doctorsAPI.get(user.id), retry:false });
  const { data: existingAvail,   isLoading: loadingAvail   } = useQuery({ queryKey:['doctor-availability',user.id], queryFn:()=>doctorsAPI.getAvailability(user.id), retry:false });

  useEffect(() => {
    if (existingProfile?.specialty) {
      setProfile({ specialty:existingProfile.specialty||'', subSpecialty:existingProfile.sub_specialty||'', qualifications:existingProfile.qualifications||'', bio:existingProfile.bio||'', consultationFee:existingProfile.consultation_fee||0, consultationDurationMinutes:existingProfile.consultation_duration_minutes||30, isAcceptingPatients:existingProfile.is_accepting_patients!==false, languages:Array.isArray(existingProfile.languages)?existingProfile.languages.join(', '):(existingProfile.languages||'') });
    }
  }, [existingProfile]);

  useEffect(() => {
    if (existingAvail?.data?.length) {
      const u = DAYS_FULL.map((_,i)=>({ dayOfWeek:i, startTime:'09:00', endTime:'17:00', slotDuration:30, active:false }));
      for (const row of existingAvail.data) { u[row.day_of_week]={ dayOfWeek:row.day_of_week, startTime:(row.start_time||'09:00').slice(0,5), endTime:(row.end_time||'17:00').slice(0,5), slotDuration:row.slot_duration||30, active:true }; }
      setAvailability(u);
    }
  }, [existingAvail]);

  const updateAvail = (idx,field,value) => setAvailability(prev=>{ const a=[...prev]; a[idx]={...a[idx],[field]:value}; return a; });

  const handleSaveProfile = async () => {
    if (!profile.specialty) { setError('Specialty is required'); return; }
    setLoading(true); setError(''); setSaveMsg('');
    try { await doctorsAPI.upsertProfile(user.id,{...profile,languages:profile.languages?profile.languages.split(',').map(l=>l.trim()).filter(Boolean):[]}); setSaveMsg('Profile saved!'); onSaved(); }
    catch(e){ setError(e.response?.data?.error||'Failed'); } finally{ setLoading(false); }
  };

  const handleSaveAvailability = async () => {
    const activeSlots=availability.filter(a=>a.active);
    if(!activeSlots.length){ setError('Enable at least one working day'); return; }
    setLoading(true); setError(''); setSaveMsg('');
    try { await doctorsAPI.setAvailability(user.id,{availability:activeSlots}); setSaveMsg(`Saved! ${activeSlots.length} day(s) set.`); onSaved(); }
    catch(e){ setError(e.response?.data?.error||'Failed'); } finally{ setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-6 border-b flex-shrink-0">
          <div><h2 className="text-lg font-semibold">Doctor Setup</h2><p className="text-sm text-gray-500">Dr. {user.firstName} {user.lastName}</p></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"><X size={20}/></button>
        </div>
        <div className="flex border-b px-6 flex-shrink-0">
          {[{id:'profile',label:'Profile & Specialty',icon:Stethoscope},{id:'availability',label:'Schedule',icon:Calendar}].map(t=>(
            <button key={t.id} onClick={()=>{setTab(t.id);setError('');setSaveMsg('');}}
              className={`flex items-center gap-2 py-3 px-1 mr-6 text-sm border-b-2 transition-colors ${tab===t.id?'border-primary-600 text-primary-600 font-medium':'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <t.icon size={14}/>{t.label}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {(loadingProfile||loadingAvail)&&<div className="flex items-center gap-2 text-gray-400 text-sm"><Loader2 size={16} className="animate-spin"/>Loading...</div>}
          {error&&<div className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg flex items-center gap-2"><AlertCircle size={14}/>{error}</div>}
          {saveMsg&&<div className="text-sm text-green-700 bg-green-50 border border-green-200 p-3 rounded-lg flex items-center gap-2"><CheckCircle2 size={14}/>{saveMsg}</div>}

          {tab==='profile'&&(
            <>
              <div><label className="form-label">Specialty *</label>
                <select className="form-input" value={profile.specialty} onChange={e=>setProfile({...profile,specialty:e.target.value})}>
                  <option value="">Select...</option>{SPECIALTIES.map(s=><option key={s} value={s}>{s}</option>)}
                </select></div>
              <div><label className="form-label">Sub-Specialty</label><input className="form-input" value={profile.subSpecialty} onChange={e=>setProfile({...profile,subSpecialty:e.target.value})}/></div>
              <div><label className="form-label">Qualifications</label><input className="form-input" placeholder="e.g. MBBS, MD" value={profile.qualifications} onChange={e=>setProfile({...profile,qualifications:e.target.value})}/></div>
              <div><label className="form-label">Bio</label><textarea rows={3} className="form-input" value={profile.bio} onChange={e=>setProfile({...profile,bio:e.target.value})}/></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="form-label">Fee ($)</label><input type="number" min={0} step={0.01} className="form-input" value={profile.consultationFee} onChange={e=>setProfile({...profile,consultationFee:parseFloat(e.target.value)||0})}/></div>
                <div><label className="form-label">Slot Duration</label>
                  <select className="form-input" value={profile.consultationDurationMinutes} onChange={e=>setProfile({...profile,consultationDurationMinutes:parseInt(e.target.value)})}>
                    {[15,20,30,45,60].map(d=><option key={d} value={d}>{d} min</option>)}
                  </select></div>
              </div>
              <div><label className="form-label">Languages (comma-separated)</label><input className="form-input" placeholder="e.g. English, Tamil" value={profile.languages} onChange={e=>setProfile({...profile,languages:e.target.value})}/></div>
              <label className="flex items-center gap-3 cursor-pointer"><input type="checkbox" checked={profile.isAcceptingPatients} onChange={e=>setProfile({...profile,isAcceptingPatients:e.target.checked})} className="w-4 h-4 accent-primary-600"/><span className="text-sm text-gray-700">Accepting new patients</span></label>
              <button onClick={handleSaveProfile} disabled={loading} className="btn-primary w-full flex items-center gap-2 justify-center">{loading?<Loader2 size={14} className="animate-spin"/>:<CheckCircle2 size={14}/>} Save Profile</button>
            </>
          )}
          {tab==='availability'&&(
            <>
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">Enable working days and set hours. Slots are auto-generated at booking time.</div>
              <div className="space-y-2">
                {availability.map((avail,idx)=>(
                  <div key={idx} className={`p-3 rounded-xl border transition-all ${avail.active?'border-primary-200 bg-primary-50':'border-gray-200 bg-gray-50'}`}>
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={avail.active} onChange={e=>updateAvail(idx,'active',e.target.checked)} className="w-4 h-4 accent-primary-600"/><span className={`text-sm font-medium w-20 ${avail.active?'text-primary-800':'text-gray-500'}`}>{DAYS_FULL[idx]}</span></label>
                      {avail.active&&(<div className="flex items-center gap-2 flex-1 flex-wrap">
                        <input type="time" value={avail.startTime} onChange={e=>updateAvail(idx,'startTime',e.target.value)} className="form-input text-sm py-1 px-2 w-28"/>
                        <span className="text-gray-400 text-xs">to</span>
                        <input type="time" value={avail.endTime} onChange={e=>updateAvail(idx,'endTime',e.target.value)} className="form-input text-sm py-1 px-2 w-28"/>
                        <select value={avail.slotDuration} onChange={e=>updateAvail(idx,'slotDuration',parseInt(e.target.value))} className="form-input text-sm py-1 px-2 w-24">{[15,20,30,45,60].map(d=><option key={d} value={d}>{d}m</option>)}</select>
                      </div>)}
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={handleSaveAvailability} disabled={loading} className="btn-primary w-full flex items-center gap-2 justify-center">{loading?<Loader2 size={14} className="animate-spin"/>:<Clock size={14}/>} Save Schedule</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Users Tab ────────────────────────────────────────────────────────────────
function UsersTab() {
  const [page, setPage]         = useState(1);
  const [search, setSearch]     = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [showCreate, setShowCreate]   = useState(false);
  const [editUser, setEditUser]       = useState(null);
  const [doctorModal, setDoctorModal] = useState(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(null);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', page, search],
    queryFn: () => usersAPI.list({ page, limit: 20, search: search||undefined }),
  });

  const unlockMutation = useMutation({ mutationFn: usersAPI.unlock, onSuccess: ()=>qc.invalidateQueries({queryKey:['admin-users']}) });
  const deactivateMutation = useMutation({ mutationFn: usersAPI.delete, onSuccess: ()=>{ qc.invalidateQueries({queryKey:['admin-users']}); setConfirmDeactivate(null); } });

  const isDoctor = (u) => u.roles?.some(r=>['Doctor','Senior Doctor'].includes(typeof r==='string'?r:r.name));
  const roleBadge = (name) => {
    if (name==='Admin') return 'bg-purple-100 text-purple-700';
    if (['Doctor','Senior Doctor'].includes(name)) return 'bg-blue-100 text-blue-700';
    if (name==='Billing') return 'bg-green-100 text-green-700';
    return 'bg-gray-100 text-gray-600';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <form onSubmit={e=>{e.preventDefault();setSearch(searchInput);setPage(1);}} className="flex gap-2 flex-1 min-w-0">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
            <input value={searchInput} onChange={e=>setSearchInput(e.target.value)} placeholder="Search by name or email…" className="form-input pl-8 text-sm"/>
          </div>
          <button type="submit" className="btn-primary text-sm">Search</button>
          {search&&<button type="button" onClick={()=>{setSearch('');setSearchInput('');}} className="btn-secondary text-sm">Clear</button>}
        </form>
        <button onClick={()=>setShowCreate(true)} className="btn-primary flex items-center gap-2 text-sm"><Plus size={14}/> Add User</button>
      </div>

      <div className="table-container">
        <table className="table">
          <thead><tr><th>User</th><th>Roles</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400"><Loader2 size={20} className="animate-spin inline-block mr-2"/>Loading...</td></tr>
            ) : !data?.data?.length ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">No users found</td></tr>
            ) : data.data.map(user=>(
              <tr key={user.id} className="hover:bg-gray-50">
                <td>
                  <p className="font-medium text-gray-900">{user.firstName} {user.lastName}</p>
                  <p className="text-xs text-gray-400">{user.email}</p>
                </td>
                <td><div className="flex flex-wrap gap-1">{user.roles?.map(r=>{const name=typeof r==='string'?r:r.name;return <span key={name} className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleBadge(name)}`}>{name}</span>;})}</div></td>
                <td>
                  <div className="flex flex-col gap-1">
                    <span className={user.isActive?'badge-success':'badge-critical'}>{user.isActive?'Active':'Inactive'}</span>
                    {user.isLocked&&<span className="badge-critical flex items-center gap-1 text-xs"><Lock size={10}/> Locked</span>}
                  </div>
                </td>
                <td className="text-xs text-gray-400">{user.lastLoginAt?new Date(user.lastLoginAt).toLocaleString():'Never'}</td>
                <td>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={()=>setEditUser(user)} className="text-primary-600 hover:text-primary-800 text-xs flex items-center gap-1 font-medium"><Edit2 size={12}/> Edit</button>
                    {user.isLocked&&<button onClick={()=>unlockMutation.mutate(user.id)} disabled={unlockMutation.isPending} className="text-yellow-600 hover:text-yellow-800 text-xs flex items-center gap-1"><Unlock size={12}/> Unlock</button>}
                    {isDoctor(user)&&<button onClick={()=>setDoctorModal(user)} className="text-blue-600 hover:text-blue-800 text-xs flex items-center gap-1 font-medium"><Stethoscope size={12}/> Schedule</button>}
                    {user.isActive&&<button onClick={()=>setConfirmDeactivate(user)} className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1"><UserX size={12}/> Deactivate</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data?.pagination&&data.pagination.pages>1&&(
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{data.pagination.total} users total</p>
          <div className="flex gap-2">
            <button onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page<=1} className="btn-secondary p-2"><ChevronLeft size={16}/></button>
            <span className="text-sm text-gray-500 self-center">Page {page} of {data.pagination.pages}</span>
            <button onClick={()=>setPage(p=>p+1)} disabled={page>=data.pagination.pages} className="btn-secondary p-2"><ChevronRight size={16}/></button>
          </div>
        </div>
      )}

      {showCreate&&<CreateUserModal onClose={()=>setShowCreate(false)} onCreated={()=>qc.invalidateQueries({queryKey:['admin-users']})}/>}
      {editUser&&<EditUserModal user={editUser} onClose={()=>setEditUser(null)} onSaved={()=>qc.invalidateQueries({queryKey:['admin-users']})}/>}
      {doctorModal&&<DoctorProfileModal user={doctorModal} onClose={()=>setDoctorModal(null)} onSaved={()=>qc.invalidateQueries({queryKey:['admin-users']})}/>}
      {confirmDeactivate&&(
        <ConfirmDialog title="Deactivate User" danger loading={deactivateMutation.isPending}
          message={`Deactivate ${confirmDeactivate.firstName} ${confirmDeactivate.lastName}? They will no longer be able to log in.`}
          onConfirm={()=>deactivateMutation.mutate(confirmDeactivate.id)} onCancel={()=>setConfirmDeactivate(null)}/>
      )}
    </div>
  );
}

// ─── Role Edit Modal ───────────────────────────────────────────────────────────
function RoleModal({ role, allPermissions, onClose, onSaved }) {
  const isEdit = !!role;
  const [name, setName]     = useState(role?.name||'');
  const [desc, setDesc]     = useState(role?.description||'');
  const [selectedPerms, setSelectedPerms] = useState(new Set(role?.permissions?.map(p=>p.id)||[]));
  const [error, setError]   = useState('');
  const [loading, setLoading] = useState(false);

  const togglePerm = (id) => setSelectedPerms(prev=>{ const n=new Set(prev); n.has(id)?n.delete(id):n.add(id); return n; });
  const grouped = (allPermissions||[]).reduce((acc,p)=>{ if(!acc[p.resource]) acc[p.resource]=[]; acc[p.resource].push(p); return acc; },{});

  const handleSave = async () => {
    if (!name.trim()) { setError('Role name is required'); return; }
    setLoading(true); setError('');
    try {
      if (isEdit) { await rolesAPI.update(role.id,{name,description:desc}); await rolesAPI.setPermissions(role.id,[...selectedPerms]); }
      else { await rolesAPI.create({name,description:desc,permissionIds:[...selectedPerms]}); }
      onSaved(); onClose();
    } catch(e){ setError(e.response?.data?.error||'Failed to save role'); }
    finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b flex-shrink-0">
          <div>
            <h2 className="text-lg font-semibold">{isEdit?'Edit Role':'Create Role'}</h2>
            {role?.isSystem&&<span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">System Role</span>}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"><X size={20}/></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error&&<div className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg flex items-center gap-2"><AlertCircle size={14}/>{error}</div>}
          <div className="grid grid-cols-2 gap-4">
            <div><label className="form-label">Role Name *</label><input className="form-input" value={name} disabled={isEdit&&role?.isSystem} onChange={e=>setName(e.target.value)} placeholder="e.g. Pharmacist"/></div>
            <div><label className="form-label">Description</label><input className="form-input" value={desc} onChange={e=>setDesc(e.target.value)} placeholder="What this role can do"/></div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="form-label mb-0">Permissions <span className="text-gray-400 font-normal">({selectedPerms.size} selected)</span></label>
              <div className="flex gap-2">
                <button type="button" onClick={()=>setSelectedPerms(new Set(allPermissions.map(p=>p.id)))} className="text-xs text-primary-600 hover:underline">All</button>
                <span className="text-gray-300">|</span>
                <button type="button" onClick={()=>setSelectedPerms(new Set())} className="text-xs text-gray-500 hover:underline">None</button>
              </div>
            </div>
            <div className="space-y-3 max-h-72 overflow-y-auto border border-gray-200 rounded-xl p-3">
              {Object.entries(grouped).map(([resource,perms])=>(
                <div key={resource}>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">{resource}</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {perms.map(p=>(
                      <label key={p.id} className={`flex items-center gap-2 cursor-pointer px-2.5 py-1.5 rounded-lg border text-xs transition-all ${selectedPerms.has(p.id)?'bg-primary-50 border-primary-300 text-primary-800':'border-gray-200 hover:border-gray-300'}`}>
                        <input type="checkbox" checked={selectedPerms.has(p.id)} onChange={()=>togglePerm(p.id)} className="accent-primary-600 w-3 h-3"/>
                        <span className="font-medium truncate">{p.action}</span>
                        {p.description&&<span className="text-gray-400 truncate hidden sm:inline">{p.description}</span>}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              {!allPermissions?.length&&<p className="text-sm text-gray-400 text-center py-4">No permissions defined yet. Create some in the Permissions tab.</p>}
            </div>
          </div>
        </div>
        <div className="p-6 border-t flex gap-3 flex-shrink-0">
          <button onClick={handleSave} disabled={loading} className="btn-primary flex items-center gap-2 flex-1 justify-center">{loading?<Loader2 size={14} className="animate-spin"/>:<CheckCircle2 size={14}/>} {isEdit?'Save Changes':'Create Role'}</button>
          <button onClick={onClose} className="btn-secondary">Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ─── Permission Edit Modal ─────────────────────────────────────────────────────
function PermissionModal({ permission, onClose, onSaved }) {
  const isEdit = !!permission;
  const [form, setForm] = useState({ name:permission?.name||'', resource:permission?.resource||'', action:permission?.action||'', description:permission?.description||'' });
  const [error, setError]   = useState('');
  const [loading, setLoading] = useState(false);

  const handleSave = async () => {
    if (!form.name||!form.resource||!form.action) { setError('Name, resource and action are required'); return; }
    setLoading(true); setError('');
    try {
      if (isEdit) await rolesAPI.updatePermission(permission.id,form);
      else        await rolesAPI.createPermission(form);
      onSaved(); onClose();
    } catch(e){ setError(e.response?.data?.error||'Failed'); }
    finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-lg font-semibold">{isEdit?'Edit Permission':'Create Permission'}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"><X size={20}/></button>
        </div>
        <div className="p-6 space-y-4">
          {error&&<div className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg flex items-center gap-2"><AlertCircle size={14}/>{error}</div>}
          <div>
            <label className="form-label">Permission Name * <span className="text-gray-400 font-normal">(unique key e.g. patients:read)</span></label>
            <input className="form-input font-mono text-sm" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="patients:read"/>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Resource *</label><input className="form-input" value={form.resource} onChange={e=>setForm({...form,resource:e.target.value})} placeholder="patients"/></div>
            <div><label className="form-label">Action *</label><input className="form-input" value={form.action} onChange={e=>setForm({...form,action:e.target.value})} placeholder="read"/></div>
          </div>
          <div><label className="form-label">Description</label><input className="form-input" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="What this allows"/></div>
          <div className="flex gap-3 pt-2">
            <button onClick={handleSave} disabled={loading} className="btn-primary flex items-center gap-2 flex-1 justify-center">{loading?<Loader2 size={14} className="animate-spin"/>:<CheckCircle2 size={14}/>} {isEdit?'Save':'Create'}</button>
            <button onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Roles & Permissions Tab ───────────────────────────────────────────────────
function RolesTab() {
  const [subTab, setSubTab]         = useState('roles');
  const [roleModal, setRoleModal]   = useState(null);
  const [permModal, setPermModal]   = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const qc = useQueryClient();

  const { data: rolesData, isLoading: loadingRoles } = useQuery({ queryKey:['admin-roles'], queryFn:()=>rolesAPI.list() });
  const { data: permsData, isLoading: loadingPerms } = useQuery({ queryKey:['admin-permissions'], queryFn:()=>rolesAPI.listPermissions() });

  const deleteMutation = useMutation({
    mutationFn: ({type,id}) => type==='role'?rolesAPI.delete(id):rolesAPI.deletePermission(id),
    onSuccess: ()=>{ qc.invalidateQueries({queryKey:['admin-roles']}); qc.invalidateQueries({queryKey:['admin-permissions']}); setConfirmDelete(null); },
  });

  const roles       = rolesData?.data || [];
  const permissions = permsData?.data || [];

  const grouped = permissions.reduce((acc,p)=>{ if(!acc[p.resource]) acc[p.resource]=[]; acc[p.resource].push(p); return acc; },{});

  return (
    <div className="space-y-4">
      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit">
        {[{id:'roles',label:'Roles',icon:Shield},{id:'permissions',label:'Permissions',icon:Settings}].map(t=>(
          <button key={t.id} onClick={()=>setSubTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${subTab===t.id?'bg-white shadow text-primary-600':'text-gray-500 hover:text-gray-700'}`}>
            <t.icon size={14}/>{t.label}
          </button>
        ))}
      </div>

      {subTab==='roles'&&(
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-sm text-gray-500">{roles.length} role(s)</p>
            <button onClick={()=>setRoleModal('new')} className="btn-primary flex items-center gap-2 text-sm"><Plus size={14}/> New Role</button>
          </div>
          {loadingRoles?<div className="text-center py-8 text-gray-400"><Loader2 size={20} className="animate-spin inline-block mr-2"/>Loading...</div>
          :roles.map(role=>(
            <div key={role.id} className="p-4 border border-gray-200 rounded-xl hover:border-gray-300 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-gray-900">{role.name}</span>
                    {role.isSystem&&<span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">System</span>}
                    <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">{role.userCount} user{role.userCount!==1?'s':''}</span>
                  </div>
                  {role.description&&<p className="text-sm text-gray-500 mb-2">{role.description}</p>}
                  <div className="flex flex-wrap gap-1">
                    {role.permissions?.slice(0,8).map(p=>(
                      <span key={p.id} className="text-xs bg-primary-50 text-primary-700 px-2 py-0.5 rounded-full">{p.name}</span>
                    ))}
                    {role.permissions?.length>8&&<span className="text-xs text-gray-400">+{role.permissions.length-8} more</span>}
                    {!role.permissions?.length&&<span className="text-xs text-gray-400 italic">No permissions</span>}
                  </div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <button onClick={()=>setRoleModal(role)} className="text-primary-600 hover:text-primary-800 text-xs flex items-center gap-1 font-medium"><Edit2 size={12}/> Edit</button>
                  {!role.isSystem&&<button onClick={()=>setConfirmDelete({type:'role',id:role.id,name:role.name,count:role.userCount})} className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1"><Trash2 size={12}/> Delete</button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab==='permissions'&&(
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-sm text-gray-500">{permissions.length} permission(s)</p>
            <button onClick={()=>setPermModal('new')} className="btn-primary flex items-center gap-2 text-sm"><Plus size={14}/> New Permission</button>
          </div>
          {loadingPerms?<div className="text-center py-8 text-gray-400"><Loader2 size={20} className="animate-spin inline-block mr-2"/>Loading...</div>
          :Object.entries(grouped).map(([resource,perms])=>(
            <div key={resource} className="border border-gray-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-gray-50 border-b">
                <span className="text-xs font-bold text-gray-600 uppercase tracking-wide">{resource}</span>
                <span className="ml-2 text-xs text-gray-400">{perms.length} permission{perms.length!==1?'s':''}</span>
              </div>
              <div className="divide-y divide-gray-100">
                {perms.map(p=>(
                  <div key={p.id} className="px-4 py-2.5 flex items-center justify-between hover:bg-gray-50">
                    <div>
                      <span className="text-sm font-mono text-gray-800">{p.name}</span>
                      {p.description&&<span className="text-xs text-gray-400 ml-3">{p.description}</span>}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={()=>setPermModal(p)} className="text-primary-600 hover:text-primary-800 text-xs flex items-center gap-1"><Edit2 size={11}/> Edit</button>
                      <button onClick={()=>setConfirmDelete({type:'permission',id:p.id,name:p.name,count:0})} className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1"><Trash2 size={11}/> Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!permissions.length&&!loadingPerms&&<div className="text-center py-8 text-gray-400"><Shield size={24} className="mx-auto mb-2 opacity-40"/>No permissions defined yet.<br/><span className="text-xs">Click "New Permission" to add your first one.</span></div>}
        </div>
      )}

      {roleModal&&<RoleModal role={roleModal==='new'?null:roleModal} allPermissions={permissions} onClose={()=>setRoleModal(null)} onSaved={()=>{qc.invalidateQueries({queryKey:['admin-roles']});qc.invalidateQueries({queryKey:['admin-permissions']});}}/>}
      {permModal&&<PermissionModal permission={permModal==='new'?null:permModal} onClose={()=>setPermModal(null)} onSaved={()=>{qc.invalidateQueries({queryKey:['admin-permissions']});qc.invalidateQueries({queryKey:['admin-roles']});}}/>}
      {confirmDelete&&<ConfirmDialog title={`Delete ${confirmDelete.type==='role'?'Role':'Permission'}`} danger loading={deleteMutation.isPending} message={`Delete "${confirmDelete.name}"?${confirmDelete.count>0?` Currently assigned to ${confirmDelete.count} user(s).`:''} This cannot be undone.`} onConfirm={()=>deleteMutation.mutate({type:confirmDelete.type,id:confirmDelete.id})} onCancel={()=>setConfirmDelete(null)}/>}
    </div>
  );
}

// ─── Audit Logs Tab ────────────────────────────────────────────────────────────
function AuditLogsTab() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey:['audit-logs',page], queryFn:()=>usersAPI.getAuditLogs({page,limit:20}) });

  const actionColor = (action) => {
    if (action?.includes('DELETE')||action?.includes('DEACTIVAT')) return 'bg-red-100 text-red-700';
    if (action?.includes('CREATE')||action?.includes('UNLOCK'))    return 'bg-green-100 text-green-700';
    if (action?.includes('UPDATE')||action?.includes('RESET'))     return 'bg-yellow-100 text-yellow-700';
    return 'bg-gray-100 text-gray-600';
  };

  return (
    <div className="space-y-4">
      <div className="table-container">
        <table className="table">
          <thead><tr><th>Action</th><th>Performed By</th><th>Resource</th><th>Time</th><th>IP</th></tr></thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {isLoading?<tr><td colSpan={5} className="text-center py-8 text-gray-400"><Loader2 size={20} className="animate-spin inline-block mr-2"/>Loading...</td></tr>
            :!data?.data?.length?<tr><td colSpan={5} className="text-center py-8 text-gray-400">No audit logs yet</td></tr>
            :data.data.map(log=>(
              <tr key={log.id} className="hover:bg-gray-50">
                <td><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${actionColor(log.action)}`}>{log.action}</span></td>
                <td className="text-xs text-gray-700">{log.user?`${log.user.firstName} ${log.user.lastName}`:<span className="text-gray-400">System</span>}{log.user&&<p className="text-gray-400">{log.user.email}</p>}</td>
                <td className="text-xs text-gray-500">{log.resource}{log.resourceId?` (${log.resourceId.slice(0,8)}…)`:''}</td>
                <td className="text-xs text-gray-400">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="text-xs text-gray-400">{log.ipAddress||'—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.pagination&&data.pagination.pages>1&&(
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">{data.pagination.total} entries</p>
          <div className="flex gap-2">
            <button onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page<=1} className="btn-secondary p-2"><ChevronLeft size={16}/></button>
            <span className="text-sm text-gray-500 self-center">Page {page} of {data.pagination.pages}</span>
            <button onClick={()=>setPage(p=>p+1)} disabled={page>=data.pagination.pages} className="btn-secondary p-2"><ChevronRight size={16}/></button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main AdminPage ────────────────────────────────────────────────────────────
export default function AdminPage() {
  const [tab, setTab] = useState('users');
  const tabs = [
    { id:'users', label:'Users & Doctors',    icon:Users       },
    { id:'roles', label:'Roles & Permissions', icon:ShieldCheck },
    { id:'audit', label:'Audit Logs',          icon:FileText    },
  ];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Administration</h1>
        <p className="text-gray-500 text-sm mt-1">General-purpose identity & access management — users, roles, permissions</p>
      </div>
      <div className="border-b border-gray-200">
        <nav className="flex gap-6">
          {tabs.map(t=>(
            <button key={t.id} onClick={()=>setTab(t.id)}
              className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors ${tab===t.id?'border-primary-600 text-primary-600':'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <t.icon size={15}/>{t.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="card">
        {tab==='users'&&<UsersTab/>}
        {tab==='roles'&&<RolesTab/>}
        {tab==='audit'&&<AuditLogsTab/>}
      </div>
    </div>
  );
}

