import React, { useMemo, useState } from 'react';
import { Link, useSearch, useLocation } from 'wouter';
import { bacaDraf, skenarioDiagnosis, tulisDraf, type DrafDiagnosis } from '@/lib/drafDiagnosis';
import { dampakUnik, indeksLayanan } from '@/lib/dampakDistribusi';
import { BandingDiagnosis } from '@/components/distribusi/BandingDiagnosis';
import { toast } from 'sonner';
import { Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { usePdamData } from '@/hooks/usePdamData';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PelangganAreaPanel } from '@/components/map/PelangganAreaPanel';
import {
  FIELD,
  LoadState,
  MUTED,
  PAGE,
  PANEL,
  PageHeader,
  PilihBak,
  ROW,
  Stat,
  StatusDot,
  TD,
  TH,
} from '@/components/distribusi/parts';
import {
  TINGKAT_LABEL,
  TINGKAT_WARNA,
  Tingkat,
  adaDataDemo,
  angka,
  type Bak,
  type DistribusiState,
  meterKeCmTeks,
  kirimDistribusi,
  pelangganValve,
  rekomendasi,
  ringkasSemuaBak,
  useBakTerpilih,
  useDistribusi,
  waktuLokalSekarang,
  waktuTeks,
} from '@/lib/distribusi';

const teks = (n: number) => String(n).replace('.', ',');

export default function DiagnosisDistribusi() {
  const { user } = useAuth();
  const { data, loading, error, muat } = useDistribusi(31, true, true);
  const params = new URLSearchParams(useSearch());
  const [, navigasi] = useLocation();
  const [bak, pilih] = useBakTerpilih(data?.bak, Number(params.get('bak')));
  const pilihBak = (id: number) => {
    pilih(id);
    if (params.has('bak')) navigasi('/distribusi/diagnosis?bak=' + id, { replace: true });
  };
  if (!data || !bak || !user)
    return (
      <div className={PAGE}>
        <PageHeader title="Diagnosis distribusi" />
        <LoadState loading={loading} error={error || (!loading && !bak ? 'Master bak belum tersedia.' : null)} />
      </div>
    );
  return <DiagnosisBak key={user.id + '/' + bak.id} {...{ bak, pilihBak, data, muat }} akun={user.id} />;
}

function DiagnosisBak({
  bak,
  pilihBak,
  data,
  muat,
  akun,
}: {
  bak: Bak;
  pilihBak: (id: number) => void;
  data: DistribusiState;
  muat: (paksa?: boolean) => Promise<void>;
  akun: string;
}) {
  const { user, can, bolehIsiBak } = useAuth();
  const { pelanggan, wilayah } = usePdamData();
  const [draf, setDraf] = useState(() => bacaDraf(akun, bak.id));
  const [waktuAwal, setWaktuAwal] = useState(waktuLokalSekarang);
  const waktu = draf.waktu ?? waktuAwal;
  const catatan = draf.catatan ?? '';
  const [sementara, setSementara] = useState(false);
  const simulasi = useMemo(() => skenarioDiagnosis(data, bak, draf), [bak, data, draf]);
  const { tinggi, h, tinggiBerubah, putaran, putaranAngka, valves, valveBerubah, adaPerubahan, salah, sebelum, hasil } =
    simulasi;
  const adaDraf = !!(draf.tinggi !== undefined || Object.keys(draf.putaran).length || catatan || draf.waktu);
  function ubah(v: Partial<DrafDiagnosis> | null) {
    const baru = v ? { ...draf, waktu, ...v } : null;
    setSementara(!tulisDraf(akun, bak.id, baru));
    setDraf(baru ?? { putaran: {} });
    if (!baru) setWaktuAwal(waktuLokalSekarang());
    setPesan(null);
  }
  const [pesan, setPesan] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pelangganValveDipilih, setPelangganValveDipilih] = useState<{ id: number; nama: string } | null>(null);

  const lokasi = useMemo(() => (data ? ringkasSemuaBak(data) : []), [data]);
  const [cari, setCari] = useState('');
  const bacaTerakhir = data?.pembacaanTerakhir.find((p) => p.bakId === bak?.id) ?? null;
  const valveTerakhir = useMemo(() => new Map((data?.valveTerakhir ?? []).map((v) => [v.valveId, v])), [data]);

  const indeks = useMemo(() => indeksLayanan(data, pelanggan), [data, pelanggan]);
  const jumlahPerWilayah = indeks.jumlahWilayah;
  const awal = useMemo(() => dampakUnik(indeks, sebelum.valves), [indeks, sebelum]);
  const akhir = useMemo(() => dampakUnik(indeks, hasil.valves), [indeks, hasil]);
  const total = akhir.jumlah;
  const hitunganPelangganValve = useMemo(
    () => pelangganValve(data ?? { zona: [], areaValve: [], pelangganAreaValve: [] }, jumlahPerWilayah),
    [data, jumlahPerWilayah],
  );
  const namaWilayah = useMemo(() => new Map(wilayah.map((w) => [w.kode, w.nama])), [wilayah]);

  const saran = useMemo(() => {
    if (!data || !bak) return null;
    const baca = data.pembacaan.filter((p) => p.bakId === bak.id);
    const terakhir = baca[baca.length - 1] ?? null;
    const sebelumnya = baca[baca.length - 2] ?? null;
    const tersimpan = new Map<number, number>();
    for (const v of valves) if (valveTerakhir.has(v.id)) tersimpan.set(v.id, valveTerakhir.get(v.id)!.putaran);
    const pelangganPerValve = new Map([...hitunganPelangganValve].map(([id, hitungan]) => [id, hitungan.jumlah]));
    return rekomendasi(bak, terakhir, sebelumnya, valves, tersimpan, pelangganPerValve);
  }, [data, bak, valves, valveTerakhir, hitunganPelangganValve]);

  const bolehBak = can('in_bak') && bolehIsiBak(bak.id);
  const bolehValve = can('in_valve') && bolehIsiBak(bak.id);
  const bolehInput = bolehBak || bolehValve;

  const bolehPeta = can('peta') && !user?.tamu;
  const peta = '/gis?warna=distribusi&bak=' + bak.id + (adaPerubahan ? '&simulasi=1' : '');
  const hakSimpan = (!tinggiBerubah || bolehBak) && (!valveBerubah.length || bolehValve);
  const zonaTerdampak = hasil.valves
    .filter((v) => v.tingkat !== 'normal')
    .flatMap((v) => {
      const hitungan = hitunganPelangganValve.get(v.valve.id);
      const kodeWilayah = new Set(hitungan?.sumber === 'area' ? hitungan.perWilayah.keys() : v.zona);
      return [...kodeWilayah].map((kode) => ({
        kode,
        valve: v.valve.nama,
        valveId: v.valve.id,
        tingkat: v.tingkat,
        sumber: hitungan?.sumber ?? 'wilayah',
        pelanggan: hitungan?.perWilayah.get(kode) ?? 0,
        jumlahWilayah: jumlahPerWilayah.get(kode) ?? 0,
      }));
    })
    .sort((a, b) => b.pelanggan - a.pelanggan);
  const kata = cari.trim().toLowerCase();
  const zonaTampil = kata
    ? zonaTerdampak.filter((z) =>
        (z.kode + ' ' + (namaWilayah.get(z.kode) || '') + ' ' + z.valve).toLowerCase().includes(kata),
      )
    : zonaTerdampak;

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salah) return setPesan(salah);
    if (!hakSimpan || menyimpan) return setPesan('Akun tidak dapat menyimpan perubahan ini.');
    if (!adaPerubahan) return setPesan('Belum ada angka yang berubah dari kondisi tersimpan.');
    const d = new Date(waktu);
    if (Number.isNaN(d.getTime())) return setPesan('Isi waktu input.');
    if (d.getTime() > Date.now() + 60000) return setPesan('Waktu input tidak boleh di masa depan.');
    setPesan(null);
    setMenyimpan(true);
    let bakTersimpan = false;
    try {
      if (tinggiBerubah) {
        await kirimDistribusi('pembacaan', {
          bakId: bak.id,
          tinggi: h,
          tekanan: null,
          waktu: d.toISOString(),
          catatan,
        });
        bakTersimpan = true;
      }
      if (valveBerubah.length > 0) {
        await kirimDistribusi('valve', {
          waktu: d.toISOString(),
          catatan,
          items: valveBerubah.map((v) => ({ valveId: v.id, putaran: putaranAngka.get(v.id) })),
        });
      }
      ubah(null);
      toast.success('Input tersimpan. Peta sebaran ikut diperbarui.');
      await muat(true);
    } catch (err) {
      if (bakTersimpan) {
        // Tinggi air sudah masuk. Muat ulang supaya simpan berikutnya hanya mengirim putaran valve, bukan tinggi air lagi.
        ubah({ tinggi: undefined });
        await muat(true).catch(() => undefined);
        setPesan(
          'Tinggi air sudah tersimpan, tetapi putaran valve belum: ' +
            (err as Error).message +
            ' Tekan Simpan lagi untuk mengirim putaran valve.',
        );
      } else {
        setPesan((err as Error).message);
      }
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <div className={PAGE}>
      <PageHeader title="Diagnosis distribusi" demo={adaDataDemo(data)}>
        <Button asChild variant="outline" size="sm">
          <Link href="/distribusi/alur">Alur distribusi</Link>
        </Button>
        {bolehPeta &&
          (salah || menyimpan ? (
            <Button disabled size="sm">
              Lihat di peta
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link href={peta}>Lihat di peta</Link>
            </Button>
          ))}
      </PageHeader>

      <PilihBak
        daftar={lokasi}
        terpilih={bak.id}
        onPilih={(id) => {
          if (!menyimpan) pilihBak(id);
        }}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(320px,380px)_1fr]">
        <form onSubmit={simpan} className={cn(PANEL, 'p-5 self-start')}>
          <h2 className="text-[14px] font-semibold">Kondisi lapangan</h2>
          <p className={cn('mt-0.5 text-[12.5px]', MUTED)}>
            Ubah tinggi atau putaran untuk simulasi. Hanya tombol Simpan input yang mengirim catatan ke server.
          </p>

          {adaDraf && (
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{sementara ? 'Draf sementara, hilang jika dimuat ulang' : 'Draf tersimpan di tab ini'}</span>
              <button
                className="underline underline-offset-2"
                disabled={menyimpan}
                type="button"
                onClick={() => ubah(null)}
              >
                Buang draf
              </button>
            </div>
          )}
          {salah && (
            <div className="mt-3 text-xs text-amber-700" role="alert">
              {salah} Ringkasan memakai data tersimpan.
            </div>
          )}
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="dx-tinggi" className="text-[12.5px] font-normal">
              Tinggi air {bak.nama} (cm)
            </Label>
            <Input
              id="dx-tinggi"
              inputMode="decimal"
              placeholder="0"
              value={tinggi}
              onChange={(e) => ubah({ tinggi: e.target.value })}
              disabled={!bolehBak || menyimpan}
              className={cn('tabular-nums', FIELD)}
            />
            <p className={cn('text-[12px]', MUTED)}>
              {bacaTerakhir
                ? 'Tersimpan ' + meterKeCmTeks(bacaTerakhir.tinggi) + ' cm, ' + waktuTeks(bacaTerakhir.waktu)
                : 'Belum ada pembacaan tersimpan'}
            </p>
          </div>

          <div className="mt-5 max-h-96 overflow-y-auto border-t pt-4 px-1 space-y-4">
            {hasil.valves.map((r) => {
              const v = r.valve;
              const pct = r?.bukaanPct ?? null;
              return (
                <div key={v.id}>
                  <div className="flex items-end gap-3">
                    <div className="flex-1 space-y-1.5">
                      <Label htmlFor={'dx-valve-' + v.id} className="text-[12.5px] font-normal">
                        {v.nama}
                      </Label>
                      <Input
                        id={'dx-valve-' + v.id}
                        inputMode="decimal"
                        placeholder="0"
                        value={putaran[v.id] ?? ''}
                        onChange={(e) => ubah({ putaran: { ...draf.putaran, [v.id]: e.target.value } })}
                        disabled={!bolehValve || menyimpan}
                        className={cn('tabular-nums', FIELD)}
                      />
                    </div>
                    <div className={cn('pb-3.5 md:pb-2 text-[12.5px] whitespace-nowrap', MUTED)}>
                      dari {angka(v.putaranPenuh, 0)} putaran
                    </div>
                    <div className="w-12 pb-3.5 md:pb-2 text-right text-[13px] font-medium tabular-nums">
                      {pct === null || Number.isNaN(pct) ? '-' : angka(Math.max(0, pct), 0) + '%'}
                    </div>
                  </div>
                  <div className="mt-2 h-1 rounded-full bg-[#f4f4f5] dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: (pct === null || Number.isNaN(pct) ? 0 : Math.max(0, Math.min(100, pct))) + '%',
                        background: TINGKAT_WARNA[r?.tingkat ?? 'normal'],
                      }}
                    />
                  </div>
                </div>
              );
            })}
            {valves.length === 0 && (
              <p className={cn('text-[13px]', MUTED)}>Belum ada valve. Tambahkan di Master &amp; database.</p>
            )}
          </div>

          {bolehInput && (
            <>
              <div className="mt-5 border-t border-[#f0f0f1] dark:border-zinc-800 pt-4 grid gap-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="dx-waktu" className="text-[12.5px] font-normal">
                    Waktu input
                  </Label>
                  <Input
                    disabled={menyimpan}
                    id="dx-waktu"
                    type="datetime-local"
                    max={waktuLokalSekarang()}
                    value={waktu}
                    onChange={(e) => ubah({ waktu: e.target.value })}
                    className={cn('tabular-nums', FIELD)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dx-catatan" className="text-[12.5px] font-normal">
                    Catatan, opsional
                  </Label>
                  <Input
                    disabled={menyimpan}
                    id="dx-catatan"
                    maxLength={300}
                    value={catatan}
                    onChange={(e) => ubah({ catatan: e.target.value })}
                    className={FIELD}
                  />
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2.5 md:flex-row md:items-center md:gap-3">
                <Button
                  type="submit"
                  disabled={menyimpan || !hakSimpan || !!salah}
                  className="h-11 text-[15px] md:h-8.5 md:text-[13px]"
                >
                  {menyimpan ? 'Menyimpan…' : 'Simpan input'}
                </Button>
                {pesan ? (
                  <p role="alert" className="text-[12.5px] text-[#dc2626]">
                    {pesan}
                  </p>
                ) : (
                  <p className={cn('text-[12.5px]', MUTED)}>
                    {adaPerubahan ? 'Simulasi, belum disimpan.' : 'Tercatat atas nama ' + (user?.name ?? '') + '.'}
                  </p>
                )}
              </div>
            </>
          )}
        </form>

        <div className="space-y-5 min-w-0">
          <section
            className={cn(
              PANEL,
              'grid grid-cols-2 xl:grid-cols-4 [&>div]:border-[#f0f0f1] dark:[&>div]:border-zinc-800 [&>div:nth-child(n+3)]:border-t xl:[&>div:nth-child(n+3)]:border-t-0 [&>div:nth-child(even)]:border-l xl:[&>div:not(:first-child)]:border-l',
            )}
          >
            <Stat
              label="Status bak"
              value={
                hasil.bakStatus ? <StatusDot tingkat={hasil.bakStatus.tingkat} label={hasil.bakStatus.label} /> : '-'
              }
              hint={
                h !== null && Number.isFinite(h)
                  ? meterKeCmTeks(h) + ' cm dari ' + meterKeCmTeks(bak.tinggi) + ' cm'
                  : 'Tinggi air belum diisi'
              }
            />
            {(['terganggu', 'waspada', 'normal'] as Tingkat[]).map((t) => (
              <Stat
                key={t}
                label={'Pelanggan ' + TINGKAT_LABEL[t].toLowerCase()}
                value={akhir.lengkap ? angka(total[t], 0) : '—'}
                hint={<StatusDot tingkat={t} label={TINGKAT_LABEL[t]} />}
              />
            ))}
          </section>

          {!akhir.lengkap && <p role="alert">Data pelanggan dalam poligon belum lengkap.</p>}
          {adaPerubahan && !salah && (
            <section className={cn(PANEL, 'p-5')}>
              <h2 className="mb-1 text-sm font-semibold">Dampak simulasi</h2>
              <p className={cn(MUTED, 'mb-4 text-xs')}>
                Pelanggan dihitung sekali. Jika area bertumpuk, berlaku status terberat.
              </p>
              <BandingDiagnosis awal={awal} akhir={akhir} />
            </section>
          )}
          {saran && (
            <section className={PANEL}>
              <div className="px-5 py-3.5 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[14px] font-semibold">
                      Saran putaran valve{adaPerubahan && ' dari data tersimpan'}
                    </h2>
                    <span className="rounded-full border border-[#e4e4e7] dark:border-zinc-700 px-2 py-0.5 text-[11px] font-medium text-[#52525b] dark:text-zinc-300">
                      Saran awal
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] max-w-[70ch]">{saran.ringkas}</p>
                </div>
                {bolehValve && saran.items.some((i) => i.saran !== i.sekarang) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={menyimpan}
                    onClick={() =>
                      ubah({
                        putaran: {
                          ...draf.putaran,
                          ...Object.fromEntries(saran.items.map((i) => [i.valve.id, teks(i.saran)])),
                        },
                      })
                    }
                  >
                    Isi ke form
                  </Button>
                )}
              </div>
              {saran.items.length > 0 && saran.jenis !== 'aman' && (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className={ROW}>
                        <th className={TH}>Valve</th>
                        <th className={cn(TH, 'text-right hidden sm:table-cell')}>Tersimpan</th>
                        <th className={cn(TH, 'text-right')}>Saran</th>
                        <th className={cn(TH, 'text-right')}>Perubahan</th>
                        <th className={cn(TH, 'text-right')}>Pelanggan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {saran.items.map((i) => {
                        const d = i.saran - i.sekarang;
                        return (
                          <tr key={i.valve.id} className={ROW}>
                            <td className={cn(TD, 'font-medium whitespace-nowrap')}>{i.valve.nama}</td>
                            <td
                              className={cn(
                                TD,
                                'text-right tabular-nums whitespace-nowrap hidden sm:table-cell',
                                MUTED,
                              )}
                            >
                              {teks(i.sekarang)} / {angka(i.valve.putaranPenuh, 0)}
                            </td>
                            <td className={cn(TD, 'text-right tabular-nums whitespace-nowrap font-medium')}>
                              {teks(i.saran)} putaran, {angka((i.saran / i.valve.putaranPenuh) * 100, 0)}%
                            </td>
                            <td className={cn(TD, 'text-right tabular-nums whitespace-nowrap', d === 0 && MUTED)}>
                              {d === 0 ? 'Tetap' : (d > 0 ? '+' : '−') + teks(Math.abs(d))}
                            </td>
                            <td className={cn(TD, 'text-right tabular-nums')}>{angka(i.pelanggan, 0)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className={cn('px-5 py-3 text-[12.5px] border-t border-[#f0f0f1] dark:border-zinc-800', MUTED)}>
                Dihitung dari laju bersih dua pembacaan terakhir yang tersimpan dan target tahan{' '}
                {angka(bak.targetTahan, 0)} jam, bukan dari debit tiap valve. Putaran dianggap sebanding dengan aliran,
                jadi cek ulang tinggi bak sekitar 1 jam setelah valve diubah.
              </p>
            </section>
          )}

          <section className={PANEL}>
            <div className="px-5 py-3.5">
              <h2 className="text-[14px] font-semibold">Dampak per valve</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className={ROW}>
                    <th className={TH}>Valve</th>
                    <th className={cn(TH, 'text-right')}>Bukaan</th>
                    <th className={TH}>Status zona</th>
                    <th className={cn(TH, 'hidden sm:table-cell')}>Penyebab</th>
                    <th className={cn(TH, 'text-right hidden sm:table-cell')}>Wilayah</th>
                    <th className={cn(TH, 'text-right')}>Pelanggan</th>
                    <th className={TH}>Daftar</th>
                  </tr>
                </thead>
                <tbody>
                  {hasil.valves.map((r) => {
                    const hitungan = hitunganPelangganValve.get(r.valve.id) ?? {
                      sumber: 'wilayah' as const,
                      jumlah: 0,
                      perWilayah: new Map<string, number>(),
                      areas: [],
                    };
                    return (
                      <tr key={r.valve.id} className={ROW}>
                        <td className={cn(TD, 'font-medium whitespace-nowrap')}>
                          {bolehPeta && !salah && !menyimpan ? (
                            <Link className="underline underline-offset-4" href={peta + '&valve=' + r.valve.id}>
                              {r.valve.nama}
                            </Link>
                          ) : (
                            r.valve.nama
                          )}
                        </td>
                        <td className={cn(TD, 'text-right tabular-nums whitespace-nowrap')}>
                          {r.bukaanPct === null || Number.isNaN(r.bukaanPct)
                            ? '-'
                            : angka(r.putaran ?? 0, 1).replace(',0', '') +
                              ' / ' +
                              angka(r.valve.putaranPenuh, 0) +
                              ', ' +
                              angka(Math.max(0, r.bukaanPct), 0) +
                              '%'}
                        </td>
                        <td className={TD}>
                          <StatusDot tingkat={r.tingkat} label={TINGKAT_LABEL[r.tingkat]} />
                        </td>
                        <td className={cn(TD, 'hidden sm:table-cell', MUTED)}>{r.alasan}</td>
                        <td className={cn(TD, 'text-right tabular-nums hidden sm:table-cell')}>
                          {hitungan.sumber === 'area' ? hitungan.perWilayah.size : r.zona.length}
                        </td>
                        <td className={cn(TD, 'text-right tabular-nums font-medium')}>
                          {angka(hitungan.jumlah, 0)}
                          <div className={cn('text-[11px] font-normal', MUTED)}>
                            {hitungan.sumber === 'area' ? 'dari polygon' : 'perkiraan wilayah'}
                          </div>
                        </td>
                        <td className={TD}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 gap-1 px-2 text-[11px]"
                            disabled={hitungan.jumlah === 0}
                            onClick={() => setPelangganValveDipilih({ id: r.valve.id, nama: r.valve.nama })}
                          >
                            <Users className="h-3.5 w-3.5" />
                            Lihat
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className={PANEL}>
            <div className="px-5 py-3.5 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold">Wilayah terdampak di {bak.nama}</h2>
                <p className={cn('mt-0.5 text-[12.5px]', MUTED)}>
                  Valve dengan polygon dihitung dari pelanggan di dalam polygon layanan; tanpa polygon, seluruh
                  pelanggan dalam kode wilayah dianggap terdampak.
                </p>
              </div>
              {zonaTerdampak.length > 5 && (
                <Input
                  type="search"
                  aria-label="Cari wilayah terdampak"
                  placeholder="Cari kode, wilayah, atau valve"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  className={cn('w-full sm:w-64', FIELD)}
                />
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className={ROW}>
                    <th className={TH}>Kode</th>
                    <th className={TH}>Wilayah</th>
                    <th className={TH}>Valve</th>
                    <th className={TH}>Status</th>
                    <th className={cn(TH, 'text-right')}>Pelanggan</th>
                  </tr>
                </thead>
                <tbody>
                  {zonaTampil.map((z) => (
                    <tr key={`${z.valveId}:${z.kode}`} className={ROW}>
                      <td className={cn(TD, 'tabular-nums')}>{z.kode}</td>
                      <td className={TD}>{namaWilayah.get(z.kode) || '-'}</td>
                      <td className={cn(TD, MUTED)}>{z.valve}</td>
                      <td className={TD}>
                        <StatusDot tingkat={z.tingkat} label={TINGKAT_LABEL[z.tingkat]} />
                      </td>
                      <td className={cn(TD, 'text-right tabular-nums font-medium')}>
                        {angka(z.pelanggan, 0)}
                        {z.sumber === 'area' ? ` dari ${angka(z.jumlahWilayah, 0)}` : ''}
                      </td>
                    </tr>
                  ))}
                  {zonaTampil.length === 0 && (
                    <tr className={ROW}>
                      <td colSpan={5} className={cn(TD, 'py-8 text-center', MUTED)}>
                        {kata
                          ? 'Tidak ada wilayah yang cocok dengan pencarian.'
                          : 'Tidak ada wilayah terdampak pada kondisi ini.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
      {pelangganValveDipilih && (
        <PelangganAreaPanel
          sumber={{ type: 'valve', ...pelangganValveDipilih }}
          onClose={() => setPelangganValveDipilih(null)}
        />
      )}
    </div>
  );
}
