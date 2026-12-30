import test from 'node:test';
import assert from 'node:assert/strict';
import { rentangBak } from '../../../api/_lib/periodeBak.ts';

test('hari laporan dan nama file berganti tepat pukul 00.00 WITA', () => {
  const sebelum = rentangBak('hari', new Date('2026-12-31T15:59:59.999Z'))!;
  const sesudah = rentangBak('hari', new Date('2026-12-31T16:00:00.000Z'))!;
  assert.equal(sebelum.tanggal, '2026-12-31');
  assert.equal(sesudah.tanggal, '2027-01-01');
  assert.equal(sesudah.awal, '2026-12-31T16:00:00.000Z');
  assert.equal(sesudah.akhir, sesudah.awal);
});

test('7 dan 30 hari mencakup hari cetak dan melintasi tahun kabisat', () => {
  const cetak = new Date('2024-03-01T07:45:00+08:00');
  assert.equal(rentangBak('minggu', cetak)?.awal, '2024-02-23T16:00:00.000Z');
  assert.equal(rentangBak('bulan', cetak)?.awal, '2024-01-31T16:00:00.000Z');
  assert.equal(rentangBak('bulan', cetak)?.akhir, cetak.toISOString());
  assert.equal(rentangBak('semua', cetak), null);
});
