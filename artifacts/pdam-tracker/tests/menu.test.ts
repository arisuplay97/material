import test from 'node:test';
import assert from 'node:assert/strict';
import { khususBak, moduleForPath, halamanAwal, type ModuleKey } from '../src/lib/access.ts';
import { operasional } from '../src/components/layout/menu.ts';

test('Produksi dua halaman, NRW empat halaman, termasuk pembatasan akses', () => {
  const sub = (label: string) => operasional.find((m) => m.label === label)!.children!;
  assert.deepEqual(sub('Produksi').map((i) => i.label), ['Dashboard Produksi', 'Sumber Air']);
  assert.deepEqual(sub('NRW').map((i) => i.label), ['Dashboard NRW', 'Neraca Air', 'Analisis Kehilangan', 'DMA']);
  for (const label of ['Produksi', 'NRW']) {
    for (const { href } of sub(label)) assert.equal(moduleForPath(href), label === 'NRW' ? 'nrw' : 'distribusi');
  }
  assert.equal(halamanAwal((m) => m === 'distribusi' || m === 'in_sumber'), '/produksi/sumber');
});

test('form tunggal hanya untuk petugas dengan tugas khusus bak', () => {
  const modules: ModuleKey[] = ['distribusi', 'in_bak'];
  const u = { role: 'petugas' as const, tamu: false, modules };
  assert.ok(khususBak(u));
  assert.equal(khususBak(null), false);
  assert.equal(khususBak({ ...u, tamu: true }), false);
  assert.equal(khususBak({ ...u, role: 'admin' }), false);
  assert.equal(khususBak({ ...u, modules: ['in_bak'] }), false);
  for (const m of ['in_sumber', 'nrw', 'master', 'in_valve', 'peta', 'koreksi'] as const) {
    assert.equal(khususBak({ ...u, modules: [...modules, m] }), false);
  }
});
