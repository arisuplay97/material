import type { JenisSumber } from '@/lib/distribusi';
import './reservoir.css';

export function InstalasiAir({ jenis, rasio }: { jenis: JenisSumber; rasio: number }) {
  const laju = Math.max(0.35, 1.65 - Math.min(1, rasio)) + 's';
  const alir = (d: string) =>
    rasio > 0 && (
      <path
        d={d}
        fill="none"
        className="rv-arus"
        stroke="#92f4ff"
        strokeWidth="3"
        style={{ animationDuration: laju }}
      />
    );
  const air = rasio > 0 ? '#148eaf' : '#456270';
  return (
    <svg className="rv-instalasi" width="124" height="65" viewBox="0 0 124 65" aria-hidden="true">
      <path fill="#647783" d="M3 58H121V61H3Z" />
      {jenis === 'ipa' ? (
        <>
          <path d="M5 21H116V56H5Z" fill="#284156" stroke="#a7b8ba" strokeWidth="3" />
          <path d="M7 31H114V54H7Z" fill={air} />
          <path d="M4 18H118M17 18V9H100V18M54 9V18" stroke="#abbcc7" strokeWidth="2" fill="none" />
          <path d="M36 23V46M70 56V32M93 23V46" stroke="#879eac" strokeWidth="4" />
          <path d="M44 44H64M44 48H64M44 52H64" stroke="#c6b185" strokeWidth="2" />
          {alir('M0 29H18Q24 29 24 39V46Q24 51 36 51H39V37H82V51H105V39H124')}
        </>
      ) : jenis === 'sumur' ? (
        <>
          <path d="M5 31H113V57H5Z" fill="#736b5e" />
          <path d="M5 44H113V56H5Z" fill={air} />
          <path d="M49 53V15H124" fill="none" stroke="#98aab7" strokeWidth="10" />
          <path d="M32 26H65V31H32ZM38 7H59V21H38Z" fill="#859da7" />
          {alir('M17 50H49V15H124')}
        </>
      ) : (
        <>
          {jenis !== 'intake' && <path d="M2 52V25L28 5L53 25L65 15L88 42V52Z" fill="#58736e" />}
          <path d="M2 49L27 26L44 38L61 29L81 52H2Z" fill="#485a60" />
          <path d="M2 47Q33 39 50 43T110 44V57H2Z" fill={air} />
          <path d="M72 32V56H109V32M68 32H113M92 47H124" fill="none" stroke="#a1b4bd" strokeWidth="5" />
          {alir(jenis === 'intake' ? 'M3 46Q26 54 50 47H124' : 'M29 24Q34 23 37 37T56 47H124')}
        </>
      )}
    </svg>
  );
}
