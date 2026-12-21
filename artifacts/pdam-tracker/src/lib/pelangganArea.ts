type Position = [number, number];

type PolygonArea = {
  type: 'Polygon';
  coordinates: Position[][];
};

type MultiPolygonArea = {
  type: 'MultiPolygon';
  coordinates: Position[][][];
};

type AreaGeometry = PolygonArea | MultiPolygonArea | { type?: string; coordinates?: unknown } | null | undefined;

type PartArea = {
  outer: Position[];
  holes: Position[][];
  west: number;
  east: number;
  south: number;
  north: number;
};

function isPosition(value: unknown): value is Position {
  return Array.isArray(value)
    && value.length >= 2
    && Number.isFinite(value[0])
    && Number.isFinite(value[1]);
}

function ringContains(point: Position, ring: Position[]) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    const cross = (point[0] - x1) * (y2 - y1) - (point[1] - y1) * (x2 - x1);
    if (
      Math.abs(cross) < 1e-12
      && point[0] >= Math.min(x1, x2)
      && point[0] <= Math.max(x1, x2)
      && point[1] >= Math.min(y1, y2)
      && point[1] <= Math.max(y1, y2)
    ) return true;

    if ((y1 > point[1]) !== (y2 > point[1])) {
      const intersection = ((x2 - x1) * (point[1] - y1)) / (y2 - y1) + x1;
      if (point[0] < intersection) inside = !inside;
    }
  }
  return inside;
}

function toPartArea(rings: unknown): PartArea | null {
  if (!Array.isArray(rings) || !Array.isArray(rings[0])) return null;
  const outer = rings[0].filter(isPosition);
  if (outer.length < 3) return null;
  const holes = rings.slice(1)
    .filter(Array.isArray)
    .map((ring: unknown[]) => ring.filter(isPosition))
    .filter((ring: Position[]) => ring.length >= 3);
  const longitudes = outer.map(([longitude]) => longitude);
  const latitudes = outer.map(([, latitude]) => latitude);
  return {
    outer,
    holes,
    west: Math.min(...longitudes),
    east: Math.max(...longitudes),
    south: Math.min(...latitudes),
    north: Math.max(...latitudes),
  };
}

export function pelangganDalamArea<T extends { latitude: number; longitude: number }>(
  geometry: AreaGeometry,
  customers: T[],
): T[] {
  if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) return [];
  if (!Array.isArray(geometry.coordinates)) return [];

  const polygons = geometry.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry.coordinates;
  const parts = polygons
    .map((polygon) => toPartArea(polygon))
    .filter((part): part is PartArea => part !== null);

  if (!parts.length) return [];

  return customers.filter((customer) => {
    const { latitude, longitude } = customer;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) return false;
    const point: Position = [longitude, latitude];
    return parts.some((part) => {
      if (
        longitude < part.west
        || longitude > part.east
        || latitude < part.south
        || latitude > part.north
        || !ringContains(point, part.outer)
      ) return false;
      return !part.holes.some((hole) => ringContains(point, hole));
    });
  });
}
