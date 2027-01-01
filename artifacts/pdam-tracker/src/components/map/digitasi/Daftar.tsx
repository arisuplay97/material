import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, History, LocateFixed, Search, ScanLine, Loader2 } from 'lucide-react';
import { pusat, namaFitur, kodeFitur, type Fitur, type Pos, type periksaJaringan } from '@/lib/topologiDigitasi';

type Peta = { features: Fitur[]; fokus: (pos: Pos) => void };
export function Jaringan({ features, fokus }: Peta) {
  const [hasil, setHasil] = useState<ReturnType<typeof periksaJaringan>>();
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(40);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    setHasil(undefined);
    setError(false);
    setFilter('');
    const worker = new Worker(new URL('./cek.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      setHasil(e.data);
      worker.terminate();
    };
    worker.onerror = () => {
      setError(true);
      worker.terminate();
    };
    worker.postMessage(features);
    return () => worker.terminate();
  }, [features, retry]);
  if (error)
    return (
      <button className="dg-link" onClick={() => setRetry(retry + 1)}>
        Pemeriksaan gagal. Coba lagi
      </button>
    );
  if (!hasil)
    return (
      <div className="dg-note">
        <Loader2 className="inline animate-spin" size={14} /> Memeriksa sambungan…
      </div>
    );
  const { temuan, pipa, valve, sumber } = hasil;
  const jenis = [...new Set(temuan.map((t) => t.jenis))];
  const list = filter ? temuan.filter((t) => t.jenis === filter) : temuan;
  return (
    <div className="dg-stack">
      <div className="dg-overview">
        <ScanLine size={20} />
        <div>
          <strong>{temuan.length.toLocaleString('id-ID')} lokasi perlu ditinjau</strong>
          <small>
            {pipa} pipa · {valve} valve · {sumber} sumber terhubung
          </small>
        </div>
      </div>
      {!sumber && <div className="dg-note">Belum ada sumber terhubung. Jalur suplai belum bisa diperiksa.</div>}
      {!!temuan.length && (
        <>
          <select
            className="dg-input"
            aria-label="Jenis temuan"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setLimit(40);
            }}
          >
            <option value="">Semua temuan ({temuan.length})</option>
            {jenis.map((j) => (
              <option value={j} key={j}>
                {j} ({temuan.filter((t) => t.jenis === j).length})
              </option>
            ))}
          </select>
          <div className="dg-rows">
            {list.slice(0, limit).map((item, i) => (
              <button
                type="button"
                key={i}
                className="dg-row"
                onClick={() => fokus(item.pos)}
                title="Tampilkan di peta"
              >
                <span>
                  <strong>{item.nama}</strong>
                  <small className={item.jenis === 'Ujung bebas' ? '' : 'dg-warning'}>{item.jenis}</small>
                  <small>{item.info}</small>
                </span>
                <LocateFixed size={16} />
              </button>
            ))}
            {limit < list.length && (
              <button className="dg-link" onClick={() => setLimit(limit + 40)}>
                Tampilkan lagi
              </button>
            )}
          </div>
        </>
      )}
      <p className="dg-note">
        Hasil berdasarkan geometri jaringan yang dimuat. Ujung bebas bisa menjadi titik akhir layanan.
      </p>
    </div>
  );
}

export function Aset({
  features,
  fokus,
  edit,
  riwayat,
}: Peta & { edit: (f: Fitur) => void; riwayat: (f: Fitur) => void }) {
  const [cari, setCari] = useState(''),
    [jenis, setJenis] = useState(''),
    [limit, setLimit] = useState(40);
  const list = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return features.filter((f) => {
      const p = f.properties;
      return (
        p?._tabel &&
        (!jenis || p._tabel === jenis) &&
        (!q ||
          [
            namaFitur(p),
            kodeFitur(p),
            p.nomor_seri,
            p.referensi_aset,
            p.dma,
            p.zona_dma,
            p.spam,
            p.kategori,
            p.material,
          ]
            .join(' ')
            .toLowerCase()
            .includes(q))
      );
    });
  }, [features, jenis, cari]);
  return (
    <div className="dg-stack">
      <label className="relative">
        <Search className="absolute left-3 top-3 text-slate-400" size={14} />
        <input
          className="dg-input"
          style={{ paddingLeft: 34 }}
          aria-label="Cari aset"
          placeholder="Nama, kode, nomor seri, DMA…"
          value={cari}
          onChange={(e) => {
            setCari(e.target.value);
            setLimit(40);
          }}
        />
      </label>
      <div className="dg-between">
        <select
          className="dg-input"
          style={{ width: 'auto' }}
          aria-label="Jenis aset"
          value={jenis}
          onChange={(e) => {
            setJenis(e.target.value);
            setLimit(40);
          }}
        >
          <option value="">Semua jenis</option>
          <option value="gis_pipa">Pipa</option>
          <option value="gis_aksesoris">Aksesoris</option>
          <option value="gis_area">Area</option>
        </select>
        <small>{list.length.toLocaleString('id-ID')} aset</small>
      </div>
      <div className="dg-rows">
        {list.slice(0, limit).map((f) => {
          const p = f.properties,
            nama = namaFitur(p),
            pos = pusat(f);
          return (
            <div key={p._tabel + p.id} className="dg-row">
              <button className="dg-name" onClick={() => edit(f)} title="Lihat atau ubah atribut">
                <strong>{nama}</strong>
                <small>
                  {kodeFitur(p)} · {p.jenis || p.kategori}
                </small>
              </button>
              <button
                className="dg-icon"
                title="Tampilkan di peta"
                aria-label={'Lokasi ' + nama}
                disabled={!pos}
                onClick={() => pos && fokus(pos)}
              >
                <LocateFixed />
              </button>
              <button
                className="dg-icon"
                title="Riwayat aset"
                aria-label={'Riwayat ' + nama}
                onClick={() => riwayat(f)}
              >
                <History />
              </button>
              <button className="dg-icon" title="Ubah atribut" aria-label={'Ubah ' + nama} onClick={() => edit(f)}>
                <ChevronRight />
              </button>
            </div>
          );
        })}
      </div>
      {!list.length && <div className="dg-note">Tidak ada aset digitasi yang cocok.</div>}
      {limit < list.length && (
        <button className="dg-link" onClick={() => setLimit(limit + 40)}>
          Tampilkan lagi
        </button>
      )}
    </div>
  );
}
