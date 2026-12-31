import { useEffect, useState, useMemo, type ReactNode } from 'react';
import { Link } from 'wouter';
import { MapContainer, ZoomControl } from 'react-leaflet';
import { ArrowLeft, LocateFixed, Scan, Search } from 'lucide-react';
import { usePdamData } from '@/hooks/usePdamData';
import { useAuth } from '@/contexts/AuthContext';
import {
  useDistribusi,
  angka,
  meterKeCmTeks,
  TINGKAT_WARNA,
  TINGKAT_LABEL,
  type Bak,
  type DistribusiState,
  type Tingkat,
} from '@/lib/distribusi';
import { bacaDraf, skenarioDiagnosis } from '@/lib/drafDiagnosis';
import { dampakUnik, indeksLayanan } from '@/lib/dampakDistribusi';
import { diLombok, jaringanDiagnosis, ruasDampak } from '@/lib/jaringanDiagnosis';
import { muatJaringanCloud } from '@/lib/jaringanCloud';
import type { FiturJaringan, KoordinatJaringan } from '@/lib/analisisJaringan';
import { BandingDiagnosis } from '@/components/distribusi/BandingDiagnosis';
import { LapisanDiagnosis } from '@/components/distribusi/LapisanDiagnosis';
import './peta-diagnosis.css';

type Props = { bakId: number; valveId: number | null; simulasi: boolean; children: ReactNode };
const urutan = ['terganggu', 'waspada', 'normal'] as const;
export default function PetaDiagnosis(props: Props) {
  const { user, can } = useAuth();
  const akses = !!user && !user.tamu && can('peta') && can('distribusi');
  const { data, loading, error, muat } = useDistribusi(1, akses, true);
  if (!akses) return <p className="p-6">Akses peta dan distribusi diperlukan.</p>;
  const bak = data?.bak.find((b) => b.id === props.bakId);
  if (!data || !bak)
    return (
      <div className="p-6">
        <Link className="underline" href="/distribusi/diagnosis">
          Kembali ke diagnosis
        </Link>
        <p className="my-4">{loading ? 'Memuat diagnosis…' : error || 'Bak tidak ditemukan.'}</p>
        {error && <button onClick={() => muat(true)}>Coba lagi</button>}
      </div>
    );
  return <PetaBak key={user.id + '/' + bak.id} {...props} bak={bak} data={data} akun={user.id} usang={!!error} />;
}

function PetaBak({
  bak,
  data,
  akun,
  usang,
  valveId,
  simulasi,
  children,
}: Props & { bak: Bak; data: DistribusiState; akun: string; usang: boolean }) {
  const { pelanggan } = usePdamData();
  const [draf] = useState(() => (simulasi ? bacaDraf(akun, bak.id) : { putaran: {} }));
  const [mode, setMode] = useState(simulasi);
  const [fokus, pilih] = useState({ id: valveId });
  const [cari, setCari] = useState('');
  const [limit, setLimit] = useState(80);
  const [fitur, setFitur] = useState<FiturJaringan[]>([]);
  const [status, setStatus] = useState<'muat' | 'ok' | 'gagal'>('muat');
  useEffect(() => {
    let batal = false,
      sibuk = false;
    const muat = async () => {
      if (sibuk) return;
      sibuk = true;
      const geo = await muatJaringanCloud().catch(() => null);
      sibuk = false;
      if (batal) return;
      if (!Array.isArray(geo?.features)) return setStatus('gagal');
      setFitur(geo.features);
      setStatus('ok');
    };
    void muat();
    const timer = setInterval(muat, 120000);
    return () => {
      batal = true;
      clearInterval(timer);
    };
  }, []);
  const jaringan = useMemo(
    () =>
      jaringanDiagnosis(
        fitur,
        bak,
        data.valves.filter((v) => v.bakId === bak.id),
      ),
    [fitur, bak, data.valves],
  );
  const skenario = useMemo(() => skenarioDiagnosis(data, bak, draf), [data, bak, draf]);
  const tersedia = simulasi && skenario.adaPerubahan && !skenario.salah;
  const aktif = tersedia && mode;
  const hasil = (aktif ? skenario.hasil : skenario.sebelum).valves;
  const tinggi = aktif ? skenario.h : skenario.lama;
  const indeks = useMemo(() => indeksLayanan(data, pelanggan), [data, pelanggan]);
  const awal = useMemo(() => dampakUnik(indeks, skenario.sebelum.valves), [indeks, skenario]);
  const akhir = useMemo(() => dampakUnik(indeks, skenario.hasil.valves), [indeks, skenario]);
  const cakupan = aktif ? akhir : awal;
  const titik = useMemo(() => {
    const daftar = new Map<string, { pos: KoordinatJaringan; tingkat: Tingkat }>();
    for (const p of pelanggan) {
      const tingkat = cakupan.status.get(p.kode_pelanggan),
        pos = diLombok(p.longitude, p.latitude);
      if (tingkat && pos) daftar.set(p.kode_pelanggan, { pos, tingkat });
    }
    return daftar;
  }, [pelanggan, cakupan]);
  const dampak = useMemo(() => ruasDampak(jaringan, hasil), [jaringan, hasil]);
  const center =
    jaringan.pusat ??
    jaringan.titikValve.values().next().value ??
    titik.values().next().value?.pos ??
    jaringan.batasArea[0];
  const kata = cari.toLowerCase().trim();
  const daftar = hasil.filter(({ valve: v }) => (v.nama + ' ' + (v.kodePeta ?? '')).toLowerCase().includes(kata));
  const hilang = fokus.id !== null && fokus.id !== 0 && !jaringan.titikValve.has(fokus.id);
  const pesan =
    status === 'muat'
      ? 'Memuat jaringan…'
      : status === 'gagal'
        ? 'Jaringan gagal diperbarui.'
        : hilang
          ? 'Posisi valve tidak tersedia. Peta menampilkan area bak.'
          : null;
  return (
    <div className="dx-peta">
      <aside className="dx-data">
        <Link
          className="inline-flex items-center gap-2 text-muted-foreground hover:underline"
          href={'/distribusi/diagnosis?bak=' + bak.id}
        >
          <ArrowLeft size={15} /> Diagnosis distribusi
        </Link>
        <div className="flex items-center justify-between gap-3 mb-4 mt-5">
          <div>
            <p className="text-muted-foreground">{bak.spam}</p>
            <h1 className="text-xl font-semibold tracking-tight">{bak.nama}</h1>
          </div>
          <button
            className="flex items-center gap-2 rounded-md border p-2 font-medium"
            disabled={!jaringan.pusat}
            onClick={() => pilih({ id: 0 })}
            title="Fokus ke bak"
          >
            <LocateFixed size={15} />
            {tinggi === null ? 'Bak' : meterKeCmTeks(tinggi) + ' cm'}
          </button>
        </div>
        {usang && <p role="alert">Data distribusi gagal diperbarui.</p>}
        {pesan && <p role="status">{pesan}</p>}
        {simulasi && !tersedia && (
          <p role="alert">{skenario.salah || 'Tidak ada perubahan di tab ini.'} Peta memakai data tersimpan.</p>
        )}
        {tersedia && (
          <div className="dx-mode">
            {[false, true].map((m) => (
              <button key={String(m)} aria-pressed={mode === m} onClick={() => setMode(m)}>
                {m ? 'Simulasi' : 'Tersimpan'}
              </button>
            ))}
          </div>
        )}
        {tersedia ? (
          <BandingDiagnosis awal={awal} akhir={akhir} />
        ) : cakupan.lengkap ? (
          <div className="grid grid-cols-3 border-y py-3 mb-3">
            {urutan.map((t) => (
              <div key={t}>
                <span className="text-xs">{TINGKAT_LABEL[t]}</span>
                <b className="block text-lg font-medium">{angka(cakupan.jumlah[t], 0)}</b>
              </div>
            ))}
          </div>
        ) : (
          <p role="alert">Cakupan pelanggan belum lengkap.</p>
        )}
        <p className="text-xs text-muted-foreground">
          {angka(titik.size, 0)} dari {angka(cakupan.status.size, 0)} pelanggan memiliki titik peta.
        </p>
        <p className="my-2 text-xs text-muted-foreground">
          Sorotan pipa mengikuti sambungan jaringan. Tekanan dan debit belum dihitung.
          {dampak.tanpaJalur > 0 && ' Jalur ' + dampak.tanpaJalur + ' valve berisiko belum terpetakan.'}
        </p>
        <h2 className="mt-6 flex justify-between font-semibold">
          Valve{' '}
          <span className="font-normal text-muted-foreground">
            {jaringan.titikValve.size} / {hasil.length} terpetakan
          </span>
        </h2>
        <label className="my-3 flex items-center gap-2 rounded-md border px-3">
          <Search size={15} />
          <input
            aria-label="Cari valve"
            className="min-w-0 flex-1 bg-transparent py-2.5"
            placeholder="Nama atau kode valve"
            value={cari}
            onChange={(e) => {
              setCari(e.target.value);
              setLimit(80);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !kata) return;
              const cocok = daftar.filter(({ valve }) => valve.kodePeta?.trim().toLowerCase() === kata);
              const pilihan = cocok.length ? cocok : daftar;
              if (pilihan.length === 1 && jaringan.titikValve.has(pilihan[0].valve.id)) {
                pilih({ id: pilihan[0].valve.id });
              }
            }}
          />
        </label>
        {!daftar.length && <p>{kata ? 'Valve tidak ditemukan.' : 'Belum ada valve.'}</p>}
        {daftar.slice(0, limit).map(({ valve: v, tingkat, bukaanPct }) => (
          <button
            key={v.id}
            className="dx-item"
            aria-pressed={fokus.id === v.id}
            disabled={!jaringan.titikValve.has(v.id)}
            onClick={() => pilih({ id: v.id })}
          >
            <i style={{ background: TINGKAT_WARNA[tingkat] }} />
            <span>
              {v.nama}
              <small className="block text-muted-foreground">
                {jaringan.titikValve.has(v.id) ? v.kodePeta : 'Posisi belum tersedia'} · {TINGKAT_LABEL[tingkat]}
              </small>
            </span>
            <span>{bukaanPct === null ? '—' : angka(bukaanPct, 0) + '%'}</span>
          </button>
        ))}
        {daftar.length > limit && (
          <button className="my-3 underline" onClick={() => setLimit((l) => l + 80)}>
            Tampilkan lebih banyak
          </button>
        )}
      </aside>
      <section className="dx-kanvas" aria-label="Peta cakupan bak">
        {center ? (
          <MapContainer
            center={[center[1], center[0]]}
            zoom={16}
            zoomSnap={0.25}
            preferCanvas
            zoomControl={false}
            className="h-full w-full"
          >
            {children}
            <ZoomControl position="topright" zoomInTitle="Perbesar" zoomOutTitle="Perkecil" />
            <LapisanDiagnosis
              jaringan={jaringan}
              hasil={hasil}
              dampak={dampak}
              nama={bak.nama}
              pelanggan={titik}
              fokus={fokus}
              pilih={pilih}
            />
          </MapContainer>
        ) : (
          <div className="grid h-full place-items-center">
            {status === 'muat' ? 'Memuat jaringan…' : 'Belum ada lokasi yang dapat ditampilkan.'}
          </div>
        )}
        <div className="dx-status">
          <i style={{ background: aktif ? '#bd670a' : '#177d67' }} />
          {aktif ? 'Simulasi · Belum disimpan' : 'Kondisi tersimpan'}
        </div>
        {center && (
          <button className="dx-fit" onClick={() => pilih({ id: null })} title="Tampilkan seluruh area">
            <Scan size={17} /> Seluruh area
          </button>
        )}
        <div className="dx-legenda">
          {urutan.map((t) => (
            <span key={t}>
              <i style={{ background: TINGKAT_WARNA[t] }} />
              {TINGKAT_LABEL[t]}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
