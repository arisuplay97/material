import { useState } from 'react';
import { LocateFixed, ArrowRight } from 'lucide-react';
import { dariUtm50S, garisUkur, type Pos } from '@/lib/topologiDigitasi';
import { Field } from './Isian';

const angka = (v: string) => (v.trim() ? Number(v.trim().replace(',', '.')) : NaN);
export function Presisi({ buat, fokus }: { buat: (pos: Pos, akhir?: Pos) => void; fokus: (pos: Pos) => void }) {
  const [utm, setUtm] = useState(false),
    [garis, setGaris] = useState(false);
  const [x, X] = useState(''),
    [y, Y] = useState(''),
    [jarak, J] = useState(''),
    [arah, A] = useState('');
  const [gps, G] = useState(''),
    [busy, setBusy] = useState(false);
  const pos: Pos | undefined = utm
    ? dariUtm50S(angka(x), angka(y))
    : Math.abs(angka(x)) <= 180 && Math.abs(angka(y)) <= 90
      ? [angka(x), angka(y)]
      : undefined;
  const akhir = garis && pos ? garisUkur(pos, angka(jarak), angka(arah)) : undefined;
  const lokasi = () => {
    if (!navigator.geolocation) {
      G('GPS membutuhkan izin lokasi dan HTTPS.');
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        setBusy(false);
        setUtm(false);
        X(c.longitude.toFixed(7));
        Y(c.latitude.toFixed(7));
        G('Akurasi GPS ±' + Math.ceil(c.accuracy) + ' m. Periksa posisi sebelum menyimpan.');
        fokus([c.longitude, c.latitude]);
      },
      () => {
        setBusy(false);
        G('GPS belum tersedia. Periksa izin lokasi.');
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };
  return (
    <div className="dg-stack">
      <div className="dg-between">
        <strong>Input koordinat</strong>
        <button className="dg-link" disabled={busy} onClick={lokasi}>
          <LocateFixed size={14} />
          {busy ? 'Melacak…' : 'GPS perangkat'}
        </button>
      </div>
      <select
        className="dg-input"
        aria-label="Sistem koordinat"
        value={utm ? 'utm' : 'geo'}
        onChange={(e) => {
          setUtm(e.target.value === 'utm');
          X('');
          Y('');
          G('');
        }}
      >
        <option value="geo">WGS 84 · Derajat desimal</option>
        <option value="utm">UTM 50S · EPSG 32750</option>
      </select>
      <div className="grid grid-cols-2 gap-2">
        <Field
          label={utm ? 'Easting (m)' : 'Bujur'}
          value={x}
          onChange={(v) => {
            X(v);
            G('');
          }}
        />
        <Field
          label={utm ? 'Northing (m)' : 'Lintang'}
          value={y}
          onChange={(v) => {
            Y(v);
            G('');
          }}
        />
      </div>
      {gps && <p className="dg-note">{gps}</p>}
      {x && y && !pos && <p className="dg-warning">Koordinat di luar rentang. Periksa zona dan urutan nilai.</p>}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={garis} onChange={(e) => setGaris(e.target.checked)} />
        Gambar pipa dari titik ini
      </label>
      {garis && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Panjang grid (m)" value={jarak} onChange={J} />
            <Field label="Azimut grid (°)" value={arah} onChange={A} />
          </div>
          <p className="dg-note">
            UTM 50S · 0° utara, 90° timur. Panjang tersimpan mengikuti geometri di permukaan bumi.
          </p>
        </>
      )}
      <div className="dg-between">
        <button className="dg-link" disabled={!pos} onClick={() => pos && fokus(pos)}>
          Lihat di peta
        </button>
        <button
          className="dg-primary"
          disabled={!pos || (garis && !akhir) || busy}
          onClick={() => pos && buat(pos, akhir)}
        >
          {garis ? 'Buat pipa' : 'Buat titik'}
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}
