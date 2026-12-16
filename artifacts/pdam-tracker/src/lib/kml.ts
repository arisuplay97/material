type Position = [number, number, ...number[]];
type Ring = Position[];
type PolygonCoordinates = Ring[];

type KmlGeometry =
  | { type: 'Polygon'; coordinates: PolygonCoordinates }
  | { type: 'MultiPolygon'; coordinates: PolygonCoordinates[] }
  | null;

export interface KmlFeature {
  geometry: KmlGeometry;
  properties?: Record<string, unknown> | null;
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function coordinates(ring: Ring) {
  return ring.map((position) => position.map((value) => Number(value)).join(',')).join(' ');
}

function polygon(coordinatesByRing: PolygonCoordinates) {
  const [outer, ...holes] = coordinatesByRing;
  if (!outer?.length) return '';
  const outerBoundary = `<outerBoundaryIs><LinearRing><coordinates>${coordinates(outer)}</coordinates></LinearRing></outerBoundaryIs>`;
  const innerBoundaries = holes
    .filter((ring) => ring.length > 0)
    .map((ring) => `<innerBoundaryIs><LinearRing><coordinates>${coordinates(ring)}</coordinates></LinearRing></innerBoundaryIs>`)
    .join('');
  return `<Polygon>${outerBoundary}${innerBoundaries}</Polygon>`;
}

function geometry(feature: KmlFeature) {
  if (feature.geometry?.type === 'Polygon') return polygon(feature.geometry.coordinates);
  if (feature.geometry?.type === 'MultiPolygon') {
    const parts = feature.geometry.coordinates.map(polygon).filter(Boolean);
    return parts.length ? `<MultiGeometry>${parts.join('')}</MultiGeometry>` : '';
  }
  return '';
}

function nilai(value: unknown) {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function placemark(feature: KmlFeature) {
  const featureGeometry = geometry(feature);
  if (!featureGeometry) return '';
  const properties = feature.properties || {};
  const name = properties.nama ?? properties.name ?? properties.kode ?? 'Area tanpa nama';
  const extendedData = Object.entries(properties)
    .filter(([key]) => !key.startsWith('_') && key !== 'geom')
    .map(([key, value]) => `<Data name="${escapeXml(key)}"><value>${escapeXml(nilai(value))}</value></Data>`)
    .join('');
  return `<Placemark><name>${escapeXml(nilai(name))}</name>${extendedData ? `<ExtendedData>${extendedData}</ExtendedData>` : ''}${featureGeometry}</Placemark>`;
}

export function generateAreaKml(features: KmlFeature[], documentName = 'Area GIS') {
  const placemarks = features.map(placemark).filter(Boolean).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escapeXml(documentName)}</name>${placemarks}</Document></kml>`;
}
