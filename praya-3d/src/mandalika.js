import * as T from 'three';
import jalur from './sirkuit.json' with { type: 'json' };

// OSM ways 942267289 / 278760894. Satu bidang per lajur, jarak tepi dalam meter.
function lajur(r, titik, loop, lebar) {
  const pts = loop ? titik.slice(0, -1) : titik;
  const kurva = new T.CatmullRomCurve3(
    pts.map(([x, z]) => new T.Vector3(x, 0, z)),
    loop,
  );
  kurva.arcLengthDivisions = pts.length * 30;
  const n = Math.ceil(kurva.getLength() / 3);
  const jalur = kurva.getSpacedPoints(n);
  const tepi = jalur.map((v, i) => {
    const t = kurva.getTangentAt(i / n);
    return (d, h) => [v.x - t.z * d, h, v.z + t.x * d];
  });
  function pita(a, b, h, c, selang = 1) {
    const pos = [];
    for (let i = 0; i < n; i += selang) {
      const p = tepi[i],
        q = tepi[i + 1];
      pos.push(...p(a, h), ...p(b, h), ...q(a, h), ...p(b, h), ...q(b, h), ...q(a, h));
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    r.t(g, c);
  }
  pita(-lebar, lebar, 0.56, '#41464b');
  for (const sisi of [-1, 1]) {
    const pinggir = (a, b, ...args) =>
      pita(...(sisi > 0 ? [lebar + a, lebar + b] : [-lebar - b, -lebar - a]), ...args);
    pinggir(-0.3, 0, 0.62, '#f7f6ed');
    if (!loop) continue;
    pinggir(0, 1.45, 0.57, '#f0e5dc');
    pinggir(0, 1.45, 0.63, '#ca3b37', 2);
    pinggir(1.45, 6, 0.52, '#449b97');
    pinggir(6, 14, 0.48, '#b7b6af');
    pinggir(14, 14.6, 0.79, '#f3f0e4');
  }
}

function tribun(r, x, z, p, arah) {
  const putar = (g) => g.rotateY(-arah).translate(x, 0, z);
  const baris = (y, d, h, w, c) => r.t(putar(new T.BoxGeometry(p, h, w).translate(0, y, d)), c);
  for (let i = 0; i < 12; i++) baris(1 + i * 0.58, i - 6, 0.9, 1, i % 4 === 0 ? '#ecebe6' : '#b44337');
  for (let i = -p / 2; i < p / 2; i += 8) {
    r.t(putar(new T.BoxGeometry(0.42, 11, 0.42).translate(i, 5.5, 5)), '#737778');
    r.t(putar(new T.BoxGeometry(0.3, 1, 14).translate(i, 10.9, 0)), '#9e9c92');
  }
  baris(11.6, 0, 0.6, 14, '#eee9db');
}

export function mandalika(r) {
  lajur(r, jalur.lintasan, true, 7.5);
  lajur(r, jalur.pit, false, 3.8);
  const tempat = (g, x, y, z, c) => r.t(g.translate(x, y, z).rotateY(0.26).translate(171, 0, -367), c);
  const lantai = (x, y, z, p, h, l, c) => tempat(new T.BoxGeometry(p, h, l), x, y, z, c);
  lantai(0, 0.32, -14, 353, 0.35, 77, '#aeaead');
  lantai(0, 5, 0, 337, 9, 22, '#e0dfd9');
  lantai(0, 8.1, 11, 337, 2.5, 0.4, '#365463');
  lantai(0, 10, 0, 339, 1, 25, '#efeee8');
  lantai(0, 9.55, 12.55, 339, 0.55, 0.3, '#c33432');
  for (let i = -160; i <= 160; i += 8) {
    lantai(i, 3.4, 11, 7, 5, 0.3, '#484f57');
    lantai(i, 10.55, -3, 3, 0.2, 13, '#b5bbbe');
  }
  for (let i = -140; i <= 150; i += 21) lantai(i, 11.8, -13, 7, 3, 5, '#909a9d');
  for (let i = 0; i < 16; i++) lantai(88, 0.7, 32 + i * 0.92, 1.8, 0.12, 0.89, i % 2 ? '#24272a' : '#faf7f2');
  tribun(r, 482, -362, 169, -0.277);
  tribun(r, 261, -302, 192, -0.277);
  tribun(r, 55, -222, 137, -0.545);
}
