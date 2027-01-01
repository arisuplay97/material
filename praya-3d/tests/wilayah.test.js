import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3 } from 'three';
import { adaModel, model } from '../src/cabang.js';
import daftar from '../src/lokasi.json' with { type: 'json' };
import sirkuit from '../src/sirkuit.json' with { type: 'json' };

const zona = {
  barat: ['Praya Barat', 'Jalan Bendungan Batujai'],
  pujut: ['Pujut', 'Jalan Masuk Bandara'],
  kuta: ['Kuta', 'Jalan Sengkol-Kuta'],
};

for (const [file, [wilayah, namaJalan]] of Object.entries(zona)) {
  test(wilayah + ' memuat denah, jalan bernama dan tujuan kamera di dalam batas', () => {
    const path = new URL('../public/data/' + file + '.bin', import.meta.url);
    const data = JSON.parse(gunzipSync(fs.readFileSync(path)));
    const [x0, z0, x1, z1] = data.batas;
    const [lng, lat, m, n] = data.asal;
    assert.ok(data.bangunan.length > 0);
    assert.ok(data.jalan.some((j) => j.n === namaJalan));
    assert.ok(data.jalan.every((j) => j.p.length >= 4 && j.p.length % 2 === 0 && j.p.every(Number.isFinite)));
    assert.ok(!data.pipa && !data.pelanggan);
    for (const t of daftar.filter((t) => t.wilayah === wilayah)) {
      const [u, v] = t.kamera;
      const x = (t.lng - lng) * m + u,
        z = (lat - t.lat) * n + v;
      assert.ok(x0 < x && x < x1 && z0 < z && z < z1, t.id);
    }
  });
}

test('Semua model baru memiliki geometri terbatas dan koordinat unik', () => {
  assert.equal(new Set(daftar.map((t) => t.id)).size, daftar.length);
  assert.equal(new Set(daftar.map((t) => [t.lng, t.lat].join())).size, daftar.length);
  for (const t of daftar.filter((t) => t.kamera && t.id !== 'pit')) {
    assert.ok(adaModel(t.id));
    const kotak = new Box3().setFromObject(model(t.id));
    assert.ok(!kotak.isEmpty() && [...kotak.min, ...kotak.max].every(Number.isFinite), t.id);
  }
});

test('Sirkuit tertutup, pit lane terpisah, dan Gerunung tidak dijadikan lokasi statis', () => {
  assert.deepEqual(sirkuit.lintasan[0], sirkuit.lintasan.at(-1));
  assert.notDeepEqual(sirkuit.pit[0], sirkuit.pit.at(-1));
  assert.ok(!daftar.some((t) => t.id === 'gerunung'));
  const bak = model('gerunung');
  bak.geometry.computeBoundingBox();
  assert.ok(bak.geometry.boundingBox.max.y < 2);
});
