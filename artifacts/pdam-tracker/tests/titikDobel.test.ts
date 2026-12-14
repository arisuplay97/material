import test from 'node:test';
import assert from 'node:assert/strict';
import { batasiCakupan, cariTitikDobel, judulDobel, ringkasDobel, BATAS_MASSAL } from '../src/lib/titikDobel.ts';

const p = (kode: string, lat: number, lng: number, wil = '0701', alamat = 'Jl. A', dobel = true) => ({
  kode_pelanggan: kode,
  nama_pelanggan: `Nama ${kode}`,
  alamat,
  kode_kecamatan: wil.slice(0, 2),
  kode_wilayah: wil,
  nama_wilayah: wil,
  latitude: lat,
  longitude: lng,
  colocation_anomaly: dobel ? 'Titik koordinat dipakai di 2 wilayah berbeda' : null,
});

test('titik dobel: koordinat sama beda dekade jadi satu kelompok, urut kode pelanggan', () => {
  const h = cariTitikDobel([p('b', -8.7, 116.3, '0705', 'Jl. B'), p('a', -8.7, 116.3, '0701', 'Jl. A'), p('c', -8.71, 116.3)]);
  assert.equal(h.length, 1);
  assert.deepEqual(h[0].anggota.map((x) => x.kode_pelanggan), ['a', 'b']);
  assert.equal(h[0].kategori, 'beda_dekade');
  assert.deepEqual(h[0].wilayah, ['0701', '0705']);
  assert.equal(h[0].persis, true);
  assert.equal(h[0].rentangM, 0);
  assert.equal(h[0].alamatSama, false);
});

test('titik dobel: pelanggan tanpa tanda peta tidak ikut', () => {
  const h = cariTitikDobel([p('a', -8.7, 116.3, '0701', 'x', false), p('b', -8.7, 116.3, '0701', 'x', false)]);
  assert.equal(h.length, 0);
});

test('titik dobel: dikelompokkan per 5 angka desimal, sama dengan peta', () => {
  const satu = cariTitikDobel([p('a', -8.700001, 116.3, '0701'), p('b', -8.700004, 116.3, '0705')]);
  assert.equal(satu.length, 1);
  assert.equal(satu[0].persis, false);
  assert.ok(satu[0].rentangM > 0.2 && satu[0].rentangM < 0.5);
  assert.equal(cariTitikDobel([p('a', -8.70001, 116.3, '0701'), p('b', -8.70003, 116.3, '0705')]).length, 0);
});

test('titik dobel: koordinat tidak sah dilewati', () => {
  assert.equal(cariTitikDobel([p('a', NaN, 116.3), p('b', NaN, 116.3, '0705')]).length, 0);
});

test('titik dobel: 10 pelanggan atau lebih masuk kategori massal dan diurutkan pertama', () => {
  const banyak = Array.from({ length: BATAS_MASSAL }, (_, i) => p(`m${i}`, -8.6, 116.2, i % 2 ? '0701' : '0702'));
  const h = cariTitikDobel([p('a', -8.7, 116.3, '0701'), p('b', -8.7, 116.3, '0705'), ...banyak]);
  assert.equal(h.length, 2);
  assert.equal(h[0].kategori, 'massal');
  assert.equal(h[0].anggota.length, BATAS_MASSAL);
  assert.deepEqual(ringkasDobel(h), { kelompok: 2, pelanggan: BATAS_MASSAL + 2, massal: 1, kecil: 1 });
});

test('titik dobel: cakupan laporan hanya menyisakan pelanggan wilayahnya, sisanya dihitung sebagai luar', () => {
  const data = [
    p('A1', -8.7, 116.27, '1003'),
    p('B1', -8.7, 116.27, '0112'),
    p('B2', -8.7, 116.27, '0706'),
    p('C1', -8.5, 116.1, '0112'),
    p('C2', -8.5, 116.1, '0706'),
  ];
  const semua = cariTitikDobel(data);
  const terbatas = batasiCakupan(semua, (x) => x.kode_wilayah === '1003');
  assert.equal(terbatas.length, 1);
  assert.deepEqual(terbatas[0].anggota.map((x) => x.kode_pelanggan), ['A1']);
  assert.equal(terbatas[0].luar, 2);
  assert.equal(ringkasDobel(terbatas).pelanggan, 1);
  assert.match(judulDobel(terbatas[0], 1), /3 pelanggan/);

  const perWilayah = ['1003', '0112', '0706'].map(
    (w) => ringkasDobel(batasiCakupan(semua, (x) => x.kode_wilayah === w)).pelanggan,
  );
  assert.equal(perWilayah.reduce((a, b) => a + b, 0), ringkasDobel(semua).pelanggan);
});
