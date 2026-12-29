import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { MUTED } from '@/components/distribusi/parts';
import { Bak, DistribusiState, Produksi, Sumber, angka, meterKeCmTeks, awalTampil, waktuTeks } from '@/lib/distribusi';
import './tren.css';

const BIRU = '#1368f6';
const JINGGA = '#ea580c';
const MERAH = '#DC2626';
const UNGU = '#7c3aed';
const JAM = 3600000;
const HARI = 86400000;
const SELECT =
  'h-8 rounded-md border border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 text-[12.5px] outline-none focus:border-[#1368f6]';
const TEKS_SUMBU = 'fill-[#71717a] dark:fill-zinc-400 text-[11px] tabular-nums';
const GARIS_BANTU = 'stroke-[#f0f0f1] dark:stroke-zinc-800';
const KARTU =
  'pointer-events-none absolute z-10 w-[218px] rounded-lg border border-[#e5e7eb] dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 px-3 py-2.5 text-[12px] shadow-lg shadow-black/5 backdrop-blur-sm';

function useLebar(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [lebar, setLebar] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setLebar(el.clientWidth);
    const ro = new ResizeObserver(() => setLebar(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, lebar];
}

/** Batas atas sumbu yang bulat, dengan empat ruas. */
function batasBulat(maks: number): number {
  if (!(maks > 0)) return 1;
  const kasar = maks / 4;
  const pangkat = Math.pow(10, Math.floor(Math.log10(kasar)));
  const langkah = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * pangkat).find((k) => k >= kasar) ?? 10 * pangkat;
  return langkah * 4;
}

function ringkas(n: number): string {
  if (n >= 1000000) return angka(n / 1000000, 1) + ' jt';
  if (n >= 10000) return angka(n / 1000, 0) + ' rb';
  return angka(n, n < 10 && n % 1 !== 0 ? 1 : 0);
}

const tglPendek = (t: number, denganTahun = false) =>
  new Date(t).toLocaleDateString('id-ID', denganTahun ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });

const jamPendek = (t: number) =>
  new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const kunciHari = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

function Legenda({ warna, bentuk, children }: { warna: string; bentuk: 'garis' | 'putus' | 'pita' | 'tanda' | 'kotak'; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {bentuk === 'garis' && <span className="h-[2px] w-4 rounded-full" style={{ background: warna }} />}
      {bentuk === 'putus' && <span className="w-4 border-t border-dashed" style={{ borderColor: warna }} />}
      {bentuk === 'pita' && <span className="h-3 w-3 rounded-[3px]" style={{ background: warna, opacity: 0.22 }} />}
      {bentuk === 'kotak' && <span className="h-3 w-3 rounded-[3px]" style={{ background: warna }} />}
      {bentuk === 'tanda' && <span className="h-[7px] w-[7px] rotate-45" style={{ background: warna }} />}
      <span>{children}</span>
    </span>
  );
}

const Kosong = ({ children }: { children: React.ReactNode }) => (
  <div className={cn('flex h-[220px] items-center justify-center px-6 text-center text-[13px]', MUTED)}>{children}</div>
);

/** Debit sumber dan isi bak pada sumbu waktu yang sama, supaya terlihat mana yang berubah lebih dulu. */
export function TrenHuluHilir({
  state,
  sumber,
  bak,
  awal: awalRentang,
  akhir,
}: {
  state: DistribusiState;
  sumber: Sumber[];
  bak: Bak[];
  awal: number;
  akhir: number;
}) {
  const [ref, lebar] = useLebar();
  const uid = 'tren' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [idSumber, setIdSumber] = useState<number | null>(null);
  const [idBak, setIdBak] = useState<number | null>(null);
  const [kursor, setKursor] = useState<number | null>(null);
  const s = sumber.find((x) => x.id === idSumber) ?? sumber[0];
  const b = bak.find((x) => x.id === idBak) ?? bak[0];
  const awal = useMemo(
    () =>
      awalTampil(awalRentang, akhir, [
        ...state.sumberInputs.filter((i) => s && i.sumberId === s.id),
        ...state.pembacaan.filter((p) => b && p.bakId === b.id),
      ].map((r) => new Date(r.waktu).getTime())),
    [state, s, b, awalRentang, akhir],
  );
  const dipersempit = awal > awalRentang;

  const olah = useMemo(() => {
    const ms = (w: string) => new Date(w).getTime();
    const urut = <T extends { waktu: string }>(rows: T[]) =>
      rows.map((r) => ({ r, t: ms(r.waktu) })).filter((x) => x.t <= akhir).sort((a, z) => a.t - z.t);
    const debitSemua = s ? urut(state.sumberInputs.filter((i) => i.sumberId === s.id)) : [];
    // Catatan terakhir sebelum rentang ikut, karena debitnya masih berlaku di awal rentang.
    const mulai = Math.max(0, debitSemua.findIndex((x) => x.t >= awal) - 1);
    const debit = debitSemua.some((x) => x.t >= awal) ? debitSemua.slice(mulai) : debitSemua.slice(-1);
    const baca = b ? urut(state.pembacaan.filter((p) => p.bakId === b.id)).filter((x) => x.t >= awal) : [];
    const idValve = new Map(
      [...state.valves, ...state.valvesArsip].filter((v) => b && v.bakId === b.id).map((v) => [v.id, v] as const),
    );
    const putar = urut(state.valveInputs.filter((i) => idValve.has(i.valveId)))
      .filter((x) => x.t >= awal)
      .map((x) => ({ ...x, valve: idValve.get(x.r.valveId)! }));

    const pita: { dari: number; sampai: number; jenis: 'mati' | 'rendah' }[] = [];
    debit.forEach((x, i) => {
      if (x.r.debit > 0) return;
      pita.push({ dari: Math.max(x.t, awal), sampai: debit[i + 1]?.t ?? akhir, jenis: 'mati' });
    });
    baca.forEach((x, i) => {
      if (!b || x.r.tinggi >= b.batasBawah) return;
      pita.push({ dari: x.t, sampai: baca[i + 1]?.t ?? akhir, jenis: 'rendah' });
    });
    return { debit, baca, putar, pita: pita.filter((p) => p.sampai > p.dari) };
  }, [state, s, b, awal, akhir]);

  const tinggi = lebar > 0 && lebar < 520 ? 220 : 280;
  const m = { kiri: 40, kanan: 42, atas: 18, bawah: 26 };
  const w = Math.max(lebar - m.kiri - m.kanan, 10);
  const h = tinggi - m.atas - m.bawah;
  const adaDebit = olah.debit.length > 0;
  const adaBak = olah.baca.length > 0;
  const maksDebit = batasBulat(Math.max(s?.kapasitas ?? 0, ...olah.debit.map((x) => x.r.debit)));
  const x = (t: number) => m.kiri + ((Math.min(Math.max(t, awal), akhir) - awal) / (akhir - awal)) * w;
  const yDebit = (v: number) => m.atas + h - (v / maksDebit) * h;
  const yIsi = (pct: number) => m.atas + h - (Math.min(Math.max(pct, 0), 100) / 100) * h;
  const isi = (t: number) => (b ? (t / b.tinggi) * 100 : 0);

  let jalurDebit = '';
  olah.debit.forEach((p, i) => {
    const y = yDebit(p.r.debit).toFixed(1);
    jalurDebit += (i ? 'H' + x(p.t).toFixed(1) + 'V' : 'M' + x(p.t).toFixed(1) + ' ') + y;
  });
  if (adaDebit) jalurDebit += 'H' + x(akhir).toFixed(1);
  const jalurBak = olah.baca.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + yIsi(isi(p.r.tinggi)).toFixed(1)).join('');
  const dasar = (m.atas + h).toFixed(1);

  const jumlahTik = lebar < 520 ? 3 : 6;
  const tik = Array.from({ length: jumlahTik + 1 }, (_, i) => awal + ((akhir - awal) * i) / jumlahTik);
  const panjang = akhir - awal > 200 * HARI;

  const diKursor = useMemo(() => {
    if (kursor === null) return null;
    const terakhir = <T extends { t: number }>(rows: T[]) => {
      let hasil: T | null = null;
      for (const r of rows) {
        if (r.t > kursor) break;
        hasil = r;
      }
      return hasil;
    };
    const dekat = (akhir - awal) / 50;
    return {
      debit: terakhir(olah.debit),
      baca: terakhir(olah.baca),
      putar: olah.putar.filter((p) => Math.abs(p.t - kursor) <= dekat).slice(-3),
      pita: olah.pita.filter((p) => kursor >= p.dari && kursor <= p.sampai).map((p) => p.jenis),
    };
  }, [kursor, olah, awal, akhir]);

  const gerak = (e: React.PointerEvent<SVGRectElement>) => {
    const kotak = e.currentTarget.getBoundingClientRect();
    const f = Math.min(Math.max((e.clientX - kotak.left) / kotak.width, 0), 1);
    setKursor(awal + f * (akhir - awal));
  };
  const xKursor = kursor === null ? 0 : x(kursor);
  const kananPenuh = xKursor > lebar - 240;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-4">
        <div>
          <h2 className="text-[14px] font-semibold">Hulu ke hilir</h2>
          <p className={cn('text-[12.5px]', MUTED)}>
            Debit sumber dan isi bak pada waktu yang sama.{dipersempit ? ' Catatan baru mulai ' + tglPendek(awal) + ', jadi grafik dimulai dari sana.' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sumber.length > 1 && (
            <select aria-label="Pilih sumber" className={SELECT} value={s?.id} onChange={(e) => setIdSumber(Number(e.target.value))}>
              {sumber.map((o) => (
                <option key={o.id} value={o.id}>{o.nama}</option>
              ))}
            </select>
          )}
          {bak.length > 1 && (
            <select aria-label="Pilih bak" className={SELECT} value={b?.id} onChange={(e) => setIdBak(Number(e.target.value))}>
              {bak.map((o) => (
                <option key={o.id} value={o.id}>{o.nama}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div ref={ref} className="relative mt-2 select-none px-0" style={{ height: tinggi }}>
        {lebar > 0 && !adaDebit && !adaBak && <Kosong>Belum ada catatan debit sumber atau tinggi bak pada rentang ini.</Kosong>}
        {lebar > 0 && (adaDebit || adaBak) && (
          <svg
            key={(s?.id ?? 0) + '-' + (b?.id ?? 0) + '-' + awal}
            width={lebar}
            height={tinggi}
            role="img"
            aria-label={'Tren debit ' + (s?.nama ?? 'sumber') + ' dan isi ' + (b?.nama ?? 'bak')}
            className="block touch-pan-y"
          >
            <defs>
              <linearGradient id={uid + '-luas'} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={BIRU} stopOpacity=".16" />
                <stop offset="1" stopColor={BIRU} stopOpacity="0" />
              </linearGradient>
              <clipPath id={uid + '-area'}>
                <rect x={m.kiri} y={m.atas - 4} width={w} height={h + 4} />
              </clipPath>
            </defs>

            {[0, 1, 2, 3, 4].map((i) => {
              const y = m.atas + (h * i) / 4;
              return (
                <g key={i}>
                  <line x1={m.kiri} x2={m.kiri + w} y1={y} y2={y} className={GARIS_BANTU} strokeWidth="1" />
                  {adaDebit && (
                    <text x={m.kiri - 8} y={y + 3.5} textAnchor="end" className={TEKS_SUMBU}>{ringkas((maksDebit * (4 - i)) / 4)}</text>
                  )}
                  {adaBak && (
                    <text x={m.kiri + w + 8} y={y + 3.5} className={TEKS_SUMBU}>{(4 - i) * 25}%</text>
                  )}
                </g>
              );
            })}
            {tik.map((t, i) => (
              <text
                key={i}
                x={x(t)}
                y={tinggi - 7}
                textAnchor={i === 0 ? 'start' : i === tik.length - 1 ? 'end' : 'middle'}
                className={TEKS_SUMBU}
              >
                {akhir - awal <= 3 * HARI ? jamPendek(t) : tglPendek(t, panjang)}
              </text>
            ))}

            <g clipPath={'url(#' + uid + '-area)'}>
              {olah.pita.map((p, i) => (
                <rect
                  key={i}
                  x={x(p.dari)}
                  y={m.atas}
                  width={Math.max(x(p.sampai) - x(p.dari), 1.5)}
                  height={h}
                  fill={p.jenis === 'mati' ? MERAH : UNGU}
                  opacity={p.jenis === 'mati' ? 0.1 : 0.09}
                />
              ))}

              {s && adaDebit && (
                <line x1={m.kiri} x2={m.kiri + w} y1={yDebit(s.kapasitas)} y2={yDebit(s.kapasitas)} stroke={BIRU} strokeOpacity=".45" strokeWidth="1" strokeDasharray="3 4" />
              )}
              {b && adaBak && (
                <line x1={m.kiri} x2={m.kiri + w} y1={yIsi(isi(b.batasBawah))} y2={yIsi(isi(b.batasBawah))} stroke={JINGGA} strokeOpacity=".5" strokeWidth="1" strokeDasharray="3 4" />
              )}

              {olah.putar.map((p) => (
                <g key={p.r.id}>
                  <line x1={x(p.t)} x2={x(p.t)} y1={m.atas + 7} y2={m.atas + h} className="stroke-[#a1a1aa] dark:stroke-zinc-600" strokeWidth="1" strokeDasharray="2 3" />
                  <rect x={x(p.t) - 3.5} y={m.atas - 0.5} width="7" height="7" transform={'rotate(45 ' + x(p.t) + ' ' + (m.atas + 3) + ')'} className="fill-[#52525b] dark:fill-zinc-300" />
                </g>
              ))}

              {adaDebit && (
                <>
                  <path className="tren-luas" d={jalurDebit + 'V' + dasar + 'H' + x(olah.debit[0].t).toFixed(1) + 'Z'} fill={'url(#' + uid + '-luas)'} />
                  <path className="tren-garis" pathLength={1} d={jalurDebit} fill="none" stroke={BIRU} strokeWidth="2" strokeLinejoin="round" />
                </>
              )}
              {adaBak && (
                <>
                  <path className="tren-garis" pathLength={1} d={jalurBak} fill="none" stroke={JINGGA} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  {olah.baca.length <= 60 &&
                    olah.baca.map((p) => (
                      <circle key={p.r.id} cx={x(p.t)} cy={yIsi(isi(p.r.tinggi))} r="2.75" fill={JINGGA} className="stroke-white dark:stroke-zinc-900" strokeWidth="1.5" />
                    ))}
                </>
              )}
            </g>

            {kursor !== null && diKursor && (
              <g>
                <line x1={xKursor} x2={xKursor} y1={m.atas} y2={m.atas + h} className="stroke-[#18181b] dark:stroke-zinc-200" strokeOpacity=".35" strokeWidth="1" />
                {diKursor.debit && <circle cx={xKursor} cy={yDebit(diKursor.debit.r.debit)} r="4" fill={BIRU} className="stroke-white dark:stroke-zinc-900" strokeWidth="2" />}
              </g>
            )}
            <rect
              x={m.kiri}
              y={m.atas}
              width={w}
              height={h}
              fill="transparent"
              onPointerMove={gerak}
              onPointerDown={gerak}
              onPointerLeave={() => setKursor(null)}
            />
          </svg>
        )}

        {kursor !== null && diKursor && (
          <div className={KARTU} style={{ top: m.atas + 6, left: kananPenuh ? undefined : xKursor + 12, right: kananPenuh ? lebar - xKursor + 12 : undefined }}>
            <div className="font-medium tabular-nums">{waktuTeks(new Date(kursor).toISOString())}</div>
            <div className="mt-1.5 space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <Legenda warna={BIRU} bentuk="garis">Debit</Legenda>
                <span className="tabular-nums font-medium">{diKursor.debit ? angka(diKursor.debit.r.debit, 1) + ' L/detik' : 'belum dicatat'}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <Legenda warna={JINGGA} bentuk="garis">Bak</Legenda>
                <span className="tabular-nums font-medium">
                  {diKursor.baca ? meterKeCmTeks(diKursor.baca.r.tinggi) + ' cm · ' + angka(isi(diKursor.baca.r.tinggi), 0) + '%' : 'belum dicatat'}
                </span>
              </div>
              {diKursor.baca && <div className={cn('text-right text-[11px]', MUTED)}>dibaca {waktuTeks(diKursor.baca.r.waktu)}</div>}
            </div>
            {(diKursor.pita.length > 0 || diKursor.putar.length > 0) && (
              <div className="mt-2 space-y-1 border-t border-[#f0f0f1] pt-2 dark:border-zinc-800">
                {diKursor.pita.includes('mati') && <div style={{ color: MERAH }}>Sumber mati</div>}
                {diKursor.pita.includes('rendah') && <div style={{ color: UNGU }}>Bak di bawah batas bawah</div>}
                {diKursor.putar.map((p) => (
                  <div key={p.r.id} className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{p.valve.nama}</span>
                    <span className="shrink-0 tabular-nums">{angka(p.r.putaran, 1)} putaran</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className={cn('flex flex-wrap gap-x-4 gap-y-1.5 px-5 pb-4 pt-1 text-[11.5px]', MUTED)}>
        <Legenda warna={BIRU} bentuk="garis">Debit {s?.nama ?? 'sumber'} (L/detik, sumbu kiri)</Legenda>
        <Legenda warna={JINGGA} bentuk="garis">Isi {b?.nama ?? 'bak'} (%, sumbu kanan)</Legenda>
        <Legenda warna={BIRU} bentuk="putus">Kapasitas sumber</Legenda>
        <Legenda warna={JINGGA} bentuk="putus">Batas bawah bak</Legenda>
        <Legenda warna="#52525b" bentuk="tanda">Valve diputar</Legenda>
        <Legenda warna={MERAH} bentuk="pita">Sumber mati</Legenda>
        <Legenda warna={UNGU} bentuk="pita">Bak rendah</Legenda>
      </div>
    </div>
  );
}

/** Produksi per hari, atau per bulan untuk rentang panjang, dibanding kapasitas sumber pada waktu yang sama. */
export function TrenProduksi({
  produksi,
  awal,
  akhir,
}: {
  produksi: { s: Sumber; p: Produksi }[];
  awal: number;
  akhir: number;
}) {
  const [ref, lebar] = useLebar();
  const uid = 'tren' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [sorot, setSorot] = useState<number | null>(null);
  const bulanan = akhir - awal > 100 * HARI;

  const batang = useMemo(() => {
    const kapasitas = produksi.reduce((n, x) => n + x.s.kapasitas, 0);
    const nilai = new Map<string, { m3: number; jam: number }>();
    for (const { p } of produksi) {
      for (const r of bulanan ? p.bulan.map((x) => ({ k: x.bulan, ...x })) : p.hari.map((x) => ({ k: x.tanggal, ...x }))) {
        const lama = nilai.get(r.k) ?? { m3: 0, jam: 0 };
        nilai.set(r.k, { m3: lama.m3 + r.m3, jam: lama.jam + r.jam });
      }
    }
    const hasil: { kunci: string; dari: number; m3: number | null; kap: number; cakupan: number }[] = [];
    const d = new Date(awal);
    d.setHours(0, 0, 0, 0);
    if (bulanan) d.setDate(1);
    while (d.getTime() < akhir) {
      const dari = d.getTime();
      const kunci = bulanan ? kunciHari(d).slice(0, 7) : kunciHari(d);
      if (bulanan) d.setMonth(d.getMonth() + 1);
      else d.setDate(d.getDate() + 1);
      const jamRuas = (Math.min(d.getTime(), akhir) - Math.max(dari, awal)) / JAM;
      const v = nilai.get(kunci);
      hasil.push({
        kunci,
        dari,
        m3: v ? v.m3 : null,
        kap: kapasitas * 3.6 * jamRuas,
        cakupan: v && jamRuas > 0 && produksi.length > 0 ? v.jam / (jamRuas * produksi.length) : 0,
      });
    }
    // Ruas kosong di depan dibuang, tapi sisakan paling sedikit tujuh batang.
    const pertama = hasil.findIndex((b) => b.m3 !== null);
    return hasil.slice(Math.max(0, Math.min(pertama, hasil.length - 7)));
  }, [produksi, awal, akhir, bulanan]);

  const tinggi = lebar > 0 && lebar < 520 ? 200 : 240;
  const m = { kiri: 40, kanan: 14, atas: 14, bawah: 26 };
  const w = Math.max(lebar - m.kiri - m.kanan, 10);
  const h = tinggi - m.atas - m.bawah;
  const ada = batang.some((b) => b.m3 !== null);
  const maks = batasBulat(Math.max(...batang.map((b) => Math.max(b.m3 ?? 0, b.kap)), 0));
  const ruas = w / Math.max(batang.length, 1);
  const tebal = Math.max(Math.min(ruas * 0.68, 34), 1.5);
  const y = (v: number) => m.atas + h - (v / maks) * h;
  const labelTiap = Math.max(1, Math.ceil(batang.length / (lebar < 520 ? 4 : 8)));
  const namaRuas = (b: { dari: number }) =>
    bulanan
      ? new Date(b.dari).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
      : new Date(b.dari).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const pilih = sorot !== null ? batang[sorot] : null;
  const xPilih = sorot !== null ? m.kiri + ruas * (sorot + 0.5) : 0;
  const kananPenuh = xPilih > lebar - 240;

  const gerak = (e: React.PointerEvent<SVGRectElement>) => {
    const kotak = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - kotak.left) / kotak.width) * batang.length);
    setSorot(Math.min(Math.max(i, 0), batang.length - 1));
  };

  return (
    <div>
      <div className="px-5 pt-4">
        <h2 className="text-[14px] font-semibold">Produksi {bulanan ? 'per bulan' : 'per hari'}</h2>
        <p className={cn('text-[12.5px]', MUTED)}>
          {produksi.length > 1 ? 'Jumlah ' + produksi.length + ' sumber, d' : 'D'}ibanding produksi kalau sumber mengalir sebesar kapasitasnya.
        </p>
      </div>

      <div ref={ref} className="relative mt-2 select-none" style={{ height: tinggi }}>
        {lebar > 0 && !ada && <Kosong>Belum ada catatan debit pada rentang ini, jadi produksi belum bisa dihitung.</Kosong>}
        {lebar > 0 && ada && (
          <svg key={awal + '-' + batang.length} width={lebar} height={tinggi} role="img" aria-label={'Produksi ' + (bulanan ? 'per bulan' : 'per hari')} className="block touch-pan-y">
            <defs>
              <pattern id={uid + '-arsir'} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="5" height="5" fill={BIRU} opacity=".28" />
                <rect width="2" height="5" fill={BIRU} opacity=".55" />
              </pattern>
            </defs>
            {[0, 1, 2, 3, 4].map((i) => {
              const yy = m.atas + (h * i) / 4;
              return (
                <g key={i}>
                  <line x1={m.kiri} x2={m.kiri + w} y1={yy} y2={yy} className={GARIS_BANTU} strokeWidth="1" />
                  <text x={m.kiri - 8} y={yy + 3.5} textAnchor="end" className={TEKS_SUMBU}>{ringkas((maks * (4 - i)) / 4)}</text>
                </g>
              );
            })}
            {sorot !== null && <rect x={m.kiri + ruas * sorot} y={m.atas} width={ruas} height={h} className="fill-[#18181b] dark:fill-white" opacity=".045" />}
            {batang.map((b, i) => {
              const cx = m.kiri + ruas * (i + 0.5);
              const penuh = b.cakupan >= 0.98;
              return (
                <g key={b.kunci}>
                  {b.m3 !== null && (
                    <rect
                      className="tren-batang"
                      style={{ animationDelay: Math.min(i * (420 / batang.length), 420) + 'ms' }}
                      x={cx - tebal / 2}
                      y={y(b.m3)}
                      width={tebal}
                      height={Math.max(m.atas + h - y(b.m3), b.m3 > 0 ? 1.5 : 0)}
                      rx={Math.min(tebal / 4, 3)}
                      fill={penuh ? BIRU : 'url(#' + uid + '-arsir)'}
                      opacity={sorot === null || sorot === i ? 1 : 0.55}
                    />
                  )}
                  {b.m3 !== null && b.m3 <= 0 && <rect x={cx - tebal / 2} y={m.atas + h - 3} width={tebal} height="3" rx="1.5" fill={MERAH} />}
                  {b.kap > 0 && (
                    <line x1={cx - ruas * 0.46} x2={cx + ruas * 0.46} y1={y(b.kap)} y2={y(b.kap)} className="stroke-[#18181b] dark:stroke-zinc-200" strokeOpacity=".55" strokeWidth="1.25" />
                  )}
                  {i % labelTiap === 0 && (
                    <text x={cx} y={tinggi - 7} textAnchor="middle" className={TEKS_SUMBU}>{tglPendek(b.dari, bulanan)}</text>
                  )}
                </g>
              );
            })}
            <rect x={m.kiri} y={m.atas} width={w} height={h} fill="transparent" onPointerMove={gerak} onPointerDown={gerak} onPointerLeave={() => setSorot(null)} />
          </svg>
        )}

        {pilih && ada && (
          <div className={KARTU} style={{ top: m.atas + 6, left: kananPenuh ? undefined : xPilih + 14, right: kananPenuh ? lebar - xPilih + 14 : undefined }}>
            <div className="font-medium">{namaRuas(pilih)}</div>
            {pilih.m3 === null ? (
              <div className={cn('mt-1.5', MUTED)}>Belum ada catatan debit.</div>
            ) : (
              <div className="mt-1.5 space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span>Produksi</span>
                  <span className="tabular-nums font-medium">{angka(pilih.m3, 0)} m³</span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span>Kapasitas</span>
                  <span className="tabular-nums">{angka(pilih.kap, 0)} m³</span>
                </div>
                {pilih.kap > 0 && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span>Terpakai</span>
                    <span className="tabular-nums">{angka((pilih.m3 / pilih.kap) * 100, 0)}%</span>
                  </div>
                )}
                {pilih.cakupan < 0.98 && (
                  <div className={cn('pt-0.5 text-[11px]', MUTED)}>Catatan debit hanya mencakup {angka(Math.min(pilih.cakupan, 1) * 100, 0)}% waktu.</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className={cn('flex flex-wrap gap-x-4 gap-y-1.5 px-5 pb-4 pt-1 text-[11.5px]', MUTED)}>
        <Legenda warna={BIRU} bentuk="kotak">Produksi (m³)</Legenda>
        <Legenda warna={BIRU} bentuk="pita">Catatan debit tidak penuh</Legenda>
        <Legenda warna="#52525b" bentuk="garis">Kapasitas sumber</Legenda>
        <Legenda warna={MERAH} bentuk="garis">Tidak ada produksi</Legenda>
      </div>
    </div>
  );
}
