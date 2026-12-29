import * as THREE from 'three';
import { tinggiPipa } from './pipa.js';
export const waktu = { value: 0 };
const N = `
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){return ns(p)*.55+ns(p*2.1+7.)*.28+ns(p*4.3+3.)*.17;}
float pudar(float x){return 1.-smoothstep(.25,.7,fwidth(x));}`;
function ubah(m, { atribut, vs = '', fs, kasar = '', nor = '', un = {} }) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uT: waktu }, un);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${atribut ? 'attribute vec4 aI;varying vec4 vI;' : ''}varying vec3 vW;uniform float uT;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${atribut ? 'vI=aI;' : ''}${vs}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;
        #endif
        vW=(modelMatrix*wq).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${atribut ? 'varying vec4 vI;' : ''}varying vec3 vW;uniform float uT;${Object.keys(un).map(k => `uniform ${un[k].t} ${k};`).join('')}float kasar;${N}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nkasar=roughness;${fs}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=kasar;${kasar}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${nor}`);
  };
  const kode = fs + vs + nor + !!atribut; m.customProgramCacheKey = () => kode;
  return m;
}
export const bangunan = () => ubah(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 }), { atribut: true, fs: `
  float t=vI.x,sd=vI.w;vec3 k=diffuseColor.rgb;
  if(t<.5){
    float lt=vI.z/3.3,fl=fract(lt),bay=vI.y/2.7+sd*3.,fb_=fract(bay);float id=h1(vec2(floor(bay)+sd*97.,floor(lt)+sd*31.));
    float aa=clamp(max(fwidth(bay),fwidth(lt))*1.4,.01,.5);
    float wx=smoothstep(.22-aa,.22+aa,fb_)*(1.-smoothstep(.78-aa,.78+aa,fb_)),wy=smoothstep(.3-aa,.3+aa,fl)*(1.-smoothstep(.74-aa,.74+aa,fl));
    float bk=wx*wy*step(.24,id)*step(vI.z,floor(lt)*3.3+3.);
    vec3 kc=mix(vec3(.05,.075,.085),vec3(.16,.2,.21),h1(vec2(id,sd)));
    k*=.93+.1*fb(vec2(vI.y,vI.z)*.6+sd*40.);
    k*=mix(.7,1.,smoothstep(.0,.9,vI.z));
    k=mix(k,kc,bk*.92);kasar=mix(.9,.22,bk);
  }else if(t<1.25){
    float ln=vI.z/.36,cl=vI.y/.27;float a=pudar(ln),b=pudar(cl);
    float g=fract(ln);k*=1.-.34*a*smoothstep(.62,1.,g);
    k*=1.-.16*b*abs(fract(cl+.5*step(1.,mod(ln,2.)))-.5)*2.;
    k*=mix(1.,.82+.36*h1(vec2(floor(cl),floor(ln))+sd*50.),min(a,b)*.7);
    k*=.78+.42*fb(vW.xz*.55+sd*9.);kasar=.82;
  }else if(t<1.75){
    float r=vI.y/.8;k*=1.-.2*pudar(r)*smoothstep(.6,1.,fract(r));k*=.85+.28*fb(vW.xz*.3);
    k=mix(k,vec3(.3,.17,.1),.45*smoothstep(.55,.8,fb(vW.xz*.4+sd*30.)));kasar=.55;
  }else if(t<2.5){k*=.68+.5*fb(vI.yz*.25+sd*20.);k*=.95+.1*ns(vI.yz*2.);
  }else if(t<3.5)kasar=.32;
  diffuseColor.rgb=k;` });
export const tanah = (peta, b) => ubah(new THREE.MeshStandardMaterial({ roughness: .97 }), { un: { uP: { t: 'sampler2D', value: peta }, uB: { t: 'vec4', value: b } }, fs: `
  vec2 q=vW.xz;vec3 tt=texture2D(uP,(q-uB.xy)/(uB.zw-uB.xy)).rgb;
  float n=fb(q*.02),n2=fb(q*.16),n3=ns(q*1.7);
  vec3 rmp=mix(vec3(.075,.115,.032),vec3(.15,.19,.055),n2);rmp*=.8+.4*n3;
  vec3 tnh=mix(vec3(.21,.165,.11),vec3(.3,.255,.19),n2);
  vec3 k=mix(rmp,tnh,smoothstep(.46,.86,tt.g*.55+n*.42+(n2-.5)*.4));
  k=mix(k,vec3(.1,.17,.045)*(.8+.4*n2),tt.b);
  vec2 w=q+vec2(ns(q*.012),ns(q*.012+9.))*46.;w=mat2(.927,.375,-.375,.927)*w;
  float br=floor(w.y/31.),lb=44.+34.*h1(vec2(br,3.));float gx=w.x/lb+h1(vec2(br,8.));vec2 id=vec2(floor(gx),br);
  float tp=min(min(fract(gx),1.-fract(gx))*lb,min(fract(w.y/31.),1.-fract(w.y/31.))*31.);
  float r=h1(id+17.),r2=h1(id*1.7+5.);
  vec3 pd=mix(vec3(.075,.15,.028),vec3(.17,.25,.045),r2);
  pd=mix(pd,vec3(.32,.29,.09),step(.83,r));
  float air=step(r,.11);pd=mix(pd,vec3(.085,.09,.065),air);
  float bs=dot(w,r2>.5?vec2(1.,0.):vec2(0.,1.))/.9;pd*=1.-.22*pudar(bs)*smoothstep(.45,.9,fract(bs))*(1.-air);
  pd*=.84+.32*fb(q*.09+r*9.);
  pd=mix(vec3(.16,.165,.07)*(.8+.4*n3),pd,smoothstep(.55,1.05,tp));
  float sw=mix(smoothstep(.35,.65,tt.r),1.,smoothstep(0.,80.,uB.x-q.x));k=mix(k,pd,sw);kasar=mix(.97,.18,air*sw*step(1.,tp));
  diffuseColor.rgb=k;` });
export const aspal = () => ubah(new THREE.MeshStandardMaterial({ roughness: .93 }), { atribut: true, fs: `
  float n=fb(vW.xz*.22);vec3 k=vec3(.105,.106,.108)*(.8+.42*n)*(.92+.16*ns(vW.xz*3.));
  float x=abs(vI.x)*vI.z*.5;
  k*=1.-.12*smoothstep(.55,.95,abs(vI.x))+.06*(1.-smoothstep(.2,.5,abs(abs(vI.x)-.5)*4.));
  if(vI.w>1.5){float a=clamp(fwidth(x)*1.,.02,.4);
    float d=smoothstep(.5-.04,.5,fract(vI.y/7.));float m=(1.-smoothstep(.09,.09+a,x))*d;
    if(vI.w>2.5)m=max(m,1.-smoothstep(.08,.08+a,abs(x-(vI.z*.5-.5))));
    k=mix(k,vec3(.62,.61,.56),m*.75*(.7+.3*n));}
  diffuseColor.rgb=k;` });
export const trotoar = () => ubah(new THREE.MeshStandardMaterial({ roughness: .95 }), { atribut: true, fs: `
  vec2 g=vW.xz/.9;float p=min(pudar(g.x),pudar(g.y));vec3 k=vec3(.34,.325,.3)*(.8+.35*fb(vW.xz*.3));
  k*=1.-.2*p*step(.9,max(fract(g.x),fract(g.y)));diffuseColor.rgb=k;` });
export const air = () => ubah(new THREE.MeshStandardMaterial({ roughness: .12, metalness: 0, color: '#33524a' }), { fs: `
  diffuseColor.rgb*=.75+.5*fb(vW.xz*.05);`, nor: `
  vec2 p=vW.xz*.55;float e=.25;vec2 a=vec2(uT*.35,uT*.22);
  float z0=fb(p+a),z1=fb(p+a+vec2(e,0.)),z2=fb(p+a+vec2(0.,e));
  normal=normalize(normal+(viewMatrix*vec4((z0-z1)*.55,0.,(z0-z2)*.55,0.)).xyz);` });
export const pohon = () => ubah(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, side: THREE.DoubleSide }), { vs: `
  #ifdef USE_INSTANCING
  float fz=instanceMatrix[3].x*.13+instanceMatrix[3].z*.17;transformed.x+=sin(uT*1.3+fz)*.012*transformed.y;transformed.z+=cos(uT*1.05+fz)*.01*transformed.y;
  #endif`, fs: `
  float n=ns(vW.xz*3.2+vW.y*2.3),b=ns(vW.zy*3.6+vW.x);float d=pudar(vW.x*1.4);
  diffuseColor.rgb*=mix(1.,.5+1.*smoothstep(.2,.8,n*.55+b*.45),d);` });
export const kendaraan = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .1 });
export function pipa(skala, garis) {
  const m = garis ? new THREE.MeshBasicMaterial({ color: '#0f1a17', side: THREE.BackSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uS: skala, uPilih: pilihan });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aR;attribute float aId;uniform float uS;uniform float uPilih;varying float vP;')
      .replace('#include <begin_vertex>', `
        vP=step(abs(aId-uPilih),.5);
        // uS = meter per piksel CSS di pusat pandangan.
        float jr=clamp(aR*.24, uS*(1.05+aR*1.05), uS*(1.42+aR*2.2));
        jr+=vP*uS*1.5${garis ? '+uS*(.82+vP*.55)' : ''};
        vec3 transformed=position+normal*jr+vec3(0.,${tinggiPipa},0.);
      `);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vP;')
      .replace('#include <color_fragment>', garis ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),vP);' : '#include <color_fragment>');
  };
  m.customProgramCacheKey = () => 'pipa' + !!garis;
  return m;
}
export const pilihan = { value: -1 };

// Serat semen dan rumput berbasis koordinat dunia, tidak ikut berubah saat kamera bergerak.
export const batu = () => ubah(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76}), {fs:`
  vec2 p=vW.xz+vec2(vW.y*.59,vW.y*.87);
  float semen=fb(p*.36)*.6+fb(p*2.3)*.29+ns(p*10.)*.11;
  float datar=smoothstep(.9,1.,abs(normalize(cross(dFdx(vW),dFdy(vW))).y));
  diffuseColor.rgb*=1.+(semen-.5)*(.23+datar*.94);
  diffuseColor.rgb*=mix(.74,1.,smoothstep(.02,1.5,vW.y));` });

export const pelataran = (map,opsi={}) => ubah(new THREE.MeshStandardMaterial({map,roughness:.94,...opsi}),{fs:`
  vec2 p=vW.xz;
  float rumput=smoothstep(.009,.046,diffuseColor.g-diffuseColor.r);
  float rinci=pudar(p.x*2.);
  float biji=ns(p*5.7)*.6+ns(p*10.)*.4;
  float noda=fb(p*.106)+.35*(fb(p*.61)-.5)+.16*(biji-.5)*rinci;
  vec3 warna=diffuseColor.rgb;
  vec3 kering=mix(warna,vec3(.30,.22,.123),smoothstep(.48,.82,noda)*.78);
  warna=mix(warna,kering,rumput);
  warna*=1.+(noda-.5)*mix(.27,.67,rumput)+(biji-.5)*rinci*mix(.25,.65,rumput);
  vec2 kisi=abs(fract(mat2(.912,.411,-.411,.912)*p/.65)-.5);
  warna*=1.-(1.-rumput)*.14*rinci*smoothstep(.43,.49,max(kisi.x,kisi.y));
  diffuseColor.rgb=warna;` });
