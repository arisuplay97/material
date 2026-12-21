import test from 'node:test';
import assert from 'node:assert/strict';
import { pelangganDalamArea } from '../src/lib/pelangganArea.ts';

const point = (id: string, longitude: number, latitude: number) => ({ id, longitude, latitude });

test('memilih pelanggan di dalam kotak dan tidak memilih titik di luar', () => {
  const customers = [
    point('inside', 2, 2),
    point('outside', 12, 2),
  ];
  const result = pelangganDalamArea({
    type: 'Polygon',
    coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]],
  }, customers);

  assert.deepEqual(result.map((customer) => customer.id), ['inside']);
});

test('mengecualikan pelanggan di dalam lubang polygon', () => {
  const customers = [
    point('inside', 2, 2),
    point('hole', 5, 5),
  ];
  const result = pelangganDalamArea({
    type: 'Polygon',
    coordinates: [
      [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
      [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]],
    ],
  }, customers);

  assert.deepEqual(result.map((customer) => customer.id), ['inside']);
});

test('menerima pelanggan di bagian mana pun dari MultiPolygon', () => {
  const customers = [
    point('west', 2, 2),
    point('east', 22, 2),
    point('middle', 12, 2),
  ];
  const result = pelangganDalamArea({
    type: 'MultiPolygon',
    coordinates: [
      [[[0, 0], [5, 0], [5, 5], [0, 5], [0, 0]]],
      [[[20, 0], [25, 0], [25, 5], [20, 5], [20, 0]]],
    ],
  }, customers);

  assert.deepEqual(result.map((customer) => customer.id), ['west', 'east']);
});

test('melewati koordinat tidak valid dan titik nol-nol', () => {
  const customers = [
    point('inside', 2, 2),
    point('nan', Number.NaN, 2),
    point('infinity', 2, Number.POSITIVE_INFINITY),
    point('zero', 0, 0),
  ];
  const result = pelangganDalamArea({
    type: 'Polygon',
    coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]],
  }, customers);

  assert.deepEqual(result.map((customer) => customer.id), ['inside']);
});

test('geometri null atau selain poligon menghasilkan daftar kosong', () => {
  const customers = [point('inside', 2, 2)];
  assert.deepEqual(pelangganDalamArea(null, customers), []);
  assert.deepEqual(pelangganDalamArea({ type: 'Point', coordinates: [2, 2] }, customers), []);
});
