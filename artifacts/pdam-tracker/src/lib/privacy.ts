import type { UserRole } from '@/types/pdam';

/**
 * Aturan tampilan per peran. Hak akses data ditegakkan di server (/api);
 * fungsi di sini hanya mengatur apa yang ditampilkan.
 * Keputusan PDAM: setiap akun yang login boleh melihat data pelanggan lengkap.
 */
export const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Admin',
  petugas: 'Petugas',
};

/** Name, address, exact coordinates, street view. */
export function canSeePII(role?: UserRole | null): boolean {
  return Boolean(role);
}

export function canExport(role?: UserRole | null): boolean {
  return Boolean(role);
}

export function canManageData(role?: UserRole | null): boolean {
  return role === 'admin';
}

export function maskName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  const [first] = trimmed.split(/\s+/);
  return `${first.charAt(0)}${'•'.repeat(Math.max(3, first.length - 1))}`;
}

export function displayName(name: string, role?: UserRole | null): string {
  return canSeePII(role) ? name : maskName(name);
}

export function maskAddress(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return '-';
  const parts = trimmed.split(',');
  return parts.length > 1 ? `***, ${parts[parts.length - 1].trim()}` : '*** (Dibatasi UU PDP)';
}

export function displayAddress(address: string, role?: UserRole | null): string {
  return canSeePII(role) ? address : maskAddress(address);
}

export function displayCoordinates(lat: number, lng: number, role?: UserRole | null): string {
  if (canSeePII(role)) {
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  }
  return `${lat.toFixed(2)}***, ${lng.toFixed(2)}***`;
}
