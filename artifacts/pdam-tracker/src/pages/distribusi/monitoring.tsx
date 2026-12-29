import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FileDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TankVisual } from '@/components/distribusi/TankVisual';
import { DemoBadge, LoadState, MUTED, PAGE, PANEL, PageHeader, PilihBak, ROW, Stat, StatusDot, TD, TH, FIELD } from '@/components/distribusi/parts';
import {
  BAR_PER_METER,
  ringkasSemuaBak,
  useBakTerpilih,
  Bak,
  Pembacaan,
  angka,
  meterKeCmTeks, meterBak, selisihCm,
  bertanda,
  dariBar,
  durasi,
  keBar,
  kirimDistribusi,
  neraca,
  satuanLabel,
  statusBak,
  useDistribusi,
  waktuLokalSekarang,
  waktuTeks,
  perkiraanBatas,
  cmKeMeter,
  type PerkiraanBatas,
} from '@/lib/distribusi';
import type { PeriodeLaporan } from '@/services/laporanBakPdf';

// Label disalin di sini supaya pustaka PDF baru diunduh saat tombol Export ditekan.
const PERIODE_LABEL: Record<PeriodeLaporan, string> = {
  hari: 'Hari ini',
  minggu: 'Mingguan (7 hari terakhir)',
  bulan: 'Bulanan (30 hari terakhir)',
};

const RENTANG = [
  { key: 1, label: '24 jam' },
  { key: 7, label: '7 hari' },
  { key: 30, label: '30 hari' },
];

function Tren({ bak, rows }: { bak: Bak; rows: Pembacaan[] }) {
  if (rows.length === 0) {
    return <div className={cn('flex h-[190px] items-center justify-center text-[13px]', MUTED)}>Belum ada pembacaan pada rentang ini.</div>;
  }
  const now = Date.now();
  const t0 = new Date(rows[0].waktu).getTime();
  const span = Math.max(now - t0, 1);
  const X = (iso: string) => ((new Date(iso).getTime() - t0) / span) * 100;
  const skala = rows.reduce((max, r) => Math.max(max, r.tinggi), bak.tinggi);
  const Y = (m: number) => 100 - (m / skala) * 100;
  const pts = rows.map((r) => [X(r.waktu), Y(r.tinggi)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
  const last = pts[pts.length - 1];
  const tekanan = rows.filter((r) => r.tekanan !== null);
  const pMax = Math.max(0, ...tekanan.map((r) => r.tekanan as number)) * 1.2 || 1;
  const pLine = tekanan
    .map((r, i) => `${i ? 'L' : 'M'}${X(r.waktu).toFixed(2)} ${(100 - ((r.tekanan as number) / pMax) * 100).toFixed(2)}`)
    .join('');

  return (
    <div>
      <div className="flex">
        <div className={cn('flex min-w-14 shrink-0 flex-col justify-between pr-2 text-right text-[11px] tabular-nums', MUTED)}>
          <span>{meterKeCmTeks(skala)} cm</span>
          <span>{meterKeCmTeks(skala / 2)}</span>
          <span>0</span>
        </div>
        <div className="relative h-[190px] flex-1">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {[0, 50, 100].map((y) => (
              <line key={y} x1="0" x2="100" y1={y} y2={y} className="stroke-[#ececee] dark:stroke-zinc-800" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            {[bak.batasBawah, bak.batasAtas].map((m) => (
              <line key={m} x1="0" x2="100" y1={Y(m)} y2={Y(m)} className="stroke-[#c8c8cd] dark:stroke-zinc-700" strokeWidth="1" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${line}L${last[0].toFixed(2)} 100L${pts[0][0].toFixed(2)} 100Z`} fill="#1368f6" fillOpacity=".08" />
            {tekanan.length > 1 && (
              <path d={pLine} fill="none" className="stroke-[#71717a] dark:stroke-zinc-500" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            )}
            <path d={line} fill="none" stroke="#1368f6" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <path d={`M${last[0].toFixed(2)} ${last[1].toFixed(2)}H100`} fill="none" stroke="#1368f6" strokeWidth="1.4" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          </svg>
          {pts.map(([x, y], i) => (
            <span
              key={rows[i].id}
              title={`${waktuTeks(rows[i].waktu)}: ${meterKeCmTeks(rows[i].tinggi)} cm`}
              className="absolute h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#1368f6] dark:border-zinc-900"
              style={{ left: `${x}%`, top: `${y}%` }}
            />
          ))}
        </div>
      </div>
      <div className={cn('mt-2 flex justify-between pl-9 text-[11.5px]', MUTED)}>
        <span>{waktuTeks(rows[0].waktu)}</span>
        <span>Sekarang</span>
      </div>
    </div>
  );
}

export default function MonitoringBak() {
  const { user, can, bolehIsiBak } = useAuth();
  const { data, error, loading, muat } = useDistribusi(31);
  const [rentang, setRentang] = useState(7);
  const [tinggi, setTinggi] = useState('');
  const [tekanan, setTekanan] = useState('');
  const [waktu, setWaktu] = useState(waktuLokalSekarang);
  const [catatan, setCatatan] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);

  const [bak, pilihBak] = useBakTerpilih(data?.bak);
  const lokasi = useMemo(() => (data ? ringkasSemuaBak(data) : []), [data]);
  const semua = useMemo(() => (data && bak ? data.pembacaan.filter((p) => p.bakId === bak.id) : []), [data, bak]);
  const terakhir = (bak && data?.pembacaanTerakhir.find((p) => p.bakId === bak.id)) || null;
  const sebelumnya = semua.length > 1 && terakhir && semua[semua.length - 1].id === terakhir.id ? semua[semua.length - 2] : null;
  const tren = useMemo(() => {
    const batas = Date.now() - rentang * 86400000;
    return semua.filter((p) => new Date(p.waktu).getTime() >= batas);
  }, [semua, rentang]);

  if (!data || !bak) {
    return (
      <div className={PAGE}>
        <PageHeader title="Monitoring bak" />
        <LoadState loading={loading} error={error || (!loading && !bak ? 'Master bak belum tersedia.' : null)} />
      </div>
    );
  }

  const u = satuanLabel(bak);
  const bolehInput = can('in_bak') && bolehIsiBak(bak.id);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = cmKeMeter(tinggi);
    if (!(h >= 0 && h <= bak.tinggi)) return setPesan(`Isi tinggi air antara 0 dan ${meterKeCmTeks(bak.tinggi)} cm.`);
    let p: number | null = null;
    if (tekanan.trim() !== '') {
      const v = parseFloat(tekanan.replace(',', '.'));
      if (!(v >= 0) || keBar(v, bak) > 40) return setPesan('Isi tekanan antara 0 dan 40 bar, atau kosongkan.');
      p = keBar(v, bak);
    }
    const d = new Date(waktu);
    if (Number.isNaN(d.getTime())) return setPesan('Isi waktu pembacaan.');
    if (d.getTime() > Date.now() + 60000) return setPesan('Waktu pembacaan tidak boleh di masa depan.');
    setPesan(null);
    setMenyimpan(true);
    try {
      await kirimDistribusi('pembacaan', { bakId: bak.id, tinggi: h, tekanan: p, waktu: d.toISOString(), catatan });
      setTinggi('');
      setTekanan('');
      setCatatan('');
      setWaktu(waktuLokalSekarang());
      toast.success('Pembacaan tersimpan.');
      await muat();
    } catch (err) {
      setPesan((err as Error).message);
    } finally {
      setMenyimpan(false);
    }
  };

  const ekspor = async (periode: PeriodeLaporan) => {
    try {
      const { buatLaporanBakPdf } = await import('@/services/laporanBakPdf');
      const n = buatLaporanBakPdf({ bak, pembacaan: semua, periode, pencetak: user?.name || 'Petugas' });
      toast.success(n > 0 ? `Laporan PDF dibuat, ${n} pembacaan.` : 'Laporan PDF dibuat, tanpa pembacaan pada periode ini.');
    } catch {
      toast.error('Laporan PDF gagal dibuat. Periksa koneksi lalu coba lagi.');
    }
  };

  const header = (
    <PageHeader title={bak.nama} demo={bak.isDemo}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {(Object.keys(PERIODE_LABEL) as PeriodeLaporan[]).map((p) => (
            <DropdownMenuItem key={p} onClick={() => ekspor(p)} className="text-[13px]">
              {PERIODE_LABEL[p]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </PageHeader>
  );

  const pilih = <PilihBak daftar={lokasi} terpilih={bak.id} onPilih={(id) => { pilihBak(id); setTinggi(''); setTekanan(''); setPesan(null); }} />;

  const form = bolehInput && (
    <form onSubmit={simpan} className={cn(PANEL, 'p-5')}>
      <h2 className="text-[14px] font-semibold">Catat pembacaan</h2>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="bak-tinggi" className="text-[12.5px] font-normal">Tinggi air (cm)</Label>
          <Input id="bak-tinggi" inputMode="decimal" placeholder="0" value={tinggi} onChange={(e) => setTinggi(e.target.value)} className={cn('tabular-nums', FIELD)} />
          <p className={cn('text-[12px] tabular-nums', MUTED)}>Maksimal {meterKeCmTeks(bak.tinggi)} cm</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bak-tekanan" className="text-[12.5px] font-normal">Tekanan ({u}), opsional</Label>
          <Input id="bak-tekanan" inputMode="decimal" placeholder="0,00" value={tekanan} onChange={(e) => setTekanan(e.target.value)} className={cn('tabular-nums', FIELD)} />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="bak-waktu" className="text-[12.5px] font-normal">Waktu baca</Label>
          <Input id="bak-waktu" type="datetime-local" max={waktuLokalSekarang()} value={waktu} onChange={(e) => setWaktu(e.target.value)} className={cn('tabular-nums', FIELD)} />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="bak-catatan" className="text-[12.5px] font-normal">Catatan, opsional</Label>
          <Input id="bak-catatan" maxLength={300} value={catatan} onChange={(e) => setCatatan(e.target.value)} className={FIELD} />
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2.5 md:flex-row md:items-center md:gap-3">
        <Button type="submit" disabled={menyimpan} className="h-11 text-[15px] md:h-8.5 md:text-[13px]">{menyimpan ? 'Menyimpan…' : 'Simpan pembacaan'}</Button>
        {pesan && <p role="alert" className="text-[12.5px] text-[#dc2626]">{pesan}</p>}
        {!pesan && <p className={cn('text-[12.5px]', MUTED)}>Tercatat atas nama {user?.name}.</p>}
      </div>
    </form>
  );

  if (!terakhir) {
    return (
      <div className={PAGE}>
        {header}
        {pilih}
        <div className={cn(PANEL, 'px-5 py-10 text-center text-[13px]', MUTED)}>Belum ada pembacaan. Catat pembacaan pertama untuk memulai.</div>
        {form}
      </div>
    );
  }

  const L = terakhir.tinggi;
  const st = statusBak(bak, L);
  const n = neraca(bak, terakhir, sebelumnya);
  const usia = Date.now() - new Date(terakhir.waktu).getTime();
  const usang = usia > 12 * 3600000;
  const tekananTerakhir = [...semua].reverse().find((p) => p.tekanan !== null) || null;
  const kini = Date.now();
  const naik = n?.arah === 'naik';
  const teksPb = (p: PerkiraanBatas) => (p.hariIni ? `± ${p.jam}` : `± ${p.tanggal}, ${p.jam}`);
  const statPerkiraan = (label: string, sampai: 'batas' | 'ambang', kosong: string) => {
    const p = perkiraanBatas(n, terakhir.waktu, kini, sampai);
    let hint: React.ReactNode;
    if (p) {
      hint = p.lewat ? (
        <span className="text-[#b45309] dark:text-amber-400">Sudah lewat {durasi(kini - p.waktu)}, perbarui pembacaan</span>
      ) : (
        `${durasi(p.waktu - new Date(terakhir.waktu).getTime())} sejak pembacaan terakhir`
      );
    }
    return <Stat label={label} value={p ? teksPb(p) : kosong} hint={hint} />;
  };
  const sudahLewatAmbang = Boolean(n && n.arah !== 'stabil' && n.jamSampaiAmbang === null);

  return (
    <div className={PAGE}>
      {header}
      {pilih}

      <div className="grid gap-5 lg:grid-cols-[minmax(320px,400px)_1fr]">
        <div className="space-y-5 min-w-0">
        <section className={cn(PANEL, 'p-5')}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-[56px] font-semibold leading-[0.95] tracking-[-0.04em] tabular-nums">
                {L > bak.tinggi ? "–" : angka((L / bak.tinggi) * 100, 1)}
                <span className={cn('ml-1 text-[22px] font-medium tracking-normal', MUTED)}>%</span>
              </div>
              <div className="mt-3"><StatusDot tingkat={st.tingkat} label={st.label} /></div>
            </div>
            <div className={cn('text-right text-[12.5px]', MUTED)}>
              Tinggi air
              <b className="block text-[18px] font-semibold text-[#18181b] dark:text-zinc-100 tabular-nums">{meterBak(L)} m</b>
              dari {meterBak(bak.tinggi)} m
            </div>
          </div>
          <p className={cn('mt-2 text-[12.5px]', usang ? 'text-[#b45309] dark:text-amber-400' : MUTED)}>
            Dibaca {usia < 60000 ? 'baru saja' : `${durasi(usia)} lalu`} oleh {terakhir.isDemo ? 'data contoh' : terakhir.petugas}
            {usang ? ', sebaiknya diperbarui' : ''}
          </p>
          {L > bak.tinggi && <p className="mt-2 text-[13px] text-amber-600">Pembacaan lama melebihi kapasitas saat ini. Catat tinggi terbaru.</p>}
          <div className="mt-4 mx-auto max-w-[400px]">
            <TankVisual tinggi={L} kapasitas={bak.tinggi} batasBawah={bak.batasBawah} batasAtas={bak.batasAtas} arah={n?.arah ?? 'stabil'} laju={n?.laju ?? 0} />
          </div>
        </section>
        {form}
        </div>

        <div className="space-y-5 min-w-0">
          <section className={cn(PANEL, 'grid grid-cols-2 xl:grid-cols-4 [&>div]:border-[#f0f0f1] dark:[&>div]:border-zinc-800 [&>div]:border-t [&>div:nth-child(-n+2)]:border-t-0 xl:[&>div:nth-child(-n+4)]:border-t-0 [&>div:nth-child(even)]:border-l xl:[&>div:not(:nth-child(4n+1))]:border-l')}>
            <Stat label="Volume terisi" value={L > bak.tinggi ? "–" : angka(L * bak.luasDasar, 0)} unit="m³" hint={`dari ${angka(bak.tinggi * bak.luasDasar, 0)} m³`} />
            <Stat label="Perubahan tinggi" value={n ? selisihCm(n.dh) : '-'} unit={n ? 'cm' : undefined} hint={n ? `${bertanda(n.dv, 0)} m³` : undefined} />
            <Stat label="Laju bersih rata-rata" value={n ? bertanda(n.laju, 1) : '-'} unit={n ? 'L/detik' : undefined} hint={n ? `selang ${durasi(n.dms)}` : undefined} />
            {n && n.arah !== 'stabil' ? (
              statPerkiraan(naik ? 'Perkiraan penuh' : 'Perkiraan habis', 'batas', '-')
            ) : (
              <Stat label="Perkiraan" value={n ? 'Stabil' : '-'} />
            )}
            <Stat
              label="Tekanan outlet"
              value={tekananTerakhir ? angka(dariBar(tekananTerakhir.tekanan as number, bak)) : '-'}
              unit={tekananTerakhir ? u : undefined}
              hint={
                tekananTerakhir && tekananTerakhir.id !== terakhir.id
                  ? `${waktuTeks(tekananTerakhir.waktu)}, hidrostatik saat itu ${angka(dariBar(tekananTerakhir.tinggi * BAR_PER_METER, bak))} ${u}`
                  : undefined
              }
            />
            <Stat label="Tekanan hidrostatik" value={angka(dariBar(L * BAR_PER_METER, bak))} unit={u} hint="dari tinggi air" />
            <Stat label="Batas bawah" value={meterKeCmTeks(bak.batasBawah)} unit="cm" />
            <Stat label="Batas atas" value={meterKeCmTeks(bak.batasAtas)} unit="cm" />
            {n && n.arah !== 'stabil' &&
              statPerkiraan(
                naik ? `Sampai batas atas (${meterKeCmTeks(bak.batasAtas)} cm)` : `Sampai batas bawah (${meterKeCmTeks(bak.batasBawah)} cm)`,
                'ambang',
                sudahLewatAmbang ? 'Sudah terlewati' : '-',
              )}
          </section>

          <section className={cn(PANEL, 'p-5')}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold">Tren tinggi air</h2>
                <p className={cn('mt-0.5 text-[12.5px]', MUTED)}>Garis biru tinggi air, garis abu tekanan outlet dengan skala sendiri.</p>
              </div>
              <div className="flex rounded-lg border border-[#e4e4e7] dark:border-zinc-700 p-0.5">
                {RENTANG.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setRentang(r.key)}
                    aria-pressed={rentang === r.key}
                    className={cn(
                      'h-7 rounded-md px-2.5 text-[12.5px] transition-colors',
                      rentang === r.key ? 'bg-[#f4f4f5] dark:bg-zinc-800 font-medium' : MUTED,
                    )}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <Tren bak={bak} rows={tren} />
          </section>
        </div>
      </div>

      <section className={PANEL}>
        <div className="px-5 py-3.5">
          <h2 className="text-[14px] font-semibold">Pembacaan {RENTANG.find((r) => r.key === rentang)?.label} terakhir</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={ROW}>
                <th className={TH}>Waktu baca</th>
                <th className={cn(TH, 'text-right')}>Tinggi</th>
                <th className={cn(TH, 'text-right hidden sm:table-cell')}>Selisih</th>
                <th className={cn(TH, 'text-right')}>Tekanan</th>
                <th className={TH}>Petugas</th>
                <th className={cn(TH, 'hidden sm:table-cell')}>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {[...tren].reverse().map((r) => {
                const i = semua.indexOf(r);
                const prev = i > 0 ? semua[i - 1] : null;
                const dh = prev ? r.tinggi - prev.tinggi : null;
                return (
                  <tr key={r.id} className={ROW}>
                    <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>{waktuTeks(r.waktu)}</td>
                    <td className={cn(TD, 'text-right tabular-nums font-medium')}>{meterKeCmTeks(r.tinggi)} cm</td>
                    <td className={cn(TD, 'text-right tabular-nums hidden sm:table-cell', MUTED)}>
                      {dh === null ? '-' : `${selisihCm(dh)} cm, ${bertanda(dh * bak.luasDasar, 0)} m³`}
                    </td>
                    <td className={cn(TD, 'text-right tabular-nums')}>{r.tekanan === null ? '-' : `${angka(dariBar(r.tekanan, bak))} ${u}`}</td>
                    <td className={TD}>{r.isDemo ? <DemoBadge /> : r.petugas}</td>
                    <td className={cn(TD, 'hidden sm:table-cell', MUTED)}>{r.catatan || ''}</td>
                  </tr>
                );
              })}
              {tren.length === 0 && (
                <tr className={ROW}>
                  <td colSpan={6} className={cn(TD, 'py-8 text-center', MUTED)}>Belum ada pembacaan pada rentang ini.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
