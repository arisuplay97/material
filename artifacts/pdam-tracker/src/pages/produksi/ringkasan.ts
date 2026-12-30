import {
  jadwalUkurSumber,
  produksiSumber,
  statusSumber,
  umurCatatanSumber,
  type DistribusiState,
} from '../../lib/distribusi.ts';

type Data = Pick<DistribusiState, 'sumber' | 'sumberInputs' | 'sumberSebelum' | 'sumberTerakhir'>;

export function ringkasan(data: Data, hari: number, akhir: number) {
  const awal = akhir - hari * 86400000;
  const catatan = [...(data.sumberSebelum ?? []), ...data.sumberInputs];
  const terbaru = new Map(data.sumberTerakhir.map((i) => [i.sumberId, i]));
  // Satu sumber dapat memasok banyak bak. Integrasikan sekali pada titik sumber.
  const rows = data.sumber
    .map((s) => {
      const inputs = catatan.filter((i) => i.sumberId === s.id);
      const p = produksiSumber(s, inputs, awal, akhir);
      const last = terbaru.get(s.id);
      const status = last && statusSumber(s, last.debit);
      const telat = last && umurCatatanSumber(last.waktu, jadwalUkurSumber(inputs, s.id), akhir).terlambat;
      const prioritas = !last ? 1 : last.debit === 0 ? 0 : telat ? 2 : status?.tingkat === 'waspada' ? 3 : 4;
      return { s, p, last, status, telat, prioritas, demo: s.isDemo || inputs.some((i) => i.isDemo) };
    })
    .sort((a, b) => a.prioritas - b.prioritas || a.s.nama.localeCompare(b.s.nama, 'id'));
  const jam = rows.reduce((t, r) => t + r.p.jam, 0);
  const volume = rows.reduce((t, r) => t + r.p.total, 0);
  const debit = rows.reduce((t, r) => t + (r.last?.debit ?? 0), 0);
  const terukur = rows.filter((r) => r.last).length;
  const periksa = rows.filter((r) => r.prioritas < 4).length;
  return { awal, akhir, rows, volume, debit, terukur, periksa, jam };
}
