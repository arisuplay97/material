import {
  PenTool,
  Pentagon,
  MousePointer2,
  Scissors,
  Trash2,
  GitMerge,
  Route,
  MapPin,
  Magnet,
  Crosshair,
  Spline,
  Waypoints,
} from 'lucide-react';
import type { ModeDigitasi, DigitasiPanelProps } from '../DigitasiPanel';

export function AlatGambar({
  drawReady,
  busy,
  mode,
  pilihMode,
  snapEnabled,
  setSnapEnabled,
  tebalPipa,
  setTebalPipa,
}: Pick<DigitasiPanelProps, 'tebalPipa' | 'setTebalPipa'> & {
  drawReady: boolean;
  busy: boolean;
  mode: ModeDigitasi;
  pilihMode: (next: ModeDigitasi) => void;
  snapEnabled: boolean;
  setSnapEnabled: (value: boolean) => void;
}) {
  const alat = (id: ModeDigitasi, label: string, nama: string, Ikon: typeof PenTool) => (
    <button
      key={id}
      type="button"
      aria-label={label}
      title={label}
      disabled={!drawReady || busy}
      aria-pressed={mode === id}
      className={id === 'hapus' ? 'dg-delete' : ''}
      onClick={() => pilihMode(mode === id ? null : id)}
    >
      <Ikon />
      {nama}
    </button>
  );
  return (
    <>
      <div className="dg-between">
        <span className="dg-section">Gambar objek</span>
        <label className="dg-snap" title="Menempel ke garis atau batas terdekat">
          <Magnet size={13} />
          Snap
          <input type="checkbox" checked={snapEnabled} onChange={(e) => setSnapEnabled(e.target.checked)} />
        </label>
      </div>
      <div className="dg-tools">
        {alat('pipa', 'Pipa · garis', 'Pipa', Route)}
        {alat('kurva', 'Kurva', 'Kurva', Spline)}
        {alat('aksesoris', 'Aksesoris · titik', 'Titik', MapPin)}
        {alat('area', 'Area · poligon', 'Area', Pentagon)}
      </div>
      <div className="dg-between">
        <span className="dg-section">Tebal pipa</span>
        <div className="dg-thickness" role="group" aria-label="Tebal pipa">
          {[1, 1.5, 2].map((n) => (
            <button
              key={n}
              aria-pressed={tebalPipa === n}
              title={n + ' px untuk pipa distribusi saat diperbesar'}
              onClick={() => setTebalPipa(n)}
            >
              <i style={{ height: n }} />
              {n.toLocaleString('id-ID')}
            </button>
          ))}
        </div>
      </div>
      <div className="dg-section">Ubah objek</div>
      <div className="dg-tools">
        {alat('edit', 'Edit bentuk', 'Bentuk', MousePointer2)}
        {alat('simpul', 'Simpul pipa', 'Simpul', Waypoints)}
        {alat('potong', 'Potong area', 'Potong', Scissors)}
        {alat('gabung', 'Gabung area', 'Gabung', GitMerge)}
      </div>
      <div className="dg-actions">
        {alat('presisi', 'Input koordinat', 'Koordinat & GPS', Crosshair)}
        {alat('hapus', 'Hapus objek', 'Hapus', Trash2)}
      </div>
    </>
  );
}
