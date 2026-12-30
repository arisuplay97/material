import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ChevronDown, ChevronsUpDown, LogOut, PanelLeft, Search } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  Sidebar as Panel,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ROLE_LABEL } from '@/lib/privacy';
import { cn } from '@/lib/utils';
import { operasional, sistem, utama, useMenuAktif } from './menu';

export function Sidebar() {
  const { user, can, logout } = useAuth();
  const [, navigate] = useLocation();
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar();
  const { menu, href } = useMenuAktif();
  const [open, setOpen] = useState(menu?.href);
  const compact = !isMobile && state === 'collapsed';
  useEffect(() => setOpen(menu?.href), [menu, href]);

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  function cariPelanggan() {
    closeMobile();
    if (href !== '/dashboard') navigate('/dashboard');
    window.setTimeout(() => document.getElementById('dashboard-search-input')?.focus(), 150);
  }

  function section(items: typeof utama, title?: string) {
    const visible = items.filter((item) => !item.access || can(item.access));
    if (!visible.length) return null;
    return (
      <nav aria-label={title ?? 'Utama'}>
        {title && !compact && <p className="mb-1.5 px-2.5 text-xs font-medium text-muted-foreground">{title}</p>}
        <SidebarMenu className="gap-1">
          {visible.map((item) => {
            const active = menu === item;
            const expanded = !compact && open === item.href;
            const icon = <item.icon className={active ? 'text-primary' : 'text-muted-foreground'} strokeWidth={1.7} />;
            const button = {
              tooltip: item.label,
              className: 'h-10 md:h-9 gap-3 px-2.5 text-[13.5px] rounded-lg cursor-pointer',
            };
            return (
              <SidebarMenuItem key={item.href}>
                {item.children ? (
                  <>
                    <SidebarMenuButton
                      {...button}
                      type="button"
                      aria-label={item.label}
                      aria-expanded={expanded}
                      isActive={active && !expanded}
                      onClick={() => {
                        if (compact) toggleSidebar();
                        setOpen(expanded ? undefined : item.href);
                      }}
                    >
                      {icon}
                      {!compact && (
                        <>
                          <span className={active ? 'font-medium' : ''}>{item.label}</span>
                          <ChevronDown
                            className={cn(
                              'ml-auto text-muted-foreground transition-transform',
                              !expanded && '-rotate-90',
                            )}
                          />
                        </>
                      )}
                    </SidebarMenuButton>
                    {expanded && (
                      <SidebarMenuSub className="mr-0 ml-[18px] gap-0.5 pr-0">
                        {item.children
                          .filter((link) => !link.internal || !user?.tamu)
                          .map((link) => (
                            <SidebarMenuSubItem key={link.href}>
                              <Link
                                href={link.href}
                                onClick={closeMobile}
                                aria-current={link.href === href ? 'page' : undefined}
                                className={cn(
                                  'flex items-center gap-2.5 h-10 md:h-9 rounded-lg px-2.5 text-[13px] hover:bg-muted',
                                  link.href === href &&
                                    'bg-blue-50 text-blue-700 font-medium dark:bg-blue-950/60 dark:text-blue-300',
                                )}
                              >
                                <link.icon
                                  className={cn('size-[15px] shrink-0', link.href !== href && 'text-muted-foreground')}
                                  strokeWidth={1.7}
                                />
                                <span>{link.label}</span>
                              </Link>
                            </SidebarMenuSubItem>
                          ))}
                      </SidebarMenuSub>
                    )}
                  </>
                ) : (
                  <SidebarMenuButton {...button} asChild isActive={active}>
                    <Link
                      href={item.href}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      onClick={closeMobile}
                    >
                      {icon}
                      {!compact && <span>{item.label}</span>}
                    </Link>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </nav>
    );
  }

  return (
    <Panel collapsible="icon" className="z-50 select-none">
      <SidebarHeader className="h-16 justify-center border-b">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex items-center gap-2.5 px-1.5 py-1 rounded-lg hover:bg-muted group-data-[collapsible=icon]:px-1"
            aria-label="Menu akun"
          >
            <img src="/slip.png" alt="PDAM" className={cn('object-contain', compact ? 'size-6' : 'size-8')} />
            {!compact && (
              <>
                <span className="min-w-0 text-left">
                  <span className="block truncate text-sm font-semibold tracking-tight">Tirta Ardhia Rinjani</span>
                  <span className="block truncate text-[11px] text-muted-foreground">WebGIS Operasional</span>
                </span>
                <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
              </>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="z-[2100]">
            <DropdownMenuLabel>
              {user?.name} · {user && ROLE_LABEL[user.role]}
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={logout}>
              <LogOut /> Keluar akun
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarHeader>
      <SidebarContent className="gap-5 px-3 py-4 group-data-[collapsible=icon]:px-2">
        {!compact && (
          <button
            type="button"
            onClick={cariPelanggan}
            className="flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-[13px] text-muted-foreground hover:bg-muted"
          >
            <Search size={15} /> Cari pelanggan
          </button>
        )}
        {section(utama)}
        {section(operasional, 'Operasional')}
        {section(sistem, 'Sistem & data')}
      </SidebarContent>
      <SidebarFooter className="h-12 flex-row items-center justify-between border-t">
        {!isMobile && (
          <button
            id="sidebar-edge-toggle"
            type="button"
            onClick={toggleSidebar}
            aria-label="Toggle sidebar"
            className="rounded-lg p-2 hover:bg-muted"
          >
            <PanelLeft size={16} />
          </button>
        )}
        {!compact && (
          <button
            type="button"
            onClick={logout}
            className="flex items-center gap-2 rounded-lg p-2 text-xs hover:bg-muted"
          >
            <LogOut size={15} /> Keluar
          </button>
        )}
      </SidebarFooter>
    </Panel>
  );
}
