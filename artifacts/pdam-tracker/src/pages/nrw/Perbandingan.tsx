import { Check } from 'lucide-react';
import { angka, area, bandingkan, bulanTeks, m3, pct, type Isian, type Laporan } from './model';

const nilai = (n: number | null) => (n === null ? '—' : m3(n));

interface Props {
  list: Laporan[];
  pilihan: Isian;
  dma: boolean;
  pilih: (d: Isian) => void;
}

export function Perbandingan({ list, pilihan, dma, pilih }: Props) {
  const rows = bandingkan(list, pilihan);
  const tertinggi = rows[0];
  const terbesar = rows.reduce((a, b) => (a.h.nrw >= b.h.nrw ? a : b));
  const lengkap = rows.filter(({ h }) => h.fisik !== null).length;

  return (
    <>
      <section className="metrics">
        <div className="panel">
          <h3>Rasio NRW tertinggi</h3>
          <strong>{pct(tertinggi.h.rasio)}</strong>
          <small>{tertinggi.data.wilayah}</small>
        </div>
        <div className="panel">
          <h3>Volume NRW terbesar</h3>
          <strong>
            {m3(terbesar.h.nrw)} <i>m³</i>
          </strong>
          <small>{terbesar.data.wilayah}</small>
        </div>
        <div className="panel">
          <h3>Rasio meningkat</h3>
          <strong>
            {rows.filter(({ delta }) => delta !== null && delta > 0).length} <i>wilayah</i>
          </strong>
          <small>{rows.filter(({ delta }) => delta != null).length} punya data bulan lalu</small>
        </div>
        <div className="panel">
          <h3>Rincian kehilangan lengkap</h3>
          <strong>
            {lengkap} <i>dari {rows.length}</i>
          </strong>
          <small>Laporan {bulanTeks(pilihan.bulan)}</small>
        </div>
      </section>
      <section className="panel riwayat">
        <div className="bar">
          <h2>
            {dma ? 'Zona bermeter' : 'Kehilangan air'} · {bulanTeks(pilihan.bulan)}
          </h2>
          <span className="muted">Volume dalam m³ · Perubahan dalam poin persentase</span>
        </div>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>{pilihan.jenis}</th>
                <th>Rasio NRW</th>
                <th>Δ bulan lalu</th>
                <th>NRW</th>
                {dma ? (
                  <>
                    <th>Masuk bersih</th>
                    <th>Tertagih</th>
                  </>
                ) : (
                  <>
                    <th>Kehilangan</th>
                    <th>Nonfisik</th>
                    <th>Fisik</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ data, h, delta }) => {
                const aktif = area(data) === area(pilihan);
                return (
                  <tr key={area(data)} className={aktif ? 'selected' : ''}>
                    <td>
                      <button className="bare" onClick={() => pilih(data)}>
                        {data.wilayah}
                        {aktif && <Check size={14} />}
                      </button>
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-3">
                        <div className="hidden md:block w-24 bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                          <div className="h-1.5 bg-[var(--accent)]" style={{ width: h.rasio + '%' }} />
                        </div>
                        <b className="min-w-14">{pct(h.rasio)}</b>
                      </div>
                    </td>
                    <td className={!delta ? 'muted' : delta > 0 ? 'up' : 'down'}>
                      {delta === null ? '—' : (delta > 0 ? '+' : '') + angka(delta, 2)}
                    </td>
                    <td>{m3(h.nrw)}</td>
                    {dma ? (
                      <>
                        <td>{m3(h.input)}</td>
                        <td>{m3(h.tagih)}</td>
                      </>
                    ) : (
                      <>
                        <td>{nilai(h.hilang)}</td>
                        <td>{nilai(h.semu)}</td>
                        <td>{nilai(h.fisik)}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted px-5 py-3 border-t">
          {dma
            ? 'Hanya zona dengan laporan DMA pada bulan ini yang ditampilkan.'
            : 'Kehilangan air dihitung setelah konsumsi resmi tak tertagih dikurangi dari NRW. Nilai fisik dan nonfisik merupakan estimasi.'}{' '}
          Tanda — berarti data belum cukup.
        </p>
      </section>
    </>
  );
}
