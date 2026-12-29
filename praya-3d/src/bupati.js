import * as THREE from 'three';
import { acak } from './geo.js';

// Titik nol pada sumbu kubah. Sumbu +z lokal menuju tangga di Jalan Raden Puguh.
// Ukuran dari citra udara sekitar 0,59 m/piksel, elevasi ditaksir dari foto depan.
const x0 = -2773, z0 = -1834, a = .714;
function dunia(x,z) {
  return [x0 + Math.cos(a)*x - Math.sin(a)*z, z0 + Math.sin(a)*x + Math.cos(a)*z];
}
export function dalam(x,z) {
  const u = (x-x0)*Math.cos(a)+(z-z0)*Math.sin(a);
  const v = (z-z0)*Math.cos(a)-(x-x0)*Math.sin(a);
  return Math.abs(u)<131 && v>-49 && v<112;
}
export const tujuan = [...dunia(1,-1),377,-a+.13,1.01];
export const pusat = [x0,38,z0];
export const pohon = [];
for (let i=0;i<76;i++){
  const x=-134+acak(i+32)*255;
  if(Math.abs(x-18)>14) pohon.push([...dunia(x,-54-acak(i+.1)*23),i%3,.8+.6*acak(i+11)]);
}
for(const s of [-1,1])for(let j=0;j<14;j++)
  pohon.push([...dunia(s*(126+acak(j)*6),-43+j*9),j%3,.72+acak(j+.6)*.44]);

// Motif putih berulang pada bidang batu. Lubang di antara pita menampakkan kaca di belakang.
function ukiran(c,w,h) {
  c.scale(w/240,h/600);
  c.strokeStyle='#eeeae0';
  c.lineWidth=10;
  c.strokeRect(6,6,228,588);
  for (const s of [1,-1]){
    c.save();
    c.translate(120,0); c.scale(s,1);
    for(let y=0;y<600;y+=150){
      c.beginPath(); c.moveTo(0,y);
      c.bezierCurveTo(38,y+45,111,y+69,59,y+114);
      c.bezierCurveTo(21,y+140,13,y+85,42,y+82);
      c.bezierCurveTo(72,y+80,52,y+118,42,y+99);
      c.moveTo(0,y+150);c.lineTo(90,y+46);c.lineTo(52,y+9);
      c.lineTo(28,y+34);c.lineTo(46,y+49);c.stroke();
    }
    c.restore();
  }
}
function lambang(c) {
  c.fillStyle='#111c39'; c.fillRect(0,0,256,280);
  c.lineWidth=9; c.strokeStyle='#f3d479';
  c.beginPath();c.moveTo(38,37);c.lineTo(218,37);c.lineTo(218,160);
  c.quadraticCurveTo(213,219,128,246);c.quadraticCurveTo(43,219,38,160);c.closePath();
  c.fillStyle='#254878';c.fill();c.stroke();
  c.fillStyle='#48874a';c.beginPath();c.moveTo(46,164);c.lineTo(132,86);c.lineTo(212,164);c.fill();
  c.fillStyle='#edd37c';c.fillRect(114,132,27,73);
  for(const y of [128,151,174])c.fillRect(91,y,72,7);
  c.fillStyle='white';c.fillRect(75,209,106,8);
}
function halaman(c,w,h){
  c.scale(w/258,h/160);c.translate(129,48);
  c.fillStyle='#69773b';c.fillRect(-129,-48,258,160);
  c.fillStyle='#9b958b';
  c.beginPath();c.roundRect(-117,-47,242,84,12);c.fill();
  c.fillRect(-52,12,104,58);
  c.fillStyle='#c8bfaf';c.fillRect(-43,40,86,25);
  for(const s of [-1,1]) {
    c.save(); c.scale(s,1);
    c.fillStyle='#b1ac9f';c.fillRect(45,29,6,84);
    c.fillStyle='#85774f';
    c.beginPath();c.roundRect(14,55,27,6,3);c.fill();
    c.strokeStyle='#e0d5be';c.lineWidth=.28;c.stroke();
    for (let j=0;j<21;j++){
      c.fillStyle='#d5d1c4';c.fillRect(j*3+30,-46,.12,5);
    }
    c.restore();
  }
  c.fillStyle='#b5ae9d';c.fillRect(-4,67,8,9);
}

export function buatBupati({Rakit,kanvas,material,pelataran}) {
  const gr=new THREE.Group(), r=new Rakit();
  const putih='#e1e0d9', batu='#424646', kaca='#273e41', abu='#938e84', emas='#bd9550';
  const pasang=o=>{o.position.set(x0,0,z0);o.rotation.y=-a;return o};
  const alas=pasang(new THREE.Mesh(new THREE.PlaneGeometry(258,160).rotateX(-Math.PI/2).translate(0,.061,32),pelataran(kanvas(2048,1280,halaman))));
  alas.receiveShadow=true;
  const motif=new THREE.MeshStandardMaterial({map:kanvas(256,640,ukiran),alphaTest:.45,roughness:.72});
  const panel=new THREE.PlaneGeometry(3.55,9.55);
  function muka(x,z,n){
    const w=n*2+2.7;
    r.k(x-w,x+w,.22,12.9,z,z+.6,batu)
      .k(x-w+2,x+w-2,.35,10.9,z+.6,z+.7,'#1c2c2d')
      .k(x-w+1.7,x+w-1.7,10.9,11.32,z+.6,z+1.16,putih);
    for(const s of [-1,1]){
      const u=x+s*(w-1.86);
      r.k(u-.22,u+.22,0,11.2,z+.6,z+1.24,putih);
    }
    for(let i=0;i<n;i++){
      const m=new THREE.Mesh(panel,motif);
      m.position.set(x+(i-(n-1)/2)*3.94,5.7,z+1.02);gr.add(m);
    }
    for(let i=-n*3;i<=n*3;i++) r.k(x+i*.75-.14,x+i*.75+.14,14,16.6,z,z+.42,putih);
    for(const y of [13,14,15.25,16.5])r.k(x-w,x+w,y,y+.17,z,z+.53,putih);
  }
  // Pita kaca, lis lantai dan parapet atap.
  function bloc(x,z,w,d,h){
    r.k(x-w,x+w,0,h,z-d,z+d,putih).k(x-w+.16,x+w-.16,h,h+.16,z-d+.16,z+d-.16,abu);
    for(let y=1.65;y<h-1.8;y+=4.45){
      r.k(x-w-.07,x+w+.07,y,y+2.08,z-d-.07,z+d+.07,kaca);
      for (let i=-w+2;i<w;i+=2.9) r.k(x+i-.085,x+i+.085,y,y+2.08,z-d-.1,z+d+.1,'#a8a9a5');
    }
    for(const t of [-1,1]){
      const u=x+t*w;
      r.k(u-.19,u+.19,0,h+.85,z-d-.2,z+d+.2,putih);
      r.k(x-w,x+w,h,h+.85,z+t*d-.16,z+t*d+.16,putih);
    }
    r.k(x-w-.58,x+w+.58,h-.45,h-.12,z-d-.58,z+d+.58,putih);
  }
  // Dua sayap dengan void terbuka di tengah, menara tangga di belakang.
  for (const s of [-1,1]){
    const x=s*82;
    bloc(x,10,27,6,17.3);bloc(x,-35,27,6,17.3);
    for(const t of [-1,1]) bloc(x+t*17,-12.5,10,16.5,17.3);
    bloc(x,-34,6,6,22);
    muka(x,16.12,2);
    for(const t of [-1,1]){
      const u=x+t*14.8;
      r.k(u-2,u+2,0,17.6,16,17.22,putih).k(u-.53,u+.53,.22,17.4,17.22,17.43,'#cecdc3');
    }
    bloc(s*47,1,8,6,17);
    for (const y of [2.4,6.8,11.3]) {
      r.k(s*47-7,s*47+7,y,y+2.6,7.1,7.3,'#72736f');
      for(let j=-10;j<=10;j++)r.k(s*47+j*.6-.09,s*47+j*.6+.09,y,y+2.6,7.3,7.5,putih);
      for(const dy of [.7,1.65])r.k(s*47-6.6,s*47+6.6,y+dy,y+dy+.14,7.3,7.51,putih);
    }
    bloc(s*24,-4,15.5,18,21.4);
    muka(s*25,14.12,4);
    for(let j=0;j<10;j++){
      const u=s*(11.6+2.8*j);
      r.k(u-.7,u+.7,17.6,20.2,14.08,14.2,kaca);
    }
    for(const y of [12.9,16.65,20.72])r.k(s*24-15.8,s*24+15.8,y,y+.34,13.8,14.95,putih);
    for(let j=0;j<4;j++){
      const u=s*(19+2.7*j);
      r.k(u-1,u+1,21.6,23,-6,-4,'#b7b8b1').s(u,-5,23,23.1,.72,batu);
    }
  }
  // Volume pusat, kaca hijau, lis vertikal dan portiko.
  bloc(0,-4,10.5,18.3,23.5);
  r.k(-9,9,0,26,-9,15,putih).k(-5.8,5.8,0,16.4,15,15.28,kaca);
  for(let j=-3;j<=3;j++) r.k(j*1.45-.055,j*1.45+.055,0,16.4,15.28,15.4,'#809495');
  for(let y=1;y<16;y+=1.58)r.k(-5.8,5.8,y,y+.085,15.28,15.42,'#748985');
  for(const s of [-1,1]){
    for(const x of [5.94,7.65,9.36])r.k(s*x-.77,s*x+.77,0,20.84,14.7,17.68-x*.14,putih);
    r.k(s*8-2.7,s*8+2.7,20.84,21.46,14.7,17.28,putih);
  }
  const tanda=new THREE.Mesh(new THREE.PlaneGeometry(3.12,3.6),new THREE.MeshStandardMaterial({map:kanvas(256,280,lambang)}));
  tanda.position.set(0,21.6,15.11);gr.add(tanda);
  r.k(-9.6,9.6,25.7,26.35,-9.6,15.5,putih);
  r.s(0,0,26.3,28.6,7.3,kaca,7.3,48);
  for(const y of [26.26,26.84,28.38])r.s(0,0,y,y+.42,7.88,putih,7.88,48);
  for(let i=0;i<16;i++){
    const t=i*Math.PI/8;
    r.s(Math.sin(t)*7.32,Math.cos(t)*7.32,26.8,28.5,.19,putih);
  }
  // Kubah gading berusuk, menyempit menuju mahkota.
  const kurva=[[7.19,28.7],[6.96,30.2],[6.44,32],[5.41,33.93],[4.26,35.24],[2.75,36.4],[1.65,37],[0,37.47]];
  const profil=kurva.map(([x,y])=>new THREE.Vector2(x,y));
  r.t(new THREE.LatheGeometry(profil,80),'#e2ce99');
  for(let i=0;i<40;i++){
    const t=i*Math.PI/20;
    const p=kurva.map(([x,y])=>new THREE.Vector3(x*Math.cos(t),y,x*Math.sin(t)));
    r.t(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p),10,.077,5,false),'#cdb379');
  }
  r.s(0,0,36.89,37.8,1.96,'#70533d',.4).s(0,0,37.76,39,.11,emas);
  for (const x of [-6.54,-3.61,3.61,6.54])r.s(x,29.1,1.62,6.42,.56,putih).s(x,29.1,1.6,2.04,.78,abu);
  r.k(-8,8,6.3,7,15,31,putih).k(-7.68,7.68,7,7.14,15,30.78,batu);
  for(let i=0;i<11;i++)r.k(-12,12,.03,1.78-i*.154,15,31+i*.53,'#d9d6cc');
  for (const s of [-1,1]){
    for (let i=0;i<4;i++){
      const x=s*(12+5.2*i),z=33-i*4.35;
      r.k(x-2.6,x+2.6,0,1.36,14.7,z,batu).k(x-2.8,x+2.8,1.33,1.59,14.7,z+.18,putih);
      r.k(x-2.5,x+2.5,1.55,1.81,15,z-.12,'#546427');
      r.s(x,z,0,1.59,1.43,putih).s(x,z,1.59,1.78,1.22,'#606e32');
    }
    // Dua gerbang dan area upacara.
    for (const t of [-1,1])r.k(s*48+t*5.6-.56,s*48+t*5.6+.56,0,5.4,103,106,batu);
    r.k(s*48-7.5,s*48+7.5,5.4,6.14,102.5,106.5,putih);
    for(let j=0;j<10;j++)r.s(s*(16+j*2.45),58,.03,.6,.63,'#636c35');
  }
  r.s(0,71,0,.68,2.2,putih).s(0,71,.68,19,.125,abu,.061)
    .k(0,4,17.2,18.6,70.96,71.03,'#b72828').k(0,4,15.8,17.2,70.96,71.03,putih);
  for(let i=0;i<34;i++){
    const x=(i%2?1:-1)*(31+Math.floor(i/2)*3);
    if (acak(i)<.3)continue;
    const w=acak(i+1)>.5?'#e1e4df':'#303437';
    r.k(x-.94,x+.94,.2,1.1,-45.8,-41.6,w).k(x-.86,x+.86,1.1,1.65,-45.2,-42.4,kaca).k(x-.87,x+.87,1.65,1.72,-45.2,-42.4,w);
  }
  gr.add(r.mesh(material));
  return {gr:pasang(gr),alas};
}
