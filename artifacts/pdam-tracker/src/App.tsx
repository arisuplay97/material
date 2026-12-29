import React, { Suspense, lazy } from 'react';
import { Route, Switch, Redirect, Router as WouterRouter } from 'wouter';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppLayout } from '@/components/layout/AppLayout';
import { Toaster } from '@/components/ui/sonner';

// New PDAM Tirta Ardhia Rinjani GIS & Dashboard Pages
import Login from '@/pages/login';
import ValvePage from '@/pages/distribusi/valve';
import MonitoringBak from '@/pages/distribusi/monitoring';
import DiagnosisDistribusi from '@/pages/distribusi/diagnosis';
import RiwayatInput from '@/pages/distribusi/riwayat';
import SumberAir from '@/pages/distribusi/sumber';
import AlurDistribusi from '@/pages/distribusi/alur';
import ModeTv from '@/pages/distribusi/tv';
import HalamanSpam from '@/pages/distribusi/spam';
import NotFound from '@/pages/not-found';

// Halaman berat (peta, data pelanggan) dimuat saat dibuka, supaya halaman input bak tetap ringan di HP.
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
  return (
    <Switch>
      <Route path="/login" component={Login} />

      {/* 3 Menu Utama Sesuai PRD Section 1 */}
      <ProtectedRoute path="/nrw" component={Nrw} />
      <ProtectedRoute path="/dashboard" component={Dashboard} />
      <ProtectedRoute path="/gis" component={GisMap} />
      <ProtectedRoute path="/gis-map" component={GisMap} />
      <ProtectedRoute path="/settings" component={Settings} />
      <ProtectedRoute path="/data-correction" component={DataCorrection} />
      <ProtectedRoute path="/distribusi/spam" component={HalamanSpam} />
      <ProtectedRoute path="/distribusi/sumber" component={SumberAir} />
      <ProtectedRoute path="/distribusi/monitoring" component={MonitoringBak} />
      <ProtectedRoute path="/distribusi/valve" component={ValvePage} />
      <ProtectedRoute path="/distribusi/alur" component={AlurDistribusi} />
      <ProtectedRoute path="/distribusi/diagnosis" component={DiagnosisDistribusi} />
      <ProtectedRoute path="/distribusi/riwayat" component={RiwayatInput} />
      <Route path="/tv" component={ModeTv} />
      <Route path="/distribusi">
        {() => <Redirect to="/distribusi/monitoring" />}
      </Route>

      {/* Redirect root to dashboard */}
      <Route path="/">
        {() => <Redirect to="/dashboard" />}
      </Route>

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
            <Router />
          </WouterRouter>
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
