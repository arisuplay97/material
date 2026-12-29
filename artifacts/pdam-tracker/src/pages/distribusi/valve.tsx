import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, History, MonitorPlay, RefreshCw, Search } from 'lucide-react';
import { Link } from 'wouter';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { DemoBadge, LoadState } from '@/components/distribusi/parts';
import { angka, kirimDistribusi, SALURAN_DISTRIBUSI, useDistribusi, waktuLokalSekarang, waktuTeks, type ValveInput } from '@/lib/distribusi';
import { grupTv, labelValve, type GrupTv, type KondisiValve } from '@/lib/distribusi-tv';
import './valve.css';

type Baris = GrupTv['valves'][number];
const kategori = ['normal', 'waspada', 'terganggu', 'kosong'] as const;
const warna = { normal: '#059669', waspada: '#d88911', terganggu: '#df5261', kosong: '#97a1b2' };
const halaman = 12;
const persen = (n: number) => (Math.round(n * 10) / 10).toLocaleString('id-ID') + '%';

function Grafik({ riwayat, penuh }: { riwayat: ValveInput[]; penuh: number }) {
  if (riwayat.length < 2) return <span className="vl-muted">—</span>;
  const titik = riwayat.slice(-16);
  const path = titik
    .map((v, i) => (i ? 'H' : 'M') + (i * 84) / (titik.length - 1) + (i ? ' V' : ' ') + (23 - Math.min(v.putaran / penuh, 1) * 20))
    .join(' ');
  return (
    <svg viewBox="0 0 84 26" width="84" height="26" aria-label="Tren putaran, maksimal 16 catatan terakhir" role="img">
      <path d={path + ' V26 H0 Z'} fill="currentColor" opacity=".08" />
      <path d={path} stroke="currentColor" strokeWidth="1.65" fill="none" strokeLinejoin="round" />
    </svg>
  );
}

function DetailValve({
  row,
  riwayat,
  terakhir,
  boleh,
  selesai,
}: {
  row: Baris;
  riwayat: ValveInput[];
  terakhir?: ValveInput;
  boleh: boolean;
  selesai: () => void;
}) {
  const { valve: v, bak, zona } = row;
  const [nilai, setNilai] = useState('');
  const [catatan, setCatatan] = useState('');
  const [waktu, setWaktu] = useState(waktuLokalSekarang);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const n = /^\d+([.,]\d)?$/.test(nilai.trim()) ? Number(nilai.replace(',', '.')) : NaN;
  const valid = n >= 0 && n <= v.putaranPenuh;
  const buka = valid ? (n / v.putaranPenuh) * 100 : row.bukaanPct;
  const status = valid ? (n === 0 ? 'terganggu' : buka! < v.ambangWaspada ? 'waspada' : 'normal') : row.status;
  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (sibuk || !boleh) return;
    if (!valid) return setGalat('Isi 0 hingga ' + angka(v.putaranPenuh, 1) + ' putaran, maksimal satu desimal.');
    const tanggal = new Date(waktu);
    if (!Number.isFinite(+tanggal) || +tanggal > Date.now() + 60000) return setGalat('Periksa waktu pencatatan.');
    setGalat('');
    setSibuk(true);
    try {
      await kirimDistribusi('valve', { items: [{ valveId: v.id, putaran: n }], waktu: tanggal.toISOString(), catatan });
      toast.success('Putaran ' + v.nama + ' tersimpan.');
      selesai();
    } catch (err) {
      setGalat((err as Error).message);
    } finally {
      setSibuk(false);
    }
  }
  return (
    <>
      <SheetTitle className="pr-7 text-xl">{v.nama}</SheetTitle>
      <SheetDescription className="mt-1">
        {bak.spam || 'Belum masuk SPAM'} · {bak.nama} · {v.kodePeta || 'Tanpa kode peta'}
      </SheetDescription>
      <div className="vl-gauge" style={{ '--ink': warna[status] } as React.CSSProperties}>
        <svg viewBox="0 0 220 122" aria-hidden>
          <path d="M 15 110 A95 95 0 0 1 205 110" fill="none" stroke="currentColor" opacity=".1" strokeWidth="14" strokeLinecap="round" />
          {buka !== null && buka > 0 && (
            <path
              d="M 15 110 A95 95 0 0 1 205 110"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="14"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={buka + ' 100'}
            />
          )}
          <path d="M 4 110 H 26" transform={'rotate(' + v.ambangWaspada * 1.8 + ' 110 110)'} stroke="currentColor" strokeWidth="2" />
        </svg>
        <strong>{buka === null ? '–' : persen(buka)}</strong>
        <span>
          {valid ? 'Pratinjau' : 'Terakhir'} · {labelValve[status]}
        </span>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Ambang {v.ambangWaspada}% · Bukaan penuh {angka(v.putaranPenuh, 1)} putaran
      </p>
      <p className="my-5 text-sm">
        {terakhir
          ? angka(terakhir.putaran, 1) + ' putaran · ' + waktuTeks(terakhir.waktu) + ' · ' + terakhir.petugas
          : 'Belum ada catatan putaran'}
      </p>
      {boleh ? (
        <form className="space-y-4 border-y py-5" onSubmit={simpan}>
          <label className="block text-sm font-medium">
            Putaran baru
            <Input
              className="mt-1.5"
              placeholder={'0 – ' + angka(v.putaranPenuh, 1)}
              inputMode="decimal"
              required
              value={nilai}
              onChange={(e) => setNilai(e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Waktu pencatatan
            <Input
              className="mt-1.5"
              required
              type="datetime-local"
              value={waktu}
              max={waktuLokalSekarang()}
              onChange={(e) => setWaktu(e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Catatan
            <Input className="mt-1.5" placeholder="Opsional" maxLength={300} value={catatan} onChange={(e) => setCatatan(e.target.value)} />
          </label>
          {galat && (
            <p role="alert" className="text-sm text-red-600">
              {galat}
            </p>
          )}
          <Button className="w-full" type="submit" disabled={sibuk}>
            {sibuk ? 'Menyimpan…' : 'Simpan putaran'}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">Anda hanya bisa melihat valve ini.</p>
      )}
      <h3 className="mt-5 text-sm font-semibold">Wilayah layanan</h3>
      <p className="my-2 break-words text-sm text-muted-foreground">{zona.join(' · ') || 'Belum ada kode wilayah'}</p>
      <h3 className="mt-5 flex items-center gap-2 text-sm font-semibold">
        <History size={15} /> Riwayat 30 hari
      </h3>
      {!riwayat.length && <p className="mt-2 text-sm text-muted-foreground">Belum ada catatan pada periode ini.</p>}
      {riwayat
        .slice()
        .reverse()
        .map((r) => (
          <div key={r.id} className="border-b py-3 text-sm">
            <div className="flex justify-between">
              <span>{waktuTeks(r.waktu)}</span>
              <b>{angka(r.putaran, 1)} putaran</b>
            </div>
            <p className="break-words text-xs text-muted-foreground">
              {r.petugas}
              {r.catatan && ' · ' + r.catatan}
            </p>
          </div>
        ))}
    </>
  );
}

export default function ValvePage() {
  const { can, bolehIsiBak } = useAuth();
  const { data, muat, error, loading } = useDistribusi(30);
  const [cari, setCari] = useState('');
  const [spam, setSpam] = useState('*');
  const [bak, setBak] = useState('');
  const [filter, setFilter] = useState<KondisiValve | null>(null);
  const [page, setPage] = useState(0);
  const [id, setId] = useState<number | null>(null);
  const [refresh, setRefresh] = useState(false);
  const grup = useMemo(() => (data ? grupTv(data) : []), [data]);
  const semua = useMemo(() => grup.flatMap((g) => g.valves), [grup]);
  const riwayat = useMemo(() => {
    const map = new Map<number, ValveInput[]>();
    for (const r of data?.valveInputs ?? []) {
      if (!map.has(r.valveId)) map.set(r.valveId, []);
      map.get(r.valveId)!.push(r);
    }
    return map;
  }, [data]);
  useEffect(() => {
    const sinkron = () => {
      if (!document.hidden) void muat();
    };
    const timer = setInterval(sinkron, 30000);
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(SALURAN_DISTRIBUSI) : null;
    if (channel) channel.onmessage = sinkron;
    document.addEventListener('visibilitychange', sinkron);
    return () => {
      channel?.close();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sinkron);
    };
  }, [muat]);
  if (!data) return <LoadState loading={loading} error={error} />;
  const kumpulan = grup.filter((g) => spam === '*' || g.kunci === spam);
  const query = cari.trim().toLocaleLowerCase();
  const rows = kumpulan
    .flatMap((g) => g.valves)
    .filter(
      (r) =>
        (!bak || String(r.bak.id) === bak) &&
        [r.valve.nama, r.valve.kodePeta, r.bak.nama, ...r.zona].some((x) => x?.toLocaleLowerCase().includes(query)),
    );
  const tampil = rows.filter((r) => !filter || r.status === filter);
  const pilih = semua.find((r) => r.valve.id === id);
  const terakhir = new Map(data.valveTerakhir.map((r) => [r.valveId, r]));
  const halamanAktif = Math.min(page, Math.max(0, Math.ceil(tampil.length / halaman) - 1));
  const awal = halamanAktif * halaman;
  const reset = () => {
    setCari('');
    setSpam('*');
    setBak('');
    setFilter(null);
    setPage(0);
  };
  return (
    <div className="vl">
      <header>
        <div>
          <div className="vl-path">
            Distribusi <ChevronRight /> Operasional
          </div>
          <h1>Valve {data.valves.some((v) => v.isDemo) && <DemoBadge />}</h1>
        </div>
        <div className="vl-actions">
          <Button
            variant="outline"
            size="icon"
            aria-label="Segarkan"
            disabled={refresh}
            onClick={async () => {
              setRefresh(true);
              await muat(true);
              setRefresh(false);
            }}
          >
            <RefreshCw className={refresh ? 'animate-spin' : ''} />
          </Button>
          <Link className="vl-tv" href="/tv">
            <MonitorPlay />
            Mode TV
          </Link>
        </div>
      </header>
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      <div className="vl-tools">
        <label>
          <Search />
          <input
            aria-label="Cari valve"
            placeholder="Cari nama, kode atau wilayah"
            value={cari}
            onChange={(e) => {
              setCari(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <select
          aria-label="Filter SPAM"
          value={spam}
          onChange={(e) => {
            setSpam(e.target.value);
            setBak('');
            setPage(0);
          }}
        >
          <option value="*">Semua SPAM</option>
          {grup.map((g) => (
            <option key={g.kunci} value={g.kunci}>
              {g.nama}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter bak"
          value={bak}
          onChange={(e) => {
            setBak(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Semua bak</option>
          {kumpulan
            .flatMap((g) => g.lokasi)
            .map((l) => (
              <option key={l.bak.id} value={l.bak.id}>
                {l.bak.nama}
              </option>
            ))}
        </select>
      </div>
      <div className="vl-summary">
        {([null, ...kategori] as const).map((k) => {
          const n = k ? rows.filter((r) => r.status === k).length : rows.length;
          return (
            <button
              key={k ?? 'semua'}
              aria-pressed={filter === k}
              style={{ '--ink': k ? warna[k] : '#2463de' } as React.CSSProperties}
              onClick={() => {
                setFilter(k === filter ? null : k);
                setPage(0);
              }}
            >
              <span>
                <i />
                {k ? labelValve[k] : 'Semua valve'}
              </span>
              <strong>{n}</strong>
              {k && rows.length > 0 && <small>{persen((n / rows.length) * 100)}</small>}
            </button>
          );
        })}
      </div>
      <section className="vl-table">
        <div className="vl-row vl-head">
          <span>Valve / Kode</span>
          <span>SPAM / Bak</span>
          <span>Bukaan</span>
          <span>Tren 30 hari</span>
          <span>Status valve</span>
          <span>Terakhir dicatat</span>
          <span />
        </div>
        {!tampil.length && (
          <div className="vl-empty">
            <b>{semua.length ? 'Valve tidak ditemukan' : 'Belum ada valve'}</b>
            {semua.length > 0 && (
              <Button variant="outline" onClick={reset}>
                Hapus filter
              </Button>
            )}
          </div>
        )}
        {tampil.slice(awal, awal + halaman).map((r) => {
          const v = r.valve;
          const last = terakhir.get(v.id);
          return (
            <button
              key={v.id}
              type="button"
              className="vl-row"
              style={{ '--ink': warna[r.status] } as React.CSSProperties}
              onClick={() => setId(v.id)}
            >
              <span>
                <b title={v.nama}>{v.nama}</b>
                <small>
                  {v.kodePeta || 'Tanpa kode'} · {r.zona.length} wilayah
                </small>
              </span>
              <span>
                <b>{r.bak.spam || 'Tanpa SPAM'}</b>
                <small>{r.bak.nama}</small>
              </span>
              <span className="vl-buka">
                <b>{r.bukaanPct === null ? '—' : persen(r.bukaanPct)}</b>
                <small>
                  {r.putaran === null ? '—' : angka(r.putaran, 1)} / {angka(v.putaranPenuh, 1)} putaran
                </small>
              </span>
              <span className="vl-grafik">
                <Grafik riwayat={riwayat.get(v.id) ?? []} penuh={v.putaranPenuh} />
              </span>
              <span className="vl-status">
                <i />
                {labelValve[r.status]}
              </span>
              <span className="vl-time">
                {last ? (
                  <>
                    <b>{waktuTeks(last.waktu)}</b>
                    <small>{last.petugas}</small>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <ChevronRight />
            </button>
          );
        })}
        <footer>
          <span>
            {tampil.length ? awal + 1 : 0}–{Math.min(awal + halaman, tampil.length)} dari {tampil.length} valve
          </span>
          <Button variant="outline" size="icon" aria-label="Sebelumnya" disabled={!awal} onClick={() => setPage(halamanAktif - 1)}>
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Berikutnya"
            disabled={awal + halaman >= tampil.length}
            onClick={() => setPage(halamanAktif + 1)}
          >
            <ChevronRight />
          </Button>
        </footer>
      </section>
      <Sheet
        open={!!pilih}
        onOpenChange={(open) => {
          if (!open) setId(null);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {pilih && (
            <DetailValve
              key={pilih.valve.id}
              row={pilih}
              terakhir={terakhir.get(pilih.valve.id)}
              riwayat={riwayat.get(pilih.valve.id) ?? []}
              boleh={can('in_valve') && bolehIsiBak(pilih.bak.id)}
              selesai={() => {
                setId(null);
                void muat(true);
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
