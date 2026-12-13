import { useMemo, useState } from 'react';
import { FileText, GitCompareArrows, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePdamData } from '@/hooks/usePdamData';
import { bandingkanProgres, LABEL_ALASAN_BERSIH, type AlasanBersih, type BarisProgres, type HasilProgres } from '@/lib/progres';
import { cariTitikDobel, ringkasDobel } from '@/lib/titikDobel';
import { cn } from '@/lib/utils';
import { generateLaporanProgresPdf, type KeteranganSnapshot } from '@/services/laporanProgresPdf';
import { kecamatanName, pdamService } from '@/services/pdamDataService';
import { analyzeSpatialOutliersDbscanKnn, isEstimatedPoint } from '@/services/spatialOutlierService';
import type { Pelanggan, UploadSnapshot, WilayahAcuan } from '@/types/pdam';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wilayah: WilayahAcuan[];
  distanceThreshold: number;
  dbscanEpsMeters: number;
  knnK: number;
  auditorName: string;
  auditorRole: string;
}

interface Perbandingan {
  hasil: HasilProgres;
  lama: KeteranganSnapshot;
  baru: KeteranganSnapshot;
}

const angka = (n: number) => n.toLocaleString('id-ID');
const selisih = (n: number) => (n > 0 ? `+${angka(n)}` : n < 0 ? `-${angka(-n)}` : '0');
const tanggal = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Makassar',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const labelSnapshot = (s: UploadSnapshot) => `${s.filename} · ${tanggal(s.uploaded_at)} · ${angka(s.total_rows)} baris`;
const jeda = () => new Promise((r) => setTimeout(r, 30));

const SEL = 'py-2 px-3 text-right tabular-nums';
const KEPALA = 'py-2 px-3 font-medium text-right';

export function LaporanProgres({ open, onOpenChange, wilayah, distanceThreshold, dbscanEpsMeters, knnK, auditorName, auditorRole }: Props) {
  const { snapshots, activeSnapshot } = usePdamData();
  const pilihan = useMemo(
    () => snapshots.filter((s) => !s.is_demo).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at)),
    [snapshots],
  );
  const [idLama, setIdLama] = useState('');
  const [idBaru, setIdBaru] = useState('');
  const [tahap, setTahap] = useState('');
  const [perbandingan, setPerbandingan] = useState<Perbandingan | null>(null);

  const baruTerpilih = idBaru || activeSnapshot?.id || '';
  const lamaTerpilih = idLama || pilihan.find((s) => s.id !== baruTerpilih)?.id || '';

  const analisis = (data: Pelanggan[]): BarisProgres[] =>
    analyzeSpatialOutliersDbscanKnn(data, wilayah, {
      dbscanEpsMeters,
      dbscanMinPts: 4,
      knnK,
      knnMaxRadiusMeters: Math.max(1200, dbscanEpsMeters * 3),
    }).items.map((p) => ({
      kode_pelanggan: p.kode_pelanggan,
      nama_pelanggan: p.nama_pelanggan,
      kode_kecamatan: p.kode_kecamatan,
      kode_wilayah: p.kode_wilayah,
      latitude: p.latitude,
      longitude: p.longitude,
      anomali: p.isWrongDekade
        ? 'beda_dekade'
        : !isEstimatedPoint(p) && p.dbscanStatus !== 'inlier' && p.distanceToCenter >= distanceThreshold
          ? 'mencar'
          : null,
    }));

  const keterangan = (s: UploadSnapshot, data: Pelanggan[]): KeteranganSnapshot => {
    const dobel = ringkasDobel(cariTitikDobel(data));
    return { nama: s.filename, tanggal: tanggal(s.uploaded_at), titikDobel: dobel.kelompok, pelangganDobel: dobel.pelanggan };
  };

  const bandingkan = async () => {
    const lama = pilihan.find((s) => s.id === lamaTerpilih);
    const baru = pilihan.find((s) => s.id === baruTerpilih);
    if (!lama || !baru) return;
    setPerbandingan(null);
    try {
      setTahap('Membaca arsip di perangkat ini');
      const [dataLama, dataBaru] = await Promise.all([pdamService.readSnapshotData(lama.id), pdamService.readSnapshotData(baru.id)]);
      const hilang = !dataLama ? lama : !dataBaru ? baru : null;
      if (!dataLama || !dataBaru) {
        toast.error(`Arsip "${hilang?.filename}" tidak tersimpan di perangkat ini. Buka dari perangkat yang mengunggahnya.`, {
          duration: 8000,
        });
        return;
      }
      setTahap(`Menganalisis data pembanding (${angka(dataLama.length)} pelanggan)`);
      await jeda();
      const barisLama = analisis(dataLama);
      setTahap(`Menganalisis data terbaru (${angka(dataBaru.length)} pelanggan)`);
      await jeda();
      const barisBaru = analisis(dataBaru);
      setPerbandingan({
        hasil: bandingkanProgres(barisLama, barisBaru),
        lama: keterangan(lama, dataLama),
        baru: keterangan(baru, dataBaru),
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membandingkan data.');
    } finally {
      setTahap('');
    }
  };

  const cetak = () => {
    if (!perbandingan) return;
    try {
      generateLaporanProgresPdf({ ...perbandingan, distanceThreshold, dbscanEpsMeters, knnK, auditorName, auditorRole });
      toast.success('Laporan progres berhasil diunduh.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat dokumen PDF.');
    }
  };

  const h = perbandingan?.hasil;
  const sibuk = tahap !== '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl gap-5">
        <DialogHeader>
          <DialogTitle>Laporan progres</DialogTitle>
          <DialogDescription>
            Membandingkan temuan dua versi data dari arsip di perangkat ini. Data aktif dan data cloud tidak diubah.
          </DialogDescription>
        </DialogHeader>

        {pilihan.length < 2 ? (
          <p className="rounded-lg border border-dashed border-[#e4e4e7] dark:border-zinc-700 px-4 py-6 text-center text-[13px] text-[#52525b] dark:text-zinc-400">
            Perangkat ini baru menyimpan satu versi data. Perbandingan bisa dibuat setelah ada unggahan berikutnya.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <PilihSnapshot label="Data pembanding" nilai={lamaTerpilih} pilihan={pilihan} onChange={setIdLama} />
            <PilihSnapshot label="Data terbaru" nilai={baruTerpilih} pilihan={pilihan} onChange={setIdBaru} />
            <Button size="sm" className="h-9" onClick={bandingkan} disabled={sibuk || !lamaTerpilih || lamaTerpilih === baruTerpilih}>
              {sibuk ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <GitCompareArrows className="w-3.5 h-3.5" />}
              <span>Bandingkan</span>
            </Button>
          </div>
        )}

        {sibuk && <p className="text-[12.5px] text-[#52525b] dark:text-zinc-400">{tahap}…</p>}

        {h && perbandingan && (
          <div className="space-y-5">
            <Tabel
              kepala={['', 'Pembanding', 'Terbaru', 'Selisih']}
              baris={[
                ['Pelanggan dianalisis', h.lama.pelanggan, h.baru.pelanggan],
                ['Beda dekade', h.lama.bedaDekade, h.baru.bedaDekade],
                ['Titik mencar', h.lama.mencar, h.baru.mencar],
                ['Total anomali', h.lama.anomali, h.baru.anomali],
                ['Pelanggan di titik dobel', perbandingan.lama.pelangganDobel, perbandingan.baru.pelangganDobel],
              ].map(([l, a, b]) => [l as string, angka(a as number), angka(b as number), selisih((b as number) - (a as number))])}
              tebal={3}
            />

            <div>
              <h3 className="mb-2 text-[13px] font-semibold text-[#18181b] dark:text-zinc-100">Progres pada pelanggan yang sama</h3>
              <Tabel
                kepala={['', 'Jumlah']}
                baris={[
                  ['Anomali pada data pembanding', angka(h.lama.anomali)],
                  ['Pelanggannya sudah tidak ada di data terbaru', angka(h.anomaliPelangganHilang)],
                  ['Masih anomali', angka(h.masihAnomali)],
                  ['Sudah tidak anomali', angka(h.bersih)],
                  ...(Object.keys(LABEL_ALASAN_BERSIH) as AlasanBersih[]).map((a) => [LABEL_ALASAN_BERSIH[a], angka(h.bersihPerAlasan[a])]),
                  ['Anomali baru dari pelanggan lama', angka(h.anomaliBaruDariTetap)],
                  [`Anomali dari ${angka(h.pelangganBaru)} pelanggan baru`, angka(h.anomaliPelangganBaru)],
                  ['Anomali pada data terbaru', angka(h.baru.anomali)],
                ]}
                tebal={0}
                menjorok={[1, 2, 3, 4, 5, 6, 7]}
                menjorokDalam={[4, 5, 6, 7]}
              />
              <p className="mt-2 text-[12px] text-[#52525b] dark:text-zinc-400">
                Dari {angka(h.pelangganTetap)} pelanggan yang ada di kedua data, kode dekade diubah pada {angka(h.dekadeDiubah)} pelanggan dan
                titik lokasi diubah pada {angka(h.titikDiubah)} pelanggan.
              </p>
            </div>

            {h.perKecamatan.length > 0 && (
              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-[#18181b] dark:text-zinc-100">Anomali per kecamatan</h3>
                <Tabel
                  kepala={['Kecamatan', 'Pembanding', 'Terbaru', 'Selisih', 'Sudah tidak anomali', 'Dari pelanggan baru']}
                  baris={h.perKecamatan.map((k) => [
                    kecamatanName(k.kode_kecamatan),
                    angka(k.anomaliLama),
                    angka(k.anomaliBaru),
                    selisih(k.anomaliBaru - k.anomaliLama),
                    angka(k.bersih),
                    angka(k.dariPelangganBaru),
                  ])}
                />
              </div>
            )}

            <div className="flex justify-end">
              <Button size="sm" onClick={cetak}>
                <FileText className="w-3.5 h-3.5" />
                <span>Cetak PDF</span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PilihSnapshot({
  label,
  nilai,
  pilihan,
  onChange,
}: {
  label: string;
  nilai: string;
  pilihan: UploadSnapshot[];
  onChange: (id: string) => void;
}) {
  return (
    <label className="grid gap-1.5 min-w-0">
      <span className="text-[12px] font-medium text-[#52525b] dark:text-zinc-400">{label}</span>
      <Select value={nilai} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-full min-w-0 text-[12.5px] [&>span]:min-w-0 [&>span]:truncate">
          <SelectValue placeholder="Pilih versi data" />
        </SelectTrigger>
        <SelectContent className="z-[2100]">
          {pilihan.map((s) => (
            <SelectItem key={s.id} value={s.id} className="text-[12.5px]">
              {labelSnapshot(s)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

function Tabel({
  kepala,
  baris,
  tebal,
  menjorok = [],
  menjorokDalam = [],
}: {
  kepala: string[];
  baris: string[][];
  tebal?: number;
  menjorok?: number[];
  menjorokDalam?: number[];
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-[#e5e7eb] dark:border-zinc-800">
      <table className="w-full text-left text-[12.5px] border-collapse">
        <thead>
          <tr className="bg-[#fafafa] dark:bg-zinc-900/50 text-[11.5px] text-[#71717a] dark:text-zinc-400">
            {kepala.map((k, i) => (
              <th key={i} className={i === 0 ? 'py-2 px-3 font-medium' : KEPALA}>
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#e5e7eb] dark:divide-zinc-800">
          {baris.map((b, i) => (
            <tr key={i} className={cn('text-[#18181b] dark:text-zinc-100', i === tebal && 'font-semibold')}>
              {b.map((sel, j) => (
                <td
                  key={j}
                  className={
                    j > 0
                      ? SEL
                      : cn(
                          'py-2 px-3',
                          menjorokDalam.includes(i)
                            ? 'pl-12 text-[#52525b] dark:text-zinc-400'
                            : menjorok.includes(i) && 'pl-7',
                        )
                  }
                >
                  {sel}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
