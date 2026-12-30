import test from 'node:test';
import assert from 'node:assert/strict';
import { bandingkan, hitung, validasi, rekap, persen, sekarang, geser, kunci } from '../../../api/_lib/neraca.ts';
import { moduleForPath, halamanAwal } from '../src/lib/access.ts';

const data = {
  jenis: 'Cabang',
  wilayah: 'Praya',
  bulan: '2025-12',
  masuk: '228600',
  transfer: '8600',
  meter: '166120',
  nonmeter: '640',
  resmi: '1980',
  semu: '10450',
  acuan: 'Uji meter dan DRD',
};
test('NRW dihitung dari volume bersih, termasuk konsumsi resmi tak tertagih', () => {
  const h = hitung(validasi(data));
  assert.equal(h.input, 220000000);
  assert.equal(h.tagih, 166760000);
  assert.equal(h.nrw, 53240000);
  assert.equal(h.rasio, 24.2);
  assert.equal(h.hilang, 51260000);
  assert.equal(h.fisik, 40810000);
  assert.equal(h.fisik! + h.semu! + h.resmi! + h.tagih, h.input);
});
test('Data opsional tidak berubah menjadi nol', () => {
  const h = hitung({ ...data, resmi: '', semu: '' });
  assert.equal(h.rasio, 24.2);
  assert.equal(h.hilang, null);
  assert.equal(h.fisik, null);
  assert.equal(hitung({ ...data, semu: '' }).fisik, null);
  assert.equal(hitung({ ...data, resmi: '0', semu: '0' }).fisik, h.nrw);
});
const kecil = { ...data, masuk: '0,3', meter: '0,1', nonmeter: '0,2', transfer: '0', semu: '', resmi: '' };
test('Presisi liter dan pembulatan 2 desimal, batas 0 dan 100%', () => {
  assert.equal(hitung(kecil).nrw, 0);
  assert.equal(hitung({ ...kecil, meter: '0', nonmeter: '0' }).rasio, 100);
  assert.equal(hitung(validasi({ ...kecil, masuk: 0.301 })).nrw, 1);
  assert.equal(persen(1, 3), 33.33);
  assert.equal(persen(1, 20000), 0.01);
});
test('Tolak volume mustahil, kosong, ambigu dan bulan di luar rentang', () => {
  for (const patch of [
    { masuk: 0 },
    { masuk: null },
    { transfer: '' },
    { transfer: data.masuk },
    { meter: -1 },
    { meter: '2.000' },
    { meter: '0,1234' },
    { meter: '500000' },
    { semu: '53240' },
    { resmi: '60000' },
    { bulan: '2025-13' },
    { bulan: '2031-01' },
    { wilayah: ' ' },
    { jenis: 'Sistem' },
    { acuan: '' },
  ])
    assert.throws(() => validasi({ ...data, ...patch }, '2025-12'));
});
test('Rekap memakai rasio jumlah volume, tanpa rata-rata persentase atau hitung ganda', () => {
  const besar = { ...kecil, bulan: '2026-01', masuk: '2,7', meter: '0', nonmeter: '0' };
  assert.equal(rekap([kecil, besar])?.rasio, 90);
  assert.equal(rekap([]), null);
  assert.throws(() => rekap([kecil, kecil]));
  assert.throws(() => rekap([kecil, { ...besar, jenis: 'DMA' }]));
  assert.equal(kunci(data), kunci(validasi({ ...data, wilayah: ' PRAYA ' })));
});
test('Pergantian bulan WITA dan hak menu', () => {
  assert.equal(sekarang(new Date('2025-12-31T16:00:00Z')), '2026-01');
  assert.equal(geser('2026-01', -1), '2025-12');
  assert.equal(moduleForPath('/nrw'), 'nrw');
  assert.equal(
    halamanAwal((m) => m === 'nrw'),
    '/nrw',
  );
});

test('perbandingan hanya sesama DMA sebulan, tanpa mengganti bulan kosong dengan nol', () => {
  const zona = { ...data, jenis: 'DMA', masuk: '300', meter: '200', nonmeter: '0', transfer: '0', resmi: '', semu: '' };
  const daftar = [data, zona, { ...zona, wilayah: 'Kopang', meter: '135' },
    { ...zona, bulan: '2025-11', meter: '100' }, { ...zona, wilayah: 'Kopang', bulan: '2025-10' }];
  const hasil = bandingkan(daftar.map((d) => ({ data: d, versi: 1, petugas: 'Uji', waktu: '' })), zona);
  assert.equal(hasil.length, 2);
  assert.equal(hasil[0].data.wilayah, 'Kopang');
  assert.equal(hasil[0].delta, null);
  assert.equal(hasil[1].h.fisik, null);
  assert.equal(hasil[1].h.hilang, null);
  assert.equal(hasil[1].delta, -33.33);
});
