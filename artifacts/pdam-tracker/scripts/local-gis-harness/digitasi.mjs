// Hanya jalankan pada server harness di loopback.
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:' + (process.env.LOCAL_GIS_API_PORT || 4171) + '/api/gis/';
async function call(body, status = 200, path = 'edit') {
  const r = await fetch(
    base + path,
    body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {},
  );
  const data = await r.json();
  assert.equal(r.status, status, JSON.stringify(data).slice(0, 200));
  return data;
}
const P = 'gis_pipa',
  V = 'gis_aksesoris',
  A = 'gis_area';
const stamp = Date.now().toString(36);
const all = async () => (await call(null, 200, 'pipa')).features;
const get = async (t, id) => (await all()).find((f) => f.properties._tabel === t && f.properties.id === id)?.properties;
const add = async (tabel, geometry, properties) =>
  (await call({ aksi: 'tambah', tabel, properties, geometry })).feature.properties.id;
const point = (x, y) => ({ type: 'Point', coordinates: [x, y] });
const line = (a, b) => ({ type: 'LineString', coordinates: [a, b] });
const square = (x) => [
  [
    [x, -8.82],
    [x + 0.01, -8.82],
    [x + 0.01, -8.81],
    [x, -8.81],
    [x, -8.82],
  ],
];
const ref = async (id) => ({ id, versi: (await get(P, id)).diubah_pada });
const undo = (log_id) => call({ aksi: 'batal', log_id });
const p = await add(P, line([116.4, -8.84], [116.42, -8.84]), {
  nama_jalur: stamp,
  diameter_mm: 90,
  material: 'HDPE',
  zona_dma: 'A',
});
const q = await add(P, line([116.41, -8.83], [116.41, -8.85]), { nama_jalur: stamp, diameter_mm: 80 });
const awal = await get(P, p);
const valve = {
  aksi: 'sambung',
  tabel: V,
  pipa: [await ref(p)],
  geometry: point(116.405, -8.84001),
  properties: { nama_aksesoris: 'V' + stamp, kode_aksesoris: 'AV-' + stamp, diameter_mm: 100 },
};
await call({ ...valve, geometry: point(116.4, -8.88) }, 400);
const v = await call(valve);
assert.equal(v.ruas_baru.length, 1);
assert.equal(v.posisi.coordinates[1], -8.84);
assert.equal((await get(P, v.ruas_baru[0])).zona_dma, 'A');
assert.equal((await get(P, v.ruas_baru[0])).material, 'HDPE');
assert.ok(
  Math.abs(
    Number((await get(P, p)).panjang_m) + Number((await get(P, v.ruas_baru[0])).panjang_m) - Number(awal.panjang_m),
  ) < 0.02,
);
await call(valve, 409);
await undo(v.log_id);
assert.equal((await get(P, p)).panjang_m, awal.panjang_m);
assert.equal(await get(V, v.alat_id), undefined);
const cross = await call({
  aksi: 'sambung',
  tabel: P,
  pipa: [await ref(p), await ref(q)],
  geometry: point(116.41, -8.84),
});
assert.equal(cross.ruas_baru.length, 2);
await undo(cross.log_id);
assert.equal(await get(P, cross.ruas_baru[0]), undefined);
const a = await add(
  A,
  { type: 'MultiPolygon', coordinates: [square(116.5), square(116.55)] },
  { nama: stamp, jenis: 'zona', bak_id: 12, valve_id: 13 },
);
await add(A, { type: 'Polygon', coordinates: square(116.505) }, { jenis: 'zona', nama: stamp + '-B' });
const old = await get(A, a);
await call(
  { aksi: 'potong', tabel: A, id: a, garis: line([116.45, -8.8], [116.46, -8.8]), diubah_pada: old.diubah_pada },
  400,
);
await call({
  aksi: 'ubah',
  tabel: A,
  id: a,
  diubah_pada: old.diubah_pada,
  properties: { nama: 'Area revisi', valve_id: '', bak_id: '' },
  hindari_tumpang: true,
});
const saved = await get(A, a);
assert.equal(saved.luas_m2, old.luas_m2);
assert.equal(saved.bak_id, null);
assert.equal(saved.valve_id, null);
await call(
  {
    aksi: 'impor',
    tabel: A,
    jenis: 'zona',
    features: [
      {
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [116, -8],
              [116.2, -8.1],
              [116, -8.1],
              [116.2, -8],
              [116, -8],
            ],
          ],
        },
      },
    ],
  },
  400,
);
const ak = await add(V, point(116.42, -8.84), { diameter_mm: 80, kode_aksesoris: 'V' + stamp });
await call({
  aksi: 'ubah',
  tabel: V,
  id: ak,
  properties: { diameter_mm: 160 },
  diubah_pada: (await get(V, ak)).diubah_pada,
});
assert.equal((await get(V, ak)).diameter_mm, 160);
await call(
  { aksi: 'tambah', tabel: V, properties: { kode_aksesoris: 'V' + stamp }, geometry: point(116.42, -8.84) },
  409,
);
const history = (await call(null, 200, 'edit?riwayat=1&tabel=gis_aksesoris&id=' + ak)).riwayat;
assert.equal(history.length, 2);
await call({ aksi: 'batal', log_id: history.find((entry) => entry.aksi === 'tambah').id }, 409);
assert.equal((await get(V, ak)).diameter_mm, 160);
console.log('OK: koneksi, konflik versi, panjang, rollback, multi-area, relasi, batas, diameter dan kode.');
