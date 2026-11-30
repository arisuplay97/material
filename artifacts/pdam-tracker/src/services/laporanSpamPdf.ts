import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDAM_LOGO_BASE64 } from './logoBase64';
import {
  DistribusiState,
  JENIS_SUMBER_LABEL,
  Produksi,
  RingkasSpam,
  Sumber,
  SumberInput,
  angka,
  diagnosaTersimpan,
  produksiSumber,
  statusBak,
  statusSumber,
  TINGKAT_LABEL,
} from '@/lib/distribusi';

const W = 210;
const M = 14;

const tgl = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const tglJam = (iso: string | number) =>
  new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const tglPendek = (k: string) => new Date(k + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const namaBulan = (k: string) => new Date(k + '-01T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const GAYA = {
  theme: 'plain' as const,
  margin: { left: M, right: M, bottom: 16 },
  styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.6, textColor: [24, 24, 27] as [number, number, number], lineColor: [236, 236, 238] as [number, number, number], lineWidth: { bottom: 0.2 } as any },
  headStyles: { textColor: [113, 113, 122] as [number, number, number], fontStyle: 'normal' as const, lineColor: [200, 200, 205] as [number, number, number], lineWidth: { bottom: 0.3 } as any },
};

function kepala(doc: jsPDF, judul: string, sub: string, awal: Date, akhir: Date, pencetak: string, demo: boolean): number {
  try {
    doc.addImage(PDAM_LOGO_BASE64, 'PNG', M, 12, 18, 18);
  } catch {
    /* logo opsional */
  }
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(judul, M + 23, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(82, 82, 91);
  doc.text('Perumdam Tirta Ardhia Rinjani', M + 23, 23.5);
  doc.text(sub, M + 23, 28.5);
  doc.setFontSize(8.5);
  doc.text(`Periode ${tgl(awal)} s.d. ${tgl(akhir)}`, W - M, 18, { align: 'right' });
  doc.text(`Dicetak ${tglJam(akhir.getTime())} oleh ${pencetak}`, W - M, 23.5, { align: 'right' });
  doc.setDrawColor(228, 228, 231);
  doc.line(M, 34, W - M, 34);
  let y = 41;
  if (demo) {
    doc.setTextColor(180, 83, 9);
    doc.text('DEMO: laporan ini memuat angka contoh, bukan seluruhnya data lapangan.', M, y);
    y += 6;
  }
  return y;
}

function ringkasan(doc: jsPDF, y: number, baris: [string, string][]): number {
  doc.setFontSize(9);
  const colW = (W - M * 2) / 2;
  baris.forEach(([k, v], i) => {
    const x = M + (i % 2) * colW;
    const yy = y + Math.floor(i / 2) * 6;
    doc.setTextColor(113, 113, 122);
    doc.text(k, x, yy);
    doc.setTextColor(24, 24, 27);
    doc.text(v, x + 38, yy);
  });
  return y + Math.ceil(baris.length / 2) * 6 + 4;
}

function bagian(doc: jsPDF, y: number, judul: string, butuh = 30): number {
  if (y + butuh > 280) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(judul, M, y);
  doc.setFont('helvetica', 'normal');
  return y + 3;
}

const akhirTabel = (doc: jsPDF) => ((doc as any).lastAutoTable?.finalY ?? 40) + 9;

/** Grafik garis bertangga: nilai bertahan sampai titik berikutnya, seperti cara produksi dihitung. */
function grafik(doc: jsPDF, y: number, titik: { t: number; v: number }[], t0: number, t1: number, maks: number, satuan: string): number {
  const gx = M + 12;
  const gw = W - M * 2 - 12;
  const gh = 36;
  const X = (t: number) => gx + ((Math.min(Math.max(t, t0), t1) - t0) / Math.max(1, t1 - t0)) * gw;
  const Y = (v: number) => y + gh - (Math.min(v, maks) / maks) * gh;
  doc.setFontSize(7);
  doc.setTextColor(113, 113, 122);
  doc.setDrawColor(236, 236, 238);
  doc.setLineWidth(0.2);
  for (const v of [0, maks / 2, maks]) {
    doc.line(gx, Y(v), gx + gw, Y(v));
    doc.text(`${angka(v, 1)} ${satuan}`, gx - 1.5, Y(v) + 1, { align: 'right' });
  }
  doc.setDrawColor(19, 104, 246);
  doc.setLineWidth(0.5);
  for (let i = 0; i < titik.length; i++) {
    const a = titik[i];
    const b = titik[i + 1];
    const xb = X(b ? b.t : t1);
    doc.line(X(a.t), Y(a.v), xb, Y(a.v));
    if (b) doc.line(xb, Y(a.v), xb, Y(b.v));
  }
  doc.text(tglJam(t0), gx, y + gh + 4);
  doc.text(tglJam(t1), gx + gw, y + gh + 4, { align: 'right' });
  return y + gh + 10;
}

function kaki(doc: jsPDF, catatan: string) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text(catatan, M, 290);
    doc.text(`Halaman ${i} dari ${n}`, W - M, 290, { align: 'right' });
  }
}

const CATATAN_PRODUKSI = 'Produksi dihitung dari catatan debit: tiap debit dianggap bertahan sampai catatan berikutnya.';

function barisProduksi(p: Produksi, bulanan: boolean): string[][] {
  if (bulanan) return p.bulan.map((b) => [namaBulan(b.bulan), angka(b.m3, 0), angka(b.jam, 0), angka(b.jamMati, 1)]);
  return p.hari.map((h) => [tglPendek(h.tanggal), angka(h.m3, 0), angka(h.jam, 1), angka(h.jamMati, 1)]);
}

export function buatLaporanSumberPdf(opts: {
  sumber: Sumber;
  /** Catatan debit sumber ini, termasuk sebelum rentang bila ada. */
  inputs: SumberInput[];
  mengisi: string[];
  hari: number;
  pencetak: string;
}): number {
  const { sumber, hari, pencetak } = opts;
  const sekarang = new Date();
  const awal = new Date(sekarang.getTime() - hari * 86400000);
  const urut = opts.inputs.filter((i) => i.sumberId === sumber.id).sort((a, b) => new Date(a.waktu).getTime() - new Date(b.waktu).getTime());
  const rows = urut.filter((i) => new Date(i.waktu) >= awal);
  const p = produksiSumber(sumber, urut, awal.getTime(), sekarang.getTime());

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = kepala(doc, 'Laporan Produksi Sumber', `${sumber.nama}  |  ${hari} hari terakhir`, awal, sekarang, pencetak, sumber.isDemo || rows.some((r) => r.isDemo));
  const akhir = urut[urut.length - 1];
  y = ringkasan(doc, y, [
    ['Jenis', JENIS_SUMBER_LABEL[sumber.jenis]],
    ['Kapasitas', `${angka(sumber.kapasitas, 1)} L/detik`],
    ['Mengisi', opts.mengisi.join(', ') || 'Belum diatur'],
    ['Jumlah catatan', String(rows.length)],
    ['Total produksi', `${angka(p.total, 0)} m³`],
    ['Debit rata-rata', p.rata === null ? '-' : `${angka(p.rata, 1)} L/detik (${angka((p.rata / sumber.kapasitas) * 100, 0)}% kapasitas)`],
    ['Debit terendah / tertinggi', p.min === null || p.max === null ? '-' : `${angka(p.min, 1)} / ${angka(p.max, 1)} L/detik`],
    ['Sumber mati', `${p.kaliMati} kali, total ${angka(p.jamMati, 1)} jam`],
    ['Debit turun', `${angka(p.jamTurun, 1)} jam di bawah ${sumber.ambangWaspada}% kapasitas`],
    ['Catatan terakhir', akhir ? `${angka(akhir.debit, 1)} L/detik, ${statusSumber(sumber, akhir.debit).label}, ${tglJam(akhir.waktu)}` : '-'],
    ['Jam tercakup catatan', `${angka(p.jam, 0)} dari ${angka(hari * 24, 0)} jam`],
    ['Jeda catatan terpanjang', `${angka(p.jedaTerpanjang, 1)} jam`],
  ]);

  const titik = urut.filter((i) => new Date(i.waktu).getTime() <= sekarang.getTime()).map((i) => ({ t: new Date(i.waktu).getTime(), v: i.debit }));
  const mulai = titik.filter((t) => t.t <= awal.getTime()).pop();
  const dalam = titik.filter((t) => t.t > awal.getTime());
  const garis = mulai ? [{ t: awal.getTime(), v: mulai.v }, ...dalam] : dalam;
  if (garis.length > 0) {
    y = bagian(doc, y, 'Tren debit', 52) + 3;
    y = grafik(doc, y, garis, mulai ? awal.getTime() : garis[0].t, sekarang.getTime(), Math.max(sumber.kapasitas, ...garis.map((g) => g.v)), 'L/dtk');
  }

  const bulanan = hari > 31;
  y = bagian(doc, y, bulanan ? 'Produksi per bulan' : 'Produksi per hari');
  const badanProduksi = barisProduksi(p, bulanan);
  autoTable(doc, {
    ...GAYA,
    startY: y,
    head: [[bulanan ? 'Bulan' : 'Tanggal', 'Produksi (m³)', 'Jam tercakup', 'Jam mati']],
    body: badanProduksi.length > 0 ? badanProduksi : [[{ content: 'Belum ada catatan debit pada periode ini.', colSpan: 4, styles: { halign: 'center' } }]],
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
  });
  y = akhirTabel(doc);

  y = bagian(doc, y, 'Catatan debit');
  autoTable(doc, {
    ...GAYA,
    startY: y,
    head: [['Tanggal & jam', 'Debit (L/dtk)', 'Kapasitas (%)', 'Status', 'Petugas', 'Catatan']],
    body:
      rows.length > 0
        ? rows.map((r) => [
            tglJam(r.waktu),
            angka(r.debit, 1),
            angka((r.debit / sumber.kapasitas) * 100, 0),
            statusSumber(sumber, r.debit).label,
            r.isDemo ? 'Data contoh (DEMO)' : r.petugas,
            [r.catatan || '', r.edit ? `Diedit ${tglJam(r.edit.pada)} oleh ${r.edit.oleh}; sebelumnya ${angka(r.edit.sebelum.debit, 1)} L/detik` : ''].filter(Boolean).join('\n'),
          ])
        : [[{ content: 'Tidak ada catatan debit pada periode ini.', colSpan: 6, styles: { halign: 'center' } }]],
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } },
  });

  kaki(doc, CATATAN_PRODUKSI);
  doc.save(`laporan-sumber-${slug(sumber.nama)}-${hari}-hari-${sekarang.toISOString().slice(0, 10)}.pdf`);
  return rows.length;
}

export function buatLaporanSpamPdf(opts: {
  spam: RingkasSpam;
  /** Data distribusi yang dimuat minimal sepanjang rentang laporan. */
  state: DistribusiState;
  hari: number;
  pencetak: string;
  /** Jumlah pelanggan per kode wilayah; kosongkan bila akun tidak boleh melihat pelanggan. */
  pelangganPerWilayah?: Map<string, number>;
}): void {
  const { spam, state, hari, pencetak, pelangganPerWilayah } = opts;
  const sekarang = new Date();
  const awal = new Date(sekarang.getTime() - hari * 86400000);
  const t0 = awal.getTime();
  const dalam = (iso: string) => new Date(iso).getTime() >= t0;
  const bakIds = new Set(spam.lokasi.map((l) => l.bak.id));
  const diag = spam.lokasi.map((l) => ({ lokasi: l, d: diagnosaTersimpan(state, l.bak) }));
  const valves = diag.flatMap((x) => x.d.valves.map((v) => ({ bak: x.lokasi.bak, v })));
  const valveIds = new Set(valves.map((x) => x.v.valve.id));
  const sumberIds = new Set(spam.sumber.map((s) => s.id));
  const produksi = spam.sumber.map((s) => ({ s, p: produksiSumber(s, state.sumberInputs, t0, sekarang.getTime()) }));
  const kode = valves.flatMap((x) => x.v.zona);
  const pelanggan = (k: string[]) => (pelangganPerWilayah ? k.reduce((n, x) => n + (pelangganPerWilayah.get(x) || 0), 0) : null);
  const namaBak = new Map(state.bak.map((b) => [b.id, b.nama]));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = kepala(doc, 'Laporan SPAM', `${spam.nama}  |  ${hari} hari terakhir`, awal, sekarang, pencetak, spam.isDemo);
  const totalPelanggan = pelanggan(kode);
  const baris: [string, string][] = [
    ['Kondisi sekarang', spam.tingkat ? TINGKAT_LABEL[spam.tingkat] : 'Belum ada catatan'],
    ['Yang bermasalah', spam.lokasi.map((l) => (l.masalah ? `${l.bak.nama}: ${l.masalah}` : '')).filter(Boolean).join('; ') || 'Tidak ada'],
    ['Sumber', String(spam.sumber.length)],
    ['Bak', String(spam.lokasi.length)],
    ['Valve', String(valves.length)],
    ['Kode wilayah dilayani', String(kode.length)],
    ['Total produksi', `${angka(produksi.reduce((n, x) => n + x.p.total, 0), 0)} m³`],
  ];
  if (totalPelanggan !== null) baris.push(['Pelanggan dilayani', angka(totalPelanggan, 0)]);
  y = ringkasan(doc, y, baris);

  y = bagian(doc, y, 'Sumber');
  autoTable(doc, {
    ...GAYA,
    startY: y,
    head: [['Sumber', 'Jenis', 'Kapasitas (L/dtk)', 'Debit terakhir', 'Status', 'Produksi (m³)', 'Rata-rata (L/dtk)', 'Mati', 'Mengisi']],
    body:
      produksi.length > 0
        ? produksi.map(({ s, p }) => {
            const t = state.sumberTerakhir.find((i) => i.sumberId === s.id);
            return [
              s.nama + (s.isDemo ? ' (DEMO)' : ''),
              JENIS_SUMBER_LABEL[s.jenis],
              angka(s.kapasitas, 1),
              t ? `${angka(t.debit, 1)}\n${tglJam(t.waktu)}` : 'Belum dicatat',
              t ? statusSumber(s, t.debit).label : '-',
              angka(p.total, 0),
              p.rata === null ? '-' : angka(p.rata, 1),
              `${p.kaliMati} kali, ${angka(p.jamMati, 1)} jam`,
              s.bakIds.map((id) => namaBak.get(id) + (bakIds.has(id) ? '' : ' (SPAM lain)')).join(', '),
            ];
          })
        : [[{ content: 'Belum ada sumber yang dipasang ke bak SPAM ini.', colSpan: 9, styles: { halign: 'center' } }]],
    columnStyles: { 2: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
  });
  y = akhirTabel(doc);

  y = bagian(doc, y, 'Bak');
  autoTable(doc, {
    ...GAYA,
    startY: y,
    head: [['Bak', 'Tinggi terakhir (m)', 'Isi (%)', 'Volume (m³)', 'Status', 'Terendah (m)', 'Tertinggi (m)', 'Pembacaan', 'Dibaca']],
    body: spam.lokasi.map((l) => {
      const rows = state.pembacaan.filter((p) => p.bakId === l.bak.id && dalam(p.waktu));
      const t = rows.map((r) => r.tinggi);
      return [
        l.bak.nama + (l.bak.isDemo ? ' (DEMO)' : ''),
        l.baca ? angka(l.baca.tinggi) : '-',
        l.persen === null ? '-' : angka(l.persen, 1),
        l.baca ? angka(l.baca.tinggi * l.bak.luasDasar, 0) : '-',
        l.baca ? statusBak(l.bak, l.baca.tinggi).label : 'Belum dicatat',
        t.length > 0 ? angka(Math.min(...t)) : '-',
        t.length > 0 ? angka(Math.max(...t)) : '-',
        String(rows.length),
        l.baca ? tglJam(l.baca.waktu) : '-',
      ];
    }),
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
  });
  y = akhirTabel(doc);

  y = bagian(doc, y, 'Valve dan zona');
  const kepalaValve = ['Bak', 'Valve', 'Putaran', 'Bukaan (%)', 'Kondisi zona', 'Penyebab', 'Kode wilayah'];
  if (pelangganPerWilayah) kepalaValve.push('Pelanggan');
  autoTable(doc, {
    ...GAYA,
    startY: y,
    head: [kepalaValve],
    body:
      valves.length > 0
        ? valves.map(({ bak, v }) => {
            const r = [
              bak.nama,
              v.valve.nama + (v.valve.isDemo ? ' (DEMO)' : ''),
              v.putaran === null ? 'Belum dicatat' : `${angka(v.putaran, 1)} dari ${angka(v.valve.putaranPenuh, 1)}`,
              v.bukaanPct === null ? '-' : angka(v.bukaanPct, 0),
              v.putaran === null && v.tingkat === 'normal' ? '-' : TINGKAT_LABEL[v.tingkat],
              v.alasan || '-',
              v.zona.length > 0 ? v.zona.join(', ') : 'Belum ada',
            ];
            if (pelangganPerWilayah) r.push(angka(pelanggan(v.zona) || 0, 0));
            return r;
          })
        : [[{ content: 'Belum ada valve di SPAM ini.', colSpan: kepalaValve.length, styles: { halign: 'center' } }]],
    columnStyles: { 3: { halign: 'right' }, 6: { cellWidth: 46 }, 7: { halign: 'right' } },
  });
  y = akhirTabel(doc);

  if (produksi.length > 0) {
    const bulanan = hari > 31;
    y = bagian(doc, y, bulanan ? 'Produksi per bulan (m³)' : 'Produksi per hari (m³)');
    const kunci = [...new Set(produksi.flatMap(({ p }) => (bulanan ? p.bulan.map((b) => b.bulan) : p.hari.map((h) => h.tanggal))))].sort();
    const nilai = (p: Produksi, k: string) => (bulanan ? p.bulan.find((b) => b.bulan === k)?.m3 : p.hari.find((h) => h.tanggal === k)?.m3) ?? null;
    autoTable(doc, {
      ...GAYA,
      startY: y,
      head: [[bulanan ? 'Bulan' : 'Tanggal', ...produksi.map((x) => x.s.nama), 'Jumlah']],
      body:
        kunci.length > 0
          ? kunci.map((k) => {
              const v = produksi.map((x) => nilai(x.p, k));
              return [bulanan ? namaBulan(k) : tglPendek(k), ...v.map((n) => (n === null ? '-' : angka(n, 0))), angka(v.reduce<number>((a, n) => a + (n || 0), 0), 0)];
            })
          : [[{ content: 'Belum ada catatan debit pada periode ini.', colSpan: produksi.length + 2, styles: { halign: 'center' } }]],
      columnStyles: Object.fromEntries(produksi.map((_, i) => [i + 1, { halign: 'right' }]).concat([[produksi.length + 1, { halign: 'right' }]])),
    });
    y = akhirTabel(doc);
  }

  const namaSumber = new Map([...state.sumber, ...state.sumberArsip].map((s) => [s.id, s]));
  const namaValve = new Map(valves.map((x) => [x.v.valve.id, x.v.valve.nama]));
  const petugas = (r: { isDemo: boolean; petugas: string }) => (r.isDemo ? 'Data contoh (DEMO)' : r.petugas);
  const catatan = [
    ...state.sumberInputs.filter((i) => sumberIds.has(i.sumberId) && dalam(i.waktu)).map((i) => ({
      t: i.waktu,
      r: [tglJam(i.waktu), 'Sumber', namaSumber.get(i.sumberId)?.nama ?? '-', i.debit <= 0 ? 'Mati (0 L/detik)' : `${angka(i.debit, 1)} L/detik`, petugas(i), i.catatan || ''],
    })),
    ...state.pembacaan.filter((p) => bakIds.has(p.bakId) && dalam(p.waktu)).map((p) => ({
      t: p.waktu,
      r: [tglJam(p.waktu), 'Bak', namaBak.get(p.bakId) ?? '-', `${angka(p.tinggi)} m`, petugas(p), p.catatan || ''],
    })),
    ...state.valveInputs.filter((v) => valveIds.has(v.valveId) && dalam(v.waktu)).map((v) => ({
      t: v.waktu,
      r: [tglJam(v.waktu), 'Valve', namaValve.get(v.valveId) ?? '-', `${angka(v.putaran, 1)} putaran`, petugas(v), v.catatan || ''],
    })),
  ].sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime());
  const BATAS = 600;
  y = bagian(doc, y, catatan.length > BATAS ? `Catatan petugas (${BATAS} terbaru dari ${catatan.length})` : `Catatan petugas (${catatan.length})`);
  autoTable(doc, {
    ...GAYA,
    startY: y,
    head: [['Tanggal & jam', 'Bagian', 'Nama', 'Nilai', 'Petugas', 'Catatan']],
    body: catatan.length > 0 ? catatan.slice(0, BATAS).map((c) => c.r) : [[{ content: 'Tidak ada catatan pada periode ini.', colSpan: 6, styles: { halign: 'center' } }]],
  });

  kaki(doc, 'Kondisi memakai catatan terakhir. ' + CATATAN_PRODUKSI);
  doc.save(`laporan-spam-${slug(spam.nama)}-${hari}-hari-${sekarang.toISOString().slice(0, 10)}.pdf`);
}
