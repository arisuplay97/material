import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, Redirect } from 'wouter';
import { AlertTriangle, ArrowDown, ArrowUp, Check, Maximize2, Minus, X } from 'lucide-react';
import { grupTv } from '@/lib/distribusi-tv';
import { PanelValveTv } from './PanelValveTv';
import { NotifikasiBak } from './NotifikasiBak';
import { useAuth } from '@/contexts/AuthContext';
import {
  Bak,
  DistribusiState,
  JENIS_SUMBER_LABEL,
  Tingkat,
  adaDataDemo,
  angka,
  meterKeCmTeks,
  diagnosaTersimpan,
  ketidakcocokan,
  neraca,
  perkiraanBatas,
  ringkasSemuaBak,
  type Neraca,
  SALURAN_DISTRIBUSI,
  useDistribusi,
} from '@/lib/distribusi';

function perkiraanTeks(n: Neraca, waktuBaca: string, sampai: 'batas' | 'ambang' = 'batas'): string {
  const pb = perkiraanBatas(n, waktuBaca, Date.now(), sampai);
  if (!pb) return '-';
  if (pb.lewat) return 'waktunya sudah lewat';
  return pb.hariIni ? `± pukul ${pb.jam}` : `± ${pb.tanggal}, ${pb.jam}`;
}
import './tv.css';

const SEGAR_MS = 10000;
const GILIR_MS = 20000;
const LAMA_MS = 12 * 3600000;
const TOAST_MS = 12000;

const WARNA: Record<Tingkat | 'kosong', string> = {
  normal: '#34d399',
  waspada: '#fbbf24',
  terganggu: '#f87171',
  kosong: '#5b6778',
};
const LABEL: Record<Tingkat, string> = { normal: 'Normal', waspada: 'Waspada', terganggu: 'Terganggu' };
const IKON = { normal: Check, waspada: AlertTriangle, terganggu: X, kosong: Minus } as const;

function umur(iso: string, kini: number): string {
  const menit = Math.floor((kini - new Date(iso).getTime()) / 60000);
  if (menit < 1) return 'baru saja';
  if (menit < 60) return menit + ' mnt lalu';
  const jam = Math.floor(menit / 60);
  if (jam < 24) return jam + ' jam lalu';
  return Math.floor(jam / 24) + ' hari lalu';
}
const lama = (iso: string, kini: number) => kini - new Date(iso).getTime() > LAMA_MS;

/** Angka yang bergulir ke nilai baru, supaya perubahan terlihat dari jauh. */
function AngkaHidup({ nilai, desimal = 1 }: { nilai: number; desimal?: number }) {
  const [tampil, setTampil] = useState(nilai);
  const dari = useRef(nilai);
  useEffect(() => {
    const awal = dari.current;
    if (awal === nilai) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dari.current = nilai;
      setTampil(nilai);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const langkah = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const v = awal + (nilai - awal) * (1 - Math.pow(1 - k, 3));
      dari.current = v;
      setTampil(v);
      if (k < 1) raf = requestAnimationFrame(langkah);
    };
    raf = requestAnimationFrame(langkah);
    return () => cancelAnimationFrame(raf);
  }, [nilai]);
  return <>{angka(tampil, desimal)}</>;
}

function Tanda({ tingkat, teks }: { tingkat: Tingkat | null; teks?: string }) {
  const k = tingkat ?? 'kosong';
  const Ikon = IKON[k];
  return (
    <span className="tv-tanda" style={{ color: WARNA[k] }}>
      <i>
        <Ikon strokeWidth={3} />
      </i>
      {teks ?? (tingkat ? LABEL[tingkat] : 'Belum dicatat')}
    </span>
  );
}

/** Garis air mendatar. Bergerak hanya kalau air memang mengalir di ruas itu. */
function Aliran({ warna, jalan, cepat = 1 }: { warna: string; jalan: boolean; cepat?: number }) {
  return (
    <i
      className={'tv-aliran' + (jalan ? ' jalan' : '')}
      style={{ '--c': warna, '--dur': Math.max(0.35, 1.6 - cepat) + 's' } as React.CSSProperties}
    />
  );
}

const GELOMBANG = 'M-80 0' + ' q10 -5 20 0 t20 0'.repeat(7) + ' V200 H-80 Z';

function Tangki({ bak, tinggi }: { bak: Bak; tinggi: number | null }) {
  const p = tinggi === null ? 0 : Math.min(100, Math.max(0, (tinggi / bak.tinggi) * 100));
  const y = (nilai: number) => 150 - (140 * Math.min(bak.tinggi, Math.max(0, nilai))) / bak.tinggi;
  const uid = 'tv' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg className="tv-tangki" viewBox="0 0 120 160" aria-hidden>
      <defs>
        <clipPath id={uid + '-klip'}>
          <rect x="10" y="10" width="100" height="140" rx="12" />
        </clipPath>
        <linearGradient id={uid + '-air'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <rect x="10" y="10" width="100" height="140" rx="12" className="tv-kaca" />
      {tinggi !== null && (
        <g clipPath={'url(#' + uid + '-klip)'}>
          <g className="tv-muka" style={{ transform: 'translateY(' + (150 - (140 * p) / 100) + 'px)' }}>
            <path className="tv-ombak belakang" d={GELOMBANG} fill="#38bdf8" opacity=".35" />
            <path className="tv-ombak" d={GELOMBANG} fill={'url(#' + uid + '-air)'} />
          </g>
        </g>
      )}
      <line x1="10" x2="110" y1={y(bak.batasAtas)} y2={y(bak.batasAtas)} className="tv-batas" />
      <line x1="10" x2="110" y1={y(bak.batasBawah)} y2={y(bak.batasBawah)} className="tv-batas" />
      <rect x="10" y="10" width="100" height="140" rx="12" className="tv-bingkai" />
    </svg>
  );
}

function Jam() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setT(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="tv-jam">
      <b>{t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/\./g, ':')}</b>
      <span>{t.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
    </div>
  );
}

interface Catatan {
  edit: { pada: string; oleh: string } | null;
  kunci: string;
  simpul: string;
  jenis: string;
  nama: string;
  nilai: string;
  petugas: string;
  waktu: string;
}

function semuaCatatan(d: DistribusiState): Catatan[] {
  const namaSumber = new Map([...d.sumber, ...d.sumberArsip].map((s) => [s.id, s.nama]));
  const namaBak = new Map(d.bak.map((b) => [b.id, b.nama]));
  const namaValve = new Map([...d.valves, ...d.valvesArsip].map((v) => [v.id, v.nama]));
  return [
    ...d.sumberInputs.map((i) => ({
      kunci: 's' + i.id + '/' + (i.edit?.pada ?? ''),
      simpul: 'sumber:' + i.sumberId,
      jenis: 'Sumber',
      nama: namaSumber.get(i.sumberId) ?? 'Sumber',
      nilai: i.debit === 0 ? 'Mati' : angka(i.debit, 1) + ' L/detik',
      edit: i.edit,
      petugas: i.petugas,
      waktu: i.waktu,
    })),
    ...d.pembacaan.map((p) => ({
      kunci: 'b' + p.id + '/' + (p.edit?.pada ?? ''),
      simpul: 'bak:' + p.bakId,
      jenis: 'Bak',
      nama: namaBak.get(p.bakId) ?? 'Bak',
      nilai: meterKeCmTeks(p.tinggi) + ' cm',
      edit: p.edit,
      petugas: p.petugas,
      waktu: p.waktu,
    })),
    ...d.valveInputs.map((v) => ({
      kunci: 'v' + v.id + '/' + (v.edit?.pada ?? ''),
      simpul: 'valve:' + v.valveId,
      jenis: 'Valve',
      nama: namaValve.get(v.valveId) ?? 'Valve',
      nilai: angka(v.putaran, 1) + ' putaran',
      edit: v.edit,
      petugas: v.petugas,
      waktu: v.waktu,
    })),
  ].sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());
}

interface Peringatan {
  tingkat: Tingkat;
  lokasi: string;
  judul: string;
  detail: string;
}

function semuaPeringatan(d: DistribusiState, kini: number): Peringatan[] {
  const hasil: Peringatan[] = [];
  // Sumber yang mengisi beberapa bak cukup diperingatkan sekali.
  const sumberTercatat = new Set<number>();
  for (const bak of d.bak) {
    const diag = diagnosaTersimpan(d, bak);
    const baca = d.pembacaanTerakhir.find((p) => p.bakId === bak.id);
    for (const s of diag.pasokan?.sumber ?? []) {
      if (!s.input && !sumberTercatat.has(s.sumber.id)) {
        sumberTercatat.add(s.sumber.id);
        hasil.push({ tingkat: 'waspada', lokasi: s.sumber.nama, judul: 'Debit belum dicatat', detail: 'Belum ada pengukuran sumber' });
      }
      if (s.status && s.status.tingkat !== 'normal' && !sumberTercatat.has(s.sumber.id)) {
        sumberTercatat.add(s.sumber.id);
        hasil.push({
          tingkat: s.status.tingkat,
          lokasi: s.sumber.nama,
          judul: s.status.label === 'Mati' ? 'Sumber mati' : 'Debit sumber turun',
          detail: angka(s.input!.debit, 1) + ' dari ' + angka(s.sumber.kapasitas, 1) + ' L/detik',
        });
      }
    }
    if (diag.bakStatus && diag.bakStatus.tingkat !== 'normal' && baca) {
      hasil.push({
        tingkat: diag.bakStatus.tingkat,
        lokasi: bak.nama,
        judul: 'Bak ' + diag.bakStatus.label.toLowerCase(),
        detail: 'Tinggi air ' + meterKeCmTeks(baca.tinggi) + ' cm, ' + (baca.tinggi > bak.tinggi
          ? 'kapasitas ' + meterKeCmTeks(bak.tinggi)
          : baca.tinggi > bak.batasAtas ? 'batas atas ' + meterKeCmTeks(bak.batasAtas) : 'batas bawah ' + meterKeCmTeks(bak.batasBawah)) + ' cm',
      });
    }
    for (const v of diag.valves) {
      if (v.putaran === null) {
        hasil.push({ tingkat: 'waspada', lokasi: v.valve.nama, judul: 'Putaran belum dicatat', detail: bak.nama });
      } else if (v.tingkatValve !== 'normal') {
        hasil.push({
          tingkat: v.tingkatValve,
          lokasi: v.valve.nama,
          judul: v.putaran === 0 ? 'Valve tertutup' : 'Bukaan valve kecil',
          detail: angka(v.putaran ?? 0, 1) + ' dari ' + angka(v.valve.putaranPenuh, 1) + ' putaran, ' + v.zona.length + ' wilayah',
        });
      }
    }
    const beda = ketidakcocokan(d, bak, kini);
    if (beda) hasil.push({ tingkat: 'waspada', lokasi: bak.nama, judul: beda.judul, detail: beda.angka });
    if (baca && lama(baca.waktu, kini)) {
      hasil.push({ tingkat: 'waspada', lokasi: bak.nama, judul: 'Data bak sudah lama', detail: 'Terakhir dicatat ' + umur(baca.waktu, kini) });
    }
    if (!baca) hasil.push({ tingkat: 'waspada', lokasi: bak.nama, judul: 'Tinggi air belum dicatat', detail: 'Belum ada pembacaan untuk bak ini' });
  }
  const urut: Tingkat[] = ['terganggu', 'waspada', 'normal'];
  return hasil.sort((a, b) => urut.indexOf(a.tingkat) - urut.indexOf(b.tingkat));
}

export default function ModeTv() {
  const { user, loading: memeriksa, can } = useAuth();
  const boleh = Boolean(user) && can('distribusi');
  const { data, error, muat } = useDistribusi(7, boleh);
  const [kini, setKini] = useState(() => Date.now());
  const [dimuat, setDimuat] = useState<number | null>(null);
  const grup = useMemo(() => data ? grupTv(data) : [], [data]);
  const [layar, setLayar] = useState<'skema' | 'semua' | 'spam' | null>(null);
  const [kunci, setKunci] = useState<string | null>(null);
  const mode = layar ?? (grup.length > 1 || (data?.valves.length ?? 0) > 4 ? 'semua' : 'skema');
  const fokus = mode === 'spam' ? grup.find((g) => g.kunci === kunci) ?? grup[0] : null;
  const buka = (id: string) => { setKunci(id); setLayar('spam'); };
  const [urutan, setUrutan] = useState(0);
  const [toast, setToast] = useState<Catatan[]>([]);
  const [baru, setBaru] = useState<Set<string>>(() => new Set());
  const [diam, setDiam] = useState(false);
  const dikenal = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!boleh) return;
    // Jangan tumpuk permintaan saat jaringan lambat. Perubahan saat memuat masuk antrean.
    let stop = false, sibuk = false, ulang = false;
    let timer: number;
    let penuh = Date.now();
    const cek = async (paksa = false) => {
      if (stop) return;
      if (sibuk) { ulang = true; return; }
      clearTimeout(timer);
      sibuk = true;
      const lengkap = paksa || Date.now() - penuh >= 120000;
      if (lengkap) penuh = Date.now();
      await muat(lengkap);
      sibuk = false;
      if (stop) return;
      if (ulang) { ulang = false; void cek(true); }
      else timer = window.setTimeout(() => void cek(), SEGAR_MS);
    };
    const segarkan = () => void cek(true);
    const kembali = () => { if (document.visibilityState === 'visible') segarkan(); };
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(SALURAN_DISTRIBUSI);
      channel.onmessage = segarkan;
    } catch { /* Tetap gunakan pemeriksaan berkala. */ }
    window.addEventListener('online', segarkan);
    window.addEventListener('pageshow', segarkan);
    document.addEventListener('visibilitychange', kembali);
    timer = window.setTimeout(() => void cek(), SEGAR_MS);
    const detik = window.setInterval(() => setKini(Date.now()), 15000);
    return () => {
      stop = true;
      clearTimeout(timer);
      channel?.close();
      window.removeEventListener('online', segarkan);
      window.removeEventListener('pageshow', segarkan);
      document.removeEventListener('visibilitychange', kembali);
      window.clearInterval(detik);
    };
  }, [boleh, muat]);

  const catatan = useMemo(() => (data ? semuaCatatan(data) : []), [data]);

  // Catatan yang belum pernah terlihat di layar ini menjadi notifikasi.
  useEffect(() => {
    if (!data) return;
    setDimuat(Date.now());
    setKini(Date.now());
    if (!dikenal.current) {
      dikenal.current = new Set(catatan.map((c) => c.kunci));
      return;
    }
    const masuk = catatan.filter((c) => !dikenal.current!.has(c.kunci));
    if (masuk.length === 0) return;
    dikenal.current = new Set(catatan.map((c) => c.kunci));
    const tampil = masuk.filter((c) => c.jenis !== "Bak").slice(0, 3);
    setToast(tampil);
    setBaru(new Set(masuk.map((c) => c.simpul)));
  }, [data, catatan]);

  // Polling yang tidak mengubah data tidak boleh membatalkan timer notifikasi.
  useEffect(() => {
    if (!toast.length) return;
    const id = window.setTimeout(() => {
      setToast([]);
      setBaru(new Set());
    }, TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  const halamanBak = useMemo(() => data?.bak.flatMap((bak) => {
    const n = data.valves.filter((v) => v.bakId === bak.id).length;
    const s = data.sumber.filter((x) => x.bakIds.includes(bak.id)).length;
    const jumlah = Math.max(1, Math.ceil(n / 4), Math.ceil(s / 3));
    return Array.from({length: jumlah}, (_, i) => ({bak, i, jumlah}));
  }) ?? [], [data]);
  const jumlahBak = halamanBak.length;
  useEffect(() => {
    if (mode !== 'skema' || jumlahBak < 2) return;
    const id = window.setInterval(() => setUrutan((u) => u + 1), GILIR_MS);
    return () => window.clearInterval(id);
  }, [jumlahBak, mode]);

  useEffect(() => {
    let id = 0;
    const gerak = () => {
      setDiam(false);
      window.clearTimeout(id);
      id = window.setTimeout(() => setDiam(true), 4000);
    };
    const tombol = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') setUrutan((u) => u + 1);
      if (e.key === 'ArrowLeft') setUrutan((u) => Math.max(0, u - 1));
      if (e.key === 'f' || e.key === 'F') layarPenuh();
    };
    gerak();
    window.addEventListener('mousemove', gerak);
    window.addEventListener('keydown', tombol);
    let kunci: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const kunciLayar = () => {
      nav.wakeLock?.request('screen').then((k) => (kunci = k)).catch(() => undefined);
    };
    // Kunci layar dilepas browser saat tab disembunyikan, jadi diminta lagi saat tab tampil kembali.
    const tampil = () => {
      if (document.visibilityState === 'visible') kunciLayar();
    };
    kunciLayar();
    document.addEventListener('visibilitychange', tampil);
    return () => {
      document.removeEventListener('visibilitychange', tampil);
      window.clearTimeout(id);
      window.removeEventListener('mousemove', gerak);
      window.removeEventListener('keydown', tombol);
      void kunci?.release();
    };
  }, []);

  const peringatan = useMemo(() => data ? semuaPeringatan(
    fokus ? { ...data, bak: fokus.lokasi.map((l) => l.bak) } : data, kini,
  ) : [], [data, kini, fokus]);
  const lokasi = useMemo(() => (data ? ringkasSemuaBak(data) : []), [data]);

  if (memeriksa) return <div className="tv tv-pesan">Memeriksa sesi…</div>;
  if (!user) return <Redirect to="/login" />;
  if (!boleh) return <div className="tv tv-pesan">Akun ini belum punya akses Distribusi.</div>;
  if (!data) return <div className="tv tv-pesan">{error ? 'Data belum bisa dimuat: ' + error : 'Memuat data distribusi…'}</div>;

  const halaman = halamanBak[jumlahBak ? urutan % jumlahBak : 0];
  const bak = halaman?.bak;
  if (!bak) return <div className="tv tv-pesan">Master bak belum tersedia.</div>;

  const diag = diagnosaTersimpan(data, bak);
  const bacaan = data.pembacaan.filter((p) => p.bakId === bak.id);
  const baca = data.pembacaanTerakhir.find((p) => p.bakId === bak.id) ?? null;
  const sebelumnya = baca && bacaan.length > 1 && bacaan[bacaan.length - 1].id === baca.id ? bacaan[bacaan.length - 2] : null;
  const laju = baca ? neraca(bak, baca, sebelumnya) : null;
  const semuaSumber = diag.pasokan?.sumber ?? [];
  const kelompok = <T,>(rows: T[], ukuran: number) => {
    const offset = (halaman.i % Math.max(1, Math.ceil(rows.length / ukuran))) * ukuran;
    return rows.slice(offset, offset + ukuran);
  };
  const sumber = kelompok(semuaSumber, 3);
  const valveTampil = kelompok(diag.valves, 4);
  const tBak = diag.bakStatus?.tingkat ?? null;
  const wBak = WARNA[tBak ?? 'kosong'];
  const adaAir = Boolean(baca && baca.tinggi > 0);
  const adaBuka = diag.valves.some((v) => (v.putaran ?? 0) > 0);
  const terganggu = peringatan.filter((p) => p.tingkat === 'terganggu').length;
  const kelas = (kunci: string, tingkat: Tingkat | null) =>
    'tv-kartu' + (baru.has(kunci) ? ' baru' : '') + (tingkat === 'terganggu' ? ' napas' : '');

  return (
    <div className={'tv' + (diam ? ' diam' : '')}>
      <header className="tv-atas">
        <div className="tv-judul">
          <span>PDAM Tirta Ardhia Rinjani · Distribusi air</span>
          <h1>
            {mode === 'skema' ? bak.spam || bak.nama : fokus?.nama || 'Semua SPAM'}
            {adaDataDemo(data) && <em>Data demo</em>}
          </h1>
        </div>
        <nav className="tv-mode" aria-label="Tampilan TV">
          <button type="button" aria-pressed={mode === 'semua'} onClick={() => setLayar('semua')}>Semua SPAM</button>
          <button type="button" aria-pressed={mode === 'spam'} onClick={() => setLayar('spam')}>Per SPAM</button>
          <button type="button" aria-pressed={mode === 'skema'} onClick={() => setLayar('skema')}>Skema bak</button>
        </nav>
        <div className={'tv-ringkas ' + (peringatan.length === 0 ? 'aman' : terganggu > 0 ? 'bahaya' : 'awas')}>
          <b>{peringatan.length === 0 ? 'Semua normal' : peringatan.length + ' perlu diperhatikan'}</b>
          <span>
            {error
              ? 'Koneksi terputus, mencoba lagi'
              : dimuat
                ? 'Diperiksa ' + (kini - dimuat < 60000 ? 'baru saja' : umur(new Date(dimuat).toISOString(), kini))
                : ''}
          </span>
        </div>
        <Jam />
        <NotifikasiBak data={data} />
        <div className="tv-kontrol">
          <button type="button" onClick={layarPenuh} title="Layar penuh (F)">
            <Maximize2 strokeWidth={1.75} />
          </button>
          <Link href="/distribusi/alur">Keluar</Link>
        </div>
      </header>

      {mode !== 'skema' ? (
        <PanelValveTv key={fokus ? 's/' + fokus.kunci : 'semua'} grup={grup} pilih={fokus ?? null} buka={buka} baru={baru} />
      ) : <>
      <main className="tv-isi">
        <section className="tv-skema" key={bak.id}>
          <div className="tv-kolom">
            <h2>Sumber</h2>
            {sumber.length === 0 && <div className="tv-kartu tv-hampa">Sumber belum diatur</div>}
            {sumber.map((s, i) => {
              const t = s.status?.tingkat ?? null;
              const rasio = s.input ? Math.min(1, s.input.debit / s.sumber.kapasitas) : 0;
              return (
                <div className="tv-baris" key={s.sumber.id}>
                  <div className={kelas('sumber:' + s.sumber.id, t)} style={{ '--c': WARNA[t ?? 'kosong'] } as React.CSSProperties}>
                    <div className="tv-kepala">
                      <div>
                        <small>{JENIS_SUMBER_LABEL[s.sumber.jenis]}</small>
                        <strong>{s.sumber.nama}</strong>
                      </div>
                      <Tanda tingkat={t} teks={s.status?.label} />
                    </div>
                    <div className="tv-nilai">
                      {s.input ? <AngkaHidup nilai={s.input.debit} /> : '–'}
                      <span>L/detik</span>
                    </div>
                    <div className="tv-batang">
                      <i className={rasio > 0 ? 'jalan' : ''} style={{ width: rasio * 100 + '%', animationDuration: Math.max(0.5, 2.2 - 1.6 * rasio) + 's' }} />
                    </div>
                    <p className={s.input && lama(s.input.waktu, kini) ? 'usang' : ''}>
                      {s.input ? Math.round(rasio * 100) + '% dari ' + angka(s.sumber.kapasitas, 1) + ' L/detik · ' + umur(s.input.waktu, kini) : 'Debit belum dicatat'}
                    </p>
                  </div>
                  <div className={'tv-cabang kanan' + (sumber.length === 1 ? ' satu' : i === 0 ? ' awal' : i === sumber.length - 1 ? ' akhir' : '')}>
                    <Aliran warna={WARNA[t ?? 'kosong']} jalan={rasio > 0} cepat={rasio} />
                  </div>
                </div>
              );
            })}
          </div>

          {sumber.length > 1 && (
            <div className="tv-batang-utama">
              <Aliran warna={WARNA[diag.pasokan?.tingkat ?? 'kosong']} jalan={sumber.some((s) => (s.input?.debit ?? 0) > 0)} />
            </div>
          )}

          <div className="tv-kolom tengah">
            <h2>Bak{halaman.jumlah > 1 && ' · ' + (halaman.i + 1) + ' / ' + halaman.jumlah}</h2>
            <div className={kelas('bak:' + bak.id, tBak) + ' tv-bak'} style={{ '--c': wBak } as React.CSSProperties}>
              <div className="tv-kepala">
                <div>
                  <small>Reservoir</small>
                  <strong>{bak.nama}</strong>
                </div>
                <Tanda tingkat={tBak} teks={diag.bakStatus?.label} />
              </div>
              <div className="tv-bak-isi">
                <Tangki bak={bak} tinggi={baca ? baca.tinggi : null} />
                <div>
                  <div className="tv-nilai besar">
                    {baca ? <AngkaHidup nilai={baca.tinggi} desimal={Math.round(baca.tinggi * 100) / 100 === baca.tinggi ? 2 : 4} /> : '–'}
                    <span>m</span>
                  </div>
                  {baca && (
                    <dl>
                      <dt>Isi</dt>
                      <dd>{baca.tinggi > bak.tinggi ? '–' : Math.round((baca.tinggi / bak.tinggi) * 100) + '%'}</dd>
                      <dt>Volume</dt>
                      <dd>{baca.tinggi > bak.tinggi ? '–' : angka(baca.tinggi * bak.luasDasar, 0) + ' m³'}</dd>
                      {laju && (
                        <>
                          <dt>Arah</dt>
                          <dd className={laju.arah}>
                            {laju.arah === 'naik' && <ArrowUp strokeWidth={2.5} />}
                            {laju.arah === 'turun' && <ArrowDown strokeWidth={2.5} />}
                            {laju.arah === 'stabil' ? 'Stabil' : angka(Math.abs(laju.laju), 1) + ' L/detik'}
                          </dd>
                          {laju.jamSampaiBatas !== null && laju.jamSampaiBatas < 72 && (
                            <>
                              <dt>{laju.arah === 'naik' ? 'Penuh' : 'Habis'}</dt>
                              <dd>{perkiraanTeks(laju, baca.waktu)}</dd>
                            </>
                          )}
                          {laju.jamSampaiAmbang !== null && laju.jamSampaiAmbang < 72 && (
                            <>
                              <dt>{laju.arah === 'naik' ? 'Batas atas' : 'Batas bawah'}</dt>
                              <dd>{perkiraanTeks(laju, baca.waktu, 'ambang')}</dd>
                            </>
                          )}
                        </>
                      )}
                    </dl>
                  )}
                </div>
              </div>
              <p className={baca && lama(baca.waktu, kini) ? 'usang' : ''}>
                {baca ? 'Dicatat ' + baca.petugas + ' · ' + umur(baca.waktu, kini) : 'Tinggi air belum dicatat'}
              </p>
            </div>
          </div>

          <div className="tv-batang-utama">
            <Aliran warna={wBak} jalan={adaAir && adaBuka} />
          </div>

          <div className="tv-kolom lebar">
            <div className="tv-dua">
              <h2>Valve</h2>
              <h2>Zona</h2>
            </div>
            {diag.valves.length === 0 && <div className="tv-kartu tv-hampa">Valve belum diatur</div>}
            {valveTampil.map((v, i) => {
              const buka = (v.putaran ?? 0) > 0;
              const n = valveTampil.length;
              return (
                <div className="tv-baris" key={v.valve.id}>
                  <div className={'tv-cabang kiri' + (n === 1 ? ' satu' : i === 0 ? ' awal' : i === n - 1 ? ' akhir' : '')}>
                    <Aliran warna={wBak} jalan={adaAir && buka} />
                  </div>
                  <div className={kelas('valve:' + v.valve.id, v.tingkatValve) + ' ramping'} style={{ '--c': WARNA[v.putaran === null ? 'kosong' : v.tingkatValve] } as React.CSSProperties}>
                    <div className="tv-kepala">
                      <strong>{v.valve.nama}</strong>
                      <Tanda tingkat={v.putaran === null ? null : v.tingkatValve} />
                    </div>
                    <div className="tv-nilai kecil">
                      {v.putaran === null ? '–' : <AngkaHidup nilai={v.putaran} />}
                      <span>/ {angka(v.valve.putaranPenuh, 0)} putaran</span>
                    </div>
                    <div className="tv-batang tipis">
                      <i style={{ width: (v.bukaanPct ?? 0) + '%' }} />
                    </div>
                  </div>
                  <div className="tv-sambung">
                    <Aliran warna={WARNA[v.tingkat]} jalan={adaAir && buka} cepat={(v.bukaanPct ?? 0) / 100} />
                  </div>
                  <div className="tv-kartu ramping zona" style={{ '--c': WARNA[v.putaran === null ? 'kosong' : v.tingkat] } as React.CSSProperties}>
                    <div className="tv-kepala">
                      <strong>{v.zona.length} wilayah</strong>
                      <Tanda tingkat={v.putaran === null || !baca || semuaSumber.some((s) => !s.input) ? null : v.tingkat} />
                    </div>
                    <p className="kode">{v.zona.length > 0 ? v.zona.join(' · ') : 'Belum ada wilayah'}</p>
                    {v.tingkat !== 'normal' && v.alasan && <p className="alasan">{v.alasan}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="tv-sisi">
          <section>
            <h2>Perlu diperhatikan</h2>
            {peringatan.length === 0 ? (
              <div className="tv-aman">
                <i>
                  <Check strokeWidth={3} />
                </i>
                <div>
                  <b>Semua lokasi normal</b>
                  <span>Menurut catatan terakhir petugas</span>
                </div>
              </div>
            ) : (
              <ul className="tv-daftar">
                {peringatan.slice(0, 5).map((p, i) => (
                  <li key={i} style={{ '--c': WARNA[p.tingkat] } as React.CSSProperties}>
                    <i />
                    <div>
                      <b>{p.judul}</b>
                      <span>{p.lokasi}</span>
                      <p>{p.detail}</p>
                    </div>
                  </li>
                ))}
                {peringatan.length > 5 && <li className="lagi">dan {peringatan.length - 5} lainnya</li>}
              </ul>
            )}
          </section>
          <section>
            <h2>Catatan terbaru</h2>
            {catatan.length === 0 ? (
              <p className="tv-sepi">Belum ada catatan dalam 7 hari terakhir.</p>
            ) : (
              <ul className="tv-log">
                {catatan.slice(0, 6).map((c) => (
                  <li key={c.kunci}>
                    <span>{c.jenis}</span>
                    <div>
                      <b>{c.nama}</b>
                      <small>
                        {c.petugas} · {umur(c.waktu, kini)}
                      </small>
                    </div>
                    <strong>{c.nilai}</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </main>

      {lokasi.length > 1 && (
        <footer className="tv-bawah">
          {lokasi.map((l) => (
            <button type="button" key={l.bak.id} className={l.bak.id === bak.id ? 'aktif' : ''} onClick={() => setUrutan(halamanBak.findIndex((h) => h.bak.id === l.bak.id))}>
              <i style={{ background: WARNA[l.tingkat ?? 'kosong'] }} />
              <b>{l.bak.nama}</b>
              <span>{l.persen === null ? 'belum dicatat' : Math.round(l.persen) + '%'}</span>
              {l.bak.id === bak.id && <u key={urutan} style={{ animationDuration: GILIR_MS + 'ms' }} />}
            </button>
          ))}
        </footer>
      )}

      </>}
      <div className="tv-toast" aria-live="polite">
        {toast.map((c) => (
          <div key={c.kunci}>
            <small>{c.edit ? 'Koreksi' : 'Catatan baru'} · {c.jenis}</small>
            <b>{c.nama}</b>
            <strong>{c.nilai}</strong>
            <span>
              {c.edit ? 'Dikoreksi ' + c.edit.oleh : 'Dicatat ' + c.petugas} · {umur(c.edit?.pada ?? c.waktu, kini)}
            </span>
            <u style={{ animationDuration: TOAST_MS + 'ms' }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function layarPenuh() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}
