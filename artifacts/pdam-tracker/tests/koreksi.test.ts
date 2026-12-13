import test from 'node:test';
import assert from 'node:assert/strict';
import { bedaKecamatan, luarKotakSaja, statusKoreksi, tingkatTemuan } from '../src/lib/koreksi.ts';

const t = (o: object = {}) => ({
  kode_kecamatan: '07',
  spatial_anomaly: null,
  isWrongDekade: false,
  detectedWilayah: null,
  dbscanStatus: 'noise' as const,
  ...o,
});
const w = (kode: string) => ({ kode, kodeKecamatan: kode.slice(0, 2) });

test('status koreksi: beda dekade dalam kecamatan yang sama dan beda kecamatan', () => {
  const sama = t({ isWrongDekade: true, detectedWilayah: w('0705') });
  const lain = t({ isWrongDekade: true, detectedWilayah: w('0102') });
  assert.equal(statusKoreksi(sama), 'beda_dekade');
  assert.equal(bedaKecamatan(sama), false);
  assert.equal(statusKoreksi(lain), 'beda_kecamatan');
  assert.equal(bedaKecamatan(lain), true);
});

test('status koreksi: estimasi, luar kotak, dan mencar', () => {
  assert.equal(statusKoreksi(t({ dbscanStatus: 'estimated', spatial_anomaly: 'x' })), 'estimasi');
  assert.equal(statusKoreksi(t({ dbscanStatus: 'inlier', spatial_anomaly: 'x' })), 'luar_kotak');
  assert.equal(statusKoreksi(t({ dbscanStatus: 'noise', spatial_anomaly: 'x' })), 'mencar');
  assert.equal(statusKoreksi(t()), 'mencar');
});

test('luar kotak saja: tidak berlaku untuk beda dekade dan titik estimasi', () => {
  assert.equal(luarKotakSaja(t({ spatial_anomaly: 'x' })), true);
  assert.equal(luarKotakSaja(t({ spatial_anomaly: 'x', isWrongDekade: true })), false);
  assert.equal(luarKotakSaja(t({ spatial_anomaly: 'x', dbscanStatus: 'estimated' })), false);
  assert.equal(luarKotakSaja(t()), false);
});

test('tingkat temuan: kuat hanya kalau ketiga syarat terpenuhi', () => {
  const kuat = { isWrongDekade: true, detectedWilayah: w('0705'), knnConfidence: 85, knnMatchCount: 5, distToOwnCluster: 300 };
  assert.equal(tingkatTemuan(t(kuat)), 'kuat');
  assert.equal(tingkatTemuan(t({ ...kuat, knnConfidence: 84 })), 'perlu_dicek');
  assert.equal(tingkatTemuan(t({ ...kuat, knnMatchCount: 4 })), 'perlu_dicek');
  assert.equal(tingkatTemuan(t({ ...kuat, distToOwnCluster: 299 })), 'perlu_dicek');
  assert.equal(tingkatTemuan(t({ ...kuat, isWrongDekade: false })), 'perlu_dicek');
  assert.equal(tingkatTemuan(t({ isWrongDekade: true })), 'perlu_dicek');
});
