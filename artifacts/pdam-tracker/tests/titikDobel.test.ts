import test from 'node:test';
import assert from 'node:assert/strict';
import { cariTitikDobel, BATAS_MASSAL } from '../src/lib/titikDobel.ts';

const p = (kode: string, lat: number, lng: number, wil = '0701', alamat = 'Jl. A', flag: string[] = []) => ({
  kode_pelanggan: kode,
  nama_pelanggan: `Nama ${kode}`,
  alamat,
  kode_kecamatan: wil.slice(0, 2),
  kode_wilayah: wil,
  nama_wilayah: wil,
  latitude: lat,
  longitude: lng,
  flag_reasons: flag,
});
// 1 m ke utara kira-kira 0,000009 derajat.
const M = 1 / 110540;

test('titik dobel: koordinat persis sama dalam satu dekade', () => {
  const h = cariTitikDobel([p('b', -8.7, 116.3), p('a', -8.7, 116.3), p('c', -8.71, 116.3)]);
  assert.equal(h.length, 1);
  assert.deepEqual(h[0].anggota.map((x) => x.kode_pelanggan), ['a', 'b']);
  assert.equal(h[0].kategori, 'satu_dekade');
  assert.equal(h[0].persis, true);
  assert.equal(h[0].rentangM, 0);
  assert.equal(h[0].alamatSama, true);
});

test('titik dobel: beda dekade dan alamat berbeda', () => {
  const h = cariTitikDobel([p('a', -8.7, 116.3, '0701', 'Jl. A'), p('b', -8.7, 116.3, '0705', 'Jl. B')]);
  assert.equal(h[0].kategori, 'beda_dekade');
  assert.deepEqual(h[0].wilayah, ['0701', '0705']);
  assert.equal(h[0].alamatSama, false);
});

test('titik dobel: hampir sama dalam 2 m ikut, di luar 2 m tidak', () => {
  const dekat = cariTitikDobel([p('a', -8.7, 116.3), p('b', -8.7 + 1.5 * M, 116.3)]);
  assert.equal(dekat.length, 1);
  assert.equal(dekat[0].persis, false);
  assert.ok(Math.abs(dekat[0].rentangM - 1.5) < 0.01);
  assert.equal(cariTitikDobel([p('a', -8.7, 116.3), p('b', -8.7 + 2.5 * M, 116.3)]).length, 0);
});

test('titik dobel: pasangan di dua sisi batas petak tetap ketemu', () => {
  for (let i = 0; i < 40; i++) {
    const lat = -8.7 + i * 0.37 * M;
    assert.equal(cariTitikDobel([p('a', lat, 116.3), p('b', lat + 1.9 * M, 116.3)]).length, 1, `geser ${i}`);
  }
});

test('titik dobel: titik estimasi, koordinat kosong, dan 0,0 dilewati', () => {
  const h = cariTitikDobel([
    p('a', -8.7, 116.3, '0701', 'x', ['Belum ada titik GPS']),
    p('b', -8.7, 116.3),
    p('c', 0, 0),
    p('d', 0, 0),
    p('e', NaN, 116.3),
    p('f', NaN, 116.3),
  ]);
  assert.equal(h.length, 0);
});

test('titik dobel: satu titik dipakai banyak pelanggan masuk kategori massal dan diurutkan pertama', () => {
  const banyak = Array.from({ length: BATAS_MASSAL }, (_, i) => p(`m${i}`, -8.6, 116.2, i % 2 ? '0701' : '0702'));
  const h = cariTitikDobel([p('a', -8.7, 116.3), p('b', -8.7, 116.3), ...banyak]);
  assert.equal(h.length, 2);
  assert.equal(h[0].kategori, 'massal');
  assert.equal(h[0].anggota.length, BATAS_MASSAL);
});
