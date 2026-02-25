import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/layout/Layout';

// Auth pages
import LoginPage from './pages/auth/LoginPage';

// Feature pages
import DashboardPage from './pages/DashboardPage';
import PatientsListPage from './pages/patients/PatientsListPage';
import PatientDetailPage from './pages/patients/PatientDetailPage';
import PatientCreatePage from './pages/patients/PatientCreatePage';
import AppointmentsPage from './pages/appointments/AppointmentsPage';
import AppointmentCreatePage from './pages/appointments/AppointmentCreatePage';
import ClinicalNotesPage from './pages/clinical/ClinicalNotesPage';
import ConsultationPage from './pages/clinical/ConsultationPage';
import LabResultsPage from './pages/lab/LabResultsPage';
import LabUploadPage from './pages/lab/LabUploadPage';
import ImagingPage from './pages/imaging/ImagingPage';
import ImagingUploadPage from './pages/imaging/ImagingUploadPage';
import BillingPage from './pages/billing/BillingPage';
import InvoiceCreatePage from './pages/billing/InvoiceCreatePage';
import DischargePage from './pages/discharge/DischargePage';
import AlertsPage from './pages/alerts/AlertsPage';
import FeedbackPage from './pages/feedback/FeedbackPage';
import RAGPage from './pages/rag/RAGPage';
import AdminPage from './pages/admin/AdminPage';

function ProtectedRoute({ children, allowedRoles }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.some((r) => user.roles?.includes(r))) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={!user ? <LoginPage /> : <Navigate to="/" replace />} />

      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<DashboardPage />} />

        {/* Patient Module */}
        <Route path="patients" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing', 'Radiologist']}><PatientsListPage /></ProtectedRoute>} />
        <Route path="patients/new" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><PatientCreatePage /></ProtectedRoute>} />
        <Route path="patients/:id" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing', 'Radiologist']}><PatientDetailPage /></ProtectedRoute>} />

        {/* Appointments Module */}
        <Route path="appointments" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing']}><AppointmentsPage /></ProtectedRoute>} />
        <Route path="appointments/new" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><AppointmentCreatePage /></ProtectedRoute>} />

        {/* Clinical Module */}
        <Route path="clinical" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><ClinicalNotesPage /></ProtectedRoute>} />
        <Route path="clinical/consultation/:id" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><ConsultationPage /></ProtectedRoute>} />

        {/* Lab Module */}
        <Route path="lab" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist']}><LabResultsPage /></ProtectedRoute>} />
        <Route path="lab/upload" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><LabUploadPage /></ProtectedRoute>} />
        <Route path="lab/submit" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><LabUploadPage /></ProtectedRoute>} />

        {/* Imaging Module */}
        <Route path="imaging" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist']}><ImagingPage /></ProtectedRoute>} />
        <Route path="imaging/upload" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Radiologist']}><ImagingUploadPage /></ProtectedRoute>} />

        {/* Billing Module */}
        <Route path="billing" element={<ProtectedRoute allowedRoles={['Admin', 'Billing', 'Doctor', 'Senior Doctor']}><BillingPage /></ProtectedRoute>} />
        <Route path="billing/invoice/new" element={<ProtectedRoute allowedRoles={['Admin', 'Billing']}><InvoiceCreatePage /></ProtectedRoute>} />

        <Route path="discharge" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><DischargePage /></ProtectedRoute>} />

        {/* Alerts Module */}
        <Route path="alerts" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor', 'Nurse']}><AlertsPage /></ProtectedRoute>} />

        {/* Feedback Module */}
        <Route path="feedback" element={<ProtectedRoute allowedRoles={['Admin']}><FeedbackPage /></ProtectedRoute>} />
        
        {/* RAG Module */}
        <Route path="rag" element={<ProtectedRoute allowedRoles={['Admin', 'Doctor', 'Senior Doctor']}><RAGPage /></ProtectedRoute>} />

        {/* Admin Module */}
        <Route path="admin" element={<ProtectedRoute allowedRoles={['Admin']}><AdminPage /></ProtectedRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
