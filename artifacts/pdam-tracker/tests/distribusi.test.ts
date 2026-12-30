import { ringkasan } from '../src/pages/produksi/ringkasan.ts';
import { grupTv, perubahanBak } from '../src/lib/distribusi-tv.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  awalTampil,
  cmKeMeter,
  BAR_PER_METER, dariBar, keBar, volumeBak,
  rekomendasi, ketidakcocokan,
  meterKeCmTeks,
  daftarSpam,
  diagnosa,
  neraca,
  pasokanBak,
  perkiraanBatas,
  produksiSumber,
  simulasiValve,
  valveDariKodePeta,
  wilayahSemuaBak,
  jadwalUkurSumber,
  umurCatatanSumber,
  statusBak,
  statusSumber,
  pelangganValve,
  type Bak,
  type DistribusiState,
  type Pembacaan,
  type Sumber,
  type SumberInput,
  type Valve,
  type Zona,
} from '../src/lib/distribusi.ts';

const JAM = 3600000;
const bak: Bak = { id: 1, nama: 'Bak A', spam: 'SPAM A', tinggi: 6, luasDasar: 100, batasBawah: 2, batasAtas: 5, satuanTekanan: 'bar', targetTahan: 6, lat: null, lng: null, isDemo: false };
const sumber: Sumber = { id: 1, nama: 'Sumber A', jenis: 'mata_air', kapasitas: 20, ambangWaspada: 70, lat: null, lng: null, bakIds: [1], isDemo: false };
const valve = (id: number, bakId = 1): Valve => ({ id, bakId, nama: 'Valve ' + id, putaranPenuh: 20, ambangWaspada: 50, kodePeta: null, isDemo: false });
const zona: Zona[] = [
  { kodeWilayah: 'W1', valveId: 1, isDemo: false },
  { kodeWilayah: 'W2', valveId: 2, isDemo: false },
];
const debit = (id: number, t: number, q: number, sumberId = 1): SumberInput => ({
  id, sumberId, waktu: new Date(t).toISOString(), debit: q, catatan: null, petugas: 'uji', isDemo: false, bisaEdit: false, edit: null,
});
const baca = (id: number, t: number, tinggi: number, bakId = 1): Pembacaan => ({
  id, bakId, waktu: new Date(t).toISOString(), tinggi, tekanan: null, catatan: null, petugas: 'uji', isDemo: false, bisaEdit: false, edit: null,
});
const dekat = (a: number, b: number, pesan?: string) => assert.ok(Math.abs(a - b) < 1e-6, pesan ?? a + ' != ' + b);

test('statusBak: batas kritis, rendah, normal, hampir penuh', () => {
  assert.equal(statusBak(bak, 0.99).label, 'Kritis');
  assert.equal(statusBak(bak, 1).label, 'Rendah');
  assert.equal(statusBak(bak, 1.99).tingkat, 'waspada');
  assert.equal(statusBak(bak, 2).label, 'Normal');
  assert.equal(statusBak(bak, 5).label, 'Normal');
  assert.equal(statusBak(bak, 5.01).label, 'Hampir penuh');
});

test('statusSumber: mati, turun, normal tepat di ambang', () => {
  assert.deepEqual(statusSumber(sumber, 0), { label: 'Mati', tingkat: 'terganggu' });
  assert.equal(statusSumber(sumber, 11).label, 'Turun');
  assert.equal(statusSumber(sumber, 14).label, 'Normal');
  assert.equal(statusSumber(sumber, 13.99).label, 'Turun');
});

test('neraca: laju, arah, dan jam sampai batas', () => {
  assert.equal(neraca(bak, baca(2, 0, 3), null), null);
  const turun = neraca(bak, baca(2, 2 * JAM, 3), baca(1, 0, 3.72))!;
  dekat(turun.dv, -72);
  dekat(turun.laju, -10);
  assert.equal(turun.arah, 'turun');
  dekat(turun.jamSampaiBatas!, 300 / 36);
  dekat(turun.jamSampaiAmbang!, 100 / 36);
  const naik = neraca(bak, baca(2, 2 * JAM, 3.72), baca(1, 0, 3))!;
  assert.equal(naik.arah, 'naik');
  dekat(naik.jamSampaiBatas!, 228 / 36);
  dekat(naik.jamSampaiAmbang!, 128 / 36);
  assert.equal(neraca(bak, baca(2, 2 * JAM, 5.5), baca(1, 0, 5.2))!.jamSampaiAmbang, null);
  assert.equal(neraca(bak, baca(2, 2 * JAM, 1.5), baca(1, 0, 1.9))!.jamSampaiAmbang, null);
  const stabil = neraca(bak, baca(2, 2 * JAM, 3), baca(1, 0, 3))!;
  assert.equal(stabil.arah, 'stabil');
  assert.equal(stabil.jamSampaiBatas, null);
  assert.equal(stabil.jamSampaiAmbang, null);
});

test('diagnosa: valve normal, waspada, tertutup, belum diisi', () => {
  const d = diagnosa(bak, 3, [valve(1), valve(2), valve(3), valve(4)], new Map([[1, 10], [2, 5], [3, 0], [4, null]]), zona);
  assert.equal(d.bakStatus?.label, 'Normal');
  assert.deepEqual(d.valves.map((v) => v.tingkat), ['normal', 'waspada', 'terganggu', 'normal']);
  assert.deepEqual(d.valves.map((v) => v.bukaanPct), [50, 25, 0, null]);
  assert.equal(d.valves[3].alasan, 'Putaran valve belum diisi');
  assert.equal(d.perWilayah.get('W1'), 'normal');
  assert.equal(d.perWilayah.get('W2'), 'waspada');
});

test('diagnosa: bak rendah dan kritis turun ke semua zona', () => {
  const rendah = diagnosa(bak, 1.5, [valve(1), valve(2)], new Map([[1, 20], [2, 5]]), zona);
  assert.deepEqual(rendah.valves.map((v) => v.tingkat), ['waspada', 'waspada']);
  assert.deepEqual(rendah.valves.map((v) => v.tingkatValve), ['normal', 'waspada']);
  assert.equal(rendah.valves[0].alasan, 'Tinggi air bak rendah');
  assert.match(rendah.valves[1].alasan, /dan tinggi air bak rendah$/);
  const kritis = diagnosa(bak, 0.5, [valve(1)], new Map([[1, 20]]), zona);
  assert.equal(kritis.valves[0].tingkat, 'terganggu');
  assert.equal(kritis.perWilayah.get('W1'), 'terganggu');
});

test('diagnosa: sumber turun membuat zona waspada walau bak dan valve normal', () => {
  const state = { sumber: [sumber], sumberTerakhir: [debit(1, 0, 11)] };
  const pasokan = pasokanBak(state, 1);
  assert.equal(pasokan.tingkat, 'waspada');
  assert.equal(pasokan.alasan, 'debit Sumber A turun');
  const d = diagnosa(bak, 3.34, [valve(1)], new Map([[1, 10]]), zona, pasokan);
  assert.equal(d.valves[0].tingkatValve, 'normal');
  assert.equal(d.valves[0].tingkat, 'waspada');
  assert.equal(d.valves[0].alasan, 'Pasokan bak berkurang: debit Sumber A turun');
  assert.equal(pasokanBak({ sumber: [sumber], sumberTerakhir: [debit(1, 0, 0)] }, 1).alasan, 'Sumber A mati');
  assert.equal(pasokanBak(state, 2).tingkat, 'normal');
});

test('diagnosa: hanya valve milik bak yang dihitung', () => {
  const d = diagnosa(bak, 3, [valve(1), valve(9, 2)], new Map([[1, 10], [9, 0]]), zona);
  assert.deepEqual(d.valves.map((v) => v.valve.id), [1]);
});

test('pelangganValve: polygon mengambil hitungan unik dan valve lain memakai wilayah', () => {
  const state: Pick<DistribusiState, 'zona' | 'areaValve' | 'pelangganAreaValve'> = {
    zona: [
      { kodeWilayah: 'W1', valveId: 1, isDemo: false },
      { kodeWilayah: 'W2', valveId: 1, isDemo: false },
      { kodeWilayah: 'W2', valveId: 2, isDemo: false },
      { kodeWilayah: 'W3', valveId: 2, isDemo: false },
      { kodeWilayah: 'W4', valveId: 3, isDemo: false },
    ],
    areaValve: [
      { areaId: 10, valveId: 1, nama: 'Zona layanan A', jenis: 'zona', pelanggan: 50 },
      { areaId: 11, valveId: 3, nama: 'Zona layanan kosong', jenis: 'zona', pelanggan: 0 },
    ],
    pelangganAreaValve: [{ valveId: 1, kodeWilayah: 'W1', jumlah: 50 }],
  };
  const hasil = pelangganValve(state, new Map([['W1', 100], ['W2', 20], ['W3', 15], ['W4', 80]]));

  assert.deepEqual(hasil.get(1), {
    sumber: 'area',
    jumlah: 50,
    perWilayah: new Map([['W1', 50]]),
    areas: [{ areaId: 10, valveId: 1, nama: 'Zona layanan A', jenis: 'zona', pelanggan: 50 }],
  });
  assert.deepEqual(hasil.get(2), {
    sumber: 'wilayah',
    jumlah: 35,
    perWilayah: new Map([['W2', 20], ['W3', 15]]),
    areas: [],
  });
  assert.equal(hasil.get(3)?.sumber, 'area');
  assert.equal(hasil.get(3)?.jumlah, 0);
  assert.deepEqual(hasil.get(3)?.perWilayah, new Map());
});

test('pelangganValve: array polygon yang belum tersedia tetap memakai fallback wilayah', () => {
  const hasil = pelangganValve(
    { zona: [{ kodeWilayah: 'W1', valveId: 1, isDemo: false }] } as Pick<DistribusiState, 'zona' | 'areaValve' | 'pelangganAreaValve'>,
    new Map([['W1', 7]]),
  );
  assert.equal(hasil.get(1)?.sumber, 'wilayah');
  assert.equal(hasil.get(1)?.jumlah, 7);
});

test('produksiSumber: debit tetap satu hari = debit x 86,4', () => {
  const awal = new Date(2026, 0, 10).getTime();
  const p = produksiSumber(sumber, [debit(1, awal, 17.5)], awal, awal + 24 * JAM);
  dekat(p.total, 1512);
  dekat(p.jam, 24);
  assert.equal(p.hari.length, 1);
  assert.equal(p.hari[0].tanggal, '2026-01-10');
  dekat(p.rata!, 17.5);
  assert.equal(p.jumlahCatatan, 1);
});

test('produksiSumber: debit berubah, mati, dan menyala lagi', () => {
  const awal = new Date(2026, 0, 10).getTime();
  const p = produksiSumber(
    sumber,
    [debit(1, awal, 20), debit(2, awal + 6 * JAM, 0), debit(3, awal + 12 * JAM, 10), debit(9, awal, 99, 2)],
    awal,
    awal + 24 * JAM,
  );
  dekat(p.total, 20 * 3.6 * 6 + 10 * 3.6 * 12);
  dekat(p.jamMati, 6);
  dekat(p.jamTurun, 12);
  assert.equal(p.kaliMati, 1);
  assert.equal(p.min, 0);
  assert.equal(p.max, 20);
  dekat(p.jedaTerpanjang, 12);
  assert.equal(p.jumlahCatatan, 3);
});

test('produksiSumber: catatan sebelum rentang berlaku di awal rentang, waktu tanpa catatan tidak dihitung', () => {
  const awal = new Date(2026, 0, 10).getTime();
  const sebelum = produksiSumber(sumber, [debit(1, awal - 5 * JAM, 10)], awal, awal + 24 * JAM);
  dekat(sebelum.total, 10 * 3.6 * 24);
  assert.equal(sebelum.jumlahCatatan, 0);
  const tengah = produksiSumber(sumber, [debit(1, awal + 12 * JAM, 10)], awal, awal + 24 * JAM);
  dekat(tengah.total, 10 * 3.6 * 12);
  dekat(tengah.jam, 12);
  const kosong = produksiSumber(sumber, [], awal, awal + 24 * JAM);
  assert.equal(kosong.total, 0);
  assert.equal(kosong.rata, null);
  assert.equal(kosong.min, null);
});

test('produksiSumber: dibagi per hari dan per bulan pada tengah malam lokal', () => {
  const awal = new Date(2026, 0, 31, 12).getTime();
  const p = produksiSumber(sumber, [debit(1, awal, 10)], awal, awal + 24 * JAM);
  assert.deepEqual(p.hari.map((h) => h.tanggal), ['2026-01-31', '2026-02-01']);
  dekat(p.hari[0].m3, 432);
  dekat(p.hari[1].m3, 432);
  assert.deepEqual(p.bulan.map((b) => b.bulan), ['2026-01', '2026-02']);
  dekat(p.bulan[0].m3 + p.bulan[1].m3, p.total);
});

test('daftarSpam: bak dikelompokkan per nama SPAM, tanpa nama di urutan akhir', () => {
  const state: DistribusiState = {
    sumber: [{ ...sumber, bakIds: [1, 3] }],
    sumberArsip: [],
    sumberInputs: [],
    sumberTerakhir: [],
    bak: [{ ...bak, id: 2, nama: 'Bak Z', spam: null }, bak, { ...bak, id: 3, nama: 'Bak C', spam: 'SPAM B', isDemo: true }],
    valves: [],
    valvesArsip: [],
    zona: [],
    areaValve: [],
    pelangganAreaValve: [],
    pembacaan: [],
    valveInputs: [],
    pembacaanTerakhir: [],
    valveTerakhir: [],
  };
  const s = daftarSpam(state);
  assert.deepEqual(s.map((x) => x.nama), ['SPAM A', 'SPAM B', 'Belum masuk SPAM']);
  assert.deepEqual(s.map((x) => x.sumber.length), [1, 1, 0]);
  assert.deepEqual(s.map((x) => x.isDemo), [false, true, false]);
  assert.equal(s[2].bernama, false);
});

test('awalTampil: grafik dimulai dekat catatan pertama bila data baru sedikit', () => {
  const awal = 0, akhir = 30 * 24 * JAM;
  assert.equal(awalTampil(awal, akhir, []), awal);
  assert.equal(awalTampil(awal, akhir, [2 * 24 * JAM]), awal);
  assert.equal(awalTampil(awal, akhir, [-JAM, 28 * 24 * JAM]), awal);
  const t = awalTampil(awal, akhir, [28 * 24 * JAM]);
  assert.ok(t > awal && t < 28 * 24 * JAM);
});

test('perkiraanBatas: dihitung dari waktu pembacaan, bukan dari sekarang', () => {
  const naik = neraca(bak, baca(2, 2 * JAM, 3.72), baca(1, 0, 3))!;
  const target = 2 * JAM + (228 / 36) * JAM;
  const p = perkiraanBatas(naik, baca(2, 2 * JAM, 3.72).waktu, 3 * JAM)!;
  dekat(p.waktu, target);
  assert.equal(p.lewat, false);
  assert.match(p.jam, /^\d{2}[.:]\d{2}$/);
  assert.equal(perkiraanBatas(naik, baca(2, 2 * JAM, 3.72).waktu, target + 1)!.lewat, true);
  assert.equal(perkiraanBatas(naik, baca(2, 2 * JAM, 3.72).waktu, 30 * 24 * JAM)!.hariIni, false);
  const stabil = neraca(bak, baca(2, 2 * JAM, 3), baca(1, 0, 3))!;
  assert.equal(perkiraanBatas(stabil, baca(2, 2 * JAM, 3).waktu, 0), null);
  assert.equal(perkiraanBatas(null, baca(2, 0, 3).waktu, 0), null);
  dekat(perkiraanBatas(naik, baca(2, 2 * JAM, 3.72).waktu, 0, 'ambang')!.waktu, 2 * JAM + (128 / 36) * JAM);
});

test('tinggi air: cm dari petugas diubah ke meter dan sebaliknya', () => {
  assert.equal(cmKeMeter('334'), 3.34);
  assert.equal(cmKeMeter(' 334,5 '), 3.345);
  assert.equal(cmKeMeter('0'), 0);
  assert.equal(cmKeMeter('29'), 0.29);
  for (const s of ['', '  ', 'abc', '-5', '3,3,4', '1e3', '12cm']) assert.ok(Number.isNaN(cmKeMeter(s)), s);
  assert.equal(meterKeCmTeks(3.34), '334');
  assert.equal(meterKeCmTeks(0.29), '29');
  assert.equal(meterKeCmTeks(3.345), '334,5');
  for (const m of [0, 0.01, 0.29, 1.15, 2.5, 3.34, 5.99, 6]) assert.equal(cmKeMeter(meterKeCmTeks(m)), m);
});

test('jadwalUkurSumber: batas terlambat mengikuti selang catatan sumber itu sendiri', () => {
  const HARI = 24 * JAM;
  const ukur = (sumberId: number, ...t: number[]) => t.map((x) => ({ sumberId, waktu: new Date(x).toISOString() }));
  // Belum cukup catatan: anggap tiga kali sebulan.
  assert.deepEqual(jadwalUkurSumber([], 1), { selang: null, batas: 10 * HARI });
  assert.equal(jadwalUkurSumber(ukur(1, 0, 10 * HARI), 1).selang, null);
  // Tiga kali sebulan.
  const sepuluh = jadwalUkurSumber(ukur(1, 0, 10 * HARI, 20 * HARI), 1);
  assert.equal(sepuluh.selang, 10 * HARI);
  assert.equal(sepuluh.batas, 15 * HARI);
  // Harian, dengan satu jeda panjang yang tidak menggeser median, dan sumber lain diabaikan.
  const harian = jadwalUkurSumber([...ukur(1, 0, HARI, 2 * HARI, 9 * HARI, 10 * HARI, 11 * HARI), ...ukur(2, 0, 30 * HARI, 60 * HARI)], 1);
  assert.equal(harian.selang, HARI);
  assert.equal(harian.batas, 1.5 * HARI);
  // Hanya lima selang terakhir: dulu sepuluh harian, sekarang tiap jam.
  const jam = jadwalUkurSumber(ukur(1, 0, 10 * HARI, 20 * HARI, 20 * HARI + JAM, 20 * HARI + 2 * JAM, 20 * HARI + 3 * JAM, 20 * HARI + 4 * JAM, 20 * HARI + 5 * JAM), 1);
  assert.equal(jam.selang, JAM);
  assert.equal(jam.batas, 1.5 * JAM);
  // Catatan rapat tidak membuat batas di bawah satu jam; waktu kembar dihitung sekali.
  assert.equal(jadwalUkurSumber(ukur(1, 0, 0, 60000, 120000, 180000), 1).batas, JAM);

  const w = new Date(0).toISOString();
  assert.equal(umurCatatanSumber(w, sepuluh, 15 * HARI).terlambat, false);
  assert.equal(umurCatatanSumber(w, sepuluh, 15 * HARI + 1).terlambat, true);
  assert.equal(umurCatatanSumber(w, sepuluh, 6 * HARI).teks, '6 hari lalu');
  assert.equal(umurCatatanSumber(w, sepuluh, 1000).teks, 'baru saja');
});

test('simulasi valve dari peta: kaitan kode dan dampak pengandaian putaran ke zona', () => {
  const v1 = { ...valve(1), kodePeta: 'TRD-TN2A-VLV-0012' };
  const v2 = valve(2);
  const catat = (id: number, valveId: number, putaran: number) => ({
    id, valveId, waktu: new Date(0).toISOString(), putaran, catatan: null, petugas: 'uji', isDemo: false, bisaEdit: false, edit: null,
  });
  const state: DistribusiState = {
    sumber: [], sumberArsip: [], sumberInputs: [], sumberTerakhir: [],
    bak: [bak],
    valves: [v1, v2],
    valvesArsip: [],
    zona,
    areaValve: [],
    pelangganAreaValve: [],
    pembacaan: [], valveInputs: [],
    pembacaanTerakhir: [baca(1, 0, 3)],
    valveTerakhir: [catat(1, 1, 20), catat(2, 2, 20)],
  };
  assert.equal(valveDariKodePeta(state.valves, ' trd-tn2a-vlv-0012 ')?.id, 1);
  assert.equal(valveDariKodePeta(state.valves, 'TRD-TN2A-VLV-0013'), null);
  assert.equal(valveDariKodePeta(state.valves, ''), null);
  assert.equal(valveDariKodePeta(state.valves, null), null);

  const tutup = simulasiValve(state, v1, 0)!;
  assert.equal(tutup.sebelum.tingkat, 'normal');
  assert.equal(tutup.sesudah.tingkat, 'terganggu');
  assert.deepEqual(tutup.sesudah.zona, ['W1']);
  assert.equal(tutup.berubah, true);
  assert.equal(simulasiValve(state, v1, 8)!.sesudah.tingkat, 'waspada');
  assert.equal(simulasiValve(state, v1, 20)!.berubah, false);

  // Pengandaian hanya mengubah zona valve itu, dan tidak mengubah catatan yang tersimpan.
  const andai = wilayahSemuaBak(state, new Map([[1, 0]]));
  assert.equal(andai.get('W1'), 'terganggu');
  assert.equal(andai.get('W2'), 'normal');
  assert.equal(wilayahSemuaBak(state).get('W1'), 'normal');
  assert.equal(state.valveTerakhir[0].putaran, 20);
});

test('kapasitas dikoreksi ke 300 cm tanpa memaksakan tren dari pembacaan 350 cm', () => {
  const b = { ...bak, tinggi: 3, batasAtas: 2.7, batasBawah: 0.6 };
  assert.equal(statusBak(b, 3.5).label, 'Melebihi kapasitas');
  assert.equal(statusBak(b, 0.7).label, 'Normal');
  assert.equal(statusBak(b, 0.45).label, 'Rendah');
  assert.equal(statusBak({ ...b, batasBawah: 0 }, 0).label, 'Kritis');
  assert.equal(neraca(b, baca(2, JAM, 1.7), baca(1, 0, 3.5)), null);
  assert.equal(neraca(b, baca(2, JAM, 1.7), baca(1, JAM, 1.6)), null);
  assert.equal(cmKeMeter('112,55'), 1.1255);
  assert.equal(meterKeCmTeks(1.1255), '112,55');
  assert.ok(Number.isNaN(cmKeMeter('112,555')));
});

const kondisiTv = (): DistribusiState => ({
  sumber: [], sumberArsip: [], sumberInputs: [], sumberTerakhir: [], bak: [bak],
  valves: [], valvesArsip: [], zona: [], areaValve: [], pelangganAreaValve: [],
  pembacaan: [], valveInputs: [], pembacaanTerakhir: [], valveTerakhir: [],
});

test('Mode TV menampung 100 valve, termasuk yang belum dicatat, tanpa duplikasi SPAM', () => {
  const data = kondisiTv();
  data.bak.push({ ...bak, id: 2 }, { ...bak, id: 3, spam: 'SPAM B' });
  data.valves = Array.from({ length: 100 }, (_, i) => valve(i + 1, 1 + i % 3));
  data.valveTerakhir = data.valves.slice(0, 99).map((v, i) => ({
    id: i + 1, valveId: v.id, waktu: new Date(0).toISOString(), putaran: i === 0 ? 0 : i === 1 ? 4 : 12,
    catatan: null, petugas: 'uji', isDemo: false, bisaEdit: false, edit: null,
  }));
  const grup = grupTv(data);
  assert.deepEqual(grup.map((g) => g.valves.length), [67, 33]);
  assert.deepEqual(grup[0].total, { terganggu: 1, waspada: 1, kosong: 1, normal: 64 });
  assert.deepEqual(grup[0].valves.slice(0, 3).map((v) => v.status), ['terganggu', 'waspada', 'kosong']);
  assert.equal(new Set(grup.flatMap((g) => g.valves.map((v) => v.valve.id))).size, 100);
});

test('popup hanya muncul pada pembaruan baru atau koreksi, termasuk dua bak bersamaan', () => {
  const data = kondisiTv();
  data.bak.push({ ...bak, id: 2 });
  const p = baca(1, JAM, 0.7);
  const q = baca(2, JAM, 1, 2);
  data.pembacaanTerakhir = [p, q];
  assert.equal(perubahanBak([p, q], data).length, 0);
  const edit = { oleh: 'Petugas', pada: new Date(2*JAM).toISOString(), sebelum: p };
  data.pembacaanTerakhir = [{ ...p, tinggi: 0.45, edit }, baca(3, 2*JAM, 1.35, 2)];
  const perubahan = perubahanBak([p, q], data);
  assert.deepEqual(perubahan.map((r) => [r.awal, r.baca.tinggi]), [[0.7, 0.45], [1, 1.35]]);
  assert.equal(perubahanBak(data.pembacaanTerakhir, data).length, 0);
});

test('peringatan kehilangan tidak memakai posisi valve yang dicatat setelah interval', () => {
  const data = kondisiTv();
  data.sumber = [sumber];
  data.sumberTerakhir = [debit(1, JAM, 20)];
  data.valves = [valve(1)];
  data.pembacaan = [baca(1, 2 * JAM, 3), baca(2, 3 * JAM, 3)];
  data.valveTerakhir = [{
    id: 1, valveId: 1, waktu: new Date(4 * JAM).toISOString(), putaran: 0, catatan: null, petugas: 'uji',
    isDemo: false, bisaEdit: false, edit: null,
  }];
  assert.equal(ketidakcocokan(data, bak, 5 * JAM), null);
  data.valveTerakhir[0].waktu = new Date(JAM).toISOString();
  assert.equal(ketidakcocokan(data, bak, 5 * JAM)?.judul, 'Air hilang sebelum atau di bak');
});

test('saran meminta data baru jika perkiraan batas bawah sudah terlewati', () => {
  const t = Date.now();
  const hasil = rekomendasi({ ...bak, targetTahan: 2, batasBawah: 1.2 }, baca(2, t - 4*JAM, 2.7),
    baca(1, t - 5*JAM, 3.2), [valve(1)], new Map([[1, 5]]), new Map());
  assert.equal(hasil.jenis, 'kurang-data');
  assert.equal(hasil.items.length, 0);
});

test('laporan SPAM tetap ditandai bila hanya catatan debit yang demo', () => {
  const data = kondisiTv();
  data.sumber = [sumber];
  data.sumberInputs = [{ ...debit(1, JAM, 10), isDemo: true }];
  assert.equal(daftarSpam(data)[0].isDemo, true);
});

test('bak 250 cm, luas 36 m², naik 50 cm dalam satu jam', () => {
  const b = { ...bak, tinggi: 2.5, luasDasar: 36, batasBawah: 0.5, batasAtas: 2 };
  const akhir = baca(2, JAM, cmKeMeter('120'));
  const n = neraca(b, akhir, baca(1, 0, cmKeMeter('70')))!;
  assert.equal(volumeBak(b, akhir.tinggi), '43,2');
  assert.equal(volumeBak(b, b.tinggi), '90');
  dekat(n.dv, 18);
  dekat(n.laju, 5);
  dekat(n.jamSampaiAmbang!, 1.6);
  dekat(n.jamSampaiBatas!, 2.6);
  assert.equal(perkiraanBatas(n, akhir.waktu, JAM, 'ambang')!.waktu, JAM + 96 * 60000);
  assert.equal(statusBak({ ...b, batasAtas: 2.5 }, 2.5).label, 'Penuh');
  assert.equal(statusBak(b, 2).label, 'Normal');
  assert.equal(statusBak(b, 2.01).label, 'Hampir penuh');
  assert.equal(volumeBak(b, 2.51), '–');
  assert.equal(volumeBak({ ...b, luasDasar: 0.5 }, 0.7), '0,35');
  assert.equal(volumeBak(b, 0), '0');
});

test('tekanan hidrostatik 70 cm dan konversi tekanan outlet', () => {
  const kg = { satuanTekanan: 'kg' as const };
  dekat(dariBar(cmKeMeter('70') * BAR_PER_METER, kg), 0.07);
  dekat(keBar(1, kg), 0.980665);
  dekat(dariBar(keBar(12.375, kg), kg), 12.375);
  dekat(keBar(1, bak), 1);
});

test('neraca menolak beda bak, data contoh tercampur, tinggi negatif dan luas nol', () => {
  const akhir = baca(2, JAM, 1.01);
  const awal = baca(1, 0, 1);
  assert.equal(neraca(bak, akhir, { ...awal, bakId: 8 }), null);
  assert.equal(neraca(bak, akhir, { ...awal, isDemo: true }), null);
  assert.equal(neraca(bak, akhir, { ...awal, tinggi: -1 }), null);
  assert.equal(neraca({ ...bak, luasDasar: 0 }, akhir, awal), null);
  assert.equal(neraca({ ...bak, luasDasar: 108 }, akhir, awal)?.arah, 'stabil');
});

test('dashboard produksi tidak menggandakan sumber bersama atau menebak debit yang kosong', () => {
  const a = { ...sumber, bakIds: [1, 2] };
  const b = { ...sumber, id: 2 };
  const catatan = debit(1, 12 * JAM, 10);
  const r = ringkasan({ sumber: [a, b], sumberInputs: [catatan], sumberTerakhir: [catatan] }, 1, 24 * JAM);
  assert.equal(r.volume, 432);
  assert.equal(r.debit, 10);
  assert.equal(r.jam, 12);
  assert.equal(r.terukur, 1);
  assert.equal(r.periksa, 2);
  assert.equal(r.rows[0].s.id, 2);
});
