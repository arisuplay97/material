import assert from 'node:assert/strict';
import { Pool } from 'pg';

const origin = process.env.LOCAL_GIS_API_ORIGIN || 'http://127.0.0.1:4171';
const databaseUrl = process.env.PDAM_LOCAL_PG_URL || 'postgresql://postgres:x@127.0.0.1:55432/postgres';
const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const created = { gis_pipa: new Set(), gis_aksesoris: new Set(), gis_area: new Set() };

function square(west, south, east, north) {
  return {
    type: 'Polygon',
    coordinates: [[
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ]],
  };
}

const line = (west, latitude, east) => ({
  type: 'LineString',
  coordinates: [[west, latitude], [east, latitude]],
});
const point = (longitude, latitude) => ({ type: 'Point', coordinates: [longitude, latitude] });

async function request(path, method = 'GET', body, headers = {}) {
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    data = await response.text();
  }
  return { status: response.status, data, headers: response.headers };
}

function expectStatus(result, status, context) {
  assert.equal(result.status, status, `${context}: ${JSON.stringify(result.data)}`);
}

function expectOk(result, context) {
  expectStatus(result, 200, context);
  assert.equal(result.data?.ok, true, context);
}

async function add(table, geometry, properties, options = {}) {
  const result = await request('/api/gis/edit', 'POST', {
    aksi: 'tambah',
    tabel: table,
    geometry,
    properties,
    ...options,
  });
  expectOk(result, `add ${table}`);
  const id = Number(result.data.feature.properties.id);
  created[table].add(id);
  return { id, feature: result.data.feature, result };
}

async function featureById(table, id) {
  const result = await request('/api/gis/pipa');
  expectStatus(result, 200, 'GET GIS network');
  const feature = result.data.features?.find(
    (item) => item.properties?._tabel === table && Number(item.properties?.id) === Number(id),
  );
  assert.ok(feature, `missing ${table} feature ${id}`);
  return feature;
}

async function latestLog(action, id) {
  const result = await request('/api/gis/edit?riwayat=1');
  expectOk(result, 'GET edit history');
  const entry = result.data.riwayat.find(
    (item) => item.aksi === action && item.fitur_ids?.some((featureId) => Number(featureId) === Number(id)),
  );
  assert.ok(entry, `missing ${action} history entry for ${id}`);
  return entry;
}

async function undo(action, id) {
  const entry = await latestLog(action, id);
  const result = await request('/api/gis/edit', 'POST', { aksi: 'batal', log_id: entry.id });
  expectOk(result, `undo ${action} ${id}`);
}

async function deleteById(table, id) {
  const version = (await featureById(table, id)).properties.diubah_pada;
  const result = await request('/api/gis/edit', 'POST', {
    aksi: 'hapus',
    tabel: table,
    id,
    diubah_pada: version,
  });
  expectOk(result, `delete ${table} ${id}`);
}

async function cleanup() {
  for (const [table, idsSet] of Object.entries(created)) {
    const ids = [...idsSet];
    if (!ids.length) continue;
    await pool.query(`DELETE FROM ${table} WHERE id = ANY($1::int[])`, [ids]);
    await pool.query('DELETE FROM gis_edit_log WHERE fitur_ids && $1::int[]', [ids]);
  }
}

async function testCrudAndUndo(table, geometry, properties) {
  const createdFeature = await add(table, geometry, properties);
  const version = (await featureById(table, createdFeature.id)).properties.diubah_pada;
  const field = table === 'gis_pipa' ? 'nama_jalur' : table === 'gis_aksesoris' ? 'nama_aksesoris' : 'nama';
  const updated = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: table,
    id: createdFeature.id,
    diubah_pada: version,
    properties: { [field]: `${properties[field]} diubah` },
  });
  expectOk(updated, `update ${table}`);
  const stale = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: table,
    id: createdFeature.id,
    diubah_pada: version,
    properties: { [field]: 'Update versi kedaluwarsa' },
  });
  expectStatus(stale, 409, `stale update ${table}`);
  assert.equal(stale.data.error, 'Objek ini sudah diubah orang lain (mungkin dari QGIS). Muat ulang peta lalu ulangi.');
  await undo('ubah', createdFeature.id);
  await deleteById(table, createdFeature.id);
  await undo('hapus', createdFeature.id);
  await undo('tambah', createdFeature.id);
}

async function testImportAndUndo() {
  const result = await request('/api/gis/edit', 'POST', {
    aksi: 'impor',
    tabel: 'gis_area',
    jenis: 'aset',
    features: [{
      type: 'Feature',
      geometry: square(116.44, -8.74, 116.445, -8.735),
      properties: { NAMOBJ: 'Harness impor area', KDCPUM: 'IMP-01', tambahan: 'tersimpan' },
    }],
  });
  expectOk(result, 'import area');
  assert.equal(result.data.count, 1);
  for (const id of result.data.ids) created.gis_area.add(Number(id));
  const feature = await featureById('gis_area', result.data.ids[0]);
  assert.equal(feature.properties.nama, 'Harness impor area');
  await undo('impor', result.data.ids[0]);
}

async function testAreaMetrics() {
  const createdArea = await add(
    'gis_area',
    square(116.45, -8.75, 116.46, -8.74),
    { jenis: 'aset', kode: 'VERIFY-METRIC', nama: 'Harness metrics' },
  );
  assert.ok(Number(createdArea.feature.properties.luas_m2) > 0, 'insert trigger computes area');
  assert.ok(Number(createdArea.feature.properties.keliling_m) > 0, 'insert trigger computes perimeter');
  const before = await pool.query('SELECT updated_at, luas_m2, keliling_m FROM gis_area WHERE id=$1', [createdArea.id]);
  await pool.query(
    'UPDATE gis_area SET geom=ST_Translate(geom,0.0001,0) WHERE id=$1',
    [createdArea.id],
  );
  const after = await pool.query(
    'SELECT updated_at, luas_m2, keliling_m, ST_Area(geom::geography) AS expected_area, ST_Perimeter(geom::geography) AS expected_perimeter FROM gis_area WHERE id=$1',
    [createdArea.id],
  );
  assert.notEqual(after.rows[0].updated_at.toISOString(), before.rows[0].updated_at.toISOString());
  assert.equal(Number(after.rows[0].luas_m2), Number(Number(after.rows[0].expected_area).toFixed(2)));
  assert.equal(Number(after.rows[0].keliling_m), Number(Number(after.rows[0].expected_perimeter).toFixed(2)));
}

async function testOverlap() {
  const clipped = await request('/api/gis/edit', 'POST', {
    aksi: 'tambah',
    tabel: 'gis_area',
    geometry: square(116.263, -8.704, 116.274, -8.697),
    properties: { jenis: 'zona', kode: 'VERIFY-CLIP', nama: 'Harness overlap clip' },
    hindari_tumpang: true,
  });
  expectOk(clipped, 'overlap clipping on add');
  const clippedId = Number(clipped.data.feature.properties.id);
  created.gis_area.add(clippedId);
  assert.ok(Number(clipped.data.clipped_m2) > 0, 'add returns clipped area');
  const originalArea = await pool.query('SELECT ST_Area(ST_GeomFromGeoJSON($1)::geography) AS area', [
    JSON.stringify(square(116.263, -8.704, 116.274, -8.697)),
  ]);
  const clippedArea = await pool.query('SELECT ST_Area(geom::geography) AS area FROM gis_area WHERE id=$1', [clippedId]);
  assert.ok(Number(clippedArea.rows[0].area) < Number(originalArea.rows[0].area));

  const fullyCovered = await request('/api/gis/edit', 'POST', {
    aksi: 'tambah',
    tabel: 'gis_area',
    geometry: square(116.258, -8.698, 116.268, -8.706),
    properties: { jenis: 'zona', kode: 'VERIFY-COVERED', nama: 'Harness covered' },
    hindari_tumpang: true,
  });
  expectStatus(fullyCovered, 400, 'fully overlapped add');
  assert.equal(fullyCovered.data.error, 'Polygon seluruhnya tertutup area lain');

  const updateTarget = await add(
    'gis_area',
    square(116.31, -8.75, 116.315, -8.745),
    { jenis: 'zona', kode: 'VERIFY-UPDATE-CLIP', nama: 'Harness update overlap' },
  );
  const version = (await featureById('gis_area', updateTarget.id)).properties.diubah_pada;
  const updated = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: 'gis_area',
    id: updateTarget.id,
    diubah_pada: version,
    geometry: square(116.253, -8.711, 116.287, -8.690),
    hindari_tumpang: true,
  });
  expectOk(updated, 'overlap clipping on update');
  assert.ok(Number(updated.data.clipped_m2) > 0, 'update returns clipped area');
}

async function testSplit() {
  const area = await add(
    'gis_area',
    square(116.32, -8.73, 116.34, -8.71),
    { jenis: 'aset', kode: 'VERIFY-SPLIT', nama: 'Harness split' },
  );
  const version = (await featureById('gis_area', area.id)).properties.diubah_pada;
  const invalid = await request('/api/gis/edit', 'POST', {
    aksi: 'potong',
    tabel: 'gis_area',
    id: area.id,
    garis: line(116.321, -8.735, 116.339),
    diubah_pada: version,
  });
  expectStatus(invalid, 400, 'line that misses area');
  assert.equal(invalid.data.error, 'Garis harus memotong polygon sepenuhnya');

  const split = await request('/api/gis/edit', 'POST', {
    aksi: 'potong',
    tabel: 'gis_area',
    id: area.id,
    garis: line(116.31, -8.72, 116.35),
    diubah_pada: version,
  });
  expectOk(split, 'split area');
  assert.ok(split.data.ids.length >= 2);
  split.data.ids.forEach((id) => created.gis_area.add(Number(id)));
  assert.ok(split.data.ids.map(Number).includes(area.id));
  await undo('potong', area.id);
  assert.ok(await featureById('gis_area', area.id));

  const versionAfterUndo = (await featureById('gis_area', area.id)).properties.diubah_pada;
  const conflictedSplit = await request('/api/gis/edit', 'POST', {
    aksi: 'potong',
    tabel: 'gis_area',
    id: area.id,
    garis: line(116.31, -8.72, 116.35),
    diubah_pada: versionAfterUndo,
  });
  expectOk(conflictedSplit, 'split for undo conflict');
  conflictedSplit.data.ids.forEach((id) => created.gis_area.add(Number(id)));
  const mainVersion = (await featureById('gis_area', area.id)).properties.diubah_pada;
  const changed = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: 'gis_area',
    id: area.id,
    diubah_pada: mainVersion,
    properties: { nama: 'Harness split changed elsewhere' },
  });
  expectOk(changed, 'change split piece before undo');
  const splitLog = await latestLog('potong', area.id);
  const conflict = await request('/api/gis/edit', 'POST', { aksi: 'batal', log_id: splitLog.id });
  expectStatus(conflict, 409, 'split undo conflict');
}

async function testMerge() {
  const first = await add(
    'gis_area',
    square(116.4, -8.72, 116.41, -8.71),
    { jenis: 'aset', kode: 'VERIFY-MERGE-1', nama: 'Harness merge utama' },
  );
  const second = await add(
    'gis_area',
    square(116.41, -8.72, 116.42, -8.71),
    { jenis: 'aset', kode: 'VERIFY-MERGE-2', nama: 'Harness merge kedua' },
  );
  const firstVersion = (await featureById('gis_area', first.id)).properties.diubah_pada;
  const secondVersion = (await featureById('gis_area', second.id)).properties.diubah_pada;
  const merged = await request('/api/gis/edit', 'POST', {
    aksi: 'gabung',
    tabel: 'gis_area',
    ids: [first.id, second.id],
    id_utama: first.id,
    versi: { [first.id]: firstVersion, [second.id]: secondVersion },
  });
  expectOk(merged, 'merge same-kind areas');
  assert.equal(Number(merged.data.feature.properties.id), first.id);
  assert.equal(merged.data.feature.properties.nama, 'Harness merge utama');
  await undo('gabung', first.id);
  assert.ok(await featureById('gis_area', first.id));
  assert.ok(await featureById('gis_area', second.id));

  const firstAfterUndo = (await featureById('gis_area', first.id)).properties.diubah_pada;
  const secondAfterUndo = (await featureById('gis_area', second.id)).properties.diubah_pada;
  const secondMerge = await request('/api/gis/edit', 'POST', {
    aksi: 'gabung',
    tabel: 'gis_area',
    ids: [first.id, second.id],
    id_utama: first.id,
    versi: { [first.id]: firstAfterUndo, [second.id]: secondAfterUndo },
  });
  expectOk(secondMerge, 'merge for undo conflict');
  const mergedVersion = (await featureById('gis_area', first.id)).properties.diubah_pada;
  const changed = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: 'gis_area',
    id: first.id,
    diubah_pada: mergedVersion,
    properties: { nama: 'Harness merged changed elsewhere' },
  });
  expectOk(changed, 'change merged area before undo');
  const mergeLog = await latestLog('gabung', first.id);
  const conflict = await request('/api/gis/edit', 'POST', { aksi: 'batal', log_id: mergeLog.id });
  expectStatus(conflict, 409, 'merge undo conflict');

  const otherKind = await add(
    'gis_area',
    square(116.43, -8.72, 116.44, -8.71),
    { jenis: 'wilayah', kode: 'VERIFY-MERGE-KIND', nama: 'Harness jenis berbeda' },
  );
  const currentFirst = (await featureById('gis_area', first.id)).properties.diubah_pada;
  const currentOther = (await featureById('gis_area', otherKind.id)).properties.diubah_pada;
  const rejected = await request('/api/gis/edit', 'POST', {
    aksi: 'gabung',
    tabel: 'gis_area',
    ids: [first.id, otherKind.id],
    id_utama: first.id,
    versi: { [first.id]: currentFirst, [otherKind.id]: currentOther },
  });
  expectStatus(rejected, 400, 'merge different kinds');
  assert.equal(rejected.data.error, 'Area yang digabung harus memiliki jenis yang sama.');
}

async function testImpactFixture() {
  const result = await request('/api/gis/pipa');
  expectStatus(result, 200, 'network-impact demo fixture');
  const features = result.data.features ?? [];
  const pipes = features.filter((feature) =>
    String(feature.properties?.kode_pipa ?? '').startsWith('DEMO-IMPACT-P'));
  const accessories = features.filter((feature) =>
    String(feature.properties?.kode_aksesoris ?? '').startsWith('DEMO-IMPACT-'));
  assert.equal(pipes.length, 7, 'network-impact fixture has seven connected pipes');
  assert.equal(accessories.length, 4, 'network-impact fixture has a reservoir and three valves');
  assert.equal(accessories.filter((feature) => feature.properties?.kategori === 'valve').length, 3);
  assert.equal(accessories.filter((feature) => feature.properties?.kategori === 'reservoir').length, 1);
}

async function run() {
  const health = await request('/health');
  expectOk(health, 'harness health');
  await testImpactFixture();

  const metaBefore = await request('/api/gis/pipa?meta=1');
  expectStatus(metaBefore, 200, 'GIS metadata');
  assert.ok(metaBefore.data.signature);

  await testCrudAndUndo('gis_pipa', line(116.3, -8.73, 116.31), {
    nama_jalur: 'Harness CRUD pipa',
    kategori: 'Distribusi',
    kode_pipa: `VERIFY-PIPE-${Date.now()}`,
  });
  await testCrudAndUndo('gis_aksesoris', point(116.3, -8.73), {
    nama_aksesoris: 'Harness CRUD valve',
    kategori: 'valve',
    kode_aksesoris: `VERIFY-VALVE-${Date.now()}`,
  });

  const metaGuest = await request('/api/gis/pipa', 'GET', undefined, { 'x-local-role': 'guest' });
  expectStatus(metaGuest, 403, 'guest GIS access');
  const noConfirmation = await request('/api/gis/pipa', 'POST', { type: 'FeatureCollection', features: [] });
  expectStatus(noConfirmation, 400, 'whole-network replacement confirmation gate');
  const masterModuleSession = await request('/api/auth?action=me', 'GET', undefined, { 'x-local-role': 'master-nonadmin' });
  expectOk(masterModuleSession, 'master-module non-admin session');
  assert.equal(masterModuleSession.data.user.isAdmin, false);
  assert.ok(masterModuleSession.data.user.modules.includes('master'));
  const nonAdminHistory = await request('/api/gis/edit?riwayat=1', 'GET', undefined, {
    'x-local-role': 'master-nonadmin',
  });
  expectStatus(nonAdminHistory, 403, 'master-module non-admin edit history access');
  const nonAdminEdit = await request(
    '/api/gis/edit',
    'POST',
    { aksi: 'tambah', tabel: 'gis_area', geometry: square(116.31, -8.72, 116.32, -8.71), properties: { jenis: 'zona', nama: 'No access' } },
    { 'x-local-role': 'master-nonadmin' },
  );
  expectStatus(nonAdminEdit, 403, 'master-module non-admin edit access');

  const baseArea = await add(
    'gis_area',
    square(116.36, -8.75, 116.37, -8.74),
    { jenis: 'aset', kode: 'VERIFY-AREA-CRUD', nama: 'Harness CRUD area' },
  );
  const metaAfterArea = await request('/api/gis/pipa?meta=1');
  expectStatus(metaAfterArea, 200, 'GIS metadata after area insert');
  assert.notEqual(metaAfterArea.data.signature, metaBefore.data.signature, 'area changes the GIS signature');
  const areaFeature = await featureById('gis_area', baseArea.id);
  assert.equal(areaFeature.properties._tabel, 'gis_area');
  assert.match(areaFeature.properties.diubah_pada, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
  await undo('tambah', baseArea.id);

  await testCrudAndUndo('gis_area', square(116.36, -8.75, 116.37, -8.74), {
    jenis: 'aset',
    kode: `VERIFY-AREA-${Date.now()}`,
    nama: 'Harness CRUD area undo',
  });

  await testImportAndUndo();
  await testAreaMetrics();
  await testOverlap();
  await testSplit();
  await testMerge();

  const history = await request('/api/gis/edit?riwayat=1');
  expectOk(history, 'final edit history');
  assert.ok(history.data.riwayat.length <= 50);
  console.log('PostGIS GIS API verification passed: schema, GET/signature, CRUD, conflicts, audit, undo, import, overlap, metrics, split, merge, admin guard, and guest/replacement guards.');
}

try {
  await run();
} finally {
  await cleanup();
  await pool.end();
}
