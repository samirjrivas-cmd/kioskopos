import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppProvider, useApp } from '@/context/AppContext';
import { Layout } from '@/components/Layout';
import { AuthPage } from '@/pages/AuthPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { PosPage } from '@/pages/PosPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { ProductFormPage } from '@/pages/ProductFormPage';
import { SalesHistoryPage } from '@/pages/SalesHistoryPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SubscriptionPage } from '@/pages/SubscriptionPage';
import { AdminSubscriptionsPage } from '@/pages/AdminSubscriptionsPage';
import { SellerPortalPage } from '@/pages/SellerPortalPage';
import { POST_AUTH_REDIRECT_KEY } from '@/utils/subscription';

function AppRoutes() {
  const { user, store, authLoading, dataLoading } = useApp();

  if (authLoading || (user && !store && dataLoading)) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#F8FAFC]">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/brand/logo.png"
            alt="Kiosco VPOS"
            className="h-16 w-16 rounded-2xl object-contain bg-white p-1.5 border border-slate-200 shadow-sm animate-pulse"
          />
          <p className="text-sm font-semibold text-slate-600">Cargando Kiosco VPOS...</p>
        </div>
      </div>
    );
  }

  // Not signed in -> Auth screen
  if (!user) {
    return (
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/vendedores" element={<Navigate to="/auth?portal=vendedores" replace />} />
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    );
  }

  const wantsSellerPortal = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY) === '/vendedores';

  // Signed in, without a store -> Onboarding wizard OR standalone Seller Portal
  if (!store) {
    return (
      <Routes>
        <Route path="/vendedores" element={<SellerPortalPage standalone />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route
          path="*"
          element={
            <Navigate to={wantsSellerPortal ? '/vendedores' : '/onboarding'} replace />
          }
        />
      </Routes>
    );
  }

  // Signed in with configured store -> Full SaaS App
  return (
    <Layout>
      <Routes>
        <Route
          path="/auth"
          element={<Navigate to={wantsSellerPortal ? '/vendedores' : '/'} replace />}
        />
        <Route path="/" element={<DashboardPage />} />
        <Route path="/pos" element={<PosPage />} />
        <Route path="/catalogo" element={<CatalogPage />} />
        <Route path="/catalogo/productos/nuevo" element={<ProductFormPage />} />
        <Route path="/catalogo/productos/:id/editar" element={<ProductFormPage />} />
        <Route path="/ventas" element={<SalesHistoryPage />} />
        <Route path="/clientes" element={<CustomersPage />} />
        <Route path="/suscripcion" element={<SubscriptionPage />} />
        <Route path="/vendedores" element={<SellerPortalPage />} />
        <Route path="/admin/suscripciones" element={<AdminSubscriptionsPage />} />
        <Route path="/configuracion" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Toaster position="top-right" richColors closeButton />
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
