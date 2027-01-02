import React, { useEffect, useRef, useMemo, useCallback, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Pelanggan, WilayahAcuan, UserRole } from '@/types/pdam';
import { KECAMATAN_BOUNDS, KECAMATAN_LIST } from '@/services/pdamDataService';
import { escapeHtml, safeColor } from '@/lib/escape';
import { displayName, displayAddress } from '@/lib/privacy';
import { futuristicLightMapStyle } from '@/lib/futuristicLightMapStyle';
import { lombokTengahStyle } from '@/lib/lombokTengahStyle';
import { WARNA_LUAR_ZONA } from '@/lib/distribusi';
import {
  AREA_LAYER_TYPES,
  applyLayerSettingsToMap,
  type BaseLayerVisibility,
  DEFAULT_LAYER_SETTINGS,
  LAYER_HIDDEN_KEYS,
  type LayerSettings,
} from '@/lib/layerManager';
import {
  type ModeWarnaPipa,
  WARNA_TANPA_DATA,
  bahanPipa,
  kelasPipa,
  kunciBarisPipa,
  kunciBarisTitik,
  kunciNama,
  petaWarna,
  sumberCocok,
} from '@/lib/jaringan';

// Gunakan worker mandiri di /maplibre-gl-worker.js (folder public) agar:
// 1. Saat mode dev, Vite tidak menyuntikkan /@vite/client (yang memakai `document` dan membuat worker mati).
// 2. Saat mode production (build Vercel), file worker selalu tersedia (tidak 404).
try {
  maplibregl.setWorkerUrl('/maplibre-gl-worker.js');
  maplibregl.prewarm();
} catch {}

// Kanvas sementara hanya untuk daftar kecil. WebGL tetap memuat seluruh titik.
const MAX_INSTANT_CANVAS_POINTS = 5000;
const EMPTY_FEATURE_COLLECTION = {
  type: 'FeatureCollection' as const,
  features: [],
};

export interface MapPerformanceMetrics {
  engine: 'MapLibre GL (WebGL GPU)' | 'Leaflet (Canvas/DOM)';
  renderTimeMs: number;
  filterTimeMs: number;
  fps: number;
  activePoints: number;
  totalPoints: number;
  webglPayloadKb: number;
  fullPayloadKb: number;
  memorySavedPct: number;
}

export type ModeWarnaTitik = 'wilayah' | 'status' | 'distribusi' | 'spam';
const WARNA_RAGU = '#F59E0B';

export interface MapLibrePrimaryMapProps {
  allCustomers: Pelanggan[];
  filteredCustomers: Pelanggan[];
  wilayahMap: Map<string, WilayahAcuan>;
  displayedWilayahList: WilayahAcuan[];
  selectedKecamatan: string;
  filters: {
    wilayah: string;
    golongan: string;
    status: string;
    quality: string;
  };
  onlyAnomaly: boolean;
  userRole?: UserRole;
  basemapKey: string;
  maxNativeZoom: number;
  useCluster: boolean;
  colorBy: ModeWarnaTitik;
  /** Warna SPAM perkiraan per kode pelanggan (dari pipa terdekat), untuk mode warna 'spam'. */
  spamPelanggan?: Map<string, { warna: string; ragu: boolean }> | null;
  /** Pipa terdekat pelanggan terpilih dan garis dari rumah ke pipa itu. */
  tautanPelanggan?: { dari: [number, number]; ke: [number, number]; pipa: number[][] } | null;
  /** kode wilayah -> warna status distribusi; wilayah di luar zona tidak ada di sini. */
  distribusiWarna?: Map<string, string> | null;
  /** kode pelanggan -> warna status perkiraan (dari pipa terdekat), untuk pelanggan yang wilayahnya di luar zona. */
  distribusiPelanggan?: Map<string, string> | null;
  /** Titik sumber (bak) yang ditampilkan sebagai penanda. */
  sumber?: { lat: number; lng: number; nama: string; warna: string; html: string }[];
  /** Sumber air (mata air, sumur, intake) yang mengisi bak; penandanya bulat dengan ikon tetes. */
  titikSumber?: { lat: number; lng: number; nama: string; warna: string; html: string }[];
  /** Dasar pewarnaan pipa jaringan. */
  warnaPipa?: ModeWarnaPipa;
  /** Nama reservoir atau BPT yang pipanya sedang disorot. */
  sorotSumber?: string | null;
  /** Dipanggil saat titik reservoir atau BPT diklik. */
  onSorotSumber?: (nama: string) => void;
  /** Dipanggil saat titik valve jaringan diklik, dengan kode dan namanya dari berkas. */
  onKlikValve?: (valve: { kode: string; nama: string }) => void;
  /** Baris legenda jaringan yang disembunyikan (kunci dari kunciBarisPipa / kunciBarisTitik). */
  barisSembunyi?: Set<string>;
  /** Warna pilihan pengguna per baris legenda jaringan. */
  warnaBaris?: Record<string, string>;
  /** Status bak Distribusi per titik reservoir, dengan kunci kunciNama(nama reservoir). */
  statusReservoir?: Map<string, { warna: string; html: string }>;
  isTilted: boolean;
  showCustomerPoints: boolean;
  showBoundaries: boolean;
  qgisLayerActive: boolean;
  qgisData: any;
  hiddenLayers: Set<string>;
  layerColors: Record<string, string>;
  layerSettings?: LayerSettings;
  targetPoint: [number, number] | null;
  targetZoom: number;
  pulsePosition: [number, number] | null;
  pulseActive: boolean;
  selectedCustomer: Pelanggan | null;
  onSelectCustomer: (c: Pelanggan) => void;
  onMetricsUpdate?: (metrics: MapPerformanceMetrics) => void;
  getFeatureLayerKey: (feature: any) => string;
  onMapReady?: (map: maplibregl.Map | null) => void;
  onFeatureClick?: (feature: any) => void;
  getAreaCustomerCount?: (areaId: number) => Promise<number>;
  suppressGisPopups?: boolean;
}

// Strict boundary for Pulau Lombok, NTB in MapLibre [ [west, south], [east, north] ] ([lng, lat])
const LOMBOK_ML_BOUNDS: [[number, number], [number, number]] = [
  [115.82, -9.12], // Barat Daya [lng, lat]
  [116.75, -8.18], // Timur Laut [lng, lat]
];

const DEFAULT_CENTER_LNGLAT: [number, number] = [116.2051, -8.7892]; // Praya Barat [lng, lat]

/**
 * Konversi aman dari standar aplikasi [lat, lng] ke standar MapLibre GeoJSON [lng, lat].
 * Dilengkapi auto-guard: jika lat/lng tidak sengaja tertukar (misal lat = 116.2, lng = -8.7),
 * fungsi ini otomatis mendeteksi dan memperbaiki urutannya menjadi [lng, lat].
 */
export function toMapLibreLngLat(lat: number, lng: number): [number, number] | null {
  if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
    return null;
  }
  if (lat === 0 && lng === 0) {
    return null;
  }
  // Auto-guard: Latitude valid bumi adalah [-90, 90]. Pulau Lombok berada di lat ~ -8.7, lng ~ 116.2.
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    return [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
  }
  return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
}

// Helper cerdas pendeteksi alias nama kolom QGIS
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

function parseAccessoryDiameter(props: Record<string, any>): number | null {
  const directVal = getProp(props, [
    'diameter_mm', 'diameter', 'dimensi', 'dimensi_av',
    'dia', 'dn', 'ukuran', 'size', 'dim', 'd_mm', 'd',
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

function getAccessoryMeta(props: Record<string, any>) {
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
    return { color: '#0284C7', label: 'Air Valve', category: 'airvalve' };
  }
  if (text.includes('washout') || text.includes('penguras') || text.includes('blow off') || text.includes('wash out')) {
    return { color: '#7C3AED', label: 'Washout (Penguras)', category: 'washout' };
  }
  if (text.includes('reservoir') || text.includes('bak penampung') || text.includes('tandon')) {
    return { color: '#059669', label: 'Reservoir Air', category: 'reservoir' };
  }
  if (text.includes('ipa') || text.includes('wtp') || text.includes('pengolahan')) {
    return { color: '#4F46E5', label: 'IPA (Pengolahan)', category: 'ipa' };
  }
  if (text.includes('manometer') || text.includes('tekanan') || text.includes('pressure')) {
    return { color: '#E11D48', label: 'Manometer', category: 'manometer' };
  }
  if (text.includes('bpt') || text.includes('pelepas tekan')) {
    return { color: '#0D9488', label: 'Bak Pelepas Tekan (BPT)', category: 'bpt' };
  }
  if (text.includes('dop') || text.includes('end cap') || text.includes('tutup')) {
    return { color: '#475569', label: 'End Cap (Dop)', category: 'dop' };
  }
  return { color: '#D97706', label: 'Katup Valve (Gate)', category: 'valve' };
}

const IKON_RESERVOIR = 'pdam-ikon-reservoir';

/** Ikon tangki putih yang ditumpuk di atas lingkaran titik reservoir. */
function gambarIkonReservoir(): ImageData | null {
  const ukuran = 32;
  const kanvas = document.createElement('canvas');
  kanvas.width = ukuran;
  kanvas.height = ukuran;
  const c = kanvas.getContext('2d');
  if (!c) return null;
  c.strokeStyle = '#ffffff';
  c.fillStyle = '#ffffff';
  c.lineWidth = 2.6;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // Atap tangki
  c.beginPath();
  c.moveTo(6, 11);
  c.lineTo(16, 5.5);
  c.lineTo(26, 11);
  c.stroke();
  // Badan tangki
  c.strokeRect(8, 11, 16, 15);
  // Air di dalam tangki
  c.fillRect(8, 18.5, 16, 7.5);
  return c.getImageData(0, 0, ukuran, ukuran);
}

function filterIkonReservoir(hiddenArr: string[]): any {
  const reservoir = ['==', ['get', '_kat'], 'reservoir'];
  return hiddenArr.length > 0
    ? ['all', ['!', ['in', ['get', '_layerKey'], ['literal', hiddenArr]]], reservoir]
    : reservoir;
}

function getValveRadii(diameterMm: number | null): { outerR: number; innerR: number } {
  if (diameterMm === null) return { outerR: 5, innerR: 1.5 };
  if (diameterMm <= 50) return { outerR: 4, innerR: 1 };
  if (diameterMm <= 80) return { outerR: 5, innerR: 1.5 };
  if (diameterMm <= 115) return { outerR: 6, innerR: 2 };
  if (diameterMm <= 165) return { outerR: 7, innerR: 2.5 };
  if (diameterMm <= 225) return { outerR: 8, innerR: 3 };
  return { outerR: 9, innerR: 3.5 };
}

function namaJalan(citra: boolean): maplibregl.SymbolLayerSpecification {
  return {
    id: 'nama-jalan', type: 'symbol', source: 'jalan-osm', 'source-layer': 'transportation_name',
    minzoom: 12, filter: ['!', ['in', ['get','class'], ['literal',['rail','ferry','aerialway']]]],
    layout: {
      'symbol-placement': 'line', 'symbol-spacing': 540, 'text-pitch-alignment': 'viewport',
      'text-field': ['coalesce', ['get','name:id'], ['get','name'], ''],
      'text-font': ['Noto Sans Regular'], 'text-keep-upright': true,
      'text-size': ['interpolate',['linear'],['zoom'],12,10,16,12,19,14],
      'text-max-angle': 24, 'text-padding': 6,
    },
    paint: {
      'text-color': citra ? '#fffefa' : '#243733',
      'text-halo-color': citra ? '#1b292b' : '#ffffff',
      'text-halo-width': 1.8,
    },
  };
}

/**
 * Buat style MapLibre GL untuk basemap raster (Esri Light, OSM, HOT Cerah, Citra Satelit Esri)
 * dilengkapi glyphs font OpenFreeMap agar label klaster dan batas wilayah tampil tajam.
 */
function createRasterBasemapStyle(basemapKey: string, maxNativeZoom: number): maplibregl.StyleSpecification {
  const labelJalan = ['light', 'satellite', 'google_satellite'].includes(basemapKey);
  let tiles: string[] = [
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  ];
  let attribution = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ';
  let bgColor = '#e2e8f0';

  if (basemapKey === 'google_hybrid' || basemapKey === 'futuristik') {
    tiles = [
      'https://mt0.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      'https://mt2.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      'https://mt3.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    ];
    attribution = '&copy; Google Maps';
    bgColor = '#0f172a';
  } else if (basemapKey === 'google_satellite') {
    tiles = [
      'https://mt0.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      'https://mt2.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      'https://mt3.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    ];
    attribution = '&copy; Google Maps';
    bgColor = '#0f172a';
  } else if (basemapKey === 'cerah') {
    tiles = [
      'https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      'https://b.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    ];
    attribution = '&copy; OpenStreetMap contributors, Humanitarian OpenStreetMap Team';
    bgColor = '#f8fafc';
  } else if (basemapKey === 'osm') {
    tiles = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
    attribution = '&copy; OpenStreetMap contributors';
    bgColor = '#f1f5f9';
  } else if (basemapKey === 'satellite') {
    tiles = [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    ];
    attribution = 'Tiles &copy; Esri &mdash; Source: Esri, Maxar';
    bgColor = '#0f172a';
  }

  return {
    version: 8,
    name: `PDAM Raster (${basemapKey})`,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      ...(labelJalan && {
        'jalan-osm': {
          type: 'vector' as const, url: 'https://tiles.openfreemap.org/planet',
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · OpenFreeMap',
        },
      }),
      'raster-tiles': {
        type: 'raster',
        tiles,
        tileSize: 256,
        attribution,
        maxzoom: maxNativeZoom,
      },
    },
    layers: [
      {
        id: 'pdam-raster-bg',
        type: 'background',
        paint: { 'background-color': bgColor },
      },
      {
        id: 'pdam-raster-layer',
        type: 'raster',
        source: 'raster-tiles',
        minzoom: 0,
        maxzoom: 22,
      },
      ...(labelJalan ? [namaJalan(basemapKey !== 'light')] : []),
    ],
  };
}

/**
 * Resolve style objek atau URL untuk basemap yang dipilih secara sinkron (0ms delay)
 */
function resolveMapStyleSync(basemapKey: string, maxNativeZoom: number): string | maplibregl.StyleSpecification {
  if (basemapKey === 'futuristik_light') {
    return futuristicLightMapStyle as maplibregl.StyleSpecification;
  }
  if (basemapKey === 'vektor') {
    return lombokTengahStyle as maplibregl.StyleSpecification;
  }
  if (basemapKey === 'dark') {
    return 'https://tiles.openfreemap.org/styles/dark';
  }
  if (basemapKey === 'positron') {
    return 'https://tiles.openfreemap.org/styles/positron';
  }
  return createRasterBasemapStyle(basemapKey, maxNativeZoom);
}

/**
 * Susun ekspresi filter native GPU MapLibre (`map.setFilter`)
 * untuk memfilter puluhan ribu titik secara instan di GPU (0ms CPU loop).
 */
/** Kunci koordinat 5 angka desimal (sekitar 1 m), sama dengan aturan titik dobel. */
export function kunciTitik(c: { latitude: number; longitude: number }): string | null {
  if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return null;
  return `${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}`;
}

const BATAS_DAFTAR_SETITIK = 300;

/** Daftar semua pelanggan di titik yang sama; di peta mereka bertumpuk dan hanya yang teratas terlihat. */
export function daftarSetitikHtml(
  aktif: Pelanggan,
  setitik: Pelanggan[],
  role: UserRole | undefined,
  wilayahMap: Map<string, { warna?: string }>,
): string {
  if (setitik.length < 2) return '';
  const urut = [...setitik].sort((a, b) => a.kode_pelanggan.localeCompare(b.kode_pelanggan));
  const baris = urut
    .slice(0, BATAS_DAFTAR_SETITIK)
    .map((p) => {
      const dipilih = p.kode_pelanggan === aktif.kode_pelanggan;
      const warna = safeColor(wilayahMap.get(p.kode_wilayah)?.warna, '#3B6EA8');
      return `
        <div data-kode="${escapeHtml(p.kode_pelanggan)}" style="display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 5px; cursor: pointer; ${dipilih ? 'background: rgba(59, 110, 168, 0.16);' : ''}">
          <span style="flex: none; width: 7px; height: 7px; border-radius: 50%; background: ${warna};"></span>
          <span style="flex: 1; min-width: 0;">
            <span style="display: block; font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(displayName(p.nama_pelanggan, role))}</span>
            <span style="display: block; font-size: 10px; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"><span style="font-family: 'JetBrains Mono', monospace;">${escapeHtml(p.kode_pelanggan)}</span> • ${escapeHtml(p.nama_wilayah)}</span>
          </span>
        </div>`;
    })
    .join('');
  const sisa = urut.length - BATAS_DAFTAR_SETITIK;
  return `
    <div style="border: 1px solid rgba(148, 163, 184, 0.3); border-radius: 6px; margin-bottom: 8px; overflow: hidden;">
      <div style="padding: 5px 8px; font-size: 10px; font-weight: 700; background: rgba(148, 163, 184, 0.14);">${urut.length.toLocaleString('id-ID')} pelanggan di titik ini</div>
      <div style="max-height: 150px; overflow-y: auto; padding: 3px;">${baris}</div>
      ${sisa > 0 ? `<div style="padding: 4px 8px; font-size: 10px; color: #64748b;">dan ${sisa.toLocaleString('id-ID')} lainnya</div>` : ''}
    </div>`;
}

function buildCustomerFilterExpression(
  selectedKecamatan: string,
  filters: { wilayah: string; golongan: string; status: string; quality: string },
  onlyAnomaly: boolean
): any[] | null {
  const expr: any[] = ['all'];

  if (selectedKecamatan !== 'all') {
    expr.push(['==', ['get', 'k'], selectedKecamatan]);
  }

  if (filters.wilayah && filters.wilayah !== 'all') {
    const allowed = filters.wilayah
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowed.length === 1) {
      expr.push(['==', ['get', 'w'], allowed[0]]);
    } else if (allowed.length > 1) {
      expr.push(['in', ['get', 'w'], ['literal', allowed]]);
    }
  }

  if (filters.golongan && filters.golongan !== 'all') {
    expr.push(['==', ['get', 'g'], filters.golongan]);
  }

  if (filters.status && filters.status !== 'all') {
    expr.push(['==', ['get', 's'], filters.status]);
  }

  if (filters.quality === 'flagged') {
    expr.push(['==', ['get', 'f'], 1]);
  } else if (filters.quality === 'valid') {
    expr.push(['==', ['get', 'f'], 0]);
  }

  if (filters.quality === 'anomaly' || onlyAnomaly) {
    expr.push(['==', ['get', 'a'], 1]);
  }

  if (filters.quality === 'colocation') {
    expr.push(['==', ['get', 'c'], 1]);
  }

  // Jika tidak ada filter aktif, kembalikan null agar MapLibre merender seluruh titik tanpa evaluasi filter
  if (expr.length === 1) {
    return null;
  }

  return expr;
}

export default function MapLibrePrimaryMap({
  allCustomers,
  filteredCustomers,
  wilayahMap,
  displayedWilayahList,
  selectedKecamatan,
  filters,
  onlyAnomaly,
  userRole,
  basemapKey,
  maxNativeZoom,
  useCluster,
  colorBy,
  distribusiWarna,
  distribusiPelanggan,
  spamPelanggan,
  tautanPelanggan = null,
  sumber,
  titikSumber,
  warnaPipa = 'bawaan',
  sorotSumber = null,
  onSorotSumber,
  onKlikValve,
  barisSembunyi,
  warnaBaris,
  statusReservoir,
  isTilted,
  showCustomerPoints,
  showBoundaries,
  qgisLayerActive,
  qgisData,
  hiddenLayers,
  layerColors,
  layerSettings = DEFAULT_LAYER_SETTINGS,
  targetPoint,
  targetZoom,
  pulsePosition,
  pulseActive,
  selectedCustomer,
  onSelectCustomer,
  onMetricsUpdate,
  getFeatureLayerKey,
  onMapReady,
  onFeatureClick,
  getAreaCustomerCount,
  suppressGisPopups = false,
}: MapLibrePrimaryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instantCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef<boolean>(false);
  const webglCustomerReadyRef = useRef<boolean>(false);
  const lastSentGeoJsonRef = useRef<any>(null);
  const currentBasemapRef = useRef<string>(basemapKey);
  const baseLayerVisibilityRef = useRef<Map<string, BaseLayerVisibility>>(new Map());
  const filteredCustomersRef = useRef<Pelanggan[]>(filteredCustomers);
  filteredCustomersRef.current = filteredCustomers;

  // Popups & Markers
  const clickPopupRef = useRef<maplibregl.Popup | null>(null);
  const hoverTooltipRef = useRef<maplibregl.Popup | null>(null);
  const pulseMarkerRef = useRef<maplibregl.Marker | null>(null);
  const sumberMarkerRef = useRef<maplibregl.Marker[]>([]);
  const titikSumberRef = useRef<maplibregl.Marker[]>([]);
  const distribusiWarnaRef = useRef<Map<string, string> | null>(distribusiWarna ?? null);
  distribusiWarnaRef.current = distribusiWarna ?? null;
  const distribusiPelangganRef = useRef<Map<string, string> | null>(distribusiPelanggan ?? null);
  distribusiPelangganRef.current = distribusiPelanggan ?? null;
  const spamPelangganRef = useRef(spamPelanggan ?? null);
  spamPelangganRef.current = spamPelanggan ?? null;
  const tautanGeoJson = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: tautanPelanggan
        ? [
            { type: 'Feature' as const, properties: { j: 'pipa' }, geometry: { type: 'LineString' as const, coordinates: tautanPelanggan.pipa } },
            { type: 'Feature' as const, properties: { j: 'kaki' }, geometry: { type: 'LineString' as const, coordinates: [tautanPelanggan.dari, tautanPelanggan.ke] } },
          ]
        : [],
    }),
    [tautanPelanggan],
  );
  const tautanRef = useRef(tautanGeoJson);
  tautanRef.current = tautanGeoJson;

  // Telemetry refs
  const fpsRef = useRef<number>(60);
  const lastRenderMsRef = useRef<number>(0);
  const lastFilterMsRef = useRef<number>(0);

  // O(1) Lookup Map dari kode_pelanggan -> Objek Pelanggan Lengkap
  // Sehingga GeoJSON yang dikirim ke WebGL tidak perlu membawa nama/alamat/nomor_meter panjang!
  const customerLookupRef = useRef<Map<string, Pelanggan>>(new Map());
  // Pelanggan per koordinat (5 angka desimal, sama dengan aturan titik dobel), untuk menampilkan
  // semua pelanggan yang bertumpuk di titik yang diklik.
  const titikLookupRef = useRef<Map<string, Pelanggan[]>>(new Map());
  useEffect(() => {
    const m = new Map<string, Pelanggan>();
    const t = new Map<string, Pelanggan[]>();
    for (const c of allCustomers) {
      m.set(c.kode_pelanggan, c);
      const k = kunciTitik(c);
      if (!k) continue;
      const isi = t.get(k);
      if (isi) isi.push(c);
      else t.set(k, [c]);
    }
    customerLookupRef.current = m;
    titikLookupRef.current = t;
  }, [allCustomers]);

  const wilayahMapRef = useRef(wilayahMap);
  useEffect(() => {
    wilayahMapRef.current = wilayahMap;
  }, [wilayahMap]);

  const onSelectRef = useRef(onSelectCustomer);
  useEffect(() => {
    onSelectRef.current = onSelectCustomer;
  }, [onSelectCustomer]);

  const userRoleRef = useRef(userRole);
  useEffect(() => {
    userRoleRef.current = userRole;
  }, [userRole]);

  // Generator HTML Popup Pelanggan (dievaluasi malas hanya saat titik diklik)
  const buildCustomerPopupHtml = useCallback((c: Pelanggan, color: string) => {
    const role = userRoleRef.current;
    const safeCode = escapeHtml(c.kode_pelanggan);
    const safeGol = escapeHtml(c.golongan);
    const safeName = escapeHtml(displayName(c.nama_pelanggan, role));
    const safeAlamat = escapeHtml(displayAddress(c.alamat, role));
    const safeWilayah = escapeHtml(c.nama_wilayah);
    const safeStatus = escapeHtml(c.status_sambungan);
    const safeAnomaly = c.spatial_anomaly ? escapeHtml(c.spatial_anomaly) : '';
    const safeColocation = c.colocation_anomaly ? escapeHtml(c.colocation_anomaly) : '';

    return `
      <div style="width: 255px; font-family: 'Inter', system-ui, sans-serif; padding: 11px; line-height: 1.4;">
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(148, 163, 184, 0.22); padding-bottom: 6px; margin-bottom: 6px; padding-right: 14px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: ${color};"></span>
            <span style="font-family: 'JetBrains Mono', monospace; font-weight: 700; font-size: 13px;">${safeCode}</span>
          </div>
          <span style="font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 4px; background: rgba(59, 110, 168, 0.14); color: #3B6EA8;">${safeGol}</span>
        </div>

        <div style="font-size: 13px; font-weight: 600; margin-bottom: 2px;">${safeName}</div>
        <div style="font-size: 11px; color: #64748b; margin-bottom: 6px; line-height: 1.35;">${safeAlamat}</div>

        ${c.spatial_anomaly
        ? `
          <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 6px; padding: 6px 8px; margin-bottom: 6px; font-size: 10px; color: #ef4444;">
            <strong>⚠️ Anomali Batas:</strong> ${safeAnomaly}
          </div>
        `
        : ''
      }
        ${c.colocation_anomaly
        ? `
          <div style="background: rgba(168, 85, 247, 0.12); border: 1px solid rgba(168, 85, 247, 0.35); border-radius: 6px; padding: 6px 8px; margin-bottom: 6px; font-size: 10px; color: #a855f7;">
            <strong>📍 Titik Dobel Beda Wilayah:</strong> ${safeColocation}
          </div>
        `
        : ''
      }

        <div style="display: flex; align-items: center; justify-content: space-between; font-size: 10px; color: #64748b; margin-bottom: 8px;">
          <span>Status: <strong>${safeStatus}</strong></span>
          <span>Wilayah: <strong>${safeWilayah}</strong></span>
        </div>

        ${daftarSetitikHtml(c, titikLookupRef.current.get(kunciTitik(c) ?? '') ?? [], role, wilayahMapRef.current)}

        <button data-detail="1" style="width: 100%; border: none; padding: 7px 10px; font-size: 11px; font-weight: 600; border-radius: 6px; background: #3B6EA8; color: white; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;">
          Lihat Detail & Titik GIS
        </button>
      </div>
    `;
  }, []);

  // ── 1. Bangun GeoJSON Ringan (Hanya Properti yang Dibutuhkan Peta) ──
  const tampilSebaran = showCustomerPoints && !useCluster;
  const { allCustomerGeoJson, payloadMetrics } = useMemo(() => {
    if (!tampilSebaran) {
      return {
        allCustomerGeoJson: EMPTY_FEATURE_COLLECTION,
        payloadMetrics: { webglPayloadKb: 0, fullPayloadKb: 0, memorySavedPct: 0 },
      };
    }
    const t0 = performance.now();
    const features: any[] = [];

    for (const c of allCustomers) {
      const lngLat = toMapLibreLngLat(c.latitude, c.longitude);
      if (!lngLat) continue;

      const wilayah = wilayahMap.get(c.kode_wilayah);
      const col = safeColor(wilayah?.warna, '#3B6EA8');

      // HANYA kirim properti minimal ke WebGL worker agar memori super ringan!
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: lngLat, // [lng, lat]
        },
        properties: {
          id: c.kode_pelanggan,
          k: c.kode_kecamatan || '07',
          w: c.kode_wilayah || '',
          g: c.golongan || 'R1',
          s: c.status_sambungan || 'Aktif',
          f: c.is_flagged ? 1 : 0,
          a: c.spatial_anomaly ? 1 : 0,
          c: c.colocation_anomaly ? 1 : 0,
          dw: distribusiPelanggan?.get(c.kode_pelanggan),
          sp: spamPelanggan?.get(c.kode_pelanggan)?.warna,
          sr: spamPelanggan?.get(c.kode_pelanggan)?.ragu ? 1 : 0,
          col,
        },
      });
    }

    const collection = {
      type: 'FeatureCollection' as const,
      features,
    };

    const elapsed = performance.now() - t0;
    lastRenderMsRef.current = Math.round(elapsed * 10) / 10;

    // Estimasi ukuran payload ringan vs ukuran objek penuh
    const sampleSlimBytes = features.length * 115;
    const sampleFullBytes = allCustomers.length * 540;
    const webglPayloadKb = Math.round((sampleSlimBytes / 1024) * 10) / 10;
    const fullPayloadKb = Math.round((sampleFullBytes / 1024) * 10) / 10;
    const memorySavedPct =
      sampleFullBytes > 0 ? Math.round(((sampleFullBytes - sampleSlimBytes) / sampleFullBytes) * 100) : 78;

    return {
      allCustomerGeoJson: collection,
      payloadMetrics: { webglPayloadKb, fullPayloadKb, memorySavedPct },
    };
  }, [tampilSebaran, allCustomers, wilayahMap, distribusiPelanggan, spamPelanggan]);

  // ── 2. Bangun GeoJSON Terfilter HANYA Saat Mode Klaster Aktif (Hemat CPU/Worker Saat Mode Sebaran) ──
  const filteredCustomerGeoJson = useMemo(() => {
    if (!useCluster || !showCustomerPoints) {
      return EMPTY_FEATURE_COLLECTION;
    }
    const features: any[] = [];
    for (const c of filteredCustomers) {
      const lngLat = toMapLibreLngLat(c.latitude, c.longitude);
      if (!lngLat) continue;
      const wilayah = wilayahMap.get(c.kode_wilayah);
      const col = safeColor(wilayah?.warna, '#3B6EA8');

      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: lngLat,
        },
        properties: {
          id: c.kode_pelanggan,
          w: c.kode_wilayah || '',
          s: c.status_sambungan || 'Aktif',
          a: c.spatial_anomaly ? 1 : 0,
          c: c.colocation_anomaly ? 1 : 0,
          dw: distribusiPelanggan?.get(c.kode_pelanggan),
          col,
        },
      });
    }
    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [useCluster, showCustomerPoints, filteredCustomers, wilayahMap, distribusiPelanggan, spamPelanggan]);

  // ── 3. Bangun GeoJSON Batas Wilayah Kecamatan, Zona DMA & Titik Pusat Dekade ──
  const { boundariesGeoJson, centroidsGeoJson } = useMemo(() => {
    const polyFeatures: any[] = [];
    const pointFeatures: any[] = [];

    // Poligon Batas Kecamatan (KECAMATAN_BOUNDS)
    for (const kec of KECAMATAN_LIST) {
      if (selectedKecamatan !== 'all' && kec.kode !== selectedKecamatan) continue;
      const b = KECAMATAN_BOUNDS[kec.kode];
      if (!b) continue;

      polyFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [b.minLng, b.minLat],
              [b.maxLng, b.minLat],
              [b.maxLng, b.maxLat],
              [b.minLng, b.maxLat],
              [b.minLng, b.minLat],
            ],
          ],
        },
        properties: {
          kode: kec.kode,
          nama: `Kec. ${kec.nama} (${kec.kode})`,
          color: selectedKecamatan === kec.kode ? '#0284C7' : '#64748B',
          isSelected: selectedKecamatan === kec.kode ? 1 : 0,
        },
      });
    }

    // Tambahkan poligon DMA dari qgisData jika ada
    if (qgisData && Array.isArray(qgisData.features)) {
      for (const f of qgisData.features) {
        const gt = f?.geometry?.type;
        if (gt === 'Polygon' || gt === 'MultiPolygon') {
          if (f.properties?._tabel === 'gis_area') continue;
          polyFeatures.push({
            type: 'Feature',
            geometry: f.geometry,
            properties: {
              kode: f.properties?.kode || 'DMA',
              nama: f.properties?.nama_zona || f.properties?.nama || 'Zona DMA',
              color: '#059669',
              isSelected: 1,
            },
          });
        }
      }
    }

    // Titik Pusat (Centroid) Dekade Wilayah
    for (const w of displayedWilayahList) {
      const lngLat = toMapLibreLngLat(w.centerLat, w.centerLng);
      if (!lngLat) continue;
      pointFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: lngLat,
        },
        properties: {
          kode: w.kode,
          nama: `${w.kode} • ${w.nama}`,
          color: safeColor(w.warna, '#3B6EA8'),
        },
      });
    }

    return {
      boundariesGeoJson: { type: 'FeatureCollection' as const, features: polyFeatures },
      centroidsGeoJson: { type: 'FeatureCollection' as const, features: pointFeatures },
    };
  }, [selectedKecamatan, displayedWilayahList, qgisData]);

  const gisAreaGeoJson = useMemo(() => {
    const colors: Record<string, string> = {
      zona: '#059669',
      wilayah: '#2563EB',
      kecamatan: '#64748B',
      spam: '#7C3AED',
      aset: '#EA580C',
    };
    return {
      type: 'FeatureCollection' as const,
      features: (Array.isArray(qgisData?.features) ? qgisData.features : [])
        .filter((feature: any) => feature?.properties?._tabel === 'gis_area')
        .map((feature: any) => ({
          ...feature,
          properties: {
            ...feature.properties,
            _areaColor: safeColor(feature.properties?.warna, colors[feature.properties?.jenis] || '#059669'),
          },
        })),
    };
  }, [qgisData]);

  // ── 4. Bangun GeoJSON Jaringan Pipa & Aksesoris (QGIS) ──
  const onSorotSumberRef = useRef(onSorotSumber);
  onSorotSumberRef.current = onSorotSumber;
  const onKlikValveRef = useRef(onKlikValve);
  onKlikValveRef.current = onKlikValve;
  const onFeatureClickRef = useRef(onFeatureClick);
  onFeatureClickRef.current = onFeatureClick;
  const getAreaCustomerCountRef = useRef(getAreaCustomerCount);
  getAreaCustomerCountRef.current = getAreaCustomerCount;
  const suppressGisPopupsRef = useRef(suppressGisPopups);
  suppressGisPopupsRef.current = suppressGisPopups;

  useEffect(() => {
    if (!suppressGisPopups) return;
    clickPopupRef.current?.remove();
    hoverTooltipRef.current?.remove();
  }, [suppressGisPopups]);

  const { qgisPipesGeoJson, qgisValvesGeoJson } = useMemo(() => {
    const pipeFeatures: any[] = [];
    const valveFeatures: any[] = [];
    const nilaiPipa = (props: any): string => {
      const v =
        warnaPipa === 'spam'
          ? getProp(props, ['spam'])
          : warnaPipa === 'bahan'
            ? bahanPipa(['jns_pipa', 'materipipa', 'material', 'kategori'].map((k) => getProp(props, [k])))
            : getProp(props, ['sumber_air', 'sumber']);
      return kunciNama(v) ? String(v).trim() : '';
    };
    const garis = (Array.isArray(qgisData?.features) ? qgisData.features : []).filter(
      (f: any) => f?.geometry?.type === 'LineString' || f?.geometry?.type === 'MultiLineString',
    );
    const warnaNilai =
      warnaPipa === 'bawaan' ? null : petaWarna(garis.map((f: any) => nilaiPipa(f.properties || {})));

    if (qgisData && Array.isArray(qgisData.features)) {
      for (let idx = 0; idx < qgisData.features.length; idx++) {
        const f = qgisData.features[idx];
        const geomType = f?.geometry?.type;
        if (!geomType) continue;

        const props = f.properties || {};
        const layerKey = getFeatureLayerKey(f);
        const customColor = layerColors?.[layerKey];

        if (geomType === 'LineString' || geomType === 'MultiLineString') {
          const rawKat = getProp(props, ['kategori', 'category', 'fungsi', 'jenis', 'kelas', 'type']) || '';
          const kategori = String(rawKat).toLowerCase();
          const rawDiam =
            getProp(props, ['diameter_mm', 'diameter', 'diam', 'dia', 'dn', 'ukuran', 'd_mm', 'size', 'dim']) || 100;
          const diam = Number(String(rawDiam).replace(/[^\d.-]/g, '')) || 100;

          let color = customColor || '#2563EB';
          let weight = 2;

          if (!customColor) {
            if (kategori.includes('transmisi') || diam >= 200) {
              color = '#E11D48';
              weight = 3;
            } else if (kategori.includes('retikulasi') || diam <= 90) {
              color = '#0284C7';
              weight = 1.3;
            }
          } else {
            if (kategori.includes('transmisi') || diam >= 200) weight = 3;
            else if (kategori.includes('retikulasi') || diam <= 90) weight = 1.3;
          }

          if (warnaNilai) color = warnaNilai.get(kunciNama(nilaiPipa(props))) ?? WARNA_TANPA_DATA;
          const baris = kunciBarisPipa(warnaPipa, kelasPipa(rawKat, diam), warnaNilai ? nilaiPipa(props) : '');
          if (barisSembunyi?.has(baris)) continue;
          if (warnaBaris?.[baris]) color = warnaBaris[baris];
          const disorot = sorotSumber !== null && sumberCocok(sorotSumber, getProp(props, ['sumber_air', 'sumber']));

          pipeFeatures.push({
            type: 'Feature',
            geometry: f.geometry,
            properties: {
              ...props,
              _idx: idx,
              _layerKey: layerKey,
              _color: color,
              _weight: disorot ? weight + 1.5 : weight,
              _op: sorotSumber === null ? 0.92 : disorot ? 1 : 0.12,
            },
          });
        } else if (geomType === 'Point') {
          const diam = parseAccessoryDiameter(props);
          const meta = getAccessoryMeta(props);
          const barisTitik = kunciBarisTitik(meta.category);
          if (barisSembunyi?.has(barisTitik)) continue;
          const markerColor = warnaBaris?.[barisTitik] || customColor || meta.color;
          const reservoir = meta.category === 'reservoir';
          const { outerR, innerR } = reservoir ? { outerR: 15, innerR: 0 } : getValveRadii(diam);
          const statusBak = reservoir
            ? statusReservoir?.get(kunciNama(getProp(props, ['nama_aksesoris', 'nama'])))
            : undefined;

          valveFeatures.push({
            type: 'Feature',
            geometry: f.geometry,
            properties: {
              ...props,
              _idx: idx,
              _layerKey: layerKey,
              _color: markerColor,
              _outerR: outerR,
              _innerR: innerR,
              _hasDot: !reservoir && outerR >= 6.5 ? 1 : 0,
              _metaLabel: meta.label,
              _kat: meta.category,
              _diam: diam || 0,
              ...(statusBak ? { _status: statusBak.warna, _bakHtml: statusBak.html } : {}),
            },
          });
        }
      }
    }

    return {
      qgisPipesGeoJson: { type: 'FeatureCollection' as const, features: pipeFeatures },
      qgisValvesGeoJson: { type: 'FeatureCollection' as const, features: valveFeatures },
    };
  }, [qgisData, layerColors, getFeatureLayerKey, warnaPipa, sorotSumber, barisSembunyi, warnaBaris, statusReservoir]);

  // Refs untuk akses data terkini saat event style.load terjadi
  const latestDataRef = useRef({
    allCustomerGeoJson,
    filteredCustomerGeoJson,
    boundariesGeoJson,
    centroidsGeoJson,
    qgisPipesGeoJson,
    qgisValvesGeoJson,
    gisAreaGeoJson,
    selectedKecamatan,
    filters,
    onlyAnomaly,
    useCluster,
    colorBy,
    showCustomerPoints,
    showBoundaries,
    qgisLayerActive,
    hiddenLayers,
    layerSettings,
  });

  useEffect(() => {
    latestDataRef.current = {
      allCustomerGeoJson,
      filteredCustomerGeoJson,
      boundariesGeoJson,
      centroidsGeoJson,
      qgisPipesGeoJson,
      qgisValvesGeoJson,
      gisAreaGeoJson,
      selectedKecamatan,
      filters,
      onlyAnomaly,
      useCluster,
      colorBy,
      showCustomerPoints,
      showBoundaries,
      qgisLayerActive,
      hiddenLayers,
      layerSettings,
    };
  });

  // Ekspresi warna titik pelanggan: mendukung match berdasarkan status_sambungan atau warna wilayah
  const getCircleColorExpr = useCallback((mode: ModeWarnaTitik): any => {
    if (mode === 'spam') return ['coalesce', ['get', 'sp'], WARNA_LUAR_ZONA];
    if (mode === 'distribusi') {
      // Kelompokkan kode wilayah per warna supaya ekspresi match tetap pendek.
      const perWarna = new Map<string, string[]>();
      for (const [kode, warna] of distribusiWarnaRef.current ?? []) {
        const arr = perWarna.get(warna);
        if (arr) arr.push(kode);
        else perWarna.set(warna, [kode]);
      }
      // Pelanggan di luar zona memakai warna perkiraannya (properti dw) bila ada.
      const luar = ['coalesce', ['get', 'dw'], WARNA_LUAR_ZONA];
      if (perWarna.size === 0) return luar;
      const expr: any[] = ['match', ['get', 'w']];
      for (const [warna, kode] of perWarna) expr.push(kode, warna);
      expr.push(luar);
      return expr;
    }
    if (mode === 'status') {
      return [
        'match',
        ['get', 's'],
        'Aktif',
        '#10B981', // Hijau Emerald
        'Nonaktif',
        '#F59E0B', // Kuning Amber
        'Putus',
        '#EF4444', // Merah Rose
        '#3B6EA8', // Default Biru PDAM
      ];
    }
    return ['coalesce', ['get', 'col'], '#3B6EA8'];
  }, []);

  // Garis pinggir (stroke) titik pelanggan: putih bersih (#FFFFFF) persis seperti tampilan asli
  const getCircleStrokeColorExpr = useCallback((mode?: ModeWarnaTitik): any => {
    // Mode SPAM: pelanggan yang perkiraannya ragu diberi tepi kuning.
    return mode === 'spam' ? ['case', ['==', ['get', 'sr'], 1], WARNA_RAGU, '#FFFFFF'] : '#FFFFFF';
  }, []);
  const tebalTepi = useCallback((mode: ModeWarnaTitik, dasar: number): any => {
    return mode === 'spam' ? ['case', ['==', ['get', 'sr'], 1], dasar + 1.2, dasar] : dasar;
  }, []);

  // ── Instant First-Paint Canvas (0ms Delay Bridge) ──
  // Menggambar titik pelanggan secara instan (< 15ms di Frame 1) selagi Web Worker MapLibre
  // memotong ubin vektor (geojson-vt) di latar belakang, lalu otomatis hilang begitu WebGL siap!
  const paintInstantCanvas = useCallback(() => {
    const canvas = instantCanvasRef.current;
    const map = mapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const state = latestDataRef.current;
    // Jika WebGL sudah selesai memuat ubin titik pelanggan, atau mode klaster/sembunyi aktif, bersihkan kanvas jembatan
    if (
      !map ||
      webglCustomerReadyRef.current ||
      !state.showCustomerPoints ||
      filteredCustomersRef.current.length > MAX_INSTANT_CANVAS_POINTS ||
      state.useCluster
    ) {
      if (canvas.width > 0 && canvas.height > 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const container = containerRef.current;
    if (!container) return;
    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;

    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const list = filteredCustomersRef.current;
    if (!list || list.length === 0) {
      ctx.restore();
      return;
    }

    const bounds = map.getBounds();
    const west = bounds.getWest();
    const east = bounds.getEast();
    const south = bounds.getSouth();
    const north = bounds.getNorth();
    const zoom = map.getZoom();
    const radius = zoom <= 10 ? 1.85 : zoom <= 13 ? 2.8 : zoom <= 16 ? 4.0 : 5.0;

    // Kelompokkan koordinat layar per warna agar hanya 1x fill() & stroke() per warna
    const byColor = new Map<string, number[]>();
    const wMap = wilayahMapRef.current;
    const mode = state.colorBy;

    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const lngLat = toMapLibreLngLat(c.latitude, c.longitude);
      if (!lngLat) continue;
      const [lng, lat] = lngLat;
      if (lng < west || lng > east || lat < south || lat > north) continue;

      const pt = map.project(lngLat);
      if (pt.x < -8 || pt.x > w + 8 || pt.y < -8 || pt.y > h + 8) continue;

      let col = '#3B6EA8';
      if (mode === 'spam') {
        col = spamPelangganRef.current?.get(c.kode_pelanggan)?.warna ?? WARNA_LUAR_ZONA;
      } else if (mode === 'distribusi') {
        col = distribusiWarnaRef.current?.get(c.kode_wilayah) ?? distribusiPelangganRef.current?.get(c.kode_pelanggan) ?? WARNA_LUAR_ZONA;
      } else if (mode === 'status') {
        col =
          c.status_sambungan === 'Aktif'
            ? '#10B981'
            : c.status_sambungan === 'Nonaktif'
              ? '#F59E0B'
              : c.status_sambungan === 'Putus'
                ? '#EF4444'
                : '#3B6EA8';
      } else {
        col = safeColor(wMap.get(c.kode_wilayah)?.warna, '#3B6EA8');
      }

      let arr = byColor.get(col);
      if (!arr) {
        arr = [];
        byColor.set(col, arr);
      }
      arr.push(pt.x, pt.y);
    }

    ctx.lineWidth = 0.6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.globalAlpha = 0.95;

    const twoPi = Math.PI * 2;
    for (const [col, coords] of byColor.entries()) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < coords.length; i += 2) {
        const x = coords[i];
        const y = coords[i + 1];
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, twoPi);
      }
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }, []);

  // ── Fungsi Pemasang Seluruh Source & Layer GIS di atas Style MapLibre ──
  const setupGisLayersOnStyle = useCallback(
    (map: maplibregl.Map) => {
      const state = latestDataRef.current;
      const pipeVisible = state.qgisLayerActive && !state.hiddenLayers.has(LAYER_HIDDEN_KEYS.pipa);
      const accessoriesVisible = state.qgisLayerActive && !state.hiddenLayers.has(LAYER_HIDDEN_KEYS.aksesoris);
      const hiddenAreaTypes = AREA_LAYER_TYPES
        .filter((area) => state.hiddenLayers.has(LAYER_HIDDEN_KEYS.area[area.id]))
        .map((area) => area.id);
      const areaFilter = hiddenAreaTypes.length > 0
        ? ['!', ['in', ['get', 'jenis'], ['literal', hiddenAreaTypes]]]
        : undefined;
      const areaVisible = state.qgisLayerActive && AREA_LAYER_TYPES.some(
        (area) => !state.hiddenLayers.has(LAYER_HIDDEN_KEYS.area[area.id]),
      );

      // 1. SOURCE & LAYER: BATAS WILAYAH KECAMATAN & DEKADE
      if (!map.getSource('pdam-boundaries-source')) {
        map.addSource('pdam-boundaries-source', {
          type: 'geojson',
          data: state.boundariesGeoJson as any,
        });
      }
      if (!map.getLayer('pdam-boundaries-fill')) {
        map.addLayer({
          id: 'pdam-boundaries-fill',
          type: 'fill',
          source: 'pdam-boundaries-source',
          layout: {
            visibility: state.showBoundaries ? 'visible' : 'none',
          },
          paint: {
            'fill-color': ['coalesce', ['get', 'color'], '#0284C7'],
            'fill-opacity': ['case', ['==', ['get', 'isSelected'], 1], 0.07, 0.025],
          },
        });
      }
      if (!map.getLayer('pdam-boundaries-line')) {
        map.addLayer({
          id: 'pdam-boundaries-line',
          type: 'line',
          source: 'pdam-boundaries-source',
          layout: {
            visibility: state.showBoundaries ? 'visible' : 'none',
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#0284C7'],
            'line-width': ['case', ['==', ['get', 'isSelected'], 1], 2, 1.2],
            'line-dasharray': [4, 3],
            'line-opacity': 0.75,
          },
        });
      }

      if (!map.getSource('pdam-centroids-source')) {
        map.addSource('pdam-centroids-source', {
          type: 'geojson',
          data: state.centroidsGeoJson as any,
        });
      }
      if (!map.getLayer('pdam-centroids-label')) {
        map.addLayer({
          id: 'pdam-centroids-label',
          type: 'symbol',
          source: 'pdam-centroids-source',
          minzoom: 12,
          layout: {
            visibility: state.showBoundaries ? 'visible' : 'none',
            'text-field': ['get', 'nama'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 10,
            'text-offset': [0, 0.8],
            'text-anchor': 'top',
          },
          paint: {
            'text-color': ['coalesce', ['get', 'color'], '#1e293b'],
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.8,
          },
        });
      }

      if (!map.getSource('pdam-gis-area-source')) {
        map.addSource('pdam-gis-area-source', { type: 'geojson', data: state.gisAreaGeoJson as any });
      }
      if (!map.getLayer('pdam-gis-area-fill')) {
        map.addLayer({
          id: 'pdam-gis-area-fill',
          type: 'fill',
          source: 'pdam-gis-area-source',
          ...(areaFilter ? { filter: areaFilter as any } : {}),
          layout: { visibility: areaVisible ? 'visible' : 'none' },
          paint: { 'fill-color': ['coalesce', ['get', '_areaColor'], '#059669'], 'fill-opacity': 0.18 },
        });
      }
      if (!map.getLayer('pdam-gis-area-outline')) {
        map.addLayer({
          id: 'pdam-gis-area-outline',
          type: 'line',
          source: 'pdam-gis-area-source',
          ...(areaFilter ? { filter: areaFilter as any } : {}),
          layout: { visibility: areaVisible ? 'visible' : 'none', 'line-join': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', '_areaColor'], '#059669'],
            'line-width': 1.7,
            'line-dasharray': ['case', ['==', ['get', 'jenis'], 'kecamatan'], ['literal', [3, 2]], ['literal', [1, 0]]],
            'line-opacity': 0.95,
          },
        });
      }
      if (!map.getLayer('pdam-gis-area-label')) {
        map.addLayer({
          id: 'pdam-gis-area-label',
          type: 'symbol',
          source: 'pdam-gis-area-source',
          ...(areaFilter ? { filter: areaFilter as any } : {}),
          minzoom: 13,
          layout: {
            visibility: areaVisible ? 'visible' : 'none',
            'text-field': ['coalesce', ['get', 'nama'], ['get', 'kode']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 11,
            'text-anchor': 'center',
            'text-allow-overlap': false,
          },
          paint: { 'text-color': ['coalesce', ['get', '_areaColor'], '#059669'], 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
        });
      }

      // 2. SOURCE & LAYER: JARINGAN PIPA & AKSESORIS (QGIS)
      const hiddenArr = Array.from(state.hiddenLayers);
      const qgisFilterExpr: any =
        hiddenArr.length > 0 ? ['!', ['in', ['get', '_layerKey'], ['literal', hiddenArr]]] : null;
      const valveInnerFilterExpr: any =
        hiddenArr.length > 0
          ? ['all', ['!', ['in', ['get', '_layerKey'], ['literal', hiddenArr]]], ['==', ['get', '_hasDot'], 1]]
          : ['==', ['get', '_hasDot'], 1];

      if (!map.getSource('pdam-qgis-pipes-source')) {
        map.addSource('pdam-qgis-pipes-source', {
          type: 'geojson',
          data: state.qgisPipesGeoJson as any,
        });
      }
      if (!map.getLayer('pdam-qgis-pipes-line')) {
        map.addLayer({
          id: 'pdam-qgis-pipes-line',
          type: 'line',
          source: 'pdam-qgis-pipes-source',
          ...(qgisFilterExpr ? { filter: qgisFilterExpr } : {}),
          layout: {
            visibility: pipeVisible ? 'visible' : 'none',
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': ['coalesce', ['get', '_color'], '#2563EB'],
            // Menipis saat peta dijauhkan supaya ruas yang rapat tidak menjadi gumpalan.
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              10, ['*', ['coalesce', ['get', '_weight'], 2], 0.45],
              14, ['*', ['coalesce', ['get', '_weight'], 2], 0.75],
              17, ['coalesce', ['get', '_weight'], 2],
            ],
            'line-opacity': ['coalesce', ['get', '_op'], 0.92],
          },
        });
      }

      // Pipa terdekat pelanggan terpilih: pipanya disorot, dan garis putus-putus dari rumah ke pipa.
      if (!map.getSource('pdam-tautan-source')) {
        map.addSource('pdam-tautan-source', { type: 'geojson', data: tautanRef.current as any });
      }
      if (!map.getLayer('pdam-tautan-pipa')) {
        map.addLayer({
          id: 'pdam-tautan-pipa',
          type: 'line',
          source: 'pdam-tautan-source',
          filter: ['==', ['get', 'j'], 'pipa'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#22D3EE', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 17, 8], 'line-opacity': 0.75 },
        });
      }
      if (!map.getLayer('pdam-tautan-kaki')) {
        map.addLayer({
          id: 'pdam-tautan-kaki',
          type: 'line',
          source: 'pdam-tautan-source',
          filter: ['==', ['get', 'j'], 'kaki'],
          paint: { 'line-color': '#F59E0B', 'line-width': 2.5, 'line-dasharray': [1.5, 1.5] },
        });
      }

      if (!map.getSource('pdam-qgis-valves-source')) {
        map.addSource('pdam-qgis-valves-source', {
          type: 'geojson',
          data: state.qgisValvesGeoJson as any,
        });
      }
      if (!map.getLayer('pdam-qgis-valves-circle')) {
        map.addLayer({
          id: 'pdam-qgis-valves-circle',
          type: 'circle',
          source: 'pdam-qgis-valves-source',
          ...(qgisFilterExpr ? { filter: qgisFilterExpr } : {}),
          layout: {
            visibility: accessoriesVisible ? 'visible' : 'none',
          },
          paint: {
            // Titik mengecil saat peta dijauhkan, seimbang dengan garis pipa.
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['*', ['coalesce', ['get', '_outerR'], 5], 0.55], 14, ['*', ['coalesce', ['get', '_outerR'], 5], 0.78], 17, ['coalesce', ['get', '_outerR'], 5]],
            'circle-color': ['coalesce', ['get', '_color'], '#D97706'],
            // Reservoir yang dikaitkan ke bak Distribusi memakai cincin berwarna status bak.
            'circle-stroke-color': ['coalesce', ['get', '_status'], '#ffffff'],
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, ['*', ['case', ['has', '_status'], 4.5, 1.5], 0.55], 14, ['*', ['case', ['has', '_status'], 4.5, 1.5], 0.78], 17, ['case', ['has', '_status'], 4.5, 1.5]],
            'circle-opacity': 0.95,
          },
        });
      }
      if (!map.getLayer('pdam-qgis-valves-inner')) {
        map.addLayer({
          id: 'pdam-qgis-valves-inner',
          type: 'circle',
          source: 'pdam-qgis-valves-source',
          filter: valveInnerFilterExpr,
          layout: {
            visibility: accessoriesVisible ? 'visible' : 'none',
          },
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['*', ['coalesce', ['get', '_innerR'], 2], 0.55], 14, ['*', ['coalesce', ['get', '_innerR'], 2], 0.78], 17, ['coalesce', ['get', '_innerR'], 2]],
            'circle-color': '#ffffff',
            'circle-opacity': 0.95,
          },
        });
      }
      if (!map.hasImage(IKON_RESERVOIR)) {
        const ikon = gambarIkonReservoir();
        if (ikon) map.addImage(IKON_RESERVOIR, ikon, { pixelRatio: 2 });
      }
      if (!map.getLayer('pdam-qgis-valves-icon') && map.hasImage(IKON_RESERVOIR)) {
        map.addLayer({
          id: 'pdam-qgis-valves-icon',
          type: 'symbol',
          source: 'pdam-qgis-valves-source',
          filter: filterIkonReservoir(hiddenArr),
          layout: {
            visibility: accessoriesVisible ? 'visible' : 'none',
            'icon-image': IKON_RESERVOIR,
            'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.77, 14, 1.09, 17, 1.4],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        });
      }

      // 3. SOURCE & LAYER: TITIK PELANGGAN (UNCLUSTERED GPU + SETFILTER)
      const custFilterExpr = buildCustomerFilterExpression(
        state.selectedKecamatan,
        state.filters,
        state.onlyAnomaly
      );
      const showUnclustered = state.showCustomerPoints && !state.useCluster;

      if (!map.getSource('pdam-customers-unclustered')) {
        map.addSource('pdam-customers-unclustered', {
          type: 'geojson',
          data: state.allCustomerGeoJson as any,
        });
        lastSentGeoJsonRef.current = state.allCustomerGeoJson;
      } else if (lastSentGeoJsonRef.current !== state.allCustomerGeoJson) {
        (map.getSource('pdam-customers-unclustered') as maplibregl.GeoJSONSource).setData(
          state.allCustomerGeoJson as any
        );
        lastSentGeoJsonRef.current = state.allCustomerGeoJson;
      }

      // Lingkaran utama titik pelanggan (GPU WebGL) — warna murni sesuai Wilayah/Status dengan border putih bersih
      if (!map.getLayer('pdam-customers-unclustered-circle')) {
        map.addLayer({
          id: 'pdam-customers-unclustered-circle',
          type: 'circle',
          source: 'pdam-customers-unclustered',
          ...(custFilterExpr ? { filter: custFilterExpr as any } : {}),
          layout: {
            visibility: showUnclustered ? 'visible' : 'none',
          },
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 1.85, 13, 2.9, 16, 4.2, 18, 5.2],
            'circle-color': getCircleColorExpr(state.colorBy),
            'circle-opacity': 0.95,
            'circle-stroke-color': getCircleStrokeColorExpr(state.colorBy),
            'circle-stroke-width': tebalTepi(state.colorBy, 0.6),
          },
        });
      }

      // 4. SOURCE & LAYER: TITIK PELANGGAN (MODE KLASTER SUPERCLUSTER BAWAAN MAPLIBRE)
      const showClustered = state.showCustomerPoints && state.useCluster;

      if (!map.getSource('pdam-customers-clustered')) {
        map.addSource('pdam-customers-clustered', {
          type: 'geojson',
          data: state.filteredCustomerGeoJson as any,
          cluster: true,
          clusterMaxZoom: 15,
          clusterRadius: 50,
        });
      }

      // Lingkaran Bubble Klaster
      if (!map.getLayer('pdam-customers-clusters')) {
        map.addLayer({
          id: 'pdam-customers-clusters',
          type: 'circle',
          source: 'pdam-customers-clustered',
          filter: ['has', 'point_count'],
          layout: {
            visibility: showClustered ? 'visible' : 'none',
          },
          paint: {
            'circle-color': [
              'step',
              ['get', 'point_count'],
              '#2563eb', // < 20 titik
              20,
              '#0284c7', // 20 - 50 titik
              50,
              '#4f46e5', // > 50 titik
            ],
            'circle-radius': ['step', ['get', 'point_count'], 15, 20, 18, 50, 22],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': 'rgba(255,255,255,0.92)',
            'circle-opacity': 0.92,
          },
        });
      }

      // Angka Jumlah Klaster
      if (!map.getLayer('pdam-customers-cluster-count')) {
        map.addLayer({
          id: 'pdam-customers-cluster-count',
          type: 'symbol',
          source: 'pdam-customers-clustered',
          filter: ['has', 'point_count'],
          layout: {
            visibility: showClustered ? 'visible' : 'none',
            'text-field': '{point_count_abbreviated}',
            'text-font': ['Noto Sans Bold'],
            'text-size': 11,
          },
          paint: {
            'text-color': '#ffffff',
          },
        });
      }

      // Titik Individu di dalam Mode Klaster (saat sudah terurai / di-zoom dekat)
      if (!map.getLayer('pdam-customers-cluster-unclustered')) {
        map.addLayer({
          id: 'pdam-customers-cluster-unclustered',
          type: 'circle',
          source: 'pdam-customers-clustered',
          filter: ['!', ['has', 'point_count']],
          layout: {
            visibility: showClustered ? 'visible' : 'none',
          },
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3.2, 14, 4.8, 17, 6.5],
            'circle-color': getCircleColorExpr(state.colorBy),
            'circle-opacity': 0.95,
            'circle-stroke-color': getCircleStrokeColorExpr(state.colorBy),
            'circle-stroke-width': tebalTepi(state.colorBy, 1.2),
          },
        });
      }

      styleReadyRef.current = true;
      applyLayerSettingsToMap(map, state.layerSettings, baseLayerVisibilityRef.current);
    },
    [getCircleColorExpr, getCircleStrokeColorExpr, tebalTepi]
  );

  // Helper buka popup pelanggan di koordinat MapLibre
  const openCustomerPopupOnMap = useCallback(
    (map: maplibregl.Map, customer: Pelanggan) => {
      const lngLat = toMapLibreLngLat(customer.latitude, customer.longitude);
      if (!lngLat) return;

      const wilayah = wilayahMapRef.current.get(customer.kode_wilayah);
      const color = safeColor(wilayah?.warna, '#3B6EA8');

      if (clickPopupRef.current) {
        clickPopupRef.current.remove();
      }

      const popup = new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: '280px',
        offset: 8,
      })
        .setLngLat(lngLat)
        .setHTML(buildCustomerPopupHtml(customer, color))
        .addTo(map);

      clickPopupRef.current = popup;

      // Klik di dalam popup: tombol detail, atau pelanggan lain yang bertumpuk di titik yang sama.
      popup.getElement()?.addEventListener('click', (ev) => {
        const target = ev.target as HTMLElement | null;
        const baris = target?.closest<HTMLElement>('[data-kode]');
        if (baris) {
          const lain = customerLookupRef.current.get(baris.dataset.kode ?? '');
          if (lain) onSelectRef.current(lain);
          return;
        }
        if (target?.closest('[data-detail]')) {
          onSelectRef.current(customer);
          popup.remove();
        }
      });
    },
    [buildCustomerPopupHtml]
  );

  // ── Inisialisasi Peta Utama MapLibre GL ──
  useEffect(() => {
    if (!containerRef.current) return;
    let isMounted = true;

    const initMap = () => {
      const tStart = performance.now();
      const initialStyle = resolveMapStyleSync(basemapKey, maxNativeZoom);
      if (!isMounted || !containerRef.current) return;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyle,
        center: DEFAULT_CENTER_LNGLAT,
        zoom: 12,
        minZoom: 10,
        maxZoom: 19,
        maxBounds: LOMBOK_ML_BOUNDS,
        pitch: isTilted ? 52 : 0,
        attributionControl: false,
      });

      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
      mapRef.current = map;
      onMapReady?.(map);

      const hoverPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: 'pdam-ml-tooltip',
        offset: 10,
      });
      hoverTooltipRef.current = hoverPopup;

      // Gunakan 'style.load' & 'styledata' (bukan 'load') agar titik pelanggan langsung muncul instan
      // tanpa harus menunggu ubin gambar peta (Esri/OSM) selesai diunduh dari internet!
      const handleStyleReady = () => {
        if (!isMounted || styleReadyRef.current) return;
        if (!((map as any).style && (map as any).style._loaded)) return;
        try {
          setupGisLayersOnStyle(map);
          paintInstantCanvas();
          map.triggerRepaint();
          lastRenderMsRef.current = Math.round((performance.now() - tStart) * 10) / 10;
        } catch {}
      };

      // Gambar titik secara instan di Frame 1 menggunakan kanvas jembatan sampai WebGL siap
      paintInstantCanvas();

      map.on('style.load', handleStyleReady);
      map.on('styledata', handleStyleReady);
      map.on('load', handleStyleReady);
      handleStyleReady();

      const checkWebglReady = () => {
        if (!isMounted) return;
        try {
          if (
            map.getSource('pdam-customers-unclustered') &&
            map.isSourceLoaded('pdam-customers-unclustered')
          ) {
            if (!webglCustomerReadyRef.current) {
              webglCustomerReadyRef.current = true;
              paintInstantCanvas(); // Bersihkan kanvas jembatan karena WebGL sudah mengambil alih
            }
            return;
          }
        } catch {}
        if (!webglCustomerReadyRef.current) {
          paintInstantCanvas();
        }
      };

      map.on('sourcedata', checkWebglReady);
      map.on('move', () => {
        if (!webglCustomerReadyRef.current) paintInstantCanvas();
      });
      map.on('render', checkWebglReady);

      // ── INTERAKSI KLIK & HOVER (Langsung Ditangkap oleh MapLibre GL) ──
      const interactiveLayers = [
        'pdam-customers-unclustered-circle',
        'pdam-customers-cluster-unclustered',
        'pdam-customers-clusters',
        'pdam-qgis-valves-circle',
        'pdam-qgis-pipes-line',
        'pdam-gis-area-fill',
      ];

      map.on('mousemove', (e: any) => {
        if (!styleReadyRef.current) return;
        const kursorAlat = map.getContainer().dataset.kursorAlat;
        const cursorManagedByTool = kursorAlat === 'gambar' || kursorAlat === 'bentuk';
        if (suppressGisPopupsRef.current) {
          if (kursorAlat === 'pilih') {
            const pickLayers = interactiveLayers.filter((id) => (
              !id.startsWith('pdam-customers-') && Boolean(map.getLayer(id))
            ));
            const features = pickLayers.length > 0
              ? map.queryRenderedFeatures(e.point, { layers: pickLayers })
              : [];
            map.getCanvas().style.cursor = features.length > 0 ? 'pointer' : '';
          } else if (!cursorManagedByTool) {
            map.getCanvas().style.cursor = '';
          }
          hoverPopup.remove();
          return;
        }
        const availableLayers = interactiveLayers.filter((id) => Boolean(map.getLayer(id)));
        if (availableLayers.length === 0) return;

        const features = map.queryRenderedFeatures(e.point, { layers: availableLayers });
        if (!features || features.length === 0) {
          if (!cursorManagedByTool) map.getCanvas().style.cursor = '';
          hoverPopup.remove();
          return;
        }

        if (!cursorManagedByTool) map.getCanvas().style.cursor = 'pointer';
        const topFeature = features[0];
        const layerId = topFeature.layer.id;
        const props = topFeature.properties || {};

        if (layerId === 'pdam-gis-area-fill') {
          hoverPopup
            .setLngLat(e.lngLat)
            .setHTML(`<div style="font-size:11px;line-height:1.35"><strong>${escapeHtml(String(props.nama || 'Area'))}</strong><br/><span style="color:#64748b">${escapeHtml(String(props.jenis || 'Area'))}${props.kode ? ` • ${escapeHtml(String(props.kode))}` : ''}</span></div>`)
            .addTo(map);
          return;
        }

        // Hover pada Titik Pelanggan
        if (
          layerId === 'pdam-customers-unclustered-circle' ||
          layerId === 'pdam-customers-cluster-unclustered'
        ) {
          const customer = customerLookupRef.current.get(String(props.id));
          if (customer) {
            const safeCode = escapeHtml(customer.kode_pelanggan);
            const safeName = escapeHtml(displayName(customer.nama_pelanggan, userRoleRef.current));
            const safeWilayah = escapeHtml(customer.nama_wilayah);
            const dotCol = escapeHtml(String(props.col || '#3B6EA8'));
            const setitik = titikLookupRef.current.get(kunciTitik(customer) ?? '')?.length ?? 0;
            hoverPopup
              .setLngLat(e.lngLat)
              .setHTML(
                `<div style="font-size:11px; line-height:1.35;">
                  <div style="display:flex; align-items:center; gap:5px; font-weight:700;">
                    <span style="width:7px; height:7px; border-radius:50%; background:${dotCol}; display:inline-block;"></span>
                    <span style="font-family:monospace;">${safeCode}</span>
                    <span style="font-weight:500; color:#64748b;">• ${safeWilayah}</span>
                  </div>
                  <div style="font-weight:600; margin-top:1px;">${safeName}</div>
                  ${setitik > 1 ? `<div style="margin-top:2px; color:#a855f7; font-weight:600;">${setitik} pelanggan di titik ini, klik untuk melihat semuanya</div>` : ''}
                </div>`
              )
              .addTo(map);
          }
          return;
        }

        // Hover pada Klaster
        if (layerId === 'pdam-customers-clusters') {
          const count = props.point_count || 0;
          hoverPopup
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:11px; font-weight:600;">Klaster <strong>${Number(count).toLocaleString('id-ID')}</strong> Pelanggan (Klik untuk perbesar)</div>`
            )
            .addTo(map);
          return;
        }

        // Hover pada Katup / Aksesoris Pipa
        if (layerId === 'pdam-qgis-valves-circle') {
          const rawTitle =
            getProp(props, ['nama_aksesoris', 'nama', 'name', 'keterangan', 'jenis', 'id']) ||
            'Aksesoris Jaringan';
          const diam = props._diam ? ` • Ø ${props._diam} mm` : '';
          hoverPopup
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:11px; line-height:1.3;">
                <strong>${escapeHtml(String(props._metaLabel || 'Katup Valve'))}${escapeHtml(diam)}</strong><br/>
                <span style="font-size:10px; color:#64748b;">${escapeHtml(String(rawTitle))}</span>
              </div>`
            )
            .addTo(map);
          return;
        }

        // Hover pada Garis Pipa
        if (layerId === 'pdam-qgis-pipes-line') {
          const rawTitle =
            getProp(props, ['nama_jalur', 'nama', 'name', 'jalur', 'jalan', 'lokasi', 'kode_pipa', 'id']) ||
            'Jalur Pipa PDAM';
          const subtitle = getProp(props, ['kategori', 'category', 'jenis', 'tipe']) || 'Pipa Distribusi';
          hoverPopup
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:11px; line-height:1.3;">
                <strong>${escapeHtml(String(rawTitle))}</strong><br/>
                <span style="font-size:10px; color:#64748b;">${escapeHtml(String(subtitle))}</span>
              </div>`
            )
            .addTo(map);
        }
      });

      // Klik pada Layer Interaktif
      map.on('click', async (e: any) => {
        if (!styleReadyRef.current) return;
        const availableLayers = interactiveLayers.filter((id) => Boolean(map.getLayer(id)));
        if (availableLayers.length === 0) return;

        const features = map.queryRenderedFeatures(e.point, { layers: availableLayers });
        if (!features || features.length === 0) return;

        const topFeature = features[0];
        const layerId = topFeature.layer.id;
        const props = topFeature.properties || {};

        if (suppressGisPopupsRef.current && !onFeatureClickRef.current) return;
        if (suppressGisPopupsRef.current && layerId.startsWith('pdam-customers-')) return;

        if (layerId === 'pdam-gis-area-fill') {
          const feature = { type: 'Feature', geometry: topFeature.geometry, properties: props };
          onFeatureClickRef.current?.(feature);
          if (suppressGisPopupsRef.current) return;
          const fields: [string, unknown][] = [
            ['Jenis', props.jenis],
            ['Nama', props.nama],
            ['Kode', props.kode],
            ['Valve', props.valve_id],
            ['Bak', props.bak_id],
            ['Wilayah', props.kode_wilayah],
            ['Kecamatan', props.kode_kecamatan],
            ['SPAM', props.spam],
            ['Luas', props.luas_m2 == null ? null : `${Number(props.luas_m2).toLocaleString('id-ID', { maximumFractionDigits: 0 })} m² · ${(Number(props.luas_m2) / 10000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`],
            ['Keliling', props.keliling_m == null ? null : `${Number(props.keliling_m).toLocaleString('id-ID', { maximumFractionDigits: 0 })} m`],
          ];
          const rows = fields
            .filter(([, value]) => value !== null && value !== undefined && value !== '')
            .map(([label, value]) => `<div style="display:flex;justify-content:space-between;gap:16px;padding:4px 0;border-bottom:1px solid #e2e8f0"><span style="color:#64748b">${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`)
            .join('');
          const canListCustomers = props._tabel === 'gis_area' && onFeatureClickRef.current;
          const customerCountRow = canListCustomers
            ? '<div style="display:flex;justify-content:space-between;gap:16px;padding:4px 0;border-bottom:1px solid #e2e8f0"><span style="color:#64748b">Pelanggan</span><strong data-jumlah-pelanggan>menghitung…</strong></div>'
            : '';
          const actions = props._tabel === 'gis_area' && onFeatureClickRef.current
            ? '<button data-edit-attribute="1" style="width:100%;margin-top:10px;padding:7px;border:0;border-radius:7px;background:#0f766e;color:white;font-weight:700;cursor:pointer">Ubah atribut</button><button data-list-customers="1" style="width:100%;margin-top:6px;padding:7px;border:1px solid #a7f3d0;border-radius:7px;background:#ecfdf5;color:#047857;font-weight:700;cursor:pointer">Daftar pelanggan</button>'
            : props._tabel
              ? '<div style="margin-top:10px;color:#64748b;font-size:11px">Perlu akses Master untuk mengubah atribut</div>'
              : '<div style="margin-top:10px;color:#64748b;font-size:11px">Hanya bisa diedit dari QGIS</div>';
          const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '310px', className: 'gis-area-popup' })
            .setLngLat(e.lngLat)
            .setHTML(`<div style="font:12px system-ui,sans-serif;min-width:210px;padding:4px"><strong style="font-size:14px">${escapeHtml(String(props.nama || 'Area'))}</strong><div style="margin:8px 0">${rows}${customerCountRow}</div>${actions}</div>`);
          popup.once('open', () => {
            popup.getElement()?.querySelector('[data-edit-attribute]')?.addEventListener('click', () => {
              onFeatureClickRef.current?.({ ...feature, properties: { ...props, _aksi: 'atribut' } });
              popup.remove();
            });
            popup.getElement()?.querySelector('[data-list-customers]')?.addEventListener('click', () => {
              onFeatureClickRef.current?.({ ...feature, properties: { ...props, _aksi: 'pelanggan' } });
              popup.remove();
            });
            const countElement = popup.getElement()?.querySelector<HTMLElement>('[data-jumlah-pelanggan]');
            const areaId = Number(props.id);
            if (countElement && Number.isInteger(areaId) && areaId > 0 && getAreaCustomerCountRef.current) {
              void getAreaCustomerCountRef.current(areaId)
                .then((count) => {
                  const current = popup.getElement()?.querySelector<HTMLElement>('[data-jumlah-pelanggan]');
                  if (current) current.textContent = Number(count).toLocaleString('id-ID');
                })
                .catch(() => {
                  const current = popup.getElement()?.querySelector<HTMLElement>('[data-jumlah-pelanggan]');
                  if (current) current.textContent = '—';
                });
            } else if (countElement) {
              countElement.textContent = '—';
            }
          });
          popup.addTo(map);
          clickPopupRef.current = popup;
          return;
        }

        // 1. Klik Klaster -> Perbesar (Expand Cluster)
        if (layerId === 'pdam-customers-clusters') {
          const clusterId = props.cluster_id;
          const source = map.getSource('pdam-customers-clustered') as maplibregl.GeoJSONSource;
          if (source && clusterId !== undefined) {
            try {
              const zoom = await source.getClusterExpansionZoom(clusterId);
              const coords = (topFeature.geometry as any)?.coordinates;
              if (Array.isArray(coords) && coords.length === 2) {
                map.easeTo({
                  center: [coords[0], coords[1]],
                  zoom: Math.min(zoom, 18),
                  duration: 550,
                });
              }
            } catch { }
          }
          return;
        }

        // 2. Klik Titik Pelanggan -> Buka Detail Pelanggan & Popup
        if (
          layerId === 'pdam-customers-unclustered-circle' ||
          layerId === 'pdam-customers-cluster-unclustered'
        ) {
          const code = String(props.id || '');
          const customer = customerLookupRef.current.get(code);
          if (customer) {
            onSelectRef.current(customer);
            openCustomerPopupOnMap(map, customer);
          }
          return;
        }

        // 3. Klik Pipa atau Valve QGIS -> Tampilkan Tabel Atribut Lengkap
        if (layerId === 'pdam-qgis-valves-circle' || layerId === 'pdam-qgis-pipes-line') {
          const feature = { type: 'Feature', geometry: topFeature.geometry, properties: props };
          onFeatureClickRef.current?.(feature);
          if (suppressGisPopupsRef.current) return;
          const isPoint = layerId === 'pdam-qgis-valves-circle';
          // Klik reservoir atau BPT menyorot pipa yang kolom sumbernya menunjuk ke titik itu; klik lagi mematikannya.
          if (isPoint && (props._kat === 'reservoir' || props._kat === 'bpt')) {
            const nama = String(getProp(props, ['nama_aksesoris', 'nama']) || '');
            if (nama) onSorotSumberRef.current?.(nama);
          }
          if (isPoint && props._kat === 'valve') {
            const kode = String(props.kode_aksesoris ?? '').trim();
            if (kode) onKlikValveRef.current?.({ kode, nama: String(props.nama_aksesoris ?? '') });
          }
          const rawTitle =
            getProp(props, [
              'nama_jalur', 'nama', 'name', 'jalur', 'jalan', 'lokasi',
              'keterangan', 'nama_aksesoris', 'nama_zona', 'kode_pipa', 'id',
            ]) || 'Fitur Jaringan PDAM';
          const subtitle = String(getProp(props, ['kategori', 'category', 'jenis', 'tipe']) || (isPoint ? 'Aksesoris' : 'Jalur Pipa'));

          let tableRows = '';
          for (const [k, v] of Object.entries(props)) {
            if (k.startsWith('_') || ['geom', 'geometry', 'st_asgeojson'].includes(k.toLowerCase())) continue;
            const label = escapeHtml(k.replace(/_/g, ' ').toUpperCase());
            const val = escapeHtml(String(v ?? '-'));
            tableRows += `
              <tr style="border-bottom: 1px solid rgba(148, 163, 184, 0.18);">
                <td style="padding: 3px 6px; font-size: 10px; color: #64748b; font-family: monospace;">${label}</td>
                <td style="padding: 3px 6px; font-size: 11px; font-weight: 600; text-align: right;">${val}</td>
              </tr>
            `;
          }

          const badgeColor = String(props._color || (isPoint ? '#D97706' : '#2563EB'));
          const headerTitle = isPoint
            ? `${props._metaLabel || 'Aksesoris'} ${props._diam ? `Ø${props._diam}mm` : ''}`
            : String(rawTitle);

          const html = `
            <div style="font-family: system-ui, sans-serif; min-width: 225px; padding: 11px;">
              <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px; padding-right: 14px;">
                <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: ${escapeHtml(badgeColor)};"></span>
                <span style="font-weight: 700; font-size: 13px; line-height: 1.2;">${escapeHtml(headerTitle)}</span>
              </div>
              <div style="font-size: 10px; color: #0284c7; font-weight: 600; margin-bottom: 8px; text-transform: uppercase;">
                ${escapeHtml(subtitle)} • QGIS Realtime (WebGL)
              </div>
              ${props._bakHtml ? `<div style="margin-bottom: 8px;">${props._bakHtml}</div>` : ''}
              <table style="width: 100%; border-collapse: collapse; margin-bottom: 6px;">
                ${tableRows}
              </table>
              ${props._tabel && onFeatureClickRef.current
                ? '<button data-edit-attribute="1" style="width:100%;margin-bottom:8px;padding:7px;border:0;border-radius:7px;background:#0f766e;color:white;font-weight:700;cursor:pointer">Ubah atribut</button>'
                : `<div style="margin-bottom:8px;color:#64748b;font-size:10px">${props._tabel ? 'Perlu akses Master untuk mengubah atribut' : 'Hanya bisa diedit dari QGIS'}</div>`}
              <div style="font-size: 9px; color: #94a3b8; text-align: right; font-style: italic;">
                Sumber: Database GIS Kantor
              </div>
            </div>
          `;

          if (clickPopupRef.current) clickPopupRef.current.remove();
          clickPopupRef.current = new maplibregl.Popup({
            closeButton: true,
            maxWidth: '320px',
          })
            .setLngLat(e.lngLat)
            .setHTML(html)
            .addTo(map);
          if (props._tabel) {
            clickPopupRef.current.once('open', () => {
              clickPopupRef.current?.getElement()?.querySelector('[data-edit-attribute]')?.addEventListener('click', () => {
                onFeatureClickRef.current?.({ ...feature, properties: { ...props, _aksi: 'atribut' } });
                clickPopupRef.current?.remove();
              });
            });
          }
        }
      });
    };

    initMap();

    return () => {
      isMounted = false;
      styleReadyRef.current = false;
      if (pulseMarkerRef.current) {
        pulseMarkerRef.current.remove();
        pulseMarkerRef.current = null;
      }
      if (clickPopupRef.current) {
        clickPopupRef.current.remove();
        clickPopupRef.current = null;
      }
      if (hoverTooltipRef.current) {
        hoverTooltipRef.current.remove();
        hoverTooltipRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      onMapReady?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Pemantauan FPS Real-time & Pelaporan Metrik Performa ──
  useEffect(() => {
    if (!onMetricsUpdate) return;
    let frameCount = 0;
    let lastTime = performance.now();
    let rafId: number;

    const measureFps = (now: number) => {
      frameCount++;
      if (now - lastTime >= 1000) {
        fpsRef.current = Math.min(60, Math.round((frameCount * 1000) / (now - lastTime)));
        frameCount = 0;
        lastTime = now;

        if (onMetricsUpdate) {
          onMetricsUpdate({
            engine: 'MapLibre GL (WebGL GPU)',
            renderTimeMs: lastRenderMsRef.current,
            filterTimeMs: lastFilterMsRef.current,
            fps: fpsRef.current,
            activePoints: filteredCustomers.length,
            totalPoints: allCustomers.length,
            ...payloadMetrics,
          });
        }
      }
      rafId = requestAnimationFrame(measureFps);
    };

    rafId = requestAnimationFrame(measureFps);
    return () => cancelAnimationFrame(rafId);
  }, [filteredCustomers.length, allCustomers.length, payloadMetrics, onMetricsUpdate]);

  // ── Ganti Basemap Secara Mulus & Pasang Ulang Layer GIS ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentBasemapRef.current === basemapKey) return;
    currentBasemapRef.current = basemapKey;
    styleReadyRef.current = false;
    webglCustomerReadyRef.current = false;
    lastSentGeoJsonRef.current = null;
    baseLayerVisibilityRef.current.clear();
    paintInstantCanvas();

    const nextStyle = resolveMapStyleSync(basemapKey, maxNativeZoom);
    map.setStyle(nextStyle);
    const onStyleLoad = () => {
      if (mapRef.current && !styleReadyRef.current && (mapRef.current as any).style?._loaded) {
        setupGisLayersOnStyle(mapRef.current);
        mapRef.current.triggerRepaint();
      }
    };
    map.once('style.load', onStyleLoad);
    map.once('styledata', onStyleLoad);
    onStyleLoad();
  }, [basemapKey, maxNativeZoom, setupGisLayersOnStyle, paintInstantCanvas]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    applyLayerSettingsToMap(map, layerSettings, baseLayerVisibilityRef.current);
  }, [layerSettings]);

  // ── Update Data Sumber Titik Pelanggan (All Customers) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!styleReadyRef.current) {
      if ((map as any).style && (map as any).style._loaded) {
        setupGisLayersOnStyle(map);
      } else {
        return;
      }
    }
    const src = map.getSource('pdam-customers-unclustered') as maplibregl.GeoJSONSource | undefined;
    if (src && lastSentGeoJsonRef.current !== allCustomerGeoJson) {
      const t0 = performance.now();
      webglCustomerReadyRef.current = false;
      lastSentGeoJsonRef.current = allCustomerGeoJson;
      paintInstantCanvas();
      src.setData(allCustomerGeoJson as any);
      map.triggerRepaint();
      lastRenderMsRef.current = Math.round((performance.now() - t0) * 10) / 10;
    }
  }, [allCustomerGeoJson, setupGisLayersOnStyle, paintInstantCanvas]);

  // ── Perbarui Kanvas Instan Saat Filter / Pewarnaan / Visibilitas Berubah Sebelum WebGL Siap ──
  useEffect(() => {
    if (!webglCustomerReadyRef.current) {
      paintInstantCanvas();
    }
  }, [filteredCustomers, colorBy, distribusiWarna, distribusiPelanggan, spamPelanggan, showCustomerPoints, useCluster, paintInstantCanvas]);

  // ── Update Data Sumber Klaster ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource('pdam-customers-clustered') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(filteredCustomerGeoJson as any);
    }
  }, [filteredCustomerGeoJson]);

  // ── Eksekusi Filter Titik Pelanggan Lewat GPU `map.setFilter(...)` ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const t0 = performance.now();
    const filterExpr = buildCustomerFilterExpression(selectedKecamatan, filters, onlyAnomaly);

    if (map.getLayer('pdam-customers-unclustered-circle')) {
      map.setFilter('pdam-customers-unclustered-circle', filterExpr as any);
    }
    lastFilterMsRef.current = Math.round((performance.now() - t0) * 100) / 100;
  }, [selectedKecamatan, filters, onlyAnomaly]);

  // ── Update Mode Klaster vs Sebaran Titik & Visibilitas Pelanggan ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const unclusteredVis = showCustomerPoints && !useCluster ? 'visible' : 'none';
    const clusteredVis = showCustomerPoints && useCluster ? 'visible' : 'none';

    if (map.getLayer('pdam-customers-unclustered-circle')) {
      map.setLayoutProperty('pdam-customers-unclustered-circle', 'visibility', unclusteredVis);
    }
    for (const id of [
      'pdam-customers-clusters',
      'pdam-customers-cluster-count',
      'pdam-customers-cluster-unclustered',
    ]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', clusteredVis);
    }
  }, [showCustomerPoints, useCluster]);

  // ── Update Mode Pewarnaan Titik (`match` berdasarkan status vs wilayah) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const colorExpr = getCircleColorExpr(colorBy);

    for (const [id, tepi] of [['pdam-customers-unclustered-circle', 0.6], ['pdam-customers-cluster-unclustered', 1.2]] as const) {
      if (!map.getLayer(id)) continue;
      map.setPaintProperty(id, 'circle-color', colorExpr);
      map.setPaintProperty(id, 'circle-stroke-color', getCircleStrokeColorExpr(colorBy));
      map.setPaintProperty(id, 'circle-stroke-width', tebalTepi(colorBy, tepi));
    }
  }, [colorBy, distribusiWarna, getCircleColorExpr, getCircleStrokeColorExpr, tebalTepi]);

  // ── Update sorotan pipa terdekat pelanggan terpilih ──
  useEffect(() => {
    const src = mapRef.current?.getSource('pdam-tautan-source') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(tautanGeoJson as any);
  }, [tautanGeoJson]);

  // ── Update Layer Pipa & Aksesoris QGIS ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const pipeSrc = map.getSource('pdam-qgis-pipes-source') as maplibregl.GeoJSONSource | undefined;
    if (pipeSrc) pipeSrc.setData(qgisPipesGeoJson as any);

    const valveSrc = map.getSource('pdam-qgis-valves-source') as maplibregl.GeoJSONSource | undefined;
    if (valveSrc) valveSrc.setData(qgisValvesGeoJson as any);
    const areaSrc = map.getSource('pdam-gis-area-source') as maplibregl.GeoJSONSource | undefined;
    if (areaSrc) areaSrc.setData(gisAreaGeoJson as any);
  }, [qgisPipesGeoJson, qgisValvesGeoJson, gisAreaGeoJson]);

  // ── Update Visibilitas & Filter `hiddenLayers` pada Layer QGIS ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const pipeVis = qgisLayerActive && !hiddenLayers.has(LAYER_HIDDEN_KEYS.pipa) ? 'visible' : 'none';
    const accessoriesVis = qgisLayerActive && !hiddenLayers.has(LAYER_HIDDEN_KEYS.aksesoris) ? 'visible' : 'none';
    const hiddenAreaTypes = AREA_LAYER_TYPES
      .filter((area) => hiddenLayers.has(LAYER_HIDDEN_KEYS.area[area.id]))
      .map((area) => area.id);
    const areaFilter = hiddenAreaTypes.length > 0
      ? ['!', ['in', ['get', 'jenis'], ['literal', hiddenAreaTypes]]]
      : null;
    const areaVis = qgisLayerActive && AREA_LAYER_TYPES.some(
      (area) => !hiddenLayers.has(LAYER_HIDDEN_KEYS.area[area.id]),
    ) ? 'visible' : 'none';
    const hiddenArr = Array.from(hiddenLayers);
    const filterExpr: any =
      hiddenArr.length > 0 ? ['!', ['in', ['get', '_layerKey'], ['literal', hiddenArr]]] : null;
    const valveInnerFilterExpr: any =
      hiddenArr.length > 0
        ? ['all', ['!', ['in', ['get', '_layerKey'], ['literal', hiddenArr]]], ['==', ['get', '_hasDot'], 1]]
        : ['==', ['get', '_hasDot'], 1];

    if (map.getLayer('pdam-qgis-pipes-line')) {
      map.setLayoutProperty('pdam-qgis-pipes-line', 'visibility', pipeVis);
      map.setFilter('pdam-qgis-pipes-line', filterExpr);
    }
    if (map.getLayer('pdam-qgis-valves-circle')) {
      map.setLayoutProperty('pdam-qgis-valves-circle', 'visibility', accessoriesVis);
      map.setFilter('pdam-qgis-valves-circle', filterExpr);
    }
    if (map.getLayer('pdam-qgis-valves-inner')) {
      map.setLayoutProperty('pdam-qgis-valves-inner', 'visibility', accessoriesVis);
      map.setFilter('pdam-qgis-valves-inner', valveInnerFilterExpr);
    }
    if (map.getLayer('pdam-qgis-valves-icon')) {
      map.setLayoutProperty('pdam-qgis-valves-icon', 'visibility', accessoriesVis);
      map.setFilter('pdam-qgis-valves-icon', filterIkonReservoir(hiddenArr));
    }
    for (const id of ['pdam-gis-area-fill', 'pdam-gis-area-outline', 'pdam-gis-area-label']) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', areaVis);
        map.setFilter(id, areaFilter as any);
      }
    }
  }, [qgisLayerActive, hiddenLayers]);

  // ── Update Layer Batas Wilayah Kecamatan & Dekade ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const boundSrc = map.getSource('pdam-boundaries-source') as maplibregl.GeoJSONSource | undefined;
    if (boundSrc) boundSrc.setData(boundariesGeoJson as any);

    const centSrc = map.getSource('pdam-centroids-source') as maplibregl.GeoJSONSource | undefined;
    if (centSrc) centSrc.setData(centroidsGeoJson as any);

    const vis = showBoundaries ? 'visible' : 'none';
    for (const id of ['pdam-boundaries-fill', 'pdam-boundaries-line', 'pdam-centroids-label']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
    }
  }, [boundariesGeoJson, centroidsGeoJson, showBoundaries]);

  // ── Update Kamera Miring 3D Native WebGL (`pitch`) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: isTilted ? 52 : 0,
      ...(!isTilted && { bearing: 0 }),
      duration: 600,
    });
  }, [isTilted]);

  // ── Navigasi FlyTo Saat Pencarian / Pilih Pelanggan / Pilih Kecamatan (`targetPoint`) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !targetPoint) return;

    // Konversi aman [lat, lng] -> [lng, lat]
    const lngLat = toMapLibreLngLat(targetPoint[0], targetPoint[1]);
    if (!lngLat) return;

    map.flyTo({
      center: lngLat,
      zoom: targetZoom,
      duration: 1100,
      essential: true,
    });
  }, [targetPoint, targetZoom]);

  // ── Buka Popup Saat Pelanggan Dipilih dari Pencarian ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedCustomer) {
      if (clickPopupRef.current) {
        clickPopupRef.current.remove();
        clickPopupRef.current = null;
      }
      return;
    }
    openCustomerPopupOnMap(map, selectedCustomer);
  }, [selectedCustomer, openCustomerPopupOnMap]);

  // ── Visual Pulse Overlay pada Titik yang Dipilih ──
  useEffect(() => {
    const map = mapRef.current;
    if (pulseMarkerRef.current) {
      pulseMarkerRef.current.remove();
      pulseMarkerRef.current = null;
    }

    if (!map || !pulsePosition || !pulseActive) return;
    const lngLat = toMapLibreLngLat(pulsePosition[0], pulsePosition[1]);
    if (!lngLat) return;

    const el = document.createElement('div');
    el.className = 'gis-selected-pulse-wrapper';
    el.innerHTML = `
      <div class="gis-selected-pulse">
        <div class="gis-selected-pulse-ring"></div>
        <div class="gis-selected-pulse-ring gis-selected-pulse-ring-2"></div>
        <div class="gis-selected-pulse-dot"></div>
      </div>
    `;

    const marker = new maplibregl.Marker({
      element: el,
      anchor: 'center',
    })
      .setLngLat(lngLat)
      .addTo(map);

    pulseMarkerRef.current = marker;

    return () => {
      if (pulseMarkerRef.current) {
        pulseMarkerRef.current.remove();
        pulseMarkerRef.current = null;
      }
    };
  }, [pulsePosition, pulseActive]);

  // ── Penanda Bak ──
  useEffect(() => {
    const map = mapRef.current;
    const bersihkan = () => {
      for (const m of sumberMarkerRef.current) m.remove();
      sumberMarkerRef.current = [];
    };
    bersihkan();
    if (!map || !sumber) return;
    for (const b of sumber) {
    const lngLat = toMapLibreLngLat(b.lat, b.lng);
    if (!lngLat) continue;

    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'gis-sumber-marker';
    el.setAttribute('aria-label', b.nama);
    const warnaBak = safeColor(b.warna, '#3B6EA8');
    // Ikon bak: bak terbuka dengan permukaan air, diwarnai menurut status bak.
    el.innerHTML =
      '<span class="gis-sumber-pin" style="border-color:' + warnaBak + ';color:' + warnaBak + '">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 12.5c1.3-1 2.7-1 4 0s2.7 1 4 0 2.7-1 4 0 2.7 1 4 0V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="currentColor" fill-opacity=".22" stroke="none"/>' +
      '<path d="M4 5v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5"/>' +
      '<path d="M4 12.5c1.3-1 2.7-1 4 0s2.7 1 4 0 2.7-1 4 0 2.7 1 4 0"/>' +
      '</svg></span><span class="gis-sumber-label">' + escapeHtml(b.nama) + '</span>';

    const popup = new maplibregl.Popup({ offset: 18, closeButton: false, maxWidth: '260px', className: 'gis-sumber-popup' }).setHTML(b.html);
    sumberMarkerRef.current.push(new maplibregl.Marker({ element: el, anchor: 'top' }).setLngLat(lngLat).setPopup(popup).addTo(map));
    }
    return bersihkan;
  }, [sumber]);

  // ── Penanda Sumber Air ──
  useEffect(() => {
    const map = mapRef.current;
    const bersihkan = () => {
      for (const m of titikSumberRef.current) m.remove();
      titikSumberRef.current = [];
    };
    bersihkan();
    if (!map || !titikSumber) return;
    for (const s of titikSumber) {
      const lngLat = toMapLibreLngLat(s.lat, s.lng);
      if (!lngLat) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'gis-sumber-marker';
      el.setAttribute('aria-label', s.nama);
      const warna = safeColor(s.warna, '#3B6EA8');
      el.innerHTML =
        '<span class="gis-sumber-pin" style="border-radius:50%;border-color:' + warna + ';color:' + warna + '">' +
        '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 3.2c3.2 3.9 5.6 6.9 5.6 10.1a5.6 5.6 0 0 1-11.2 0c0-3.2 2.4-6.2 5.6-10.1z"/>' +
        '</svg></span><span class="gis-sumber-label">' + escapeHtml(s.nama) + '</span>';
      const popup = new maplibregl.Popup({ offset: 18, closeButton: false, maxWidth: '260px', className: 'gis-sumber-popup' }).setHTML(s.html);
      titikSumberRef.current.push(new maplibregl.Marker({ element: el, anchor: 'top' }).setLngLat(lngLat).setPopup(popup).addTo(map));
    }
    return bersihkan;
  }, [titikSumber]);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />
      <canvas
        ref={instantCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-[1]"
      />
    </div>
  );
}
