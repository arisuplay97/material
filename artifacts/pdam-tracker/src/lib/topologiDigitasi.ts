import { bangunGrafJaringan, telusuri, type KoordinatJaringan as Pos } from './analisisJaringan.ts';
import { wgs84ToUtm } from './utm.ts';

export type Fitur = { type: 'Feature'; geometry: any; properties: Record<string, any> };
export type { Pos };
export const namaFitur = (p: Fitur['properties']) =>
  String(p.nama_jalur || p.nama_aksesoris || p.nama || p.kode_pipa || p.kode_aksesoris || p.kode || 'Tanpa nama');
export const kodeFitur = (p: Fitur['properties']) => String(p.kode_pipa || p.kode_aksesoris || p.kode || '#' + p.id);
export const pipaPeta = (f: Fitur) =>
  f.properties?._tabel === 'gis_pipa' || f.properties?.layer_source === 'existing.geojson';
export function pusat(f: Fitur): Pos | undefined {
  let pos = f.geometry?.coordinates;
  while (Array.isArray(pos?.[0])) pos = pos[0];
  if (Array.isArray(pos) && pos.length >= 2 && pos.slice(0, 2).every(Number.isFinite)) return [pos[0], pos[1]];
  return undefined;
}
export type Kandidat = {
  id: number;
  versi: string;
  nama: string;
  kode: string;
  pos: Pos;
  jarak: number;
  ujung: boolean;
};
export function pipaDekat(features: Fitur[], [x, y]: Pos) {
  const mx = 111320 * Math.cos((y * Math.PI) / 180),
    my = 110574;
  const result: Kandidat[] = [];
  for (const f of features) {
    const p = f.properties;
    if (p?._tabel !== 'gis_pipa' || !p.diubah_pada || f.geometry?.type !== 'LineString') continue;
    const line: Pos[] = f.geometry.coordinates;
    let best: Kandidat | undefined;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1],
        [bx, by] = line[i];
      const dx = (bx - ax) * mx,
        dy = (by - ay) * my;
      if (!dx && !dy) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * mx * dx + (y - ay) * my * dy) / (dx * dx + dy * dy)));
      const pos: Pos = [ax + t * (bx - ax), ay + t * (by - ay)];
      const jarak = Math.hypot((x - pos[0]) * mx, (y - pos[1]) * my);
      if (jarak <= 5 && (!best || jarak < best.jarak))
        best = {
          id: Number(p.id),
          versi: p.diubah_pada,
          nama: namaFitur(p),
          kode: kodeFitur(p),
          pos,
          jarak,
          ujung: (t === 0 && i === 1) || (t === 1 && i === line.length - 1),
        };
    }
    if (best) result.push(best);
  }
  return result.sort((a, b) => a.jarak - b.jarak || a.id - b.id);
}
export type Temuan = {
  jenis: 'Ujung bebas' | 'Duplikat' | 'Valve lepas' | 'Tanpa suplai' | 'Ruas pendek';
  nama: string;
  pos: Pos;
  info: string;
};
export function periksaJaringan(features: Fitur[]) {
  const temuan: Temuan[] = [];
  const kode = new Set<string>(),
    bentuk = new Set<string>();
  const garis: Fitur[] = [],
    titik: Fitur[] = [];
  const valves = new Map<string, Fitur>();
  function cek(set: Set<string>, key: string, nama: string, pos: Pos, info: string) {
    if (set.has(key)) temuan.push({ jenis: 'Duplikat', nama, pos, info });
    set.add(key);
  }
  const key = ([a, b]: Pos) => a.toFixed(7) + ',' + b.toFixed(7);
  for (const f of features) {
    const pos = pusat(f);
    if (!pos) continue;
    const p = f.properties || {},
      nama = namaFitur(p);
    const code = String(p.kode_pipa || p.kode_aksesoris || p.kode || '')
      .trim()
      .toUpperCase();
    if (code && code !== '-') cek(kode, f.geometry.type + ':' + code, nama, pos, 'Kode sama · ' + code);
    if (pipaPeta(f)) {
      const id = String(garis.length);
      garis.push({ ...f, properties: { id, nama_jalur: nama } });
      for (const line of f.geometry.type === 'LineString'
        ? [f.geometry.coordinates]
        : f.geometry.type === 'MultiLineString'
          ? f.geometry.coordinates
          : []) {
        if (line.length < 2) continue;
        const keys = line.map(key),
          forward = keys.join('|'),
          balik = keys.reverse().join('|');
        cek(bentuk, forward < balik ? forward : balik, nama, line[0], 'Lintasan pipa identik');
        if (line.every((pt: Pos) => Math.hypot((pt[0] - line[0][0]) * 110000, (pt[1] - line[0][1]) * 110574) < 1))
          temuan.push({ jenis: 'Ruas pendek', nama, pos: line[0], info: 'Seluruh titik dalam radius 1 m' });
      }
    } else if (f.geometry.type === 'Point') {
      const kategori = String(p.kategori || p._kat || p.tipe || p.layer_source || nama).toLowerCase();
      const id = String(titik.length);
      const valve = /valve|katup/.test(kategori);
      if (valve) valves.set(id, f);
      titik.push({ ...f, properties: { id, kategori: valve ? 'valve' : kategori } });
      cek(bentuk, kategori + ':' + key(pos), nama, pos, 'Titik sejenis pada koordinat sama');
    }
  }
  const graph = bangunGrafJaringan(garis, titik);
  for (const v of graph.valve) valves.delete(v.id);
  for (const f of valves.values())
    temuan.push({
      jenis: 'Valve lepas',
      nama: namaFitur(f.properties),
      pos: pusat(f)!,
      info: 'Tidak ada ruas pipa dalam 5 m',
    });
  const visited = telusuri(
    graph,
    graph.sumber.map((s) => s.nodeId),
  );
  for (const [id, node] of graph.simpul) {
    const edges = graph.sambungan.get(id) ?? [];
    if (!edges.length) continue;
    const nama = namaFitur(garis[Number(edges[0].pipaId)].properties);
    if (graph.sumber.length && !visited.has(id)) {
      const region = telusuri(graph, [id]);
      for (const k of region) visited.add(k);
      temuan.push({
        jenis: 'Tanpa suplai',
        nama,
        pos: node.koordinat,
        info: region.size + ' simpul tanpa jalur ke sumber terpetakan',
      });
    }
    if (edges.length === 1 && !node.sumber.length)
      temuan.push({ jenis: 'Ujung bebas', nama, pos: node.koordinat, info: 'Periksa apakah ini ujung layanan' });
  }
  return { temuan, pipa: garis.length, sumber: graph.sumber.length, valve: graph.valve.length + valves.size };
}

// Invers dengan koreksi residual dari proyeksi yang sama dengan pembacaan kursor.
export function dariUtm50S(e: number, n: number): Pos | undefined {
  if (!(e >= 100000 && e <= 900000 && n > 1000000 && n < 10000000)) return;
  let y = (n - 1e7) / 110574,
    x = 117;
  for (let i = 0; i < 9; i++) {
    if (x < 114 || x >= 120 || y < -80 || y >= 0) return;
    const u = wgs84ToUtm(y, x);
    if (Math.hypot(e - u.easting, n - u.northing) < 0.001) return [x, y];
    x += (e - u.easting) / (111320 * Math.cos((y * Math.PI) / 180));
    y += (n - u.northing) / 110574;
  }
  return undefined;
}
export function garisUkur(pos: Pos, jarak: number, arah: number): Pos | undefined {
  if (!(jarak > 0 && Number.isFinite(jarak) && arah >= 0 && arah < 360)) return;
  const u = wgs84ToUtm(pos[1], pos[0]);
  if (u.zone !== 50 || u.hemisphere !== 'S') return;
  const a = (arah * Math.PI) / 180;
  return dariUtm50S(u.easting + jarak * Math.sin(a), u.northing + jarak * Math.cos(a));
}

// Kurva kuadratik lewat titik tarikan pada t=0,5. Dengan N segmen,
// simpangan maksimum terhadap tali busur tiap segmen adalah |offset|/N².
export function lengkung(a: Pos, b: Pos, tarik: Pos): Pos[] {
  const dx = tarik[0] - (a[0] + b[0]) / 2,
    dy = tarik[1] - (a[1] + b[1]) / 2;
  const banyak = Math.min(2048, Math.max(2, 2 * Math.ceil(Math.sqrt((Math.hypot(dx, dy) * 111320) / 0.02) / 2)));
  return Array.from({ length: banyak + 1 }, (_, i) => {
    const t = i / banyak;
    if (!i) return a;
    if (i === banyak) return b;
    if (i * 2 === banyak) return tarik;
    return [a[0] + t * (b[0] - a[0]) + 4 * t * (1 - t) * dx, a[1] + t * (b[1] - a[1]) + 4 * t * (1 - t) * dy];
  });
}
