import { createSql } from '../_lib/db.js';
import { getQuery, publicDbError, requireUser } from '../_lib/auth.js';
import { ensureGisTables } from '../_lib/gis-schema.js';

function teks(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  return s === '' || s === '-' ? undefined : s;
}

/** Angka dari teks berkas QGIS; koma desimal ("1,5") diterima. */
function angka(v: unknown): number | null {
  const s = String(v ?? '').trim().replace(',', '.').replace(/[^0-9.]/g, '');
  const n = s === '' ? NaN : Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Diameter dalam mm. Kolom "diameter" berkas QGIS PDAM berisi inci (0,75 sampai 20),
 * jadi nilai sampai 48 dianggap inci; nilai asli tetap tersimpan di kolom atribut.
 */
function diameterMm(props: Record<string, unknown>): number | null {
  const mm = angka(props.diameter_mm);
  if (mm !== null && mm > 0) return Math.round(mm);
  const d = angka(props.diameter ?? props.dia);
  if (d === null || d <= 0) return null;
  return Math.round(d <= 48 ? d * 25.4 : d);
}

function tahun(v: unknown): number | null {
  const n = angka(v);
  return n !== null && Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : null;
}

const KATEGORI_TITIK = ['reservoir', 'airvalve', 'washout', 'manometer', 'air_baku', 'bpt', 'ipa', 'dop'];

/** Kategori titik: dari kolom kategori, atau dari nama berkas asalnya (mis. reservoir.geojson). */
function kategoriTitik(props: Record<string, unknown>): string {
  const k = teks(props.kategori);
  if (k) return k.slice(0, 50);
  const berkas = String(props.layer_source ?? '').toLowerCase().replace(/[\s-]+/g, '_');
  return KATEGORI_TITIK.find((nama) => berkas.includes(nama)) ?? 'valve';
}

/** Atribut operasional valve dari tabel QGIS, hanya yang terisi. Kolom yang tidak ada di tabel dilewati. */
function dataAset(info: Record<string,unknown> | null) {
  const hasil: Record<string,unknown> = {};
  for(const k of ['status_aset','referensi_aset','kedalaman_cm','elevasi_m','nomor_seri','dma','meter_induk','induk_pipa','pemeliharaan']) {
    if(info?.[k] != null) hasil[k] = info[k];
  }
  return hasil;
}

function atributValve(info: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!info) return {};
  const isi = (k: string) => {
    const v = info[k];
    return v === null || v === undefined || String(v).trim() === '' ? undefined : v;
  };
  const hasil: Record<string, unknown> = {};
  const peta: [string, string][] = [
    ['spam', 'spam'],
    ['upt', 'upt'],
    ['putaran', 'putaran_penuh'],
    ['put_pagi', 'putaran_pagi'],
    ['put_sore', 'putaran_sore'],
    ['keterangan', 'keterangan'],
    ['diameter', 'diameter_asli'],
    ['thn_psng', 'tahun_pasang'],
    ['thn_pmbgn', 'tahun_bangun'],
    ['kpsts_trpsg', 'kapasitas_terpasang'],
    ['elevasi', 'elevasi'],
    ['pjng_bngnn', 'panjang_bangunan_m'],
    ['lebar_bngnn', 'lebar_bangunan_m'],
    ['tinggi_bngnn', 'tinggi_bangunan_m'],
    ['tgl_survey', 'tgl_survey'],
  ];
  for (const [kolom, nama] of peta) {
    const v = isi(kolom);
    if (v !== undefined) hasil[nama] = v;
  }
  const penuh = Number(isi('putaran'));
  const lebih = ['put_pagi', 'put_sore'].some((k) => penuh > 0 && Number(isi(k)) > penuh);
  if (lebih) hasil.catatan_data = 'Putaran pagi/sore melebihi putaran penuh, perlu dicek';
  return hasil;
}

export async function handleGisPipa(req: any, res: any, sql: any, sessionUser: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && sessionUser.tamu) {
    return res.status(403).json({ ok: false, error: 'Akses cepat tidak memiliki akses ke jaringan GIS.' });
  }

  // Handle POST: Upload GeoJSON directly to Neon database
  if (req.method === 'POST') {
    try {
      await ensureGisTables(sql);
      if (getQuery(req).ganti !== '1') {
        return res.status(400).json({
          error: 'Penggantian seluruh jaringan memerlukan konfirmasi. Kirim ulang dengan parameter ganti=1.',
        });
      }
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const features = Array.isArray(body?.features) ? body.features : [];

      if (features.length === 0) {
        return res.status(400).json({ error: 'Tidak ada features dalam GeoJSON yang diunggah.' });
      }

      let savedPipes = 0;
      let savedValves = 0;
      const kodeGanda = new Set<string>();

      // Filter fitur LineString / MultiLineString (Jalur Pipa)
      const lines = features.filter((f: any) => {
        const t = f?.geometry?.type;
        return t === 'LineString' || t === 'MultiLineString';
      });

      // Filter fitur Point (Katup Valve, Air Valve, Aksesoris)
      const points = features.filter((f: any) => f?.geometry?.type === 'Point');

      // Periksa tabel yang ada di Neon Database
      const tableCheck = await sql.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
          AND table_name IN ('gis_pipa', 'gis_aksesoris', 'existing', 'valve')
      `);
      const existingTables = new Set((tableCheck || []).map((t: any) => t.table_name));

      // 1. Batch insert garis pipa (LineString / MultiLineString)
      if (lines.length > 0) {
        if (existingTables.has('gis_pipa')) {
          // Atribut asli berkas (SPAM, sumber, zona, dll.) disimpan utuh supaya tidak hilang saat diunggah.
          await sql.query('ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS atribut JSONB');
          // Tabel lama belum punya kolom-kolom ini; tanpa ini unggahan pipa gagal.
          await sql.query(`ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS tekanan_bar DOUBLE PRECISION`);
          await sql.query(`ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS status VARCHAR(50)`);
          await sql.query(`ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS tahun_pasang INT`);
          await sql.query(`ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS zona_dma VARCHAR(100)`);
          await sql.query(`ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS sumber_air VARCHAR(100)`);
          const tulis = [sql.query('TRUNCATE TABLE gis_pipa')];
          for (let i = 0; i < lines.length; i += 50) {
            const chunk = lines.slice(i, i + 50);
            const valueClauses: string[] = [];
            const params: any[] = [];
            let pIdx = 1;

            for (const item of chunk) {
              const props = item.properties || {};
              savedPipes++;
              valueClauses.push(
                `($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, NULL, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}::jsonb, ST_SetSRID(ST_GeomFromGeoJSON($${pIdx++}), 4326))`,
              );
              params.push(
                String(props.kode_pipa || props.kode || `P-${savedPipes}`).slice(0, 50),
                String(props.nama_jalur || props.nama || props.name || `Pipa ${savedPipes}`).slice(0, 255),
                String(props.kategori || props.jns_pipa || 'Distribusi').slice(0, 50),
                String(props.material || props.materipipa || '-').slice(0, 50),
                diameterMm(props) ?? 100,
                angka(props.panjang_m ?? props.panjang) ?? 0,
                String(props.status || props.kondisi || '-').slice(0, 30),
                tahun(props.tahun_pasang ?? props.thn_pasang),
                String(props.zona_dma || props.zona || '-').slice(0, 100),
                String(props.sumber_air || props.sumber || '-').slice(0, 100),
                JSON.stringify(props),
                JSON.stringify(item.geometry),
              );
            }

            tulis.push(
              sql.query(
                `INSERT INTO gis_pipa (kode_pipa, nama_jalur, kategori, material, diameter_mm, panjang_m, tekanan_bar, status, tahun_pasang, zona_dma, sumber_air, atribut, geom) VALUES ${valueClauses.join(', ')}`,
                params,
              ),
            );
          }
          // Satu transaksi: data lama hanya terhapus bila seluruh data baru berhasil masuk.
          await sql.transaction(tulis);
        }

        if (existingTables.has('existing')) {
          try { await sql.query('TRUNCATE TABLE existing'); } catch {}
          for (let i = 0; i < lines.length; i += 50) {
            const chunk = lines.slice(i, i + 50);
            const valueClauses: string[] = [];
            const params: any[] = [];
            let pIdx = 1;

            for (const item of chunk) {
              const props = item.properties || {};
              const geomStr = JSON.stringify(item.geometry);
              const nama = String(props.nama || props.nama_jalur || props.name || `Pipa`).slice(0, 255);
              const diameter = String(props.diameter || props.diameter_mm || props.dia || '100').slice(0, 50);
              const jns_pipa = String(props.jns_pipa || props.kategori || 'Distribusi').slice(0, 50);
              const materipipa = String(props.materipipa || props.material || 'PVC').slice(0, 50);
              const panjang = Number(props.panjang || props.panjang_m) || 0;

              valueClauses.push(`($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, ST_SetSRID(ST_GeomFromGeoJSON($${pIdx++}), 4326))`);
              params.push(nama, diameter, jns_pipa, materipipa, panjang, geomStr);
              if (!existingTables.has('gis_pipa')) savedPipes++;
            }

            if (valueClauses.length > 0) {
              await sql.query(
                `INSERT INTO existing (nama, diameter, jns_pipa, materipipa, panjang, geom) VALUES ${valueClauses.join(', ')}`,
                params
              );
            }
          }
        }
      }

      // 2. Batch insert titik aksesoris (Point)
      if (points.length > 0) {
        if (existingTables.has('gis_aksesoris')) {
          await sql.query('ALTER TABLE gis_aksesoris ADD COLUMN IF NOT EXISTS atribut JSONB');
          const tulis = [sql.query('TRUNCATE TABLE gis_aksesoris')];
          const kodeTerpakai = new Map<string, number>();
          for (let i = 0; i < points.length; i += 50) {
            const chunk = points.slice(i, i + 50);
            const valueClauses: string[] = [];
            const params: any[] = [];
            let pIdx = 1;

            for (const item of chunk) {
              const props = item.properties || {};
              savedValves++;
              // Kolom kode wajib unik; kode ganda di berkas diberi akhiran dan dicatat, bukan ditolak diam-diam.
              const kodeAsli = String(props.kode_aksesoris || props.kode || `V-${savedValves}`).slice(0, 44);
              const ke = (kodeTerpakai.get(kodeAsli) ?? 0) + 1;
              kodeTerpakai.set(kodeAsli, ke);
              if (ke > 1) kodeGanda.add(kodeAsli);
              valueClauses.push(`($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}::jsonb, ST_SetSRID(ST_GeomFromGeoJSON($${pIdx++}), 4326))`);
              params.push(
                ke > 1 ? `${kodeAsli}#${ke}` : kodeAsli,
                String(props.nama_aksesoris || props.jns_valve || props.nama || 'Aksesoris').slice(0, 255),
                kategoriTitik(props),
                String(props.tipe || props.fungsi || '-').slice(0, 100),
                String(props.kondisi || '-').slice(0, 50),
                JSON.stringify(props),
                JSON.stringify(item.geometry),
              );
            }

            tulis.push(
              sql.query(
                `INSERT INTO gis_aksesoris (kode_aksesoris, nama_aksesoris, kategori, tipe, kondisi, atribut, geom) VALUES ${valueClauses.join(', ')}`,
                params,
              ),
            );
          }
          await sql.transaction(tulis);
        }

        if (existingTables.has('valve')) {
          try { await sql.query('TRUNCATE TABLE valve'); } catch {}
          for (let i = 0; i < points.length; i += 50) {
            const chunk = points.slice(i, i + 50);
            const valueClauses: string[] = [];
            const params: any[] = [];
            let pIdx = 1;

            for (const item of chunk) {
              const props = item.properties || {};
              const geomStr = JSON.stringify(item.geometry);
              const jns_valve = String(props.jns_valve || props.jenis || props.nama || props.nama_aksesoris || 'Gate Valve').slice(0, 255);
              const rawDiam = String(props.diameter || props.diameter_mm || props.dimensi || props.dia || '100').replace(/[^\d.]/g, '');
              let diameter = Number(rawDiam) || 100;
              const fungsi = String(props.fungsi || props.tipe || 'Distribusi').slice(0, 255);
              const kondisi = String(props.kondisi || 'Baik').slice(0, 50);

              valueClauses.push(`($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, ST_SetSRID(ST_GeomFromGeoJSON($${pIdx++}), 4326))`);
              params.push(jns_valve, diameter, fungsi, kondisi, geomStr);
              if (!existingTables.has('gis_aksesoris')) savedValves++;
            }

            if (valueClauses.length > 0) {
              await sql.query(
                `INSERT INTO valve (jns_valve, diameter, fungsi, kondisi, geom) VALUES ${valueClauses.join(', ')}`,
                params
              );
            }
          }
        }
      }

      return res.status(200).json({
        ok: true,
        savedPipes,
        savedValves,
        savedCount: savedPipes + savedValves,
        kodeGanda: Array.from(kodeGanda),
        message: `Berhasil mengunggah ${savedPipes} pipa dan ${savedValves} aksesoris ke database server!`,
      });
    } catch (postErr: any) {
      console.error('Error saving uploaded GeoJSON to database server:', postErr);
      return res.status(500).json({ error: postErr.message });
    }
  }

  try {
    await ensureGisTables(sql);

    // Periksa tabel apa saja yang tersedia di Neon
    const tableCheck = await sql.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name IN (
          'existing', 'gis_pipa', 'valve', 'airvalve', 'washout', 
          'reservoir', 'ipa', 'bpt', 'air_baku', 'dop', 'Manometer', 'gis_aksesoris', 'gis_area'
        )
    `);

    const availableTables = new Set((tableCheck || []).map((t: any) => t.table_name));

    // Tanda perubahan dihitung di database, sehingga perangkat bisa memeriksa tanpa menarik seluruh jaringan.
    const namaTabel = (Array.from(availableTables) as string[]).sort();
    let signature = '';
    if (namaTabel.length > 0) {
      const tanda: any = await sql.query(
        namaTabel
          .map((t) => `SELECT '${t}' AS t, count(*)::text AS n, COALESCE(sum(hashtext(x::text)::bigint), 0)::text AS h FROM "${t}" x`)
          .join(' UNION ALL '),
      );
      const perTabel = new Map<string, string>((tanda || []).map((r: any) => [String(r.t), `${r.n}:${r.h}`]));
      signature = namaTabel.map((t) => `${t}=${perTabel.get(t) ?? ''}`).join('|');
    }
    if (String(req.query?.meta ?? '') === '1') {
      return res.status(200).json({ ok: true, meta: true, signature });
    }

    const allFeatures: any[] = [];

    // 1. Ambil Data Garis Pipa (dari tabel 'existing' QGIS atau 'gis_pipa')
    if (availableTables.has('existing')) {
      // Tabel lama bisa belum punya kolom spam; tanpa pemeriksaan ini query gagal dan peta kosong.
      const kolomSpam = await sql.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'existing' AND column_name = 'spam'",
      );
      const spamExpr = (kolomSpam || []).length > 0 ? "COALESCE(spam::text, '-')" : "'-'";
      const pipeRows = await sql.query(`
        SELECT 
          fid as id,
          COALESCE(nama, 'Pipa ' || fid) as kode_pipa,
          COALESCE(nama, 'Jalur Pipa') as nama_jalur,
          COALESCE(jns_pipa, 'Distribusi') as kategori,
          COALESCE(materipipa, 'PVC') as material,
          COALESCE(NULLIF(regexp_replace(diameter, '[^0-9.]', '', 'g'), '')::numeric, 100) as diameter_mm,
          COALESCE(panjang, 0) as panjang_m,
          COALESCE(zona, '-') as zona_dma,
          COALESCE(sumber, '-') as sumber_air,
          ${spamExpr} as spam,
          COALESCE(kondisi, 'Baik') as status,
          COALESCE(thn_pasang, 2020) as tahun_pasang,
          ST_AsGeoJSON(geom)::json as geometry
        FROM existing
        WHERE geom IS NOT NULL
      `);

      for (const r of pipeRows || []) {
        allFeatures.push({
          type: 'Feature',
          geometry: r.geometry,
          properties: {
            id: 'qgis-' + r.id,
            kode_pipa: r.kode_pipa,
            nama_jalur: r.nama_jalur,
            kategori: r.kategori,
            material: r.material,
            diameter_mm: r.diameter_mm,
            panjang_m: r.panjang_m,
            zona_dma: r.zona_dma,
            sumber_air: r.sumber_air,
            spam: r.spam,
            status: r.status,
            tahun_pasang: r.tahun_pasang,
            layer_source: 'existing.geojson',
          },
        });
      }
    }
    if (availableTables.has('gis_pipa')) {
      const pipeRows = await sql.query(`
        SELECT 
          id,
          kode_pipa,
          nama_jalur,
          kategori,
          material,
          diameter_mm,
          panjang_m,
          tekanan_bar,
          status,
          tahun_pasang,
          zona_dma,
          sumber_air,
          updated_at,
          to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_version,
          to_jsonb(g)->'atribut' as atribut,
          ST_AsGeoJSON(geom)::json as geometry
        FROM gis_pipa g
        WHERE geom IS NOT NULL
      `);

      for (const r of pipeRows || []) {
        allFeatures.push({
          type: 'Feature',
          geometry: r.geometry,
          properties: {
            id: r.id,
            kode_pipa: r.kode_pipa,
            nama_jalur: r.nama_jalur,
            kategori: r.kategori,
            material: r.material,
            diameter_mm: r.diameter_mm,
            panjang_m: r.panjang_m,
            tekanan_bar: r.tekanan_bar,
            status: r.status,
            tahun_pasang: r.tahun_pasang,
            zona_dma: r.zona_dma,
            sumber_air: r.sumber_air,
            spam: teks(r.atribut?.spam) ?? '-',
            ...(teks(r.atribut?.diameter) ? { diameter_asli: r.atribut.diameter } : {}),
            layer_source: 'gis_pipa.geojson',
            ...dataAset(r.atribut),
            _tabel: 'gis_pipa',
            diubah_pada: r.updated_at_version || (r.updated_at ? new Date(r.updated_at).toISOString() : null),
          },
        });
      }
    }

    if (availableTables.has('gis_area')) {
      const areaRows = await sql.query(`
        SELECT id, jenis, kode, nama, valve_id, bak_id, kode_wilayah, kode_kecamatan,
          spam, warna, luas_m2, keliling_m, atribut, updated_at,
          to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_version,
          ST_AsGeoJSON(geom)::json AS geometry
        FROM gis_area WHERE geom IS NOT NULL
      `);
      for (const r of areaRows || []) {
        allFeatures.push({
          type: 'Feature',
          geometry: r.geometry,
          properties: {
            ...(r.atribut || {}),
            id: r.id,
            _tabel: 'gis_area',
            jenis: r.jenis,
            kode: r.kode,
            nama: r.nama,
            valve_id: r.valve_id,
            bak_id: r.bak_id,
            kode_wilayah: r.kode_wilayah,
            kode_kecamatan: r.kode_kecamatan,
            spam: r.spam,
            warna: r.warna,
            luas_m2: r.luas_m2,
            keliling_m: r.keliling_m,
            diubah_pada: r.updated_at_version || (r.updated_at ? new Date(r.updated_at).toISOString() : null),
            layer_source: 'gis_area',
          },
        });
      }
    }

    // 2. Ambil Titik Aksesoris (Valve, Washout, Airvalve, dll)
    const accessoryQueries: string[] = [];

    if (availableTables.has('valve')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          COALESCE(kode, 'V-' || fid) as kode_aksesoris,
          COALESCE(jns_valve, 'Gate Valve') as nama_aksesoris,
          'valve' as kategori,
          COALESCE(fungsi, 'Distribusi') as tipe,
          COALESCE(kondisi, 'Baik') as kondisi,
          COALESCE(NULLIF(regexp_replace(diameter::text, '[^0-9.]', '', 'g'), '')::numeric, 100) as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          (to_jsonb(v) - 'geom') as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM valve v WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('airvalve')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'AV-' || fid as kode_aksesoris,
          COALESCE(jenis, 'Air Valve') as nama_aksesoris,
          'airvalve' as kategori,
          COALESCE(fungsi, 'Pelepas Udara') as tipe,
          COALESCE(kondisi, 'Baik') as kondisi,
          COALESCE(NULLIF(regexp_replace(dimensi_av::text, '[^0-9.]', '', 'g'), '')::numeric, 50) as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM airvalve WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('washout')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'WO-' || fid as kode_aksesoris,
          COALESCE(jenis_valve, 'Washout') as nama_aksesoris,
          'washout' as kategori,
          'Penguras' as tipe,
          'Baik' as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM washout WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('reservoir')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'RES-' || fid as kode_aksesoris,
          COALESCE(nama, 'Reservoir') as nama_aksesoris,
          'reservoir' as kategori,
          COALESCE(kondisi, 'Operasional') as tipe,
          COALESCE(kondisi, 'Baik') as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM reservoir WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('ipa')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'IPA-' || fid as kode_aksesoris,
          COALESCE(nama, 'Instalasi Pengolahan Air') as nama_aksesoris,
          'ipa' as kategori,
          COALESCE(tp_pnglhn, 'Pengolahan') as tipe,
          COALESCE(kondisi, 'Baik') as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM ipa WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('bpt')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'BPT-' || fid as kode_aksesoris,
          COALESCE(nama, 'Bak Pelepas Tekan') as nama_aksesoris,
          'bpt' as kategori,
          'Pelepas Tekan' as tipe,
          COALESCE(kondisi, 'Baik') as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM bpt WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('air_baku')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'AB-' || fid as kode_aksesoris,
          COALESCE(nama, 'Sumber Air Baku') as nama_aksesoris,
          'air_baku' as kategori,
          COALESCE(jns_smbr, 'Air Baku') as tipe,
          COALESCE(kondisi, 'Baik') as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM air_baku WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('dop')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'DOP-' || fid as kode_aksesoris,
          'End Cap (Dop)' as nama_aksesoris,
          'dop' as kategori,
          COALESCE(jenis, 'Penutup') as tipe,
          'Baik' as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM dop WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('Manometer')) {
      accessoryQueries.push(`
        SELECT 
          fid as id, 
          'MANO-' || fid as kode_aksesoris,
          'Manometer' as nama_aksesoris,
          'manometer' as kategori,
          COALESCE(fungsi, 'Tekanan') as tipe,
          COALESCE("Kondisi", 'Baik') as kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          NULL::jsonb as info,
          NULL::timestamptz AS updated_at,
          NULL::text AS updated_at_version,
          NULL::text AS _tabel
        FROM "Manometer" WHERE geom IS NOT NULL
      `);
    }

    if (availableTables.has('gis_aksesoris')) {
      accessoryQueries.push(`
        SELECT 
          id, 
          kode_aksesoris,
          nama_aksesoris,
          kategori,
          tipe,
          kondisi,
          NULL::numeric as diameter_mm,
          ST_AsGeoJSON(geom)::json as geometry,
          to_jsonb(g)->'atribut' as info,
          g.updated_at,
          to_char(g.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_version,
          'gis_aksesoris'::text AS _tabel
        FROM gis_aksesoris g WHERE geom IS NOT NULL
      `);
    }

    if (accessoryQueries.length > 0) {
      const accessoryRows = await sql.query(accessoryQueries.join(' UNION ALL '));
      for (const a of accessoryRows || []) {
        allFeatures.push({
          type: 'Feature',
          geometry: a.geometry,
          properties: {
            id: a.id,
            kode_aksesoris: a.kode_aksesoris,
            nama_aksesoris: a.nama_aksesoris,
            kategori: a.kategori,
            tipe: a.tipe,
            kondisi: a.kondisi,
            diameter_mm: a.diameter_mm ?? (a.info ? diameterMm(a.info) : null),
            ...atributValve(a.info),
            ...dataAset(a.info),
            layer_source: a.kategori ? `${a.kategori}.geojson` : 'valve.geojson',
            ...(a._tabel ? { _tabel: a._tabel, diubah_pada: a.updated_at_version || (a.updated_at ? new Date(a.updated_at).toISOString() : null) } : {}),
          },
        });
      }
    }

    // Daftar ringkas nama reservoir untuk pilihan di Master Distribusi.
    if (String(req.query?.hanya ?? '') === 'reservoir') {
      const nama = new Set<string>();
      for (const f of allFeatures) {
        const p = f?.properties ?? {};
        if (f?.geometry?.type !== 'Point') continue;
        const teks = [p.kategori, p.tipe, p.nama, p.nama_aksesoris, p.layer_source].map((v) => String(v ?? '')).join(' ').toLowerCase();
        if (!/reservoir|bak penampung|tandon/.test(teks)) continue;
        const n = String(p.nama_aksesoris ?? p.nama ?? '').trim();
        if (n) nama.add(n);
      }
      return res.status(200).json({ reservoir: Array.from(nama).sort((a, b) => a.localeCompare(b, 'id')) });
    }

    // Daftar ringkas kode valve untuk pilihan di Master Distribusi.
    if (String(req.query?.hanya ?? '') === 'valve') {
      const valve = new Map<string, { kode: string; nama: string; putaranPenuh: number | null }>();
      for (const f of allFeatures) {
        const p = f?.properties ?? {};
        if (f?.geometry?.type !== 'Point') continue;
        const jenis = String(p.kategori ?? '').toLowerCase();
        if (jenis && jenis !== 'valve') continue;
        const kode = String(p.kode_aksesoris ?? '').trim();
        if (!kode || valve.has(kode.toLowerCase())) continue;
        const penuh = Number(String(p.putaran_penuh ?? '').replace(',', '.'));
        valve.set(kode.toLowerCase(), { kode, nama: String(p.nama_aksesoris ?? '').trim(), putaranPenuh: Number.isFinite(penuh) && penuh > 0 ? penuh : null });
      }
      return res.status(200).json({ valve: Array.from(valve.values()).sort((a, b) => a.kode.localeCompare(b.kode, 'id')) });
    }

    return res.status(200).json({
      type: 'FeatureCollection',
      name: 'Jaringan_Pipa_dan_Aksesoris_PostGIS',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
      features: allFeatures,
      signature,
      stats: {
        totalFeatures: allFeatures.length,
        tablesDetected: Array.from(availableTables),
      },
    });
  } catch (err: any) {
    console.error('Error fetching QGIS data from database server:', err.message);
    return res.status(200).json({
      type: 'FeatureCollection',
      name: 'Jaringan_Pipa_Error',
      features: [],
      error: publicDbError(err),
    });
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(200).json({
      type: 'FeatureCollection',
      name: 'Jaringan_Pipa_Fallback',
      features: [],
      error: 'DATABASE_URL belum dikonfigurasi di Environment Variables.',
    });
  }
  const sql = createSql(databaseUrl);
  const sessionUser = await requireUser(req, res, sql, req.method === 'POST' ? { module: 'master' } : {});
  if (!sessionUser) return;
  return handleGisPipa(req, res, sql, sessionUser);
}
