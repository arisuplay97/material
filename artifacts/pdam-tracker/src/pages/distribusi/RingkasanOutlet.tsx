import { ChevronRight } from 'lucide-react';
import { kategoriValve, labelValve, ringkasanOutlet } from '@/lib/distribusi-tv';
import type { HasilValve } from '@/lib/distribusi';

export function RingkasanOutlet({ valves, buka }: { valves: HasilValve[]; buka: () => void }) {
  const total = ringkasanOutlet(valves);
  return (
    <div className="tv-kolom lebar">
      <h2>Valve outlet</h2>
      <div className="tv-kartu tv-outlet">
        <div className="tv-kepala">
          <strong>{valves.length.toLocaleString('id-ID')} valve</strong>
          <button type="button" onClick={buka}>
            Rincian SPAM <ChevronRight size={16} />
          </button>
        </div>
        <div className="tv-proporsi" aria-hidden>
          {kategoriValve.map((k) => (
            <i key={k} className={k} style={{ flex: total[k] }} />
          ))}
        </div>
        {kategoriValve.map((k) => (
          <div className="tv-status-outlet" key={k}>
            <i className={k} />
            {labelValve[k]}
            <b>{total[k].toLocaleString('id-ID')}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
