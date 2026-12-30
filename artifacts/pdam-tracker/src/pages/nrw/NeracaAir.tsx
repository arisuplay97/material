import { hitung, m3, pct, persen, type Laporan } from './model';

export function NeracaAir({ row }: { row: Laporan }) {
  const h = hitung(row.data);
  const lines: [string, number | null][] = [
    ['Total masuk', h.masuk],
    ['Transfer internal keluar', h.transfer],
    ['Masuk bersih', h.input],
    ['Tertagih bermeter', h.meter],
    ['Tertagih tanpa meter', h.nonmeter],
    ['Total tertagih', h.tagih],
    ['Air tak berekening', h.nrw],
    ['Konsumsi resmi tak tertagih', h.resmi],
    ['Kehilangan air', h.hilang],
    ['Estimasi kehilangan nonfisik', h.semu],
    ['Estimasi kehilangan fisik', h.fisik],
  ];
  return (
    <div className="@container tabular-nums">
      <div className="grid gap-6 @3xl:grid-cols-[1.1fr_1fr] @3xl:gap-12">
        <dl>
          {lines.map(([k, v], i) => (
            <div
              key={k}
              className={
                'flex justify-between gap-3 py-1.5 ' +
                ([2, 5, 6, 8, 10].includes(i) ? 'border-t font-semibold' : 'muted')
              }
            >
              <dt>{k}</dt>
              <dd>{v === null ? 'Belum tersedia' : m3(v) + ' m³'}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-4">
          <div>
            <h3>Komposisi pasokan bersih</h3>
            <div className="mt-3 flex h-4 rounded overflow-hidden bg-[var(--ink)]">
              <div className="bg-[var(--accent)]" style={{ width: (100 * h.tagih) / h.input + '%' }} />
            </div>
            <div className="flex justify-between py-2">
              <span>
                <i className="inline-block size-2 rounded-sm bg-[var(--accent)] mr-2" />
                Tertagih <b>{pct(persen(h.tagih, h.input))}</b>
              </span>
              <span>
                <i className="inline-block size-2 rounded-sm bg-[var(--ink)] mr-2" />
                NRW <b>{pct(h.rasio)}</b>
              </span>
            </div>
          </div>
          <div className="calc">
            <span>
              ({m3(h.input)} − {m3(h.tagih)}) ÷ {m3(h.input)} × 100
            </span>
            <strong>{pct(h.rasio)}</strong>
          </div>
          <p className="muted">
            Volume tertagih termasuk rekening yang belum dibayar. NRW mencakup konsumsi resmi tak tertagih dan
            kehilangan air. Estimasi fisik adalah sisa setelah konsumsi resmi tak tertagih dan kehilangan nonfisik
            dikurangi dari NRW.
          </p>
          <p className="border-t pt-3 break-words">
            {row.data.acuan}
            <br />
            <small>
              Versi {row.versi} · {row.petugas} ·{' '}
              {new Date(row.waktu).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA
            </small>
          </p>
        </div>
      </div>
    </div>
  );
}
