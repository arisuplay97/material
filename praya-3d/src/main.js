import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from './geo.js';
import * as M from './bahan.js';
import { kelas as KELAS, kelasPipa as kls, valid, tinggiPipa } from './pipa.js';
import { model } from './cabang.js';
import { pusat, muat, bangun, tujuan, menu } from './wilayah.js';
import { namaJalan } from './nama-jalan.js';
import * as L from './landmark.js';

const $ = s => document.querySelector(s), par = new URLSearchParams(location.search);
const ringan = par.has('ringan') || (!par.has('foto') && !par.has('hd') && matchMedia('(pointer: coarse)').matches);
document.body.classList.toggle('bersih', par.has('bersih'));
menu();
const [K, J, peta] = pusat ? await Promise.all([fetch('/data/kota.json').then(r => r.json()), fetch('/data/jaringan.json').then(r => r.json()).catch(() => ({ pipa: [], bak: [] })), new THREE.TextureLoader().loadAsync('/data/tutupan.png')]) : await muat();
const labelJalan = namaJalan(K.jalan);
const gerunung = J.bak?.find(b=>/gerunung/i.test(b.nama) && b.p?.length===2 && b.p.every(Number.isFinite));
const contoh = gerunung?.isDemo !== false;
const pb = gerunung?.p ?? [660.2,-22.1];
const dekatBak = (x,z) => Math.abs(x-pb[0])<14 && Math.abs(z-pb[1])<10;
if (pusat) {
K.bangunan = K.bangunan.filter(b => !dekatBak(...b.o) && !L.dalam.rumah(b.o[0], b.o[1]));
K.jalan = K.jalan.filter(j => { const i = Math.floor(j.p.length/4)*2; return j.k !== 'service' || !L.dalam.pohon(j.p[i], j.p[i+1]); });
{ const q = []; for (let i = 0; i < K.pohon.length; i += 4) if (!dekatBak(K.pohon[i], K.pohon[i+1]) && !L.dalam.pohon(K.pohon[i], K.pohon[i+1])) q.push(...K.pohon.slice(i, i+4)); for (const t of L.pohon) q.push(...t); K.pohon = q; }
}
// Tambahan tanah di barat hanya untuk tepi kompleks Bupati. UV kota tetap di batas OSM asal.
const [barat, Z0, X1, Z1] = K.batas;
const X0 = barat - (pusat ? 390 : 0); peta.flipY = false; peta.generateMipmaps = false; peta.minFilter = THREE.LinearFilter;

const ren = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: false, powerPreference: 'high-performance' });
ren.setPixelRatio(Math.min(devicePixelRatio, ringan ? 1.25 : 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.02;
const kota = new THREE.Scene(), net = new THREE.Scene(), KABUT = new THREE.Color('#b4c1bd');
kota.background = KABUT; kota.fog = new THREE.Fog(KABUT, 2000, 9000);
const kam = new THREE.PerspectiveCamera(22, 1, 10, 14000), ctl = new MapControls(kam, ren.domElement);
Object.assign(ctl, { enableDamping: true, dampingFactor: .09, minDistance: 55, maxDistance: 7600, minPolarAngle: .35, maxPolarAngle: 1.02, zoomToCursor: true, zoomSpeed: .8 });

// cahaya pagi
const langit = new THREE.Scene(); langit.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 v;void main(){vec3 d=normalize(v);vec3 c=mix(vec3(.86,.84,.76),vec3(.3,.47,.68),smoothstep(0.,.7,d.y));c=mix(vec3(.16,.17,.12),c,smoothstep(-.08,.04,d.y));c+=vec3(1.,.7,.4)*2.*pow(max(0.,dot(d,normalize(vec3(.72,.5,-.42)))),60.);gl_FragColor=vec4(c,1.);}' })));
kota.environment = new THREE.PMREMGenerator(ren).fromScene(langit, .02).texture; kota.environmentIntensity = .52; net.environment = kota.environment; net.environmentIntensity = .7;
const ARAH = new THREE.Vector3(.87, .87, -.36).normalize(), surya = new THREE.DirectionalLight('#ffe9cf', 3.86);
surya.castShadow = true; const resolusi = ringan ? 2048 : 4096; surya.shadow.mapSize.set(resolusi, resolusi); surya.shadow.bias = -.0004; surya.shadow.radius = 2.2; kota.add(surya, surya.target);
kota.add(new THREE.HemisphereLight('#aac5ed', '#736350', 1.06));
const sn = new THREE.DirectionalLight('#fff0d8', 2.6); sn.position.copy(ARAH); net.add(sn, new THREE.HemisphereLight('#dfe9f0', '#6a6a5a', 1.5));

// tanah
const lantai = new THREE.PlaneGeometry(X1-X0, Z1-Z0).rotateX(-Math.PI/2), mt = new THREE.Mesh(lantai, M.tanah(peta, new THREE.Vector4(barat, Z0, X1, Z1))); mt.position.x = (X0+X1)/2; mt.receiveShadow = true; kota.add(mt);
const alas = new THREE.Mesh(new THREE.BoxGeometry(X1-X0, 60, Z1-Z0), new THREE.MeshStandardMaterial({ color: '#6b5138', roughness: 1 })); alas.position.set((X0+X1)/2,-30.4,0); kota.add(alas);
// air dan jalan
const mAir = M.air(), datar = (pp, y) => { const g = new THREE.ShapeGeometry(pp.map(p => { const v = []; for (let i = 0; i < p.length; i += 2) v.push(new THREE.Vector2(p[i], -p[i+1])); return new THREE.Shape(v); })); return g.rotateX(-Math.PI/2).translate(0, y, 0); };
const tambah = (g, m) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; kota.add(o); return o; };
if (K.pasir?.length) tambah(datar(K.pasir, .15), new THREE.MeshStandardMaterial({color:'#ead6ab'}));
if (K.landas?.length) tambah(G.pita(K.landas.map(s=>({pts:s.p,w:s.w})),.16),new THREE.MeshStandardMaterial({color:'#777977'}));
if (K.air.length) tambah(datar(K.air, .12), mAir);
tambah(G.pita(K.sungai.map(s => ({ pts: s.p, w: s.w + 3 })), .05), new THREE.MeshStandardMaterial({ color: '#4c4a2c', roughness: 1 })); tambah(G.pita(K.sungai.map(s => ({ pts: s.p, w: s.w })), .1), mAir);
const KLS = { trunk: 3, primary: 3, secondary: 3, tertiary: 2 }, UR = ['path','track','service','living_street','residential','unclassified','tertiary','primary_link','trunk_link','secondary','primary','trunk'];
tambah(G.pita(K.jalan.filter(j => KLS[j.k]).map(j => ({ pts: j.p, w: j.w + 3.4 })), .14), M.trotoar());
tambah(G.pita(K.jalan.map(j => ({ pts: j.p, w: j.w, k: KLS[j.k] || 1, yy: UR.indexOf(j.k) * .012 })), .18), M.aspal());

// bangunan per petak
const mBgn = M.bangunan(), bgn = new THREE.Group(), isi = { toren: [], ac: [], menara: [] }, PT = 155, petak = new Map(), kunci = (x, z) => Math.floor((x-X0)/PT) + '_' + Math.floor((z-Z0)/PT);
for (const b of K.bangunan) { const k = kunci(b.o[0], b.o[1]); if (!petak.has(k)) petak.set(k, new G.Jaring()); (b.a === 'l' ? G.rumah : G.gedung)(petak.get(k), b, isi); }
for (const m of petak.values()) { const o = new THREE.Mesh(m.jadi(), mBgn); o.castShadow = o.receiveShadow = true; bgn.add(o); }
const dm = new THREE.Object3D(), warnai = (g, h) => { const c = new THREE.Color(h), a = new Float32Array(g.attributes.position.count*3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const inst = (g, m, d, f, induk) => { const o = new THREE.InstancedMesh(g, m, d.length); d.forEach((x, i) => { dm.position.set(x[0], x[1], x[2]); dm.rotation.set(0,0,0); dm.scale.set(1,1,1); f(x, i, o); dm.updateMatrix(); o.setMatrixAt(i, dm.matrix); }); o.castShadow = o.receiveShadow = true; induk.add(o); return o; };
const mPolos = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), torenG = mergeGeometries([warnai(new THREE.CylinderGeometry(.62,.62,1.25,12).translate(0,1.5,0), '#fff'), warnai(new THREE.CylinderGeometry(.2,.62,.3,12).translate(0,2.27,0), '#fff'), warnai(new THREE.BoxGeometry(1,.9,1).translate(0,.45,0), '#777')]);
const wt = ['#d9722e','#2f6f9e','#d9722e','#c9cdca'].map(c => new THREE.Color(c));
inst(torenG, mPolos, isi.toren, (x, i, o) => o.setColorAt(i, wt[Math.floor(x[3]*4)%4]), bgn);
inst(warnai(new THREE.BoxGeometry(1.6,1.1,1.1).translate(0,.55,0), '#a9adab'), mPolos, isi.ac, x => { dm.rotation.y = x[3]*6; dm.scale.setScalar(.8+x[3]); }, bgn);
inst(mergeGeometries([warnai(new THREE.CylinderGeometry(.9,1.15,.86,10).translate(0,.43,0), '#e6e6de'), warnai(new THREE.CylinderGeometry(1.5,1.5,.03,10).translate(0,.8,0), '#d5d5cc')]), mPolos, isi.menara, x => dm.scale.set(1, x[3], 1), bgn);
inst(warnai(new THREE.ConeGeometry(1.15, 3, 10).translate(0,1.5,0), '#fff'), mPolos, isi.menara, (x, i, o) => { dm.position.y = x[3]*.86; o.setColorAt(i, x[4]); }, bgn);
kota.add(bgn); const lm = pusat ? L.buat(mBgn, mAir) : bangun(K); kota.add(lm.gr, lm.tanah);

// pohon: dua tingkat detail per petak
const mPhn = M.pohon(), LOD = [G.jenisPohon(0), G.jenisPohon(1)], hutan = new THREE.Group(), kel = new Map(), petakPohon = [];
for (let i = 0; i < K.pohon.length; i += 4) { const k = kunci(K.pohon[i], K.pohon[i+1]) + '_' + K.pohon[i+2]; if (!kel.has(k)) kel.set(k, []); kel.get(k).push([K.pohon[i], 0, K.pohon[i+1], K.pohon[i+3]]); }
const wp = new THREE.Color();
for (const [k, d] of kel) {
  const j = +k.split('_')[2], a = inst(LOD[0][j], mPhn, d, (x, i, o) => { const r = G.acak(x[0]+x[2]*3); dm.rotation.y = r*6.28; dm.scale.set(x[3], x[3]*(.85+r*.35), x[3]); wp.setRGB(.8+r*.5, .82+G.acak(r*99)*.29, .83+r*.48); if (j !== 3 && r > .98) wp.setRGB(2.4, 1.22, .78); o.setColorAt(i, wp); }, hutan);
  a.computeBoundingSphere(); const b = new THREE.InstancedMesh(LOD[1][j], mPhn, d.length); b.instanceMatrix = a.instanceMatrix; b.instanceColor = a.instanceColor; b.boundingSphere = a.boundingSphere.clone(); b.castShadow = b.receiveShadow = true; hutan.add(b); petakPohon.push([a, b, a.boundingSphere.center]);
}
kota.add(hutan);

// kendaraan (hiasan, bukan data lalu lintas)
const mobilG = mergeGeometries([warnai(new THREE.BoxGeometry(4.3,.75,1.8).translate(0,.72,0), '#fff'), warnai(new THREE.BoxGeometry(2.5,.6,1.6).translate(-.2,1.36,0), '#1c2427'), warnai(new THREE.BoxGeometry(2.1,.08,1.5).translate(-.2,1.7,0), '#fff'), warnai(new THREE.BoxGeometry(3.4,.5,1.84).translate(0,.28,0), '#151515')]);
const motorG = mergeGeometries([warnai(new THREE.BoxGeometry(1.8,.6,.4).translate(0,.55,0), '#8d2b22'), warnai(new THREE.BoxGeometry(.5,.8,.5).translate(-.1,1.2,0), '#3b4a5a'), warnai(new THREE.SphereGeometry(.2,6,5).translate(-.05,1.75,0), '#ddd')]);
const ruas = K.jalan.filter(j => KLS[j.k] && j.p.length > 2).map(j => { const L = [0]; for (let i = 2; i < j.p.length; i += 2) L.push(L.at(-1) + Math.hypot(j.p[i]-j.p[i-2], j.p[i+1]-j.p[i-1])); return { p: j.p, L, w: j.w }; });
const laju = []; ruas.forEach((r, i) => { for (let s = 0; s < r.L.at(-1); s += 34) { const a = G.acak(i*7.3+s); if (a < .62) laju.push({ r, s: s + a*20, d: a*50 % 1 < .5 ? 1 : -1, v: 6 + G.acak(s+i)*5, m: G.acak(a*77) < .5 }); } });
const mKdr = M.kendaraan(), buatArmada = (g, d) => { const o = new THREE.InstancedMesh(g, mKdr, d.length); o.castShadow = true; o.frustumCulled = false; kota.add(o); return [o, d]; };
const armada = [buatArmada(mobilG, laju.filter(x => !x.m)), buatArmada(motorG, laju.filter(x => x.m))], cat = ['#e9e9e6','#26282a','#a7abad','#7d1f1b','#e9e9e6','#2a4560','#c9ccca'].map(c => new THREE.Color(c));
armada[0][1].forEach((_, i) => armada[0][0].setColorAt(i, cat[Math.floor(G.acak(i)*7)]));
function jalankan(dt) { for (const [o, d] of armada) { d.forEach((k, i) => { const { p, L, w } = k.r, T = L.at(-1); k.s = (k.s + k.d*k.v*dt + T) % T; let j = 1; while (j < L.length-1 && L[j] < k.s) j++; const f = (k.s-L[j-1])/((L[j]-L[j-1])||1), x = p[j*2-2], z = p[j*2-1], ex = p[j*2]-x, ez = p[j*2+1]-z, l = Math.hypot(ex,ez)||1, ox = -ez/l*k.d*w*(k.m ? -.36 : -.23)*-1, oz = ex/l*k.d*w*(k.m ? -.36 : -.23)*-1; dm.position.set(x+ex*f-ox, .34, z+ez*f-oz); dm.rotation.set(0, -Math.atan2(ez*k.d, ex*k.d), 0); dm.scale.set(1,1,1); dm.updateMatrix(); o.setMatrixAt(i, dm.matrix); }); o.instanceMatrix.needsUpdate = true; } }

// jaringan pipa
J.pipa = Array.isArray(J.pipa) ? J.pipa.filter(valid) : [];

J.pipa.sort((a, b) => kls(a.d)[3] - kls(b.d)[3]); J.pipa.forEach(p => { const k = kls(p.d); p.w = new THREE.Color(k[2]); p.r = k[3]; });
const skala = { value: 1 }, gp = G.tabung(J.pipa), garis = new THREE.Mesh(gp, M.pipa(skala, true)), tub = new THREE.Mesh(gp, M.pipa(skala, false)); garis.frustumCulled = tub.frustumCulled = false; garis.renderOrder = 1; net.add(garis, tub);
const bak = pusat ? model('gerunung') : new THREE.Group();
bak.position.set(pb[0],0,pb[1]);
if (pusat) (contoh ? net : kota).add(bak);
$('#label').textContent = 'Bak Gerunung' + (contoh ? ' · Lokasi contoh' : '');

// pasca-proses
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: ringan ? 0 : 4 }), kom = new EffectComposer(ren, rt), rp = new RenderPass(kota, kam); kom.addPass(rp);
const ao = new GTAOPass(kota, kam, 4, 4); ao.updateGtaoMaterial({ radius: 5, distanceExponent: 1.4, thickness: 4, scale: 1.15, samples: 12, distanceFallOff: 1 }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
const ar = ao.render.bind(ao); ao.render = (...a) => { const v = [bgn.visible, hutan.visible, lm.gr.visible]; if (jaringan) bgn.visible = hutan.visible = lm.gr.visible = false; ar(...a); [bgn.visible, hutan.visible, lm.gr.visible] = v; }; if (par.get('ao') !== '0' && !ringan) kom.addPass(ao);
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', sama = { uR: { value: new THREE.Vector2() }, uK: { value: 1 }, uJ: { value: 0 } };
const kabur = (x, y, akhir) => { const p = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uR: { value: null }, uK: { value: 1 }, uJ: { value: 0 } }, vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform vec2 uR;uniform float uK,uJ;
void main(){float d=abs(vUv.y-.5)*2.;float c=smoothstep(.48,1.18,d);c*=c*uK*uR.y*.011;vec4 s=vec4(0.);float w=0.;
if(c<.05){s=texture2D(tDiffuse,vUv);w=1.;}else{
for(int i=-9;i<=9;i++){float f=float(i)/9.;float g=exp(-f*f*2.2);vec2 u=vUv+vec2(${x},${y})*f*c/uR;vec3 q=min(texture2D(tDiffuse,u).rgb,vec3(6.));s+=vec4(q,1.)*g;w+=g;} }
vec3 k=s.rgb/w;${akhir ? `float l=dot(k,vec3(.2126,.7152,.0722));k=mix(vec3(l),k,mix(.97,.5,uJ));k=mix(k,k*vec3(.80,.88,.90)*.74,uJ);vec2 v=(vUv-.5)*vec2(1.,.9);k*=1.-dot(v,v)*.39;` : ''}gl_FragColor=vec4(k,1.);}` }); p.uniforms.uR = sama.uR; p.uniforms.uK = sama.uK; p.uniforms.uJ = sama.uJ; kom.addPass(p); };
if (!ringan) {
  kabur('.866', '.5', false); kabur('-.866', '.5', false);
}
kabur('0.', '1.', true);
let fokus = !ringan && par.get('fokus') !== '0';
$('#fokus').hidden = ringan;
$('#fokus').setAttribute('aria-pressed', String(fokus));
$('#fokus').onclick = () => {
  fokus = !fokus;
  $('#fokus').setAttribute('aria-pressed', String(fokus));
};
const rn = new RenderPass(net, kam); rn.clear = false; rn.clearDepth = true; kom.addPass(rn); kom.addPass(new OutputPass());

// mode dan navigasi
let jaringan = true, terbang = null;
function mode(m) { jaringan = pusat && m === 'jaringan'; document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m)); net.visible = jaringan; $('#legenda').hidden = !jaringan; $('#label').hidden = !jaringan; sama.uJ.value = +jaringan;
  for (const [mt, op] of [[mBgn,.2],[mPolos,.2],[mPhn,.3]]) { mt.transparent = jaringan; mt.opacity = jaringan ? op : 1; mt.needsUpdate = true; }
  for (const [mt, op, o0, t0] of lm.mats) { mt.transparent = jaringan || t0; mt.opacity = jaringan ? op : o0; mt.needsUpdate = true; } lm.gr.traverse(o => { if (o.isMesh && o.material !== mAir) o.castShadow = !jaringan && !o.material.userData.x; });
  bgn.children.forEach(o => o.castShadow = !jaringan); hutan.children.forEach(o => o.castShadow = !jaringan); if (!jaringan) tutup(); }
const TUJU = { ...L.TUJU, ...tujuan, kota: [-250, -250, 900, .62, .8], bak: [pb[0], pb[1], 102, .53, .84], kantor: [-360.6, -536.4, 480, .75, .8], semua: [0, 0, 7000, .6, .72], dekat: [-330, -480, 330, .7, .85] };
// Saat perangkat tegak, beri ruang di sisi kanan dan kiri untuk seluruh tapak.
function bingkai([x,z,r,a,f]) {
  return [x,z,Math.min(7600,r*Math.max(1,1.06/kam.aspect)),a,f];
}
const letak = ([x, z, r, a, f]) => ({ t: new THREE.Vector3(x, 0, z), s: new THREE.Spherical(r, f, a) });
function pasang(o) { ctl.target.copy(o.t); kam.position.setFromSpherical(o.s).add(o.t); kam.lookAt(o.t); }
function pergi(v) { const b = letak(v), a = { t: ctl.target.clone(), s: new THREE.Spherical().setFromVector3(kam.position.clone().sub(ctl.target)) }; b.s.theta = a.s.theta + Math.atan2(Math.sin(b.s.theta-a.s.theta), Math.cos(b.s.theta-a.s.theta)); terbang = { a, b, k: 0 }; }
ren.domElement.addEventListener('pointerdown', () => terbang = null); ren.domElement.addEventListener('wheel', () => terbang = null, { passive: true });
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => mode(b.dataset.mode)); document.querySelectorAll('[data-ke]').forEach(b => b.onclick = () => {
  if (b.dataset.ke === 'bak') mode('jaringan');
  else if (['masjid','lap','sma','pdam','bupati'].includes(b.dataset.ke)) mode('kota');
  $('#lokasi').value = Object.hasOwn(L.TUJU,b.dataset.ke) ? b.dataset.ke : '';
  pergi(bingkai(TUJU[b.dataset.ke]));
});
$('#utara').onclick = () => { const s = new THREE.Spherical().setFromVector3(kam.position.clone().sub(ctl.target)); pergi([ctl.target.x, ctl.target.z, s.radius, 0, s.phi]); };

// legenda dan panel detail
const pj = new Map(); for (const p of J.pipa) { let l = 0; for (let i = 2; i < p.p.length; i += 2) l += Math.hypot(p.p[i]-p.p[i-2], p.p[i+1]-p.p[i-1]); const k = kls(p.d)[1]; pj.set(k, (pj.get(k)||0)+l); }
const ang = (n, d = 1) => n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
$('#legenda').innerHTML = `<h2>Diameter pipa</h2>${J.pipa.length ? '' : '<p>Data jaringan belum dimuat.</p>'}<table>${[...KELAS].reverse().filter(k => pj.has(k[1])).map(k => `<tr><td><i style="background:${k[2]}"></i>${k[1]}</td><td>${ang(pj.get(k[1])/1000)} km</td></tr>`).join('')}</table>`;
const isiBaris = v => v == null || v === '' || v === '-' ? 'Belum diisi' : v, aman = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
function tutup() { $('#detail').hidden = true; M.pilihan.value = -1; }
function buka(i) { const p = J.pipa[i]; M.pilihan.value = i; const bahan = /^(PVC|HDPE|GI|ACP|STEEL|DCI)/i.test(p.kategori) ? p.kategori : null, d = [['ID', p.id], ['Diameter', kls(p.d)[0] == null ? null : ang(p.d, p.d % 1 ? 1 : 0) + ' mm'], ['Material', bahan], ['Panjang', Number.isFinite(p.panjang) ? ang(p.panjang, 1) + ' m' : null], ['Status', p.status], ['Tahun pasang', p.tahun], ['Zona', p.zona], ['Sumber air', p.sumber], ['Foto', null]];
  $('#detail').innerHTML = `<button aria-label="Tutup">×</button><h2>${aman(isiBaris(p.nama))} · ${aman(isiBaris(p.kode))}</h2><dl>${d.map(([a, b]) => `<dt>${a}</dt><dd>${aman(isiBaris(b))}</dd>`).join('')}</dl>`; $('#detail').hidden = false; $('#detail button').onclick = tutup; }
let tekan; ren.domElement.addEventListener('pointerdown', e => tekan = [e.clientX, e.clientY]);
ren.domElement.addEventListener('click', e => { if (!jaringan || !tekan || Math.hypot(e.clientX-tekan[0], e.clientY-tekan[1]) > 5) return; const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1, 1-e.clientY/innerHeight*2), kam); const h = rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0), -tinggiPipa), new THREE.Vector3()); if (!h) return; let mb = 1e9, mi = -1;
  J.pipa.forEach((p, k) => { for (let i = 2; i < p.p.length; i += 2) { const x = p.p[i-2], z = p.p[i-1], ex = p.p[i]-x, ez = p.p[i+1]-z, t = Math.max(0, Math.min(1, ((h.x-x)*ex+(h.z-z)*ez)/(ex*ex+ez*ez||1))), d = Math.hypot(h.x-x-ex*t, h.z-z-ez*t); if (d < mb) { mb = d; mi = k; } } }); mb < skala.value*12 ? buka(mi) : tutup(); });

function ukur() { const w = innerWidth, h = innerHeight; kam.aspect = w/h; kam.updateProjectionMatrix(); ren.setSize(w, h, false); kom.setPixelRatio(ren.getPixelRatio()); kom.setSize(w, h); sama.uR.value.set(w, h).multiplyScalar(ren.getPixelRatio()); } addEventListener('resize', ukur);
const v3 = new THREE.Vector3(), jam = new THREE.Clock();
function gambar(dt) {
  M.waktu.value += dt; jalankan(dt);
  if (terbang) { terbang.k = Math.min(1, terbang.k + dt/1.8); const k = terbang.k, e = k*k*k*(k*(k*6-15)+10), { a, b } = terbang; pasang({ t: a.t.clone().lerp(b.t, e), s: new THREE.Spherical(Math.exp(THREE.MathUtils.lerp(Math.log(a.s.radius), Math.log(b.s.radius), e)), THREE.MathUtils.lerp(a.s.phi, b.s.phi, e), THREE.MathUtils.lerp(a.s.theta, b.s.theta, e)) }); if (k === 1) terbang = null; }
  ctl.update(); const T = ctl.target; T.x = THREE.MathUtils.clamp(T.x, X0, X1); T.z = THREE.MathUtils.clamp(T.z, Z0, Z1); const r = kam.position.distanceTo(T);
  kam.near = Math.max(5, r*.12); kam.far = r*4 + 2500; kam.updateProjectionMatrix(); kota.fog.near = r*1.1; kota.fog.far = r*3.4 + 1500;
  const s = Math.min(3300, r*.50), sc = surya.shadow.camera, tx = s*2/resolusi*4; surya.target.position.set(Math.round(T.x/tx)*tx, 0, Math.round(T.z/tx)*tx); surya.position.copy(surya.target.position).addScaledVector(ARAH, s*2.2+200); if (Math.abs(sc.right-s) > s*.02) { sc.left = sc.bottom = -s; sc.right = sc.top = s; sc.near = 10; sc.far = s*4.4+500; sc.updateProjectionMatrix(); surya.shadow.normalBias = s*.0009; }
  for (const [a, b, c] of petakPohon) { const dekat = !ringan && r < 760 && c.distanceToSquared(T) < 300*300; a.visible = dekat; b.visible = !dekat; }
  skala.value = 2*r*Math.tan(kam.fov*Math.PI/360)/innerHeight; sama.uK.value = fokus ? THREE.MathUtils.clamp(1.25 - r/9000, .45, 1.1) : 0;
  kom.render(dt);
  labelJalan(kam);
  v3.set(bak.position.x, 3.5, bak.position.z).project(kam); $('#label').style.transform = `translate(${(v3.x*.5+.5)*innerWidth}px,${(.5-v3.y*.5)*innerHeight}px) translate(-50%,-100%)`; $('#utara svg').style.transform = `rotate(${ctl.getAzimuthalAngle()}rad)`;
}
const awal = par.get('ke') || (J.pipa.length ? 'kota' : 'masjid');
const v = par.get('v')?.split(',').map(Number);
ukur();
mode(par.get('mode') || (awal === 'bak' || J.pipa.length && !par.has('ke') ? 'jaringan' : 'kota'));
pasang(letak(v?.length === 5 && v.every(Number.isFinite) ? v : bingkai(Object.hasOwn(TUJU,awal) ? TUJU[awal] : TUJU.kota)));
window.__p = { pergi, buka, J, ren }; if (par.has('foto')) { gambar(.016); window.__siap = 1; } else ren.setAnimationLoop(() => gambar(Math.min(.05, jam.getDelta())));
