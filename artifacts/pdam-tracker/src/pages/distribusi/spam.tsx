import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { toast } from 'sonner';
import { AlertTriangle, Check, FileDown, Minus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { usePdamData } from '@/hooks/usePdamData';
import { Button } from '@/components/ui/button';
import { TrenHuluHilir, TrenProduksi } from '@/components/distribusi/TrenSpam';
import { DemoBadge, LoadState, MUTED, PAGE, PANEL, PageHeader, ROW, Stat, StatusDot, TD, TH } from '@/components/distribusi/parts';
import {
  volumeBak,
  JENIS_SUMBER_LABEL,
  TINGKAT_LABEL,
  TINGKAT_WARNA,
  Tingkat,
  angka,
  meterKeCmTeks,
  daftarSpam,
  diagnosaTersimpan,
  jadwalUkurSumber,
  pelangganValve,
  produksiSumber,
  statusBak,
  statusSumber,
  umurCatatanSumber,
  useDistribusi,
  waktuTeks,
} from '@/lib/distribusi';

const RENTANG = [
  { key: 7, label: '7 hari' },
  { key: 30, label: '30 hari' },
  { key: 90, label: '90 hari' },
  { key: 365, label: '1 tahun' },
];

const KUNCI = 'pdam_dist_spam_terpilih';
const IKON = { normal: Check, waspada: AlertTriangle, terganggu: X } as const;
const SELECT =
  'h-8.5 rounded-md border border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-[13px] outline-none focus:border-[#1368f6]';

function Tanda({ tingkat }: { tingkat: Tingkat | null }) {
  const Ikon = tingkat ? IKON[tingkat] : Minus;
  return <Ikon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} style={{ color: tingkat ? TINGKAT_WARNA[tingkat] : '#a1a1aa' }} aria-hidden />;
}

const Kosong = ({ children }: { children: React.ReactNode }) => <span className={MUTED}>{children}</span>;

/** Satu SPAM utuh: sumber, bak, valve, dan zonanya, dengan laporan PDF untuk seluruh sistem. */
export default function HalamanSpam() {
  const { user, can } = useAuth();
  const [rentang, setRentang] = useState(30);
  const { data, loading, error } = useDistribusi(rentang + 1);
  const { pelanggan } = usePdamData();
  const [pilih, setPilih] = useState<string | null>(() => {
    try {
      return localStorage.getItem(KUNCI);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (pilih !== null) localStorage.setItem(KUNCI, pilih);
    } catch {
      /* penyimpanan lokal tidak tersedia */
    }
  }, [pilih]);

  const semua = useMemo(() => (data ? daftarSpam(data) : []), [data]);
  const spam = semua.find((s) => s.kunci === pilih) ?? semua[0];
  const jumlahPerWilayah = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of pelanggan) m.set(c.kode_wilayah, (m.get(c.kode_wilayah) || 0) + 1);
    return m;
  }, [pelanggan]);
  const pelangganPerValve = useMemo(
    () => pelangganValve(data ?? { zona: [], areaValve: [], pelangganAreaValve: [] }, jumlahPerWilayah),
    [data, jumlahPerWilayah],
  );

  const isi = useMemo(() => {
    if (!data || !spam) return null;
    const kini = Date.now();
    const awal = kini - rentang * 86400000;
    const valves = spam.lokasi.flatMap((l) => diagnosaTersimpan(data, l.bak).valves.map((v) => ({ bak: l.bak, v })));
    const produksi = spam.sumber.map((s) => ({ s, p: produksiSumber(s, [...(data.sumberSebelum ?? []), ...data.sumberInputs], awal, kini) }));
    return { valves, produksi, awal, kini, kode: valves.flatMap((x) => x.v.zona) };
  }, [data, spam, rentang]);

  if (!data || !spam || !isi) {
    return (
      <div className={PAGE}>
        <PageHeader title="SPAM" />
        <LoadState loading={loading} error={error || (!loading && !spam ? 'Master bak belum tersedia.' : null)} />
      </div>
    );
  }

  const hitung = (kode: string[]) => kode.reduce((n, k) => n + (jumlahPerWilayah.get(k) || 0), 0);
  const totalProduksi = isi.produksi.reduce((n, x) => n + x.p.total, 0);
  const jamMati = isi.produksi.reduce((n, x) => n + x.p.jamMati, 0);
  const jumlahUkur = isi.produksi.reduce((n, x) => n + x.p.jumlahCatatan, 0);
  const labelRentang = RENTANG.find((r) => r.key === rentang)?.label;
  const namaBak = new Map(data.bak.map((b) => [b.id, b.nama]));
  const bakSpam = new Set(spam.lokasi.map((l) => l.bak.id));
  const masalah = spam.lokasi.map((l) => (l.masalah ? l.bak.nama + ': ' + l.masalah : '')).filter(Boolean);

  const ekspor = async () => {
    try {
      const { buatLaporanSpamPdf } = await import('@/services/laporanSpamPdf');
      buatLaporanSpamPdf({ spam, state: data, hari: rentang, pencetak: user?.name || 'Petugas', pelangganPerWilayah: pelanggan.length > 0 ? jumlahPerWilayah : undefined });
      toast.success('Laporan PDF ' + spam.nama + ' dibuat.');
    } catch {
      toast.error('Laporan PDF gagal dibuat. Periksa koneksi lalu coba lagi.');
    }
  };

  return (
    <div className={PAGE}>
      <PageHeader title={spam.nama} demo={spam.isDemo}>
        <select aria-label="Rentang laporan" value={rentang} onChange={(e) => setRentang(Number(e.target.value))} className={SELECT}>
          {RENTANG.map((r) => (
            <option key={r.key} value={r.key}>{r.label}</option>
          ))}
        </select>
        <Button variant="outline" size="sm" onClick={ekspor}>
          <FileDown className="w-3.5 h-3.5" />
          <span>Export PDF</span>
        </Button>
      </PageHeader>

      {semua.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Pilih SPAM">
          {semua.map((s) => (
            <button
              key={s.kunci}
              type="button"
              role="tab"
              aria-selected={s.kunci === spam.kunci}
              onClick={() => setPilih(s.kunci)}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors',
                s.kunci === spam.kunci
                  ? 'border-[#18181b] dark:border-zinc-200 bg-white dark:bg-zinc-900 font-medium'
                  : 'border-[#e5e7eb] dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-[#fafafa] dark:hover:bg-zinc-800/60',
              )}
            >
              <Tanda tingkat={s.tingkat} />
              <span>{s.nama}</span>
              <span className={cn('tabular-nums', MUTED)}>{s.lokasi.length} bak</span>
            </button>
          ))}
        </div>
      )}

      {!spam.bernama && (
        <p className={cn('px-1 text-[12.5px]', MUTED)}>
          Bak di bawah ini belum diberi nama SPAM. Isi Nama SPAM di{' '}
          <Link href="/settings" className="underline underline-offset-2">Master &amp; database</Link>, tab Bak, valve &amp; zona.
        </p>
      )}

      <section className={cn(PANEL, 'grid grid-cols-2 lg:grid-cols-4 [&>div]:border-[#f0f0f1] dark:[&>div]:border-zinc-800 [&>div]:border-t [&>div:nth-child(-n+2)]:border-t-0 lg:[&>div]:border-t-0 [&>div:nth-child(even)]:border-l lg:[&>div+div]:border-l')}>
        <Stat
          label="Kondisi sekarang"
          value={<span className="inline-flex items-center gap-2"><Tanda tingkat={spam.tingkat} />{spam.tingkat ? TINGKAT_LABEL[spam.tingkat] : 'Belum dicatat'}</span>}
          hint={masalah.length > 0 ? masalah.join('; ') : spam.tingkat ? 'menurut catatan terakhir' : undefined}
        />
        <Stat label={'Perkiraan produksi ' + labelRentang} value={angka(totalProduksi, 0)} unit="m³" hint={'dari ' + jumlahUkur + ' pengukuran debit' + (jamMati > 0 ? '; sumber mati total ' + angka(jamMati, 1) + ' jam' : '')} />
        <Stat label="Sumber, bak, valve" value={spam.sumber.length + ' · ' + spam.lokasi.length + ' · ' + isi.valves.length} />
        <Stat label="Pelanggan dilayani" value={angka(hitung(isi.kode), 0)} hint={isi.kode.length + ' kode wilayah'} />
      </section>

      <section className={PANEL}>
        <TrenHuluHilir state={data} sumber={spam.sumber} bak={spam.lokasi.map((l) => l.bak)} awal={isi.awal} akhir={isi.kini} />
      </section>

      {spam.sumber.length > 0 && (
        <section className={PANEL}>
          <TrenProduksi produksi={isi.produksi} awal={isi.awal} akhir={isi.kini} />
        </section>
      )}

      <section className={PANEL}>
        <h2 className="px-5 py-3.5 text-[14px] font-semibold">Sumber</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={ROW}>
                <th className={TH}>Sumber</th>
                <th className={cn(TH, 'text-right')}>Debit terakhir</th>
                <th className={TH}>Status</th>
                <th className={cn(TH, 'text-right')}>Perkiraan produksi {labelRentang}</th>
                <th className={cn(TH, 'text-right')}>Rata-rata</th>
                <th className={TH}>Mati</th>
                <th className={TH}>Mengisi</th>
              </tr>
            </thead>
            <tbody>
              {isi.produksi.length === 0 && (
                <tr className={ROW}><td colSpan={7} className={cn(TD, 'py-6 text-center', MUTED)}>Belum ada sumber yang dipasang ke bak SPAM ini.</td></tr>
              )}
              {isi.produksi.map(({ s, p }) => {
                const t = data.sumberTerakhir.find((i) => i.sumberId === s.id);
                const st = t ? statusSumber(s, t.debit) : null;
                const umur = t ? umurCatatanSumber(t.waktu, jadwalUkurSumber(data.sumberInputs, s.id)) : null;
                return (
                  <tr key={s.id} className={ROW}>
                    <td className={TD}>
                      <div className="flex items-center gap-2 font-medium">{s.nama}{s.isDemo && <DemoBadge />}</div>
                      <div className={cn('text-[12px]', MUTED)}>{JENIS_SUMBER_LABEL[s.jenis]} · kapasitas {angka(s.kapasitas, 1)} L/detik</div>
                    </td>
                    <td className={cn(TD, 'text-right tabular-nums')}>
                      {t && umur ? <>{angka(t.debit, 1)} L/detik<div className={cn('text-[12px]', umur.terlambat ? 'text-[#b45309] dark:text-amber-400' : MUTED)} title={waktuTeks(t.waktu)}>diukur {umur.teks}{umur.terlambat ? ', lewat jadwal' : ''}</div></> : <Kosong>Belum dicatat</Kosong>}
                    </td>
                    <td className={TD}>{st ? <StatusDot tingkat={st.tingkat} label={st.label} /> : <Kosong>-</Kosong>}</td>
                    <td className={cn(TD, 'text-right tabular-nums')}>{angka(p.total, 0)} m³<div className={cn('text-[12px]', MUTED)}>{p.jumlahCatatan} pengukuran</div></td>
                    <td className={cn(TD, 'text-right tabular-nums')}>{p.rata === null ? '-' : angka(p.rata, 1) + ' L/detik'}</td>
                    <td className={cn(TD, 'tabular-nums')}>{p.kaliMati > 0 || p.jamMati > 0 ? p.kaliMati + ' kali, ' + angka(p.jamMati, 1) + ' jam' : <Kosong>Tidak pernah</Kosong>}</td>
                    <td className={TD}>{s.bakIds.map((id) => (namaBak.get(id) ?? '-') + (bakSpam.has(id) ? '' : ' (SPAM lain)')).join(', ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={PANEL}>
        <h2 className="px-5 py-3.5 text-[14px] font-semibold">Bak</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={ROW}>
                <th className={TH}>Bak</th>
                <th className={cn(TH, 'text-right')}>Tinggi air</th>
                <th className={cn(TH, 'text-right')}>Isi</th>
                <th className={cn(TH, 'text-right')}>Volume</th>
                <th className={TH}>Status</th>
                <th className={TH}>Dibaca</th>
              </tr>
            </thead>
            <tbody>
              {spam.lokasi.map((l) => {
                const st = l.baca ? statusBak(l.bak, l.baca.tinggi) : null;
                return (
                  <tr key={l.bak.id} className={ROW}>
                    <td className={TD}><div className="flex items-center gap-2 font-medium">{l.bak.nama}{l.bak.isDemo && <DemoBadge />}</div></td>
                    <td className={cn(TD, 'text-right tabular-nums')}>{l.baca ? meterKeCmTeks(l.baca.tinggi) + ' cm' : '-'}</td>
                    <td className={cn(TD, 'text-right tabular-nums')}>{l.persen === null ? '-' : angka(l.persen, 0) + '%'}</td>
                    <td className={cn(TD, 'text-right tabular-nums')}>{l.baca && l.baca.tinggi <= l.bak.tinggi ? volumeBak(l.bak, l.baca.tinggi) + ' m³' : '-'}</td>
                    <td className={TD}>{st ? <StatusDot tingkat={st.tingkat} label={st.label} /> : <Kosong>Belum dicatat</Kosong>}</td>
                    <td className={cn(TD, 'tabular-nums', MUTED)}>{l.baca ? waktuTeks(l.baca.waktu) : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={PANEL}>
        <h2 className="px-5 py-3.5 text-[14px] font-semibold">Valve dan zona</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={ROW}>
                <th className={TH}>Valve</th>
                <th className={cn(TH, 'text-right')}>Putaran</th>
                <th className={cn(TH, 'text-right')}>Bukaan</th>
                <th className={TH}>Kondisi zona</th>
                <th className={cn(TH, 'text-right')}>Kode wilayah</th>
                <th className={cn(TH, 'text-right')}>Pelanggan</th>
              </tr>
            </thead>
            <tbody>
              {isi.valves.length === 0 && (
                <tr className={ROW}><td colSpan={6} className={cn(TD, 'py-6 text-center', MUTED)}>Belum ada valve di SPAM ini.</td></tr>
              )}
              {isi.valves.map(({ bak, v }) => (
                <tr key={v.valve.id} className={ROW}>
                  <td className={TD}>
                    <div className="flex items-center gap-2 font-medium">{v.valve.nama}{v.valve.isDemo && <DemoBadge />}</div>
                    {spam.lokasi.length > 1 && <div className={cn('text-[12px]', MUTED)}>{bak.nama}</div>}
                  </td>
                  <td className={cn(TD, 'text-right tabular-nums')}>{v.putaran === null ? '-' : angka(v.putaran, 1) + ' dari ' + angka(v.valve.putaranPenuh, 1)}</td>
                  <td className={cn(TD, 'text-right tabular-nums')}>{v.bukaanPct === null ? '-' : angka(v.bukaanPct, 0) + '%'}</td>
                  <td className={TD}>
                    {v.putaran === null && v.tingkat === 'normal' ? <Kosong>Belum dicatat</Kosong> : <StatusDot tingkat={v.tingkat} label={TINGKAT_LABEL[v.tingkat]} />}
                    {v.alasan && <div className={cn('text-[12px]', MUTED)}>{v.alasan}</div>}
                  </td>
                  <td className={cn(TD, 'text-right tabular-nums')}>{v.zona.length}</td>
                  <td className={cn(TD, 'text-right tabular-nums')}>{angka(pelangganPerValve.get(v.valve.id)?.jumlah ?? 0, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className={cn('px-1 text-[12.5px]', MUTED)}>
        Kondisi memakai catatan terakhir. Produksi adalah perkiraan: debit sumber diukur sekitar tiga kali sebulan, dan tiap debit dianggap bertahan sampai pengukuran berikutnya.
        {can('master') ? ' Nama SPAM, sumber, bak, dan valve diatur di Master & database.' : ''}
      </p>
    </div>
  );
}
