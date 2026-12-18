import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { OfflineIndicator } from './components/PWAInstallButton';
import { MinimalContactPage, MinimalLegalPage, MinimalSupportPage } from './pages/MinimalFooterPages';
import { InitialSetupPage, InviteAcceptPage, LoginPage, StaffApplyPage } from './pages/AuthPages';
import { AccessDeniedPage, SuperAdminLoginPage } from './pages/SuperAdminAuth';
import { SuperAdminPortal } from './pages/super-admin/SuperAdminPortal';
import { PortalLayout } from './pages/portal/PortalLayout';
import { DashboardView } from './pages/portal/DashboardView';
import { CrmView } from './pages/portal/CrmView';
import { FinanceView } from './pages/portal/FinanceView';
import { OperationsView } from './pages/portal/OperationsView';
import { HrSecurityView } from './pages/portal/HrSecurityView';
import { TrainingView } from './pages/portal/TrainingView';
import { OrderPaymentPage } from './pages/OrderPaymentPage';

const STAFF_PORTAL_ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'SALES_MANAGER',
  'FINANCE_MANAGER',
  'FINANCE_EXECUTIVE',
  'OPERATIONS_MANAGER',
  'PROJECT_MANAGER',
  'HR_MANAGER',
]);

const ProtectedRoute: React.FC<{ children: React.ReactNode; requireManagerOrAdmin?: boolean }> = ({
  children,
  requireManagerOrAdmin = false,
}) => {
  const { user, mfaRequired } = useAuth();
  if (!user || mfaRequired) {
    return <Navigate to={requireManagerOrAdmin ? '/admin/login' : '/staff/login'} replace />;
  }
  if (requireManagerOrAdmin && !STAFF_PORTAL_ADMIN_ROLES.has(user.roleCode)) {
    return (
      <AccessDeniedPage
        title="Admin Access Required"
        message="Your current account role does not have permission to open Admin or Manager dashboards."
        loginHref="/staff/dashboard"
        loginLabel="Return to Staff Workspace"
      />
    );
  }
  return <PortalLayout>{children}</PortalLayout>;
};

const SuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, mfaRequired } = useAuth();
  if (!user) {
    return <Navigate to="/super-admin/login" replace />;
  }
  if (
    user.roleCode !== 'SUPER_ADMIN' ||
    user.authMethod !== 'GOOGLE' ||
    !user.mfaEnabled ||
    !user.mfaVerifiedInSession ||
    mfaRequired
  ) {
    return (
      <AccessDeniedPage
        title="Super Admin Access Denied"
        message="The Control Center is strictly restricted to the pre-authorized Founder account authenticated via Google OAuth with verified TOTP MFA."
        loginHref="/super-admin/login"
        loginLabel="Sign in at Founder Portal"
      />
    );
  }
  return <>{children}</>;
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Direct Login Portal: Root / redirects strictly to Staff Login (no public marketing homepage) */}
          <Route path="/" element={<Navigate to="/staff/login" replace />} />
          <Route path="/login" element={<Navigate to="/staff/login" replace />} />

          {/* Strictly Separated Authentication Portals */}
          <Route path="/staff/login" element={<LoginPage portal="staff" />} />
          <Route path="/admin/login" element={<LoginPage portal="admin" />} />
          <Route path="/admin/initial-setup" element={<InitialSetupPage />} />
          <Route path="/super-admin/login" element={<SuperAdminLoginPage />} />

          {/* Approved Onboarding Flows (No public registration link shown on login card) */}
          <Route path="/staff/apply" element={<StaffApplyPage />} />
          <Route path="/invite/:token" element={<InviteAcceptPage />} />

          {/* Official Order Payment Page (No Customer Login / No Customer Dashboard) */}
          <Route path="/pay/:orderNumber" element={<OrderPaymentPage />} />

          {/* Compact Footer Legal & Support Pages */}
          <Route path="/help-support" element={<MinimalSupportPage />} />
          <Route path="/contact" element={<MinimalContactPage />} />
          <Route path="/privacy-policy" element={<MinimalLegalPage slug="privacy-policy" fallbackTitle="Privacy Policy" />} />
          <Route path="/terms" element={<MinimalLegalPage slug="terms" fallbackTitle="Terms & Conditions" />} />
          <Route path="/refund-policy" element={<MinimalLegalPage slug="refund-policy" fallbackTitle="Refund Policy" />} />

          {/* Exclusive Founder-Only Super Admin Dashboard & Modules */}
          <Route path="/super-admin" element={<Navigate to="/super-admin/dashboard" replace />} />
          <Route
            path="/super-admin/dashboard"
            element={
              <SuperAdminRoute>
                <SuperAdminPortal />
              </SuperAdminRoute>
            }
          />
          <Route
            path="/super-admin/*"
            element={
              <SuperAdminRoute>
                <SuperAdminPortal />
              </SuperAdminRoute>
            }
          />

          {/* Role-Specific Staff & Manager Dashboards */}
          <Route path="/admin/dashboard" element={<ProtectedRoute requireManagerOrAdmin><DashboardView /></ProtectedRoute>} />
          <Route path="/manager/dashboard" element={<ProtectedRoute requireManagerOrAdmin><DashboardView /></ProtectedRoute>} />
          <Route path="/manager/finance" element={<ProtectedRoute requireManagerOrAdmin><FinanceView /></ProtectedRoute>} />
          <Route path="/manager/operations" element={<ProtectedRoute requireManagerOrAdmin><OperationsView defaultTab="projects" /></ProtectedRoute>} />
          <Route path="/manager/hr" element={<ProtectedRoute requireManagerOrAdmin><HrSecurityView defaultTab="staff" /></ProtectedRoute>} />
          <Route path="/staff/dashboard" element={<ProtectedRoute><DashboardView /></ProtectedRoute>} />
          <Route path="/staff/support" element={<ProtectedRoute><OperationsView defaultTab="support" /></ProtectedRoute>} />
          <Route path="/staff/training" element={<ProtectedRoute><TrainingView /></ProtectedRoute>} />
          <Route path="/developer/dashboard" element={<ProtectedRoute><OperationsView defaultTab="projects" /></ProtectedRoute>} />

          {/* Core Portal Modules */}
          <Route path="/portal/crm" element={<ProtectedRoute><CrmView /></ProtectedRoute>} />
          <Route path="/portal/finance" element={<ProtectedRoute><FinanceView /></ProtectedRoute>} />
          <Route path="/portal/operations" element={<ProtectedRoute><OperationsView /></ProtectedRoute>} />
          <Route path="/portal/hr-security" element={<ProtectedRoute><HrSecurityView /></ProtectedRoute>} />

          {/* All unknown / removed marketing paths redirect to direct Staff Login */}
          <Route path="*" element={<Navigate to="/staff/login" replace />} />
        </Routes>
        <OfflineIndicator />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
