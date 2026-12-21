import type { Map as MapLibreMap } from 'maplibre-gl';

export const AREA_LAYER_TYPES = [
  { id: 'zona', label: 'Zona', color: '#059669' },
  { id: 'wilayah', label: 'Wilayah', color: '#2563EB' },
  { id: 'kecamatan', label: 'Kecamatan', color: '#64748B' },
  { id: 'spam', label: 'SPAM', color: '#7C3AED' },
  { id: 'aset', label: 'Aset', color: '#EA580C' },
] as const;

export const LAYER_GROUPS = [
  'pelanggan',
  'aksesoris',
  'pipa',
  'area',
  'batas',
  'basemap',
] as const;

export type AreaLayerType = (typeof AREA_LAYER_TYPES)[number]['id'];
export type LayerGroup = (typeof LAYER_GROUPS)[number];
export type LayerVisibilityTarget =
  | 'pelanggan'
  | 'aksesoris'
  | 'pipa'
  | 'batas'
  | 'basemap'
  | 'area-all'
  | `area:${AreaLayerType}`;
export type BaseLayerVisibility = 'visible' | 'none';

export type LayerSettings = {
  order: LayerGroup[];
  opacity: Record<LayerGroup, number>;
  visibility: {
    pelanggan: boolean;
    aksesoris: boolean;
    pipa: boolean;
    area: Record<AreaLayerType, boolean>;
    batas: boolean;
    basemap: boolean;
  };
  qgisActive: boolean;
};

export const LAYER_MANAGER_STORAGE_KEY = 'pdam_layer_manager_v1';

export const LAYER_HIDDEN_KEYS = {
  pipa: '__pdam_manager_pipa__',
  aksesoris: '__pdam_manager_aksesoris__',
  area: {
    zona: '__pdam_manager_area_zona__',
    wilayah: '__pdam_manager_area_wilayah__',
    kecamatan: '__pdam_manager_area_kecamatan__',
    spam: '__pdam_manager_area_spam__',
    aset: '__pdam_manager_area_aset__',
  },
} as const;
export const LAYER_MANAGER_HIDDEN_KEYS = [
  LAYER_HIDDEN_KEYS.pipa,
  LAYER_HIDDEN_KEYS.aksesoris,
  ...Object.values(LAYER_HIDDEN_KEYS.area),
];

export const DEFAULT_LAYER_SETTINGS: LayerSettings = {
  order: [...LAYER_GROUPS],
  opacity: {
    pelanggan: 100,
    aksesoris: 100,
    pipa: 100,
    area: 100,
    batas: 100,
    basemap: 100,
  },
  visibility: {
    pelanggan: true,
    aksesoris: true,
    pipa: true,
    area: { zona: true, wilayah: true, kecamatan: true, spam: true, aset: true },
    batas: false,
    basemap: true,
  },
  qgisActive: false,
};

function normalizeOpacity(value: unknown, fallback: number) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(100, numeric)) : fallback;
}

function normalizeVisibility(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

export function readLayerSettings(): LayerSettings {
  if (typeof window === 'undefined') return DEFAULT_LAYER_SETTINGS;
  try {
    const saved = JSON.parse(localStorage.getItem(LAYER_MANAGER_STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return DEFAULT_LAYER_SETTINGS;
    const validOrder = Array.isArray(saved.order)
      ? saved.order
        .filter((group: unknown): group is LayerGroup => LAYER_GROUPS.includes(group as LayerGroup) && group !== 'basemap')
        .filter((group: LayerGroup, index: number, items: LayerGroup[]) => items.indexOf(group) === index)
      : [];
    const order = [
      ...validOrder,
      ...LAYER_GROUPS.filter((group) => group !== 'basemap' && !validOrder.includes(group)),
      'basemap' as const,
    ];
    const savedVisibility = saved.visibility && typeof saved.visibility === 'object' ? saved.visibility : {};
    const savedArea = savedVisibility.area && typeof savedVisibility.area === 'object' ? savedVisibility.area : {};
    const savedOpacity = saved.opacity && typeof saved.opacity === 'object' ? saved.opacity : {};

    return {
      order,
      opacity: {
        pelanggan: normalizeOpacity(savedOpacity.pelanggan, DEFAULT_LAYER_SETTINGS.opacity.pelanggan),
        aksesoris: normalizeOpacity(savedOpacity.aksesoris, DEFAULT_LAYER_SETTINGS.opacity.aksesoris),
        pipa: normalizeOpacity(savedOpacity.pipa, DEFAULT_LAYER_SETTINGS.opacity.pipa),
        area: normalizeOpacity(savedOpacity.area, DEFAULT_LAYER_SETTINGS.opacity.area),
        batas: normalizeOpacity(savedOpacity.batas, DEFAULT_LAYER_SETTINGS.opacity.batas),
        basemap: normalizeOpacity(savedOpacity.basemap, DEFAULT_LAYER_SETTINGS.opacity.basemap),
      },
      visibility: {
        pelanggan: normalizeVisibility(savedVisibility.pelanggan, DEFAULT_LAYER_SETTINGS.visibility.pelanggan),
        aksesoris: normalizeVisibility(savedVisibility.aksesoris, DEFAULT_LAYER_SETTINGS.visibility.aksesoris),
        pipa: normalizeVisibility(savedVisibility.pipa, DEFAULT_LAYER_SETTINGS.visibility.pipa),
        area: {
          zona: normalizeVisibility(savedArea.zona, DEFAULT_LAYER_SETTINGS.visibility.area.zona),
          wilayah: normalizeVisibility(savedArea.wilayah, DEFAULT_LAYER_SETTINGS.visibility.area.wilayah),
          kecamatan: normalizeVisibility(savedArea.kecamatan, DEFAULT_LAYER_SETTINGS.visibility.area.kecamatan),
          spam: normalizeVisibility(savedArea.spam, DEFAULT_LAYER_SETTINGS.visibility.area.spam),
          aset: normalizeVisibility(savedArea.aset, DEFAULT_LAYER_SETTINGS.visibility.area.aset),
        },
        batas: normalizeVisibility(savedVisibility.batas, DEFAULT_LAYER_SETTINGS.visibility.batas),
        basemap: normalizeVisibility(savedVisibility.basemap, DEFAULT_LAYER_SETTINGS.visibility.basemap),
      },
      qgisActive: normalizeVisibility(saved.qgisActive, DEFAULT_LAYER_SETTINGS.qgisActive),
    };
  } catch {
    return DEFAULT_LAYER_SETTINGS;
  }
}

export function hiddenKeysFromSettings(settings: LayerSettings) {
  const hidden = new Set<string>();
  if (!settings.visibility.pipa) hidden.add(LAYER_HIDDEN_KEYS.pipa);
  if (!settings.visibility.aksesoris) hidden.add(LAYER_HIDDEN_KEYS.aksesoris);
  for (const area of AREA_LAYER_TYPES) {
    if (!settings.visibility.area[area.id]) hidden.add(LAYER_HIDDEN_KEYS.area[area.id]);
  }
  return hidden;
}

const GROUP_MAP_LAYERS: Record<LayerGroup, string[]> = {
  pelanggan: [
    'pdam-customers-clusters',
    'pdam-customers-cluster-count',
    'pdam-customers-cluster-unclustered',
    'pdam-customers-unclustered-circle',
  ],
  aksesoris: [
    'pdam-qgis-valves-circle',
    'pdam-qgis-valves-inner',
    'pdam-qgis-valves-icon',
  ],
  pipa: ['pdam-qgis-pipes-line'],
  area: ['pdam-gis-area-fill', 'pdam-gis-area-outline', 'pdam-gis-area-label'],
  batas: ['pdam-boundaries-fill', 'pdam-boundaries-line', 'pdam-centroids-label'],
  basemap: [],
};

const BASEMAP_LAYER_IDS = new Set(['pdam-raster-bg', 'pdam-raster-layer']);

export function applyLayerSettingsToMap(
  map: MapLibreMap,
  settings: LayerSettings,
  baseLayerVisibility: Map<string, BaseLayerVisibility>,
) {
  if (!map.isStyleLoaded()) return;
  const layers = map.getStyle().layers ?? [];
  const groupLayerIds = new Set(Object.values(GROUP_MAP_LAYERS).flat());
  const overlayAnchor = layers.find((layer) =>
    layer.id.startsWith('pdam-') && !groupLayerIds.has(layer.id) && !BASEMAP_LAYER_IDS.has(layer.id),
  )?.id;

  for (const group of [...settings.order].reverse()) {
    for (const layerId of GROUP_MAP_LAYERS[group]) {
      if (map.getLayer(layerId)) {
        map.moveLayer(layerId, overlayAnchor && map.getLayer(overlayAnchor) ? overlayAnchor : undefined);
      }
    }
  }

  const opacity = Object.fromEntries(
    Object.entries(settings.opacity).map(([group, value]) => [group, Math.max(0, Math.min(1, value / 100))]),
  ) as Record<LayerGroup, number>;
  const paint = (id: string, property: string, value: unknown) => {
    if (map.getLayer(id)) map.setPaintProperty(id, property as any, value as any);
  };

  paint('pdam-customers-unclustered-circle', 'circle-opacity', 0.95 * opacity.pelanggan);
  paint('pdam-customers-cluster-unclustered', 'circle-opacity', 0.95 * opacity.pelanggan);
  paint('pdam-customers-clusters', 'circle-opacity', 0.92 * opacity.pelanggan);
  paint('pdam-customers-cluster-count', 'text-opacity', opacity.pelanggan);

  paint('pdam-qgis-pipes-line', 'line-opacity', ['*', ['coalesce', ['get', '_op'], 0.92], opacity.pipa]);
  paint('pdam-qgis-valves-circle', 'circle-opacity', 0.95 * opacity.aksesoris);
  paint('pdam-qgis-valves-inner', 'circle-opacity', 0.95 * opacity.aksesoris);
  paint('pdam-qgis-valves-icon', 'icon-opacity', opacity.aksesoris);

  paint('pdam-gis-area-fill', 'fill-opacity', 0.18 * opacity.area);
  paint('pdam-gis-area-outline', 'line-opacity', 0.95 * opacity.area);
  paint('pdam-gis-area-label', 'text-opacity', opacity.area);
  paint('pdam-boundaries-fill', 'fill-opacity', ['*', ['case', ['==', ['get', 'isSelected'], 1], 0.07, 0.025], opacity.batas]);
  paint('pdam-boundaries-line', 'line-opacity', 0.75 * opacity.batas);
  paint('pdam-centroids-label', 'text-opacity', opacity.batas);
  paint('pdam-raster-layer', 'raster-opacity', opacity.basemap);

  for (const layer of layers) {
    const isBasemap = !layer.id.startsWith('pdam-') || BASEMAP_LAYER_IDS.has(layer.id);
    if (!isBasemap) continue;
    if (!baseLayerVisibility.has(layer.id)) {
      baseLayerVisibility.set(
        layer.id,
        map.getLayoutProperty(layer.id, 'visibility') === 'none' ? 'none' : 'visible',
      );
    }
    map.setLayoutProperty(
      layer.id,
      'visibility',
      settings.visibility.basemap ? baseLayerVisibility.get(layer.id) ?? 'visible' : 'none',
    );
  }
}
