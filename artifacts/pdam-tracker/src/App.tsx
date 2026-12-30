import React, { Suspense, lazy } from 'react';
import { Route, Switch, Redirect, useLocation, Router as WouterRouter } from 'wouter';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';

import Login from '@/pages/login';
import PenjagaBak from '@/pages/distribusi/PenjagaBak';

// Login dan form petugas tidak memuat peta, data pelanggan, atau navigasi desktop.
const AppLayout = lazy(() => import('@/components/layout/AppLayout').then((m) => ({ default: m.AppLayout })));
const ValvePage = lazy(() => import('@/pages/distribusi/valve'));
const DashboardProduksi = lazy(() => import('@/pages/produksi'));
const MonitoringBak = lazy(() => import('@/pages/distribusi/monitoring'));
const DiagnosisDistribusi = lazy(() => import('@/pages/distribusi/diagnosis'));
const RiwayatInput = lazy(() => import('@/pages/distribusi/riwayat'));
const SumberAir = lazy(() => import('@/pages/distribusi/sumber'));
const AlurDistribusi = lazy(() => import('@/pages/distribusi/alur'));
const ModeTv = lazy(() => import('@/pages/distribusi/tv'));
const HalamanSpam = lazy(() => import('@/pages/distribusi/spam'));
const NotFound = lazy(() => import('@/pages/not-found'));

const Nrw = lazy(() => import('@/pages/nrw'));
const Dashboard = lazy(() => import('@/pages/dashboard'));
const GisMap = lazy(() => import('@/pages/gis-map'));
const Settings = lazy(() => import('@/pages/settings'));
const DataCorrection = lazy(() => import('@/pages/data-correction'));

function ProtectedRoute({ component: Component, ...rest }: any) {
  return (
    <Route {...rest}>
      {(params) => (
        <AppLayout>
          <Suspense fallback={<div className="p-6 text-[13px] text-[#71717a]">Memuat halaman…</div>}>
            <Component params={params} />
          </Suspense>
        </AppLayout>
      )}
    </Route>
  );
}

function Router() {
  const { inputBakSaja, loading, user } = useAuth();
  const [path] = useLocation();
  if (loading) return <div className="p-6 text-sm text-muted-foreground">Memeriksa sesi…</div>;
  if (!user && path !== '/login') return <Redirect to="/login" replace />;
  if (inputBakSaja) {
    return path === '/distribusi/monitoring' ? <PenjagaBak /> : <Redirect to="/distribusi/monitoring" replace />;
  }

  return (
    <Switch>
      <Route path="/login" component={Login} />

      <ProtectedRoute path="/nrw" component={Nrw} />
      <ProtectedRoute path="/nrw/neraca" component={Nrw} />
      <ProtectedRoute path="/nrw/analisis" component={Nrw} />
      <ProtectedRoute path="/nrw/dma" component={Nrw} />
      <ProtectedRoute path="/dashboard" component={Dashboard} />
      <ProtectedRoute path="/gis" component={GisMap} />
      <ProtectedRoute path="/gis-map" component={GisMap} />
      <ProtectedRoute path="/settings" component={Settings} />
      <ProtectedRoute path="/data-correction" component={DataCorrection} />
      <ProtectedRoute path="/distribusi/spam" component={HalamanSpam} />
      <ProtectedRoute path="/produksi" component={DashboardProduksi} />
      <ProtectedRoute path="/produksi/sumber" component={SumberAir} />
      <Route path="/distribusi/sumber">
        <Redirect to="/produksi/sumber" replace />
      </Route>
      <ProtectedRoute path="/distribusi/monitoring" component={MonitoringBak} />
      <ProtectedRoute path="/distribusi/valve" component={ValvePage} />
      <ProtectedRoute path="/distribusi/alur" component={AlurDistribusi} />
      <ProtectedRoute path="/distribusi/diagnosis" component={DiagnosisDistribusi} />
      <ProtectedRoute path="/distribusi/riwayat" component={RiwayatInput} />
      <Route path="/tv" component={ModeTv} />
      <Route path="/distribusi">{() => <Redirect to="/distribusi/monitoring" />}</Route>

      {/* Redirect root to dashboard */}
      <Route path="/">{() => <Redirect to="/dashboard" />}</Route>

      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <AuthProvider>
          <WouterRouter base={import.meta.env.BASE_URL?.replace(/\/$/, '') || ''}>
            <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Memuat halaman…</div>}>
              <Router />
            </Suspense>
          </WouterRouter>
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
