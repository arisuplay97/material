export type UtmCoordinate = {
  zone: number;
  hemisphere: 'N' | 'S';
  easting: number;
  northing: number;
};

const SEMI_MAJOR_AXIS = 6_378_137;
const FLATTENING = 1 / 298.257223563;
const SCALE_FACTOR = 0.9996;
const ECCENTRICITY = Math.sqrt(FLATTENING * (2 - FLATTENING));
const THIRD_FLATTENING = FLATTENING / (2 - FLATTENING);
const N = THIRD_FLATTENING;

const ALPHA = [
  0,
  0.5 * N - (2 / 3) * N ** 2 + (5 / 16) * N ** 3 + (41 / 180) * N ** 4 - (127 / 288) * N ** 5 + (7891 / 37800) * N ** 6,
  (13 / 48) * N ** 2 - (3 / 5) * N ** 3 + (557 / 1440) * N ** 4 + (281 / 630) * N ** 5 - (1983433 / 1935360) * N ** 6,
  (61 / 240) * N ** 3 - (103 / 140) * N ** 4 + (15061 / 26880) * N ** 5 + (167603 / 181440) * N ** 6,
  (49561 / 161280) * N ** 4 - (179 / 168) * N ** 5 + (6601661 / 7257600) * N ** 6,
  (34729 / 80640) * N ** 5 - (3418889 / 1995840) * N ** 6,
  (212378941 / 319334400) * N ** 6,
];

function zoneFor(lat: number, lon: number) {
  let zone = Math.min(60, Math.floor((lon + 180) / 6) + 1);
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32;
  if (lat >= 72 && lat < 84) {
    if (lon >= 0 && lon < 9) zone = 31;
    else if (lon < 21 && lon >= 9) zone = 33;
    else if (lon < 33 && lon >= 21) zone = 35;
    else if (lon < 42 && lon >= 33) zone = 37;
  }
  return zone;
}

export function wgs84ToUtm(latitude: number, longitude: number): UtmCoordinate {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -80 || latitude > 84 || longitude < -180 || longitude > 180) {
    throw new RangeError('Koordinat berada di luar rentang UTM.');
  }

  const zone = zoneFor(latitude, longitude);
  const hemisphere = latitude < 0 ? 'S' : 'N';
  const phi = latitude * Math.PI / 180;
  const lambda = longitude * Math.PI / 180;
  const lambda0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const deltaLambda = lambda - lambda0;
  const tau = Math.tan(phi);
  const tauPrime = Math.sinh(
    Math.asinh(tau) - ECCENTRICITY * Math.atanh(
      ECCENTRICITY * tau / Math.sqrt(1 + tau * tau),
    ),
  );
  const cosLambda = Math.cos(deltaLambda);
  const xiPrime = Math.atan2(tauPrime, cosLambda);
  const etaPrime = Math.asinh(
    Math.sin(deltaLambda) / Math.sqrt(tauPrime * tauPrime + cosLambda * cosLambda),
  );

  let xi = xiPrime;
  let eta = etaPrime;
  for (let index = 1; index <= 6; index += 1) {
    xi += ALPHA[index] * Math.sin(2 * index * xiPrime) * Math.cosh(2 * index * etaPrime);
    eta += ALPHA[index] * Math.cos(2 * index * xiPrime) * Math.sinh(2 * index * etaPrime);
  }

  const n2 = N ** 2;
  const n4 = N ** 4;
  const n6 = N ** 6;
  const rectifyingRadius = SEMI_MAJOR_AXIS / (1 + N) * (1 + n2 / 4 + n4 / 64 + n6 / 256);
  return {
    zone,
    hemisphere,
    easting: 500_000 + SCALE_FACTOR * rectifyingRadius * eta,
    northing: (hemisphere === 'S' ? 10_000_000 : 0) + SCALE_FACTOR * rectifyingRadius * xi,
  };
}
