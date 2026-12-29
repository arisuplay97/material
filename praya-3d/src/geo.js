import * as THREE from 'three';
export const acak = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export class Jaring {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  tri(a, b, c, arah, w, ia, ib, ic) {
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    let x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx;
    const l = Math.hypot(x, y, z); if (l < 1e-6) return;
    if (x*arah[0]+y*arah[1]+z*arah[2] < 0) { [b, c] = [c, b]; [ib, ic] = [ic, ib]; x = -x; y = -y; z = -z; }
    this.p.push(...a, ...b, ...c); this.i.push(...ia, ...ib, ...ic);
    for (let k = 0; k < 3; k++) { this.n.push(x/l, y/l, z/l); this.c.push(w.r, w.g, w.b); }
  }
  quad(a, b, c, d, arah, w, ia, ib, ic, id) { this.tri(a, b, c, arah, w, ia, ib, ic); this.tri(a, c, d, arah, w, ia, ic, id); }
  jadi() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aI', f(this.i, 4));
    return g;
  }
}
const W = h => new THREE.Color(h);
const DINDING = ['#ddd6c6','#e6e2d8','#cfc6b2','#c9d0c8','#d9c5a8','#b9c3c2','#e2d3bd','#c4b49c','#e9e6df'].map(W);
const GENTENG = ['#85503d','#8f5842','#6f4436','#99654d','#664437','#7b4c3c','#574540','#8a5e4b','#7d6a5c'].map(W);
const SENG = ['#8b9191','#71797a','#5d7480','#5c7566'].map(W);
const DAK = ['#a9a69e','#9a9a95','#b9b4a9','#8d908e'].map(W);
const KUBAH = ['#3f7d5c','#b9bdb8','#c7a24a','#4c8a83'].map(W);
const pilih = (a, s) => a[Math.floor(s * a.length) % a.length];

export function rumah(m, b, kotak) {
  const [cx, cz, L, B, sudut] = b.o, s = b.s, co = Math.cos(sudut), si = Math.sin(sudut);
  const T = (u, y, v) => [cx + u*co - v*si, y, cz + u*si + v*co], D = (u, v, y = 0) => [u*co - v*si, y, u*si + v*co];
  const hl = L/2, hb = B/2, h = b.h, w = pilih(DINDING, acak(s*91));
  const dinding = (a, bb, arah, len) => m.quad([a[0], 0, a[2]], [bb[0], 0, bb[2]], [bb[0], h, bb[2]], [a[0], h, a[2]], arah, w, [0,0,0,s], [0,len,0,s], [0,len,h,s], [0,0,h,s]);
  dinding(T(-hl,0,-hb), T(hl,0,-hb), D(0,-1), L); dinding(T(-hl,0,hb), T(hl,0,hb), D(0,1), L);
  dinding(T(-hl,0,-hb), T(-hl,0,hb), D(-1,0), B); dinding(T(hl,0,-hb), T(hl,0,hb), D(1,0), B);
  const seng = acak(s*37) < .13, k = Math.min(.75, .35 + B*.03), ql = hl+k, qb = hb+k, naik = Math.min(4.6, qb * (.5 + acak(s*53)*.16)), rid = Math.max(0, ql - qb), y0 = h - .18, y1 = y0 + naik;
  const r = (seng ? pilih(SENG, acak(s*71)) : pilih(GENTENG, acak(s*17))).clone().multiplyScalar(.85 + acak(s*29)*.3), t = seng ? 1.5 : 1, sl = Math.hypot(naik, qb);
  const A = T(-ql,y0,-qb), Bq = T(ql,y0,-qb), C = T(ql,y0,qb), E = T(-ql,y0,qb), P = T(-rid,y1,0), Q = T(rid,y1,0);
  m.quad(A, Bq, Q, P, D(0,-1,1), r, [t,0,0,s], [t,2*ql,0,s], [t,ql+rid,sl,s], [t,ql-rid,sl,s]);
  m.quad(E, C, Q, P, D(0,1,1), r, [t,0,0,s], [t,2*ql,0,s], [t,ql+rid,sl,s], [t,ql-rid,sl,s]);
  m.tri(A, E, P, D(-1,0,1), r, [t,0,0,s], [t,2*qb,0,s], [t,qb,sl,s]);
  m.tri(Bq, C, Q, D(1,0,1), r, [t,0,0,s], [t,2*qb,0,s], [t,qb,sl,s]);
  if (acak(s*83) < .07) kotak.toren.push([...T(hl*.6, h + 1.7, hb*.95), acak(s*5)]);
}
export function gedung(m, b, kotak) {
  const s = b.s, h = b.h, n = b.p.length / 2, V = []; for (let i = 0; i < n; i++) V.push(new THREE.Vector2(b.p[i*2], b.p[i*2+1]));
  if (THREE.ShapeUtils.area(V) < 0) V.reverse();
  const masjid = b.a === 'k', w = masjid ? W('#e8e8e0') : pilih(DINDING, acak(s*91)), dak = pilih(DAK, acak(s*41)), ht = h + .7, I = [];
  for (let i = 0; i < n; i++) {
    const a = V[(i+n-1)%n], c = V[i], d = V[(i+1)%n], e = c.clone().sub(a).normalize(), f = d.clone().sub(c).normalize();
    const mx = -(e.y+f.y), mz = e.x+f.x, q = Math.max(.6, 1 + e.dot(f)); I.push(new THREE.Vector2(c.x + mx/q*.28, c.y + mz/q*.28));
  }
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a = V[i], c = V[(i+1)%n], ia = I[i], ic = I[(i+1)%n], len = a.distanceTo(c), ar = [c.y-a.y, 0, a.x-c.x], di = ar.map(v => -v);
    m.quad([a.x,0,a.y], [c.x,0,c.y], [c.x,ht,c.y], [a.x,ht,a.y], ar, w, [0,u,0,s], [0,u+len,0,s], [0,u+len,ht,s], [0,u,ht,s]);
    m.quad([a.x,ht,a.y], [c.x,ht,c.y], [ic.x,ht,ic.y], [ia.x,ht,ia.y], [0,1,0], w, [4,0,0,s], [4,0,0,s], [4,0,0,s], [4,0,0,s]);
    m.quad([ia.x,h,ia.y], [ic.x,h,ic.y], [ic.x,ht,ic.y], [ia.x,ht,ia.y], di, w, [4,0,0,s], [4,0,0,s], [4,0,0,s], [4,0,0,s]);
    u += len;
  }
  for (const f of THREE.ShapeUtils.triangulateShape(I, [])) { const g = k => [I[f[k]].x, h, I[f[k]].y], j = k => [2, I[f[k]].x, I[f[k]].y, s]; m.tri(g(0), g(1), g(2), [0,1,0], dak, j(0), j(1), j(2)); }
  const [cx, cz, L, B, sudut] = b.o, co = Math.cos(sudut), si = Math.sin(sudut);
  if (masjid) {
    const r = Math.min(7, B*.27), kw = pilih(KUBAH, acak(s*61)), NS = 20, NR = 7, pt = (i, j) => { const a = i/NS*Math.PI*2, f = j/NR*Math.PI/2; return [cx + Math.cos(a)*Math.cos(f)*r, h + 1.4 + Math.sin(f)*r*1.08, cz + Math.sin(a)*Math.cos(f)*r]; };
    for (let i = 0; i < NS; i++) {
      const a = pt(i,0), c = pt(i+1,0), ar = [a[0]+c[0]-2*cx, 0, a[2]+c[2]-2*cz], o = [4,0,0,s];
      m.quad([a[0],h,a[2]], [c[0],h,c[2]], c, a, ar, w, o, o, o, o);
      for (let j = 0; j < NR; j++) { const p = pt(i,j), q = pt(i+1,j), x = pt(i+1,j+1), y = pt(i,j+1); m.quad(p, q, x, y, [p[0]+q[0]-2*cx, .4 + j*.6, p[2]+q[2]-2*cz], kw, [3,0,0,s], [3,0,0,s], [3,0,0,s], [3,0,0,s]); }
    }
    kotak.menara.push([cx + co*L*.42 - si*B*.42, 0, cz + si*L*.42 + co*B*.42, Math.min(26, 9 + r*2.4), kw]);
    return;
  }
  const jml = Math.min(9, Math.floor(L*B/110));
  for (let i = 0; i < jml; i++) { const a = (acak(s*200+i)-.5)*L*.6, c = (acak(s*300+i)-.5)*B*.6; (acak(s*400+i) < .3 ? kotak.toren : kotak.ac).push([cx + a*co - c*si, h, cz + a*si + c*co, acak(s*500+i)]); }
}
/* pita jalan/sungai: atribut aI = (melintang, memanjang, lebar, kelas) */
export function pita(daftar, y) {
  const p = [], q = [], idx = [];
  for (const { pts, w, k, yy = 0 } of daftar) {
    const n = pts.length/2; if (n < 2) continue; let s = 0, awal = p.length/3; const Y = y + yy;
    for (let i = 0; i < n; i++) {
      const x = pts[i*2], z = pts[i*2+1], a = Math.max(0,i-1), b = Math.min(n-1,i+1);
      let e = [x-pts[a*2], z-pts[a*2+1]], f = [pts[b*2]-x, pts[b*2+1]-z]; if (i === 0) e = f; if (i === n-1) f = e;
      const le = Math.hypot(...e)||1, lf = Math.hypot(...f)||1; e = [e[0]/le, e[1]/le]; f = [f[0]/lf, f[1]/lf];
      if (i) s += Math.hypot(x-pts[a*2], z-pts[a*2+1]);
      const d = Math.max(.5, 1+e[0]*f[0]+e[1]*f[1]), nx = -(e[1]+f[1])/d*w/2, nz = (e[0]+f[0])/d*w/2;
      p.push(x+nx, Y, z+nz, x-nx, Y, z-nz); q.push(1, s, w, k, -1, s, w, k);
      if (i) { const o = awal + i*2; idx.push(o-2, o, o-1, o-1, o, o+1); }
    }
    for (const i of [0, n-1]) { const x = pts[i*2], z = pts[i*2+1], o = p.length/3; p.push(x, Y-.004, z); q.push(0,0,w,-1); for (let j = 0; j <= 14; j++) { const a = j/14*Math.PI*2; p.push(x+Math.cos(a)*w/2, Y-.004, z+Math.sin(a)*w/2); q.push(0,0,w,-1); if (j) idx.push(o, o+j+1, o+j); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p,3)); g.setAttribute('aI', new THREE.Float32BufferAttribute(q,4));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length).map((_, i) => i%3 === 1 ? 1 : 0), 3)); g.setIndex(idx); return g;
}
function gumpal(bagian, detail, batang, bw) {
  const p = [], n = [], c = [], a = new THREE.Color('#1e4129'), b = new THREE.Color('#779c45'), t = new THREE.Color(), v = new THREE.Vector3(), ymin = Math.min(...bagian.map(q => q[1]-q[3])), ymax = Math.max(...bagian.map(q => q[1]+q[3]*.8));
  bagian.forEach(([x,y,z,r,py=.8], bi) => {
    const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); const h = 1 + .17*Math.sin(v.x*5.1+bi*2.3)*Math.sin(v.y*4.7+bi)*Math.sin(v.z*5.3+bi*1.7) + (acak(Math.round(v.x*90)*3.1+Math.round(v.y*90)*7.7+Math.round(v.z*90)*5.3+bi)-.5)*.2;
      p.push(x+v.x*r*h, y+v.y*r*py*h, z+v.z*r*h); const l = Math.hypot(v.x, v.y+.35, v.z)||1; n.push(v.x/l, (v.y+.35)/l, v.z/l);
      const k = THREE.MathUtils.clamp((y+v.y*r*py-ymin)/(ymax-ymin), 0, 1); t.copy(a).lerp(b, k*k); c.push(t.r, t.g, t.b);
    }
    // Pinggiran tajuk pecah menjadi rumpun kecil pada tingkat detail dekat.
    if (detail > 1) {
      for (let i=0; i<72; i++) {
        const a=i*2.39996+bi, h=2*(i+.5)/72-1, d=Math.sqrt(1-h*h);
        const nx=d*Math.cos(a), nz=d*Math.sin(a), m=acak(i*3.78+bi);
        const u=x+nx*r*.98, v=y+h*py*r, w=z+nz*r*.98, k=r*(.12+.18*m);
        const daun=new THREE.Color('#24482b').lerp(new THREE.Color('#83a74b'),(.6+.4*h)*(.22+.73*m));
        const ujung=[u+nx*k*.88,v+k*(h+.28),w+nz*k*.88];
        const pts=[];
        for(let j=0;j<4;j++) {
          const phi=a+j*Math.PI/2;
          pts.push([u+k*Math.cos(phi),v+k*.68*Math.sin(phi*2+a)-k*.45,w+k*Math.sin(phi)]);
        }
        for(let j=0;j<4;j++) for(const pt of [pts[(j+1)%4],pts[j],ujung]) {
          p.push(...pt); n.push(nx,h+.65,nz);
          const l=pt===ujung?1.08:.7;c.push(daun.r*l,daun.g*l,daun.b*l);
        }
      }
    }
  });
  if (batang) silinder(p, n, c, batang, bw, [0,0], new THREE.Color('#57483a'));
  return bungkus(p, n, c);
}
function silinder(p, n, c, t, r, lengkung, w, seg = 1) {
  const N = 6; for (let j = 0; j < seg; j++) for (let i = 0; i < N; i++) {
    const f = (a, k) => { const q = a/N*Math.PI*2, kk = k/seg, rr = r*(1-.35*kk); return [Math.cos(q)*rr+lengkung[0]*kk*kk, t*kk, Math.sin(q)*rr+lengkung[1]*kk*kk, Math.cos(q), 0, Math.sin(q)]; };
    const A = f(i,j), B = f(i+1,j), C = f(i+1,j+1), D = f(i,j+1); for (const x of [A,D,C,A,C,B]) { p.push(x[0],x[1],x[2]); n.push(x[3],x[4],x[5]); c.push(w.r,w.g,w.b); }
  }
}
function palem(lod) {
  const p = [], n = [], c = [], T = 10.5, L = [1.1,.5]; silinder(p, n, c, T, .22, L, new THREE.Color('#7d6e5a'), lod ? 1 : 4);
  const NF = lod ? 9 : 19, S = lod ? 3 : 17, a = new THREE.Color('#37541f'), b = new THREE.Color('#7f9445');
  for (let i = 0; i < NF; i++) {
    const q = i*2.39996, up = i < 5 ? .85 : i < 12 ? .45 : .10, len = 4.1 + acak(i)*.9, cx = Math.cos(q), cz = Math.sin(q);
    const pt = (k, sisi) => { const u = k/S, d = u*len, lb = Math.sin(Math.min(1, u*1.06+.06)*Math.PI)*.78+.05; return [L[0]+cx*d*(1-.12*u) - cz*sisi*lb, T + d*up - u*u*len*(.72+.1*up) - Math.abs(sisi)*lb*.42, L[1]+cz*d*(1-.12*u) + cx*sisi*lb]; };
    for(let k=0;k<S;k++) for(const sign of [-1,1]) {
      const A=pt(k,0),B=pt(k+1,0),D=pt(k,sign),C=pt(k+1,sign);
      const w = a.clone().lerp(b,(k/S)*.52+(i<5?.38:.06));
      if(!lod){
        // Setiap anak daun mengikuti lengkungan tulang pelepah.
        const offset=.21+acak(i*31+k)*.24;
        for(const q of [D,C]){ q[0]+=cx*offset; q[1]-=offset*.7; q[2]+=cz*offset; }
        for(let j=0;j<3;j++) C[j]=D[j]*.64+C[j]*.36;
      }
      const list=sign>0?[A,D,C,A,C,B]:[A,B,C,A,C,D];
      for(const q of list) {
        p.push(...q); n.push(cx*.35-cz*sign*.38,.9,cz*.35+cx*sign*.38);
        c.push(w.r,w.g,w.b);
      }
    }
  }
  return bungkus(p, n, c);
}
function bungkus(p, n, c) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p,3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n,3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c,3)); return g; }
export function jenisPohon(lod) {
  const d = lod ? 1 : 2;
  return [
    gumpal([[0,4.6,0,2.5],[1.7,4,.6,1.8],[-1.5,4.1,1,1.9],[.3,3.9,-1.8,1.8],[.2,6,.3,1.6]].slice(0, lod ? 3 : 5), d, 3.4, .28),
    gumpal([[0,7.6,0,2.2,1],[1.3,6,.9,1.8],[-1.3,6.3,-.4,1.8],[.2,5.4,-1.4,1.7],[.1,9.2,.1,1.4,1]].slice(0, lod ? 3 : 5), d, 5.5, .3),
    gumpal([[0,2,0,1.6],[1.2,1.6,.5,1.15],[-1,1.7,.7,1.2]].slice(0, lod ? 2 : 3), d, 1.1, .16),
    palem(lod),
  ];
}
/* tabung pipa: posisi = as, normal = arah radial; jari-jari diterapkan di shader */
// Posisi asal tetap pada as pipa hasil GIS. Shader memperbesar jari-jari simbol saat zoom jauh.
export function tabung(daftar, N = 12) {
  const p=[], n=[], c=[], r=[], id=[], idx=[];
  const sudut=Array.from({length:N},(_,j)=>[Math.cos(j*2*Math.PI/N),Math.sin(j*2*Math.PI/N)]);
  function sambung(a,b) {
    for(let j=0;j<N;j++){
      const e=(j+1)%N;
      idx.push(a+j,b+j,a+e, a+e,b+j,b+e);
    }
  }
  daftar.forEach((d,k)=>{
    const vertex=(x,z,nx,ny,nz)=>{
      p.push(x,0,z); n.push(nx,ny,nz); c.push(d.w.r,d.w.g,d.w.b); r.push(d.r); id.push(k);
    };
    function ring(x,z,tx,tz,s=0){
      const awal=id.length, f=Math.cos(s), g=Math.sin(s);
      for(const [u,v] of sudut) vertex(x,z,tx*g-tz*u*f,v*f,tz*g+tx*u*f);
      return awal;
    }
    function tutup(x,z,tx,tz,ujung,arah){
      for(let q=1;q<3;q++){
        const next=ring(x,z,tx,tz,arah*Math.PI*q/6);
        if (arah>0) sambung(ujung,next); else sambung(next,ujung);
        ujung=next;
      }
      const kutub=id.length;
      vertex(x,z,tx*arah,0,tz*arah);
      for(let j=0;j<N;j++){
        const a=ujung+j, b=ujung+(j+1)%N;
        if(arah>0)idx.push(a,kutub,b);else idx.push(b,kutub,a);
      }
    }
    const q=d.p;
    let tx=0,tz=0,awal=-1;
    for(let i=2;i<q.length;i+=2){
      const x=q[i-2],z=q[i-1],dx=q[i]-x,dz=q[i+1]-z,l=Math.hypot(dx,dz);
      if (!l) continue;
      const u=dx/l,v=dz/l;
      if(awal>=0 && u*tx+v*tz>.96){
        // Rata-rata dua arah satuan agar ruas pendek tidak gepeng di sebelah ruas panjang.
        const t=Math.hypot(tx+u,tz+v);
        const akhir=ring(x,z,(tx+u)/t,(tz+v)/t);
        sambung(awal,akhir);awal=akhir;
      }else{
        // Pada belokan tajam pakai dua tutup hemisfer. Tidak ada sudut tajam menembus jalan.
        if(awal>=0){
          const akhir=ring(x,z,tx,tz);
          sambung(awal,akhir);tutup(x,z,tx,tz,akhir,1);
        }
        awal=ring(x,z,u,v);
        tutup(x,z,u,v,awal,-1);
      }
      tx=u;tz=v;
    }
    if(awal>=0) {
      const x=q.at(-2),z=q.at(-1),akhir=ring(x,z,tx,tz);
      sambung(awal,akhir);tutup(x,z,tx,tz,akhir,1);
    }
  });
  const g=new THREE.BufferGeometry();
  for(const [atribut,data,ukuran] of [['position',p,3],['normal',n,3],['color',c,3],['aR',r,1],['aId',id,1]])
    g.setAttribute(atribut,new THREE.Float32BufferAttribute(data,ukuran));
  g.setIndex(idx);
  return g;
}
