import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as Bupati from './bupati.js';
import * as Masjid from './masjid.js';
import { batu, pelataran } from './bahan.js';
import * as G from './geo.js';
/* Tiga tempat dimodelkan khusus dari foto jalan (Okt 2025) dan tata letak citra satelit.
   Titik ditulis dalam piksel denah acuan (±0,295 m/px), lalu diubah ke meter lokal. */
const SEK = { x: -429.1, z: -619.2, w: 297.1, h: 199, pw: 1007, ph: 679 }, LAP = { x: -429.1, z: -486.5, w: 242.1, h: 243.3, pw: 821, ph: 830 };
const M = (d, [u, v]) => [d.x + u*d.w/d.pw, d.z + v*d.h/d.ph], PX = LAP.w/LAP.pw;
const acak = G.acak, W = c => new THREE.Color(c), TAU = Math.PI*2;
export class Rakit {
  constructor() { this.g = []; }
  t(g, w) { if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (!['position','normal'].includes(k)) g.deleteAttribute(k); const n = g.attributes.position.count, a = new Float32Array(n*3), c = W(w); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i*3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.g.push(g); return this; }
  k(x0, x1, y0, y1, z0, z1, w) { return this.t(new THREE.BoxGeometry(x1-x0, y1-y0, z1-z0).translate((x0+x1)/2, (y0+y1)/2, (z0+z1)/2), w); }
  s(x, z, y0, y1, r, w, r2 = r, n = 20) { return this.t(new THREE.CylinderGeometry(r2, r, y1-y0, n).translate(x, (y0+y1)/2, z), w); }
  b(x, y, z, r, w, sy = 1) { return this.t(new THREE.SphereGeometry(r, 20, 12).scale(1, sy, 1).translate(x, y, z), w); }
  e(shape, z, d, w) { return this.t(new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, z), w); }
  mesh(mat) { return new THREE.Mesh(mergeGeometries(this.g), mat); }
  kubah(x, y, z, r, rusuk = 12) {
    this.t(new THREE.SphereGeometry(r, 28, 12, 0, TAU, 0, Math.PI*.56).scale(1, 1.08, 1).translate(x, y, z), '#e3e1d8');
    for (let i = 0; i < rusuk/2; i++) this.t(new THREE.TorusGeometry(r*1.01, r*.035, 5, 20, Math.PI).scale(1, 1.08, 1).rotateY(i/rusuk*TAU).translate(x, y, z), '#b98434');
    this.t(new THREE.CylinderGeometry(r*1.04, r*1.04, r*.07, 28).translate(x, y, z), '#b98434');
    this.b(x, y + r*1.12, z, r*.13, '#c8963c').b(x, y + r*1.34, z, r*.09, '#c8963c'); return this.t(new THREE.ConeGeometry(r*.05, r*.42, 8).translate(x, y + r*1.56, z), '#c8963c');
  }
}
function kanvas(w, h, gambar) { const c = document.createElement('canvas'); c.width = w; c.height = h; gambar(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const papan = (w, h, t, m = {}) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .7, ...m }));
/* atap limas bergenteng: kerangka lokal (x0..x1, z0..z1) */
function limas(m, f, x0, x1, z0, z1, y, naik, k, warna, s) {
  x0 -= k; x1 += k; z0 -= k; z1 += k; const c = W(warna), L = x1-x0, B = z1-z0, sl = Math.hypot(naik, Math.min(L,B)/2), T = (x, h, z) => { const p = f(x, z); return [p[0], h, p[1]]; }, D = (x, z) => { const a = f(x, z), o = f(0, 0); return [a[0]-o[0], 1, a[1]-o[1]]; };
  const pjg = L >= B, r = Math.min(L, B)/2, P = pjg ? [x0+r, (z0+z1)/2] : [(x0+x1)/2, z0+r], Q = pjg ? [x1-r, (z0+z1)/2] : [(x0+x1)/2, z1-r], A = [T(x0,y,z0), T(x1,y,z0), T(x1,y,z1), T(x0,y,z1)], p = T(P[0], y+naik, P[1]), q = T(Q[0], y+naik, Q[1]);
  const S = (a, b, c1, d, ar, l) => d ? m.quad(a, b, c1, d, ar, c, [1,0,0,s], [1,l,0,s], [1,l-r,sl,s], [1,r,sl,s]) : m.tri(a, b, c1, ar, c, [1,0,0,s], [1,l,0,s], [1,l/2,sl,s]);
  if (pjg) { S(A[0],A[1],q,p,D(0,-1),L); S(A[3],A[2],q,p,D(0,1),L); S(A[0],A[3],p,0,D(-1,0),B); S(A[1],A[2],q,0,D(1,0),B); }
  else { S(A[0],A[3],q,p,D(-1,0),B); S(A[1],A[2],q,p,D(1,0),B); S(A[0],A[1],p,0,D(0,-1),L); S(A[3],A[2],q,0,D(0,1),L); }
}
const rangka = (o, a) => (x, z) => [o[0] + x*Math.cos(a) - z*Math.sin(a), o[1] + x*Math.sin(a) + z*Math.cos(a)];
const taruh = (g, o, a) => { g.position.set(o[0], 0, o[1]); g.rotation.y = -a; return g; };
function jendela(r, x, y, z, w, h, n = 3, tirai = '#3f7f78') { r.k(x-w/2-.1, x+w/2+.1, y-.1, y+h+.1, z, z+.1, '#d9d9d4').k(x-w/2, x+w/2, y, y+h, z+.02, z+.14, '#25343a').k(x-w/2+.06, x+w/2-.06, y+.05, y+h*.45, z+.03, z+.15, tirai); for (let i = 1; i < n; i++) r.k(x-w/2+w*i/n-.03, x-w/2+w*i/n+.03, y, y+h, z+.05, z+.18, '#dcdcd8'); }
const lengkung = (w, y0, h, lipat = .62) => { const s = new THREE.Shape(), b = y0 + h*lipat; s.moveTo(-w, y0); s.lineTo(-w, b); s.bezierCurveTo(-w, b+h*.2, -w*.42, y0+h*.93, 0, y0+h); s.bezierCurveTo(w*.42, y0+h*.93, w, b+h*.2, w, b); s.lineTo(w, y0); s.closePath(); return s; };
const geserX = (r, dari, dx) => { for (const g of r.g.slice(dari)) g.translate(dx, 0, 0); };

const sudutS = Math.atan2(145, 391), asalS = M(SEK, [575,445]), FS = rangka(asalS, sudutS);
function sekolah(atap) {
  const gr = new THREE.Group(), r = new Rakit(), P = '#dcd9cf', HJ = '#22362c', AB = '#8c8c89', CK = '#4d3e37', OR = '#c4793a', UB = '#6f6b9c';
  for (const s of [-1, 1]) {
    const a = s < 0 ? -61.8 : 7, b = s < 0 ? -7 : 61.8;
    r.k(a, b, 0, 8, -12.5, 0, P).k(a-.4, b+.4, 0, .5, -12.6, .25, '#77756f');
    r.k(a-.5, b+.5, 3.9, 4.2, -13.2, 1, HJ).k(a-.6, b+.6, 8, 8.4, -13.4, 1.2, HJ);
    for (let x = 10.6; x < 61; x += 3.65) { const u = s*x; r.k(u-.28, u+.28, 0, 8, 0, .38, AB).k(u-.28, u+.28, 0, 8, -12.88, -12.5, AB); }
    for (let i = 0, x = 12.4; x < 60.6; x += 3.65, i++) for (const y of [0, 4.1]) {
      const u = s*x, t = acak(i*3+y+s) < .5 ? '#3f7f78' : '#5d8f6c'; jendela(r, u, y+1.05, 0, 1.9, 1.25, 3, t); jendela(r, u, y+1.05, -12.68, 1.9, 1.25, 3, t);
      r.k(u-1.05, u+1.05, y+2.52, y+2.62, 0, .5, P); for (let j = -2; j <= 2; j++) r.k(u+j*.38-.12, u+j*.38+.12, y+2.85, y+3.2, 0, .06, '#4b4b48');
      if (acak(i*7+y*3+s) < .5) r.k(u-.45, u+.45, y+.2, y+.8, .1, .5, '#dfe0dc');
    }
    r.k(s < 0 ? a : 27, s < 0 ? -27 : b, 8.4, 8.55, -12.5, 0, '#8f8c84'); const x0 = s < 0 ? a : 27, x1 = s < 0 ? -27 : b; r.k(x0, x1, 8.4, 9, .3, .5, P).k(x0, x1, 8.4, 9, -12.9, -12.7, P).k(s < 0 ? a : b-.2, s < 0 ? a+.2 : b, 8.4, 9, -12.8, .4, P);
    limas(atap, FS, s < 0 ? -26.5 : 7.4, s < 0 ? -7.4 : 26.5, -12.4, .2, 8.4, 3.1, .9, '#64443a', .31+s*.1);
    // sayap berkubah di kiri dan kanan fasad
    const c = s*7.5; r.k(c-2.4, c+2.4, 0, 8.4, -2, 1.5, P).k(c-2.45, c+2.45, 0, 4.6, 0, 1.6, CK).k(c-2.6, c+2.6, 0, .45, 0, 1.85, UB).k(c-2.47, c+2.47, 4.55, 4.72, 0, 1.66, OR);
    for (let y = 1.1; y < 4.5; y += .85) r.k(c-2.46, c+2.46, y, y+.05, 0, 1.63, '#93877d'); r.k(c-2.9, c+2.9, 8.2, 8.75, -2.6, 2.3, HJ);
    const n = r.g.length; r.k(-1.05, 1.05, .9, 4.3, 1.6, 1.68, '#b9c3c4').e(lengkung(.8, .9, 3.1), 1.68, .1, '#e6e4dc'); geserX(r, n, c);
    r.t(new THREE.CylinderGeometry(.55, .55, .12, 5).rotateX(Math.PI/2).translate(c, 6.6, 1.56), '#27477a'); r.s(c, 1.4*0-.2, 8.75, 10.1, 1.75, '#d8d6cd').s(c, -.2, 9.05, 9.8, 1.79, '#24528c'); for (let i = 0; i < 10; i++) { const q = i/10*TAU; r.k(c+Math.cos(q)*1.78-.12, c+Math.cos(q)*1.78+.12, 8.75, 10.1, -.2+Math.sin(q)*1.78-.12, -.2+Math.sin(q)*1.78+.12, '#d8d6cd'); }
    r.s(c, -.2, 10.1, 10.45, 2.25, HJ, 2.3, 28).kubah(c, 10.5, -.2, 1.72);
  }
  // fasad tengah
  r.k(-5.2, 5.2, 0, 12.6, -6, 2.4, '#cfd3d2').k(-5.25, 5.25, 0, 4.7, 0, 2.5, CK).k(-5.4, 5.4, 0, .5, 0, 2.75, UB).k(-5.35, 5.35, 4.7, 4.95, 0, 2.7, '#dedcd5'); for (let y = 1.2; y < 4.6; y += .85) r.k(-5.27, 5.27, y, y+.05, 0, 2.54, '#93877d');
  r.k(-5.25, 5.25, 11.3, 12.5, -5.9, 2.5, '#4a322c').k(-5.6, 5.6, 12.5, 13.05, -6.3, 2.9, HJ).k(-5.75, 5.75, 13.05, 13.2, -6.4, 3.05, '#1a2a22');
  for (const s of [-1, 1]) { r.k(s*4.85-.07, s*4.85+.07, 5.2, 11, 2.4, 2.5, OR).k(Math.min(s*4.85, s*2.9), Math.max(s*4.85, s*2.9), 5.2, 5.33, 2.4, 2.5, OR); r.k(s*4.05-.85, s*4.05+.85, .9, 4.2, 2.5, 2.6, '#e6e6e1').k(s*4.05-.72, s*4.05+.72, 1.02, 4.08, 2.55, 2.66, '#1c2a2a'); for (let y = 1.4; y < 3.8; y += .62) for (let j = -2; j <= 2; j++) r.k(s*4.05+j*.26-.05, s*4.05+j*.26+.05, y, y+.4, 2.66, 2.7, '#a98b46'); }
  r.k(-4.85, 4.85, 10.92, 11.05, 2.4, 2.5, OR); r.e(lengkung(3.15, 5.1, 5.7), 2.4, .3, HJ).e(lengkung(2.9, 5.1, 5.4), 2.5, .3, '#d9d6cc').e(lengkung(2.45, 5.1, 4.75), 2.6, .28, '#8f92bd').e(lengkung(2.15, 5.1, 4.4), 2.68, .28, '#dedbd1');
  for (const s of [-1, 1]) r.t(new THREE.BoxGeometry(1.5, .28, .5).rotateZ(-s*.42).translate(s*3.65, 5.35, 2.6), HJ);
  r.k(-2.9, 2.9, .5, 4.2, 2.3, 2.56, '#141a1b').k(-1.3, -1.24, .5, 3.4, 2.5, 2.62, '#747a78').k(1.24, 1.3, .5, 3.4, 2.5, 2.62, '#747a78').k(-.03, .03, .5, 3.4, 2.5, 2.62, '#747a78').s(0, 2.7, 3.55, 3.56, .01, '#fff'); r.t(new THREE.CylinderGeometry(.3, .3, .08, 20).rotateX(Math.PI/2).translate(0, 3.8, 2.62), '#e9e8e0');
  r.k(-3.7, 3.7, 4.55, 5.05, 2.4, 5.1, HJ).k(-3.5, 3.5, 4.3, 4.56, 2.4, 4.9, '#d8d6cd'); for (const s of [-1, 1]) r.k(s*3-.42, s*3+.42, 0, .9, 4.1, 4.95, '#3b3633').s(s*3, 4.52, .9, 4.3, .25, '#b9bac1', .22).s(s*3, 4.52, 4.05, 4.32, .25, '#d5d5d6', .36); for (let i = 0; i < 3; i++) r.k(-2.8, 2.8, 0, .5-i*.16, 2.4, 3.4+i*.35, '#8d857c');
  // air mancur bundar, pot, gerbang
  r.s(0, 9.6, 0, .5, 3, '#cfcdc2', 2.85, 36).s(0, 9.6, .3, .52, 2.6, '#4c6d2c', 2.6, 30).s(0, 9.6, .5, .95, .45, '#2b2d2a', .7).s(0, 9.6, .95, 1.12, 1.15, '#2b2d2a').s(0, 9.6, 1.12, 1.16, 1, '#5f8f93').b(0, 1.5, 9.6, .16, '#d8dcdc', 1.6);
  for (const s of [-1, 1]) r.s(s*5.4, 5, 0, .9, .28, '#d9d7ce', .16).s(s*5.4, 5, .9, 1.35, .25, '#d9d7ce', .55).b(s*5.4, 1.5, 5, .45, '#6e8a35');
  const zg = 17; for (const s of [-1, 1]) {
    const c = s*4.6; r.k(c-1.35, c+1.35, 0, 3.6, zg-1.2, zg+1.2, '#5b3128').k(c-1.45, c+1.45, 0, .35, zg-1.3, zg+1.3, '#33211c'); for (const y of [1.1, 2.9]) r.k(c-1.37, c+1.37, y, y+.06, zg-1.22, zg+1.22, '#d2c9bf');
    for (const q of [-1, 1]) r.k(c-.78, c+.78, .7, 3.05, zg+q*1.22-.03, zg+q*1.22+.03, '#c69a3c').k(c-.68, c+.68, .8, 2.95, zg+q*1.24-.03, zg+q*1.24+.03, '#b77c5b');
    r.k(c-1.75, c+1.75, 3.6, 3.95, zg-1.6, zg+1.6, HJ).k(c-2.05, c+2.05, 3.95, 4.15, zg-1.9, zg+1.9, '#1d2f26').kubah(c, 4.15, zg, 1.42);
    const d = s*8.2; r.k(Math.min(c+s*1.35, d), Math.max(c+s*1.35, d), 0, 2.2, zg-.12, zg+.12, '#5b3128').k(Math.min(c+s*1.35, d), Math.max(c+s*1.35, d), 2.2, 2.32, zg-.2, zg+.2, '#b5b2a9');
    r.k(Math.min(s*1.2, s*3.2), Math.max(s*1.2, s*3.2), 1.95, 2.03, zg-.03, zg+.03, '#dcdcd6'); for (let x = 1.4; x < 3.25; x += .22) r.k(s*x-.03, s*x+.03, .1, 2.2, zg-.03, zg+.03, '#dcdcd6');
    for (let x = 8.2; x < 60; x += 4.2) { const u = s*x; r.k(u-.3, u+.3, 0, 2.5, zg-.3, zg+.3, '#bdb8b2').k(u-.45, u+.45, 2.5, 2.7, zg-.45, zg+.45, '#cfcac3').s(u, zg, 2.7, 3.1, .16, '#40423f', .2, 8); if (x+4.2 > 60) break; const v0 = Math.min(u, u+s*4.2), v1 = v0+4.2; r.k(v0, v1, 0, .55, zg-.12, zg+.12, '#a9a49d').k(v0, v1, 1.95, 2.02, zg-.03, zg+.03, '#e2e2dd'); for (let y = v0+.45; y < v1-.3; y += .3) r.k(y-.028, y+.028, .5, 2.2, zg-.03, zg+.03, '#e2e2dd'); }
  }
  // Lis lantai teras dan jalur air mancur di depan pintu SMAN 1.
  for(const u of [-1,1]) {
    const x0=u<0?-61.7:9.9,x1=u<0?-9.9:61.7;
    r.k(x0,x1,.1,.22,0,1.34,'#bdb5a8').k(x0,x1,4.16,4.22,0,1.06,'#cac7bb');
    for(let x=11;x<60;x+=3.64)r.k(x*u-.07,x*u+.07,4.18,4.98,.88,1.03,AB);
    for(const y of [4.47,4.72,4.97])r.k(x0,x1,y,y+.055,.91,1,HJ);
  }
  r.s(0,9.6,.523,.54,2.54,'#4e888b',2.54,48);
  for(let i=0;i<14;i++){
    const a=i*TAU/14;
    r.t(new THREE.ConeGeometry(.055,.65,6).translate(Math.cos(a)*1.85,.86,9.6+Math.sin(a)*1.85),'#dbe7e4');
  }
  // sayap barat
  const wA = M(SEK, [441,188]), wB = M(SEK, [394,324]); { const a = Math.atan2(wB[1]-wA[1], wB[0]-wA[0]), L = Math.hypot(wB[0]-wA[0], wB[1]-wA[1]), f = rangka(wA, a), h = new Rakit(); h.k(0, L, 0, 4, -9.6, 0, P).k(-.3, L+.3, 0, .4, -9.9, .3, '#77756f'); for (let x = 2.4; x < L-1; x += 3.4) { jendela(h, x, 1.1, 0, 1.9, 1.3); h.k(x+1.55, x+1.85, 0, 4, 0, .3, AB).k(x+1.55, x+1.85, 0, 4, -9.9, -9.6, AB); jendela(h, x, 1.1, -9.75, 1.9, 1.3); } limas(atap, f, 0, L, -9.6, 0, 4, 2.9, .9, '#8f6250', .77); gr.userData.barat = taruh(new THREE.Group(), wA, a); gr.userData.bar = h; }
  return { gr, r, tekstur() {
    const nama = kanvas(1024, 120, (c, w, h) => { c.fillStyle = '#a5633f'; c.fillRect(0,0,w,h); c.font = '900 94px "Arial Black",Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 6; c.fillStyle = '#7a4a08'; c.fillText('SMA NEGERI 1 PRAYA', w/2+4, h/2+7, w-50); c.fillStyle = '#f7c51c'; c.fillText('SMA NEGERI 1 PRAYA', w/2, h/2+3, w-50); });
    const p = papan(8.2, .96, nama, { emissive: '#ffffff', emissiveMap: nama, emissiveIntensity: .25 }); p.position.set(0, 11.92, 2.56); gr.add(p);
    const logo = kanvas(256, 256, c => { const b = (r, w) => { c.fillStyle = w; c.beginPath(); c.arc(128,128,r,0,TAU); c.fill(); }; b(126,'#2f8fc4'); b(116,'#f2e35a'); b(88,'#2f8fc4'); b(84,'#cfe6d4'); c.fillStyle = '#2f7d3c'; c.beginPath(); c.moveTo(128,62); c.lineTo(150,150); c.lineTo(106,150); c.fill(); c.fillStyle = '#e4c93a'; c.fillRect(120,56,16,20); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(68,160); c.quadraticCurveTo(100,146,128,162); c.quadraticCurveTo(156,146,188,160); c.lineTo(182,186); c.quadraticCurveTo(156,174,128,188); c.quadraticCurveTo(100,174,74,186); c.fill(); });
    const l = new THREE.Mesh(new THREE.CircleGeometry(.85, 40), new THREE.MeshStandardMaterial({ map: logo, roughness: .5 })); l.position.set(0, 7.9, 3); gr.add(l);
    const gari = kanvas(512, 512, (c, w) => { c.fillStyle = '#c3cccd'; c.fillRect(0,0,w,w); c.strokeStyle = '#97a2a4'; c.lineWidth = 3; for (let i = -10; i < 20; i++) { c.beginPath(); c.moveTo(i*51.2,0); c.lineTo(i*51.2+w,w); c.moveTo(i*51.2,0); c.lineTo(i*51.2-w,w); c.stroke(); } });
    const q = papan(9.6, 5.7, gari); q.position.set(0, 8.1, 2.41); gr.add(q);
  } };
}
const sudutP = Math.atan2(44, 111), asalP = M(SEK, [184.5,315]), FP = rangka(asalP, sudutP);
const logoAir = (c, x, y, s) => { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = '#23285f'; c.beginPath(); c.moveTo(0,-50); c.bezierCurveTo(14,-22,40,-4,40,20); c.arc(0,16,40,0,Math.PI); c.bezierCurveTo(-40,-4,-14,-22,0,-50); c.fill(); c.fillStyle = '#c9c1b2'; c.beginPath(); c.arc(4,18,25,0,TAU); c.fill(); c.fillStyle = '#23285f'; c.beginPath(); c.moveTo(-22,8); c.lineTo(-4,-20); c.lineTo(4,-10); c.lineTo(12,-18); c.lineTo(30,8); c.lineTo(12,0); c.lineTo(3,6); c.lineTo(-8,-2); c.fill(); c.strokeStyle = '#3d9a63'; c.lineWidth = 6; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(6,18+i*11); c.bezierCurveTo(18,10+i*11,28,28+i*11,50,18+i*11); c.stroke(); } c.restore(); };
function pagar(r, d, titik, celah = []) { for (let i = 1; i < titik.length; i++) { const a = M(d, titik[i-1]), b = M(d, titik[i]), L = Math.hypot(b[0]-a[0], b[1]-a[1]), an = Math.atan2(b[1]-a[1], b[0]-a[0]), n = Math.max(1, Math.round(L/3.6)), q = new Rakit(); for (let j = 0; j <= n; j++) { const x = j*L/n; q.k(x-.2, x+.2, 0, 2.1, -.2, .2, '#74777c').k(x-.28, x+.28, 2.1, 2.22, -.28, .28, '#c9cac9'); if (j < n && !celah.some(c => c[0] === i-1 && j >= c[1] && j <= c[2])) { const u = x+L/n; q.k(x, u, 0, .6, -.14, .14, '#dcdbd6').k(x, u, .6, .75, -.2, .2, '#74777c').k(x, u, 1.75, 1.81, -.03, .03, '#cfd1d0'); for (let y = x+.35; y < u-.2; y += .24) q.k(y-.025, y+.025, .7, 1.95, -.025, .025, '#cfd1d0'); } } const m = new THREE.Matrix4().makeRotationY(-an).setPosition(a[0], 0, a[1]); r.g.push(...q.g.map(g => g.applyMatrix4(m))); } }
function kantor(atap, dunia) {
  const gr = new THREE.Group(), r = new Rakit(), B = '#8fb8dc', BT = '#a9cbe6', BG = '#2d56a0', GT = '#3b3735', KC = '#22353d';
  const blok = (x0, x1, z0, z1, h = 4.3) => r.k(x0, x1, 0, h, z0, z1, B).k(x0-.12, x1+.12, 0, .4, z0-.12, z1+.12, BG).k(x0-.95, x1+.95, h, h+.22, z0-.95, z1+.95, '#2f3c52');
  blok(-17.5, 17.5, -14, 0); limas(atap, FP, -17.5, 17.5, -14, 0, 4.5, 4.4, 1.1, GT, .21); blok(5.5, 17.4, -27, -13); limas(atap, FP, 5.5, 17.4, -29, -8, 4.5, 4, 1.05, GT, .43); blok(-17.4, -6, -22, -13); limas(atap, FP, -17.4, -6, -24, -9, 4.5, 3.7, 1, '#403b39', .63);
  r.k(-6, 5.6, 0, 4.6, -23, -14, B).k(-6.4, 5.9, 5.6, 5.8, -23.4, -13.4, '#d3d9dc').k(-6, 5.6, 4.6, 5.6, -23, -14, '#b9c4ca');
  // muka selatan: kosen kotak di kiri, serambi kaca di kanan
  r.k(-14, -1.6, 3.15, 3.4, 0, .85, BT).k(-14, -13.75, 0, 3.4, 0, .85, BT).k(-1.85, -1.6, 0, 3.4, 0, .85, BT); jendela(r, -11.4, .95, 0, 2.7, 1.85, 3, '#d9d3bd'); jendela(r, -4.2, .95, 0, 2.9, 1.85, 3, '#d9d3bd');
  r.k(-9.1, -6.6, .95, 2.85, 0, .12, '#dedfd9'); for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) r.k(-9+i*.27, -8.85+i*.27, 1.05+j*.26, 1.19+j*.26, .1, .15, '#5b666c'); r.k(-6.1, -5, 3.45, 4.05, .05, .5, '#e3e4e0');
  r.k(1.2, 14.6, 3.95, 4.45, -.2, 2.3, BT).k(1, 14.8, 4.45, 4.58, -.3, 2.5, '#5d7ea6'); for (const x of [1.2, 6.8, 13.9]) r.k(x, x+.7, 0, 4, 0, 2.3, BT); r.k(1.2, 14.6, 0, .28, 0, 2.6, '#a7aaa8'); r.k(6.8, 14.6, 3.2, 3.95, 1.9, 2.25, B);
  jendela(r, 4.4, .75, 0, 3.6, 2.35, 4, '#8fb2c0'); r.k(8, 12.8, .3, 3.15, 0, .15, KC); for (const x of [8, 9.6, 11.2, 12.75]) r.k(x, x+.07, .3, 3.15, .1, .2, '#9fb4bd'); r.k(-1.2, .8, 3.35, 3.9, 0, .1, KC); jendela(r, 16, 1.1, 0, 1.7, 1.5, 2, '#8fb2c0');
  // muka timur menghadap Jalan Ahmad Yani
  const t = new Rakit(); t.k(-5.5, 5.5, 3.6, 4.1, 0, 2.2, BT).k(-5.5, -4.8, 0, 3.7, 0, 2.2, BT).k(4.8, 5.5, 0, 3.7, 0, 2.2, BT).k(-.35, .35, 0, 3.7, 0, 2.2, BT); t.k(.9, 3.6, .3, 3, 0, .16, KC); jendela(t, -2.7, .9, 0, 2, 1.9, 2, '#8fb2c0'); jendela(t, 8.4, .9, 0, 3.2, 1.9, 4, '#d9d3bd'); jendela(t, -9, .9, 0, 2.6, 1.9, 3, '#d9d3bd'); for (const g of t.g) r.g.push(g.rotateY(Math.PI/2).translate(17.5, 0, -10));
  // Teras timur, lisplang, talang dan sambungan atap kantor.
  r.k(-18.55,18.55,4.32,4.53,.8,1.08,'#273346');
  for(const x of [-17.4,-1.45,16.75]){
    r.s(x,.22,.18,4.28,.075,'#a1b7c1',.075,8);
    for(const y of [.62,3.5])r.s(x,.22,y,y+.08,.105,'#556c7f',.105,8);
  }
  for(const x of [8,9.6,11.2,12.75]) {
    r.k(x,x+.07,.31,3.12,.15,.24,'#c4cdd3');
    if(x<12) r.k(x+.07,x+1.54,.44,1.23,.15,.22,'#385568');
  }
  r.k(7.98,12.9,2.65,2.72,.19,.26,'#c4cdd3').k(7.9,13,.08,.18,2.45,3.18,'#bdb8ae');
  for(const x of [9.46,9.79])r.s(x,.29,1.12,1.65,.03,'#d1d6d8');
  for(const x of [2.6,12.6])r.k(x-.42,x+.42,3.83,3.89,.96,1.22,'#e6e1cb');
  for(const z of [-22.9,-14.1])r.k(-6.25,5.7,5.78,6,z-.12,z+.12,'#acb3b3');
  for(const x of [-6.2,5.65])r.k(x-.1,x+.1,5.78,6,-23,-14,'#acb3b3');
  // Kanopi sempit di sisi barat dan petak parkir terlihat dari atas.
  r.k(-24.5,-19.1,2.86,3.06,-21.7,-2.8,'#a3b4b9');
  for(let z=-21.5;z<-2.8;z+=4.55)for(const x of [-24.25,-19.35])r.s(x,z,0,2.9,.075,'#435363');
  for(let z=-21.5;z<-2.8;z+=.4)r.k(-24.5,-19.1,3.05,3.1,z,z+.055,'#d0d3cf');
  for(const [x,z,w] of [[-21.7,-6,'#303b43'],[-21.7,-13,'#c1c8c9'],[22.6,-18.6,'#ebebe4'],[22.6,-24.4,'#35373a']]){
    r.k(x-.95,x+.95,.25,1,z-2.13,z+2.13,w).k(x-.87,x+.87,1,1.64,z-1.72,z+1.28,KC);
    r.k(x-.87,x+.87,1.64,1.73,z-1.72,z+1.28,w).k(x-.84,x+.84,.13,.29,z-1.92,z+1.92,'#191c21');
    for(const q of [-1,1]){
      r.k(x+q*.61-.15,x+q*.61+.15,.68,.92,z+2.12,z+2.16,'#f4eed1');
      for(const dz of [-1.44,1.35]) r.t(new THREE.CylinderGeometry(.32,.32,.23,12).rotateZ(Math.PI/2).translate(x+q*.88,.34,z+dz),'#202327');
    }
  }
  for(const x of [-16,-14.8,2,6.6,14.6,15.9]){
    r.s(x,3.4,.08,.65,.29,'#545a5a',.46).b(x,1.12,3.4,.55,'#486a29',1.35);
    r.b(x+.08,1.52,3.42,.32,'#75933c');
  }
  // tiang bendera
  r.s(21, 5, 0, .5, .9, '#c9cac6').s(21, 5, .5, 10.5, .06, '#dadcdc', .045, 8).k(21, 22.7, 9.7, 10.25, 4.98, 5.02, '#b3262b').k(21, 22.7, 9.15, 9.7, 4.98, 5.02, '#ececea');
  // papan nama marmer
  const zs = 14.6, xs = -9; r.k(xs-4.4, xs+4.4, 0, .5, zs-.5, zs+1.1, '#4a4a48'); const mr = new THREE.BoxGeometry(8, 2.7, .7).applyMatrix4(new THREE.Matrix4().makeRotationX(-.12)).translate(xs, 1.75, zs); r.t(mr, '#cfc8b8'); for (const s of [-1, 1]) { const x = xs+s*4.9; r.s(x, zs, 0, 3.4, .42, '#d7d4cb'); for (const y of [.6, 1.7, 2.8]) r.s(x, zs, y, y+.18, .52, '#8b8d92'); r.b(x, 3.8, zs, .36, '#65686f'); }
  pagar(dunia, SEK, [[34,321],[119,346]]); pagar(dunia, SEK, [[163,360],[296,402],[341,276]], [[1,4,5]]);
  // bangunan samping utara
  for (const [c, L, D, w, gt, s] of [[[283,207],31,8,'#b9cbd8','#4c302b',.5],[[312,178],14,12,'#cfd0ca','#38322f',.9]]) { const o = M(SEK, c), a = .32, f = rangka(o, a), h = new Rakit(); h.k(-L/2, L/2, 0, 3.7, -D/2, D/2, w); for (let x = -L/2+2; x < L/2-1; x += 3.4) jendela(h, x, 1, D/2, 1.8, 1.5, 2, '#7f9ba0'); const m = new THREE.Matrix4().makeRotationY(-a).setPosition(o[0], 0, o[1]); dunia.g.push(...h.g.map(g => g.applyMatrix4(m))); limas(atap, f, -L/2, L/2, -D/2, D/2, 3.7, D*.3, .8, gt, s); }
  return { gr, r, tekstur() {
    const isi = (w, h, bg, teks, tepi) => kanvas(w, h, c => { c.fillStyle = bg; c.fillRect(0,0,w,h); if (tepi) { c.strokeStyle = '#3c3f4a'; c.lineWidth = 26; c.strokeRect(13,13,w-26,h-26); } logoAir(c, w*.15, h*.5, h/145); c.fillStyle = teks; c.textAlign = 'center'; c.font = `700 ${h*.15}px Georgia,serif`; c.fillText('PERUSAHAAN DAERAH AIR MINUM', w*.6, h*.27, w*.68); c.font = `700 ${h*.21}px Georgia,serif`; c.fillText('TIRTA ARDHIA RINJANI', w*.6, h*.51, w*.66); c.font = `700 ${h*.16}px Georgia,serif`; c.fillText('LOMBOK TENGAH', w*.6, h*.71); if (tepi) { c.font = `italic ${h*.085}px Georgia,serif`; c.fillText('Jl. Ahmad Yani No. 11 Praya', w*.6, h*.86); } });
    const p = papan(7, 2, isi(1024, 292, '#a89a88', '#5d4420', 1)); p.rotation.x = -.12; p.position.set(xs, 1.8, zs+.397); gr.add(p);
    const a = M(SEK, [296,402]), b = M(SEK, [341,276]), n = Math.atan2(b[1]-a[1], b[0]-a[0]), o = [a[0]+(b[0]-a[0])*.36, a[1]+(b[1]-a[1])*.36], g = new THREE.Group(); g.position.set(o[0], 0, o[1]); g.rotation.y = -n; const k = new Rakit().k(-3.7, 3.7, 0, 2.6, -.1, .35, '#c5bfb0').mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 })); const q = papan(7, 2, isi(1024, 292, '#c5bfb0', '#23285f')); q.position.set(0, 1.5, .37); g.add(k, q); gr.userData.papan = g;
  } };
}
const LP = p => M(LAP, p);
const JALUR = [[[307,625],[304,648],[314,681]],[[555,550],[585,528],[600,508],[612,484]],[[418,372],[440,335],[480,314],[525,312],[570,330],[600,370]],[[385,450],[370,475],[330,492],[290,495],[210,500],[170,525],[155,565],[165,605],[200,630],[250,640],[300,630],[345,595],[385,560],[430,538],[470,550],[505,590],[530,640],[528,680],[500,715],[465,728],[420,715],[375,690],[340,655],[310,625]],[[455,556],[450,590],[430,620],[445,645],[490,650],[520,640]],[[600,370],[635,430],[620,500],[590,530],[555,555],[537,590],[528,625]],[[195,504],[226,475],[257,456],[304,412]]];
const batasL = [[331,97],[668,222],[752,205],[584,716],[545,770],[205,640],[150,585],[215,385],[290,255]];
const panggung = [279,565], kolam = [405,401];
// Pendopo dan kompleks barat Jalan Ahmad Yani. Poligon OSM sebelumnya
// menutup seluruh pekarangan dengan satu dak. Gunakan massa atap yang terlihat.
const blokBarat = [[-429.73,-354.74],[-413.46,-412.1],[-390.51,-455.91],[-390.33,-399.9]];
function barat(r, atap) {
  function atur(p, sudut, isi) {
    const o=LP(p), bagian=new Rakit();
    isi(bagian,rangka(o,sudut));
    const m=new THREE.Matrix4().makeRotationY(-sudut).setPosition(o[0],0,o[1]);
    for(const geometri of bagian.g) r.g.push(geometri.applyMatrix4(m));
  }
  atur([124,300], -1.2, (q, F)=>{
    q.k(-13.5,13.5,0,1.18,-10,10,'#888477').k(-13.85,13.85,1.18,1.33,-10.4,10.4,'#bbb4a4');
    for(let j=0;j<6;j++) q.k(-5,5,0,(6-j)*.2,10,10.5+j*.35,'#a6a5a2');
    q.k(-11,11,1.3,6.1,-9,-7.5,'#5c4135');
    for(const z of [-8.6,0,8.6]) for(const x of [-12,-6,0,6,12]) {
      if(z===0 && Math.abs(x)<12) continue;
      q.k(x-.42,x+.42,1.32,6.2,z-.42,z+.42,'#236752');
      for (const y of [1.36,1.88,5.65]) q.k(x-.54,x+.54,y,y+.19,z-.54,z+.54,'#d9ac48');
      q.k(x-.72,x+.72,5.96,6.27,z-.72,z+.72,'#873326');
    }
    for(const [w,h,y,tinggi] of [[14.2,10.6,6.2,4.4],[9.8,6.1,8.8,2.85],[5,2.75,11.94,1.45]]) {
      q.k(-w,w,y-.32,y,-h,h,'#92382a');
      limas(atap,F,-w,w,-h,h,y,tinggi,.14,'#483832',.6);
    }
    q.k(-4.48,4.48,10.5,11.95,-2.16,2.16,'#32554a').s(0,0,13,14,.15,'#a6732e',.02);
  });
  // Barisan atap di belakang pendopo, kantor sisi utara dan sisi selatan.
  for (const [p,w,h,y,warna,a=.36] of [
    [[35,333],19,49,4.3,'#565751'], [[78,161],29,14,6.7,'#b0c4c1'],
    [[138,53],17,12,4.1,'#b54632'], [[120,96],16,13,4.1,'#a2392c'],
    [[-11,12],16,17,4.5,'#773b25'], [[-6,74],21,7,3.9,'#854128'],
    [[72,446],39,12,4.3,'#604536'], [[65,557],24,18,4.7,'#664235'],
    [[26,514],9,37,4.2,'#54342e'], [[119,541],9,27,4.1,'#5a3930'],
  ]) atur(p,a,(q,F)=>{
    q.k(-w/2,w/2,0,y,-h/2,h/2,'#dad6c9');
    q.k(-w/2-.75,w/2+.75,y-.33,y,-h/2-.75,h/2+.75,'#938776');
    for(let x=-w/2+1.6;x<w/2-1;x+=3.2) jendela(q,x,1,h/2,1.9,1.6);
    for(let z=-h/2+1.6;z<h/2-1;z+=3.2) q.k(w/2,w/2+.12,1,2.6,z-.95,z+.95,'#39515a');
    limas(atap,F,-w/2,w/2,-h/2,h/2,y,Math.min(w,h)*.27,.82,warna,.25);
  });
}

function detailTaman(r) {
  const [kx,kz]=LP(kolam), [px,pz]=LP(panggung);
  // Tiang lampu di samping lapangan basket dan lapangan serbaguna.
  for(const uv of [[461,145],[556,253],[670,228],[639,314]]) {
    const [x,z]=LP(uv);
    r.s(x,z,0,8.6,.11,'#707579',.068,8).k(x-.84,x+.84,8.5,8.6,z-.08,z+.08,'#69706f');
    for(const d of [-.55,.55])r.k(x+d-.29,x+d+.29,8.52,8.97,z-.16,z+.14,'#555954')
      .k(x+d-.26,x+d+.26,8.59,8.93,z+.14,z+.17,'#eef1e6');
  }
  // Tiga undakan melengkung menghadap pusat amfiteater.
  for (let i=0;i<3;i++) {
    const radius=4.7+i*1.96;
    for(const [a,b] of [[-1.8,-.58],[-.45,.67],[.8,1.34]]) {
      const bentuk=new THREE.Shape();
      bentuk.absarc(0,0,radius+.56,a,b,false); bentuk.absarc(0,0,radius,b,a,true);
      const mesh=new THREE.ExtrudeGeometry(bentuk,{depth:.43,curveSegments:24,bevelEnabled:false});
      r.t(mesh.rotateX(Math.PI/2).translate(px,1.52,pz),'#bcb6a8');
    }
  }
  // Nozel mengitari pelat tengah, jet air diletakkan tepat di atas pipa cincin.
  for(const [R,N] of [[8.85,36],[6.5,18],[3.4,10]]) {
    r.t(new THREE.TorusGeometry(R,.046,5,72).rotateX(Math.PI/2).translate(kx,.52,kz),'#455654');
    for(let i=0;i<N;i++) {
      const x=kx+R*Math.cos(TAU*i/N),z=kz+R*Math.sin(TAU*i/N);
      r.s(x,z,.46,.88,.065,'#999f9c',.045,6).s(x,z,.62,.76,.14,'#596468',.143,8);
    }
  }
  for(const [u,v,a] of [[290,266,.32],[342,282,.32],[422,512,-.4],[475,518,.28],[563,555,-1],[268,471,-.15],[291,640,-.22],[403,688,.61],[508,681,-.84],[584,403,1.2]]) {
    const [x,z]=LP([u,v]);
    const q=new Rakit(), besi='#395843';
    for(const i of [-.9,.9]) q.k(i-.055,i+.055,0,.84,-.24,-.16,besi).k(i-.055,i+.055,0,.47,.15,.24,besi);
    for(const y of [.58,.77]) q.k(-1.1,1.1,y,y+.13,-.24,-.18,'#68805a');
    q.k(-1.1,1.1,.42,.5,-.25,.25,'#5d7650');
    for(const g of q.g) r.g.push(g.rotateY(-a).translate(x,0,z));
  }
  // Deret pembatas beton dan tempat duduk tepi fasilitas olahraga.
  for(const [u,v] of [[452,148],[578,194],[680,226]]) for(let j=0;j<5;j++) {
    const [x,z]=LP([u-j*6.7,v+18*j]);
    r.t(new THREE.BoxGeometry(1.42,.47,1.05).rotateY(-.36).translate(x,.235,z),'#bfb7a7');
  }
}

function lapangan(dunia) {
  const r = dunia, [px, pz] = LP(panggung), [kx, kz] = LP(kolam), putih = '#e6e6e2', bt = '#8f8f8b';
  r.s(px, pz, 0, .35, 15.2, bt, 15.2, 64).s(px, pz, .35, .7, 14.4, '#9a9a96', 14.4, 64).s(px, pz, .7, 1.05, 13.6, '#a3a39f', 13.6, 64);
  // kanopi lengkung putih
  const busur = (R0, R1, a, b, y, t, w) => { const s = new THREE.Shape(); s.absarc(0, 0, R1, a, b, false); s.absarc(0, 0, R0, b, a, true); return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 48 }).rotateX(Math.PI/2).translate(px, y+t, pz); };
  const kan = [[9.6, 12.8, .15, 3.75, 4.9], [15.8, 18.2, 4.2, 5.75, 4.1]]; for (const [R0, R1, a, b, y] of kan) { r.t(busur(R0, R1, a, b, y+.35, .2), '#d5d5d0'); const n = Math.round((b-a)/.33); for (let i = 0; i <= n; i++) { const q = a+.05+(b-a-.1)*i/n; for (const R of [R0+.35, R1-.35]) r.k(px+Math.cos(q)*R-.13, px+Math.cos(q)*R+.13, 0, y+.4, pz+Math.sin(q)*R-.13, pz+Math.sin(q)*R+.13, '#7d8287'); } }
  // kolam air mancur biru
  r.t(new THREE.RingGeometry(10.4, 11, 64).rotateX(-Math.PI/2).translate(kx, .75, kz), '#c5cbd0'); for (const [R, s] of [[11,1],[10.4,-1]]) { const g = new THREE.CylinderGeometry(R, R, .75, 64, 1, true).translate(kx, .375, kz).toNonIndexed(); if (s < 0) { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i += 3) { const a = [p.getX(i+1),p.getY(i+1),p.getZ(i+1)]; p.setXYZ(i+1, p.getX(i+2), p.getY(i+2), p.getZ(i+2)); p.setXYZ(i+2, ...a); } for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), 0, -n.getZ(i)); } r.t(g, '#2b55a0'); }
  r.s(kx, kz, 0, .9, 1.6, '#b9bfc4').s(kx, kz, .9, 1.2, .8, '#9aa3aa');
  // lampu taman berdaun hijau
  for (const p of [[455,352],[545,342],[610,455],[565,505],[350,505],[235,515],[140,600],[250,665],[360,615],[430,515],[500,560],[555,670],[480,745],[330,395],[445,440]]) { const [x, z] = LP(p); r.s(x, z, 0, 4.2, .2, putih, .15, 10).s(x, z, .5, .8, .23, '#c77b35', .23, 10).s(x, z, 3.3, 3.5, .2, '#c77b35', .2, 10); for (let i = 0; i < 9; i++) r.t(new THREE.BoxGeometry(1.5, .05, .22).translate(.8, 0, 0).rotateZ(.55).rotateY(i/9*TAU).translate(x, 4.2, z), '#5fa08a'); }
  // meja taman
  for (const p of [[475,480],[500,470],[525,478],[455,600],[475,615],[395,640],[560,440],[235,455]]) { const [x, z] = LP(p); r.k(x-.95, x+.95, .72, .8, z-.38, z+.38, '#5c7a5c'); for (const s of [-1, 1]) r.k(x-.95, x+.95, .4, .47, z+s*.75-.14, z+s*.75+.14, '#5c7a5c').k(x+s*.7-.05, x+s*.7+.05, 0, .72, z-.7, z+.7, '#48604a'); }
  // tembok tepi biru dan gapura
  for (const [a, b] of [[[205,640],[262,662]],[[362,700],[545,770]],[[150,585],[205,640]],[[215,385],[150,585]],[[290,255],[240,293]]]) { const A = LP(a), B = LP(b), L = Math.hypot(B[0]-A[0], B[1]-A[1]), m = new THREE.Matrix4().makeRotationY(-Math.atan2(B[1]-A[1], B[0]-A[0])).setPosition(A[0], 0, A[1]), q = new Rakit().k(0, L, 0, 1, -.18, .18, '#2c447c').k(0, L, 1, 1.18, -.27, .27, '#a9a7a0'); for (let x = 0; x < L; x += 3) q.k(x-.22, x+.22, 0, 1.05, -.24, .24, '#8f8e89'); r.g.push(...q.g.map(g => g.applyMatrix4(m))); }
  const gp = LP([302,700]), ag = .38, gb = new Rakit().k(-4.3, -3.6, 0, 5.6, -.3, .3, '#a9adb0').k(-3.6, 1.1, 4.85, 5.6, -.3, .3, '#b5b8ba').k(3.6, 4.3, 0, 4.3, -.3, .3, '#a9adb0').k(-1.2, 3.6, 3.55, 4.3, -.3, .3, '#b5b8ba'), mg = new THREE.Matrix4().makeRotationY(-ag).setPosition(gp[0], 0, gp[1]); r.g.push(...gb.g.map(g => g.applyMatrix4(mg)));
  // ring basket dan tiang bendera
  for (const [p, a] of [[[644,216],1.93],[[610,304],1.93+Math.PI]]) { const [x, z] = LP(p), q = new Rakit().k(-.1, .1, 0, 3.4, -.1, .1, '#c4632c').k(-.1, 1.2, 3.2, 3.35, -.08, .08, '#c4632c').k(1.2, 1.26, 2.9, 4, -.9, .9, '#dfe4e6').t(new THREE.TorusGeometry(.24, .025, 6, 16).rotateX(Math.PI/2).translate(1.55, 3.05, 0), '#d8542a'), m = new THREE.Matrix4().makeRotationY(-a).setPosition(x, 0, z); r.g.push(...q.g.map(g => g.applyMatrix4(m))); }
  const [fx, fz] = LP([240,340]); r.s(fx, fz, 0, .6, 1.4, '#c3c3bd', 1.2).s(fx, fz, .6, 13, .08, '#dadcdc', .05, 8).k(fx, fx+2.1, 12.1, 12.8, fz-.02, fz+.02, '#b3262b').k(fx, fx+2.1, 11.4, 12.1, fz-.02, fz+.02, '#ececea');
  // lapak kuliner sisi timur
  const w = ['#b63a33','#d8d8d2','#2f6ea8','#d38a34','#d9d4c4','#4d8064']; for (let i = 0; i < 26; i++) { const t = i/25, [x, z] = LP([736-t*134+acak(i*3.14)*2.1, 235+t*372]), q = new Rakit().k(-1.4, 1.4, 0, 1, -1.1, 1.1, '#c9c5b8'), c = w[Math.floor(acak(i*3.3)*6)]; for (const a of [-1.35, 1.35]) for (const b of [-1.1, 1.1]) q.k(a-.04, a+.04, 0, 2.5, b-.04, b+.04, '#777'); q.t(new THREE.ConeGeometry(2.36, .69+acak(i)*.34, 4).rotateY(Math.PI/4).translate(0, 2.8, 0), c)
      .k(-1.64,1.64,2.21,2.48,-1.64,1.64,c).k(-1.52,1.52,.93,1.04,-1.32,1.32,'#775540')
      .k(-1.32,1.32,1,2.25,1.01,1.1,i%3?'#907e6c':'#cabca5');
    for(let n=0;n<3;n++) q.k(n-.97,n-.3,1.05,1.35,-.97,-.35,w[(i+n)%w.length]);
     const m = new THREE.Matrix4().makeRotationY(1.92*-1).setPosition(x, 0, z); r.g.push(...q.g.map(g => g.applyMatrix4(m))); }
  // alat olahraga dan permainan
  for (const [i, p] of [[395,250],[420,262],[445,275],[365,240]].entries()) { const [x, z] = LP(p); r.s(x, z, 0, 1.9, .1, '#b92d2c').t(new THREE.TorusGeometry(.7, .05, 6, 18).rotateY(i).translate(x, 1.7, z), '#e0b02e').k(x-.6, x+.6, .5, .6, z-.2, z+.2, '#e0b02e'); }
}
/* cat tanah: digambar di kanvas dengan koordinat denah acuan */
function catTanah(d, S, gambar, y, mat = {}) { const t = kanvas(d.pw*S, d.ph*S, c => { c.scale(S, S); c.lineJoin = c.lineCap = 'round'; gambar(c); }), m = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h).rotateX(-Math.PI/2).translate(d.x+d.w/2, y, d.z+d.h/2), pelataran(t,{ alphaTest:.45, ...mat })); m.receiveShadow = true; m.renderOrder = 1; return m; }
const jejak = (c, p) => { c.beginPath(); c.moveTo(...p[0]); for (let i = 1; i < p.length-1; i++) c.quadraticCurveTo(...p[i], (p[i][0]+p[i+1][0])/2, (p[i][1]+p[i+1][1])/2); c.lineTo(...p.at(-1)); };
const poli = (c, p) => { c.beginPath(); p.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); };
const bintik = (c, p, n, w, r = 2.2) => { c.save(); poli(c, p); c.clip(); const X = p.map(q => q[0]), Y = p.map(q => q[1]), a = Math.min(...X), b = Math.min(...Y), L = Math.max(...X)-a, H = Math.max(...Y)-b; for (let i = 0; i < n; i++) { c.fillStyle = w[Math.floor(acak(i*1.7+n)*w.length)]; c.beginPath(); c.ellipse(a+acak(i*3.1)*L, b+acak(i*5.3)*H, r*(1+acak(i)*5), r*(1+acak(i*9)*3), acak(i*2)*3, 0, TAU); c.fill(); } c.restore(); };
const medali = (c, x, y, r) => { c.fillStyle = '#d6ccb4'; c.beginPath(); c.arc(x,y,r,0,TAU); c.fill(); c.strokeStyle = '#8d7a63'; c.lineWidth = r*.12; c.beginPath(); c.arc(x,y,r*.8,0,TAU); c.stroke(); c.fillStyle = '#a5705a'; for (let i = 0; i < 8; i++) { c.beginPath(); c.ellipse(x+Math.cos(i/8*TAU)*r*.4, y+Math.sin(i/8*TAU)*r*.4, r*.26, r*.11, i/8*TAU, 0, TAU); c.fill(); } };
function tanahLapangan(c) {
  c.fillStyle = '#647946'; poli(c, batasL); c.fill();
  c.save();poli(c,batasL);c.clip();
  for(const [u,v,r] of [[298,281,102],[524,191,135],[540,380,98],[300,455,113],[442,578,75]]){
    const g=c.createRadialGradient(u,v,0,u,v,r);
    g.addColorStop(0,'rgba(166,127,85,.68)');g.addColorStop(1,'rgba(164,129,89,0)');
    c.fillStyle=g; c.fillRect(u-r,v-r,2*r,2*r);
  }
  c.strokeStyle='rgba(157,124,86,.19)';c.lineWidth=23;
  jejak(c,[[238,276],[299,202],[439,248],[622,316],[638,415],[604,551]]);c.stroke();
  c.strokeStyle='rgba(184,148,96,.38)';c.lineWidth=13;
  jejak(c,[[238,276],[299,202],[439,248],[622,316],[638,415],[604,551]]);c.stroke();c.restore();
   bintik(c, batasL, 1500, ['rgba(74,100,38,.22)','rgba(128,124,66,.2)','rgba(92,112,48,.2)','rgba(150,130,84,.12)'], 1.6);
  const L = (cx, cy, w, h, a, f) => { c.save(); c.translate(cx, cy); c.rotate(a); f(w, h); c.restore(); }, garis = (w, h) => { c.strokeStyle = 'rgba(236,234,224,.85)'; c.lineWidth = .35; c.strokeRect(-w/2+3, -h/2+3, w-6, h-6); };
  L(390, 150, 66, 60, .36, (w, h) => { c.fillStyle = '#9c988c'; c.fillRect(-w/2,-h/2,w,h); garis(w, h); c.beginPath(); c.moveTo(0,-h/2+3); c.lineTo(0,h/2-3); c.stroke(); });
  L(512, 197, 94, 80, .36, (w, h) => { c.fillStyle='#a9a492';c.fillRect(-w/2,-h/2,w,h);garis(w,h);
    c.lineWidth=.52;
    for(let i=-1;i<=1;i++){
      c.strokeRect(-13+i*28,-36,26,72);c.strokeRect(-13+i*28,-12,26,24);
    } });
  L(627, 260, 66, 100, .36, (w, h) => { c.fillStyle = '#8d9189'; c.fillRect(-w/2,-h/2,w,h); c.fillStyle = '#3e6b52'; for (const s of [-1, 1]) { c.beginPath(); c.arc(0, s*(h/2-5), 25, s < 0 ? 0 : Math.PI, s < 0 ? Math.PI : TAU); c.fill(); } garis(w, h); c.beginPath(); c.moveTo(-w/2+3,0); c.lineTo(w/2-3,0); c.moveTo(7,0); c.arc(0,0,7,0,TAU); c.stroke(); for (const s of [-1, 1]) { c.strokeRect(-8, s < 0 ? -h/2+3 : h/2-22, 16, 19); c.beginPath(); c.arc(0, s*(h/2-22), 6, 0, TAU); c.stroke(); } });
  const pl = [[240,293],[385,335],[340,440],[212,395]]; c.fillStyle = '#908c80'; poli(c, pl); c.fill(); c.save(); poli(c, pl); c.clip(); c.fillStyle = '#8f5a4e'; poli(c, [[240,293],[312,314],[285,420],[212,395]]); c.globalAlpha = .46; c.fill(); c.globalAlpha = 1; c.strokeStyle = 'rgba(60,58,55,.35)'; c.lineWidth = .3; for (let i = -40; i < 60; i++) { c.beginPath(); c.moveTo(200+i*5, 280); c.lineTo(160+i*5, 450); c.stroke(); } c.restore(); medali(c, 260, 347, 11);
  const tepi = (w1, w2) => { for (const j of JALUR) { c.strokeStyle = w1; c.lineWidth = w2; jejak(c, j); c.stroke(); } c.beginPath(); c.arc(194,572,28,0,TAU); c.stroke(); }; tepi('#c5bda7', 11.4); tepi('#696969', 9.4);
  for (const j of JALUR) { const q = new THREE.SplineCurve(j.map(a => new THREE.Vector2(...a))), n = Math.max(2, Math.round(q.getLength()/24)); q.getSpacedPoints(n).forEach(a => { const d = j.reduce((m, b, i) => { if (!i) return 1e9; const [x, y] = j[i-1], ex = b[0]-x, ey = b[1]-y, t = Math.max(0, Math.min(1, ((a.x-x)*ex+(a.y-y)*ey)/(ex*ex+ey*ey))); return Math.min(m, Math.hypot(a.x-x-ex*t, a.y-y-ey*t)); }, 1e9); if (d < 3) medali(c, a.x, a.y, 3.5); }); }
  c.fillStyle = '#a7a398'; c.beginPath(); c.arc(...kolam, 45, 0, TAU); c.fill(); c.fillStyle = '#6a6b6b'; c.beginPath(); c.arc(...kolam, 43, 0, TAU); c.fill(); for (let i = 0; i < 12; i++) medali(c, kolam[0]+Math.cos(i/12*TAU)*40.5, kolam[1]+Math.sin(i/12*TAU)*40.5, 2);
  for (const [x, y, r] of [[411,579,30]]) { c.fillStyle = '#6a6a68'; c.beginPath(); c.arc(x,y,r,0,TAU); c.fill(); for (let i = 0; i < 8; i++) { c.fillStyle = i%2 ? '#cfc9ba' : '#8b8984'; c.beginPath(); c.moveTo(x,y); c.arc(x,y,r-1.5,i/8*TAU,(i+1)/8*TAU); c.fill(); } c.fillStyle = '#5c7a35'; c.beginPath(); c.arc(x,y,9,0,TAU); c.fill(); }
  c.save(); c.translate(313, 676); c.rotate(.38); for (let i = 0; i < 9; i++) { c.fillStyle = i%2 ? '#c9bca4' : '#77736d'; c.beginPath(); c.moveTo(0,18); c.arc(0,18,48,Math.PI+i/9*Math.PI,Math.PI+(i+1)/9*Math.PI); c.fill(); } c.strokeStyle = '#9d8b78'; c.lineWidth = 3; for (const r of [20, 34]) { c.beginPath(); c.arc(0,18,r,Math.PI,TAU); c.stroke(); } c.restore();
}
function tanahSekolah(c) {
  const f = (x, z) => { const p = FS(x, z); return [(p[0]-SEK.x)*SEK.pw/SEK.w, (p[1]-SEK.z)*SEK.ph/SEK.h]; }, P = (w, ...q) => { c.fillStyle = w; poli(c, q.map(a => f(...a))); c.fill(); }, kav = [f(-62,17), f(62,17), f(70,-40), f(48,-62), f(-22,-88), f(-46,-73)];
  c.fillStyle = '#8e8a7c'; poli(c, kav); c.fill(); bintik(c, kav, 500, ['rgba(120,112,92,.25)','rgba(90,100,60,.2)']);
  P('#54702f', [-61,16.6],[-9.5,16.6],[-7.5,9],[-10,2],[-61,2]); P('#54702f', [61,16.6],[9.5,16.6],[7.5,9],[10,2],[61,2]); bintik(c, [f(-61,16.6),f(-8,16.6),f(-8,2),f(-61,2)], 220, ['rgba(60,92,32,.3)','rgba(120,132,60,.2)'], 1); bintik(c, [f(61,16.6),f(8,16.6),f(8,2),f(61,2)], 220, ['rgba(60,92,32,.3)','rgba(120,132,60,.2)'], 1);
  for (const x of [-48, 47]) P('#a89c8a', [x-2,17],[x+2,17],[x+2,1],[x-2,1]);
  c.save(); poli(c, [f(-9,17),f(9,17),f(7.2,9),f(9.6,1.5),f(-9.6,1.5),f(-7.2,9)]); c.fillStyle = '#4b4b4b'; c.fill(); c.clip(); c.strokeStyle = '#c9c0ae'; c.lineWidth = .75; for (let i = -30; i < 30; i++) for (const s of [-1, 1]) { c.beginPath(); c.moveTo(...f(i*1.15, 0)); c.lineTo(...f(i*1.15+s*18, 18)); c.stroke(); } c.restore(); medali(c, ...f(0, 21), 8.5);
  P('#4d7a50', [-3,-16],[21,-16],[21,-36],[-3,-36]); P('#8fb08c', [-24,-16],[-4,-16],[-4,-36],[-24,-36]); c.strokeStyle = 'rgba(235,235,225,.8)'; c.lineWidth = .5; poli(c, [f(-2,-17),f(20,-17),f(20,-35),f(-2,-35)]); c.stroke(); c.beginPath(); c.moveTo(...f(9,-17)); c.lineTo(...f(9,-35)); c.stroke(); for (const x of [4, 14]) { c.beginPath(); c.arc(...f(x,-26), 9, 0, TAU); c.stroke(); } P('#5a7534', [-46,-16],[-26,-16],[-26,-50],[-46,-50]);
  const q = [[99,328],[34,321],[128,349],[163,360],[296,402],[341,276],[318,235],[250,195],[165,160]].slice(1); c.fillStyle = '#7f7b73'; poli(c, q); c.fill(); c.save(); poli(c, q); c.clip(); c.strokeStyle = 'rgba(55,52,48,.35)'; c.lineWidth = .3; for (let i = 0; i < 140; i++) { c.beginPath(); c.moveTo(i*3, 100); c.lineTo(i*3-120, 420); c.moveTo(0, 100+i*3); c.lineTo(380, 250+i*3); c.stroke(); } c.restore();
  c.fillStyle = '#56712f'; for (const p of [[[132,343],[163,354],[225,372],[230,358],[170,338],[140,328]],[[240,376],[292,394],[308,350],[285,340],[262,352]],[[290,268],[328,284],[338,262],[300,250]]]) { poli(c, p); c.fill(); bintik(c, p, 90, ['rgba(60,92,32,.35)','rgba(150,90,50,.25)'], .8); }
}
export const dalam = (() => { const isi = (p, x, z) => { let a = false; for (let i = 0, j = p.length-1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0]) a = !a; return a; };
  const L = [[322,80],[690,205],[775,195],[600,740],[545,785],[190,655],[125,590],[195,385],[270,250]].map(LP), S = [FS(-64,24), FS(64,24), FS(72,-42), FS(48,-64), FS(-22,-90), FS(-50,-75)], K = [[20,318],[300,418],[352,276],[322,228],[250,190],[165,155]].map(p => M(SEK, p)), D = [FS(-63,2), FS(63,2), FS(63,-14), FS(-63,-14)], B = [[436,184],[476,196],[436,345],[388,326]].map(p => M(SEK, p));
  return { pohon: (x, z) => Bupati.dalam(x,z) || Masjid.dalam(x,z) || isi(L,x,z) || isi(S,x,z) || isi(K,x,z), rumah: (x, z) => blokBarat.some(([a,b]) => Math.hypot(x-a,z-b)<.1) || Bupati.dalam(x,z) || Masjid.dalam(x,z) || isi(L,x,z) || isi(D,x,z) || isi(B,x,z) || isi(K,x,z) }; })();
/* pohon tambahan: [x, z, jenis, skala] */
export const pohon = (() => { const h = [], P = (d, p, j, s, k = 0) => { const q = M(d, p); h.push([q[0]+(acak(h.length*3.1)-.5)*k, q[1]+(acak(h.length*5.7)-.5)*k, j, s]); }, baris = (d, a, b, n, j, s, k) => { for (let i = 0; i <= n; i++) P(d, [a[0]+(b[0]-a[0])*i/(n||1), a[1]+(b[1]-a[1])*i/(n||1)], typeof j === 'number' ? j : j[Math.floor(acak(h.length*2.3)*j.length)], s*(.85+acak(h.length)*.3), k); };
  baris(LAP, [335,92], [675,208], 15, [0,0,1], 1.35, 5); baris(LAP, [322,122], [650,175], 10, [0,1], 1.2, 5); baris(LAP, [308,130], [265,265], 7, 0, 1.4, 4); baris(LAP, [200,400], [135,575], 9, [0,0,1], 1.4, 4); baris(LAP, [150,615], [265,672], 7, [0,0,3], 1.35, 4); baris(LAP, [365,712], [540,775], 9, [0,1,0], 1.35, 5); baris(LAP, [680,240], [590,520], 8, [0,1], .95, 4); baris(LAP, [230,665], [330,730], 0, 0, 1.2, 0);
  for (const p of [[450,517],[367,478],[476,684],[455,672],[222,602],[193,571],[510,498],[550,430],[470,400],[570,585],[500,390],[585,410],[525,540],[437,500]]) P(LAP, p, acak(p[0]) < .3 ? 3 : 2, .8+acak(p[1])*.5);
  // Tajuk peneduh tepi lapangan dan semak di sepanjang jalur taman.
  for(const [a,b,n,k] of [
    [[154,633],[267,672],11,1.35], [[363,720],[537,773],13,1.54],
    [[245,276],[320,107],8,1.42], [[142,571],[206,397],8,1.54],
    [[-14,121],[24,179],6,1.33], [[131,117],[232,19],5,1.6],
    [[31,217],[153,228],5,1.28], [[-12,397],[113,406],7,1.41],
    [[419,109],[663,206],13,1.51], [[689,246],[630,410],5,1.14]
  ]) baris(LAP,a,b,n,[0,0,1],k,6);
  for (const [x,y] of [[193,571],[363,490],[306,469],[479,663],[477,685],[441,682],[445,545],[581,418],[560,579],[267,636],[575,388],[258,433],[496,488],[470,365]]) {
    P(LAP,[x,y],0,.86+acak(x)*.56);
  }
  for (const [x,y] of [[405,401],[411,579],[193,572],[279,565]]) {
    const r=x===405?49:x===411?12:x===193?16:55;
    for(let i=0;i<36;i++){
      if(acak(i*x)<.34)continue;
      const ang=i*TAU/36;
      P(LAP,[x+r*Math.cos(ang), y+r*Math.sin(ang)],2,.26+.26*acak(y+i),.8);
    }
  }
  const F = (x, z, j, s) => { const q = FS(x, z); h.push([q[0], q[1], j, s]); }; for (let x = -58; x <= 58; x += 5.6) if (Math.abs(x) > 9) F(x, 20.6, 3, .95+acak(x)*.2); for (const x of [-13, -10.5, 11.5, 14.5]) F(x, 13, 1, .95); for (let i = 0; i < 26; i++) { const x = (acak(i*4.4)-.5)*110; if (Math.abs(x) > 16) F(x, 4+acak(i*9.1)*10, 2, .45+acak(i)*.4); } for (let i = 0; i < 24; i++) F(-45+acak(i*6.6)*100, -17-acak(i*8.8)*42, [0,2,1][i%3], .75+acak(i*2)*.4);
  const K = (x, z, j, s) => { const q = FP(x, z); h.push([q[0], q[1], j, s]); }; for (const x of [-20, -2.4, 6, 14.5, 23]) K(x, 16.2, 3, .83); baris(SEK, [306,392], [349,282], 5, 3, .92, 1); for (const [x, z, s] of [[27,10,1.1],[31,6,1.16],[-23,4,.96],[26,-13,.93],[-28,-14,1.1],[-17,-28,1.1]]) K(x, z, 0, s); for (let i = 0; i < 22; i++) K(-16+i*1.95+acak(i), 12.6+acak(i*4), 2, .3+acak(i*7)*.25); const [gx, gz] = FS(0, 27); const [kx,kz] = LP(kolam);
  return [...h.filter(([x,z]) => Math.hypot(x-gx,z-gz)>13 && Math.hypot(x-kx,z-kz)>12.2), ...Masjid.pohon, ...Bupati.pohon]; })();
export const TUJU = { bupati: Bupati.tujuan, masjid: Masjid.tujuan, sma: [asalS[0]-1, asalS[1]+4, 216, -.19, .98], lap: [...LP([410,440]), 449, .54, .83], pdam: [asalP[0]+2, asalP[1]+1, 104, -.07, 1.01] };
export const LABEL = [['Kantor Bupati', Bupati.pusat], ['Masjid Agung Praya', Masjid.pusat], ['SMAN 1 Praya', [asalS[0], 17, asalS[1]]], ['Lapangan Muhajirin', [LP(panggung)[0], 8, LP(panggung)[1]]], ['Kantor PDAM', [asalP[0], 11, asalP[1]]]];
export function buat(mBgn, mAir) {
  const gr = new THREE.Group(), atap = new G.Jaring(), dunia = new Rakit(), mP = batu(), tanah = new THREE.Group();
  const bupati = Bupati.buatBupati({Rakit, kanvas, material:mP, pelataran});
  gr.add(bupati.gr); tanah.add(bupati.alas);
  const masjid = Masjid.buatMasjid({Rakit, kanvas, air:mAir, material:mP, pelataran});
  gr.add(masjid.gr); tanah.add(masjid.alas);
  const s = sekolah(atap), k = kantor(atap, dunia); s.gr.add(s.r.mesh(mP)); s.tekstur(); taruh(s.gr, asalS, sudutS); s.gr.userData.barat.add(s.gr.userData.bar.mesh(mP)); k.gr.add(k.r.mesh(mP)); k.tekstur(); taruh(k.gr, asalP, sudutP); lapangan(dunia); detailTaman(dunia); barat(dunia, atap);
  gr.add(s.gr, s.gr.userData.barat, k.gr, k.gr.userData.papan, dunia.mesh(mP), new THREE.Mesh(atap.jadi(), mBgn));
  const [px, pz] = LP(panggung), [kx, kz] = LP(kolam);
  const lantai = kanvas(1024, 1024, (c, w) => { c.fillStyle = '#b1aca0'; c.fillRect(0,0,w,w); c.fillStyle = '#d8cdb7'; for (let i = 0; i < 5; i++) for (let j = 0; j < 6+i*6; j++) { const a = j/(6+i*6)*TAU, r = 70+i*92; c.save(); c.translate(w/2+Math.cos(a)*r, w/2+Math.sin(a)*r); c.rotate(a+.8*(j%2 ? 1 : -1)); c.beginPath(); c.ellipse(0,0,36,13,0,0,TAU); c.fill(); c.fillRect(-6,-28,12,56); c.restore(); } }), pg = new THREE.Mesh(new THREE.CircleGeometry(13.55, 64).rotateX(-Math.PI/2).translate(px, 1.07, pz), new THREE.MeshStandardMaterial({ map: lantai, roughness: .9 }));
  const motif = kanvas(256, 128, (c, w, h) => { c.fillStyle = '#e8e8e4'; c.fillRect(0,0,w,h); c.strokeStyle = '#a8862f'; c.lineWidth = 9; c.beginPath(); for (let i = 0; i <= 6; i++) { const a = i/6*TAU+TAU/12; c.lineTo(w/2+Math.cos(a)*44, h/2+Math.sin(a)*44); } c.stroke(); c.fillStyle = '#a8862f'; c.fillRect(w/2-5, h/2-22, 10, 44); c.fillRect(w/2-20, h/2-5, 40, 10); c.fillStyle = '#b9bab6'; c.fillRect(0,0,w,6); c.fillRect(0,h-6,w,6); }); motif.wrapS = THREE.RepeatWrapping;
  for (const [R, a, b, y] of [[12.85,.15,3.75,4.9],[9.55,.15,3.75,4.9],[18.25,4.2,5.75,4.1],[15.75,4.2,5.75,4.1]]) { const t = motif.clone(); t.repeat.x = Math.round(R*(b-a)/1.7); const g = new THREE.CylinderGeometry(R, R, .9, 64, 1, true, Math.PI/2-b, b-a).translate(px, y+.3, pz); gr.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: .6, side: THREE.DoubleSide }))); }
  const airK = new THREE.Mesh(new THREE.CircleGeometry(10.4, 48).rotateX(-Math.PI/2).translate(kx, .5, kz), mAir), jet = [], tt = (r, n, h) => { for (let i = 0; i < n; i++) { const a = i/n*TAU; jet.push(new THREE.ConeGeometry(.2, h, 6, 1, true).translate(kx+Math.cos(a)*r, .5+h/2, kz+Math.sin(a)*r)); } }; tt(8.85,36,1.35); tt(6.5, 18, 2.25); tt(3.4, 10, 3.4); tt(0, 1, 5.6); const semprot = new THREE.Mesh(mergeGeometries(jet), new THREE.MeshStandardMaterial({ color: '#eef6f8', transparent: true, opacity: .55, roughness: .3, depthWrite: false }));
  const gp = LP([302,700]), tl = (t, w, x, y) => { const m = papan(w, .7, kanvas(512, 80, (c, W1, H) => { c.fillStyle = '#b5b8ba'; c.fillRect(0,0,W1,H); c.fillStyle = '#34383b'; c.font = '900 66px Georgia,serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, W1/2, H/2+3, W1-24); })); m.position.set(x, y, .32); return m; }, gt = new THREE.Group(); gt.add(tl('TAMAN', 4.4, -1.3, 5.22), tl('MUHAJIRIN', 4.5, 1.25, 3.92)); gt.position.set(gp[0], 0, gp[1]); gt.rotation.y = -.38;
  gr.add(pg, airK, semprot, gt); tanah.add(catTanah(LAP, 4, tanahLapangan, .035), catTanah(SEK, 4, tanahSekolah, .035));
  gr.traverse(o => { if (o.isMesh) { o.castShadow = o !== semprot && o !== airK && o !== pg; o.receiveShadow = true; } });
  const mats = new Set(); gr.traverse(o => o.isMesh && o.material !== mBgn && o.material !== mAir && mats.add(o.material)); return { gr, tanah, mats: [...mats].map(m => [m, .3, m.opacity, m.transparent]) };
}
