import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, X } from 'lucide-react';
import { Link } from 'wouter';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DemoBadge, MUTED, StatusDot } from '@/components/distribusi/parts';
import {
  DistribusiState,
  TINGKAT_LABEL,
  Valve,
  angka,
  kirimDistribusi,
  pelangganValve,
  simulasiValve,
  waktuTeks,
} from '@/lib/distribusi';

export interface ValvePetaDipilih {
  kode: string;
  nama: string;
}

const desimal = (s: string) => (/^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN);
const teks = (n: number) => String(n).replace('.', ',');

/**
 * Panel valve yang diklik di peta: mencatat putaran dan mengandaikan dampaknya ke zona.
 * Selama angka belum disimpan, peta hanya menampilkan pengandaian; tidak ada yang tercatat.
 */
export function PanelValvePeta({
  dipilih,
  valve,
  state,
  jumlahPerWilayah,
  namaWilayah,
  bolehIsi,
  bolehMaster,
  onAndai,
  onTutup,
  onTersimpan,
}: {
  dipilih: ValvePetaDipilih;
  /** Valve Master yang dikaitkan ke kode ini; null bila belum dikaitkan. */
  valve: Valve | null;
  state: DistribusiState;
  jumlahPerWilayah: Map<string, number>;
  namaWilayah: Map<string, string>;
  bolehIsi: boolean;
  bolehMaster: boolean;
  /** Putaran pengandaian untuk pewarnaan peta; null berarti kembali ke catatan tersimpan. */
  onAndai: (andai: Map<number, number> | null) => void;
  onTutup: () => void;
  onTersimpan: () => Promise<void> | void;
}) {
  const tercatat = valve ? (state.valveTerakhir.find((v) => v.valveId === valve.id) ?? null) : null;
  const [isi, setIsi] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);

  useEffect(() => {
    setIsi(tercatat ? teks(tercatat.putaran) : '');
    // Hanya saat valve berganti atau catatannya diperbarui, bukan tiap ketikan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valve?.id, tercatat?.id]);

  const angkaIsi = isi.trim() === '' ? null : desimal(isi);
  const sah = valve !== null && angkaIsi !== null && Number.isFinite(angkaIsi) && angkaIsi >= 0 && angkaIsi <= valve.putaranPenuh;
  const sim = useMemo(() => (valve && sah ? simulasiValve(state, valve, angkaIsi as number) : null), [state, valve, sah, angkaIsi]);
  const berubah = sah && (tercatat === null || tercatat.putaran !== angkaIsi);

  useEffect(() => {
    onAndai(valve && sah && berubah ? new Map([[valve.id, angkaIsi as number]]) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valve?.id, sah, berubah, angkaIsi]);
  useEffect(() => () => onAndai(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const bak = valve ? state.bak.find((b) => b.id === valve.bakId) : undefined;
  const zona = sim?.sesudah.zona ?? (valve ? state.zona.filter((z) => z.valveId === valve.id).map((z) => z.kodeWilayah) : []);
  const hitunganPelanggan = useMemo(
    () => (valve ? pelangganValve(state, jumlahPerWilayah).get(valve.id) : undefined),
    [state, valve, jumlahPerWilayah],
  );
  const pelanggan = hitunganPelanggan?.jumlah ?? 0;

  const simpan = async () => {
    if (!valve || !sah || menyimpan) return;
    setMenyimpan(true);
    try {
      await kirimDistribusi('valve', { waktu: new Date().toISOString(), catatan: 'Dicatat dari peta', items: [{ valveId: valve.id, putaran: angkaIsi }] });
      toast.success(`Putaran ${valve.nama} tersimpan: ${teks(angkaIsi as number)} dari ${teks(valve.putaranPenuh)}.`);
      await onTersimpan();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Putaran gagal disimpan.');
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <section
      aria-label="Putaran valve"
      className="absolute left-3 top-20 z-30 w-[340px] max-w-[calc(100%-1.5rem)] max-h-[calc(100%-6.5rem)] overflow-y-auto rounded-xl border border-[#e5e7eb] bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900 max-sm:top-auto max-sm:bottom-3 max-sm:max-h-[70%]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-[#f0f0f1] px-4 py-3 dark:border-zinc-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[14px] font-semibold">
            <span className="truncate">{valve ? valve.nama : dipilih.nama || 'Valve'}</span>
            {valve?.isDemo && <DemoBadge />}
          </div>
          <div className={cn('mt-0.5 truncate font-mono text-[12px]', MUTED)}>{dipilih.kode}{bak ? ' · ' + bak.nama : ''}</div>
        </div>
        <Button type="button" variant="ghost" size="icon" className="-mr-2 -mt-1 h-8 w-8 shrink-0" aria-label="Tutup panel valve" onClick={onTutup}>
          <X className="h-4 w-4" />
        </Button>
      </header>

      {!valve ? (
        <div className="space-y-2 px-4 py-3.5 text-[13px]">
          <p>Valve ini belum dikaitkan ke valve di Master Distribusi, jadi putarannya belum bisa dicatat atau disimulasikan.</p>
          {bolehMaster ? (
            <p className={MUTED}>
              Isi kode <span className="font-mono">{dipilih.kode}</span> di kolom "Kode valve di peta" pada <Link href="/settings" className="underline underline-offset-2">Master Distribusi</Link>.
            </p>
          ) : (
            <p className={MUTED}>Minta admin mengaitkannya di Master Distribusi.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3.5 px-4 py-3.5">
          <p className={cn('text-[12.5px]', MUTED)}>
            {tercatat
              ? `Tercatat ${teks(tercatat.putaran)} dari ${teks(valve.putaranPenuh)} putaran (${angka((tercatat.putaran / valve.putaranPenuh) * 100, 0)}%), ${waktuTeks(tercatat.waktu)}`
              : `Belum ada catatan putaran. Putaran penuh ${teks(valve.putaranPenuh)}.`}
          </p>

          <div>
            <label htmlFor="putaran-valve-peta" className="text-[12.5px]">Putaran terbuka</label>
            <div className="mt-1.5 flex items-center gap-3">
              <input
                type="range"
                aria-label="Geser putaran"
                min={0}
                max={valve.putaranPenuh}
                step={0.5}
                value={sah ? (angkaIsi as number) : 0}
                onChange={(e) => setIsi(teks(Number(e.target.value)))}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--primary,#2563eb)]"
              />
              <Input
                id="putaran-valve-peta"
                inputMode="decimal"
                value={isi}
                onChange={(e) => setIsi(e.target.value)}
                className="h-9 w-20 text-right tabular-nums"
                aria-invalid={isi.trim() !== '' && !sah}
              />
            </div>
            {isi.trim() !== '' && !sah ? (
              <p className="mt-1.5 text-[12px] text-[#b91c1c] dark:text-red-400">Isi angka antara 0 dan {teks(valve.putaranPenuh)}.</p>
            ) : (
              sim && <p className={cn('mt-1.5 text-[12px] tabular-nums', MUTED)}>Bukaan {angka(sim.sesudah.bukaanPct ?? 0, 0)}%, waspada di bawah {valve.ambangWaspada}%</p>
            )}
          </div>

          {sim && (
            <div className="rounded-lg border border-[#f0f0f1] px-3 py-2.5 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                {berubah && sim.sebelum.tingkat !== sim.sesudah.tingkat && (
                  <>
                    <StatusDot tingkat={sim.sebelum.tingkat} label={TINGKAT_LABEL[sim.sebelum.tingkat]} />
                    <ArrowRight className={cn('h-3.5 w-3.5', MUTED)} aria-hidden />
                  </>
                )}
                <StatusDot tingkat={sim.sesudah.tingkat} label={TINGKAT_LABEL[sim.sesudah.tingkat]} />
              </div>
              <p className="mt-1.5 text-[12.5px]">{sim.sesudah.alasan}</p>
              {hitunganPelanggan?.sumber === 'area' ? (
                <>
                  <p className="mt-2 text-[13px] tabular-nums">
                    <b className="font-semibold">{angka(pelanggan, 0)}</b> pelanggan di dalam <b className="font-semibold">{hitunganPelanggan.areas.length}</b> polygon layanan
                  </p>
                  <p className={cn('mt-0.5 text-[12px]', MUTED)}>
                    {hitunganPelanggan.areas.map((area) => area.nama).join(', ')}
                  </p>
                </>
              ) : zona.length > 0 ? (
                <>
                  <p className="mt-2 text-[13px] tabular-nums">
                    <b className="font-semibold">{angka(pelanggan, 0)}</b> pelanggan di <b className="font-semibold">{zona.length}</b> wilayah
                  </p>
                  <p className={cn('mt-0.5 text-[12px]', MUTED)}>
                    {zona.slice(0, 6).map((k) => namaWilayah.get(k) || k).join(', ')}
                    {zona.length > 6 ? `, dan ${zona.length - 6} lainnya` : ''}
                  </p>
                </>
              ) : (
                <p className={cn('mt-2 text-[12.5px]', MUTED)}>Valve ini belum punya wilayah di Master, jadi pelanggan terdampak belum bisa dihitung.</p>
              )}
            </div>
          )}

          <p className={cn('text-[12px]', berubah ? 'text-[#b45309] dark:text-amber-400' : MUTED)}>
            {berubah ? 'Simulasi, belum disimpan. Warna pelanggan di peta mengikuti angka ini.' : 'Ubah angka untuk melihat dampaknya sebelum disimpan.'}
            {' '}Dihitung dari aturan bukaan valve, bukan hitungan hidrolika.
          </p>

          <div className="flex items-center justify-end gap-2">
            {berubah && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setIsi(tercatat ? teks(tercatat.putaran) : '')}>Batal</Button>
            )}
            {bolehIsi ? (
              <Button type="button" size="sm" disabled={!berubah || menyimpan} onClick={simpan}>{menyimpan ? 'Menyimpan...' : 'Simpan sebagai catatan'}</Button>
            ) : (
              <span className={cn('text-[12px]', MUTED)}>Akun Anda tidak ditugaskan mencatat valve ini.</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
