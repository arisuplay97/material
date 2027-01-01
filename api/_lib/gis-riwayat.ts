import { batalSambung } from './gis-sambungan.js';
import type { TabelDigitasi } from '../../artifacts/pdam-tracker/src/lib/digitasi.js';

export const TABEL: Record<TabelDigitasi, { geometry: 'LineString' | 'Point' | 'MultiPolygon' }> = {
  gis_pipa: { geometry: 'LineString' },
  gis_aksesoris: { geometry: 'Point' },
  gis_area: { geometry: 'MultiPolygon' },
};

export const snapshot = (alias: string) =>
  `(to_jsonb(${alias}) - 'geom' || jsonb_build_object('geom', ST_AsGeoJSON(${alias}.geom)::jsonb))`;

function restoreSql(table: TabelDigitasi, restoreIds: boolean, source: string) {
  const definitions: Record<TabelDigitasi, string[]> = {
    gis_pipa: [
      'kode_pipa',
      'nama_jalur',
      'kategori',
      'material',
      'diameter_mm',
      'panjang_m',
      'tekanan_bar',
      'status',
      'tahun_pasang',
      'zona_dma',
      'sumber_air',
      'atribut',
      'created_at',
      'updated_at',
    ],
    gis_aksesoris: [
      'kode_aksesoris',
      'nama_aksesoris',
      'kategori',
      'tipe',
      'status',
      'tekanan_bar',
      'kondisi',
      'jadwal_cek',
      'atribut',
      'created_at',
      'updated_at',
    ],
    gis_area: [
      'jenis',
      'kode',
      'nama',
      'valve_id',
      'bak_id',
      'kode_wilayah',
      'kode_kecamatan',
      'spam',
      'warna',
      'atribut',
      'created_at',
      'updated_at',
    ],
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
    if (['id', 'diameter_mm', 'tahun_pasang', 'valve_id', 'bak_id'].includes(column))
      return `(${select[index]})::integer`;
    if (column === 'tekanan_bar' || column === 'panjang_m') return `(${select[index]})::numeric`;
    if (column === 'atribut') return `(item->'atribut')::jsonb`;
    if (column === 'created_at' || column === 'updated_at') return `(${select[index]})::timestamptz`;
    return select[index];
  });
  return `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${casts.join(', ')} FROM ${source} RETURNING *`;
}

export async function batalPerubahan(
  sql: any,
  res: any,
  user: { id: number; name: string },
  body: Record<string, unknown>,
) {
  const logId = Number(body.log_id);
  if (!Number.isInteger(logId) || logId < 1)
    return res.status(400).json({ ok: false, error: 'ID riwayat tidak valid.' });
  const entries: any[] = await sql.query('SELECT * FROM gis_edit_log WHERE id = $1', [logId]);
  const entry = entries[0];
  if (!entry || !TABEL[entry.tabel as TabelDigitasi])
    return res.status(404).json({ ok: false, error: 'Riwayat tidak ditemukan.' });
  if (entry.dibatalkan_pada) return res.status(409).json({ ok: false, error: 'Perubahan ini sudah dibatalkan.' });
  if (entry.aksi === 'sambung') return await batalSambung(sql, res, user, logId);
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
    if (ids.length === 0)
      return res.status(409).json({ ok: false, error: 'Objek tidak lagi tersedia untuk dibatalkan.' });
    mutation = `unchanged AS MATERIALIZED (
          SELECT t.id FROM ${tbl} t JOIN (
            SELECT item FROM original, jsonb_array_elements(sesudah) item
          ) saved ON t.id=(item->>'id')::int
          WHERE t.id=ANY($5::int[]) AND (${snapshot('t')} - 'updated_at')=(item - 'updated_at')
          ORDER BY t.id FOR UPDATE OF t
        ), changed AS (
          DELETE FROM ${tbl}
          WHERE id IN (SELECT id FROM unchanged)
            AND (SELECT count(*) FROM unchanged) = cardinality($5::int[])
          RETURNING *
        )`;
    mutationParams = [...common, ids];
    beforeSnapshot = `COALESCE((SELECT jsonb_agg(${snapshot('changed')}) FROM changed),'[]'::jsonb)`;
    afterSnapshot = `'[]'::jsonb`;
  } else if (entry.aksi === 'hapus') {
    const ids = Array.isArray(entry.fitur_ids) ? entry.fitur_ids : [];
    if (ids.length === 0 || before.length !== ids.length)
      return res.status(409).json({ ok: false, error: 'Data objek yang dihapus tidak lengkap untuk dipulihkan.' });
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
      gis_pipa: [
        'kode_pipa',
        'nama_jalur',
        'kategori',
        'material',
        'diameter_mm',
        'panjang_m',
        'tekanan_bar',
        'status',
        'tahun_pasang',
        'zona_dma',
        'sumber_air',
        'atribut',
      ],
      gis_aksesoris: [
        'kode_aksesoris',
        'nama_aksesoris',
        'kategori',
        'tipe',
        'status',
        'tekanan_bar',
        'kondisi',
        'jadwal_cek',
        'atribut',
      ],
      gis_area: [
        'jenis',
        'kode',
        'nama',
        'valve_id',
        'bak_id',
        'kode_wilayah',
        'kode_kecamatan',
        'spam',
        'warna',
        'atribut',
      ],
    };
    const columns = allowedColumns[tbl].filter((key) => Object.prototype.hasOwnProperty.call(oldRow, key));
    const assignments = columns.map(
      (column, index) => `${column} = $${index + 7}${column === 'atribut' ? '::jsonb' : ''}`,
    );
    assignments.push(
      `geom = ST_SetSRID(ST_GeomFromGeoJSON($${columns.length + 7}),4326)::geometry(${TABEL[tbl].geometry},4326)`,
    );
    const vals = columns.map((column) =>
      column === 'atribut' ? JSON.stringify(oldRow[column] || {}) : oldRow[column],
    );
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
    if (
      tbl !== 'gis_area' ||
      ids.length < 2 ||
      before.length !== 1 ||
      after.length !== ids.length ||
      !Number.isInteger(originalId)
    ) {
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
    if (
      tbl !== 'gis_area' ||
      ids.length < 2 ||
      before.length !== ids.length ||
      after.length !== 1 ||
      !Number.isInteger(mainId)
    ) {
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
  const rows: any[] = await sql.query(
    `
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
      `,
    mutationParams,
  );
  if (!rows.length) {
    return res.status(409).json({
      ok: false,
      error:
        entry.aksi === 'ubah'
          ? 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.'
          : 'Perubahan ini sudah berubah atau dibatalkan. Muat ulang peta lalu ulangi.',
    });
  }
  return res.status(200).json({ ok: true });
}
