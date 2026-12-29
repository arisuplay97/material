export const kelas = [
  [25,'≤ 25 mm','#c3ccd7',.62],[40,'> 25–40 mm','#26beac',.72],
  [63,'> 40–63 mm','#379af5',.86],[75,'> 63–75 mm','#84bf38',1],
  [100,'> 75–100 mm','#f9cb30',1.18],[150,'> 100–150 mm','#ff8821',1.4],
  [250,'> 150–250 mm','#f04639',1.7],[Infinity,'> 250 mm','#b948c6',2],
  [null,'Belum diisi','#81838c',.75],
];
export const kelasPipa = d => Number.isFinite(d) && d>0 ? kelas.find(([b])=>d<=b) : kelas.at(-1);
export function valid(p) {
  return Array.isArray(p?.p) && p.p.length>=4 && p.p.length%2===0 && p.p.every(Number.isFinite)
    && p.p.some((v,i)=>i>1 && v!==p.p[i-2]);
}
export const tinggiPipa = .48;
