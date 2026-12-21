import test from 'node:test';
import assert from 'node:assert/strict';
import { measureGeometri } from '../src/lib/geodesic-metrics.ts';

test('hitung luas dan keliling Polygon secara geodesik', () => {
  const metrics = measureGeometri({
    type: 'Polygon',
    coordinates: [[[116, -8], [116.01, -8], [116.01, -8.01], [116, -8],],],
  });
  assert.ok(metrics.luasM2 > 500_000 && metrics.luasM2 < 700_000);
  assert.ok(metrics.kelilingM > 3_000 && metrics.kelilingM < 4_000);
});

test('hitung panjang LineString', () => {
  const metrics = measureGeometri({ type: 'LineString', coordinates: [[116, -8], [116.01, -8]] });
  assert.equal(metrics.luasM2, 0);
  assert.ok(metrics.kelilingM > 1_000);
});
