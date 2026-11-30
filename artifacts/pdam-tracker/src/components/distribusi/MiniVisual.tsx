import React, { useId } from 'react';
import './tank.css';
import './source.css';

const WAVE = 'M-40 0q10 -3 20 0t20 0t20 0t20 0t20 0t20 0V60H-40Z';

/** Bak kecil untuk skema alur: permukaan air setinggi persen isi. Diam di HP. */
export function MiniBak({ persen }: { persen: number | null }) {
  const cp = `mb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p = persen === null ? 0 : Math.min(100, Math.max(0, persen));
  const y = 41 - (34 * p) / 100;
  return (
    <svg className="bak-tank mini-visual h-12 w-12 shrink-0" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <clipPath id={cp}>
          <rect x="7" y="7" width="34" height="34" rx="6" />
        </clipPath>
      </defs>
      <rect x="5" y="5" width="38" height="38" rx="8" fill="var(--bak-glass)" stroke="var(--bak-tick)" strokeWidth="1.2" />
      {persen !== null && (
        <g clipPath={`url(#${cp})`}>
          <g className="bak-level" style={{ transform: `translateY(${y}px)` }}>
            <path className="mini-gelombang" d={WAVE} fill="#1993ff" opacity=".9" />
          </g>
        </g>
      )}
    </svg>
  );
}

/** Sumber kecil: air keluar dari pipa, kecepatan mengikuti debit terhadap kapasitas. Diam di HP. */
export function MiniSumber({ rasio }: { rasio: number | null }) {
  const r = rasio === null ? 0 : Math.min(1, Math.max(0, rasio));
  const mengalir = r > 0;
  return (
    <svg className="bak-tank mini-visual h-12 w-12 shrink-0" viewBox="0 0 48 48" aria-hidden>
      <rect x="5" y="5" width="38" height="38" rx="8" fill="var(--bak-glass)" stroke="var(--bak-tick)" strokeWidth="1.2" />
      <path d="M5 18H24V34" fill="none" stroke="var(--bak-pipe)" strokeWidth="9" strokeLinejoin="round" />
      {mengalir && (
        <>
          <path
            className="bak-flow mini-aliran"
            d="M7 18H24V40"
            fill="none"
            stroke="#3fd8f5"
            strokeWidth={2 + 3 * r}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ animationDuration: `${Math.max(0.4, 2 - 1.6 * r)}s` }}
          />
          <path d="M14 41h20" stroke="#1993ff" strokeWidth="3" strokeLinecap="round" opacity=".55" />
        </>
      )}
    </svg>
  );
}
