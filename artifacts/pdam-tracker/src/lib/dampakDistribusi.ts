import { diagnosaTersimpan, terburuk, type DistribusiState, type Diagnosis, type Tingkat } from './distribusi.ts';
import type { Pelanggan } from '../types/pdam.ts';

type Pel = Pick<Pelanggan, 'kode_wilayah' | 'kode_pelanggan'>;
type Data = Pick<DistribusiState, 'areaValve' | 'pelangganAreaValve' | 'zona'>;

// Area yang tertaut ke valve diprioritaskan, termasuk poligon tanpa pelanggan.
export function indeksLayanan(data: Data, pelanggan: Pel[]) {
  const wilayah = new Map<string, Set<string>>();
  const anggota = new Map<number, Set<string>>();
  const tidakLengkap = new Set<number>();
  const area = new Set(data.areaValve.map((a) => a.valveId));
  function daftar<K>(index: Map<K, Set<string>>, k: K) {
    const ada = index.get(k);
    if (ada) return ada;
    const baru = new Set<string>();
    index.set(k, baru);
    return baru;
  }
  for (const p of pelanggan) if (p.kode_pelanggan) daftar(wilayah, p.kode_wilayah).add(p.kode_pelanggan);
  for (const a of data.pelangganAreaValve) {
    if (!area.has(a.valveId)) continue;
    if ((a.kode?.length ?? 0) !== a.jumlah) tidakLengkap.add(a.valveId);
    const isi = daftar(anggota, a.valveId);
    for (const k of a.kode ?? []) isi.add(k);
  }
  for (const z of data.zona) {
    if (area.has(z.valveId)) continue;
    const isi = daftar(anggota, z.valveId);
    for (const k of wilayah.get(z.kodeWilayah) ?? []) isi.add(k);
  }
  return { anggota, tidakLengkap, jumlahWilayah: new Map(Array.from(wilayah, ([k, v]) => [k, v.size])) };
}
export function dampakUnik(indeks: ReturnType<typeof indeksLayanan>, valves: Diagnosis['valves']) {
  const status = new Map<string, Tingkat>();
  const jumlah = { normal: 0, waspada: 0, terganggu: 0 };
  let lengkap = true;
  for (const v of valves) {
    if (indeks.tidakLengkap.has(v.valve.id)) lengkap = false;
    for (const kode of indeks.anggota.get(v.valve.id) ?? []) {
      const lama = status.get(kode);
      status.set(kode, lama ? terburuk(lama, v.tingkat) : v.tingkat);
    }
  }
  for (const nilai of status.values()) jumlah[nilai]++;
  return { status, jumlah, lengkap };
}
export type Dampak = ReturnType<typeof dampakUnik>;
export function dampakSemuaBak(data: DistribusiState, pelanggan: Pel[], andai?: Map<number, number>) {
  return dampakUnik(
    indeksLayanan(data, pelanggan),
    data.bak.flatMap((b) => diagnosaTersimpan(data, b, andai).valves),
  );
}
