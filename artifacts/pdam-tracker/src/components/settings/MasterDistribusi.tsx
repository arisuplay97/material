import React, { useEffect, useMemo, useState, useRef } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePdamData } from '@/hooks/usePdamData';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DemoBadge, LoadState, MUTED, PANEL, ROW, TD, TH } from '@/components/distribusi/parts';
import { JENIS_SUMBER_LABEL, JenisSumber, adaDataDemo, angka, cmKeMeter, meterKeCmTeks, kirimDistribusi, useDistribusi } from '@/lib/distribusi';

const teks = (n: number | null) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const desimal = (s: string) => parseFloat(String(s).replace(',', '.'));
const SELECT =
  'h-9 w-full rounded-md border border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-[13px] outline-none focus:border-[#1368f6]';

interface SumberForm {
  id: number | null;
  nama: string;
  jenis: JenisSumber;
  kapasitas: string;
  ambangWaspada: string;
  lat: string;
  lng: string;
  bakIds: number[];
  isDemo: boolean;
}

interface ValveForm {
  id: number | null;
  bakId: number;
  nama: string;
  putaranPenuh: string;
  ambangWaspada: string;
  kodePeta: string;
  isDemo: boolean;
}

const BAK_KOSONG = { nama: '', spam: '', reservoirPeta: '', tinggi: '', luasDasar: '', batasBawah: '', batasAtas: '', satuanTekanan: 'bar', lat: '', lng: '', targetTahan: '24' };

function Field({ id, label, children }: { id: string; label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[12.5px] font-normal">{label}</Label>
      {children}
    </div>
  );
}

export function MasterDistribusi() {
  const { data, loading, error, muat } = useDistribusi(31);
  const { pelanggan, wilayah } = usePdamData();
  const [bak, setBak] = useState(BAK_KOSONG);
  /** Bak yang sedang diedit; 0 berarti bak baru yang belum disimpan. */
  const [batasDiedit, setBatasDiedit] = useState(false);
  const [pilihId, setPilihId] = useState<number | null>(null);
  const pilihTerbaru = useRef(false);
  const [sumber, setSumber] = useState<SumberForm[]>([]);
  const [valves, setValves] = useState<ValveForm[]>([]);
  const [zona, setZona] = useState<Record<string, string>>({});
  /** Nama reservoir dari peta jaringan; kosong bila berkas reservoir belum diunggah. */
  const [reservoirPeta, setReservoirPeta] = useState<string[]>([]);
  useEffect(() => {
    let batal = false;
    fetch('/api/gis/pipa?hanya=reservoir')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!batal && Array.isArray(j?.reservoir)) setReservoirPeta(j.reservoir.map(String));
      })
      .catch(() => {});
    return () => {
      batal = true;
    };
  }, []);
  // Kaitan yang tersimpan tetap bisa dipilih walau namanya tidak ada lagi di peta.
  const pilihanReservoir = useMemo(
    () => (bak.reservoirPeta && !reservoirPeta.includes(bak.reservoirPeta) ? [bak.reservoirPeta, ...reservoirPeta] : reservoirPeta),
    [bak.reservoirPeta, reservoirPeta],
  );
  /** Kode valve dari peta jaringan; kosong bila berkas valve belum diunggah. */
  const [valvePeta, setValvePeta] = useState<{ kode: string; nama: string; putaranPenuh: number | null }[]>([]);
  useEffect(() => {
    let batal = false;
    fetch('/api/gis/pipa?hanya=valve')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!batal && Array.isArray(j?.valve)) setValvePeta(j.valve);
      })
      .catch(() => {});
    return () => {
      batal = true;
    };
  }, []);
  const [cari, setCari] = useState('');
  const [hanyaTerpasok, setHanyaTerpasok] = useState(false);
  const [pesan, setPesan] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);

  useEffect(() => {
    if (!data) return;
    if (pilihTerbaru.current && data.bak.length > 0) {
      pilihTerbaru.current = false;
      setPilihId(Math.max(...data.bak.map((x) => x.id)));
      return;
    }
    const b = pilihId === 0 ? null : (data.bak.find((x) => x.id === pilihId) ?? data.bak[0]);
    setBatasDiedit(false);
    if (!b) setBak(BAK_KOSONG);
    if (b) {
      setBak({
        nama: b.nama,
        spam: b.spam ?? '',
        reservoirPeta: b.reservoirPeta ?? '',
        tinggi: meterKeCmTeks(b.tinggi),
        luasDasar: teks(b.luasDasar),
        batasBawah: meterKeCmTeks(b.batasBawah),
        batasAtas: meterKeCmTeks(b.batasAtas),
        satuanTekanan: b.satuanTekanan,
        lat: teks(b.lat),
        lng: teks(b.lng),
        targetTahan: teks(b.targetTahan),
      });
    }
  }, [data, pilihId]);

  useEffect(() => {
    if (!data) return;
    setSumber(data.sumber.map((s) => ({ id: s.id, nama: s.nama, jenis: s.jenis, kapasitas: teks(s.kapasitas), ambangWaspada: String(s.ambangWaspada), lat: teks(s.lat), lng: teks(s.lng), bakIds: s.bakIds, isDemo: s.isDemo })));
    setValves(data.valves.map((v) => ({ id: v.id, nama: v.nama, putaranPenuh: teks(v.putaranPenuh), ambangWaspada: String(v.ambangWaspada), kodePeta: v.kodePeta ?? '', isDemo: v.isDemo, bakId: v.bakId })));
    setZona(Object.fromEntries(data.zona.map((z) => [z.kodeWilayah, String(z.valveId)])));
  }, [data]);

  const jumlahPerWilayah = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of pelanggan) m.set(c.kode_wilayah, (m.get(c.kode_wilayah) || 0) + 1);
    return m;
  }, [pelanggan]);

  const daftarWilayah = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return wilayah
      .filter((w) => !hanyaTerpasok || zona[w.kode])
      .filter((w) => !q || w.kode.toLowerCase().includes(q) || w.nama.toLowerCase().includes(q) || (w.namaKecamatan || '').toLowerCase().includes(q))
      .sort((a, b) => a.kode.localeCompare(b.kode));
  }, [wilayah, cari, hanyaTerpasok, zona]);

  if (!data || !data.bak[0]) return <LoadState loading={loading} error={error || (!loading ? 'Master bak belum tersedia.' : null)} />;

  const bakAsli = pilihId === 0 ? null : (data.bak.find((b) => b.id === pilihId) ?? data.bak[0]);
  const namaBak = new Map(data.bak.map((b) => [b.id, b.nama]));
  const valveTersimpan = valves.filter((v) => v.id !== null);
  const terpasok = Object.values(zona).filter(Boolean).length;
  const ubahValve = (i: number, patch: Partial<ValveForm>) => setValves((s) => s.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  const ubahSumber = (i: number, patch: Partial<SumberForm>) => setSumber((s) => s.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const hapusSumber = (i: number) => {
    const s = sumber[i];
    if (s.id !== null && !window.confirm('Hapus ' + s.nama + '? Kalau sumber ini sudah punya catatan debit dari petugas, ia dinonaktifkan dan catatannya tetap ada.')) return;
    setSumber((x) => x.filter((_, j) => j !== i));
  };

  const hapusValve = (i: number) => {
    const v = valves[i];
    if (v.id !== null && !window.confirm('Hapus ' + v.nama + '? Setelah disimpan, pembagian zonanya dilepas. Kalau valve ini sudah punya riwayat putaran, ia dinonaktifkan dan riwayatnya tetap ada.')) return;
    setValves((s) => s.filter((_, j) => j !== i));
    if (v.id !== null) setZona((s) => Object.fromEntries(Object.entries(s).filter(([, id]) => id !== String(v.id))));
  };

  const tinggi = cmKeMeter(bak.tinggi);
  const terkini = data.pembacaanTerakhir.find((r) => r.bakId === bakAsli?.id);
  // Bila batas lama tidak muat, tawarkan batas dengan proporsi semula sampai petugas mengeditnya.
  const sesuaikan = bakAsli && !batasDiedit && tinggi > 0 && tinggi < bakAsli.batasAtas;
  const proporsi = (batas: number) => meterKeCmTeks(tinggi * batas / bakAsli!.tinggi);
  const bawah = sesuaikan ? proporsi(bakAsli.batasBawah) : bak.batasBawah;
  const atas = sesuaikan ? proporsi(bakAsli.batasAtas) : bak.batasAtas;
  const ubahBatas = (key: 'batasBawah' | 'batasAtas', nilai: string) => {
    setBatasDiedit(true);
    setBak((b) => ({ ...b, batasBawah: bawah, batasAtas: atas, [key]: nilai }));
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    const batasBawah = cmKeMeter(bawah), batasAtas = cmKeMeter(atas);
    if (!(tinggi > 0 && tinggi <= 100)) return setPesan('Isi tinggi bak lebih dari 0 hingga 10.000 cm, maksimal dua desimal.');
    if (!(batasBawah >= 0 && batasBawah < batasAtas && batasAtas <= tinggi)) {
      return setPesan('Batas bawah harus lebih kecil dari batas atas. Batas atas maksimal ' + meterKeCmTeks(tinggi) + ' cm.');
    }
    const koordinatTerisi = bak.lat.trim() !== '' || bak.lng.trim() !== '';
    if (koordinatTerisi && !(Math.abs(desimal(bak.lat)) <= 90 && Math.abs(desimal(bak.lng)) <= 180)) {
      return setPesan('Isi latitude dan longitude bak, atau kosongkan keduanya.');
    }
    for (const s of sumber) {
      const terisi = s.lat.trim() !== '' || s.lng.trim() !== '';
      if (terisi && !(Math.abs(desimal(s.lat)) <= 90 && Math.abs(desimal(s.lng)) <= 180)) {
        return setPesan('Isi latitude dan longitude ' + (s.nama || 'sumber') + ', atau kosongkan keduanya.');
      }
    }
    setPesan(null);
    setMenyimpan(true);
    try {
      await kirimDistribusi('master', {
        versiMaster: data.versiMaster,
        sumber: sumber.map((s) => {
          const terisi = s.lat.trim() !== '' || s.lng.trim() !== '';
          return {
            id: s.id,
            nama: s.nama,
            jenis: s.jenis,
            kapasitas: desimal(s.kapasitas),
            ambangWaspada: desimal(s.ambangWaspada),
            lat: terisi ? desimal(s.lat) : null,
            lng: terisi ? desimal(s.lng) : null,
            bakIds: s.bakIds,
          };
        }),
        bak: {
          id: bakAsli?.id ?? null,
          nama: bak.nama,
          spam: bak.spam,
          reservoirPeta: bak.reservoirPeta,
          tinggi,
          luasDasar: desimal(bak.luasDasar),
          batasBawah,
          batasAtas,
          satuanTekanan: bak.satuanTekanan,
          lat: koordinatTerisi ? desimal(bak.lat) : null,
          lng: koordinatTerisi ? desimal(bak.lng) : null,
          targetTahan: desimal(bak.targetTahan),
        },
        valves: valves.map((v) => ({ id: v.id, bakId: v.bakId, nama: v.nama, putaranPenuh: desimal(v.putaranPenuh), ambangWaspada: desimal(v.ambangWaspada), kodePeta: v.kodePeta.trim() })),
        zona: Object.entries(zona).filter(([, id]) => id).map(([kodeWilayah, id]) => ({ kodeWilayah, valveId: Number(id) })),
      });
      toast.success('Master distribusi tersimpan.');
      if (!bakAsli) pilihTerbaru.current = true;
      await muat();
    } catch (err) {
      setPesan((err as Error).message);
    } finally {
      setMenyimpan(false);
    }
  };

  const aktifkanSumber = async (id: number) => {
    try {
      await kirimDistribusi('aktifkan-sumber', { id });
      toast.success('Sumber diaktifkan lagi. Pasang ulang bak yang diisinya.');
      await muat();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const aktifkanValve = async (id: number) => {
    try {
      await kirimDistribusi('aktifkan-valve', { id });
      toast.success('Valve diaktifkan lagi.');
      await muat();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const hapusBak = async () => {
    if (!bakAsli) return setPilihId(null);
    if (!window.confirm('Hapus ' + bakAsli.nama + ' beserta valve dan pembagian zonanya? Bak yang sudah punya catatan petugas tidak bisa dihapus.')) return;
    try {
      await kirimDistribusi('hapus-bak', { id: bakAsli.id });
      toast.success('Bak dihapus.');
      setPilihId(null);
      await muat();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const hapusContoh = async () => {
    if (!window.confirm('Hapus semua catatan debit, pembacaan, dan putaran valve contoh? Catatan petugas tidak ikut terhapus.')) return;
    try {
      await kirimDistribusi('hapus-demo');
      toast.success('Catatan contoh dihapus.');
      await muat();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const set = (k: keyof typeof bak) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBak((s) => ({ ...s, [k]: e.target.value }));

  return (
    <form onSubmit={simpan} className="space-y-5 text-[#18181b] dark:text-zinc-100">
      {adaDataDemo(data) && (
        <div className={cn(PANEL, 'px-5 py-3.5 flex flex-wrap items-center justify-between gap-3')}>
          <p className="text-[13px]">
            <DemoBadge className="mr-2" />
            Sebagian angka masih contoh. Bagian yang Anda simpan di sini dianggap data lapangan dan label DEMO-nya hilang.
          </p>
          {(data.pembacaan.some((p) => p.isDemo) || data.valveInputs.some((v) => v.isDemo) || data.sumberInputs.some((s) => s.isDemo)) && (
            <Button type="button" variant="outline" size="sm" onClick={hapusContoh}>Hapus catatan contoh</Button>
          )}
        </div>
      )}

      <section className={PANEL}>
        <div className="px-5 py-3.5 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold">Sumber air</h2>
            <p className={cn('mt-0.5 text-[12.5px]', MUTED)}>Awal alur distribusi. Sumber dianggap turun kalau debitnya di bawah ambang persen dari kapasitas, dan mati kalau debitnya 0.</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setSumber((s) => [...s, { id: null, nama: '', jenis: 'mata_air', kapasitas: '', ambangWaspada: '70', lat: '', lng: '', bakIds: bakAsli ? [bakAsli.id] : [], isDemo: false }])}>
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah sumber</span>
          </Button>
        </div>
        <div className="divide-y divide-[#f0f0f1] dark:divide-zinc-800 border-t border-[#f0f0f1] dark:border-zinc-800">
          {sumber.map((s, i) => (
            <div key={s.id ?? 'baru' + i} className="px-5 py-4">
              <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_.8fr_.8fr_.9fr_.9fr_auto] lg:items-end">
                <Field id={'ms-nama-' + i} label={<span className="inline-flex items-center gap-2">Nama sumber{s.isDemo && <DemoBadge />}</span>}>
                  <Input id={'ms-nama-' + i} value={s.nama} onChange={(e) => ubahSumber(i, { nama: e.target.value })} maxLength={120} />
                </Field>
                <Field id={'ms-jenis-' + i} label="Jenis">
                  <select id={'ms-jenis-' + i} value={s.jenis} onChange={(e) => ubahSumber(i, { jenis: e.target.value as JenisSumber })} className={SELECT}>
                    {(Object.keys(JENIS_SUMBER_LABEL) as JenisSumber[]).map((j) => (
                      <option key={j} value={j}>{JENIS_SUMBER_LABEL[j]}</option>
                    ))}
                  </select>
                </Field>
                <Field id={'ms-kap-' + i} label="Kapasitas (L/detik)"><Input id={'ms-kap-' + i} inputMode="decimal" value={s.kapasitas} onChange={(e) => ubahSumber(i, { kapasitas: e.target.value })} className="tabular-nums" /></Field>
                <Field id={'ms-amb-' + i} label="Ambang turun (%)"><Input id={'ms-amb-' + i} inputMode="numeric" value={s.ambangWaspada} onChange={(e) => ubahSumber(i, { ambangWaspada: e.target.value })} className="tabular-nums" /></Field>
                <Field id={'ms-lat-' + i} label="Latitude"><Input id={'ms-lat-' + i} inputMode="decimal" value={s.lat} onChange={(e) => ubahSumber(i, { lat: e.target.value })} className="tabular-nums" /></Field>
                <Field id={'ms-lng-' + i} label="Longitude"><Input id={'ms-lng-' + i} inputMode="decimal" value={s.lng} onChange={(e) => ubahSumber(i, { lng: e.target.value })} className="tabular-nums" /></Field>
                <Button type="button" variant="ghost" size="sm" aria-label={'Hapus ' + (s.nama || 'sumber')} onClick={() => hapusSumber(i)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
                <span className={MUTED}>Mengisi bak:</span>
                {data.bak.map((b) => (
                  <label key={b.id} className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#1368f6]"
                      checked={s.bakIds.includes(b.id)}
                      onChange={(e) => ubahSumber(i, { bakIds: e.target.checked ? [...s.bakIds, b.id] : s.bakIds.filter((x) => x !== b.id) })}
                    />
                    {b.nama}
                  </label>
                ))}
              </div>
            </div>
          ))}
          {sumber.length === 0 && <p className={cn('px-5 py-6 text-[13px]', MUTED)}>Belum ada sumber. Tanpa sumber, diagnosis dimulai dari bak.</p>}
        </div>
        {data.sumberArsip.length > 0 && (
          <div className="border-t border-[#f0f0f1] dark:border-zinc-800 px-5 py-3.5">
            <h3 className="text-[12.5px] font-medium">Sumber nonaktif</h3>
            <div className="mt-2 space-y-2">
              {data.sumberArsip.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 text-[13px]">
                  <span>{s.nama}</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => aktifkanSumber(s.id)}>Aktifkan lagi</Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className={cn(PANEL, 'p-5')}>
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[14px] font-semibold">Bak</h2>
          {bakAsli?.isDemo && <DemoBadge />}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <select
              aria-label="Bak yang diedit"
              value={String(bakAsli?.id ?? 0)}
              onChange={(e) => setPilihId(Number(e.target.value))}
              className={cn(SELECT, 'w-auto min-w-[200px]')}
            >
              {data.bak.map((b) => (
                <option key={b.id} value={String(b.id)}>{b.spam ? b.nama + ' · ' + b.spam : b.nama}</option>
              ))}
              {!bakAsli && <option value="0">Bak baru</option>}
            </select>
            <Button type="button" variant="outline" size="sm" disabled={!bakAsli} onClick={() => setPilihId(0)}>
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah bak</span>
            </Button>
            {(data.bak.length > 1 || !bakAsli) && (
              <Button type="button" variant="ghost" size="sm" onClick={hapusBak}>
                {bakAsli ? 'Hapus bak' : 'Batal'}
              </Button>
            )}
          </div>
        </div>
        {!bakAsli && (
          <p className={cn('mt-3 text-[12.5px]', MUTED)}>Isi data bak baru lalu simpan. Setelah tersimpan, valve dan zonanya bisa ditambahkan.</p>
        )}
        <div className="mt-4 grid gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="mb-spam" label="Nama SPAM"><Input id="mb-spam" placeholder="Misalnya SPAM Lempanas" value={bak.spam} onChange={set('spam')} maxLength={120} /></Field>
          <Field id="mb-nama" label="Nama bak"><Input id="mb-nama" value={bak.nama} onChange={set('nama')} maxLength={120} /></Field>
          <Field id="mb-tinggi" label="Tinggi bak (cm)"><Input id="mb-tinggi" inputMode="decimal" value={bak.tinggi} onChange={set('tinggi')} className="tabular-nums" /></Field>
          <Field id="mb-luas" label="Luas dasar (m²)"><Input id="mb-luas" inputMode="decimal" value={bak.luasDasar} onChange={set('luasDasar')} className="tabular-nums" /></Field>
          <Field id="mb-satuan" label="Satuan tekanan">
            <select id="mb-satuan" value={bak.satuanTekanan} onChange={set('satuanTekanan')} className={SELECT}>
              <option value="bar">bar</option>
              <option value="kg">kg/cm²</option>
            </select>
          </Field>
          <Field id="mb-lo" label="Batas bawah (cm)"><Input id="mb-lo" inputMode="decimal" value={bawah} onChange={(e) => ubahBatas('batasBawah', e.target.value)} className="tabular-nums" /></Field>
          <Field id="mb-hi" label="Batas atas (cm)"><Input id="mb-hi" inputMode="decimal" value={atas} onChange={(e) => ubahBatas('batasAtas', e.target.value)} className="tabular-nums" /></Field>
          <Field id="mb-target" label="Target tahan (jam)"><Input id="mb-target" inputMode="decimal" value={bak.targetTahan} onChange={set('targetTahan')} className="tabular-nums" /></Field>
          {sesuaikan && (
            <p role="status" className="col-span-full text-[13px] text-sky-700 dark:text-sky-300">
              Batas lama melebihi tinggi baru. Batas bawah dan atas disesuaikan mengikuti proporsi lama menjadi {bawah} dan {atas} cm. Periksa atau ubah sebelum menyimpan.
            </p>
          )}
          {terkini && tinggi > 0 && terkini.tinggi > tinggi && (
            <p role="status" className="col-span-full text-[13px] text-amber-700 dark:text-amber-300">
              Pembacaan terakhir {meterKeCmTeks(terkini.tinggi)} cm melebihi tinggi bak. Riwayat tetap disimpan. Catat tinggi air terbaru setelah menyimpan.
            </p>
          )}
          <Field id="mb-lat" label="Latitude bak"><Input id="mb-lat" inputMode="decimal" placeholder="-8,7073" value={bak.lat} onChange={set('lat')} className="tabular-nums" /></Field>
          <Field id="mb-lng" label="Longitude bak"><Input id="mb-lng" inputMode="decimal" placeholder="116,2810" value={bak.lng} onChange={set('lng')} className="tabular-nums" /></Field>
          <Field id="mb-reservoir" label="Titik reservoir di peta">
            <select
              id="mb-reservoir"
              value={bak.reservoirPeta}
              onChange={(e) => setBak((p) => ({ ...p, reservoirPeta: e.target.value }))}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="">Belum dikaitkan</option>
              {pilihanReservoir.map((n) => {
                const pemakai = data?.bak.find((x) => x.id !== bakAsli?.id && (x.reservoirPeta ?? '').toLowerCase() === n.toLowerCase());
                return (
                  <option key={n} value={n} disabled={Boolean(pemakai)}>
                    {n}{pemakai ? ' (dipakai ' + pemakai.nama + ')' : ''}
                  </option>
                );
              })}
            </select>
          </Field>
        </div>
        <p className={cn('mt-3 text-[12.5px]', MUTED)}>
          Volume dihitung dari tinggi air kali luas dasar. Koordinat menentukan letak penanda bak di Peta sebaran.
        </p>
      </section>

      <section className={PANEL}>
        <div className="px-5 py-3.5 flex items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold">Valve {bakAsli ? bakAsli.nama : ''}</h2>
          <datalist id="daftar-valve-peta">
            {valvePeta.map((x) => <option key={x.kode} value={x.kode}>{x.nama}</option>)}
          </datalist>
          <Button type="button" variant="outline" size="sm" disabled={!bakAsli} onClick={() => bakAsli && setValves((s) => [...s, { id: null, bakId: bakAsli.id, nama: '', putaranPenuh: '', ambangWaspada: '50', kodePeta: '', isDemo: false }])}>
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah valve</span>
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className={ROW}>
                <th className={TH}>Nama valve</th>
                <th className={TH}>Putaran penuh</th>
                <th className={TH}>Waspada di bawah (%)</th>
                <th className={TH}>Kode valve di peta</th>
                <th className={cn(TH, 'text-right')}>Wilayah</th>
                <th className={TH}>Polygon layanan</th>
                <th className={TH} />
              </tr>
            </thead>
            <tbody>
              {valves.map((v, i) => (
                <tr key={v.id ?? 'baru' + i} className={ROW} hidden={v.bakId !== bakAsli?.id}>
                  <td className={cn(TD, 'min-w-[220px]')}>
                    <div className="flex items-center gap-2">
                      <Input aria-label="Nama valve" value={v.nama} onChange={(e) => ubahValve(i, { nama: e.target.value })} maxLength={120} />
                      {v.isDemo && <DemoBadge />}
                    </div>
                  </td>
                  <td className={cn(TD, 'w-40')}><Input aria-label="Putaran penuh" inputMode="decimal" value={v.putaranPenuh} onChange={(e) => ubahValve(i, { putaranPenuh: e.target.value })} className="tabular-nums" /></td>
                  <td className={cn(TD, 'w-44')}><Input aria-label="Ambang waspada" inputMode="numeric" value={v.ambangWaspada} onChange={(e) => ubahValve(i, { ambangWaspada: e.target.value })} className="tabular-nums" /></td>
                  <td className={cn(TD, 'min-w-[200px]')}>
                    <Input
                      aria-label="Kode valve di peta"
                      list="daftar-valve-peta"
                      placeholder={valvePeta.length > 0 ? 'Ketik atau pilih kode' : 'Belum ada valve di peta'}
                      value={v.kodePeta}
                      onChange={(e) => ubahValve(i, { kodePeta: e.target.value })}
                      maxLength={60}
                      autoComplete="off"
                      className="font-mono text-[12.5px]"
                    />
                    {(() => {
                      const k = v.kodePeta.trim().toLowerCase();
                      if (!k) return null;
                      const ganda = valves.some((x, j) => j !== i && x.kodePeta.trim().toLowerCase() === k);
                      const diPeta = valvePeta.find((x) => x.kode.toLowerCase() === k);
                      if (ganda) return <p className="mt-1 text-[12px] text-[#b91c1c] dark:text-red-400">Kode ini sudah dipakai valve lain.</p>;
                      if (valvePeta.length > 0 && !diPeta) return <p className="mt-1 text-[12px] text-[#b45309] dark:text-amber-400">Kode ini tidak ada di peta.</p>;
                      if (diPeta?.putaranPenuh) return <p className={cn('mt-1 text-[12px]', MUTED)}>Di berkas: {angka(diPeta.putaranPenuh, 1)} putaran penuh</p>;
                      return null;
                    })()}
                  </td>
                  <td className={cn(TD, 'text-right tabular-nums align-middle')}>{v.id === null ? '-' : Object.values(zona).filter((id) => id === String(v.id)).length}</td>
                  <td className={cn(TD, 'min-w-[190px]')}>
                    {(() => {
                      const areas = v.id === null ? [] : (data?.areaValve ?? []).filter((area) => area.valveId === v.id);
                      return areas.length > 0 ? (
                        <div className="space-y-1">
                          {areas.map((area) => (
                            <div key={area.areaId}>
                              <div className="font-medium">{area.nama || `Area ${area.areaId}`}</div>
                              <div className={cn('text-[12px] tabular-nums', MUTED)}>{angka(area.pelanggan, 0)} pelanggan</div>
                            </div>
                          ))}
                        </div>
                      ) : <span className={MUTED}>Belum ada</span>;
                    })()}
                  </td>
                  <td className={cn(TD, 'w-12 text-right')}>
                    <Button type="button" variant="ghost" size="icon" aria-label={'Hapus ' + (v.nama || 'valve')} onClick={() => hapusValve(i)}>
                      <Trash2 className="w-4 h-4 text-[#71717a]" />
                    </Button>
                  </td>
                </tr>
              ))}
              {valves.length === 0 && (
                <tr className={ROW}><td colSpan={7} className={cn(TD, 'py-8 text-center', MUTED)}>Belum ada valve.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className={cn('px-5 py-3 text-[12.5px] border-t border-[#f0f0f1] dark:border-zinc-800', MUTED)}>
          Polygon layanan dikaitkan lewat Peta → Digitasi → isian Valve terkait pada polygon. Valve dengan polygon dihitung dari pelanggan di dalam polygon; tanpa polygon, dari kode wilayah.
        </p>
        {valves.some((v) => v.id === null) && (
          <p className={cn('px-5 py-3 text-[12.5px] border-t border-[#f0f0f1] dark:border-zinc-800', MUTED)}>Valve baru bisa dipilih di tabel zona setelah disimpan.</p>
        )}
        {(data?.valvesArsip ?? []).length > 0 && (
          <div className="border-t border-[#f0f0f1] dark:border-zinc-800 px-5 py-3.5">
            <h3 className="text-[12.5px] font-medium">Valve nonaktif</h3>
            <p className={cn('mt-0.5 text-[12.5px]', MUTED)}>Tidak dipakai di Diagnosis dan peta. Riwayat putarannya tetap tersimpan.</p>
            <ul className="mt-2 divide-y divide-[#f0f0f1] dark:divide-zinc-800">
              {data!.valvesArsip.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span>{v.nama}<span className={cn('ml-2 tabular-nums', MUTED)}>{angka(v.putaranPenuh, 0)} putaran</span></span>
                  <Button type="button" variant="outline" size="sm" onClick={() => aktifkanValve(v.id)}>Aktifkan lagi</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className={PANEL}>
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold">Zona</h2>
            <p className={cn('mt-0.5 text-[12.5px]', MUTED)}>{terpasok} dari {wilayah.length} kode wilayah sudah dipasang ke valve.</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-[12.5px] cursor-pointer">
              <input type="checkbox" checked={hanyaTerpasok} onChange={(e) => setHanyaTerpasok(e.target.checked)} className="accent-[#1368f6]" />
              Hanya yang dipasok
            </label>
            <Input aria-label="Cari wilayah" placeholder="Cari kode atau nama wilayah" value={cari} onChange={(e) => setCari(e.target.value)} className="w-60" />
          </div>
        </div>
        <div className="overflow-auto max-h-[440px]">
          <table className="w-full">
            <thead className="sticky top-0 bg-white dark:bg-zinc-900">
              <tr className={ROW}>
                <th className={TH}>Kode</th>
                <th className={TH}>Wilayah</th>
                <th className={TH}>Kecamatan</th>
                <th className={cn(TH, 'text-right')}>Pelanggan</th>
                <th className={TH}>Dipasok lewat</th>
              </tr>
            </thead>
            <tbody>
              {daftarWilayah.map((w) => (
                <tr key={w.kode} className={ROW}>
                  <td className={cn(TD, 'tabular-nums align-middle')}>{w.kode}</td>
                  <td className={cn(TD, 'align-middle')}>{w.nama}</td>
                  <td className={cn(TD, 'align-middle', MUTED)}>{w.namaKecamatan}</td>
                  <td className={cn(TD, 'text-right tabular-nums align-middle')}>{angka(jumlahPerWilayah.get(w.kode) || 0, 0)}</td>
                  <td className={cn(TD, 'w-56')}>
                    <select aria-label={'Valve untuk wilayah ' + w.kode} value={zona[w.kode] || ''} onChange={(e) => setZona((s) => ({ ...s, [w.kode]: e.target.value }))} className={SELECT}>
                      <option value="">Belum dipasok</option>
                      {valveTersimpan.map((v) => (
                        <option key={v.id} value={String(v.id)}>{data.bak.length > 1 ? v.nama + ' · ' + (namaBak.get(v.bakId) ?? '') : v.nama}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
              {daftarWilayah.length === 0 && (
                <tr className={ROW}><td colSpan={5} className={cn(TD, 'py-8 text-center', MUTED)}>Tidak ada wilayah yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={menyimpan}>{menyimpan ? 'Menyimpan…' : 'Simpan master distribusi'}</Button>
        {pesan && <p role="alert" className="text-[12.5px] text-[#dc2626]">{pesan}</p>}
      </div>
    </form>
  );
}
