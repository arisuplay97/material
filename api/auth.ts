import {
  clearSessionCookie,
  clientIp,
  ensureAuthTables,
  getQuery,
  getSessionUser,
  getSql,
  hasSessionSecret,
  hashPassword,
  normalizeUsername,
  passwordProblem,
  aksesCepatAktif,
  setGuestCookie,
  readBody,
  serverError,
  setSessionCookie,
  toSessionUser,
  verifyPassword,
} from './_lib/auth.js';

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MINUTES = 15;
// Dipakai saat username tidak terdaftar agar waktu respons tetap sama.
const DUMMY_HASH = hashPassword('pdam-dummy-password');

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const action = getQuery(req).action;
  const sql = getSql();
  if (!sql) return res.status(500).json({ ok: false, error: 'DATABASE_URL belum dikonfigurasi di server.' });
  if (!hasSessionSecret()) {
    return res.status(500).json({ ok: false, error: 'SESSION_SECRET belum dikonfigurasi di server.' });
  }

  try {
    if (action === 'me' && req.method === 'GET') {
      const user = await getSessionUser(req, sql);
      if (!user) return res.status(401).json({ ok: false, error: 'Belum masuk.' });
      return res.status(200).json({ ok: true, user });
    }

    if (action === 'opsi' && req.method === 'GET') {
      return res.status(200).json({ ok: true, aksesCepat: aksesCepatAktif() });
    }

    if (action === 'cepat' && req.method === 'POST') {
      const tamu = setGuestCookie(req, res);
      if (!tamu) return res.status(403).json({ ok: false, error: 'Akses cepat tidak tersedia.' });
      return res.status(200).json({ ok: true, user: tamu });
    }

    if (action === 'logout' && req.method === 'POST') {
      clearSessionCookie(req, res);
      return res.status(200).json({ ok: true });
    }

    if (action === 'login' && req.method === 'POST') {
      await ensureAuthTables(sql);
      const body = readBody(req);
      const username = normalizeUsername(body.username);
      const password = String(body.password || '');
      if (!username || !password) {
        return res.status(400).json({ ok: false, error: 'Username dan kata sandi wajib diisi.' });
      }

      const key = `${clientIp(req)}|${username}`.slice(0, 400);
      const recent: any = await sql.query(
        `SELECT COUNT(*)::int AS n FROM app_login_attempts
         WHERE attempt_key = $1 AND attempted_at > now() - interval '${WINDOW_MINUTES} minutes'`,
        [key],
      );
      if ((recent?.[0]?.n ?? 0) >= MAX_FAILED_ATTEMPTS) {
        return res.status(429).json({
          ok: false,
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${WINDOW_MINUTES} menit.`,
        });
      }

      const rows: any = await sql.query(
        `SELECT id, name, username, password_hash, is_admin, modules, sumber_ids, bak_ids, is_active, session_version
         FROM app_users WHERE username = $1`,
        [username],
      );
      const row = rows?.[0];
      const valid = verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
      if (!row || !valid || !row.is_active) {
        await sql.query(`INSERT INTO app_login_attempts (attempt_key) VALUES ($1)`, [key]);
        return res.status(401).json({ ok: false, error: 'Username atau kata sandi salah.' });
      }

      await sql.query(
        `DELETE FROM app_login_attempts WHERE attempt_key = $1 OR attempted_at < now() - interval '1 day'`,
        [key],
      );
      setSessionCookie(req, res, Number(row.id), Number(row.session_version));
      return res.status(200).json({ ok: true, user: toSessionUser(row) });
    }

    if (action === 'password' && req.method === 'POST') {
      const user = await getSessionUser(req, sql);
      if (!user) return res.status(401).json({ ok: false, error: 'Belum masuk.' });
      if (user.tamu) return res.status(403).json({ ok: false, error: 'Akses cepat tidak memiliki kata sandi.' });
      const body = readBody(req);
      const problem = passwordProblem(body.newPassword);
      if (problem) return res.status(400).json({ ok: false, error: problem });
      const rows: any = await sql.query(`SELECT password_hash FROM app_users WHERE id = $1`, [user.id]);
      if (!rows?.[0] || !verifyPassword(String(body.currentPassword || ''), rows[0].password_hash)) {
        return res.status(400).json({ ok: false, error: 'Kata sandi saat ini salah.' });
      }
      const updated: any = await sql.query(
        `UPDATE app_users SET password_hash = $1, session_version = session_version + 1
         WHERE id = $2 RETURNING session_version`,
        [hashPassword(body.newPassword), user.id],
      );
      setSessionCookie(req, res, user.id, Number(updated[0].session_version));
      return res.status(200).json({ ok: true });
    }

    return res.status(404).json({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (err) {
    return serverError(res, 'Auth error:', err);
  }
}
