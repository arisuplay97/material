import { useEffect, useState } from 'react';
import type { Map as Peta } from 'maplibre-gl';
import type { Bak } from '@/lib/distribusi';
import lokasi from '../../../../../praya-3d/src/lokasi.json';

type Props = { map: Peta | null; bak?: Bak[]; tutupLegenda: () => void };
const ID = 'landmark-loteng';

// Tapak persegi panjang lokal dengan rotasi searah jarum jam dari timur.
// Hanya ekstrusi latar peta vektor yang disaring, data aset tetap utuh.
function tapakModel(daftar: typeof lokasi) {
  return daftar.flatMap((t) => {
    if (!t.tapak) return [];
    const [w, h, a, u = 0, v = 0] = t.tapak;
    const tepi = [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
      [-w, -h],
    ].map(([x, z]) => [
      t.lng + ((x + u) * Math.cos(a) - (z + v) * Math.sin(a)) / 110000,
      t.lat - ((x + u) * Math.sin(a) + (z + v) * Math.cos(a)) / 110574,
    ]);
    return [[tepi]];
  });
}

export default function Jelajah3D({ map, bak, tutupLegenda }: Props) {
  const [aktif, setAktif] = useState('');
  const [gagal, setGagal] = useState(false);
  const lokasiBak = bak?.find(
    (b) =>
      b.isDemo === false &&
      /\bgerunung\b/i.test(b.nama) &&
      b.lat != null &&
      b.lat > -9.12 &&
      b.lat < -8.18 &&
      b.lng != null &&
      b.lng > 115.82 &&
      b.lng < 116.75,
  );
  const lat = lokasiBak?.lat,
    lng = lokasiBak?.lng;
  const daftar = [...lokasi];
  if (lat != null && lng != null) {
    daftar.push({
      id: 'gerunung',
      nama: 'Bak Gerunung',
      wilayah: 'Praya',
      lng,
      lat,
      zoom: 19,
      arah: -26,
      tapak: [12, 9, 0],
    });
  }

  useEffect(() => {
    if (!map) return;
    let batal = false;
    let pasang: (() => void) | undefined;
    const lepas = () => {
      batal = true;
      if (pasang) map.off('style.load', pasang);
    };
    map.once('remove', lepas);
    setGagal(false);
    void import('../../../../../praya-3d/src/atlas.js')
      .then(({ atlas }) => {
        if (batal) return;
        pasang = () => {
          if (batal || map.getLayer(ID)) return;
          const urutan = map.getStyle()?.layers;
          if (!urutan?.length) return;
          const sebelum = urutan.find(
            (l) => l.type === 'symbol' || (l.id.startsWith('pdam-') && !l.id.startsWith('pdam-raster')),
          )?.id;
          try {
            map.addLayer(atlas(lat == null || lng == null ? undefined : { lat, lng }), sebelum);
            if (map.getLayer('building-3d')) {
              map.setFilter('building-3d', [
                'any',
                ['<', ['zoom'], 14.25],
                ['>', ['distance', { type: 'MultiPolygon', coordinates: tapakModel(daftar) }], 0],
              ]);
            }
            setGagal(false);
          } catch {
            setGagal(true);
          }
        };
        map.on('style.load', pasang);
        if (map.isStyleLoaded() || map.getLayer('pdam-boundaries-fill')) pasang();
      })
      .catch(() => {
        if (!batal) setGagal(true);
      });
    return () => {
      map.off('remove', lepas);
      if (!batal && map.getLayer(ID)) {
        map.removeLayer(ID);
        if (map.getLayer('building-3d')) map.setFilter('building-3d', null);
      }
      lepas();
    };
  }, [map, lat, lng]);

  useEffect(() => {
    if (!map || !aktif) return;
    const reset = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) setAktif('');
    };
    map.on('movestart', reset);
    return () => {
      map.off('movestart', reset);
    };
  }, [map, aktif]);

  function kunjungi(id: string) {
    const t = daftar.find((l) => l.id === id);
    if (!t || !map) return;
    tutupLegenda();
    setAktif(id);
    const [x, y] = t.fokus ?? [t.lng, t.lat];
    const koreksi = Math.min(0, Math.log2(Math.max(0.42, map.getContainer().clientWidth / 900)));
    map.flyTo({ center: [x, y], zoom: t.zoom + koreksi, pitch: 51, bearing: t.arah, duration: 1550 });
  }

  return (
    <select
      className="h-8 max-w-[184px] shrink-0 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700"
      aria-label="Jelajahi lokasi 3D"
      title="Visualisasi 3D · Dimensi bangunan bersifat ilustratif"
      disabled={!map || gagal}
      value={gagal ? '' : aktif}
      onChange={(e) => kunjungi(e.currentTarget.value)}
    >
      <option disabled value="">
        {gagal ? '3D gagal dimuat' : 'Jelajahi lokasi 3D'}
      </option>
      {Array.from(new Set(daftar.map((t) => t.wilayah))).map((area) => (
        <optgroup key={area} label={area}>
          {daftar
            .filter((t) => t.wilayah === area)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.nama}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
