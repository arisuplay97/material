import { hitung, kunci, kolom, validasi, volume, type Isian, type Laporan } from '../../../../../api/_lib/neraca';
export * from '../../../../../api/_lib/neraca';

export const angka = (n: number, digit = 0) =>
  n.toLocaleString('id-ID', { minimumFractionDigits: digit, maximumFractionDigits: Math.max(3, digit) });
export const m3 = (n: number) => angka(n / 1000);
export const pct = (n: number) =>
  n.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
export const bulanTeks = (s: string, format: 'short' | 'long' = 'long') =>
  new Date(s + '-01T00:00:00Z').toLocaleDateString('id-ID', { month: format, year: 'numeric', timeZone: 'UTC' });
export const nama = (d: Isian) => d.jenis + ' ' + d.wilayah;
export const pesan = (err: unknown) => (err instanceof Error ? err.message : 'Gagal memproses laporan.');
export async function request(baris?: { data: Isian; versi: number }[], signal?: AbortSignal): Promise<Laporan[]> {
  const res = await fetch('/api/nrw', {
    signal,
    ...(baris && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baris }) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.laporan))
    throw new Error(data?.error || 'Data NRW belum bisa dimuat. Cek koneksi dan akses server.');
  return data.laporan;
}

const heading = ['Bulan', 'Jenis', 'Wilayah', ...volume.map((key) => kolom[key] + ' (m³)'), 'Referensi'];
export async function unduh(rows?: Laporan[]) {
  const x = await import('xlsx');
  const wb = x.utils.book_new();
  const sheet = x.utils.aoa_to_sheet([
    rows
      ? [
          ...heading,
          'Masuk bersih (m³)',
          'Tertagih (m³)',
          'NRW (m³)',
          'NRW (%)',
          'Kehilangan air (m³)',
          'Estimasi fisik (m³)',
          'Versi',
          'Petugas',
        ]
      : heading,
    ...(rows ?? []).map(({ data: d, versi, petugas }) => {
      const h = hitung(d);
      const kubik = (v: number | null) => (v === null ? null : v / 1000);
      return [
        d.bulan,
        d.jenis,
        d.wilayah,
        ...volume.map((key) => kubik(h[key])),
        d.acuan,
        kubik(h.input),
        kubik(h.tagih),
        kubik(h.nrw),
        h.rasio,
        kubik(h.hilang),
        kubik(h.fisik),
        versi,
        petugas,
      ];
    }),
  ]);
  sheet['!cols'] = sheet['!ref']
    ? Array.from({ length: x.utils.decode_range(sheet['!ref']).e.c + 1 }, (_, i) => ({
        wch: Math.max(17, String(sheet[x.utils.encode_cell({ r: 0, c: i })]?.v).length + 3),
      }))
    : [];
  x.utils.book_append_sheet(wb, sheet, 'NRW');
  if (!rows) {
    const info = x.utils.aoa_to_sheet([
      ['Satu baris per wilayah dan bulan. Isi lembar NRW, pertahankan urutan kolom.'],
      ['Bulan berupa teks YYYY-MM, misalnya 2026-01. Jenis diisi Sistem, Cabang atau DMA.'],
      ['Gunakan angka m³ tanpa rumus. Kolom konsumsi resmi tak tertagih dan nonfisik boleh kosong.'],
      [
        'Total masuk termasuk pasokan dari luar. Transfer keluar hanya untuk aliran antarunit internal, isi 0 bila tidak ada.',
      ],
      ['Air curah yang dijual dihitung sebagai tertagih. Jangan kurangi lagi dalam transfer.'],
      ['Volume tertagih mengikuti periode pemakaian, termasuk rekening yang belum lunas.'],
      ['Sertakan referensi meter induk dan rekap tagihan. Periksa batas dan periode sebelum menyimpan.'],
    ]);
    info['!cols'] = [{ wch: 125 }];
    x.utils.book_append_sheet(wb, info, 'Panduan');
  }
  x.writeFile(wb, rows ? 'Laporan-NRW-' + rows[0].data.bulan + '.xlsx' : 'Template-NRW.xlsx');
}
export async function baca(file: File, existing: Laporan[]) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran file maksimal 5 MB.');
  const x = await import('xlsx');
  const ws = x.read(await file.arrayBuffer(), { cellDates: true, sheets: 'NRW' }).Sheets.NRW;
  if (!ws?.['!ref']) throw new Error('Gunakan lembar NRW dari template.');
  const range = x.utils.decode_range(ws['!ref']);
  if (
    range.e.r > 500 ||
    range.e.c >= heading.length ||
    heading.some((v, i) => v !== ws[x.utils.encode_cell({ r: 0, c: i })]?.v)
  )
    throw new Error('Gunakan kolom template dan maksimal 500 baris.');
  const seen = new Set(existing.map((r) => kunci(r.data)));
  const result: Isian[] = [];
  for (let r = 1; r <= range.e.r; r++) {
    try {
      const cells = heading.map((_, c) => ws[x.utils.encode_cell({ r, c })]);
      if (cells.some((c) => c?.f || c?.t === 'e')) throw new Error('Ganti rumus atau galat Excel dengan nilai.');
      const values = cells.map((c) => c?.v ?? '');
      if (values.every((v) => v === '')) continue;
      const [bulan, jenis, wilayah] = values;
      const d = validasi({
        bulan,
        jenis,
        wilayah,
        ...Object.fromEntries(volume.map((k, i) => [k, values[i + 3]])),
        acuan: values.at(-1),
      });
      if (seen.has(kunci(d))) throw new Error('Wilayah dan bulan sudah ada. Gunakan Koreksi jika perlu.');
      seen.add(kunci(d));
      result.push(d);
    } catch (e) {
      throw new Error('Baris ' + (r + 1) + ' · ' + pesan(e));
    }
  }
  if (!result.length) throw new Error('Lembar NRW masih kosong.');
  return result;
}
