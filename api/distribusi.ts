import { rentangBak } from './_lib/periodeBak.js';
import { bolehBak, bolehSumber, getSql, readBody, getQuery, requireUser, serverError, type Sql, type SessionUser } from './_lib/auth.js';

/**
 * Distribusi: bak, valve, zona (kode wilayah) dan input petugas.
 * GET  /api/distribusi?hari=30           -> master + input terakhir (login dengan modul distribusi/peta/master)
 * POST /api/distribusi?action=pembacaan  -> catat tinggi bak dan tekanan outlet (modul distribusi)
 * POST /api/distribusi?action=valve      -> catat putaran valve (modul distribusi)
 * POST /api/distribusi?action=sumber     -> catat debit sumber (hak isi sumber)
 * POST /api/distribusi?action=master     -> simpan pengaturan bak, valve, zona (modul master)
 * POST /api/distribusi?action=edit-pembacaan | edit-valve -> koreksi input (modul distribusi)
 * POST /api/distribusi?action=hapus-demo -> hapus input contoh (modul master)
 */

let tablesReady = false;

export async function ensureTables(sql: Sql) {
  if (tablesReady) return;
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_bak (
    id SERIAL PRIMARY KEY,
    nama VARCHAR(120) NOT NULL,
    tinggi_m NUMERIC(8,4) NOT NULL,
    luas_dasar_m2 NUMERIC(10,2) NOT NULL,
    batas_bawah_m NUMERIC(8,4) NOT NULL,
    batas_atas_m NUMERIC(8,4) NOT NULL,
    satuan_tekanan VARCHAR(4) NOT NULL DEFAULT 'bar',
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE
  )`);
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_valve (
    id SERIAL PRIMARY KEY,
    bak_id INT NOT NULL REFERENCES dist_bak(id) ON DELETE CASCADE,
    nama VARCHAR(120) NOT NULL,
    putaran_penuh NUMERIC(5,1) NOT NULL,
    ambang_waspada_pct INT NOT NULL DEFAULT 50,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE
  )`);
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_zona (
    kode_wilayah VARCHAR(20) PRIMARY KEY,
    valve_id INT NOT NULL REFERENCES dist_valve(id) ON DELETE CASCADE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE
  )`);
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_pembacaan (
    id BIGSERIAL PRIMARY KEY,
    bak_id INT NOT NULL REFERENCES dist_bak(id) ON DELETE CASCADE,
    waktu TIMESTAMPTZ NOT NULL,
    tinggi_m NUMERIC(8,4) NOT NULL,
    tekanan_bar NUMERIC(6,3),
    catatan VARCHAR(300),
    petugas_id INT,
    petugas_nama VARCHAR(120) NOT NULL,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  // Satuan penyimpanan tetap meter. Pertahankan hingga dua desimal cm di basis data lama.
  await sql.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'dist_bak' AND column_name = 'tinggi_m' AND numeric_scale < 4) THEN
        ALTER TABLE dist_bak ALTER COLUMN tinggi_m TYPE NUMERIC(8,4),
          ALTER COLUMN batas_bawah_m TYPE NUMERIC(8,4), ALTER COLUMN batas_atas_m TYPE NUMERIC(8,4);
      END IF;
      IF EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'dist_pembacaan' AND column_name = 'tinggi_m' AND numeric_scale < 4) THEN
        ALTER TABLE dist_pembacaan ALTER COLUMN tinggi_m TYPE NUMERIC(8,4);
      END IF;
    END $$`);
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_valve_input (
    id BIGSERIAL PRIMARY KEY,
    valve_id INT NOT NULL REFERENCES dist_valve(id) ON DELETE CASCADE,
    waktu TIMESTAMPTZ NOT NULL,
    putaran NUMERIC(5,1) NOT NULL,
    catatan VARCHAR(300),
    petugas_id INT,
    petugas_nama VARCHAR(120) NOT NULL,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  for (const t of ['dist_pembacaan', 'dist_valve_input']) {
    await sql.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS diedit_pada TIMESTAMPTZ`);
    await sql.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS diedit_oleh VARCHAR(120)`);
    await sql.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS sebelum JSONB`);
  }
  // Jejak lengkap setiap koreksi; baris di sini tidak pernah diubah atau dihapus oleh aplikasi.
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_edit_log (
    id BIGSERIAL PRIMARY KEY,
    jenis VARCHAR(12) NOT NULL,
    ref_id BIGINT NOT NULL,
    sebelum JSONB NOT NULL,
    sesudah JSONB NOT NULL,
    editor_id INT,
    editor_nama VARCHAR(120) NOT NULL,
    waktu TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await sql.query(`ALTER TABLE dist_valve ADD COLUMN IF NOT EXISTS aktif BOOLEAN NOT NULL DEFAULT TRUE`);
  await sql.query(`ALTER TABLE dist_bak ADD COLUMN IF NOT EXISTS target_tahan_jam NUMERIC(5,1) NOT NULL DEFAULT 24`);
  await sql.query(`ALTER TABLE dist_bak ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`);
  await sql.query(`ALTER TABLE dist_bak ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`);
  await sql.query(`CREATE INDEX IF NOT EXISTS idx_dist_pembacaan_waktu ON dist_pembacaan (bak_id, waktu DESC)`);
  await sql.query(`CREATE INDEX IF NOT EXISTS idx_dist_valve_input_waktu ON dist_valve_input (valve_id, waktu DESC)`);
  const sumberBaru = ((await sql.query("SELECT to_regclass('dist_sumber') AS t")) as any)[0].t === null;
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_sumber (
    id SERIAL PRIMARY KEY,
    nama VARCHAR(120) NOT NULL,
    jenis VARCHAR(20) NOT NULL DEFAULT 'mata_air',
    kapasitas_lps NUMERIC(8,2) NOT NULL,
    ambang_waspada_pct INT NOT NULL DEFAULT 70,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE
  )`);
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_sumber_bak (
    sumber_id INT NOT NULL REFERENCES dist_sumber(id) ON DELETE CASCADE,
    bak_id INT NOT NULL REFERENCES dist_bak(id) ON DELETE CASCADE,
    PRIMARY KEY (sumber_id, bak_id)
  )`);
  await sql.query(`CREATE TABLE IF NOT EXISTS dist_sumber_input (
    id BIGSERIAL PRIMARY KEY,
    sumber_id INT NOT NULL REFERENCES dist_sumber(id) ON DELETE CASCADE,
    waktu TIMESTAMPTZ NOT NULL,
    debit_lps NUMERIC(8,2) NOT NULL,
    catatan VARCHAR(300),
    petugas_id INT,
    petugas_nama VARCHAR(120) NOT NULL,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    diedit_pada TIMESTAMPTZ,
    diedit_oleh VARCHAR(120),
    sebelum JSONB
  )`);
  await sql.query(`CREATE INDEX IF NOT EXISTS idx_dist_sumber_input_waktu ON dist_sumber_input (sumber_id, waktu DESC)`);
  // Nama SPAM (sistem penyediaan air minum) tempat bak berada; dipakai untuk mengelompokkan lokasi.
  const spamBaru =
    ((await sql.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'dist_bak' AND column_name = 'spam'")) as any).length === 0;
  await sql.query(`ALTER TABLE dist_bak ADD COLUMN IF NOT EXISTS spam VARCHAR(120)`);
  // Nama titik reservoir di peta jaringan yang mewakili bak ini. Nama, bukan id, karena unggah ulang GeoJSON mengganti id.
  await sql.query(`ALTER TABLE dist_bak ADD COLUMN IF NOT EXISTS reservoir_peta VARCHAR(160)`);
  // Kode valve di peta jaringan yang sama dengan valve ini; kosong bila belum dikaitkan.
  await sql.query(`ALTER TABLE dist_valve ADD COLUMN IF NOT EXISTS kode_peta VARCHAR(60)`);
  await seedDemo(sql);
  if (sumberBaru) await seedSumberDemo(sql);
  if (spamBaru) await sql.query("UPDATE dist_bak SET spam = 'SPAM Gerunung' WHERE is_demo AND spam IS NULL");
  tablesReady = true;
}

/** Data contoh Bak Gerunung. Semua baris ditandai is_demo sampai diganti lewat Master & database. */
async function seedDemo(sql: Sql) {
  const existing: any = await sql.query('SELECT 1 FROM dist_bak LIMIT 1');
  if (existing.length > 0) return;

  const bak: any = await sql.query(
    `INSERT INTO dist_bak (nama, tinggi_m, luas_dasar_m2, batas_bawah_m, batas_atas_m, latitude, longitude, is_demo)
     VALUES ('Bak Gerunung', 6, 200, 1.2, 5.4, -8.7073, 116.281, TRUE) RETURNING id`,
  );
  const bakId = bak[0].id;

  const valveIds: number[] = [];
  for (const [nama, putaran] of [['Valve Outlet A', 12], ['Valve Outlet B', 16], ['Valve Outlet C', 10]] as const) {
    const v: any = await sql.query(
      `INSERT INTO dist_valve (bak_id, nama, putaran_penuh, is_demo) VALUES ($1, $2, $3, TRUE) RETURNING id`,
      [bakId, nama, putaran],
    );
    valveIds.push(v[0].id);
  }

  // Zona contoh: wilayah Kecamatan Praya (kode 01xx) dengan pelanggan terbanyak, dibagi rata ke tiga valve.
  let wilayah: any[] = [];
  try {
    wilayah = (await sql.query(
      `SELECT kode_wilayah FROM gis_pelanggan WHERE kode_wilayah LIKE '01%'
       GROUP BY kode_wilayah ORDER BY COUNT(*) DESC LIMIT 9`,
    )) as any[];
  } catch {
    wilayah = [];
  }
  for (let i = 0; i < wilayah.length; i++) {
    await sql.query(
      `INSERT INTO dist_zona (kode_wilayah, valve_id, is_demo) VALUES ($1, $2, TRUE) ON CONFLICT DO NOTHING`,
      [wilayah[i].kode_wilayah, valveIds[i % valveIds.length]],
    );
  }

  const readings: [number, number, number][] = [
    [-31, 3.4, 0.53], [-25, 3.0, 0.49], [-19, 2.5, 0.44], [-13, 2.1, 0.4], [-7, 2.0, 0.39], [-1, 2.5, 0.44],
  ];
  for (const [jam, tinggi, tekanan] of readings) {
    await sql.query(
      `INSERT INTO dist_pembacaan (bak_id, waktu, tinggi_m, tekanan_bar, petugas_nama, is_demo)
       VALUES ($1, now() + ($2 || ' hours')::interval, $3, $4, 'Data contoh', TRUE)`,
      [bakId, String(jam), tinggi, tekanan],
    );
  }
  const putaran = [9, 5, 0];
  for (let i = 0; i < valveIds.length; i++) {
    await sql.query(
      `INSERT INTO dist_valve_input (valve_id, waktu, putaran, petugas_nama, is_demo)
       VALUES ($1, now() - interval '1 hour', $2, 'Data contoh', TRUE)`,
      [valveIds[i], putaran[i]],
    );
  }
}

/** Sumber contoh yang mengisi bak pertama. Hanya dibuat sekali, saat tabel sumber baru dibuat. */
async function seedSumberDemo(sql: Sql) {
  const bak: any = await sql.query('SELECT id, latitude, longitude FROM dist_bak ORDER BY id LIMIT 1');
  if (bak.length === 0) return;
  const lat = bak[0].latitude === null ? null : Number(bak[0].latitude) + 0.006;
  const lng = bak[0].longitude === null ? null : Number(bak[0].longitude) + 0.007;
  const s: any = await sql.query(
    `INSERT INTO dist_sumber (nama, jenis, kapasitas_lps, latitude, longitude, is_demo)
     VALUES ('Sumber Gerunung', 'mata_air', 20, $1, $2, TRUE) RETURNING id`,
    [lat, lng],
  );
  await sql.query('INSERT INTO dist_sumber_bak (sumber_id, bak_id) VALUES ($1, $2)', [s[0].id, bak[0].id]);
  for (const [jam, debit] of [[-25, 18.5], [-13, 18], [-1, 17.5]] as const) {
    await sql.query(
      `INSERT INTO dist_sumber_input (sumber_id, waktu, debit_lps, petugas_nama, is_demo)
       VALUES ($1, now() + ($2 || ' hours')::interval, $3, 'Data contoh', TRUE)`,
      [s[0].id, String(jam), debit],
    );
  }
}

const presisiTinggi = (m: number) => Number.isFinite(m) && Math.round(m * 10000) / 10000 === m;
const batasCm = (m: number) => String(Math.round(m * 10000) / 100).replace('.', ',');
const num = (v: unknown) => (v === null || v === undefined || v === '' ? NaN : Number(v));
const bad = (res: any, error: string) => res.status(400).json({ ok: false, error });

function parseWaktu(v: unknown): Date | null {
  const d = v ? new Date(String(v)) : new Date();
  if (Number.isNaN(d.getTime())) return null;
  if (d.getTime() > Date.now() + 60_000) return null;
  return d;
}

const cleanNote = (v: unknown) => {
  const s = String(v ?? '').trim().slice(0, 300);
  return s || null;
};

const BATAS_EDIT_MS = 24 * 60 * 60 * 1000;

// Petugas hanya boleh mengoreksi input miliknya sendiri dalam 24 jam; admin kapan saja. Data contoh tidak bisa diedit.
function bolehEdit(user: SessionUser, r: any): boolean {
  if (r.is_demo) return false;
  if (user.isAdmin) return true;
  return r.petugas_id === user.id && Date.now() - new Date(r.created_at).getTime() <= BATAS_EDIT_MS;
}

type Jenis = 'pembacaan' | 'valve' | 'sumber';
type Kueri = ReturnType<Sql['query']>;
const HAK_ISI = { pembacaan: 'in_bak', valve: 'in_valve', sumber: 'in_sumber' } as const;
const bolehIsi = (user: SessionUser, jenis: Jenis) => user.modules.includes('distribusi') && user.modules.includes(HAK_ISI[jenis]);
const tolakLokasi = (res: any, apa: string) =>
  res.status(403).json({ ok: false, error: `Akun Anda tidak ditugaskan mengisi ${apa} ini.` });
const JENIS_SUMBER = ['mata_air', 'sumur', 'intake', 'ipa', 'lain'];

const TABEL_VERSI = ['dist_bak', 'dist_pembacaan', 'dist_sumber', 'dist_sumber_bak', 'dist_sumber_input', 'dist_valve', 'dist_valve_input', 'dist_zona'];

const MASTER = ['dist_bak', 'dist_sumber', 'dist_sumber_bak', 'dist_valve', 'dist_zona'];
const tandaBaris = 'COALESCE(sum(hashtext(x::text)::bigint), 0)::text';
const versiMaster = (versi: string) => MASTER.map((t) => versi.split('|')[TABEL_VERSI.indexOf(t)]).join('|');

// Kunci diambil sebelum membandingkan versi. Perubahan catatan harian tidak membatalkan edit master.
function verifikasiMaster(sql: Sql, versi: string): Kueri[] {
  const bagian = MASTER.map((t) => `(SELECT count(*)::text || ':' || ${tandaBaris} FROM ${t} x)`);
  return [
    sql.query("SELECT set_config('webgis.versi_master', $1, true)", [versi]),
    sql.query(`DO $$ BEGIN
      IF current_setting('webgis.versi_master') IS DISTINCT FROM array_to_string(ARRAY[${bagian.join(',')}], '|') THEN
        RAISE EXCEPTION 'MASTER_DISTRIBUSI_BERUBAH' USING ERRCODE = 'P1001';
      END IF;
    END $$`),
  ];
}

/** Kedua adaptor SQL menggunakan hasil berbentuk baris untuk kueri SELECT ini. */
async function barisSql(sql: Sql, teks: string, nilai: unknown[] = []): Promise<Record<string, any>[]> {
  const hasil = await sql.query(teks, nilai);
  if (!Array.isArray(hasil)) throw new TypeError('Hasil kueri harus berupa daftar baris.');
  return hasil;
}

/** Tanda perubahan seluruh data distribusi, dihitung di database agar pemeriksaan berkala tidak menarik riwayat. */
export async function bacaVersi(sql: Sql): Promise<string> {
  const [rows, gisTables]: any[] = await Promise.all([
    sql.query(
      TABEL_VERSI.map((t) => `SELECT '${t}' AS t, count(*)::text AS n, ${tandaBaris} AS h FROM ${t} x`).join(' UNION ALL '),
    ),
    sql.query(`SELECT to_regclass('public.gis_area') IS NOT NULL AS has_area`),
  ]);
  const perTabel = new Map<string, string>(rows.map((r: any) => [String(r.t), `${r.n}:${r.h}`]));
  const versiArea: any[] = gisTables[0]?.has_area
    ? await barisSql(sql, `SELECT count(*)::text AS n, COALESCE(sum(hashtext(row(id, valve_id, updated_at)::text)::bigint), 0)::text AS h FROM gis_area`)
    : [];
  const versiUtama = TABEL_VERSI.map((t) => perTabel.get(t) ?? '').join('|');
  return versiArea.length ? `${versiUtama}|${versiArea[0].n}:${versiArea[0].h}` : versiUtama;
}

const mapBak = (b: any) => ({
  id: b.id,
  nama: b.nama,
  spam: b.spam ?? null,
  reservoirPeta: b.reservoir_peta ?? null,
  tinggi: Number(b.tinggi_m),
  luasDasar: Number(b.luas_dasar_m2),
  batasBawah: Number(b.batas_bawah_m),
  batasAtas: Number(b.batas_atas_m),
  satuanTekanan: b.satuan_tekanan === 'kg' ? 'kg' : 'bar',
  targetTahan: Number(b.target_tahan_jam),
  lat: b.latitude === null ? null : Number(b.latitude),
  lng: b.longitude === null ? null : Number(b.longitude),
  isDemo: b.is_demo,
});

const mapReading = (user: SessionUser) => (r: any) => ({
  id: Number(r.id),
  bakId: r.bak_id,
  waktu: new Date(r.waktu).toISOString(),
  tinggi: Number(r.tinggi_m),
  tekanan: r.tekanan_bar === null ? null : Number(r.tekanan_bar),
  catatan: r.catatan,
  petugas: r.petugas_nama,
  isDemo: r.is_demo,
  bisaEdit: bolehIsi(user, 'pembacaan') && bolehBak(user, r.bak_id) && bolehEdit(user, r),
  edit: r.diedit_pada ? { pada: new Date(r.diedit_pada).toISOString(), oleh: r.diedit_oleh, sebelum: r.sebelum } : null,
});

// Satu input milik petugas per bak, berdasarkan saat disimpan meski waktu baca dimundurkan.
async function formBak(sql: Sql, user: SessionUser) {
  const [bak, catatan]: any[] = await Promise.all([
    sql.query('SELECT * FROM dist_bak ORDER BY spam, nama, id'),
    sql.query(
      `SELECT DISTINCT ON (bak_id) * FROM dist_pembacaan
       WHERE petugas_id = $1 AND NOT is_demo AND created_at >= $2::timestamptz
       ORDER BY bak_id, created_at DESC, id DESC`,
      [user.id, new Date(Date.now() - BATAS_EDIT_MS).toISOString()],
    ),
  ]);
  return {
    bak: bak.filter((b: any) => bolehBak(user, b.id)).map(mapBak),
    terakhir: catatan.map(mapReading(user)).filter((p: any) => p.bisaEdit),
  };
}

async function readProduksi(sql: Sql, user: SessionUser, hari: number) {
  const sejak = new Date(Date.now() - hari * 86400000).toISOString();
  const [sumber, sumberBak, sumberInputs, lastSumber, sumberSebelum, bak]: any[] = await Promise.all([
    sql.query('SELECT * FROM dist_sumber ORDER BY id'),
    sql.query('SELECT sumber_id, bak_id FROM dist_sumber_bak'),
    sql.query(
      `SELECT id, sumber_id, waktu, debit_lps, catatan, petugas_nama, is_demo, petugas_id, created_at, diedit_pada, diedit_oleh, sebelum
       FROM dist_sumber_input WHERE waktu > $1::timestamptz ORDER BY waktu ASC, id ASC`,
      [sejak],
    ),
    sql.query(
      `SELECT DISTINCT ON (sumber_id) id, sumber_id, waktu, debit_lps, catatan, petugas_nama, is_demo, petugas_id, created_at, diedit_pada, diedit_oleh, sebelum
       FROM dist_sumber_input ORDER BY sumber_id, waktu DESC, id DESC`,
    ),
    // Satu nilai awal per sumber untuk integrasi volume, terpisah dari riwayat pada layar.
    sql.query(
      `SELECT DISTINCT ON (sumber_id) * FROM dist_sumber_input WHERE waktu <= $1::timestamptz
       ORDER BY sumber_id, waktu DESC, id DESC`,
      [sejak],
    ),
    sql.query('SELECT * FROM dist_bak ORDER BY id'),
  ]);
  const mapSumber = (s: any) => ({
    id: s.id,
    nama: s.nama,
    jenis: s.jenis,
    kapasitas: Number(s.kapasitas_lps),
    ambangWaspada: s.ambang_waspada_pct,
    lat: s.latitude === null ? null : Number(s.latitude),
    lng: s.longitude === null ? null : Number(s.longitude),
    bakIds: sumberBak.filter((x: any) => x.sumber_id === s.id).map((x: any) => x.bak_id),
    isDemo: s.is_demo,
  });
  const mapSumberInput = (r: any) => ({
    id: Number(r.id),
    sumberId: r.sumber_id,
    waktu: new Date(r.waktu).toISOString(),
    debit: Number(r.debit_lps),
    catatan: r.catatan,
    petugas: r.petugas_nama,
    isDemo: r.is_demo,
    bisaEdit: bolehIsi(user, 'sumber') && bolehSumber(user, r.sumber_id) && bolehEdit(user, r),
    edit: r.diedit_pada ? { pada: new Date(r.diedit_pada).toISOString(), oleh: r.diedit_oleh, sebelum: r.sebelum } : null,
  });
  return {
    sumber: sumber.filter((s: any) => s.aktif).map(mapSumber),
    sumberArsip: sumber.filter((s: any) => !s.aktif).map(mapSumber),
    sumberInputs: sumberInputs.map(mapSumberInput),
    sumberSebelum: sumberSebelum.map(mapSumberInput),
    sumberTerakhir: lastSumber.map(mapSumberInput),
    bak: bak.map(mapBak),
  };
}

export async function readState(sql: Sql, user: SessionUser, hari: number, cakupan = false) {
  const [produksi, gisTables] = await Promise.all([
    readProduksi(sql, user, hari),
    sql.query(`SELECT
      to_regclass('public.gis_area') IS NOT NULL AS has_area,
      to_regclass('public.gis_pelanggan') IS NOT NULL AS has_customers`),
  ]);
  const tables = Array.isArray(gisTables) ? gisTables[0] : null;
  if (!tables || Array.isArray(tables)) throw new Error('Status tabel GIS tidak tersedia.');
  const hasArea = Boolean(tables.has_area);
  const hasCustomers = Boolean(tables.has_customers);
  const [valves, zona, pembacaan, valveInputs, areaValveRows, pelangganAreaValveRows]: any[] = await Promise.all([
    sql.query('SELECT * FROM dist_valve ORDER BY id'),
    sql.query('SELECT kode_wilayah, valve_id, is_demo FROM dist_zona ORDER BY kode_wilayah'),
    sql.query(
      `SELECT id, bak_id, waktu, tinggi_m, tekanan_bar, catatan, petugas_nama, is_demo, petugas_id, created_at, diedit_pada, diedit_oleh, sebelum
       FROM dist_pembacaan WHERE waktu > now() - ($1 || ' days')::interval ORDER BY waktu ASC, id ASC`,
      [String(hari)],
    ),
    sql.query(
      `SELECT id, valve_id, waktu, putaran, catatan, petugas_nama, is_demo, petugas_id, created_at, diedit_pada, diedit_oleh, sebelum
       FROM dist_valve_input WHERE waktu > now() - ($1 || ' days')::interval ORDER BY waktu ASC, id ASC`,
      [String(hari)],
    ),
    !hasArea ? Promise.resolve([]) : hasCustomers
      ? sql.query(`
        SELECT a.id AS area_id, a.valve_id, a.nama, a.jenis, COUNT(p.id)::int AS pelanggan
        FROM gis_area a
        LEFT JOIN gis_pelanggan p ON ST_Covers(a.geom, p.geom)
        WHERE a.valve_id IS NOT NULL
        GROUP BY a.id
        ORDER BY a.valve_id, a.nama
      `)
      : sql.query(`
        SELECT a.id AS area_id, a.valve_id, a.nama, a.jenis, 0::int AS pelanggan
        FROM gis_area a
        WHERE a.valve_id IS NOT NULL
        ORDER BY a.valve_id, a.nama
      `),
    hasArea && hasCustomers ? sql.query(`
      SELECT a.valve_id, p.kode_wilayah, COUNT(DISTINCT p.id)::int AS jumlah
        ${cakupan ? ', array_agg(DISTINCT p.kode_pelanggan) AS kode' : ''}
      FROM gis_area a
      JOIN gis_pelanggan p ON ST_Covers(a.geom, p.geom)
      WHERE a.valve_id IS NOT NULL
      GROUP BY a.valve_id, p.kode_wilayah
    `) : Promise.resolve([]),
  ]);
  // Kondisi valve terakhir tetap dikirim walau di luar rentang, supaya diagnosis tidak kosong.
  const lastValve: any = await sql.query(
    `SELECT DISTINCT ON (valve_id) id, valve_id, waktu, putaran, catatan, petugas_nama, is_demo, petugas_id, created_at, diedit_pada, diedit_oleh, sebelum
     FROM dist_valve_input ORDER BY valve_id, waktu DESC, id DESC`,
  );
  const lastBak: any = await sql.query(
    `SELECT DISTINCT ON (bak_id) id, bak_id, waktu, tinggi_m, tekanan_bar, catatan, petugas_nama, is_demo, petugas_id, created_at, diedit_pada, diedit_oleh, sebelum
     FROM dist_pembacaan ORDER BY bak_id, waktu DESC, id DESC`,
  );
  const bakValve = new Map<number, number>(valves.map((v: any) => [v.id, v.bak_id]));
  const mapValveInput = (r: any) => ({
    id: Number(r.id),
    valveId: r.valve_id,
    waktu: new Date(r.waktu).toISOString(),
    putaran: Number(r.putaran),
    catatan: r.catatan,
    petugas: r.petugas_nama,
    isDemo: r.is_demo,
    bisaEdit: bolehIsi(user, 'valve') && bolehBak(user, bakValve.get(r.valve_id) ?? 0) && bolehEdit(user, r),
    edit: r.diedit_pada ? { pada: new Date(r.diedit_pada).toISOString(), oleh: r.diedit_oleh, sebelum: r.sebelum } : null,
  });
  return {
    ...produksi,
    valves: valves.filter((v: any) => v.aktif).map(mapValve),
    valvesArsip: valves.filter((v: any) => !v.aktif).map(mapValve),
    zona: zona.map((z: any) => ({ kodeWilayah: z.kode_wilayah, valveId: z.valve_id, isDemo: z.is_demo })),
    areaValve: areaValveRows.map((a: any) => ({
      areaId: Number(a.area_id),
      valveId: Number(a.valve_id),
      nama: a.nama,
      jenis: a.jenis,
      pelanggan: Number(a.pelanggan),
    })),
    pelangganAreaValve: pelangganAreaValveRows.map((a: any) => ({
      valveId: Number(a.valve_id),
      kodeWilayah: a.kode_wilayah,
      jumlah: Number(a.jumlah),
      ...(cakupan ? { kode: a.kode } : {}),
    })),
    pembacaan: pembacaan.map(mapReading(user)),
    valveInputs: valveInputs.map(mapValveInput),
    pembacaanTerakhir: lastBak.map(mapReading(user)),
    valveTerakhir: lastValve.map(mapValveInput),
  };
}

export async function readPelangganValve(sql: Sql, valveId: number, limit: number, offset: number) {
  const valveRows: any[] = await barisSql(sql, 'SELECT id, nama FROM dist_valve WHERE id = $1 AND aktif = TRUE', [valveId]);
  if (!valveRows.length) return null;
  const gisTables: any[] = await barisSql(sql, `SELECT
    to_regclass('public.gis_area') IS NOT NULL AS has_area,
    to_regclass('public.gis_pelanggan') IS NOT NULL AS has_customers`);
  const tables = Array.isArray(gisTables) ? gisTables[0] : null;
  if (!tables || Array.isArray(tables)) throw new Error('Status tabel GIS tidak tersedia.');
  const hasArea = Boolean(tables.has_area);
  const hasCustomers = Boolean(tables.has_customers);
  const linkedAreas: any[] = hasArea
    ? await barisSql(sql, 'SELECT id FROM gis_area WHERE valve_id = $1 LIMIT 1', [valveId])
    : [];
  const sumber = linkedAreas.length ? 'area' : 'wilayah';
  if (!hasCustomers) {
    return {
      valve: { id: Number(valveRows[0].id), nama: valveRows[0].nama },
      sumber,
      total: 0,
      ringkasan: [],
      rows: [],
    };
  }

  const ringkasan: any[] = sumber === 'area'
    ? await barisSql(sql, `
      SELECT p.kode_wilayah, p.nama_wilayah, COUNT(DISTINCT p.id)::int AS jumlah
      FROM gis_pelanggan p
      JOIN gis_area a ON a.valve_id = $1 AND ST_Covers(a.geom, p.geom)
      GROUP BY p.kode_wilayah, p.nama_wilayah
      ORDER BY p.kode_wilayah
    `, [valveId])
    : await barisSql(sql, `
      SELECT p.kode_wilayah, p.nama_wilayah, COUNT(*)::int AS jumlah
      FROM gis_pelanggan p
      JOIN dist_zona z ON z.valve_id = $1 AND z.kode_wilayah = p.kode_wilayah
      GROUP BY p.kode_wilayah, p.nama_wilayah
      ORDER BY p.kode_wilayah
    `, [valveId]);
  const total = ringkasan.reduce((sum, row) => sum + Number(row.jumlah || 0), 0);
  const rows: any[] = limit === 0 ? [] : sumber === 'area'
    ? await barisSql(sql, `
      SELECT customer.kode_pelanggan, customer.nama_pelanggan, customer.alamat, customer.kode_wilayah, customer.nama_wilayah,
             customer.kode_kecamatan, customer.golongan, customer.status_sambungan, customer.latitude, customer.longitude
      FROM (
        SELECT DISTINCT ON (p.id)
               p.kode_pelanggan, p.nama_pelanggan, p.alamat, p.kode_wilayah, p.nama_wilayah, p.kode_kecamatan,
               p.golongan, p.status_sambungan, ST_Y(p.geom) AS latitude, ST_X(p.geom) AS longitude
        FROM gis_pelanggan p
        JOIN gis_area a ON a.valve_id = $1 AND ST_Covers(a.geom, p.geom)
        ORDER BY p.id, p.kode_pelanggan
      ) customer
      ORDER BY customer.kode_pelanggan
      LIMIT $2 OFFSET $3
    `, [valveId, limit, offset])
    : await barisSql(sql, `
      SELECT p.kode_pelanggan, p.nama_pelanggan, p.alamat, p.kode_wilayah, p.nama_wilayah, p.kode_kecamatan,
             p.golongan, p.status_sambungan, ST_Y(p.geom) AS latitude, ST_X(p.geom) AS longitude
      FROM gis_pelanggan p
      WHERE EXISTS (
        SELECT 1 FROM dist_zona z WHERE z.valve_id = $1 AND z.kode_wilayah = p.kode_wilayah
      )
      ORDER BY p.kode_pelanggan
      LIMIT $2 OFFSET $3
    `, [valveId, limit, offset]);
  return {
    valve: { id: Number(valveRows[0].id), nama: valveRows[0].nama },
    sumber,
    total,
    ringkasan,
    rows,
  };
}

function mapValve(v: any) {
  return {
    id: v.id,
    bakId: v.bak_id,
    nama: v.nama,
    putaranPenuh: Number(v.putaran_penuh),
    kodePeta: v.kode_peta ?? null,
    ambangWaspada: v.ambang_waspada_pct,
    isDemo: v.is_demo,
  };
}

async function addPembacaan(sql: Sql, user: SessionUser, body: any, res: any) {
  const bakRows: any = await sql.query('SELECT id, tinggi_m FROM dist_bak WHERE id = $1', [num(body.bakId) || 0]);
  if (bakRows.length === 0) return bad(res, 'Bak tidak ditemukan.');
  if (!bolehBak(user, bakRows[0].id)) return tolakLokasi(res, 'bak');
  const kapasitas = Number(bakRows[0].tinggi_m);
  const tinggi = num(body.tinggi);
  if (!(tinggi >= 0 && tinggi <= kapasitas && presisiTinggi(tinggi))) return bad(res, `Isi tinggi air antara 0 dan ${batasCm(kapasitas)} cm, maksimal dua angka desimal.`);
  let tekanan: number | null = null;
  if (body.tekanan !== null && body.tekanan !== undefined && body.tekanan !== '') {
    tekanan = num(body.tekanan);
    if (!(tekanan >= 0 && tekanan <= 40)) return bad(res, 'Isi tekanan antara 0 dan 40 bar, atau kosongkan.');
  }
  const waktu = parseWaktu(body.waktu);
  if (!waktu) return bad(res, 'Waktu baca tidak valid atau berada di masa depan.');
  await sql.query(
    `INSERT INTO dist_pembacaan (bak_id, waktu, tinggi_m, tekanan_bar, catatan, petugas_id, petugas_nama)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [bakRows[0].id, waktu.toISOString(), tinggi, tekanan, cleanNote(body.catatan), user.id, user.name],
  );
  return res.status(201).json({ ok: true });
}

async function addSumberInput(sql: Sql, user: SessionUser, body: any, res: any) {
  const rows: any = await sql.query('SELECT id FROM dist_sumber WHERE id = $1 AND aktif', [num(body.sumberId) || 0]);
  if (rows.length === 0) return bad(res, 'Sumber tidak ditemukan.');
  if (!bolehSumber(user, rows[0].id)) return tolakLokasi(res, 'sumber');
  const debit = num(body.debit);
  if (!(debit >= 0 && debit <= 5000)) return bad(res, 'Isi debit antara 0 dan 5.000 L/detik. Isi 0 kalau sumber mati.');
  const waktu = parseWaktu(body.waktu);
  if (!waktu) return bad(res, 'Waktu catat tidak valid atau berada di masa depan.');
  await sql.query(
    `INSERT INTO dist_sumber_input (sumber_id, waktu, debit_lps, catatan, petugas_id, petugas_nama)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [rows[0].id, waktu.toISOString(), debit, cleanNote(body.catatan), user.id, user.name],
  );
  return res.status(201).json({ ok: true });
}

async function addValveInput(sql: Sql, user: SessionUser, body: any, res: any) {
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) return bad(res, 'Tidak ada putaran valve yang diisi.');
  const waktu = parseWaktu(body.waktu);
  if (!waktu) return bad(res, 'Waktu input tidak valid atau berada di masa depan.');
  const valves: any = await sql.query('SELECT id, bak_id, nama, putaran_penuh FROM dist_valve WHERE aktif');
  const byId = new Map<number, any>(valves.map((v: any) => [v.id, v]));
  const rows: [number, number][] = [];
  for (const it of items) {
    const valve = byId.get(num(it.valveId));
    if (!valve) return bad(res, 'Valve tidak ditemukan.');
    if (!bolehBak(user, valve.bak_id)) return tolakLokasi(res, 'valve di bak');
    const putaran = num(it.putaran);
    const penuh = Number(valve.putaran_penuh);
    if (!(putaran >= 0 && putaran <= penuh)) {
      return bad(res, `Putaran ${valve.nama} harus antara 0 dan ${penuh}.`);
    }
    rows.push([valve.id, putaran]);
  }
  const catatan = cleanNote(body.catatan);
  // Satu transaksi: semua putaran tersimpan, atau tidak sama sekali.
  await sql.query(
    `INSERT INTO dist_valve_input (valve_id, waktu, putaran, catatan, petugas_id, petugas_nama)
     SELECT v.id, $3, v.putaran, $4, $5, $6 FROM unnest($1::int[], $2::numeric[]) AS v(id, putaran)`,
    [rows.map(([id]) => id), rows.map(([, nilai]) => nilai), waktu.toISOString(), catatan, user.id, user.name],
  );
  return res.status(201).json({ ok: true });
}

async function editInput(sql: Sql, user: SessionUser, jenis: Jenis, body: any, res: any) {
  const tabel = jenis === 'pembacaan' ? 'dist_pembacaan' : jenis === 'valve' ? 'dist_valve_input' : 'dist_sumber_input';
  const rows: any = await sql.query(`SELECT * FROM ${tabel} WHERE id = $1`, [num(body.id) || 0]);
  const r = rows[0];
  if (!r) return bad(res, 'Catatan tidak ditemukan.');
  if (r.is_demo) return bad(res, 'Data contoh tidak bisa diedit.');
  if (jenis === 'sumber' && !bolehSumber(user, r.sumber_id)) return tolakLokasi(res, 'sumber');
  if (jenis === 'pembacaan' && !bolehBak(user, r.bak_id)) return tolakLokasi(res, 'bak');
  if (jenis === 'valve') {
    const v: any = await sql.query('SELECT bak_id FROM dist_valve WHERE id = $1', [r.valve_id]);
    if (!bolehBak(user, v[0]?.bak_id ?? 0)) return tolakLokasi(res, 'valve di bak');
  }
  if (!bolehEdit(user, r)) {
    return res.status(403).json({ ok: false, error: 'Catatan ini hanya bisa diedit oleh petugas yang mengisinya dalam 24 jam, atau oleh admin.' });
  }
  const waktu = parseWaktu(body.waktu);
  if (!waktu) return bad(res, 'Waktu tidak valid atau berada di masa depan.');
  const catatan = cleanNote(body.catatan);
  const waktuLama = new Date(r.waktu).toISOString();

  let sebelum: Record<string, unknown>, sesudah: Record<string, unknown>;
  let ubah: Kueri;
  if (jenis === 'pembacaan') {
    const bak: any = await sql.query('SELECT tinggi_m FROM dist_bak WHERE id = $1', [r.bak_id]);
    const kapasitas = Number(bak[0].tinggi_m);
    const tinggi = num(body.tinggi);
    if (!(tinggi >= 0 && tinggi <= kapasitas && presisiTinggi(tinggi))) return bad(res, `Isi tinggi air antara 0 dan ${batasCm(kapasitas)} cm, maksimal dua angka desimal.`);
    let tekanan: number | null = null;
    if (body.tekanan !== null && body.tekanan !== undefined && body.tekanan !== '') {
      tekanan = num(body.tekanan);
      if (!(tekanan >= 0 && tekanan <= 40)) return bad(res, 'Isi tekanan antara 0 dan 40 bar, atau kosongkan.');
    }
    sebelum = { waktu: waktuLama, tinggi: Number(r.tinggi_m), tekanan: r.tekanan_bar === null ? null : Number(r.tekanan_bar), catatan: r.catatan };
    sesudah = { waktu: waktu.toISOString(), tinggi, tekanan, catatan };
    if (JSON.stringify(sebelum) === JSON.stringify(sesudah)) return res.status(200).json({ ok: true });
    ubah = sql.query(
      `UPDATE dist_pembacaan SET waktu = $2, tinggi_m = $3, tekanan_bar = $4, catatan = $5,
       diedit_pada = now(), diedit_oleh = $6, sebelum = $7::jsonb WHERE id = $1`,
      [r.id, waktu.toISOString(), tinggi, tekanan, catatan, user.name, JSON.stringify(sebelum)],
    );
  } else if (jenis === 'sumber') {
    const debit = num(body.debit);
    if (!(debit >= 0 && debit <= 5000)) return bad(res, 'Isi debit antara 0 dan 5.000 L/detik. Isi 0 kalau sumber mati.');
    sebelum = { waktu: waktuLama, debit: Number(r.debit_lps), catatan: r.catatan };
    sesudah = { waktu: waktu.toISOString(), debit, catatan };
    if (JSON.stringify(sebelum) === JSON.stringify(sesudah)) return res.status(200).json({ ok: true });
    ubah = sql.query(
      `UPDATE dist_sumber_input SET waktu = $2, debit_lps = $3, catatan = $4,
       diedit_pada = now(), diedit_oleh = $5, sebelum = $6::jsonb WHERE id = $1`,
      [r.id, waktu.toISOString(), debit, catatan, user.name, JSON.stringify(sebelum)],
    );
  } else {
    const valve: any = await sql.query('SELECT nama, putaran_penuh FROM dist_valve WHERE id = $1', [r.valve_id]);
    const penuh = Number(valve[0].putaran_penuh);
    const putaran = num(body.putaran);
    if (!(putaran >= 0 && putaran <= penuh)) return bad(res, `Putaran ${valve[0].nama} harus antara 0 dan ${penuh}.`);
    sebelum = { waktu: waktuLama, putaran: Number(r.putaran), catatan: r.catatan };
    sesudah = { waktu: waktu.toISOString(), putaran, catatan };
    if (JSON.stringify(sebelum) === JSON.stringify(sesudah)) return res.status(200).json({ ok: true });
    ubah = sql.query(
      `UPDATE dist_valve_input SET waktu = $2, putaran = $3, catatan = $4,
       diedit_pada = now(), diedit_oleh = $5, sebelum = $6::jsonb WHERE id = $1`,
      [r.id, waktu.toISOString(), putaran, catatan, user.name, JSON.stringify(sebelum)],
    );
  }
  // Perubahan dan jejak auditnya tersimpan bersama.
  await sql.transaction([
    ubah,
    sql.query(
      'INSERT INTO dist_edit_log (jenis, ref_id, sebelum, sesudah, editor_id, editor_nama) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6)',
      [jenis, r.id, JSON.stringify(sebelum), JSON.stringify(sesudah), user.id, user.name],
    ),
  ]);
  return res.status(200).json({ ok: true });
}

const kosong = (v: unknown) => v === null || v === undefined || v === '';
const idBaru = async (sql: Sql, tabel: 'dist_bak' | 'dist_sumber' | 'dist_valve'): Promise<number> => {
  const r: any = await sql.query("SELECT nextval(pg_get_serial_sequence($1, 'id'))::int AS id", [tabel]);
  return r[0].id;
};

/**
 * Simpan Master. Semua isian diperiksa dulu, lalu seluruh perubahan dijalankan dalam satu transaksi,
 * sehingga kegagalan di tengah tidak meninggalkan master setengah tersimpan.
 * Baris contoh tetap berlabel DEMO selama isinya tidak diubah.
 */
async function saveMaster(sql: Sql, body: any, res: any) {
  const tulis: Kueri[] = [sql.query('SELECT pg_advisory_xact_lock(7420126)')];
  if (typeof body.versiMaster === 'string') tulis.push(...verifikasiMaster(sql, body.versiMaster));
  const bakLama = ((await sql.query('SELECT id FROM dist_bak ORDER BY id')) as any[]).map((x) => x.id as number);
  let bakBaru: number | null = null;

  const b = body.bak;
  if (b) {
    const nama = String(b.nama ?? '').trim().slice(0, 120);
    const tinggi = num(b.tinggi), luas = num(b.luasDasar), lo = num(b.batasBawah), hi = num(b.batasAtas);
    if (!nama) return bad(res, 'Nama bak wajib diisi.');
    if (!(tinggi > 0 && tinggi <= 100)) return bad(res, 'Isi tinggi bak lebih dari 0 hingga 10.000 cm.');
    if (!(luas > 0 && luas < 1e8 && Math.abs(luas - Number(luas.toFixed(2))) < 1e-10 && luas >= 0.01))
      return bad(res, 'Isi luas dasar 0,01–99.999.999,99 m² dengan maksimal dua angka desimal.');
    if (!(lo >= 0 && lo < hi && hi <= tinggi)) {
      return bad(res, 'Batas bawah harus lebih kecil dari batas atas, dan batas atas tidak melebihi tinggi bak.');
    }
    const lat = num(b.lat), lng = num(b.lng);
    const adaKoordinat = !kosong(b.lat) || !kosong(b.lng);
    if (adaKoordinat && !(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) {
      return bad(res, 'Koordinat bak tidak valid. Isi latitude dan longitude, atau kosongkan keduanya.');
    }
    const target = kosong(b.targetTahan) ? null : num(b.targetTahan);
    if (target !== null && !(target >= 1 && target <= 168)) return bad(res, 'Isi target tahan antara 1 dan 168 jam.');
    // Koreksi dimensi tidak mengubah atau membatasi riwayat pengukuran lama.
    if (![tinggi, lo, hi].every(presisiTinggi)) return bad(res, 'Gunakan paling banyak dua angka desimal dalam cm.');
    const gantiSpam = b.spam !== undefined;
    const spam = String(b.spam ?? '').trim().slice(0, 120) || null;
    const gantiReservoir = b.reservoirPeta !== undefined;
    const reservoirPeta = String(b.reservoirPeta ?? '').trim().slice(0, 160) || null;
    if (gantiReservoir && reservoirPeta) {
      const dipakai: any = await sql.query(
        'SELECT nama FROM dist_bak WHERE id <> $1 AND lower(reservoir_peta) = lower($2) LIMIT 1',
        [num(b.id) || 0, reservoirPeta],
      );
      if (dipakai.length > 0) return bad(res, `Titik reservoir itu sudah dikaitkan ke ${dipakai[0].nama}.`);
    }
    const satuan = b.satuanTekanan === 'kg' ? 'kg' : 'bar';
    if (num(b.id) > 0) {
      const isi = [num(b.id), nama, tinggi, luas, lo, hi, satuan, adaKoordinat ? lat : null, adaKoordinat ? lng : null, target, gantiSpam, spam];
      tulis.push(
        // Label DEMO baru dicabut kalau isi bak benar-benar diubah.
        sql.query(
          `UPDATE dist_bak SET is_demo = FALSE WHERE id = $1 AND is_demo AND NOT (
             nama = $2 AND tinggi_m = $3 AND luas_dasar_m2 = $4 AND batas_bawah_m = $5 AND batas_atas_m = $6
             AND satuan_tekanan = $7 AND latitude IS NOT DISTINCT FROM $8 AND longitude IS NOT DISTINCT FROM $9
             AND ($10::numeric IS NULL OR target_tahan_jam = $10::numeric)
             AND (NOT $11::boolean OR spam IS NOT DISTINCT FROM $12))`,
          isi,
        ),
        sql.query(
          `UPDATE dist_bak SET nama = $2, tinggi_m = $3, luas_dasar_m2 = $4, batas_bawah_m = $5, batas_atas_m = $6,
           satuan_tekanan = $7, latitude = $8, longitude = $9,
           target_tahan_jam = COALESCE($10, target_tahan_jam),
           spam = CASE WHEN $11::boolean THEN $12 ELSE spam END,
           reservoir_peta = CASE WHEN $13::boolean THEN $14 ELSE reservoir_peta END WHERE id = $1`,
          [...isi, gantiReservoir, reservoirPeta],
        ),
      );
    } else {
      if (bakLama.length >= 60) return bad(res, 'Jumlah bak sudah mencapai batas 60.');
      bakBaru = await idBaru(sql, 'dist_bak');
      tulis.push(sql.query(
        `INSERT INTO dist_bak (id, nama, tinggi_m, luas_dasar_m2, batas_bawah_m, batas_atas_m, satuan_tekanan, latitude, longitude, target_tahan_jam, spam, reservoir_peta)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, 24), $11, $12)`,
        [bakBaru, nama, tinggi, luas, lo, hi, satuan, adaKoordinat ? lat : null, adaKoordinat ? lng : null, target, spam, reservoirPeta],
      ));
    }
  }
  const bakSemua = bakBaru === null ? bakLama : [...bakLama, bakBaru];
  const bakSah = new Set<number>(bakSemua);

  if (Array.isArray(body.sumber)) {
    const keep: number[] = [];
    const bersih: any[] = [];
    for (const s of body.sumber) {
      const nama = String(s.nama ?? '').trim().slice(0, 120);
      const kapasitas = num(s.kapasitas);
      const ambang = Math.round(num(s.ambangWaspada));
      if (!nama) return bad(res, 'Nama sumber wajib diisi.');
      if (!(kapasitas > 0 && kapasitas <= 5000)) return bad(res, `Kapasitas ${nama} harus lebih dari 0 dan paling besar 5.000 L/detik.`);
      if (!(ambang >= 1 && ambang <= 100)) return bad(res, `Ambang waspada ${nama} harus antara 1 dan 100 persen.`);
      const lat = num(s.lat), lng = num(s.lng);
      const adaKoordinat = !kosong(s.lat) || !kosong(s.lng);
      if (adaKoordinat && !(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) {
        return bad(res, `Koordinat ${nama} tidak valid. Isi latitude dan longitude, atau kosongkan keduanya.`);
      }
      bersih.push({
        id: num(s.id) > 0 ? num(s.id) : null,
        nama,
        jenis: JENIS_SUMBER.includes(s.jenis) ? s.jenis : 'lain',
        kapasitas,
        ambang,
        lat: adaKoordinat ? lat : null,
        lng: adaKoordinat ? lng : null,
        bakIds: (Array.isArray(s.bakIds) ? s.bakIds : []).map(Number).filter((id: number) => bakSah.has(id)),
      });
    }
    for (const s of bersih) {
      let id: number = s.id;
      if (id) {
        const isi = [id, s.nama, s.jenis, s.kapasitas, s.ambang, s.lat, s.lng];
        tulis.push(
          sql.query(
            `UPDATE dist_sumber SET is_demo = FALSE WHERE id = $1 AND is_demo AND NOT (
               nama = $2 AND jenis = $3 AND kapasitas_lps = $4 AND ambang_waspada_pct = $5
               AND latitude IS NOT DISTINCT FROM $6 AND longitude IS NOT DISTINCT FROM $7)`,
            isi,
          ),
          sql.query(
            `UPDATE dist_sumber SET nama = $2, jenis = $3, kapasitas_lps = $4, ambang_waspada_pct = $5,
             latitude = $6, longitude = $7 WHERE id = $1`,
            isi,
          ),
        );
      } else {
        id = await idBaru(sql, 'dist_sumber');
        tulis.push(sql.query(
          `INSERT INTO dist_sumber (id, nama, jenis, kapasitas_lps, ambang_waspada_pct, latitude, longitude)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, s.nama, s.jenis, s.kapasitas, s.ambang, s.lat, s.lng],
        ));
      }
      keep.push(id);
      tulis.push(sql.query('DELETE FROM dist_sumber_bak WHERE sumber_id = $1 AND NOT (bak_id = ANY($2::int[]))', [id, s.bakIds]));
      for (const bakId of s.bakIds) {
        tulis.push(sql.query(
          `INSERT INTO dist_sumber_bak (sumber_id, bak_id)
           SELECT $1::int, $2::int WHERE EXISTS (SELECT 1 FROM dist_sumber WHERE id = $1::int)
           ON CONFLICT DO NOTHING`,
          [id, bakId],
        ));
      }
    }
    // Sumber yang sudah punya catatan petugas tidak dihapus, hanya dinonaktifkan.
    tulis.push(
      sql.query(
        `UPDATE dist_sumber SET aktif = FALSE WHERE aktif AND NOT (id = ANY($1::int[]))
         AND EXISTS (SELECT 1 FROM dist_sumber_input i WHERE i.sumber_id = dist_sumber.id AND NOT i.is_demo)`,
        [keep],
      ),
      sql.query('DELETE FROM dist_sumber_bak WHERE sumber_id IN (SELECT id FROM dist_sumber WHERE NOT aktif)'),
      sql.query('DELETE FROM dist_sumber WHERE aktif AND NOT (id = ANY($1::int[]))', [keep]),
    );
  }

  let valveSah = new Set<number>(((await sql.query('SELECT id FROM dist_valve WHERE aktif')) as any[]).map((v) => v.id));
  if (Array.isArray(body.valves)) {
    const bakPertama = bakSemua[0];
    const keep: number[] = [];
    const baru: number[] = [];
    const bersih: { id: number | null; nama: string; penuh: number; ambang: number; bakId: number | null; gantiKode: boolean; kode: string | null }[] = [];
    const kodeTerpakai = new Map<string, string>();
    for (const v of body.valves) {
      const nama = String(v.nama ?? '').trim().slice(0, 120);
      const penuh = num(v.putaranPenuh);
      const ambang = Math.round(num(v.ambangWaspada));
      if (!nama) return bad(res, 'Nama valve wajib diisi.');
      if (!(penuh > 0 && penuh <= 500)) return bad(res, `Putaran penuh ${nama} harus lebih dari 0.`);
      if (!(ambang >= 1 && ambang <= 100)) return bad(res, `Ambang waspada ${nama} harus antara 1 dan 100 persen.`);
      const kode = String(v.kodePeta ?? '').trim().slice(0, 60) || null;
      if (kode) {
        const kunci = kode.toLowerCase();
        if (kodeTerpakai.has(kunci)) return bad(res, `Kode valve peta ${kode} dipakai dua kali: ${kodeTerpakai.get(kunci)} dan ${nama}.`);
        kodeTerpakai.set(kunci, nama);
      }
      bersih.push({ id: num(v.id) > 0 ? num(v.id) : null, nama, penuh, ambang, bakId: bakSah.has(num(v.bakId)) ? num(v.bakId) : null, gantiKode: v.kodePeta !== undefined, kode });
    }
    if (bersih.some((v) => v.id === null && v.bakId === null) && bakPertama === undefined) return bad(res, 'Buat bak dulu sebelum menambah valve.');
    for (const v of bersih) {
      if (v.id) {
        const isi = [v.id, v.nama, v.penuh, v.ambang, v.bakId];
        tulis.push(
          sql.query(
            `UPDATE dist_valve SET is_demo = FALSE WHERE id = $1 AND is_demo AND NOT (
               nama = $2 AND putaran_penuh = $3 AND ambang_waspada_pct = $4 AND ($5::int IS NULL OR bak_id = $5::int))`,
            isi,
          ),
          sql.query(
            `UPDATE dist_valve SET nama = $2, putaran_penuh = $3, ambang_waspada_pct = $4, bak_id = COALESCE($5, bak_id),
               kode_peta = CASE WHEN $6::boolean THEN $7 ELSE kode_peta END WHERE id = $1`,
            [...isi, v.gantiKode, v.kode],
          ),
        );
        keep.push(v.id);
      } else {
        const id = await idBaru(sql, 'dist_valve');
        tulis.push(sql.query(
          'INSERT INTO dist_valve (id, bak_id, nama, putaran_penuh, ambang_waspada_pct, kode_peta) VALUES ($1, $2, $3, $4, $5, $6)',
          [id, v.bakId ?? bakPertama, v.nama, v.penuh, v.ambang, v.kode],
        ));
        keep.push(id);
        baru.push(id);
      }
    }
    // Valve yang sudah punya catatan petugas tidak dihapus, hanya dinonaktifkan, supaya riwayatnya tetap ada.
    tulis.push(
      sql.query(
        `UPDATE dist_valve SET aktif = FALSE WHERE aktif AND NOT (id = ANY($1::int[]))
         AND EXISTS (SELECT 1 FROM dist_valve_input i WHERE i.valve_id = dist_valve.id AND NOT i.is_demo)`,
        [keep],
      ),
      sql.query('DELETE FROM dist_zona WHERE valve_id IN (SELECT id FROM dist_valve WHERE NOT aktif)'),
      sql.query('DELETE FROM dist_valve WHERE aktif AND NOT (id = ANY($1::int[]))', [keep]),
    );
    valveSah = new Set<number>([...keep.filter((id) => valveSah.has(id)), ...baru]);
  }

  if (Array.isArray(body.zona)) {
    // Kode wilayah yang terkirim dua kali: yang terakhir yang dipakai.
    const peta = new Map<string, number>();
    for (const z of body.zona) {
      const kode = String(z?.kodeWilayah ?? '').trim().slice(0, 20);
      const valveId = num(z?.valveId);
      if (kode && valveSah.has(valveId)) peta.set(kode, valveId);
    }
    const kode = [...peta.keys()];
    tulis.push(
      sql.query('DELETE FROM dist_zona WHERE NOT (kode_wilayah = ANY($1::text[]))', [kode]),
      sql.query(
        `INSERT INTO dist_zona (kode_wilayah, valve_id)
         SELECT z.kode, z.valve_id FROM unnest($1::text[], $2::int[]) AS z(kode, valve_id)
         WHERE EXISTS (SELECT 1 FROM dist_valve v WHERE v.id = z.valve_id AND v.aktif)
         ON CONFLICT (kode_wilayah) DO UPDATE SET valve_id = EXCLUDED.valve_id,
           is_demo = dist_zona.is_demo AND dist_zona.valve_id = EXCLUDED.valve_id`,
        [kode, [...peta.values()]],
      ),
    );
  }
  try {
    await sql.transaction(tulis);
  } catch (err) {
    if ((err as { code?: string }).code === 'P1001') {
      return res.status(409).json({ ok: false, error: 'Master berubah di sesi lain. Salin isian Anda, lalu muat ulang sebelum menyimpan.' });
    }
    throw err;
  }
  return res.status(200).json({ ok: true });
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const sql = getSql();
  if (!sql) return res.status(500).json({ ok: false, error: 'DATABASE_URL belum dikonfigurasi di server.' });

  try {
    const query = getQuery(req);

    if (req.method === 'GET') {
      const user = await requireUser(req, res, sql);
      if (!user) return;
      if (user.tamu || !user.modules.some((m) => m === 'distribusi' || m === 'peta' || m === 'master')) {
        return res.status(403).json({ ok: false, error: 'Akun Anda tidak memiliki akses ke data distribusi.' });
      }
      await ensureTables(sql);
      if (query.laporan_bak !== undefined) {
        if (!user.modules.includes('distribusi')) return res.status(403).json({ ok: false, error: 'Tidak ada akses laporan bak.' });
        const id = Number(query.laporan_bak);
        const rentang = rentangBak(query.periode);
        if (!Number.isSafeInteger(id) || id < 1 || !rentang) return bad(res, 'Bak atau periode tidak valid.');
        const [bak] = await barisSql(sql, 'SELECT * FROM dist_bak WHERE id = $1', [id]);
        if (!bak) return res.status(404).json({ ok: false, error: 'Bak tidak ditemukan.' });
        // Ambil juga satu pembanding sebelum periode tanpa membatasi jarak antarinput.
        const catatan = await barisSql(sql, `
          (SELECT * FROM dist_pembacaan WHERE bak_id = $1 AND waktu < $2::timestamptz
           ORDER BY waktu DESC, id DESC LIMIT 1)
          UNION ALL
          (SELECT * FROM dist_pembacaan WHERE bak_id = $1 AND waktu BETWEEN $2::timestamptz AND $3::timestamptz)
          ORDER BY waktu, id`, [id, rentang.awal, rentang.akhir]);
        const pembacaan = catatan.map(mapReading(user));
        const pembanding = pembacaan[0]?.waktu < rentang.awal ? pembacaan.shift() : null;
        return res.status(200).json({ ok: true, ...rentang, bak: mapBak(bak), pembacaan, pembanding, pencetak: user.name });
      }
      if (query.form === 'bak') {
        if (!bolehIsi(user, 'pembacaan')) return res.status(403).json({ ok: false, error: 'Tidak ada akses input bak.' });
        return res.status(200).json({ ok: true, ...await formBak(sql, user) });
      }
      if (query.pelanggan_valve !== undefined) {
        const idText = query.pelanggan_valve;
        const valveId = /^-?\d+$/.test(idText) ? Number(idText) : NaN;
        if (!Number.isSafeInteger(valveId) || valveId < 1) {
          return res.status(400).json({ ok: false, error: 'ID valve harus berupa bilangan bulat.' });
        }
        const limit = query.limit === undefined ? 100 : (/^\d+$/.test(query.limit) ? Number(query.limit) : NaN);
        const offset = query.offset === undefined ? 0 : (/^\d+$/.test(query.offset) ? Number(query.offset) : NaN);
        if (!Number.isSafeInteger(limit) || limit < 0 || limit > 5000 || !Number.isSafeInteger(offset) || offset < 0) {
          return res.status(400).json({ ok: false, error: 'Batas halaman atau offset tidak valid.' });
        }

        const pelanggan = await readPelangganValve(sql, valveId, limit, offset);
        if (!pelanggan) return res.status(404).json({ ok: false, error: 'Valve tidak ditemukan.' });
        return res.status(200).json({ ok: true, ...pelanggan });
      }
      // Versi dibaca sebelum isinya: bila ada input masuk di antaranya, pemeriksaan berikutnya memuat ulang.
      const versi = await bacaVersi(sql);
      if (query.versi === '1') return res.status(200).json({ ok: true, versi });
      const hari = Math.min(400, Math.max(1, Math.round(Number(query.hari)) || 30));
      const cakupan = query.cakupan === '1' && (user.modules.includes('peta') || user.modules.includes('distribusi'));
      const data = query.bagian === 'produksi' ? await readProduksi(sql, user, hari) : await readState(sql, user, hari, cakupan);
      return res.status(200).json({ ok: true, ...data, versi, versiMaster: versiMaster(versi) });
    }

    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Metode tidak didukung.' });

    const action = query.action;
    const isMasterAction = action === 'master' || action === 'hapus-demo' || action === 'aktifkan-valve' || action === 'aktifkan-sumber' || action === 'hapus-bak';
    const user = await requireUser(req, res, sql, { module: isMasterAction ? 'master' : 'distribusi' });
    if (!user) return;
    const jenis: Jenis | null =
      action === 'pembacaan' || action === 'edit-pembacaan' ? 'pembacaan'
      : action === 'valve' || action === 'edit-valve' ? 'valve'
      : action === 'sumber' || action === 'edit-sumber' ? 'sumber'
      : null;
    if (jenis && !bolehIsi(user, jenis)) {
      const bagian = jenis === 'pembacaan' ? 'bak' : jenis;
      return res.status(403).json({ ok: false, error: `Akun Anda tidak punya hak mengisi data ${bagian}.` });
    }
    await ensureTables(sql);
    const body = readBody(req);

    if (action === 'pembacaan') return await addPembacaan(sql, user, body, res);
    if (action === 'valve') return await addValveInput(sql, user, body, res);
    if (action === 'sumber') return await addSumberInput(sql, user, body, res);
    if (action === 'edit-sumber') return await editInput(sql, user, 'sumber', body, res);
    if (action === 'edit-pembacaan') return await editInput(sql, user, 'pembacaan', body, res);
    if (action === 'edit-valve') return await editInput(sql, user, 'valve', body, res);
    if (action === 'master') return await saveMaster(sql, body, res);
    if (action === 'aktifkan-valve') {
      const r: any = await sql.query('UPDATE dist_valve SET aktif = TRUE WHERE id = $1 AND NOT aktif RETURNING id', [num(body.id) || 0]);
      if (r.length === 0) return bad(res, 'Valve tidak ditemukan.');
      return res.status(200).json({ ok: true });
    }
    if (action === 'aktifkan-sumber') {
      const r: any = await sql.query('UPDATE dist_sumber SET aktif = TRUE WHERE id = $1 AND NOT aktif RETURNING id', [num(body.id) || 0]);
      if (r.length === 0) return bad(res, 'Sumber tidak ditemukan.');
      return res.status(200).json({ ok: true });
    }
    if (action === 'hapus-bak') {
      const id = num(body.id) || 0;
      const semua: any = await sql.query('SELECT id FROM dist_bak');
      if (!semua.some((x: any) => x.id === id)) return bad(res, 'Bak tidak ditemukan.');
      if (semua.length <= 1) return bad(res, 'Bak terakhir tidak bisa dihapus.');
      const terpakai: any = await sql.query(
        `SELECT (SELECT count(*)::int FROM dist_pembacaan WHERE bak_id = $1 AND NOT is_demo) AS baca,
                (SELECT count(*)::int FROM dist_valve_input i JOIN dist_valve v ON v.id = i.valve_id WHERE v.bak_id = $1 AND NOT i.is_demo) AS putaran`,
        [id],
      );
      if (terpakai[0].baca > 0 || terpakai[0].putaran > 0) {
        return bad(res, 'Bak ini sudah punya catatan petugas, jadi tidak bisa dihapus.');
      }
      await sql.query('DELETE FROM dist_bak WHERE id = $1', [id]);
      return res.status(200).json({ ok: true });
    }
    if (action === 'hapus-demo') {
      await sql.transaction([
        sql.query('DELETE FROM dist_sumber_input WHERE is_demo'),
        sql.query('DELETE FROM dist_pembacaan WHERE is_demo'),
        sql.query('DELETE FROM dist_valve_input WHERE is_demo'),
      ]);
      return res.status(200).json({ ok: true });
    }
    return bad(res, 'Aksi tidak dikenal.');
  } catch (err) {
    return serverError(res, 'distribusi', err);
  }
}
