// Masjid Agung Praya. Meter lokal: +z dari kubah menuju tiga pintu dan kolam.
// Orientasi dan proporsi dari tampak udara, ketinggian dan detail hasil estimasi.
import * as THREE from 'three';
import { acak } from './geo.js';

const yaw = 1.151, X = -815.2, Z = -546.6;
const c = Math.cos(yaw), s = Math.sin(yaw), tau = Math.PI * 2;
const dunia = (x, z) => [X + x*c + z*s, Z - x*s + z*c];
export const tujuan = [...dunia(0, 16), 304, yaw - .69, .92];
export const pusat = [X, 37, Z];
export function dalam(x, z) {
  const a = (x-X)*c - (z-Z)*s, b = (x-X)*s + (z-Z)*c;
  return a > -58 && a < 64 && b > -52 && b < 127;
}
export const pohon = [];
function tanam(x, z, jenis, skala) {
  if (Math.abs(z-58) < 2.45 && Math.abs(x) >= 12 && Math.abs(x) <= 56) return;
  pohon.push([...dunia(x,z), jenis, skala]);
}
for (const arah of [-1, 1]) {
  for (let i=0; i<26; i++) {
    const t = acak(i*2.32+arah);
    tanam(arah*(61+acak(i+arah)*4), -51+i*6.3, i%4===0 ? 1 : 0, 1.3+t*.92);
    if (i<19) tanam(arah*(4+i*2.8), -52+t*5, i%2, 1.2+acak(i+.2));
  }
  for (const z of [54, 69, 81, 95, 108]) tanam(arah*14.6, z, 3, .80+acak(z)*.22);
  for (const z of [-32, -12, 10, 29, 46, 66]) tanam(arah*51, z, 3, .93+acak(z+3)*.4);
  for (const x of [21,36,52]) tanam(x*arah, 82, 0, 1.25+acak(x)*.5);
  for(let j=0;j<16;j++) tanam(arah*(35+acak(j)*.52),31+j*3,2,.25+acak(j)*.12);
  for (let i=0;i<35;i++) {
    tanam(arah*(15.6+acak(i*3)*1.4), 44+i*1.79, 2, .32+acak(i)*.34);
    tanam(arah*(17+acak(i*4)), 29+i*.36, 2, .48+acak(i+4)*.42);
  }
}

function motifKubah(ctx, w, h) {
  // Barisan belah ketupat mengikuti meridian, mengecil menuju mahkota.
  ctx.fillStyle = '#102855'; ctx.fillRect(0,0,w,h);
  ctx.scale(w/26,h/15);
  function bentuk(x,y,r,warna,n=4) {
    ctx.fillStyle=warna; ctx.beginPath();
    for (let i=0; i<n; i++) {
      const a = i*tau/n, k=n===4 || i%2===0 ? r : r*.73;
      ctx.lineTo(x+Math.cos(a)*k, y+Math.sin(a)*2*k);
    }
    ctx.closePath(); ctx.fill();
  }
  for (let j=0;j<=15;j++) for(let i=-1;i<=26;i++) {
    const x=i+(j%2)*.5;
    bentuk(x,j,.388,'#42b1c6');
    bentuk(x,j,.33,'#daf9f5');
    bentuk(x,j,.29,'#66bccc',16);
    bentuk(x,j,.222,'#f2f6ec',16);
    bentuk(x,j,.153,'#99bc4a',16);
    bentuk(x,j,.067,'#bed561');
  }
  ctx.fillStyle='rgba(20,53,84,.18)';
  for(let i=0;i<26*12;i++) ctx.fillRect(i/12,0,.008,15);
  for(let i=0;i<15*6;i++) ctx.fillRect(0,i/6,26,.013);
}
function halaman(ctx) {
  // Sumbu halaman, jalur silang dan dua bidang persegi panjang di sisi timur.
  ctx.scale(12,12); ctx.translate(59,54);
  const rect=(x,z,w,h,col)=>{ctx.fillStyle=col; ctx.fillRect(x,z,w,h);};
  rect(-59,-54,122,181,'#688047');
  for(let i=0; i<3500; i++){
    ctx.fillStyle=i%3?'rgba(201,181,112,.065)':'rgba(53,85,40,.08)';
    ctx.beginPath(); ctx.ellipse(acak(i*3)*122-59,acak(i*5.3)*181-54, .8+acak(i)*3,.4+acak(i*2)*1.9,acak(i)*3,0,tau);ctx.fill();
  }
  rect(-48,-43,96,65,'#bcb7aa');
  rect(-55,85,115,42,'#98958a');
  rect(-58,86,42,39,'#818687'); rect(16,86,44,39,'#818687');
  rect(-12,36,24,80,'#767777');
  rect(-6.5,72,13,13,'#5d7442');
  rect(-4.6,90,9.2,19.2,'#576a59');
  for(const a of [-1,1]) {
    rect(a*55-1.15,-44,2.3,129,'#d0c9ba');
    rect(a<0?-55:12,56.8,43,2.4,'#d0c9ba');
    for (let i=0;i<105;i++) {
      const z=-42+1.2*i;
      ctx.save();ctx.translate(a*55,z);ctx.rotate(.785);rect(-.4,-.4,.8,.8,'#645753');ctx.restore();
    }
    for(let i=0;i<30;i++){
      const x=14+i*1.35;
      ctx.save();ctx.translate(x*a,58);ctx.rotate(.785);rect(-.41,-.41,.82,.82,'#645753');ctx.restore();
    }
    for(let i=0;i<14;i++) rect(a*(19+i*2.85),87,.1,5.5,'#e0d9bc');
  }
  function mawar(x,z,r) {
    ctx.save(); ctx.translate(x,z);ctx.scale(r,r);
    ctx.fillStyle='#eee4cd';ctx.beginPath();ctx.arc(0,0,1,0,tau);ctx.fill();
    for(let i=0;i<8;i++){
      ctx.rotate(tau/8);
      ctx.fillStyle='#8a7766';ctx.beginPath();ctx.moveTo(0,-.94);ctx.lineTo(.32,-.56);ctx.lineTo(0,-.25);ctx.lineTo(-.32,-.56);ctx.fill();
      ctx.fillStyle='#514942';ctx.beginPath();ctx.moveTo(0,-.25);ctx.lineTo(.13,-.55);ctx.lineTo(0,-.47);ctx.fill();
    }
    ctx.restore();
  }
  mawar(0,58,5.35);
  for(const a of [-8.4,8.4]) for(const z of [68,77.5]) mawar(a,z,1.75);
}

export function buatMasjid({Rakit,kanvas,air,material,pelataran}) {
  const gr = new THREE.Group(), batu = new Rakit();
  gr.rotation.y=yaw; gr.position.set(X,0,Z);
  const dinding='#e1ddd4', putih='#f9f9f3', sabuk='#aeafb0', kaca='#294354';
  const lantai=kanvas(1464,2172,halaman);
  const lahan = new THREE.Mesh(new THREE.PlaneGeometry(122,181).rotateX(-Math.PI/2),pelataran(lantai));
  lahan.position.set(2,.052,36.5); lahan.receiveShadow=true;
  const alas = new THREE.Group(); alas.rotation.y=yaw;alas.position.set(X,0,Z);alas.add(lahan);
  // Dak utama bersudut delapan, sayap samping dan serambi timur.
  function massa(x,z,w,d,h) {
    const l=x-w/2, r=x+w/2, a=z-d/2, b=z+d/2;
    batu.k(l,r,0,h,a,b,dinding).k(l-.18,r+.18,0,.65,a-.18,b+.18,'#77736e')
      .k(l-.42,r+.42,h-1.15,h-.92,a-.42,b+.42,sabuk)
      .k(l-.88,r+.88,h-.7,h-.36,a-.88,b+.88,putih)
      .k(l-.94,r+.94,h-.36,h-.24,a-.94,b+.94,sabuk)
      .k(l-1,r+1,h-.24,h,a-1,b+1,putih)
      .k(l-.62,r+.62,h,h+.045,a-.62,b+.62,'#7b7c7c');
  }
  massa(0,0,58,59,13.2);
  massa(0,31,43,6,13.17);
  massa(0,-31,28,5,13.17);
  for(const sign of [-1,1]){
    massa(sign*30,0,6.1,29,13.17);
    batu.k(sign*34-4.8,sign*34+4.8,5.28,5.65,-10,10,putih);
    for(const a of [-9,-3,3,9]) batu.s(sign*37.4,a,0,5.4,.32,putih);
    for(const z of [-28.5,28.5]) {
      const x=sign*28.5;
      batu.s(x,z,0,13.1,4.45,dinding,4.45,8).s(x,z,0,.62,4.6,sabuk,4.6,8)
        .s(x,z,5.1,5.46,4.69,putih,4.69,8).s(x,z,12,13.15,4.53,sabuk,5.12,8)
        .s(x,z,13.15,13.4,5.16,putih,5.16,8).s(x,z,13.4,13.46,4.66,'#969696',4.66,8);
    }
  }
  const lengkung=(x,y,w,h)=>{
    const r=w/2, t=y+h-r, a=new THREE.Shape();
    a.moveTo(x-r,y); a.lineTo(x+r,y);a.lineTo(x+r,t);
    a.absarc(x,t,r,0,Math.PI,false);a.closePath();return a;
  };
  function jendela(x,z,y,w,h,putar=0) {
    const q=new Rakit();
    q.e(lengkung(0,y,w+.36,h+.22),0,.16,putih)
     .e(lengkung(0,y+.09,w,h-.05),.16,.05,kaca)
     .k(-.056,.056,y,y+h,.2,.24,putih)
     .k(-w/2,w/2,y+h*.55,y+h*.55+.1,.2,.24,putih);
    for(const g of q.g) batu.g.push(g.rotateY(putar).translate(x,0,z));
  }
  for(let i=-7;i<=7;i++){
    for(const a of [-1,1]){
      const z=i*3.4, x=(Math.abs(i)<5?33.05:29)*a;
      for(const y of [1.2,6.6]) jendela(x,z,y,1.46,3.1,a*Math.PI/2);
      if(Math.abs(i)>4) for(const y of [1,6.2]) jendela(z,Math.abs(i)===7?29.5:34,y,2.2,3.8);
    }
    jendela(i*3.38,Math.abs(i)>4?-29.5:-33.5,6.4,1.7,3.3,Math.PI);
  }
  // Tiga daun pintu kayu berbingkai batu selang-seling dan kolom kuning gading.
  massa(0,39.4,29,12.4,15.2);
  for(let i=0;i<5;i++) batu.k(-14.6,14.6,0,.15*(5-i),45.5,46+i*.39,'#545252');
  for(const x of [-9.2,0,9.2]){
    const y=.76, r=2.46, h=10.7, z=45.62;
    batu.e(lengkung(x,y,5.55,h+.35),z,.17,'#6f6861')
      .e(lengkung(x,y,r*2,h),z+.17,.07,'#784432');
    for(let a=0;a<19;a++) {
      const g=new THREE.RingGeometry(r,r+.55,4,1,a*Math.PI/19,Math.PI/19+.001);
      batu.t(g.translate(x,y+h-r,z+.44),a%2? '#808890':putih);
    }
    for(const sign of [-1,1]) {
      const u=x+sign*1.2;
      for(let i=0;i<14;i++) {
        const v=x+sign*(r+.265), b=y+(h-r)*i/14;
        batu.k(v-.265,v+.265,b,b+(h-r)/14,z+.16,z+.44,i%2? '#808890':putih);
      }
      for(let i=0;i<4;i++) {
        const b=y+.18+i*1.97;
        batu.k(u-1.02,u+1.02,b,b+1.76,z+.24,z+.28,'#975b3e')
          .k(u-.89,u+.89,b+.1,b+1.66,z+.28,z+.31,'#88482d');
      }
      batu.s(x+sign*.17,z+.34,3.1,4.3,.052,'#d7b276');
    }
  }
  for(const a of [-1,1]) for(let i=-1;i<=1;i++) {
    const x=a*4.6+i*1.05;
    batu.s(x,45.79,.72,9.02,.37,'#e7d4a2')
      .s(x,45.79,.7,1.22,.45,sabuk).s(x,45.79,8.76,9.16,.44,sabuk);
  }
  for(let i=-23;i<=23;i++){
    batu.t(new THREE.BoxGeometry(.34,.34,.1).rotateZ(.785).translate(i*.59,12.83,45.64),'#c3c7c3');
  }
  // Kisi, tepian dan lisplang serambi pada kedua sisi pintu.
  for(const sisi of [-1,1]){
    const sudut=sisi*Math.PI/2;
    for(const z of [36.7,39.4,42.1]) jendela(sisi*14.5,z,6.33,1.24,3.14,sudut);
    for(const z of [34,44.6]) {
      const x=14.52*sisi;
      batu.k(x-.14,x+.14,.42,13.92,z-.19,z+.19,putih);
    }
    for (const z of [-28.5,28.5]) {
      for(let i=0;i<8;i++){
        const a=(i+.5)*tau/8;
        const X=sisi*28.5+4.12*Math.sin(a),Z=z+4.12*Math.cos(a);
        jendela(X,Z,7,.68,3.32,a);
      }
    }
    const x=33.16*sisi;
    batu.k(x-.28,x+.28,5.18,5.45,-14.6,14.6,sabuk);
    for(const z of [-14.3,-8.5,8.5,14.3]){
      batu.k(x-.2,x+.2,0,12.2,z-.2,z+.2,putih);
    }
    for(const z of [47.5,58.9,74,82.5]) {
      const x=12.77*sisi;
      batu.s(x,z,0,.25,.42,sabuk).s(x,z,.25,3.45,.071,'#44382a')
        .s(x,z,3.45,3.85,.16,'#e4c67e',.22).s(x,z,3.85,4.13,.29,'#473e35',.025);
    }

  }
  // Tambur berjendela berulang dan kubah keramik biru.
  batu.s(0,0,13.2,17.1,16.65,putih,16.65,96);
  for(let i=0;i<40;i++) {
    const a=i*tau/40;
    jendela(16.66*Math.sin(a),16.66*Math.cos(a),13.6,1.36,2.65,a);
  }
  batu.s(0,0,16.76,17.17,17.52,'#234983',17.52,96)
    .s(0,0,17.17,17.42,17.65,putih,17.65,96)
    .s(0,0,17.42,17.72,17.7,'#0b2855',17.7,96);
  const ubin=kanvas(4096,1024,motifKubah);
  ubin.wrapS=THREE.RepeatWrapping;
  const kubah=new THREE.Mesh(new THREE.SphereGeometry(17.28,160,80,0,tau,0,Math.PI/2),
    new THREE.MeshStandardMaterial({map:ubin,roughness:.31,metalness:.09}));
  kubah.position.y=17.7; kubah.scale.y=1.035; gr.add(kubah);
  batu.s(0,0,35.34,35.91,2.35,'#17345c',1.14,40)
    .s(0,0,35.9,36.5,1.04,'#163356',.3).s(0,0,36,41.6,.16,'#206075',.07);
  for(let i=0;i<6;i++){
    const a=i*tau/6, x=.8*Math.cos(a), z=.8*Math.sin(a);
    batu.s(x,z,38.7,40.1,.17,'#17a1ae',.13,6)
      .t(new THREE.BoxGeometry(.18,1.15,.2).rotateZ(-.88).translate(.43,38.45,0).rotateY(-a),'#157889');
  }
  // Kolam sumbu timur, pancuran, dan ornamen merah di ujungnya.
  batu.k(-4.87,4.87,0,.43,89.7,109.55,'#b5af99');
  const refleksi=new THREE.Mesh(new THREE.PlaneGeometry(9.2,19.2).rotateX(-Math.PI/2),air);
  refleksi.position.set(0,.46,99.6);gr.add(refleksi);
  const kolam=new THREE.Mesh(new THREE.PlaneGeometry(8.7,17.4).rotateX(-Math.PI/2),air);
  kolam.position.set(0,.56,73.5);gr.add(kolam);
  for(const sign of [-1,1]){
    batu.k(sign*4.55-.25,sign*4.55+.25,0,.85,64.45,82.55,'#8cc4dc')
      .k(-4.8,4.8,0,.85,73.5+sign*8.95-.25,73.5+sign*8.95+.25,'#91cadf');
    for(let i=0;i<11;i++){
      const z=66+i*1.45;
      const kurva=new THREE.QuadraticBezierCurve3(new THREE.Vector3(sign*4.3,.77,z),
        new THREE.Vector3(sign*3.15,3,z),new THREE.Vector3(sign*1.1,.54,z));
      batu.t(new THREE.TubeGeometry(kurva,12,.028,4,false),'#d0e5ec');
    }
  }
  batu.k(-1.7,1.7,0,1.15,79.2,82.6,'#b5b3a8');
  const profil=[[0,1.15],[.88,1.15],[.48,1.7],[.98,2.8],[1,3.1],[.48,3.8],[.4,4.55],[.59,4.64],[.21,5.26],[.34,5.4],[0,6]];
  batu.t(new THREE.LatheGeometry(profil.map(p=>new THREE.Vector2(...p)),24).translate(0,0,80.8),'#8f3130');
  // Lis menonjol di atas selasar dan tepi teras.
  for(const sisi of [-1,1]) {
    const x=sisi*18;
    batu.k(x-3.5,x+3.5,5.46,5.81,34,35.15,putih);
    for(let i=-3;i<=3;i++)batu.k(x+i-.043,x+i+.043,5.81,6.62,34.71,34.82,sabuk);
    batu.k(x-3.5,x+3.5,6.62,6.71,34.68,34.86,putih);
  }
  gr.add(batu.mesh(material));
  return {gr,alas};
}
