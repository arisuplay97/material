export const PERIODE_LABEL = {
  hari: 'Hari ini',
  minggu: 'Mingguan (7 hari terakhir)',
  bulan: 'Bulanan (30 hari terakhir)',
} as const;

export type PeriodeLaporan = keyof typeof PERIODE_LABEL;

export function rentangBak(periode: string, sekarang = new Date()) {
  if (periode !== 'hari' && periode !== 'minggu' && periode !== 'bulan') return null;
  const hari = { hari: 1, minggu: 7, bulan: 30 }[periode];
  // Hari operasional di Lombok dimulai pukul 00.00 WITA, termasuk hari cetak.
  const tanggal = new Date(sekarang.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const awal = new Date(Date.parse(tanggal + 'T00:00:00+08:00') - (hari - 1) * 86400000);
  return { awal: awal.toISOString(), akhir: sekarang.toISOString(), tanggal, periode } as const;
}
