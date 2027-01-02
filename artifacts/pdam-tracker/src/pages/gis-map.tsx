import { useSearch } from 'wouter';
import PetaDiagnosis from './distribusi/peta-diagnosis';
import { dampakSemuaBak } from '@/lib/dampakDistribusi';
import { cn } from '@/lib/utils';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster';

import { KECAMATAN_LIST, KECAMATAN_BOUNDS, boundsCenter, pdamService } from '@/services/pdamDataService';
import { Pelanggan, WilayahAcuan, UserRole } from '@/types/pdam';
import { useAuth } from '@/contexts/AuthContext';
import { usePdamData } from '@/hooks/usePdamData';
import { useFilters } from '@/lib/filters';
import { escapeHtml, safeColor } from '@/lib/escape';
import { displayName, displayAddress, displayCoordinates, canSeePII } from '@/lib/privacy';
import { GOLONGAN_LIST, GOLONGAN_META, STATUS_CONNECTION_META } from '@/lib/constants';
import Jelajah3D from '@/components/map/Jelajah3D';
import MapLibrePrimaryMap, { MapPerformanceMetrics, kunciTitik, daftarSetitikHtml } from '@/components/map/MapLibrePrimaryMap';
import { DigitasiPanel } from '@/components/map/DigitasiPanel';
import { AlatGisDock, type AlatGis } from '@/components/map/AlatGisDock';
import AttributeTablePanel from '@/components/map/AttributeTablePanel';
import { PelangganAreaPanel } from '@/components/map/PelangganAreaPanel';
import { MeasureTool } from '@/components/map/MeasureTool';
import { LayerManagerPanel } from '@/components/map/LayerManagerPanel';
import { PrintLayoutDialog } from '@/components/map/PrintLayoutDialog';
import { ImpactAnalysisPanel } from '@/components/map/ImpactAnalysisPanel';
import {
  AREA_LAYER_TYPES,
  DEFAULT_LAYER_SETTINGS,
  hiddenKeysFromSettings,
  LAYER_HIDDEN_KEYS,
  LAYER_MANAGER_HIDDEN_KEYS,
  LAYER_MANAGER_STORAGE_KEY,
  readLayerSettings,
  type AreaLayerType,
  type LayerGroup,
  type LayerSettings,
  type LayerVisibilityTarget,
} from '@/lib/layerManager';
import type { ItemLegendaCetak } from '@/lib/cetakPeta';
import { toast } from 'sonner';
import { muatJaringanCloud } from '@/lib/jaringanCloud';
import { PanelValvePeta, ValvePetaDipilih } from '@/components/distribusi/PanelValvePeta';
import {
  type ModeWarnaPipa,
  LABEL_TANPA_DATA,
  bahanPipa,
  lengkapiDiameterQgis,
  kelasPipa,
  kunciBarisPipa,
  kunciBarisTitik,
  kunciNama,
  legendaPipa,
  sumberCocok,
  BATAS_TEMPEL_M,
  ringkasAset,
  tempelPelanggan,
  WARNA_TANPA_DATA,
  petaWarna,
  type PipaAset,
  type PipaTempel,
  type Tempelan,
  type TitikAset,
} from '@/lib/jaringan';

/** Warna titik pelanggan yang tidak punya pipa dalam batas jarak. */
const WARNA_JAUH = '#52525B';
import { RingkasanAset } from '@/components/map/RingkasanAset';
import { TINGKAT_LABEL, TINGKAT_WARNA, Tingkat, WARNA_LUAR_ZONA, angka, meterKeCmTeks, tingkatBak, valveDariKodePeta, statusBak, statusSumber, useDistribusi, waktuTeks } from '@/lib/distribusi';
import {
  Search,
  Layers,
  MapPin,
  Navigation,
  Compass,
  PenTool,
  Filter,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Building2,
  AlertOctagon,
  X,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  ExternalLink,
  ShieldCheck,
  Gauge,
  Calendar,
  RefreshCw,
  Radio,
  FileCode,
  FolderOpen,
  HelpCircle,
  Activity,
  CheckCircle2,
  UploadCloud,
  Plus,
  Trash2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Switch } from '@/components/ui/switch';

// Strict boundary for Pulau Lombok, NTB (Lombok bounds lock)
const LOMBOK_BOUNDS: L.LatLngBoundsExpression = [
  [-9.12, 115.82], // Barat Daya (Sekotong / Samudera Hindia)
  [-8.18, 116.75], // Timur Laut (Lombok Timur / Laut Jawa)
];

// Coordinates locked to Lombok
const CENTER_PRAYA_BARAT: [number, number] = [-8.7892, 116.2051];
const DEFAULT_ZOOM = 12;
const MIN_ZOOM = 10;
const MAX_ZOOM = 18;

// Basemap Providers (100% Free, No Watermark, No API Key Required)
const BASEMAPS = {
  futuristik_light: {
    name: 'Modern Futuristik Terang (Aero White GL)',
    url: '',
    attribution: '&copy; OpenFreeMap &copy; OpenMapTiles',
    maxNativeZoom: 20,
  },
  google_hybrid: {
    name: 'Citra Satelit Google (Hybrid + Jalan)',
    url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    subdomains: '0123',
    attribution: '&copy; Google Maps',
    maxNativeZoom: 20,
  },
  google_satellite: {
    name: 'Citra Satelit Google (Murni)',
    url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    subdomains: '0123',
    attribution: '&copy; Google Maps',
    maxNativeZoom: 20,
  },
  vektor: {
    name: 'Peta Vektor Mandiri (GL)',
    url: '',
    attribution: '&copy; OpenFreeMap &copy; OpenMapTiles',
    maxNativeZoom: 20,
  },
  dark: {
    name: 'Mode Gelap Vektor (Bebas API Key)',
    url: '',
    attribution: '&copy; OpenFreeMap &copy; OpenMapTiles',
    maxNativeZoom: 20,
  },
  positron: {
    name: 'Positron Terang (OpenFreeMap GL)',
    url: '',
    attribution: '&copy; OpenFreeMap &copy; OpenMapTiles',
    maxNativeZoom: 20,
  },
  light: {
    name: 'Abu-Abu Terang (Esri Canvas - Cepat & Ringan)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    maxNativeZoom: 16,
  },
  cerah: {
    name: 'Peta Cerah (Humaniter - Cepat)',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, Humanitarian OpenStreetMap Team',
    maxNativeZoom: 19,
  },
  osm: {
    name: 'OpenStreetMap (Standar - Cepat)',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxNativeZoom: 19,
  },
  satellite: {
    name: 'Citra Satelit (Esri)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar',
    maxNativeZoom: 18,
  },
};

type BoundsCetak = [[number, number], [number, number]];

function koordinatDalamBatas(coordinate: number[], bounds: BoundsCetak) {
  const [[west, south], [east, north]] = bounds;
  return coordinate[0] >= west && coordinate[0] <= east
    && coordinate[1] >= south && coordinate[1] <= north;
}

function segmenMemotongBatas(
  start: number[],
  end: number[],
  bounds: BoundsCetak,
) {
  const [[west, south], [east, north]] = bounds;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const p = [-dx, dx, -dy, dy];
  const q = [start[0] - west, east - start[0], start[1] - south, north - start[1]];
  let t0 = 0;
  let t1 = 1;
  for (let index = 0; index < 4; index += 1) {
    if (p[index] === 0) {
      if (q[index] < 0) return false;
      continue;
    }
    const t = q[index] / p[index];
    if (p[index] < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

function garisMemotongBatas(line: number[][], bounds: BoundsCetak) {
  if (line.some((coordinate) => koordinatDalamBatas(coordinate, bounds))) return true;
  return line.some((coordinate, index) =>
    index > 0 && segmenMemotongBatas(line[index - 1], coordinate, bounds));
}

function titikDalamRing(point: number[], ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects = yi > point[1] !== yj > point[1]
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function geometriMemotongBatas(geometry: any, bounds: BoundsCetak) {
  if (!geometry) return false;
  if (geometry.type === 'Point') return koordinatDalamBatas(geometry.coordinates, bounds);
  if (geometry.type === 'LineString') return garisMemotongBatas(geometry.coordinates, bounds);
  if (geometry.type === 'MultiLineString') {
    return geometry.coordinates.some((line: number[][]) => garisMemotongBatas(line, bounds));
  }
  const polygons = geometry.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon'
      ? geometry.coordinates
      : [];
  const [[west, south], [east, north]] = bounds;
  const corners = [[west, south], [west, north], [east, south], [east, north]];
  return polygons.some((rings: number[][][]) => {
    if (rings.some((ring) => garisMemotongBatas(ring, bounds))) return true;
    const outer = rings[0] ?? [];
    return corners.some((corner) => titikDalamRing(corner, outer));
  });
}

const OPSI_BASEMAP_CETAK = Object.entries(BASEMAPS).map(([key, basemap]) => ({
  key,
  label: basemap.name,
}));

// Fix Leaflet marker asset paths
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// Helper component for map flying / navigation
function MapController({
  targetPoint,
  zoomLevel = 17,
}: {
  targetPoint: [number, number] | null;
  zoomLevel?: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (targetPoint) {
      map.flyTo(targetPoint, zoomLevel, { duration: 1.1 });
    }
  }, [targetPoint, zoomLevel, map]);

  return null;
}

// Visual Pulse overlay on selected marker
function PulseOverlay({ position, active }: { position: [number, number] | null; active: boolean }) {
  const map = useMap();
  const pulseRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (pulseRef.current) {
      map.removeLayer(pulseRef.current);
      pulseRef.current = null;
    }

    if (!position || !active) return;

    const pulseIcon = L.divIcon({
      className: 'gis-selected-pulse-wrapper',
      html: `
        <div class="gis-selected-pulse">
          <div class="gis-selected-pulse-ring"></div>
          <div class="gis-selected-pulse-ring gis-selected-pulse-ring-2"></div>
          <div class="gis-selected-pulse-dot"></div>
        </div>
      `,
      iconSize: [48, 48],
      iconAnchor: [24, 24],
    });

    const marker = L.marker(position, {
      icon: pulseIcon,
      interactive: false,
      zIndexOffset: 1000,
    });

    marker.addTo(map);
    pulseRef.current = marker;

    return () => {
      if (pulseRef.current) {
        map.removeLayer(pulseRef.current);
        pulseRef.current = null;
      }
    };
  }, [position, active, map]);

  return null;
}

// MapLibre Vector Tile Layer
function MapLibreLayer({
  active,
  style = 'https://tiles.openfreemap.org/styles/positron',
}: {
  active: boolean;
  style?: string | object;
}) {
  const map = useMap();
  const layerRef = useRef<L.Layer | null>(null);
  const currentStyleRef = useRef<string | object | null>(null);

  useEffect(() => {
    if (!active) {
      if (layerRef.current) {
        try {
          map.removeLayer(layerRef.current);
        } catch {}
        layerRef.current = null;
        currentStyleRef.current = null;
      }
      return;
    }

    // Skip recreate if style hasn't changed
    if (layerRef.current && currentStyleRef.current === style) {
      return;
    }

    // Remove old layer if switching style
    if (layerRef.current) {
      try {
        map.removeLayer(layerRef.current);
      } catch {}
      layerRef.current = null;
      currentStyleRef.current = null;
    }

    let cancelled = false;

    map.whenReady(() => {
      (async () => {
        try {
          const maplibreLeafletMod = await import('@maplibre/maplibre-gl-leaflet');
          await import('maplibre-gl/dist/maplibre-gl.css');
          if (cancelled) return;

          let targetStyle: any = style;
          if (targetStyle === 'futuristik_light') {
            const { futuristicLightMapStyle } = await import('@/lib/futuristicLightMapStyle');
            targetStyle = futuristicLightMapStyle;
          } else if (targetStyle === 'vektor' || !targetStyle) {
            const { lombokTengahStyle } = await import('@/lib/lombokTengahStyle');
            targetStyle = lombokTengahStyle;
          }

          const maplibreGL = maplibreLeafletMod.maplibreGL || (maplibreLeafletMod as any).default;
          if (!maplibreGL) return;

          const glLayer = maplibreGL({
            style: targetStyle as any,
            pane: 'tilePane',
          } as any);

          if (cancelled) return;
          glLayer.addTo(map);
          layerRef.current = glLayer;
          currentStyleRef.current = style;
        } catch (err) {
          console.warn('MapLibre GL basemap warning:', err);
        }
      })();
    });

    return () => {
      cancelled = true;
      if (layerRef.current) {
        try {
          map.removeLayer(layerRef.current);
        } catch {}
        layerRef.current = null;
        currentStyleRef.current = null;
      }
    };
  }, [active, style, map]);

  return null;
}

// ── QGIS Realtime Vector Layer Component (Pipelines, Valves, DMA Zones) ──
interface QgisVectorLayerProps {
  active: boolean;
  data: any;
  hiddenLayers?: Set<string>;
  layerColors?: Record<string, string>;
  sorotSumber?: string | null;
}

export interface QgisLayerItem {
  id: string;
  name: string;
  category: string;
  geomType: 'line' | 'point' | 'polygon';
  count: number;
  color: string;
  defaultColor?: string;
}

// Helper cerdas pendeteksi alias nama kolom QGIS (misal: DIA, DIAMETER, DN, UKURAN, BAHAN, MATERIAL)
function getProp(props: any, keys: string[]): any {
  if (!props || typeof props !== 'object') return undefined;
  for (const k of keys) {
    if (props[k] !== undefined && props[k] !== null && props[k] !== '') return props[k];
    const lower = k.toLowerCase();
    for (const pKey of Object.keys(props)) {
      if (pKey.toLowerCase() === lower && props[pKey] !== undefined && props[pKey] !== null && props[pKey] !== '') {
        return props[pKey];
      }
    }
  }
  return undefined;
}

// Helper cerdas ekstraksi diameter aksesoris (dalam milimeter mm)
function parseAccessoryDiameter(props: Record<string, any>): number | null {
  const directVal = getProp(props, [
    'diameter_mm', 'diameter', 'dimensi', 'dimensi_av', 
    'dia', 'dn', 'ukuran', 'size', 'dim', 'd_mm', 'd'
  ]);
  if (directVal !== undefined && directVal !== null && directVal !== '') {
    const raw = String(directVal).replace(/[^\d.]/g, '');
    const num = parseFloat(raw);
    if (!isNaN(num) && num > 0) {
      if (num <= 24 && (String(directVal).includes('"') || String(directVal).toLowerCase().includes('in') || num <= 12)) {
        return Math.round(num * 25.4);
      }
      return num;
    }
  }

  const textVal = String(props.nama || props.jns_valve || props.jenis || props.keterangan || props.nama_aksesoris || '');
  const match = textVal.match(/(?:DN|Ø|DIA|DIAMETER)?\s*(\d{2,4})\s*(?:mm|"|”)?/i);
  if (match && match[1]) {
    const num = parseFloat(match[1]);
    if (!isNaN(num) && num >= 15 && num <= 2500) return num;
  }
  return null;
}

interface AccessoryStyle {
  color: string;
  borderColor: string;
  label: string;
  category: string;
  iconSymbol: string;
}

function getAccessoryMeta(props: Record<string, any>): AccessoryStyle {
  const text = (
    String(props.kategori || '') + ' ' +
    String(props.tipe || '') + ' ' +
    String(props.type || '') + ' ' +
    String(props.nama || '') + ' ' +
    String(props.nama_aksesoris || '') + ' ' +
    String(props.jns_valve || '') + ' ' +
    String(props.jenis || '')
  ).toLowerCase();

  if (text.includes('airvalve') || text.includes('air valve') || text.includes('pelepas udara') || text.includes('udara')) {
    return {
      color: '#0284C7', // Sky Blue
      borderColor: '#BAE6FD',
      label: 'Air Valve',
      category: 'airvalve',
      iconSymbol: '⎈',
    };
  }
  if (text.includes('washout') || text.includes('penguras') || text.includes('blow off') || text.includes('wash out')) {
    return {
      color: '#7C3AED', // Violet
      borderColor: '#DDD6FE',
      label: 'Washout (Penguras)',
      category: 'washout',
      iconSymbol: '💧',
    };
  }
  if (text.includes('reservoir') || text.includes('bak penampung') || text.includes('tandon')) {
    return {
      color: '#059669', // Emerald
      borderColor: '#A7F3D0',
      label: 'Reservoir Air',
      category: 'reservoir',
      iconSymbol: '🏛️',
    };
  }
  if (text.includes('ipa') || text.includes('wtp') || text.includes('pengolahan')) {
    return {
      color: '#4F46E5', // Indigo
      borderColor: '#C7D2FE',
      label: 'IPA (Pengolahan)',
      category: 'ipa',
      iconSymbol: '🏭',
    };
  }
  if (text.includes('manometer') || text.includes('tekanan') || text.includes('pressure')) {
    return {
      color: '#E11D48', // Rose
      borderColor: '#FECDD3',
      label: 'Manometer',
      category: 'manometer',
      iconSymbol: '⏱️',
    };
  }
  if (text.includes('bpt') || text.includes('pelepas tekan')) {
    return {
      color: '#0D9488', // Teal
      borderColor: '#99F6E4',
      label: 'Bak Pelepas Tekan (BPT)',
      category: 'bpt',
      iconSymbol: '⛨',
    };
  }
  if (text.includes('dop') || text.includes('end cap') || text.includes('tutup')) {
    return {
      color: '#475569', // Slate
      borderColor: '#CBD5E1',
      label: 'End Cap (Dop)',
      category: 'dop',
      iconSymbol: '⊘',
    };
  }

  // Default: Gate Valve / Katup
  return {
    color: '#D97706', // Amber 600
    borderColor: '#FEF3C7',
    label: 'Katup Valve (Gate)',
    category: 'valve',
    iconSymbol: '⚙',
  };
}

// Skala ukuran titik Leaflet yang proporsional dan tidak menutupi peta (8px s/d 18px)
function getMarkerSize(diameterMm: number | null): { outerPx: number; innerPx: number } {
  if (diameterMm === null) {
    return { outerPx: 10, innerPx: 3 };
  }
  if (diameterMm <= 50) {
    return { outerPx: 8, innerPx: 2 };   // Retikulasi kecil <= 2"
  }
  if (diameterMm <= 80) {
    return { outerPx: 10, innerPx: 3 };  // 2.5" - 3"
  }
  if (diameterMm <= 115) {
    return { outerPx: 12, innerPx: 4 };  // 4" (100mm)
  }
  if (diameterMm <= 165) {
    return { outerPx: 14, innerPx: 5 };  // 6" (150mm)
  }
  if (diameterMm <= 225) {
    return { outerPx: 16, innerPx: 6 };  // 8" (200mm)
  }
  return { outerPx: 18, innerPx: 7 };    // Transmisi besar >= 10" (250mm+)
}

// Helper cerdas penentu id/nama layer untuk setiap fitur spasial (agar bisa di-hide/show per file di legenda)
export function getFeatureLayerKey(feature: any): string {
  const props = feature?.properties || {};
  const rawSource = props.layer_source || props.layer || props.file_source;
  const geomType = feature?.geometry?.type;
  const isLine = geomType === 'LineString' || geomType === 'MultiLineString';
  const isPoint = geomType === 'Point';

  if (rawSource) {
    const srcStr = String(rawSource).trim();
    const lower = srcStr.toLowerCase();
    if (
      lower.includes('existing') ||
      lower.includes('pipa') ||
      lower.includes('valve') ||
      lower.includes('airvalve') ||
      lower.includes('washout') ||
      lower.includes('reservoir') ||
      lower.includes('ipa')
    ) {
      return srcStr.endsWith('.geojson') || srcStr.endsWith('.json') ? srcStr : `${srcStr}.geojson`;
    }
    if (isLine) return srcStr.endsWith('.geojson') || srcStr.endsWith('.json') ? srcStr : `${srcStr}.geojson`;
    if (isPoint) {
      const meta = getAccessoryMeta(props);
      return `${meta.category || 'valve'}.geojson`;
    }
    return srcStr;
  }

  // Fallback jika fitur tidak menyimpan layer_source
  if (isLine) return 'existing.geojson';
  if (isPoint) {
    const meta = getAccessoryMeta(props);
    return `${meta.category || 'valve'}.geojson`;
  }
  return 'area_dma.geojson';
}

function skalaLebarPipa(zoom: number) {
  if (zoom <= 10) return 0.45;
  if (zoom <= 14) return 0.45 + (zoom - 10) * 0.075;
  if (zoom < 17) return 0.75 + (zoom - 14) * (0.25 / 3);
  return 1;
}

function QgisVectorLayer({ active, data, hiddenLayers, layerColors, sorotSumber }: QgisVectorLayerProps) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);

  useEffect(() => {
    if (!active || !data || !map) {
      if (layerRef.current) {
        try {
          map.removeLayer(layerRef.current);
        } catch {}
        layerRef.current = null;
      }
      return;
    }

    if (layerRef.current) {
      try {
        map.removeLayer(layerRef.current);
      } catch {}
      layerRef.current = null;
    }

    let updatePipeStyles: (() => void) | null = null;
    try {
      const pipeLayers: Array<{ layer: L.Polyline; feature: any }> = [];
      const stylePipe = (feature: any, zoom: number) => {
        const props = feature?.properties || {};
        const layerKey = getFeatureLayerKey(feature);
        const customColor = layerColors?.[layerKey];
        const rawKat = getProp(props, ['kategori', 'category', 'fungsi', 'jenis', 'kelas', 'type']) || '';
        const kategori = String(rawKat).toLowerCase();
        const rawDiam = getProp(props, ['diameter_mm', 'diameter', 'diam', 'dia', 'dn', 'ukuran', 'd_mm', 'size', 'dim']) || 100;
        const diam = Number(String(rawDiam).replace(/[^\d.-]/g, '')) || 100;
        let color = customColor || '#2563EB';
        let baseWeight = 2;
        if (kategori.includes('transmisi') || diam >= 200) {
          if (!customColor) color = '#E11D48';
          baseWeight = 3;
        } else if (kategori.includes('retikulasi') || diam <= 90) {
          if (!customColor) color = '#0284C7';
          baseWeight = 1.3;
        }
        const sumber = getProp(props, ['sumber_air', 'sumber']);
        const disorot = sorotSumber !== null && sorotSumber !== undefined && sumberCocok(sorotSumber, sumber);
        return {
          color,
          weight: (disorot ? baseWeight + 1.5 : baseWeight) * skalaLebarPipa(zoom),
          opacity: sorotSumber == null ? 0.92 : disorot ? 1 : 0.12,
          lineCap: 'round' as const,
          lineJoin: 'round' as const,
        };
      };
      const geoLayer = L.geoJSON(data, {
        filter: (feature: any) => {
          // Abaikan Polygon (kotak area DMA / batas zona) agar peta bersih fokus ke jalur pipa & valve
          const geomType = feature?.geometry?.type;
          if (geomType === 'Polygon' || geomType === 'MultiPolygon') {
            return false;
          }
          // Filter layer yang disembunyikan (hide) oleh pengguna di Legenda
          if (hiddenLayers && hiddenLayers.size > 0) {
            const key = getFeatureLayerKey(feature);
            if (hiddenLayers.has(key)) {
              return false;
            }
          }
          return true;
        },
        style: (feature: any) => {
          const props = feature?.properties || {};
          const geomType = feature?.geometry?.type;
          const layerKey = getFeatureLayerKey(feature);
          const customColor = layerColors?.[layerKey];

          if (geomType === 'LineString' || geomType === 'MultiLineString') {
            return stylePipe(feature, map.getZoom());
          }

          if (geomType === 'Polygon' || geomType === 'MultiPolygon') {
            return {
              color: customColor || '#0284C7',
              weight: 1.5,
              dashArray: '5, 5',
              fillColor: customColor || '#0284C7',
              fillOpacity: 0.08,
            };
          }

          return { color: customColor || '#2563EB', weight: 2 };
        },

        pointToLayer: (feature: any, latlng: L.LatLng) => {
          const props = feature?.properties || {};
          const layerKey = getFeatureLayerKey(feature);
          const customColor = layerColors?.[layerKey];
          const diam = parseAccessoryDiameter(props);
          const meta = getAccessoryMeta(props);
          const markerColor = customColor || meta.color;
          const { outerPx, innerPx } = getMarkerSize(diam);

          const hasCenterDot = outerPx >= 13;
          const centerDotHtml = hasCenterDot
            ? `<div style="width: ${innerPx}px; height: ${innerPx}px; border-radius: 50%; background-color: #FFFFFF; opacity: 0.95;"></div>`
            : '';

          const iconHtml = `
            <div style="
              background-color: ${markerColor};
              width: ${outerPx}px;
              height: ${outerPx}px;
              border-radius: 50%;
              border: 1.5px solid #FFFFFF;
              box-shadow: 0 1px 4px rgba(0,0,0,0.38), 0 0 0 1px rgba(0,0,0,0.12);
              display: flex;
              align-items: center;
              justify-content: center;
              cursor: pointer;
              transition: transform 0.15s ease;
            ">
              ${centerDotHtml}
            </div>
          `;

          const half = Math.round(outerPx / 2);
          const customIcon = L.divIcon({
            html: iconHtml,
            className: 'qgis-accessory-marker',
            iconSize: [outerPx, outerPx],
            iconAnchor: [half, half],
            popupAnchor: [0, -half - 2],
          });

          return L.marker(latlng, { icon: customIcon });
        },

        onEachFeature: (feature: any, layer: L.Layer) => {
          if (
            (feature?.geometry?.type === 'LineString' || feature?.geometry?.type === 'MultiLineString') &&
            'setStyle' in layer
          ) {
            pipeLayers.push({ layer: layer as L.Polyline, feature });
          }
          // Hilangkan outline hitam browser saat diklik
          layer.on('click', (e: any) => {
            try {
              if (e?.originalEvent?.target?.blur) e.originalEvent.target.blur();
              const container = (layer as any)?._map?.getContainer();
              if (container && document.activeElement === e?.originalEvent?.target) {
                container.focus();
              }
            } catch {}
          });

          const props = feature?.properties || {};
          const geomType = feature?.geometry?.type;
          const isPoint = geomType === 'Point';

          const rawTitle = getProp(props, ['nama_jalur', 'nama', 'name', 'jalur', 'jalan', 'lokasi', 'keterangan', 'nama_aksesoris', 'nama_zona', 'kode_pipa', 'id']);
          const title = escapeHtml(String(rawTitle || 'Fitur Jaringan PDAM'));
          const subtitle = escapeHtml(String(getProp(props, ['kategori', 'category', 'jenis', 'tipe']) || geomType));

          // Hover Tooltip: Menyesuaikan apakah garis pipa atau titik aksesoris
          if (isPoint) {
            const meta = getAccessoryMeta(props);
            const diam = parseAccessoryDiameter(props);
            const diamStr = diam ? ` • Ø ${diam} mm` : '';
            layer.bindTooltip(
              `<strong>${escapeHtml(meta.label)}${diamStr}</strong><br/><span style="font-size:10px; color:#64748b;">${escapeHtml(title)}</span>`,
              { sticky: true }
            );
          } else {
            layer.bindTooltip(
              `<strong>${title}</strong><br/><span style="font-size:10px; color:#64748b;">${subtitle}</span>`,
              { sticky: true }
            );
          }

          // Dynamic Table Popup: Menampilkan SEMUA kolom atribut apapun namanya
          let tableRows = '';
          for (const [k, v] of Object.entries(props)) {
            // Hindari render duplikat field yang sudah ada di judul
            if (['geom', 'geometry', 'st_asgeojson'].includes(k.toLowerCase())) continue;
            const label = escapeHtml(k.replace(/_/g, ' ').toUpperCase());
            const val = escapeHtml(String(v ?? '-'));
            tableRows += `
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 3px 6px; font-size: 10px; color: #64748b; font-family: monospace;">${label}</td>
                <td style="padding: 3px 6px; font-size: 11px; font-weight: 600; color: #0f172a; text-align: right;">${val}</td>
              </tr>
            `;
          }

          const layerKey = getFeatureLayerKey(feature);
          const customColor = layerColors?.[layerKey];
          const pointMeta = isPoint ? getAccessoryMeta(props) : null;
          const pointDiam = isPoint ? parseAccessoryDiameter(props) : null;
          const headerBadgeColor = isPoint ? (customColor || pointMeta?.color || '#D97706') : (customColor || '#2563EB');
          const headerTitle = isPoint ? `${pointMeta?.label || 'Aksesoris'} ${pointDiam ? `Ø${pointDiam}mm` : ''}` : title;

          const popupContent = `
            <div style="font-family: system-ui, sans-serif; min-width: 210px; padding: 2px;">
              <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px;">
                <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: ${headerBadgeColor}; margin-top: 2px;"></span>
                <span style="font-weight: 700; font-size: 13px; color: #0f172a; line-height: 1.2;">${escapeHtml(headerTitle)}</span>
              </div>
              <div style="font-size: 10px; color: #0284c7; font-weight: 600; margin-bottom: 8px; text-transform: uppercase;">
                ${subtitle} • QGIS Realtime
              </div>
              <table style="width: 100%; border-collapse: collapse; margin-bottom: 6px;">
                ${tableRows}
              </table>
              <div style="font-size: 9px; color: #94a3b8; text-align: right; font-style: italic;">
                Sumber: Database GIS Kantor
              </div>
            </div>
          `;

          layer.bindPopup(popupContent, { maxWidth: 320 });
        },
      });

      geoLayer.addTo(map);
      layerRef.current = geoLayer;
      updatePipeStyles = () => {
        const zoom = map.getZoom();
        for (const item of pipeLayers) {
          item.layer.setStyle(stylePipe(item.feature, zoom));
        }
      };
      map.on('zoomend', updatePipeStyles);
    } catch (err) {
      console.warn('Gagal memuat layer QGIS di Leaflet:', err);
    }

    return () => {
      if (updatePipeStyles) map.off('zoomend', updatePipeStyles);
      if (layerRef.current) {
        try {
          map.removeLayer(layerRef.current);
        } catch {}
        layerRef.current = null;
      }
    };
  }, [active, data, map, hiddenLayers, layerColors, sorotSumber]);

  return null;
}

// Leaflet Marker Cluster Component (Sanitized HTML & Memoized Handler to fix S2 & B4)
interface CustomerClusterProps {
  customers: Pelanggan[];
  totalCount?: number;
  wilayahMap: Map<string, WilayahAcuan>;
  userRole?: UserRole;
  onSelectCustomer: (c: Pelanggan) => void;
  useCluster?: boolean;
  onMetricsUpdate?: (metrics: MapPerformanceMetrics) => void;
}

function CustomerClusterLayer({
  customers,
  totalCount = 0,
  wilayahMap,
  userRole,
  onSelectCustomer,
  useCluster = false,
  onMetricsUpdate,
}: CustomerClusterProps) {
  const map = useMap();
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const clusterGroupRef = useRef<any>(null);

  // Stable callback ref
  const onSelectRef = useRef(onSelectCustomer);
  useEffect(() => {
    onSelectRef.current = onSelectCustomer;
  }, [onSelectCustomer]);

  // Track map zoom for dynamic radius scaling (matches HTML interpolation)
  const [currentZoom, setCurrentZoom] = useState(() => map.getZoom());

  useEffect(() => {
    const handleZoom = () => {
      const z = map.getZoom();
      setCurrentZoom(z);
      // Fast in-place radius update on zoom without rebuilding layers
      const newRadius = Math.min(Math.max(1.8, (z - 9) * 0.35 + 1.5), 4.2);
      if (layerGroupRef.current) {
        layerGroupRef.current.eachLayer((l: any) => {
          if (typeof l.setRadius === 'function') {
            l.setRadius(newRadius);
          }
        });
      }
    };
    map.on('zoomend', handleZoom);
    return () => {
      map.off('zoomend', handleZoom);
    };
  }, [map]);

  // Calculate dynamic radius: zoom 10 -> ~1.85px, zoom 13 -> ~2.9px, zoom 16+ -> ~4.2px
  const dotRadius = useMemo(() => {
    return Math.min(Math.max(1.8, (currentZoom - 9) * 0.35 + 1.5), 4.2);
  }, [currentZoom]);

  // Single HTML5 Canvas renderer for 60FPS fluid GPU rendering
  const canvasRenderer = useMemo(() => {
    return L.canvas({ padding: 0.5 });
  }, []);

  // Pelanggan per koordinat, untuk menampilkan semua pelanggan yang bertumpuk di titik yang diklik.
  const titikLookup = useMemo(() => {
    const t = new Map<string, Pelanggan[]>();
    for (const c of customers) {
      const k = kunciTitik(c);
      if (!k) continue;
      const isi = t.get(k);
      if (isi) isi.push(c);
      else t.set(k, [c]);
    }
    return t;
  }, [customers]);

  // Popup HTML generator function - evaluated lazily on click to save memory
  const buildPopupHtml = useCallback(
    (c: Pelanggan, color: string) => {
      const safeCode = escapeHtml(c.kode_pelanggan);
      const safeGol = escapeHtml(c.golongan);
      const safeName = escapeHtml(displayName(c.nama_pelanggan, userRole));
      const safeAlamat = escapeHtml(displayAddress(c.alamat, userRole));
      const safeWilayah = escapeHtml(c.nama_wilayah);
      const safeStatus = escapeHtml(c.status_sambungan);
      const safeAnomaly = c.spatial_anomaly ? escapeHtml(c.spatial_anomaly) : '';
      const safeColocation = c.colocation_anomaly ? escapeHtml(c.colocation_anomaly) : '';

      return `
        <div style="width: 250px; font-family: 'Inter', sans-serif; padding: 10px; line-height: 1.4;">
          <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(148, 163, 184, 0.2); padding-bottom: 6px; margin-bottom: 6px;">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: ${color};"></span>
              <span style="font-family: 'JetBrains Mono', monospace; font-weight: 700; font-size: 13px; color: #1e293b;">${safeCode}</span>
            </div>
            <span style="font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 4px; background: rgba(59, 110, 168, 0.12); color: #3B6EA8;">${safeGol}</span>
          </div>

          <div style="font-size: 13px; font-weight: 600; color: #0f172a; margin-bottom: 2px;">${safeName}</div>
          <div style="font-size: 11px; color: #64748b; margin-bottom: 6px; line-height: 1.3;">${safeAlamat}</div>

          ${
            c.spatial_anomaly
              ? `
            <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 6px; padding: 6px 8px; margin-bottom: 6px; font-size: 10px; color: #b91c1c;">
              <strong>⚠️ Anomali Batas:</strong> ${safeAnomaly}
            </div>
          `
              : ''
          }
          ${
            c.colocation_anomaly
              ? `
            <div style="background: rgba(168, 85, 247, 0.12); border: 1px solid rgba(168, 85, 247, 0.35); border-radius: 6px; padding: 6px 8px; margin-bottom: 6px; font-size: 10px; color: #7e22ce;">
              <strong>📍 Titik Dobel Beda Wilayah:</strong> ${safeColocation}
            </div>
          `
              : ''
          }

          <div style="display: flex; align-items: center; justify-content: space-between; font-size: 10px; color: #64748b; margin-bottom: 8px;">
            <span>Status: <strong>${safeStatus}</strong></span>
            <span>Wilayah: <strong>${safeWilayah}</strong></span>
          </div>

          ${daftarSetitikHtml(c, titikLookup.get(kunciTitik(c) ?? '') ?? [], userRole, wilayahMap)}

          <button data-detail="${safeCode}" style="width: 100%; border: none; padding: 7px 10px; font-size: 11px; font-weight: 600; border-radius: 6px; background: #3B6EA8; color: white; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;">
            Lihat Detail & Titik GIS
          </button>
        </div>
      `;
    },
    [userRole, titikLookup, wilayahMap]
  );

  // Klik di dalam popup: tombol detail, atau pelanggan lain yang bertumpuk di titik yang sama.
  const pasangKlikPopup = useCallback(
    (layer: any) => {
      const popup = layer?.getPopup?.();
      const el: HTMLElement | undefined = popup?.getElement?.();
      if (!el || el.dataset.klikTerpasang) return;
      el.dataset.klikTerpasang = '1';
      const cari = (kode: string | undefined) => customers.find((p) => p.kode_pelanggan === kode);
      el.addEventListener('click', (ev) => {
        const target = ev.target as HTMLElement | null;
        const baris = target?.closest<HTMLElement>('[data-kode]');
        if (baris) {
          const lain = cari(baris.dataset.kode);
          if (!lain) return;
          ev.stopPropagation();
          onSelectRef.current(lain);
          popup.setContent(buildPopupHtml(lain, safeColor(wilayahMap.get(lain.kode_wilayah)?.warna, '#3B6EA8')));
          return;
        }
        const tombol = target?.closest<HTMLElement>('[data-detail]');
        if (tombol) {
          const dipilih = cari(tombol.dataset.detail);
          if (dipilih) onSelectRef.current(dipilih);
          layer.closePopup();
        }
      });
    },
    [customers, buildPopupHtml, wilayahMap]
  );

  // Main render effect
  useEffect(() => {
    const tStart = performance.now();
    try {
      if (layerGroupRef.current) {
        map.removeLayer(layerGroupRef.current);
        layerGroupRef.current = null;
      }
      if (clusterGroupRef.current) {
        map.removeLayer(clusterGroupRef.current);
        clusterGroupRef.current = null;
      }

      const validCustomers = customers.filter(
        (c) => typeof c.latitude === 'number' && !isNaN(c.latitude) && typeof c.longitude === 'number' && !isNaN(c.longitude)
      );

      if (!useCluster) {
        // ── MODE SEBARAN TITIK (HTML STYLE / ZERO LAG CANVAS 60FPS) ──
        const group = L.layerGroup([], { renderer: canvasRenderer } as any);

        validCustomers.forEach((c) => {
          const wilayah = wilayahMap.get(c.kode_wilayah);
          const color = safeColor(wilayah?.warna, '#3B6EA8');
          // Clean dot border with subtle halo
          const strokeColor = '#FFFFFF';
          const strokeWidth = 0.6;

          const circle = L.circleMarker([c.latitude, c.longitude], {
            renderer: canvasRenderer,
            radius: dotRadius,
            fillColor: color,
            fillOpacity: 0.95,
            color: strokeColor,
            weight: strokeWidth,
          });

          circle.bindPopup(() => buildPopupHtml(c, color), { maxWidth: 280, autoPanPaddingTopLeft: [16, 120] });

          circle.on('click', () => {
            onSelectRef.current(c);
          });

          circle.on('popupopen', () => pasangKlikPopup(circle));

          group.addLayer(circle);
        });

        layerGroupRef.current = group;
        map.addLayer(group);
      } else {
        // ── MODE KLASTER (LEAFLET MARKERCLUSTER OPTIMIZED ZERO-LAG) ──
        let cluster: any = null;
        if (typeof (L as any).markerClusterGroup === 'function') {
          cluster = (L as any).markerClusterGroup({
            chunkedLoading: true,
            chunkInterval: 150,
            chunkDelay: 25,
            maxClusterRadius: 50,
            spiderfyOnMaxZoom: true,
            spiderfyDistanceMultiplier: 2.2,
            spiderLegPolylineOptions: { weight: 1.5, color: '#334155', opacity: 0.65 },
            showCoverageOnHover: false,
            zoomToBoundsOnClick: true,
            animate: false, // critical: eliminates stutter and CPU freeze on zoom
            animateAddingMarkers: false,
            removeOutsideVisibleBounds: true,
            iconCreateFunction: (cl: any) => {
              const count = cl.getChildCount();
              let sizeClass = 'marker-cluster-small';
              if (count > 50) sizeClass = 'marker-cluster-large';
              else if (count > 20) sizeClass = 'marker-cluster-medium';

              return L.divIcon({
                html: `<div><span>${count}</span></div>`,
                className: `marker-cluster ${sizeClass}`,
                iconSize: L.point(34, 34),
              });
            },
          });
        } else {
          cluster = L.layerGroup();
        }

        // Cache DivIcons by color with slightly larger dot matching sebaran titik
        const iconCache = new Map<string, L.DivIcon>();
        const getCustomIcon = (color: string) => {
          let icon = iconCache.get(color);
          if (!icon) {
            icon = L.divIcon({
              className: 'gis-point-marker',
              html: `
                <div style="position: relative; width: 16px; height: 16px; display: flex; align-items: center; justify-content: center;">
                  <div style="width: 8.5px; height: 8.5px; border-radius: 50%; background-color: ${color}; border: 1.2px solid #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.45);"></div>
                </div>
              `,
              iconSize: [16, 16],
              iconAnchor: [8, 8],
              popupAnchor: [0, -9],
            });
            iconCache.set(color, icon);
          }
          return icon;
        };

        const markers: L.Marker[] = [];
        validCustomers.forEach((c) => {
          const wilayah = wilayahMap.get(c.kode_wilayah);
          const color = safeColor(wilayah?.warna, '#3B6EA8');
          const customIcon = getCustomIcon(color);

          const marker = L.marker([c.latitude, c.longitude], { icon: customIcon });
          (marker as any).customerData = c;
          (marker as any).customerColor = color;
          markers.push(marker);
        });

        // Delegate click & popup on cluster group level for maximum performance and zero lag
        cluster.on('click', (e: any) => {
          const marker = e.layer;
          if (marker && marker.customerData) {
            onSelectRef.current(marker.customerData);
            if (!marker.getPopup()) {
              marker.bindPopup(buildPopupHtml(marker.customerData, marker.customerColor), { maxWidth: 280, autoPanPaddingTopLeft: [16, 120] }).openPopup();
            }
          }
        });

        cluster.on('popupopen', (e: any) => {
          const marker = e.layer;
          if (marker && marker.customerData) pasangKlikPopup(marker);
        });

        if (typeof cluster.addLayers === 'function') {
          cluster.addLayers(markers);
        } else {
          markers.forEach((m) => cluster.addLayer(m));
        }

        clusterGroupRef.current = cluster;
        map.addLayer(cluster);
      }

      const elapsedMs = Math.round((performance.now() - tStart) * 10) / 10;
      if (onMetricsUpdate) {
        const fullKb = Math.round((( (totalCount || customers.length) * 540 ) / 1024) * 10) / 10;
        onMetricsUpdate({
          engine: 'Leaflet (Canvas/DOM)',
          renderTimeMs: elapsedMs,
          filterTimeMs: elapsedMs,
          fps: 55,
          activePoints: customers.length,
          totalPoints: totalCount || customers.length,
          webglPayloadKb: fullKb,
          fullPayloadKb: fullKb,
          memorySavedPct: 0,
        });
      }
    } catch (err) {
      console.warn('CustomerClusterLayer build warning:', err);
    }

    return () => {
      if (layerGroupRef.current) {
        try {
          map.removeLayer(layerGroupRef.current);
        } catch {}
        layerGroupRef.current = null;
      }
      if (clusterGroupRef.current) {
        try {
          map.removeLayer(clusterGroupRef.current);
        } catch {}
        clusterGroupRef.current = null;
      }
    };
  }, [customers, wilayahMap, useCluster, canvasRenderer, buildPopupHtml, pasangKlikPopup, map]);

  return null;
}

const UKURAN_VALVE: { label: string; r: number }[] = [
  { label: 'sampai 50 mm (2")', r: 4 },
  { label: '51–80 mm (3")', r: 5 },
  { label: '81–115 mm (4")', r: 6 },
  { label: '116–165 mm (6")', r: 7 },
  { label: '166–225 mm (8")', r: 8 },
  { label: 'di atas 225 mm (10" ke atas)', r: 9 },
];

/** Satu baris legenda jaringan: klik kotak warna untuk ganti warna, klik barisnya untuk tampil/sembunyi. */
function BarisLegendaJaringan(p: {
  simbol: React.ReactNode;
  label: string;
  ket?: string;
  nilai: React.ReactNode;
  warna: string;
  tersembunyi: boolean;
  onToggle: () => void;
  onWarna: (warna: string) => void;
}) {
  return (
    <li className={cn('flex items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-muted/60', p.tersembunyi && 'opacity-45')}>
      <label className="relative flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center" title={'Ganti warna ' + p.label}>
        {p.simbol}
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(p.warna) ? p.warna : '#888888'}
          onChange={(e) => p.onWarna(e.target.value)}
          aria-label={'Ganti warna ' + p.label}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <button
        type="button"
        onClick={p.onToggle}
        aria-pressed={!p.tersembunyi}
        title={(p.tersembunyi ? 'Tampilkan ' : 'Sembunyikan ') + p.label}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground">{p.label}</span>
          {p.ket && <span className="block text-[10px] text-muted-foreground">{p.ket}</span>}
        </span>
        <span className="shrink-0 text-right tabular-nums text-muted-foreground">{p.nilai}</span>
        {p.tersembunyi ? <EyeOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5 shrink-0 text-primary" />}
      </button>
    </li>
  );
}

// Hitung ketika fitur pertama kali dibuka. Referensi baru pada data membuat cache baru.
function sekali<T>(hitung: () => T): () => T {
  let siap = false;
  let nilai: T;
  return () => {
    if (!siap) {
      nilai = hitung();
      siap = true;
    }
    return nilai;
  };
}

export default function GisMap() {
  const cari = useSearch();
  const params = new URLSearchParams(cari);
  if (params.get('warna') !== 'distribusi' || !params.has('bak')) return <PetaSebaran />;
  const key = pilihanBasemap();
  const dasar = BASEMAPS[key];
  return (
    <PetaDiagnosis key={cari} bakId={Number(params.get('bak'))}
      valveId={params.has('valve') ? Number(params.get('valve')) : null} simulasi={params.get('simulasi') === '1'}>
      {key === 'futuristik_light' || key === 'vektor' || key === 'positron' || key === 'dark'
        ? <MapLibreLayer active style={key === 'futuristik_light' || key === 'vektor' ? key : 'https://tiles.openfreemap.org/styles/' + key} />
        : <TileLayer url={dasar.url} attribution={dasar.attribution} maxNativeZoom={dasar.maxNativeZoom}
            maxZoom={MAX_ZOOM} subdomains={'subdomains' in dasar ? dasar.subdomains : 'abc'} />}
    </PetaDiagnosis>
  );
}

function pilihanBasemap(): keyof typeof BASEMAPS {
  try {
    const saved = localStorage.getItem('pdam_basemap_pref');
    if (saved === 'futuristik') return 'google_hybrid';
    if (saved && Object.hasOwn(BASEMAPS, saved)) return saved as keyof typeof BASEMAPS;
  } catch {}
  return 'light';
}

function PetaSebaran() {
  const { user, can, bolehIsiBak } = useAuth();
  const { pelanggan: pelangganList, wilayah: wilayahList } = usePdamData();
  const { filters, update, reset } = useFilters();

  // Dynamic Golongan list from data + constants
  const availableGolongan = useMemo(() => {
    const set = new Set<string>();
    pelangganList.forEach((p) => {
      if (p.golongan) set.add(p.golongan);
    });
    GOLONGAN_LIST.forEach((g) => set.add(g));
    return Array.from(set).filter(Boolean);
  }, [pelangganList]);

  const golonganLabelMap = useMemo(() => {
    const map: Record<string, string> = {};
    pelangganList.forEach((p) => {
      if (p.golongan && p.uraian_golongan && !map[p.golongan]) {
        map[p.golongan] = p.uraian_golongan;
      }
    });
    return map;
  }, [pelangganList]);

  // Basemap state (default Modern Futuristik Terang GL)
  const [basemapKey, setBasemapKey] = useState(pilihanBasemap);
  const [layerSettings, setLayerSettings] = useState<LayerSettings>(() => readLayerSettings());

  // Customer marker mode: false = Sebaran Titik (GPU WebGL / Canvas 60FPS), true = Mode Klaster
  const [useCluster, setUseCluster] = useState<boolean>(false);

  // Primary Map Engine Flag: 'maplibre' (Default WebGL GPU Primary Engine) | 'leaflet' (Fallback Engine)
  const [mapEngine, setMapEngine] = useState<'maplibre' | 'leaflet'>(() => {
    try {
      const saved = localStorage.getItem('pdam_map_engine');
      if (saved === 'leaflet' || saved === 'maplibre') return saved;
    } catch {}
    return 'maplibre';
  });

  // Pewarnaan titik pelanggan: 'wilayah' (warna dekade) | 'status' (ekspresi match berdasarkan status_sambungan)
  const [colorBy, setColorBy] = useState<'wilayah' | 'status' | 'distribusi' | 'spam'>(() =>
    new URLSearchParams(window.location.search).get('warna') === 'distribusi' ? 'distribusi' : 'wilayah',
  );

  // Status distribusi dari input bak dan valve terakhir (aturan per zona).
  const { data: distribusi, muat: muatDistribusi } = useDistribusi(1, !user?.tamu, true);
  // Valve jaringan yang diklik, dan putaran pengandaiannya selama belum disimpan.
  const [valveDipilih, setValveDipilih] = useState<ValvePetaDipilih | null>(null);
  const [andaiValve, setAndaiValve] = useState<Map<number, number> | null>(null);
  const distribusiPeta = useMemo(() => {
    if (!distribusi || distribusi.bak.length === 0) return null;
    const dampak = dampakSemuaBak(distribusi, pelangganList, andaiValve ?? undefined);
    const warna = new Map<string, string>();
    for (const [kode, t] of dampak.status) warna.set(kode, TINGKAT_WARNA[t]);
    const jumlah = { ...dampak.jumlah, luar: pelangganList.filter(p => !warna.has(p.kode_pelanggan)).length };
    const sumber = distribusi.bak
      .map((bak) => {
        const baca = distribusi.pembacaanTerakhir.find((p) => p.bakId === bak.id) ?? null;
        const st = baca ? statusBak(bak, baca.tinggi) : null;
        return {
            lat: bak.lat,
            lng: bak.lng,
            reservoir: bak.reservoirPeta,
            nama: bak.nama,
            warna: st ? TINGKAT_WARNA[st.tingkat] : WARNA_LUAR_ZONA,
            html:
              '<div class="gis-sumber-card"><div class="gis-sumber-title">' + escapeHtml(bak.nama) +
              (bak.isDemo ? ' <span class="gis-sumber-demo">DEMO</span>' : '') + '</div>' +
              (baca && st
                ? '<div class="gis-sumber-value">' + angka((baca.tinggi / bak.tinggi) * 100, 1) + '%</div>' +
                  '<div class="gis-sumber-status"><i style="background:' + TINGKAT_WARNA[st.tingkat] + '"></i>' + st.label + '</div>' +
                  '<dl><dt>Tinggi air</dt><dd>' + meterKeCmTeks(baca.tinggi) + ' cm dari ' + meterKeCmTeks(bak.tinggi) + ' cm</dd>' +
                  '<dt>Dibaca</dt><dd>' + escapeHtml(waktuTeks(baca.waktu)) + '</dd></dl>'
                : '<div class="gis-sumber-empty">Belum ada pembacaan.</div>') +
              (bak.isDemo ? '<p>Lokasi dan angka masih contoh.</p>' : '') +
              '<a href="/distribusi/monitoring">Buka monitoring bak</a></div>',
        };
      });
    const titikSumber = distribusi.sumber
      .filter((s) => s.lat !== null && s.lng !== null)
      .map((s) => {
        const input = distribusi.sumberTerakhir.find((i) => i.sumberId === s.id) ?? null;
        const ss = input ? statusSumber(s, input.debit) : null;
        return {
          lat: s.lat as number,
          lng: s.lng as number,
          nama: s.nama,
          warna: ss ? TINGKAT_WARNA[ss.tingkat] : WARNA_LUAR_ZONA,
          html:
            '<div class="gis-sumber-card"><div class="gis-sumber-title">' + escapeHtml(s.nama) +
            (s.isDemo ? ' <span class="gis-sumber-demo">DEMO</span>' : '') + '</div>' +
            (input && ss
              ? '<div class="gis-sumber-value">' + angka(input.debit, 1) + ' L/detik</div>' +
                '<div class="gis-sumber-status"><i style="background:' + TINGKAT_WARNA[ss.tingkat] + '"></i>' + ss.label + '</div>' +
                '<dl><dt>Kapasitas</dt><dd>' + angka(s.kapasitas, 1) + ' L/detik</dd>' +
                '<dt>Dicatat</dt><dd>' + escapeHtml(waktuTeks(input.waktu)) + '</dd></dl>'
              : '<div class="gis-sumber-empty">Belum ada catatan debit.</div>') +
            (s.isDemo ? '<p>Lokasi dan angka masih contoh.</p>' : '') +
            '<a href="/distribusi/sumber">Buka sumber air</a></div>',
        };
      });
    return { warna, jumlah, sumber, titikSumber };
  }, [distribusi, pelangganList, andaiValve]);
  const jumlahPerWilayah = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of pelangganList) m.set(c.kode_wilayah, (m.get(c.kode_wilayah) || 0) + 1);
    return m;
  }, [pelangganList]);
  const namaWilayah = useMemo(() => new Map<string, string>(wilayahList.map((w: WilayahAcuan) => [w.kode, w.nama])), [wilayahList]);
  const valveMaster = valveDipilih && distribusi ? valveDariKodePeta(distribusi.valves, valveDipilih.kode) : null;

  // Visibilitas layer Batas Wilayah Kecamatan & Centroid Dekade (default nonaktif agar peta bersih)
  const [showBoundaries, setShowBoundaries] = useState<boolean>(() => layerSettings.visibility.batas);

  // 3D Camera Tilt (Kamera Miring 3D)
  const [isTilted, setIsTilted] = useState<boolean>(false);

  // Local Kecamatan selector (default 'all' to show all uploaded data across all regions)
  const [selectedKecamatan, setSelectedKecamatan] = useState<string>('all');

  // Search & Navigation
  const [searchQuery, setSearchQuery] = useState<string>(filters.q || '');
  const [targetPoint, setTargetPoint] = useState<[number, number] | null>(null);
  const [targetZoom, setTargetZoom] = useState<number>(12);
  const [selectedCustomer, setSelectedCustomer] = useState<Pelanggan | null>(null);
  const [copiedCoords, setCopiedCoords] = useState<boolean>(false);

  // Street View Privacy control (S8: do not load Google iframe automatically)
  const [loadStreetView, setLoadStreetView] = useState<boolean>(false);

  // Pulse animation state
  const [pulsePosition, setPulsePosition] = useState<[number, number] | null>(null);
  const [pulseActive, setPulseActive] = useState<boolean>(false);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Drawers & Panes (sembunyikan legenda secara default di layar HP agar peta leluasa)
  const [showLegend, setShowLegend] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [legendTab, setLegendTab] = useState<'pipa' | 'valve' | 'wilayah'>('pipa');
  const tabLegenda = user?.tamu ? 'wilayah' : legendTab;
  const [warnaPipa, setWarnaPipa] = useState<ModeWarnaPipa>('bawaan');
  const [sorotSumber, setSorotSumber] = useState<string | null>(null);
  const handleSorotSumber = useCallback((nama: string) => {
    setSorotSumber((lama) => (lama === nama ? null : nama));
  }, []);
  const [hiddenLayers, setHiddenLayers] = useState<Set<string>>(() => hiddenKeysFromSettings(layerSettings));
  // Tampil/sembunyi dan warna per baris legenda jaringan (warna tersimpan di browser).
  const [barisSembunyi, setBarisSembunyi] = useState<Set<string>>(new Set());
  const toggleBaris = (kunci: string) =>
    setBarisSembunyi((lama) => {
      const baru = new Set(lama);
      if (!baru.delete(kunci)) baru.add(kunci);
      return baru;
    });
  const [warnaBaris, setWarnaBaris] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('pdam_warna_legenda_jaringan');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const simpanWarnaBaris = (baru: Record<string, string>) => {
    setWarnaBaris(baru);
    try {
      localStorage.setItem('pdam_warna_legenda_jaringan', JSON.stringify(baru));
    } catch {}
  };
  const [tampilTitikMaster, setTampilTitikMaster] = useState<boolean>(true);

  // Kustomisasi warna per layer GeoJSON (tersimpan di browser localStorage)
  const [layerColors, setLayerColors] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('pdam_layer_colors');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  const handleUpdateLayerColor = (layerId: string, newColor: string) => {
    setLayerColors((prev) => {
      const next = { ...prev, [layerId]: newColor };
      try {
        localStorage.setItem('pdam_layer_colors', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleResetLayerColor = (layerId: string) => {
    setLayerColors((prev) => {
      const next = { ...prev };
      delete next[layerId];
      try {
        localStorage.setItem('pdam_layer_colors', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Toggle hide/show per layer GeoJSON
  const toggleLayerVisibility = (layerId: string) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layerId)) {
        next.delete(layerId);
      } else {
        next.add(layerId);
      }
      return next;
    });
  };

  const showAllLayers = () => {
    setHiddenLayers((previous) => new Set(
      LAYER_MANAGER_HIDDEN_KEYS.filter((key) => previous.has(key)),
    ));
  };

  // Sembunyikan atau tampilkan semua lapisan garis (pipa) atau titik (valve, reservoir) sekaligus.
  const toggleJenisLayer = (jenis: 'line' | 'point') => {
    const ids = uploadedLayers.filter((l) => l.geomType === jenis).map((l) => l.id);
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      const semuaTersembunyi = ids.length > 0 && ids.every((id) => next.has(id));
      for (const id of ids) {
        if (semuaTersembunyi) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };
  const jenisTersembunyi = (jenis: 'line' | 'point') => {
    const ids = uploadedLayers.filter((l) => l.geomType === jenis).map((l) => l.id);
    return ids.length > 0 && ids.every((id) => hiddenLayers.has(id));
  };

  const hideAllLayers = () => {
    if (uploadedLayers.length > 0) {
      setHiddenLayers((previous) => {
        const next = new Set(uploadedLayers.map((layer) => layer.id));
        for (const key of LAYER_MANAGER_HIDDEN_KEYS) {
          if (previous.has(key)) next.add(key);
        }
        return next;
      });
    }
  };

  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState<boolean>(false);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  // Quick anomaly filter toggle
  const [onlyAnomaly, setOnlyAnomaly] = useState<boolean>(false);
  const [showCustomerPoints, setShowCustomerPoints] = useState<boolean>(() => layerSettings.visibility.pelanggan);

  // ── QGIS Live Sync State ──
  // Jaringan pipa awalnya mati; menyala sendiri hanya bila peta dibuka dari modul distribusi.
  const [qgisLayerActive, setQgisLayerActive] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('warna') === 'distribusi' || layerSettings.qgisActive,
  );
  const [qgisAutoSync, setQgisAutoSync] = useState<boolean>(true);
  const [qgisData, setQgisData] = useState<any>(null);
  const [digitasiMap, setDigitasiMap] = useState<any>(null);
  const [digitasiFeature, setDigitasiFeature] = useState<any>(null);
  const [areaPelanggan, setAreaPelanggan] = useState<{ id: number; nama: string; jenis?: string } | null>(null);
  const [digitasiPanelOpen, setDigitasiPanelOpen] = useState(false);
  const handleGisFeatureClick = useCallback((feature: any) => {
    const properties = feature?.properties ?? {};
    if (properties._aksi === 'pelanggan' && properties._tabel === 'gis_area') {
      setAreaPelanggan({
        id: Number(properties.id),
        nama: String(properties.nama || properties.kode || `Area ${properties.id}`),
        jenis: properties.jenis ? String(properties.jenis) : undefined,
      });
      return;
    }
    setDigitasiFeature(feature);
  }, []);
  const getAreaCustomerCount = useCallback(async (areaId: number) => {
    const query = new URLSearchParams({ pelanggan_area: String(areaId), limit: '0' });
    const response = await fetch(`/api/gis/edit?${query}`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || 'Jumlah pelanggan gagal dimuat.');
    return Number(result.total || 0);
  }, []);
  const ubahDigitasiPanel = useCallback((opened: boolean) => {
    setDigitasiPanelOpen(opened);
    if (opened) {
      setQgisLayerActive(true);
      setActiveGisTool(null);
    }
  }, []);
  const [digitasiEditMode, setDigitasiEditMode] = useState(false);
  const [activeGisTool, setActiveGisTool] = useState<AlatGis | null>(null);
  const [printPrefill, setPrintPrefill] = useState<{ title?: string; subtitle?: string } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(LAYER_MANAGER_STORAGE_KEY, JSON.stringify({
        ...layerSettings,
        visibility: {
          ...layerSettings.visibility,
          pelanggan: showCustomerPoints,
          batas: showBoundaries,
        },
        qgisActive: qgisLayerActive,
      }));
    } catch {}
  }, [layerSettings, qgisLayerActive, showBoundaries, showCustomerPoints]);

  const changeBasemap = useCallback((key: string) => {
    if (!(key in BASEMAPS)) return;
    setBasemapKey(key as keyof typeof BASEMAPS);
    try {
      localStorage.setItem('pdam_basemap_pref', key);
    } catch {}
  }, []);

  const visibleLayerGroups = useMemo(() => ({
    pelanggan: showCustomerPoints,
    aksesoris: qgisLayerActive && !hiddenLayers.has(LAYER_HIDDEN_KEYS.aksesoris),
    pipa: qgisLayerActive && !hiddenLayers.has(LAYER_HIDDEN_KEYS.pipa),
    area: Object.fromEntries(AREA_LAYER_TYPES.map((area) => [
      area.id,
      qgisLayerActive && !hiddenLayers.has(LAYER_HIDDEN_KEYS.area[area.id]),
    ])) as Record<AreaLayerType, boolean>,
    batas: showBoundaries,
    basemap: layerSettings.visibility.basemap,
  }), [hiddenLayers, layerSettings.visibility.basemap, qgisLayerActive, showBoundaries, showCustomerPoints]);

  const handleLayerVisibilityChange = useCallback((target: LayerVisibilityTarget, visible: boolean) => {
    if (target === 'pelanggan') {
      setShowCustomerPoints(visible);
      return;
    }
    if (target === 'batas') {
      setShowBoundaries(visible);
      return;
    }
    if (target === 'basemap') {
      setLayerSettings((current) => ({
        ...current,
        visibility: { ...current.visibility, basemap: visible },
      }));
      return;
    }

    const nextVisibility = {
      ...layerSettings.visibility,
      area: { ...layerSettings.visibility.area },
    };
    const hiddenKeyChanges: Array<[string, boolean]> = [];
    if (target === 'pipa' || target === 'aksesoris') {
      nextVisibility[target] = visible;
      hiddenKeyChanges.push([LAYER_HIDDEN_KEYS[target], visible]);
    } else if (target === 'area-all') {
      for (const area of AREA_LAYER_TYPES) {
        nextVisibility.area[area.id] = visible;
        hiddenKeyChanges.push([LAYER_HIDDEN_KEYS.area[area.id], visible]);
      }
    } else if (target.startsWith('area:')) {
      const area = target.slice('area:'.length) as AreaLayerType;
      nextVisibility.area[area] = visible;
      hiddenKeyChanges.push([LAYER_HIDDEN_KEYS.area[area], visible]);
    }

    const anyNetworkLayer = nextVisibility.pipa || nextVisibility.aksesoris || Object.values(nextVisibility.area).some(Boolean);
    const nextActive = visible || (anyNetworkLayer && qgisLayerActive);
    setLayerSettings((current) => ({
      ...current,
      visibility: nextVisibility,
      qgisActive: nextActive,
    }));
    setHiddenLayers((current) => {
      const next = new Set(current);
      for (const [key, shouldShow] of hiddenKeyChanges) {
        if (shouldShow) next.delete(key);
        else next.add(key);
      }
      return next;
    });
    if (visible) setQgisLayerActive(true);
    else if (!anyNetworkLayer) setQgisLayerActive(false);
  }, [layerSettings.visibility, qgisLayerActive]);

  const moveLayerGroup = useCallback((from: number, to: number) => {
    setLayerSettings((current) => {
      if (to < 0 || to >= current.order.length) return current;
      if (current.order[from] === 'basemap' || current.order[to] === 'basemap') return current;
      const order = [...current.order];
      const [group] = order.splice(from, 1);
      order.splice(to, 0, group);
      return { ...current, order };
    });
  }, []);

  const changeLayerOpacity = useCallback((group: LayerGroup, opacity: number) => {
    setLayerSettings((current) => ({
      ...current,
      opacity: { ...current.opacity, [group]: opacity },
    }));
  }, []);

  const resetLayerManager = useCallback(() => {
    setLayerSettings(DEFAULT_LAYER_SETTINGS);
    setQgisLayerActive(DEFAULT_LAYER_SETTINGS.qgisActive);
    setShowCustomerPoints(DEFAULT_LAYER_SETTINGS.visibility.pelanggan);
    setShowBoundaries(DEFAULT_LAYER_SETTINGS.visibility.batas);
    setHiddenLayers((current) => {
      const next = new Set(current);
      next.delete(LAYER_HIDDEN_KEYS.pipa);
      next.delete(LAYER_HIDDEN_KEYS.aksesoris);
      for (const area of AREA_LAYER_TYPES) next.delete(LAYER_HIDDEN_KEYS.area[area.id]);
      for (const key of hiddenKeysFromSettings(DEFAULT_LAYER_SETTINGS)) next.add(key);
      return next;
    });
  }, []);
  const qgisMapData = user && !user.tamu ? qgisData : null;
  const qgisMapActive = Boolean(user && !user.tamu && qgisLayerActive);
  const qgisFeatureList = useMemo(
    () => Array.isArray(qgisMapData?.features) ? qgisMapData.features : [],
    [qgisMapData],
  );

  // Bak yang dikaitkan ke titik reservoir tampil di titik itu; sisanya digambar di koordinat Master.
  const bakDiPeta = useMemo(() => {
    type TitikBak = { lat: number; lng: number; nama: string; warna: string; html: string };
    const sumber: TitikBak[] = [];
    const reservoir = new Map<string, { warna: string; html: string }>();
    const adaDiPeta = new Set<string>();
    for (const f of Array.isArray(qgisMapData?.features) ? qgisMapData.features : []) {
      const p = f?.properties || {};
      if (f?.geometry?.type === 'Point' && getAccessoryMeta(p).category === 'reservoir') {
        adaDiPeta.add(kunciNama(p.nama_aksesoris ?? p.nama));
      }
    }
    for (const b of distribusiPeta?.sumber ?? []) {
      const kunci = kunciNama(b.reservoir);
      if (kunci && adaDiPeta.has(kunci)) reservoir.set(kunci, { warna: b.warna, html: b.html });
      else if (b.lat !== null && b.lng !== null) sumber.push({ lat: b.lat, lng: b.lng, nama: b.nama, warna: b.warna, html: b.html });
    }
    return { sumber, reservoir };
  }, [distribusiPeta, qgisMapData]);
  const [qgisLastSyncTime, setQgisLastSyncTime] = useState<string>('');
  const [qgisStats, setQgisStats] = useState<{ pipes: number; valves: number; dma: number }>({ pipes: 0, valves: 0, dma: 0 });
  const [showQgisModal, setShowQgisModal] = useState<boolean>(false);
  const [qgisLoading, setQgisLoading] = useState<boolean>(false);
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false);
  const [replacePayload, setReplacePayload] = useState<any | null>(null);
  const replacePrompted = useRef(false);

  const [qgisSource, setQgisSource] = useState<string>('PostgreSQL / PostGIS');

  // Fetch QGIS data from PostGIS API first, with seamless fallback to public/qgis/jaringan_pipa.geojson
  const fetchQgisData = useCallback(async (isManual = false) => {
    if (!user || user.tamu) return;
    try {
      if (isManual) setQgisLoading(true);
      let json: any = null;
      let activeSource = 'PostgreSQL / PostGIS Server';

      let dbEmptyNotice = '';
      let dbWasEmpty = false;

      try {
        const dbJson = await muatJaringanCloud();
        if (dbJson) {
          if (Array.isArray(dbJson.features)) {
            if (dbJson.features.length > 0) {
              json = dbJson;
              activeSource = 'PostgreSQL / PostGIS (server)';
            } else if (dbJson.error) {
              // Query gagal di server: jangan tampil sebagai peta kosong tanpa keterangan.
              dbEmptyNotice = `Data jaringan gagal dimuat: ${dbJson.error}`;
              toast.error(dbEmptyNotice, { id: 'qgis-db-error', duration: 8000 });
            } else {
              dbEmptyNotice = dbJson.notice || 'Tabel database server terhubung, namun data fitur pipa & aksesoris masih 0 baris.';
              dbWasEmpty = true;
            }
          }
        }
      } catch {}

      // Jangan mengurai salinan lokal jika jaringan sudah tersedia dari server.
      let localGeoJson: any = null;
      if (!json) {
        try {
          const saved = localStorage.getItem('pdam_user_qgis_geojson');
          if (saved) {
            localGeoJson = JSON.parse(saved);
            if (Array.isArray(localGeoJson?.features)) lengkapiDiameterQgis(localGeoJson.features);
          }
        } catch {}
      }

      // Jika database belum ada datanya, gunakan file GeoJSON yang diunggah pengguna (JANGAN timpa dengan dummy!)
      if (!json && localGeoJson && Array.isArray(localGeoJson.features) && localGeoJson.features.length > 0) {
        json = localGeoJson;
        activeSource = 'File QGIS Unggahan Anda (Tersimpan Lokal)';
        if (dbWasEmpty && can('master') && !replacePrompted.current) {
          replacePrompted.current = true;
          setReplacePayload(localGeoJson);
          setShowReplaceConfirm(true);
        }
      }

      // Fallback ke folder public hanya jika tidak ada data sama sekali
      if (!json && !localGeoJson) {
        try {
          const fileRes = await fetch(`/qgis/jaringan_pipa.geojson?t=${Date.now()}`);
          if (fileRes.ok) {
            const fileJson = await fileRes.json();
            if (fileJson && Array.isArray(fileJson.features) && fileJson.features.length > 0) {
              lengkapiDiameterQgis(fileJson.features);
              json = fileJson;
              activeSource = 'Folder Cadangan (public/qgis)';
            }
          }
        } catch {}
      }

      if (!json) {
        if (dbEmptyNotice) {
          setQgisSource('PostgreSQL / PostGIS (server)');
          setQgisStats({ pipes: 0, valves: 0, dma: 0 });
          if (isManual) {
            toast.info(dbEmptyNotice, { duration: 6000 });
          }
          return;
        }
        throw new Error('Data QGIS belum tersedia');
      }

      setQgisData(json);
      setQgisSource(activeSource);
      const now = new Date();
      setQgisLastSyncTime(now.toLocaleTimeString('id-ID'));

      let pipes = 0;
      let valves = 0;
      let dma = 0;
      if (Array.isArray(json.features)) {
        json.features.forEach((f: any) => {
          const type = f.geometry?.type;
          if (type === 'LineString' || type === 'MultiLineString') pipes++;
          else if (type === 'Point') valves++;
          else if (type === 'Polygon' || type === 'MultiPolygon') dma++;
        });
      }
      setQgisStats({ pipes, valves, dma });

      if (isManual) {
        toast.success(`Data QGIS berhasil disinkronkan (${pipes} jalur pipa, ${valves} aksesoris)`);
      }
    } catch (err: any) {
      if (isManual) {
        toast.error('Gagal membaca data QGIS dari public/qgis/jaringan_pipa.geojson');
      }
    } finally {
      if (isManual) setQgisLoading(false);
    }
  }, [can, user]);

  const pilihAlatGis = useCallback((tool: AlatGis) => {
    setPrintPrefill(null);
    if (tool === 'impact') setQgisLayerActive(true);
    if (activeGisTool === tool) {
      setActiveGisTool(null);
      return;
    }
    setDigitasiPanelOpen(false);
    setActiveGisTool(tool);
  }, [activeGisTool]);
  const tutupAlatGis = useCallback(() => {
    setActiveGisTool(null);
    setPrintPrefill(null);
  }, []);
  const reloadQgisForTable = useCallback(async () => {
    await fetchQgisData(true);
  }, [fetchQgisData]);

  // Initial QGIS data load
  useEffect(() => {
    if (!user || user.tamu) return;
    fetchQgisData(false);
  }, [fetchQgisData, user]);

  // Realtime polling is only for signed-in users; guests must not wake the GIS database.
  useEffect(() => {
    if (!user || user.tamu || !qgisAutoSync) return;
    // Pemeriksaan berkala cukup tiap 2 menit dan hanya saat tab terlihat; tiap pemeriksaan membangunkan database.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchQgisData(false);
    }, 120000);
    return () => clearInterval(interval);
  }, [qgisAutoSync, fetchQgisData, user]);

  useEffect(() => {
    if (!user?.tamu) return;
    setQgisData(null);
    setQgisLayerActive(false);
    setQgisStats({ pipes: 0, valves: 0, dma: 0 });
    setQgisLastSyncTime('');
    setShowQgisModal(false);
    setReplacePayload(null);
  }, [user?.tamu]);

  // Handle multi-file GeoJSON upload & smart layer merging (Pipa + Valve + Aksesoris)
  const handleProcessGeoJsonFiles = async (inputFiles: FileList | File[] | File) => {
    if (!user || user.tamu) return;
    const fileList: File[] = (inputFiles instanceof File) 
      ? [inputFiles] 
      : Array.from(inputFiles as any);

    if (fileList.length === 0) return;

    try {
      let currentFeatures: any[] = [];
      if (qgisData && Array.isArray(qgisData.features)) {
        currentFeatures = [...qgisData.features];
      }

      const fileNames: string[] = [];
      let totalPipes = 0;
      let totalValves = 0;
      let totalPolygons = 0;

      for (const file of fileList) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || (!parsed.features && parsed.type !== 'FeatureCollection')) {
          toast.error(`File ${file.name} bukan format GeoJSON FeatureCollection yang valid.`);
          continue;
        }

        const features = Array.isArray(parsed.features) ? parsed.features : [];
        const layerTag = file.name.replace(/\.geojson$/i, '').toLowerCase();

        const fileLines = features.filter((f: any) => {
          const t = f?.geometry?.type;
          return t === 'LineString' || t === 'MultiLineString';
        });

        const filePoints = features.filter((f: any) => f?.geometry?.type === 'Point');
        const filePolygons = features.filter((f: any) =>
          f?.geometry?.type === 'Polygon' || f?.geometry?.type === 'MultiPolygon',
        );
        totalPolygons += filePolygons.length;

        // Jika file membawa garis pipa (misal: existing.geojson), perbarui layer pipa
        if (fileLines.length > 0) {
          lengkapiDiameterQgis(fileLines);
          // Tandai metadata sumber layer dengan nama file persis
          fileLines.forEach((l: any) => {
            if (!l.properties) l.properties = {};
            l.properties.layer_source = file.name;
          });

          // Bersihkan garis lama yang berasal dari sumber sama atau ganti pipa default
          currentFeatures = currentFeatures.filter((f: any) => {
            const t = f?.geometry?.type;
            if (t !== 'LineString' && t !== 'MultiLineString') return true;
            const src = String(f?.properties?.layer_source || '').toLowerCase();
            if (!src) return false;
            return src !== file.name.toLowerCase() && src !== layerTag;
          });

          currentFeatures.push(...fileLines);
          totalPipes += fileLines.length;
        }

        // Jika file membawa titik aksesoris (misal: valve.geojson, airvalve.geojson)
        if (filePoints.length > 0) {
          filePoints.forEach((p: any) => {
            if (!p.properties) p.properties = {};
            p.properties.layer_source = file.name;
          });

          // Hapus titik lama dari layer_source yang sama agar tidak duplikat
          currentFeatures = currentFeatures.filter((f: any) => {
            if (f?.geometry?.type !== 'Point') return true;
            const src = String(f?.properties?.layer_source || '').toLowerCase();
            if (!src) return false;
            return src !== file.name.toLowerCase() && src !== layerTag;
          });

          currentFeatures.push(...filePoints);
          totalValves += filePoints.length;
        }

        fileNames.push(file.name);
      }

      if (totalPolygons > 0) {
        toast.info(`Berkas berisi ${totalPolygons} polygon. Polygon tidak disimpan lewat unggah pipa — gunakan Digitasi → Unggah area.`);
      }
      if (totalPipes === 0 && totalValves === 0) return;

      if (currentFeatures.length === 0) {
        toast.error('Tidak ada fitur spasial yang berhasil diekstrak.');
        return;
      }

      const combinedCollection = {
        type: 'FeatureCollection',
        name: 'PDAM_Lombok_Tengah_MultiLayer',
        crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
        features: currentFeatures,
      };

      // 1. Simpan di localStorage agar tetap muncul saat refresh
      try {
        localStorage.setItem('pdam_user_qgis_geojson', JSON.stringify(combinedCollection));
      } catch (storageErr) {
        console.warn('LocalStorage browser penuh, data aktif di sesi memori:', storageErr);
      }

      setQgisData(combinedCollection);
      setQgisLayerActive(true);
      // Pastikan file yang baru diunggah langsung tampil (tidak ter-hide)
      setHiddenLayers((prev) => {
        const next = new Set(prev);
        for (const fn of fileNames) {
          next.delete(fn);
        }
        return next;
      });

      const now = new Date();
      setQgisLastSyncTime(now.toLocaleTimeString('id-ID') + ` (${fileNames.join(', ')})`);

      let pipes = 0;
      let valves = 0;
      let dma = 0;
      currentFeatures.forEach((f: any) => {
        const type = f.geometry?.type;
        if (type === 'LineString' || type === 'MultiLineString') pipes++;
        else if (type === 'Point') valves++;
        else if (type === 'Polygon' || type === 'MultiPolygon') dma++;
      });
      setQgisStats({ pipes, valves, dma });

      toast.success(`Berhasil memuat ${fileNames.length} file layer (${pipes} pipa, ${valves} aksesoris)`);
      setShowQgisModal(false);
      replacePrompted.current = true;
      setReplacePayload(combinedCollection);
      setShowReplaceConfirm(true);
    } catch (err: any) {
      console.error('Error memproses file GeoJSON:', err);
      toast.error('Gagal membaca file: ' + (err?.message || 'Format tidak sesuai'));
    }
  };

  // Reset / Hapus Seluruh Layer Kustom dari browser
  const handleClearCustomLayers = () => {
    try {
      localStorage.removeItem('pdam_user_qgis_geojson');
      setHiddenLayers((previous) => new Set(
        LAYER_MANAGER_HIDDEN_KEYS.filter((key) => previous.has(key)),
      ));
      setQgisData(null);
      setQgisStats({ pipes: 0, valves: 0, dma: 0 });
      fetchQgisData(true);
      toast.info('Seluruh layer kustom telah dibersihkan. Memuat ulang dari server.');
    } catch {}
  };

  // Hapus satu file layer GeoJSON tertentu secara spesifik
  const handleDeleteLayer = (layerId: string, layerName: string) => {
    if (!qgisData || !Array.isArray(qgisData.features)) return;

    const remainingFeatures = qgisData.features.filter((f: any) => {
      const key = getFeatureLayerKey(f);
      return key !== layerId && key.toLowerCase() !== layerId.toLowerCase();
    });

    const updatedCollection = {
      ...qgisData,
      features: remainingFeatures,
    };

    try {
      if (remainingFeatures.length === 0) {
        localStorage.removeItem('pdam_user_qgis_geojson');
      } else {
        localStorage.setItem('pdam_user_qgis_geojson', JSON.stringify(updatedCollection));
      }
    } catch {}

    setQgisData(updatedCollection);

    // Hitung ulang statistik
    let pipes = 0;
    let valves = 0;
    let dma = 0;
    remainingFeatures.forEach((f: any) => {
      const type = f.geometry?.type;
      if (type === 'LineString' || type === 'MultiLineString') pipes++;
      else if (type === 'Point') valves++;
      else if (type === 'Polygon' || type === 'MultiPolygon') dma++;
    });
    setQgisStats({ pipes, valves, dma });

    setHiddenLayers((prev) => {
      const next = new Set(prev);
      next.delete(layerId);
      return next;
    });

    toast.success(`Layer "${layerName}" berhasil dihapus dari peta.`);

    // Jika seluruh layer habis, muat ulang dari server fallback
    if (remainingFeatures.length === 0) {
      fetchQgisData(true);
    }
  };

  // Ringkasan jaringan untuk legenda: pipa per kelas diameter dan per SPAM/sumber, titik per jenis.
  const ringkasJaringan = useMemo(() => {
    const kelas = {
      transmisi: { ruas: 0, km: 0 },
      distribusi: { ruas: 0, km: 0 },
      retikulasi: { ruas: 0, km: 0 },
    };
    const pipa: { nilai: string; km: number }[] = [];
    const sorot = { ruas: 0, km: 0 };
    const titik = new Map<string, { label: string; warna: string; kategori: string; jumlah: number }>();
    let km = 0;

    for (const f of Array.isArray(qgisData?.features) ? qgisData.features : []) {
      const type = f?.geometry?.type;
      const props = f?.properties || {};

      if (type === 'LineString' || type === 'MultiLineString') {
        const rawKat = String(getProp(props, ['kategori', 'category', 'fungsi', 'jenis', 'kelas', 'type']) || '').toLowerCase();
        const rawDiam = getProp(props, ['diameter_mm', 'diameter', 'diam', 'dia', 'dn', 'ukuran', 'd_mm', 'size', 'dim']) || 100;
        const diam = Number(String(rawDiam).replace(/[^\d.-]/g, '')) || 100;
        const panjangKm = (Number(getProp(props, ['panjang_m', 'panjang'])) || 0) / 1000;
        const k = kelas[kelasPipa(rawKat, diam)];
        k.ruas += 1;
        k.km += panjangKm;
        km += panjangKm;

        const sumber = getProp(props, ['sumber_air', 'sumber']);
        const v =
          warnaPipa === 'spam'
            ? getProp(props, ['spam'])
            : warnaPipa === 'bahan'
              ? bahanPipa(['jns_pipa', 'materipipa', 'material', 'kategori'].map((k) => getProp(props, [k])))
              : sumber;
        pipa.push({ nilai: kunciNama(v) ? String(v).trim() : '', km: panjangKm });
        if (sorotSumber !== null && sumberCocok(sorotSumber, sumber)) {
          sorot.ruas += 1;
          sorot.km += panjangKm;
        }
      } else if (type === 'Point') {
        const meta = getAccessoryMeta(props);
        const t = titik.get(meta.category) ?? { label: meta.label, warna: meta.color, kategori: meta.category, jumlah: 0 };
        t.jumlah += 1;
        titik.set(meta.category, t);
      }
    }

    return {
      kelas,
      ruas: pipa.length,
      km,
      sorot,
      legenda: warnaPipa === 'bawaan' ? [] : legendaPipa(pipa),
      titik: Array.from(titik.values()).sort((x, y) => y.jumlah - x.jumlah),
    };
  }, [qgisData, warnaPipa, sorotSumber]);

  // Atribut jaringan yang dinormalkan sekali, untuk ringkasan aset dan perkiraan pelanggan per pipa.
  const jaringanAset = useMemo(() => {
    const pipa: PipaAset[] = [];
    const tempel: PipaTempel[] = [];
    const titik: TitikAset[] = [];
    const angkaPositif = (v: unknown) => {
      const n = Number(String(v ?? '').replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    for (const f of Array.isArray(qgisData?.features) ? qgisData.features : []) {
      const type = f?.geometry?.type;
      const props = f?.properties || {};
      if (type === 'LineString' || type === 'MultiLineString') {
        const rawKat = String(getProp(props, ['kategori', 'category', 'fungsi', 'jenis', 'kelas', 'type']) || '').toLowerCase();
        const rawDiam = getProp(props, ['diameter_mm', 'diameter', 'diam', 'dia', 'dn', 'ukuran', 'd_mm', 'size', 'dim']) || 100;
        const kelas = kelasPipa(rawKat, Number(String(rawDiam).replace(/[^\d.-]/g, '')) || 100);
        const spam = String(getProp(props, ['spam']) ?? '');
        const tahun = angkaPositif(getProp(props, ['tahun_pasang', 'thn_pasang', 'tahun']));
        pipa.push({
          spam,
          bahan: bahanPipa(['jns_pipa', 'materipipa', 'material', 'kategori'].map((k) => getProp(props, [k]))),
          kelas,
          km: (Number(getProp(props, ['panjang_m', 'panjang'])) || 0) / 1000,
          kondisi: String(getProp(props, ['kondisi']) ?? ''),
          tahun: tahun !== null && tahun >= 1900 ? tahun : null,
        });
        // Sambungan rumah diambil dari pipa distribusi dan retikulasi, bukan dari pipa transmisi.
        if (kelas !== 'transmisi') {
          const sumber = String(getProp(props, ['sumber_air', 'sumber']) ?? '');
          const garis: number[][][] = type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
          const idPipa = String(getProp(props, ['id', 'kode_pipa', 'kode']) ?? '');
          for (const g of garis) if (Array.isArray(g) && g.length >= 2) tempel.push({ garis: g, spam, sumber, idPipa });
        }
      } else if (type === 'Point') {
        const meta = getAccessoryMeta(props);
        titik.push({
          kategori: meta.category,
          label: meta.label,
          spam: String(getProp(props, ['spam']) ?? ''),
          kondisi: String(getProp(props, ['kondisi']) ?? ''),
          kapasitas: angkaPositif(getProp(props, ['kapasitas_terpasang', 'kpsts_trpsg', 'kapasitas'])),
        });
      }
    }
    return { pipa, tempel, titik };
  }, [qgisData]);

  // Perkiraan pipa yang melayani tiap pelanggan (pipa terdekat); taksiran dari jarak, bukan data sambungan rumah.
  const [bukaAset, setBukaAset] = useState(false);
  const warnaEfektif = andaiValve ? 'distribusi' : colorBy;
  const perluPerkiraan =
    colorBy === 'spam' || warnaEfektif === 'distribusi' || Boolean(selectedCustomer) || bukaAset ||
    activeGisTool === 'impact' || activeGisTool === 'print';
  const bacaPerkiraan = useMemo(() => sekali(() => {
    if (jaringanAset.tempel.length === 0 || pelangganList.length === 0) return null;
    const hasil = tempelPelanggan(pelangganList.map((c) => ({ lat: c.latitude, lng: c.longitude })), jaringanAset.tempel);
    const perKode = new Map<string, Tempelan>();
    const perSpam = new Map<string, number>();
    const hitung = { yakin: 0, ragu: 0, jauh: 0, tanpaSpam: 0, tanpaKoordinat: 0, batasMeter: BATAS_TEMPEL_M };
    hasil.forEach((t, i) => {
      if (!t) {
        hitung.tanpaKoordinat += 1;
        return;
      }
      perKode.set(pelangganList[i].kode_pelanggan, t);
      if (t.status === 'jauh') hitung.jauh += 1;
      else if (!kunciNama(t.spam)) hitung.tanpaSpam += 1;
      else {
        hitung[t.status] += 1;
        perSpam.set(t.spam, (perSpam.get(t.spam) ?? 0) + 1);
      }
    });
    // Warna SPAM sama dengan warna pipa pada mode "per SPAM".
    const palet = petaWarna(jaringanAset.pipa.map((p) => p.spam));
    const warna = new Map<string, { warna: string; ragu: boolean }>();
    for (const [kode, t] of perKode) {
      warna.set(kode, {
        warna: t.status === 'jauh' ? WARNA_JAUH : palet.get(kunciNama(t.spam)) ?? WARNA_TANPA_DATA,
        ragu: t.status === 'ragu',
      });
    }
    const legenda = Array.from(perSpam, ([nama, jumlah]) => ({ nama, jumlah, warna: palet.get(kunciNama(nama)) ?? WARNA_TANPA_DATA })).sort((a, b) => b.jumlah - a.jumlah);
    return { perKode, perSpam, hitung, warna, legenda };
  }), [jaringanAset, pelangganList]);
  const perkiraanPelanggan = perluPerkiraan ? bacaPerkiraan() : null;

  // Pipa terdekat pelanggan terpilih, untuk disorot di peta.
  const tautanPelanggan = useMemo(() => {
    const t = selectedCustomer ? perkiraanPelanggan?.perKode.get(selectedCustomer.kode_pelanggan) : null;
    const pipa = t && t.pipa >= 0 ? jaringanAset.tempel[t.pipa] : null;
    if (!selectedCustomer || !t?.kaki || !pipa) return null;
    return { dari: [selectedCustomer.longitude, selectedCustomer.latitude] as [number, number], ke: t.kaki, pipa: pipa.garis };
  }, [selectedCustomer, perkiraanPelanggan, jaringanAset]);

  const pipaPelanggan = useMemo(() => {
    const result = new Map<string, string>();
    for (const [kode, link] of perkiraanPelanggan?.perKode ?? []) {
      const pipeId = jaringanAset.tempel[link.pipa]?.idPipa;
      if (pipeId) result.set(kode, pipeId);
    }
    return result;
  }, [perkiraanPelanggan, jaringanAset]);

  const aset = useMemo(
    () => ringkasAset(jaringanAset.pipa, jaringanAset.titik, perkiraanPelanggan?.perSpam),
    [jaringanAset, perkiraanPelanggan],
  );

  /**
   * Status perkiraan untuk pelanggan di luar zona Master: mengikuti kondisi bak yang dikaitkan
   * ke reservoir sumber pipa terdekatnya. Zona yang diisi di Master selalu didahulukan.
   */
  const distribusiPerkiraan = useMemo(() => {
    if (!distribusi || !perkiraanPelanggan) return null;
    const diZona = distribusiPeta?.warna;
    const bak = distribusi.bak
      .filter((b) => b.reservoirPeta)
      .map((b) => ({ reservoir: b.reservoirPeta as string, tingkat: tingkatBak(distribusi, b) }));
    const URUT: Tingkat[] = ['normal', 'waspada', 'terganggu'];
    const perSumber = new Map<string, Tingkat | null>();
    const tingkatSumber = (sumber: string) => {
      if (!perSumber.has(sumber)) {
        let t: Tingkat | null = null;
        for (const b of bak) {
          if (b.tingkat !== null && sumberCocok(b.reservoir, sumber) && (t === null || URUT.indexOf(b.tingkat) > URUT.indexOf(t))) t = b.tingkat;
        }
        perSumber.set(sumber, t);
      }
      return perSumber.get(sumber) ?? null;
    };
    const warna = new Map<string, string>();
    const jumlah: Record<Tingkat, number> = { normal: 0, waspada: 0, terganggu: 0 };
    let ragu = 0;
    // Di luar zona Master dan tidak punya pipa dalam batas jarak (atau tanpa koordinat).
    let jauh = 0;
    for (const c of pelangganList) {
      if (diZona?.has(c.kode_pelanggan)) continue;
      const t = perkiraanPelanggan.perKode.get(c.kode_pelanggan);
      if (!t || t.status === 'jauh') {
        jauh += 1;
        continue;
      }
      if (!t.sumber) continue;
      const tingkat = tingkatSumber(t.sumber);
      if (tingkat === null) continue;
      warna.set(c.kode_pelanggan, TINGKAT_WARNA[tingkat]);
      jumlah[tingkat] += 1;
      if (t.status === 'ragu') ragu += 1;
    }
    return { warna, jumlah, ragu, jauh, total: warna.size };
  }, [distribusi, distribusiPeta, perkiraanPelanggan, pelangganList]);

  const warnaPelangganDistribusi = useMemo(() => {
    const warna = new Map(distribusiPerkiraan?.warna);
    for (const [id, w] of distribusiPeta?.warna ?? []) warna.set(id, w);
    return warna;
  }, [distribusiPeta, distribusiPerkiraan]);

  // Ekstraksi layer-layer GeoJSON yang diunggah / aktif dari data QGIS untuk Legenda interaktif (hide/show)
  const uploadedLayers = useMemo<QgisLayerItem[]>(() => {
    if (!qgisData || !Array.isArray(qgisData.features) || qgisData.features.length === 0) {
      return [];
    }

    const map = new Map<string, { count: number; geomType: 'line' | 'point' | 'polygon'; color: string; category: string }>();

    for (const f of qgisData.features) {
      const geomType = f?.geometry?.type;
      if (geomType === 'Polygon' || geomType === 'MultiPolygon') continue;

      const layerId = getFeatureLayerKey(f);
      const isLine = geomType === 'LineString' || geomType === 'MultiLineString';
      const isPoint = geomType === 'Point';

      if (!map.has(layerId)) {
        let color = '#2563EB';
        let category = 'Jalur Pipa';
        let type: 'line' | 'point' | 'polygon' = 'line';

        if (isPoint) {
          type = 'point';
          const meta = getAccessoryMeta(f?.properties || {});
          color = meta.color;
          category = meta.label;
        } else if (isLine) {
          type = 'line';
          const lowerId = layerId.toLowerCase();
          if (lowerId.includes('transmisi')) {
            color = '#E11D48';
            category = 'Pipa Transmisi';
          } else if (lowerId.includes('retikulasi')) {
            color = '#0284C7';
            category = 'Pipa Retikulasi';
          } else {
            color = '#2563EB';
            category = 'Pipa Distribusi';
          }
        }

        map.set(layerId, { count: 0, geomType: type, color, category });
      }

      const item = map.get(layerId)!;
      item.count++;
    }

    return Array.from(map.entries())
      .map(([id, info]) => ({
        id,
        name: id,
        category: info.category,
        geomType: info.geomType,
        count: info.count,
        defaultColor: info.color,
        color: layerColors[id] || info.color,
      }))
      .sort((a, b) => {
        if (a.geomType === 'line' && b.geomType !== 'line') return -1;
        if (a.geomType !== 'line' && b.geomType === 'line') return 1;
        return a.name.localeCompare(b.name);
      });
  }, [qgisData, layerColors]);

  // Wilayah Map lookup
  const wilayahMap = useMemo(() => {
    return new Map<string, WilayahAcuan>(wilayahList.map((w: WilayahAcuan) => [w.kode, w]));
  }, [wilayahList]);

  // Filter Wilayah sesuai Kecamatan aktif (kecuali jika filter 'all' / Semua Kecamatan)
  const displayedWilayahList = useMemo(() => {
    if (selectedKecamatan === 'all') return wilayahList;
    return wilayahList.filter(
      (w: WilayahAcuan) => w.kodeKecamatan === selectedKecamatan || w.kode.startsWith(selectedKecamatan)
    );
  }, [wilayahList, selectedKecamatan]);

  const getPrintLegendItems = useCallback((bounds: BoundsCetak, customers: Pelanggan[]): ItemLegendaCetak[] => {
    const items: ItemLegendaCetak[] = [];
    const fiturTerlihat = (feature: any) => {
      const properties = feature?.properties ?? {};
      const layerKey = getFeatureLayerKey(feature);
      return !hiddenLayers.has(layerKey) && !hiddenLayers.has(String(properties._layerKey ?? ''));
    };

    if (visibleLayerGroups.pipa) {
      const pipaDalamExtent = qgisFeatureList.filter((feature: any) =>
        ['LineString', 'MultiLineString'].includes(feature.geometry?.type)
        && fiturTerlihat(feature)
        && geometriMemotongBatas(feature.geometry, bounds));
      if (warnaPipa === 'bawaan') {
        const kelasHadir = new Set(pipaDalamExtent.map((feature: any) => {
          const properties = feature.properties ?? {};
          const rawKategori = getProp(properties, ['kategori', 'category', 'fungsi', 'jenis', 'kelas', 'type']);
          const rawDiameter = getProp(properties, ['diameter_mm', 'diameter', 'diam', 'dia', 'dn', 'ukuran', 'd_mm', 'size', 'dim']) || 100;
          return kelasPipa(rawKategori, Number(String(rawDiameter).replace(/[^\d.-]/g, '')) || 100);
        }));
        for (const baris of [
          { kelas: 'transmisi' as const, label: 'Transmisi', warna: '#E11D48' },
          { kelas: 'distribusi' as const, label: 'Distribusi', warna: '#2563EB' },
          { kelas: 'retikulasi' as const, label: 'Retikulasi', warna: '#0284C7' },
        ].filter((item) => kelasHadir.has(item.kelas))) {
          const kunci = kunciBarisPipa('bawaan', baris.kelas, '');
          if (!barisSembunyi.has(kunci)) {
            items.push({ grup: 'pipa', label: baris.label, warna: warnaBaris[kunci] ?? baris.warna, bentuk: 'garis' });
          }
        }
      } else {
        const nilaiHadir = new Set(pipaDalamExtent.map((feature: any) => {
          const properties = feature.properties ?? {};
          const value = warnaPipa === 'spam'
            ? getProp(properties, ['spam'])
            : warnaPipa === 'bahan'
              ? bahanPipa(['jns_pipa', 'materipipa', 'material', 'kategori'].map((key) => getProp(properties, [key])))
              : getProp(properties, ['sumber_air', 'sumber']);
          return kunciNama(value) ? kunciNama(value) : kunciNama(LABEL_TANPA_DATA);
        }));
        for (const baris of ringkasJaringan.legenda.filter((item) => nilaiHadir.has(kunciNama(item.label)))) {
          const kunci = kunciBarisPipa(warnaPipa, 'distribusi', baris.label === LABEL_TANPA_DATA ? '' : baris.label);
          if (!barisSembunyi.has(kunci)) {
            items.push({ grup: 'pipa', label: baris.label, warna: warnaBaris[kunci] ?? baris.warna, bentuk: 'garis' });
          }
        }
      }
    }

    if (visibleLayerGroups.aksesoris) {
      const kategoriHadir = new Map<string, { label: string; warna: string; kategori: string }>();
      for (const feature of qgisFeatureList) {
        if (feature.geometry?.type !== 'Point'
          || !fiturTerlihat(feature)
          || !geometriMemotongBatas(feature.geometry, bounds)) continue;
        const meta = getAccessoryMeta(feature.properties ?? {});
        kategoriHadir.set(meta.category, { label: meta.label, warna: meta.color, kategori: meta.category });
      }
      for (const titik of [...kategoriHadir.values()]) {
        const kunci = kunciBarisTitik(titik.kategori);
        if (!barisSembunyi.has(kunci)) {
          items.push({ grup: 'aksesoris', label: titik.label, warna: warnaBaris[kunci] ?? titik.warna, bentuk: 'titik' });
        }
      }
    }

    const jenisAreaHadir = new Set<string>();
    for (const feature of qgisFeatureList) {
      if (!['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)
        || !fiturTerlihat(feature)
        || !geometriMemotongBatas(feature.geometry, bounds)) continue;
      const properties = feature.properties ?? {};
      const jenis = String(getProp(properties, ['jenis', 'kategori', 'tipe', '_kat', 'layer_source', 'layer', '_layerKey']) ?? '');
      const area = AREA_LAYER_TYPES.find((candidate) =>
        kunciNama(jenis).includes(kunciNama(candidate.id))
        || kunciNama(jenis).includes(kunciNama(candidate.label)));
      if (area && visibleLayerGroups.area[area.id]) jenisAreaHadir.add(area.id);
    }
    for (const area of AREA_LAYER_TYPES) {
      if (jenisAreaHadir.has(area.id)) {
        items.push({
          grup: 'area',
          label: area.label,
          warna: layerColors[area.id] ?? area.color,
          bentuk: 'kotak',
        });
      }
    }
    if (visibleLayerGroups.batas) {
      items.push({ grup: 'area', label: 'Batas kecamatan', warna: '#64748B', bentuk: 'garis' });
    }

    if (visibleLayerGroups.pelanggan && colorBy === 'wilayah') {
      const wilayahHadir = new Map<string, { label: string; warna: string }>();
      for (const customer of customers) {
        const point = [Number(customer.longitude), Number(customer.latitude)];
        if (!point.every(Number.isFinite) || !koordinatDalamBatas(point, bounds)) continue;
        const wilayah = wilayahMap.get(customer.kode_wilayah);
        const label = customer.nama_wilayah || wilayah?.nama || customer.kode_wilayah || 'Wilayah tidak diketahui';
        const key = customer.kode_wilayah || kunciNama(label);
        if (!wilayahHadir.has(key)) {
          wilayahHadir.set(key, { label, warna: wilayah?.warna || '#3B6EA8' });
        }
      }
      for (const wilayah of [...wilayahHadir.values()].sort((a, b) => a.label.localeCompare(b.label, 'id-ID')).slice(0, 20)) {
        items.push({ grup: 'pelanggan', label: wilayah.label, warna: wilayah.warna, bentuk: 'titik' });
      }
      if (wilayahHadir.size > 20) {
        items.push({
          grup: 'pelanggan',
          label: `+${wilayahHadir.size - 20} wilayah lainnya`,
          warna: '#64748B',
          bentuk: 'titik',
        });
      }
    }
    return items;
  }, [
    barisSembunyi,
    colorBy,
    getFeatureLayerKey,
    hiddenLayers,
    layerColors,
    qgisFeatureList,
    ringkasJaringan.legenda,
    visibleLayerGroups,
    warnaBaris,
    warnaPipa,
    wilayahMap,
  ]);

  // Trigger pulse helper
  const triggerPulse = useCallback((lat: number, lng: number) => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    setPulsePosition([lat, lng]);
    setPulseActive(true);
    pulseTimerRef.current = setTimeout(() => {
      setPulseActive(false);
      setPulsePosition(null);
    }, 3800);
  }, []);

  // Stable customer selection handler (fixes B4 marker flicker & guards out-of-bounds GPS)
  const handleSelectCustomer = useCallback((customer: Pelanggan) => {
    setSelectedCustomer(customer);
    setLoadStreetView(false); // Reset Street View iframe on change

    // Validasi apakah koordinat berada di dalam area Pulau Lombok
    const isInsideLombok =
      customer.latitude >= -9.15 &&
      customer.latitude <= -8.15 &&
      customer.longitude >= 115.80 &&
      customer.longitude <= 116.80;

    if (isInsideLombok) {
      setTargetZoom(17);
      setTargetPoint([customer.latitude, customer.longitude]);
      triggerPulse(customer.latitude, customer.longitude);
    } else {
      // Koordinat di luar Pulau Lombok (misal anomali koordinat Sumatera/luar pulau)
      const wRef = wilayahMap.get(customer.kode_wilayah);
      if (wRef && Number.isFinite(wRef.centerLat) && Number.isFinite(wRef.centerLng)) {
        setTargetZoom(15);
        setTargetPoint([wRef.centerLat, wRef.centerLng]);
        triggerPulse(wRef.centerLat, wRef.centerLng);
        toast.warning(
          `Titik GPS (${customer.latitude.toFixed(4)}, ${customer.longitude.toFixed(4)}) di luar Pulau Lombok. Peta difokuskan ke wilayah/dekade ${wRef.nama}.`,
          { duration: 6000 }
        );
      } else {
        toast.error(
          `Koordinat (${customer.latitude.toFixed(4)}, ${customer.longitude.toFixed(4)}) berada di luar Pulau Lombok. Harap perbarui data survei GPS.`,
          { duration: 6000 }
        );
      }
    }
  }, [triggerPulse, wilayahMap]);

  // Klik titik langsung di peta: pilih pelanggan tanpa menggeser atau memperbesar peta, supaya
  // titik-titik yang sedang mekar dari satu klaster tidak menutup lagi.
  const handleKlikTitik = useCallback((customer: Pelanggan) => {
    setSelectedCustomer(customer);
    setLoadStreetView(false);
    triggerPulse(customer.latitude, customer.longitude);
  }, [triggerPulse]);

  // Synchronize URL search params (e.g. redirected from Dashboard "Lihat di Peta" or "Tinjau di Peta")
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('search');
    const anomaliParam = params.get('anomali');
    const kualParam = params.get('kual') || params.get('quality');

    if (codeParam && pelangganList.length > 0) {
      const match = pelangganList.find((p: Pelanggan) => p.kode_pelanggan === codeParam);
      if (match) {
        handleSelectCustomer(match);
      }
    }

    if (anomaliParam === '1') {
      setOnlyAnomaly(true);
    }

    if (kualParam === 'colocation') {
      update({ quality: 'colocation' });
    } else if (kualParam === 'anomaly') {
      update({ quality: 'anomaly' });
    }
  }, [pelangganList, handleSelectCustomer, update]);

  const triggerMapResize = useCallback(() => {
    setTimeout(() => window.dispatchEvent(new Event('resize')), 40);
    setTimeout(() => window.dispatchEvent(new Event('resize')), 180);
  }, []);

  // Fullscreen listener (mendukung Fullscreen API standar, WebKit, dan fallback layar penuh CSS di HP/iOS Safari)
  useEffect(() => {
    const handler = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        null;
      const active = Boolean(fsEl);
      setIsFullscreen(active);
      if (!active) {
        setIsPseudoFullscreen(false);
        document.body.style.overflow = '';
      }
      triggerMapResize();
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPseudoFullscreen) {
        setIsPseudoFullscreen(false);
        setIsFullscreen(false);
        document.body.style.overflow = '';
        triggerMapResize();
      }
    };
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler);
      window.removeEventListener('keydown', keyHandler);
      document.body.style.overflow = '';
    };
  }, [isPseudoFullscreen, triggerMapResize]);

  // Fullscreen toggle (kompatibel penuh di Desktop, Android, dan iPhone iOS Safari)
  const toggleFullscreen = useCallback(() => {
    const el = mapContainerRef.current as any;
    if (!el) return;

    const fsEl =
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      null;

    // Keluar dari mode layar penuh
    if (fsEl || isPseudoFullscreen || isFullscreen) {
      if (fsEl) {
        const exitFn =
          document.exitFullscreen ||
          (document as any).webkitExitFullscreen;
        if (exitFn) {
          Promise.resolve(exitFn.call(document)).catch(() => {});
        }
      }
      setIsPseudoFullscreen(false);
      setIsFullscreen(false);
      document.body.style.overflow = '';
      triggerMapResize();
      return;
    }

    // Masuk ke mode layar penuh: coba Native Fullscreen API, fallback otomatis ke CSS Viewport Fullscreen untuk iOS/HP
    const reqFn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (reqFn) {
      try {
        const res = reqFn.call(el);
        if (res && typeof res.then === 'function') {
          res
            .then(() => {
              setIsFullscreen(true);
              triggerMapResize();
            })
            .catch(() => {
              setIsPseudoFullscreen(true);
              setIsFullscreen(true);
              document.body.style.overflow = 'hidden';
              triggerMapResize();
            });
        } else {
          setIsFullscreen(true);
          triggerMapResize();
        }
      } catch {
        setIsPseudoFullscreen(true);
        setIsFullscreen(true);
        document.body.style.overflow = 'hidden';
        triggerMapResize();
      }
    } else {
      setIsPseudoFullscreen(true);
      setIsFullscreen(true);
      document.body.style.overflow = 'hidden';
      triggerMapResize();
    }
  }, [isFullscreen, isPseudoFullscreen, triggerMapResize]);

  // Filter customers by selected kecamatan
  const kecamatanCustomers = useMemo(() => {
    if (selectedKecamatan === 'all') return pelangganList;
    return pelangganList.filter((p: Pelanggan) => p.kode_kecamatan === selectedKecamatan);
  }, [pelangganList, selectedKecamatan]);

  // Anomaly & colocation counts in active kecamatan
  const anomalyCount = useMemo(() => {
    return kecamatanCustomers.filter((p: Pelanggan) => Boolean(p.spatial_anomaly)).length;
  }, [kecamatanCustomers]);

  const colocationCount = useMemo(() => {
    return kecamatanCustomers.filter((p: Pelanggan) => Boolean(p.colocation_anomaly)).length;
  }, [kecamatanCustomers]);

  // Filter pipeline
  const filteredCustomers = useMemo(() => {
    return kecamatanCustomers.filter((item: Pelanggan) => {
      if (filters.wilayah !== 'all') {
        const allowed = new Set(filters.wilayah.split(',').map((s) => s.trim()).filter(Boolean));
        if (!allowed.has(item.kode_wilayah)) {
          return false;
        }
      }
      if (filters.golongan !== 'all' && item.golongan !== filters.golongan) {
        return false;
      }
      if (filters.status !== 'all' && item.status_sambungan !== filters.status) {
        return false;
      }
      if (filters.quality === 'flagged' && !item.is_flagged) {
        return false;
      }
      if (filters.quality === 'valid' && item.is_flagged) {
        return false;
      }
      if ((filters.quality === 'anomaly' || onlyAnomaly) && !item.spatial_anomaly) {
        return false;
      }
      if (filters.quality === 'colocation' && !item.colocation_anomaly) {
        return false;
      }
      return true;
    });
  }, [kecamatanCustomers, filters.wilayah, filters.golongan, filters.status, filters.quality, onlyAnomaly]);

  // Autocomplete search suggestions
  const searchResults = useMemo(() => {
    if (!searchQuery.trim() || searchQuery.length < 2) return [];
    const q = searchQuery.toLowerCase().trim();
    return kecamatanCustomers
      .filter((p: Pelanggan) => p.kode_pelanggan.toLowerCase().includes(q) || p.nama_pelanggan.toLowerCase().includes(q))
      .slice(0, 6);
  }, [searchQuery, kecamatanCustomers]);

  const handleSelectSearchResult = (c: Pelanggan) => {
    handleSelectCustomer(c);
    setSearchQuery('');
  };

  // Reset map view
  const handleResetMap = () => {
    setTargetZoom(12);
    setTargetPoint(CENTER_PRAYA_BARAT);
    reset();
    setOnlyAnomaly(false);
    setSelectedCustomer(null);
    setLoadStreetView(false);
    setPulseActive(false);
    setPulsePosition(null);
    toast.info('Tampilan peta dikembalikan ke posisi awal.');
  };

  // Geolocation
  const handleGeolocation = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setTargetZoom(16);
          setTargetPoint([pos.coords.latitude, pos.coords.longitude]);
          toast.success('Peta difokuskan ke koordinat GPS perangkat Anda.');
        },
        () => {
          toast.error('Tidak dapat mendeteksi lokasi GPS perangkat Anda.');
        }
      );
    } else {
      toast.error('Browser tidak mendukung geolokasi GPS.');
    }
  };

  // Copy coordinates
  const handleCopyCoords = (lat: number, lng: number) => {
    if (!canSeePII(user?.role)) {
      toast.warning('Akses Pimpinan: Koordinat presisi dibatasi oleh regulasi privasi UU PDP.');
      return;
    }
    navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    setCopiedCoords(true);
    toast.success('Koordinat WGS84 tersalin ke clipboard.');
    setTimeout(() => setCopiedCoords(false), 2000);
  };

  const selectedWilayahSet = useMemo(() => {
    if (!filters.wilayah || filters.wilayah === 'all') return new Set<string>();
    return new Set(filters.wilayah.split(',').map((s) => s.trim()).filter(Boolean));
  }, [filters.wilayah]);

  // Legend click toggles filter for that wilayah (supports multi-selection)
  const handleLegendClick = (kodeWilayah: string) => {
    if (filters.wilayah === 'all' || !filters.wilayah) {
      update({ wilayah: kodeWilayah });
    } else {
      const current = filters.wilayah.split(',').map((s) => s.trim()).filter(Boolean);
      let next: string[];
      if (current.includes(kodeWilayah)) {
        next = current.filter((k) => k !== kodeWilayah);
      } else {
        next = [...current, kodeWilayah];
      }
      update({ wilayah: next.length === 0 ? 'all' : next.join(',') });
    }
  };

  const selectedKecamatanObj = KECAMATAN_LIST.find((k) => k.kode === selectedKecamatan);
  const filterPelanggan = useMemo(() => {
    const bagian: string[] = [];
    if (selectedKecamatan !== 'all') bagian.push(selectedKecamatanObj?.nama || `kecamatan-${selectedKecamatan}`);
    if (filters.wilayah && filters.wilayah !== 'all') {
      const kode = filters.wilayah.split(',').map((item) => item.trim()).filter(Boolean);
      const nama = kode.map((item) => wilayahList.find((wilayah) => wilayah.kode === item)?.nama).filter(Boolean);
      bagian.push(nama.length === 1 && nama[0] ? nama[0] : `${kode.length}-wilayah`);
    }
    if (filters.golongan !== 'all') bagian.push(`golongan-${filters.golongan}`);
    if (filters.status !== 'all') bagian.push(`status-${filters.status}`);
    if (filters.quality !== 'all') bagian.push(`kualitas-${filters.quality}`);
    if (onlyAnomaly && filters.quality !== 'anomaly') bagian.push('anomali');
    return bagian.join('_') || 'semua';
  }, [selectedKecamatan, selectedKecamatanObj, filters.wilayah, filters.golongan, filters.status, filters.quality, onlyAnomaly, wilayahList]);
  const userCanSeePII = canSeePII(user?.role);

  return (
    <div
      ref={mapContainerRef}
      className={`w-full overflow-hidden bg-background ${
        isFullscreen || isPseudoFullscreen
          ? 'fixed inset-0 z-[1500] w-screen h-[100dvh]'
          : 'relative h-[calc(100dvh-3.25rem)]'
      }`}
    >
      {/* ── Top Left Control Cluster (Cloudflare Style Toolbar) ── */}
      <div
        className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 z-20 flex flex-col gap-1.5"
        style={{ maxWidth: 'calc(100% - 54px)' }}
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {/* Row 1: Search Bar + Kecamatan Dropdown */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Search Box */}
          <div className="relative w-44 xs:w-52 sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#71717a]" />
            <Input
              placeholder="Cari kode atau nama pelanggan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-6 h-8 text-[12.5px] rounded-lg border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#18181b] dark:text-zinc-100"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-[#18181b] text-xs"
              >
                ✕
              </button>
            )}

            {/* Autocomplete Dropdown */}
            {searchResults.length > 0 && (
              <div className="absolute top-9 left-0 w-72 sm:w-80 bg-white dark:bg-zinc-900 border border-[#e5e7eb] dark:border-zinc-800 rounded-xl shadow-lg p-1.5 space-y-0.5 z-50">
                {searchResults.map((item: Pelanggan) => (
                  <div
                    key={item.id}
                    onClick={() => handleSelectSearchResult(item)}
                    className="p-2 rounded-lg hover:bg-[#f4f4f5] dark:hover:bg-zinc-800 cursor-pointer flex items-center justify-between text-[12.5px] transition-colors"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: safeColor(wilayahMap.get(item.kode_wilayah)?.warna, '#3B6EA8') }}
                      />
                      <div className="flex flex-col truncate">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[#18181b] dark:text-zinc-100 tabular-nums">{item.kode_pelanggan}</span>
                          {item.spatial_anomaly && (
                            <span className="rounded-full border border-dashed border-red-300 bg-red-50 px-1.5 py-0.2 text-[10px] text-red-700">
                              Anomali
                            </span>
                          )}
                          {item.colocation_anomaly && (
                            <span className="rounded-full border border-dashed border-[#d4d4d8] bg-[#f4f4f5] px-1.5 py-0.2 text-[10px] text-[#52525b]">
                              Dobel
                            </span>
                          )}
                        </div>
                        <span className="text-[11.5px] text-[#71717a] truncate">
                          {displayName(item.nama_pelanggan, user?.role)} ({item.nama_wilayah})
                        </span>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10.5px] ml-2 shrink-0">
                      {item.golongan}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kecamatan Dropdown */}
          <div className="bg-white dark:bg-zinc-900 border border-[#e4e4e7] dark:border-zinc-700 rounded-lg px-2.5 flex items-center gap-1.5 h-8">
            <Building2 className="w-3.5 h-3.5 text-[#52525b] dark:text-zinc-400 shrink-0" />
            <Select
              value={selectedKecamatan}
              onValueChange={(val) => {
                setSelectedKecamatan(val);
                update({ wilayah: 'all' });
                setSelectedCustomer(null);

                if (val !== 'all') {
                  const custsInKec = pelangganList.filter(
                    (p) => p.kode_kecamatan === val && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
                  );
                  if (custsInKec.length > 0) {
                    const avgLat = custsInKec.reduce((sum, p) => sum + p.latitude, 0) / custsInKec.length;
                    const avgLng = custsInKec.reduce((sum, p) => sum + p.longitude, 0) / custsInKec.length;
                    setTargetZoom(13);
                    setTargetPoint([avgLat, avgLng]);
                  } else {
                    const bounds = KECAMATAN_BOUNDS[val];
                    if (bounds) {
                      setTargetZoom(12);
                      setTargetPoint(boundsCenter(bounds));
                    }
                  }
                } else {
                  setTargetZoom(11);
                  setTargetPoint([-8.75, 116.25]);
                }
              }}
            >
              <SelectTrigger className="h-7 border-0 bg-transparent shadow-none text-[12.5px] font-normal focus:ring-0 p-0 pr-1 w-[130px] sm:w-[148px]">
                <SelectValue placeholder="Kecamatan" />
              </SelectTrigger>
              <SelectContent container={mapContainerRef.current} className="max-h-80 z-[9999]">
                <SelectItem value="all" className="text-[12.5px]">
                  Semua kecamatan ({KECAMATAN_LIST.length})
                </SelectItem>
                {KECAMATAN_LIST.map((k) => (
                  <SelectItem key={k.kode} value={k.kode} className="text-[12.5px]">
                    {k.kode} — {k.nama}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Row 2: Cloudflare Action Controls (Single horizontal scroll row on mobile, wraps cleanly on desktop) */}
        <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap max-w-full pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* Filter Popover Toggle */}
          <Button
            variant={
              filters.wilayah !== 'all' || filters.golongan !== 'all' || filters.status !== 'all' || filters.quality !== 'all' || onlyAnomaly
                ? 'default'
                : 'outline'
            }
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
            className="h-8 px-2.5 text-[12px] shrink-0"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filter</span>
            {(filters.wilayah !== 'all' || filters.golongan !== 'all' || filters.status !== 'all' || filters.quality !== 'all' || onlyAnomaly) && (
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
            )}
          </Button>

          {/* Mode Titik vs Klaster Toggle */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setUseCluster(!useCluster)}
            className="h-8 px-2.5 text-[12px] shrink-0"
            title={
              useCluster
                ? 'Mode Klaster aktif. Klik untuk beralih ke Mode Sebaran Titik'
                : 'Mode Sebaran Titik aktif. Klik untuk beralih ke Mode Klaster'
            }
          >
            <span className={`w-2 h-2 rounded-full ${useCluster ? 'bg-[#1368f6]' : 'bg-emerald-500'}`} />
            <span>{useCluster ? 'Klaster' : 'Titik sebaran'}</span>
          </Button>

          {/* Kamera Miring 3D Toggle */}
          <Button
            variant={isTilted ? 'default' : 'outline'}
            size="sm"
            onClick={() => setIsTilted(!isTilted)}
            className="h-8 px-2.5 text-[12px] shrink-0"
            title={isTilted ? 'Kembalikan ke kamera datar 2D standar' : 'Aktifkan kamera miring 3D'}
          >
            <Compass className={`w-3.5 h-3.5 transition-transform duration-500 ${isTilted ? 'rotate-45' : ''}`} />
            <span>{isTilted ? 'Kamera 3D' : 'Kamera 2D'}</span>
          </Button>

          {isTilted && mapEngine === 'maplibre' && (
            <Jelajah3D map={digitasiMap} bak={distribusi?.bak} tutupLegenda={() => setShowLegend(false)} />
          )}

          {/* Basemap Switcher */}
          <Select
            value={basemapKey}
            onValueChange={(val: any) => {
              setBasemapKey(val);
              try {
                localStorage.setItem('pdam_basemap_pref', val);
              } catch {}
            }}
          >
            <SelectTrigger className="h-8 px-2.5 rounded-lg border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[12px] font-normal w-40 sm:w-48 shrink-0">
              <Layers className="w-3.5 h-3.5 mr-1 text-[#52525b] dark:text-zinc-400 shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent container={mapContainerRef.current} className="z-[9999]">
              <SelectItem value="light">Abu-abu terang (Esri Canvas)</SelectItem>
              <SelectItem value="cerah">Peta cerah (Humaniter)</SelectItem>
              <SelectItem value="osm">OpenStreetMap (Standar)</SelectItem>
              <SelectItem value="google_hybrid">Citra satelit (Google Hybrid)</SelectItem>
              <SelectItem value="google_satellite">Citra satelit (Google Murni)</SelectItem>
              <SelectItem value="satellite">Citra satelit (Esri)</SelectItem>
              <SelectItem value="futuristik_light">Aero White GL</SelectItem>
              <SelectItem value="vektor">Peta vektor mandiri (GL)</SelectItem>
              <SelectItem value="dark">Mode gelap vektor</SelectItem>
              <SelectItem value="positron">Positron terang (OpenFreeMap)</SelectItem>
            </SelectContent>
          </Select>

          {/* QGIS Live Sync Control Group */}
          {user && !user.tamu && <div className="flex items-center bg-white dark:bg-zinc-900 border border-[#e4e4e7] dark:border-zinc-700 rounded-lg p-0.5 h-8 shrink-0">
            <button
              type="button"
              onClick={() => setQgisLayerActive(!qgisLayerActive)}
              className={`h-7 px-2.5 rounded-md flex items-center gap-1.5 text-[12px] transition-colors cursor-pointer ${
                qgisLayerActive
                  ? 'bg-[#f4f4f5] dark:bg-zinc-800 text-[#18181b] dark:text-zinc-100 font-medium'
                  : 'text-[#71717a] hover:text-[#18181b]'
              }`}
              title="Klik untuk tampilkan / sembunyikan jaringan pipa QGIS"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${qgisLayerActive ? 'bg-[#1368f6]' : 'bg-[#d4d4d8]'}`} />
              <span>QGIS pipa</span>
              {qgisStats.pipes > 0 && (
                <span className="text-[10.5px] text-[#71717a] tabular-nums">
                  {qgisStats.pipes}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => fetchQgisData(true)}
              disabled={qgisLoading}
              className="h-7 w-7 rounded-md flex items-center justify-center text-[#52525b] hover:text-[#18181b] hover:bg-[#f4f4f5] transition-colors cursor-pointer"
              title="Sinkronkan data dari file QGIS sekarang"
            >
              <RefreshCw className={`w-3 h-3 ${qgisLoading ? 'animate-spin text-[#1368f6]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setShowQgisModal(true)}
              className="h-7 w-7 rounded-md flex items-center justify-center text-[#52525b] hover:text-[#18181b] hover:bg-[#f4f4f5] transition-colors cursor-pointer"
              title="Pengaturan & Panduan QGIS Realtime"
            >
              <Radio className="w-3 h-3" />
            </button>
          </div>}

          {/* Toggle Titik Pelanggan */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowCustomerPoints(!showCustomerPoints)}
            className="h-8 px-2.5 text-[12px] shrink-0"
            title="Klik untuk tampilkan / sembunyikan lingkaran titik pelanggan"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${showCustomerPoints ? 'bg-[#1368f6]' : 'bg-[#d4d4d8]'}`} />
            <span>Titik pelanggan</span>
            <span className="rounded-full border border-dashed border-[#d4d4d8] dark:border-zinc-700 px-1.5 py-0 text-[10.5px] text-[#52525b] dark:text-zinc-300 tabular-nums">
              {filteredCustomers.length}
            </span>
          </Button>
        </div>
      </div>

      {/* ── Expandable Filter Modal/Card (Cloudflare Panel dengan Scroll Down) ── */}
      {showFilters && (
        <Card className="absolute top-[5.25rem] left-2.5 sm:left-3 z-30 w-80 max-h-[calc(100dvh-6.5rem)] rounded-xl border border-[#e5e7eb] dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-lg flex flex-col overflow-hidden">
          <CardContent className="p-4 space-y-3 overflow-y-auto flex-1 [scrollbar-width:thin]">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] dark:border-zinc-800 pb-2.5">
              <span className="font-semibold text-[13.5px] text-[#18181b] dark:text-zinc-100">
                Filter titik sebaran GIS
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  reset();
                  setOnlyAnomaly(false);
                }}
                className="h-6 px-2 text-[11.5px] text-[#71717a]"
              >
                Reset
              </Button>
            </div>

            {/* Quick Action Filter Buttons: Anomali batas & Titik dobel */}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={onlyAnomaly ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  const next = !onlyAnomaly;
                  setOnlyAnomaly(next);
                  if (next && filters.quality === 'colocation') {
                    update({ quality: 'all' });
                  }
                }}
                className="h-8 px-2 text-[11.5px] justify-between"
                title="Filter hanya pelanggan dengan anomali batas wilayah"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <AlertOctagon className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  <span className="truncate">Anomali</span>
                </span>
                <span className="rounded-full border border-dashed border-current/30 px-1.5 py-0 text-[10px] tabular-nums shrink-0">
                  {anomalyCount}
                </span>
              </Button>

              <Button
                variant={filters.quality === 'colocation' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setOnlyAnomaly(false);
                  update({ quality: filters.quality === 'colocation' ? 'all' : 'colocation' });
                }}
                className="h-8 px-2 text-[11.5px] justify-between"
                title="Filter pelanggan dengan koordinat sama di wilayah berbeda"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-purple-600 dark:text-purple-400" />
                  <span className="truncate">Titik dobel</span>
                </span>
                <span className="rounded-full border border-dashed border-current/30 px-1.5 py-0 text-[10px] tabular-nums shrink-0">
                  {colocationCount}
                </span>
              </Button>
            </div>

            {/* Filter Wilayah */}
            <div className="space-y-1">
              <label className="text-[12px] text-[#71717a]">
                Wilayah ({displayedWilayahList.length})
              </label>
              <Select
                value={filters.wilayah.includes(',') ? 'multiple' : filters.wilayah}
                onValueChange={(val) => update({ wilayah: val })}
              >
                <SelectTrigger className="h-8 text-[12.5px]">
                  <SelectValue placeholder="Semua wilayah">
                    {filters.wilayah.includes(',') ? `${selectedWilayahSet.size} wilayah terpilih` : undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent container={mapContainerRef.current} className="max-h-56 z-[9999]">
                  {filters.wilayah.includes(',') && (
                    <SelectItem value="multiple" disabled>
                      {selectedWilayahSet.size} wilayah terpilih
                    </SelectItem>
                  )}
                  <SelectItem value="all">
                    {selectedKecamatan === 'all'
                      ? `Semua wilayah (${displayedWilayahList.length})`
                      : `Semua wilayah Kec. ${selectedKecamatan} (${displayedWilayahList.length})`}
                  </SelectItem>
                  {displayedWilayahList.map((w: WilayahAcuan) => (
                    <SelectItem key={w.kode} value={w.kode}>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: safeColor(w.warna, '#3B6EA8') }}
                        />
                        <span>{w.kode} - {w.nama}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Golongan & Status Grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[12px] text-[#71717a]">
                  Golongan
                </label>
                <Select
                  value={filters.golongan}
                  onValueChange={(val) => update({ golongan: val })}
                >
                  <SelectTrigger className="h-8 text-[12.5px]">
                    <SelectValue placeholder="Semua" />
                  </SelectTrigger>
                  <SelectContent container={mapContainerRef.current} className="z-[9999]">
                    <SelectItem value="all">Semua golongan</SelectItem>
                    {availableGolongan.map((g) => {
                      const label = golonganLabelMap[g] || GOLONGAN_META[g]?.label || '';
                      return (
                        <SelectItem key={g} value={g}>
                          {g} {label && label !== g ? `(${label})` : ''}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#71717a]">
                  Status
                </label>
                <Select
                  value={filters.status}
                  onValueChange={(val) => update({ status: val })}
                >
                  <SelectTrigger className="h-8 text-[12.5px]">
                    <SelectValue placeholder="Semua" />
                  </SelectTrigger>
                  <SelectContent container={mapContainerRef.current} className="z-[9999]">
                    <SelectItem value="all">Semua status</SelectItem>
                    <SelectItem value="Aktif">Aktif</SelectItem>
                    <SelectItem value="Nonaktif">Nonaktif</SelectItem>
                    <SelectItem value="Putus">Putus</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Toggles */}
            <div className="pt-2 border-t border-[#e5e7eb] dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] text-[#18181b] dark:text-zinc-200">Perlu verifikasi (flag)</span>
                <Button
                  variant={filters.quality === 'flagged' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => update({ quality: filters.quality === 'flagged' ? 'all' : 'flagged' })}
                  className="h-6 px-2.5 text-[11.5px]"
                >
                  {filters.quality === 'flagged' ? 'Aktif' : 'Semua'}
                </Button>
              </div>

              {/* Opsi Layer Batas Wilayah & Skema Warna di dalam Filter */}
              <div className="pt-2 border-t border-[#e5e7eb] dark:border-zinc-800 space-y-2">
                {mapEngine === 'maplibre' && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] text-[#18181b] dark:text-zinc-200">Tampilkan batas wilayah</span>
                      <Button
                        variant={showBoundaries ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setShowBoundaries(!showBoundaries)}
                        className="h-6 px-2.5 text-[11.5px]"
                      >
                        {showBoundaries ? 'Aktif' : 'Nonaktif'}
                      </Button>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] text-[#18181b] dark:text-zinc-200">Skema warna titik</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setColorBy(colorBy === 'wilayah' ? 'status' : colorBy === 'status' ? 'distribusi' : colorBy === 'distribusi' ? 'spam' : 'wilayah')}
                        className="h-6 px-2.5 text-[11.5px]"
                      >
                        {colorBy === 'status' ? 'Status sambungan' : colorBy === 'distribusi' ? 'Status distribusi' : colorBy === 'spam' ? 'SPAM (perkiraan)' : 'Wilayah dekade'}
                      </Button>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] text-[#18181b] dark:text-zinc-200">Mesin peta (engine)</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const next = mapEngine === 'maplibre' ? 'leaflet' : 'maplibre';
                      setMapEngine(next);
                      try {
                        localStorage.setItem('pdam_map_engine', next);
                      } catch {}
                    }}
                    className="h-6 px-2.5 text-[11.5px]"
                  >
                    {mapEngine === 'maplibre' ? 'MapLibre GL' : 'Leaflet'}
                  </Button>
                </div>
              </div>

              {/* Tombol Sinkron Data Pelanggan di dalam Filter */}
              <div className="pt-2 border-t border-[#e5e7eb] dark:border-zinc-800">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    toast.info('Memeriksa pembaruan data pelanggan...');
                    try {
                      const res = await pdamService.syncFromCloud(true);
                      if (res.ok) {
                        toast.success(res.message || `Data pelanggan tersinkron (${res.count} titik).`);
                      } else {
                        toast.error(res.message || `Gagal sinkron dari server database. Menampilkan data lokal (${res.count} titik).`);
                      }
                    } catch (e: any) {
                      toast.error('Gagal sinkron: ' + e.message);
                    }
                  }}
                  className="w-full h-8 text-[12px] gap-1.5 justify-center"
                  title="Sinkronkan data pelanggan"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sinkron data</span>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Floating Right Action Buttons (Cloudflare Square-Rounded Controls) ── */}
      <div
        className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-20 flex flex-col gap-1.5"
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={toggleFullscreen}
          className="w-8.5 h-8.5 p-0 rounded-lg border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900"
          title={isFullscreen || isPseudoFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
        >
          {isFullscreen || isPseudoFullscreen ? (
            <Minimize2 className="w-4 h-4 text-[#18181b] dark:text-zinc-100" />
          ) : (
            <Maximize2 className="w-4 h-4 text-[#18181b] dark:text-zinc-100" />
          )}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={handleGeolocation}
          className="w-8.5 h-8.5 p-0 rounded-lg border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900"
          title="Lokasi GPS saya"
        >
          <Navigation className="w-4 h-4 text-[#18181b] dark:text-zinc-100" />
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={handleResetMap}
          className="w-8.5 h-8.5 p-0 rounded-lg border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900"
          title="Reset sudut pandang & filter"
        >
          <Compass className="w-4 h-4 text-[#52525b] dark:text-zinc-400" />
        </Button>

        <Button
          variant={showLegend ? 'default' : 'outline'}
          size="sm"
          onClick={() => setShowLegend(!showLegend)}
          className="w-8.5 h-8.5 p-0 rounded-lg"
          title="Tampilkan / sembunyikan legenda wilayah"
        >
          {showLegend ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </Button>

        {mapEngine === 'maplibre' && user?.role === 'admin' && !user.tamu && (
          <Button
            variant={digitasiPanelOpen ? 'default' : 'outline'}
            size="sm"
            onClick={() => ubahDigitasiPanel(!digitasiPanelOpen)}
            className={`hidden lg:inline-flex w-8.5 h-8.5 p-0 rounded-lg ${digitasiPanelOpen ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900'}`}
            title={digitasiPanelOpen ? 'Tutup digitasi' : 'Digitasi (gambar & ubah objek)'}
            aria-label="Digitasi"
          >
            <PenTool className={`w-4 h-4 ${digitasiPanelOpen ? '' : 'text-emerald-700 dark:text-emerald-400'}`} />
          </Button>
        )}
      </div>

      {/* ── Empty State Notice only if selected kecamatan has NO data ── */}
      {selectedKecamatan !== 'all' && kecamatanCustomers.length === 0 && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 bg-card border border-border rounded-lg p-4 shadow-lg max-w-md text-center space-y-2 animate-in fade-in">
          <div className="flex items-center justify-center gap-2 text-muted-foreground font-semibold text-xs">
            <Building2 className="w-4 h-4 text-primary" />
            <span>Kecamatan {selectedKecamatanObj?.nama || selectedKecamatan}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Belum ada data pelanggan untuk kecamatan ini. Silakan unggah file data di menu Pengaturan.
          </p>
        </div>
      )}

      {/* ── Slide-over Detail & Map View Drawer (Kumo Panel) ── */}
      {selectedCustomer && (
        <Card className="absolute top-2.5 right-12 sm:top-3 sm:right-14 bottom-3 z-30 w-[calc(100%-3.5rem)] max-w-sm rounded-lg border border-border bg-card shadow-xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-right-4">
          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between bg-muted/30">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor: safeColor(wilayahMap.get(selectedCustomer.kode_wilayah)?.warna, '#3B6EA8'),
                }}
              />
              <div>
                <span className="font-heading font-semibold text-xs sm:text-sm text-foreground block">
                  Detail Pelanggan
                </span>
                <span className="text-[10px] font-mono text-muted-foreground">
                  {selectedCustomer.kode_pelanggan}
                </span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                setSelectedCustomer(null);
                setLoadStreetView(false);
                setPulseActive(false);
                setPulsePosition(null);
              }}
              className="w-7 h-7 rounded-md text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {/* Spatial Anomaly Notice */}
            {selectedCustomer.spatial_anomaly && (
              <div className="p-3 rounded-md border border-red-500/25 bg-red-500/5 text-xs space-y-1.5">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-semibold">
                  <AlertOctagon className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Anomali Batas Wilayah Terdeteksi</span>
                </div>
                <p className="text-red-800 dark:text-red-200 leading-relaxed text-[11px]">
                  {selectedCustomer.spatial_anomaly}
                </p>
                <div className="text-[10px] text-red-600 dark:text-red-400 font-medium">
                  Rekomendasi: Koordinasikan dengan tim survei lapangan untuk penyesuaian kode wilayah acuan.
                </div>
              </div>
            )}

            {/* Co-location Anomaly Notice */}
            {selectedCustomer.colocation_anomaly && (
              <div className="p-3 rounded-md border border-purple-500/25 bg-purple-500/5 text-xs space-y-1.5">
                <div className="flex items-center gap-2 text-purple-700 dark:text-purple-300 font-semibold">
                  <MapPin className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>Titik Dobel Multi-Wilayah</span>
                </div>
                <p className="text-purple-800 dark:text-purple-200 leading-relaxed text-[11px]">
                  {selectedCustomer.colocation_anomaly}
                </p>
                <div className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">
                  Rekomendasi: Koordinat ini digunakan oleh lebih dari 1 wilayah berbeda. Verifikasi meteran fisik atau koreksi titik GPS di lapangan.
                </div>
              </div>
            )}

            {/* General Flag Notice */}
            {!selectedCustomer.spatial_anomaly && !selectedCustomer.colocation_anomaly && selectedCustomer.is_flagged && (
              <div className="p-3 rounded-md border border-amber-500/25 bg-amber-500/5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Data Bertanda (Perlu Verifikasi)</span>
                </div>
                <p className="text-[11px]">{selectedCustomer.flag_reasons.join(', ')}</p>
              </div>
            )}

            {/* Identity Card */}
            <div className="p-3 rounded-md bg-muted/35 border border-border space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-foreground">
                  {selectedCustomer.kode_pelanggan}
                </span>
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedCustomer.golongan}
                  </Badge>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      STATUS_CONNECTION_META[selectedCustomer.status_sambungan]?.badgeClass ||
                      'bg-muted text-muted-foreground'
                    }`}
                  >
                    {selectedCustomer.status_sambungan}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-mono uppercase text-muted-foreground">Nama Pelanggan</div>
                <div className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <span>{displayName(selectedCustomer.nama_pelanggan, user?.role)}</span>
                  {!userCanSeePII && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded-[4px] bg-muted text-muted-foreground font-mono border border-border">
                      UU PDP
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-mono uppercase text-muted-foreground">Alamat</div>
                <div className="text-xs text-foreground/90 leading-relaxed">
                  {displayAddress(selectedCustomer.alamat, user?.role)}
                </div>
              </div>
            </div>

            {(() => {
              const t = perkiraanPelanggan?.perKode.get(selectedCustomer.kode_pelanggan);
              if (!t) return null;
              return (
                <div className="p-2.5 rounded-md border border-border bg-card text-xs">
                  <div className="text-[10px] font-mono uppercase text-muted-foreground">Jaringan (perkiraan dari pipa terdekat)</div>
                  {t.status === 'jauh' ? (
                    <div className="mt-0.5 text-muted-foreground">Tidak ada pipa distribusi dalam {BATAS_TEMPEL_M} m.</div>
                  ) : (
                    <>
                      <div className="mt-0.5 font-semibold text-foreground">{kunciNama(t.spam) ? t.spam : 'SPAM belum didata'}</div>
                      <div className="text-muted-foreground">
                        {kunciNama(t.sumber) ? t.sumber : 'Sumber belum didata'}, {Math.round(t.jarak ?? 0)} m dari pipa{mapEngine === 'maplibre' ? ' (disorot di peta)' : ''}
                      </div>
                      {t.status === 'ragu' && <div className="mt-0.5 text-amber-600 dark:text-amber-400">Ragu: ada pipa SPAM lain yang hampir sama dekatnya.</div>}
                    </>
                  )}
                </div>
              );
            })()}

            {/* Coordinates Box */}
            <div className="p-2.5 rounded-md border border-border bg-card flex items-center justify-between">
              <div className="font-mono text-xs text-foreground">
                <span className="text-muted-foreground mr-1">GPS:</span>
                <span className="font-semibold">
                  {displayCoordinates(selectedCustomer.latitude, selectedCustomer.longitude, user?.role)}
                </span>
              </div>
              {userCanSeePII && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyCoords(selectedCustomer.latitude, selectedCustomer.longitude)}
                  className="h-6.5 px-2 text-[10px] rounded-md gap-1"
                >
                  {copiedCoords ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCoords ? 'Tersalin' : 'Salin'}</span>
                </Button>
              )}
            </div>

            {/* On-demand Street View (Fix S8: Coordinate Privacy) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  Pratinjau Citra Street View
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">WGS84</span>
              </div>

              {!userCanSeePII ? (
                <div className="p-4 rounded-md border border-border bg-muted/20 text-center space-y-1.5">
                  <ShieldCheck className="w-6 h-6 text-muted-foreground mx-auto" />
                  <p className="text-xs font-medium text-foreground">Pratinjau Dibatasi</p>
                  <p className="text-[11px] text-muted-foreground">
                    Sesuai UU Perlindungan Data Pribadi (UU PDP), citra visual hunian tidak dapat diakses langsung oleh peran Pimpinan.
                  </p>
                </div>
              ) : !loadStreetView ? (
                <div className="p-4 rounded-md border border-dashed border-border bg-muted/20 text-center space-y-2">
                  <div className="w-8 h-8 rounded-md bg-primary/10 text-primary flex items-center justify-center mx-auto border border-primary/20">
                    <Navigation className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-medium text-foreground">
                    Citra Jalan di Sekitar Lokasi Pelanggan
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Klik tombol di bawah untuk memuat pratinjau interaktif Google Street View.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setLoadStreetView(true)}
                    className="h-7.5 text-xs rounded-md border-primary/30 text-primary hover:bg-primary/10 gap-1.5"
                  >
                    <span>Muat Street View</span>
                  </Button>
                </div>
              ) : (
                <div className="relative w-full h-52 rounded-md border border-border overflow-hidden bg-slate-950">
                  <iframe
                    src={`https://maps.google.com/maps?layer=c&cbll=${selectedCustomer.latitude},${selectedCustomer.longitude}&cbp=12,0,0,0,0&output=svembed`}
                    width="100%"
                    height="100%"
                    style={{ border: 0 }}
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    title={`Street View ${selectedCustomer.kode_pelanggan}`}
                    className="absolute inset-0 w-full h-full"
                  />
                  <div className="absolute bottom-0 left-0 right-0 z-10 bg-black/75 px-3 py-1.5 flex items-center justify-between pointer-events-auto border-t border-white/10">
                    <span className="text-[10px] text-white/90 font-medium">Google Street View</span>
                    <a
                      href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${selectedCustomer.latitude},${selectedCustomer.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-sky-300 hover:text-sky-200 font-medium flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Tab Baru
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Technical Specifications */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-md border border-border bg-card">
                <span className="text-[10px] text-muted-foreground uppercase font-mono">Wilayah Acuan</span>
                <div className="font-semibold text-foreground truncate mt-0.5">
                  {selectedCustomer.nama_wilayah}
                </div>
                <div className="font-mono text-[10px] text-muted-foreground">
                  Kode: {selectedCustomer.kode_wilayah}
                </div>
              </div>

              <div className="p-2.5 rounded-md border border-border bg-card">
                <span className="text-[10px] text-muted-foreground uppercase font-mono">Kecamatan</span>
                <div className="font-semibold text-foreground mt-0.5">
                  {KECAMATAN_LIST.find((k) => k.kode === selectedCustomer.kode_kecamatan)?.nama || 'Praya Barat'}
                </div>
                <div className="font-mono text-[10px] text-muted-foreground">
                  Kode: {selectedCustomer.kode_kecamatan}
                </div>
              </div>

              <div className="p-2.5 rounded-md border border-border bg-card">
                <span className="text-[10px] text-muted-foreground uppercase font-mono flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-primary" />
                  Nomor Meter
                </span>
                <div className="font-mono font-medium text-foreground truncate mt-0.5">
                  {selectedCustomer.nomor_meter || '-'}
                </div>
              </div>

              <a
                href={`https://www.google.com/maps?q=${selectedCustomer.latitude},${selectedCustomer.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 rounded-md border border-primary/30 bg-primary/5 hover:bg-primary/10 hover:border-primary transition-all group block cursor-pointer"
                title="Buka lokasi koordinat titik pelanggan langsung di Google Maps"
              >
                <span className="text-[10px] text-primary uppercase font-mono flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-primary" />
                    Google Maps
                  </span>
                  <ExternalLink className="w-3 h-3 text-primary" />
                </span>
                <div className="font-semibold text-foreground text-xs mt-1 truncate">
                  Buka di Google Maps &rarr;
                </div>
                <div className="font-mono text-[9px] text-muted-foreground mt-0.5">
                  {selectedCustomer.latitude.toFixed(6)}, {selectedCustomer.longitude.toFixed(6)}
                </div>
              </a>
            </div>
          </div>

          {/* Drawer Actions */}
          <div className="p-3 border-t border-border bg-muted/30 flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (selectedCustomer) {
                  handleSelectCustomer(selectedCustomer);
                }
              }}
              className="flex-1 h-8 rounded-md text-xs gap-1.5"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Fokuskan Titik</span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setSelectedCustomer(null);
                setLoadStreetView(false);
                setPulseActive(false);
                setPulsePosition(null);
              }}
              className="h-8 px-4 rounded-md text-xs"
            >
              Tutup
            </Button>
          </div>
        </Card>
      )}

      {/* ── Interactive GIS Legend Card (Kumo Panel) ── */}
      {showLegend && !selectedCustomer && !digitasiPanelOpen && activeGisTool !== 'table' && (
        <Card className="absolute bottom-3 right-2.5 sm:bottom-5 sm:right-3 z-[25] w-72 sm:w-80 max-h-[380px] sm:max-h-[460px] rounded-lg border border-border bg-card shadow-lg flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-2">
          {/* Header with Tab Switcher */}
          <div className="px-3 py-2 border-b border-border flex items-center justify-between bg-muted/30 gap-1">
            <span className="font-heading font-semibold text-xs text-foreground shrink-0">
              Legenda GIS
            </span>
            {!user?.tamu && <div className="flex items-center bg-muted/70 rounded-md p-0.5 border border-border">
              <button
                type="button"
                onClick={() => setLegendTab('pipa')}
                className={`px-2 py-0.5 rounded-[4px] text-[10px] font-medium transition-all cursor-pointer ${
                  tabLegenda === 'pipa'
                    ? 'bg-card text-primary shadow-2xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Pipa
              </button>
              <button
                type="button"
                onClick={() => setLegendTab('valve')}
                className={`px-2 py-0.5 rounded-[4px] text-[10px] font-medium transition-all cursor-pointer ${
                  tabLegenda === 'valve'
                    ? 'bg-card text-primary shadow-2xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Valve
              </button>
              <button
                type="button"
                onClick={() => setLegendTab('wilayah')}
                className={`px-2 py-0.5 rounded-[4px] text-[10px] font-medium transition-all cursor-pointer ${
                  tabLegenda === 'wilayah'
                    ? 'bg-card text-primary shadow-2xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Wilayah
              </button>
            </div>}
          </div>

          {/* TAB 1: Jaringan pipa */}
          {tabLegenda === 'pipa' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
              {ringkasJaringan.ruas === 0 ? (
                <div className="p-3 text-center rounded-xl bg-muted/30 border border-dashed border-border/60">
                  <p className="text-[11px] text-muted-foreground">Belum ada data jaringan yang dimuat.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    {mapEngine === 'maplibre' ? (
                      <label className="flex items-center gap-2 font-medium text-foreground">
                        Warna
                        <select
                          value={warnaPipa}
                          onChange={(e) => setWarnaPipa(e.target.value as typeof warnaPipa)}
                          className="rounded-md border border-border bg-background px-1.5 py-1 text-xs text-foreground"
                        >
                          <option value="bawaan">Per diameter</option>
                          <option value="spam">Per SPAM</option>
                          <option value="sumber">Per sumber</option>
                          <option value="bahan">Per jenis pipa</option>
                        </select>
                      </label>
                    ) : (
                      <span className="font-medium text-foreground">Pipa per diameter</span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleJenisLayer('line')}
                      className="p-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer"
                      title={jenisTersembunyi('line') ? 'Tampilkan pipa di peta' : 'Sembunyikan pipa dari peta'}
                      aria-label={jenisTersembunyi('line') ? 'Tampilkan pipa di peta' : 'Sembunyikan pipa dari peta'}
                    >
                      {jenisTersembunyi('line') ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {sorotSumber !== null && (
                    <div className="flex items-start justify-between gap-2 rounded-md bg-amber-50 px-2 py-1.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                      <span>
                        Disorot: pipa bersumber <b>{sorotSumber}</b>
                        <br />
                        {ringkasJaringan.sorot.ruas.toLocaleString('id-ID')} ruas, {ringkasJaringan.sorot.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km
                      </span>
                      <button type="button" onClick={() => setSorotSumber(null)} aria-label="Matikan sorotan" className="px-1 font-semibold cursor-pointer">
                        ×
                      </button>
                    </div>
                  )}

                  <ul className="space-y-1">
                    {warnaPipa === 'bawaan' || mapEngine !== 'maplibre'
                      ? ([
                          { kelas: 'transmisi' as const, label: 'Transmisi', ket: 'Ø 200 mm ke atas', warna: '#E11D48', tebal: 3, d: ringkasJaringan.kelas.transmisi },
                          { kelas: 'distribusi' as const, label: 'Distribusi', ket: 'Ø di atas 90 sampai di bawah 200 mm', warna: '#2563EB', tebal: 2, d: ringkasJaringan.kelas.distribusi },
                          { kelas: 'retikulasi' as const, label: 'Retikulasi', ket: 'Ø 90 mm ke bawah', warna: '#0284C7', tebal: 1.3, d: ringkasJaringan.kelas.retikulasi },
                        ]).map((k) => {
                          const kunci = kunciBarisPipa('bawaan', k.kelas, '');
                          const warna = mapEngine === 'maplibre' ? warnaBaris[kunci] ?? k.warna : k.warna;
                          return (
                            <BarisLegendaJaringan
                              key={kunci}
                              simbol={<span className="w-5 rounded" style={{ backgroundColor: warna, height: k.tebal }} />}
                              label={k.label}
                              ket={k.ket}
                              nilai={
                                <>
                                  {k.d.ruas.toLocaleString('id-ID')} ruas
                                  <br />
                                  {k.d.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km
                                </>
                              }
                              warna={warna}
                              tersembunyi={barisSembunyi.has(kunci)}
                              onToggle={() => toggleBaris(kunci)}
                              onWarna={(w) => simpanWarnaBaris({ ...warnaBaris, [kunci]: w })}
                            />
                          );
                        })
                      : ringkasJaringan.legenda.map((b) => {
                          const kunci = kunciBarisPipa(warnaPipa, 'distribusi', b.label === LABEL_TANPA_DATA ? '' : b.label);
                          const warna = warnaBaris[kunci] ?? b.warna;
                          return (
                            <BarisLegendaJaringan
                              key={kunci}
                              simbol={<span className="h-[3px] w-5 rounded" style={{ backgroundColor: warna }} />}
                              label={b.label}
                              nilai={b.km.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' km'}
                              warna={warna}
                              tersembunyi={barisSembunyi.has(kunci)}
                              onToggle={() => toggleBaris(kunci)}
                              onWarna={(w) => simpanWarnaBaris({ ...warnaBaris, [kunci]: w })}
                            />
                          );
                        })}
                  </ul>
                  {mapEngine === 'maplibre' && (
                    <p className="text-[10px] text-muted-foreground">
                      Klik baris untuk menampilkan atau menyembunyikan, klik garis warnanya untuk mengganti warna.
                      {Object.keys(warnaBaris).length > 0 && (
                        <button type="button" onClick={() => simpanWarnaBaris({})} className="ml-1 text-primary hover:underline cursor-pointer">
                          Kembalikan warna awal
                        </button>
                      )}
                    </p>
                  )}

                  <p className="border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
                    Total {ringkasJaringan.ruas.toLocaleString('id-ID')} ruas, {ringkasJaringan.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km
                    <button type="button" onClick={() => setBukaAset(true)} className="ml-2 cursor-pointer font-medium text-primary hover:underline">
                      Ringkasan aset
                    </button>
                  </p>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowQgisModal(true)}
                className="inline-flex items-center gap-1 pt-1 text-[10px] text-primary hover:underline font-medium cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Tambah / Kelola File
              </button>
            </div>
          )}

          {/* TAB 2: Valve, reservoir, dan titik lain */}
          {tabLegenda === 'valve' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
              {ringkasJaringan.titik.length === 0 ? (
                <div className="p-3 text-center rounded-xl bg-muted/30 border border-dashed border-border/60">
                  <p className="text-[11px] text-muted-foreground">Belum ada data jaringan yang dimuat.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">Valve dan titik jaringan</span>
                    <button
                      type="button"
                      onClick={() => toggleJenisLayer('point')}
                      className="p-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer"
                      title={jenisTersembunyi('point') ? 'Tampilkan valve dan titik lain di peta' : 'Sembunyikan valve dan titik lain dari peta'}
                      aria-label={jenisTersembunyi('point') ? 'Tampilkan valve dan titik lain di peta' : 'Sembunyikan valve dan titik lain dari peta'}
                    >
                      {jenisTersembunyi('point') ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <ul className="space-y-1">
                    {ringkasJaringan.titik.map((t) => {
                      const kunci = kunciBarisTitik(t.kategori);
                      const warna = mapEngine === 'maplibre' ? warnaBaris[kunci] ?? t.warna : t.warna;
                      return (
                      <BarisLegendaJaringan
                        key={kunci}
                        label={t.label}
                        nilai={t.jumlah.toLocaleString('id-ID')}
                        warna={warna}
                        tersembunyi={barisSembunyi.has(kunci)}
                        onToggle={() => toggleBaris(kunci)}
                        onWarna={(w) => simpanWarnaBaris({ ...warnaBaris, [kunci]: w })}
                        simbol={t.kategori === 'reservoir' ? (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white shadow-xs" style={{ backgroundColor: warna }}>
                            <svg viewBox="0 0 32 32" width="13" height="13" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M6 11 16 5.5 26 11" />
                              <rect x="8" y="11" width="16" height="15" />
                              <rect x="8" y="18.5" width="16" height="7.5" fill="#fff" />
                            </svg>
                          </span>
                        ) : (
                          <span className="h-3 w-3 rounded-full border border-white shadow-xs" style={{ backgroundColor: warna }} />
                        )}
                      />
                      );
                    })}
                    {mapEngine === 'maplibre' && distribusiPeta && bakDiPeta.sumber.length + distribusiPeta.titikSumber.length > 0 && (
                      <li className={cn('flex items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-muted/60', !tampilTitikMaster && 'opacity-45')}>
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                          <i className="h-3 w-3 rounded-[3px] border-[1.5px] border-current" />
                        </span>
                        <button
                          type="button"
                          onClick={() => setTampilTitikMaster((v) => !v)}
                          aria-pressed={tampilTitikMaster}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-foreground">Bak dan sumber (Master Distribusi)</span>
                            <span className="block text-[10px] text-muted-foreground">Penanda dengan status pembacaan petugas</span>
                          </span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            {bakDiPeta.sumber.length + distribusiPeta.titikSumber.length}
                          </span>
                          {tampilTitikMaster ? <Eye className="h-3.5 w-3.5 shrink-0 text-primary" /> : <EyeOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                        </button>
                      </li>
                    )}
                  </ul>
                  <div className="border-t border-border/50 pt-1.5">
                    <p className="mb-1 font-medium text-foreground">Ukuran titik valve menurut diameter</p>
                    <ul className="space-y-0.5">
                      {UKURAN_VALVE.map((u) => (
                        <li key={u.r} className="flex items-center gap-2 text-muted-foreground">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                            <span className="rounded-full border border-white bg-[#D97706] shadow-xs" style={{ width: u.r * 2, height: u.r * 2 }} />
                          </span>
                          {u.label}
                        </li>
                      ))}
                      <li className="pl-7 text-[10px] text-muted-foreground">Valve tanpa diameter digambar seukuran 51–80 mm.</li>
                    </ul>
                  </div>
                  <p className="border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
                    Klik baris untuk menampilkan atau menyembunyikan, klik bulatan warnanya untuk mengganti warna. Klik titik reservoir atau BPT di peta untuk menyorot pipa yang bersumber darinya.
                  </p>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowQgisModal(true)}
                className="inline-flex items-center gap-1 pt-1 text-[10px] text-primary hover:underline font-medium cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Tambah / Kelola File
              </button>
            </div>
          )}

          {/* TAB 3: Wilayah Pelanggan */}
          {tabLegenda === 'wilayah' && (
            <>
              <div className="p-1.5 text-[10px] text-muted-foreground border-b border-border/50 bg-muted/10 font-mono px-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5 truncate">
                  <span>{selectedKecamatan === 'all' ? 'Wilayah' : `Kec. ${selectedKecamatan}`}:</span>
                  {selectedWilayahSet.size > 0 && (
                    <Badge variant="default" className="text-[9px] py-0 px-1.5 h-4 bg-primary text-primary-foreground font-semibold">
                      {selectedWilayahSet.size} Terpilih
                    </Badge>
                  )}
                </div>
                {selectedWilayahSet.size > 0 ? (
                  <button
                    onClick={() => update({ wilayah: 'all' })}
                    className="text-[10px] text-primary hover:underline font-sans cursor-pointer font-medium shrink-0"
                  >
                    Reset Filter
                  </button>
                ) : (
                  <Badge variant="outline" className="font-mono text-[9px] py-0 px-1 h-4 bg-background">
                    {displayedWilayahList.length} Wilayah
                  </Badge>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                {displayedWilayahList.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground font-mono">
                    Tidak ada data wilayah untuk kecamatan ini.
                  </div>
                ) : (
                  displayedWilayahList.map((w: WilayahAcuan) => {
                    const isSelected = selectedWilayahSet.has(w.kode);
                    const countInWilayah = pelangganList.filter((p: Pelanggan) => p.kode_wilayah === w.kode).length;

                    return (
                      <div
                        key={w.kode}
                        onClick={() => handleLegendClick(w.kode)}
                        className={`flex items-center justify-between p-1.5 rounded-lg cursor-pointer text-xs transition-colors border ${
                          isSelected
                            ? 'bg-primary/10 border-primary/40 font-semibold text-primary shadow-2xs'
                            : 'hover:bg-muted/60 border-transparent text-foreground'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs"
                            style={{ backgroundColor: safeColor(w.warna, '#3B6EA8') }}
                          />
                          <span className="font-mono text-[11px]">{w.kode}</span>
                          <span className="text-[11px] truncate">{w.nama}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {countInWilayah}
                          </span>
                          {isSelected && (
                            <Check className="w-3 h-3 text-primary shrink-0" />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </Card>
      )}

      {mapEngine === 'maplibre' && colorBy === 'spam' && activeGisTool !== 'table' && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-1.5rem)] rounded-xl border border-[#e5e7eb] dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[#18181b] dark:text-zinc-100">
          <span className="font-medium">SPAM pelanggan (perkiraan dari pipa terdekat)</span>
          {perkiraanPelanggan ? (
            <>
              {perkiraanPelanggan.legenda.map((s) => (
                <span key={s.nama} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <i className="h-2 w-2 rounded-full" style={{ background: s.warna }} />
                  {s.nama}
                  <b className="font-medium tabular-nums">{angka(s.jumlah, 0)}</b>
                </span>
              ))}
              {[
                { label: 'SPAM pipa belum didata', warna: WARNA_TANPA_DATA, n: perkiraanPelanggan.hitung.tanpaSpam },
                { label: `Jauh dari jaringan (lebih dari ${BATAS_TEMPEL_M} m)`, warna: WARNA_JAUH, n: perkiraanPelanggan.hitung.jauh },
              ].filter((b) => b.n > 0).map((b) => (
                <span key={b.label} className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#71717a] dark:text-zinc-400">
                  <i className="h-2 w-2 rounded-full" style={{ background: b.warna }} />
                  {b.label}
                  <b className="font-medium tabular-nums">{angka(b.n, 0)}</b>
                </span>
              ))}
              {perkiraanPelanggan.hitung.ragu > 0 && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#71717a] dark:text-zinc-400">
                  <i className="h-2.5 w-2.5 rounded-full border-2 border-amber-500" />
                  Tepi kuning: ragu, dekat pipa SPAM lain
                  <b className="font-medium tabular-nums">{angka(perkiraanPelanggan.hitung.ragu, 0)}</b>
                </span>
              )}
            </>
          ) : (
            <span className="text-[#71717a] dark:text-zinc-400">Butuh lapisan jaringan pipa dan titik pelanggan</span>
          )}
        </div>
      )}

      {mapEngine === 'maplibre' && colorBy !== 'spam' && activeGisTool !== 'table' && (colorBy === 'distribusi' || (distribusiPeta && bakDiPeta.sumber.length + distribusiPeta.titikSumber.length > 0)) && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-1.5rem)] rounded-xl border border-[#e5e7eb] dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] text-[#18181b] dark:text-zinc-100">
          {colorBy === 'distribusi' && (
            <>
              <span className="font-medium">Status distribusi</span>
              {distribusiPeta ? (
                <>
                  {(['terganggu', 'waspada', 'normal'] as Tingkat[]).map((t) => (
                    <span key={t} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <i className="h-2 w-2 rounded-full" style={{ background: TINGKAT_WARNA[t] }} />
                      {TINGKAT_LABEL[t]}
                      <b className="font-medium tabular-nums">{angka(distribusiPeta.jumlah[t], 0)}</b>
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#71717a] dark:text-zinc-400">
                    <i className="h-2 w-2 rounded-full" style={{ background: WARNA_LUAR_ZONA }} />
                    {distribusiPerkiraan ? 'Belum ada bak yang dipantau' : 'Di luar zona'}
                    <b className="font-medium tabular-nums">{angka(distribusiPeta.jumlah.luar - (distribusiPerkiraan?.total ?? 0) - (distribusiPerkiraan?.jauh ?? 0), 0)}</b>
                  </span>
                  {distribusiPerkiraan && distribusiPerkiraan.jauh > 0 && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#71717a] dark:text-zinc-400">
                      <i className="h-2 w-2 rounded-full" style={{ background: WARNA_LUAR_ZONA }} />
                      Jauh dari jaringan
                      <b className="font-medium tabular-nums">{angka(distribusiPerkiraan.jauh, 0)}</b>
                    </span>
                  )}
                  {distribusiPerkiraan && distribusiPerkiraan.total > 0 && (
                    <span className="whitespace-nowrap text-[#71717a] dark:text-zinc-400">
                      {angka(distribusiPerkiraan.total, 0)} perkiraan dari pipa terdekat{distribusiPerkiraan.ragu > 0 ? `, ${angka(distribusiPerkiraan.ragu, 0)} ragu` : ''}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[#71717a] dark:text-zinc-400">Data distribusi belum tersedia</span>
              )}
            </>
          )}
          {distribusiPeta && bakDiPeta.sumber.length + distribusiPeta.titikSumber.length > 0 && (
            <span className={cn('inline-flex items-center gap-x-4 whitespace-nowrap', colorBy === 'distribusi' && 'border-l border-[#e5e7eb] pl-5 dark:border-zinc-700')}>
              <span className="inline-flex items-center gap-1.5">
                <i className="h-3 w-3 rounded-full border-[1.5px] border-current" />
                Sumber air
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="h-3 w-3 rounded-[3px] border-[1.5px] border-current" />
                Bak
              </span>
              <span className="text-[#71717a] dark:text-zinc-400">Warna penanda mengikuti statusnya</span>
            </span>
          )}
        </div>
      )}

      {mapEngine === 'maplibre' && valveDipilih && distribusi && (
        <PanelValvePeta
          dipilih={valveDipilih}
          valve={valveMaster}
          state={distribusi}
          jumlahPerWilayah={jumlahPerWilayah}
          namaWilayah={namaWilayah}
          bolehIsi={can('distribusi') && can('in_valve') && valveMaster !== null && bolehIsiBak(valveMaster.bakId)}
          bolehMaster={can('master')}
          onAndai={setAndaiValve}
          onTutup={() => setValveDipilih(null)}
          onTersimpan={muatDistribusi}
        />
      )}

      <RingkasanAset buka={bukaAset} onTutup={() => setBukaAset(false)} data={aset} pelanggan={perkiraanPelanggan?.hitung ?? null} />

      {/* ── Viewport Peta Utama: MapLibre GL (Default) atau Leaflet (Fallback Flag) ── */}
      {mapEngine === 'maplibre' ? (
        <div className="relative w-full h-full overflow-hidden">
          <MapLibrePrimaryMap
            allCustomers={pelangganList}
            filteredCustomers={filteredCustomers}
            wilayahMap={wilayahMap}
            displayedWilayahList={displayedWilayahList}
            selectedKecamatan={selectedKecamatan}
            filters={filters}
            onlyAnomaly={onlyAnomaly}
            userRole={user?.role}
            basemapKey={basemapKey}
            maxNativeZoom={BASEMAPS[basemapKey].maxNativeZoom}
            useCluster={useCluster}
            colorBy={warnaEfektif}
            distribusiPelanggan={warnaEfektif === 'distribusi' ? warnaPelangganDistribusi : undefined}
            spamPelanggan={warnaEfektif === 'spam' ? perkiraanPelanggan?.warna : undefined}
            tautanPelanggan={tautanPelanggan}
            sumber={tampilTitikMaster ? bakDiPeta.sumber : undefined}
            statusReservoir={bakDiPeta.reservoir}
            titikSumber={tampilTitikMaster ? distribusiPeta?.titikSumber : undefined}
            barisSembunyi={barisSembunyi}
            warnaBaris={warnaBaris}
            warnaPipa={warnaPipa}
            sorotSumber={sorotSumber}
            onSorotSumber={handleSorotSumber}
            onKlikValve={setValveDipilih}
            isTilted={isTilted}
            showCustomerPoints={showCustomerPoints}
            showBoundaries={showBoundaries}
            qgisLayerActive={qgisMapActive}
            qgisData={qgisMapData}
            hiddenLayers={hiddenLayers}
            layerColors={layerColors}
            layerSettings={user?.role === 'admin' && !user.tamu ? layerSettings : DEFAULT_LAYER_SETTINGS}
            targetPoint={targetPoint}
            targetZoom={targetZoom}
            pulsePosition={pulsePosition}
            pulseActive={pulseActive}
            selectedCustomer={selectedCustomer}
            onSelectCustomer={handleKlikTitik}
            getFeatureLayerKey={getFeatureLayerKey}
            onMapReady={setDigitasiMap}
            onFeatureClick={user?.role === 'admin' && !user.tamu && !activeGisTool ? handleGisFeatureClick : undefined}
            getAreaCustomerCount={user?.role === 'admin' && !user.tamu ? getAreaCustomerCount : undefined}
            suppressGisPopups={digitasiEditMode || activeGisTool === 'measure' || activeGisTool === 'impact'}
          />
          {user?.role === 'admin' && !user.tamu && (
            <>
              <AlatGisDock activeTool={activeGisTool} onSelect={pilihAlatGis} />
              {activeGisTool === 'measure' && (
                <MeasureTool map={digitasiMap} onClose={tutupAlatGis} />
              )}
              {activeGisTool === 'layer' && (
                <LayerManagerPanel
                  settings={layerSettings}
                  visible={visibleLayerGroups}
                  basemaps={BASEMAPS}
                  basemapKey={basemapKey}
                  onClose={tutupAlatGis}
                  onMove={moveLayerGroup}
                  onOpacityChange={changeLayerOpacity}
                  onVisibilityChange={handleLayerVisibilityChange}
                  onBasemapChange={changeBasemap}
                  onReset={resetLayerManager}
                />
              )}
              {activeGisTool === 'table' && (
                <AttributeTablePanel
                  open
                  features={qgisFeatureList}
                  customers={filteredCustomers}
                  map={digitasiMap}
                  onClose={tutupAlatGis}
                  onLihatPelangganArea={setAreaPelanggan}
                  onReload={reloadQgisForTable}
                />
              )}
              {(activeGisTool === 'impact' || activeGisTool === 'print') && (
                <ImpactAnalysisPanel
                  open={activeGisTool === 'impact'}
                  map={digitasiMap}
                  features={qgisFeatureList}
                  customers={pelangganList}
                  customerPipeIds={pipaPelanggan}
                  onClose={tutupAlatGis}
                  onPrint={(title) => {
                    setPrintPrefill({ title, subtitle: 'Hasil analisis jaringan' });
                    setActiveGisTool('print');
                  }}
                />
              )}
              {activeGisTool === 'print' && (
                <PrintLayoutDialog
                  map={digitasiMap}
                  authorName={user?.name}
                  getLegendItems={getPrintLegendItems}
                  legendCustomers={filteredCustomers}
                  basemapKey={basemapKey}
                  basemapOptions={OPSI_BASEMAP_CETAK}
                  onBasemapChange={changeBasemap}
                  onClose={tutupAlatGis}
                  initialTitle={printPrefill?.title}
                  initialSubtitle={printPrefill?.subtitle}
                />
              )}
            </>
          )}
          {user?.role === 'admin' && !user.tamu ? (
            <DigitasiPanel
              map={digitasiMap}
              features={qgisFeatureList}
              featureClick={digitasiFeature}
              onFeatureClickHandled={() => setDigitasiFeature(null)}
              pelanggan={filteredCustomers}
              semuaPelanggan={pelangganList}
              customerFilterLabel={filterPelanggan}
              wilayah={wilayahList}
              valves={(distribusi?.valves ?? []).map((item: any) => ({ id: item.id, nama: item.nama_aksesoris || item.nama }))}
              bak={(distribusi?.bak ?? []).map((item: any) => ({ id: item.id, nama: item.nama_bak || item.nama }))}
              onReload={reloadQgisForTable}
              onEditModeChange={setDigitasiEditMode}
              forceDisableTools={activeGisTool !== null}
              open={digitasiPanelOpen}
              onPanelOpenChange={ubahDigitasiPanel}
            />
          ) : null}
          {user?.role === 'admin' && !user.tamu && areaPelanggan ? (
            <PelangganAreaPanel
              sumber={{ type: 'area', ...areaPelanggan }}
              onClose={() => setAreaPelanggan(null)}
              onSelectCustomer={(customer) => {
                const point: [number, number] = [Number(customer.longitude), Number(customer.latitude)];
                if (!point.every(Number.isFinite)) return;
                setTargetPoint(point);
                setTargetZoom(18);
              }}
            />
          ) : null}
        </div>
      ) : (
        <div
          className="w-full h-full overflow-hidden"
          style={{ perspective: isTilted ? '1400px' : 'none' }}
        >
          <div className={`w-full h-full ${isTilted ? 'gis-3d-tilted' : 'gis-2d-normal'}`}>
            <MapContainer
              center={CENTER_PRAYA_BARAT}
              zoom={DEFAULT_ZOOM}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              maxBounds={LOMBOK_BOUNDS}
              maxBoundsViscosity={1.0}
              scrollWheelZoom={true}
              className="w-full h-full"
              zoomControl={false}
            >
              {basemapKey !== 'vektor' &&
                basemapKey !== 'futuristik_light' &&
                basemapKey !== 'positron' &&
                basemapKey !== 'dark' && (
                <TileLayer
                  key={basemapKey}
                  attribution={(BASEMAPS[basemapKey] || BASEMAPS.light).attribution}
                  url={(BASEMAPS[basemapKey] || BASEMAPS.light).url}
                  subdomains={(BASEMAPS[basemapKey] as any)?.subdomains || 'abc'}
                  maxZoom={MAX_ZOOM}
                  maxNativeZoom={BASEMAPS[basemapKey].maxNativeZoom}
                />
              )}

              <MapLibreLayer
                active={
                  basemapKey === 'futuristik_light' ||
                  basemapKey === 'vektor' ||
                  basemapKey === 'positron' ||
                  basemapKey === 'dark'
                }
                style={
                  basemapKey === 'futuristik_light'
                    ? 'futuristik_light'
                    : basemapKey === 'dark'
                    ? 'https://tiles.openfreemap.org/styles/dark'
                    : basemapKey === 'vektor'
                    ? 'vektor'
                    : 'https://tiles.openfreemap.org/styles/positron'
                }
              />
              <MapController targetPoint={targetPoint} zoomLevel={targetZoom} />
              <PulseOverlay position={pulsePosition} active={pulseActive} />

              {/* ── QGIS Realtime Pipeline & Accessories Layer ── */}
              <QgisVectorLayer
                active={qgisMapActive}
                data={qgisMapData}
                hiddenLayers={hiddenLayers}
                layerColors={layerColors}
                sorotSumber={sorotSumber}
              />

              {showCustomerPoints && (
                <CustomerClusterLayer
                  customers={filteredCustomers}
                  totalCount={pelangganList.length}
                  wilayahMap={wilayahMap}
                  userRole={user?.role}
                  onSelectCustomer={handleKlikTitik}
                  useCluster={useCluster}
                />
              )}
            </MapContainer>
          </div>
        </div>
      )}

      {/* ── Modal Dialog: QGIS Realtime Hub ── */}
      <Dialog open={Boolean(user && !user.tamu && showQgisModal)} onOpenChange={setShowQgisModal}>
        <DialogContent className="sm:max-w-lg rounded-2xl border-border bg-card p-6 shadow-2xl">
          <DialogHeader className="space-y-1.5 pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Radio className="w-5 h-5 animate-pulse" />
              </span>
              <div>
                <DialogTitle className="text-base font-bold font-heading text-foreground">
                  QGIS Realtime Sync
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Sinkronisasi live data pipa & aksesoris langsung dari software QGIS kantor
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Connection Status Card */}
            <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                  <span className="font-semibold text-foreground">Status Terkoneksi</span>
                </div>
                <Badge variant="outline" className="text-[10px] font-mono border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300">
                  {qgisAutoSync ? 'Auto-Sync Aktif' : 'Manual Sync'}
                </Badge>
              </div>

              <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                <span>Folder File Target:</span>
                <span className="font-mono text-foreground font-medium bg-background/80 px-2 py-0.5 rounded border border-border">
                  public/qgis/jaringan_pipa.geojson
                </span>
              </div>

              <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                <span>Terakhir Sinkron:</span>
                <span className="font-mono text-foreground font-medium">{qgisLastSyncTime || 'Baru saja'}</span>
              </div>
            </div>

            {/* Live Stats */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-3 rounded-xl border border-border bg-muted/40 text-center">
                <span className="text-[10px] uppercase font-mono text-muted-foreground block">Pipa Terdeteksi</span>
                <span className="text-lg font-bold font-mono text-blue-600 dark:text-blue-400">{qgisStats.pipes}</span>
                <span className="text-[9px] text-muted-foreground block">Jalur Vektor</span>
              </div>
              <div className="p-3 rounded-xl border border-border bg-muted/40 text-center">
                <span className="text-[10px] uppercase font-mono text-muted-foreground block">Aksesoris/Valve</span>
                <span className="text-lg font-bold font-mono text-amber-600 dark:text-amber-400">{qgisStats.valves}</span>
                <span className="text-[9px] text-muted-foreground block">Titik Katup</span>
              </div>
              <div className="p-3 rounded-xl border border-border bg-muted/40 text-center">
                <span className="text-[10px] uppercase font-mono text-muted-foreground block">Zona DMA</span>
                <span className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">{qgisStats.dma}</span>
                <span className="text-[9px] text-muted-foreground block">Poligon Wilayah</span>
              </div>
            </div>

            {/* Toggle Realtime Auto-Sync */}
            <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-background">
              <div>
                <span className="font-semibold text-foreground block">Auto-Sync Setiap 5 Detik</span>
                <span className="text-[11px] text-muted-foreground">
                  Peta otomatis diperbarui saat Anda menekan Ctrl+S di QGIS
                </span>
              </div>
              <Switch checked={qgisAutoSync} onCheckedChange={setQgisAutoSync} />
            </div>

            {/* Drag & Drop Alternative File */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  handleProcessGeoJsonFiles(e.dataTransfer.files);
                }
              }}
              className="p-4 border-2 border-dashed border-border rounded-xl text-center bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer"
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.multiple = true;
                input.accept = '.geojson,.json';
                input.onchange = (e: any) => {
                  if (e.target?.files && e.target.files.length > 0) {
                    handleProcessGeoJsonFiles(e.target.files);
                  }
                };
                input.click();
              }}
            >
              <UploadCloud className="w-6 h-6 mx-auto text-blue-500 mb-1.5" />
              <span className="font-semibold text-foreground block">Unggah Layer GeoJSON (Bisa Pilih Banyak File)</span>
              <span className="text-[11px] text-muted-foreground block mb-2">
                Pilih atau drag file <code className="text-primary font-mono font-semibold">existing.geojson</code>, <code className="text-amber-500 font-mono font-semibold">valve.geojson</code>, <code className="text-sky-500 font-mono font-semibold">airvalve.geojson</code> sekaligus. Sistem otomatis menggabungkan seluruh layer dan menyimpannya ke server database!
              </span>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-primary/10 text-primary text-[10px] font-semibold hover:bg-primary/20 transition-colors">
                <Plus className="w-3 h-3" /> Pilih File GeoJSON (Multi-Layer)
              </div>
            </div>

            {/* Daftar File Layer Aktif & Opsi Hapus per File */}
            {uploadedLayers.length > 0 && (
              <div className="p-3 rounded-xl border border-border bg-card space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground flex items-center gap-1.5 text-xs">
                    <Layers className="w-3.5 h-3.5 text-primary" />
                    File Layer Aktif ({uploadedLayers.length})
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (window.confirm('Bersihkan semua layer kustom dan muat ulang dari server?')) {
                        handleClearCustomLayers();
                      }
                    }}
                    className="h-6 text-[10px] text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 gap-1 px-2 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset Semua Layer</span>
                  </Button>
                </div>

                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {uploadedLayers.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-muted/30 border border-border/60 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {l.geomType === 'line' ? (
                          <div className="w-3.5 h-1 rounded-full shrink-0" style={{ backgroundColor: l.color }} />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full shrink-0 border border-white" style={{ backgroundColor: l.color }} />
                        )}
                        <span className="font-mono text-[11px] font-semibold truncate text-foreground">
                          {l.name}
                        </span>
                        <span className="text-[10px] text-muted-foreground truncate">
                          • {l.count} fitur ({l.category})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Hapus file "${l.name}" dari peta?`)) {
                            handleDeleteLayer(l.id, l.name);
                          }
                        }}
                        className="p-1 rounded text-muted-foreground/50 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                        title={`Hapus file layer ${l.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3 Step Guide */}
            <div className="p-3.5 rounded-xl border border-border bg-muted/30 space-y-2">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-blue-500" />
                Cara Hubungkan dari QGIS Kantor (3 Langkah):
              </span>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-muted-foreground leading-relaxed">
                <li>Buka proyek QGIS di komputer atau server kantor Anda.</li>
                <li>Klik kanan layer pipa ➔ <strong>Export</strong> ➔ <strong>Save Features As GeoJSON</strong> ke folder: <code className="text-primary font-mono text-[10px]">public/qgis/jaringan_pipa.geojson</code> (CRS: <strong>EPSG:4326</strong>).</li>
                <li>Selesai! Selanjutnya tiap Anda edit di QGIS dan tekan <strong>Ctrl + S</strong>, peta di web ini otomatis berubah detik itu juga.</li>
              </ol>
            </div>
          </div>

          <div className="pt-3 border-t border-border flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowQgisModal(false)}
              className="text-xs rounded-xl"
            >
              Tutup
            </Button>
            <Button
              size="sm"
              onClick={() => fetchQgisData(true)}
              disabled={qgisLoading}
              className="text-xs rounded-xl gap-1.5 bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${qgisLoading ? 'animate-spin' : ''}`} />
              <span>Sinkronkan Sekarang</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(user && !user.tamu && showReplaceConfirm)} onOpenChange={(open) => {
        setShowReplaceConfirm(open);
        if (!open) setReplacePayload(null);
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ganti seluruh data jaringan?</AlertDialogTitle>
            <AlertDialogDescription>
              Ini akan mengganti SELURUH pipa dan aksesoris di database, termasuk hasil digitasi dan editan QGIS. Lanjutkan?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setReplacePayload(null)}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const payload = replacePayload;
                setShowReplaceConfirm(false);
                setReplacePayload(null);
                if (!payload) return;
                try {
                  const response = await fetch('/api/gis/pipa?ganti=1', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                  });
                  const result = await response.json().catch(() => ({}));
                  if (!response.ok) {
                    toast.error(`Gagal menyimpan ke database: ${result.error || `kode ${response.status}`}. Data hanya tampil di perangkat ini.`, { duration: 10000 });
                    return;
                  }
                  toast.success(`Tersinkron ke server database (${result.savedCount || 0} fitur).`);
                  if (Array.isArray(result.kodeGanda) && result.kodeGanda.length > 0) {
                    toast.warning(`Kode dipakai lebih dari satu titik: ${result.kodeGanda.join(', ')}`, { duration: 10000 });
                  }
                  await fetchQgisData(true);
                } catch {
                  toast.error('Gagal menyimpan ke database. Data hanya tampil di perangkat ini.', { duration: 10000 });
                }
              }}
            >
              Ya, ganti seluruh data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
