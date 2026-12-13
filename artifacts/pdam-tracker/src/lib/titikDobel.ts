/**
 * Titik dobel: beberapa pelanggan yang koordinatnya sama persis atau hampir sama.
 * Dihitung di browser dari data yang sudah dimuat; tidak mengubah data.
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
  flag_reasons?: string[];
}

/** Jarak maksimum (meter) dua titik masih dianggap satu titik dobel. */
export const RADIUS_DOBEL_M = 2;
/** Mulai jumlah ini, satu titik dianggap titik bawaan (kantor, titik awal alat), bukan rumah. */
export const BATAS_MASSAL = 10;

export type KategoriDobel = 'massal' | 'beda_dekade' | 'satu_dekade';

export interface KelompokDobel<T extends PelangganTitik = PelangganTitik> {
  id: string;
  latitude: number;
  longitude: number;
  anggota: T[];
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

function titikEstimasi(p: PelangganTitik): boolean {
  return (p.flag_reasons || []).some((r) => {
    const low = r.toLowerCase();
    return low.includes('belum ada titik gps') || low.includes('estimasi');
  });
}

function koordinatSah(p: PelangganTitik): boolean {
  return (
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    Math.abs(p.latitude) <= 90 &&
    Math.abs(p.longitude) <= 180 &&
    !(p.latitude === 0 && p.longitude === 0)
  );
}

export function kunciAlamat(alamat: string | null | undefined): string {
  return String(alamat ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Mengelompokkan pelanggan yang titiknya saling berjarak paling jauh `radiusM` (berantai).
 * Titik estimasi (pelanggan tanpa GPS) dan koordinat tidak sah dilewati.
 * Urutan hasil: kelompok terbesar lebih dulu.
 */
export function cariTitikDobel<T extends PelangganTitik>(pelanggan: T[], radiusM = RADIUS_DOBEL_M): KelompokDobel<T>[] {
  const titik = pelanggan.filter((p) => koordinatSah(p) && !titikEstimasi(p));
  if (titik.length < 2) return [];

  const latAcuan = titik.reduce((s, p) => s + p.latitude, 0) / titik.length;
  const skalaX = M_PER_DERAJAT_LNG * Math.cos((latAcuan * Math.PI) / 180);
  const xs = titik.map((p) => p.longitude * skalaX);
  const ys = titik.map((p) => p.latitude * M_PER_DERAJAT_LAT);

  const induk = titik.map((_, i) => i);
  const akar = (i: number): number => {
    while (induk[i] !== i) {
      induk[i] = induk[induk[i]];
      i = induk[i];
    }
    return i;
  };

  // Petak selebar radius: pasangan dalam radius pasti berada di petak yang sama atau bersebelahan.
  const petak = new Map<string, number[]>();
  const r2 = radiusM * radiusM;
  for (let i = 0; i < titik.length; i++) {
    const cx = Math.floor(xs[i] / radiusM);
    const cy = Math.floor(ys[i] / radiusM);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const isi = petak.get(`${cx + dx},${cy + dy}`);
        if (!isi) continue;
        for (const j of isi) {
          const ex = xs[i] - xs[j];
          const ey = ys[i] - ys[j];
          if (ex * ex + ey * ey <= r2) induk[akar(i)] = akar(j);
        }
      }
    }
    const kunci = `${cx},${cy}`;
    const isi = petak.get(kunci);
    if (isi) isi.push(i);
    else petak.set(kunci, [i]);
  }

  const perAkar = new Map<number, number[]>();
  for (let i = 0; i < titik.length; i++) {
    const a = akar(i);
    const isi = perAkar.get(a);
    if (isi) isi.push(i);
    else perAkar.set(a, [i]);
  }

  const hasil: KelompokDobel<T>[] = [];
  for (const idx of perAkar.values()) {
    if (idx.length < 2) continue;
    const anggota = idx
      .map((i) => titik[i])
      .sort((a, b) => a.kode_pelanggan.localeCompare(b.kode_pelanggan));
    let rentang2 = 0;
    for (let a = 0; a < idx.length; a++) {
      for (let b = a + 1; b < idx.length && idx.length <= 200; b++) {
        const ex = xs[idx[a]] - xs[idx[b]];
        const ey = ys[idx[a]] - ys[idx[b]];
        rentang2 = Math.max(rentang2, ex * ex + ey * ey);
      }
    }
    const kunciKoordinat = new Set(anggota.map((p) => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`));
    const wilayah = [...new Set(anggota.map((p) => p.kode_wilayah))].sort();
    const alamat = new Set(anggota.map((p) => kunciAlamat(p.alamat)));
    hasil.push({
      id: anggota[0].kode_pelanggan,
      latitude: anggota.reduce((s, p) => s + p.latitude, 0) / anggota.length,
      longitude: anggota.reduce((s, p) => s + p.longitude, 0) / anggota.length,
      anggota,
      kategori: anggota.length >= BATAS_MASSAL ? 'massal' : wilayah.length > 1 ? 'beda_dekade' : 'satu_dekade',
      persis: kunciKoordinat.size === 1,
      rentangM: Math.sqrt(rentang2),
      wilayah,
      alamatSama: alamat.size === 1 && !alamat.has(''),
    });
  }
  return hasil.sort((a, b) => b.anggota.length - a.anggota.length || a.id.localeCompare(b.id));
}

export const LABEL_KATEGORI_DOBEL: Record<KategoriDobel, string> = {
  massal: `Dipakai ${BATAS_MASSAL} pelanggan atau lebih`,
  beda_dekade: 'Beda dekade',
  satu_dekade: 'Satu dekade',
};

const meter = (m: number) => (m < 0.1 ? 'kurang dari 0,1' : m.toFixed(1).replace('.', ','));

/** Judul satu kelompok: jumlah pelanggan dan letaknya, tanpa istilah teknis. */
export function judulDobel(k: KelompokDobel, nomor: number): string {
  const koordinat = `${k.latitude.toFixed(6)}, ${k.longitude.toFixed(6)}`;
  return k.persis
    ? `Titik ${nomor}: ${k.anggota.length} pelanggan di koordinat yang sama (${koordinat})`
    : `Titik ${nomor}: ${k.anggota.length} pelanggan berdempetan, terjauh ${meter(k.rentangM)} m (sekitar ${koordinat})`;
}

/** Dugaan penyebab dan tindak lanjut satu kelompok, satu sampai dua kalimat. */
export function catatanDobel(k: KelompokDobel): string {
  if (k.kategori === 'massal') {
    return 'Terlalu banyak untuk satu rumah. Kemungkinan ini titik kantor atau titik awal alat ukur, jadi lokasi tiap pelanggan perlu diambil ulang.';
  }
  if (k.alamatSama) {
    return 'Alamatnya sama, jadi kemungkinan satu bangunan (ruko, kos, atau dua meter dalam satu rumah). Biasanya wajar.';
  }
  if (k.kategori === 'beda_dekade') {
    return `Alamatnya berbeda dan kode dekadenya berbeda (${k.wilayah.join(', ')}). Kemungkinan ada yang salah ambil titik atau salah kode dekade.`;
  }
  return 'Alamatnya berbeda. Kemungkinan ada yang salah ambil titik, jadi lokasinya perlu dicek ulang.';
}

export interface RingkasanDobel {
  kelompok: number;
  pelanggan: number;
  massal: number;
  bedaDekade: number;
  satuDekade: number;
}

export function ringkasDobel(kelompok: KelompokDobel[]): RingkasanDobel {
  const r: RingkasanDobel = { kelompok: kelompok.length, pelanggan: 0, massal: 0, bedaDekade: 0, satuDekade: 0 };
  for (const k of kelompok) {
    r.pelanggan += k.anggota.length;
    if (k.kategori === 'massal') r.massal++;
    else if (k.kategori === 'beda_dekade') r.bedaDekade++;
    else r.satuDekade++;
  }
  return r;
}
