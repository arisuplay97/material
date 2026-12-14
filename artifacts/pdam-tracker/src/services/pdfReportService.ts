import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Pelanggan, WilayahAcuan } from '@/types/pdam';
import { kecamatanName } from './pdamDataService';
import { PDAM_LOGO_BASE64 } from './logoBase64';
import { catatanDobel, catatanLuar, judulDobel, ringkasDobel, type KelompokDobel } from '@/lib/titikDobel';
import { statusKoreksi, LABEL_STATUS } from '@/lib/koreksi';

export interface PelangganOutlierItem extends Pelanggan {
  distanceToCenter: number;
  wilayahCenter: { lat: number; lng: number } | null;
  wilayahNamaAcuan: string;
  detectedWilayah: WilayahAcuan | null;
  distanceToDetectedCenter: number;
  isWrongDekade: boolean;
  ownNaturalRadius?: number;
  isMencar?: boolean;
  /** Hasil klasifikasi DBSCAN pada dekade terdaftar */
  dbscanStatus?: 'inlier' | 'minor_cluster' | 'noise' | 'estimated';
  /** Persentase keyakinan voting tetangga terdekat kNN (0-100) */
  knnConfidence?: number;
  /** Jumlah tetangga kNN yang cocok dengan dekade terdeteksi */
  knnMatchCount?: number;
  /** Total tetangga valid yang dievaluasi dalam kNN */
  knnTotalCount?: number;
  /** Jarak (meter) ke titik klaster DBSCAN terdekat dari dekade terdaftarnya sendiri */
  distToOwnCluster?: number;
  /** Penjelasan ringkas hasil analisis DBSCAN + kNN */
  analysisReason?: string;
}

export interface PdfReportOptions {
  outliers: PelangganOutlierItem[];
  /** Kelompok titik dobel pada cakupan aktif; dicetak sebagai lampiran. */
  titikDobel?: KelompokDobel<Pelanggan>[];
  totalPelangganScoped: number;
  selectedKecamatan: string;
  selectedWilayah: string;
  distanceThreshold: number;
  dbscanEpsMeters?: number;
  knnK?: number;
  auditorName: string;
  auditorRole: string;
  wilayahList: WilayahAcuan[];
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '-';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function formatNumber(n: number): string {
  return n.toLocaleString('id-ID');
}

/** Memotong teks secara presisi berdasarkan lebar aktual font (mm) di jsPDF agar tidak pernah bertabrakan. */
function fitTextToWidth(doc: jsPDF, text: string, maxWidthMm: number): string {
  if (doc.getTextWidth(text) <= maxWidthMm) return text;
  const ellipsis = '...';
  let trimmed = text;
  while (trimmed.length > 1 && doc.getTextWidth(trimmed + ellipsis) > maxWidthMm) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.trimEnd() + ellipsis;
}

/**
 * Laporan Resmi Koreksi Lokasi Pelanggan (A4 Landscape).
 * Gaya tipografi korporat / instansi bersih tanpa ornamen warna mencolok.
 */
export function generateOutlierPdfReport(options: PdfReportOptions): void {
  const {
    outliers,
    titikDobel = [],
    totalPelangganScoped,
    selectedKecamatan,
    selectedWilayah,
    distanceThreshold,
    dbscanEpsMeters = 350,
    knnK = 15,
    auditorName,
    auditorRole,
    wilayahList,
  } = options;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 269 mm

  // Restrained corporate palette (Swiss / official BUMD document)
  const INK_PRIMARY: [number, number, number] = [17, 24, 39]; // #111827
  const INK_SECONDARY: [number, number, number] = [75, 85, 99]; // #4B5563
  const INK_MUTED: [number, number, number] = [107, 114, 128]; // #6B7280
  const BRAND_BLUE: [number, number, number] = [15, 76, 129]; // #0F4C81
  const ALERT_RED: [number, number, number] = [185, 28, 28]; // #B91C1C
  const WARN_AMBER: [number, number, number] = [146, 64, 14]; // #92400E
  const RULE_DARK: [number, number, number] = [31, 41, 55]; // #1F2937
  const RULE_LIGHT: [number, number, number] = [209, 213, 219]; // #D1D5DB
  const SURFACE_SUBTLE: [number, number, number] = [249, 250, 251]; // #F9FAFB

  const today = new Date();
  const dateLong = today.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Makassar',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const dateFull = today.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = today.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
  });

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

  const wrongDekadeCount = outliers.filter((o) => o.isWrongDekade).length;
  const mencarCount = outliers.filter((o) => !o.isWrongDekade).length;
  const dobel = ringkasDobel(titikDobel);
  const hanyaDobel = outliers.length === 0 && titikDobel.length > 0;
  const JUDUL = hanyaDobel
    ? 'LAPORAN TITIK DOBEL PELANGGAN'
    : 'LAPORAN KOREKSI LOKASI & KESESUAIAN DEKADE PELANGGAN';
  const JUDUL_LARI = hanyaDobel
    ? 'PERUMDAM TIRTA ARDHIA RINJANI — Laporan Titik Dobel Pelanggan'
    : 'PERUMDAM TIRTA ARDHIA RINJANI — Laporan Koreksi Lokasi & Kesesuaian Dekade';
  const affectedDekadeCount = new Set(outliers.map((o) => o.kode_wilayah)).size;
  const wrongPct =
    totalPelangganScoped > 0
      ? ((wrongDekadeCount / totalPelangganScoped) * 100).toFixed(1)
      : '0.0';

  // ═══════════════════════════════════════════════════
  // 1. KOP SURAT RESMI (Halaman 1)
  // ═══════════════════════════════════════════════════
  // Thin authoritative top accent bar aligned to content width
  doc.setFillColor(...BRAND_BLUE);
  doc.rect(marginX, 10, contentWidth, 1.1, 'F');

  // Official Logo
  try {
    doc.addImage(PDAM_LOGO_BASE64, 'PNG', marginX, 13.5, 17, 17);
  } catch {
    doc.setDrawColor(...BRAND_BLUE);
    doc.setLineWidth(0.4);
    doc.rect(marginX, 13.5, 17, 17, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...BRAND_BLUE);
    doc.text('PDAM', marginX + 8.5, 23, { align: 'center' });
  }

  // Left Kop Text
  const kopTextX = marginX + 21;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...INK_PRIMARY);
  doc.text('PERUMDAM TIRTA ARDHIA RINJANI', kopTextX, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_BLUE);
  doc.text('KABUPATEN LOMBOK TENGAH', kopTextX, 22.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(JUDUL, kopTextX, 28.5);

  // Right Structured Metadata (clean two-column left-aligned grid with vertical hairline divider)
  const dividerX = 166;
  const metaLabelX = 170;
  const metaColonX = 193;
  const metaValX = 196;
  const metaValMaxW = pageWidth - marginX - metaValX; // 87 mm — lapang, anti-tabrakan

  doc.setDrawColor(...RULE_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(dividerX, 14, dividerX, 30.2);

  const metaRows: [string, string][] = [
    ['Tanggal Cetak', `${dateFull}, ${timeStr} WITA`],
    ['Cakupan Wilayah', `${kecLabel}${selectedWilayah !== 'all' ? ` / ${wilLabel}` : ''}`],
    hanyaDobel
      ? ['Metode', 'Koordinat sama (ketelitian sekitar 1 m) dipakai pelanggan dari dekade berbeda']
      : ['Metode Spasial', `DBSCAN (${formatDistance(dbscanEpsMeters)}) + kNN (k=${knnK}) | Batas >= ${formatDistance(distanceThreshold)}`],
    ['Pemeriksa', `${auditorName || 'Operator GIS'} (${auditorRole || 'Tim GIS'})`],
  ];

  let metaY = 16.5;
  metaRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...INK_MUTED);
    doc.text(label, metaLabelX, metaY);
    doc.text(':', metaColonX, metaY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...INK_PRIMARY);
    doc.text(fitTextToWidth(doc, val, metaValMaxW), metaValX, metaY);
    metaY += 4;
  });

  // Official double horizontal rule under Kop Surat
  doc.setDrawColor(...RULE_DARK);
  doc.setLineWidth(0.55);
  doc.line(marginX, 33, pageWidth - marginX, 33);
  doc.setDrawColor(...RULE_LIGHT);
  doc.setLineWidth(0.2);
  doc.line(marginX, 34.1, pageWidth - marginX, 34.1);

  // ═══════════════════════════════════════════════════
  // 2. RINGKASAN EKSEKUTIF (1 Strip Terpadu, Tanpa Kartu Pastel)
  // ═══════════════════════════════════════════════════
  const stripY = 37.5;
  const stripH = 14.5;
  const colW = contentWidth / 4;

  doc.setFillColor(...SURFACE_SUBTLE);
  doc.rect(marginX, stripY, contentWidth, stripH, 'F');
  doc.setDrawColor(...RULE_LIGHT);
  doc.setLineWidth(0.25);
  doc.rect(marginX, stripY, contentWidth, stripH, 'S');

  const kpis: {
    label: string;
    value: string;
    sub: string;
    valueColor: [number, number, number];
  }[] = hanyaDobel ? [
    {
      label: 'TOTAL PELANGGAN DIANALISIS',
      value: formatNumber(totalPelangganScoped),
      sub: 'Pelanggan pada cakupan wilayah laporan',
      valueColor: INK_PRIMARY,
    },
    {
      label: 'TITIK DOBEL',
      value: `${formatNumber(dobel.kelompok)} Titik`,
      sub: `${formatNumber(dobel.pelanggan)} pelanggan pada cakupan laporan`,
      valueColor: BRAND_BLUE,
    },
    {
      label: 'TITIK DIPAKAI KURANG DARI 10 PELANGGAN',
      value: formatNumber(dobel.kecil),
      sub: 'Kemungkinan salah titik atau salah kode dekade',
      valueColor: dobel.kecil > 0 ? WARN_AMBER : INK_PRIMARY,
    },
    {
      label: 'TITIK DIPAKAI 10 PELANGGAN ATAU LEBIH',
      value: formatNumber(dobel.massal),
      sub: 'Kemungkinan titik kantor atau titik awal alat',
      valueColor: dobel.massal > 0 ? ALERT_RED : INK_PRIMARY,
    },
  ] : [
    {
      label: 'TOTAL PELANGGAN DIANALISIS',
      value: formatNumber(totalPelangganScoped),
      sub: 'Pelanggan aktif memiliki koordinat GPS',
      valueColor: INK_PRIMARY,
    },
    {
      label: 'BEDA DEKADE (PRIORITAS KOREKSI)',
      value: `${formatNumber(wrongDekadeCount)}`,
      sub: `${wrongPct}% dari basis data • Dugaan DBSCAN + kNN`,
      valueColor: wrongDekadeCount > 0 ? ALERT_RED : INK_PRIMARY,
    },
    {
      label: 'TITIK MENCAR (OUTLIER / NOISE)',
      value: `${formatNumber(mencarCount)}`,
      sub: `Jarak ke klaster asal >= ${formatDistance(distanceThreshold)}`,
      valueColor: mencarCount > 0 ? WARN_AMBER : INK_PRIMARY,
    },
    {
      label: 'TOTAL ANOMALI & SEBARAN',
      value: `${formatNumber(outliers.length)} Baris`,
      sub: `Tersebar di ${formatNumber(affectedDekadeCount)} dekade terdaftar`,
      valueColor: BRAND_BLUE,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * colW;
    if (idx > 0) {
      doc.setDrawColor(...RULE_LIGHT);
      doc.setLineWidth(0.2);
      doc.line(x, stripY + 2.5, x, stripY + stripH - 2.5);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...INK_MUTED);
    doc.text(kpi.label, x + 3.5, stripY + 4.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...kpi.valueColor);
    doc.text(kpi.value, x + 3.5, stripY + 9.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...INK_SECONDARY);
    doc.text(kpi.sub, x + 3.5, stripY + 12.9);
  });

  // ═══════════════════════════════════════════════════
  // 3. TABEL DETAIL ANOMALI PELANGGAN (autoTable)
  // Total exact column width = 269 mm
  // ═══════════════════════════════════════════════════
  const tableData = outliers.map((p, idx) => {
    const terdaftarStr = `${p.kode_wilayah} - ${p.wilayahNamaAcuan}`;
    const hasKnnSample = typeof p.knnTotalCount === 'number' && p.knnTotalCount > 0;
    const confSuffix =
      p.detectedWilayah && hasKnnSample && typeof p.knnConfidence === 'number'
        ? ` (${p.knnConfidence}%)`
        : '';
    const terdeteksiStr = p.detectedWilayah
      ? `${p.detectedWilayah.kode} - ${p.detectedWilayah.nama}${confSuffix}`
      : 'Di luar klaster dekade';

    const statusStr = LABEL_STATUS[statusKoreksi(p)].toUpperCase();

    const gpsCoord = `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;

    return [
      String(idx + 1),
      p.kode_pelanggan,
      p.nama_pelanggan || '-',
      p.alamat || '-',
      terdaftarStr,
      terdeteksiStr,
      statusStr,
      formatDistance(p.distanceToCenter),
      gpsCoord,
    ];
  });

  const kepalaLari = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK_PRIMARY);
    doc.text(JUDUL_LARI, marginX, 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...INK_MUTED);
    doc.text(`${kecLabel} (${dateLong})`, pageWidth - marginX, 12.5, { align: 'right' });

    doc.setDrawColor(...RULE_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(marginX, 14.8, pageWidth - marginX, 14.8);
  };

  if (outliers.length > 0) autoTable(doc, {
    startY: 55.5,
    margin: { top: 20, left: marginX, right: marginX, bottom: 16 },
    head: [[
      'NO',
      'KODE PEL.',
      'NAMA PELANGGAN',
      'ALAMAT',
      'DEKADE TERDAFTAR',
      'DEKADE TERDETEKSI (kNN)',
      'STATUS',
      'JARAK',
      'KOORDINAT GPS',
    ]],
    body: tableData,
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 7,
      cellPadding: { top: 2.1, right: 2, bottom: 2.1, left: 2 },
      textColor: INK_PRIMARY,
      lineColor: RULE_LIGHT,
      lineWidth: { bottom: 0.15, top: 0, left: 0, right: 0 },
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: BRAND_BLUE,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.9,
      halign: 'left',
      cellPadding: { top: 2.6, right: 2, bottom: 2.6, left: 2 },
      lineWidth: 0,
    },
    alternateRowStyles: {
      fillColor: SURFACE_SUBTLE,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', textColor: INK_MUTED },
      1: { cellWidth: 24, font: 'courier', fontStyle: 'bold', halign: 'center', fontSize: 6.8 },
      2: { cellWidth: 38 },
      3: { cellWidth: 42, textColor: INK_SECONDARY },
      4: { cellWidth: 36 },
      5: { cellWidth: 40, fontStyle: 'bold' },
      6: { cellWidth: 24, halign: 'center', fontStyle: 'bold', fontSize: 6.6 },
      7: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 34, font: 'courier', halign: 'center', fontSize: 6.6, textColor: INK_SECONDARY },
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === 0 || data.column.index === 1 || data.column.index === 6 || data.column.index === 8) {
          data.cell.styles.halign = 'center';
        } else if (data.column.index === 7) {
          data.cell.styles.halign = 'right';
        }
      }

      if (data.section === 'body') {
        const item = outliers[data.row.index];
        if (!item) return;

        if (data.column.index === 6) {
          if (item.isWrongDekade) {
            data.cell.styles.textColor = ALERT_RED;
          } else {
            data.cell.styles.textColor = WARN_AMBER;
          }
        }

        if (data.column.index === 5 && item.isWrongDekade) {
          data.cell.styles.textColor = ALERT_RED;
        }

        if (data.column.index === 7 && item.distanceToCenter >= 2000) {
          data.cell.styles.textColor = ALERT_RED;
        }
      }
    },
    didDrawPage: (hookData) => {
      // Compact running header for continuation pages (Page 2+)
      if (hookData.pageNumber > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...INK_PRIMARY);
        doc.text(JUDUL_LARI, marginX, 12.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...INK_MUTED);
        doc.text(`${kecLabel} (${dateLong})`, pageWidth - marginX, 12.5, { align: 'right' });

        doc.setDrawColor(...RULE_LIGHT);
        doc.setLineWidth(0.25);
        doc.line(marginX, 14.8, pageWidth - marginX, 14.8);
      }
    },
  });

  // ═══════════════════════════════════════════════════
  // 3b. TITIK DOBEL (lampiran, atau isi utama pada laporan khusus titik dobel)
  // Total exact column width = 269 mm
  // ═══════════════════════════════════════════════════
  if (titikDobel.length > 0) {
    let mulaiY = 55.5;
    if (!hanyaDobel) {
      doc.addPage();
      kepalaLari();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...INK_PRIMARY);
      doc.text('LAMPIRAN: TITIK DOBEL', marginX, 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...INK_SECONDARY);
      doc.text(
        `${formatNumber(dobel.kelompok)} titik dipakai ${formatNumber(dobel.pelanggan)} pelanggan (koordinat sama, kode dekade berbeda). ` +
          `${formatNumber(dobel.kecil)} titik dipakai kurang dari 10 pelanggan, ${formatNumber(dobel.massal)} titik dipakai 10 pelanggan atau lebih.`,
        marginX,
        26.5,
      );
      mulaiY = 30;
    }

    // Kepala kolom digambar sendiri supaya tiap kelompok bisa dijaga utuh:
    // judul kelompok tidak boleh tertinggal sendirian di dasar halaman.
    const KOLOM = [
      { judul: 'NO', lebar: 12 },
      { judul: 'KODE PEL.', lebar: 26 },
      { judul: 'NAMA PELANGGAN', lebar: 56 },
      { judul: 'ALAMAT', lebar: 85 },
      { judul: 'DEKADE TERDAFTAR', lebar: 50 },
      { judul: 'KECAMATAN', lebar: 40 },
    ];
    const TINGGI_KEPALA = 8;
    const ATAS_LANJUTAN = 20;
    const BATAS_BAWAH = pageHeight - 16;
    const RUANG_MIN_KELOMPOK = 26;

    const gambarKepalaKolom = (y: number) => {
      doc.setFillColor(...BRAND_BLUE);
      doc.rect(marginX, y, pageWidth - marginX * 2, TINGGI_KEPALA, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(255, 255, 255);
      let x = marginX;
      KOLOM.forEach((k, i) => {
        if (i === 0) doc.text(k.judul, x + k.lebar / 2, y + TINGGI_KEPALA / 2, { align: 'center', baseline: 'middle' });
        else doc.text(k.judul, x + 2, y + TINGGI_KEPALA / 2, { baseline: 'middle' });
        x += k.lebar;
      });
    };

    gambarKepalaKolom(mulaiY);
    let y = mulaiY + TINGGI_KEPALA;

    titikDobel.forEach((k, idx) => {
      if (y + RUANG_MIN_KELOMPOK > BATAS_BAWAH) {
        doc.addPage();
        kepalaLari();
        gambarKepalaKolom(ATAS_LANJUTAN);
        y = ATAS_LANJUTAN + TINGGI_KEPALA;
      }

      const body: (string | { content: string; colSpan: number })[][] = [
        [{ content: judulDobel(k, idx + 1), colSpan: KOLOM.length }],
        [{ content: catatanDobel(k), colSpan: KOLOM.length }],
        ...k.anggota.map((p, i) => [
          String(i + 1),
          p.kode_pelanggan,
          p.nama_pelanggan || '-',
          p.alamat || '-',
          `${p.kode_wilayah} - ${p.nama_wilayah || '-'}`,
          kecamatanName(p.kode_kecamatan),
        ]),
        ...(k.luar > 0 ? [[{ content: catatanLuar(k), colSpan: KOLOM.length }]] : []),
      ];
      const barisLuar = k.luar > 0 ? body.length - 1 : -1;

      autoTable(doc, {
        startY: y,
        margin: { top: ATAS_LANJUTAN + TINGGI_KEPALA, left: marginX, right: marginX, bottom: 16 },
        showHead: 'never',
        rowPageBreak: 'avoid',
        body,
        theme: 'plain',
        styles: {
          font: 'helvetica',
          fontSize: 7,
          cellPadding: { top: 2.1, right: 2, bottom: 2.1, left: 2 },
          textColor: INK_PRIMARY,
          lineColor: RULE_LIGHT,
          lineWidth: { bottom: 0.15, top: 0, left: 0, right: 0 },
          valign: 'middle',
          overflow: 'linebreak',
        },
        columnStyles: {
          0: { cellWidth: KOLOM[0].lebar, halign: 'center', textColor: INK_MUTED },
          1: { cellWidth: KOLOM[1].lebar, font: 'courier', fontStyle: 'bold', fontSize: 6.8 },
          2: { cellWidth: KOLOM[2].lebar },
          3: { cellWidth: KOLOM[3].lebar, textColor: INK_SECONDARY },
          4: { cellWidth: KOLOM[4].lebar },
          5: { cellWidth: KOLOM[5].lebar },
        },
        didParseCell: (data) => {
          if (data.section !== 'body') return;
          if (data.row.index === barisLuar) {
            data.cell.styles.font = 'helvetica';
            data.cell.styles.fontStyle = 'italic';
            data.cell.styles.halign = 'left';
            data.cell.styles.textColor = INK_MUTED;
            return;
          }
          if (data.row.index > 1) return;
          const judul = data.row.index === 0;
          data.cell.styles.fillColor = SURFACE_SUBTLE;
          data.cell.styles.font = 'helvetica';
          data.cell.styles.halign = 'left';
          data.cell.styles.fontStyle = judul ? 'bold' : 'normal';
          data.cell.styles.fontSize = judul ? 7.4 : 7;
          data.cell.styles.textColor = judul ? INK_PRIMARY : INK_SECONDARY;
          data.cell.styles.cellPadding = judul
            ? { top: 2.4, right: 2, bottom: 0.4, left: 2 }
            : { top: 0.6, right: 2, bottom: 2.4, left: 2 };
          data.cell.styles.lineWidth = judul
            ? { bottom: 0, top: 0.3, left: 0, right: 0 }
            : { bottom: 0.15, top: 0, left: 0, right: 0 };
          data.cell.styles.lineColor = RULE_DARK;
        },
        didDrawPage: (data) => {
          if (data.pageNumber > 1) {
            kepalaLari();
            gambarKepalaKolom(ATAS_LANJUTAN);
          }
        },
      });
      y = (doc as any).lastAutoTable.finalY;
    });
  }

  // ═══════════════════════════════════════════════════
  // 4. LEMBAR PENGESAHAN (Halaman Terakhir)
  // ═══════════════════════════════════════════════════
  const finalY = (doc as any).lastAutoTable?.finalY || 140;
  let signY = finalY + 12;

  if (signY + 36 > pageHeight - 16) {
    doc.addPage();
    // Draw running header on dedicated signature page
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK_PRIMARY);
    doc.text(JUDUL_LARI, marginX, 12.5);
    doc.setDrawColor(...RULE_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(marginX, 14.8, pageWidth - marginX, 14.8);
    signY = 26;
  }

  const signBoxWidth = 76;
  const leftSignX = marginX + 18;
  const rightSignX = pageWidth - marginX - signBoxWidth - 18;

  // Left: Dibuat / Diverifikasi
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK_SECONDARY);
  doc.text('Dibuat & Diverifikasi oleh,', leftSignX, signY + 4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK_PRIMARY);
  doc.text('Petugas / Analis GIS', leftSignX, signY + 8.5);

  doc.setDrawColor(...RULE_DARK);
  doc.setLineWidth(0.25);
  doc.line(leftSignX, signY + 26, leftSignX + signBoxWidth, signY + 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(auditorName || 'Operator GIS PDAM', leftSignX, signY + 30.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...INK_MUTED);
  doc.text(auditorRole || 'Bidang IT & GIS', leftSignX, signY + 34);

  // Right: Mengetahui / Menyetujui
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK_SECONDARY);
  doc.text(`Praya, ${dateLong}`, rightSignX, signY);
  doc.text('Mengetahui,', rightSignX, signY + 4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK_PRIMARY);
  doc.text('Kepala Bidang Hubungan Langganan', rightSignX, signY + 8.5);

  doc.setDrawColor(...RULE_DARK);
  doc.setLineWidth(0.25);
  doc.line(rightSignX, signY + 26, rightSignX + signBoxWidth, signY + 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...INK_MUTED);
  doc.text('NIP / NIK.', rightSignX, signY + 30.2);

  // ═══════════════════════════════════════════════════
  // 5. FOOTER NOMOR HALAMAN ("Halaman X dari Y") DI SEMUA HALAMAN
  // ═══════════════════════════════════════════════════
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...RULE_LIGHT);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 11.5, pageWidth - marginX, pageHeight - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...INK_MUTED);
    doc.text(
      'PERUMDAM Tirta Ardhia Rinjani Kab. Lombok Tengah — Dokumen Internal Validasi Data Spasial',
      marginX,
      pageHeight - 7
    );
    doc.text(
      `Halaman ${page} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 7,
      { align: 'right' }
    );
  }

  const filename = `${hanyaDobel ? 'Laporan_Titik_Dobel_PDAM' : 'Laporan_Koreksi_Lokasi_PDAM'}_${
    selectedKecamatan === 'all' ? 'Semua' : `Kec_${selectedKecamatan}`
  }_${today.toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' })}.pdf`;
  doc.save(filename);
}
