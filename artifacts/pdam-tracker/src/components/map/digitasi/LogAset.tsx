import { RotateCcw } from 'lucide-react';
import { type Fitur, namaFitur } from '@/lib/topologiDigitasi';
export type Riwayat = {
  id: number;
  waktu: string;
  user_nama?: string;
  tabel: string;
  fitur_ids: number[];
  aksi: string;
  dibatalkan_pada?: string | null;
  label?: string;
};
function waktuLokal(value: string) {
  return new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', dateStyle: 'medium', timeStyle: 'short' });
}

export function LogAset({
  subjek,
  riwayat,
  busy,
  setKonfirmasi,
  memuat,
  muatRiwayat,
}: {
  subjek?: Fitur;
  riwayat: Riwayat[];
  busy: boolean;
  setKonfirmasi: (r: Riwayat) => void;
  memuat: boolean;
  muatRiwayat: () => void;
}) {
  return (
    <>
      <div className="dg-between">
        <strong>{subjek ? namaFitur(subjek.properties) : 'Riwayat perubahan'}</strong>
        {subjek ? (
          <button className="dg-link" onClick={() => muatRiwayat()}>
            Semua
          </button>
        ) : (
          <small>WITA</small>
        )}
      </div>
      {memuat ? (
        <p>Memuat riwayat…</p>
      ) : !riwayat.length ? (
        <p className="dg-note">Belum ada perubahan tercatat.</p>
      ) : (
        <div className="dg-rows">
          {riwayat.map((item) => (
            <div key={item.id} className="dg-row">
              <span>
                <strong>{item.label || item.aksi}</strong>
                <small>
                  {item.aksi} · {item.user_nama || 'Petugas'}
                </small>
                <small>{waktuLokal(item.waktu)} WITA</small>
              </span>
              {item.dibatalkan_pada ? (
                <small>Dibatalkan</small>
              ) : (
                item.aksi !== 'batal' && (
                  <button
                    className="dg-icon"
                    disabled={busy}
                    title="Batalkan perubahan"
                    aria-label={'Batalkan ' + item.label}
                    onClick={() => setKonfirmasi(item)}
                  >
                    <RotateCcw />
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
