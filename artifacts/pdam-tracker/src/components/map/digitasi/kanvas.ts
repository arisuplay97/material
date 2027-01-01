import type { Map as MapLibreMap } from 'maplibre-gl';
import { pipaPeta, type Fitur } from '@/lib/topologiDigitasi';
function garisGeometri(feature: Fitur) {
  const geometry = feature.geometry;
  if (!geometry) return [] as number[][][];
  if (geometry.type === 'LineString') return [geometry.coordinates as number[][]];
  if (geometry.type === 'MultiLineString') return geometry.coordinates as number[][][];
  if (geometry.type === 'Polygon') return geometry.coordinates as number[][][];
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates as number[][][][]).flat();
  return [];
}

export function koordinatTerdekat(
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
    const isPipe =
      includePipes &&
      pipaPeta(feature) &&
      (feature.geometry?.type === 'LineString' || feature.geometry?.type === 'MultiLineString');
    if (!isArea && !isPipe) continue;
    for (const line of garisGeometri(feature)) {
      for (let index = 1; index < line.length; index += 1) {
        const start = line[index - 1];
        const end = line[index];
        if (
          !Number.isFinite(start?.[0]) ||
          !Number.isFinite(start?.[1]) ||
          !Number.isFinite(end?.[0]) ||
          !Number.isFinite(end?.[1])
        )
          continue;
        const a = context.project(start[0], start[1]);
        const b = context.project(end[0], end[1]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const denominator = dx * dx + dy * dy;
        const fraction =
          denominator === 0
            ? 0
            : Math.max(0, Math.min(1, ((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / denominator));
        const x = a.x + fraction * dx;
        const y = a.y + fraction * dy;
        const distance = Math.hypot(pointer.x - x, pointer.y - y);
        if (distance <= nearestDistance) {
          nearestDistance = distance;
          nearest = [start[0] + fraction * (end[0] - start[0]), start[1] + fraction * (end[1] - start[1])];
        }
      }
    }
  }

  return nearest;
}

export function fiturDekatKursor(map: MapLibreMap, event: { containerX: number; containerY: number }) {
  const bounds: [[number, number], [number, number]] = [
    [event.containerX - 10, event.containerY - 10],
    [event.containerX + 10, event.containerY + 10],
  ];
  return map
    .queryRenderedFeatures(bounds)
    .filter((feature) => !feature.properties?.mode && feature.geometry)
    .map((feature) => ({
      type: 'Feature' as const,
      geometry: feature.geometry,
      properties: (feature.properties || {}) as Record<string, any>,
    }));
}
