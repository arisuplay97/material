import { createSql, type Sql } from './db.js';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Autentikasi sisi server untuk seluruh fungsi di /api.
 * Sesi = cookie httpOnly bertanda tangan HMAC; data akun selalu dibaca ulang
 * dari tabel app_users sehingga penonaktifan akun langsung berlaku.
 */

export const MODULES = ['peta', 'koreksi', 'distribusi', 'in_sumber', 'in_bak', 'in_valve', 'nrw', 'master'] as const;
/** Bagian Distribusi yang boleh diisi akun: sumber, bak, atau valve. Melihat status cukup dengan modul distribusi. */
const INPUT_DISTRIBUSI = ['in_sumber', 'in_bak', 'in_valve'] as const;

// Akun Distribusi tanpa satu pun hak isi (akun lama) dianggap boleh mengisi semuanya.
function lengkapiDistribusi(mods: ModuleKey[]): ModuleKey[] {
  if (!mods.includes('distribusi')) return mods.filter((m) => !(INPUT_DISTRIBUSI as readonly string[]).includes(m));
  if (INPUT_DISTRIBUSI.some((m) => mods.includes(m))) return mods;
  return MODULES.filter((m) => mods.includes(m) || (INPUT_DISTRIBUSI as readonly string[]).includes(m));
}
export type ModuleKey = (typeof MODULES)[number];

export interface SessionUser {
  id: number;
  name: string;
  username: string;
  isAdmin: boolean;
  modules: ModuleKey[];
  /** Sumber dan bak yang boleh diisi akun ini. Kosong berarti semuanya. Admin selalu kosong. */
  sumberIds: number[];
  bakIds: number[];
  /** Sesi akses cepat: tanpa akun, hanya melihat dashboard, peta sebaran, dan koreksi data. */
  tamu?: boolean;
}

/** Akses cepat aktif kecuali env AKSES_CEPAT diisi "off". Hapus bagian ini saat akses cepat ditiadakan. */
export function aksesCepatAktif(): boolean {
  return String(process.env.AKSES_CEPAT || '').trim().toLowerCase() !== 'off';
}

const AKUN_TAMU: SessionUser = {
  id: 0,
  name: 'Akses Cepat',
  username: 'akses-cepat',
  isAdmin: false,
  modules: ['peta', 'koreksi'],
  sumberIds: [],
  bakIds: [],
  tamu: true,
};

/** Daftar id dari masukan bebas: bilangan bulat positif, tanpa ganda, paling banyak 200. */
export function normalizeIds(input: unknown): number[] {
  if (!Array.isArray(input)) return [];
  const ids = input.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2147483647);
  return [...new Set(ids)].slice(0, 200);
}

/** Akun boleh mengisi sumber atau bak ini bila daftarnya kosong (semua) atau memuat id tersebut. */
export function bolehSumber(user: SessionUser, sumberId: number): boolean {
  return user.sumberIds.length === 0 || user.sumberIds.includes(Number(sumberId));
}
export function bolehBak(user: SessionUser, bakId: number): boolean {
  return user.bakIds.length === 0 || user.bakIds.includes(Number(bakId));
}

const COOKIE_NAME = 'pdam_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export type { Sql } from './db.js';

export function getSql(): Sql | null {
  const url = process.env.DATABASE_URL;
  return url ? createSql(url) : null;
}

function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

export function hasSessionSecret(): boolean {
  return sessionSecret() !== null;
}

let tablesReady = false;
export async function ensureAuthTables(sql: Sql): Promise<void> {
  if (tablesReady) return;
  await sql.query(`
    CREATE TABLE IF NOT EXISTS app_users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(32) UNIQUE NOT NULL,
      name VARCHAR(120) NOT NULL,
      password_hash TEXT NOT NULL,
      is_admin BOOLEAN NOT NULL DEFAULT FALSE,
      modules TEXT NOT NULL DEFAULT '',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      session_version INT NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await sql.query(`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS sumber_ids INT[] NOT NULL DEFAULT '{}'`);
  await sql.query(`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS bak_ids INT[] NOT NULL DEFAULT '{}'`);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS app_login_attempts (
      id BIGSERIAL PRIMARY KEY,
      attempt_key VARCHAR(400) NOT NULL,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await sql.query(
    `CREATE INDEX IF NOT EXISTS idx_app_login_attempts_key ON app_login_attempts (attempt_key, attempted_at)`,
  );
  tablesReady = true;
}

// ── Kata sandi (scrypt bawaan Node, tanpa dependensi tambahan) ──
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < 8) return 'Kata sandi minimal 8 karakter.';
  if (password.length > 200) return 'Kata sandi terlalu panjang.';
  return null;
}

// ── Cookie sesi ──
function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function isHttps(req: any): boolean {
  return req.headers?.['x-forwarded-proto'] === 'https' || Boolean(process.env.VERCEL);
}

function tulisCookie(req: any, res: any, isi: Record<string, number>): boolean {
  const secret = sessionSecret();
  if (!secret) return false;
  const payload = Buffer.from(
    JSON.stringify({ ...isi, e: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }),
  ).toString('base64url');
  const value = `${payload}.${sign(payload, secret)}`;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${isHttps(req) ? '; Secure' : ''}`,
  );
  return true;
}

export function setSessionCookie(req: any, res: any, userId: number, sessionVersion: number): boolean {
  return tulisCookie(req, res, { u: userId, v: sessionVersion });
}

/** Sesi akses cepat; mengembalikan akun tamu, atau null bila akses cepat dimatikan. */
export function setGuestCookie(req: any, res: any): SessionUser | null {
  if (!aksesCepatAktif() || !tulisCookie(req, res, { g: 1 })) return null;
  return AKUN_TAMU;
}

export function clearSessionCookie(req: any, res: any): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`,
  );
}

function readCookie(req: any): string | null {
  const header = String(req.headers?.cookie || '');
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === COOKIE_NAME) return part.slice(idx + 1).trim();
  }
  return null;
}

function parseModules(raw: unknown): ModuleKey[] {
  const stored = String(raw || '').split(',');
  return lengkapiDistribusi(MODULES.filter((m) => stored.includes(m)));
}

export function normalizeModules(input: unknown): ModuleKey[] {
  if (!Array.isArray(input)) return [];
  return lengkapiDistribusi(MODULES.filter((m) => input.includes(m)));
}

export function toSessionUser(row: any): SessionUser {
  const isAdmin = Boolean(row.is_admin);
  return {
    id: Number(row.id),
    name: row.name,
    username: row.username,
    isAdmin,
    modules: isAdmin ? [...MODULES] : parseModules(row.modules),
    sumberIds: isAdmin ? [] : normalizeIds(row.sumber_ids),
    bakIds: isAdmin ? [] : normalizeIds(row.bak_ids),
  };
}

export async function getSessionUser(req: any, sql: Sql): Promise<SessionUser | null> {
  const secret = sessionSecret();
  const raw = readCookie(req);
  if (!secret || !raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = raw.slice(0, dot);
  const given = Buffer.from(raw.slice(dot + 1));
  const expected = Buffer.from(sign(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let data: { u?: number; v?: number; e?: number; g?: number };
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data.e || data.e < Math.floor(Date.now() / 1000)) return null;
  if (data.g === 1 && !data.u) return aksesCepatAktif() ? AKUN_TAMU : null;
  if (!data.u) return null;

  try {
    await ensureAuthTables(sql);
    const rows: any = await sql.query(
      `SELECT id, name, username, is_admin, modules, sumber_ids, bak_ids, is_active, session_version FROM app_users WHERE id = $1`,
      [data.u],
    );
    const row = rows?.[0];
    if (!row || !row.is_active || Number(row.session_version) !== data.v) return null;
    return toSessionUser(row);
  } catch {
    return null;
  }
}

/**
 * Mengembalikan akun yang login, atau mengirim 401/403 dan mengembalikan null.
 * opts.admin  → hanya admin.
 * opts.module → harus memiliki modul tsb (admin selalu lolos).
 */
export async function requireUser(
  req: any,
  res: any,
  sql: Sql,
  opts: { admin?: boolean; module?: ModuleKey } = {},
): Promise<SessionUser | null> {
  res.setHeader('Cache-Control', 'no-store');
  if (!sessionSecret()) {
    res.status(500).json({ ok: false, error: 'SESSION_SECRET belum dikonfigurasi di server.' });
    return null;
  }
  const user = await getSessionUser(req, sql);
  if (!user) {
    res.status(401).json({ ok: false, error: 'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.' });
    return null;
  }
  if ((opts.admin && !user.isAdmin) || (opts.module && !user.modules.includes(opts.module))) {
    res.status(403).json({ ok: false, error: 'Akun Anda tidak memiliki hak akses untuk tindakan ini.' });
    return null;
  }
  return user;
}

export function readBody(req: any): any {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}');
    } catch {
      return {};
    }
  }
  return req.body || {};
}

export function getQuery(req: any): Record<string, string> {
  if (req.query && typeof req.query === 'object') return req.query;
  const url = String(req.url || '');
  const idx = url.indexOf('?');
  return idx < 0 ? {} : Object.fromEntries(new URLSearchParams(url.slice(idx + 1)));
}

export function clientIp(req: any): string {
  const fwd = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

/** Pesan error untuk klien tanpa membocorkan detail database. */
export function serverError(res: any, label: string, err: unknown) {
  console.error(label, err);
  return res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server. Coba lagi beberapa saat.' });
}

/** Pesan error database yang aman untuk klien (hanya petunjuk kuota yang diteruskan). */
export function publicDbError(err: unknown): string {
  const msg = String((err as any)?.message || '');
  if (msg.includes('402') || msg.toLowerCase().includes('quota')) {
    return 'Database melampaui batas kuota (402 Quota Exceeded).';
  }
  return 'Terjadi kesalahan pada server database.';
}

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export function normalizeUsername(value: unknown): string {
  return String(value ?? '').trim().toLowerCase().slice(0, 64);
}
