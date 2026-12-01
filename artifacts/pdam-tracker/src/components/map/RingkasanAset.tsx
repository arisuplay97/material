import React from 'react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MUTED, ROW, TD, TH } from '@/components/distribusi/parts';
import { BarisHitung, LABEL_BELUM_DIDATA, LABEL_TANPA_DATA, RingkasanAset as Ringkasan } from '@/lib/jaringan';

const bulat = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 0 });
const km = (n: number) => n.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ANGKA = cn(TD, 'text-right tabular-nums');
const KANAN = cn(TH, 'text-right');
const redup = (label: string) => (label === LABEL_TANPA_DATA || label === LABEL_BELUM_DIDATA ? MUTED : '');

export interface PerkiraanPelanggan {
  yakin: number;
  ragu: number;
  jauh: number;
  /** Menempel ke pipa yang kolom SPAM-nya kosong. */
  tanpaSpam: number;
  tanpaKoordinat: number;
  batasMeter: number;
}

function Daftar({ judul, baris, total }: { judul: string; baris: BarisHitung[]; total: number }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold">{judul}</h3>
      <ul className="mt-1.5 space-y-1 text-[13px]">
        {baris.map((b) => (
          <li key={b.label} className="flex items-baseline justify-between gap-3">
            <span className={redup(b.label)}>{b.label}</span>
            <span className="tabular-nums">
              {bulat(b.jumlah)} <span className={MUTED}>({total > 0 ? Math.round((b.jumlah / total) * 100) : 0}%)</span>
            </span>
          </li>
        ))}
        {baris.length === 0 && <li className={MUTED}>Belum ada data di peta.</li>}
      </ul>
    </div>
  );
}

/** Ringkasan aset jaringan dari atribut berkas yang diunggah; kolom kosong ditampilkan apa adanya. */
export function RingkasanAset({
  buka,
  onTutup,
  data,
  pelanggan,
}: {
  buka: boolean;
  onTutup: () => void;
  data: Ringkasan;
  pelanggan: PerkiraanPelanggan | null;
}) {
  const jumlahValve = data.kondisiValve.reduce((n, b) => n + b.jumlah, 0);
  const jumlahReservoir = data.kondisiReservoir.reduce((n, b) => n + b.jumlah, 0);
  const persen = (n: number) => (data.ruas > 0 ? Math.round((n / data.ruas) * 100) : 0);
  return (
    <Dialog open={buka} onOpenChange={(v) => !v && onTutup()}>
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ringkasan aset jaringan</DialogTitle>
          <DialogDescription>
            {bulat(data.ruas)} ruas pipa sepanjang {km(data.km)} km, {bulat(jumlahValve)} valve, dan {bulat(jumlahReservoir)} reservoir, dihitung dari berkas jaringan yang diunggah.
          </DialogDescription>
        </DialogHeader>

        <section>
          <h3 className="text-[13px] font-semibold">Per SPAM</h3>
          <div className="mt-1.5 overflow-x-auto rounded-lg border border-[#e5e7eb] dark:border-zinc-800">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>SPAM</th>
                  <th className={KANAN}>Pipa (km)</th>
                  <th className={KANAN}>Ruas</th>
                  <th className={KANAN}>Valve</th>
                  <th className={KANAN}>Reservoir</th>
                  <th className={KANAN}>Kapasitas (m³)</th>
                  <th className={KANAN}>Pelanggan (perkiraan)</th>
                </tr>
              </thead>
              <tbody>
                {data.spam.map((s) => (
                  <tr key={s.nama} className={ROW}>
                    <td className={cn(TD, redup(s.nama))}>{s.nama}</td>
                    <td className={ANGKA}>{km(s.km)}</td>
                    <td className={ANGKA}>{bulat(s.ruas)}</td>
                    <td className={ANGKA}>{bulat(s.valve)}</td>
                    <td className={ANGKA}>{bulat(s.reservoir)}</td>
                    <td className={ANGKA}>{s.reservoir > 0 ? bulat(s.kapasitas) : '-'}</td>
                    <td className={ANGKA}>{pelanggan ? bulat(s.pelanggan) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={cn('mt-1.5 text-[12px]', MUTED)}>
            {pelanggan
              ? `Pelanggan ditempelkan ke pipa distribusi atau retikulasi terdekat dalam ${pelanggan.batasMeter} m. Ini perkiraan dari jarak, bukan data sambungan rumah: ${bulat(pelanggan.yakin)} yakin, ${bulat(pelanggan.ragu)} ragu (ada pipa SPAM lain yang hampir sama dekatnya), ${bulat(pelanggan.tanpaSpam)} menempel ke pipa tanpa SPAM, ${bulat(pelanggan.jauh)} jauh dari jaringan, ${bulat(pelanggan.tanpaKoordinat)} tanpa koordinat.`
              : 'Jumlah pelanggan per SPAM muncul setelah data pelanggan dan pipa dimuat.'}
          </p>
        </section>

        <section className="grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className="text-[13px] font-semibold">Pipa per kelas diameter</h3>
            <ul className="mt-1.5 space-y-1 text-[13px]">
              {([['transmisi', 'Transmisi (Ø 200 mm ke atas)'], ['distribusi', 'Distribusi (di atas 90 sampai di bawah 200 mm)'], ['retikulasi', 'Retikulasi (Ø 90 mm ke bawah)']] as const).map(([k, label]) => (
                <li key={k} className="flex items-baseline justify-between gap-3">
                  <span>{label}</span>
                  <span className="whitespace-nowrap tabular-nums">{km(data.kelas[k].km)} km <span className={MUTED}>({bulat(data.kelas[k].ruas)} ruas)</span></span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-[13px] font-semibold">Pipa per bahan</h3>
            <ul className="mt-1.5 space-y-1 text-[13px]">
              {data.bahan.map((b) => (
                <li key={b.label} className="flex items-baseline justify-between gap-3">
                  <span className={redup(b.label)}>{b.label}</span>
                  <span className="whitespace-nowrap tabular-nums">{km(b.km)} km <span className={MUTED}>({bulat(b.ruas)} ruas)</span></span>
                </li>
              ))}
            </ul>
          </div>
          <Daftar judul="Kondisi valve" baris={data.kondisiValve} total={jumlahValve} />
          <Daftar judul="Kondisi reservoir" baris={data.kondisiReservoir} total={jumlahReservoir} />
        </section>

        <section>
          <h3 className="text-[13px] font-semibold">Kelengkapan data pipa</h3>
          <p className={cn('mt-1 text-[12px]', MUTED)}>Ruas yang kolomnya kosong di berkas. Selama kosong, umur dan kondisi pipa tidak bisa diringkas.</p>
          <ul className="mt-1.5 grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
            {([['SPAM', data.kosong.spam], ['Bahan pipa', data.kosong.bahan], ['Kondisi', data.kosong.kondisi], ['Tahun pasang', data.kosong.tahun]] as const).map(([label, n]) => (
              <li key={label} className="flex items-baseline justify-between gap-3">
                <span>{label}</span>
                <span className="tabular-nums">{bulat(n)} kosong <span className={MUTED}>({persen(n)}%)</span></span>
              </li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}
