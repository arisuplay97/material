import assert from 'node:assert/strict';
import test from 'node:test';
import {
  batasiUkuranCetak,
  bingkaiPetaMm,
  intervalGridBagus,
  meterPerPiksel,
  panjangSkalaBagus,
  penyebutSkala,
  ukuranHalamanMm,
  ukuranHalamanPiksel,
} from '../src/lib/cetakPeta.ts';

test('ukuran kertas mengikuti orientasi dan DPI', () => {
  assert.deepEqual(ukuranHalamanMm('A4', 'landscape'), { lebar: 297, tinggi: 210 });
  assert.deepEqual(ukuranHalamanPiksel('A4', 'landscape', 300), { lebar: 3508, tinggi: 2480 });
});

test('A1 300 DPI diturunkan menjadi 150 DPI bila melewati batas WebGL', () => {
  const hasil = batasiUkuranCetak('A1', 'landscape', 300, { lebar: 8192, tinggi: 8192 });
  assert.equal(hasil.dpi, 150);
  assert.equal(hasil.dikurangi, true);
  assert.deepEqual(hasil.ukuran, { lebar: 4967, tinggi: 3508 });
});

test('bingkai peta menyediakan ruang untuk kop dan catatan', () => {
  const denganKop = bingkaiPetaMm({
    kertas: 'A4',
    orientasi: 'portrait',
    tampilkanKop: true,
    catatan: 'Catatan lapangan',
  });
  const tanpaKop = bingkaiPetaMm({
    kertas: 'A4',
    orientasi: 'portrait',
    tampilkanKop: false,
    catatan: '',
  });
  assert.equal(denganKop.lebar, 186);
  assert.ok(denganKop.y > tanpaKop.y);
  assert.ok(denganKop.tinggi < tanpaKop.tinggi);
});

test('skala dan grid memilih interval yang mudah dibaca', () => {
  assert.equal(panjangSkalaBagus(2, 1000), 250);
  assert.equal(intervalGridBagus(0.24), 0.05);
  assert.equal(penyebutSkala(2, 300), 23622);
  assert.ok(meterPerPiksel(-8.7, 12) > 0);
});
