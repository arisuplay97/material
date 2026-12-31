import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosa, type Bak, type DistribusiState, type Valve } from '../src/lib/distribusi.ts';
import { dampakUnik, indeksLayanan } from '../src/lib/dampakDistribusi.ts';
import { jaringanDiagnosis, ruasDampak } from '../src/lib/jaringanDiagnosis.ts';
import { bacaDraf, tulisDraf, bersihkanDraf, skenarioDiagnosis } from '../src/lib/drafDiagnosis.ts';

const bak: Bak = {
  id: 1,
  nama: 'Bak A',
  reservoirPeta: 'Rsv A',
  spam: null,
  tinggi: 4,
  batasBawah: 1,
  batasAtas: 3,
  luasDasar: 100,
  satuanTekanan: 'bar',
  targetTahan: 6,
  lng: 116.3,
  lat: -8.7,
  isDemo: false,
};
const valves: Valve[] = [1, 2].map((id) => ({
  id,
  bakId: 1,
  nama: 'Valve IPA ' + id,
  putaranPenuh: 10,
  ambangWaspada: 40,
  kodePeta: 'V-' + id,
  isDemo: false,
}));
const data: DistribusiState = {
  bak: [bak],
  valves,
  sumber: [],
  sumberArsip: [],
  sumberInputs: [],
  sumberTerakhir: [],
  valvesArsip: [],
  zona: valves.map((v) => ({ valveId: v.id, kodeWilayah: 'W', isDemo: false })),
  areaValve: [{ areaId: 4, valveId: 1, nama: 'A', jenis: 'area', pelanggan: 1 }],
  pelangganAreaValve: [{ valveId: 1, kodeWilayah: 'W', jumlah: 1, kode: ['a'] }],
  pembacaan: [],
  valveInputs: [],
  pembacaanTerakhir: [],
  valveTerakhir: [],
};
const pelanggan = ['a', 'a', 'b'].map((kode_pelanggan) => ({ kode_pelanggan, kode_wilayah: 'W' }));
const hasil = diagnosa(
  bak,
  2,
  valves,
  new Map([
    [1, 0],
    [2, 10],
  ]),
  data.zona,
).valves;
test('Area mengalahkan wilayah, pelanggan tumpang tindih dihitung sekali dengan status terburuk', () => {
  const indeks = indeksLayanan(data, pelanggan);
  for (const urutan of [hasil, [...hasil].reverse()]) {
    const d = dampakUnik(indeks, urutan);
    assert.deepEqual(d.jumlah, { normal: 1, waspada: 0, terganggu: 1 });
    assert.equal(d.status.get('a'), 'terganggu');
    assert.equal(d.status.get('b'), 'normal');
  }
});
test('Poligon kosong tidak meluas ke seluruh wilayah, daftar parsial ditandai', () => {
  const zona = [hasil[0]];
  assert.equal(dampakUnik(indeksLayanan({ ...data, pelangganAreaValve: [] }, pelanggan), zona).status.size, 0);
  assert.equal(
    dampakUnik(
      indeksLayanan({ ...data, pelangganAreaValve: [{ valveId: 1, kodeWilayah: 'W', jumlah: 1 }] }, pelanggan),
      zona,
    ).lengkap,
    false,
  );
});
test('Draf menerima nol, menolak tinggi dan putaran di luar batas, data tetap utuh', () => {
  const asli = structuredClone(data);
  const s = skenarioDiagnosis(data, bak, { tinggi: '0', putaran: { 1: '0' } });
  assert.equal(s.h, 0);
  assert.equal(s.hasil.valves[0].tingkat, 'terganggu');
  for (const d of [{ tinggi: '401', putaran: {} }, { putaran: { 1: '11' } }, { putaran: { 999: '2' } }]) {
    const r = skenarioDiagnosis(data, bak, d);
    assert.ok(r.salah);
    assert.equal(r.hasil, r.sebelum);
  }
  assert.deepEqual(data, asli);
});
test('Draf tidak melintas akun atau bak, logout menghapusnya', () => {
  tulisDraf('a', 1, { tinggi: '90', putaran: {} });
  assert.equal(bacaDraf('a', 1).tinggi, '90');
  assert.equal(bacaDraf('a', 2).tinggi, undefined);
  assert.equal(bacaDraf('b', 1).tinggi, undefined);
  bersihkanDraf();
  assert.equal(bacaDraf('a', 1).tinggi, undefined);
});
const pipa = {
  geometry: {
    type: 'LineString',
    coordinates: [
      [116.3, -8.7],
      [116.31, -8.7],
    ],
  },
};
const titik = {
  geometry: { type: 'Point', coordinates: [116.305, -8.7] },
  properties: { kategori: 'valve', kode_aksesoris: ' v-1 ', nama: 'Valve IPA 1' },
};
test('Hanya sisi hilir yang kehilangan suplai disorot, jalur alternatif mencegah sorotan', () => {
  const j = jaringanDiagnosis([pipa, titik], bak, valves);
  const d = ruasDampak(j, hasil);
  assert.equal(d.tanpaJalur, 0);
  assert.equal(d.ruas.length, 1);
  assert.equal(d.ruas[0].tingkat, 'terganggu');
  assert.ok(d.ruas[0].garis.every((t) => t[0] >= 116.30499));
  const pasokan = {
    geometry: { type: 'Point', coordinates: [116.31, -8.7] },
    properties: { kategori: 'reservoir', nama: 'Bak B' },
  };
  assert.equal(ruasDampak(jaringanDiagnosis([pipa, titik, pasokan], bak, valves), hasil).ruas.length, 0);
});
test('Fokus reservoir sesuai nama, kode ganda dan koordinat tidak valid diabaikan', () => {
  const pusat = {
    geometry: { type: 'Point', coordinates: [116.301, -8.7] },
    properties: { kategori: 'reservoir', nama_aksesoris: 'Rsv. A' },
  };
  const j = jaringanDiagnosis([pusat, titik, titik], bak, valves);
  assert.deepEqual(j.pusat, [116.301, -8.7]);
  assert.equal(j.titikValve.size, 0);
  assert.equal(jaringanDiagnosis([], { ...bak, lng: 0 }, valves).pusat, null);
});
