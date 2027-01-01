import { useEffect, useRef, useState } from 'react';
import type { Map, GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { lengkung, type Pos } from '@/lib/topologiDigitasi';
import { measureGeometri } from '@/lib/geodesic-metrics';
import { fiturDekatKursor, koordinatTerdekat } from './kanvas';
import { toast } from 'sonner';

const sumber = 'digitasi-kurva';
export function Kurva({ map, snap, selesai }: { map: Map; snap: boolean; selesai: (line: Pos[]) => void }) {
  const [langkah, setLangkah] = useState(0),
    [panjang, setPanjang] = useState(0);
  const [versi, setVersi] = useState(0);
  const aksi = useRef({ snap, selesai });
  aksi.current = { snap, selesai };
  useEffect(() => {
    const titik: Pos[] = [];
    let terpasang = false;
    const pasang = () => {
      if (!map.getStyle()?.layers) return;
      if (map.getSource(sumber)) return;
      map.addSource(sumber, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: sumber,
        type: 'line',
        source: sumber,
        filter: ['==', '$type', 'LineString'],
        paint: { 'line-color': '#087560', 'line-width': 2 },
      });
      map.addLayer({
        id: sumber + '-titik',
        type: 'circle',
        source: sumber,
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 4,
          'circle-color': '#fff',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#087560',
        },
      });
      terpasang = true;
    };
    pasang();
    map.on('style.load', pasang);
    const posisi = (e: MapMouseEvent): Pos => {
      const event = { containerX: e.point.x, containerY: e.point.y };
      if (aksi.current.snap && titik.length < 2) {
        const context = { project: (lng: number, lat: number) => map.project([lng, lat]) };
        const hit = koordinatTerdekat(event, context, fiturDekatKursor(map, event), true);
        if (hit) return hit;
      }
      return [e.lngLat.lng, e.lngLat.lat];
    };
    const gambar = (pos?: Pos) => {
      const control = pos ? [...titik, pos] : titik;
      const line = control.length < 3 ? control : lengkung(control[0], control[1], control[2]);
      const geometry = { type: 'LineString' as const, coordinates: line };
      const titikData = control.map((coordinates) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates },
      }));
      map
        .getSource<GeoJSONSource>(sumber)
        ?.setData({
          type: 'FeatureCollection',
          features: line.length < 2 ? titikData : [...titikData, { type: 'Feature', properties: {}, geometry }],
        });
      setPanjang(line.length > 1 ? measureGeometri(geometry).kelilingM : 0);
      return line;
    };
    const geser = (e: MapMouseEvent) => {
      if (titik.length && titik.length < 3) gambar(posisi(e));
    };
    const klik = (e: MapMouseEvent) => {
      if (titik.length >= 3) return;
      const pos = posisi(e);
      if (titik.length === 1 && Math.hypot(pos[0] - titik[0][0], pos[1] - titik[0][1]) < 1e-6) {
        toast.error('Pilih ujung pipa yang berbeda.');
        return;
      }
      titik.push(pos);
      setLangkah(titik.length);
      const line = gambar();
      if (titik.length === 3) aksi.current.selesai(line);
    };
    map.on('mousemove', geser);
    map.on('click', klik);
    return () => {
      map.off('style.load', pasang);
      map.off('mousemove', geser);
      map.off('click', klik);
      if (terpasang && map.getStyle()) {
        for (const id of [sumber + '-titik', sumber]) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sumber)) map.removeSource(sumber);
      }
    };
  }, [map, versi]);
  return (
    <div className="dg-note">
      <div className="dg-between">
        <strong>Kurva · {Math.min(3, langkah + 1)} dari 3</strong>
        <button
          className="dg-link"
          onClick={() => {
            setLangkah(0);
            setPanjang(0);
            setVersi(versi + 1);
          }}
        >
          Ulangi
        </button>
      </div>
      {
        [
          'Pilih titik awal pipa.',
          'Pilih ujung pipa.',
          'Gerakkan penunjuk untuk mengatur lengkungan. Klik atau ketuk titik yang harus dilalui pipa.',
          'Periksa atribut pipa.',
        ][langkah]
      }
      {!!panjang && (
        <strong className="block mt-1">{panjang.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m</strong>
      )}
    </div>
  );
}
