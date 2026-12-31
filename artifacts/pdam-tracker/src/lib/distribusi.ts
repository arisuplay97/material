import type { PeriodeLaporan, rentangBak } from '../../../../api/_lib/periodeBak';
import { useCallback, useEffect, useRef, useState } from 'react';

export type JenisSumber = 'mata_air' | 'sumur' | 'intake' | 'ipa' | 'lain';

export const JENIS_SUMBER_LABEL: Record<JenisSumber, string> = {
  mata_air: 'Mata air',
  sumur: 'Sumur bor',
  intake: 'Intake sungai',
  ipa: 'IPA',
  lain: 'Lainnya',
};

export interface Sumber {
  id: number;
  nama: string;
  jenis: JenisSumber;
  /** Kapasitas produksi, L/detik. */
  kapasitas: number;
  /** Debit di bawah persen ini dari kapasitas dianggap turun. */
  ambangWaspada: number;
  lat: number | null;
  lng: number | null;
  /** Bak yang diisi sumber ini. */
  bakIds: number[];
  isDemo: boolean;
}

export interface SumberInput {
  id: number;
  sumberId: number;
  waktu: string;
  /** L/detik; 0 berarti sumber mati. */
  debit: number;
  catatan: string | null;
  petugas: string;
  isDemo: boolean;
  bisaEdit: boolean;
  edit: JejakEdit<{ waktu: string; debit: number; catatan: string | null }> | null;
}

export interface Bak {
  id: number;
  nama: string;
  /** Nama SPAM tempat bak berada; null bila belum diisi. */
  spam: string | null;
  /** Nama titik reservoir di peta jaringan yang mewakili bak ini; null bila belum dikaitkan. */
  reservoirPeta: string | null;
  tinggi: number;
  luasDasar: number;
  batasBawah: number;
  batasAtas: number;
  satuanTekanan: 'bar' | 'kg';
  /** Berapa jam bak harus bertahan di atas batas bawah; dasar saran putaran valve. */
  targetTahan: number;
  lat: number | null;
  lng: number | null;
  isDemo: boolean;
}

export interface Valve {
  id: number;
  bakId: number;
  nama: string;
  putaranPenuh: number;
  ambangWaspada: number;
  /** Kode valve yang sama di peta jaringan; null bila belum dikaitkan. */
  kodePeta: string | null;
  isDemo: boolean;
}

export interface Zona {
  kodeWilayah: string;
  valveId: number;
  isDemo: boolean;
}

export interface AreaValve {
  areaId: number;
  valveId: number;
  nama: string;
  jenis: string;
  pelanggan: number;
}

export interface PelangganAreaValve {
  kode?: string[];
  valveId: number;
  kodeWilayah: string;
  jumlah: number;
}

export interface JejakEdit<T> {
  pada: string;
  oleh: string;
  sebelum: T;
}

export interface Pembacaan {
  id: number;
  bakId: number;
  waktu: string;
  tinggi: number;
  tekanan: number | null;
  catatan: string | null;
  petugas: string;
  isDemo: boolean;
  bisaEdit: boolean;
  edit: JejakEdit<{ waktu: string; tinggi: number; tekanan: number | null; catatan: string | null }> | null;
}

export interface ValveInput {
  id: number;
  valveId: number;
  waktu: string;
  putaran: number;
  catatan: string | null;
  petugas: string;
  isDemo: boolean;
  bisaEdit: boolean;
  edit: JejakEdit<{ waktu: string; putaran: number; catatan: string | null }> | null;
}

export interface DistribusiState {
  versiMaster?: string;
  sumber: Sumber[];
  /** Sumber nonaktif; hanya untuk nama di riwayat dan mengaktifkan lagi. */
  sumberArsip: Sumber[];
  sumberInputs: SumberInput[];
  sumberSebelum?: SumberInput[];
  sumberTerakhir: SumberInput[];
  bak: Bak[];
  valves: Valve[];
  /** Valve nonaktif; hanya untuk menampilkan nama di riwayat dan mengaktifkan lagi. */
  valvesArsip: Valve[];
  zona: Zona[];
  areaValve: AreaValve[];
  pelangganAreaValve: PelangganAreaValve[];
  pembacaan: Pembacaan[];
  valveInputs: ValveInput[];
  pembacaanTerakhir: Pembacaan[];
  valveTerakhir: ValveInput[];
}

export function pelangganValve(
  state: Pick<DistribusiState, 'zona' | 'areaValve' | 'pelangganAreaValve'>,
  jumlahPerWilayah: Map<string, number>,
): Map<number, { sumber: 'area' | 'wilayah'; jumlah: number; perWilayah: Map<string, number>; areas: AreaValve[] }> {
  const areaByValve = new Map<number, AreaValve[]>();
  for (const area of state.areaValve ?? []) {
    const areas = areaByValve.get(area.valveId) ?? [];
    areas.push(area);
    areaByValve.set(area.valveId, areas);
  }

  const areaCountsByValve = new Map<number, Map<string, number>>();
  for (const item of state.pelangganAreaValve ?? []) {
    const perWilayah = areaCountsByValve.get(item.valveId) ?? new Map<string, number>();
    perWilayah.set(item.kodeWilayah, (perWilayah.get(item.kodeWilayah) ?? 0) + item.jumlah);
    areaCountsByValve.set(item.valveId, perWilayah);
  }

  const valveIds = new Set<number>([
    ...state.zona.map((item) => item.valveId),
    ...areaByValve.keys(),
  ]);
  const hasil = new Map<number, { sumber: 'area' | 'wilayah'; jumlah: number; perWilayah: Map<string, number>; areas: AreaValve[] }>();
  for (const valveId of valveIds) {
    const areas = areaByValve.get(valveId) ?? [];
    if (areas.length > 0) {
      const perWilayah = areaCountsByValve.get(valveId) ?? new Map<string, number>();
      hasil.set(valveId, {
        sumber: 'area',
        jumlah: [...perWilayah.values()].reduce((sum, count) => sum + count, 0),
        perWilayah,
        areas,
      });
      continue;
    }

    const perWilayah = new Map<string, number>();
    for (const zone of state.zona.filter((item) => item.valveId === valveId)) {
      perWilayah.set(zone.kodeWilayah, jumlahPerWilayah.get(zone.kodeWilayah) ?? 0);
    }
    hasil.set(valveId, {
      sumber: 'wilayah',
      jumlah: [...perWilayah.values()].reduce((sum, count) => sum + count, 0),
      perWilayah,
      areas: [],
    });
  }
  return hasil;
}

export type Tingkat = 'normal' | 'waspada' | 'terganggu';
export type StatusSumber = 'Mati' | 'Turun' | 'Normal';
export type StatusBak = 'Melebihi kapasitas' | 'Kritis' | 'Rendah' | 'Normal' | 'Hampir penuh' | 'Penuh';

export const TINGKAT_LABEL: Record<Tingkat, string> = {
  normal: 'Normal',
  waspada: 'Waspada',
  terganggu: 'Terganggu',
};

export const TINGKAT_WARNA: Record<Tingkat, string> = {
  normal: '#059669',
  waspada: '#D97706',
  terganggu: '#DC2626',
};

/** Titik pelanggan di luar zona yang dipasok bak. */
export const WARNA_LUAR_ZONA = '#B4BCC8';

const KG_PER_BAR = 0.980665;
export const BAR_PER_METER = 0.0980665;

export const satuanLabel = (bak: Pick<Bak, 'satuanTekanan'>) => (bak.satuanTekanan === 'kg' ? 'kg/cm²' : 'bar');
export const dariBar = (bar: number, bak: Pick<Bak, 'satuanTekanan'>) =>
  bak.satuanTekanan === 'kg' ? bar / KG_PER_BAR : bar;
export const keBar = (nilai: number, bak: Pick<Bak, 'satuanTekanan'>) =>
  bak.satuanTekanan === 'kg' ? nilai * KG_PER_BAR : nilai;

export function angka(n: number, desimal = 2): string {
  return n.toLocaleString('id-ID', { minimumFractionDigits: desimal, maximumFractionDigits: desimal });
}

export function bertanda(n: number, desimal = 2): string {
  const s = angka(Math.abs(n), desimal);
  if (Number(n.toFixed(desimal)) === 0) return s;
  return (n > 0 ? '+' : '−') + s;
}

/** Tinggi air diketik petugas dalam cm; API dan rumus hidrolika memakai meter. NaN bila bukan angka. */
export function cmKeMeter(teks: string): number {
  const s = teks.trim().replace(',', '.');
  if (s === '' || !/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100) / 10000;
}

/** Meter ke teks cm untuk mengisi kolom input, mis. 3.34 menjadi "334". */
export function meterKeCmTeks(m: number): string {
  return String(Math.round(m * 10000) / 100).replace('.', ',');
}

/** Angka meter pada gambar bak, termasuk pecahan sentimeter bila ada. */
export function meterBak(m: number): string {
  return m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export function selisihCm(m: number): string {
  const nilai = meterKeCmTeks(m);
  return m > 0 && nilai !== '0' ? '+' + nilai : nilai;
}

export function durasi(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} menit`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} jam${m % 60 ? ` ${m % 60} menit` : ''}`;
  return `${Math.floor(h / 24)} hari`;
}

/** Dipakai selama sumber belum punya cukup catatan: debit diukur sekitar tiga kali sebulan. */
export const JADWAL_UKUR_SUMBER_HARI = 10;

export interface JadwalUkur {
  /** Selang biasa antar-pengukuran dalam ms; null bila catatannya belum cukup untuk dinilai. */
  selang: number | null;
  /** Umur catatan terakhir yang dianggap sudah lewat jadwal, dalam ms. */
  batas: number;
}

/**
 * Jadwal ukur satu sumber, ditaksir dari median selang lima pengukuran terakhirnya,
 * supaya sumber yang dicatat lebih sering (misalnya bermeter induk) dinilai lebih ketat.
 * Batas terlambat adalah satu setengah kali selang itu, paling cepat satu jam.
 */
export function jadwalUkurSumber(inputs: Pick<SumberInput, 'sumberId' | 'waktu'>[], sumberId: number): JadwalUkur {
  const t = [...new Set(inputs.filter((x) => x.sumberId === sumberId).map((x) => new Date(x.waktu).getTime()))]
    .filter((x) => Number.isFinite(x))
    .sort((a, b) => a - b)
    .slice(-6);
  const selang = t.slice(1).map((x, k) => x - t[k]).sort((a, b) => a - b);
  if (selang.length < 2) return { selang: null, batas: JADWAL_UKUR_SUMBER_HARI * 86400000 };
  const tengah = Math.floor(selang.length / 2);
  const median = selang.length % 2 ? selang[tengah] : (selang[tengah - 1] + selang[tengah]) / 2;
  return { selang: median, batas: Math.max(3600000, median * 1.5) };
}

export function umurCatatanSumber(waktu: string, jadwal: JadwalUkur, kini = Date.now()): { teks: string; terlambat: boolean } {
  const usia = kini - new Date(waktu).getTime();
  return { teks: usia < 60000 ? 'baru saja' : `${durasi(usia)} lalu`, terlambat: usia > jadwal.batas };
}

export const ZONA_DISTRIBUSI = 'Asia/Makassar';

export function waktuTeks(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', {
    timeZone: ZONA_DISTRIBUSI,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function volumeBak(bak: Bak, tinggi: number): string {
  if (!(tinggi >= 0 && tinggi <= bak.tinggi && bak.luasDasar > 0)) return '–';
  const m3 = tinggi * bak.luasDasar;
  return m3 > 0 && m3 < 0.001 ? '<0,001' : m3.toLocaleString('id-ID', { maximumFractionDigits: 3 });
}

export function statusBak(bak: Bak, tinggi: number): { label: StatusBak; tingkat: Tingkat } {
  if (tinggi > bak.tinggi) return { label: 'Melebihi kapasitas', tingkat: 'waspada' };
  if (tinggi === bak.tinggi) return { label: 'Penuh', tingkat: 'waspada' };
  if (tinggi === 0 || tinggi < bak.batasBawah / 2) return { label: 'Kritis', tingkat: 'terganggu' };
  if (tinggi < bak.batasBawah) return { label: 'Rendah', tingkat: 'waspada' };
  if (tinggi > bak.batasAtas) return { label: 'Hampir penuh', tingkat: 'waspada' };
  return { label: 'Normal', tingkat: 'normal' };
}

export function statusSumber(sumber: Sumber, debit: number): { label: StatusSumber; tingkat: Tingkat } {
  if (debit <= 0) return { label: 'Mati', tingkat: 'terganggu' };
  if ((debit / sumber.kapasitas) * 100 < sumber.ambangWaspada) return { label: 'Turun', tingkat: 'waspada' };
  return { label: 'Normal', tingkat: 'normal' };
}

export interface Pasokan {
  /** Waspada bila ada sumber pengisi bak yang mati atau turun. Bak baru Terganggu dari tinggi airnya sendiri. */
  tingkat: Tingkat;
  alasan: string;
  sumber: { sumber: Sumber; input: SumberInput | null; status: { label: StatusSumber; tingkat: Tingkat } | null }[];
}

/** Kondisi sumber yang mengisi sebuah bak, dari catatan debit terakhir. */
export function pasokanBak(state: Pick<DistribusiState, 'sumber' | 'sumberTerakhir'>, bakId: number | undefined): Pasokan {
  const daftar = state.sumber
    .filter((s) => bakId !== undefined && s.bakIds.includes(bakId))
    .map((s) => {
      const input = state.sumberTerakhir.find((i) => i.sumberId === s.id) ?? null;
      return { sumber: s, input, status: input ? statusSumber(s, input.debit) : null };
    });
  const masalah = daftar.filter((d) => d.status && d.status.tingkat !== 'normal');
  const alasan = masalah
    .map((d) => (d.status!.label === 'Mati' ? `${d.sumber.nama} mati` : `debit ${d.sumber.nama} turun`))
    .join(', ');
  return { tingkat: masalah.length > 0 ? 'waspada' : 'normal', alasan, sumber: daftar };
}

export interface Neraca {
  dh: number;
  dv: number;
  dms: number;
  /** Laju bersih (masuk dikurangi keluar), liter per detik. */
  laju: number;
  arah: 'naik' | 'turun' | 'stabil';
  /** Jam sampai penuh (naik) atau habis (turun); null bila stabil. */
  jamSampaiBatas: number | null;
  /**
   * Jam sampai batas atas (naik) atau batas bawah (turun) dari Master;
   * null bila stabil atau batas itu sudah terlewati.
   */
  jamSampaiAmbang: number | null;
}

export function neraca(bak: Bak, terakhir: Pembacaan, sebelumnya: Pembacaan | null): Neraca | null {
  if (!sebelumnya || sebelumnya.isDemo !== terakhir.isDemo || !(bak.luasDasar > 0)) return null;
  if (![terakhir, sebelumnya].every((r) => r.bakId === bak.id && r.tinggi >= 0 && r.tinggi <= bak.tinggi)) return null;
  // Selisih pada resolusi sensor/input (0,01 cm), termasuk tepat di ambang stabil.
  const dh = Math.round((terakhir.tinggi - sebelumnya.tinggi) * 10000) / 10000;
  const dv = dh * bak.luasDasar;
  const dms = new Date(terakhir.waktu).getTime() - new Date(sebelumnya.waktu).getTime();
  if (!(dms > 0)) return null;
  const laju = (dv * 1000) / (dms / 1000);
  const arah = Math.abs(laju) <= 0.3 + 1e-12 ? 'stabil' : laju > 0 ? 'naik' : 'turun';
  const sisa = laju > 0 ? (bak.tinggi - terakhir.tinggi) * bak.luasDasar : terakhir.tinggi * bak.luasDasar;
  const jamSampaiBatas = arah === 'stabil' ? null : sisa / (Math.abs(laju) * 3.6);
  const keAmbang = laju > 0 ? bak.batasAtas - terakhir.tinggi : terakhir.tinggi - bak.batasBawah;
  const jamSampaiAmbang =
    arah === 'stabil' || keAmbang <= 0 ? null : (keAmbang * bak.luasDasar) / (Math.abs(laju) * 3.6);
  return { dh, dv, dms, laju, arah, jamSampaiBatas, jamSampaiAmbang };
}

export interface PerkiraanBatas {
  waktu: number;
  /** Jam setempat, mis. "06.56". */
  jam: string;
  /** Tanggal setempat, mis. "1 Des". */
  tanggal: string;
  hariIni: boolean;
  /** Waktu perkiraan sudah terlewati tanpa pembacaan baru. */
  lewat: boolean;
}

/** Jam perkiraan penuh atau habis. Dihitung dari waktu pembacaan terakhir, bukan dari sekarang. */
export function perkiraanBatas(
  n: Neraca | null,
  waktuBaca: string,
  kini: number,
  sampai: 'batas' | 'ambang' = 'batas',
): PerkiraanBatas | null {
  const jam = n ? (sampai === 'ambang' ? n.jamSampaiAmbang : n.jamSampaiBatas) : null;
  if (jam === null) return null;
  const waktu = new Date(waktuBaca).getTime() + jam * 3600000;
  if (!Number.isFinite(waktu)) return null;
  const d = new Date(waktu);
  return {
    waktu,
    jam: d.toLocaleTimeString('id-ID', { timeZone: ZONA_DISTRIBUSI, hour: '2-digit', minute: '2-digit', hour12: false }),
    tanggal: d.toLocaleDateString('id-ID', { timeZone: ZONA_DISTRIBUSI, day: 'numeric', month: 'short' }),
    hariIni: d.toLocaleDateString('id-ID', { timeZone: ZONA_DISTRIBUSI }) === new Date(kini).toLocaleDateString('id-ID', { timeZone: ZONA_DISTRIBUSI }),
    lewat: waktu <= kini,
  };
}

export interface HasilValve {
  valve: Valve;
  putaran: number | null;
  bukaanPct: number | null;
  /** Kondisi valve itu sendiri, tanpa pengaruh sumber dan bak. */
  tingkatValve: Tingkat;
  /** Kondisi zona: yang terburuk dari sumber, bak, dan valve. */
  tingkat: Tingkat;
  alasan: string;
  zona: string[];
}

export interface Diagnosis {
  bakStatus: { label: StatusBak; tingkat: Tingkat } | null;
  valves: HasilValve[];
  /** kode wilayah -> tingkat */
  perWilayah: Map<string, Tingkat>;
  pasokan: Pasokan | null;
}

const URUTAN: Tingkat[] = ['normal', 'waspada', 'terganggu'];
export const terburuk = (a: Tingkat, b: Tingkat): Tingkat => (URUTAN.indexOf(a) >= URUTAN.indexOf(b) ? a : b);

/**
 * Aturan sederhana per zona (bukan hitungan hidrolika):
 * Terganggu bila bak Kritis atau valve tertutup; Waspada bila bak Rendah atau
 * bukaan valve di bawah ambangnya; selain itu Normal.
 * Masalah di hulu turun ke hilir: sumber yang mati atau turun membuat semua zona bak itu Waspada.
 */
export function diagnosa(
  bak: Bak | undefined,
  tinggi: number | null,
  valves: Valve[],
  putaran: Map<number, number | null>,
  zona: Zona[],
  pasokan: Pasokan | null = null,
): Diagnosis {
  const bakStatus = bak && tinggi !== null && Number.isFinite(tinggi) ? statusBak(bak, tinggi) : null;
  const dariBak: Tingkat =
    bakStatus?.label === 'Kritis' ? 'terganggu' : bakStatus?.label === 'Rendah' || bakStatus?.label === 'Melebihi kapasitas' ? 'waspada' : 'normal';
  const perWilayah = new Map<string, Tingkat>();
  const hasil = valves
    .filter((v) => !bak || v.bakId === bak.id)
    .map<HasilValve>((valve) => {
      const p = putaran.get(valve.id) ?? null;
      const bukaanPct = p === null || !Number.isFinite(p) ? null : Math.min(100, (p / valve.putaranPenuh) * 100);
      let dariValve: Tingkat = 'normal';
      let alasan = 'Bak dan valve dalam kondisi normal';
      if (bukaanPct === null) {
        alasan = 'Putaran valve belum diisi';
      } else if (bukaanPct <= 0) {
        dariValve = 'terganggu';
        alasan = 'Valve tertutup penuh';
      } else if (bukaanPct < valve.ambangWaspada) {
        dariValve = 'waspada';
        alasan = `Bukaan valve ${angka(bukaanPct, 0)}%, di bawah ${valve.ambangWaspada}%`;
      }
      let tingkat = terburuk(dariBak, dariValve);
      if (tingkat === dariBak && dariBak !== 'normal' && URUTAN.indexOf(dariBak) > URUTAN.indexOf(dariValve)) {
        alasan = `Tinggi air bak ${bakStatus!.label.toLowerCase()}`;
      } else if (dariBak !== 'normal' && dariBak === dariValve) {
        alasan += `, dan tinggi air bak ${bakStatus!.label.toLowerCase()}`;
      }
      if (pasokan && pasokan.tingkat !== 'normal') {
        alasan = tingkat === 'normal' ? 'Pasokan bak berkurang: ' + pasokan.alasan : alasan + ', dan ' + pasokan.alasan;
        tingkat = terburuk(tingkat, pasokan.tingkat);
      }
      const kode = zona.filter((z) => z.valveId === valve.id).map((z) => z.kodeWilayah);
      for (const k of kode) perWilayah.set(k, tingkat);
      return { valve, putaran: p, bukaanPct, tingkatValve: dariValve, tingkat, alasan, zona: kode };
    });
  return { bakStatus, valves: hasil, perWilayah, pasokan };
}

export interface SaranValve {
  valve: Valve;
  sekarang: number;
  saran: number;
  pelanggan: number;
}

export interface Rekomendasi {
  jenis: 'kurang-data' | 'aman' | 'kurangi' | 'tambah';
  ringkas: string;
  /** Jam sampai air menyentuh batas bawah pada laju sekarang; null bila air tidak turun. */
  sisaJam: number | null;
  /** Bagian pengeluaran yang perlu dikurangi, 0 sampai 1. */
  pengurangan: number;
  items: SaranValve[];
}

const SETENGAH = (n: number) => Math.round(n * 2) / 2;
const MAKS_PANGKAS = 0.9;

/**
 * Saran awal putaran valve outlet, dari laju bersih bak (bukan hitungan hidrolika).
 * Air turun dan tidak akan bertahan selama target: pengeluaran dikurangi sebesar
 * 1 - sisa/target, dibagi ke valve berbanding terbalik dengan jumlah pelanggannya.
 * Air tidak turun: valve di bawah ambang disarankan naik ke ambangnya.
 * Putaran dianggap sebanding dengan aliran; di lapangan tidak selalu begitu.
 */
export function rekomendasi(
  bak: Bak,
  terakhir: Pembacaan | null,
  sebelumnya: Pembacaan | null,
  valves: Valve[],
  putaran: Map<number, number>,
  pelangganValve: Map<number, number>,
): Rekomendasi {
  const kosong = (ringkas: string): Rekomendasi => ({ jenis: 'kurang-data', ringkas, sisaJam: null, pengurangan: 0, items: [] });
  if (!terakhir || !sebelumnya) return kosong('Perlu minimal dua pembacaan tinggi bak untuk menghitung laju.');
  if (terakhir.tinggi > bak.tinggi || sebelumnya.tinggi > bak.tinggi) {
    return kosong('Pembacaan melampaui tinggi bak saat ini. Perlu dua pembacaan yang sesuai kapasitas.');
  }
  const n = neraca(bak, terakhir, sebelumnya);
  if (!n || n.dms < 30 * 60000) return kosong('Dua pembacaan terakhir berjarak kurang dari 30 menit, laju belum bisa dipercaya.');
  const umurJam = Math.max(0, (Date.now() - new Date(terakhir.waktu).getTime()) / 3600000);
  if (umurJam > 24) {
    return kosong('Pembacaan terakhir sudah lebih dari 24 jam. Catat tinggi bak terbaru dulu.');
  }
  const terisi = valves.filter((v) => putaran.has(v.id));
  if (terisi.length === 0) return kosong('Putaran valve belum pernah diisi.');
  const item = (v: Valve, saran: number): SaranValve => ({
    valve: v,
    sekarang: putaran.get(v.id)!,
    saran,
    pelanggan: pelangganValve.get(v.id) || 0,
  });
  const target = bak.targetTahan;

  if (n.arah === 'turun') {
    if (n.jamSampaiAmbang !== null && umurJam >= n.jamSampaiAmbang) {
      return kosong('Perkiraan waktu batas bawah sudah lewat. Catat tinggi bak terbaru dulu.');
    }
    const sisaJam = Math.max(0, (n.jamSampaiAmbang ?? 0) - umurJam);
    if (sisaJam >= target) {
      return {
        jenis: 'aman',
        ringkas: `Air turun ${angka(Math.abs(n.laju), 1)} L/detik dan baru menyentuh batas bawah dalam ${durasi(sisaJam * 3600000)}, lebih lama dari target ${angka(target, 0)} jam. Putaran tidak perlu diubah.`,
        sisaJam,
        pengurangan: 0,
        items: terisi.map((v) => item(v, putaran.get(v.id)!)),
      };
    }
    const f = 1 - sisaJam / target;
    const buka = terisi.filter((v) => putaran.get(v.id)! > 0);
    const rata = buka.reduce((a, v) => a + (pelangganValve.get(v.id) || 0), 0) / Math.max(1, buka.length);
    const bobot = (v: Valve) => (rata > 0 ? rata / Math.max(1, pelangganValve.get(v.id) || 0) : 1);
    const bukaan = (v: Valve) => putaran.get(v.id)! / v.putaranPenuh;
    const pembagi = buka.reduce((a, v) => a + bukaan(v) * bobot(v), 0);
    const k = pembagi > 0 ? buka.reduce((a, v) => a + bukaan(v), 0) / pembagi : 1;
    return {
      jenis: 'kurangi',
      ringkas:
        sisaJam <= 0
          ? `Air sudah di bawah batas bawah dan masih turun ${angka(Math.abs(n.laju), 1)} L/detik. Pengeluaran perlu dikurangi sebanyak mungkin.`
          : `Air turun ${angka(Math.abs(n.laju), 1)} L/detik dan menyentuh batas bawah dalam ${durasi(sisaJam * 3600000)}, kurang dari target ${angka(target, 0)} jam. Pengeluaran perlu dikurangi sekitar ${angka(f * 100, 0)}%.`,
      sisaJam,
      pengurangan: f,
      items: terisi.map((v) => {
        const p = putaran.get(v.id)!;
        if (p <= 0) return item(v, 0);
        const r = Math.min(MAKS_PANGKAS, f * k * bobot(v));
        return item(v, Math.min(p, Math.max(0.5, SETENGAH(p * (1 - r)))));
      }),
    };
  }

  const naik = terisi.filter((v) => (putaran.get(v.id)! / v.putaranPenuh) * 100 < v.ambangWaspada);
  if (naik.length > 0 && terakhir.tinggi >= bak.batasBawah) {
    return {
      jenis: 'tambah',
      ringkas: `Air bak ${n.arah === 'naik' ? 'naik ' + angka(n.laju, 1) + ' L/detik' : 'stabil'} dan berada di atas batas bawah, jadi valve yang bukaannya di bawah ambang bisa dinaikkan ke ambangnya.`,
      sisaJam: null,
      pengurangan: 0,
      items: terisi.map((v) => {
        const p = putaran.get(v.id)!;
        const min = Math.ceil(((v.ambangWaspada / 100) * v.putaranPenuh) * 2) / 2;
        return item(v, naik.includes(v) ? Math.min(v.putaranPenuh, Math.max(p, min)) : p);
      }),
    };
  }
  return {
    jenis: 'aman',
    ringkas: `Air bak ${n.arah === 'naik' ? 'naik ' + angka(n.laju, 1) + ' L/detik' : 'stabil'}. Putaran tidak perlu diubah.`,
    sisaJam: null,
    pengurangan: 0,
    items: terisi.map((v) => item(v, putaran.get(v.id)!)),
  };
}

/** Diagnosis dari input terakhir yang tersimpan, dipakai layer peta. */
export function diagnosaTersimpan(state: DistribusiState, bak: Bak | undefined = state.bak[0], andai?: Map<number, number>): Diagnosis {
  const terakhir = state.pembacaanTerakhir.find((p) => p.bakId === bak?.id);
  const putaran = new Map<number, number | null>(state.valveTerakhir.map((v) => [v.valveId, v.putaran]));
  for (const [id, p] of andai ?? []) putaran.set(id, p);
  return diagnosa(bak, terakhir ? terakhir.tinggi : null, state.valves, putaran, state.zona, pasokanBak(state, bak?.id));
}

export interface Ketidakcocokan {
  judul: string;
  /** Angka yang dibandingkan, supaya petugas bisa menilai sendiri. */
  angka: string;
  periksa: string;
}

const SEGAR_MS = 12 * 3600000;

/**
 * Membandingkan debit sumber dengan perubahan tinggi bak antara dua pembacaan terakhir.
 * Hanya dinilai bila semua sumber pengisi bak punya catatan segar dan tidak dibagi ke bak lain,
 * karena tanpa itu air masuk ke bak ini tidak diketahui.
 */
export function ketidakcocokan(state: DistribusiState, bak: Bak, kini = Date.now()): Ketidakcocokan | null {
  const pasokan = pasokanBak(state, bak.id);
  if (pasokan.sumber.length === 0) return null;
  for (const s of pasokan.sumber) {
    if (!s.input || s.sumber.bakIds.length !== 1) return null;
    if (kini - new Date(s.input.waktu).getTime() > SEGAR_MS) return null;
  }
  const baca = state.pembacaan.filter((p) => p.bakId === bak.id);
  const terakhir = baca[baca.length - 1];
  const sebelumnya = baca[baca.length - 2];
  if (!terakhir || !sebelumnya) return null;
  if (kini - new Date(terakhir.waktu).getTime() > SEGAR_MS) return null;
  const n = neraca(bak, terakhir, sebelumnya);
  if (!n || n.dms < 10 * 60000 || n.dms > 24 * 3600000) return null;

  // Pengukuran yang lebih baru dari awal interval tidak mewakili seluruh interval.
  const awal = new Date(sebelumnya.waktu).getTime();
  if (pasokan.sumber.some((s) => new Date(s.input!.waktu).getTime() > awal)) return null;
  const masuk = pasokan.sumber.reduce((t, s) => t + s.input!.debit, 0);
  const keluar = masuk - n.laju;
  const gerak = n.arah === 'stabil' ? 'bak tidak berubah' : 'bak ' + n.arah + ' setara ' + angka(Math.abs(n.laju), 1) + ' L/detik';
  const ringkas = 'Masuk dari sumber ' + angka(masuk, 1) + ' L/detik, ' + gerak;
  const toleransi = Math.max(0.5, masuk * 0.15);

  // Bak naik lebih cepat daripada yang dikirim sumber: catatannya tidak mungkin dua-duanya benar.
  if (n.laju > masuk + toleransi) {
    return {
      judul: 'Catatan sumber dan bak tidak cocok',
      angka: ringkas + '. Bak naik lebih cepat daripada air yang masuk.',
      periksa: 'Periksa angka debit dan tinggi air yang dicatat, atau ada sumber lain yang mengisi bak ini dan belum didaftarkan di Master.',
    };
  }

  const valveBak = state.valves.filter((v) => v.bakId === bak.id);
  const catatan = new Map(state.valveTerakhir.map((v) => [v.valveId, v]));
  const semuaTutup = valveBak.length > 0 && valveBak.every((v) => {
    const r = catatan.get(v.id);
    return r?.putaran === 0 && new Date(r.waktu).getTime() <= awal;
  });
  // Semua valve tertutup, jadi seluruh debit sumber seharusnya menaikkan bak.
  if (semuaTutup && masuk > 0 && keluar > toleransi) {
    return {
      judul: 'Air hilang sebelum atau di bak',
      angka: ringkas + ', padahal semua valve tertutup. Sekitar ' + angka(keluar, 1) + ' L/detik tidak sampai ke bak.',
      periksa: 'Periksa pipa dari sumber ke bak, pelimpah, dan kebocoran bak. Pastikan juga valve memang tertutup di lapangan.',
    };
  }

  const semuaNormal = pasokan.sumber.every((s) => s.status?.tingkat === 'normal');
  const st = statusBak(bak, terakhir.tinggi);
  if (semuaNormal && st.tingkat !== 'normal' && n.arah === 'turun') {
    return {
      judul: 'Sumber normal, tapi bak ' + st.label.toLowerCase() + ' dan terus turun',
      angka: ringkas + ', jadi air keluar sekitar ' + angka(keluar, 1) + ' L/detik.',
      periksa: 'Air keluar lebih besar daripada air masuk. Periksa bukaan valve, pemakaian puncak, dan kebocoran di jaringan atau di pipa sumber ke bak.',
    };
  }
  return null;
}

export interface RingkasBak {
  bak: Bak;
  baca: Pembacaan | null;
  persen: number | null;
  /** Kondisi terburuk di lokasi ini: sumber, bak, atau salah satu valve. null bila belum ada catatan sama sekali. */
  tingkat: Tingkat | null;
  /** Bagian yang bermasalah, untuk keterangan singkat. */
  masalah: string;
  jumlahValve: number;
  jumlahWilayah: number;
}

/** Satu baris per bak, untuk pemilih lokasi dan ringkasan semua SPAM. */
export function ringkasSemuaBak(state: DistribusiState): RingkasBak[] {
  return state.bak.map((bak) => {
    const baca = state.pembacaanTerakhir.find((p) => p.bakId === bak.id) ?? null;
    const d = diagnosaTersimpan(state, bak);
    const valveBermasalah = d.valves.filter((v) => v.tingkatValve !== 'normal');
    const adaCatatan = baca !== null || d.valves.some((v) => v.putaran !== null) || (d.pasokan?.sumber.some((x) => x.input) ?? false);
    let tingkat: Tingkat = d.pasokan?.tingkat ?? 'normal';
    if (d.bakStatus) tingkat = terburuk(tingkat, d.bakStatus.tingkat);
    for (const v of valveBermasalah) tingkat = terburuk(tingkat, v.tingkatValve);
    const masalah = [
      d.pasokan && d.pasokan.tingkat !== 'normal' ? 'sumber' : '',
      d.bakStatus && d.bakStatus.tingkat !== 'normal' ? 'bak ' + d.bakStatus.label.toLowerCase() : '',
      valveBermasalah.length > 0 ? valveBermasalah.length + ' valve' : '',
    ]
      .filter(Boolean)
      .join(', ');
    return {
      bak,
      baca,
      persen: baca && baca.tinggi <= bak.tinggi ? (baca.tinggi / bak.tinggi) * 100 : null,
      tingkat: adaCatatan ? tingkat : null,
      masalah,
      jumlahValve: d.valves.length,
      jumlahWilayah: d.valves.reduce((n, v) => n + v.zona.length, 0),
    };
  });
}

/** Kondisi bak dari tinggi air dan pasokan sumbernya, tanpa valve; null bila tinggi airnya belum pernah dicatat. */
export function tingkatBak(state: DistribusiState, bak: Bak): Tingkat | null {
  const d = diagnosaTersimpan(state, bak);
  if (!d.bakStatus) return null;
  const dariBak: Tingkat = d.bakStatus.label === 'Kritis' ? 'terganggu' : d.bakStatus.label === 'Rendah' || d.bakStatus.label === 'Melebihi kapasitas' ? 'waspada' : 'normal';
  return terburuk(dariBak, d.pasokan?.tingkat ?? 'normal');
}

/**
 * Diagnosis semua bak digabung per kode wilayah, dipakai layer peta.
 * `andai` berisi putaran pengandaian per valve, untuk simulasi sebelum disimpan.
 */
export function wilayahSemuaBak(state: DistribusiState, andai?: Map<number, number>): Map<string, Tingkat> {
  const semua = new Map<string, Tingkat>();
  for (const bak of state.bak) for (const [k, t] of diagnosaTersimpan(state, bak, andai).perWilayah) semua.set(k, t);
  return semua;
}

/** Valve Master yang dikaitkan ke kode valve di peta; huruf besar-kecil dan spasi tepi diabaikan. */
export function valveDariKodePeta(valves: Valve[], kode: string | null | undefined): Valve | null {
  const k = String(kode ?? '').trim().toLowerCase();
  return k ? (valves.find((v) => (v.kodePeta ?? '').trim().toLowerCase() === k) ?? null) : null;
}

export interface SimulasiValve {
  /** Kondisi zona valve ini menurut catatan terakhir, dan bila putarannya diandaikan. */
  sebelum: HasilValve;
  sesudah: HasilValve;
  berubah: boolean;
}

/** Dampak pengandaian putaran satu valve ke zonanya, memakai aturan diagnosis yang sama (bukan hitungan hidrolika). */
export function simulasiValve(state: DistribusiState, valve: Valve, putaran: number): SimulasiValve | null {
  const bak = state.bak.find((b) => b.id === valve.bakId);
  const sebelum = diagnosaTersimpan(state, bak).valves.find((v) => v.valve.id === valve.id);
  const sesudah = diagnosaTersimpan(state, bak, new Map([[valve.id, putaran]])).valves.find((v) => v.valve.id === valve.id);
  if (!sebelum || !sesudah) return null;
  return { sebelum, sesudah, berubah: sebelum.putaran !== putaran };
}

const KUNCI_BAK = 'pdam_dist_bak_terpilih';

/** Bak yang sedang dilihat; pilihan diingat di perangkat supaya petugas tidak memilih ulang. */
export function useBakTerpilih(daftar: Bak[] | undefined, awal?: number): [Bak | undefined, (id: number) => void] {
  const [id, setId] = useState<number | null>(() => {
    if (awal && awal > 0) return awal;
    try {
      const v = Number(window.localStorage.getItem(KUNCI_BAK));
      return v > 0 ? v : null;
    } catch {
      return null;
    }
  });
  const pilih = useCallback((baru: number) => {
    setId(baru);
    try {
      window.localStorage.setItem(KUNCI_BAK, String(baru));
    } catch {
      /* penyimpanan diblokir: pilihan hanya berlaku selama halaman terbuka */
    }
  }, []);
  const bak = daftar?.find((b) => b.id === (awal || id)) ?? daftar?.[0];
  return [bak, pilih];
}

export function adaDataDemo(state: DistribusiState): boolean {
  return (
    state.sumber.some((s) => s.isDemo) ||
    state.sumberInputs.some((s) => s.isDemo) ||
    state.bak.some((b) => b.isDemo) ||
    state.valves.some((v) => v.isDemo) ||
    state.zona.some((z) => z.isDemo) ||
    state.pembacaan.some((p) => p.isDemo) ||
    state.valveInputs.some((v) => v.isDemo)
  );
}

async function request(url: string, init?: RequestInit) {
  const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || `Permintaan gagal (HTTP ${res.status}).`);
  return data;
}

export type LaporanBak = NonNullable<ReturnType<typeof rentangBak>> & {
  bak: Bak;
  pencetak: string;
  pembacaan: Pembacaan[];
  pembanding: Pembacaan | null;
};

export const ambilLaporanBak = (id: number, periode: PeriodeLaporan): Promise<LaporanBak> =>
  request(`/api/distribusi?laporan_bak=${id}&periode=${periode}`, { signal: AbortSignal.timeout(45000) });

export const ambilFormBak = (signal: AbortSignal): Promise<{ bak: Bak[]; terakhir: Pembacaan[] }> =>
  request('/api/distribusi?form=bak', { signal });

export const ambilDistribusi = async (hari: number, signal?: AbortSignal, cakupan = false): Promise<DistribusiState> => {
  const hasil = await request(`/api/distribusi?hari=${hari}${cakupan ? '&cakupan=1' : ''}`, {signal});
  return {
    ...hasil,
    areaValve: Array.isArray(hasil.areaValve) ? hasil.areaValve : [],
    pelangganAreaValve: Array.isArray(hasil.pelangganAreaValve) ? hasil.pelangganAreaValve : [],
  };
};

export const SALURAN_DISTRIBUSI = 'webgis-distribusi';
export const kirimDistribusi = async (action: 'pembacaan' | 'valve' | 'sumber' | 'edit-pembacaan' | 'edit-valve' | 'edit-sumber' | 'master' | 'aktifkan-valve' | 'aktifkan-sumber' | 'hapus-bak' | 'hapus-demo', body: unknown = {}) => {
  const result = await request(`/api/distribusi?action=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  // Hanya sinyal. Tiap tab mengambil data sendiri dengan hak akses sesi aktif.
  try {
    const channel = new BroadcastChannel(SALURAN_DISTRIBUSI);
    channel.postMessage('tersimpan');
    channel.close();
  } catch { /* Peramban lama tetap memeriksa versi di server. */ }
  return result;
};

type DataProduksi = Pick<DistribusiState, 'sumber' | 'sumberArsip' | 'sumberInputs' | 'sumberSebelum' | 'sumberTerakhir' | 'bak'>;
const ambilProduksi = (hari: number, signal: AbortSignal): Promise<DataProduksi> =>
  request(`/api/distribusi?bagian=produksi&hari=${hari}`, { signal });

export const useProduksi = (hari: number) => useData(hari, true, ambilProduksi);
const ambilCakupan = (hari: number, signal: AbortSignal) => ambilDistribusi(hari, signal, true);
export const useDistribusi = (hari: number, aktif = true, cakupan = false) =>
  useData(hari, aktif, cakupan ? ambilCakupan : ambilDistribusi);

function useData<T>(hari: number, aktif: boolean, ambil: (hari: number, signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(aktif);

  const versi = useRef<string | null>(null);

  const berjalan = useRef<AbortController | null>(null);
  const muat = useCallback(async (paksa = false) => {
    berjalan.current?.abort();
    const controller = new AbortController();
    const {signal} = controller;
    berjalan.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 45000);
    try {
      // Muat ulang berkala hanya menarik riwayat bila tanda perubahan di server berbeda.
      if (!paksa && versi.current) {
        const cek = await request(`/api/distribusi?versi=1`, {signal});
        if (signal.aborted) return;
        if (cek.versi === versi.current) {
          setData((d) => (d ? { ...d } : d));
          setError(null);
          return;
        }
      }
      const hasil = await ambil(hari, signal);
      if (signal.aborted) return;
      versi.current = typeof (hasil as { versi?: unknown }).versi === 'string' ? ((hasil as { versi?: string }).versi ?? null) : null;
      setData(hasil);
      setError(null);
    } catch (e) {
      if (berjalan.current === controller) setError(signal.aborted ? 'Waktu koneksi habis.' : (e as Error).message);
    } finally {
      clearTimeout(timer);
      if (berjalan.current === controller) {
        berjalan.current = null;
        setLoading(false);
      }
    }
  }, [hari, ambil]);

  useEffect(() => {
    if (!aktif) return;
    versi.current = null;
    setLoading(true);
    void muat();
    return () => {
      berjalan.current?.abort();
      berjalan.current = null;
    };
  }, [aktif, muat]);

  return { data, error, loading, muat };
}

export function keWaktuLokal(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function waktuLokalSekarang(): string {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export interface ProduksiHari {
  /** Tanggal lokal, YYYY-MM-DD. */
  tanggal: string;
  m3: number;
  /** Jam yang tercakup catatan pada hari itu. */
  jam: number;
  jamMati: number;
}

export interface Produksi {
  /** Total air diproduksi pada rentang, m³. */
  total: number;
  hari: ProduksiHari[];
  bulan: { bulan: string; m3: number; jam: number; jamMati: number }[];
  /** Jam yang tercakup catatan; sisanya belum ada catatan sama sekali. */
  jam: number;
  jamMati: number;
  jamTurun: number;
  /** Berapa kali sumber berubah dari mengalir menjadi mati. */
  kaliMati: number;
  /** Debit rata-rata menurut waktu, L/detik; null bila tidak ada jam tercakup. */
  rata: number | null;
  min: number | null;
  max: number | null;
  /** Jarak terpanjang antara dua catatan, jam. Makin panjang, makin kasar hitungannya. */
  jedaTerpanjang: number;
  jumlahCatatan: number;
}

const kunciHari = (ms: number) => {
  const d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

/**
 * Produksi dari catatan debit: tiap debit dianggap bertahan sampai catatan berikutnya
 * (catatan terakhir sampai akhir rentang), lalu debit kali lamanya dijumlahkan per hari.
 * Waktu sebelum catatan pertama yang diketahui tidak dihitung.
 */
export function produksiSumber(sumber: Sumber, inputs: SumberInput[], awal: number, akhir: number): Produksi {
  const urut = inputs
    .filter((i) => i.sumberId === sumber.id)
    .map((i) => ({ t: new Date(i.waktu).getTime(), debit: i.debit }))
    .filter((i) => i.t <= akhir)
    .sort((a, b) => a.t - b.t);
  const hari = new Map<string, ProduksiHari>();
  let jamTurun = 0, kaliMati = 0, jeda = 0, jumlahCatatan = 0;
  let min: number | null = null, max: number | null = null;
  for (let i = 0; i < urut.length; i++) {
    const r = urut[i];
    const sampai = i + 1 < urut.length ? urut[i + 1].t : akhir;
    const a = Math.max(r.t, awal), b = Math.min(sampai, akhir);
    if (b <= a) continue;
    if (r.t >= awal) jumlahCatatan++;
    jeda = Math.max(jeda, (b - a) / 3600000);
    min = min === null ? r.debit : Math.min(min, r.debit);
    max = max === null ? r.debit : Math.max(max, r.debit);
    const mati = r.debit <= 0;
    if (mati && r.t >= awal && (i === 0 || urut[i - 1].debit > 0)) kaliMati++;
    if (!mati && (r.debit / sumber.kapasitas) * 100 < sumber.ambangWaspada) jamTurun += (b - a) / 3600000;
    let t = a;
    while (t < b) {
      const besok = new Date(t);
      besok.setHours(24, 0, 0, 0);
      const e = Math.min(b, besok.getTime());
      const k = kunciHari(t);
      const h = hari.get(k) ?? { tanggal: k, m3: 0, jam: 0, jamMati: 0 };
      const jam = (e - t) / 3600000;
      h.m3 += r.debit * 3.6 * jam;
      h.jam += jam;
      if (mati) h.jamMati += jam;
      hari.set(k, h);
      t = e;
    }
  }
  const daftar = [...hari.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const bulan = new Map<string, { bulan: string; m3: number; jam: number; jamMati: number }>();
  for (const h of daftar) {
    const k = h.tanggal.slice(0, 7);
    const m = bulan.get(k) ?? { bulan: k, m3: 0, jam: 0, jamMati: 0 };
    m.m3 += h.m3;
    m.jam += h.jam;
    m.jamMati += h.jamMati;
    bulan.set(k, m);
  }
  const total = daftar.reduce((n, h) => n + h.m3, 0);
  const jam = daftar.reduce((n, h) => n + h.jam, 0);
  return {
    total,
    hari: daftar,
    bulan: [...bulan.values()],
    jam,
    jamMati: daftar.reduce((n, h) => n + h.jamMati, 0),
    jamTurun,
    kaliMati,
    rata: jam > 0 ? total / (jam * 3.6) : null,
    min,
    max,
    jedaTerpanjang: jeda,
    jumlahCatatan,
  };
}

export interface RingkasSpam {
  /** Nama SPAM, atau string kosong untuk bak yang belum diberi nama SPAM. */
  kunci: string;
  nama: string;
  bernama: boolean;
  lokasi: RingkasBak[];
  /** Sumber yang mengisi salah satu bak SPAM ini. */
  sumber: Sumber[];
  tingkat: Tingkat | null;
  isDemo: boolean;
}

/** Sumber, bak, valve, dan zona dikelompokkan per nama SPAM yang diisi pada bak. */
export function daftarSpam(state: DistribusiState): RingkasSpam[] {
  const grup = new Map<string, RingkasBak[]>();
  for (const r of ringkasSemuaBak(state)) {
    const k = (r.bak.spam || '').trim();
    grup.set(k, [...(grup.get(k) || []), r]);
  }
  return [...grup.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([kunci, lokasi]) => {
      const ids = new Set(lokasi.map((l) => l.bak.id));
      const sumber = state.sumber.filter((s) => s.bakIds.some((id) => ids.has(id)));
      const valveDemo = new Set(state.valveInputs.filter((i) => i.isDemo).map((i) => i.valveId));
      let tingkat: Tingkat | null = null;
      for (const l of lokasi) if (l.tingkat) tingkat = tingkat ? terburuk(tingkat, l.tingkat) : l.tingkat;
      return {
        kunci,
        nama: kunci || 'Belum masuk SPAM',
        bernama: kunci !== '',
        lokasi,
        sumber,
        tingkat,
        isDemo: lokasi.some((l) => l.bak.isDemo || l.baca?.isDemo) || sumber.some((s) => s.isDemo)
          || state.pembacaan.some((r) => r.isDemo && ids.has(r.bakId))
          || [...(state.sumberSebelum ?? []), ...state.sumberInputs].some((r) => r.isDemo && sumber.some((s) => s.id === r.sumberId))
          || state.valves.some((v) => ids.has(v.bakId) && (v.isDemo || valveDemo.has(v.id))),
      };
    });
}

/**
 * Awal sumbu waktu grafik. Kalau catatan baru mulai jauh setelah awal rentang,
 * grafik dimulai sedikit sebelum catatan pertama supaya tidak menumpuk di ujung kanan.
 */
export function awalTampil(awal: number, akhir: number, waktuData: number[]): number {
  const dalam = waktuData.filter((t) => t >= awal && t <= akhir);
  if (dalam.length === 0 || waktuData.some((t) => t < awal)) return awal;
  const pertama = Math.min(...dalam);
  if (pertama - awal <= (akhir - awal) * 0.15) return awal;
  return Math.max(awal, pertama - Math.max((akhir - pertama) * 0.04, 3600000));
}
