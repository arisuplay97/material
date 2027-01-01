import * as T from 'three';
import { Rakit } from './landmark.js';
import { acak } from './geo.js';
import { batu, air } from './bahan.js';
import { pantai } from './pesisir.js';
import { mandalika } from './mandalika.js';

const putih = '#e9e7dd',
  beton = '#b4b3a8',
  baja = '#58616a',
  kaca = '#284654',
  kayu = '#925038';
const emas = '#efab36',
  terakota = '#965743';

function pohon(r, x, z, h) {
  x += acak(z + x) * 1.4 - 0.7;
  z += acak(x * 2) * 1.4 - 0.7;
  r.s(x, z, 0, h * 0.77, 0.19, '#725645', 0.12, 7);
  for (let i = 0; i < 5; i++) {
    const g = new T.IcosahedronGeometry(h * (0.23 + 0.09 * acak(x + i)), 1);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const k = 0.83 + acak(p.getX(j) * 7 + p.getY(j) + p.getZ(j) * 5) * 0.39;
      p.setXYZ(j, p.getX(j) * k, p.getY(j) * k, p.getZ(j) * k);
    }
    g.computeVertexNormals();
    r.t(
      g.translate(x + Math.cos(i * 2) * h * 0.21, h * (0.67 + i * 0.063), z + Math.sin(i * 2) * h * 0.21),
      ['#304c29', '#42622c', '#4d662f', '#547136', '#769245'][i],
    );
  }
}

function atap(r, x, z, w, d, y, h, c, atas = 0.01) {
  const g = new T.CylinderGeometry(atas, 1, h, 4, 1).rotateY(Math.PI / 4);
  r.t(g.scale(w / Math.SQRT2, 1, d / Math.SQRT2).translate(x, y + h / 2, z), c);
}

function pendopo(r, x, z, w, d, h) {
  r.k(x - w / 2, x + w / 2, 0, h, z - d / 2, z + d / 2, putih);
  for (let a = x - w / 2 + 1; a < x + w / 2 - 1; a += 2.4) {
    r.k(a, a + 1.5, 1, h - 0.6, z - d / 2 - 0.04, z + d / 2 + 0.04, kaca);
  }
  atap(r, x, z, w + 1.5, d + 1.5, h, 3, terakota, 0.24);
}

// Bak tertanam. Hanya bagian yang terlihat di permukaan yang digambar.
function gerunung(r) {
  r.k(-13, 13, 0, 0.42, -9, 9, '#829358').k(-11, 11, 0.4, 0.64, -7, 7, beton);
  for (const x of [-5.4, 5.4]) {
    r.k(x - 5.35, x + 5.35, 0.64, 0.73, -6.9, 6.9, '#d0cfc4');
    r.k(x - 1, x + 1, 0.73, 0.99, 2, 4, beton).k(x - 0.9, x + 0.9, 0.99, 1.1, 2.1, 3.9, baja);
    for (const a of [-0.72, 0.72]) r.k(x + a - 0.04, x + a + 0.04, 1.1, 1.16, 2.24, 3.76, putih);
    for (const z of [-5, 5]) {
      r.s(x * 1.7, z, 0.73, 1.54, 0.16, baja).s(x * 1.7, z, 1.39, 1.59, 0.23, '#303e40');
      r.s(x * 1.7, z, 1.59, 1.74, 0.34, beton, 0.15);
    }
  }
  r.k(-1, 1, 0.05, 0.46, 7, 13, beton);
}

function penujak(r) {
  for (let i = 0; i < 12; i++) {
    r.k(-4.5, -1, 0.26, 3.64 - i * 0.26, 9 + i * 0.53, 9.53 + i * 0.53, beton);
  }
  for (const x of [-4.4, -1.1]) {
    r.t(new T.BoxGeometry(0.08, 0.08, 6.86).rotateX(0.455).translate(x, 3.15, 12.08), emas);
    for (let i = 0; i < 4; i++) r.s(x, 9 + i * 1.58, 3.64 - i * 0.78, 4.68 - i * 0.78, 0.05, baja);
  }
  r.k(-26, 25, 0, 0.48, -11, 17, beton).k(-24, 24, 0.48, 3.1, -9, 9, '#928f82');
  // Deret bak terbuka dan jembatan inspeksi.
  for (let i = 0; i < 8; i++)
    for (const z of [-4.5, 4.5]) {
      const x = -21 + 6 * i;
      r.k(x - 2.8, x + 2.8, 3.1, 3.18, z - 4.15, z + 4.15, ['#29676b', '#305557', '#43807b'][i % 3]);
      r.k(x - 3, x - 2.7, 3.1, 3.76, z - 4.5, z + 4.5, putih);
      for (let j = -2; j <= 2; j++) r.k(x - 2.7, x + 2.75, 3.18, 3.3, z + j * 1.5, z + j * 1.5 + 0.1, '#94a4a1');
    }
  r.k(23.75, 24, 3.1, 3.76, -9, 9, putih);
  for (const z of [-9, 0, 9]) {
    r.k(-24, 24, 3.1, 3.77, z - 0.33, z + 0.33, putih);
    for (let x = -24; x <= 24; x += 3) r.s(x, z, 3.77, 4.8, 0.062, baja);
    for (const y of [4.32, 4.8]) r.k(-24, 24, y, y + 0.075, z - 0.05, z + 0.05, emas);
  }
  for (const x of [-21, -3, 14]) r.k(x, x + 1, 3.76, 3.85, -9, 9, beton);
  r.k(31, 67, 0, 4, -28, 28, beton).k(32, 66, 4, 4.2, -27, 27, baja);
  for (let z = -27; z < 28; z += 3) r.k(32, 66, 4.2, 4.23, z, z + 0.05, '#69757b');
  for (let x = 34; x < 67; x += 5) r.k(x, x + 0.16, 4.2, 4.29, -27, 27, '#899598');
  for (const z of [-20, 0, 20]) for (const x of [33, 59]) r.k(x, x + 6, 4.3, 4.7, z, z + 1.8, putih);
  r.k(-32, 28, 0, 0.26, 17, 54, '#c9b69a');
  pendopo(r, -13, 31, 14, 8, 3.5);
  pendopo(r, 1, 45, 25, 13, 4);
  pendopo(r, 9, 35, 9, 8, 4);
  for (let i = 0; i < 12; i++) pohon(r, -36 + i * 5.7, 58 + acak(i) * 3, 6 + acak(i) * 5);
  for (let i = 0; i < 7; i++) pohon(r, -35, -15 + i * 8, 6 + acak(i) * 6);
}

function batujai(r) {
  for (const x of [-5, 5]) {
    for (const s of [-1, 1]) {
      r.t(new T.BoxGeometry(0.4, 0.7, 54).rotateX(s * 0.13).translate(x, 4.18, s * 52), beton);
      r.t(new T.BoxGeometry(0.13, 0.13, 54).rotateX(s * 0.13).translate(x, 4.88, s * 52), emas);
      for (let i = 0; i < 18; i++) {
        const y = 8.16 - i * 0.39;
        r.s(x, (26 + i * 3) * s, y - 0.65, y, 0.08, baja);
      }
    }
  }
  for (const z of [-26, 26]) {
    r.k(-67, 13, 0, 3, z - 1.3, z + 1.3, beton);
    const s = Math.sign(z);
    r.t(new T.BoxGeometry(12, 7, 54).rotateX(s * 0.13).translate(0, 0.39, z + s * 26), beton);
    r.t(new T.BoxGeometry(9, 0.12, 54).rotateX(s * 0.13).translate(0, 3.89, z + s * 26), baja);
  }
  for (let i = 0; i <= 4; i++) {
    const z = i * 13 - 26;
    r.k(-9, 8, 0, 7, z - 1, z + 1, beton).k(-6, 6, 7, 7.35, z - 1.3, z + 1.3, putih);
    if (i === 4) continue;
    for (let a = 0; a < 10; a++) r.k(-2.55, -2.3, 0.4, 6.7, z + 1 + a * 1.1, z + 1.15 + a * 1.1, '#9d4829');
    r.k(-2, 0, 0.46, 6.6, z + 1, z + 12, '#ae5633').k(-7, 7, 7, 7.4, z + 1, z + 12, '#aaa595');
    for (let j = 1; j < 7; j++) r.k(-2.3, -2, j, j + 0.2, z + 1, z + 12, emas);
    for (const k of [2, 11]) r.k(-1, 1, 7.4, 11, z + k - 0.4, z + k + 0.4, baja);
    r.k(-1.4, 1.4, 10.8, 11.55, z + 1, z + 12, emas).s(0, z + 6.5, 7.4, 11, 0.15, baja);
    r.k(-1, 1, 11.55, 12.25, z + 5.5, z + 7.5, '#bd462a');
  }
  for (const x of [-6, 6]) {
    for (let z = -26; z <= 26; z += 2) r.s(x, z, 7.35, 8.4, 0.075, baja);
    r.k(x - 0.1, x + 0.1, 8.3, 8.45, -26, 26, emas);
  }
  pendopo(r, -17, -37, 11, 8, 5);
  for (let i = 0; i < 7; i++) pohon(r, -26 - i * 6, -37 - acak(i) * 5, 6 + acak(i) * 3);
}

function lengkung(r, x, z, y, w, d, h, warna, putar = false) {
  const profil = new T.Shape();
  profil.moveTo(-w / 2, 0);
  profil.quadraticCurveTo(0, h * 2, w / 2, 0);
  profil.lineTo(w / 2, -0.6);
  profil.quadraticCurveTo(0, h * 2 - 0.6, -w / 2, -0.6);
  const g = new T.ExtrudeGeometry(profil, { depth: d, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -d / 2);
  if (putar) g.rotateY(Math.PI / 2);
  r.t(g.translate(x, y, z), warna);
}

function bandara(r) {
  r.k(-195, 195, 0, 0.31, -212, -89, '#c2beb4').k(-70, 70, 0.3, 13, -55, 46, kaca);
  r.k(-71, 71, 6, 6.7, -56, 47, putih).k(-75, 75, 0, 0.4, 46, 85, '#797b7c');
  for (let x = -190; x <= 190; x += 10) r.k(x, x + 0.08, 0.31, 0.337, -212, -89, '#8f9089');
  for (let z = -210; z < -89; z += 10) r.k(-195, 195, 0.31, 0.337, z, z + 0.08, '#8f9089');
  for (let x = -187; x < 191; x += 6) r.k(x, x + 3, 0.34, 0.38, -94, -93.6, putih);
  for (let x = -180; x <= 180; x += 45) {
    r.k(x - 0.12, x + 0.12, 0.32, 0.39, -201, -122, emas);
    r.k(x - 3, x + 3, 0.32, 0.39, -122, -121.7, emas);
  }
  for (let x = -70; x <= 70; x += 5) {
    for (const z of [-55, 46]) r.k(x - 0.28, x + 0.28, 0, 13.8, z - 0.4, z + 0.4, putih);
    r.k(x - 0.22, x + 0.22, 0.4, 7, 62, 62.5, putih);
  }
  for (const s of [-1, 1]) {
    const x = s * 40;
    for (const z of [-40, 1, 36]) {
      lengkung(r, x, z, 14, 30, 62, 5, putih, true);
      for (let j = -28; j < 30; j += 7) lengkung(r, x + j, z, 14.05, 30, 0.22, 5, '#bbc4c4', true);
    }
    r.k(x - 2, x + 2, 5, 8, -88, -55, putih).k(x - 2.05, x + 2.05, 6, 7, -88, -55, kaca);
    r.k(x - 3, x + 3, 0, 8, -91, -86, baja);
    r.t(new T.BoxGeometry(3.5, 3, 19).rotateY(0.5 * s).translate(x - 4.5 * s, 6.2, -97), putih);
    r.k(x - 27, x + 27, 7, 7.6, 49, 66, putih);
    for (let a = -23; a <= 23; a += 5) r.k(x + a, x + a + 2, 0.43, 0.48, 67, 73, putih);
    for (let j = 0; j < 8; j++) {
      const k = (15 + 6.35 * j) * s;
      r.k(k - 0.5, k + 0.5, 7.6, 11.6, 47, 49, beton).k(k - 1, k + 1, 11.6, 12.1, 47, 50, beton);
      r.k(k - 1.5, k + 1.5, 2, 5.8, 46, 46.7, '#538392');
      for (let d = 0; d < 5; d++) r.k(k - 1.4, k + 1.4, 3.6 + 0.5 * d, 3.72 + 0.5 * d, 46.7, 46.8, putih);
    }
    for (let j = 0; j < 8; j++) pohon(r, (j * 8 + 9) * s, 88, 6 + acak(j) * 3);
  }
  r.k(-7, 7, 0, 17, -58, 62, kaca);
  for (const z of [-42, 0, 44]) lengkung(r, 0, z, 17, 15, 37, 4, '#c37d54');
  lengkung(r, 0, 71, 9, 22, 24, 4, putih);
  for (const x of [-10, 10]) for (const z of [64, 79]) r.s(x, z, 0, 9, 0.55, putih);
}

function sengkol(r) {
  r.k(-42, 42, 0, 0.4, -47, 48, '#ac9d87');
  for (let z = -20; z <= 20; z += 20) {
    r.k(-23, 11, 0.4, 5, z - 9.9, z + 9.9, '#694e3a');
    for (let x = -24; x <= 12; x += 4) r.k(x, x + 0.35, 0.4, 6.4, z - 10, z + 10, beton);
    atap(r, -6, z, 37, 20, 5.8, 4, '#d8dbd6', 0.23);
  }
  for (let i = 0; i < 13; i++) {
    const z = -38 + i * 6;
    r.k(-37, -28, 0.4, 3, z, z + 5.8, kayu).k(-38, -27, 3, 3.4, z, z + 6, terakota);
    r.k(12, 18, 2.5, 2.7, z, z + 5.8, ['#ba6136', '#c5b99d', '#6e96a2'][i % 3]);
  }
  pendopo(r, -5, -38, 31, 9, 3.6);
  for (let i = 0; i < 6; i++) pohon(r, 38, 8 * i - 40, 5 + acak(i) * 2);
}

function bilad(r) {
  for (let x = 26; x <= 100; x += 4) r.k(x, x + 0.09, 0.23, 0.255, -30, 30, '#988a73');
  for (let z = -30; z <= 30; z += 4) r.k(26, 100, 0.23, 0.255, z, z + 0.09, '#988a73');
  for (const z of [-30, 30])
    for (let x = 37; x <= 100; x += 14) {
      r.s(x, z, 0.23, 4.6, 0.1, baja).s(x, z, 4.6, 4.9, 0.48, beton, 0.22);
      r.b(x, 4.55, z, 0.32, putih);
    }
  r.k(-109, 105, 0, 0.23, -43, 43, '#b3ac98').k(-107, -32, 0.23, 0.32, -38, 38, '#819452');
  r.k(-24, 24, 0.23, 1.2, -25, 25, putih).k(-17, 17, 1.2, 9, -17, 17, '#ded1b9');
  for (let i = 0; i < 7; i++) r.k(24 + i, 25 + i, 0.23, 1.2 - i * 0.13, -16, 16, beton);
  for (const s of [-1, 1]) {
    for (let a = -20; a <= 20; a += 5) {
      for (const [x, z] of [
        [a, 20 * s],
        [20 * s, a],
      ]) {
        r.k(x - 0.4, x + 0.4, 1.2, 9, z - 0.4, z + 0.4, kayu).k(x - 0.6, x + 0.6, 1.2, 2, z - 0.6, z + 0.6, beton);
      }
      if (Math.abs(a) < 16) r.k(a - 1.75, a + 1.75, 1.2, 7, -17.1, 17.1, '#624337');
    }
    for (let j = -97; j < 101; j += 8) pohon(r, j, 41 * s, 5 + acak(j) * 4);
    r.k(-8, 30, 0.24, 4, s * 31 - 4, s * 31 + 4, '#d9cdb5');
    atap(r, 11, s * 31, 41, 9, 4, 2, '#63534b', 0.65);
  }
  for (let i = 0; i < 12; i++) pohon(r, -106, -38 + i * 7, 5 + acak(i) * 3);
  // Profil bertingkat segi empat dengan sela ventilasi.
  atap(r, 0, 0, 49, 49, 8.7, 3.5, '#55423b', 0.79);
  r.k(-19, 19, 12, 13, -19, 19, '#352e28');
  atap(r, 0, 0, 39.5, 39.5, 13, 14, '#634c43');
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const g = new T.CylinderGeometry(0.17, 0.17, 31.4, 8);
      const v = new T.Vector3(a * 19.7, -14, b * 19.7);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()));
      r.t(g.translate(9.85 * a, 20, 9.85 * b), '#af947a');
    }
  r.s(0, 0, 26.8, 29, 0.24, emas, 0.06).b(0, 27.65, 0, 0.55, emas);
  for (let i = 0; i <= 11; i++) {
    const y = 13 + 1.13 * i,
      w = 39.8 * (1 - (i * 1.13) / 14);
    atap(r, 0, 0, w, w, y, 0.11, '#493c36', 0.988);
  }
  for (const s of [-1, 1]) {
    for (let i = -16; i < 16; i += 0.84) {
      r.k(i, i + 0.1, 1.3, 7, 16.95 * s - 0.24, 16.95 * s + 0.24, '#a8794f');
      r.k(17 * s - 0.24, 17 * s + 0.24, 1.3, 7, i, i + 0.1, '#a8794f');
    }
    for (let i = -16; i <= 16; i += 4) r.k(i - 0.35, i + 0.35, 9, 13, 19 * s - 0.1, 19 * s + 0.1, '#ac834f');
  }
  r.k(69, 76, 0.23, 5, -5, 5, kayu);
  atap(r, 72.5, 0, 10, 13, 5, 3, '#55423b');
}

const desain = {
  pantai: [pantai, 0],
  gerunung: [gerunung, 0],
  penujak: [penujak, 0.715],
  batujai: [batujai, -0.126],
  bandara: [bandara, 0.673],
  sengkol: [sengkol, 0.238],
  bilad: [bilad, 0.39],
  sirkuit: [mandalika, 0],
};

export function model(id) {
  const [bangun, sudut] = desain[id];
  const r = new Rakit();
  bangun(r);
  const mesh = r.mesh(batu());
  if (id === 'batujai') {
    const kolam = new T.Mesh(new T.PlaneGeometry(73, 51.8).rotateX(-Math.PI / 2), air());
    kolam.position.set(-29.5, 0.13, 0);
    kolam.receiveShadow = true;
    mesh.add(kolam);
  }
  mesh.rotation.y = -sudut;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function adaModel(id) {
  return Object.hasOwn(desain, id);
}
