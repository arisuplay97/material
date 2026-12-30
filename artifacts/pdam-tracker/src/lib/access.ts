import type { UserProfile } from '../types/pdam';

export const MODULE_KEYS = ['peta', 'koreksi', 'distribusi', 'in_sumber', 'in_bak', 'in_valve', 'nrw', 'master'] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

/** Modul yang dapat dicentang admin per akun. Penegakan sebenarnya ada di server (/api). */
export const MODULE_OPTIONS: { key: ModuleKey; label: string; desc: string }[] = [
  { key: 'peta', label: 'Pemetaan GIS', desc: 'Peta sebaran, anomali batas, titik dobel' },
  { key: 'koreksi', label: 'Koreksi data', desc: 'Audit dan perbaikan data pelanggan' },
  { key: 'distribusi', label: 'Produksi & Distribusi', desc: 'Sumber air, SPAM, monitoring bak, valve dan riwayat input' },
  { key: 'nrw', label: 'NRW', desc: 'Lihat dan catat neraca air bulanan semua wilayah' },
  { key: 'master', label: 'Master & database', desc: 'Upload data, acuan wilayah, sinkronisasi' },
];

/** Bagian Distribusi yang boleh diisi akun. Semua akun Distribusi tetap bisa melihat status sumber, bak, dan valve. */
export const INPUT_DISTRIBUSI: { key: ModuleKey; label: string; desc: string }[] = [
  { key: 'in_sumber', label: 'Isi sumber', desc: 'Penjaga sumber: debit atau sumber mati' },
  { key: 'in_bak', label: 'Isi bak', desc: 'Petugas bak: tinggi air dan tekanan' },
  { key: 'in_valve', label: 'Isi valve', desc: 'Teknik: putaran valve dan diagnosis' },
];

/** Halaman pertama setelah login, menurut tugas akun. */
export function halamanAwal(can: (m: ModuleKey) => boolean): string {
  if (can('nrw') && !can('peta') && !can('distribusi')) return '/nrw';
  if (!can('distribusi') || can('peta')) return '/dashboard';
  if (can('in_bak')) return '/distribusi/monitoring';
  if (can('in_sumber')) return '/produksi/sumber';
  return '/distribusi/diagnosis';
}

/** Modul yang dibutuhkan untuk membuka sebuah halaman; null = cukup login. */
export function moduleForPath(pathname: string): ModuleKey | null {
  if (pathname.startsWith('/nrw')) return 'nrw';
  if (pathname.startsWith('/gis')) return 'peta';
  if (pathname.startsWith('/data-correction')) return 'koreksi';
  if (pathname.startsWith('/distribusi') || pathname.startsWith('/produksi')) return 'distribusi';
  if (pathname.startsWith('/settings')) return 'master';
  return null;
}

/** Petugas dengan tugas lain tetap perlu navigasi penuh di ponsel. */
export function khususBak(user: Pick<UserProfile, 'role' | 'modules' | 'tamu'> | null): boolean {
  if (!user || user.tamu || user.role !== 'petugas') return false;
  const { modules } = user;
  return modules.includes('distribusi') && modules.includes('in_bak') &&
    modules.every((m) => m === 'distribusi' || m === 'in_bak');
}
