import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDAM_LOGO_BASE64 } from './logoBase64';
import { Bak, Pembacaan, angka, bertanda, meterKeCmTeks, selisihCm, dariBar, satuanLabel, statusBak } from '@/lib/distribusi';

export type PeriodeLaporan = 'hari' | 'minggu' | 'bulan';

export const PERIODE_LABEL: Record<PeriodeLaporan, string> = {
  hari: 'Hari ini',
  minggu: 'Mingguan (7 hari terakhir)',
  bulan: 'Bulanan (30 hari terakhir)',
};

export function awalPeriode(periode: PeriodeLaporan, sekarang = new Date()): Date {
  const d = new Date(sekarang);
  d.setHours(0, 0, 0, 0);
  if (periode === 'minggu') d.setDate(d.getDate() - 6);
  if (periode === 'bulan') d.setDate(d.getDate() - 29);
  return d;
}

const tgl = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const tglJam = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

export function buatLaporanBakPdf(opts: {
  bak: Bak;
  /** Seluruh pembacaan bak, urut waktu naik. */
  pembacaan: Pembacaan[];
  periode: PeriodeLaporan;
  pencetak: string;
}): number {
  const { bak, periode, pencetak } = opts;
  const sekarang = new Date();
  const awal = awalPeriode(periode, sekarang);
  const semua = opts.pembacaan;
  const rows = semua.filter((p) => new Date(p.waktu) >= awal);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 14;

  try {
    doc.addImage(PDAM_LOGO_BASE64, 'PNG', M, 12, 18, 18);
  } catch {
    /* logo opsional */
  }
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Laporan Ketinggian Bak', M + 23, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(82, 82, 91);
  doc.text('Perumdam Tirta Ardhia Rinjani', M + 23, 23.5);
  doc.text(`${bak.nama}  |  ${PERIODE_LABEL[periode]}`, M + 23, 28.5);
  doc.setFontSize(8.5);
  doc.text(`Periode ${tgl(awal)} s.d. ${tgl(sekarang)}`, W - M, 18, { align: 'right' });
  doc.text(`Dicetak ${tglJam(sekarang.toISOString())} oleh ${pencetak}`, W - M, 23.5, { align: 'right' });
  doc.setDrawColor(228, 228, 231);
  doc.line(M, 34, W - M, 34);

  let y = 41;
  const adaDemo = bak.isDemo || rows.some((r) => r.isDemo);
  if (adaDemo) {
    doc.setFontSize(8.5);
    doc.setTextColor(180, 83, 9);
    doc.text('DEMO: laporan ini memuat angka contoh, bukan seluruhnya data lapangan.', M, y);
    y += 6;
  }

  const u = satuanLabel(bak);
  const ringkas: [string, string][] = [
    ['Tinggi bak', `${meterKeCmTeks(bak.tinggi)} cm`],
    ['Luas dasar', `${angka(bak.luasDasar, 0)} m²`],
    ['Batas bawah / atas', `${meterKeCmTeks(bak.batasBawah)} cm / ${meterKeCmTeks(bak.batasAtas)} cm`],
    ['Jumlah pembacaan', String(rows.length)],
  ];
  if (rows.length > 0) {
    const t = rows.map((r) => r.tinggi);
    const min = rows[t.indexOf(Math.min(...t))];
    const max = rows[t.indexOf(Math.max(...t))];
    const akhir = rows[rows.length - 1];
    ringkas.push(
      ['Tinggi terendah', `${meterKeCmTeks(min.tinggi)} cm (${tglJam(min.waktu)})`],
      ['Tinggi tertinggi', `${meterKeCmTeks(max.tinggi)} cm (${tglJam(max.waktu)})`],
      ['Rata-rata tinggi', `${meterKeCmTeks(t.reduce((a, b) => a + b, 0) / t.length)} cm`],
      [
        'Pembacaan terakhir',
        `${meterKeCmTeks(akhir.tinggi)} cm, ${akhir.tinggi > bak.tinggi ? '-' : angka((akhir.tinggi / bak.tinggi) * 100, 1) + '%'}, ${statusBak(bak, akhir.tinggi).label}`,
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

  const body = rows.map((r) => {
    const i = semua.indexOf(r);
    const prev = i > 0 ? semua[i - 1] : null;
    const dh = prev ? r.tinggi - prev.tinggi : null;
    const dms = prev ? new Date(r.waktu).getTime() - new Date(prev.waktu).getTime() : 0;
    const laju = dh !== null && dms > 0 ? (dh * bak.luasDasar * 1000) / (dms / 1000) : null;
    return [
      tglJam(r.waktu),
      meterKeCmTeks(r.tinggi),
      r.tinggi > bak.tinggi ? '-' : angka((r.tinggi / bak.tinggi) * 100, 1),
      r.tinggi > bak.tinggi ? '-' : angka(r.tinggi * bak.luasDasar, 0),
      dh === null ? '-' : selisihCm(dh),
      laju === null ? '-' : bertanda(laju, 1),
      r.tekanan === null ? '-' : angka(dariBar(r.tekanan, bak)),
      statusBak(bak, r.tinggi).label,
      r.isDemo ? 'Data contoh (DEMO)' : r.petugas,
      [
        r.catatan || '',
        r.edit ? `Diedit ${tglJam(r.edit.pada)} oleh ${r.edit.oleh}; sebelumnya ${meterKeCmTeks(r.edit.sebelum.tinggi)} cm, ${tglJam(r.edit.sebelum.waktu)}` : '',
      ].filter(Boolean).join('\n'),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [[
      'Tanggal & jam', 'Tinggi (cm)', 'Isi (%)', 'Volume (m³)', 'Selisih (cm)', 'Laju (L/dtk)', `Tekanan (${u})`, 'Status', 'Petugas', 'Catatan',
    ]],
    body: body.length > 0 ? body : [[{ content: 'Tidak ada pembacaan pada periode ini.', colSpan: 10, styles: { halign: 'center' } }]],
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.6, textColor: [24, 24, 27], lineColor: [236, 236, 238], lineWidth: { bottom: 0.2 } as any },
    headStyles: { textColor: [113, 113, 122], fontStyle: 'normal', lineColor: [200, 200, 205], lineWidth: { bottom: 0.3 } as any },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
    didDrawPage: () => {
      doc.setFontSize(7.5);
      doc.setTextColor(113, 113, 122);
      doc.text(
        'Selisih dan laju dihitung terhadap pembacaan sebelumnya. Laju adalah selisih bersih air masuk dan keluar.',
        M,
        290,
      );
      doc.text(`Halaman ${doc.getNumberOfPages()}`, W - M, 290, { align: 'right' });
    },
  });

  const stamp = sekarang.toISOString().slice(0, 10);
  const slug = bak.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  doc.save(`laporan-${slug}-${periode}-${stamp}.pdf`);
  return rows.length;
}
