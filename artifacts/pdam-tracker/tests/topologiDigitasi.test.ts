import assert from 'node:assert/strict';
import test from 'node:test';
import {
  lengkung,
  periksaJaringan,
  pipaDekat,
  dariUtm50S,
  garisUkur,
  type Fitur,
  type Pos,
} from '../src/lib/topologiDigitasi.ts';
import { wgs84ToUtm } from '../src/lib/utm.ts';
const a: Pos = [116.26, -8.7],
  b: Pos = [116.27, -8.7];
const garis = (id: number, coordinates: Pos[]): Fitur => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates },
  properties: { id, nama_jalur: 'J' + id, _tabel: 'gis_pipa', diubah_pada: '1' },
});
const titik = (kategori: string, coordinates: Pos): Fitur => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties: { kategori },
});
test('Sambungan dibatasi 5 meter, urut dan hanya pada pipa yang dapat diedit', () => {
  const f = garis(1, [a, b]);
  const [p] = pipaDekat([f, { ...f, properties: {} }], [116.265, -8.70002]);
  assert.ok(p.jarak > 2 && p.jarak < 2.3);
  assert.equal(p.pos[1], a[1]);
  assert.equal(pipaDekat([f], a)[0].ujung, true);
  assert.equal(pipaDekat([f], [116.265, -8.701]).length, 0);
});
test('Topologi mengenali duplikat terbalik, valve lepas dan satu kelompok tanpa suplai', () => {
  const data = [
    garis(1, [a, b]),
    garis(2, [b, a]),
    garis(3, [
      [116.28, -8.73],
      [116.29, -8.73],
    ]),
    titik('valve', b),
    titik('valve', [116, -8]),
    titik('IPA', a),
  ];
  const { temuan, sumber, valve } = periksaJaringan(data);
  assert.equal(sumber, 1);
  assert.equal(valve, 2);
  for (const jenis of ['Duplikat', 'Valve lepas', 'Tanpa suplai'])
    assert.equal(temuan.filter((t) => t.jenis === jenis).length, 1, jenis);
  assert.equal(periksaJaringan([data[0]]).temuan.filter((t) => t.jenis === 'Ujung bebas').length, 2);
});
test('Dua garis bersilangan tidak tersambung sebelum punya simpul', () => {
  const f = garis(1, [a, b]),
    g = garis(2, [
      [116.265, -8.69],
      [116.265, -8.71],
    ]);
  const hasil = periksaJaringan([f, g, titik('sumber', a)]);
  assert.equal(hasil.temuan.filter((t) => t.jenis === 'Tanpa suplai').length, 1);
});
test('Koordinat UTM Praya bolak balik dan azimut grid 90 derajat', () => {
  const u = wgs84ToUtm(a[1], a[0]);
  const [x, y] = dariUtm50S(u.easting, u.northing)!;
  assert.ok(Math.abs(x - a[0]) < 1e-7 && Math.abs(y - a[1]) < 1e-7);
  const [east, north] = garisUkur(a, 100, 90)!;
  const v = wgs84ToUtm(north, east);
  assert.ok(Math.abs(v.easting - u.easting - 100) < 0.001 && Math.abs(v.northing - u.northing) < 0.001);
  assert.equal(dariUtm50S(0, 0), undefined);
  assert.equal(garisUkur(a, 0, 10), undefined);
});
test('Lengkung tepat melalui kedua ujung dan titik yang ditarik', () => {
  const tarik: Pos = [116.265, -8.699];
  const line = lengkung(a, b, tarik);
  assert.deepEqual(line[0], a);
  assert.deepEqual(line.at(-1), b);
  assert.deepEqual(line[(line.length - 1) / 2], tarik);
  assert.ok(line.length > 50);
  assert.ok(line.every(([x, y]) => x >= a[0] && x <= b[0] && y >= a[1] && y <= tarik[1]));
});
