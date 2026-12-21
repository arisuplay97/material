const EARTH_RADIUS_M = 6_371_008.8;
const TO_RADIANS = Math.PI / 180;

type Position = number[];

function haversineDistance(a: Position, b: Position) {
  const latitude1 = a[1] * TO_RADIANS;
  const latitude2 = b[1] * TO_RADIANS;
  const deltaLatitude = latitude2 - latitude1;
  const deltaLongitude = (b[0] - a[0]) * TO_RADIANS;
  const haversine =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(deltaLongitude / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

function ringArea(ring: Position[]) {
  let sum = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const current = ring[index];
    const next = ring[(index + 1) % ring.length];
    sum += (next[0] - current[0]) * TO_RADIANS * (2 + Math.sin(current[1] * TO_RADIANS) + Math.sin(next[1] * TO_RADIANS));
  }
  return Math.abs((sum * EARTH_RADIUS_M ** 2) / 2);
}

function ringLength(ring: Position[]) {
  let length = 0;
  for (let index = 1; index < ring.length; index += 1) {
    length += haversineDistance(ring[index - 1], ring[index]);
  }
  return length;
}

type Geometri = {
  type: string;
  coordinates: unknown;
};

export function measureGeometri(geometri: Geometri | null | undefined) {
  if (!geometri) return { luasM2: 0, kelilingM: 0 };
  let luasM2 = 0;
  let kelilingM = 0;

  const hitungPolygon = (rings: Position[][]) => {
    if (rings.length === 0) return;
    luasM2 += Math.max(0, ringArea(rings[0]) - rings.slice(1).reduce((total, ring) => total + ringArea(ring), 0));
    kelilingM += rings.reduce((total, ring) => total + ringLength(ring), 0);
  };

  if (geometri.type === 'Polygon' && Array.isArray(geometri.coordinates)) {
    hitungPolygon(geometri.coordinates as Position[][]);
  } else if (geometri.type === 'MultiPolygon' && Array.isArray(geometri.coordinates)) {
    (geometri.coordinates as Position[][][]).forEach(hitungPolygon);
  } else if (geometri.type === 'LineString' && Array.isArray(geometri.coordinates)) {
    kelilingM = ringLength(geometri.coordinates as Position[]);
  } else if (geometri.type === 'MultiLineString' && Array.isArray(geometri.coordinates)) {
    kelilingM = (geometri.coordinates as Position[][]).reduce((total, line) => total + ringLength(line), 0);
  }

  return { luasM2, kelilingM };
}
