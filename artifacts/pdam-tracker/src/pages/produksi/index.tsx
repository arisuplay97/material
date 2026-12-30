import { useState } from 'react';
import { Link } from 'wouter';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { TrenProduksi } from '@/components/distribusi/TrenSpam';
import { DemoBadge, LoadState, PANEL, PAGE, ROW, Stat, StatusDot, TD, TH } from '@/components/distribusi/parts';
import { angka, JENIS_SUMBER_LABEL, useProduksi, waktuTeks } from '@/lib/distribusi';
import { cn } from '@/lib/utils';
import { ringkasan } from './ringkasan';

function cakupan(jam: number, total: number) {
  const pct = (100 * jam) / total;
  if (pct >= 99.95 && pct < 100 - 1e-8) return '>99,9%';
  if (pct > 0 && pct < 0.05) return '<0,1%';
  return angka(pct, 1) + '%';
}

export default function DashboardProduksi() {
  const [hari, setHari] = useState(30);
  const { data, error, loading, muat } = useProduksi(Math.max(31, hari + 1));
  const r = data && !loading && !error ? ringkasan(data, hari, Date.now()) : null;
  return (
    <div className={cn(PAGE, 'sm:p-7 lg:px-9 tabular-nums')}>
      <header className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[25px] font-semibold tracking-tight">Dashboard Produksi</h1>
            {r?.rows.some((row) => row.demo) && <DemoBadge />}
          </div>
          <p className="text-muted-foreground text-xs">
            Semua sumber aktif{' '}
            {r &&
              ' · ' + waktuTeks(new Date(r.awal).toISOString()) + ' – ' + waktuTeks(new Date(r.akhir).toISOString())}
          </p>
        </div>
        <div className="flex gap-2 items-center">
          <div className="flex gap-1 rounded-lg border p-1 text-xs">
            {[7, 30, 90, 365].map((n) => (
              <button
                key={n}
                className="px-2.5 py-1.5 rounded-md aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:bg-muted"
                aria-pressed={n === hari}
                onClick={() => setHari(n)}
              >
                {n === 365 ? '1 tahun' : n + ' hari'}
              </button>
            ))}
          </div>
          <button
            aria-label="Muat ulang"
            disabled={loading}
            className="p-2.5 rounded-lg border hover:bg-muted"
            onClick={() => muat(true)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </header>
      <LoadState loading={loading} error={error} />
      {r &&
        (!r.rows.length ? (
          <p className={cn(PANEL, 'p-6 text-sm')}>Belum ada sumber aktif di Master &amp; database.</p>
        ) : (
          <>
            <section
              className={cn(
                PANEL,
                'ikhtisar grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden bg-border [&>div]:bg-card [&>div]:min-w-0 [&>div]:max-sm:px-3 [&>div]:break-words',
              )}
            >
              <Stat
                label="Estimasi produksi"
                value={<span className="text-primary">{r.jam ? angka(r.volume, 2) : '—'}</span>}
                unit="m³"
                hint={hari + ' hari terakhir'}
              />
              <Stat
                label="Total debit terakhir"
                value={r.terukur ? angka(r.debit) : '—'}
                unit="L/detik"
                hint={r.terukur + ' dari ' + r.rows.length + ' sumber terukur'}
              />
              <Stat
                label="Cakupan estimasi"
                value={cakupan(r.jam, hari * 24 * r.rows.length)}
                hint="Durasi dengan data debit"
              />
              <Stat label="Perlu diperiksa" value={r.periksa} unit="sumber" hint="Mati, turun, atau perlu diukur" />
            </section>
            <section className={cn(PANEL, 'overflow-hidden pb-4')}>
              <TrenProduksi produksi={r.rows} awal={r.awal} akhir={r.akhir} />
              <p className="mt-3 px-5 text-xs text-muted-foreground">
                Debit terakhir dianggap tetap hingga ada pengukuran baru. Waktu sebelum pengukuran pertama tidak
                dihitung.
              </p>
            </section>
            <section className={cn(PANEL, 'overflow-hidden')}>
              <h2 className="px-5 py-4 text-[15px] font-semibold">Kondisi sumber air</h2>
              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap">
                  <thead className="bg-muted/50">
                    <tr className={ROW}>
                      <th className={TH}>Sumber</th>
                      <th className={TH}>Kondisi</th>
                      <th className={TH}>Terakhir diukur</th>
                      {['Debit (L/detik)', 'Kapasitas (L/detik)', 'Produksi (m³)', 'Cakupan'].map((t) => (
                        <th key={t} className={cn(TH, 'text-right')}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows.map(({ s, p, last, status, telat, demo }) => (
                      <tr key={s.id} className={cn(ROW, 'hover:bg-muted/40 [&>td]:align-middle')}>
                        <td className={TD}>
                          <Link
                            href={'/produksi/sumber?id=' + s.id}
                            className="flex gap-1 items-center font-medium text-primary hover:underline"
                          >
                            {s.nama}
                            <ArrowUpRight size={14} />
                            {demo && <DemoBadge />}
                          </Link>
                          <span className="text-xs text-muted-foreground">{JENIS_SUMBER_LABEL[s.jenis]}</span>
                        </td>
                        <td className={TD}>{status ? <StatusDot {...status} /> : 'Belum diukur'}</td>
                        <td className={TD}>
                          {last ? waktuTeks(last.waktu) : '—'}
                          {telat && <div className="text-xs text-amber-700 dark:text-amber-400">Ukur ulang</div>}
                        </td>
                        <td className={cn(TD, 'text-right')}>{last ? angka(last.debit) : '—'}</td>
                        <td className={cn(TD, 'text-right')}>{angka(s.kapasitas)}</td>
                        <td className={cn(TD, 'text-right font-medium')}>{p.jam ? angka(p.total, 2) : '—'}</td>
                        <td className={cn(TD, 'text-right')}>{cakupan(p.jam, hari * 24)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ))}
    </div>
  );
}
