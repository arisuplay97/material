import { cmKeMeter, diagnosa, meterKeCmTeks, pasokanBak, type Bak, type DistribusiState } from './distribusi.ts';

export type DrafDiagnosis = { tinggi?: string; putaran: Record<number, string>; catatan?: string; waktu?: string };
const awalan = 'tiara:diagnosis:1:';
const memori = new Map<string, DrafDiagnosis | null>();
const kunci = (user: string, id: number) => awalan + user + ':' + id;

export function bacaDraf(user: string, bakId: number): DrafDiagnosis {
  const key = kunci(user, bakId);
  if (memori.has(key)) return memori.get(key) ?? { putaran: {} };
  try {
    const v = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (
      v?.putaran &&
      typeof v.putaran === 'object' &&
      !Array.isArray(v.putaran) &&
      Object.values(v.putaran).every((s) => typeof s === 'string') &&
      [v.tinggi, v.catatan, v.waktu].every((s) => s === undefined || typeof s === 'string')
    )
      return v;
  } catch {
    /* Penyimpanan tab bisa diblokir. */
  }
  return { putaran: {} };
}
export function tulisDraf(user: string, bakId: number, draf: DrafDiagnosis | null) {
  const key = kunci(user, bakId);
  try {
    if (draf) sessionStorage.setItem(key, JSON.stringify(draf));
    else sessionStorage.removeItem(key);
    memori.delete(key);
    return true;
  } catch {
    memori.set(key, draf);
    return false;
  }
}
export function bersihkanDraf() {
  memori.clear();
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(awalan)) sessionStorage.removeItem(key);
  } catch {
    /* Memori sudah bersih. */
  }
}

// Pembacaan yang tidak diedit selalu mengikuti catatan terakhir di server.
export function skenarioDiagnosis(data: DistribusiState, bak: Bak, draf: DrafDiagnosis) {
  const valves = data.valves.filter((v) => v.bakId === bak.id);
  const lama = data.pembacaanTerakhir.find((r) => r.bakId === bak.id)?.tinggi ?? null;
  const tinggi = draf.tinggi ?? (lama === null ? '' : meterKeCmTeks(lama));
  const h = tinggi.trim() === '' ? null : cmKeMeter(tinggi);
  const tinggiBerubah = h !== lama;
  const awal = new Map(data.valveTerakhir.map((r) => [r.valveId, r.putaran]));
  const putaranAngka = new Map<number, number | null>();
  const putaran: Record<number, string> = {};
  const valveBerubah = [];
  let salah = '';
  if (tinggiBerubah && (h === null || !(h >= 0 && h <= bak.tinggi)))
    salah = 'Isi tinggi air antara 0 dan ' + meterKeCmTeks(bak.tinggi) + ' cm.';
  for (const v of valves) {
    const asli = awal.get(v.id) ?? null;
    const nilai = draf.putaran[v.id] ?? (asli === null ? '' : String(asli).replace('.', ','));
    putaran[v.id] = nilai;
    const s = nilai.trim();
    const p = !s ? null : /^\d+([.,]\d)?$/.test(s) ? Number(s.replace(',', '.')) : NaN;
    if (p !== asli) {
      if (p === null || !(p >= 0 && p <= v.putaranPenuh))
        salah ||= 'Periksa putaran ' + v.nama + ' (0–' + v.putaranPenuh + ').';
      valveBerubah.push(v);
    }
    putaranAngka.set(v.id, p);
  }
  if (Object.keys(draf.putaran).some((id) => !putaranAngka.has(Number(id))))
    salah ||= 'Daftar valve berubah. Buang draf lama untuk melanjutkan.';
  const pasokan = pasokanBak(data, bak.id);
  const sebelum = diagnosa(bak, lama, valves, awal, data.zona, pasokan);
  const adaPerubahan = tinggiBerubah || valveBerubah.length > 0;
  const hasil = salah || !adaPerubahan ? sebelum : diagnosa(bak, h, valves, putaranAngka, data.zona, pasokan);
  return {
    tinggi,
    h,
    lama,
    tinggiBerubah,
    putaran,
    putaranAngka,
    valveBerubah,
    valves,
    adaPerubahan,
    salah,
    sebelum,
    hasil,
  };
}
