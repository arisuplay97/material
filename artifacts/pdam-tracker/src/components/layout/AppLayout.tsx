import React from 'react';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { useAuth } from '@/contexts/AuthContext';
import { Link, Redirect, useLocation } from 'wouter';
import { usePdamData } from '@/hooks/usePdamData';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { MODULE_OPTIONS, moduleForPath } from '@/lib/access';
import { RefreshCw } from 'lucide-react';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, can } = useAuth();
  const [location] = useLocation();
  const { cloudSyncProgress } = usePdamData();

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background text-[13px] text-[#71717a]">
        Memeriksa sesi…
      </div>
    );
  }

  if (!user) {
    return <Redirect to="/login" />;
  }

  const required = moduleForPath(location);
  const allowed = !required || can(required);
  const requiredLabel = MODULE_OPTIONS.find((m) => m.key === required)?.label;

  const syncPct =
    cloudSyncProgress && cloudSyncProgress.total > 0
      ? Math.min(100, Math.round((cloudSyncProgress.completed / cloudSyncProgress.total) * 100))
      : 0;

  return (
    <SidebarProvider defaultOpen={true}>
      <div className="flex h-screen w-full bg-background overflow-hidden text-foreground">
        {/* Collapsible Sidebar */}
        <Sidebar />

        {/* Main Content Area — isolated stacking context so internal GIS z-index never leaks above mobile sidebar */}
        <SidebarInset className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-background">
          <Navbar />
          {cloudSyncProgress && (
            <div className="shrink-0 border-b border-[#bfdbfe] dark:border-blue-900/60 bg-[#eff6ff] dark:bg-blue-950/40 px-4 sm:px-6 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#1e3a8a] dark:text-blue-200">
                <div className="flex items-center gap-2 font-medium">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#1368f6] shrink-0" />
                  <span>
                    {cloudSyncProgress.mode === 'push'
                      ? 'Mengunggah data pelanggan ke server database — jangan tutup atau refresh halaman'
                      : 'Menarik data pelanggan terbaru dari server database...'}
                  </span>
                </div>
                <span className="tabular-nums font-semibold">
                  {cloudSyncProgress.completed.toLocaleString('id-ID')} / {cloudSyncProgress.total.toLocaleString('id-ID')} ({syncPct}%)
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#dbeafe] dark:bg-blue-900/60 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1368f6] transition-all duration-300"
                  style={{ width: `${Math.max(syncPct, 2)}%` }}
                />
              </div>
            </div>
          )}
          <main className="flex-1 overflow-y-auto relative bg-background">
            {allowed ? (
              children
            ) : (
              <div className="mx-auto mt-16 max-w-md px-6 text-center">
                <h2 className="text-[16px] font-semibold text-[#18181b] dark:text-zinc-100">
                  Akun Anda belum punya akses ke {requiredLabel}
                </h2>
                <p className="mt-2 text-[13px] leading-relaxed text-[#71717a]">
                  Hak akses diatur oleh admin. Hubungi admin bila halaman ini diperlukan untuk pekerjaan Anda.
                </p>
                <Link
                  href="/dashboard"
                  className="mt-5 inline-flex h-9 items-center rounded-lg border border-[#e4e4e7] dark:border-zinc-700 px-3.5 text-[13px] font-medium text-[#18181b] dark:text-zinc-100 hover:bg-[#f4f4f5] dark:hover:bg-zinc-800"
                >
                  Kembali ke ringkasan
                </Link>
              </div>
            )}
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
