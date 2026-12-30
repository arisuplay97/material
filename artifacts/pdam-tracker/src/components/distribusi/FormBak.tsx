import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  cmKeMeter,
  dariBar,
  keBar,
  keWaktuLokal,
  kirimDistribusi,
  meterKeCmTeks,
  satuanLabel,
  waktuLokalSekarang,
  type Bak,
  type Pembacaan,
} from '@/lib/distribusi';
import { FIELD, MUTED, PANEL } from './parts';

interface Props {
  bak: Bak;
  tersimpan: () => Promise<void>;
  edit?: Pembacaan;
  onBatal?: () => void;
}

export function FormBak({ bak, tersimpan, edit, onBatal }: Props) {
  const { user } = useAuth();
  const u = satuanLabel(bak);
  const tekananAwal =
    edit?.tekanan == null ? '' : String(Number(dariBar(edit.tekanan, bak).toFixed(3))).replace('.', ',');
  const [tinggi, setTinggi] = useState(edit ? meterKeCmTeks(edit.tinggi) : '');
  const [tekanan, setTekanan] = useState(tekananAwal);
  const [waktu, setWaktu] = useState(() => (edit ? keWaktuLokal(edit.waktu) : waktuLokalSekarang()));
  const [catatan, setCatatan] = useState(edit?.catatan ?? '');
  const [pesan, setPesan] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [waktuManual, setWaktuManual] = useState(false);

  // Ponsel sering dibiarkan terbuka antarjadwal. Jangan ubah waktu koreksi atau waktu pilihan petugas.
  useEffect(() => {
    if (edit || waktuManual || tinggi || tekanan || catatan) return;
    const segarkan = () => setWaktu(waktuLokalSekarang());
    segarkan();
    const timer = window.setInterval(segarkan, 15000);
    window.addEventListener('focus', segarkan);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', segarkan);
    };
  }, [edit, waktuManual, tinggi, tekanan, catatan]);

  const simpan = async (e: FormEvent) => {
    e.preventDefault();
    const h = cmKeMeter(tinggi);
    if (!(h >= 0 && h <= bak.tinggi)) return setPesan(`Isi tinggi air antara 0 dan ${meterKeCmTeks(bak.tinggi)} cm.`);
    let p: number | null = null;
    if (tekanan.trim() !== '') {
      const teks = tekanan.trim().replace(',', '.');
      const v = /^\d+(\.\d+)?$/.test(teks) ? Number(teks) : NaN;
      p = tekanan === tekananAwal && edit ? edit.tekanan : keBar(v, bak);
      if (p === null || !(p >= 0 && p <= 40)) return setPesan('Isi tekanan antara 0 dan 40 bar, atau kosongkan.');
    }
    const d = new Date(edit && waktu === keWaktuLokal(edit.waktu) ? edit.waktu : waktu);
    if (Number.isNaN(d.getTime())) return setPesan('Isi waktu pembacaan.');
    if (d.getTime() > Date.now() + 60000) return setPesan('Waktu pembacaan tidak boleh di masa depan.');
    setPesan(null);
    setMenyimpan(true);
    try {
      const isi = { tinggi: h, tekanan: p, waktu: d.toISOString(), catatan };
      if (edit) await kirimDistribusi('edit-pembacaan', { ...isi, id: edit.id });
      else await kirimDistribusi('pembacaan', { ...isi, bakId: bak.id });
      setWaktuManual(false);
      setTinggi('');
      setTekanan('');
      setCatatan('');
      setWaktu(waktuLokalSekarang());
      toast.success(edit ? 'Koreksi tersimpan.' : 'Pembacaan tersimpan.');
      await tersimpan();
    } catch (err) {
      setPesan((err as Error).message);
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <form onSubmit={simpan} className={cn(PANEL, 'p-5', edit && 'border-blue-400')}>
      <h2 className="text-[14px] font-semibold">{edit ? 'Koreksi pembacaan' : 'Catat pembacaan'}</h2>
      {edit && (
        <p className={cn('mt-1 text-xs', MUTED)}>
          Semula {meterKeCmTeks(edit.tinggi)} cm. Nilai awal tetap tercatat di log.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="bak-tinggi" className="text-[12.5px] font-normal">
            Tinggi air (cm)
          </Label>
          <Input
            id="bak-tinggi"
            inputMode="decimal"
            placeholder="0"
            value={tinggi}
            onChange={(e) => setTinggi(e.target.value)}
            className={cn(FIELD, 'tabular-nums font-medium')}
          />
          <p className={cn('text-[12px] tabular-nums', MUTED)}>Maksimal {meterKeCmTeks(bak.tinggi)} cm</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bak-tekanan" className="text-[12.5px] font-normal">
            Tekanan ({u}), opsional
          </Label>
          <Input
            id="bak-tekanan"
            inputMode="decimal"
            placeholder="0,00"
            value={tekanan}
            onChange={(e) => setTekanan(e.target.value)}
            className={cn('tabular-nums', FIELD)}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="bak-waktu" className="text-[12.5px] font-normal">
            Waktu baca
          </Label>
          <Input
            id="bak-waktu"
            type="datetime-local"
            max={waktuLokalSekarang()}
            value={waktu}
            onChange={(e) => {
              setWaktuManual(true);
              setWaktu(e.target.value);
            }}
            className={cn('tabular-nums', FIELD)}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="bak-catatan" className="text-[12.5px] font-normal">
            Catatan, opsional
          </Label>
          <Input
            id="bak-catatan"
            maxLength={300}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            className={FIELD}
          />
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2.5 md:flex-row md:items-center md:gap-3">
        <Button type="submit" disabled={menyimpan} className="h-11 text-[15px] md:h-8.5 md:text-[13px]">
          {menyimpan ? 'Menyimpan…' : edit ? 'Simpan koreksi' : 'Simpan pembacaan'}
        </Button>
        {edit && (
          <Button type="button" variant="outline" className="h-11 md:h-8.5" onClick={onBatal} disabled={menyimpan}>
            Batal
          </Button>
        )}
        {pesan && (
          <p role="alert" className="text-[12.5px] text-[#dc2626]">
            {pesan}
          </p>
        )}
        {!pesan && !onBatal && <p className={cn('text-[12.5px]', MUTED)}>Tercatat atas nama {user?.name}.</p>}
      </div>
    </form>
  );
}
