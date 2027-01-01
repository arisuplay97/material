"""OSM + pipa -> meter lokal (x timur, z selatan) untuk contoh 3D Praya."""
import json,math,random
import numpy as np
from shapely.geometry import Polygon,LineString,Point,box
from shapely.strtree import STRtree
from shapely.ops import unary_union
from scipy.ndimage import distance_transform_edt,gaussian_filter
from PIL import Image,ImageDraw
W,S,E,N=116.250,-8.730,116.300,-8.685
LO,LA=(W+E)/2,(S+N)/2
KX=111320*math.cos(math.radians(LA));KY=110574
P=lambda lon,lat:((lon-LO)*KX,-(lat-LA)*KY)
X1,Z1=P(E,S);X0,Z0=P(W,N)
kotak=box(X0,Z0,X1,Z1)
r1=lambda pts:[round(v,2) for p in pts for v in p]
els=json.load(open('data/osm.json'))['elements']
ways=[e for e in els if e['type']=='way' and 'geometry' in e]
pts=lambda e:[P(g['lon'],g['lat']) for g in e['geometry']]
ibadah=[Point(P(e['lon'],e['lat'])) for e in els if e['type']=='node' and e.get('tags',{}).get('amenity')=='place_of_worship' and e['tags'].get('religion','muslim')=='muslim']
LEBAR={'trunk':11,'primary':10,'secondary':8.5,'tertiary':7,'trunk_link':6,'primary_link':6,'unclassified':5,'residential':4.2,'living_street':3.4,'service':3.2,'pedestrian':3,'track':2.6,'path':1.6}
jalan=[]
for e in ways:
    h=e.get('tags',{}).get('highway')
    if h in LEBAR:
        g=LineString(pts(e)).simplify(.25)
        jalan.append(dict(k=h,w=LEBAR[h],n=e['tags'].get('name',''),p=g))
bang=[]
for e in ways:
    t=e.get('tags',{})
    if 'building' not in t: continue
    p=pts(e)
    if len(p)<4: continue
    g=Polygon(p)
    if not g.is_valid: g=g.buffer(0)
    if g.geom_type!='Polygon' or g.area<9 or not kotak.contains(g.centroid): continue
    nama=t.get('name','');n=nama.lower()
    masjid=t['building']=='mosque' or any(s in n for s in('masjid','mesjid','mush','musal'))
    bang.append(dict(g=g.simplify(.3),t=t,n=nama,m=masjid,id=e['id']))
tree=STRtree([b['g'] for b in bang])
buang=set()
for i,b in enumerate(bang):
    if b['g'].area<1500: continue
    dalam=[k for k in tree.query(b['g']) if k!=i and b['g'].contains(bang[k]['g'].centroid)]
    if len(dalam)>=2: buang.add(i);print('poligon kompleks, bukan bangunan:',b['id'],b['t'],round(b['g'].area),'m2 berisi',len(dalam))
    elif b['g'].area>6000: print('besar',b['id'],b['t'],round(b['g'].area),len(dalam),b['g'].centroid)
bang=[b for i,b in enumerate(bang) if i not in buang];tree=STRtree([b['g'] for b in bang])
for q in ibadah:
    for i in tree.query(q,predicate='within'): bang[i]['m']=True
out=[]
for b in bang:
    g=b['g'];rng=random.Random(b['id']);t=b['t'];a=g.area
    c=list(g.minimum_rotated_rectangle.exterior.coords)[:4]
    d1=math.dist(c[0],c[1]);d2=math.dist(c[1],c[2])
    if d1<d2: c=c[1:]+c[:1];d1,d2=d2,d1
    isi=a/max(d1*d2,.01)
    cx=sum(p[0] for p in c)/4;cz=sum(p[1] for p in c)/4
    ang=math.atan2(c[1][1]-c[0][1],c[1][0]-c[0][0])
    try: lt=int(float(t.get('building:levels',0)))
    except: lt=0
    if not lt: lt=2 if rng.random()<(.5 if a>350 else .22 if a>90 else .06) else 1
    try: h=float(str(t.get('height','')).replace('m',''))
    except: h=lt*3.3+(.6 if a>350 else 0)
    atap='kubah' if b['m'] and a>60 else 'datar' if (a>420 or isi<.6 or (a>150 and rng.random()<.3)) else 'limas'
    ring=list(g.exterior.coords)[:-1]
    if g.exterior.is_ccw: ring=ring[::-1]
    out.append(dict(a=atap[0],h=round(h,2),l=lt,s=round(rng.random(),4),o=[round(cx,2),round(cz,2),round(d1,2),round(d2,2),round(ang,4)],p=r1(ring) if atap!='limas' else 0,n=b['n']))
air=[];sungai=[];hijau=[]
for e in ways:
    t=e.get('tags',{});p=pts(e)
    if t.get('natural')=='water' or t.get('landuse')=='basin' or t.get('leisure')=='swimming_pool':
        if len(p)>3: air.append(Polygon(p).buffer(0))
    elif t.get('waterway') in('river','stream','canal','drain','ditch'):
        sungai.append((LineString(p),{'river':9,'canal':5,'stream':3.5}.get(t['waterway'],2)))
    elif (t.get('leisure') in('park','pitch','sports_centre') or t.get('landuse') in('village_green','cemetery')) and len(p)>3: hijau.append(Polygon(p).buffer(0))
for e in els:
    if e['type']=='relation' and e.get('tags',{}).get('natural')=='water':
        for m in e.get('members',[]):
            if m.get('role')=='outer' and len(m.get('geometry',[]))>3: air.append(Polygon([P(g['lon'],g['lat']) for g in m['geometry']]).buffer(0))
# peta tutupan: R=sawah G=permukiman B=taman
R=2.5;nx=int((X1-X0)/R);nz=int((Z1-Z0)/R)
def ras(geos):
    im=Image.new('L',(nx,nz));d=ImageDraw.Draw(im)
    for g in geos:
        for q in (g.geoms if hasattr(g,'geoms') else [g]):
            if q.geom_type=='Polygon' and not q.is_empty: d.polygon([((x-X0)/R,(z-Z0)/R) for x,z in q.exterior.coords],fill=255)
    return np.array(im)>0
mb=ras([b['g'] for b in bang]);ma=ras(air+[l.buffer(w/2) for l,w in sungai]);mj=ras([j['p'].buffer(j['w']/2+.8) for j in jalan]);mh=ras(hijau)
db=distance_transform_edt(~mb)*R;dj=distance_transform_edt(~mj)*R
padat=gaussian_filter(mb.astype(float),16)
sawah=(db>17)&(dj>5)&~ma&~mh&(padat<.13)
from scipy.ndimage import binary_opening
sawah=binary_opening(sawah,iterations=6)
from scipy.ndimage import label
lb,_=label(sawah);uk=np.bincount(lb.ravel())*R*R;kecil=sawah&(uk[lb]<40000);sawah&=~kecil;mh|=kecil
im=np.stack([np.uint8(255*gaussian_filter(sawah.astype(float),1)),np.uint8(255*np.clip(padat*3.2,0,1)),np.uint8(255*gaussian_filter(mh.astype(float),.8))],-1)
Image.fromarray(im).save('public/data/tutupan.png')
rng=random.Random(7);pohon=[]
nr=np.random.default_rng(3);noise=gaussian_filter(nr.standard_normal((nz,nx)),18);noise/=noise.std()
tep=distance_transform_edt(sawah)*R
coba=0
while len(pohon)<78000 and coba<900000:
    coba+=1
    x=rng.uniform(X0,X1);z=rng.uniform(Z0,Z1);i=min(nz-1,int((z-Z0)/R));j=min(nx-1,int((x-X0)/R))
    if db[i,j]<2.6 or dj[i,j]<1.8 or ma[i,j]: continue
    if sawah[i,j]: pr=.035 if tep[i,j]<7 else .003
    elif mh[i,j]: pr=.09
    else: pr=.2+.5*max(0,min(1,noise[i,j]*.6+.35))
    if rng.random()<pr: pohon.append((x,z,rng.choices([0,1,2,3],[5,3,2.4,2.2])[0],rng.uniform(.75,1.45)))
# pipa
pipa=[];jt=STRtree([j['p'] for j in jalan]);jarak=[];bobot=[]
for l in open('data/pipa.ndjson'):
    f=json.loads(l);q=f['properties'];g=LineString([P(*c[:2]) for c in f['geometry']['coordinates']])
    a=(q['asli'] or '').replace(',','.')
    try: d=float(a);d=63 if d==2.5 else d
    except: d=None
    for s in np.arange(0,g.length,10):
        pt=g.interpolate(s)
        if kotak.contains(pt): k=jt.nearest(pt);jarak.append(jalan[k]['p'].distance(pt))
    g=g.intersection(kotak)
    for part in (g.geoms if hasattr(g,'geoms') else [g]):
        if part.length>1: pipa.append(dict(d=d,p=r1(part.simplify(.15).coords),**{k:q[k] for k in('id','kode','nama','kategori','status','tahun','zona','sumber','spam','panjang')}))
jarak=np.array(jarak)
print('jarak pipa ke as jalan: median %.1f m, <=5m %.0f%%, <=10m %.0f%%, >20m %.0f%%'%(np.median(jarak),(jarak<=5).mean()*100,(jarak<=10).mean()*100,(jarak>20).mean()*100))
poly=lambda g:[r1(list(q.exterior.coords)[:-1]) for q in (g.geoms if hasattr(g,'geoms') else [g]) if q.geom_type=='Polygon' and not q.is_empty]
J=dict(batas=[X0,Z0,X1,Z1],asal=[LO,LA,KX,KY],bangunan=out,
 jalan=[dict(k=j['k'],w=j['w'],n=j['n'],p=r1(j['p'].coords)) for j in jalan],
 air=[p for g in air for p in poly(g.intersection(kotak))],
 sungai=[dict(w=w,p=r1(l.simplify(.4).coords)) for l,w in sungai],
 pohon=[round(v,2) for t in pohon for v in t])
json.dump(J,open('public/data/kota.json','w'),separators=(',',':'))
json.dump(dict(pipa=pipa,bak=[dict(nama='Bak Gerunung',isDemo=True,spam='SPAM Aik Bone',p=[round(v,1) for v in P(116.281,-8.7073)])]),open('public/data/jaringan.json','w'),separators=(',',':'))
from collections import Counter
print(len(out),Counter(b['a'] for b in out),'jalan',len(jalan),'pohon',len(pohon),'pipa',len(pipa),'sawah %.0f%%'%(sawah.mean()*100),'batas',X0,Z0,X1,Z1)
print([(b['n'],b['o'][:2]) for b in out if 'PDAM' in b['n'] or (b['a']=='k' and b['o'][2]>30)][:12])
