import * as T from 'three';
import daftar from './lokasi.json' with { type: 'json' };
import { acak } from './geo.js';
import { adaModel, model } from './cabang.js';

const data = { 'Praya Barat': 'barat', Pujut: 'pujut', Kuta: 'kuta' };
export const pilihan = daftar.find((t) => t.id === new URLSearchParams(location.search).get('ke'));
export const wilayah = pilihan?.wilayah ?? 'Praya';
export const pusat = wilayah === 'Praya';
export const tujuan = {};

export function menu() {
  const select = document.querySelector('#lokasi');
  for (const area of new Set(daftar.map((t) => t.wilayah))) {
    const grup = document.createElement('optgroup');
    grup.label = area;
    for (const t of daftar.filter((t) => t.wilayah === area)) grup.append(new Option(t.nama, t.id));
    select.append(grup);
  }
  if (pilihan) select.value = pilihan.id;
  if (!pusat) {
    document.title = pilihan.nama + ' · Lombok Tengah 3D';
    document.querySelector('h1').textContent = pilihan.nama;
    document.querySelector('header p').textContent = wilayah + '  /  Lombok Tengah · Visualisasi 3D';
    document.querySelector('.seg').remove();
    document.querySelector('.pergi').remove();
  }
  select.onchange = () => {
    const u = new URL(location.href);
    u.searchParams.set('ke', select.value);
    for (const k of ['v', 'mode']) u.searchParams.delete(k);
    location.assign(u);
  };
}

export async function muat() {
  const res = await fetch('/data/' + data[wilayah] + '.bin');
  if (!res.ok || !res.body) throw new Error('Data wilayah tidak tersedia');
  const K = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json();
  const [a, b, m, n] = K.asal;
  const objek = daftar.filter((t) => t.wilayah === wilayah);
  const [x0, z0, x1, z1] = K.batas;
  const kanvas = document.createElement('canvas');
  kanvas.width = kanvas.height = 1536;
  const c = kanvas.getContext('2d');
  c.setTransform(1536 / (x1 - x0), 0, 0, 1536 / (z1 - z0), 768, 768);
  c.fillStyle = '#004400';
  c.fillRect(x0, z0, x1 - x0, z1 - z0);
  function blok(p, warna) {
    c.fillStyle = warna;
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.fill();
  }
  for (const p of K.sawah) blok(p, '#ff0000');
  for (const p of K.hutan) blok(p, '#0000ff');
  const bebas = [];
  for (const t of objek) {
    const x = (t.lng - a) * m,
      z = (b - t.lat) * n,
      [u, v, ...arah] = t.kamera;
    tujuan[t.id] = [x + u, z + v, ...arah];
    if (!t.tapak) continue;
    const [w, h, r, u0 = 0, v0 = 0] = t.tapak;
    const diLuar = ([px, pz]) => {
      const dx = px - x,
        dz = pz - z;
      return (
        Math.abs(dx * Math.cos(r) + dz * Math.sin(r) - u0) > w ||
        Math.abs(dz * Math.cos(r) - dx * Math.sin(r) - v0) > h
      );
    };
    bebas.push(diLuar);
    K.bangunan = K.bangunan.filter((g) => diLuar(g.o));
  }
  // Tempatkan vegetasi ilustratif hanya di ruang terbuka dekat permukiman.
  for (const p of [...K.air, ...K.pasir]) blok(p, '#000000');
  for (const b of K.bangunan) {
    const [x, z, w, h, r] = b.o;
    c.save();
    c.translate(x, z);
    c.rotate(r);
    c.fillStyle = '#000';
    c.fillRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4);
    c.restore();
  }
  c.strokeStyle = '#000';
  for (const j of [...K.jalan, ...K.sungai, ...K.landas]) {
    c.beginPath();
    c.lineWidth = j.w + 6;
    for (let i = 0; i < j.p.length; i += 2) c.lineTo(j.p[i], j.p[i + 1]);
    c.stroke();
  }
  const piksel = c.getImageData(0, 0, 1536, 1536).data;
  for (const b of K.bangunan)
    for (let i = 1; i <= 4; i++) {
      const s = b.s * 321 + i;
      const x = b.o[0] + (acak(s) - 0.5) * 78,
        z = b.o[1] + (acak(s * 3) - 0.5) * 78;
      const j = (Math.floor(768 + (x * 768) / x1) + 1536 * Math.floor(768 + (z * 768) / z1)) * 4;
      if ((piksel[j + 1] || piksel[j + 2]) && bebas.every((f) => f([x, z])))
        K.pohon.push(x, z, Math.floor(acak(s * 5) * 4), 0.65 + acak(s * 7) * 0.7);
    }
  return [K, { pipa: [], bak: [] }, new T.CanvasTexture(kanvas)];
}

export function bangun(K) {
  const gr = new T.Group(),
    mats = [];
  for (const t of daftar.filter((t) => t.wilayah === wilayah && adaModel(t.id))) {
    const o = model(t.id);
    o.position.set((t.lng - K.asal[0]) * K.asal[2], 0, (K.asal[1] - t.lat) * K.asal[3]);
    gr.add(o);
    mats.push([o.material, 0.3, 1, false]);
  }
  return { gr, mats, tanah: new T.Group() };
}
