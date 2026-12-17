import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, type ReactElement } from 'react';
import { AppLayout } from '@/layouts/AppLayout';
import { AISathiLayout } from '@/layouts/AISathiLayout';
import { ROUTES } from '@/constants/routes';
import { LoginPage } from '@/pages/authentication/LoginPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { useAuthStore } from '@/stores/authStore';
import { ProtectedRoute } from './ProtectedRoute';
const ExcelImportPage = lazy(() => import('@/pages/ai-sathi/ExcelImportPage').then((m) => ({ default: m.ExcelImportPage })));
const ConversationPage = lazy(() => import('@/pages/ai-sathi/ConversationPage').then((m) => ({ default: m.ConversationPage })));
const ScanInvoicePage = lazy(() => import('@/pages/ai-sathi/ScanInvoicePage').then((m) => ({ default: m.ScanInvoicePage })));
const StockAdvicePage = lazy(() => import('@/pages/ai-sathi/StockAdvicePage').then((m) => ({ default: m.StockAdvicePage })));
const DocumentsPage = lazy(() => import('@/pages/ai-sathi/DocumentsPage').then((m) => ({ default: m.DocumentsPage })));
const BillingPage = lazy(() => import('@/pages/sales/BillingPage').then((m) => ({ default: m.BillingPage })));
const InvoicePage = lazy(() => import('@/pages/sales/InvoicePage').then((m) => ({ default: m.InvoicePage })));
const InventoryPage = lazy(() => import('@/pages/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const LedgerPage = lazy(() => import('@/pages/accounting/LedgerPage').then((m) => ({ default: m.LedgerPage })));
const ProfitLossPage = lazy(() => import('@/pages/accounting/ProfitLossPage').then((m) => ({ default: m.ProfitLossPage })));
const CashBankPage = lazy(() => import('@/pages/accounting/CashBankPage').then((m) => ({ default: m.CashBankPage })));
const GSTPage = lazy(() => import('@/pages/gst/GSTPage').then((m) => ({ default: m.GSTPage })));
const GSTBillPage = lazy(() => import('@/pages/gst/GSTBillPage').then((m) => ({ default: m.GSTBillPage })));
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const BusinessProfilePage = lazy(() => import('@/pages/business/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage })));

// Each screen is its own chunk, downloaded the first time it is opened (login and the dashboard come with the app).

/**
 * Old AI Sathi addresses (one chat per topic, /ai-sathi/c/<id>) all open the person's one conversation,
 * keeping a question passed along (and the documents mode for "ask your documents").
 */
function ToChat({ mode }: { mode?: 'pdf' }) {
  const { state } = useLocation();
  return <Navigate to={ROUTES.aiSathi} replace state={{ ...(state as object | null), ...(mode ? { mode } : {}) }} />;
}

/** Screens that show money, accounts or reports are for the owner; helpers are sent to billing. */
function OwnerOnly({ children }: { children: ReactElement }) {
  const role = useAuthStore((st) => st.user?.role);
  return role === 'helper' ? <Navigate to={ROUTES.sales} replace /> : children;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to={ROUTES.dashboard} replace />} />
          <Route path={ROUTES.dashboard} element={<DashboardPage />} />
          <Route path={ROUTES.aiSathi} element={<AISathiLayout />}>
            <Route index element={<ConversationPage />} />
            <Route path={ROUTES.aiImport} element={<ExcelImportPage />} />
            <Route path={ROUTES.aiImportJob} element={<ExcelImportPage />} />
            <Route path={ROUTES.aiConversation} element={<ToChat />} />
            <Route path={ROUTES.aiProducts} element={<ToChat />} />
            <Route path={ROUTES.aiCustomers} element={<ToChat />} />
            <Route path={ROUTES.aiPurchases} element={<ToChat />} />
            <Route path={ROUTES.aiAsk} element={<ToChat />} />
            <Route path={ROUTES.aiScan} element={<ScanInvoicePage />} />
            <Route path={ROUTES.aiAdvice} element={<StockAdvicePage />} />
            <Route path={ROUTES.aiDocuments} element={<DocumentsPage />} />
            <Route path={ROUTES.aiDocsChat} element={<ToChat mode="pdf" />} />
          </Route>
          <Route path={ROUTES.sales} element={<BillingPage />} />
          <Route path={ROUTES.invoice} element={<InvoicePage />} />
          <Route path={ROUTES.inventory} element={<InventoryPage />} />
          <Route path={ROUTES.ledger} element={<OwnerOnly><LedgerPage /></OwnerOnly>} />
          <Route path={ROUTES.profitLoss} element={<OwnerOnly><ProfitLossPage /></OwnerOnly>} />
          <Route path={ROUTES.bankCash} element={<OwnerOnly><CashBankPage /></OwnerOnly>} />
          <Route path={ROUTES.gst} element={<OwnerOnly><GSTPage /></OwnerOnly>} />
          <Route path={ROUTES.gstBill} element={<GSTBillPage />} />
          <Route path={ROUTES.reports} element={<OwnerOnly><ReportsPage /></OwnerOnly>} />
          <Route path={ROUTES.businessProfile} element={<BusinessProfilePage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.dashboard} replace />} />
    </Routes>
  );
}
