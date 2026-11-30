import React from 'react';
import { AlertTriangle, Check, Minus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Diagnosis, HasilValve, TINGKAT_LABEL, TINGKAT_WARNA, Tingkat, angka } from '@/lib/distribusi';
import { MUTED, PANEL } from './parts';
import { MiniBak, MiniSumber } from './MiniVisual';
import './source.css';

const ABU = '#a1a1aa';
const URUTAN: Tingkat[] = ['normal', 'waspada', 'terganggu'];
const terburuk = (a: Tingkat, b: Tingkat): Tingkat => (URUTAN.indexOf(a) >= URUTAN.indexOf(b) ? a : b);

/** Garis air antar-tingkat: mendatar di desktop, tegak di HP bila `tegak`. Putus-putus diam kalau alirannya terhenti. */
function Garis({ warna, diam, tegak }: { warna: string; diam?: boolean; tegak?: boolean }) {
  const garis = (x2: number, y2: number) => (
    <line x1="0" y1="0" x2={x2} y2={y2} stroke={warna} strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" className={diam ? undefined : 'alur-garis'} strokeDasharray={diam ? '1 6' : undefined} />
  );
  return (
    <span className={cn('flex shrink-0 items-center justify-center', tegak ? 'h-6 lg:h-auto lg:w-10' : 'w-6 sm:w-10')} aria-hidden>
      {tegak && (
        <svg viewBox="0 0 2 24" className="h-6 w-0.5 overflow-visible lg:hidden">{garis(0, 24)}</svg>
      )}
      <svg viewBox="0 0 40 2" preserveAspectRatio="none" className={cn('h-0.5 w-full overflow-visible', tegak && 'hidden lg:block')}>{garis(40, 0)}</svg>
    </span>
  );
}

const IKON = { normal: Check, waspada: AlertTriangle, terganggu: X } as const;
const LAMA_MS = 12 * 3600000;
const lama = (iso: string | null | undefined) => Boolean(iso) && Date.now() - new Date(iso as string).getTime() > LAMA_MS;

function Simpul({ judul, nama, nilai, tingkat, label, alasan, sebab, usang, gambar }: { sebab?: string; judul: string; nama: string; nilai: string; tingkat: Tingkat | null; label: string; alasan?: string; usang?: boolean; gambar?: React.ReactNode }) {
  const warna = tingkat ? TINGKAT_WARNA[tingkat] : ABU;
  const Ikon = tingkat ? IKON[tingkat] : Minus;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900" title={alasan}>
      {gambar}
      <div className="min-w-0 flex-1">
        <div className={cn('text-[11.5px] leading-none', MUTED)}>{judul}</div>
        <div className="mt-1.5 truncate text-[13.5px] font-medium leading-tight">{nama}</div>
        <div className={cn('mt-1 truncate text-[12.5px] tabular-nums leading-tight', MUTED)}>{nilai}</div>
        {sebab && <div className="mt-1 truncate text-[11.5px] leading-tight" style={{ color: warna }}>{sebab}</div>}
        {usang && <div className="mt-1 text-[11.5px] leading-tight text-[#b45309] dark:text-amber-400">Data lama, lebih dari 12 jam</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5 self-start">
        <span className="flex h-5 w-5 items-center justify-center rounded-full" style={{ background: warna + '1f', color: warna }} aria-hidden>
          <Ikon className="h-3 w-3" strokeWidth={3} />
        </span>
        <span className="text-[11.5px] font-medium leading-none" style={{ color: warna }}>{label || 'Belum ada'}</span>
      </div>
    </div>
  );
}

/** Bagian hulu yang membuat zona tidak normal, supaya jelas saat valvenya sendiri normal. */
function sebabZona(hasil: Diagnosis, v: HasilValve): string | undefined {
  if (v.tingkat === 'normal') return undefined;
  const bagian = [
    hasil.pasokan && hasil.pasokan.tingkat !== 'normal' ? 'sumber' : '',
    hasil.bakStatus && hasil.bakStatus.tingkat !== 'normal' ? 'bak' : '',
    v.tingkatValve !== 'normal' ? 'valve' : '',
  ].filter(Boolean);
  if (bagian.length === 0) return undefined;
  return 'Karena ' + (bagian.length > 1 ? bagian.slice(0, -1).join(', ') + ' dan ' + bagian[bagian.length - 1] : bagian[0]);
}

function Kolom({ judul, className, children }: { judul: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className={cn('mb-2 hidden text-[11.5px] font-medium uppercase tracking-[0.06em] lg:block', MUTED)}>{judul}</div>
      {children}
    </div>
  );
}

interface Props {
  bakNama: string;
  /** Persen isi bak untuk gambar kecil. */
  bakPersen: number | null;
  tinggi: number | null;
  /** Waktu pembacaan bak tersimpan terakhir, untuk menandai data lama. */
  bakWaktu?: string | null;
  hasil: Diagnosis;
  pelangganValve: (kode: string[]) => number;
}

/** Skema sumber → bak → valve → zona. Masalah di hulu mewarnai semua garis di hilirnya. */
export function AlurSkema({ bakNama, bakPersen, tinggi, bakWaktu, hasil, pelangganValve }: Props) {
  const sumber = hasil.pasokan?.sumber ?? [];
  const tBak = hasil.bakStatus?.tingkat ?? null;
  const hulu = terburuk(hasil.pasokan?.tingkat ?? 'normal', tBak ?? 'normal');
  const warnaHulu = tBak ? TINGKAT_WARNA[hulu] : ABU;
  const bakKosong = tBak === 'terganggu';
  const masalah = hasil.valves.filter((v) => v.tingkat !== 'normal');
  const sumberBermasalah = sumber.filter((s) => s.status && s.status.tingkat !== 'normal');
  const valveBermasalah = hasil.valves.filter((v) => v.bukaanPct !== null && v.tingkatValve !== 'normal');
  const sumberTercatat = sumber.length > 0 && sumber.every((s) => s.status);
  const bagian: string[] = [];
  if (sumberBermasalah.length > 0) bagian.push('Periksa ' + sumberBermasalah.map((s) => s.sumber.nama).join(', ') + '.');
  if (tBak && tBak !== 'normal') bagian.push('Tinggi air ' + bakNama + ' ' + hasil.bakStatus!.label.toLowerCase() + '.');
  if (valveBermasalah.length > 0) bagian.push('Periksa ' + valveBermasalah.map((v) => v.valve.nama).join(', ') + '.');
  const huluNormal = sumberBermasalah.length === 0 && tBak === 'normal';
  const awal = huluNormal ? (sumberTercatat ? 'Sumber dan bak normal.' : 'Bak normal, debit sumber belum dicatat.') : '';
  const kesimpulan =
    tBak === null
      ? 'Tinggi air bak belum diisi.'
      : bagian.length === 0
        ? awal + ' Tidak ada gangguan sampai zona.'
        : (awal ? awal + ' ' : '') + bagian.join(' ');
  const n = hasil.valves.length;

  return (
    <section className={cn(PANEL, 'p-5')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[14px] font-semibold">{kesimpulan}</h2>
        <p className={cn('text-[12.5px]', MUTED)}>
          {masalah.length === 0 ? 'Semua jalur normal' : masalah.length + ' dari ' + n + ' zona valve terdampak'}
        </p>
      </div>

      <div className="mt-5 flex flex-col lg:flex-row lg:items-stretch">
        <Kolom judul="Sumber" className="lg:w-[264px] lg:shrink-0">
          <div className="flex h-full flex-col justify-center gap-2 lg:h-[calc(100%-26px)]">
            {sumber.map((s) => (
              <Simpul
                key={s.sumber.id}
                judul="Sumber"
                nama={s.sumber.nama}
                nilai={s.input ? angka(s.input.debit, 1) + ' L/detik' : 'Belum dicatat'}
                tingkat={s.status?.tingkat ?? null}
                label={s.status?.label ?? ''}
                usang={lama(s.input?.waktu)}
                gambar={<MiniSumber rasio={s.input ? s.input.debit / s.sumber.kapasitas : null} />}
              />
            ))}
            {sumber.length === 0 && <Simpul judul="Sumber" nama="Belum diatur" nilai="Atur di Master" tingkat={null} label="" />}
          </div>
        </Kolom>

        <div className="flex lg:pt-[26px]">
          <Garis tegak warna={sumber.length ? TINGKAT_WARNA[hasil.pasokan!.tingkat] : ABU} diam={sumber.length > 0 && sumber.every((s) => s.status?.label === 'Mati')} />
        </div>

        <Kolom judul="Bak" className="lg:w-[264px] lg:shrink-0">
          <div className="flex h-full flex-col justify-center lg:h-[calc(100%-26px)]">
            <Simpul
              judul="Bak"
              nama={bakNama}
              nilai={tinggi !== null && Number.isFinite(tinggi) ? angka(tinggi) + ' m' + (bakPersen !== null ? ' · ' + angka(bakPersen, 0) + '%' : '') : 'Belum dibaca'}
              tingkat={tBak}
              label={hasil.bakStatus?.label ?? ''}
              usang={tBak !== null && lama(bakWaktu)}
              gambar={<MiniBak persen={bakPersen} />}
            />
          </div>
        </Kolom>

        <div className="flex lg:pt-[26px]">
          <Garis tegak warna={warnaHulu} diam={bakKosong} />
        </div>

        <div className="min-w-0 flex-1">
          <div className={cn('mb-2 hidden text-[11.5px] font-medium uppercase tracking-[0.06em] lg:grid lg:grid-cols-2 lg:gap-10 lg:pl-8', MUTED)}>
            <span>Valve</span>
            <span>Zona</span>
          </div>
          <div className="space-y-2 lg:space-y-0">
            {hasil.valves.map((v, i) => {
              const tutup = v.putaran !== null && v.putaran <= 0;
              return (
                <div key={v.valve.id} className="relative flex items-center lg:py-1 lg:pl-8">
                  {/* Batang pembagi dari bak ke tiap valve. */}
                  {n > 1 && (
                    <span className="absolute left-0 hidden w-[1.5px] lg:block" style={{ background: warnaHulu, top: i === 0 ? '50%' : 0, bottom: i === n - 1 ? '50%' : 0 }} aria-hidden />
                  )}
                  <span className="absolute left-0 top-1/2 hidden h-[1.5px] w-8 -translate-y-1/2 lg:block" style={{ background: warnaHulu }} aria-hidden />
                  <Simpul
                    judul="Valve"
                    nama={v.valve.nama}
                    nilai={v.bukaanPct === null || Number.isNaN(v.bukaanPct) ? 'Belum diisi' : 'Bukaan ' + angka(Math.max(0, v.bukaanPct), 0) + '%'}
                    tingkat={v.bukaanPct === null ? null : v.tingkatValve}
                    label={v.bukaanPct === null ? '' : TINGKAT_LABEL[v.tingkatValve]}
                  />
                  <Garis warna={TINGKAT_WARNA[v.tingkat]} diam={bakKosong || tutup} />
                  <Simpul
                    judul="Zona"
                    nama={v.zona.length + ' wilayah'}
                    nilai={angka(pelangganValve(v.zona), 0) + ' pelanggan'}
                    tingkat={v.tingkat}
                    label={TINGKAT_LABEL[v.tingkat]}
                    alasan={v.alasan}
                    sebab={sebabZona(hasil, v)}
                  />
                </div>
              );
            })}
            {n === 0 && <p className={cn('text-[13px] lg:pl-8', MUTED)}>Belum ada valve untuk bak ini.</p>}
          </div>
        </div>
      </div>

      {masalah.length > 0 && (
        <div className="mt-5 border-t border-[#f0f0f1] pt-4 dark:border-zinc-800">
          <h3 className={cn('text-[12px]', MUTED)}>Penyebab</h3>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            {masalah.map((v) => (
              <li key={v.valve.id} className="flex gap-2.5">
                <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: TINGKAT_WARNA[v.tingkat] }} />
                <span><b className="font-medium">Zona {v.valve.nama}</b><span className={MUTED}> · </span>{v.alasan}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
