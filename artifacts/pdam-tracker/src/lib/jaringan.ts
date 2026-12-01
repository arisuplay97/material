/** Pewarnaan dan pencocokan nama pada lapisan jaringan pipa (data QGIS). */

export const WARNA_TANPA_DATA = '#94a3b8';
export const LABEL_TANPA_DATA = 'Tanpa data';

const PALET = [
  '#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777',
  '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#b45309', '#9333ea', '#be123c',
];

/** Kunci pembanding nama: huruf kecil tanpa spasi dan tanda baca. Kosong atau "-" menjadi ''. */
export function kunciNama(s: unknown): string {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Warna tetap per nilai: diurutkan menurut kunci supaya warna tidak berubah saat data dimuat ulang. */
export function petaWarna(nilai: Iterable<string>): Map<string, string> {
  const kunci = Array.from(new Set(Array.from(nilai, kunciNama))).filter(Boolean).sort();
  const peta = new Map<string, string>();
  kunci.forEach((k, i) => peta.set(k, PALET[i % PALET.length]));
  return peta;
}

/** Kunci nama sumber tanpa nomor urut di belakang, mis. "Rsv. Gerunung II" menjadi "rsvgerunung". */
export function kunciSumber(s: unknown): string {
  return kunciNama(String(s ?? '').trim().replace(/\s+(i{1,3}|iv|v)$/i, ''));
}

function bedaSatuHuruf(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let beda = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++beda > 1) return false;
  return beda === 1;
}

/**
 * Apakah kolom "sumber" sebuah pipa menunjuk ke titik (reservoir, BPT) bernama ini.
 * Nomor urut diabaikan karena data pipa menulis "Rsv. Gerunung" untuk Gerunung I dan II,
 * dan satu huruf berbeda ditoleransi untuk salah ketik seperti Barabali / Barebali.
 */
export function sumberCocok(namaTitik: unknown, sumberPipa: unknown): boolean {
  const a = kunciSumber(namaTitik);
  const b = kunciSumber(sumberPipa);
  if (!a || !b) return false;
  return a === b || (a.length >= 8 && bedaSatuHuruf(a, b));
}

export type BarisLegenda = { label: string; warna: string; ruas: number; km: number };

/** Legenda pipa per nilai (SPAM atau sumber): terpanjang dulu, "Tanpa data" paling akhir. */
export function legendaPipa(pipa: Iterable<{ nilai: string; km: number }>): BarisLegenda[] {
  const daftar = Array.from(pipa);
  const warna = petaWarna(daftar.map((p) => p.nilai));
  const baris = new Map<string, BarisLegenda>();
  for (const p of daftar) {
    const kunci = kunciNama(p.nilai);
    const b = baris.get(kunci) ?? {
      label: kunci ? p.nilai.trim() : LABEL_TANPA_DATA,
      warna: warna.get(kunci) ?? WARNA_TANPA_DATA,
      ruas: 0,
      km: 0,
    };
    b.ruas += 1;
    b.km += p.km;
    baris.set(kunci, b);
  }
  return Array.from(baris.values()).sort(
    (a, b) => Number(a.label === LABEL_TANPA_DATA) - Number(b.label === LABEL_TANPA_DATA) || b.km - a.km,
  );
}

export type ModeWarnaPipa = 'bawaan' | 'spam' | 'sumber' | 'bahan';

const BUKAN_BAHAN = new Set(['transmisi', 'distribusi', 'retikulasi']);

/** Bahan pipa (PVC, HDPE, ...) dari beberapa kolom kandidat; kelas jaringan dan "-" bukan bahan. */
export function bahanPipa(kandidat: unknown[]): string {
  for (const v of kandidat) {
    const kunci = kunciNama(v);
    if (kunci && !BUKAN_BAHAN.has(kunci)) return String(v).trim().toUpperCase();
  }
  return '';
}

export type KelasPipa = 'transmisi' | 'distribusi' | 'retikulasi';

/** Kelas pipa dari kolom kategori atau diameternya (mm). */
export function kelasPipa(kategori: unknown, diameterMm: number): KelasPipa {
  const k = String(kategori ?? '').toLowerCase();
  if (k.includes('transmisi') || diameterMm >= 200) return 'transmisi';
  if (k.includes('retikulasi') || diameterMm <= 90) return 'retikulasi';
  return 'distribusi';
}

/** Kunci satu baris legenda pipa; dipakai untuk sembunyikan dan ganti warna per baris. */
export function kunciBarisPipa(mode: ModeWarnaPipa, kelas: KelasPipa, nilai: unknown): string {
  return `pipa:${mode}:${mode === 'bawaan' ? kelas : kunciNama(nilai)}`;
}

export function kunciBarisTitik(kategori: string): string {
  return `titik:${kategori}`;
}
