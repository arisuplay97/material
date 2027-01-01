import { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  FileUp,
  PencilLine,
  Plus,
  RefreshCw,
  Waves,
} from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { NeracaAir } from './NeracaAir';
import { Perbandingan } from './Perbandingan';
import { useMenuAktif } from '@/components/layout/menu';
import { Input } from './Input';
import {
  area,
  bulanTeks,
  geser,
  hitung,
  kunci,
  m3,
  nama,
  pct,
  persen,
  perubahanPoin,
  pesan,
  rekap,
  request,
  sekarang,
  unduh,
  type Laporan,
  type Isian,
} from './model';
import './style.css';

function Rincian({ row, close }: { row: Laporan; close: () => void }) {
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="nrw w-[96%] max-w-xl">
        <div>
          <DialogTitle>Rincian perhitungan</DialogTitle>
          <DialogDescription className="mt-1">
            {nama(row.data)} · {bulanTeks(row.data.bulan)}
          </DialogDescription>
        </div>
        <NeracaAir row={row} />
      </DialogContent>
    </Dialog>
  );
}

function Ringkasan({
  row,
  history,
  lihat,
  edit,
}: {
  row: Laporan;
  history: Laporan[];
  lihat: () => void;
  edit: () => void;
}) {
  const [rentang, setRentang] = useState(12);
  const h = hitung(row.data);
  const tren = Array.from({ length: rentang }, (_, i) => {
    const bulan = geser(row.data.bulan, i - rentang + 1);
    const r = history.find((x) => x.data.bulan === bulan);
    return { bulan, rasio: r ? hitung(r.data).rasio : null };
  });
  const total = rekap(
    history.filter((r) => r.data.bulan >= tren[0].bulan && r.data.bulan <= row.data.bulan).map((r) => r.data),
  )!;
  const last = history.find((r) => r.data.bulan === geser(row.data.bulan, -1));
  const delta = last ? perubahanPoin(h, hitung(last.data)) : null;
  const rincian: [string, number, string][] = [];
  if (h.resmi !== null) rincian.push(['Resmi tak tertagih', h.resmi, '#13a38a']);
  if (h.semu !== null) rincian.push(['Nonfisik (estimasi)', h.semu, '#ee9b36']);
  if (h.fisik !== null) rincian.push(['Fisik (estimasi)', h.fisik, 'var(--ink)']);
  else rincian.push(['Belum terurai', h.nrw - (h.resmi ?? 0) - (h.semu ?? 0), '#a1a1aa']);
  const values = tren.flatMap((t) => (t.rasio === null ? [] : [t.rasio]));
  const low = Math.max(0, Math.floor((Math.min(...values) - 1) / 5) * 5);
  const high = Math.min(100, Math.ceil((Math.max(...values) + 1) / 5) * 5);
  return (
    <>
      <section className="metrics">
        <div className="panel">
          <h3>Persentase NRW</h3>
          <strong>{pct(h.rasio)}</strong>
          {delta === null ? (
            <small>Bulan lalu belum tersedia</small>
          ) : (
            <small className="flex items-center gap-1">
              <b className={delta > 0 ? 'up' : delta < 0 ? 'down' : ''}>
                {delta < 0 ? <ArrowDownRight /> : delta > 0 ? <ArrowUpRight /> : null}
                {Math.abs(delta).toLocaleString('id-ID', { minimumFractionDigits: 2 })} poin
              </b>{' '}
              vs bulan lalu
            </small>
          )}
        </div>
        <div className="panel">
          <h3>Volume NRW</h3>
          <strong>
            {m3(h.nrw)} <i>m³</i>
          </strong>
          <small>Masuk bersih − tertagih</small>
        </div>
        <div className="panel">
          <h3>Masuk bersih</h3>
          <strong>
            {m3(h.input)} <i>m³</i>
          </strong>
          <small>
            {m3(h.masuk)} masuk − {m3(h.transfer)} keluar
          </small>
        </div>
        <div className="panel">
          <h3>Volume tertagih</h3>
          <strong>
            {m3(h.tagih)} <i>m³</i>
          </strong>
          <small>{pct(persen(h.tagih, h.input))} dari pasokan</small>
        </div>
      </section>
      <div className="charts">
        <section className="panel chart">
          <div className="bar">
            <h2>Tren NRW</h2>
            <div className="periods">
              {[6, 12].map((n) => (
                <button key={n} aria-pressed={rentang === n} onClick={() => setRentang(n)}>
                  {n} bulan
                </button>
              ))}
            </div>
          </div>
          <div className="plot">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={tren} margin={{ left: 0, right: 18, top: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="isiNrw" x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor="var(--accent)" stopOpacity=".22" />
                    <stop offset="1" stopColor="var(--accent)" stopOpacity=".015" />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--line)" />
                <XAxis
                  dataKey="bulan"
                  axisLine={false}
                  tickLine={false}
                  tickMargin={9}
                  tickFormatter={(s) => bulanTeks(s, 'short').split(' ')[0]}
                  minTickGap={8}
                  tick={{ fill: 'var(--quiet)', fontSize: 11 }}
                />
                <YAxis
                  width={42}
                  axisLine={false}
                  tickLine={false}
                  domain={[low, high]}
                  tickFormatter={(v) => v + '%'}
                  tick={{ fill: 'var(--quiet)', fontSize: 11 }}
                />
                <Tooltip
                  labelFormatter={(l) => bulanTeks(String(l))}
                  formatter={(v) => [pct(Number(v)), 'NRW']}
                  contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--line)', borderRadius: 9 }}
                />
                <Area
                  dataKey="rasio"
                  type="linear"
                  baseValue={low}
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  dot={{ r: 3.6, fill: 'var(--card-bg)', strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                  fill="url(#isiNrw)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="caption">
            <span>
              NRW gabungan <strong>{pct(total.rasio)}</strong>
            </span>
            <span>
              {values.length} dari {rentang} bulan terisi
            </span>
          </div>
        </section>
        <section className="panel chart">
          <div className="bar">
            <h2>Komponen NRW</h2>
            <button className="bare" onClick={lihat} aria-label="Rincian perhitungan">
              <CircleHelp size={17} />
            </button>
          </div>
          <div className="parts">
            <div className="stack" aria-hidden>
              {rincian.map(([label, n, color]) => (
                <div key={label} style={{ width: h.nrw ? (n / h.nrw) * 100 + '%' : 0, background: color }} />
              ))}
            </div>
            {rincian.map(([label, n, color]) => (
              <div className="part" key={label}>
                <span>
                  <i style={{ background: color }} />
                  {label}
                </span>
                <b>{m3(n)} m³</b>
              </div>
            ))}
            {h.fisik === null && (
              <small>Lengkapi konsumsi resmi tak tertagih dan estimasi nonfisik untuk menghitung sisa fisik.</small>
            )}
            <div className="part total">
              <strong>Total NRW</strong>
              <strong>{m3(h.nrw)} m³</strong>
            </div>
          </div>
          <div className="caption">
            <button className="bare" onClick={lihat}>
              <BookOpen size={14} />
              Lihat perhitungan
            </button>
            <button className="bare" onClick={edit}>
              <PencilLine size={14} />
              Koreksi
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
const urut = (a: Laporan, b: Laporan) =>
  b.data.bulan.localeCompare(a.data.bulan) || nama(a.data).localeCompare(nama(b.data));
export default function Nrw() {
  const { href, halaman } = useMenuAktif();
  const dma = href === '/nrw/dma';
  const analisis = href === '/nrw/analisis';
  const neraca = href === '/nrw/neraca';
  const [list, setList] = useState<Laporan[]>([]);
  const [scope, setScope] = useState(() => {
    const wilayah = new URLSearchParams(window.location.search).get('wilayah');
    return dma && wilayah ? 'DMA/' + wilayah.toLocaleLowerCase('id-ID') : '';
  });
  const [bulan, setBulan] = useState('');
  const [dialog, setDialog] = useState<'baru' | 'impor' | 'edit' | 'lihat' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, refresh] = useState(0);
  const [limit, setLimit] = useState(6);
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError('');
    request(undefined, ctrl.signal)
      .then((rows) => {
        if (!ctrl.signal.aborted) setList(rows.sort(urut));
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(pesan(e));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [reload]);
  const laporan = dma ? list.filter((r) => r.data.jenis === 'DMA') : list;
  const areas = new Map(laporan.map((r) => [area(r.data), nama(r.data)]));
  const key = areas.has(scope) ? scope : areaAwal(laporan);
  const history = laporan.filter((r) => area(r.data) === key);
  const row = history.find((r) => r.data.bulan === bulan) ?? history[0];
  function selesai(rows: Laporan[]) {
    const keys = new Set(rows.map((r) => kunci(r.data)));
    setList([...rows, ...list.filter((r) => !keys.has(kunci(r.data)))].sort(urut));
    const d = rows.sort(urut)[0].data;
    setScope(area(d));
    setBulan(d.bulan);
    setDialog(null);
    toast.success(rows.length + ' laporan NRW tersimpan.');
  }
  const awal: Isian = {
    jenis: dma ? 'DMA' : row?.data.jenis ?? 'Cabang',
    wilayah: row?.data.wilayah ?? '',
    bulan: row && history[0].data.bulan < sekarang() ? geser(history[0].data.bulan, 1) : sekarang(),
    masuk: '',
    transfer: '',
    meter: '',
    nonmeter: '',
    resmi: '',
    semu: '',
    acuan: '',
  };
  return (
    <div className="nrw page">
      <div className="bar">
        <div>
          <h1>{halaman}</h1>
          <p className="muted">{dma ? 'District Metered Area · Zona layanan bermeter' :
            analisis ? 'Perbandingan antarwilayah dalam lingkup yang sama' :
            neraca ? 'Rekonsiliasi pasokan, konsumsi resmi dan kehilangan air' : 'Air tak berekening · Non-Revenue Water'}</p>
        </div>
        <div className="actions">
          {!dma && <button className="nb" disabled={loading || !!error} onClick={() => setDialog('impor')}>
            <FileUp />
            Impor Excel
          </button>}
          <button className="nb main" disabled={loading || !!error} onClick={() => setDialog('baru')}>
            <Plus />
            Input laporan
          </button>
        </div>
      </div>
      {loading ? (
        <p role="status">Memuat laporan NRW…</p>
      ) : error ? (
        <div role="alert" className="bar">
          {error}
          <button className="nb" onClick={() => refresh((n) => n + 1)}>
            Coba lagi
          </button>
        </div>
      ) : !row ? (
        <section className="panel kosong">
          <Waves size={32} className="mx-auto text-[var(--accent)]" />
          <h2>Belum ada laporan {dma ? 'DMA' : 'NRW'}</h2>
          <p>{dma ? 'Pilih Input laporan untuk mencatat zona bermeter. Gunakan bacaan meter batas dan rekening pelanggan di zona yang sama.' :
            'Pilih Input laporan untuk mencatat volume masuk, transfer antarunit dan volume tertagih. Untuk banyak bulan, gunakan template di Impor Excel.'}</p>
          <p className="muted">NRW (%) = (volume masuk bersih − volume tertagih) ÷ volume masuk bersih × 100</p>
        </section>
      ) : (
        <>
          <div className="bar filters">
            <div className="actions">
              <select
                aria-label="Wilayah"
                value={key}
                onChange={(e) => {
                  setScope(e.target.value);
                  setBulan('');
                  setLimit(6);
                }}
              >
                {[...areas].map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <select aria-label="Bulan laporan" value={row.data.bulan} onChange={(e) => setBulan(e.target.value)}>
                {history.map(({ data: d }) => (
                  <option key={d.bulan} value={d.bulan}>
                    {bulanTeks(d.bulan)}
                  </option>
                ))}
              </select>
              <button aria-label="Muat ulang" className="nb" onClick={() => refresh((n) => n + 1)}>
                <RefreshCw />
              </button>
            </div>
            <p className="muted break-words">
              {row.data.acuan} · v{row.versi}
            </p>
          </div>
          {neraca ? (
            <section className="panel px-5 py-4">
              <div className="bar mb-3">
                <h2>{nama(row.data)} · {bulanTeks(row.data.bulan)}</h2>
                <button className="nb" onClick={() => setDialog('edit')}><PencilLine /> Koreksi</button>
              </div>
              <NeracaAir row={row} />
            </section>
          ) : analisis || dma ? (
            <Perbandingan list={laporan} pilihan={row.data} dma={dma}
              pilih={(d) => { setScope(area(d)); setBulan(d.bulan); setLimit(6); }} />
          ) : <Ringkasan row={row} history={history} edit={() => setDialog('edit')} lihat={() => setDialog('lihat')} />}
          <section className="panel riwayat">
            <div className="bar">
              <h2>Riwayat bulanan · {nama(row.data)}</h2>
              <button className="nb" onClick={() => unduh(history).catch((e) => toast.error(pesan(e)))}>
                <Download />
                Ekspor Excel
              </button>
            </div>
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Bulan</th>
                    <th>Masuk bersih (m³)</th>
                    <th>Tertagih (m³)</th>
                    <th>NRW (m³)</th>
                    <th>NRW (%)</th>
                    <th>Rincian</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, limit).map((r) => {
                    const d = r.data,
                      h = hitung(d);
                    return (
                      <tr key={d.bulan} className={r === row ? 'selected' : ''}>
                        <td>
                          <button className="bare" onClick={() => setBulan(d.bulan)}>
                            {bulanTeks(d.bulan)}
                            {r === row && <Check size={14} />}
                          </button>
                        </td>
                        <td>{m3(h.input)}</td>
                        <td>{m3(h.tagih)}</td>
                        <td>{m3(h.nrw)}</td>
                        <td>
                          <strong>{pct(h.rasio)}</strong>
                        </td>
                        <td>
                          <button
                            className="bare"
                            onClick={() => {
                              setBulan(d.bulan);
                              setDialog('lihat');
                            }}
                          >
                            Lihat
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {history.length > limit && (
              <button className="bare mx-auto my-3" onClick={() => setLimit((n) => n + 12)}>
                Bulan sebelumnya <ChevronDown size={14} />
              </button>
            )}
          </section>
          {dialog === 'lihat' && <Rincian row={row} close={() => setDialog(null)} />}
        </>
      )}
      {dialog && dialog !== 'lihat' && (
        <Input
          dma={dma}
          list={list}
          edit={dialog === 'edit' ? row : undefined}
          awal={dialog === 'edit' ? row.data : awal}
          impor={dialog === 'impor'}
          tutup={() => setDialog(null)}
          selesai={selesai}
        />
      )}
    </div>
  );
}
function areaAwal(list: Laporan[]) {
  return list.length ? area(list[0].data) : '';
}
