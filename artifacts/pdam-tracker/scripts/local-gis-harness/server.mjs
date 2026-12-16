import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { Pool } from 'pg';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(scriptDir, '../..');
const repoDir = path.resolve(appDir, '../..');
const apiDir = path.join(repoDir, 'api');
const apiPort = Number(process.env.LOCAL_GIS_API_PORT || 4171);
const databaseUrl = process.env.PDAM_LOCAL_PG_URL || 'postgresql://postgres:x@127.0.0.1:55432/postgres';
const pool = new Pool({ connectionString: databaseUrl, max: 6 });

function query(text, values = []) {
  const execute = async (client) => {
    try {
      return (await client.query(text, values)).rows;
    } catch (error) {
      console.error('PostGIS query failed:', error.message);
      throw error;
    }
  };
  return {
    execute,
    then(resolve, reject) {
      return execute(pool).then(resolve, reject);
    },
  };
}

const sql = {
  query,
  async transaction(queries) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const results = [];
      for (const item of queries) {
        results.push(item && typeof item.execute === 'function' ? await item.execute(client) : await item);
      }
      await client.query('COMMIT');
      return results;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

const vite = await createViteServer({
  configFile: path.join(appDir, 'vite.config.ts'),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const editModule = await vite.ssrLoadModule(path.join(apiDir, 'gis/edit.ts'));
const pipaModule = await vite.ssrLoadModule(path.join(apiDir, 'gis/pipa.ts'));
const schemaModule = await vite.ssrLoadModule(path.join(apiDir, '_lib/gis-schema.ts'));
const distributionModule = await vite.ssrLoadModule(path.join(apiDir, 'distribusi.ts'));

const master = {
  id: 1,
  name: 'Master GIS Lokal',
  username: 'gis-master',
  isAdmin: true,
  modules: ['peta', 'koreksi', 'distribusi', 'master'],
  sumberIds: [],
  bakIds: [],
};
const masterModuleNonAdmin = {
  id: 2,
  name: 'Petugas Master Lokal',
  username: 'gis-petugas',
  isAdmin: false,
  modules: ['peta', 'koreksi', 'distribusi', 'master'],
  sumberIds: [],
  bakIds: [],
};
const guest = {
  id: 0,
  name: 'Akses Cepat Lokal',
  username: 'akses-cepat',
  isAdmin: false,
  modules: ['peta', 'koreksi'],
  sumberIds: [],
  bakIds: [],
  tamu: true,
};

const customers = [
  ['070100001', 'Pelanggan Praya 01', 116.2702, -8.7007, '0701'],
  ['070100002', 'Pelanggan Praya 02', 116.2761, -8.7042, '0701'],
  ['070200003', 'Pelanggan Praya 03', 116.2854, -8.7091, '0702'],
].map(([kode, nama, longitude, latitude, kodeWilayah]) => ({
  id: kode,
  kode_pelanggan: kode,
  nama_pelanggan: nama,
  alamat: 'Area Praya, Lombok Tengah',
  kode_kecamatan: '07',
  kode_wilayah: kodeWilayah,
  nama_wilayah: kodeWilayah === '0701' ? 'Praya Barat' : 'Praya Timur',
  golongan: 'R1',
  uraian_golongan: 'Rumah Tangga',
  status_sambungan: 'Aktif',
  latitude,
  longitude,
  is_flagged: false,
  flag_reasons: [],
  spatial_anomaly: null,
  colocation_anomaly: null,
  nomor_meter: `M-${kode.slice(-4)}`,
}));

const wilayah = [
  { kode: '0701', nama: 'Praya Barat', kodeKecamatan: '07', namaKecamatan: 'Praya', warna: '#2563EB', centerLat: -8.704, centerLng: 116.272, totalPelanggan: 2 },
  { kode: '0702', nama: 'Praya Timur', kodeKecamatan: '07', namaKecamatan: 'Praya', warna: '#059669', centerLat: -8.709, centerLng: 116.285, totalPelanggan: 1 },
];

async function seed() {
  await schemaModule.ensureGisTables(sql);
  await distributionModule.ensureTables(sql);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS gis_pelanggan (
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
  await sql.query(`
    INSERT INTO gis_pelanggan
      (kode_pelanggan,nama_pelanggan,alamat,kode_wilayah,nama_wilayah,kode_kecamatan,golongan,status_sambungan,geom)
    VALUES
      ('070100001','Pelanggan Praya 01','Area Praya, Lombok Tengah','0701','Praya Barat','07','R1','Aktif',ST_SetSRID(ST_MakePoint(116.2702,-8.7007),4326)),
      ('070100002','Pelanggan Praya 02','Area Praya, Lombok Tengah','0701','Praya Barat','07','R1','Aktif',ST_SetSRID(ST_MakePoint(116.2761,-8.7042),4326)),
      ('070200003','Pelanggan Praya 03','Area Praya, Lombok Tengah','0702','Praya Timur','07','R1','Aktif',ST_SetSRID(ST_MakePoint(116.2854,-8.7091),4326))
    ON CONFLICT (kode_pelanggan) DO UPDATE SET
      nama_pelanggan=EXCLUDED.nama_pelanggan, geom=EXCLUDED.geom,
      kode_wilayah=EXCLUDED.kode_wilayah, nama_wilayah=EXCLUDED.nama_wilayah
  `);
  await sql.query(`
    INSERT INTO gis_pipa (kode_pipa,nama_jalur,kategori,material,diameter_mm,panjang_m,status,atribut,geom)
    VALUES
      ('PIPA-LOCAL-01','Jalur Praya Utara','Distribusi','PVC',110,0,'Aktif','{"sumber_air":"WTP Praya"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.260 -8.700,116.270 -8.700,116.280 -8.704)',4326)),
      ('PIPA-LOCAL-02','Jalur Praya Selatan','Retikulasi','HDPE',75,0,'Aktif','{"sumber_air":"WTP Praya"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.265 -8.712,116.275 -8.708,116.286 -8.710)',4326)),
      ('DEMO-IMPACT-P1','Jaringan demo dampak 1','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.250 -8.700,116.251 -8.700)',4326)),
      ('DEMO-IMPACT-P2','Jaringan demo dampak 2','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.251 -8.700,116.252 -8.700)',4326)),
      ('DEMO-IMPACT-P3','Jaringan demo dampak 3','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.252 -8.700,116.252 -8.701)',4326)),
      ('DEMO-IMPACT-P4','Jaringan demo dampak 4','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.252 -8.701,116.251 -8.701)',4326)),
      ('DEMO-IMPACT-P5','Jaringan demo dampak 5','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.251 -8.701,116.250 -8.700)',4326)),
      ('DEMO-IMPACT-P6','Jaringan demo cabang 1','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.252 -8.700,116.253 -8.700)',4326)),
      ('DEMO-IMPACT-P7','Jaringan demo cabang 2','Distribusi','PVC',110,0,'Aktif','{"demo":"analisis"}'::jsonb,
        ST_GeomFromText('LINESTRING(116.253 -8.700,116.254 -8.700)',4326))
    ON CONFLICT (kode_pipa) DO UPDATE SET
      nama_jalur=EXCLUDED.nama_jalur, kategori=EXCLUDED.kategori, material=EXCLUDED.material,
      diameter_mm=EXCLUDED.diameter_mm, status=EXCLUDED.status, geom=EXCLUDED.geom, atribut=EXCLUDED.atribut
  `);
  await sql.query(`
    INSERT INTO gis_aksesoris (kode_aksesoris,nama_aksesoris,kategori,tipe,kondisi,geom)
    VALUES
      ('VAL-LOCAL-01','Valve Praya Utara','valve','Gate valve','Baik',ST_SetSRID(ST_MakePoint(116.270,-8.702),4326)),
      ('VAL-LOCAL-02','Valve Praya Selatan','valve','Gate valve','Baik',ST_SetSRID(ST_MakePoint(116.280,-8.708),4326)),
      ('DEMO-IMPACT-RES','Reservoir demo jaringan','reservoir','Reservoir','Baik',ST_SetSRID(ST_MakePoint(116.250,-8.700),4326)),
      ('DEMO-IMPACT-V1','Valve demo loop','valve','Gate valve','Baik',ST_SetSRID(ST_MakePoint(116.251,-8.700),4326)),
      ('DEMO-IMPACT-V2','Valve demo cabang hulu','valve','Gate valve','Baik',ST_SetSRID(ST_MakePoint(116.253,-8.700),4326)),
      ('DEMO-IMPACT-V3','Valve demo cabang hilir','valve','Gate valve','Baik',ST_SetSRID(ST_MakePoint(116.254,-8.700),4326))
    ON CONFLICT (kode_aksesoris) DO UPDATE SET
      nama_aksesoris=EXCLUDED.nama_aksesoris, kategori=EXCLUDED.kategori, tipe=EXCLUDED.tipe,
      kondisi=EXCLUDED.kondisi, geom=EXCLUDED.geom
  `);
  await sql.query(`DELETE FROM gis_area WHERE nama LIKE 'Harness %'`);
  await sql.query(`
    INSERT INTO gis_area (jenis,kode,nama,kode_wilayah,kode_kecamatan,warna,atribut,geom)
    VALUES
      ('zona','Z-LOCAL-01','Harness Zona Utara','0701','07','#059669','{"sumber":"lokal"}'::jsonb,
        ST_GeomFromText('MULTIPOLYGON(((116.258 -8.698,116.268 -8.698,116.268 -8.706,116.258 -8.706,116.258 -8.698)))',4326)),
      ('wilayah','W-LOCAL-01','Harness Wilayah Praya','0701','07','#2563EB','{"sumber":"lokal"}'::jsonb,
        ST_GeomFromText('MULTIPOLYGON(((116.271 -8.700,116.280 -8.700,116.280 -8.708,116.271 -8.708,116.271 -8.700)))',4326)),
      ('kecamatan','K-LOCAL-01','Harness Kecamatan Praya','0702','07','#64748B','{"sumber":"lokal"}'::jsonb,
        ST_GeomFromText('MULTIPOLYGON(((116.283 -8.703,116.293 -8.703,116.293 -8.713,116.283 -8.713,116.283 -8.703)))',4326))
  `);
  console.log('Seeded local PostGIS with pipes, accessories, areas, customers, and the network-impact demo near Praya.');
}

function localRole(req) {
  if (req.headers['x-local-role'] === 'guest') return guest;
  if (req.headers['x-local-role'] === 'master-nonadmin') return masterModuleNonAdmin;
  const cookie = String(req.headers.cookie || '');
  const referer = String(req.headers.referer || '');
  if (/pdam_local_guest=1/.test(cookie) || /[?&]local-role=guest(?:&|$)/.test(referer)) return guest;
  if (/[?&]local-role=master-nonadmin(?:&|$)/.test(referer)) return masterModuleNonAdmin;
  return master;
}

function makeResponse(res) {
  return {
    setHeader(name, value) {
      res.setHeader(name, value);
    },
    status(code) {
      res.statusCode = code;
      return this;
    },
    json(value) {
      if (!res.writableEnded) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(value));
      }
      return this;
    },
    end() {
      if (!res.writableEnded) res.end();
      return this;
    },
  };
}

async function readRequestBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return '';
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function json(res, status, value) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
}

const server = createHttpServer(async (request, response) => {
  const parsedUrl = new URL(request.url || '/', 'http://localhost');
  request.query = Object.fromEntries(parsedUrl.searchParams.entries());
  request.body = await readRequestBody(request);

  if (parsedUrl.pathname === '/health') return json(response, 200, { ok: true, database: 'PostGIS 16' });
  if (parsedUrl.pathname === '/api/auth') {
    const action = parsedUrl.searchParams.get('action');
    const user = localRole(request);
    if (action === 'opsi') return json(response, 200, { ok: true, aksesCepat: true });
    if (action === 'logout') {
      response.setHeader('Set-Cookie', 'pdam_local_guest=; Path=/; Max-Age=0; SameSite=Lax');
      return json(response, 200, { ok: true });
    }
    if (action === 'cepat') {
      response.setHeader('Set-Cookie', 'pdam_local_guest=1; Path=/; SameSite=Lax');
      return json(response, 200, { ok: true, user: guest });
    }
    if (action === 'login') return json(response, 200, { ok: true, user: master });
    if (action === 'me') return json(response, 200, { ok: true, user });
    return json(response, 404, { ok: false, error: 'Aksi lokal tidak dikenal.' });
  }
  if (parsedUrl.pathname === '/api/distribusi') {
    const user = localRole(request);
    if (user.tamu || !user.modules.some((module) => ['distribusi', 'peta', 'master'].includes(module))) {
      return json(response, 403, { ok: false, error: 'Akses cepat tidak memiliki akses ke data distribusi.' });
    }
    try {
      if (parsedUrl.searchParams.has('pelanggan_valve')) {
        const idText = parsedUrl.searchParams.get('pelanggan_valve') || '';
        const valveId = /^-?\d+$/.test(idText) ? Number(idText) : NaN;
        if (!Number.isSafeInteger(valveId) || valveId < 1) {
          return json(response, 400, { ok: false, error: 'ID valve harus berupa bilangan bulat.' });
        }
        const limitText = parsedUrl.searchParams.get('limit');
        const offsetText = parsedUrl.searchParams.get('offset');
        const limit = limitText === null ? 100 : (/^\d+$/.test(limitText) ? Number(limitText) : NaN);
        const offset = offsetText === null ? 0 : (/^\d+$/.test(offsetText) ? Number(offsetText) : NaN);
        if (!Number.isSafeInteger(limit) || limit < 0 || limit > 5000 || !Number.isSafeInteger(offset) || offset < 0) {
          return json(response, 400, { ok: false, error: 'Batas halaman atau offset tidak valid.' });
        }
        const pelanggan = await distributionModule.readPelangganValve(sql, valveId, limit, offset);
        if (!pelanggan) return json(response, 404, { ok: false, error: 'Valve tidak ditemukan.' });
        return json(response, 200, { ok: true, ...pelanggan });
      }
      const versi = await distributionModule.bacaVersi(sql);
      if (parsedUrl.searchParams.get('versi') === '1') return json(response, 200, { ok: true, versi });
      const hari = Math.min(400, Math.max(1, Math.round(Number(parsedUrl.searchParams.get('hari'))) || 30));
      return json(response, 200, { ok: true, ...(await distributionModule.readState(sql, user, hari)), versi });
    } catch (error) {
      console.error('Local distribution request failed:', error);
      return json(response, 500, { ok: false, error: 'Permintaan distribusi lokal gagal.' });
    }
  }
  if (parsedUrl.pathname === '/api/gis/wilayah' || parsedUrl.pathname === '/api/wilayah') {
    return json(response, 200, { ok: true, count: wilayah.length, wilayah });
  }
  if (parsedUrl.pathname === '/api/gis/pelanggan' || parsedUrl.pathname === '/api/pelanggan') {
    if (parsedUrl.searchParams.get('meta') === '1') {
      return json(response, 200, { ok: true, meta: true, count: customers.length, signature: `local-praya-${Date.now()}` });
    }
    const limit = Math.max(1, Number(parsedUrl.searchParams.get('limit')) || 3000);
    const offset = Math.max(0, Number(parsedUrl.searchParams.get('offset')) || 0);
    return json(response, 200, {
      ok: true,
      count: customers.length,
      pelanggan: customers.slice(offset, offset + limit),
      hasMore: offset + limit < customers.length,
    });
  }
  if (parsedUrl.pathname !== '/api/gis/pipa' && parsedUrl.pathname !== '/api/gis/edit') {
    return json(response, 404, { ok: false, error: 'Endpoint lokal tidak ditemukan.' });
  }

  const apiRequest = {
    method: request.method,
    url: request.url,
    query: request.query,
    body: request.body,
    headers: request.headers,
  };
  const apiResponse = makeResponse(response);
  const user = localRole(request);
  try {
    if (parsedUrl.pathname === '/api/gis/pipa') {
      await pipaModule.handleGisPipa(apiRequest, apiResponse, sql, user);
    } else {
      await editModule.handleGisEdit(apiRequest, apiResponse, sql, user);
    }
  } catch (error) {
    console.error('Local API handler failed:', error);
    if (!response.writableEnded) json(response, 500, { ok: false, error: error.message || 'Local API error' });
  }
});

await seed();
server.listen(apiPort, '0.0.0.0', () => {
  console.log(`Local GIS API listening at http://127.0.0.1:${apiPort}`);
});

async function shutdown() {
  server.close();
  await pool.end();
  await vite.close();
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
