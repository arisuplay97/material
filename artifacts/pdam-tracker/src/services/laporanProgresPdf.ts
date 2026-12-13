import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { kecamatanName } from './pdamDataService';
import { PDAM_LOGO_BASE64 } from './logoBase64';
import { LABEL_ALASAN_BERSIH, type HasilProgres } from '@/lib/progres';

export interface KeteranganSnapshot {
  nama: string;
  tanggal: string;
  titikDobel: number;
  pelangganDobel: number;
}

export interface LaporanProgresOptions {
  hasil: HasilProgres;
  lama: KeteranganSnapshot;
  baru: KeteranganSnapshot;
  distanceThreshold: number;
  dbscanEpsMeters: number;
  knnK: number;
  auditorName: string;
  auditorRole: string;
}

type Rgb = [number, number, number];
const INK: Rgb = [17, 24, 39];
const INK_2: Rgb = [75, 85, 99];
const INK_3: Rgb = [107, 114, 128];
const BIRU: Rgb = [15, 76, 129];
const GARIS: Rgb = [209, 213, 219];
const GARIS_TUA: Rgb = [31, 41, 55];
const LATAR: Rgb = [249, 250, 251];

const angka = (n: number) => n.toLocaleString('id-ID');
const selisih = (n: number) => (n > 0 ? `+${angka(n)}` : n < 0 ? `-${angka(-n)}` : '0');

export function generateLaporanProgresPdf(o: LaporanProgresOptions): void {
  const { hasil: h, lama, baru } = o;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const lebar = 210;
  const tinggi = 297;
  const tepi = 16;
  const isi = lebar - tepi * 2;
  const JUDUL_LARI = 'PERUMDAM TIRTA ARDHIA RINJANI — Laporan Progres Koreksi Lokasi Pelanggan';

  const kini = new Date();
  const tanggal = kini.toLocaleDateString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'long', year: 'numeric' });
  const jam = kini.toLocaleTimeString('id-ID', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit' });

  // Kop
  doc.setFillColor(...BIRU);
  doc.rect(tepi, 10, isi, 1.1, 'F');
  try {
    doc.addImage(PDAM_LOGO_BASE64, 'PNG', tepi, 13.5, 17, 17);
  } catch {}
  const kopX = tepi + 21;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  doc.text('PERUMDAM TIRTA ARDHIA RINJANI', kopX, 18);
  doc.setFontSize(8.5);
  doc.setTextColor(...BIRU);
  doc.text('KABUPATEN LOMBOK TENGAH', kopX, 22.5);
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  doc.text('LAPORAN PROGRES KOREKSI LOKASI PELANGGAN', kopX, 28.5);
  doc.setDrawColor(...GARIS_TUA);
  doc.setLineWidth(0.35);
  doc.line(tepi, 33.5, lebar - tepi, 33.5);

  let y = 40;
  const baris = (label: string, nilai: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...INK_3);
    doc.text(label, tepi, y);
    doc.setTextColor(...INK);
    doc.text(nilai, tepi + 34, y, { maxWidth: isi - 34 });
    y += 4.6;
  };
  baris('Data pembanding', `${lama.nama} (${lama.tanggal})`);
  baris('Data terbaru', `${baru.nama} (${baru.tanggal})`);
  baris('Metode', `DBSCAN radius ${o.dbscanEpsMeters} m, kNN k = ${o.knnK}, ambang titik mencar ${o.distanceThreshold} m, seluruh kecamatan`);
  baris('Dicetak', `${tanggal}, ${jam} WITA`);
  y += 2;

  const judul = (teks: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(teks, tepi, y);
    y += 2.5;
  };
  const gayaTabel = {
    theme: 'plain' as const,
    margin: { left: tepi, right: tepi, top: 20, bottom: 18 },
    styles: { font: 'helvetica', fontSize: 8, cellPadding: { top: 1.7, bottom: 1.7, left: 2.2, right: 2.2 }, textColor: INK, lineColor: GARIS, lineWidth: 0.15 },
    headStyles: { fillColor: LATAR, textColor: INK_2, fontStyle: 'bold' as const, fontSize: 7.5 },
  };
  const kanan = { halign: 'right' as const };
  const selesaiTabel = () => {
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  };

  judul('1. Ringkasan');
  autoTable(doc, {
    ...gayaTabel,
    startY: y,
    head: [['Uraian', 'Data pembanding', 'Data terbaru', 'Selisih']],
    body: [
      ['Pelanggan dianalisis', angka(h.lama.pelanggan), angka(h.baru.pelanggan), selisih(h.baru.pelanggan - h.lama.pelanggan)],
      ['Beda dekade', angka(h.lama.bedaDekade), angka(h.baru.bedaDekade), selisih(h.baru.bedaDekade - h.lama.bedaDekade)],
      ['Titik mencar', angka(h.lama.mencar), angka(h.baru.mencar), selisih(h.baru.mencar - h.lama.mencar)],
      ['Total anomali', angka(h.lama.anomali), angka(h.baru.anomali), selisih(h.baru.anomali - h.lama.anomali)],
      ['Titik dobel (jumlah titik)', angka(lama.titikDobel), angka(baru.titikDobel), selisih(baru.titikDobel - lama.titikDobel)],
      ['Pelanggan di titik dobel', angka(lama.pelangganDobel), angka(baru.pelangganDobel), selisih(baru.pelangganDobel - lama.pelangganDobel)],
    ],
    columnStyles: { 1: kanan, 2: kanan, 3: kanan },
    didParseCell: (d) => {
      if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right';
      if (d.section === 'body' && d.row.index === 3) d.cell.styles.fontStyle = 'bold';
    },
  });
  selesaiTabel();

  judul('2. Progres pada pelanggan yang sama');
  autoTable(doc, {
    ...gayaTabel,
    startY: y,
    head: [['Uraian', 'Jumlah']],
    body: [
      ['Anomali pada data pembanding', angka(h.lama.anomali)],
      ['   Pelanggannya sudah tidak ada di data terbaru', angka(h.anomaliPelangganHilang)],
      ['   Masih anomali', angka(h.masihAnomali)],
      ['   Sudah tidak anomali', angka(h.bersih)],
      ...(Object.keys(LABEL_ALASAN_BERSIH) as (keyof typeof LABEL_ALASAN_BERSIH)[]).map((a) => [
        `        ${LABEL_ALASAN_BERSIH[a]}`,
        angka(h.bersihPerAlasan[a]),
      ]),
      ['Anomali baru dari pelanggan lama', angka(h.anomaliBaruDariTetap)],
      [`Anomali dari pelanggan baru (${angka(h.pelangganBaru)} pelanggan)`, angka(h.anomaliPelangganBaru)],
      ['Anomali pada data terbaru', angka(h.baru.anomali)],
    ],
    columnStyles: { 1: { ...kanan, cellWidth: 34 } },
    didParseCell: (d) => {
      if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right';
      if (d.section === 'body' && (d.row.index === 0 || d.row.index === d.table.body.length - 1)) d.cell.styles.fontStyle = 'bold';
    },
  });
  selesaiTabel();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...INK_2);
  const catatan = doc.splitTextToSize(
    `Perubahan data pada ${angka(h.pelangganTetap)} pelanggan yang ada di kedua data: kode dekade diubah pada ${angka(h.dekadeDiubah)} pelanggan, ` +
      `titik lokasi diubah pada ${angka(h.titikDiubah)} pelanggan. Temuan adalah dugaan dari pola tetangga terdekat dan perlu dicek di lapangan.`,
    isi,
  );
  doc.text(catatan, tepi, y);
  y += catatan.length * 3.8 + 6;

  if (h.perKecamatan.length > 0) {
    judul('3. Anomali per kecamatan');
    autoTable(doc, {
      ...gayaTabel,
      startY: y,
      head: [['Kecamatan', 'Data pembanding', 'Data terbaru', 'Selisih', 'Sudah tidak anomali', 'Dari pelanggan baru']],
      body: h.perKecamatan.map((k) => [
        `${k.kode_kecamatan}  ${kecamatanName(k.kode_kecamatan)}`,
        angka(k.anomaliLama),
        angka(k.anomaliBaru),
        selisih(k.anomaliBaru - k.anomaliLama),
        angka(k.bersih),
        angka(k.dariPelangganBaru),
      ]),
      columnStyles: { 1: kanan, 2: kanan, 3: kanan, 4: kanan, 5: kanan },
      didParseCell: (d) => {
        if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right';
      },
    });
    selesaiTabel();
  }

  const dikoreksi = h.daftarBersih.filter((d) => d.alasan !== 'tetangga_berubah');
  if (dikoreksi.length > 0) {
    if (y > tinggi - 60) {
      doc.addPage();
      y = 24;
    }
    judul(`4. Pelanggan yang dikoreksi dan tidak lagi anomali (${angka(dikoreksi.length)})`);
    autoTable(doc, {
      ...gayaTabel,
      startY: y,
      head: [['No', 'Kode pelanggan', 'Nama', 'Kecamatan', 'Dekade lama', 'Dekade baru', 'Koreksi']],
      body: dikoreksi.map((d, i) => [
        String(i + 1),
        d.kode_pelanggan,
        d.nama_pelanggan,
        kecamatanName(d.kode_kecamatan),
        d.dekadeLama,
        d.dekadeBaru,
        LABEL_ALASAN_BERSIH[d.alasan],
      ]),
      columnStyles: { 0: { cellWidth: 10, ...kanan } },
    });
    selesaiTabel();
  }

  // Pengesahan
  if (y + 40 > tinggi - 16) {
    doc.addPage();
    y = 26;
  }
  const kotak = 66;
  const kiriX = tepi + 6;
  const kananX = lebar - tepi - kotak - 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK_2);
  doc.text('Dibuat oleh,', kiriX, y + 4);
  doc.text(`Praya, ${tanggal}`, kananX, y);
  doc.text('Mengetahui,', kananX, y + 4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK);
  doc.text(o.auditorRole, kiriX, y + 8.5);
  doc.text('Kepala Bidang Hubungan Langganan', kananX, y + 8.5);
  doc.setDrawColor(...GARIS_TUA);
  doc.setLineWidth(0.25);
  doc.line(kiriX, y + 26, kiriX + kotak, y + 26);
  doc.line(kananX, y + 26, kananX + kotak, y + 26);
  doc.setFontSize(8);
  doc.text(o.auditorName, kiriX, y + 30.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...INK_3);
  doc.text('NIP / NIK.', kananX, y + 30.2);

  const halaman = doc.getNumberOfPages();
  for (let p = 1; p <= halaman; p++) {
    doc.setPage(p);
    if (p > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...INK);
      doc.text(JUDUL_LARI, tepi, 12.5);
      doc.setDrawColor(...GARIS);
      doc.setLineWidth(0.25);
      doc.line(tepi, 14.8, lebar - tepi, 14.8);
    }
    doc.setDrawColor(...GARIS);
    doc.setLineWidth(0.2);
    doc.line(tepi, tinggi - 11.5, lebar - tepi, tinggi - 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...INK_3);
    doc.text('PERUMDAM Tirta Ardhia Rinjani Kab. Lombok Tengah — Dokumen Internal', tepi, tinggi - 7);
    doc.text(`Halaman ${p} dari ${halaman}`, lebar - tepi, tinggi - 7, { align: 'right' });
  }

  doc.save(`Laporan_Progres_Koreksi_Lokasi_${kini.toISOString().slice(0, 10)}.pdf`);
}
