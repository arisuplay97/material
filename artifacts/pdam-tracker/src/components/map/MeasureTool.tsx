import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { ClipboardCopy, MapPin, Ruler, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { measureGeometri } from '@/lib/geodesic-metrics';
import { wgs84ToUtm } from '@/lib/utm';

type MeasureMode = 'jarak' | 'luas' | 'koordinat';
type Coordinate = [number, number];
type MeasureToolProps = {
  map: maplibregl.Map | null;
  onClose: () => void;
};

const SOURCE_ID = 'pdam-ukur-source';
const LAYER_IDS = [
  'pdam-ukur-area',
  'pdam-ukur-outline',
  'pdam-ukur-line',
  'pdam-ukur-points',
  'pdam-ukur-labels',
];

function formatDistance(value: number) {
  return value >= 1000
    ? `${(value / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`
    : `${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })} m`;
}

function formatArea(value: number) {
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 0 })} m² · ${(value / 10_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`;
}

function formatAreaLabel(value: number) {
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 0 })} m²\n${(value / 10_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`;
}

function toDms(value: number, latitude: boolean) {
  const absolute = Math.abs(value);
  const degrees = Math.floor(absolute);
  const minutesFloat = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = (minutesFloat - minutes) * 60;
  const direction = latitude
    ? value < 0 ? 'LS' : 'LU'
    : value < 0 ? 'BB' : 'BT';
  return `${degrees}° ${minutes}' ${seconds.toFixed(2)}" ${direction}`;
}

function newMeasureFeature(geometry: Record<string, unknown>, label?: string) {
  return {
    type: 'Feature',
    geometry,
    properties: label ? { label } : {},
  };
}

export function MeasureTool({ map, onClose }: MeasureToolProps) {
  const [mode, setMode] = useState<MeasureMode>('jarak');
  const [points, setPoints] = useState<Coordinate[]>([]);
  const [cursor, setCursor] = useState<Coordinate | null>(null);
  const [finished, setFinished] = useState(false);
  const [coordinate, setCoordinate] = useState<Coordinate | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const dataRef = useRef<any>({ type: 'FeatureCollection', features: [] });

  const clear = useCallback(() => {
    setPoints([]);
    setCursor(null);
    setFinished(false);
    setCoordinate(null);
  }, []);

  const finish = useCallback(() => {
    if (modeRef.current === 'jarak' && points.length >= 2) setFinished(true);
    if (modeRef.current === 'luas' && points.length >= 3) setFinished(true);
  }, [points.length]);

  useEffect(() => {
    if (!map) return;
    const installLayers = () => {
      if (!map.getStyle()) return;
      try {
        if (!map.getSource(SOURCE_ID)) {
          map.addSource(SOURCE_ID, {
            type: 'geojson',
            data: dataRef.current,
          });
        } else {
          (map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource).setData(dataRef.current);
        }
        if (!map.getLayer(LAYER_IDS[0])) {
          map.addLayer({
            id: LAYER_IDS[0],
            type: 'fill',
            source: SOURCE_ID,
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: { 'fill-color': '#10b981', 'fill-opacity': 0.15 },
          } as any);
        }
        if (!map.getLayer(LAYER_IDS[1])) {
          map.addLayer({
            id: LAYER_IDS[1],
            type: 'line',
            source: SOURCE_ID,
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: { 'line-color': '#059669', 'line-width': 2, 'line-dasharray': [2, 1] },
          } as any);
        }
        if (!map.getLayer(LAYER_IDS[2])) {
          map.addLayer({
            id: LAYER_IDS[2],
            type: 'line',
            source: SOURCE_ID,
            filter: ['==', ['geometry-type'], 'LineString'],
            paint: { 'line-color': '#059669', 'line-width': 3, 'line-dasharray': [2, 1] },
          } as any);
        }
        if (!map.getLayer(LAYER_IDS[3])) {
          map.addLayer({
            id: LAYER_IDS[3],
            type: 'circle',
            source: SOURCE_ID,
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 5,
              'circle-color': '#ffffff',
              'circle-stroke-color': '#047857',
              'circle-stroke-width': 2,
            },
          } as any);
        }
        if (!map.getLayer(LAYER_IDS[4])) {
          map.addLayer({
            id: LAYER_IDS[4],
            type: 'symbol',
            source: SOURCE_ID,
            filter: ['==', ['geometry-type'], 'Point'],
            layout: {
              'text-field': ['get', 'label'],
              'text-size': 12,
              'text-line-height': 1.05,
              'text-max-width': 18,
              'text-offset': [0, 1.3],
              'text-anchor': 'top',
              'text-allow-overlap': true,
            },
            paint: {
              'text-color': '#064e3b',
              'text-halo-color': '#ffffff',
              'text-halo-width': 1.5,
            },
          } as any);
        }
      } catch {
        // A style swap may briefly remove the style while its layers are being restored.
      }
    };

    installLayers();
    map.on('style.load', installLayers);
    return () => {
      map.off('style.load', installLayers);
      try {
        for (const layerId of [...LAYER_IDS].reverse()) {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
        }
        if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      } catch {}
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const previousDoubleClickZoom = map.doubleClickZoom.isEnabled();
    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = 'crosshair';
    map.getContainer().dataset.kursorAlat = 'gambar';

    const handleClick = (event: any) => {
      if (event.originalEvent?.detail >= 2) return;
      const next: Coordinate = [event.lngLat.lng, event.lngLat.lat];
      if (mode === 'koordinat') {
        setCoordinate(next);
        return;
      }
      if (finished) {
        setPoints([next]);
        setFinished(false);
        return;
      }
      setPoints((current) => [...current, next]);
    };
    const handleMove = (event: any) => {
      if (mode !== 'koordinat' && !finished) {
        setCursor([event.lngLat.lng, event.lngLat.lat]);
      }
    };
    const handleDoubleClick = (event: any) => {
      event.preventDefault();
      finish();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear();
      if (event.key === 'Enter') finish();
    };

    map.on('click', handleClick);
    map.on('mousemove', handleMove);
    map.on('dblclick', handleDoubleClick);
    window.addEventListener('keydown', handleKey);
    return () => {
      map.off('click', handleClick);
      map.off('mousemove', handleMove);
      map.off('dblclick', handleDoubleClick);
      window.removeEventListener('keydown', handleKey);
      map.getCanvas().style.cursor = '';
      delete map.getContainer().dataset.kursorAlat;
      if (previousDoubleClickZoom) map.doubleClickZoom.enable();
    };
  }, [clear, finish, finished, map, mode]);

  const geojson = useMemo(() => {
    const features: any[] = [];
    const activePoints = !finished && cursor && mode !== 'koordinat' ? [...points, cursor] : points;
    if (mode === 'jarak' && activePoints.length >= 2) {
      features.push(newMeasureFeature({ type: 'LineString', coordinates: activePoints }));
      for (let index = 1; index < activePoints.length; index += 1) {
        const from = activePoints[index - 1];
        const to = activePoints[index];
        const length = measureGeometri({ type: 'LineString', coordinates: [from, to] }).kelilingM;
        features.push(newMeasureFeature({
          type: 'Point',
          coordinates: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
        }, formatDistance(length)));
      }
    }
    if (mode === 'luas') {
      if (activePoints.length >= 2) {
        features.push(newMeasureFeature({ type: 'LineString', coordinates: activePoints }));
      }
      if (activePoints.length >= 3) {
        const ring = [...activePoints, activePoints[0]];
        const geometry = { type: 'Polygon', coordinates: [ring] };
        features.push(newMeasureFeature(geometry));
        const metrics = measureGeometri(geometry);
        const center: Coordinate = [
          activePoints.reduce((sum, point) => sum + point[0], 0) / activePoints.length,
          activePoints.reduce((sum, point) => sum + point[1], 0) / activePoints.length,
        ];
        features.push(newMeasureFeature({ type: 'Point', coordinates: center }, formatAreaLabel(metrics.luasM2)));
      }
    }
    if (mode !== 'koordinat') {
      points.forEach((point, index) => {
        features.push(newMeasureFeature({ type: 'Point', coordinates: point }, `${index + 1}`));
      });
    } else if (coordinate) {
      features.push(newMeasureFeature({ type: 'Point', coordinates: coordinate }, 'Koordinat'));
    }
    return { type: 'FeatureCollection', features } as any;
  }, [coordinate, cursor, finished, mode, points]);
  dataRef.current = geojson;

  useEffect(() => {
    if (!map) return;
    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    source?.setData(geojson);
  }, [geojson, map]);

  const activeLinePoints = useMemo(
    () => !finished && cursor ? [...points, cursor] : points,
    [cursor, finished, points],
  );
  const lineMetrics = useMemo(
    () => activeLinePoints.length >= 2
      ? measureGeometri({ type: 'LineString', coordinates: activeLinePoints })
      : { luasM2: 0, kelilingM: 0 },
    [activeLinePoints],
  );
  const activePolygonPoints = useMemo(
    () => !finished && cursor ? [...points, cursor] : points,
    [cursor, finished, points],
  );
  const polygonMetrics = useMemo(() => {
    if (activePolygonPoints.length < 3) return { luasM2: 0, kelilingM: 0 };
    return measureGeometri({
      type: 'Polygon',
      coordinates: [[...activePolygonPoints, activePolygonPoints[0]]],
    });
  }, [activePolygonPoints]);
  const selectedUtm = useMemo(() => {
    if (!coordinate) return null;
    return wgs84ToUtm(coordinate[1], coordinate[0]);
  }, [coordinate]);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Koordinat disalin.');
    } catch {
      toast.error('Tidak dapat menyalin koordinat.');
    }
  };

  const gantiMode = (next: MeasureMode) => {
    setMode(next);
    clear();
  };

  return (
    <section className="absolute left-[68px] top-28 z-[42] hidden max-h-[calc(100%-14rem)] w-[min(21rem,calc(100%-6rem))] overflow-y-auto rounded-2xl border border-white/80 bg-white/95 p-4 shadow-xl shadow-slate-900/15 backdrop-blur-xl lg:block dark:border-zinc-700/80 dark:bg-zinc-900/95">
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
            <Ruler className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Alat ukur</h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">Pilih titik pada peta</p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Tutup alat ukur" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="mb-3 grid grid-cols-3 rounded-xl bg-slate-100 p-1 dark:bg-zinc-800">
        {([
          ['jarak', 'Jarak'],
          ['luas', 'Luas'],
          ['koordinat', 'Koordinat'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => gantiMode(value)}
            className={`rounded-lg px-2 py-2 text-xs font-medium transition-colors ${mode === value ? 'bg-white text-emerald-700 shadow-sm dark:bg-zinc-700 dark:text-emerald-300' : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'jarak' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-emerald-50/80 p-3 dark:bg-emerald-950/30">
            <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Jarak total</p>
            <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-zinc-100">{formatDistance(lineMetrics.kelilingM)}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{points.length} titik · klik untuk menambah segmen</p>
          </div>
          {points.length >= 2 && (
            <ol className="max-h-32 space-y-1 overflow-y-auto text-xs text-slate-600 dark:text-zinc-300">
              {activeLinePoints.slice(1).map((point, index) => (
                <li key={`${index}-${point[0]}-${point[1]}`} className="flex justify-between gap-3">
                  <span>Segmen {index + 1}</span>
                  <span className="font-medium">{formatDistance(measureGeometri({ type: 'LineString', coordinates: [activeLinePoints[index], point] }).kelilingM)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {mode === 'luas' && (
        <div className="space-y-2 rounded-xl bg-emerald-50/80 p-3 dark:bg-emerald-950/30">
          <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Luas dan keliling</p>
          {activePolygonPoints.length >= 3 ? (
            <>
              <p className="text-base font-semibold text-slate-900 dark:text-zinc-100">{formatArea(polygonMetrics.luasM2)}</p>
              <p className="text-sm text-slate-600 dark:text-zinc-300">Keliling {formatDistance(polygonMetrics.kelilingM)}</p>
            </>
          ) : (
            <p className="text-sm text-slate-600 dark:text-zinc-300">Tambahkan sedikitnya 3 titik.</p>
          )}
          <p className="text-xs text-slate-500 dark:text-zinc-400">{points.length} titik · klik ganda atau Enter untuk selesai</p>
        </div>
      )}

      {mode === 'koordinat' && (
        <div className="space-y-3">
          {!coordinate || !selectedUtm ? (
            <div className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500 dark:bg-zinc-800/70 dark:text-zinc-400">
              <MapPin className="mx-auto mb-2 h-5 w-5 text-emerald-600" />
              Klik peta untuk membaca koordinat.
            </div>
          ) : (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-zinc-800/70">
              {[
                ['Lintang', `${coordinate[1].toFixed(6)}°`],
                ['Bujur', `${coordinate[0].toFixed(6)}°`],
                ['DMS', `${toDms(coordinate[1], true)} · ${toDms(coordinate[0], false)}`],
                ['UTM', `${selectedUtm.zone}${selectedUtm.hemisphere} · E ${selectedUtm.easting.toFixed(2)} m · N ${selectedUtm.northing.toFixed(2)} m`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2 text-xs">
                  <span className="shrink-0 text-slate-500 dark:text-zinc-400">{label}</span>
                  <span className="text-right font-medium text-slate-800 dark:text-zinc-200">{value}</span>
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => copy(`${coordinate[1].toFixed(6)}, ${coordinate[0].toFixed(6)}`)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
                  <ClipboardCopy className="h-3.5 w-3.5" /> Salin desimal
                </button>
                <button type="button" onClick={() => copy(`${selectedUtm.zone}${selectedUtm.hemisphere}, ${selectedUtm.easting.toFixed(2)}, ${selectedUtm.northing.toFixed(2)}`)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
                  <ClipboardCopy className="h-3.5 w-3.5" /> Salin UTM
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {mode !== 'koordinat' && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={finish} disabled={finished || (mode === 'jarak' ? points.length < 2 : points.length < 3)} className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45">
            Selesai
          </button>
          <button type="button" onClick={clear} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">
            <Trash2 className="h-3.5 w-3.5" /> Hapus
          </button>
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-400 dark:text-zinc-500">Klik ganda atau Enter untuk selesai · Esc untuk menghapus</p>
    </section>
  );
}
