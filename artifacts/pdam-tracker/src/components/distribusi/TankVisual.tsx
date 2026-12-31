import { useId, type CSSProperties } from 'react';
import { meterBak, statusBak, type Bak } from '@/lib/distribusi';
import './reservoir.css';

interface Props {
  bak: Bak;
  tinggi: number | null;
  masuk: boolean;
  keluar: boolean;
  ringkas?: boolean;
  arah?: 'naik' | 'turun' | 'stabil';
}
const gelombang = 'M-64 0' + 'q12 -3 24 0t24 0'.repeat(10) + 'v160h-480z';
const aksen = { normal: '#5ae2c2', waspada: '#ffc35c', terganggu: '#ff816d' };

// Potongan melintang. Pipa keluar ditempatkan di bawah batas rendah, tetap di atas lantai.
export function TankVisual({ bak, tinggi, masuk, keluar, ringkas = false, arah = 'stabil' }: Props) {
  const id = 'r' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const isi = tinggi !== null && tinggi > 0;
  const y = (m: number) => 171 - 122 * Math.max(0, Math.min(1, m / bak.tinggi));
  const permukaan = y(tinggi ?? 0);
  const bawah = y(bak.batasBawah),
    atas = y(bak.batasAtas);
  const outlet = Math.min(170, bawah + Math.min(10, (171 - bawah) / 2));
  const lebar = Math.max(2, Math.min(11, (171 - bawah) * 0.8));
  const warna = tinggi === null ? '#83939c' : aksen[statusBak(bak, tinggi).tingkat];
  const aliran = keluar && isi && permukaan <= outlet;
  const tertanam = /gerunung/i.test(bak.nama);
  const url = (s: string) => 'url(#' + id + s + ')';
  const keterangan = tinggi === null ? 'Belum diukur' : meterBak(tinggi) + ' m, ' + statusBak(bak, tinggi).label;
  return (
    <svg
      className={'rv-potong' + (ringkas ? ' rv-tv' : '')}
      viewBox="0 0 328 201"
      role="img"
      aria-label={bak.nama + ' · ' + keterangan}
      style={{ '--rv-tempo': arah === 'stabil' ? '7s' : '4s' } as CSSProperties}
    >
      <defs>
        <linearGradient id={id + 'beton'} x2="0" y2="1">
          <stop stopColor="#bac3c4" />
          <stop offset=".15" stopColor="#8a969c" />
          <stop offset="1" stopColor="#586675" />
        </linearGradient>
        <linearGradient id={id + 'air'} x2="0" y2="1">
          <stop stopColor="#39c5de" />
          <stop offset=".34" stopColor="#078eae" />
          <stop offset="1" stopColor="#084668" />
        </linearGradient>
        <pattern id={id + 'tanah'} width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="#665847" />
          <path d="M-1 1L1 -1M0 10L10 0M9 11L11 9" stroke="#857460" strokeWidth="1" />
        </pattern>
        <clipPath id={id + 'ruang'}>
          <rect x="51" y="40" width="226" height="131" />
        </clipPath>
      </defs>
      {tertanam && (
        <>
          <path d="M2 29H326V187H2Z" fill={url('tanah')} opacity=".68" />
          <path d="M2 29H326" stroke="#939879" strokeWidth="4" />
        </>
      )}
      <path d="M38 34V183H290V34Z" fill={url('beton')} />
      <rect x="51" y="39" width="226" height="132" fill="#172934" />
      <path d="M34 25H294V40H34Z" fill={url('beton')} />
      <path d="M34 26H294M51 170H277" stroke="#e0e6e7" />
      <path d="M202 25V15H249V25M235 15V10H242V15" fill="#73848d" stroke="#435661" strokeWidth="2" />
      <path d="M198 14H253" stroke="#b7c4c7" strokeWidth="4" />
      <path d="M131 24V10Q131 5 137 5H148V12" stroke="#758b97" strokeWidth="6" fill="none" />
      <g clipPath={url('ruang')}>
        {isi && (
          <g className="rv-nilai" style={{ transform: 'translateY(' + permukaan + 'px)' }}>
            <path d={gelombang} fill="#a3edfa" opacity=".55" className="rv-gel rv-jauh" />
            <path d={gelombang} fill={url('air')} stroke="#92edfa" strokeWidth="1.4" className="rv-gel" />
          </g>
        )}
        {masuk && tinggi !== null && (
          <>
            <path d={'M89 44V' + (permukaan + 3)} stroke="#45cee4" strokeWidth="8" opacity=".7" />
            <path className="rv-arus" d={'M89 44V' + (permukaan + 3)} stroke="#d1fbff" strokeWidth="3" />
            <g className="rv-nilai" style={{ transform: 'translateY(' + permukaan + 'px)' }}>
              {[0, 1].map((i) => (
                <ellipse
                  key={i}
                  className="rv-riak"
                  style={{ animationDelay: i ? '.8s' : '0s' }}
                  cx="89"
                  cy="0"
                  rx="15"
                  ry="3"
                  fill="none"
                  stroke="#e6ffff"
                  strokeWidth="1.6"
                />
              ))}
            </g>
          </>
        )}
        {[atas, bawah].map((pos, i) => (
          <g key={i}>
            <path
              d={'M54 ' + pos + 'H275'}
              stroke={i ? '#ffc280' : '#deeef2'}
              strokeDasharray="5 4"
              strokeWidth="1.2"
            />
            {!ringkas && Math.abs(atas - bawah) > 18 && (
              <text
                x="267"
                y={pos > 56 ? pos - 4 : pos + 12}
                textAnchor="end"
                fontSize="10"
                fill="#fff"
                stroke="#132833"
                strokeWidth="2"
                paintOrder="stroke"
              >
                {i ? 'Batas bawah' : 'Batas atas'}
              </text>
            )}
          </g>
        ))}
        {Array.from({ length: 11 }, (_, i) => (
          <path key={i} d={'M51 ' + (171 - i * 12.2) + 'h' + (i % 5 ? 6 : 12)} stroke="#e6f7ff" opacity=".7" />
        ))}
      </g>
      <path d="M0 17H83Q89 17 89 23V47" fill="none" stroke="#536977" strokeWidth="12" />
      <path d="M0 15H83Q91 15 91 23V47" fill="none" stroke="#a8bdc5" strokeWidth="5" />
      {masuk && <path d="M0 17H83Q89 17 89 23V47" fill="none" className="rv-arus" stroke="#70e8fc" strokeWidth="4" />}
      <path d="M80 46H98M22 8V26M27 8V26" stroke="#92a7b2" strokeWidth="3" />
      <g transform={'translate(0 ' + outlet + ')'}>
        <path d="M267 0H328" stroke="#587080" strokeWidth={lebar} />
        <path d="M267 -1H328" stroke="#b1c6ca" strokeWidth={lebar * 0.53} />
        {aliran && <path className="rv-arus" d="M267 0H328" stroke="#6be8ff" strokeWidth={lebar * 0.4} />}
        <path d="M298 -7L316 7V-7L298 7ZM307 0V-12M301 -12H313" fill="#667887" stroke="#acc2cb" strokeWidth="2" />
      </g>
      {tinggi !== null && (
        <g className="rv-nilai" style={{ transform: 'translateY(' + permukaan + 'px)' }}>
          <path d="M31 -5L39 0L31 5Z" fill={warna} />
          {!ringkas && (
            <>
              <rect x="112" y="-11" width="88" height="22" rx="4" fill="#10232e" stroke={warna} />
              <text x="156" y="4" textAnchor="middle" fontSize="12" fontWeight="600" fill="white">
                {meterBak(tinggi)} m
              </text>
            </>
          )}
        </g>
      )}
      <path d="M32 185H296" stroke="#637883" strokeWidth="4" />
    </svg>
  );
}
