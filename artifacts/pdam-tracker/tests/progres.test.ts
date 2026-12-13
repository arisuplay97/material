import test from 'node:test';
import assert from 'node:assert/strict';
import { bandingkanProgres, type BarisProgres } from '../src/lib/progres.ts';

const b = (kode: string, o: Partial<BarisProgres> = {}): BarisProgres => ({
  kode_pelanggan: kode,
  nama_pelanggan: kode,
  kode_kecamatan: '07',
  kode_wilayah: '0701',
  latitude: -8.7,
  longitude: 116.28,
  anomali: null,
  ...o,
});

test('progres: pelanggan lama dan pelanggan baru dihitung terpisah', () => {
  const lama = [b('1', { anomali: 'beda_dekade' }), b('2', { anomali: 'mencar' }), b('3'), b('4', { anomali: 'mencar' })];
  const baru = [
    b('1', { anomali: 'beda_dekade' }),
    b('2'),
    b('3', { anomali: 'mencar' }),
    b('5', { anomali: 'beda_dekade' }),
    b('6'),
  ];
  const h = bandingkanProgres(lama, baru);
  assert.deepEqual(h.lama, { pelanggan: 4, bedaDekade: 1, mencar: 2, anomali: 3 });
  assert.deepEqual(h.baru, { pelanggan: 5, bedaDekade: 2, mencar: 1, anomali: 3 });
  assert.equal(h.pelangganTetap, 3);
  assert.equal(h.anomaliLamaTetap, 2);
  assert.equal(h.masihAnomali, 1);
  assert.equal(h.bersih, 1);
  assert.equal(h.anomaliBaruDariTetap, 1);
  assert.equal(h.pelangganBaru, 2);
  assert.equal(h.anomaliPelangganBaru, 1);
  assert.equal(h.pelangganHilang, 1);
  assert.equal(h.anomaliPelangganHilang, 1);
  // Anomali baru = masih + baru dari pelanggan tetap + dari pelanggan baru.
  assert.equal(h.baru.anomali, h.masihAnomali + h.anomaliBaruDariTetap + h.anomaliPelangganBaru);
});

test('progres: alasan bersih membedakan koreksi dari perubahan sekitar', () => {
  const lama = ['1', '2', '3', '4'].map((k) => b(k, { anomali: 'beda_dekade' }));
  const baru = [
    b('1', { kode_wilayah: '0705' }),
    b('2', { latitude: -8.71 }),
    b('3', { kode_wilayah: '0705', longitude: 116.3 }),
    b('4'),
  ];
  const h = bandingkanProgres(lama, baru);
  assert.deepEqual(h.bersihPerAlasan, { dekade_diubah: 1, titik_diubah: 1, keduanya: 1, tetangga_berubah: 1 });
  assert.equal(h.dekadeDiubah, 2);
  assert.equal(h.titikDiubah, 2);
  assert.deepEqual(
    h.daftarBersih.map((d) => [d.kode_pelanggan, d.alasan, d.dekadeLama, d.dekadeBaru]),
    [
      ['1', 'dekade_diubah', '0701', '0705'],
      ['2', 'titik_diubah', '0701', '0701'],
      ['3', 'keduanya', '0701', '0705'],
      ['4', 'tetangga_berubah', '0701', '0701'],
    ],
  );
});

test('progres: rekap per kecamatan', () => {
  const lama = [b('1', { anomali: 'mencar' }), b('2', { anomali: 'mencar', kode_kecamatan: '10' })];
  const baru = [b('1'), b('2', { anomali: 'mencar', kode_kecamatan: '10' }), b('9', { anomali: 'mencar', kode_kecamatan: '10' })];
  assert.deepEqual(bandingkanProgres(lama, baru).perKecamatan, [
    { kode_kecamatan: '07', anomaliLama: 1, anomaliBaru: 0, bersih: 1, dariPelangganBaru: 0 },
    { kode_kecamatan: '10', anomaliLama: 1, anomaliBaru: 2, bersih: 0, dariPelangganBaru: 1 },
  ]);
});
