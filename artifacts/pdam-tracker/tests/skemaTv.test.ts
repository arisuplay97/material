import test from 'node:test';
import assert from 'node:assert/strict';
import { ringkasanOutlet } from '../src/lib/distribusi-tv.ts';
import { waktuTeks, perkiraanBatas, diagnosa, type Valve, type Neraca } from '../src/lib/distribusi.ts';

test('Skema tetap menghitung 1.000 valve termasuk data kosong dan bukaan nol', () => {
  const valves: Valve[] = Array.from({ length: 1000 }, (_, id) => ({
    id,
    bakId: 1,
    nama: 'V' + id,
    putaranPenuh: 10,
    ambangWaspada: 50,
    kodePeta: null,
    isDemo: false,
  }));
  const status = diagnosa(
    undefined,
    null,
    valves,
    new Map([
      [1, 0],
      [2, 3],
      [3, 10],
    ]),
    [],
  );
  assert.deepEqual(ringkasanOutlet(status.valves), { normal: 1, terganggu: 1, waspada: 1, kosong: 997 });
});
test('Pergantian hari di skema dan prakiraan mengikuti WITA walaupun perangkat di UTC', () => {
  const awal = '2026-11-30T15:45:00Z';
  const n = { jamSampaiBatas: 0.5 } as Neraca;
  const p = perkiraanBatas(n, awal, Date.parse(awal))!;
  assert.match(p.jam, /^00[.:]15$/);
  assert.match(p.tanggal, /^1 Des/);
  assert.equal(p.hariIni, false);
  assert.match(waktuTeks(new Date(p.waktu).toISOString()), /1 Des.*00[.:]15/);
  assert.equal(perkiraanBatas(n, awal, p.waktu - 1)!.hariIni, true);
});
