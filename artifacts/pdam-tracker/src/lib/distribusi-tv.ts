import { daftarSpam, diagnosaTersimpan, type DistribusiState, type Pembacaan, type RingkasSpam } from './distribusi.ts';

export const kategoriValve = ['terganggu', 'waspada', 'kosong', 'normal'] as const;
export type KondisiValve = (typeof kategoriValve)[number];
export const labelValve = { terganggu: 'Tertutup', waspada: 'Bukaan kecil', kosong: 'Belum dicatat', normal: 'Normal' };

function grupValve(data: DistribusiState, spam: RingkasSpam) {
  const total = { terganggu: 0, waspada: 0, kosong: 0, normal: 0 };
  const valves = spam.lokasi.flatMap(({ bak }) =>
    diagnosaTersimpan(data, bak).valves.map((v) => {
      const status: KondisiValve = v.putaran === null ? 'kosong' : v.tingkatValve;
      total[status]++;
      return { ...v, bak, status };
    }),
  );
  valves.sort(
    (a, b) =>
      kategoriValve.indexOf(a.status) - kategoriValve.indexOf(b.status) ||
      a.valve.nama.localeCompare(b.valve.nama, 'id', { numeric: true }) ||
      a.valve.id - b.valve.id,
  );
  const sumberBelumDiukur = spam.sumber.filter((s) => !data.sumberTerakhir.some((i) => i.sumberId === s.id)).length;
  return { ...spam, total, valves, sumberBelumDiukur };
}

export const grupTv = (data: DistribusiState) => daftarSpam(data).map((s) => grupValve(data, s));
export type GrupTv = ReturnType<typeof grupValve>;

export function perubahanBak(lama: Pembacaan[], baru: DistribusiState) {
  const sebelumnya = new Map(lama.map((r) => [r.bakId, r]));
  return baru.pembacaanTerakhir.flatMap((r) => {
    const bak = baru.bak.find((b) => b.id === r.bakId);
    const prev = sebelumnya.get(r.bakId);
    if (!bak || (prev && prev.id === r.id && prev.edit?.pada === r.edit?.pada && prev.tinggi === r.tinggi)) return [];
    // Jika koreksi menggeser urutan waktu, jangan umumkan data lama sebagai pembacaan baru.
    if (prev && prev.id !== r.id && new Date(r.waktu) < new Date(prev.waktu) && !r.edit) return [];
    return [{ bak, baca: r, awal: prev?.tinggi ?? null }];
  });
}
export type UpdateBak = ReturnType<typeof perubahanBak>[number];

export function ringkasanOutlet(valves: ReturnType<typeof diagnosaTersimpan>['valves']) {
  const total = { terganggu: 0, waspada: 0, kosong: 0, normal: 0 };
  for (const v of valves) total[v.putaran === null ? 'kosong' : v.tingkatValve]++;
  return total;
}
