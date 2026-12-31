import React, { useMemo, useState } from 'react';
import { useSearch } from 'wouter';
import { toast } from 'sonner';
import { FileDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SourceVisual } from '@/components/distribusi/SourceVisual';
import { DemoBadge, FIELD, LoadState, MUTED, PAGE, PANEL, PageHeader, ROW, Stat, StatusDot, TD, TH } from '@/components/distribusi/parts';
import {
  JENIS_SUMBER_LABEL,
  SumberInput,
  TINGKAT_WARNA,
  angka,
  bertanda,
  durasi,
  jadwalUkurSumber,
  kirimDistribusi,
  produksiSumber,
  statusSumber,
  umurCatatanSumber,
  useProduksi,
  waktuLokalSekarang,
  waktuTeks,
} from '@/lib/distribusi';

function Tren({ rows, kapasitas }: { rows: SumberInput[]; kapasitas: number }) {
  if (rows.length < 2) {
    return <div className={cn('flex h-[150px] items-center justify-center text-[13px]', MUTED)}>Perlu minimal dua catatan untuk menggambar tren.</div>;
  }
  const maks = Math.max(kapasitas, ...rows.map((r) => r.debit));
  const t0 = new Date(rows[0].waktu).getTime();
  const span = Math.max(new Date(rows[rows.length - 1].waktu).getTime() - t0, 1);
  const pts = rows.map((r) => [((new Date(r.waktu).getTime() - t0) / span) * 100, 100 - (r.debit / maks) * 100] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
  const yKap = 100 - (kapasitas / maks) * 100;
  return (
    <div>
      <div className="relative h-[150px]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <line x1="0" x2="100" y1="100" y2="100" className="stroke-[#ececee] dark:stroke-zinc-800" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1="0" x2="100" y1={yKap} y2={yKap} className="stroke-[#c8c8cd] dark:stroke-zinc-700" strokeWidth="1" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <path d={`${line}L100 100L0 100Z`} fill="#1368f6" fillOpacity=".08" />
          <path d={line} fill="none" stroke="#1368f6" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {pts.map(([x, y], i) => (
          <span
            key={rows[i].id}
            title={`${waktuTeks(rows[i].waktu)}: ${angka(rows[i].debit, 1)} L/detik`}
            className="absolute h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#1368f6] dark:border-zinc-900"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
        ))}
      </div>
      <div className={cn('mt-2 flex justify-between text-[11.5px]', MUTED)}>
        <span>{waktuTeks(rows[0].waktu)}</span>
        <span>Garis putus-putus: kapasitas {angka(kapasitas, 1)} L/detik</span>
      </div>
    </div>
  );
}

const RENTANG = [
  { key: 7, label: '7 hari' },
  { key: 30, label: '30 hari' },
  { key: 90, label: '90 hari' },
  { key: 365, label: '1 tahun' },
];

export default function SumberAir() {
  const { user, can, bolehIsiSumber } = useAuth();
  const [rentang, setRentang] = useState(30);
  // Minimal 31 hari supaya catatan terakhir dan pembandingnya tetap ada di rentang pendek.
  const { data, error, loading, muat } = useProduksi(Math.max(31, rentang + 1));
  const search = useSearch();
  const [pilih, setPilih] = useState<number | null>(() => Number(new URLSearchParams(search).get('id')) || null);
  const [debit, setDebit] = useState('');
  const [waktu, setWaktu] = useState(waktuLokalSekarang);
  const [catatan, setCatatan] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);

  // Tanpa pilihan, buka sumber yang ditugaskan ke akun ini lebih dulu.
  const sumber = data?.sumber.find((s) => s.id === pilih) ?? data?.sumber.find((s) => bolehIsiSumber(s.id)) ?? data?.sumber[0];
  const semua = useMemo(() => (data && sumber ? [...(data.sumberSebelum ?? []), ...data.sumberInputs].filter((i) => i.sumberId === sumber.id) : []), [data, sumber]);

  const dalamRentang = useMemo(() => {
    const batas = Date.now() - rentang * 86400000;
    return semua.filter((i) => new Date(i.waktu).getTime() >= batas);
  }, [semua, rentang]);
  const labelRentang = RENTANG.find((r) => r.key === rentang)?.label;
  const produksi = useMemo(() => {
    const kini = Date.now();
    return sumber ? produksiSumber(sumber, semua, kini - rentang * 86400000, kini) : null;
  }, [sumber, semua, rentang]);

  if (!data || !sumber || !produksi) {
    return (
      <div className={PAGE}>
        <PageHeader title="Sumber air" />
        <LoadState loading={loading} error={error || (!loading && !sumber ? 'Belum ada sumber. Tambahkan di Master & database, tab Bak, valve & zona.' : null)} />
      </div>
    );
  }

  const terakhir = data.sumberTerakhir.find((i) => i.sumberId === sumber.id) ?? null;
  const sebelumnya = semua.length > 1 && terakhir ? semua[semua.length - (semua[semua.length - 1].id === terakhir.id ? 2 : 1)] : null;
  const st = terakhir ? statusSumber(sumber, terakhir.debit) : null;
  const jadwal = jadwalUkurSumber(semua, sumber.id);
  const umur = terakhir ? umurCatatanSumber(terakhir.waktu, jadwal) : null;
  const bakDiisi = data.bak.filter((b) => sumber.bakIds.includes(b.id));
  const bolehInput = can('in_sumber') && bolehIsiSumber(sumber.id);

  const simpan = async (nilai: string) => {
    if (!/^\d+([.,]\d{1,2})?$/.test(nilai.trim())) return setPesan('Isi debit dengan angka dan maksimal dua desimal.');
    const q = Number(nilai.replace(',', '.'));
    if (!(q >= 0 && q <= 5000)) return setPesan('Isi debit antara 0 dan 5.000 L/detik. Isi 0 kalau sumber mati.');
    const d = new Date(waktu);
    if (Number.isNaN(d.getTime())) return setPesan('Isi waktu catat.');
    if (d.getTime() > Date.now() + 60000) return setPesan('Waktu catat tidak boleh di masa depan.');
    setPesan(null);
    setMenyimpan(true);
    try {
      await kirimDistribusi('sumber', { sumberId: sumber.id, debit: q, waktu: d.toISOString(), catatan });
      setDebit('');
      setCatatan('');
      setWaktu(waktuLokalSekarang());
      toast.success(q === 0 ? 'Tercatat: sumber mati.' : 'Debit tersimpan.');
      await muat();
    } catch (err) {
      setPesan((err as Error).message);
    } finally {
      setMenyimpan(false);
    }
  };

  const ekspor = async () => {
    try {
      const { buatLaporanSumberPdf } = await import('@/services/laporanSpamPdf');
      const n = buatLaporanSumberPdf({ sumber, inputs: semua, mengisi: bakDiisi.map((b) => b.nama), hari: rentang, pencetak: user?.name || 'Petugas' });
      toast.success(n > 0 ? `Laporan PDF dibuat, ${n} catatan debit.` : 'Laporan PDF dibuat, tanpa catatan debit pada periode ini.');
    } catch {
      toast.error('Laporan PDF gagal dibuat. Periksa koneksi lalu coba lagi.');
    }
  };

  return (
    <div className={PAGE}>
      <PageHeader title={sumber.nama} demo={sumber.isDemo}>
        <Button variant="outline" size="sm" onClick={ekspor}>
          <FileDown className="w-3.5 h-3.5" />
          <span>Export PDF {labelRentang}</span>
        </Button>
      </PageHeader>

      {data.sumber.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {data.sumber.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={menyimpan}
              onClick={() => {
                if (sumber.id === s.id) return;
                if ((debit || catatan) && !window.confirm('Pindah sumber dan hapus isian yang belum disimpan?')) return;
                setDebit('');
                setCatatan('');
                setWaktu(waktuLokalSekarang());
                setPesan(null);
                setPilih(s.id);
              }}
              aria-pressed={s.id === sumber.id}
              className={cn(
                'h-9 rounded-lg border px-3 text-[13px] transition-colors',
                s.id === sumber.id
                  ? 'border-[#18181b] bg-[#18181b] font-medium text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border-[#e4e4e7] dark:border-zinc-700 hover:bg-[#f4f4f5] dark:hover:bg-zinc-800',
              )}
            >
              {s.nama}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <div className="min-w-0 space-y-5">
          <section className={cn(PANEL, 'p-5')}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[56px] font-semibold leading-[0.95] tracking-[-0.04em] tabular-nums">
                  {terakhir ? angka(terakhir.debit, 1) : '-'}
                  <span className={cn('ml-1.5 text-[18px] font-medium tracking-normal', MUTED)}>L/detik</span>
                </div>
                <div className="mt-3">{st ? <StatusDot tingkat={st.tingkat} label={st.label} /> : <span className={cn('text-[13px]', MUTED)}>Belum ada catatan</span>}</div>
              </div>
              <div className={cn('text-right text-[12.5px]', MUTED)}>
                {JENIS_SUMBER_LABEL[sumber.jenis]}
                <b className="block text-[18px] font-semibold tabular-nums text-[#18181b] dark:text-zinc-100">{angka(sumber.kapasitas, 1)}</b>
                L/detik kapasitas
              </div>
            </div>
            {terakhir && umur && (
              <p className={cn('mt-2 text-[12.5px]', umur.terlambat ? 'text-[#b45309] dark:text-amber-400' : MUTED)}>
                Diukur {umur.teks} ({waktuTeks(terakhir.waktu)}) oleh {terakhir.isDemo ? 'data contoh' : terakhir.petugas}
                {umur.terlambat ? `. Sudah lewat jadwal ukur (${jadwal.selang === null ? 'dianggap tiap 10 hari' : 'biasanya tiap ' + durasi(jadwal.selang)}), jadi status dan debit ini mungkin tidak lagi sesuai keadaan sekarang` : ''}
              </p>
            )}
            <div className="mx-auto mt-4 max-w-[400px]">
              <SourceVisual jenis={sumber.jenis} debit={terakhir?.debit ?? 0} kapasitas={sumber.kapasitas} warna={st ? TINGKAT_WARNA[st.tingkat] : '#a1a1aa'} />
            </div>
          </section>

          {bolehInput && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void simpan(debit);
              }}
              className={cn(PANEL, 'p-5')}
            >
              <h2 className="text-[14px] font-semibold">Catat debit</h2>
              <div className="mt-4 grid gap-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="sumber-debit" className="text-[12.5px] font-normal">Debit (L/detik)</Label>
                  <Input id="sumber-debit" inputMode="decimal" placeholder="0,0" value={debit} onChange={(e) => setDebit(e.target.value)} className={cn('tabular-nums', FIELD)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sumber-waktu" className="text-[12.5px] font-normal">Waktu catat</Label>
                  <Input id="sumber-waktu" type="datetime-local" max={waktuLokalSekarang()} value={waktu} onChange={(e) => setWaktu(e.target.value)} className={cn('tabular-nums', FIELD)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sumber-catatan" className="text-[12.5px] font-normal">Catatan, opsional</Label>
                  <Input id="sumber-catatan" maxLength={300} placeholder="Misalnya pompa mati atau listrik padam" value={catatan} onChange={(e) => setCatatan(e.target.value)} className={FIELD} />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 md:flex md:items-center">
                <Button type="submit" disabled={menyimpan} className="h-11 text-[15px] md:h-8.5 md:text-[13px]">{menyimpan ? 'Menyimpan…' : 'Simpan debit'}</Button>
                <Button type="button" variant="outline" disabled={menyimpan} onClick={() => void simpan('0')} className="h-11 text-[15px] md:h-8.5 md:text-[13px]">
                  Sumber mati
                </Button>
              </div>
              {pesan && <p role="alert" className="mt-2.5 text-[12.5px] text-[#dc2626]">{pesan}</p>}
              {!pesan && <p className={cn('mt-2.5 text-[12.5px]', MUTED)}>"Sumber mati" mencatat debit 0 pada waktu di atas. Tercatat atas nama {user?.name}.</p>}
            </form>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <section className={cn(PANEL, 'grid grid-cols-2 [&>div]:border-[#f0f0f1] dark:[&>div]:border-zinc-800 [&>div]:border-t [&>div:nth-child(-n+2)]:border-t-0 [&>div:nth-child(even)]:border-l')}>
            <Stat label="Terpakai dari kapasitas" value={terakhir ? angka((terakhir.debit / sumber.kapasitas) * 100, 0) : '-'} unit={terakhir ? '%' : undefined} hint={`dianggap turun di bawah ${sumber.ambangWaspada}%`} />
            <Stat
              label="Perubahan debit"
              value={terakhir && sebelumnya ? bertanda(terakhir.debit - sebelumnya.debit, 1) : '-'}
              unit={terakhir && sebelumnya ? 'L/detik' : undefined}
              hint={sebelumnya ? `dari catatan ${waktuTeks(sebelumnya.waktu)}` : undefined}
            />
            <Stat label="Produksi per hari" value={terakhir ? angka(terakhir.debit * 86.4, 0) : '-'} unit={terakhir ? 'm³' : undefined} hint="perkiraan, kalau debit ini bertahan 24 jam" />
            <Stat label="Mengisi" value={bakDiisi.length > 0 ? bakDiisi.map((b) => b.nama).join(', ') : 'Belum diatur'} hint={bakDiisi.length > 0 ? undefined : 'Atur di Master & database'} />
          </section>

          <section className={cn(PANEL, 'grid grid-cols-2 [&>div]:border-[#f0f0f1] dark:[&>div]:border-zinc-800 [&>div]:border-t [&>div:nth-child(-n+2)]:border-t-0 [&>div:nth-child(even)]:border-l')}>
            <Stat label={'Perkiraan produksi ' + labelRentang} value={angka(produksi.total, 0)} unit="m³" hint={'dari ' + produksi.jumlahCatatan + ' pengukuran debit pada rentang ini'} />
            <Stat label="Debit rata-rata" value={produksi.rata === null ? '-' : angka(produksi.rata, 1)} unit={produksi.rata === null ? undefined : 'L/detik'} hint={produksi.rata === null ? undefined : angka((produksi.rata / sumber.kapasitas) * 100, 0) + '% dari kapasitas'} />
            <Stat label="Sumber mati" value={angka(produksi.jamMati, 1)} unit="jam" hint={produksi.kaliMati + ' kali pada rentang ini'} />
            <Stat label="Jeda pengukuran terpanjang" value={produksi.jedaTerpanjang > 0 ? durasi(produksi.jedaTerpanjang * 3600000) : '-'} hint="tiap debit dianggap bertahan selama jeda ini; makin pendek, makin tepat perkiraannya" />
          </section>

          <section className={cn(PANEL, 'p-5')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[14px] font-semibold">Tren debit</h2>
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
            <div className="mt-4">
              <Tren rows={dalamRentang} kapasitas={sumber.kapasitas} />
            </div>
          </section>
        </div>
      </div>

      <section className={PANEL}>
        <div className="px-5 py-3.5">
          <h2 className="text-[14px] font-semibold">Catatan debit {labelRentang} terakhir</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={ROW}>
                <th className={TH}>Waktu catat</th>
                <th className={cn(TH, 'text-right')}>Debit</th>
                <th className={TH}>Status</th>
                <th className={TH}>Petugas</th>
                <th className={cn(TH, 'hidden sm:table-cell')}>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {[...dalamRentang].reverse().map((r) => {
                const s = statusSumber(sumber, r.debit);
                return (
                  <tr key={r.id} className={ROW}>
                    <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>{waktuTeks(r.waktu)}</td>
                    <td className={cn(TD, 'text-right font-medium tabular-nums')}>{angka(r.debit, 1)} L/detik</td>
                    <td className={TD}><StatusDot tingkat={s.tingkat} label={s.label} /></td>
                    <td className={TD}>{r.isDemo ? <DemoBadge /> : r.petugas}</td>
                    <td className={cn(TD, 'hidden sm:table-cell', MUTED)}>{r.catatan || ''}</td>
                  </tr>
                );
              })}
              {dalamRentang.length === 0 && (
                <tr className={ROW}>
                  <td colSpan={5} className={cn(TD, 'py-8 text-center', MUTED)}>Belum ada catatan debit.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
