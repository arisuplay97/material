// Satu fungsi untuk pratinjau, validasi server, tampilan, dan ekspor.
// Semua volume dalam liter bulat setelah input. Persentase dibulatkan hanya untuk tampilan.
export const jenisArea = ['Sistem', 'Cabang', 'DMA'] as const;
export const kolom = {
  masuk: 'Total masuk',
  transfer: 'Transfer internal keluar',
  meter: 'Tertagih bermeter',
  nonmeter: 'Tertagih tanpa meter',
  resmi: 'Konsumsi resmi tak tertagih',
  semu: 'Estimasi kehilangan nonfisik',
};
export type Volume = keyof typeof kolom;
export const volume = Object.keys(kolom) as Volume[];
export type Isian = Record<Volume, string> & {
  jenis: string;
  wilayah: string;
  bulan: string;
  acuan: string;
};
export type Laporan = {
  data: Isian;
  versi: number;
  petugas: string;
  waktu: string;
};
export function sekarang(t = new Date()) {
  return new Date(t.getTime() + 8 * 3600000).toISOString().slice(0, 7); // WITA
}
export function geser(bulan: string, beda: number) {
  const [y, m] = bulan.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + beda, 1)).toISOString().slice(0, 7);
}
export const area = (d: Isian) => d.jenis + '/' + d.wilayah.toLocaleLowerCase('id-ID');
export const kunci = (d: Isian) => d.bulan + '/' + area(d);

export function persen(n: number, d: number) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d <= 0 || n < 0) throw new Error('Rasio tidak valid.');
  return Number((BigInt(n) * 20000n + BigInt(d)) / (2n * BigInt(d))) / 100;
}
function liter(raw: unknown, key: Volume) {
  // Formulir menggunakan koma. Excel dapat mengirim sel angka tanpa format.
  const s = typeof raw === 'number' ? String(raw).replace('.', ',') : typeof raw === 'string' ? raw.trim() : '';
  if (!s && (raw == null || typeof raw === 'string') && (key === 'resmi' || key === 'semu')) return null;
  if (!/^\d{1,10}(,\d{1,3})?$/.test(s))
    throw new Error(kolom[key] + ' perlu angka m³ tanpa titik, maksimal 10 digit dan 3 desimal setelah koma.');
  const [m3, fraksi = ''] = s.split(',');
  return Number(m3) * 1000 + Number(fraksi.padEnd(3, '0'));
}
export function hitung(d: Isian) {
  const masuk = liter(d.masuk, 'masuk')!;
  const transfer = liter(d.transfer, 'transfer')!;
  const meter = liter(d.meter, 'meter')!;
  const nonmeter = liter(d.nonmeter, 'nonmeter')!;
  const resmi = liter(d.resmi, 'resmi');
  const semu = liter(d.semu, 'semu');
  if (d.jenis === 'Sistem' && transfer !== 0)
    throw new Error('Transfer antarunit dalam satu sistem harus nol di batas sistem.');
  const input = masuk - transfer;
  if (input <= 0) throw new Error('Volume masuk bersih harus lebih besar dari nol. Periksa meter masuk dan transfer.');
  const tagih = meter + nonmeter;
  const nrw = input - tagih;
  if (nrw < 0) throw new Error('Volume tertagih melebihi pasokan bersih. Periksa periode, wilayah dan satuan.');
  if ((resmi ?? 0) + (semu ?? 0) > nrw)
    throw new Error('Rincian melebihi volume NRW. Periksa nilai konsumsi resmi dan kehilangan nonfisik.');
  const hilang = resmi === null ? null : nrw - resmi;
  const fisik = hilang === null || semu === null ? null : hilang - semu;
  return { masuk, transfer, meter, nonmeter, input, tagih, nrw, resmi, semu, hilang, fisik, rasio: persen(nrw, input) };
}
function teks(s: unknown) {
  return typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
}
export function validasi(raw: unknown, akhir = sekarang()): Isian {
  if (!raw || typeof raw !== 'object') throw new Error('Isian belum lengkap.');
  const r = raw as Record<string, unknown>;
  const jenis = teks(r.jenis),
    wilayah = teks(r.wilayah),
    bulan = teks(r.bulan),
    acuan = teks(r.acuan);
  if (!jenisArea.some((j) => j === jenis)) throw new Error('Pilih Sistem, Cabang atau DMA.');
  if (!wilayah || wilayah.length > 100) throw new Error('Isi nama wilayah hingga 100 karakter.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan) || bulan < '1900-01' || bulan > akhir)
    throw new Error('Gunakan bulan YYYY-MM yang sudah berjalan atau berlalu.');
  if (!acuan || acuan.length > 250) throw new Error('Isi referensi meter dan rekap tagihan, maksimal 250 karakter.');
  const d = { jenis, wilayah, bulan, acuan } as Isian;
  for (const key of volume) {
    const v = liter(r[key], key);
    d[key] = v == null ? '' : String(v / 1000).replace('.', ',');
  }
  hitung(d);
  return d;
}
export function rekap(data: Isian[]) {
  if (!data.length) return null;
  const bulan = new Set<string>();
  let input = 0,
    nrw = 0;
  for (const d of data) {
    if (area(d) !== area(data[0]) || bulan.has(d.bulan))
      throw new Error('Pilih satu wilayah dengan bulan yang berbeda.');
    bulan.add(d.bulan);
    const h = hitung(d);
    input += h.input;
    nrw += h.nrw;
  }
  return { input, nrw, rasio: persen(nrw, input) };
}

// Selisih poin persentase dibulatkan sekali setelah mengurangkan rasio asli.
export function perubahanPoin(h: ReturnType<typeof hitung>, lalu: ReturnType<typeof hitung>) {
  const pembilang = BigInt(h.nrw) * BigInt(lalu.input) - BigInt(lalu.nrw) * BigInt(h.input);
  const penyebut = BigInt(h.input) * BigInt(lalu.input);
  const mutlak = pembilang < 0n ? -pembilang : pembilang;
  const nilai = Number((mutlak * 20000n + penyebut) / (2n * penyebut)) / 100;
  return pembilang < 0n && nilai ? -nilai : nilai;
}

export function bandingkan(list: Laporan[], pilihan: Isian) {
  const bulanLalu = geser(pilihan.bulan, -1);
  const lingkup = list.filter((r) => r.data.jenis === pilihan.jenis);
  const lalu = new Map(lingkup.filter((r) => r.data.bulan === bulanLalu).map(({ data }) => [area(data), data]));
  return lingkup.filter((r) => r.data.bulan === pilihan.bulan).map(({ data }) => {
    const h = hitung(data);
    const sebelum = lalu.get(area(data));
    return { data, h, delta: sebelum ? perubahanPoin(h, hitung(sebelum)) : null };
  }).sort((a, b) => b.h.nrw / b.h.input - a.h.nrw / a.h.input || b.h.nrw - a.h.nrw);
}
