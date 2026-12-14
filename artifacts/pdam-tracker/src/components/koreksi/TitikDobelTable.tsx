import { ExternalLink } from 'lucide-react';
import { catatanDobel, catatanLuar, LABEL_KATEGORI_DOBEL, type KelompokDobel } from '@/lib/titikDobel';
import type { Pelanggan } from '@/types/pdam';
import { cn } from '@/lib/utils';

const BATAS_KELOMPOK = 100;
const BATAS_ANGGOTA = 10;

const GAYA_KATEGORI: Record<KelompokDobel['kategori'], string> = {
  massal: 'border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-950/30 text-red-700 dark:text-red-300',
  beda_dekade: 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300',
};

export function TitikDobelTable({ kelompok }: { kelompok: KelompokDobel<Pelanggan>[] }) {
  if (kelompok.length === 0) {
    return (
      <div className="py-16 text-center space-y-1.5 text-[#71717a]">
        <p className="text-[14px] font-medium text-[#18181b] dark:text-zinc-100">Tidak ada titik dobel</p>
        <p className="text-[12.5px] max-w-md mx-auto">
          Tidak ada pelanggan pada filter ini yang koordinatnya dipakai bersama pelanggan dari dekade lain.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-[#e5e7eb] dark:divide-zinc-800">
      {kelompok.slice(0, BATAS_KELOMPOK).map((k, idx) => (
        <section key={k.id} className="px-5 py-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-[12px] text-[#71717a] tabular-nums">#{idx + 1}</span>
            <span className="text-[13.5px] font-semibold text-[#18181b] dark:text-zinc-100 tabular-nums">
              {k.anggota.length + k.luar} pelanggan
            </span>
            <span className={cn('inline-flex items-center rounded-full border border-dashed px-2.5 py-0.5 text-[11px] font-medium', GAYA_KATEGORI[k.kategori])}>
              {LABEL_KATEGORI_DOBEL[k.kategori]}
            </span>
            <span className="text-[12px] text-[#71717a] tabular-nums">
              {k.latitude.toFixed(6)}, {k.longitude.toFixed(6)}
            </span>
            <a
              href={`https://www.google.com/maps?q=${k.latitude},${k.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#f4f4f5] dark:hover:bg-zinc-800 text-[12px] text-[#18181b] dark:text-zinc-100 transition-colors"
            >
              <span>Maps</span>
              <ExternalLink className="w-3 h-3 text-[#71717a]" />
            </a>
          </div>
          <p className="mt-1 text-[12px] text-[#52525b] dark:text-zinc-400">{catatanDobel(k)}</p>

          <div className="mt-3 overflow-x-auto rounded-lg border border-[#e5e7eb] dark:border-zinc-800">
            <table className="w-full text-left text-[12.5px] border-collapse">
              <thead>
                <tr className="bg-[#fafafa] dark:bg-zinc-900/50 text-[11.5px] text-[#71717a] dark:text-zinc-400">
                  <th className="py-2 px-3 font-medium w-[110px]">Kode pelanggan</th>
                  <th className="py-2 px-3 font-medium">Nama</th>
                  <th className="py-2 px-3 font-medium">Alamat</th>
                  <th className="py-2 px-3 font-medium">Dekade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb] dark:divide-zinc-800">
                {k.anggota.slice(0, BATAS_ANGGOTA).map((p) => (
                  <tr key={p.kode_pelanggan}>
                    <td className="py-2 px-3 font-medium tabular-nums text-[#18181b] dark:text-zinc-100">{p.kode_pelanggan}</td>
                    <td className="py-2 px-3 text-[#18181b] dark:text-zinc-100">{p.nama_pelanggan || '-'}</td>
                    <td className="py-2 px-3 text-[#52525b] dark:text-zinc-400">{p.alamat || '-'}</td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="text-[#71717a] tabular-nums">{p.kode_wilayah}</span>{' '}
                      <span className="text-[#18181b] dark:text-zinc-200">{p.nama_wilayah}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {k.anggota.length > BATAS_ANGGOTA && (
              <div className="px-3 py-2 text-[12px] text-[#71717a] border-t border-[#e5e7eb] dark:border-zinc-800">
                dan {(k.anggota.length - BATAS_ANGGOTA).toLocaleString('id-ID')} pelanggan lain. Daftar lengkap ada di ekspor Excel dan PDF.
              </div>
            )}
            {k.luar > 0 && (
              <div className="px-3 py-2 text-[12px] italic text-[#71717a] border-t border-[#e5e7eb] dark:border-zinc-800">
                {catatanLuar(k)}
              </div>
            )}
          </div>
        </section>
      ))}
      {kelompok.length > BATAS_KELOMPOK && (
        <div className="py-3 px-5 text-center text-[12.5px] text-[#71717a]">
          Menampilkan {BATAS_KELOMPOK} kelompok terbesar dari {kelompok.length.toLocaleString('id-ID')} kelompok. Gunakan ekspor untuk daftar lengkap.
        </div>
      )}
    </div>
  );
}
