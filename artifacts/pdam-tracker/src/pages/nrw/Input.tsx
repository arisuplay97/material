import { useState, type FormEvent } from 'react';
import { FileSpreadsheet, Download, Check } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  baca,
  hitung,
  jenisArea,
  kunci,
  kolom,
  m3,
  nama,
  pct,
  pesan,
  request,
  sekarang,
  unduh,
  validasi,
  volume,
  type Laporan,
  type Isian,
} from './model';

const petunjuk = {
  masuk: 'Semua inlet termasuk pasokan dari luar.',
  transfer: 'Hanya pasokan ke unit internal lain.',
  meter: 'Sesuai pemakaian pada rekening.',
  nonmeter: 'Termasuk penjualan curah tanpa meter.',
  resmi: 'Misalnya pengurasan pipa yang tercatat.',
  semu: 'Misalnya dari hasil uji akurasi meter.',
};
type Props = {
  dma: boolean;
  edit?: Laporan;
  awal: Isian;
  impor: boolean;
  list: Laporan[];
  tutup: () => void;
  selesai: (rows: Laporan[]) => void;
};
export function Input({ dma, edit, awal, impor, list, tutup, selesai }: Props) {
  const [d, set] = useState(awal);
  const [rows, setRows] = useState<Isian[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cek, setCek] = useState(false);
  function ubah(k: keyof Isian, v: string) {
    set({ ...d, [k]: v });
    setCek(false);
    setError('');
  }
  const duplikat = !edit && list.some((r) => kunci(r.data) === kunci({ ...d, wilayah: d.wilayah.trim() }));
  let preview: ReturnType<typeof hitung> | undefined;
  let warning = '';
  try {
    preview = hitung(d);
  } catch (e) {
    if (volume.slice(0, 4).every((k) => d[k] !== '')) warning = pesan(e);
  }
  async function proses(file: File) {
    setBusy(true);
    setError('');
    setRows([]);
    setCek(false);
    try {
      setRows(await baca(file, list));
    } catch (e) {
      setError(pesan(e));
    } finally {
      setBusy(false);
    }
  }
  async function simpan(ev: FormEvent) {
    ev.preventDefault();
    if (busy || !cek) return;
    setBusy(true);
    setError('');
    try {
      const data = impor ? rows : [validasi(d)];
      const saved = await request(data.map((data) => ({ data, versi: edit?.versi ?? 0 })));
      selesai(saved);
    } catch (e) {
      setError(pesan(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && tutup()}>
      <DialogContent className="nrw w-[96%] max-w-2xl max-h-[92dvh] p-5 sm:p-6">
        <div>
          <DialogTitle>{impor ? 'Impor laporan NRW' : edit ? 'Koreksi laporan' : 'Input neraca air'}</DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            Gunakan volume bulan yang sama dalam m³. Isi 0 jika memang nihil.
          </DialogDescription>
        </div>
        <form onSubmit={simpan} className="space-y-4">
          {impor ? (
            <>
              <button type="button" className="nb" onClick={() => unduh().catch((e) => setError(pesan(e)))}>
                <Download />
                Unduh template
              </button>
              <label className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-4">
                <FileSpreadsheet size={18} />
                Pilih Excel
                <input
                  type="file"
                  accept=".xlsx"
                  disabled={busy}
                  className="min-w-0 max-w-full"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void proses(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <p className="muted">
                Maksimal 500 laporan baru. Bulan dan wilayah yang sudah ada perlu dikoreksi melalui dashboard.
              </p>
              {!!rows.length && (
                <div className="max-h-52 overflow-auto">
                  <table>
                    <thead>
                      <tr>
                        <th>Wilayah</th>
                        <th>Bulan</th>
                        <th>NRW (m³)</th>
                        <th>NRW</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => {
                        const h = hitung(row);
                        return (
                          <tr key={kunci(row)}>
                            <td>{nama(row)}</td>
                            <td>{row.bulan}</td>
                            <td>{m3(h.nrw)}</td>
                            <td>{pct(h.rasio)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <fieldset disabled={!!edit} className="grid grid-cols-2 gap-3 sm:grid-cols-[.8fr_1.25fr_1fr]">
                <label>
                  Lingkup
                  <select disabled={dma} value={d.jenis} onChange={(e) => ubah('jenis', e.target.value)}>
                    {jenisArea.map((j) => (
                      <option key={j}>{j}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Nama wilayah
                  <input
                    required
                    maxLength={100}
                    list="areas"
                    value={d.wilayah}
                    placeholder="Misalnya Praya"
                    onChange={(e) => ubah('wilayah', e.target.value)}
                  />
                  <datalist id="areas">
                    {[...new Set(list.filter((r) => r.data.jenis === d.jenis).map((r) => r.data.wilayah))].map((w) => (
                      <option value={w} key={w} />
                    ))}
                  </datalist>
                </label>
                <label className="col-span-2 sm:col-span-1">
                  Bulan
                  <input
                    type="month"
                    required
                    min="1900-01"
                    max={sekarang()}
                    value={d.bulan}
                    onChange={(e) => ubah('bulan', e.target.value)}
                  />
                </label>
              </fieldset>
              <p className="muted">
                Tulis 1250,5 tanpa pemisah ribuan. Masukkan penjualan curah ke volume tertagih dan hitung hanya sekali.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {volume.map((key, i) => (
                  <label key={key}>
                    {kolom[key]} {i > 3 && <small>· opsional</small>}
                    <input
                      required={i < 4}
                      inputMode="decimal"
                      value={d[key]}
                      onChange={(e) => ubah(key, e.target.value)}
                      placeholder="m³"
                    />
                    <small>{petunjuk[key]}</small>
                  </label>
                ))}
              </div>
              <label className="block">
                Referensi meter dan rekap tagihan
                <input
                  required
                  maxLength={250}
                  value={d.acuan}
                  onChange={(e) => ubah('acuan', e.target.value)}
                  placeholder="Nomor laporan meter induk dan rekap DRD"
                />
              </label>
              {preview && (
                <div className="calc" aria-live="polite">
                  <strong>NRW {pct(preview.rasio)}</strong>
                  <span>
                    {m3(preview.input)} − {m3(preview.tagih)} = {m3(preview.nrw)} m³
                  </span>
                </div>
              )}
            </>
          )}
          <label className="flex items-start gap-2 font-normal">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0"
              checked={cek}
              onChange={(e) => setCek(e.target.checked)}
            />
            Saya sudah memeriksa batas wilayah, periode meter dan periode pemakaian tertagih.
          </label>
          {(error || (!impor && (duplikat || warning))) && (
            <p role="alert" className="text-red-600 dark:text-red-300">
              {error || (duplikat ? 'Laporan sudah ada. Buka bulan tersebut dan pilih Koreksi.' : warning)}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="nb" type="button" disabled={busy} onClick={tutup}>
              Batal
            </button>
            <button className="nb main" disabled={busy || !cek || (impor ? !rows.length : !!warning || duplikat)}>
              <Check />
              {busy
                ? 'Memproses…'
                : impor
                  ? 'Simpan ' + rows.length + ' laporan'
                  : edit
                    ? 'Simpan koreksi'
                    : 'Simpan laporan'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
