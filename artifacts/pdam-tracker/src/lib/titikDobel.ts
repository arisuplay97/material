/**
 * Titik dobel: satu koordinat (5 angka desimal, sekitar 1 m) yang dipakai pelanggan dari
 * beberapa dekade. Memakai tanda `colocation_anomaly` yang sama dengan filter "Titik dobel"
 * di peta, sehingga jumlahnya sama. Hanya membaca data.
 */

export interface PelangganTitik {
  kode_pelanggan: string;
  nama_pelanggan: string;
  alamat: string;
  kode_kecamatan: string;
  kode_wilayah: string;
  nama_wilayah: string;
  latitude: number;
  longitude: number;
  colocation_anomaly?: string | null;
}

/** Mulai jumlah ini, satu titik hampir pasti bukan lokasi rumah (titik kantor, titik awal alat). */
export const BATAS_MASSAL = 10;

export type KategoriDobel = 'massal' | 'beda_dekade';

export interface KelompokDobel<T extends PelangganTitik = PelangganTitik> {
  id: string;
  latitude: number;
  longitude: number;
  /** Anggota yang ditampilkan; setelah `batasiCakupan` hanya yang berada di cakupan laporan. */
  anggota: T[];
  /** Pelanggan lain di titik yang sama tetapi di luar cakupan laporan, tidak ditampilkan. */
  luar: number;
  kategori: KategoriDobel;
  /** Semua anggota memakai koordinat yang sama persis (6 angka desimal). */
  persis: boolean;
  /** Jarak terjauh antaranggota, meter. */
  rentangM: number;
  wilayah: string[];
  /** Alamat semua anggota sama: kemungkinan satu bangunan (ruko, kos, dua meter). */
  alamatSama: boolean;
}

const M_PER_DERAJAT_LAT = 110540;
const M_PER_DERAJAT_LNG = 111320;

export function kunciAlamat(alamat: string | null | undefined): string {
  return String(alamat ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Mengelompokkan pelanggan bertanda titik dobel per koordinat. Kelompok terbesar lebih dulu. */
export function cariTitikDobel<T extends PelangganTitik>(pelanggan: T[]): KelompokDobel<T>[] {
  const perKoordinat = new Map<string, T[]>();
  for (const p of pelanggan) {
    if (!p.colocation_anomaly || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
    const kunci = `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`;
    const isi = perKoordinat.get(kunci);
    if (isi) isi.push(p);
    else perKoordinat.set(kunci, [p]);
  }

  const hasil: KelompokDobel<T>[] = [];
  for (const isi of perKoordinat.values()) {
    if (isi.length < 2) continue;
    const anggota = [...isi].sort((a, b) => a.kode_pelanggan.localeCompare(b.kode_pelanggan));
    const lats = anggota.map((p) => p.latitude);
    const lngs = anggota.map((p) => p.longitude);
    const latTengah = (Math.min(...lats) + Math.max(...lats)) / 2;
    // Anggota berada dalam satu petak ~1 m, jadi diagonal kotak pembatas cukup sebagai jarak terjauh.
    const rentangM = Math.hypot(
      (Math.max(...lats) - Math.min(...lats)) * M_PER_DERAJAT_LAT,
      (Math.max(...lngs) - Math.min(...lngs)) * M_PER_DERAJAT_LNG * Math.cos((latTengah * Math.PI) / 180),
    );
    const alamat = new Set(anggota.map((p) => kunciAlamat(p.alamat)));
    hasil.push({
      id: anggota[0].kode_pelanggan,
      latitude: lats.reduce((s, v) => s + v, 0) / lats.length,
      longitude: lngs.reduce((s, v) => s + v, 0) / lngs.length,
      anggota,
      luar: 0,
      kategori: anggota.length >= BATAS_MASSAL ? 'massal' : 'beda_dekade',
      persis: new Set(anggota.map((p) => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`)).size === 1,
      rentangM,
      wilayah: [...new Set(anggota.map((p) => p.kode_wilayah))].sort(),
      alamatSama: alamat.size === 1 && !alamat.has(''),
    });
  }
  return hasil.sort((a, b) => b.anggota.length - a.anggota.length || a.id.localeCompare(b.id));
}

/** Menyisakan anggota yang berada di cakupan laporan; sisanya hanya dihitung di `luar`. */
export function batasiCakupan<T extends PelangganTitik>(
  kelompok: KelompokDobel<T>[],
  diCakupan: (p: T) => boolean,
): KelompokDobel<T>[] {
  const hasil: KelompokDobel<T>[] = [];
  for (const k of kelompok) {
    const anggota = k.anggota.filter(diCakupan);
    if (anggota.length > 0) hasil.push({ ...k, anggota, luar: k.luar + k.anggota.length - anggota.length });
  }
  return hasil;
}

/** Keterangan pelanggan di luar cakupan yang tidak dicantumkan; kosong bila tidak ada. */
export function catatanLuar(k: KelompokDobel): string {
  return k.luar > 0
    ? `dan ${k.luar.toLocaleString('id-ID')} pelanggan dari wilayah lain di titik yang sama (tidak dicantumkan)`
    : '';
}

export const LABEL_KATEGORI_DOBEL: Record<KategoriDobel, string> = {
  massal: `Dipakai ${BATAS_MASSAL} pelanggan atau lebih`,
  beda_dekade: 'Beda dekade',
};

const meter = (m: number) => (m < 0.1 ? 'kurang dari 0,1' : m.toFixed(1).replace('.', ','));

/** Judul satu kelompok: jumlah pelanggan dan letaknya, tanpa istilah teknis. */
export function judulDobel(k: KelompokDobel, nomor: number): string {
  const koordinat = `${k.latitude.toFixed(6)}, ${k.longitude.toFixed(6)}`;
  const jumlah = k.anggota.length + k.luar;
  return k.persis
    ? `Titik ${nomor}: ${jumlah} pelanggan di koordinat yang sama (${koordinat})`
    : `Titik ${nomor}: ${jumlah} pelanggan berdempetan, terjauh ${meter(k.rentangM)} m (sekitar ${koordinat})`;
}

/** Dugaan penyebab dan tindak lanjut satu kelompok, satu sampai dua kalimat. */
export function catatanDobel(k: KelompokDobel): string {
  const dekade = k.wilayah.length <= 6 ? k.wilayah.join(', ') : `${k.wilayah.length} dekade`;
  if (k.kategori === 'massal') {
    return `Terlalu banyak untuk satu rumah dan kode dekadenya berbeda (${dekade}). Kemungkinan ini titik kantor atau titik awal alat ukur, jadi lokasi tiap pelanggan perlu diambil ulang.`;
  }
  if (k.alamatSama) {
    return `Alamatnya sama tetapi kode dekadenya berbeda (${dekade}). Kemungkinan satu bangunan dengan kode dekade yang salah pada salah satunya.`;
  }
  return `Alamatnya berbeda dan kode dekadenya berbeda (${dekade}). Kemungkinan ada yang salah ambil titik atau salah kode dekade.`;
}

export interface RingkasanDobel {
  kelompok: number;
  /** Pelanggan yang ditampilkan (di cakupan laporan). */
  pelanggan: number;
  /** Titik yang dipakai BATAS_MASSAL pelanggan atau lebih. */
  massal: number;
  /** Titik yang dipakai kurang dari BATAS_MASSAL pelanggan. */
  kecil: number;
}

export function ringkasDobel(kelompok: KelompokDobel[]): RingkasanDobel {
  const r: RingkasanDobel = { kelompok: kelompok.length, pelanggan: 0, massal: 0, kecil: 0 };
  for (const k of kelompok) {
    r.pelanggan += k.anggota.length;
    if (k.kategori === 'massal') r.massal++;
    else r.kecil++;
  }
  return r;
}
