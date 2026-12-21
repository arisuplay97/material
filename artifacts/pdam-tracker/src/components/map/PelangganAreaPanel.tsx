import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, LoaderCircle, MapPin, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';

type PelangganArea = {
  kode_pelanggan: string;
  nama_pelanggan: string;
  alamat: string;
  kode_wilayah: string;
  nama_wilayah: string;
  kode_kecamatan: string;
  golongan: string;
  status_sambungan: string;
  latitude: number;
  longitude: number;
};

type RingkasanPelangganArea = {
  kode_kecamatan?: string | null;
  kode_wilayah: string | null;
  nama_wilayah: string | null;
  status_sambungan?: string | null;
  jumlah: number;
};

type SumberPelanggan =
  | { type: 'area'; id: number; nama: string; jenis?: string }
  | { type: 'valve'; id: number; nama: string };

type PelangganAreaPanelProps = {
  sumber: SumberPelanggan;
  onClose: () => void;
  onSelectCustomer?: (customer: PelangganArea) => void;
};

const PAGE_SIZE = 100;
const EXPORT_PAGE_SIZE = 5000;
const EXPORT_COLUMNS: Array<[keyof PelangganArea, string]> = [
  ['kode_pelanggan', 'Kode'],
  ['nama_pelanggan', 'Nama'],
  ['alamat', 'Alamat'],
  ['kode_wilayah', 'Kode wilayah'],
  ['nama_wilayah', 'Wilayah'],
  ['kode_kecamatan', 'Kecamatan'],
  ['golongan', 'Golongan'],
  ['status_sambungan', 'Status'],
  ['latitude', 'Latitude'],
  ['longitude', 'Longitude'],
];

function slugArea(value: string) {
  return value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('id-ID')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'area';
}

function csvCell(value: unknown) {
  const text = String(value ?? '').replace(/[\r\n]+/g, ' ');
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function unduhCsv(rows: PelangganArea[], filename: string) {
  const lines = [
    EXPORT_COLUMNS.map(([, label]) => csvCell(label)).join(','),
    ...rows.map((row) => EXPORT_COLUMNS.map(([field]) => csvCell(row[field])).join(',')),
  ];
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function ringkasBy(
  rows: RingkasanPelangganArea[],
  keyOf: (row: RingkasanPelangganArea) => string,
) {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const key = keyOf(row) || 'Tidak diketahui';
    counts.set(key, (counts.get(key) ?? 0) + Number(row.jumlah || 0));
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id-ID'));
}

async function ambilHalaman(sumber: SumberPelanggan, limit: number, offset: number, signal?: AbortSignal) {
  const parameter = sumber.type === 'area' ? 'pelanggan_area' : 'pelanggan_valve';
  const endpoint = sumber.type === 'area' ? '/api/gis/edit' : '/api/distribusi';
  const query = new URLSearchParams({
    [parameter]: String(sumber.id),
    limit: String(limit),
    offset: String(offset),
  });
  const response = await fetch(`${endpoint}?${query}`, { cache: 'no-store', signal });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || 'Data pelanggan gagal dimuat.');
  return result as {
    total: number;
    ringkasan: RingkasanPelangganArea[];
    rows: PelangganArea[];
    sumber?: 'area' | 'wilayah';
  };
}

export function PelangganAreaPanel({ sumber, onClose, onSelectCustomer }: PelangganAreaPanelProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' && !user.tamu;
  const canView = Boolean(user && !user.tamu);
  const sumberType = sumber.type;
  const sumberId = sumber.id;
  const sumberNama = sumber.nama;
  const sumberJenis = sumber.type === 'area' ? sumber.jenis : undefined;
  const sumberFetch = useMemo<SumberPelanggan>(
    () => sumberType === 'area'
      ? { type: 'area', id: sumberId, nama: sumberNama, jenis: sumberJenis }
      : { type: 'valve', id: sumberId, nama: sumberNama },
    [sumberType, sumberId, sumberNama, sumberJenis],
  );
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<PelangganArea[]>([]);
  const [ringkasan, setRingkasan] = useState<RingkasanPelangganArea[]>([]);
  const [total, setTotal] = useState(0);
  const [sumberHitungan, setSumberHitungan] = useState<'area' | 'wilayah' | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);
  const labelSumber = sumberType === 'area'
    ? sumberJenis ? `Area ${sumberJenis}` : 'Area GIS'
    : sumberHitungan === 'area'
      ? 'Dari polygon'
      : sumberHitungan === 'wilayah'
        ? 'Perkiraan per kode wilayah'
        : 'Memuat sumber…';

  useEffect(() => {
    setPage(0);
  }, [sumberType, sumberId]);

  useEffect(() => {
    if (!canView) return;
    const controller = new AbortController();
    setLoading(true);
    setSumberHitungan(null);
    void ambilHalaman(sumberFetch, PAGE_SIZE, page * PAGE_SIZE, controller.signal)
      .then((result) => {
        setRows(result.rows);
        setRingkasan(result.ringkasan);
        setTotal(result.total);
        setSumberHitungan(result.sumber ?? null);
      })
      .catch((error) => {
        if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : 'Data pelanggan gagal dimuat.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [sumberFetch, page, canView]);

  const summary = useMemo(() => ({
    kecamatan: ringkasBy(ringkasan, (row) => row.kode_kecamatan ? `Kecamatan ${row.kode_kecamatan}` : ''),
    wilayah: ringkasBy(ringkasan, (row) => row.nama_wilayah || row.kode_wilayah || ''),
    status: ringkasBy(ringkasan, (row) => row.status_sambungan || ''),
  }), [ringkasan]);

  const filename = `pelanggan_${slugArea(sumberNama)}`;
  const exportRows = async (format: 'csv' | 'xlsx') => {
    if (!isAdmin || exporting) return;
    setExporting(format);
    try {
      const allRows: PelangganArea[] = [];
      for (let offset = 0; offset < total; offset += EXPORT_PAGE_SIZE) {
        const result = await ambilHalaman(sumberFetch, EXPORT_PAGE_SIZE, offset);
        allRows.push(...result.rows);
      }
      if (format === 'csv') {
        unduhCsv(allRows, filename);
      } else {
        const XLSX = await import('xlsx');
        const data = allRows.map((row) => Object.fromEntries(
          EXPORT_COLUMNS.map(([field, label]) => [label, row[field]]),
        ));
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(data), 'Pelanggan');
        XLSX.writeFile(workbook, `${filename}.xlsx`);
      }
      toast.success(`${allRows.length.toLocaleString('id-ID')} pelanggan diekspor.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Berkas gagal dibuat.');
    } finally {
      setExporting(null);
    }
  };

  if (!canView) return null;

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const groupCard = (title: string, entries: Array<[string, number]>) => (
    <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/80 p-3">
      <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="max-h-16 space-y-1 overflow-y-auto">
        {entries.length ? entries.map(([label, count]) => (
          <div key={label} className="flex items-center justify-between gap-2 text-[10px] text-slate-600">
            <span className="truncate">{label}</span>
            <span className="shrink-0 font-semibold text-slate-800">{count.toLocaleString('id-ID')}</span>
          </div>
        )) : <span className="text-[10px] text-slate-400">Belum ada data</span>}
      </div>
    </div>
  );

  return (
    <>
      <button type="button" aria-label="Tutup dialog pelanggan area" onClick={onClose} className="fixed inset-0 z-[1200] hidden bg-slate-950/35 backdrop-blur-[2px] lg:block" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={sumberType === 'area' ? `Pelanggan di dalam area ${sumberNama}` : `Daftar pelanggan valve ${sumberNama}`}
        className="fixed inset-3 z-[1201] hidden flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/95 shadow-2xl shadow-slate-900/25 backdrop-blur-xl lg:inset-x-[8vw] lg:inset-y-8 lg:flex"
      >
        <header className="flex items-center justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-emerald-50/90 via-white to-white px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700"><Users className="h-5 w-5" /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-bold text-slate-900">{sumberNama || (sumberType === 'area' ? 'Area tanpa nama' : 'Valve')}</h2>
                {sumberType === 'area' && sumberJenis
                  ? <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-emerald-700">{sumberJenis}</span>
                  : sumberType === 'valve'
                    ? <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">{labelSumber}</span>
                    : null}
              </div>
              <p className="text-xs text-slate-500">
                {sumberType === 'area' ? 'Pelanggan yang berada di dalam batas poligon' : 'Pelanggan yang masuk ke zona layanan valve'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isAdmin && (
              <>
                <button type="button" onClick={() => void exportRows('csv')} disabled={Boolean(exporting)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
                  {exporting === 'csv' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Unduh CSV
                </button>
                <button type="button" onClick={() => void exportRows('xlsx')} disabled={Boolean(exporting)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  {exporting === 'xlsx' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />} Unduh Excel
                </button>
              </>
            )}
            <button type="button" aria-label="Tutup dialog pelanggan area" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4">
          <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-3">
            <Users className="h-5 w-5 text-emerald-700" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">Jumlah pelanggan</div>
              <div className="text-2xl font-bold leading-none text-slate-900">{loading ? '…' : total.toLocaleString('id-ID')}</div>
            </div>
            <span className="ml-auto text-[11px] text-emerald-900/70">{labelSumber}</span>
          </div>

          <div className={`grid shrink-0 grid-cols-1 gap-2 ${sumberType === 'area' ? 'sm:grid-cols-3' : ''}`}>
            {sumberType === 'area' && groupCard('Per kecamatan', summary.kecamatan)}
            {groupCard('Per wilayah', summary.wilayah)}
            {sumberType === 'area' && groupCard('Per status', summary.status)}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-2 text-[10px] text-slate-500">
              <span>{total.toLocaleString('id-ID')} pelanggan · halaman {page + 1} dari {pageCount}</span>
              <div className="flex items-center gap-1.5">
                <button type="button" disabled={page === 0 || loading} onClick={() => setPage((value) => Math.max(0, value - 1))} className="rounded-md px-2 py-1 font-semibold text-slate-600 hover:bg-white disabled:opacity-40">Sebelumnya</button>
                <button type="button" disabled={page + 1 >= pageCount || loading} onClick={() => setPage((value) => value + 1)} className="rounded-md px-2 py-1 font-semibold text-slate-600 hover:bg-white disabled:opacity-40">Berikutnya</button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[1100px] border-collapse text-left text-[10px]">
                <thead className="sticky top-0 z-[1] bg-white text-[9px] uppercase tracking-wide text-slate-500 shadow-sm">
                  <tr>{EXPORT_COLUMNS.map(([, label]) => <th key={label} className="whitespace-nowrap px-3 py-2.5">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={EXPORT_COLUMNS.length} className="py-12 text-center text-slate-500"><LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-emerald-600" />Memuat pelanggan…</td></tr>
                  ) : rows.length ? rows.map((customer) => (
                    <tr
                      key={customer.kode_pelanggan}
                      onClick={onSelectCustomer ? () => onSelectCustomer(customer) : undefined}
                      className={onSelectCustomer ? 'cursor-pointer transition-colors hover:bg-emerald-50/70' : ''}
                    >
                      {EXPORT_COLUMNS.map(([field]) => (
                        <td key={field} className="max-w-64 truncate whitespace-nowrap px-3 py-2 text-slate-700" title={String(customer[field] ?? '')}>{customer[field] ?? '—'}</td>
                      ))}
                    </tr>
                  )) : (
                    <tr><td colSpan={EXPORT_COLUMNS.length} className="px-4 py-12 text-center">
                      <MapPin className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">{sumberType === 'area' ? 'Belum ada pelanggan di dalam area ini' : 'Belum ada pelanggan untuk valve ini'}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {sumberType === 'area' ? 'Titik pelanggan yang berada di batas poligon juga dihitung.' : 'Sumber hitungan ditampilkan di bagian atas daftar.'}
                      </p>
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
