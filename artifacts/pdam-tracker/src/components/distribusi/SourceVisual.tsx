import React, { useId } from 'react';
import { angka } from '@/lib/distribusi';
import './tank.css';
import './source.css';

interface Props {
  debit: number;
  kapasitas: number;
  /** Warna status sumber, dipakai busur meter. */
  warna: string;
}

function wavePath(amp: number, phase: number): string {
  let d = `M${-110 + phase} 0q37 ${-amp} 74 0`;
  for (let i = 0; i < 5; i++) d += 't74 0';
  return `${d}V260H${-110 + phase}Z`;
}

const WAVE_FRONT = wavePath(7, 0);
const WAVE_BACK = wavePath(10, 40);
const TETES: [number, string][] = [[62, '0s'], [98, '.5s'], [134, '1s']];
const R = 50;
const KELILING = 2 * Math.PI * R;
const BUSUR = KELILING * 0.75;

/** Bak penangkap sumber dengan pipa keluaran; kecepatan aliran mengikuti debit terhadap kapasitas. */
export function SourceVisual({ debit, kapasitas, warna }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const wg = `sw${uid}`;
  const cp = `sc${uid}`;
  const rasio = kapasitas > 0 ? Math.min(1, Math.max(0, debit / kapasitas)) : 0;
  const mengalir = debit > 0;
  const y = 236 - 150 * (0.25 + 0.65 * rasio);
  const kecepatan = `${Math.max(0.35, 2.2 - 1.85 * rasio)}s`;
  const aliran: React.CSSProperties = { opacity: mengalir ? 1 : 0, animationDuration: kecepatan };

  return (
    <svg className="bak-tank sumber-visual" viewBox="0 0 340 280" role="img" aria-label={`Debit ${angka(debit, 1)} liter per detik dari kapasitas ${angka(kapasitas, 1)}`}>
      <defs>
        <linearGradient id={wg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3fd8f5" />
          <stop offset=".6" stopColor="#1993ff" />
          <stop offset="1" stopColor="#0a49c9" />
        </linearGradient>
        <clipPath id={cp}>
          <rect x="30" y="86" width="136" height="150" rx="18" />
        </clipPath>
      </defs>
      <ellipse cx="98" cy="254" rx="86" ry="7" fill="#000" opacity=".1" />
      <rect x="22" y="78" width="152" height="166" rx="26" fill="var(--bak-glass)" stroke="var(--bak-tick)" strokeWidth="1.5" />
      <rect x="30" y="86" width="136" height="150" rx="18" fill="var(--bak-glass2)" />
      <g fill="#3fd8f5" className="sumber-fade" style={{ opacity: mengalir ? 1 : 0 }}>
        {TETES.map(([cx, delay]) => (
          <circle key={delay} className="sumber-tetes" cx={cx} cy="30" r="3.5" style={{ animationDelay: delay, animationDuration: kecepatan }} />
        ))}
      </g>
      <g clipPath={`url(#${cp})`}>
        <g className="bak-level" style={{ transform: `translateY(${y}px)` }}>
          <path className="bak-wave b sumber-ringan" d={WAVE_BACK} fill="#1993ff" opacity=".4" />
          <path className="bak-wave" d={WAVE_FRONT} fill={`url(#${wg})`} opacity=".94" style={mengalir ? undefined : { animationPlayState: 'paused' }} />
          <g fill="#e9fbff" className="sumber-ringan">
            <circle className="bak-bub" cx="70" cy="110" r="2.5" />
            <circle className="bak-bub" cx="120" cy="130" r="3" style={{ animationDelay: '1.7s' }} />
          </g>
        </g>
      </g>
      <path d="M160 214H350" fill="none" stroke="var(--bak-pipe)" strokeWidth="18" />
      <path className="bak-flow" d="M160 214H350" fill="none" stroke="#3fd8f5" strokeWidth="8" strokeLinecap="round" style={aliran} />
      <line x1="218" y1="194" x2="218" y2="234" stroke="var(--bak-tick)" strokeWidth="2" />
      <circle className="bak-valve" cx="218" cy="214" r="9" fill={mengalir ? 'var(--bak-on)' : 'var(--bak-mut)'} stroke="var(--bak-paper)" strokeWidth="3" />
      <g transform="translate(256 112)">
        <circle r={R} fill="none" stroke="var(--bak-glass)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${BUSUR} ${KELILING}`} transform="rotate(135)" />
        <circle className="sumber-busur" r={R} fill="none" stroke={warna} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${BUSUR * rasio} ${KELILING}`} transform="rotate(135)" style={{ opacity: rasio > 0 ? 1 : 0 }} />
        <text y="2" textAnchor="middle" fill="var(--bak-ink)" fontSize="24" fontWeight="600" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {angka(rasio * 100, 0)}%
        </text>
        <text y="20" textAnchor="middle" fill="var(--bak-mut)" fontSize="10.5">
          dari kapasitas
        </text>
      </g>
    </svg>
  );
}
