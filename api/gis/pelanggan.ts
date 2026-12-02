import { neon } from '@neondatabase/serverless';

let tableEnsured = false;

function getQueryParam(req: any, key: string): string | null {
  if (req.query && req.query[key] !== undefined && req.query[key] !== null) {
    return String(req.query[key]);
  }
  if (typeof req.url === 'string' && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return parsed.searchParams.get(key);
    } catch {}
  }
  return null;
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('402') || msg.includes('quota') || err?.status === 402;
}

export default async function handler(req: any, res: any) {
  // CORS & anti-cache headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(200).json({
      ok: false,
      errorCode: 'NO_DATABASE_URL',
      count: 0,
      pelanggan: [],
      error: 'DATABASE_URL belum dikonfigurasi di Environment Variables.',
    });
  }

  const sql = neon(databaseUrl);

  async function ensureTable() {
    if (tableEnsured) return;
    await sql.query(`
      CREATE TABLE IF NOT EXISTS gis_pelanggan (
        id SERIAL PRIMARY KEY,
        kode_pelanggan VARCHAR(50) UNIQUE NOT NULL,
        nama_pelanggan VARCHAR(255) NOT NULL,
        alamat TEXT,
        kode_wilayah VARCHAR(20) NOT NULL,
        nama_wilayah VARCHAR(100),
        kode_kecamatan VARCHAR(10) NOT NULL,
        golongan VARCHAR(20) NOT NULL,
        uraian_golongan VARCHAR(100),
        status_sambungan VARCHAR(30) DEFAULT 'Aktif',
        nomor_meter VARCHAR(50),
        spatial_anomaly VARCHAR(255),
        is_flagged BOOLEAN DEFAULT FALSE,
        flag_reasons TEXT,
        colocation_anomaly VARCHAR(255),
        tanggal_pasang VARCHAR(50),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        geom geometry(Point, 4326)
      )
    `);
    try {
      await sql.query(`ALTER TABLE gis_pelanggan ADD COLUMN IF NOT EXISTS uraian_golongan VARCHAR(100)`);
      await sql.query(`ALTER TABLE gis_pelanggan ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`);
    } catch {}
    try {
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_gis_pelanggan_geom ON gis_pelanggan USING GIST (geom)`);
      await sql.query(`CREATE INDEX IF NOT EXISTS idx_gis_pelanggan_kode ON gis_pelanggan (kode_pelanggan)`);
    } catch {}
    tableEnsured = true;
  }

  // ── POST: Simpan Data Pelanggan Baru / Upload Excel ke Neon Cloud ──
  if (req.method === 'POST') {
    try {
      await ensureTable();
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const customers = Array.isArray(body?.customers)
        ? body.customers
        : Array.isArray(body)
        ? body
        : [];
      const mode = body?.mode || 'replace';

      if (customers.length === 0) {
        return res.status(400).json({ ok: false, error: 'Tidak ada data pelanggan yang dikirim.' });
      }

      if (mode === 'replace') {
        await sql.query('TRUNCATE TABLE gis_pelanggan RESTART IDENTITY');
      }

      // Deduplikasi kode_pelanggan dalam 1 payload (last-write-wins) agar
      // PostgreSQL ON CONFLICT DO UPDATE tidak pernah gagal karena kunci ganda dalam 1 batch.
      const dedupedMap = new Map<string, any>();
      for (const item of customers) {
        const kode = String(item?.kode_pelanggan || '').trim().slice(0, 50);
        if (kode) dedupedMap.set(kode, item);
      }
      const uniqueCustomers = Array.from(dedupedMap.values());

      let savedCount = 0;
      const chunkSize = 1000;

      for (let i = 0; i < uniqueCustomers.length; i += chunkSize) {
        const chunk = uniqueCustomers.slice(i, i + chunkSize);
        const valueClauses: string[] = [];
        const params: any[] = [];
        let pIdx = 1;

        for (const item of chunk) {
          const kode = String(item.kode_pelanggan || '').trim().slice(0, 50);
          if (!kode) continue;

          const nama = String(item.nama_pelanggan || 'Pelanggan').slice(0, 255);
          const alamat = String(item.alamat || '').slice(0, 500);
          const kodeWilayah = String(item.kode_wilayah || '').slice(0, 20);
          const namaWilayah = String(item.nama_wilayah || '').slice(0, 100);
          const kodeKecamatan = String(item.kode_kecamatan || '07').slice(0, 10);
          const golongan = String(item.golongan || 'R1').slice(0, 20);
          const uraianGolongan = String(item.uraian_golongan || '').slice(0, 100);
          const status = String(item.status_sambungan || 'Aktif').slice(0, 30);
          const nomorMeter = String(item.nomor_meter || '').slice(0, 50);
          const anomaly = item.spatial_anomaly ? String(item.spatial_anomaly).slice(0, 255) : null;
          const isFlagged = Boolean(item.is_flagged);
          const flagReasons = Array.isArray(item.flag_reasons) ? item.flag_reasons.join(', ') : (item.flag_reasons || '');
          const colocation = item.colocation_anomaly ? String(item.colocation_anomaly).slice(0, 255) : null;
          const tglPasang = item.tanggal_pasang ? String(item.tanggal_pasang).slice(0, 50) : null;

          const lat = Number(item.latitude);
          const lng = Number(item.longitude);
          const hasValidCoords = !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;

          if (hasValidCoords) {
            valueClauses.push(
              `($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, NOW(), ST_SetSRID(ST_MakePoint($${pIdx++}, $${pIdx++}), 4326))`
            );
            params.push(
              kode, nama, alamat, kodeWilayah, namaWilayah, kodeKecamatan,
              golongan, uraianGolongan, status, nomorMeter, anomaly, isFlagged, flagReasons,
              colocation, tglPasang, lng, lat
            );
          } else {
            valueClauses.push(
              `($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, NOW(), NULL)`
            );
            params.push(
              kode, nama, alamat, kodeWilayah, namaWilayah, kodeKecamatan,
              golongan, uraianGolongan, status, nomorMeter, anomaly, isFlagged, flagReasons,
              colocation, tglPasang
            );
          }
          savedCount++;
        }

        if (valueClauses.length > 0) {
          await sql.query(
            `INSERT INTO gis_pelanggan (
              kode_pelanggan, nama_pelanggan, alamat, kode_wilayah, nama_wilayah,
              kode_kecamatan, golongan, uraian_golongan, status_sambungan, nomor_meter,
              spatial_anomaly, is_flagged, flag_reasons, colocation_anomaly, tanggal_pasang,
              updated_at, geom
            ) VALUES ${valueClauses.join(', ')}
            ON CONFLICT (kode_pelanggan) DO UPDATE SET
              nama_pelanggan = EXCLUDED.nama_pelanggan,
              alamat = EXCLUDED.alamat,
              kode_wilayah = EXCLUDED.kode_wilayah,
              nama_wilayah = EXCLUDED.nama_wilayah,
              kode_kecamatan = EXCLUDED.kode_kecamatan,
              golongan = EXCLUDED.golongan,
              uraian_golongan = EXCLUDED.uraian_golongan,
              status_sambungan = EXCLUDED.status_sambungan,
              nomor_meter = EXCLUDED.nomor_meter,
              spatial_anomaly = EXCLUDED.spatial_anomaly,
              is_flagged = EXCLUDED.is_flagged,
              flag_reasons = EXCLUDED.flag_reasons,
              colocation_anomaly = EXCLUDED.colocation_anomaly,
              tanggal_pasang = EXCLUDED.tanggal_pasang,
              updated_at = NOW(),
              geom = EXCLUDED.geom`,
            params
          );
        }
      }

      return res.status(200).json({
        ok: true,
        savedCount,
        message: `Berhasil menyimpan ${savedCount} titik pelanggan ke database Neon Cloud! Semua perangkat langsung terupdate realtime.`,
      });
    } catch (err: any) {
      tableEnsured = false;
      console.error('Error saving pelanggan to Neon:', err);
      const quota = isQuotaError(err);
      return res.status(quota ? 402 : 500).json({
        ok: false,
        errorCode: quota ? 'QUOTA_EXCEEDED' : 'DB_ERROR',
        error: quota
          ? 'Kuota gratis database Neon Cloud telah habis (HTTP 402 Quota Exceeded).'
          : err.message,
      });
    }
  }

  // ── GET: Metadata Ringan (?meta=1) atau Data Pelanggan Terpaginasi (?limit=3000&offset=0) ──
  try {
    await ensureTable();

    const isMetaOnly = getQueryParam(req, 'meta') === '1';
    if (isMetaOnly) {
      const metaRows = await sql.query(`
        SELECT
          COUNT(*)::int AS total,
          COALESCE(MAX(id), 0)::bigint AS max_id,
          COALESCE(TO_CHAR(MAX(updated_at), 'YYYY-MM-DD"T"HH24:MI:SS.MS'), '') AS last_updated
        FROM gis_pelanggan
      `);
      const m = metaRows?.[0] || { total: 0, max_id: 0, last_updated: '' };
      const count = Number(m.total) || 0;
      const maxId = Number(m.max_id) || 0;
      const lastUpdated = String(m.last_updated || '');
      return res.status(200).json({
        ok: true,
        meta: true,
        count,
        maxId,
        lastUpdated,
        signature: `${count}:${maxId}:${lastUpdated}`,
      });
    }

    const isMapSlim = getQueryParam(req, 'mode') === 'map' || getQueryParam(req, 'slim') === '1';
    const rawLimit = getQueryParam(req, 'limit');
    const rawOffset = getQueryParam(req, 'offset');
    const hasPagination = rawLimit !== null;
    const limit = hasPagination ? Math.min(Math.max(parseInt(rawLimit || '3000', 10) || 3000, 1), 5000) : 0;
    const offset = hasPagination ? Math.max(parseInt(rawOffset || '0', 10) || 0, 0) : 0;

    if (isMapSlim) {
      const slimQuery = hasPagination
        ? `SELECT
            id, kode_pelanggan, nama_pelanggan, kode_wilayah, nama_wilayah,
            kode_kecamatan, golongan, uraian_golongan, status_sambungan,
            spatial_anomaly, is_flagged, colocation_anomaly,
            CASE WHEN geom IS NOT NULL THEN ROUND(ST_Y(geom::geometry)::numeric, 6) ELSE NULL END as latitude,
            CASE WHEN geom IS NOT NULL THEN ROUND(ST_X(geom::geometry)::numeric, 6) ELSE NULL END as longitude
          FROM gis_pelanggan
          ORDER BY id ASC
          LIMIT $1 OFFSET $2`
        : `SELECT
            id, kode_pelanggan, nama_pelanggan, kode_wilayah, nama_wilayah,
            kode_kecamatan, golongan, uraian_golongan, status_sambungan,
            spatial_anomaly, is_flagged, colocation_anomaly,
            CASE WHEN geom IS NOT NULL THEN ROUND(ST_Y(geom::geometry)::numeric, 6) ELSE NULL END as latitude,
            CASE WHEN geom IS NOT NULL THEN ROUND(ST_X(geom::geometry)::numeric, 6) ELSE NULL END as longitude
          FROM gis_pelanggan
          ORDER BY id ASC`;

      const rawSlimRows = hasPagination
        ? await sql.query(slimQuery, [limit + 1, offset])
        : await sql.query(slimQuery);

      const hasMore = hasPagination && (rawSlimRows?.length || 0) > limit;
      const slicedRows = hasMore ? rawSlimRows.slice(0, limit) : (rawSlimRows || []);

      const slimList = slicedRows.map((r: any) => ({
        id: String(r.kode_pelanggan || r.id),
        kode_pelanggan: r.kode_pelanggan,
        nama_pelanggan: r.nama_pelanggan,
        kode_wilayah: r.kode_wilayah,
        nama_wilayah: r.nama_wilayah || '',
        kode_kecamatan: r.kode_kecamatan || '07',
        golongan: r.golongan,
        uraian_golongan: r.uraian_golongan || '',
        status_sambungan: r.status_sambungan,
        spatial_anomaly: r.spatial_anomaly || null,
        is_flagged: Boolean(r.is_flagged),
        colocation_anomaly: r.colocation_anomaly || null,
        latitude: Number(r.latitude) || 0,
        longitude: Number(r.longitude) || 0,
      }));

      return res.status(200).json({
        ok: true,
        mode: 'map',
        count: slimList.length,
        hasMore,
        nextOffset: hasMore ? offset + slimList.length : null,
        pelanggan: slimList,
      });
    }

    const fullQuery = hasPagination
      ? `SELECT
          id, kode_pelanggan, nama_pelanggan, alamat, kode_wilayah, nama_wilayah,
          kode_kecamatan, golongan, uraian_golongan, status_sambungan, nomor_meter,
          spatial_anomaly, is_flagged, flag_reasons, colocation_anomaly, tanggal_pasang,
          CASE WHEN geom IS NOT NULL THEN ROUND(ST_Y(geom::geometry)::numeric, 6) ELSE NULL END as latitude,
          CASE WHEN geom IS NOT NULL THEN ROUND(ST_X(geom::geometry)::numeric, 6) ELSE NULL END as longitude
        FROM gis_pelanggan
        ORDER BY id ASC
        LIMIT $1 OFFSET $2`
      : `SELECT
          id, kode_pelanggan, nama_pelanggan, alamat, kode_wilayah, nama_wilayah,
          kode_kecamatan, golongan, uraian_golongan, status_sambungan, nomor_meter,
          spatial_anomaly, is_flagged, flag_reasons, colocation_anomaly, tanggal_pasang,
          CASE WHEN geom IS NOT NULL THEN ROUND(ST_Y(geom::geometry)::numeric, 6) ELSE NULL END as latitude,
          CASE WHEN geom IS NOT NULL THEN ROUND(ST_X(geom::geometry)::numeric, 6) ELSE NULL END as longitude
        FROM gis_pelanggan
        ORDER BY id ASC`;

    const rawRows = hasPagination
      ? await sql.query(fullQuery, [limit + 1, offset])
      : await sql.query(fullQuery);

    const hasMore = hasPagination && (rawRows?.length || 0) > limit;
    const slicedRows = hasMore ? rawRows.slice(0, limit) : (rawRows || []);

    const pelangganList = slicedRows.map((r: any) => ({
      id: String(r.kode_pelanggan || r.id),
      kode_pelanggan: r.kode_pelanggan,
      nama_pelanggan: r.nama_pelanggan,
      alamat: r.alamat || '',
      kode_wilayah: r.kode_wilayah,
      nama_wilayah: r.nama_wilayah || '',
      kode_kecamatan: r.kode_kecamatan || '07',
      golongan: r.golongan,
      uraian_golongan: r.uraian_golongan || '',
      status_sambungan: r.status_sambungan,
      nomor_meter: r.nomor_meter || '',
      spatial_anomaly: r.spatial_anomaly || null,
      is_flagged: Boolean(r.is_flagged),
      flag_reasons: r.flag_reasons ? r.flag_reasons.split(',').map((s: string) => s.trim()).filter(Boolean) : [],
      colocation_anomaly: r.colocation_anomaly || null,
      tanggal_pasang: r.tanggal_pasang || '',
      latitude: Number(r.latitude) || 0,
      longitude: Number(r.longitude) || 0,
    }));

    return res.status(200).json({
      ok: true,
      count: pelangganList.length,
      hasMore,
      nextOffset: hasMore ? offset + pelangganList.length : null,
      pelanggan: pelangganList,
    });
  } catch (err: any) {
    tableEnsured = false;
    console.error('Error fetching pelanggan from Neon:', err);
    const quota = isQuotaError(err);
    return res.status(200).json({
      ok: false,
      errorCode: quota ? 'QUOTA_EXCEEDED' : 'DB_ERROR',
      count: 0,
      pelanggan: [],
      error: quota
        ? 'Kuota gratis database Neon Cloud telah habis (HTTP 402 Quota Exceeded).'
        : err.message,
    });
  }
}
