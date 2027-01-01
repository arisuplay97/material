import { cekKolom, cekBentuk } from '../_lib/gis-validation.js';
import { createSql } from '../_lib/db.js';
import { getQuery, readBody, requireUser, serverError } from '../_lib/auth.js';
import { ensureGisTables } from '../_lib/gis-schema.js';
import {
  JENIS_AREA,
  mapImportProperties,
  normalizeProperties, patchDigitasi,
  validateGeometry,
  type TabelDigitasi,
} from '../../artifacts/pdam-tracker/src/lib/digitasi.js';

const TABEL: Record<TabelDigitasi, { geometry: 'LineString' | 'Point' | 'MultiPolygon' }> = {
  gis_pipa: { geometry: 'LineString' },
  gis_aksesoris: { geometry: 'Point' },
  gis_area: { geometry: 'MultiPolygon' },
};

const snapshot = (alias: string) =>
  `(to_jsonb(${alias}) - 'geom' || jsonb_build_object('geom', ST_AsGeoJSON(${alias}.geom)::jsonb))`;

function asFeature(row: any) {
  const properties = row?.properties || {};
  return { type: 'Feature', geometry: row?.geometry || null, properties };
}

function validVersion(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{1,6}Z$/.test(value)) return false;
  const milliseconds = value.replace(/(\.\d{3})\d+Z$/, '$1Z');
  return Number.isFinite(Date.parse(milliseconds));
}

function propertiUntukSimpan(tabel: TabelDigitasi, value: unknown) {
  return normalizeProperties(tabel, value);
}

function areaKolom(p: Record<string, unknown>) {
  return {
    jenis: p.jenis || 'zona',
    kode: p.kode ?? null,
    nama: p.nama || 'Area baru',
    valve_id: p.valve_id ?? null,
    bak_id: p.bak_id ?? null,
    kode_wilayah: p.kode_wilayah ?? null,
    kode_kecamatan: p.kode_kecamatan ?? null,
    spam: p.spam ?? null,
    warna: p.warna ?? null,
    atribut: JSON.stringify(p.atribut ?? {}),
  };
}

async function tambahJumlahPelangganArea(sql: any, response: Record<string, any>, id: number) {
  try {
    const rows: any[] = await sql.query(`
      SELECT COUNT(p.id)::int AS jumlah
      FROM gis_pelanggan p
      JOIN gis_area a ON a.id = $1 AND ST_Covers(a.geom, p.geom)
    `, [id]);
    if (rows[0]?.jumlah !== undefined && rows[0]?.jumlah !== null) {
      response.jumlah_pelanggan = Number(rows[0].jumlah);
    }
  } catch {
    // Table may not exist in all deployments; counting must not fail an area save.
  }
}

function pipaKolom(p: Record<string, unknown>) {
  return {
    kode_pipa: p.kode_pipa ?? null,
    nama_jalur: p.nama_jalur || 'Jalur baru',
    kategori: p.kategori || 'Distribusi',
    material: p.material || 'PVC',
    diameter_mm: p.diameter_mm ?? 100,
    tekanan_bar: p.tekanan_bar ?? null,
    status: p.status || 'Aktif',
    tahun_pasang: p.tahun_pasang ?? null,
    zona_dma: p.zona_dma ?? null,
    sumber_air: p.sumber_air ?? null,
    atribut: JSON.stringify(p.atribut ?? {}),
  };
}

function aksesorisKolom(p: Record<string, unknown>) {
  return {
    kode_aksesoris: p.kode_aksesoris ?? null,
    nama_aksesoris: p.nama_aksesoris || p.kategori || 'Aksesoris baru',
    kategori: p.kategori || 'valve',
    tipe: p.tipe ?? null,
    kondisi: p.kondisi || 'Baik',
    atribut: JSON.stringify(p.atribut ?? {}),
  };
}

function restoreSql(table: TabelDigitasi, restoreIds: boolean, source: string) {
  const definitions: Record<TabelDigitasi, string[]> = {
    gis_pipa: ['kode_pipa','nama_jalur','kategori','material','diameter_mm','panjang_m','tekanan_bar','status','tahun_pasang','zona_dma','sumber_air','atribut','created_at','updated_at'],
    gis_aksesoris: ['kode_aksesoris','nama_aksesoris','kategori','tipe','status','tekanan_bar','kondisi','jadwal_cek','atribut','created_at','updated_at'],
    gis_area: ['jenis','kode','nama','valve_id','bak_id','kode_wilayah','kode_kecamatan','spam','warna','atribut','created_at','updated_at'],
  };
  const columns = [...(restoreIds ? ['id'] : []), ...definitions[table], 'geom'];
  const select = columns.map((column) =>
    column === 'geom'
      ? `ST_SetSRID(ST_GeomFromGeoJSON(item->>'geom'), 4326)::geometry(${TABEL[table].geometry},4326)`
      : column === 'updated_at'
        ? 'now()'
      : `item->>'${column}'`,
  );
  const casts = columns.map((column, index) => {
    if (column === 'geom') return select[index];
    if (['id','diameter_mm','tahun_pasang','valve_id','bak_id'].includes(column)) return `(${select[index]})::integer`;
    if (column === 'tekanan_bar' || column === 'panjang_m') return `(${select[index]})::numeric`;
    if (column === 'atribut') return `(item->'atribut')::jsonb`;
    if (column === 'created_at' || column === 'updated_at') return `(${select[index]})::timestamptz`;
    return select[index];
  });
  return `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${casts.join(', ')} FROM ${source} RETURNING *`;
}

export async function handleGisEdit(req: any, res: any, sql: any, user: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (!user?.isAdmin) {
    return res.status(403).json({ ok: false, error: 'Akun Anda tidak memiliki hak akses untuk tindakan ini.' });
  }

  try {
    await ensureGisTables(sql);
    if (req.method === 'GET') {
      const query = getQuery(req);
      if (query.riwayat === '1') {
        const rows: any[] = await sql.query(`
          SELECT id, waktu, user_nama, tabel, fitur_ids, aksi, dibatalkan_pada,
            COALESCE(sesudah->0->>'nama', sesudah->0->>'kode', sebelum->0->>'nama', sebelum->0->>'kode', aksi) AS label
          FROM gis_edit_log ORDER BY waktu DESC, id DESC LIMIT 50
        `);
        return res.status(200).json({ ok: true, riwayat: rows });
      }

      if (query.pelanggan_area !== undefined) {
        const customerTable: any[] = await sql.query(
          `SELECT to_regclass('public.gis_pelanggan') AS table_name`,
        );
        const hasCustomerTable = Boolean(customerTable[0]?.table_name);
        if (query.pelanggan_area === 'ringkas') {
          if (!hasCustomerTable) return res.status(200).json({ ok: true, jumlah: [] });
          const jumlah: any[] = await sql.query(`
            SELECT a.id, COUNT(p.id)::int AS jumlah
            FROM gis_area a
            LEFT JOIN gis_pelanggan p ON ST_Covers(a.geom, p.geom)
            GROUP BY a.id
          `);
          return res.status(200).json({ ok: true, jumlah });
        }

        const areaId = Number(query.pelanggan_area);
        if (!Number.isInteger(areaId) || areaId < 1) {
          return res.status(400).json({ ok: false, error: 'ID area harus berupa bilangan bulat.' });
        }
        const limit = query.limit === undefined ? 100 : Number(query.limit);
        const offset = query.offset === undefined ? 0 : Number(query.offset);
        if (!Number.isInteger(limit) || limit < 0 || limit > 5000 || !Number.isInteger(offset) || offset < 0) {
          return res.status(400).json({ ok: false, error: 'Batas halaman atau offset tidak valid.' });
        }

        const areas: any[] = await sql.query(
          'SELECT id, nama, jenis, kode FROM gis_area WHERE id = $1',
          [areaId],
        );
        if (!areas.length) return res.status(404).json({ ok: false, error: 'Area tidak ditemukan.' });
        if (!hasCustomerTable) {
          return res.status(200).json({ ok: true, area: areas[0], total: 0, ringkasan: [], rows: [] });
        }

        const ringkasan: any[] = await sql.query(`
          SELECT p.kode_kecamatan, p.kode_wilayah, p.nama_wilayah, p.status_sambungan, COUNT(*)::int AS jumlah
          FROM gis_pelanggan p JOIN gis_area a ON a.id = $1 AND ST_Covers(a.geom, p.geom)
          GROUP BY 1, 2, 3, 4
        `, [areaId]);
        const total = ringkasan.reduce((sum, item) => sum + Number(item.jumlah || 0), 0);
        const rows: any[] = limit === 0 ? [] : await sql.query(`
          SELECT p.kode_pelanggan, p.nama_pelanggan, p.alamat, p.kode_wilayah, p.nama_wilayah, p.kode_kecamatan,
                 p.golongan, p.status_sambungan, ST_Y(p.geom) AS latitude, ST_X(p.geom) AS longitude
          FROM gis_pelanggan p JOIN gis_area a ON a.id = $1 AND ST_Covers(a.geom, p.geom)
          ORDER BY p.kode_pelanggan LIMIT $2 OFFSET $3
        `, [areaId, limit, offset]);
        return res.status(200).json({ ok: true, area: areas[0], total, ringkasan, rows });
      }

      return res.status(400).json({ ok: false, error: 'Parameter riwayat=1 atau pelanggan_area diperlukan.' });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Metode tidak didukung.' });

    const body = readBody(req);
    const action = String(body.aksi || '');
    const table = body.tabel as TabelDigitasi;
    if (action === 'batal') {
      const logId = Number(body.log_id);
      if (!Number.isInteger(logId) || logId < 1) return res.status(400).json({ ok: false, error: 'ID riwayat tidak valid.' });
      const entries: any[] = await sql.query('SELECT * FROM gis_edit_log WHERE id = $1', [logId]);
      const entry = entries[0];
      if (!entry || !TABEL[entry.tabel as TabelDigitasi]) return res.status(404).json({ ok: false, error: 'Riwayat tidak ditemukan.' });
      if (entry.dibatalkan_pada) return res.status(409).json({ ok: false, error: 'Perubahan ini sudah dibatalkan.' });
      const tbl = entry.tabel as TabelDigitasi;
      const before = Array.isArray(entry.sebelum) ? entry.sebelum : [];
      const after = Array.isArray(entry.sesudah) ? entry.sesudah : [];
      const common = [logId, new Date().toISOString(), user.id, user.name];
      let mutation: string;
      let mutationParams: unknown[];
      let beforeSnapshot: string;
      let afterSnapshot: string;
      if (entry.aksi === 'tambah' || entry.aksi === 'impor') {
        const ids = Array.isArray(entry.fitur_ids) ? entry.fitur_ids : [];
        if (ids.length === 0) return res.status(409).json({ ok: false, error: 'Objek tidak lagi tersedia untuk dibatalkan.' });
        mutation = `changed AS (
          DELETE FROM ${tbl}
          WHERE id = ANY($5::int[])
            AND EXISTS (SELECT 1 FROM original)
            AND (SELECT count(*) FROM ${tbl} WHERE id = ANY($5::int[])) = cardinality($5::int[])
          RETURNING *
        )`;
        mutationParams = [...common, ids];
        beforeSnapshot = `COALESCE((SELECT jsonb_agg(${snapshot('changed')}) FROM changed),'[]'::jsonb)`;
        afterSnapshot = `'[]'::jsonb`;
      } else if (entry.aksi === 'hapus') {
        const ids = Array.isArray(entry.fitur_ids) ? entry.fitur_ids : [];
        if (ids.length === 0 || before.length !== ids.length) return res.status(409).json({ ok: false, error: 'Data objek yang dihapus tidak lengkap untuk dipulihkan.' });
        mutation = `changed AS (${restoreSql(
          tbl,
          true,
          `original CROSS JOIN jsonb_array_elements($5::jsonb) AS entries(item)
            WHERE NOT EXISTS (SELECT 1 FROM ${tbl} existing WHERE existing.id = ANY($6::int[]))`,
        )})`;
        mutationParams = [...common, JSON.stringify(before), ids];
        beforeSnapshot = `'[]'::jsonb`;
        afterSnapshot = `COALESCE((SELECT jsonb_agg(${snapshot('changed')}) FROM changed),'[]'::jsonb)`;
      } else if (entry.aksi === 'ubah') {
        const oldRow = before[0] || {};
        const newRow = after[0] || {};
        const allowedColumns: Record<TabelDigitasi, string[]> = {
          gis_pipa: ['kode_pipa','nama_jalur','kategori','material','diameter_mm','panjang_m','tekanan_bar','status','tahun_pasang','zona_dma','sumber_air','atribut'],
          gis_aksesoris: ['kode_aksesoris','nama_aksesoris','kategori','tipe','status','tekanan_bar','kondisi','jadwal_cek','atribut'],
          gis_area: ['jenis','kode','nama','valve_id','bak_id','kode_wilayah','kode_kecamatan','spam','warna','atribut'],
        };
        const columns = allowedColumns[tbl].filter((key) => Object.prototype.hasOwnProperty.call(oldRow, key));
        const assignments = columns.map((column, index) => `${column} = $${index + 7}${column === 'atribut' ? '::jsonb' : ''}`);
        assignments.push(`geom = ST_SetSRID(ST_GeomFromGeoJSON($${columns.length + 7}),4326)::geometry(${TABEL[tbl].geometry},4326)`);
        const vals = columns.map((column) => column === 'atribut' ? JSON.stringify(oldRow[column] || {}) : oldRow[column]);
        vals.push(JSON.stringify(oldRow.geom));
        mutation = `changed AS (
          UPDATE ${tbl} target SET ${assignments.join(', ')}
          FROM original
          WHERE target.id = $5 AND target.updated_at = $6::timestamptz AND original.id = $1
          RETURNING target.*
        )`;
        mutationParams = [...common, entry.fitur_ids[0], newRow.updated_at, ...vals];
        beforeSnapshot = `original.sesudah`;
        afterSnapshot = `COALESCE((SELECT jsonb_agg(${snapshot('changed')}) FROM changed),'[]'::jsonb)`;
      } else if (entry.aksi === 'potong') {
        const ids = Array.isArray(entry.fitur_ids) ? entry.fitur_ids : [];
        const originalId = Number(before[0]?.id);
        if (tbl !== 'gis_area' || ids.length < 2 || before.length !== 1 || after.length !== ids.length || !Number.isInteger(originalId)) {
          return res.status(409).json({ ok: false, error: 'Data hasil pemotongan tidak lengkap untuk dibatalkan.' });
        }
        mutation = `current_rows AS MATERIALIZED (
          SELECT * FROM gis_area WHERE id = ANY($5::int[]) FOR UPDATE
        ),
        version_ok AS (
          SELECT (SELECT count(*) FROM current_rows) = cardinality($5::int[])
            AND EXISTS (SELECT 1 FROM original)
            AND NOT EXISTS (
              SELECT 1 FROM jsonb_array_elements($8::jsonb) AS expected(item)
              LEFT JOIN current_rows current ON current.id = (expected.item->>'id')::int
              WHERE current.id IS NULL
                OR current.updated_at IS DISTINCT FROM (expected.item->>'updated_at')::timestamptz
            ) AS ok
        ),
        removed AS (
          DELETE FROM gis_area target
          WHERE target.id = ANY($5::int[]) AND target.id <> $6
            AND (SELECT ok FROM version_ok)
          RETURNING target.id
        ),
        changed AS (
          UPDATE gis_area target
          SET geom = ST_SetSRID(ST_GeomFromGeoJSON(($7::jsonb->0->>'geom')),4326)::geometry(MultiPolygon,4326)
          FROM version_ok
          WHERE target.id = $6 AND version_ok.ok
            AND (SELECT count(*) FROM removed) = cardinality($5::int[]) - 1
          RETURNING target.*
        )`;
        mutationParams = [...common, ids, originalId, JSON.stringify(before), JSON.stringify(after)];
        beforeSnapshot = `original.sesudah`;
        afterSnapshot = `COALESCE((SELECT jsonb_agg(${snapshot('changed')}) FROM changed),'[]'::jsonb)`;
      } else if (entry.aksi === 'gabung') {
        const ids = Array.isArray(entry.fitur_ids) ? entry.fitur_ids : [];
        const mainId = Number(after[0]?.id);
        if (tbl !== 'gis_area' || ids.length < 2 || before.length !== ids.length || after.length !== 1 || !Number.isInteger(mainId)) {
          return res.status(409).json({ ok: false, error: 'Data hasil penggabungan tidak lengkap untuk dibatalkan.' });
        }
        mutation = `current_main AS MATERIALIZED (
          SELECT * FROM gis_area WHERE id = $5 FOR UPDATE
        ),
        version_ok AS (
          SELECT (SELECT count(*) FROM current_main) = 1
            AND (SELECT updated_at FROM current_main) = $6::timestamptz
            AND EXISTS (SELECT 1 FROM original)
            AND NOT EXISTS (
              SELECT 1 FROM gis_area existing
              WHERE existing.id = ANY($8::int[]) AND existing.id <> $5
            ) AS ok
        ),
        deleted AS (
          DELETE FROM gis_area target USING version_ok
          WHERE target.id = $5 AND version_ok.ok
          RETURNING target.id
        ),
        changed AS (
          ${restoreSql(
            'gis_area',
            true,
            `original CROSS JOIN jsonb_array_elements($7::jsonb) AS entries(item)
              WHERE EXISTS (SELECT 1 FROM deleted)`,
          )}
        )`;
        mutationParams = [...common, mainId, after[0].updated_at, JSON.stringify(before), ids];
        beforeSnapshot = `original.sesudah`;
        afterSnapshot = `COALESCE((SELECT jsonb_agg(${snapshot('changed')}) FROM changed),'[]'::jsonb)`;
      } else {
        return res.status(400).json({ ok: false, error: 'Jenis riwayat ini tidak dapat dibatalkan.' });
      }
      const rows: any[] = await sql.query(`
        WITH original AS MATERIALIZED (
          SELECT * FROM gis_edit_log WHERE id = $1 AND dibatalkan_pada IS NULL FOR UPDATE
        ),
        ${mutation},
        cancelled AS (
          UPDATE gis_edit_log audit SET dibatalkan_pada = $2::timestamptz
          FROM original
          WHERE audit.id = original.id AND EXISTS (SELECT 1 FROM changed)
          RETURNING audit.id
        ),
        logged AS (
          INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
          SELECT $3,$4,original.tabel,original.fitur_ids,'batal',${beforeSnapshot},${afterSnapshot}
          FROM cancelled JOIN original ON original.id = cancelled.id
          RETURNING id
        )
        SELECT id FROM logged
      `, mutationParams);
      if (!rows.length) {
        return res.status(409).json({
          ok: false,
          error: entry.aksi === 'ubah'
            ? 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.'
            : 'Perubahan ini sudah berubah atau dibatalkan. Muat ulang peta lalu ulangi.',
        });
      }
      return res.status(200).json({ ok: true });
    }

    if (!Object.hasOwn(TABEL,table)) return res.status(400).json({ ok: false, error: 'Tabel digitasi tidak diizinkan.' });
    if (action === 'potong') {
      if (table !== 'gis_area') return res.status(400).json({ ok: false, error: 'Pemotongan hanya mendukung area.' });
      const id = Number(body.id);
      if (!Number.isInteger(id) || id < 1) return res.status(400).json({ ok: false, error: 'ID area tidak valid.' });
      if (!body.diubah_pada) return res.status(400).json({ ok: false, error: 'Waktu perubahan area wajib diisi.' });
      const blade = validateGeometry(body.garis, 'gis_pipa');
      if (blade.ok === false) return res.status(400).json({ ok: false, error: blade.error });
      const salah = await cekBentuk(sql,[blade.geometry]);
      if (salah) return res.status(400).json({ok:false,error:salah});
      const rows: any[] = await sql.query(`
        WITH current AS MATERIALIZED (
          SELECT * FROM gis_area WHERE id = $1
        ),
        old AS MATERIALIZED (
          SELECT * FROM current WHERE updated_at = $2::timestamptz
        ),
        blade AS (
          SELECT ST_SetSRID(ST_GeomFromGeoJSON($3),4326)::geometry(LineString,4326) AS geom
        ),
        split AS (
          SELECT (ST_Dump(ST_CollectionExtract(ST_Split(old.geom,blade.geom),3))).geom AS geom
          FROM old CROSS JOIN blade
        ),
        parts AS (
          SELECT geom, row_number() OVER (ORDER BY ST_Area(geom::geography) DESC, ST_AsText(geom))::int AS part
          FROM split WHERE NOT ST_IsEmpty(geom)
        ),
        part_count AS (
          SELECT CASE WHEN count(*) > (SELECT ST_NumGeometries(geom) FROM old)
            THEN count(*)::int ELSE 0 END AS total FROM parts
        ),
        changed AS (
          UPDATE gis_area target
          SET geom = ST_Multi(parts.geom)::geometry(MultiPolygon,4326)
          FROM old JOIN parts ON parts.part = 1
          WHERE target.id = old.id AND target.updated_at = $2::timestamptz
            AND (SELECT total FROM part_count) >= 2
          RETURNING target.*
        ),
        inserted AS (
          INSERT INTO gis_area (jenis,kode,nama,valve_id,bak_id,kode_wilayah,kode_kecamatan,spam,warna,atribut,geom)
          SELECT old.jenis,old.kode,old.nama || ' (' || parts.part::text || ')',old.valve_id,old.bak_id,
            old.kode_wilayah,old.kode_kecamatan,old.spam,old.warna,old.atribut,
            ST_Multi(parts.geom)::geometry(MultiPolygon,4326)
          FROM old JOIN changed ON changed.id = old.id CROSS JOIN parts
          WHERE parts.part > 1 AND (SELECT total FROM part_count) >= 2
          RETURNING *
        ),
        changed_rows AS (
          SELECT * FROM changed
          UNION ALL
          SELECT * FROM inserted
        ),
        logged AS (
          INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
          SELECT $4,$5,'gis_area',(SELECT array_agg(id) FROM changed_rows),'potong',
            (SELECT jsonb_build_array(${snapshot('old')}) FROM old),
            (SELECT jsonb_agg(${snapshot('changed_rows')}) FROM changed_rows)
          WHERE (SELECT count(*) FROM changed_rows) = (SELECT total FROM part_count)
            AND (SELECT total FROM part_count) >= 2
          RETURNING id
        )
        SELECT
          (SELECT count(*)::int FROM current) AS current_count,
          (SELECT count(*)::int FROM old) AS matched_count,
          (SELECT total FROM part_count) AS part_count,
          (SELECT count(*)::int FROM changed_rows) AS changed_count,
          COALESCE((SELECT jsonb_agg(id) FROM changed_rows),'[]'::jsonb) AS ids,
          (SELECT id FROM logged) AS log_id
      `, [id, body.diubah_pada, JSON.stringify(blade.geometry), user.id, user.name]);
      const result = rows[0] || {};
      if (!result.current_count) return res.status(404).json({ ok: false, error: 'Area tidak ditemukan.' });
      if (!result.matched_count) {
        return res.status(409).json({ ok: false, error: 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.' });
      }
      if (Number(result.part_count) < 2) return res.status(400).json({ ok: false, error: 'Garis harus memotong polygon sepenuhnya' });
      if (!result.changed_count) {
        return res.status(409).json({ ok: false, error: 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.' });
      }
      return res.status(200).json({ ok: true, ids: result.ids, log_id: result.log_id });
    }

    if (action === 'gabung') {
      if (table !== 'gis_area') return res.status(400).json({ ok: false, error: 'Penggabungan hanya mendukung area.' });
      const ids = Array.isArray(body.ids) ? body.ids.map(Number) : [];
      const mainId = Number(body.id_utama);
      const versions = body.versi && typeof body.versi === 'object' && !Array.isArray(body.versi) ? body.versi : {};
      if (ids.length < 2 || ids.some((id: number) => !Number.isInteger(id) || id < 1) || new Set(ids).size !== ids.length || !ids.includes(mainId)) {
        return res.status(400).json({ ok: false, error: 'Pilih sedikitnya dua area valid dan tentukan area utama.' });
      }
      if (ids.some((id: number) => !validVersion(versions[id]))) {
        return res.status(400).json({ ok: false, error: 'Versi area yang dipilih tidak lengkap.' });
      }
      const rows: any[] = await sql.query(`
        WITH current AS MATERIALIZED (
          SELECT * FROM gis_area WHERE id = ANY($1::int[]) FOR UPDATE
        ),
        expected AS MATERIALIZED (
          SELECT key::int AS id, value::timestamptz AS updated_at FROM jsonb_each_text($3::jsonb)
        ),
        version_ok AS (
          SELECT (SELECT count(*) FROM current) = cardinality($1::int[])
            AND NOT EXISTS (
              SELECT 1 FROM current c LEFT JOIN expected e USING (id)
              WHERE e.id IS NULL OR c.updated_at IS DISTINCT FROM e.updated_at
            ) AS ok
        ),
        unioned AS (
          SELECT ST_Multi(ST_Union(geom))::geometry(MultiPolygon,4326) AS geom FROM current
        ),
        merged AS (
          UPDATE gis_area target SET geom = unioned.geom
          FROM unioned
          WHERE target.id = $2
            AND (SELECT count(*) FROM current) = cardinality($1::int[])
            AND (SELECT count(DISTINCT jenis) FROM current) = 1
            AND (SELECT ok FROM version_ok)
          RETURNING target.*
        ),
        deleted AS (
          DELETE FROM gis_area target USING current
          WHERE target.id = current.id AND target.id <> $2
            AND EXISTS (SELECT 1 FROM merged)
          RETURNING target.*
        ),
        changed_rows AS (
          SELECT * FROM merged
          UNION ALL
          SELECT * FROM deleted
        ),
        logged AS (
          INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
          SELECT $4,$5,'gis_area',(SELECT array_agg(id) FROM changed_rows),'gabung',
            (SELECT jsonb_agg(${snapshot('original')}) FROM current original),
            (SELECT jsonb_build_array(${snapshot('merged')}) FROM merged)
          WHERE EXISTS (SELECT 1 FROM changed_rows) AND EXISTS (SELECT 1 FROM merged)
          RETURNING id
        )
        SELECT
          (SELECT count(*)::int FROM current) AS current_count,
          (SELECT count(DISTINCT jenis)::int FROM current) AS jenis_count,
          (SELECT ok FROM version_ok) AS version_ok,
          (SELECT count(*)::int FROM merged) AS merged_count,
          (SELECT id FROM merged) AS id,
          (SELECT to_jsonb(merged)-'geom' FROM merged) AS properties,
          (SELECT ST_AsGeoJSON(merged.geom)::json FROM merged) AS geometry,
          (SELECT id FROM logged) AS log_id
      `, [ids, mainId, JSON.stringify(versions), user.id, user.name]);
      const result = rows[0] || {};
      if (Number(result.current_count) !== ids.length) return res.status(404).json({ ok: false, error: 'Satu atau lebih area tidak ditemukan.' });
      if (Number(result.jenis_count) !== 1) return res.status(400).json({ ok: false, error: 'Area yang digabung harus memiliki jenis yang sama.' });
      if (!result.version_ok || !result.merged_count) {
        return res.status(409).json({ ok: false, error: 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.' });
      }
      return res.status(200).json({ ok: true, log_id: result.log_id, feature: asFeature(result) });
    }

    if (action === 'tambah' || action === 'ubah' || action === 'hapus') {
      const id = Number(body.id);
      if (action !== 'tambah' && (!Number.isInteger(id) || id < 1)) return res.status(400).json({ ok: false, error: 'ID fitur tidak valid.' });
      const invalid = cekKolom(table, body.properties ?? {});
      if (invalid) return res.status(400).json({ ok:false, error:invalid });
      const inputProperties = action === 'ubah' ? patchDigitasi(table, body.properties ?? {}) : propertiUntukSimpan(table, body.properties);
      const geometryResult = body.geometry === undefined
        ? null
        : validateGeometry(body.geometry, table);
      if (geometryResult?.ok === false) return res.status(400).json({ ok: false, error: geometryResult.error });
      const geometry = geometryResult?.ok === true ? geometryResult.geometry : null;
      if (action === 'tambah' && !geometry) return res.status(400).json({ ok: false, error: 'Geometri wajib diisi.' });
      if (geometry) {
        const salah = await cekBentuk(sql,[geometry]);
        if (salah) return res.status(400).json({ok:false,error:salah});
      }
      const rawJenis = body.properties?.jenis;
      if (
        table === 'gis_area' &&
        (action === 'tambah' && !JENIS_AREA.includes(String(inputProperties.jenis) as any) ||
          action === 'ubah' && rawJenis !== undefined && !JENIS_AREA.includes(String(rawJenis) as any))
      ) {
        return res.status(400).json({ ok: false, error: 'Jenis area wajib dipilih.' });
      }
      if (action === 'tambah') {
        const p = table === 'gis_pipa' ? pipaKolom(inputProperties) : table === 'gis_aksesoris' ? aksesorisKolom(inputProperties) : areaKolom(inputProperties);
        const keys = Object.keys(p);
        const placeholders = keys.map((key, index) => {
          const i = index + 1;
          if (key === 'atribut') return `$${i}::jsonb`;
          if (key === 'kode_pipa') return `COALESCE($${i}, 'PIPA-WEB-' || nextval(pg_get_serial_sequence('gis_pipa','id'))::text)`;
          if (key === 'kode_aksesoris') return `COALESCE($${i}, 'AKS-WEB-' || nextval(pg_get_serial_sequence('gis_aksesoris','id'))::text)`;
          return `$${i}`;
        });
        const geomIndex = keys.length + 1;
        const geomCast = `ST_SetSRID(ST_GeomFromGeoJSON($${geomIndex}),4326)::geometry(${TABEL[table].geometry},4326)`;
        const columns = [...keys, 'geom'];
        const values = [...Object.values(p), JSON.stringify(geometry)];
        if (table === 'gis_area' && body.hindari_tumpang === true) {
          const userIdIndex = geomIndex + 1;
          const userNameIndex = geomIndex + 2;
          const rows: any[] = await sql.query(`
            WITH input AS (
              SELECT ${geomCast} AS geom
            ),
            prepared AS (
              SELECT input.geom AS candidate_geom,
                ST_Multi(ST_CollectionExtract(ST_Difference(input.geom,
                  COALESCE((
                    SELECT ST_Union(other.geom) FROM gis_area other
                    WHERE other.jenis = $1 AND other.geom && input.geom
                  ),ST_GeomFromText('MULTIPOLYGON EMPTY',4326))
                ),3))::geometry(MultiPolygon,4326) AS geom
              FROM input
            ),
            measured AS (
              SELECT prepared.*,
                GREATEST(ST_Area(candidate_geom::geography)-ST_Area(geom::geography),0)::numeric AS clipped_m2
              FROM prepared
            ),
            inserted AS (
              INSERT INTO gis_area (${columns.join(', ')})
              SELECT ${placeholders.join(', ')}, measured.geom
              FROM measured WHERE NOT ST_IsEmpty(measured.geom)
              RETURNING *
            ),
            logged AS (
              INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
              SELECT $${userIdIndex},$${userNameIndex},'gis_area',ARRAY[id],'tambah','[]'::jsonb,
                jsonb_build_array(${snapshot('inserted')})
              FROM inserted RETURNING id
            )
            SELECT to_jsonb(inserted)-'geom' AS properties,
              ST_AsGeoJSON(inserted.geom)::json AS geometry,
              measured.clipped_m2
            FROM inserted CROSS JOIN measured
          `, [...values, user.id, user.name]);
          if (!rows.length) return res.status(400).json({ ok: false, error: 'Polygon seluruhnya tertutup area lain' });
          const response: Record<string, any> = { ok: true, feature: asFeature(rows[0]), clipped_m2: rows[0].clipped_m2 };
          await tambahJumlahPelangganArea(sql, response, Number(response.feature.properties.id));
          return res.status(200).json(response);
        }
        const columnsSql = table === 'gis_pipa' ? `${columns.slice(0, -1).join(', ')}, panjang_m, geom` : columns.join(', ');
        const placeholdersSql = table === 'gis_pipa' ? `${placeholders.join(', ')}, ST_Length(${geomCast}::geography), ${geomCast}` : `${placeholders.join(', ')}, ${geomCast}`;
        const rows: any[] = await sql.query(`
          WITH inserted AS (
            INSERT INTO ${table} (${columnsSql})
            VALUES (${placeholdersSql})
            RETURNING *
          ), logged AS (
            INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
            SELECT $${values.length + 1},$${values.length + 2},'${table}',ARRAY[id],'tambah','[]'::jsonb,jsonb_build_array(${snapshot('inserted')})
            FROM inserted RETURNING id
          )
          SELECT to_jsonb(inserted)-'geom' AS properties, ST_AsGeoJSON(inserted.geom)::json AS geometry FROM inserted
        `, [...values, user.id, user.name]);
        const response: Record<string, any> = { ok: true, feature: asFeature(rows[0]) };
        if (table === 'gis_area') await tambahJumlahPelangganArea(sql, response, Number(response.feature.properties.id));
        return res.status(200).json(response);
      }

      if (action === 'hapus') {
        if (!body.diubah_pada) return res.status(400).json({ ok: false, error: 'Waktu perubahan fitur wajib diisi.' });
        const rows: any[] = await sql.query(`
          WITH old AS MATERIALIZED (SELECT * FROM ${table} WHERE id=$1),
          deleted AS (DELETE FROM ${table} t USING old WHERE t.id=old.id AND t.updated_at=$2::timestamptz RETURNING old.*),
          logged AS (
            INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
            SELECT $3,$4,'${table}',ARRAY[id],'hapus',jsonb_build_array(${snapshot('deleted')}),'[]'::jsonb FROM deleted RETURNING id
          )
          SELECT id FROM deleted
        `, [id, body.diubah_pada, user.id, user.name]);
        if (!rows.length) {
          const exists: any[] = await sql.query(`SELECT id FROM ${table} WHERE id=$1`, [id]);
          return res.status(exists.length ? 409 : 404).json({
            ok: false,
            error: exists.length ? 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.' : 'Objek tidak ditemukan.',
          });
        }
        return res.status(200).json({ ok: true });
      }

      if (!body.diubah_pada) return res.status(400).json({ ok: false, error: 'Waktu perubahan fitur wajib diisi.' });
      const patch: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(inputProperties)) {
        if (table === 'gis_pipa' && key === 'atribut') patch.atribut = value;
        else if (table === 'gis_aksesoris' && key === 'atribut') patch.atribut = value;
        else patch[key] = value;
      }
      if (geometry) patch.geom = geometry;
      if (!Object.keys(patch).length) return res.status(400).json({ ok: false, error: 'Tidak ada perubahan yang dikirim.' });
      if (table === 'gis_area' && geometry && body.hindari_tumpang === true) {
        const propertyEntries = Object.entries(patch).filter(([key]) => key !== 'geom');
        const propertyValues = propertyEntries.map(([key, value]) => key === 'atribut' ? JSON.stringify(value) : value);
        const propertyAssignments = propertyEntries.map(([key], index) => key === 'atribut'
          ? `atribut=COALESCE(target.atribut,'{}'::jsonb) || $${index+3}::jsonb` : `${key}=$${index+3}`);
        const geometryIndex = propertyEntries.length + 3;
        const kindIndex = geometryIndex + 1;
        const userIdIndex = kindIndex + 1;
        const userNameIndex = kindIndex + 2;
        const assignments = [...propertyAssignments, 'geom=measured.geom'].join(', ');
        const rows: any[] = await sql.query(`
          WITH old AS MATERIALIZED (
            SELECT * FROM gis_area WHERE id = $1
          ),
          candidate AS (
            SELECT old.id,
              COALESCE(
                CASE WHEN $${geometryIndex}::text IS NULL THEN NULL
                  ELSE ST_SetSRID(ST_GeomFromGeoJSON($${geometryIndex}),4326)::geometry(MultiPolygon,4326)
                END,
                old.geom
              ) AS candidate_geom,
              COALESCE(NULLIF($${kindIndex}::text,''),old.jenis) AS target_jenis
            FROM old
          ),
          difference AS (
            SELECT candidate.*,
              ST_Multi(ST_CollectionExtract(ST_Difference(candidate_geom,
                COALESCE((
                  SELECT ST_Union(other.geom) FROM gis_area other
                  WHERE other.id <> $1 AND other.jenis = candidate.target_jenis
                    AND other.geom && candidate.candidate_geom
                ),ST_GeomFromText('MULTIPOLYGON EMPTY',4326))
              ),3))::geometry(MultiPolygon,4326) AS geom
            FROM candidate
          ),
          measured AS (
            SELECT difference.*,
              GREATEST(ST_Area(candidate_geom::geography)-ST_Area(geom::geography),0)::numeric AS clipped_m2
            FROM difference
          ),
          changed AS (
            UPDATE gis_area target SET ${assignments}
            FROM old JOIN measured ON measured.id = old.id
            WHERE target.id = old.id AND target.updated_at = $2::timestamptz
              AND NOT ST_IsEmpty(measured.geom)
            RETURNING target.*
          ),
          logged AS (
            INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
            SELECT $${userIdIndex},$${userNameIndex},'gis_area',ARRAY[changed.id],'ubah',
              jsonb_build_array(${snapshot('old')}),jsonb_build_array(${snapshot('changed')})
            FROM old JOIN changed USING(id) RETURNING id
          )
          SELECT
            (SELECT count(*)::int FROM old) AS old_count,
            (SELECT count(*)::int FROM changed) AS changed_count,
            (SELECT ST_IsEmpty(geom) FROM measured) AS is_empty,
            (SELECT clipped_m2 FROM measured) AS clipped_m2,
            (SELECT to_jsonb(changed)-'geom' FROM changed) AS properties,
            (SELECT ST_AsGeoJSON(changed.geom)::json FROM changed) AS geometry,
            (SELECT id FROM logged) AS log_id
        `, [id, body.diubah_pada, ...propertyValues, geometry ? JSON.stringify(geometry) : null, inputProperties.jenis ?? null, user.id, user.name]);
        const result = rows[0] || {};
        if (!result.old_count) return res.status(404).json({ ok: false, error: 'Objek tidak ditemukan.' });
        if (result.is_empty) return res.status(400).json({ ok: false, error: 'Polygon seluruhnya tertutup area lain' });
        if (!result.changed_count) {
          return res.status(409).json({ ok: false, error: 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.' });
        }
        const response: Record<string, any> = {
          ok: true,
          feature: asFeature(result),
          clipped_m2: result.clipped_m2,
        };
        await tambahJumlahPelangganArea(sql, response, id);
        return res.status(200).json(response);
      }
      const values: unknown[] = [];
      const assignments: string[] = [];
      for (const [key, value] of Object.entries(patch)) {
        values.push(key === 'geom' ? JSON.stringify(value) : key === 'atribut' ? JSON.stringify(value) : value);
        const pos = values.length + 2;
        if (key === 'geom') {
          assignments.push(`geom=ST_SetSRID(ST_GeomFromGeoJSON($${pos}),4326)::geometry(${TABEL[table].geometry},4326)`);
          if (table === 'gis_pipa') assignments.push(`panjang_m=ST_Length(ST_SetSRID(ST_GeomFromGeoJSON($${pos}),4326)::geography)`);
        } else {
          assignments.push(key === 'atribut'
            ? `atribut=COALESCE(target.atribut,'{}'::jsonb) || $${pos}::jsonb`
            : `${key}=$${pos}`);
        }
      }
      const rows: any[] = await sql.query(`
        WITH old AS MATERIALIZED (SELECT * FROM ${table} WHERE id=$1),
        changed AS (
          UPDATE ${table} target SET ${assignments.join(', ')}
          FROM old WHERE target.id=old.id AND target.updated_at=$2::timestamptz RETURNING target.*
        ), logged AS (
          INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
          SELECT $${values.length + 3},$${values.length + 4},'${table}',ARRAY[changed.id],'ubah',
            jsonb_build_array(${snapshot('old')}),jsonb_build_array(${snapshot('changed')})
          FROM old JOIN changed USING(id) RETURNING id
        )
        SELECT to_jsonb(changed)-'geom' AS properties, ST_AsGeoJSON(changed.geom)::json AS geometry FROM changed
      `, [id, body.diubah_pada, ...values, user.id, user.name]);
      if (!rows.length) {
        const exists: any[] = await sql.query(`SELECT id FROM ${table} WHERE id=$1`, [id]);
        return res.status(exists.length ? 409 : 404).json({
          ok: false,
          error: exists.length ? 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.' : 'Objek tidak ditemukan.',
        });
      }
      const response: Record<string, any> = { ok: true, feature: asFeature(rows[0]) };
      if (table === 'gis_area') await tambahJumlahPelangganArea(sql, response, id);
      return res.status(200).json(response);
    }

    if (action === 'impor') {
      if (table !== 'gis_area') return res.status(400).json({ ok: false, error: 'Impor hanya mendukung poligon area.' });
      const jenis = String(body.jenis || '');
      if (!JENIS_AREA.includes(jenis as any)) return res.status(400).json({ ok: false, error: 'Jenis area tidak valid.' });
      if (!Array.isArray(body.features) || body.features.length === 0 || body.features.length > 2000) {
        return res.status(400).json({ ok: false, error: 'Impor harus berisi 1–2.000 fitur per permintaan.' });
      }
      const features = body.features.map((feature: any) => {
        const checked = validateGeometry(feature?.geometry, 'gis_area');
        if (checked.ok === false) throw new Error(checked.error);
        return { geometry: checked.geometry, properties: mapImportProperties(feature.properties) };
      });
      const invalid = await cekBentuk(sql,features.map((f:any)=>f.geometry));
      if(invalid)return res.status(400).json({ok:false,error:invalid});
      const rows: any[] = await sql.query(`
        WITH source AS (
          SELECT item, item->'properties' AS p
          FROM jsonb_array_elements($1::jsonb) AS features(item)
        ), inserted AS (
          INSERT INTO gis_area (jenis,kode,nama,atribut,geom)
          SELECT $2, NULLIF(p->>'kode',''), COALESCE(NULLIF(p->>'nama',''),'Area impor'),
            COALESCE(p->'atribut','{}'::jsonb),
            ST_SetSRID(ST_GeomFromGeoJSON((item->'geometry')::text),4326)::geometry(MultiPolygon,4326)
          FROM source RETURNING *
        ), logged AS (
          INSERT INTO gis_edit_log (user_id,user_nama,tabel,fitur_ids,aksi,sebelum,sesudah)
          SELECT $3,$4,'gis_area',array_agg(id),'impor','[]'::jsonb,
            jsonb_agg(${snapshot('inserted')}) FROM inserted RETURNING id
        )
        SELECT id FROM inserted ORDER BY id
      `, [JSON.stringify(features), jenis, user.id, user.name]);
      return res.status(200).json({ ok: true, count: rows.length, ids: rows.map((row) => row.id) });
    }

    return res.status(400).json({ ok: false, error: 'Aksi digitasi tidak dikenal.' });
  } catch (err: any) {
    if (err instanceof Error && /harus berupa poligon|geometri|koordinat/i.test(err.message)) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    if (err?.code === '23505') return res.status(409).json({ok:false,error:'Kode aset sudah digunakan. Pilih kode lain atau kosongkan untuk membuat kode otomatis.'});
    if (['22001','22003','22P02','23514'].includes(err?.code)) return res.status(400).json({ok:false,error:'Periksa panjang kode, angka dan jenis aset.'});
    return serverError(res, 'GIS digitasi gagal', err);
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const databaseUrl = (globalThis as any).process?.env?.DATABASE_URL;
  if (!databaseUrl) return res.status(500).json({ ok: false, error: 'DATABASE_URL belum dikonfigurasi.' });
  const sql = createSql(databaseUrl);
  const user = await requireUser(req, res, sql, { admin: true });
  if (!user) return;
  return handleGisEdit(req, res, sql, user);
}
