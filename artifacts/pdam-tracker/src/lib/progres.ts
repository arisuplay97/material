/** Perbandingan temuan koreksi lokasi antara dua snapshot data pelanggan. Hanya menghitung. */

export type JenisAnomali = 'beda_dekade' | 'mencar';

export interface BarisProgres {
  kode_pelanggan: string;
  nama_pelanggan: string;
  kode_kecamatan: string;
  kode_wilayah: string;
  latitude: number;
  longitude: number;
  anomali: JenisAnomali | null;
}

export interface HitungAnomali {
  pelanggan: number;
  bedaDekade: number;
  mencar: number;
  anomali: number;
}

export type AlasanBersih = 'dekade_diubah' | 'titik_diubah' | 'keduanya' | 'tetangga_berubah';

export const LABEL_ALASAN_BERSIH: Record<AlasanBersih, string> = {
  dekade_diubah: 'Kode dekade diubah',
  titik_diubah: 'Titik lokasi diubah',
  keduanya: 'Kode dekade dan titik diubah',
  tetangga_berubah: 'Data tidak diubah (sekitarnya berubah)',
};

export interface PelangganBersih {
  kode_pelanggan: string;
  nama_pelanggan: string;
  kode_kecamatan: string;
  anomaliLama: JenisAnomali;
  dekadeLama: string;
  dekadeBaru: string;
  alasan: AlasanBersih;
}

export interface ProgresKecamatan {
  kode_kecamatan: string;
  anomaliLama: number;
  anomaliBaru: number;
  bersih: number;
  dariPelangganBaru: number;
}

export interface HasilProgres {
  lama: HitungAnomali;
  baru: HitungAnomali;
  /** Pelanggan yang ada di kedua snapshot. */
  pelangganTetap: number;
  /** Anomali snapshot lama pada pelanggan yang masih ada di snapshot baru. */
  anomaliLamaTetap: number;
  masihAnomali: number;
  bersih: number;
  bersihPerAlasan: Record<AlasanBersih, number>;
  /** Pelanggan tetap yang sebelumnya bersih lalu menjadi anomali. */
  anomaliBaruDariTetap: number;
  pelangganBaru: number;
  anomaliPelangganBaru: number;
  pelangganHilang: number;
  anomaliPelangganHilang: number;
  /** Perubahan data pada pelanggan tetap, anomali ataupun tidak. */
  dekadeDiubah: number;
  titikDiubah: number;
  daftarBersih: PelangganBersih[];
  perKecamatan: ProgresKecamatan[];
}

function hitung(baris: BarisProgres[]): HitungAnomali {
  let bedaDekade = 0;
  let mencar = 0;
  for (const b of baris) {
    if (b.anomali === 'beda_dekade') bedaDekade++;
    else if (b.anomali === 'mencar') mencar++;
  }
  return { pelanggan: baris.length, bedaDekade, mencar, anomali: bedaDekade + mencar };
}

/** Koordinat dianggap sama sampai 6 angka desimal (sekitar 0,1 m), ketelitian yang disimpan. */
function titikSama(a: BarisProgres, b: BarisProgres): boolean {
  return a.latitude.toFixed(6) === b.latitude.toFixed(6) && a.longitude.toFixed(6) === b.longitude.toFixed(6);
}

export function bandingkanProgres(lama: BarisProgres[], baru: BarisProgres[]): HasilProgres {
  const petaLama = new Map(lama.map((b) => [b.kode_pelanggan, b]));
  const petaBaru = new Map(baru.map((b) => [b.kode_pelanggan, b]));
  const kec = new Map<string, ProgresKecamatan>();
  const kecamatan = (kode: string) => {
    let k = kec.get(kode);
    if (!k) {
      k = { kode_kecamatan: kode, anomaliLama: 0, anomaliBaru: 0, bersih: 0, dariPelangganBaru: 0 };
      kec.set(kode, k);
    }
    return k;
  };

  const hasil: HasilProgres = {
    lama: hitung(lama),
    baru: hitung(baru),
    pelangganTetap: 0,
    anomaliLamaTetap: 0,
    masihAnomali: 0,
    bersih: 0,
    bersihPerAlasan: { dekade_diubah: 0, titik_diubah: 0, keduanya: 0, tetangga_berubah: 0 },
    anomaliBaruDariTetap: 0,
    pelangganBaru: 0,
    anomaliPelangganBaru: 0,
    pelangganHilang: 0,
    anomaliPelangganHilang: 0,
    dekadeDiubah: 0,
    titikDiubah: 0,
    daftarBersih: [],
    perKecamatan: [],
  };

  for (const l of lama) {
    if (l.anomali) kecamatan(l.kode_kecamatan).anomaliLama++;
    if (!petaBaru.has(l.kode_pelanggan)) {
      hasil.pelangganHilang++;
      if (l.anomali) hasil.anomaliPelangganHilang++;
    }
  }

  for (const b of baru) {
    if (b.anomali) kecamatan(b.kode_kecamatan).anomaliBaru++;
    const l = petaLama.get(b.kode_pelanggan);
    if (!l) {
      hasil.pelangganBaru++;
      if (b.anomali) {
        hasil.anomaliPelangganBaru++;
        kecamatan(b.kode_kecamatan).dariPelangganBaru++;
      }
      continue;
    }
    hasil.pelangganTetap++;
    const dekadeBeda = l.kode_wilayah !== b.kode_wilayah;
    const titikBeda = !titikSama(l, b);
    if (dekadeBeda) hasil.dekadeDiubah++;
    if (titikBeda) hasil.titikDiubah++;
    if (!l.anomali) {
      if (b.anomali) hasil.anomaliBaruDariTetap++;
      continue;
    }
    hasil.anomaliLamaTetap++;
    if (b.anomali) {
      hasil.masihAnomali++;
      continue;
    }
    const alasan: AlasanBersih =
      dekadeBeda && titikBeda ? 'keduanya' : dekadeBeda ? 'dekade_diubah' : titikBeda ? 'titik_diubah' : 'tetangga_berubah';
    hasil.bersih++;
    hasil.bersihPerAlasan[alasan]++;
    kecamatan(l.kode_kecamatan).bersih++;
    hasil.daftarBersih.push({
      kode_pelanggan: b.kode_pelanggan,
      nama_pelanggan: b.nama_pelanggan,
      kode_kecamatan: l.kode_kecamatan,
      anomaliLama: l.anomali,
      dekadeLama: l.kode_wilayah,
      dekadeBaru: b.kode_wilayah,
      alasan,
    });
  }

  hasil.daftarBersih.sort((a, b) => (a.kode_pelanggan < b.kode_pelanggan ? -1 : 1));
  hasil.perKecamatan = [...kec.values()]
    .filter((k) => k.anomaliLama > 0 || k.anomaliBaru > 0)
    .sort((a, b) => (a.kode_kecamatan < b.kode_kecamatan ? -1 : 1));
  return hasil;
}
