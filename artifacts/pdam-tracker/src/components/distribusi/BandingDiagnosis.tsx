import { angka, bertanda, TINGKAT_LABEL, TINGKAT_WARNA } from '@/lib/distribusi';
import type { Dampak } from '@/lib/dampakDistribusi';

export function BandingDiagnosis({ awal, akhir }: { awal: Dampak; akhir: Dampak }) {
  if (!awal.lengkap || !akhir.lengkap)
    return <p role="alert">Data pelanggan belum lengkap. Muat ulang sebelum membandingkan.</p>;
  return (
    <table className="w-full text-right text-xs tabular-nums" aria-label="Perbandingan pelanggan unik">
      <thead className="text-muted-foreground">
        <tr className="[&>th]:pb-2 [&>th]:font-medium">
          <th className="text-left">Pelanggan</th>
          <th>Tersimpan</th>
          <th>Simulasi</th>
          <th>Selisih</th>
        </tr>
      </thead>
      <tbody>
        {(['terganggu', 'waspada', 'normal'] as const).map((t) => {
          const d = akhir.jumlah[t] - awal.jumlah[t];
          return (
            <tr key={t} className="border-t [&>td]:py-2.5">
              <th scope="row" className="text-left font-medium">
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: TINGKAT_WARNA[t] }} />
                {TINGKAT_LABEL[t]}
              </th>
              <td>{angka(awal.jumlah[t], 0)}</td>
              <td className="font-semibold">{angka(akhir.jumlah[t], 0)}</td>
              <td
                className={
                  !d
                    ? 'text-muted-foreground'
                    : d > 0 === (t === 'normal')
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                }
              >
                {d ? bertanda(d, 0) : '0'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
