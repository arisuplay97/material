import test from 'node:test';
import assert from 'node:assert/strict';
import { mapImportProperties, normalizeProperties, validateGeometry } from '../src/lib/digitasi.ts';

const line = {
  type: 'LineString',
  coordinates: [
    [116.2, -8.7],
    [116.3, -8.71],
  ],
};
const polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [116.2, -8.7],
      [116.3, -8.7],
      [116.3, -8.8],
      [116.2, -8.7],
    ],
  ],
};

test('validasi geometri: garis valid dan minimal dua titik', () => {
  assert.equal(validateGeometry(line, 'gis_pipa').ok, true);
  assert.equal(validateGeometry({ type: 'LineString', coordinates: [[116.2, -8.7]] }, 'gis_pipa').ok, false);
});

test('validasi geometri: tipe salah, cincin terbuka dan koordinat di luar rentang ditolak', () => {
  assert.equal(validateGeometry({ type: 'Point', coordinates: [116, -8] }, 'gis_pipa').ok, false);
  assert.equal(
    validateGeometry(
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        ],
      },
      'gis_area',
    ).ok,
    false,
  );
  assert.equal(validateGeometry({ type: 'Point', coordinates: [181, -8] }, 'gis_aksesoris').ok, false);
  assert.equal(validateGeometry({ type: 'MultiPoint', coordinates: [[116, -8]] }, 'gis_aksesoris').ok, false);
});

test('validasi geometri area mengubah Polygon menjadi MultiPolygon', () => {
  const result = validateGeometry(polygon, 'gis_area');
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.geometry.type, 'MultiPolygon');
});

test('normalisasi properti membuang kunci asing, mengubah angka dan memvalidasi jenis', () => {
  assert.deepEqual(
    normalizeProperties('gis_pipa', { diameter_mm: '100,5', tahun_pasang: '2020', spam: 'Zona A', admin: true }),
    { diameter_mm: 100.5, tahun_pasang: 2020, atribut: { spam: 'Zona A' } },
  );
  assert.deepEqual(
    normalizeProperties('gis_area', { jenis: 'tak dikenal', nama: 'Zona', valve_id: '12', rahasia: 4 }),
    { nama: 'Zona', valve_id: 12 },
  );
});

test('pemetaan properti impor shp mengenali nama kolom umum dan menyimpan atribut lain', () => {
  assert.deepEqual(mapImportProperties({ NAMOBJ: 'Kecamatan A', KDCPUM: '07', LUAS: 18 }), {
    jenis: 'zona',
    nama: 'Kecamatan A',
    kode: '07',
    atribut: { LUAS: 18 },
  });
  assert.equal(mapImportProperties({ name: 'Area' }).nama, 'Area');
});

import { patchDigitasi } from '../src/lib/digitasi.ts';
test('Isian kosong memutus relasi area tanpa mengubah kolom yang tidak dikirim', () => {
  assert.deepEqual(patchDigitasi('gis_area', { valve_id: '', bak_id: '', kode_wilayah: '' }), {
    valve_id: null,
    bak_id: null,
    kode_wilayah: null,
  });
  assert.deepEqual(patchDigitasi('gis_area', { nama: 'Baru' }), { nama: 'Baru' });
});
test('Diameter valve hanya masuk ke atribut JSON', () => {
  assert.deepEqual(patchDigitasi('gis_aksesoris', { diameter_mm: 160 }), { atribut: { diameter_mm: 160 } });
});
test('Panjang pipa nol ditolak sebelum request', () => {
  assert.equal(
    validateGeometry(
      {
        type: 'LineString',
        coordinates: [
          [116, -8],
          [116, -8],
        ],
      },
      'gis_pipa',
    ).ok,
    false,
  );
});
