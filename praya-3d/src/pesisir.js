import * as T from 'three';
import { acak } from './geo.js';

// Pantai Kuta, bagian way 293489880 (OSM). Koordinat lokal terhadap titik pantai.
const pesisir = [
  [-419, -59],
  [-383, -52],
  [-319, -57],
  [-280, -69],
  [-254, -73],
  [-227, -73],
  [-173, -60],
  [-106, -46],
  [-61, -31],
  [-38, -22],
  [-15, -9],
  [1, 3],
  [13, 13],
  [21, 25],
  [63, 33],
  [114, 59],
  [139, 75],
  [157, 92],
  [165, 117],
  [167, 132],
  [177, 139],
  [194, 125],
  [202, 115],
  [195, 88],
  [215, 68],
  [268, 68],
  [313, 71],
  [367, 84],
  [410, 88],
];

function perahu(r, x, z, a, i) {
  const letak = (g, warna) => r.t(g.rotateY(a).translate(x, 0, z), warna);
  letak(new T.SphereGeometry(1, 12, 6).scale(0.81, 0.56, 4.5).translate(0, 0.49, 0), '#e4e7dc');
  letak(new T.BoxGeometry(1.1, 0.27, 4.8).translate(0, 0.97, 0), ['#326476', '#ac4339', '#daab44'][i % 3]);
  for (const s of [-1, 1]) {
    letak(new T.BoxGeometry(0.16, 0.17, 6).translate(s * 1.85, 0.47, 0), '#ccba93');
    letak(new T.BoxGeometry(3.9, 0.12, 0.12).translate(0, 0.81, s * 1.7), '#ddd7c5');
  }
}

export function pantai(r) {
  const garis = new T.CatmullRomCurve3(pesisir.map(([x, z]) => new T.Vector3(x, 0, z)));
  const tepi = garis.getSpacedPoints(300);
  function bentang(i, d, h) {
    const v = tepi[i],
      a = garis.getTangentAt(i / 300);
    return [v.x - a.z * d, h, v.z + a.x * d];
  }
  for (let i = 0; i < 300; i++) {
    const pasir = (j) => -15 - 7 * Math.sin(j * 0.09) - 5 * acak(j);
    const ombak = (j) => 3 + Math.sin(j * 0.14) * 2 + acak(j) * 1.6;
    for (const [a, b, h, c] of [
      [pasir, () => 0, 0.155, '#dac39d'],
      [() => 0, ombak, 0.165, '#b1d2c0'],
      [ombak, (j) => ombak(j) + 1 + acak(j) * 1.9, 0.17, '#f0f1e6'],
    ]) {
      const f = (j) => bentang(j, a(j), h),
        g = (j) => bentang(j, b(j), h);
      const geo = new T.BufferGeometry();
      geo.setAttribute(
        'position',
        new T.Float32BufferAttribute([...f(i), ...g(i), ...f(i + 1), ...g(i), ...g(i + 1), ...f(i + 1)], 3),
      );
      geo.computeVertexNormals();
      r.t(geo, c);
    }
    if (i % 4 === 1 && acak(i) > 0.24) {
      const [x, , z] = bentang(i, pasir(i) - 3, 0.2),
        h = 5 + acak(i * 7) * 5;
      r.s(x, z, 0, h, 0.25, '#785839', 0.13, 6);
      for (let j = 0; j < 9; j++) {
        const a = j * 2.4,
          q = 1.8 + acak(i * j) * 1.2;
        const daun = new T.SphereGeometry(1, 6, 4).scale(0.6, 0.19, q).rotateX(0.34);
        daun
          .translate(0, h - 0.3, q * 0.77)
          .rotateY(a)
          .translate(x, 0, z);
        r.t(daun, j % 2 ? '#6c8d41' : '#4e7436');
      }
    }
  }
  for (let i = 0; i < 36; i++)
    perahu(
      r,
      -345 + 36 * (i % 8) + 12 * acak(i),
      16 + Math.floor(i / 8) * 30 + acak(i * 3) * 11,
      0.4 + acak(i) * 0.5,
      i,
    );
}
