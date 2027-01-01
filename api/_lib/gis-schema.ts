import type { Sql } from './db.js';

let gisTablesReady = false;

export async function ensureGisTables(sql: Sql) {
  if (gisTablesReady) return;
  await sql.query('CREATE EXTENSION IF NOT EXISTS postgis');
  await sql.query(`
    CREATE TABLE IF NOT EXISTS gis_pipa (
      id SERIAL PRIMARY KEY, kode_pipa VARCHAR(50) UNIQUE NOT NULL,
      nama_jalur VARCHAR(255) NOT NULL, kategori VARCHAR(50) DEFAULT 'Distribusi',
      material VARCHAR(50) DEFAULT 'PVC', diameter_mm INTEGER NOT NULL DEFAULT 100,
      panjang_m NUMERIC(10, 2), tekanan_bar NUMERIC(4, 2) DEFAULT 2.5,
      status VARCHAR(30) DEFAULT 'Aktif', tahun_pasang INTEGER DEFAULT 2021,
      zona_dma VARCHAR(100) DEFAULT 'DMA-01', sumber_air VARCHAR(100) DEFAULT 'WTP',
      atribut JSONB DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now(), geom geometry(LineString, 4326)
    )
  `);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS gis_aksesoris (
      id SERIAL PRIMARY KEY, kode_aksesoris VARCHAR(50) UNIQUE NOT NULL,
      nama_aksesoris VARCHAR(255) NOT NULL, kategori VARCHAR(50) NOT NULL,
      tipe VARCHAR(100), status VARCHAR(50) DEFAULT 'Aktif',
      tekanan_bar NUMERIC(4, 2), kondisi VARCHAR(50) DEFAULT 'Baik',
      jadwal_cek VARCHAR(50), atribut JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(),
      geom geometry(Point, 4326)
    )
  `);
  await sql.query('ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS atribut JSONB');
  await sql.query('ALTER TABLE gis_pipa ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now()');
  await sql.query('ALTER TABLE gis_aksesoris ADD COLUMN IF NOT EXISTS atribut JSONB');
  await sql.query('ALTER TABLE gis_aksesoris ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now()');
  await sql.query(`
    CREATE TABLE IF NOT EXISTS gis_area (
      id SERIAL PRIMARY KEY, jenis VARCHAR(20) NOT NULL CHECK (jenis IN ('zona','wilayah','kecamatan','spam','aset')),
      kode VARCHAR(50), nama VARCHAR(200) NOT NULL, valve_id INT, bak_id INT,
      kode_wilayah VARCHAR(20), kode_kecamatan VARCHAR(10), spam VARCHAR(100),
      warna VARCHAR(20), atribut JSONB DEFAULT '{}'::jsonb,
      luas_m2 NUMERIC(14,2), keliling_m NUMERIC(12,2),
      created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(),
      geom geometry(MultiPolygon, 4326) NOT NULL
    )
  `);
  await sql.query('ALTER TABLE gis_area ADD COLUMN IF NOT EXISTS luas_m2 NUMERIC(14,2)');
  await sql.query('ALTER TABLE gis_area ADD COLUMN IF NOT EXISTS keliling_m NUMERIC(12,2)');
  await sql.query('CREATE INDEX IF NOT EXISTS idx_gis_area_geom ON gis_area USING GIST (geom)');
  await sql.query('CREATE INDEX IF NOT EXISTS idx_gis_area_jenis ON gis_area (jenis)');
  await sql.query(`
    CREATE TABLE IF NOT EXISTS gis_edit_log (
      id BIGSERIAL PRIMARY KEY, waktu TIMESTAMPTZ DEFAULT now(), user_id INT,
      user_nama VARCHAR(120), tabel VARCHAR(30) NOT NULL, fitur_ids INT[] NOT NULL,
      aksi VARCHAR(20) NOT NULL,
      sebelum JSONB, sesudah JSONB, dibatalkan_pada TIMESTAMPTZ
    )
  `);
  await sql.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid='gis_edit_log'::regclass
          AND conname='gis_edit_log_aksi_check' AND pg_get_constraintdef(oid) LIKE '%sambung%'
      ) THEN
        ALTER TABLE gis_edit_log DROP CONSTRAINT IF EXISTS gis_edit_log_aksi_check,
          ADD CONSTRAINT gis_edit_log_aksi_check
          CHECK (aksi IN ('tambah','ubah','hapus','impor','batal','potong','gabung','sambung'));
      END IF;
    END $$;
  `);
  await sql.query(`
    CREATE OR REPLACE FUNCTION gis_set_updated_at() RETURNS trigger AS $$
    BEGIN
      NEW.updated_at = now();
      IF TG_TABLE_NAME = 'gis_area' AND NEW.geom IS NOT NULL THEN
        NEW.luas_m2 = round(ST_Area(NEW.geom::geography)::numeric, 2);
        NEW.keliling_m = round(ST_Perimeter(NEW.geom::geography)::numeric, 2);
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  for (const table of ['gis_pipa', 'gis_aksesoris']) {
    await sql.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_trigger
          WHERE tgname = 'trg_${table}_updated_at'
            AND tgrelid = 'public.${table}'::regclass
            AND NOT tgisinternal
        ) THEN
          CREATE TRIGGER trg_${table}_updated_at BEFORE UPDATE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION gis_set_updated_at();
        END IF;
      END $$;
    `);
  }
  await sql.query('DROP TRIGGER IF EXISTS trg_gis_area_updated_at ON gis_area');
  await sql.query(`
    CREATE TRIGGER trg_gis_area_updated_at BEFORE INSERT OR UPDATE ON gis_area
    FOR EACH ROW EXECUTE FUNCTION gis_set_updated_at()
  `);
  await sql.query(`
    UPDATE gis_area
    SET luas_m2 = round(ST_Area(geom::geography)::numeric, 2),
        keliling_m = round(ST_Perimeter(geom::geography)::numeric, 2)
    WHERE luas_m2 IS NULL OR keliling_m IS NULL
  `);
  gisTablesReady = true;
}
