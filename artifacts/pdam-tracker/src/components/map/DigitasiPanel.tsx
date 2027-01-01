import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  Clock3,
  FileArchive,
  FileJson,
  GitMerge,
  Loader2,
  Magnet,
  MousePointer2,
  PenTool,
  Plus,
  RotateCcw,
  Ruler,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { KECAMATAN_LIST } from '@/services/pdamDataService';
import { validateGeometry, type TabelDigitasi } from '@/lib/digitasi';
import { requestGisEdit } from '@/lib/gisEditClient';
import { mapDbfFieldNames } from '@/lib/dbf-fields';
import { generateAreaKml } from '@/lib/kml';
import { measureGeometri } from '@/lib/geodesic-metrics';
import { pelangganDalamArea } from '@/lib/pelangganArea';
import type { Pelanggan } from '@/types/pdam';

type Fitur = {
  type: 'Feature';
  geometry: any;
  properties: Record<string, any>;
};
type Riwayat = {
  id: number;
  waktu: string;
  user_nama?: string;
  tabel: string;
  fitur_ids: number[];
  aksi: string;
  dibatalkan_pada?: string | null;
  label?: string;
};
type ModeDigitasi = 'pipa' | 'aksesoris' | 'area' | 'edit' | 'hapus' | 'potong' | 'gabung' | 'riwayat' | null;

const JENIS = ['zona', 'wilayah', 'kecamatan', 'spam', 'aset'];
const EPSG_4326 = 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';

function tanggalNama() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function unduh(blob: Blob, nama: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nama;
  link.click();
  URL.revokeObjectURL(url);
}

function daftarFitur(parsed: any): Fitur[] {
  if (Array.isArray(parsed)) return parsed.flatMap(daftarFitur);
  if (parsed?.type === 'FeatureCollection') return parsed.features || [];
  if (parsed?.type === 'Feature') return [parsed];
  return [];
}

function waktuLokal(value: string) {
  return new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', dateStyle: 'medium', timeStyle: 'short' });
}

function namaBerkas(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'semua';
}

function nilaiEkspor(value: unknown) {
  if (value == null) return '';
  if (Array.isArray(value) || (typeof value === 'object' && !(value instanceof Date))) return JSON.stringify(value);
  return String(value);
}

function nilaiDbf(value: unknown) {
  if (value == null) return '';
  if (Array.isArray(value) || (typeof value === 'object' && !(value instanceof Date))) return JSON.stringify(value);
  return value instanceof Date ? value.toISOString() : value;
}

function csvCell(value: unknown) {
  const text = nilaiEkspor(value);
  const safeText = typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function garisGeometri(feature: Fitur) {
  const geometry = feature.geometry;
  if (!geometry) return [] as number[][][];
  if (geometry.type === 'LineString') return [geometry.coordinates as number[][]];
  if (geometry.type === 'MultiLineString') return geometry.coordinates as number[][][];
  if (geometry.type === 'Polygon') return geometry.coordinates as number[][][];
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates as number[][][][]).flat();
  return [];
}

function koordinatTerdekat(
  event: { containerX: number; containerY: number },
  context: { project: (longitude: number, latitude: number) => { x: number; y: number } },
  features: Fitur[],
  includePipes: boolean,
) {
  const pointer = { x: event.containerX, y: event.containerY };
  let nearest: [number, number] | undefined;
  let nearestDistance = 10;

  for (const feature of features) {
    const isArea = feature.properties?._tabel === 'gis_area';
    const isPipe = includePipes && (feature.geometry?.type === 'LineString' || feature.geometry?.type === 'MultiLineString');
    if (!isArea && !isPipe) continue;
    for (const line of garisGeometri(feature)) {
      for (let index = 1; index < line.length; index += 1) {
        const start = line[index - 1];
        const end = line[index];
        if (!Number.isFinite(start?.[0]) || !Number.isFinite(start?.[1]) || !Number.isFinite(end?.[0]) || !Number.isFinite(end?.[1])) continue;
        const a = context.project(start[0], start[1]);
        const b = context.project(end[0], end[1]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const denominator = dx * dx + dy * dy;
        const fraction = denominator === 0
          ? 0
          : Math.max(0, Math.min(1, ((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / denominator));
        const x = a.x + fraction * dx;
        const y = a.y + fraction * dy;
        const distance = Math.hypot(pointer.x - x, pointer.y - y);
        if (distance <= nearestDistance) {
          nearestDistance = distance;
          nearest = [
            start[0] + fraction * (end[0] - start[0]),
            start[1] + fraction * (end[1] - start[1]),
          ];
        }
      }
    }
  }

  return nearest;
}

function fiturDekatKursor(map: MapLibreMap, event: { containerX: number; containerY: number }) {
  const bounds: [[number, number], [number, number]] = [
    [event.containerX - 10, event.containerY - 10],
    [event.containerX + 10, event.containerY + 10],
  ];
  return map.queryRenderedFeatures(bounds)
    .filter((feature) => !feature.properties?.mode && feature.geometry)
    .map((feature) => ({
      type: 'Feature' as const,
      geometry: feature.geometry,
      properties: (feature.properties || {}) as Record<string, any>,
    }));
}

function formatLuas(value: number) {
  return `${Math.round(value).toLocaleString('id-ID')} m² · ${(value / 10_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`;
}

function formatKeliling(value: number) {
  return `keliling ${Math.round(value).toLocaleString('id-ID')} m`;
}

function metrikAreaTersimpan(result: any) {
  const properties = result?.feature?.properties;
  if (properties?.luas_m2 == null || properties?.keliling_m == null) return null;
  const luas = Number(properties.luas_m2);
  const keliling = Number(properties.keliling_m);
  if (!Number.isFinite(luas) || !Number.isFinite(keliling)) return null;
  return `${formatLuas(luas)} · ${formatKeliling(keliling)}`;
}

export interface DigitasiPanelProps {
  map: MapLibreMap | null;
  features: Fitur[];
  featureClick: Fitur | null;
  onFeatureClickHandled: () => void;
  pelanggan: Pelanggan[];
  semuaPelanggan: Pelanggan[];
  customerFilterLabel: string;
  wilayah: Array<{ kode: string; nama: string }>;
  valves: Array<{ id: number; nama?: string; nama_aksesoris?: string }>;
  bak: Array<{ id: number; nama?: string; nama_bak?: string }>;
  onReload: () => Promise<void> | void;
  onCloseFeaturePopup?: () => void;
  onPanelOpenChange?: (opened: boolean) => void;
  onEditModeChange?: (editing: boolean) => void;
  forceDisableTools?: boolean;
  open?: boolean;
}

export function DigitasiPanel({ map, features, featureClick, onFeatureClickHandled, pelanggan, semuaPelanggan, customerFilterLabel, wilayah, valves, bak, onReload, onCloseFeaturePopup, onPanelOpenChange, onEditModeChange, forceDisableTools = false, open }: DigitasiPanelProps) {
  const [openedState, setOpened] = useState(false);
  const opened = open ?? openedState;
  const [mode, setMode] = useState<ModeDigitasi>(null);
  const [drawReady, setDrawReady] = useState(false);
  const [formFeature, setFormFeature] = useState<Fitur | null>(null);
  const [geometryEditFeature, setGeometryEditFeature] = useState<Fitur | null>(null);
  const [formTable, setFormTable] = useState<TabelDigitasi>('gis_pipa');
  const [form, setForm] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [riwayat, setRiwayat] = useState<Riwayat[]>([]);
  const [pilihJenis, setPilihJenis] = useState('semua');
  const [importPreview, setImportPreview] = useState<Fitur[]>([]);
  const [eksporTerbuka, setEksporTerbuka] = useState(false);
  const [importJenis, setImportJenis] = useState('zona');
  const [outsideLombok, setOutsideLombok] = useState(false);
  const [hapusFeature, setHapusFeature] = useState<Fitur | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [hindariTumpang, setHindariTumpang] = useState(true);
  const [liveMeasure, setLiveMeasure] = useState<{ luasM2: number; kelilingM: number } | null>(null);
  const [liveAreaGeometry, setLiveAreaGeometry] = useState<any>(null);
  const [splitArea, setSplitArea] = useState<Fitur | null>(null);
  const [mergeIds, setMergeIds] = useState<number[]>([]);
  const [mainMergeId, setMainMergeId] = useState<number | null>(null);
  const [confirmGabung, setConfirmGabung] = useState(false);
  const drawRef = useRef<any>(null);
  const drawingFeatureIds = useRef<Array<string | number>>([]);
  const snapEnabledRef = useRef(snapEnabled);
  const splitAreaRef = useRef(splitArea);
  const modeRef = useRef(mode);
  const onReloadRef = useRef(onReload);
  snapEnabledRef.current = snapEnabled;
  splitAreaRef.current = splitArea;
  modeRef.current = mode;
  onReloadRef.current = onReload;

  const cursorTool: 'gambar' | 'bentuk' | 'pilih' | undefined = formFeature
    ? undefined
    : geometryEditFeature && !forceDisableTools
      ? 'bentuk'
      : opened && !forceDisableTools
        ? mode === 'pipa' || mode === 'aksesoris' || mode === 'area' || (mode === 'potong' && splitArea)
          ? 'gambar'
          : mode === 'edit' || mode === 'hapus' || mode === 'gabung' || mode === 'potong'
            ? 'pilih'
            : undefined
        : undefined;

  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    const canvas = map.getCanvas();
    if (cursorTool) {
      container.dataset.kursorAlat = cursorTool;
      if (cursorTool === 'gambar') canvas.style.cursor = 'crosshair';
    }
    return () => {
      if (cursorTool && container.dataset.kursorAlat === cursorTool) {
        delete container.dataset.kursorAlat;
        canvas.style.removeProperty('cursor');
      }
    };
  }, [cursorTool, map]);

  const areaFeatures = useMemo(
    () => features.filter((feature) => feature.properties?._tabel === 'gis_area' && (pilihJenis === 'semua' || feature.properties?.jenis === pilihJenis)),
    [features, pilihJenis],
  );
  const pelangganLayakEkspor = useMemo(
    () => pelanggan.filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude) && Math.abs(item.latitude) <= 90 && Math.abs(item.longitude) <= 180),
    [pelanggan],
  );
  const liveAreaCustomerCount = useMemo(
    () => liveAreaGeometry ? pelangganDalamArea(liveAreaGeometry, semuaPelanggan).length : 0,
    [liveAreaGeometry, semuaPelanggan],
  );

  const eksporPelanggan = async (format: 'geojson' | 'shp' | 'csv') => {
    if (!pelangganLayakEkspor.length) {
      toast.error('Tidak ada pelanggan dengan koordinat yang dapat diunduh.');
      return;
    }
    const dasarNama = `pelanggan_${namaBerkas(customerFilterLabel)}_${tanggalNama()}`;
    const kolom = Array.from(new Set(pelangganLayakEkspor.flatMap((item) => Object.keys(item))));
    if (format === 'csv') {
      const kolomCsv = ['latitude', 'longitude', ...kolom.filter((key) => key !== 'latitude' && key !== 'longitude')];
      const header = kolomCsv.map((key) => key === 'latitude' ? 'lat' : key === 'longitude' ? 'lng' : key);
      const rows = pelangganLayakEkspor.map((item) => kolomCsv.map((key) => csvCell(item[key as keyof Pelanggan])).join(','));
      const csv = `\uFEFF${[header.map(csvCell).join(','), ...rows].join('\r\n')}`;
      unduh(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${dasarNama}.csv`);
      return;
    }

    const collection = {
      type: 'FeatureCollection' as const,
      features: pelangganLayakEkspor.map((item) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [item.longitude, item.latitude] },
        properties: { ...item },
      })),
    };
    if (format === 'geojson') {
      unduh(new Blob([JSON.stringify(collection, null, 2)], { type: 'application/geo+json' }), `${dasarNama}.geojson`);
      return;
    }

    try {
      const shpwrite = await import('@mapbox/shp-write');
      const fieldNames = mapDbfFieldNames(kolom);
      const featuresShp = collection.features.map((feature) => ({
        ...feature,
        properties: Object.fromEntries(Object.entries(feature.properties).map(([key, value]) => [fieldNames.get(key) || key.slice(0, 10), nilaiDbf(value)])),
      }));
      const shpBlob = await shpwrite.zip({
        ...collection,
        features: featuresShp,
      } as any, {
        folder: 'pelanggan',
        filename: dasarNama,
        outputType: 'blob',
        compression: 'STORE',
        prj: EPSG_4326,
        types: { point: dasarNama },
      });
      const pemetaan = [...fieldNames.entries()].filter(([asal, dbf]) => asal !== dbf);
      if (pemetaan.length) {
        const JSZip = (await import('jszip')).default;
        const zip = await JSZip.loadAsync(shpBlob as Blob);
        zip.file('README_field_map.txt', `Peta nama kolom DBF untuk ${dasarNama}\n\nNama DBF\tKolom sumber\n${pemetaan.map(([asal, dbf]) => `${dbf}\t${asal}`).join('\n')}\n`);
        unduh(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), `${dasarNama}.zip`);
      } else {
        unduh(shpBlob as Blob, `${dasarNama}.zip`);
      }
    } catch {
      toast.error('Berkas SHP pelanggan gagal dibuat.');
    }
  };

  const finishDrawing = useCallback((id: string | number) => {
    const draw = drawRef.current;
    const snapshot = draw?.getSnapshotFeature(id);
    if (!snapshot) return;
    if (snapshot.properties?.mode === 'edit-bentuk') return;
    drawingFeatureIds.current = [id];
    if (snapshot.properties?.mode === 'draw-split') {
      const target = splitAreaRef.current;
      if (!target) {
        toast.error('Pilih area yang akan dipotong terlebih dahulu.');
        draw.removeFeatures([id]);
        drawingFeatureIds.current = [];
        return;
      }
      setBusy(true);
      void (async () => {
        try {
          const ok = await kirim({
            aksi: 'potong',
            tabel: 'gis_area',
            id: target.properties.id,
            garis: snapshot.geometry,
            diubah_pada: target.properties.diubah_pada,
          });
          if (!ok) {
            draw.removeFeatures([id]);
            drawingFeatureIds.current = [];
            setLiveMeasure(null);
            setLiveAreaGeometry(null);
            return;
          }
          toast.success('Area berhasil dipotong menjadi beberapa bagian.');
          draw.removeFeatures([id]);
          drawingFeatureIds.current = [];
          draw.setMode('edit-bentuk');
          setSplitArea(null);
          setMode(null);
          setLiveMeasure(null);
          setLiveAreaGeometry(null);
          await onReloadRef.current();
        } catch {
          toast.error('Area gagal dipotong. Periksa koneksi lalu coba lagi.');
        } finally {
          setBusy(false);
        }
      })();
      return;
    }
    const table = snapshot.properties?.mode === 'draw-pipa'
      ? 'gis_pipa'
      : snapshot.properties?.mode === 'draw-aksesoris'
        ? 'gis_aksesoris'
        : 'gis_area';
    setLiveMeasure(measureGeometri(snapshot.geometry));
    setLiveAreaGeometry(table === 'gis_area' ? snapshot.geometry : null);
    setFormTable(table);
    if (table === 'gis_area') setHindariTumpang(true);
    setForm({
      ...snapshot.properties,
      nama_jalur: snapshot.properties?.nama_jalur || 'Jalur baru',
      kategori: snapshot.properties?.kategori || (table === 'gis_aksesoris' ? 'valve' : 'Distribusi'),
      jenis: snapshot.properties?.jenis || 'zona',
      nama: snapshot.properties?.nama || '',
      material: snapshot.properties?.material || 'PVC',
      status: snapshot.properties?.status || 'Aktif',
    });
    setFormFeature(snapshot as Fitur);
  }, []);

  useEffect(() => {
    if (!opened || forceDisableTools || !map || drawRef.current) return;
    let active = true;
    Promise.all([import('terra-draw'), import('terra-draw-maplibre-gl-adapter')])
      .then(([terra, adapter]) => {
        if (!active || drawRef.current) return;
        const draw = new terra.TerraDraw({
          adapter: new adapter.TerraDrawMapLibreGLAdapter({ map }),
          modes: [
            new terra.TerraDrawLineStringMode({
              modeName: 'draw-pipa',
              pointerDistance: 10,
              snapping: {
                toCustom: (event: any, context: any) => snapEnabledRef.current
                  ? koordinatTerdekat(event, context, fiturDekatKursor(map, event), true)
                  : undefined,
                showSnappingPoint: true,
              },
              styles: { lineStringColor: '#2563eb', lineStringWidth: 4 },
            }),
            new terra.TerraDrawLineStringMode({
              modeName: 'draw-split',
              pointerDistance: 10,
              snapping: {
                toCustom: (event: any, context: any) => snapEnabledRef.current
                  ? koordinatTerdekat(event, context, fiturDekatKursor(map, event), true)
                  : undefined,
                showSnappingPoint: true,
              },
              styles: { lineStringColor: '#dc2626', lineStringWidth: 3, lineStringDash: [4, 3] },
            }),
            new terra.TerraDrawPointMode({ modeName: 'draw-aksesoris', styles: { pointColor: '#d97706', pointWidth: 10 } }),
            new terra.TerraDrawPolygonMode({
              modeName: 'draw-area',
              pointerDistance: 10,
              snapping: {
                toCustom: (event: any, context: any) => snapEnabledRef.current
                  ? koordinatTerdekat(event, context, fiturDekatKursor(map, event), false)
                  : undefined,
                showSnappingPoint: true,
              },
              styles: { fillColor: '#059669', fillOpacity: 0.2, outlineColor: '#047857', outlineWidth: 2 },
            }),
            new terra.TerraDrawSelectMode({
              modeName: 'edit-bentuk',
              flags: { 'edit-bentuk': { feature: { draggable: true, coordinates: { draggable: true, midpoints: { draggable: true }, deletable: true } } } },
            }),
          ],
        });
        draw.on('finish', finishDrawing);
        draw.on('change', () => {
          const snapshots = draw.getSnapshot();
          const selected = drawingFeatureIds.current
            .map((featureId) => draw.getSnapshotFeature(featureId))
            .filter(Boolean);
          const modeName = modeRef.current === 'area' ? 'draw-area' : modeRef.current === 'potong' ? 'draw-split' : 'draw-pipa';
          const current = [...snapshots].reverse().find((feature: any) => (
            feature.properties?.mode === modeName && feature.geometry?.type !== 'Point'
          ));
          const measuredFeatures = selected.length ? selected : current ? [current] : [];
          if (!measuredFeatures.length) {
            setLiveMeasure(null);
            setLiveAreaGeometry(null);
            return;
          }
          setLiveMeasure(measuredFeatures.reduce((total, feature: any) => {
            const measure = measureGeometri(feature.geometry);
            return { luasM2: total.luasM2 + measure.luasM2, kelilingM: total.kelilingM + measure.kelilingM };
          }, { luasM2: 0, kelilingM: 0 }));
          const polygonCoordinates = measuredFeatures.flatMap((feature: any) => {
            if (feature.geometry?.type === 'Polygon') return [feature.geometry.coordinates];
            if (feature.geometry?.type === 'MultiPolygon') return feature.geometry.coordinates;
            return [];
          });
          setLiveAreaGeometry(polygonCoordinates.length === 0
            ? null
            : polygonCoordinates.length === 1
              ? { type: 'Polygon', coordinates: polygonCoordinates[0] }
              : { type: 'MultiPolygon', coordinates: polygonCoordinates });
        });
        draw.start();
        drawRef.current = draw;
        setDrawReady(true);
        draw.setMode('edit-bentuk');
      })
      .catch(() => toast.error('Alat digitasi gagal dimuat. Muat ulang halaman lalu coba lagi.'));
    return () => {
      active = false;
      if (drawRef.current) {
        drawRef.current.stop();
        drawRef.current = null;
        setDrawReady(false);
      }
    };
  }, [opened, forceDisableTools, map, finishDrawing]);

  useEffect(() => {
    if (!forceDisableTools) return;
    setMode(null);
    setFormFeature(null);
    setGeometryEditFeature(null);
    setSplitArea(null);
    setLiveMeasure(null);
    setLiveAreaGeometry(null);
    setMergeIds([]);
    setMainMergeId(null);
    setConfirmGabung(false);
  }, [forceDisableTools]);

  useEffect(() => {
    onEditModeChange?.(opened && mode === 'edit');
  }, [opened, mode, onEditModeChange]);

  useEffect(() => {
    if (!opened || !drawReady || !map) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (drawingFeatureIds.current.length > 0) {
          drawRef.current?.removeFeatures(drawingFeatureIds.current);
          drawingFeatureIds.current = [];
        }
        setMode(null);
        setFormFeature(null);
        setGeometryEditFeature(null);
        setSplitArea(null);
        setLiveMeasure(null);
        setLiveAreaGeometry(null);
        drawRef.current?.setMode('edit-bentuk');
      }
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [opened, drawReady, map]);

  const pilihMode = (next: ModeDigitasi) => {
    setMode(next);
    setFormFeature(null);
    setGeometryEditFeature(null);
    setSplitArea(null);
    setLiveMeasure(null);
    setLiveAreaGeometry(null);
    if (drawingFeatureIds.current.length > 0) drawRef.current?.removeFeatures(drawingFeatureIds.current);
    drawingFeatureIds.current = [];
    if (next === 'pipa') drawRef.current?.setMode('draw-pipa');
    else if (next === 'aksesoris') drawRef.current?.setMode('draw-aksesoris');
    else if (next === 'area') drawRef.current?.setMode('draw-area');
    else if (next === 'potong') drawRef.current?.setMode('edit-bentuk');
    else drawRef.current?.setMode('edit-bentuk');
  };

  const klikFitur = useCallback((feature: Fitur): void => {
    const props = feature.properties || {};
    if (!props._tabel) {
      toast.error('Fitur ini hanya bisa diedit dari QGIS.');
      return;
    }
    if (props._aksi === 'atribut') {
      setFormTable(props._tabel as TabelDigitasi);
      if (props._tabel === 'gis_area') setHindariTumpang(true);
      setForm(props);
      setFormFeature(feature);
      if (props._tabel === 'gis_area') {
        setLiveMeasure(measureGeometri(feature.geometry));
        setLiveAreaGeometry(feature.geometry);
      }
      onCloseFeaturePopup?.();
      return;
    }
    if (mode === 'hapus') {
      setHapusFeature(feature);
      onCloseFeaturePopup?.();
      return;
    }
    if (mode === 'potong') {
      if (props._tabel !== 'gis_area') {
        toast.error('Pilih area GIS yang akan dipotong.');
        return;
      }
      setSplitArea(feature);
      drawRef.current?.setMode('draw-split');
      onCloseFeaturePopup?.();
      toast.info(`Gambarkan garis potong untuk “${props.nama || 'area'}”.`);
      return;
    }
    if (mode === 'edit') {
      if (geometryEditFeature || formFeature) return;
      const table = props._tabel as TabelDigitasi;
      const sourceFeature = features.find((item) =>
        item.properties?._tabel === table && String(item.properties?.id) === String(props.id),
      ) || feature;
      const parts = sourceFeature.geometry?.type === 'MultiPolygon'
        ? sourceFeature.geometry.coordinates.map((coordinates: any) => ({ type: 'Polygon', coordinates }))
        : [sourceFeature.geometry];
      const drawFeatures = parts.map((geometry: any) => ({
        type: 'Feature',
        id: crypto.randomUUID(),
        geometry,
        properties: { ...props, mode: 'edit-bentuk' },
      }));
      const draw = drawRef.current;
      const ids = drawFeatures.map((item: any) => item.id);
      draw?.addFeatures(drawFeatures);
      draw?.setMode('edit-bentuk');
      if (ids.length > 0) draw?.selectFeature(ids[0], 'edit-bentuk');
      drawingFeatureIds.current = ids;
      setGeometryEditFeature({ ...sourceFeature, properties: { ...props, _drawIds: ids } });
      if (table === 'gis_area') setHindariTumpang(true);
      setLiveMeasure(measureGeometri(sourceFeature.geometry));
      setLiveAreaGeometry(table === 'gis_area' ? sourceFeature.geometry : null);
      onCloseFeaturePopup?.();
      return;
    }
  }, [features, formFeature, geometryEditFeature, mode, onCloseFeaturePopup]);

  useEffect(() => {
    if (!featureClick) return;
    klikFitur(featureClick);
    onFeatureClickHandled();
  }, [featureClick, klikFitur, onFeatureClickHandled]);

  async function kirim(body: Record<string, unknown>) {
    const { ok, status, result } = await requestGisEdit(body);
    if (!ok) {
      if (status === 409) {
        toast.error(result.error || 'Objek sudah berubah. Peta dimuat ulang.');
        await onReloadRef.current();
      } else {
        toast.error(result.error || 'Perubahan tidak dapat disimpan.');
      }
      return false;
    }
    return result;
  }

  const simpan = async (): Promise<void> => {
    if (!formFeature) return;
    setBusy(true);
    let tersimpan = false;
    try {
      if (formFeature.properties?._tabel) {
        const drawIds: Array<string | number> = formFeature.properties._drawIds || [];
        const snapshots = drawIds
          .map((id) => drawRef.current?.getSnapshotFeature(id))
          .filter(Boolean);
        const geometry = snapshots.length === 0
          ? undefined
          : formFeature.geometry?.type === 'MultiPolygon'
            ? { type: 'MultiPolygon', coordinates: snapshots.map((snapshot: any) => snapshot.geometry.coordinates) }
            : snapshots[0].geometry;
        if(drawIds.length !== snapshots.length) {
          toast.error('Bentuk belum lengkap. Muat ulang dan pilih objek kembali.');
          return;
        }
        const berubah = geometry && JSON.stringify(geometry.coordinates) !== JSON.stringify(formFeature.geometry?.coordinates);
        const ok = await kirim({
          aksi: 'ubah',
          tabel: formTable,
          id: formFeature.properties.id,
          ...(berubah ? { geometry } : {}),
          properties: form,
          diubah_pada: formFeature.properties.diubah_pada,
          ...(formTable === 'gis_area' ? { hindari_tumpang: hindariTumpang } : {}),
        });
        if (!ok) return;
        tersimpan = true;
        const metrikTersimpan = formTable === 'gis_area' ? metrikAreaTersimpan(ok) : null;
        const infoMetrik = metrikTersimpan ? ` Nilai tersimpan: ${metrikTersimpan}.` : '';
        const infoPelanggan = formTable === 'gis_area' && ok.jumlah_pelanggan != null
          ? ` ${Number(ok.jumlah_pelanggan).toLocaleString('id-ID')} pelanggan di dalam area.`
          : '';
        if (formTable === 'gis_area' && Number(ok.clipped_m2) > 0) {
          toast.success(`Area dirapikan; ${Number(ok.clipped_m2).toLocaleString('id-ID', { maximumFractionDigits: 1 })} m² tumpang tindih dipangkas.${infoMetrik}${infoPelanggan}`);
        } else {
          toast.success(`Bentuk dan atribut objek berhasil disimpan.${infoMetrik}${infoPelanggan}`);
        }
      } else {
        const checked = validateGeometry(formFeature.geometry, formTable);
        if (checked.ok === false) {
          toast.error(checked.error);
          return;
        }
        const ok = await kirim({
          aksi: 'tambah',
          tabel: formTable,
          geometry: checked.geometry,
          properties: form,
          ...(formTable === 'gis_area' ? { hindari_tumpang: hindariTumpang } : {}),
        });
        if (!ok) return;
        tersimpan = true;
        const metrikTersimpan = formTable === 'gis_area' ? metrikAreaTersimpan(ok) : null;
        const infoMetrik = metrikTersimpan ? ` Nilai tersimpan: ${metrikTersimpan}.` : '';
        const infoPelanggan = formTable === 'gis_area' && ok.jumlah_pelanggan != null
          ? ` ${Number(ok.jumlah_pelanggan).toLocaleString('id-ID')} pelanggan di dalam area.`
          : '';
        if (formTable === 'gis_area' && Number(ok.clipped_m2) > 0) {
          toast.success(`Area baru disimpan; ${Number(ok.clipped_m2).toLocaleString('id-ID', { maximumFractionDigits: 1 })} m² tumpang tindih dipangkas.${infoMetrik}${infoPelanggan}`);
        } else {
          toast.success(`Objek baru berhasil ditambahkan.${infoMetrik}${infoPelanggan}`);
        }
      }
      const featureIds = [...drawingFeatureIds.current];
      drawingFeatureIds.current = [];
      setFormFeature(null);
      setGeometryEditFeature(null);
      setMode(null);
      setLiveMeasure(null);
      setLiveAreaGeometry(null);
      setSplitArea(null);
      try {
        if (featureIds.length > 0) drawRef.current?.removeFeatures(featureIds);
        drawRef.current?.setMode('edit-bentuk');
      } catch {}
      await onReloadRef.current();
    } catch {
      toast.error(tersimpan ? 'Perubahan tersimpan, tetapi peta gagal dimuat ulang.' : 'Koneksi terganggu. Perubahan belum tersimpan.');
    } finally {
      setBusy(false);
    }
  };

  const hapus = async () => {
    if (!hapusFeature) return;
    setBusy(true);
    try {
      const props = hapusFeature.properties;
      const ok = await kirim({ aksi: 'hapus', tabel: props._tabel, id: props.id, diubah_pada: props.diubah_pada });
      if (ok) {
        toast.success('Objek berhasil dihapus.');
        await onReload();
      }
    } catch {
      toast.error('Objek gagal dihapus. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy(false);
      setHapusFeature(null);
    }
  };

  const muatRiwayat = async () => {
    try {
      const response = await fetch('/api/gis/edit?riwayat=1', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      pilihMode('riwayat');
      setRiwayat(result.riwayat || []);
    } catch {
      toast.error('Riwayat perubahan belum dapat dimuat.');
    }
  };

  const batalRiwayat = async (logId: number) => {
    setBusy(true);
    try {
      if (await kirim({ aksi: 'batal', log_id: logId })) {
        toast.success('Perubahan berhasil dibatalkan.');
        await Promise.all([onReload(), muatRiwayat()]);
      }
    } catch {
      toast.error('Perubahan tidak dapat dibatalkan.');
    } finally {
      setBusy(false);
    }
  };

  const gabungArea = async (): Promise<void> => {
    const selected = areaFeatures.filter((feature) => mergeIds.includes(Number(feature.properties?.id)));
    if (selected.length < 2) {
      toast.error('Pilih sedikitnya dua area untuk digabung.');
      return;
    }
    const jenis = new Set(selected.map((feature) => feature.properties?.jenis));
    if (jenis.size !== 1) {
      toast.error('Area yang digabung harus memiliki jenis yang sama.');
      return;
    }
    const idUtama = selected.some((feature) => Number(feature.properties?.id) === mainMergeId)
      ? mainMergeId
      : Number(selected[0].properties?.id);
    setBusy(true);
    try {
      const ok = await kirim({
        aksi: 'gabung',
        tabel: 'gis_area',
        ids: selected.map((feature) => Number(feature.properties?.id)),
        id_utama: idUtama,
        versi: Object.fromEntries(selected.map((feature) => [
          String(feature.properties?.id),
          feature.properties?.diubah_pada,
        ])),
      });
      if (!ok) return;
      toast.success(`${selected.length} area berhasil digabung.`);
      setMergeIds([]);
      setMainMergeId(null);
      setMode(null);
      await onReload();
    } catch {
      toast.error('Area gagal digabung. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const ekspor = async (format: 'geojson' | 'shp' | 'kml'): Promise<void> => {
    if (!areaFeatures.length) {
      toast.error('Belum ada area untuk diunduh.');
      return;
    }
    const collection = { type: 'FeatureCollection' as const, features: areaFeatures.map((feature) => ({ ...feature, properties: Object.fromEntries(Object.entries(feature.properties || {}).filter(([key]) => !key.startsWith('_'))) })) };
    const jenisNama = pilihJenis === 'semua' ? 'semua' : pilihJenis;
    if (format === 'kml') {
      const kml = generateAreaKml(collection.features as any, `Area ${jenisNama}`);
      unduh(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }), `area_${jenisNama}_${tanggalNama()}.kml`);
      return;
    }
    if (format === 'geojson') {
      unduh(new Blob([JSON.stringify(collection, null, 2)], { type: 'application/geo+json' }), `area_${jenisNama}_${tanggalNama()}.geojson`);
      return;
    }
    try {
      const shpwrite = await import('@mapbox/shp-write');
      const blob = await shpwrite.zip(collection as any, {
        folder: 'area',
        filename: `area_${jenisNama}_${tanggalNama()}`,
        outputType: 'blob',
        compression: 'STORE',
        prj: EPSG_4326,
        types: { polygon: 'area', multipolygon: 'area' },
      });
      unduh(blob as Blob, `area_${jenisNama}_${tanggalNama()}.zip`);
    } catch {
      toast.error('Berkas SHP gagal dibuat.');
    }
  };

  const pratinjauArea = async (file?: File): Promise<void> => {
    if (!file) return;
    try {
      let parsed: any;
      if (/\.zip$/i.test(file.name)) {
        const shpjs = (await import('shpjs')).default;
        parsed = await shpjs(await file.arrayBuffer());
      } else if (/\.kml$/i.test(file.name)) {
        const { kml } = await import('@tmcw/togeojson');
        const document = new DOMParser().parseFromString(await file.text(), 'application/xml');
        if (document.querySelector('parsererror')) throw new Error('KML tidak valid.');
        parsed = kml(document, { skipNullGeometry: true });
      } else {
        parsed = JSON.parse(await file.text());
        const crs = parsed?.crs;
        const crsName = typeof crs === 'string'
          ? crs
          : [crs?.properties?.name, crs?.properties?.href, crs?.properties?.code]
            .filter((value) => value !== undefined && value !== null)
            .join(' ');
        if (crsName && String(crsName).trim() !== '4326' && !/(?:EPSG(?:::?|\/)4326|CRS84)/i.test(String(crsName))) {
          toast.error(`CRS ${String(crsName)} tidak didukung. Ekspor ulang berkas ke EPSG:4326 sebelum mengunggah.`);
          return;
        }
      }
      const parsedFeatures = daftarFitur(parsed);
      if (parsedFeatures.length === 0) {
        toast.error('Berkas tidak berisi fitur poligon.');
        return;
      }
      const polygons = parsedFeatures.filter((feature) => feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon');
      if (!polygons.length) {
        toast.error('Berkas harus berisi poligon.');
        return;
      }
      const mapped = polygons.map((feature) => ({
        ...feature,
        properties: feature.properties || {},
      }));
      const coords = mapped.flatMap((feature) => {
        const geometry = feature.geometry;
        const polygonsInFeature = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        return polygonsInFeature.flat(2);
      });
      setOutsideLombok(coords.some((point: any) => point[0] < 115.8 || point[0] > 116.8 || point[1] < -9.1 || point[1] > -8.1));
      setImportPreview(mapped);
      setEksporTerbuka(true);
      toast.success(`${mapped.length.toLocaleString('id-ID')} poligon siap ditinjau.`);
    } catch {
      toast.error('Berkas tidak dapat dibaca. Gunakan KML, GeoJSON EPSG:4326, atau ZIP SHP dengan berkas .prj.');
    }
  };

  const unggahSHP = async () => {
    if (!importPreview.length) return;
    setBusy(true);
    try {
      for (let i = 0; i < importPreview.length; i += 2000) {
        const chunk = importPreview.slice(i, i + 2000);
        const response = await fetch('/api/gis/edit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ aksi: 'impor', tabel: 'gis_area', jenis: importJenis, features: chunk }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Impor area gagal.');
      }
      toast.success(`${importPreview.length.toLocaleString('id-ID')} poligon berhasil diunggah.`);
      setImportPreview([]);
      await onReload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Impor area gagal.');
    } finally {
      setBusy(false);
    }
  };

  const tombol = (id: ModeDigitasi, label: string, labelSingkat: string, Icon: typeof PenTool, disabled = false) => (
    <button
      key={id}
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={() => id === 'riwayat' ? void muatRiwayat() : pilihMode(mode === id ? null : id)}
      className={`flex h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[10px] font-semibold leading-none transition disabled:cursor-not-allowed disabled:opacity-50 ${mode === id ? 'bg-slate-900 text-white shadow-md' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'}`}
    >
      <Icon className="h-4 w-4" />
      <span>{labelSingkat}</span>
    </button>
  );

  const ubahPanelTerbuka = (value: boolean) => {
    if (!value) pilihMode(null);
    setOpened(value);
    onPanelOpenChange?.(value);
  };

  return (
    <>
      <div className="fixed right-16 top-24 z-[1100] hidden lg:block">
        {!opened ? (open !== undefined ? null : (
          <button
            type="button"
            onClick={() => ubahPanelTerbuka(true)}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/95 px-3 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur transition hover:bg-white hover:text-emerald-700"
          >
            <PenTool className="h-3.5 w-3.5 text-emerald-700" />
            Digitasi
          </button>
        )) : (
          <section className="max-h-[calc(100vh-7rem)] w-[304px] overflow-hidden rounded-2xl border border-white/70 bg-white/95 shadow-[0_18px_55px_rgba(15,23,42,0.24)] backdrop-blur-xl">
            <header className="flex items-start justify-between border-b border-slate-100 bg-gradient-to-r from-emerald-50 to-white px-4 py-2.5">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <PenTool className="h-4 w-4 text-emerald-700" /> Ruang digitasi
                  {!drawReady ? <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" aria-label="Menyiapkan alat gambar" /> : null}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Perubahan tersimpan langsung ke GIS bersama.</p>
              </div>
              <button type="button" onClick={() => ubahPanelTerbuka(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700" aria-label="Tutup digitasi"><X className="h-4 w-4" /></button>
            </header>
            <div className="max-h-[calc(100vh-12rem)] space-y-3 overflow-y-auto p-3.5">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                <span className="flex items-center gap-2"><Magnet className="h-3.5 w-3.5 text-emerald-700" /> Snapping</span>
                <span className="flex items-center gap-2 text-[10px] font-medium text-slate-500">
                  10 px
                  <input type="checkbox" checked={snapEnabled} onChange={(event) => setSnapEnabled(event.target.checked)} className="h-4 w-4 accent-emerald-700" />
                </span>
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {tombol('pipa', 'Pipa · garis', 'Pipa', PenTool, !drawReady)}
                {tombol('aksesoris', 'Aksesoris · titik', 'Titik', Plus, !drawReady)}
                {tombol('area', 'Area · poligon', 'Area', FileArchive, !drawReady)}
                {tombol('edit', 'Edit bentuk', 'Edit', MousePointer2, !drawReady)}
                {tombol('hapus', 'Hapus objek', 'Hapus', Trash2, !drawReady)}
                {tombol('potong', 'Potong area', 'Potong', Scissors, !drawReady)}
                {tombol('gabung', 'Gabung area', 'Gabung', GitMerge, !drawReady)}
                {tombol('riwayat', 'Riwayat', 'Riwayat', Clock3)}
              </div>
              {mode === 'pipa' || mode === 'aksesoris' || mode === 'area' || mode === 'potong' ? (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/75 px-3 py-2 text-[11px] leading-relaxed text-emerald-900">
                  {mode === 'pipa'
                    ? 'Klik untuk menambah titik, klik dua kali untuk menyelesaikan garis.'
                    : mode === 'aksesoris'
                      ? 'Klik peta untuk menempatkan satu titik aksesoris.'
                      : mode === 'potong'
                        ? splitArea
                          ? `Area dipilih: ${splitArea.properties?.nama || splitArea.properties?.kode || 'Tanpa nama'}. Gambar garis hingga memotong area sepenuhnya.`
                          : 'Pilih area GIS pada peta, lalu gambar garis potong hingga melewati batas area.'
                        : 'Klik untuk membentuk area, lalu klik titik awal untuk menutup poligon.'}
                  {liveMeasure && mode !== 'aksesoris' ? (
                    <div className="mt-1 flex items-center gap-1.5 font-semibold"><Ruler className="h-3.5 w-3.5" /> ≈ {liveMeasure.luasM2 > 0 ? `${formatLuas(liveMeasure.luasM2)} · ` : ''}{formatKeliling(liveMeasure.kelilingM)}</div>
                  ) : null}
                  {liveAreaGeometry ? <div className="mt-1 font-semibold">≈ {liveAreaCustomerCount.toLocaleString('id-ID')} pelanggan di dalam</div> : null}
                  <span className="ml-1 text-emerald-700">Esc untuk membatalkan.</span>
                </div>
              ) : null}
              {mode === 'gabung' ? (
                <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-indigo-950">
                    <span>Pilih area sejenis</span>
                    <span>{mergeIds.length} dipilih</span>
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-white p-2">
                    {areaFeatures.length ? areaFeatures.map((feature) => {
                      const id = Number(feature.properties?.id);
                      const checked = mergeIds.includes(id);
                      return (
                        <label key={id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-slate-700 hover:bg-slate-50">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...mergeIds, id]
                                : mergeIds.filter((item) => item !== id);
                              setMergeIds(next);
                              if (event.target.checked && mainMergeId === null) setMainMergeId(id);
                              if (!event.target.checked && mainMergeId === id) setMainMergeId(next[0] ?? null);
                            }}
                            className="h-3.5 w-3.5 accent-indigo-700"
                          />
                          <span className="min-w-0 flex-1 truncate">{feature.properties?.nama || feature.properties?.kode || `Area ${id}`}</span>
                          <span className="text-[9px] uppercase text-slate-400">{feature.properties?.jenis || '—'}</span>
                        </label>
                      );
                    }) : <p className="p-2 text-[11px] text-slate-500">Tidak ada area GIS yang tersedia.</p>}
                  </div>
                  {mergeIds.length > 0 ? (
                    <SelectField
                      label="Pertahankan atribut dari area utama"
                      value={mainMergeId}
                      options={areaFeatures
                        .filter((feature) => mergeIds.includes(Number(feature.properties?.id)))
                        .map((feature) => ({ value: String(feature.properties?.id), label: feature.properties?.nama || `Area ${feature.properties?.id}` }))}
                      onChange={(value) => setMainMergeId(value ? Number(value) : null)}
                    />
                  ) : null}
                  <button type="button" disabled={busy || mergeIds.length < 2} onClick={() => setConfirmGabung(true)} className="w-full rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50">Gabungkan area terpilih</button>
                </div>
              ) : null}
              {mode === 'edit' || mode === 'hapus' ? (
                <div className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-900">
                  {mode === 'edit' ? 'Pilih pipa, aksesoris, atau area yang dapat diedit. Tarik titik simpul untuk mengubah bentuk.' : 'Pilih objek digitasi pada peta untuk menghapusnya.'}
                </div>
              ) : null}
              {geometryEditFeature ? (
                <div className="flex gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-2">
                  <div className="min-w-0 flex-1">
                    {liveMeasure ? <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-emerald-900"><Ruler className="h-3 w-3" /> ≈ {liveMeasure.luasM2 > 0 ? `${formatLuas(liveMeasure.luasM2)} · ` : ''}{formatKeliling(liveMeasure.kelilingM)}</div> : null}
                    {liveAreaGeometry ? <div className="mb-1 text-[10px] font-semibold text-emerald-900">≈ {liveAreaCustomerCount.toLocaleString('id-ID')} pelanggan di dalam</div> : null}
                    <button type="button" onClick={() => { setFormTable(geometryEditFeature.properties._tabel); setForm(geometryEditFeature.properties); if (geometryEditFeature.properties._tabel === 'gis_area') setHindariTumpang(true); setFormFeature(geometryEditFeature); }} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"><Check className="h-3.5 w-3.5" /> Simpan bentuk</button>
                  </div>
                  <button type="button" onClick={() => { drawRef.current?.removeFeatures(drawingFeatureIds.current); drawingFeatureIds.current = []; setGeometryEditFeature(null); setLiveMeasure(null); setLiveAreaGeometry(null); }} className="self-end rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100">Batal</button>
                </div>
              ) : null}
              {mode === 'area' || mode === null ? (
                <section className="overflow-hidden rounded-xl border border-slate-100 bg-white">
                  <button
                    type="button"
                    aria-expanded={eksporTerbuka}
                    onClick={() => setEksporTerbuka((value) => !value)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2"><ArrowDownToLine className="h-3.5 w-3.5 text-emerald-700" /> Impor &amp; ekspor</span>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${eksporTerbuka ? 'rotate-180' : ''}`} />
                  </button>
                  {eksporTerbuka ? (
                    <div className="space-y-2 border-t border-slate-100 p-3">
                      <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">Data area</span>
                          <select value={pilihJenis} onChange={(event) => setPilihJenis(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700">
                            <option value="semua">Semua jenis</option>{JENIS.map((jenis) => <option key={jenis} value={jenis}>{jenis}</option>)}
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => void ekspor('geojson')} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"><FileJson className="h-3.5 w-3.5" /> GeoJSON</button>
                          <button type="button" onClick={() => void ekspor('shp')} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"><ArrowDownToLine className="h-3.5 w-3.5" /> SHP</button>
                          <button type="button" onClick={() => void ekspor('kml')} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100">KML</button>
                        </div>
                        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-2 py-2 text-[11px] font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700">
                          <Upload className="h-3.5 w-3.5" /> Unggah area · SHP / GeoJSON / KML
                          <input type="file" accept=".zip,.geojson,.json,.kml,application/zip,application/geo+json,application/json,application/vnd.google-earth.kml+xml" className="hidden" onChange={(event) => void pratinjauArea(event.target.files?.[0])} />
                        </label>
                        {importPreview.length > 0 ? (
                          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900"><FileArchive className="h-3.5 w-3.5" /> {importPreview.length.toLocaleString('id-ID')} poligon siap diimpor</div>
                            <select value={importJenis} onChange={(event) => setImportJenis(event.target.value)} className="w-full rounded-md border border-amber-200 bg-white px-2 py-1.5 text-xs">{JENIS.map((jenis) => <option key={jenis} value={jenis}>{jenis}</option>)}</select>
                            {outsideLombok ? <p className="text-[10px] leading-relaxed text-amber-800">Perhatian: sebagian poligon berada di luar perkiraan wilayah Lombok.</p> : null}
                            <button type="button" disabled={busy} onClick={() => void unggahSHP()} className="w-full rounded-md bg-amber-700 px-2 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50">Impor ke GIS bersama</button>
                          </div>
                        ) : null}
                      </div>
                      <div className="space-y-2 rounded-lg border border-slate-100 bg-white p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-700">Unduh pelanggan</div>
                            <p className="mt-0.5 truncate text-[10px] text-slate-500" title={customerFilterLabel}>Filter: {customerFilterLabel}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">{pelangganLayakEkspor.length.toLocaleString('id-ID')}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <button type="button" disabled={!pelangganLayakEkspor.length} title={`Unduh GeoJSON (${pelangganLayakEkspor.length} pelanggan)`} onClick={() => void eksporPelanggan('geojson')} className="flex items-center justify-center gap-1 rounded-lg bg-white px-2 py-2 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"><FileJson className="h-3.5 w-3.5" />JSON {pelangganLayakEkspor.length.toLocaleString('id-ID')}</button>
                          <button type="button" disabled={!pelangganLayakEkspor.length} title={`Unduh SHP (${pelangganLayakEkspor.length} pelanggan)`} onClick={() => void eksporPelanggan('shp')} className="flex items-center justify-center gap-1 rounded-lg bg-white px-2 py-2 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"><ArrowDownToLine className="h-3.5 w-3.5" />SHP {pelangganLayakEkspor.length.toLocaleString('id-ID')}</button>
                          <button type="button" disabled={!pelangganLayakEkspor.length} title={`Unduh CSV (${pelangganLayakEkspor.length} pelanggan)`} onClick={() => void eksporPelanggan('csv')} className="flex items-center justify-center gap-1 rounded-lg bg-white px-2 py-2 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"><ArrowDownToLine className="h-3.5 w-3.5" />CSV {pelangganLayakEkspor.length.toLocaleString('id-ID')}</button>
                        </div>
                        <p className="text-[10px] leading-relaxed text-slate-500">Semua format memuat {pelangganLayakEkspor.length.toLocaleString('id-ID')} pelanggan yang sesuai filter wilayah/kecamatan aktif.</p>
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}
              {mode === 'riwayat' ? (
                <div className="max-h-56 space-y-2 overflow-y-auto">
                  {riwayat.length === 0 ? <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Belum ada perubahan digitasi.</p> : riwayat.map((item) => (
                    <div key={item.id} className="rounded-xl border border-slate-100 bg-white p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-800">{item.label || item.aksi} <span className="font-normal text-slate-400">· {item.tabel.replace('gis_', '')}</span></div>
                          <div className="mt-1 text-[10px] text-slate-500">{waktuLokal(item.waktu)} · {item.user_nama || 'Pengguna'}</div>
                        </div>
                        {!item.dibatalkan_pada && item.aksi !== 'batal' ? <button type="button" disabled={busy} onClick={() => void batalRiwayat(item.id)} className="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-amber-100 hover:text-amber-800 disabled:opacity-50"><RotateCcw className="mr-1 inline h-3 w-3" />Batalkan</button> : <Check className="mt-1 h-3.5 w-3.5 text-emerald-600" />}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>
        )}
      </div>
      {formFeature ? (
        <div className="fixed inset-0 z-[2200] grid place-items-center bg-slate-950/40 p-4 backdrop-blur-[2px]">
          <section className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/60 bg-white shadow-2xl">
            <header className="border-b border-slate-100 bg-gradient-to-r from-emerald-50 to-white px-5 py-4">
              <div className="text-base font-bold text-slate-900">{formFeature.properties?._tabel ? 'Ubah atribut objek' : 'Simpan objek baru'}</div>
              <p className="mt-1 text-xs text-slate-500">Periksa atribut sebelum perubahan dikirim ke database.</p>
              {formTable === 'gis_area' && liveMeasure ? (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800"><Ruler className="h-3.5 w-3.5" /> ≈ {formatLuas(liveMeasure.luasM2)} · {formatKeliling(liveMeasure.kelilingM)}</p>
              ) : null}
              {formTable === 'gis_area' && liveAreaGeometry ? (
                <p className="mt-1 text-[11px] font-semibold text-emerald-800">≈ {liveAreaCustomerCount.toLocaleString('id-ID')} pelanggan di dalam</p>
              ) : null}
            </header>
            <div className="grid max-h-[62vh] grid-cols-2 gap-3 overflow-y-auto p-5">
              {formTable === 'gis_pipa' ? (
                <>
                  <Field label="Kode pipa" value={form.kode_pipa} onChange={(value) => setForm({ ...form, kode_pipa: value })} />
                  <Field label="Nama jalur" value={form.nama_jalur} onChange={(value) => setForm({ ...form, nama_jalur: value })} />
                  <SelectField label="Kategori" value={form.kategori} options={['Distribusi', 'Transmisi', 'Retikulasi']} onChange={(value) => setForm({ ...form, kategori: value })} />
                  <SelectField label="Material" value={form.material} options={['PVC', 'HDPE', 'DIP', 'ACP', 'Baja']} onChange={(value) => setForm({ ...form, material: value })} />
                  <Field label="Diameter (mm)" type="number" value={form.diameter_mm} onChange={(value) => setForm({ ...form, diameter_mm: value })} />
                  <Field label="Tekanan (bar)" type="number" value={form.tekanan_bar} onChange={(value) => setForm({ ...form, tekanan_bar: value })} />
                  <SelectField label="Status" value={form.status} options={['Aktif', 'Tidak Aktif', 'Perbaikan']} onChange={(value) => setForm({ ...form, status: value })} />
                  <Field label="SPAM" value={form.spam} onChange={(value) => setForm({ ...form, spam: value })} />
                </>
              ) : null}
              {formTable === 'gis_aksesoris' ? (
                <>
                  <Field label="Kode aksesoris" value={form.kode_aksesoris} onChange={(value) => setForm({ ...form, kode_aksesoris: value })} />
                  <Field label="Nama aksesoris" value={form.nama_aksesoris} onChange={(value) => setForm({ ...form, nama_aksesoris: value })} />
                  <SelectField label="Kategori" value={form.kategori} options={['valve', 'hydrant', 'air valve', 'washout', 'reservoir', 'bpt']} onChange={(value) => setForm({ ...form, kategori: value })} />
                  <Field label="Tipe" value={form.tipe} onChange={(value) => setForm({ ...form, tipe: value })} />
                  <Field label="Diameter (mm)" type="number" value={form.diameter_mm ?? form.atribut?.diameter_mm} onChange={(value) => setForm({ ...form, diameter_mm: value })} />
                  <SelectField label="Kondisi" value={form.kondisi} options={['Baik', 'Perlu Perbaikan', 'Rusak']} onChange={(value) => setForm({ ...form, kondisi: value })} />
                </>
              ) : null}
              {formTable === 'gis_area' ? (
                <>
                  <SelectField label="Jenis area" value={form.jenis} options={JENIS} onChange={(value) => setForm({ ...form, jenis: value })} />
                  <Field label="Nama area" value={form.nama} onChange={(value) => setForm({ ...form, nama: value })} />
                  <Field label="Kode" value={form.kode} onChange={(value) => setForm({ ...form, kode: value })} />
                  <Field label="SPAM" value={form.spam} onChange={(value) => setForm({ ...form, spam: value })} />
                  <SelectField label="Wilayah" value={form.kode_wilayah} options={wilayah.map((item) => ({ value: item.kode, label: `${item.kode} · ${item.nama}` }))} onChange={(value) => setForm({ ...form, kode_wilayah: value })} />
                  <SelectField label="Kecamatan" value={form.kode_kecamatan} options={KECAMATAN_LIST.map((item) => ({ value: item.kode, label: `${item.kode} · ${item.nama}` }))} onChange={(value) => setForm({ ...form, kode_kecamatan: value })} />
                  <SelectField label="Valve terkait" value={form.valve_id} options={valves.map((item) => ({ value: String(item.id), label: item.nama || `Valve ${item.id}` }))} onChange={(value) => setForm({ ...form, valve_id: value })} />
                  <SelectField label="Bak terkait" value={form.bak_id} options={bak.map((item) => ({ value: String(item.id), label: item.nama || `Bak ${item.id}` }))} onChange={(value) => setForm({ ...form, bak_id: value })} />
                  <Field label="Warna (opsional)" value={form.warna} onChange={(value) => setForm({ ...form, warna: value })} />
                  <label className="col-span-2 flex cursor-pointer items-start gap-2 rounded-lg border border-emerald-100 bg-emerald-50/70 p-3 text-[11px] leading-relaxed text-emerald-950">
                    <input type="checkbox" checked={hindariTumpang} onChange={(event) => setHindariTumpang(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700" />
                    <span><strong>Hindari tumpang tindih</strong><br />Kurangi bagian yang sudah tertutup area dengan jenis sama.</span>
                  </label>
                </>
              ) : null}
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <button type="button" onClick={() => { if (drawingFeatureIds.current.length > 0) drawRef.current?.removeFeatures(drawingFeatureIds.current); drawingFeatureIds.current = []; setFormFeature(null); setGeometryEditFeature(null); setLiveMeasure(null); setLiveAreaGeometry(null); }} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200">Batal</button>
              <button type="button" disabled={busy} onClick={() => void simpan()} className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"><Check className="h-3.5 w-3.5" /> {busy ? 'Menyimpan…' : 'Simpan ke GIS'}</button>
            </footer>
          </section>
        </div>
      ) : null}
      <AlertDialog open={!!hapusFeature} onOpenChange={(open) => !open && setHapusFeature(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus objek digitasi?</AlertDialogTitle>
            <AlertDialogDescription>Objek ini akan dihapus dari GIS bersama dan perubahan tercatat di riwayat. Penghapusan dapat dibatalkan dari menu Riwayat.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={() => void hapus()} className="bg-red-600 hover:bg-red-700">Ya, hapus objek</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmGabung} onOpenChange={setConfirmGabung}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Gabungkan {mergeIds.length} area?</AlertDialogTitle>
            <AlertDialogDescription>Geometri area pilihan akan disatukan. Atribut area utama dipertahankan, sementara perubahan lainnya tercatat di riwayat dan dapat dibatalkan.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={() => void gabungArea()} className="bg-indigo-700 hover:bg-indigo-800">Ya, gabungkan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Field({ label, value, onChange, type = 'text' }: { label: string; value: unknown; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="block text-[11px] font-semibold text-slate-600">
      {label}
      <input type={type} value={value == null ? '' : String(value)} onChange={(event) => onChange(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
    </label>
  );
}

function SelectField({ label, value, options, onChange }: { label: string; value: unknown; options: Array<string | { value: string; label: string }>; onChange: (value: string) => void }) {
  const selected = value == null ? '' : String(value);
  const normalized = options.map((option) => typeof option === 'string' ? { value: option, label: option } : option);
  return (
    <label className="block text-[11px] font-semibold text-slate-600">
      {label}
      <select value={selected} onChange={(event) => onChange(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100">
        <option value="">Tidak dipilih</option>
        {[
          ...normalized,
          ...(selected && !normalized.some((option) => option.value === selected) ? [{ value: selected, label: selected }] : []),
        ].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
