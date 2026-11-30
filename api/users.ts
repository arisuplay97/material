import {
  ensureAuthTables,
  getSql,
  hashPassword,
  normalizeIds,
  normalizeModules,
  passwordProblem,
  readBody,
  requireUser,
  serverError,
  USERNAME_RE,
  normalizeUsername,
} from './_lib/auth.js';

function formatUser(r: any) {
  return {
    id: Number(r.id),
    name: r.name,
    username: r.username,
    isAdmin: Boolean(r.is_admin),
    modules: String(r.modules || '').split(',').filter(Boolean),
    sumberIds: normalizeIds(r.sumber_ids),
    bakIds: normalizeIds(r.bak_ids),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
  };
}

const COLUMNS = 'id, name, username, is_admin, modules, sumber_ids, bak_ids, is_active, created_at';

/** Kelola akun. Seluruh aksi khusus admin. */
export default async function handler(req: any, res: any) {
  const sql = getSql();
  if (!sql) return res.status(500).json({ ok: false, error: 'DATABASE_URL belum dikonfigurasi di server.' });

  try {
    await ensureAuthTables(sql);
    const admin = await requireUser(req, res, sql, { admin: true });
    if (!admin) return;

    if (req.method === 'GET') {
      const rows: any = await sql.query(`SELECT ${COLUMNS} FROM app_users ORDER BY is_admin DESC, name ASC`);
      return res.status(200).json({ ok: true, users: rows.map(formatUser) });
    }

    const body = readBody(req);

    if (req.method === 'POST') {
      const name = String(body.name || '').trim().slice(0, 120);
      const username = normalizeUsername(body.username);
      const isAdmin = Boolean(body.isAdmin);
      const modules = normalizeModules(body.modules);
      if (!name) return res.status(400).json({ ok: false, error: 'Nama wajib diisi.' });
      if (!USERNAME_RE.test(username)) {
        return res.status(400).json({ ok: false, error: 'Username 3-32 karakter: huruf kecil, angka, titik, strip, atau garis bawah.' });
      }
      const problem = passwordProblem(body.password);
      if (problem) return res.status(400).json({ ok: false, error: problem });

      const existing: any = await sql.query(`SELECT 1 FROM app_users WHERE username = $1`, [username]);
      if (existing.length > 0) return res.status(409).json({ ok: false, error: 'Username sudah dipakai.' });

      const rows: any = await sql.query(
        `INSERT INTO app_users (name, username, password_hash, is_admin, modules, sumber_ids, bak_ids)
         VALUES ($1, $2, $3, $4, $5, $6::int[], $7::int[]) RETURNING ${COLUMNS}`,
        [name, username, hashPassword(body.password), isAdmin, modules.join(','), normalizeIds(body.sumberIds), normalizeIds(body.bakIds)],
      );
      return res.status(201).json({ ok: true, user: formatUser(rows[0]) });
    }

    if (req.method === 'PATCH') {
      const id = Number(body.id);
      if (!Number.isInteger(id)) return res.status(400).json({ ok: false, error: 'ID akun tidak valid.' });
      const found: any = await sql.query(`SELECT id, is_admin, is_active FROM app_users WHERE id = $1`, [id]);
      const target = found[0];
      if (!target) return res.status(404).json({ ok: false, error: 'Akun tidak ditemukan.' });

      const sets: string[] = [];
      const params: any[] = [];
      let bumpSession = false;
      const push = (col: string, val: any, tipe = '') => {
        params.push(val);
        sets.push(`${col} = $${params.length}${tipe}`);
      };

      if (body.name !== undefined) {
        const name = String(body.name).trim().slice(0, 120);
        if (!name) return res.status(400).json({ ok: false, error: 'Nama wajib diisi.' });
        push('name', name);
      }
      if (body.modules !== undefined) push('modules', normalizeModules(body.modules).join(','));
      if (body.sumberIds !== undefined) push('sumber_ids', normalizeIds(body.sumberIds), '::int[]');
      if (body.bakIds !== undefined) push('bak_ids', normalizeIds(body.bakIds), '::int[]');

      const nextAdmin = body.isAdmin !== undefined ? Boolean(body.isAdmin) : Boolean(target.is_admin);
      const nextActive = body.isActive !== undefined ? Boolean(body.isActive) : Boolean(target.is_active);
      const losesAdmin = target.is_admin && target.is_active && (!nextAdmin || !nextActive);
      if (losesAdmin) {
        if (id === admin.id) {
          return res.status(400).json({ ok: false, error: 'Anda tidak dapat mencabut akses admin akun sendiri.' });
        }
        const others: any = await sql.query(
          `SELECT COUNT(*)::int AS n FROM app_users WHERE is_admin AND is_active AND id <> $1`,
          [id],
        );
        if ((others[0]?.n ?? 0) === 0) {
          return res.status(400).json({ ok: false, error: 'Harus ada minimal satu admin aktif.' });
        }
      }
      if (body.isAdmin !== undefined) push('is_admin', nextAdmin);
      if (body.isActive !== undefined) {
        push('is_active', nextActive);
        if (!nextActive) bumpSession = true;
      }
      if (body.password !== undefined) {
        const problem = passwordProblem(body.password);
        if (problem) return res.status(400).json({ ok: false, error: problem });
        push('password_hash', hashPassword(body.password));
        bumpSession = true;
      }
      if (sets.length === 0) return res.status(400).json({ ok: false, error: 'Tidak ada perubahan.' });
      if (bumpSession) sets.push('session_version = session_version + 1');

      params.push(id);
      const rows: any = await sql.query(
        `UPDATE app_users SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${COLUMNS}`,
        params,
      );
      return res.status(200).json({ ok: true, user: formatUser(rows[0]) });
    }

    return res.status(405).json({ ok: false, error: 'Metode tidak didukung.' });
  } catch (err) {
    return serverError(res, 'Users error:', err);
  }
}
