import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDAM_LOGO_BASE64 } from './logoBase64';
import { volumeBak, neraca, angka, bertanda, meterKeCmTeks, selisihCm, dariBar, satuanLabel, statusBak, type LaporanBak } from '@/lib/distribusi';
import { PERIODE_LABEL } from '../../../../api/_lib/periodeBak';

const zona = 'Asia/Makassar';
const tgl = (iso: string) => new Date(iso).toLocaleDateString('id-ID', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: zona,
});
const jam = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  second: '2-digit', hourCycle: 'h23', timeZone: zona,
});
const tglJam = (iso: string) => jam.format(new Date(iso));

// Helvetica bawaan PDF tidak memiliki glif minus U+2212.
const lajuPdf = (laju: number) => bertanda(laju, 3).replace('−', '-');

export function buatLaporanBakPdf(laporan: LaporanBak): number {
  const { bak, periode, pencetak, pembacaan: rows, pembanding, awal, akhir, tanggal } = laporan;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const W = 210;
  const M = 14;
  const lokasi = [bak.spam, bak.nama].filter(Boolean).join(' / ');
  const rentang = periode === 'hari' ? tgl(awal) : `${tgl(awal)} s.d. ${tgl(akhir)}`;
  doc.setProperties({ title: 'Laporan Ketinggian Bak - ' + lokasi });

  try {
    doc.addImage(PDAM_LOGO_BASE64, 'PNG', M, 12, 13, 18, undefined, 'FAST');
  } catch {
    /* logo opsional */
  }
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Laporan Ketinggian Bak', M + 18, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(82, 82, 91);
  doc.text('Perumdam Tirta Ardhia Rinjani', M + 18, 22.5);
  doc.text(PERIODE_LABEL[periode], M + 18, 28);
  doc.setFontSize(8.5);
  doc.text(rentang, W - M, 17, { align: 'right' });
  doc.text(`Dicetak ${tglJam(akhir)} WITA`, W - M, 22.5, { align: 'right' });
  const nama = doc.splitTextToSize('Oleh ' + pencetak, 90);
  doc.text(nama, W - M, 28, { align: 'right' });
  let y = 36 + (nama.length - 1) * 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  const judul = doc.splitTextToSize(lokasi, W - M * 2);
  doc.text(judul, M, y);
  y += judul.length * 4.5;
  doc.setDrawColor(228, 228, 231);
  doc.line(M, y, W - M, y);
  doc.setFont('helvetica', 'normal');
  y += 6;
  const adaDemo = bak.isDemo || rows.some((r) => r.isDemo);
  if (adaDemo) {
    doc.setFontSize(8.5);
    doc.setTextColor(180, 83, 9);
    doc.text('DEMO - Laporan memuat data contoh.', M, y);
    y += 6;
  }

  const u = satuanLabel(bak);
  const tekanan = (bar: number | null) => bar === null ? '-' : angka(dariBar(bar, bak), 3);
  const ringkas: [string, string][] = [
    ['Tinggi bak', `${meterKeCmTeks(bak.tinggi)} cm`],
    ['Luas dasar', `${angka(bak.luasDasar, 2)} m²`],
    ['Batas bawah / atas', `${meterKeCmTeks(bak.batasBawah)} cm / ${meterKeCmTeks(bak.batasAtas)} cm`],
    ['Jumlah pembacaan', String(rows.length)],
  ];
  if (rows.length > 0) {
    const t = rows.map((r) => r.tinggi);
    const min = rows.reduce((a, b) => a.tinggi <= b.tinggi ? a : b);
    const max = rows.reduce((a, b) => a.tinggi >= b.tinggi ? a : b);
    const terakhir = rows[rows.length - 1];
    ringkas.push(
      ['Tinggi terendah', `${meterKeCmTeks(min.tinggi)} cm (${tglJam(min.waktu)})`],
      ['Tinggi tertinggi', `${meterKeCmTeks(max.tinggi)} cm (${tglJam(max.waktu)})`],
      ['Rata-rata pembacaan', `${meterKeCmTeks(t.reduce((a, b) => a + b, 0) / t.length)} cm`],
      [
        'Pembacaan terakhir',
        `${meterKeCmTeks(terakhir.tinggi)} cm, ${terakhir.tinggi > bak.tinggi ? '-' : angka((terakhir.tinggi / bak.tinggi) * 100, 1) + '%'}, ${statusBak(bak, terakhir.tinggi).label}`,
      ],
    );
  }
  doc.setFontSize(9);
  const colW = (W - M * 2) / 2;
  ringkas.forEach(([k, v], i) => {
    const x = M + (i % 2) * colW;
    const yy = y + Math.floor(i / 2) * 6;
    doc.setTextColor(113, 113, 122);
    doc.text(k, x, yy);
    doc.setTextColor(24, 24, 27);
    doc.text(v, x + 36, yy);
  });
  y += Math.ceil(ringkas.length / 2) * 6 + 3;

  doc.setFontSize(7.5);
  doc.setTextColor(82, 82, 91);
  doc.text('Volume, persentase isi, laju dan status menggunakan dimensi serta batas bak saat laporan dicetak.', M, y);
  y += 7;

  // Grafik tinggi air terhadap waktu
  if (rows.length > 1) {
    const skala = rows.reduce((max, r) => Math.max(max, r.tinggi), bak.tinggi);
    const gx = M + 15;
    const gw = W - M * 2 - 15;
    const gh = 38;
    const t0 = new Date(rows[0].waktu).getTime();
    const t1 = new Date(rows[rows.length - 1].waktu).getTime();
    const X = (iso: string) => gx + ((new Date(iso).getTime() - t0) / Math.max(1, t1 - t0)) * gw;
    const Y = (m: number) => y + gh - (m / skala) * gh;
    doc.setFontSize(7);
    doc.setTextColor(113, 113, 122);
    doc.setDrawColor(236, 236, 238);
    doc.setLineWidth(0.2);
    for (const m of [0, skala / 2, skala]) {
      doc.line(gx, Y(m), gx + gw, Y(m));
      doc.text(`${meterKeCmTeks(m)} cm`, gx - 1.5, Y(m) + 1, { align: 'right' });
    }
    doc.setDrawColor(190, 190, 196);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(gx, Y(bak.batasBawah), gx + gw, Y(bak.batasBawah));
    doc.line(gx, Y(bak.batasAtas), gx + gw, Y(bak.batasAtas));
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(19, 104, 246);
    doc.setLineWidth(0.5);
    for (let i = 1; i < rows.length; i++) {
      doc.line(X(rows[i - 1].waktu), Y(rows[i - 1].tinggi), X(rows[i].waktu), Y(rows[i].tinggi));
    }
    doc.setFillColor(19, 104, 246);
    for (const r of rows) doc.circle(X(r.waktu), Y(r.tinggi), 0.6, 'F');
    doc.text(tglJam(rows[0].waktu), gx, y + gh + 4);
    doc.text(tglJam(rows[rows.length - 1].waktu), gx + gw, y + gh + 4, { align: 'right' });
    y += gh + 9;
  }

  if (rows.length && pembanding && neraca(bak, rows[0], pembanding)) {
    doc.setFontSize(7.5);
    doc.setTextColor(82, 82, 91);
    doc.text(`Pembanding baris pertama di luar periode: ${meterKeCmTeks(pembanding.tinggi)} cm pada ${tglJam(pembanding.waktu)} WITA.`, M, y);
    y += 5;
  }
  const body = rows.map((r, i) => {
    const prev = i > 0 ? rows[i - 1] : pembanding;
    const n = neraca(bak, r, prev);
    return [
      tglJam(r.waktu),
      meterKeCmTeks(r.tinggi),
      r.tinggi > bak.tinggi ? '-' : angka((r.tinggi / bak.tinggi) * 100, 1),
      volumeBak(bak, r.tinggi),
      n ? selisihCm(n.dh) : '-',
      n ? lajuPdf(n.laju) : '-',
      tekanan(r.tekanan),
      statusBak(bak, r.tinggi).label,
      r.isDemo ? 'Data contoh (DEMO)' : r.petugas,
      [
        r.catatan || '',
        r.edit ? `Diedit ${tglJam(r.edit.pada)} oleh ${r.edit.oleh}. Sebelumnya ${meterKeCmTeks(r.edit.sebelum.tinggi)} cm, ${tglJam(r.edit.sebelum.waktu)}.` : '',
        r.edit && r.edit.sebelum.tekanan !== r.tekanan
          ? 'Tekanan sebelumnya ' + (r.edit.sebelum.tekanan === null ? 'belum dicatat.' : tekanan(r.edit.sebelum.tekanan) + ' ' + u + '.')
          : '',
      ].filter(Boolean).join('\n'),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { top: 22 + (judul.length - 1) * 4, bottom: 20, left: M, right: M },
    rowPageBreak: 'avoid',
    head: [[
      'Tanggal & jam WITA', 'Tinggi (cm)', 'Isi (%)', 'Volume (m³)', 'Selisih (cm)', 'Laju (L/dtk)', `Tekanan (${u})`, 'Status', 'Petugas', 'Catatan',
    ]],
    body: body.length > 0 ? body : [[{ content: 'Tidak ada pembacaan pada periode ini.', colSpan: 10, styles: { halign: 'center' } }]],
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.6, textColor: [24, 24, 27], lineColor: [236, 236, 238], lineWidth: { bottom: 0.2 } as any },
    headStyles: { textColor: [113, 113, 122], fontStyle: 'normal', lineColor: [200, 200, 205], lineWidth: { bottom: 0.3 } as any },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
    didDrawPage: ({ pageNumber }) => {
      if (pageNumber > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(24, 24, 27);
        doc.text(`Laporan Ketinggian Bak ${adaDemo ? '(DEMO)' : ''}`, M, 11);
        doc.text(rentang, W - M, 11, { align: 'right' });
        doc.setFont('helvetica', 'normal');
        doc.text(doc.splitTextToSize(lokasi, W - M * 2), M, 15);
      }
      doc.setFontSize(7.5);
      doc.setTextColor(113, 113, 122);
      doc.text(
        'Laju bersih = perubahan volume dibagi selang waktu. Tanda + berarti naik dan tanda - berarti turun.',
        M,
        290,
      );
      doc.text(`Halaman ${doc.getNumberOfPages()}`, W - M, 290, { align: 'right' });
    },
  });

  const slug = bak.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'bak-' + bak.id;
  doc.save(`laporan-${slug}-${periode}-${tanggal}.pdf`);
  return rows.length;
}
