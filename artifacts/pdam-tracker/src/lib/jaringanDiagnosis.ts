import {
  bangunGrafJaringan,
  telusuri,
  type KoordinatJaringan as Titik,
  type FiturJaringan,
  type GrafJaringan,
} from './analisisJaringan.ts';
import type { Bak, Valve, HasilValve, Tingkat } from './distribusi.ts';
import { kunciNama } from './jaringan.ts';

export function diLombok(lng: unknown, lat: unknown): Titik | null {
  return typeof lng === 'number' &&
    typeof lat === 'number' &&
    lng >= 115.82 &&
    lng <= 116.75 &&
    lat >= -9.12 &&
    lat <= -8.18
    ? [lng, lat]
    : null;
}

const kode = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLowerCase();
const valid = (p: unknown) => Array.isArray(p) && !!diLombok(p[0], p[1]);
function garisValid(line: unknown, min = 2) {
  return Array.isArray(line) && line.length >= min && line.every(valid);
}

export function jaringanDiagnosis(fitur: FiturJaringan[], bak: Bak, valves: Valve[]) {
  const area: FiturJaringan[] = [],
    pipa: FiturJaringan[] = [],
    titik: FiturJaringan[] = [];
  const batasArea: Titik[] = [],
    reservoir: Titik[] = [];
  const namaBak = kunciNama(bak.reservoirPeta);
  const idValve = new Set(valves.map((v) => v.id));
  const kodeTitik = new Map<string, Titik | null>();
  function tambahTitik(pos: Titik, kategori: string, id?: number) {
    titik.push({ geometry: { type: 'Point', coordinates: pos }, properties: { kategori, id } });
  }
  for (const f of fitur) {
    const p = f.properties ?? {};
    const g = f.geometry;
    if (!g) continue;
    const c = g.coordinates;
    if (g.type === 'LineString' || g.type === 'MultiLineString') {
      const lines = g.type === 'LineString' ? [c] : c;
      if (Array.isArray(lines) && lines.length && lines.every((l) => garisValid(l))) pipa.push(f);
    } else if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
      if (p.valve_id != null ? !idValve.has(Number(p.valve_id)) : Number(p.bak_id) !== bak.id) continue;
      const polygons = g.type === 'Polygon' ? [c] : c;
      if (
        !Array.isArray(polygons) ||
        !polygons.length ||
        !polygons.every((rings) => Array.isArray(rings) && rings.length && rings.every((ring) => garisValid(ring, 4)))
      )
        continue;
      area.push(f);
      for (const polygon of polygons) for (const pos of polygon[0]) batasArea.push(pos);
    } else if (g.type === 'Point' && valid(c)) {
      const pos: Titik = [c[0], c[1]];
      const kategori = kode(p.kategori ?? p._kat);
      if (['reservoir', 'bpt', 'ipa', 'sumber', 'air_baku'].includes(kategori)) {
        if (namaBak && namaBak === kunciNama(p.nama_aksesoris ?? p.nama)) reservoir.push(pos);
        tambahTitik(pos, 'sumber');
        continue;
      }
      const k = kode(p.kode_aksesoris ?? p.kode_valve ?? p.kode);
      if (k) kodeTitik.set(k, kodeTitik.has(k) ? null : pos);
    }
  }
  const pusat = reservoir.length === 1 ? reservoir[0] : diLombok(bak.lng, bak.lat);
  if (pusat && reservoir.length !== 1) tambahTitik(pusat, 'sumber');
  const titikValve = new Map<number, Titik>();
  for (const v of valves) {
    const pos = kodeTitik.get(kode(v.kodePeta));
    if (!pos) continue;
    titikValve.set(v.id, pos);
    tambahTitik(pos, 'valve', v.id);
  }
  return { pusat, titikValve, pipa, area, batasArea, graf: bangunGrafJaringan(pipa, titik) };
}
export type JaringanDiagnosis = ReturnType<typeof jaringanDiagnosis>;

// Hanya sorot ruas yang kehilangan semua jalur suplai. Sumber alternatif tetap dihitung.
export function ruasDampak({ graf }: { graf: GrafJaringan }, hasil: HasilValve[]) {
  const titik = new Map(graf.valve.map((v) => [Number(v.id), v.nodeId]));
  const sumber = graf.sumber.map((s) => s.nodeId);
  const terhubung = telusuri(graf, sumber);
  const putus = new Set<string>(),
    waspada = new Set<string>();
  let tanpaJalur = 0;
  for (const v of hasil) {
    if (v.tingkat === 'normal') continue;
    const node = titik.get(v.valve.id);
    if (!node || !terhubung.has(node)) {
      tanpaJalur++;
      continue;
    }
    (v.tingkat === 'terganggu' ? putus : waspada).add(node);
  }
  const ruas: { garis: Titik[]; tingkat: Tingkat }[] = [];
  if (!putus.size && !waspada.size) return { ruas, tanpaJalur };
  const aman = telusuri(graf, sumber, new Set([...putus, ...waspada]));
  const tersambung = telusuri(graf, sumber, putus);
  for (const { dari, ke } of graf.ruas) {
    if (!terhubung.has(dari) || aman.has(dari) || aman.has(ke)) continue;
    const tingkat = !tersambung.has(dari) && !tersambung.has(ke) ? 'terganggu' : 'waspada';
    ruas.push({ garis: [graf.simpul.get(dari)!.koordinat, graf.simpul.get(ke)!.koordinat], tingkat });
  }
  return { ruas, tanpaJalur };
}
