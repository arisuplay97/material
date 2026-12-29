import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, ArrowUpRight, Waves } from 'lucide-react';
import { angka, meterBak, meterKeCmTeks, statusBak } from '@/lib/distribusi';
import { kategoriValve, labelValve, type GrupTv, type KondisiValve } from '@/lib/distribusi-tv';

const GILIR = 15000;
const urutan = ['normal', 'waspada', 'terganggu', 'kosong'] as const;

function Level({ grup, indeks }: { grup: GrupTv; indeks: number }) {
  const { bak, baca, persen } = grup.lokasi[indeks % grup.lokasi.length];
  const status = baca && statusBak(bak, baca.tinggi);
  return (
    <div className="vt-bak">
      <Waves />
      <span title={bak.nama}>{bak.nama}</span>
      {grup.lokasi.length > 1 && (
        <small>
          {1 + (indeks % grup.lokasi.length)}/{grup.lokasi.length}
        </small>
      )}
      <b className={status?.tingkat ?? 'kosong'}>{baca ? meterBak(baca.tinggi) + ' m' : 'Belum dicatat'}</b>
      {persen !== null && (
        <span className="vt-level">
          <i style={{ width: persen + '%' }} />
        </span>
      )}
    </div>
  );
}

function Ringkasan({ grup, indeks, buka }: { grup: GrupTv; indeks: number; buka: () => void }) {
  const { total, valves } = grup;
  const belum = grup.sumberBelumDiukur + grup.lokasi.filter((l) => !l.baca).length;
  return (
    <button className="vt-grup" type="button" onClick={buka}>
      <div className="vt-nama">
        <strong>{grup.nama}</strong>
        <span>{valves.length} valve</span>
        <ArrowUpRight />
      </div>
      <Level grup={grup} indeks={indeks} />
      <div className="vt-segmen" aria-label="Proporsi status valve">
        {urutan.map((k) => total[k] > 0 && <i key={k} className={k} style={{ flex: total[k] }} />)}
      </div>
      <div className="vt-hitung">
        {urutan.map((k) => (
          <div key={k}>
            <b className={k}>{total[k]}</b>
            <span>{labelValve[k]}</span>
          </div>
        ))}
      </div>
      <div className="vt-catatan">
        <span>
          {grup.sumber.length} sumber · {grup.lokasi.length} bak
        </span>
        {belum > 0 ? (
          <span className="waspada">{belum} belum diukur</span>
        ) : (
          <span className={grup.tingkat ?? 'kosong'}>
            {grup.lokasi.find((l) => l.masalah && !l.masalah.match(/^\d+ valve$/))?.masalah ||
              (total.terganggu + total.waspada
                ? total.terganggu + total.waspada + ' valve perlu diperiksa'
                : total.kosong || !valves.length
                  ? 'Data belum lengkap'
                  : 'Normal')}
          </span>
        )}
      </div>
    </button>
  );
}

interface Props {
  grup: GrupTv[];
  pilih: GrupTv | null;
  buka: (kunci: string) => void;
  baru: Set<string>;
}

export function PanelValveTv({ grup, pilih, buka, baru }: Props) {
  const [hal, setHal] = useState(0);
  const [jeda, setJeda] = useState(false);
  const [filter, setFilter] = useState<KondisiValve | null>(null);
  const [indeks, setIndeks] = useState(0);
  const semua = pilih ? [pilih] : grup;
  const total = semua.reduce(
    (h, g) => {
      for (const k of kategoriValve) h[k] += g.total[k];
      return h;
    },
    { normal: 0, waspada: 0, terganggu: 0, kosong: 0 },
  );
  const jumlah = semua.reduce((t, g) => t + g.valves.length, 0);
  const valves = pilih?.valves.filter((v) => !filter || filter === v.status) ?? [];
  const ukuran = pilih ? 20 : 6;
  const banyak = pilih ? valves.length : grup.length;
  const halaman = Math.max(1, Math.ceil(banyak / ukuran));
  const awal = (hal % halaman) * ukuran;
  const akhir = Math.min(banyak, awal + ukuran);
  const ubah = (f: KondisiValve | null) => {
    setFilter(f);
    setHal(0);
  };
  useEffect(() => {
    const tombol = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') setHal((i) => (i + 1) % halaman);
      if (e.key === 'ArrowLeft') setHal((i) => (i + halaman - 1) % halaman);
    };
    window.addEventListener('keydown', tombol);
    const timer = jeda
      ? null
      : window.setInterval(() => {
          setHal((i) => (i + 1) % halaman);
          setIndeks((i) => i + 1);
        }, GILIR);
    return () => {
      window.removeEventListener('keydown', tombol);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [jeda, halaman]);
  const kolom = pilih ? 4 : Math.min(3, banyak);
  return (
    <main className="vt">
      <div className="vt-stat">
        <button type="button" disabled={!pilih} aria-pressed={Boolean(pilih && !filter)} onClick={() => ubah(null)}>
          <strong>{jumlah}</strong>
          <span>Total valve</span>
        </button>
        {urutan.map((k) => (
          <button
            type="button"
            key={k}
            className={k}
            disabled={!pilih}
            aria-pressed={filter === k}
            onClick={() => ubah(filter === k ? null : k)}
          >
            <strong>{total[k]}</strong>
            <span>{labelValve[k]}</span>
          </button>
        ))}
      </div>
      <div className="vt-nav">
        {pilih ? (
          <>
            <select value={pilih.kunci} aria-label="Pilih SPAM" onChange={(e) => buka(e.target.value)}>
              {grup.map((g) => (
                <option value={g.kunci} key={g.kunci}>
                  {g.nama}
                </option>
              ))}
            </select>
            <Level grup={pilih} indeks={indeks} />
          </>
        ) : (
          <b>
            {grup.length} SPAM · {grup.reduce((n, g) => n + g.lokasi.length, 0)} bak
          </b>
        )}
        <span className="vt-range">
          {pilih ? 'Valve' : 'SPAM'} {banyak ? awal + 1 : 0}–{akhir} dari {banyak}
        </span>
        {halaman > 1 && (
          <>
            <button type="button" aria-label="Halaman sebelumnya" onClick={() => setHal((i) => (i + halaman - 1) % halaman)}>
              <ChevronLeft />
            </button>
            <b>
              {(hal % halaman) + 1} / {halaman}
            </b>
            <button type="button" aria-label="Halaman berikutnya" onClick={() => setHal((i) => (i + 1) % halaman)}>
              <ChevronRight />
            </button>
          </>
        )}
        {(halaman > 1 || semua.some((g) => g.lokasi.length > 1)) && (
          <button type="button" onClick={() => setJeda((v) => !v)}>
            {jeda ? <Play /> : <Pause />}
            {jeda ? 'Lanjut' : 'Otomatis 15 dtk'}
          </button>
        )}
      </div>
      <div
        className={'vt-grid' + (pilih ? ' vt-detail' : '')}
        style={{ '--kolom': kolom, '--baris': pilih ? 5 : Math.ceil(Math.min(6, banyak) / kolom) } as React.CSSProperties}
      >
        {!pilih && grup.slice(awal, akhir).map((g) => <Ringkasan key={g.kunci} grup={g} indeks={indeks} buka={() => buka(g.kunci)} />)}
        {pilih && !banyak && <p className="vt-kosong">{filter ? 'Tidak ada valve dengan status ini.' : 'Belum ada valve di SPAM ini.'}</p>}
        {pilih &&
          valves.slice(awal, akhir).map(({ valve, bak, status, bukaanPct, putaran, zona }) => (
            <article
              className={'vt-valve ' + status + (baru.has('valve:' + valve.id) ? ' baru' : '')}
              key={valve.id}
              title={valve.nama + ' · ' + bak.nama + ' · ' + zona.join(', ')}
            >
              <div>
                <strong>{valve.nama}</strong>
                <b>{bukaanPct === null ? '–' : angka(bukaanPct, 0) + '%'}</b>
              </div>
              <div>
                <span>{labelValve[status]}</span>
                <small>
                  {putaran === null ? '–' : angka(putaran, 1)} / {angka(valve.putaranPenuh, 1)} putaran
                </small>
              </div>
              <i>
                <u style={{ width: (bukaanPct ?? 0) + '%' }} />
              </i>
              <small>
                {bak.nama} · {zona.length} wilayah
              </small>
            </article>
          ))}
      </div>
      <div className="vt-kaki">
        <span>{pilih ? 'Pilih status untuk menyaring valve' : 'Pilih SPAM untuk melihat rincian valve'}</span>
        <span>
          {pilih
            ? 'Batas bak ' +
              meterKeCmTeks(pilih.lokasi[indeks % pilih.lokasi.length].bak.batasBawah) +
              '–' +
              meterKeCmTeks(pilih.lokasi[indeks % pilih.lokasi.length].bak.batasAtas) +
              ' cm'
            : 'Status valve berdasarkan persentase bukaan terakhir'}
        </span>
      </div>
    </main>
  );
}
