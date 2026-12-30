import { useLocation, useSearch } from 'wouter';
import {
  Activity,
  ChartNoAxesCombined,
  ChartSpline,
  Copy,
  Database,
  Droplets,
  Factory,
  Gauge,
  Globe,
  History,
  Home,
  LayoutDashboard,
  MapPinned,
  MonitorPlay,
  Network,
  ScanLine,
  Scale,
  SlidersHorizontal,
  Stethoscope,
  TriangleAlert,
  Waves,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleKey } from '@/lib/access';

type Item = { label: string; href: string; icon: LucideIcon; internal?: boolean };
type Menu = Item & { access?: ModuleKey; children?: Item[] };

export const utama: Menu[] = [
  { label: 'Ringkasan utama', href: '/dashboard', icon: Home },
  {
    label: 'Pemetaan GIS',
    href: '/gis',
    icon: Globe,
    access: 'peta',
    children: [
      { label: 'Peta sebaran', href: '/gis', icon: MapPinned },
      { label: 'Anomali batas', href: '/gis?kual=anomaly', icon: TriangleAlert, internal: true },
      { label: 'Titik dobel', href: '/gis?kual=colocation', icon: Copy, internal: true },
    ],
  },
];

export const operasional: Menu[] = [
  {
    label: 'Produksi',
    href: '/produksi',
    icon: Factory,
    access: 'distribusi',
    children: [
      { label: 'Dashboard Produksi', href: '/produksi', icon: LayoutDashboard },
      { label: 'Sumber Air', href: '/produksi/sumber', icon: Waves },
    ],
  },
  {
    label: 'Distribusi',
    href: '/distribusi',
    icon: Droplets,
    access: 'distribusi',
    children: [
      { label: 'SPAM', href: '/distribusi/spam', icon: Network },
      { label: 'Monitoring bak', href: '/distribusi/monitoring', icon: Gauge },
      { label: 'Valve', href: '/distribusi/valve', icon: SlidersHorizontal },
      { label: 'Alur distribusi', href: '/distribusi/alur', icon: Workflow },
      { label: 'Diagnosis distribusi', href: '/distribusi/diagnosis', icon: Stethoscope },
      { label: 'Riwayat input', href: '/distribusi/riwayat', icon: History },
      { label: 'Mode TV', href: '/tv', icon: MonitorPlay },
    ],
  },
  {
    label: 'NRW',
    href: '/nrw',
    icon: ChartNoAxesCombined,
    access: 'nrw',
    children: [
      { label: 'Dashboard NRW', href: '/nrw', icon: LayoutDashboard },
      { label: 'Neraca Air', href: '/nrw/neraca', icon: Scale },
      { label: 'Analisis Kehilangan', href: '/nrw/analisis', icon: ChartSpline },
      { label: 'DMA', href: '/nrw/dma', icon: ScanLine },
    ],
  },
];

export const sistem: Menu[] = [
  { label: 'Koreksi data', href: '/data-correction', icon: Activity, access: 'koreksi' },
  { label: 'Master & database', href: '/settings', icon: Database, access: 'master' },
];

const semua = [...utama, ...operasional, ...sistem];

export function useMenuAktif() {
  const [path] = useLocation();
  const kualitas = new URLSearchParams(useSearch()).get('kual');
  const peta = path === '/gis' || path === '/gis-map';
  const href = peta ? (kualitas === 'anomaly' || kualitas === 'colocation' ? '/gis?kual=' + kualitas : '/gis') : path;
  const menu = semua.find((item) => item.href === href || item.children?.some((link) => link.href === href));
  return { menu, href, halaman: menu?.children?.find((item) => item.href === href)?.label ?? menu?.label };
}
