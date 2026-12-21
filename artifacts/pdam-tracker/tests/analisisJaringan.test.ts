import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analisisPipaPutus,
  analisisValveDitutup,
  bangunGrafJaringan,
  cariAreaTerdampak,
  type FiturJaringan,
} from '../src/lib/analisisJaringan.ts';

function pipa(id: string, coordinates: number[][]): FiturJaringan {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates },
    properties: { id, kode_pipa: id, nama_jalur: `Pipa ${id}` },
  };
}

function titik(id: string, kategori: string, coordinates: number[]): FiturJaringan {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: {
      id,
      kode_aksesoris: id,
      nama_aksesoris: `${kategori} ${id}`,
      kategori,
    },
  };
}

test('menutup valve di jalur lurus hanya mengisolasi pipa sesudah valve', () => {
  const graph = bangunGrafJaringan(
    [
      pipa('A', [[0, 0], [0.001, 0]]),
      pipa('B', [[0.001, 0], [0.002, 0]]),
    ],
    [
      titik('R1', 'reservoir', [0, 0]),
      titik('V1', 'valve', [0.001, 0]),
    ],
  );

  const result = analisisValveDitutup(graph, 'V1');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.pipaTerdampak, ['B']);
  assert.ok(result.totalKm > 0.11 && result.totalKm < 0.12);
});

test('loop tetap tersuplai saat satu valve ditutup', () => {
  const graph = bangunGrafJaringan(
    [
      pipa('A', [[0, 0], [0.001, 0]]),
      pipa('B', [[0.001, 0], [0.001, 0.001]]),
      pipa('C', [[0.001, 0.001], [0, 0.001]]),
      pipa('D', [[0, 0.001], [0, 0]]),
    ],
    [
      titik('R1', 'reservoir', [0, 0]),
      titik('V1', 'valve', [0.001, 0]),
    ],
  );

  const result = analisisValveDitutup(graph, 'V1');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.pipaTerdampak, []);
});

test('putus pipa menghentikan penelusuran di dua valve pembatas', () => {
  const graph = bangunGrafJaringan(
    [
      pipa('A', [[0, 0], [0.001, 0]]),
      pipa('B', [[0.001, 0], [0.002, 0]]),
      pipa('C', [[0.002, 0], [0.003, 0]]),
    ],
    [
      titik('R1', 'reservoir', [0, 0]),
      titik('V1', 'valve', [0.001, 0]),
      titik('V2', 'valve', [0.002, 0]),
    ],
  );

  const result = analisisPipaPutus(graph, 'B');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.valveDitutup.map((valve) => valve.id).sort(), ['V1', 'V2']);
  assert.deepEqual(result.pipaTerdampak.sort(), ['B', 'C']);
  assert.ok(result.totalKm > 0.22 && result.totalKm < 0.23);
});

test('endpoint cabang dalam 1 m terhubung ke interior pipa sebagai T-junction', () => {
  const graph = bangunGrafJaringan(
    [
      pipa('UTAMA', [[0, 0], [0.002, 0]]),
      pipa('CABANG', [[0.001, 0.0000045], [0.001, 0.001]]),
    ],
    [
      titik('R1', 'reservoir', [0, 0]),
      titik('V1', 'valve', [0.001, 0.001]),
    ],
  );

  const result = analisisValveDitutup(graph, 'V1');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.sumberTerhubung.map((source) => source.id), ['R1']);
});

test('endpoint yang berjarak 0,5 m bergabung tetapi yang berjarak 3 m tidak', () => {
  const run = (offset: number) => {
    const graph = bangunGrafJaringan(
      [
        pipa('A', [[0, 0], [0.001, 0]]),
        pipa('B', [[0.001, offset], [0.002, offset]]),
      ],
      [
        titik('R1', 'reservoir', [0, 0]),
        titik('V1', 'valve', [0.002, offset]),
      ],
    );
    return analisisValveDitutup(graph, 'V1');
  };

  assert.equal(run(0.0000045).status, 'ok');
  assert.equal(run(0.000027).status, 'tanpa-sumber');
});

test('komponen tanpa reservoir atau sumber tidak menghasilkan daftar tebakan', () => {
  const graph = bangunGrafJaringan(
    [pipa('A', [[0, 0], [0.001, 0]])],
    [titik('V1', 'valve', [0.001, 0])],
  );

  const result = analisisValveDitutup(graph, 'V1');
  assert.equal(result.status, 'tanpa-sumber');
  assert.equal(result.pesan, 'Reservoir/sumber belum terhubung ke jaringan ini');
  assert.deepEqual(result.pipaTerdampak, []);
  assert.deepEqual(result.valveDitutup, []);
});

test('putus pada bagian MultiLineString tanpa sumber tidak memakai sumber dari bagian lain', () => {
  const disconnectedPipe: FiturJaringan = {
    type: 'Feature',
    geometry: {
      type: 'MultiLineString',
      coordinates: [
        [[0, 0], [0.001, 0]],
        [[0.01, 0.01], [0.011, 0.01]],
      ],
    },
    properties: { id: 'MULTI', kode_pipa: 'MULTI' },
  };
  const graph = bangunGrafJaringan(
    [disconnectedPipe],
    [titik('R1', 'reservoir', [0, 0])],
  );

  const result = analisisPipaPutus(graph, 'MULTI', [0.0105, 0.01]);
  assert.equal(result.status, 'tanpa-sumber');
  assert.equal(result.pesan, 'Reservoir/sumber belum terhubung ke jaringan ini');
  assert.deepEqual(result.pipaTerdampak, []);
});

test('area terdampak ditemukan saat pipa memotong polygon', () => {
  const line = pipa('A', [[0, 0], [0.001, 0]]);
  const area: FiturJaringan = {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [0.0004, -0.0002],
        [0.0006, -0.0002],
        [0.0006, 0.0002],
        [0.0004, 0.0002],
        [0.0004, -0.0002],
      ]],
    },
    properties: { id: 'Z1', _tabel: 'gis_area', nama: 'Zona demo' },
  };

  assert.deepEqual(cariAreaTerdampak([line, area], ['A']), [area]);
  assert.deepEqual(cariAreaTerdampak([line, area], ['not-found']), []);
});
