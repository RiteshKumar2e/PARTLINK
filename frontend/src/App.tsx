import { lazy, Suspense } from 'react';
import { CookieNotice } from './components/ui/CookieNotice';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingBlock } from './components/ui/States';
import { RequireAuth, RequirePermission, RedirectIfAuthed } from './features/app/guards';
import { AppShell } from './features/app/AppShell';
import { NotFoundPage } from './features/app/NotFoundPage';

const LandingPage = lazy(() => import('./features/marketing/LandingPage'));
const LoginPage = lazy(() => import('./features/auth/LoginPage'));
const RegisterPage = lazy(() => import('./features/auth/RegisterPage'));
const VerifyEmailPage = lazy(() => import('./features/auth/VerifyEmailPage'));
const ForgotPasswordPage = lazy(() => import('./features/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./features/auth/ResetPasswordPage'));
const OverviewPage = lazy(() => import('./features/dashboard/OverviewPage'));
const FindPartsPage = lazy(() => import('./features/parts/FindPartsPage'));
const PartDetailPage = lazy(() => import('./features/parts/PartDetailPage'));
const InventoryPage = lazy(() => import('./features/inventory/InventoryPage'));
const InventoryFormPage = lazy(() => import('./features/inventory/InventoryFormPage'));
const ImportPage = lazy(() => import('./features/inventory/ImportPage'));
const RequestsPage = lazy(() => import('./features/requests/RequestsPage'));
const NewRequestPage = lazy(() => import('./features/requests/NewRequestPage'));
const RequestDetailPage = lazy(() => import('./features/requests/RequestDetailPage'));
const QuotationsPage = lazy(() => import('./features/quotations/QuotationsPage'));
const SuppliersPage = lazy(() => import('./features/suppliers/SuppliersPage'));
const PrivacyPage = lazy(() => import('./features/legal/PrivacyPage'));
const PartScanPage = lazy(() => import('./features/parts/PartScanPage'));
const TermsPage = lazy(() => import('./features/legal/TermsPage'));
const OrganizationPage = lazy(() => import('./features/suppliers/OrganizationPage'));
const TransactionsPage = lazy(() => import('./features/transactions/TransactionsPage'));
const TransactionDetailPage = lazy(() => import('./features/transactions/TransactionDetailPage'));
const AnalyticsPage = lazy(() => import('./features/analytics/AnalyticsPage'));
const NotificationsPage = lazy(() => import('./features/notifications/NotificationsPage'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'));
const AdminPage = lazy(() => import('./features/admin/AdminPage'));

export function App() {
  return (
    <>
    <Suspense fallback={<LoadingBlock />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/p/:code" element={<PartScanPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route element={<RedirectIfAuthed />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route path="/app" element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route element={<RequirePermission permission="parts.search" />}>
              <Route path="find" element={<FindPartsPage />} />
              <Route path="parts/:id" element={<PartDetailPage />} />
            </Route>
            <Route element={<RequirePermission permission="inventory.manage" />}>
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="inventory/new" element={<InventoryFormPage />} />
              <Route path="inventory/import" element={<ImportPage />} />
              <Route path="inventory/:id" element={<InventoryFormPage />} />
            </Route>
            <Route element={<RequirePermission permission="requests.respond" />}>
              <Route path="requests" element={<RequestsPage />} />
              <Route path="quotations" element={<QuotationsPage />} />
            </Route>
            <Route element={<RequirePermission permission="requests.create" />}>
              <Route path="requests/new" element={<NewRequestPage />} />
            </Route>
            <Route path="requests/:id" element={<RequestDetailPage />} />
            <Route element={<RequirePermission permission="network.view" />}>
              <Route path="suppliers" element={<SuppliersPage />} />
              <Route path="network/:id" element={<OrganizationPage />} />
            </Route>
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="transactions/:id" element={<TransactionDetailPage />} />
            <Route element={<RequirePermission permission="analytics.view" />}>
              <Route path="analytics" element={<AnalyticsPage />} />
            </Route>
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route element={<RequirePermission permission="admin.access" />}>
              <Route path="admin/*" element={<AdminPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
        <Route path="/dashboard" element={<Navigate to="/app" replace />} />
        <Route path="*" element={<NotFoundPage standalone />} />
      </Routes>
    </Suspense>
    <CookieNotice />
    </>
  );
}
