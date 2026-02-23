import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { patientAPI, appointmentAPI, alertsAPI, labAPI } from '../api';
import { Users, Calendar, AlertTriangle, TestTube, ArrowRight, TrendingUp, Clock } from 'lucide-react';

function StatCard({ label, value, icon: Icon, color, link }) {
  return (
    <Link to={link} className="card hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">{label}</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{value ?? '—'}</p>
        </div>
        <div className={`p-3 rounded-xl ${color}`}>
          <Icon size={24} className="text-white" />
        </div>
      </div>
      <div className="flex items-center gap-1 mt-3 text-primary-600 text-sm font-medium">
        <span>View all</span>
        <ArrowRight size={14} />
      </div>
    </Link>
  );
}

export default function DashboardPage() {
  const { user, hasRole } = useAuth();

  const { data: patients } = useQuery({
    queryKey: ['dashboard-patients'],
    queryFn: () => patientAPI.list({ limit: 5 }),
    enabled: hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing'),
  });

  const { data: appointments } = useQuery({
    queryKey: ['dashboard-appointments'],
    queryFn: () => appointmentAPI.list({ limit: 5, status: 'SCHEDULED' }),
    enabled: hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  });

  const { data: alerts } = useQuery({
    queryKey: ['dashboard-alerts'],
    queryFn: () => alertsAPI.list({ severity: 'HIGH', limit: 5 }),
    enabled: hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  });

  const { data: criticalLabs } = useQuery({
    queryKey: ['dashboard-critical-labs'],
    queryFn: () => labAPI.list({ severity: 'CRITICAL', limit: 5 }),
    enabled: hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  });

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {user?.firstName}
        </h1>
        <p className="text-gray-500 mt-1">Here's your clinical overview for {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing') && (
          <StatCard label="Total Patients" value={patients?.pagination?.total} icon={Users} color="bg-primary-500" link="/patients" />
        )}
        {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
          <StatCard label="Today's Appointments" value={appointments?.pagination?.total} icon={Calendar} color="bg-success-500" link="/appointments" />
        )}
        {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
          <StatCard label="High-Risk Alerts" value={alerts?.data?.length} icon={AlertTriangle} color="bg-warning-500" link="/alerts" />
        )}
        {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist') && (
          <StatCard label="Critical Lab Results" value={criticalLabs?.data?.length} icon={TestTube} color="bg-danger-500" link="/lab" />
        )}
      </div>

      {/* Recent activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming appointments */}
        {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-800 flex items-center gap-2"><Clock size={18} /> Upcoming Appointments</h2>
              <Link to="/appointments" className="text-primary-600 text-sm hover:underline">View all</Link>
            </div>
            {appointments?.data?.length === 0 ? (
              <p className="text-gray-400 text-sm text-center py-4">No upcoming appointments</p>
            ) : (
              <div className="space-y-3">
                {appointments?.data?.slice(0, 5).map((appt) => (
                  <div key={appt.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                    <div>
                      <p className="text-sm font-medium text-gray-800">{appt.type}</p>
                      <p className="text-xs text-gray-500">{new Date(appt.scheduledAt).toLocaleString()}</p>
                    </div>
                    <span className="badge-info">{appt.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* High-risk alerts */}
        {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-800 flex items-center gap-2"><AlertTriangle size={18} className="text-warning-500" /> High-Risk Alerts</h2>
              <Link to="/alerts" className="text-primary-600 text-sm hover:underline">View all</Link>
            </div>
            {alerts?.data?.length === 0 ? (
              <p className="text-gray-400 text-sm text-center py-4">No active high-risk alerts</p>
            ) : (
              <div className="space-y-3">
                {alerts?.data?.slice(0, 5).map((alert) => (
                  <div key={alert.id} className="flex items-start gap-3 py-2 border-b border-gray-100 last:border-0">
                    <AlertTriangle size={16} className="text-warning-500 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{alert.title}</p>
                      <p className="text-xs text-gray-500">{new Date(alert.createdAt).toLocaleString()}</p>
                    </div>
                    <span className="badge-critical">{alert.severity}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Role-specific quick actions */}
      <div className="card">
        <h2 className="font-semibold text-gray-800 mb-4 flex items-center gap-2"><TrendingUp size={18} /> Quick Actions</h2>
        <div className="flex flex-wrap gap-3">
          {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
            <Link to="/patients/new" className="btn-primary text-sm">+ New Patient</Link>
          )}
          {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
            <Link to="/appointments/new" className="btn-secondary text-sm">+ Book Appointment</Link>
          )}
          {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse') && (
            <Link to="/lab/submit" className="btn-secondary text-sm">+ Submit Lab Result</Link>
          )}
          {hasRole('Admin', 'Doctor', 'Senior Doctor', 'Radiologist') && (
            <Link to="/imaging/upload" className="btn-secondary text-sm">+ Upload Image</Link>
          )}
          {hasRole('Admin', 'Billing') && (
            <Link to="/billing/invoice/new" className="btn-secondary text-sm">+ Create Invoice</Link>
          )}
          {hasRole('Admin', 'Doctor', 'Senior Doctor') && (
            <Link to="/rag" className="btn-secondary text-sm">🔍 Knowledge Base</Link>
          )}
        </div>
      </div>
    </div>
  );
}
