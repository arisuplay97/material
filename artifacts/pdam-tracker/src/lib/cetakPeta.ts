export type UkuranKertas = 'A4' | 'A3' | 'A1';
export type OrientasiKertas = 'portrait' | 'landscape';
export type DpiCetak = 150 | 300;
export type BentukLegenda = 'garis' | 'titik' | 'kotak';
export type GrupLegendaCetak = 'pipa' | 'aksesoris' | 'area' | 'pelanggan';

export type OpsiCetakPeta = {
  kertas: UkuranKertas;
  orientasi: OrientasiKertas;
  dpi: DpiCetak;
  judul: string;
  subjudul: string;
  pembuat: string;
  tanggal: string;
  tampilkanKop: boolean;
  tampilkanLegenda: boolean;
  tampilkanSkala: boolean;
  tampilkanArahUtara: boolean;
  tampilkanGrid: boolean;
  tampilkanInset: boolean;
  catatan: string;
};

export type ItemLegendaCetak = {
  label: string;
  warna: string;
  bentuk: BentukLegenda;
  grup?: GrupLegendaCetak;
};

export type UkuranPiksel = {
  lebar: number;
  tinggi: number;
};

export type BingkaiPeta = {
  x: number;
  y: number;
  lebar: number;
  tinggi: number;
};

export const UKURAN_KERTAS_MM: Record<UkuranKertas, { lebar: number; tinggi: number }> = {
  A4: { lebar: 210, tinggi: 297 },
  A3: { lebar: 297, tinggi: 420 },
  A1: { lebar: 594, tinggi: 841 },
};

export const KUNCI_TEMPLATE_CETAK = 'pdam_print_templates_v1';

export const TEMPLATE_STANDAR_CETAK: OpsiCetakPeta = {
  kertas: 'A3',
  orientasi: 'landscape',
  dpi: 300,
  judul: 'Peta jaringan PDAM',
  subjudul: 'Kabupaten Lombok Tengah',
  pembuat: '',
  tanggal: '',
  tampilkanKop: true,
  tampilkanLegenda: true,
  tampilkanSkala: true,
  tampilkanArahUtara: true,
  tampilkanGrid: false,
  tampilkanInset: false,
  catatan: '',
};

export function ukuranHalamanMm(kertas: UkuranKertas, orientasi: OrientasiKertas) {
  const ukuran = UKURAN_KERTAS_MM[kertas];
  return orientasi === 'landscape'
    ? { lebar: ukuran.tinggi, tinggi: ukuran.lebar }
    : { lebar: ukuran.lebar, tinggi: ukuran.tinggi };
}

export function ukuranHalamanPiksel(
  kertas: UkuranKertas,
  orientasi: OrientasiKertas,
  dpi: number,
): UkuranPiksel {
  const { lebar, tinggi } = ukuranHalamanMm(kertas, orientasi);
  return {
    lebar: Math.round((lebar / 25.4) * dpi),
    tinggi: Math.round((tinggi / 25.4) * dpi),
  };
}

export function batasiUkuranCetak(
  kertas: UkuranKertas,
  orientasi: OrientasiKertas,
  dpiDiminta: DpiCetak,
  batas: UkuranPiksel,
) {
  const ukuranDiminta = ukuranHalamanPiksel(kertas, orientasi, dpiDiminta);
  const muatDiminta = ukuranDiminta.lebar <= batas.lebar && ukuranDiminta.tinggi <= batas.tinggi;
  const dpiPilihan: DpiCetak = dpiDiminta === 300 && !muatDiminta ? 150 : dpiDiminta;
  const ukuranPilihan = ukuranHalamanPiksel(kertas, orientasi, dpiPilihan);
  const faktor = Math.min(
    1,
    batas.lebar / ukuranPilihan.lebar,
    batas.tinggi / ukuranPilihan.tinggi,
  );
  const dpiEfektif = Math.max(1, Math.floor(dpiPilihan * faktor));
  return {
    dpi: dpiEfektif,
    ukuran: dpiEfektif === dpiPilihan
      ? ukuranPilihan
      : ukuranHalamanPiksel(kertas, orientasi, dpiEfektif),
    dikurangi: dpiEfektif < dpiDiminta,
  };
}

export function bingkaiPetaMm(opsi: Pick<OpsiCetakPeta, 'kertas' | 'orientasi' | 'tampilkanKop' | 'catatan'>): BingkaiPeta {
  const halaman = ukuranHalamanMm(opsi.kertas, opsi.orientasi);
  const tepi = 12;
  const tinggiKop = opsi.tampilkanKop ? 23 : 0;
  const atasJudul = tepi + tinggiKop + 4;
  const tinggiJudul = 20;
  const atasPeta = atasJudul + tinggiJudul + 5;
  const tinggiCatatan = opsi.catatan.trim() ? 18 : 0;
  const bawahPeta = halaman.tinggi - tepi - tinggiCatatan;
  return {
    x: tepi,
    y: atasPeta,
    lebar: halaman.lebar - tepi * 2,
    tinggi: Math.max(40, bawahPeta - atasPeta),
  };
}

function angkaBagusDiBawah(maksimum: number) {
  if (!(maksimum > 0) || !Number.isFinite(maksimum)) return 0;
  const eksponen = Math.floor(Math.log10(maksimum));
  for (let pangkat = eksponen; pangkat >= eksponen - 12; pangkat -= 1) {
    const dasar = 10 ** pangkat;
    for (const angka of [10, 5, 2.5, 2, 1]) {
      const kandidat = angka * dasar;
      if (kandidat <= maksimum) return kandidat;
    }
  }
  return 0;
}

export function panjangSkalaBagus(meterPerPiksel: number, lebarPetaPiksel: number) {
  return angkaBagusDiBawah(meterPerPiksel * lebarPetaPiksel * 0.22);
}

export function intervalGridBagus(rentangDerajat: number, jumlahGaris = 5) {
  if (!(rentangDerajat > 0) || !Number.isFinite(rentangDerajat)) return 0;
  const minimum = rentangDerajat / Math.max(1, jumlahGaris);
  const eksponen = Math.floor(Math.log10(minimum));
  for (let pangkat = eksponen; pangkat <= eksponen + 2; pangkat += 1) {
    const dasar = 10 ** pangkat;
    for (const angka of [1, 2, 2.5, 5, 10]) {
      const kandidat = angka * dasar;
      if (kandidat >= minimum) return kandidat;
    }
  }
  return minimum;
}

export function penyebutSkala(meterPerPiksel: number, dpi: number) {
  if (!(meterPerPiksel > 0) || !(dpi > 0)) return 0;
  return Math.round(meterPerPiksel / (0.0254 / dpi));
}

export function meterPerPiksel(latitude: number, zoom: number) {
  return (40_075_016.68557849 * Math.cos(latitude * Math.PI / 180)) / (512 * 2 ** zoom);
}
