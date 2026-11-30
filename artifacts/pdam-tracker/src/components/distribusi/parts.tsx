import React from 'react';
import { cn } from '@/lib/utils';
import { AlertTriangle, Check, Minus, X } from 'lucide-react';
import { RingkasBak, Tingkat, TINGKAT_WARNA, angka } from '@/lib/distribusi';

export const PAGE = 'p-4 sm:p-6 space-y-5 max-w-[1440px] mx-auto text-[#18181b] dark:text-zinc-100';
export const PANEL = 'rounded-xl border border-[#e5e7eb] dark:border-zinc-800 bg-white dark:bg-zinc-900';
export const MUTED = 'text-[#71717a] dark:text-zinc-400';
export const TH = 'px-4 py-2.5 text-left text-[12px] font-normal text-[#71717a] dark:text-zinc-400 whitespace-nowrap';
export const TD = 'px-4 py-2.5 text-[13px] align-top';
/** Kolom isian di HP: tinggi 44px dan huruf 16px supaya mudah ditekan dan iOS tidak memperbesar halaman. */
export const FIELD = 'h-11 text-[16px] md:h-8.5 md:text-[13px]';
export const ROW = 'border-t border-[#f0f0f1] dark:border-zinc-800';

export function PageHeader({
  title,
  demo,
  children,
}: {
  title: string;
  demo?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={PANEL}>
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h1>
          {demo && <DemoBadge />}
        </div>
        {children && <div className="flex items-center gap-2 flex-wrap">{children}</div>}
      </div>
    </div>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      title="Angka contoh, belum data lapangan. Ganti lewat Master & database."
      className={cn(
        'rounded-full border border-dashed border-[#d4d4d8] dark:border-zinc-700 px-2 py-0.5 text-[11px] font-medium text-[#52525b] dark:text-zinc-300',
        className,
      )}
    >
      DEMO
    </span>
  );
}

export function StatusDot({ tingkat, label }: { tingkat: Tingkat; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
      <span className="h-2 w-2 rounded-full" style={{ background: TINGKAT_WARNA[tingkat] }} />
      {label}
    </span>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
}) {
  return (
    <div className="px-5 py-4">
      <div className={cn('text-[12.5px]', MUTED)}>{label}</div>
      <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums leading-tight">
        {value}
        {unit && <span className={cn('ml-1 text-[12.5px] font-normal tracking-normal', MUTED)}>{unit}</span>}
      </div>
      {hint && <div className={cn('mt-0.5 text-[12px] tabular-nums', MUTED)}>{hint}</div>}
    </div>
  );
}

export function LoadState({ loading, error }: { loading: boolean; error: string | null }) {
  if (error) {
    return (
      <div className={cn(PANEL, 'px-5 py-10 text-center text-[13px]')}>
        <p className="font-medium">Data distribusi tidak dapat dimuat.</p>
        <p className={cn('mt-1', MUTED)}>{error}</p>
      </div>
    );
  }
  if (loading) return <div className={cn(PANEL, 'px-5 py-10 text-center text-[13px]', MUTED)}>Memuat data distribusi…</div>;
  return null;
}

const IKON_TINGKAT = { normal: Check, waspada: AlertTriangle, terganggu: X } as const;

/**
 * Pemilih lokasi: satu tombol per bak, dikelompokkan per SPAM, dengan tanda kondisi terburuk di lokasi itu.
 * Dengan satu bak hanya tampil sebagai keterangan lokasi.
 */
export function PilihBak({ daftar, terpilih, onPilih }: { daftar: RingkasBak[]; terpilih: number | undefined; onPilih: (id: number) => void }) {
  const grup = new Map<string, RingkasBak[]>();
  for (const r of daftar) {
    const k = r.bak.spam || '';
    grup.set(k, [...(grup.get(k) || []), r]);
  }
  if (daftar.length <= 1) {
    const spam = daftar[0]?.bak.spam;
    if (!spam) return null;
    return (
      <p className={cn('px-1 text-[12.5px]', MUTED)}>
        Lokasi: <span className="font-medium text-[#18181b] dark:text-zinc-100">{spam}</span> · {daftar[0].bak.nama}
      </p>
    );
  }
  const bermasalah = daftar.filter((r) => r.tingkat && r.tingkat !== 'normal').length;
  return (
    <section className={cn(PANEL, 'px-5 py-4')} aria-label="Pilih lokasi">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[14px] font-semibold">Lokasi</h2>
        <p className={cn('text-[12.5px]', MUTED)}>
          {daftar.length} bak di {grup.size} SPAM · {bermasalah === 0 ? 'tidak ada yang bermasalah' : bermasalah + ' perlu diperiksa'}
        </p>
      </div>
      <div className="mt-3 space-y-3">
        {[...grup.entries()].map(([spam, isi]) => (
          <div key={spam}>
            <div className={cn('mb-1.5 text-[12px]', MUTED)}>{spam || 'SPAM belum diisi'}</div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
              {isi.map((r) => {
                const aktif = r.bak.id === terpilih;
                const Ikon = r.tingkat ? IKON_TINGKAT[r.tingkat] : Minus;
                return (
                  <button
                    key={r.bak.id}
                    type="button"
                    aria-pressed={aktif}
                    onClick={() => onPilih(r.bak.id)}
                    className={cn(
                      'flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                      aktif
                        ? 'border-[#18181b] bg-[#fafafa] dark:border-zinc-200 dark:bg-zinc-800'
                        : 'border-[#e5e7eb] hover:bg-[#fafafa] dark:border-zinc-800 dark:hover:bg-zinc-800/60',
                    )}
                  >
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                      style={{ background: r.tingkat ? TINGKAT_WARNA[r.tingkat] : '#a1a1aa' }}
                    >
                      <Ikon className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[13px] font-medium leading-tight">
                        {r.bak.nama}
                        {r.bak.isDemo && <DemoBadge className="px-1.5 py-0 text-[10px]" />}
                      </span>
                      <span className={cn('block text-[12px] tabular-nums leading-tight', MUTED)}>
                        {r.persen === null ? 'Belum dicatat' : angka(r.persen, 0) + '%'}
                        {r.masalah ? ' · ' + r.masalah : r.tingkat === 'normal' ? ' · normal' : ''}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
