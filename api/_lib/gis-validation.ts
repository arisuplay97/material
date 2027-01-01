import type { TabelDigitasi } from '../../artifacts/pdam-tracker/src/lib/digitasi.js';

export function cekKolom(tabel: TabelDigitasi, input: Record<string, unknown> = {}) {
  const batas: Record<string, number> = {
    kode: 50,
    kode_pipa: 50,
    kode_aksesoris: 50,
    nama: 200,
    nama_jalur: 255,
    nama_aksesoris: 255,
    jenis: 20,
    material: 50,
    kategori: 50,
    tipe: 100,
    kondisi: 50,
    zona_dma: 100,
    sumber_air: 100,
    spam: 100,
    kode_wilayah: 20,
    kode_kecamatan: 10,
    warna: 20,
    status: 30,
    pemeliharaan: 2000,
    referensi_aset: 120,
    nomor_seri: 120,
    dma: 120,
    meter_induk: 120,
    status_aset: 120,
  };
  for (const [key, max] of Object.entries(batas)) {
    if (String(input?.[key] ?? '').trim().length > max)
      return 'Isian ' + key.replaceAll('_', ' ') + ' melebihi ' + max + ' karakter.';
  }
  const angka = (k: string) => Number(String(input[k]).trim().replace(',', '.'));
  const ada = (k: string) => String(input?.[k] ?? '').trim().length > 0;
  if (tabel !== 'gis_area' && ada('diameter_mm')) {
    const d = angka('diameter_mm');
    if (!Number.isInteger(d) || d < 1 || d > 2147483647) return 'Diameter harus bilangan bulat positif dalam mm.';
  }
  if (tabel === 'gis_pipa') {
    if (ada('tekanan_bar') && !(angka('tekanan_bar') >= 0 && angka('tekanan_bar') <= 99.99))
      return 'Tekanan harus antara 0 dan 99,99 bar.';
    if (
      ada('tahun_pasang') &&
      (!Number.isInteger(angka('tahun_pasang')) || angka('tahun_pasang') < 1900 || angka('tahun_pasang') > 2100)
    )
      return 'Tahun pemasangan tidak valid.';
  }
  if (tabel === 'gis_area')
    for (const k of ['bak_id', 'valve_id'])
      if (ada(k) && !(Number.isInteger(angka(k)) && angka(k) > 0 && angka(k) <= 2147483647))
        return 'Pilih bak dan valve dari daftar.';
  for (const k of ['kedalaman_cm', 'elevasi_m'])
    if (ada(k) && (!Number.isFinite(angka(k)) || (k === 'kedalaman_cm' && angka(k) < 0)))
      return 'Periksa kedalaman atau elevasi aset.';
  return null;
}

// Semua baris satu permintaan diperiksa bersama sebelum menyentuh tabel aset.
export async function cekBentuk(sql: any, geometries: unknown[]) {
  const hasil = await sql.query(
    `
    WITH g AS (
      SELECT i, ST_SetSRID(ST_GeomFromGeoJSON(item::text),4326) geom
      FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY x(item,i)
    )
    SELECT i,CASE WHEN NOT ST_IsValid(geom) THEN ST_IsValidReason(geom)
      WHEN ST_Dimension(geom)=1 THEN 'Garis terlalu pendek atau memotong dirinya sendiri.'
      ELSE 'Luas area terlalu kecil.' END AS alasan
    FROM g WHERE ST_IsEmpty(geom) OR NOT ST_IsValid(geom)
      OR CASE ST_Dimension(geom)
        WHEN 1 THEN NOT ST_IsSimple(geom) OR ST_Length(geom::geography)<0.01
        WHEN 2 THEN ST_Area(geom::geography)<0.01 ELSE FALSE END
    ORDER BY i LIMIT 1`,
    [JSON.stringify(geometries)],
  );
  return hasil[0] ? 'Geometri ke-' + hasil[0].i + ' tidak valid. ' + hasil[0].alasan : null;
}
