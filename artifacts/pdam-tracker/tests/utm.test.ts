import test from 'node:test';
import assert from 'node:assert/strict';
import { wgs84ToUtm } from '../src/lib/utm.ts';

test('konversi Lombok WGS84 ke UTM zona 50S sesuai pyproj', () => {
  // Nilai acuan dihasilkan dengan pyproj 3.7.1, EPSG:4326 -> EPSG:32750, always_xy=True.
  const points = [
    { latitude: -8.70, longitude: 116.27, easting: 419695.6896457514, northing: 9038237.335600566 },
    { latitude: -8.58, longitude: 116.10, easting: 400962.0356528469, northing: 9051465.27822809 },
    { latitude: -8.82, longitude: 116.42, easting: 436217.6415228965, northing: 9024998.52334287 },
    { latitude: -8.45, longitude: 116.20, easting: 411937.2669241531, northing: 9065863.055767547 },
  ];

  for (const point of points) {
    const result = wgs84ToUtm(point.latitude, point.longitude);
    assert.equal(result.zone, 50);
    assert.equal(result.hemisphere, 'S');
    assert.ok(Math.abs(result.easting - point.easting) < 0.01, `Easting berbeda untuk ${point.latitude}, ${point.longitude}`);
    assert.ok(Math.abs(result.northing - point.northing) < 0.01, `Northing berbeda untuk ${point.latitude}, ${point.longitude}`);
  }
});

test('konversi UTM menolak koordinat di luar cakupan UTM', () => {
  assert.throws(() => wgs84ToUtm(85, 116), RangeError);
  assert.throws(() => wgs84ToUtm(-8, 181), RangeError);
});
