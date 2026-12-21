import assert from 'node:assert/strict';
import { Pool } from 'pg';

const origin = process.env.LOCAL_GIS_API_ORIGIN || 'http://127.0.0.1:4171';
const databaseUrl = process.env.PDAM_LOCAL_PG_URL || 'postgresql://postgres:x@127.0.0.1:55432/postgres';
const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const created = {
  gis_pipa: new Set(),
  gis_aksesoris: new Set(),
  gis_area: new Set(),
  dist_bak: new Set(),
  dist_valve: new Set(),
};
const createdCustomerCodes = new Set();
const createdZoneCodes = new Set();
let createdCustomerTable = false;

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
  if (createdCustomerCodes.size) {
    await pool.query('DELETE FROM gis_pelanggan WHERE kode_pelanggan = ANY($1::varchar[])', [[...createdCustomerCodes]]);
  }
  if (createdZoneCodes.size) {
    await pool.query('DELETE FROM dist_zona WHERE kode_wilayah = ANY($1::varchar[])', [[...createdZoneCodes]]);
  }
  for (const [table, idsSet] of Object.entries(created)) {
    const ids = [...idsSet];
    if (!ids.length) continue;
    await pool.query(`DELETE FROM ${table} WHERE id = ANY($1::int[])`, [ids]);
    await pool.query('DELETE FROM gis_edit_log WHERE fitur_ids && $1::int[]', [ids]);
  }
  if (createdCustomerTable) await pool.query('DROP TABLE IF EXISTS gis_pelanggan');
}

async function ensureCustomerFixtureTable() {
  const exists = await pool.query(`SELECT to_regclass('public.gis_pelanggan') AS table_name`);
  if (exists.rows[0]?.table_name) return;
  await pool.query(`
    CREATE TABLE gis_pelanggan (
      id SERIAL PRIMARY KEY,
      kode_pelanggan VARCHAR(50) UNIQUE NOT NULL,
      nama_pelanggan VARCHAR(255) NOT NULL,
      alamat TEXT,
      kode_wilayah VARCHAR(20) NOT NULL,
      nama_wilayah VARCHAR(100),
      kode_kecamatan VARCHAR(10) NOT NULL,
      golongan VARCHAR(20) NOT NULL,
      status_sambungan VARCHAR(30) DEFAULT 'Aktif',
      geom geometry(Point, 4326)
    )
  `);
  createdCustomerTable = true;
}

async function testPelangganArea() {
  await ensureCustomerFixtureTable();
  const suffix = Date.now();
  const fixtures = [
    [`VERIFY-CUST-${suffix}-1`, 'Fixture pelanggan satu', 116.450, -8.700, 'Aktif'],
    [`VERIFY-CUST-${suffix}-2`, 'Fixture pelanggan dua', 116.456, -8.704, 'Nonaktif'],
    [`VERIFY-CUST-${suffix}-3`, 'Fixture pelanggan luar', 116.485, -8.709, 'Aktif'],
  ];
  const values = [];
  const placeholders = fixtures.map(([kode, nama, longitude, latitude, status], index) => {
    const offset = index * 10;
    values.push(kode, nama, 'Jalan Harness', '0701', 'Praya Barat', '07', 'R1', status, longitude, latitude);
    return `($${offset + 1},$${offset + 2},$${offset + 3},$${offset + 4},$${offset + 5},$${offset + 6},$${offset + 7},$${offset + 8},ST_SetSRID(ST_MakePoint($${offset + 9},$${offset + 10}),4326))`;
  });
  await pool.query(`
    INSERT INTO gis_pelanggan
      (kode_pelanggan,nama_pelanggan,alamat,kode_wilayah,nama_wilayah,kode_kecamatan,golongan,status_sambungan,geom)
    VALUES ${placeholders.join(',')}
  `, values);
  fixtures.forEach(([kode]) => createdCustomerCodes.add(kode));

  const createdArea = await add(
    'gis_area',
    square(116.448, -8.706, 116.460, -8.698),
    { jenis: 'zona', kode: `VERIFY-CUSTOMER-AREA-${suffix}`, nama: 'Harness pelanggan area' },
  );
  assert.equal(createdArea.result.data.jumlah_pelanggan, 2, 'area add returns the contained customer count');

  const detail = await request(`/api/gis/edit?pelanggan_area=${createdArea.id}`);
  expectOk(detail, 'GET customers inside area');
  assert.equal(Number(detail.data.area.id), createdArea.id);
  assert.equal(detail.data.area.nama, 'Harness pelanggan area');
  assert.equal(detail.data.total, 2);
  assert.equal(detail.data.rows.length, 2);
  assert.deepEqual(detail.data.rows.map((row) => row.kode_pelanggan), fixtures.slice(0, 2).map(([kode]) => kode));
  assert.equal(Number(detail.data.rows[0].latitude), -8.700);
  assert.equal(Number(detail.data.rows[0].longitude), 116.450);
  assert.equal(detail.data.ringkasan.reduce((sum, row) => sum + Number(row.jumlah), 0), 2);
  assert.deepEqual(new Set(detail.data.ringkasan.map((row) => row.status_sambungan)), new Set(['Aktif', 'Nonaktif']));

  const noRows = await request(`/api/gis/edit?pelanggan_area=${createdArea.id}&limit=0`);
  expectOk(noRows, 'GET area count without rows');
  assert.equal(noRows.data.total, 2);
  assert.equal(noRows.data.rows.length, 0);

  const summary = await request('/api/gis/edit?pelanggan_area=ringkas');
  expectOk(summary, 'GET area customer counts');
  assert.equal(Number(summary.data.jumlah.find((item) => Number(item.id) === createdArea.id)?.jumlah), 2);

  const version = (await featureById('gis_area', createdArea.id)).properties.diubah_pada;
  const updated = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: 'gis_area',
    id: createdArea.id,
    diubah_pada: version,
    properties: { nama: 'Harness pelanggan area diubah' },
  });
  expectOk(updated, 'update area with customer count');
  assert.equal(updated.data.jumlah_pelanggan, 2);

  const invalidId = await request('/api/gis/edit?pelanggan_area=bukan-id');
  expectStatus(invalidId, 400, 'invalid area customer id');
  const missingArea = await request('/api/gis/edit?pelanggan_area=2147483647');
  expectStatus(missingArea, 404, 'missing area customer id');
  const nonAdmin = await request(`/api/gis/edit?pelanggan_area=${createdArea.id}`, 'GET', undefined, {
    'x-local-role': 'master-nonadmin',
  });
  expectStatus(nonAdmin, 403, 'master-module non-admin area customer access');
  const guest = await request('/api/gis/edit?pelanggan_area=ringkas', 'GET', undefined, {
    'x-local-role': 'guest',
  });
  expectStatus(guest, 403, 'guest area customer access');
}

async function testPelangganValve() {
  await ensureCustomerFixtureTable();
  const suffix = Date.now();
  const kodeWilayah = `VV${suffix}`;
  const fixtures = [
    [`VERIFY-VALVE-CUST-${suffix}-1`, -100.000, 35.000],
    [`VERIFY-VALVE-CUST-${suffix}-2`, -100.005, 35.004],
    [`VERIFY-VALVE-CUST-${suffix}-3`, -99.980, 35.009],
    [`VERIFY-VALVE-CUST-${suffix}-4`, -99.975, 35.012],
  ];
  const customerValues = [];
  const customerPlaceholders = fixtures.map(([kode, longitude, latitude], index) => {
    const offset = index * 10;
    customerValues.push(
      kode, `Fixture valve ${index + 1}`, 'Jalan Harness Valve', kodeWilayah,
      'Wilayah Harness Valve', '07', 'R1', 'Aktif', longitude, latitude,
    );
    return `($${offset + 1},$${offset + 2},$${offset + 3},$${offset + 4},$${offset + 5},$${offset + 6},$${offset + 7},$${offset + 8},ST_SetSRID(ST_MakePoint($${offset + 9},$${offset + 10}),4326))`;
  });
  await pool.query(`
    INSERT INTO gis_pelanggan
      (kode_pelanggan,nama_pelanggan,alamat,kode_wilayah,nama_wilayah,kode_kecamatan,golongan,status_sambungan,geom)
    VALUES ${customerPlaceholders.join(',')}
  `, customerValues);
  fixtures.forEach(([kode]) => createdCustomerCodes.add(kode));

  const bakResult = await pool.query(
    `INSERT INTO dist_bak (nama,tinggi_m,luas_dasar_m2,batas_bawah_m,batas_atas_m,is_demo)
     VALUES ($1,6,200,1.2,5.4,FALSE) RETURNING id`,
    [`Harness bak valve ${suffix}`],
  );
  const bakId = Number(bakResult.rows[0].id);
  created.dist_bak.add(bakId);
  const valveAResult = await pool.query(
    `INSERT INTO dist_valve (bak_id,nama,putaran_penuh,is_demo)
     VALUES ($1,$2,12,FALSE) RETURNING id`,
    [bakId, `Harness valve area ${suffix}`],
  );
  const valveA = Number(valveAResult.rows[0].id);
  created.dist_valve.add(valveA);
  const valveBResult = await pool.query(
    `INSERT INTO dist_valve (bak_id,nama,putaran_penuh,is_demo)
     VALUES ($1,$2,12,FALSE) RETURNING id`,
    [bakId, `Harness valve wilayah ${suffix}`],
  );
  const valveB = Number(valveBResult.rows[0].id);
  created.dist_valve.add(valveB);
  await pool.query(
    'INSERT INTO dist_zona (kode_wilayah,valve_id,is_demo) VALUES ($1,$2,FALSE)',
    [kodeWilayah, valveB],
  );
  createdZoneCodes.add(kodeWilayah);

  const areaResult = await pool.query(`
    INSERT INTO gis_area (jenis,kode,nama,kode_wilayah,kode_kecamatan,warna,atribut,geom,valve_id)
    VALUES (
      'zona',$1,$2,$3,'07','#059669','{}'::jsonb,
      ST_Multi(ST_GeomFromGeoJSON($4))::geometry(MultiPolygon,4326),$5
    )
    RETURNING id
  `, [
    `VERIFY-VALVE-AREA-${suffix}`,
    `Harness area valve ${suffix}`,
    kodeWilayah,
    JSON.stringify(square(-100.010, 34.995, -99.990, 35.010)),
    valveA,
  ]);
  const areaId = Number(areaResult.rows[0].id);
  created.gis_area.add(areaId);

  const state = await request('/api/distribusi?hari=31');
  expectOk(state, 'GET distribution state with valve-linked area counts');
  const areaValve = state.data.areaValve.find((area) => Number(area.valveId) === valveA);
  assert.ok(areaValve, 'readState contains the linked service area');
  assert.equal(Number(areaValve.areaId), areaId);
  assert.equal(Number(areaValve.pelanggan), 2, 'readState counts customers inside the linked area');
  assert.deepEqual(
    state.data.pelangganAreaValve
      .filter((row) => Number(row.valveId) === valveA)
      .map((row) => [row.kodeWilayah, Number(row.jumlah)]),
    [[kodeWilayah, 2]],
    'readState aggregates unique area customers by valve and wilayah',
  );

  const detailArea = await request(`/api/distribusi?pelanggan_valve=${valveA}`);
  expectOk(detailArea, 'GET valve customers from area');
  assert.equal(detailArea.data.valve.nama, `Harness valve area ${suffix}`);
  assert.equal(detailArea.data.sumber, 'area');
  assert.equal(detailArea.data.total, 2);
  assert.equal(detailArea.data.rows.length, 2);
  assert.deepEqual(
    Object.keys(detailArea.data.rows[0]).sort(),
    [
      'alamat', 'golongan', 'kode_kecamatan', 'kode_pelanggan', 'kode_wilayah',
      'latitude', 'longitude', 'nama_pelanggan', 'nama_wilayah', 'status_sambungan',
    ].sort(),
    'valve detail rows contain only the documented columns',
  );
  assert.deepEqual(
    detailArea.data.rows.map((row) => row.kode_pelanggan),
    fixtures.slice(0, 2).map(([kode]) => kode),
  );
  assert.equal(detailArea.data.ringkasan.reduce((sum, row) => sum + Number(row.jumlah), 0), 2);

  const detailAreaNoRows = await request(`/api/distribusi?pelanggan_valve=${valveA}&limit=0`);
  expectOk(detailAreaNoRows, 'GET area valve summary without rows');
  assert.equal(detailAreaNoRows.data.total, 2);
  assert.equal(detailAreaNoRows.data.rows.length, 0);
  assert.equal(detailAreaNoRows.data.ringkasan.length, 1);

  const detailWilayah = await request(`/api/distribusi?pelanggan_valve=${valveB}`);
  expectOk(detailWilayah, 'GET valve customers from wilayah fallback');
  assert.equal(detailWilayah.data.sumber, 'wilayah');
  assert.equal(detailWilayah.data.total, 4);
  assert.equal(detailWilayah.data.rows.length, 4);

  expectStatus(await request('/api/distribusi?pelanggan_valve=not-an-id'), 400, 'invalid valve ID');
  expectStatus(await request('/api/distribusi?pelanggan_valve=999999999'), 404, 'missing valve ID');
  expectStatus(
    await request(`/api/distribusi?pelanggan_valve=${valveA}&limit=5001`),
    400,
    'valve customer limit over maximum',
  );
  expectStatus(
    await request(`/api/distribusi?pelanggan_valve=${valveA}`, 'GET', undefined, { 'x-local-role': 'guest' }),
    403,
    'guest valve customer access',
  );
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
  const overlapBase = await add(
    'gis_area',
    square(-80.010, 19.990, -80.000, 20.000),
    { jenis: 'zona', kode: 'VERIFY-OVERLAP-BASE', nama: 'Harness overlap base' },
  );
  const clippedGeometry = square(-80.005, 19.985, -79.995, 19.995);
  const clipped = await request('/api/gis/edit', 'POST', {
    aksi: 'tambah',
    tabel: 'gis_area',
    geometry: clippedGeometry,
    properties: { jenis: 'zona', kode: 'VERIFY-CLIP', nama: 'Harness overlap clip' },
    hindari_tumpang: true,
  });
  expectOk(clipped, 'overlap clipping on add');
  const clippedId = Number(clipped.data.feature.properties.id);
  created.gis_area.add(clippedId);
  assert.ok(Number(clipped.data.clipped_m2) > 0, 'add returns clipped area');
  const originalArea = await pool.query('SELECT ST_Area(ST_GeomFromGeoJSON($1)::geography) AS area', [
    JSON.stringify(clippedGeometry),
  ]);
  const clippedArea = await pool.query('SELECT ST_Area(geom::geography) AS area FROM gis_area WHERE id=$1', [clippedId]);
  assert.ok(Number(clippedArea.rows[0].area) < Number(originalArea.rows[0].area));

  const fullyCovered = await request('/api/gis/edit', 'POST', {
    aksi: 'tambah',
    tabel: 'gis_area',
    geometry: square(-80.010, 19.990, -80.000, 20.000),
    properties: { jenis: 'zona', kode: 'VERIFY-COVERED', nama: 'Harness covered' },
    hindari_tumpang: true,
  });
  expectStatus(fullyCovered, 400, 'fully overlapped add');
  assert.equal(fullyCovered.data.error, 'Polygon seluruhnya tertutup area lain');

  const updateTarget = await add(
    'gis_area',
    square(-80.040, 19.960, -80.035, 19.965),
    { jenis: 'zona', kode: 'VERIFY-UPDATE-CLIP', nama: 'Harness update overlap' },
  );
  const version = (await featureById('gis_area', updateTarget.id)).properties.diubah_pada;
  const updated = await request('/api/gis/edit', 'POST', {
    aksi: 'ubah',
    tabel: 'gis_area',
    id: updateTarget.id,
    diubah_pada: version,
    geometry: square(-80.015, 19.985, -79.995, 20.005),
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

  await testPelangganArea();
  await testPelangganValve();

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
  console.log('PostGIS GIS API verification passed: schema, GET/signature, CRUD, conflicts, audit, undo, import, overlap, metrics, polygon customer counts, valve area/fallback counts and pagination, split, merge, admin guard, and guest/replacement guards.');
}

try {
  await run();
} finally {
  await cleanup();
  await pool.end();
}
