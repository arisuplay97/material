import * as T from 'three';
import lokasi from './lokasi.json';
import { adaModel, model } from './cabang.js';
import { buat } from './landmark.js';
import { bangunan, air } from './bahan.js';

function pusatPraya() {
  const { gr, tanah } = buat(bangunan(), air());
  return new T.Group().add(tanah, gr);
}

function buang(gr) {
  const bahan = new Set(),
    tekstur = new Set();
  gr.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    bahan.add(o.material);
    if (o.material.map) tekstur.add(o.material.map);
  });
  for (const t of tekstur) t.dispose();
  for (const m of bahan) m.dispose();
}

// X timur, Y atas, Z selatan. Konversi ke Mercator di CPU agar detail kecil
// tidak bergetar pada zoom tinggi akibat pembulatan koordinat dunia di GPU.
export function atlas(gerunung) {
  const tempat = [{ id: 'pusat', lng: 116.275, lat: -8.7075 }, ...lokasi.filter((t) => adaModel(t.id))];
  if (gerunung) tempat.push({ id: 'gerunung', ...gerunung });
  const scene = new T.Scene(),
    kamera = new T.Camera(),
    matahari = new T.DirectionalLight(0xfff1dc, 2.4);
  matahari.position.set(54, 93, -36);
  scene.add(matahari, new T.HemisphereLight(0xf4f8ff, 0x998474, 1.85));
  const pusat = new T.Matrix4(),
    proyeksi = new T.Matrix4();
  const koleksi = new Map();
  let renderer, peta;

  function siapkan(t) {
    const a = (t.lat * Math.PI) / 180;
    const m = 1 / (40030228.884 * Math.cos(a));
    const x = (t.lng + 180) / 360,
      y = (1 - Math.asinh(Math.tan(a)) / Math.PI) / 2;
    const posisi = new T.Matrix4()
      .makeTranslation(x, y, 0)
      .multiply(new T.Matrix4().makeScale(m, -m, m))
      .multiply(new T.Matrix4().makeRotationX(Math.PI / 2));
    const objek = t.id === 'pusat' ? pusatPraya() : model(t.id);
    scene.add(objek);
    koleksi.set(t.id, { posisi, objek });
  }

  return {
    id: 'landmark-loteng',
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      peta = map;
      renderer = new T.WebGLRenderer({ canvas: map.getCanvas(), context: gl });
      renderer.autoClear = false;
    },
    render(gl, args) {
      const zoom = peta.getZoom();
      if (zoom < 13) return;
      const batas = peta.getBounds();
      proyeksi.fromArray(args.defaultProjectionData.mainMatrix);
      const terlihat = (t, jarak) =>
        t.lng + jarak >= batas.getWest() &&
        t.lng - jarak <= batas.getEast() &&
        t.lat + jarak >= batas.getSouth() &&
        t.lat - jarak <= batas.getNorth();
      let mulai = false;
      for (const t of tempat) {
        if (t.id !== 'sirkuit' && zoom < 14.25) continue;
        if (t.id === 'pusat') {
          if (!lokasi.some((p) => p.wilayah === 'Praya' && terlihat(p, 0.0016))) continue;
        } else if (!terlihat(t, ({ sirkuit: 1250, pantai: 465, bandara: 300 }[t.id] ?? 150) / 110000)) continue;
        if (!koleksi.has(t.id)) siapkan(t);
        if (!mulai) {
          renderer.resetState();
          mulai = true;
        }
        const { posisi, objek } = koleksi.get(t.id);
        kamera.projectionMatrix.copy(pusat.multiplyMatrices(proyeksi, posisi));
        kamera.projectionMatrixInverse.copy(kamera.projectionMatrix).invert();
        objek.visible = true;
        renderer.render(scene, kamera);
        objek.visible = false;
      }
    },
    onRemove() {
      buang(scene);
      koleksi.clear();
      renderer?.dispose();
    },
  };
}
