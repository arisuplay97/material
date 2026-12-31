import { bersihkanDraf } from '@/lib/drafDiagnosis';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { UserProfile } from '@/types/pdam';
import { useIsMobile } from '@/hooks/use-mobile';
import { khususBak, type ModuleKey } from '@/lib/access';

/**
 * Sesi dikelola server lewat cookie httpOnly (/api/auth).
 * Browser tidak menyimpan kata sandi maupun token; profil di sini hanya
 * cerminan dari jawaban server dan tidak dipakai sebagai batas keamanan.
 */

type LoginResult = { ok: true } | { ok: false; error: string };

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  inputBakSaja: boolean;
  login: (username: string, password: string) => Promise<LoginResult>;
  /** Masuk tanpa akun; hanya dashboard, peta sebaran, dan koreksi data. */
  loginCepat: () => Promise<LoginResult>;
  /** Server mengizinkan akses cepat. */
  aksesCepat: boolean;
  logout: () => Promise<void>;
  can: (module: ModuleKey) => boolean;
  /** Akun boleh mengisi debit sumber ini. Penegakan sebenarnya ada di server. */
  bolehIsiSumber: (sumberId: number) => boolean;
  /** Akun boleh mengisi tinggi air bak ini, dan putaran valve di bak ini. */
  bolehIsiBak: (bakId: number) => boolean;
}

interface ApiUser {
  id: number;
  name: string;
  username: string;
  isAdmin: boolean;
  modules: ModuleKey[];
  sumberIds?: number[];
  bakIds?: number[];
  tamu?: boolean;
}

function toProfile(u: ApiUser): UserProfile {
  return {
    id: String(u.id),
    name: u.name,
    username: u.username,
    role: u.isAdmin ? 'admin' : 'petugas',
    department: u.isAdmin ? 'Administrator' : u.tamu ? 'Akses cepat' : 'Petugas',
    modules: u.modules,
    sumberIds: u.sumberIds ?? [],
    bakIds: u.bakIds ?? [],
    tamu: Boolean(u.tamu),
  };
}

const LEGACY_KEYS = ['pdam_tiara_session_v2', 'pdam_tiara_auth_user'];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [aksesCepat, setAksesCepat] = useState(false);

  useEffect(() => {
    try {
      LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* storage unavailable */
    }
    let cancelled = false;
    fetch('/api/auth?action=me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok && data.user) setUser(toProfile(data.user));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    fetch('/api/auth?action=opsi')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setAksesCepat(Boolean(data?.aksesCepat));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Data pelanggan hanya bisa diambil setelah login, jadi sinkronkan saat sesi aktif.
  const userId = user?.id;
  const inputBakSaja = useIsMobile() && khususBak(user);
  useEffect(() => {
    if (!userId || inputBakSaja) return;
    import('@/services/pdamDataService').then(({ pdamService }) => pdamService.syncFromCloud()).catch(() => {});
  }, [userId, inputBakSaja]);

  const login = useCallback<AuthContextType['login']>(async (username, password) => {
    try {
      const res = await fetch('/api/auth?action=login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || 'Gagal masuk. Coba lagi.' };
      }
      setUser(toProfile(data.user));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Tidak dapat terhubung ke server.' };
    }
  }, []);

  const loginCepat = useCallback<AuthContextType['loginCepat']>(async () => {
    try {
      const res = await fetch('/api/auth?action=cepat', { method: 'POST', credentials: 'same-origin' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) return { ok: false, error: data?.error || 'Akses cepat tidak tersedia.' };
      setUser(toProfile(data.user));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Tidak dapat terhubung ke server.' };
    }
  }, []);

  const logout = useCallback(async () => {
    bersihkanDraf();
    try {
      await fetch('/api/auth?action=logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      /* cookie berakhir sendiri saat masa sesi habis */
    }
    setUser(null);
  }, []);

  const can = useCallback((module: ModuleKey) => Boolean(user?.modules.includes(module)), [user]);

  const bolehIsiSumber = useCallback(
    (id: number) => Boolean(user) && (user!.sumberIds.length === 0 || user!.sumberIds.includes(id)),
    [user],
  );
  const bolehIsiBak = useCallback(
    (id: number) => Boolean(user) && (user!.bakIds.length === 0 || user!.bakIds.includes(id)),
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, inputBakSaja, login, loginCepat, aksesCepat, logout, can, bolehIsiSumber, bolehIsiBak }),
    [user, loading, inputBakSaja, login, loginCepat, aksesCepat, logout, can, bolehIsiSumber, bolehIsiBak],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
