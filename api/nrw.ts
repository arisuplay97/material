import { getSql, readBody, requireUser, serverError } from './_lib/auth.js';
import { area, kunci, validasi } from './_lib/neraca.js';

// Setiap koreksi disimpan sebagai versi baru. Satu impor harus berhasil seluruhnya.
export default async function handler(req: any, res: any) {
  const sql = getSql();
  if (!sql) return res.status(500).json({ error: 'Database belum dikonfigurasi.' });
  try {
    const user = await requireUser(req, res, sql, { module: 'nrw' });
    if (!user) return;
    if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Metode tidak didukung.' });
    await sql.query(`CREATE TABLE IF NOT EXISTS nrw_bulanan (
      area TEXT NOT NULL, bulan TEXT NOT NULL, versi INTEGER NOT NULL CHECK (versi > 0),
      data JSONB NOT NULL, pengguna_id INT NOT NULL, petugas TEXT NOT NULL,
      waktu TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (area, bulan, versi)
    )`);
    if (req.method === 'GET') {
      const laporan = await sql.query(`SELECT DISTINCT ON (bulan, area) data, versi, petugas, waktu
        FROM nrw_bulanan ORDER BY bulan DESC, area, versi DESC`);
      return res.status(200).json({ laporan });
    }
    const { baris } = readBody(req) ?? {};
    if (!Array.isArray(baris) || !baris.length || baris.length > 500)
      return res.status(400).json({ error: 'Kirim 1 sampai 500 laporan per proses.' });
    const dilihat = new Set<string>();
    const input = [];
    for (const [i, r] of baris.entries()) {
      try {
        const data = validasi(r?.data);
        if (dilihat.has(kunci(data))) throw new Error('Wilayah dan bulan ganda.');
        dilihat.add(kunci(data));
        if (
          !Number.isSafeInteger(r.versi) ||
          r.versi < 0 ||
          r.versi >= 2147483647 ||
          (baris.length > 1 && r.versi !== 0)
        )
          throw new Error('Versi tidak valid.');
        input.push({ area: area(data), bulan: data.bulan, versi: r.versi, data });
      } catch (e) {
        return res.status(400).json({ error: 'Laporan ' + (i + 1) + ' · ' + (e as Error).message });
      }
    }
    // Periksa versi dan tulis dalam satu pernyataan. PK juga menolak dua penulis serentak.
    const hasil = await sql.query(
      `WITH baru AS (
        SELECT * FROM jsonb_to_recordset($1::jsonb) AS b(area text, bulan text, versi int, data jsonb)
      )
      INSERT INTO nrw_bulanan (area,bulan,versi,data,pengguna_id,petugas)
      SELECT area,bulan,versi+1,data,$2,$3 FROM baru
      WHERE NOT EXISTS (
        SELECT 1 FROM baru b WHERE b.versi <> COALESCE((
          SELECT MAX(n.versi) FROM nrw_bulanan n WHERE n.area=b.area AND n.bulan=b.bulan
        ),0)
      ) RETURNING data, versi, petugas, waktu`,
      [JSON.stringify(input), user.id, user.name],
    );
    if (!Array.isArray(hasil) || !hasil.length) return konflik(res);
    return res.status(200).json({ laporan: hasil });
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return konflik(res);
    return serverError(res, 'nrw', e);
  }
}
function konflik(res: any) {
  return res
    .status(409)
    .json({
      error:
        'Laporan sudah ada atau berubah. Muat ulang dan gunakan Koreksi untuk mengubahnya. Tidak ada baris tersimpan.',
    });
}
