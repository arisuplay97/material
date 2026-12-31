import { useAuth } from '@/contexts/AuthContext';
import React, { useMemo } from 'react';
import { Link } from 'wouter';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePdamData } from '@/hooks/usePdamData';
import { Button } from '@/components/ui/button';
import { AlurSkema } from '@/components/distribusi/AlurSkema';
import { LoadState, MUTED, PAGE, PANEL, PageHeader, PilihBak } from '@/components/distribusi/parts';
import { adaDataDemo, diagnosaTersimpan, ketidakcocokan, ringkasSemuaBak, useBakTerpilih, useDistribusi } from '@/lib/distribusi';

/** Skema sumber → bak → valve → zona dari catatan tersimpan terakhir. */
export default function AlurDistribusi() {
  const { can, user } = useAuth();
  const { data, loading, error } = useDistribusi(2);
  const { pelanggan } = usePdamData();
  const [bak, pilihBak] = useBakTerpilih(data?.bak);
  const lokasi = useMemo(() => (data ? ringkasSemuaBak(data) : []), [data]);
  const hasil = useMemo(() => (data && bak ? diagnosaTersimpan(data, bak) : null), [data, bak]);
  const selisih = useMemo(() => (data && bak ? ketidakcocokan(data, bak) : null), [data, bak]);
  const jumlahPerWilayah = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of pelanggan) m.set(c.kode_wilayah, (m.get(c.kode_wilayah) || 0) + 1);
    return m;
  }, [pelanggan]);

  if (!data || !bak || !hasil) {
    return (
      <div className={PAGE}>
        <PageHeader title="Alur distribusi" />
        <LoadState loading={loading} error={error || (!loading && !bak ? 'Master bak belum tersedia.' : null)} />
      </div>
    );
  }

  const baca = data.pembacaanTerakhir.find((p) => p.bakId === bak.id) ?? null;

  return (
    <div className={PAGE}>
      <PageHeader title="Alur distribusi" demo={adaDataDemo(data)}>
        <Button asChild variant="outline" size="sm">
          <Link href={'/distribusi/diagnosis?bak=' + bak.id}>Buka diagnosis</Link>
        </Button>
        {!user?.tamu && can('peta') && <Button asChild variant="outline" size="sm">
          <Link href={'/gis?warna=distribusi&bak=' + bak.id}>Lihat di peta</Link>
        </Button>}
      </PageHeader>

      <PilihBak daftar={lokasi} terpilih={bak.id} onPilih={pilihBak} />

      {selisih && (
        <section className={cn(PANEL, 'flex gap-3 px-5 py-4')} role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" strokeWidth={2} />
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold">{selisih.judul}</h2>
            <p className="mt-1 text-[13px] tabular-nums">{selisih.angka}</p>
            <p className={cn('mt-1 text-[12.5px]', MUTED)}>{selisih.periksa}</p>
          </div>
        </section>
      )}

      <AlurSkema
        bakNama={bak.nama}
        bakPersen={baca ? (baca.tinggi / bak.tinggi) * 100 : null}
        tinggi={baca ? baca.tinggi : null}
        bakWaktu={baca?.waktu}
        hasil={hasil}
        pelangganValve={(kode) => kode.reduce((n, k) => n + (jumlahPerWilayah.get(k) || 0), 0)}
      />

      <p className={cn('px-1 text-[12.5px]', MUTED)}>
        Skema ini memakai catatan tersimpan terakhir. Untuk mencoba angka lain atau mencatat tinggi air dan putaran valve, buka Diagnosis distribusi.
      </p>
    </div>
  );
}
