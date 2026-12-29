import React, { useId, useMemo } from 'react';
import { meterBak } from '@/lib/distribusi';
import './tank.css';

interface Props {
  tinggi: number;
  kapasitas: number;
  batasBawah: number;
  batasAtas: number;
  arah: 'naik' | 'turun' | 'stabil';
  /** Laju bersih dalam L/detik, mengatur kecepatan animasi aliran. */
  laju: number;
}

function wavePath(amp: number, phase: number): string {
  let d = `M${-134 + phase} 0q49 ${-amp} 98 0`;
  for (let i = 0; i < 5; i++) d += 't98 0';
  return `${d}V400H${-134 + phase}Z`;
}

const WAVE_FRONT = wavePath(9, 0);
const WAVE_BACK = wavePath(12, 60);

const BUBBLES: [number, number, number, string][] = [
  [95, 190, 3, '0s'],
  [180, 230, 2, '1.3s'],
  [225, 170, 3.5, '2.6s'],
  [120, 260, 2.5, '3.4s'],
  [205, 120, 2, '.8s'],
];

export function TankVisual({ tinggi, kapasitas, batasBawah, batasAtas, arah, laju }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const wg = `wg${uid}`;
  const sg = `sg${uid}`;
  const tc = `tc${uid}`;

  const yOf = (m: number) => 376 - (300 * m) / kapasitas;
  const y = yOf(Math.min(Math.max(tinggi, 0), kapasitas));
  const naik = arah === 'naik';
  const turun = arah === 'turun';
  const kecepatan = `${Math.max(0.4, 1.6 - Math.abs(laju) / 25)}s`;
  const aliran = (tampil: boolean): React.CSSProperties => ({ opacity: tampil ? 1 : 0, animationDuration: kecepatan });

  const ticks = useMemo(() => {
    const step = kapasitas <= 8 ? 1 : kapasitas <= 20 ? 2 : 5;
    const out: { y: number; x2: number; m: number }[] = [];
    for (let m = 0, i = 0; m <= kapasitas + 1e-9; m += step, i++) {
      out.push({ y: 376 - (300 * m) / kapasitas, x2: i % 2 ? 72 : 78, m });
    }
    return out;
  }, [kapasitas]);

  const yBawah = yOf(batasBawah);
  const yAtas = yOf(batasAtas);

  return (
    <svg className="bak-tank" viewBox="0 0 340 410" role="img" aria-label={`Tinggi air ${meterBak(tinggi)} meter dari ${meterBak(kapasitas)} meter`}>
      <defs>
        <linearGradient id={wg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3fd8f5" />
          <stop offset=".55" stopColor="#1993ff" />
          <stop offset="1" stopColor="#0a49c9" />
        </linearGradient>
        <linearGradient id={sg} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={tc}>
          <rect x="62" y="76" width="196" height="300" rx="22" />
        </clipPath>
      </defs>
      <ellipse cx="160" cy="396" rx="118" ry="8" fill="#000" opacity=".1" />
      <rect x="54" y="68" width="212" height="316" rx="30" fill="var(--bak-glass)" stroke="var(--bak-tick)" strokeWidth="1.5" />
      <rect x="62" y="76" width="196" height="300" rx="22" fill="var(--bak-glass2)" />
      <g clipPath={`url(#${tc})`}>
        <g className="bak-level" style={{ transform: `translateY(${y}px)` }}>
          <path className="bak-wave b" d={WAVE_BACK} fill="#1993ff" opacity=".4" />
          <line className="bak-fade" x1="140" y1="-400" x2="140" y2="0" stroke="#3fd8f5" strokeWidth="6" style={{ opacity: naik ? 0.3 : 0 }} />
          <line className="bak-flow" x1="140" y1="-400" x2="140" y2="0" stroke="#bff3ff" strokeWidth="5" strokeLinecap="round" style={aliran(naik)} />
          <path className="bak-wave" d={WAVE_FRONT} fill={`url(#${wg})`} opacity=".94" />
          <g className="bak-fade" style={{ opacity: naik ? 1 : 0 }}>
            <ellipse className="bak-rip" cx="140" cy="0" rx="12" ry="3" fill="none" stroke="#e4fbff" strokeWidth="1.5" />
            <ellipse className="bak-rip r2" cx="140" cy="0" rx="12" ry="3" fill="none" stroke="#e4fbff" strokeWidth="1.5" />
          </g>
          <g fill="#e9fbff">
            {BUBBLES.map(([cx, cy, r, delay]) => (
              <circle key={delay} className="bak-bub" cx={cx} cy={cy} r={r} style={{ animationDelay: delay }} />
            ))}
          </g>
        </g>
        <g stroke="var(--bak-tick)">
          {ticks.map((t) => (
            <line key={t.m} x1="62" x2={t.x2} y1={t.y} y2={t.y} />
          ))}
        </g>
        <g stroke="var(--bak-tick)" strokeWidth="1" strokeDasharray="3 4" fill="var(--bak-mut)" fontSize="10">
          <line x1="62" x2="258" y1={yBawah} y2={yBawah} />
          <text x="252" y={yBawah < 92 ? yBawah + 13 : yBawah - 5} textAnchor="end" stroke="none">
            batas bawah
          </text>
          <line x1="62" x2="258" y1={yAtas} y2={yAtas} />
          <text x="252" y={yAtas < 92 ? yAtas + 13 : yAtas - 5} textAnchor="end" stroke="none">
            batas atas
          </text>
        </g>
      </g>
      <rect x="70" y="92" width="9" height="262" rx="4.5" fill={`url(#${sg})`} opacity=".7" />
      <g fill="none" stroke="var(--bak-pipe)" strokeWidth="18">
        <path d="M-10 40H140V84" />
        <path d="M246 346H350" />
      </g>
      <g fill="none" strokeWidth="8" strokeLinecap="round">
        <path className="bak-flow" d="M-10 40H140V80" stroke="#3fd8f5" style={aliran(naik)} />
        <path className="bak-flow" d="M246 346H350" stroke="#3fd8f5" style={aliran(turun)} />
      </g>
      <g stroke="var(--bak-tick)" strokeWidth="2">
        <line x1="70" y1="22" x2="70" y2="58" />
        <line x1="296" y1="326" x2="296" y2="366" />
      </g>
      <circle className="bak-valve" cx="70" cy="40" r="9" fill={naik ? 'var(--bak-on)' : 'var(--bak-mut)'} stroke="var(--bak-paper)" strokeWidth="3" />
      <circle className="bak-valve" cx="296" cy="346" r="9" fill={turun ? 'var(--bak-on)' : 'var(--bak-mut)'} stroke="var(--bak-paper)" strokeWidth="3" />
      <g className="bak-level" style={{ transform: `translateY(${y}px)` }}>
        <path d="M52 -6L60 0L52 6Z" fill="var(--bak-ink)" />
        <rect x="-6" y="-11" width="60" height="22" rx="11" fill="var(--bak-ink)" />
        <text x="24" y="4" textAnchor="middle" fill="var(--bak-paper)" fontSize="12" fontWeight="600">
          {meterBak(tinggi)} m
        </text>
      </g>
    </svg>
  );
}
