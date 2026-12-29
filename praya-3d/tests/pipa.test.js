import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Color } from 'three';
import { tabung } from '../src/geo.js';
import { kelasPipa, valid } from '../src/pipa.js';
import { dalam, tujuan } from '../src/bupati.js';

test('Diameter tidak tercatat berbeda dari pipa kecil',()=>{
  for (const d of [null,undefined,0,NaN,-1])assert.equal(kelasPipa(d)[0],null);
  assert.equal(kelasPipa(25)[0],25);
  assert.equal(kelasPipa(37.5)[0],40);
  assert.equal(kelasPipa(300)[0],Infinity);
});
test('Ruas rusak tidak masuk geometri atau hitung panjang',()=>{
  for(const p of [null,[],[1,2],[0,1,2],[1,1,1,1],[1,1,NaN,2],[0,0,null,8]])assert.equal(valid({p}),false);
  assert.ok(valid({p:[0,0,0,0,0,1]}));
});
test('Tabung tetap pada koordinat input, termasuk siku, titik kembar dan putar balik',()=>{
  const data=[[0,0,100,0,100,0,100,1,100,0],[2,3,2,1,2,1],[0,0,0,5,.2,6]].map(p=>({p,r:.75,w:new Color('#369')}))
  const g=tabung(data);
  const {position,normal,aId}=g.attributes;
  const edges=new Map();
  for(let i=0;i<position.count;i++){
    const q=data[aId.getX(i)].p;
    assert(q.some((x,j)=>j%2===0&&Math.abs(x-position.getX(i))<1e-5&&q[j+1]===position.getZ(i)));
    assert(Math.abs(new Vector3().fromBufferAttribute(normal,i).length()-1)<1e-6);
  }
  const f=i=>new Vector3().fromBufferAttribute(position,i).addScaledVector(new Vector3().fromBufferAttribute(normal,i),.1);
  for(let i=0;i<g.index.count;i+=3){
    const [a,b,c]=g.index.array.slice(i,i+3);
    const norm=f(b).sub(f(a)).cross(f(c).sub(f(a)));
    assert(norm.dot(new Vector3().fromBufferAttribute(normal,a))>0);
    for(const [u,v] of [[a,b],[b,c],[c,a]]){
      const edge=Math.min(u,v)+'-'+Math.max(u,v);
      edges.set(edge,(edges.get(edge)??0)+1);
    }
  }
  assert([...edges.values()].every(n=>n===2));
});
test('Titik tujuan Bupati termasuk area yang dibersihkan dari bangunan generik',()=>{
  assert(dalam(...tujuan));
  assert(!dalam(0,0));
});
