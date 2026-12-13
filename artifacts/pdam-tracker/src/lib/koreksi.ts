/** Klasifikasi temuan koreksi lokasi untuk tabel dan laporan. Hanya membaca hasil analisis. */

export interface TemuanKoreksi {
  kode_kecamatan: string;
  spatial_anomaly: string | null;
  isWrongDekade: boolean;
  detectedWilayah: { kode: string; kodeKecamatan: string } | null;
  dbscanStatus?: 'inlier' | 'minor_cluster' | 'noise' | 'estimated';
  knnConfidence?: number;
  knnMatchCount?: number;
  distToOwnCluster?: number;
}

export type StatusKoreksi = 'beda_kecamatan' | 'beda_dekade' | 'luar_kotak' | 'estimasi' | 'mencar';
export type TingkatTemuan = 'kuat' | 'perlu_dicek';

export const LABEL_STATUS: Record<StatusKoreksi, string> = {
  beda_kecamatan: 'Beda kecamatan',
  beda_dekade: 'Beda dekade',
  luar_kotak: 'Di luar kotak kecamatan',
  estimasi: 'Titik estimasi',
  mencar: 'Titik mencar',
};

export const LABEL_TINGKAT: Record<TingkatTemuan, string> = {
  kuat: 'Kuat',
  perlu_dicek: 'Perlu dicek',
};

/** Beda dekade yang dekade terdeteksinya berada di kecamatan lain. */
export function bedaKecamatan(p: TemuanKoreksi): boolean {
  return Boolean(p.isWrongDekade && p.detectedWilayah && p.detectedWilayah.kodeKecamatan !== p.kode_kecamatan);
}

/** Titik di luar kotak batas kecamatannya tetapi tetangganya tidak menunjukkan dekade lain. */
export function luarKotakSaja(p: TemuanKoreksi): boolean {
  return Boolean(p.spatial_anomaly) && !p.isWrongDekade && p.dbscanStatus !== 'estimated';
}

export function statusKoreksi(p: TemuanKoreksi): StatusKoreksi {
  if (p.isWrongDekade) return bedaKecamatan(p) ? 'beda_kecamatan' : 'beda_dekade';
  if (p.dbscanStatus === 'estimated') return 'estimasi';
  if (p.dbscanStatus === 'inlier' && p.spatial_anomaly) return 'luar_kotak';
  return 'mencar';
}

/**
 * Kekuatan bukti, bukan tingkat akurasi. "Kuat": hampir semua tetangga (>= 85% suara,
 * minimal 5 tetangga) milik satu dekade lain dan titiknya >= 300 m dari kelompok dekadenya sendiri.
 * Selain itu "perlu dicek", termasuk semua titik mencar dan temuan kotak kecamatan.
 */
export function tingkatTemuan(p: TemuanKoreksi): TingkatTemuan {
  return p.isWrongDekade &&
    (p.knnConfidence ?? 0) >= 85 &&
    (p.knnMatchCount ?? 0) >= 5 &&
    (p.distToOwnCluster ?? 0) >= 300
    ? 'kuat'
    : 'perlu_dicek';
}
