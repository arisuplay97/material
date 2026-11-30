import React from 'react';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { useAuth } from '@/contexts/AuthContext';
import { Link, Redirect, useLocation } from 'wouter';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { MODULE_OPTIONS, moduleForPath } from '@/lib/access';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, can } = useAuth();
  const [location] = useLocation();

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

  return (
    <SidebarProvider defaultOpen={true}>
      <div className="flex h-screen w-full bg-background overflow-hidden text-foreground">
        {/* Collapsible Sidebar */}
        <Sidebar />

        {/* Main Content Area — isolated stacking context so internal GIS z-index never leaks above mobile sidebar */}
        <SidebarInset className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-background">
          <Navbar />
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
