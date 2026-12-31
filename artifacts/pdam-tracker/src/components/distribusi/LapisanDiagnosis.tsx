import { useEffect, useMemo } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { KoordinatJaringan as Titik } from '@/lib/analisisJaringan';
import { ruasDampak, type JaringanDiagnosis } from '@/lib/jaringanDiagnosis';
import { TINGKAT_LABEL, TINGKAT_WARNA, type HasilValve, type Tingkat } from '@/lib/distribusi';

type Props = {
  jaringan: JaringanDiagnosis;
  hasil: HasilValve[];
  pelanggan: Map<string, { pos: Titik; tingkat: Tingkat }>;
  dampak: ReturnType<typeof ruasDampak>;
  nama: string;
  fokus: { id: number | null };
  pilih: (v: { id: number | null }) => void;
};
const lokasi = ([lng, lat]: Titik): L.LatLngTuple => [lat, lng];
function teks(t: string) {
  const span = document.createElement('span');
  span.textContent = t;
  return span;
}
export function LapisanDiagnosis({ jaringan, hasil, pelanggan, dampak, nama, fokus, pilih }: Props) {
  const map = useMap();
  const { pusat, titikValve, batasArea } = jaringan;
  const batas = useMemo(() => {
    const bounds = L.latLngBounds([]);
    if (pusat) bounds.extend(lokasi(pusat));
    for (const p of titikValve.values()) bounds.extend(lokasi(p));
    for (const { pos } of pelanggan.values()) bounds.extend(lokasi(pos));
    for (const p of batasArea) bounds.extend(lokasi(p));
    return bounds;
  }, [pusat, titikValve, batasArea, pelanggan]);
  const target = fokus.id === null ? null : fokus.id === 0 ? pusat : titikValve.get(fokus.id);
  const bingkai = target ? L.latLngBounds([lokasi(target)]) : batas;
  const utara = bingkai.getNorth(),
    selatan = bingkai.getSouth(),
    barat = bingkai.getWest(),
    timur = bingkai.getEast();
  useEffect(() => {
    const zoom = () => {
      map.invalidateSize({ pan: false });
      if (utara === selatan && barat === timur) map.setView([utara, barat], 18, { animate: false });
      else
        map.fitBounds(
          [
            [selatan, barat],
            [utara, timur],
          ],
          { paddingTopLeft: [48, 72], paddingBottomRight: [48, 64], maxZoom: 17, animate: false },
        );
    };
    zoom();
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(map.getContainer());
    return () => resize.disconnect();
  }, [map, fokus, utara, selatan, barat, timur]);

  useEffect(() => {
    const lapis = L.layerGroup().addTo(map);
    L.geoJSON(jaringan.pipa as GeoJSON.Feature[], {
      interactive: false,
      style: { weight: 1.7, color: '#587586', opacity: 0.52 },
    }).addTo(lapis);
    if (pusat) {
      const icon = L.divIcon({ className: 'dx-bak', iconSize: [20, 20] });
      L.marker(lokasi(pusat), { icon, title: nama })
        .bindTooltip(teks(nama), { permanent: true, direction: 'top', offset: [0, -13] })
        .addTo(lapis);
    }
    return () => {
      lapis.remove();
    };
  }, [jaringan, map, nama, pusat]);

  useEffect(() => {
    const lapis = L.layerGroup().addTo(map);
    const status = new Map(hasil.map((r) => [r.valve.id, r.tingkat]));
    L.geoJSON(jaringan.area as GeoJSON.Feature[], {
      interactive: false,
      style: (f) => {
        const t = status.get(Number(f?.properties.valve_id));
        return { color: t ? TINGKAT_WARNA[t] : '#536975', weight: 1.5, dashArray: '6 4', fillOpacity: 0.09 };
      },
    }).addTo(lapis);
    for (const r of dampak.ruas)
      L.polyline(r.garis.map(lokasi), { interactive: false, color: TINGKAT_WARNA[r.tingkat], weight: 4 }).addTo(lapis);
    for (const [id, { pos, tingkat }] of pelanggan) {
      L.circleMarker(lokasi(pos), {
        radius: 3.5,
        weight: 0.7,
        color: '#fff',
        fillColor: TINGKAT_WARNA[tingkat],
        fillOpacity: 0.95,
      })
        .bindTooltip(teks(id + ' · ' + TINGKAT_LABEL[tingkat]))
        .addTo(lapis);
    }
    for (const r of hasil) {
      const { id, nama } = r.valve;
      const pos = titikValve.get(id);
      if (!pos) continue;
      const color = TINGKAT_WARNA[r.tingkat],
        aktif = id === fokus.id;
      const marker =
        titikValve.size > 100 && !aktif
          ? L.circleMarker(lokasi(pos), { radius: 6, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 })
          : L.marker(lokasi(pos), {
              title: nama,
              zIndexOffset: aktif ? 1200 : 100,
              icon: L.divIcon({
                className: 'dx-pin' + (aktif ? ' dx-pilih' : ''),
                iconSize: [23, 23],
                html: '<span style="background:' + color + '"></span>',
              }),
            });
      marker
        .bindTooltip(teks(nama + ' · ' + TINGKAT_LABEL[r.tingkat]), {
          permanent: aktif,
          direction: 'top',
          offset: [0, -12],
        })
        .on('click', () => pilih({ id }))
        .addTo(lapis);
    }
    return () => {
      lapis.remove();
    };
  }, [map, jaringan, titikValve, dampak, hasil, pelanggan, fokus.id, pilih]);
  return null;
}
