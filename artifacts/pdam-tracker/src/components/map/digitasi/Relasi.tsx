import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { area, request, hitung, m3, pct, bulanTeks, type Laporan } from '@/pages/nrw/model';
import { Field } from './Isian';
import type { DigitasiPanelProps } from '../DigitasiPanel';

export function Relasi({
  form,
  ubah,
  pipa,
  valves,
  bak,
}: { form: Record<string, any>; ubah: (k: string, v: string) => void; pipa: boolean } & Pick<
  DigitasiPanelProps,
  'valves' | 'bak'
>) {
  const { can } = useAuth();
  const boleh = can('nrw');
  const [data, setData] = useState<Laporan[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!boleh) return;
    const ctrl = new AbortController();
    request(undefined, ctrl.signal)
      .then((rows) =>
        setData(rows.filter((r) => r.data.jenis === 'DMA').sort((a, b) => b.data.bulan.localeCompare(a.data.bulan))),
      )
      .catch(() => {
        if (!ctrl.signal.aborted) setError(true);
      });
    return () => ctrl.abort();
  }, [boleh]);
  const field = pipa ? 'zona_dma' : 'dma';
  const dma = String(form[field] ?? '');
  const d = data?.find((r) => area(r.data) === 'DMA/' + dma.trim().toLocaleLowerCase('id-ID'))?.data;
  const valve = valves.find((v) =>
    form.valve_id ? Number(form.valve_id) === v.id : v.kodePeta && v.kodePeta === form.kode_aksesoris,
  );
  const id = valve?.bakId || Number(form.bak_id);
  const reservoir = bak.find((b) => b.id === id);
  let neraca;
  if (d)
    try {
      neraca = hitung(d);
    } catch {
      neraca = null;
    }
  return (
    <>
      <label className="text-xs font-semibold text-slate-600">
        Nama DMA
        <input
          className="dg-input mt-1 font-normal"
          value={dma}
          onChange={(e) => ubah(field, e.target.value)}
          list="dg-dma"
          placeholder="Pilih atau ketik nama"
        />
        <datalist id="dg-dma">
          {[...new Set(data?.map((r) => r.data.wilayah))].map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </label>
      <Field label="Kode meter induk" value={form.meter_induk} onChange={(v) => ubah('meter_induk', v)} />
      {boleh && (
        <div className="col-span-2 dg-note">
          {d && neraca ? (
            <>
              <div className="dg-between">
                <strong>NRW · {d.wilayah}</strong>
                <span>{bulanTeks(d.bulan)}</span>
              </div>
              <div className="dg-between">
                <span>
                  {m3(neraca.nrw)} m³ · {pct(neraca.rasio)}
                </span>
                <a
                  className="dg-link"
                  href={'/nrw/dma?wilayah=' + encodeURIComponent(d.wilayah)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Buka laporan ↗
                </a>
              </div>
            </>
          ) : error ? (
            'Laporan NRW belum dapat dimuat.'
          ) : !data ? (
            'Memuat laporan DMA…'
          ) : !dma ? (
            'Pilih DMA untuk melihat neraca air bulan terakhir.'
          ) : d ? (
            'Neraca belum valid.'
          ) : (
            'Belum ada laporan dengan nama DMA ini.'
          )}
        </div>
      )}
      {can('distribusi') && reservoir && (
        <div className="col-span-2 dg-note">
          <strong>
            {reservoir.nama}
            {valve ? ' · ' + valve.nama : ''}
          </strong>
          <div className="dg-between">
            <a className="dg-link" href={'/distribusi/diagnosis?bak=' + id} target="_blank" rel="noreferrer">
              Diagnosis distribusi ↗
            </a>
            <a
              className="dg-link"
              href={'/gis?warna=distribusi&bak=' + id + (valve ? '&valve=' + valve.id : '')}
              target="_blank"
              rel="noreferrer"
            >
              Lihat cakupan ↗
            </a>
          </div>
        </div>
      )}
    </>
  );
}
