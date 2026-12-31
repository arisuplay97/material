import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Minus, Volume2, VolumeX, X } from 'lucide-react';
import { meterKeCmTeks, statusBak, type DistribusiState, type Pembacaan } from '@/lib/distribusi';
import { perubahanBak, type UpdateBak } from '@/lib/distribusi-tv';

const DURASI = 8000;
const KUNCI_SUARA = 'distribusi:tv:suara';

function ingatSuara(aktif: boolean) {
  try {
    localStorage.setItem(KUNCI_SUARA, aktif ? '1' : '0');
  } catch {
    /* Preferensi berlaku di layar ini. */
  }
}

// Dua nada lonceng pendek. Satu AudioContext per layar, dibuka dari interaksi pengguna.
function lonceng(ctx: AudioContext) {
  for (const [nada, jeda, panjang] of [
    [1046.5, 0, 0.72],
    [698.46, 0.24, 1.18],
  ]) {
    const awal = ctx.currentTime + jeda;
    const suara = ctx.createOscillator();
    const volume = ctx.createGain();
    suara.frequency.value = nada;
    volume.gain.setValueAtTime(0, awal);
    volume.gain.linearRampToValueAtTime(0.14, awal + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, awal + panjang);
    suara.connect(volume).connect(ctx.destination);
    suara.start(awal);
    suara.stop(awal + panjang);
  }
}

export function NotifikasiBak({ data }: { data: DistribusiState }) {
  const terakhir = useRef<Pembacaan[]>(data.pembacaanTerakhir);
  const [antrian, setAntrian] = useState<UpdateBak[]>([]);
  const audio = useRef<AudioContext | null>(null);
  const [bunyi, setBunyi] = useState(false);
  const [gagal, setGagal] = useState(false);
  const senyap = useRef(false);
  const aktif = antrian[0];
  const tutup = () => setAntrian((a) => a.slice(1));

  async function aktifkan(uji: boolean) {
    try {
      const ctx = (audio.current ??= new AudioContext());
      await ctx.resume();
      if (ctx !== audio.current) return;
      if (uji) lonceng(ctx);
      setBunyi(true);
      setGagal(false);
    } catch {
      setGagal(true);
    }
  }

  useEffect(() => {
    // Peramban baru mengizinkan audio setelah interaksi. Hormati pilihan senyap.
    const buka = (event: Event) => {
      if (senyap.current) return;
      if (event.target instanceof Element && event.target.closest('.tv-audio')) return;
      try {
        if (localStorage.getItem(KUNCI_SUARA) === '0') return;
      } catch {
        /* peramban privat */
      }
      if (!audio.current || audio.current.state === 'suspended') void aktifkan(false);
    };
    document.addEventListener('click', buka);
    document.addEventListener('keydown', buka);
    return () => {
      document.removeEventListener('click', buka);
      document.removeEventListener('keydown', buka);
      void audio.current?.close();
      audio.current = null;
    };
  }, []);

  function aturSuara() {
    senyap.current = bunyi;
    ingatSuara(!bunyi);
    if (bunyi) {
      setBunyi(false);
      void audio.current?.close();
      audio.current = null;
    } else void aktifkan(true);
  }
  useEffect(() => {
    const masuk = perubahanBak(terakhir.current, data);
    terakhir.current = data.pembacaanTerakhir;
    if (!masuk.length) return;
    setAntrian((a) => [...a.filter((x) => !masuk.some((n) => n.bak.id === x.bak.id)), ...masuk]);
  }, [data]);
  const bolehBunyi = useRef(bunyi);
  bolehBunyi.current = bunyi;
  useEffect(() => {
    if (!aktif) return;
    const ctx = audio.current;
    let selesai = false;
    if (bolehBunyi.current && ctx) {
      void ctx
        .resume()
        .then(() => {
          if (!selesai && ctx === audio.current && bolehBunyi.current) lonceng(ctx);
        })
        .catch(() => {
          if (!selesai) {
            setBunyi(false);
            setGagal(true);
          }
        });
    }
    const timer = window.setTimeout(tutup, DURASI);
    return () => {
      selesai = true;
      window.clearTimeout(timer);
    };
  }, [aktif]);

  const tombol = (
    <button
      type="button"
      aria-pressed={bunyi}
      onClick={aturSuara}
      className="tv-audio"
      title={bunyi ? 'Matikan suara' : 'Aktifkan dan uji bunyi pembaruan bak'}
    >
      {bunyi ? <Volume2 /> : <VolumeX />} {bunyi ? 'Suara aktif' : gagal ? 'Coba suara' : 'Aktifkan suara'}
    </button>
  );
  if (!aktif) return tombol;
  const { bak, baca, awal } = aktif;
  const selisih = awal === null ? 0 : baca.tinggi - awal;
  const st = statusBak(bak, baca.tinggi);
  const arah = selisih > 0 ? 'Naik' : selisih < 0 ? 'Turun' : awal === null ? 'Data awal' : 'Tetap';
  const Ikon = selisih > 0 ? ArrowUp : selisih < 0 ? ArrowDown : Minus;
  const persen = (m: number) => Math.min(100, (100 * m) / bak.tinggi) + '%';
  const batas =
    baca.tinggi >= bak.tinggi
      ? 'Kapasitas ' + meterKeCmTeks(bak.tinggi)
      : baca.tinggi > bak.batasAtas
        ? 'Batas atas ' + meterKeCmTeks(bak.batasAtas)
        : st.tingkat === 'normal'
          ? 'Rentang normal ' + meterKeCmTeks(bak.batasBawah) + '–' + meterKeCmTeks(bak.batasAtas)
          : 'Batas bawah ' + meterKeCmTeks(bak.batasBawah);
  return (
    <>
      {tombol}
      <div className="tv-overlay" key={baca.id + '/' + baca.edit?.pada} role="status" aria-live="polite">
        <div
          className={'tv-update ' + st.tingkat}
          style={
            {
              '--durasi': DURASI + 'ms',
              '--awal': persen(awal ?? baca.tinggi),
              '--akhir': persen(baca.tinggi),
            } as React.CSSProperties
          }
        >
          <button type="button" aria-label="Tutup pembaruan" onClick={tutup}>
            <X />
          </button>
          <div className="tv-meter">
            <i />
            <b style={{ bottom: persen(bak.batasAtas) }} />
            <b style={{ bottom: persen(bak.batasBawah) }} />
          </div>
          <div className="tv-update-isi">
            <small>
              {baca.edit ? 'Koreksi' : 'Pembaruan'} tinggi air{bak.spam ? ' · ' + bak.spam : ''}
            </small>
            <h3>{bak.nama}</h3>
            <div className="tv-update-angka">
              <strong>
                {meterKeCmTeks(baca.tinggi)} <span>cm</span>
              </strong>
              <b>
                <Ikon /> {arah}
                {selisih !== 0 && ' ' + meterKeCmTeks(Math.abs(selisih)) + ' cm'}
              </b>
            </div>
            <div className="tv-update-batas">
              <b>{st.label}</b> {batas} cm
            </div>
            <p>
              Diperbarui oleh <b>{baca.edit?.oleh || baca.petugas}</b> ·{' '}
              {new Date(baca.edit?.pada ?? baca.waktu).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Makassar',
              })}{' '}
              WITA
            </p>
          </div>
          <u />
        </div>
      </div>
    </>
  );
}
