import React, { useState, useEffect } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { notificationsAPI } from '../../api';
import {
  LayoutDashboard, Users, Calendar, FileText, TestTube, Image,
  DollarSign, AlertTriangle, BookOpen, Settings, LogOut, Bell,
  Menu, X, FileDown, MessageSquare,
} from 'lucide-react';

const NAV_ITEMS = [
  { path: '/',            label: 'Dashboard',       icon: LayoutDashboard, roles: [] },
  { path: '/patients',    label: 'Patients',         icon: Users,           roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing', 'Radiologist'] },
  { path: '/appointments',label: 'Appointments',     icon: Calendar,        roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing'] },
  { path: '/clinical',    label: 'Clinical Notes',   icon: FileText,        roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse'] },
  { path: '/lab',         label: 'Lab Results',      icon: TestTube,        roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'] },
  { path: '/imaging',     label: 'Medical Imaging',  icon: Image,           roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'] },
  { path: '/billing',     label: 'Billing',          icon: DollarSign,      roles: ['Admin', 'Billing', 'Doctor', 'Senior Doctor'] },
  { path: '/discharge',   label: 'Discharge',        icon: FileDown,        roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse'] },
  { path: '/alerts',      label: 'Risk Alerts',      icon: AlertTriangle,   roles: ['Admin', 'Doctor', 'Senior Doctor', 'Nurse'] },
  { path: '/rag',         label: 'Knowledge Base',   icon: BookOpen,        roles: ['Admin', 'Doctor', 'Senior Doctor'] },
  { path: '/feedback',    label: 'Patient Feedback', icon: MessageSquare,   roles: ['Admin'] },
  { path: '/admin',       label: 'Administration',   icon: Settings,        roles: ['Admin'] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen]   = useState(true);
  const [unreadCount, setUnreadCount]   = useState(0);
  const [showNotifs, setShowNotifs]     = useState(false);
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 30000);
    return () => clearInterval(interval);
  }, []);

  async function fetchUnreadCount() {
    try {
      const data = await notificationsAPI.getUnreadCount();
      setUnreadCount(data.count || 0);
    } catch {}
  }

  async function openNotifications() {
    setShowNotifs(!showNotifs);
    if (!showNotifs) {
      try {
        const data = await notificationsAPI.list({ limit: 10 });
        setNotifications(data.data || []);
      } catch {}
    }
  }

  async function handleMarkRead(id) {
    await notificationsAPI.markRead(id);
    setNotifications(n => n.map(notif => notif.id === id ? { ...notif, isRead: true } : notif));
    setUnreadCount(c => Math.max(0, c - 1));
  }

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const visibleNav = NAV_ITEMS.filter(item =>
    item.roles.length === 0 || item.roles.some(r => user?.roles?.includes(r))
  );

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">

      {/* ── Sidebar ── */}
      <aside className={`${sidebarOpen ? 'w-64' : 'w-16'} bg-primary-900 text-white flex flex-col transition-all duration-300 shrink-0`}>

        {/* Logo */}
        <div className="flex items-center justify-between px-4 py-5 border-b border-primary-700">
          {sidebarOpen && <span className="text-lg font-bold">🏥 HealthAI</span>}
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-1 rounded-lg hover:bg-primary-700">
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* User info */}
        {sidebarOpen && (
          <div className="px-4 py-3 border-b border-primary-700">
            <p className="text-sm font-medium">{user?.firstName} {user?.lastName}</p>
            <div className="flex flex-wrap gap-1 mt-1">
              {user?.roles?.map(r => (
                <span key={r} className="text-xs bg-primary-700 rounded px-1.5 py-0.5">{r}</span>
              ))}
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 py-4 overflow-y-auto">
          {visibleNav.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 text-sm transition-colors ${
                  isActive
                    ? 'bg-primary-700 text-white font-medium'
                    : 'text-primary-200 hover:bg-primary-800 hover:text-white'
                }`
              }
            >
              <item.icon size={18} className="shrink-0" />
              {sidebarOpen && <span>{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Logout */}
        <div className="p-4 border-t border-primary-700">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 text-primary-200 hover:text-white text-sm w-full px-2 py-2 rounded-lg hover:bg-primary-800 transition-colors"
          >
            <LogOut size={18} />
            {sidebarOpen && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Top bar */}
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between shrink-0">
          <h1 className="text-lg font-semibold text-gray-800">Healthcare AI Platform</h1>
          <div className="flex items-center gap-4 relative">

            {/* Bell */}
            <button onClick={openNotifications} className="relative p-2 rounded-lg hover:bg-gray-100">
              <Bell size={20} className="text-gray-600" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 bg-danger-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification dropdown */}
            {showNotifs && (
              <div className="absolute top-12 right-0 w-96 bg-white border border-gray-200 rounded-xl shadow-lg z-50">
                <div className="flex items-center justify-between px-4 py-3 border-b">
                  <h3 className="font-semibold text-gray-800">Notifications</h3>
                  <button
                    onClick={() => {
                      notificationsAPI.markAllRead();
                      setUnreadCount(0);
                      setNotifications(n => n.map(x => ({ ...x, isRead: true })));
                    }}
                    className="text-xs text-primary-600 hover:underline"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                  {notifications.length === 0 ? (
                    <p className="text-center text-gray-500 py-8 text-sm">No notifications</p>
                  ) : notifications.map(n => (
                    <div
                      key={n.id}
                      className={`px-4 py-3 cursor-pointer hover:bg-gray-50 ${!n.isRead ? 'bg-primary-50' : ''}`}
                      onClick={() => handleMarkRead(n.id)}
                    >
                      <p className={`text-sm ${!n.isRead ? 'font-semibold' : 'font-normal'} text-gray-800`}>{n.title}</p>
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.body}</p>
                      <p className="text-xs text-gray-400 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>

      {/* Click outside closes notifications */}
      {showNotifs && <div className="fixed inset-0 z-40" onClick={() => setShowNotifs(false)} />}
    </div>
  );
}
