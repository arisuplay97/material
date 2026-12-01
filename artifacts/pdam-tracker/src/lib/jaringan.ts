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
