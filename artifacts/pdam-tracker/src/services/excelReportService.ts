import { WilayahAcuan } from '@/types/pdam';
import { kecamatanName } from './pdamDataService';
import { sanitizeSpreadsheetCell } from '@/lib/escape';
import type { PelangganOutlierItem } from './pdfReportService';
import { catatanDobel, LABEL_KATEGORI_DOBEL, ringkasDobel, type KelompokDobel } from '@/lib/titikDobel';
import { statusKoreksi, tingkatTemuan, LABEL_STATUS, LABEL_TINGKAT } from '@/lib/koreksi';
import type { Pelanggan } from '@/types/pdam';

export interface ExcelReportOptions {
  outliers: PelangganOutlierItem[];
  /** Kelompok titik dobel pada cakupan aktif; menjadi sheet "Titik Dobel". */
  titikDobel?: KelompokDobel<Pelanggan>[];
  /** Jumlah anggota titik dobel yang berada di cakupan terpilih; kosong bila cakupan seluruh wilayah. */
  pelangganDobelDiCakupan?: number;
  totalPelangganScoped: number;
  selectedKecamatan: string;
  selectedWilayah: string;
  distanceThreshold: number;
  dbscanEpsMeters?: number;
  knnK?: number;
  auditorName: string;
  wilayahList: WilayahAcuan[];
}

function formatDistanceText(meters: number): string {
  if (!Number.isFinite(meters)) return '-';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function computeColWidths(aoa: unknown[][], minW = 8, maxW = 46): { wch: number }[] {
  const maxCols = aoa.reduce((m, row) => Math.max(m, row.length), 0);
  const widths: number[] = new Array(maxCols).fill(minW);
  for (let r = 0; r < aoa.length; r++) {
    const row = aoa[r];
    // Skip wide banner title rows (row 0-2) from blowing up Column A width
    if (r <= 2 && row.length <= 2) continue;
    for (let c = 0; c < row.length; c++) {
      const len = String(row[c] ?? '').length;
      if (len + 3 > widths[c]) {
        widths[c] = Math.min(maxW, len + 3);
      }
    }
  }
  return widths.map((wch) => ({ wch }));
}

function buildDetailSheet(
  XLSX: typeof import('xlsx'),
  title: string,
  subtitle: string,
  items: PelangganOutlierItem[],
) {
  const headers = [
    'No',
    'Kode Pelanggan',
    'Nama Pelanggan',
    'Alamat',
    'Kecamatan',
    'Kode Dekade Terdaftar',
    'Dekade Terdaftar',
    'Kode Dekade Terdeteksi',
    'Dekade Terdeteksi (kNN)',
    'Status Kesesuaian',
    'Kekuatan Bukti',
    'Suara Tetangga kNN (%)',
    'Tetangga kNN',
    'Jarak Klaster (m)',
    'Jarak (km)',
    'Status Sambungan',
    'Golongan',
    'Latitude',
    'Longitude',
    'Google Maps',
    'Ringkasan Analisis',
  ];

  const aoa: unknown[][] = [
    [title],
    [subtitle],
    [],
    headers,
  ];

  const s = sanitizeSpreadsheetCell;

  for (let idx = 0; idx < items.length; idx++) {
    const p = items[idx];
    const statusLabel = LABEL_STATUS[statusKoreksi(p)];
    const knnRatioStr =
      typeof p.knnTotalCount === 'number' && p.knnTotalCount > 0
        ? `${p.knnMatchCount ?? 0} / ${p.knnTotalCount}`
        : '-';
    const distMeters = Math.round(p.distanceToCenter);
    const distKm = Number((p.distanceToCenter / 1000).toFixed(3));

    aoa.push([
      idx + 1,
      p.kode_pelanggan,
      s(p.nama_pelanggan || '-'),
      s(p.alamat || '-'),
      kecamatanName(p.kode_kecamatan),
      p.kode_wilayah,
      p.wilayahNamaAcuan,
      p.detectedWilayah?.kode ?? '-',
      p.detectedWilayah?.nama ?? 'Di luar klaster dekade',
      statusLabel,
      LABEL_TINGKAT[tingkatTemuan(p)],
      p.detectedWilayah && typeof p.knnConfidence === 'number' && p.knnTotalCount ? p.knnConfidence : '',
      knnRatioStr,
      distMeters,
      distKm,
      p.status_sambungan,
      p.golongan,
      Number(p.latitude.toFixed(6)),
      Number(p.longitude.toFixed(6)),
      'Buka Google Maps',
      p.analysisReason || (p.flag_reasons || []).join('; ') || '-',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Merge banner title cells across table width
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
  ];

  // AutoFilter on header row (row index 3 -> Excel row 4)
  if (items.length > 0) {
    const lastColLetter = XLSX.utils.encode_col(headers.length - 1);
    ws['!autofilter'] = { ref: `A4:${lastColLetter}${4 + items.length}` };
  }

  // Force leading-zero text format on code columns & add clickable Google Maps hyperlinks
  const textCols = [1, 5, 7]; // Kode Pelanggan, Kode Dekade Terdaftar, Kode Dekade Terdeteksi
  const mapsCol = 19; // Google Maps column
  for (let i = 0; i < items.length; i++) {
    const r = 4 + i;
    for (const c of textCols) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (ws[addr]) {
        ws[addr].t = 's';
        ws[addr].z = '@';
      }
    }
    const mapsAddr = XLSX.utils.encode_cell({ r, c: mapsCol });
    const p = items[i];
    if (ws[mapsAddr] && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)) {
      ws[mapsAddr].l = {
        Target: `https://www.google.com/maps?q=${p.latitude},${p.longitude}`,
        Tooltip: `Buka lokasi ${p.kode_pelanggan} di Google Maps`,
      };
    }
  }

  ws['!cols'] = computeColWidths(aoa, 8, 44);
  ws['!rows'] = [{ hpt: 22 }, { hpt: 16 }, { hpt: 8 }, { hpt: 20 }];

  return ws;
}

function buildDobelSheet(
  XLSX: typeof import('xlsx'),
  title: string,
  subtitle: string,
  kelompok: KelompokDobel<Pelanggan>[],
) {
  const headers = [
    'No Kelompok',
    'Jumlah di Titik Ini',
    'Jenis',
    'Kode Pelanggan',
    'Nama Pelanggan',
    'Alamat',
    'Kecamatan',
    'Kode Dekade',
    'Dekade',
    'Latitude',
    'Longitude',
    'Google Maps',
    'Catatan',
  ];
  const aoa: unknown[][] = [[title], [subtitle], [], headers];
  const s = sanitizeSpreadsheetCell;
  const baris: Pelanggan[] = [];
  kelompok.forEach((k, idx) => {
    const catatan = catatanDobel(k);
    for (const p of k.anggota) {
      baris.push(p);
      aoa.push([
        idx + 1,
        k.anggota.length,
        LABEL_KATEGORI_DOBEL[k.kategori],
        p.kode_pelanggan,
        s(p.nama_pelanggan || '-'),
        s(p.alamat || '-'),
        kecamatanName(p.kode_kecamatan),
        p.kode_wilayah,
        s(p.nama_wilayah || '-'),
        Number(p.latitude.toFixed(6)),
        Number(p.longitude.toFixed(6)),
        'Buka Google Maps',
        catatan,
      ]);
    }
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
  ];
  if (baris.length > 0) {
    ws['!autofilter'] = { ref: `A4:${XLSX.utils.encode_col(headers.length - 1)}${4 + baris.length}` };
  }
  for (let i = 0; i < baris.length; i++) {
    const r = 4 + i;
    for (const c of [3, 7]) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (ws[addr]) {
        ws[addr].t = 's';
        ws[addr].z = '@';
      }
    }
    const mapsAddr = XLSX.utils.encode_cell({ r, c: 11 });
    if (ws[mapsAddr]) {
      ws[mapsAddr].l = {
        Target: `https://www.google.com/maps?q=${baris[i].latitude},${baris[i].longitude}`,
        Tooltip: `Buka lokasi ${baris[i].kode_pelanggan} di Google Maps`,
      };
    }
  }
  ws['!cols'] = computeColWidths(aoa, 8, 44);
  ws['!rows'] = [{ hpt: 22 }, { hpt: 16 }, { hpt: 8 }, { hpt: 20 }];
  return ws;
}

/**
 * Menghasilkan workbook Excel (.xlsx) resmi dengan 3 sheet terstruktur:
 * 1. Ringkasan (KPI & rekap per dekade)
 * 2. Beda Dekade (daftar prioritas koreksi yang terkonfirmasi DBSCAN + kNN)
 * 3. Semua Anomali (daftar lengkap semua temuan pada filter aktif)
 */
export async function generateOutlierExcelReport(options: ExcelReportOptions): Promise<void> {
  const {
    outliers,
    titikDobel = [],
    pelangganDobelDiCakupan,
    totalPelangganScoped,
    selectedKecamatan,
    selectedWilayah,
    distanceThreshold,
    dbscanEpsMeters = 350,
    knnK = 15,
    auditorName,
    wilayahList,
  } = options;

  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const today = new Date();
  const dateStr = today.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = today.toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit' });

  const kecLabel =
    selectedKecamatan === 'all'
      ? 'Seluruh Kecamatan (Kab. Lombok Tengah)'
      : `Kecamatan ${kecamatanName(selectedKecamatan)} (${selectedKecamatan})`;

  const wilLabel =
    selectedWilayah === 'all'
      ? 'Semua Dekade'
      : (() => {
          const w = wilayahList.find((item) => item.kode === selectedWilayah);
          return w ? `${w.kode} - ${w.nama}` : `Dekade ${selectedWilayah}`;
        })();

  const wrongDekadeItems = outliers
    .filter((o) => o.isWrongDekade)
    .sort((a, b) => (b.knnConfidence || 0) - (a.knnConfidence || 0) || b.distanceToCenter - a.distanceToCenter);
  const mencarCount = outliers.filter((o) => !o.isWrongDekade && o.dbscanStatus !== 'estimated').length;
  const estCount = outliers.filter((o) => o.dbscanStatus === 'estimated').length;
  const dobel = ringkasDobel(titikDobel);
  const hanyaDobel = outliers.length === 0 && titikDobel.length > 0;

  // ── Per-Dekade Aggregation for Sheet 1: Ringkasan ──
  const perDekade = new Map<
    string,
    {
      kode: string;
      nama: string;
      kecamatan: string;
      wrongCount: number;
      mencarCount: number;
      totalCount: number;
      sumDist: number;
      maxDist: number;
    }
  >();

  for (const p of outliers) {
    const entry = perDekade.get(p.kode_wilayah) || {
      kode: p.kode_wilayah,
      nama: p.wilayahNamaAcuan,
      kecamatan: kecamatanName(p.kode_kecamatan),
      wrongCount: 0,
      mencarCount: 0,
      totalCount: 0,
      sumDist: 0,
      maxDist: 0,
    };
    entry.totalCount++;
    if (p.isWrongDekade) entry.wrongCount++;
    else if (p.dbscanStatus !== 'estimated') entry.mencarCount++;
    entry.sumDist += p.distanceToCenter;
    if (p.distanceToCenter > entry.maxDist) entry.maxDist = p.distanceToCenter;
    perDekade.set(p.kode_wilayah, entry);
  }

  const sortedDekade = Array.from(perDekade.values()).sort(
    (a, b) => b.wrongCount - a.wrongCount || b.totalCount - a.totalCount,
  );

  // ═══════════════════════════════════════════════════
  // SHEET 1: RINGKASAN
  // ═══════════════════════════════════════════════════
  const summaryAoa: unknown[][] = [
    ['PERUMDAM TIRTA ARDHIA RINJANI KABUPATEN LOMBOK TENGAH'],
    [hanyaDobel ? 'LAPORAN TITIK DOBEL PELANGGAN' : 'LAPORAN KOREKSI LOKASI & KESESUAIAN DEKADE PELANGGAN'],
    [],
    ['Tanggal Cetak', `${dateStr}, ${timeStr} WITA`],
    ['Cakupan Wilayah', `${kecLabel} — ${wilLabel}`],
    ...(hanyaDobel
      ? [['Metode', 'Koordinat sama (ketelitian sekitar 1 m) dipakai pelanggan dari dekade berbeda']]
      : [
    ['Metode Analisis Spasial', `DBSCAN (Radius eps = ${formatDistanceText(dbscanEpsMeters)}) + k-Nearest Neighbor (k = ${knnK})`],
    ['Ambang Batas Titik Mencar', `>= ${formatDistanceText(distanceThreshold)} dari klaster dekade asal`],
        ]),
    ['Pemeriksa', auditorName || 'Operator GIS PDAM'],
    [],
    ['RINGKASAN EKSEKUTIF', 'JUMLAH', 'PERSENTASE'],
    ['Total Pelanggan Dianalisis (Ber-GPS)', totalPelangganScoped, '100%'],
    ...(hanyaDobel
      ? []
      : [
    [
      'Beda Dekade (Dugaan DBSCAN + kNN)',
      wrongDekadeItems.length,
      totalPelangganScoped > 0 ? `${((wrongDekadeItems.length / totalPelangganScoped) * 100).toFixed(2)}%` : '0%',
    ],
    [
      'Titik Mencar (Outlier / Noise DBSCAN)',
      mencarCount,
      totalPelangganScoped > 0 ? `${((mencarCount / totalPelangganScoped) * 100).toFixed(2)}%` : '0%',
    ],
    ...(estCount > 0 ? [['Titik Estimasi (Belum Ada GPS)', estCount, '']] : []),
    [
      'Total Baris Anomali Diekspor',
      outliers.length,
      totalPelangganScoped > 0 ? `${((outliers.length / totalPelangganScoped) * 100).toFixed(2)}%` : '0%',
    ],
    ['Jumlah Dekade Terdampak', sortedDekade.length, ''],
        ]),
    ['Titik Dobel: Jumlah Titik', dobel.kelompok, ''],
    [
      'Titik Dobel: Pelanggan Terlibat',
      dobel.pelanggan,
      totalPelangganScoped > 0 ? `${((dobel.pelanggan / totalPelangganScoped) * 100).toFixed(2)}%` : '0%',
    ],
    ...(pelangganDobelDiCakupan === undefined
      ? []
      : [
          ['Titik Dobel: Pelanggan di Cakupan Ini', pelangganDobelDiCakupan, ''],
          ['Titik Dobel: Pelanggan dari Luar Cakupan', dobel.pelanggan - pelangganDobelDiCakupan, ''],
        ]),
    ['Titik Dobel: Dipakai Kurang dari 10 Pelanggan', dobel.kecil, ''],
    ['Titik Dobel: Dipakai 10 Pelanggan atau Lebih', dobel.massal, ''],
    ...(hanyaDobel
      ? []
      : [
    [],
    ['REKAPITULASI ANOMALI PER DEKADE'],
    [
      'No',
      'Kode Dekade',
      'Nama Dekade',
      'Kecamatan',
      'Beda Dekade',
      'Titik Mencar',
      'Total Anomali',
      'Rata-rata Jarak (m)',
      'Jarak Maksimal (m)',
    ],
        ]),
  ];

  const rekapStartRow = summaryAoa.length;
  sortedDekade.forEach((d, idx) => {
    summaryAoa.push([
      idx + 1,
      d.kode,
      d.nama,
      d.kecamatan,
      d.wrongCount,
      d.mencarCount,
      d.totalCount,
      Math.round(d.sumDist / Math.max(1, d.totalCount)),
      Math.round(d.maxDist),
    ]);
  });

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
  wsSummary['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } },
    ...(hanyaDobel ? [] : [{ s: { r: rekapStartRow - 2, c: 0 }, e: { r: rekapStartRow - 2, c: 8 } }]),
  ];
  for (let i = 0; i < sortedDekade.length; i++) {
    const addr = XLSX.utils.encode_cell({ r: rekapStartRow + i, c: 1 });
    if (wsSummary[addr]) {
      wsSummary[addr].t = 's';
      wsSummary[addr].z = '@';
    }
  }
  wsSummary['!cols'] = [
    { wch: 36 },
    { wch: 16 },
    { wch: 28 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 19 },
    { wch: 19 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const subtitle = `${kecLabel} • ${wilLabel} • Dicetak ${dateStr}, ${timeStr} WITA • DBSCAN eps ${formatDistanceText(dbscanEpsMeters)} + kNN (k=${knnK})`;

  // ═══════════════════════════════════════════════════
  // SHEET 2: BEDA DEKADE (PRIORITAS KOREKSI)
  // ═══════════════════════════════════════════════════
  if (wrongDekadeItems.length > 0) {
    const wsWrong = buildDetailSheet(
      XLSX,
      `PRIORITAS KOREKSI: BEDA DEKADE (${wrongDekadeItems.length.toLocaleString('id-ID')} PELANGGAN)`,
      subtitle,
      wrongDekadeItems,
    );
    XLSX.utils.book_append_sheet(wb, wsWrong, 'Beda Dekade');
  }

  // ═══════════════════════════════════════════════════
  // SHEET 3: SEMUA ANOMALI
  // ═══════════════════════════════════════════════════
  if (outliers.length > 0) {
    const wsAll = buildDetailSheet(
      XLSX,
      `DAFTAR LENGKAP ANOMALI LOKASI PELANGGAN (${outliers.length.toLocaleString('id-ID')} BARIS)`,
      subtitle,
      outliers,
    );
    XLSX.utils.book_append_sheet(wb, wsAll, 'Semua Anomali');
  }

  // ═══════════════════════════════════════════════════
  // SHEET 4: TITIK DOBEL
  // ═══════════════════════════════════════════════════
  if (titikDobel.length > 0) {
    const wsDobel = buildDobelSheet(
      XLSX,
      `TITIK DOBEL: ${dobel.kelompok.toLocaleString('id-ID')} TITIK, ${dobel.pelanggan.toLocaleString('id-ID')} PELANGGAN`,
      `${kecLabel} • ${wilLabel} • Dicetak ${dateStr}, ${timeStr} WITA • Koordinat sama (ketelitian sekitar 1 m) dipakai pelanggan dari dekade berbeda`,
      titikDobel,
    );
    XLSX.utils.book_append_sheet(wb, wsDobel, 'Titik Dobel');
  }

  const filename = `${hanyaDobel ? 'Laporan_Titik_Dobel_PDAM' : 'Laporan_Koreksi_Lokasi_PDAM'}_${
    selectedKecamatan === 'all' ? 'Semua' : `Kec_${selectedKecamatan}`
  }_${today.toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' })}.xlsx`;
  XLSX.writeFile(wb, filename);
}
