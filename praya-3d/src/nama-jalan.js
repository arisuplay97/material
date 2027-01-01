import { Vector3 } from 'three';

// Seleksi di layar, bukan berdasarkan panjang dalam meter. Nama tetap tegak
// saat kamera diputar dan tidak dipaksa melewati tikungan atau tepi layar.
export function namaJalan(jalan) {
  const kanvas = document.createElement('canvas');
  kanvas.style.pointerEvents = 'none';
  kanvas.setAttribute('aria-hidden', 'true');
  document.querySelector('#c').after(kanvas);
  const c = kanvas.getContext('2d'),
    v = new Vector3();
  const ruas = jalan.filter((j) => j.n?.trim() && j.p.length >= 4).sort((a, b) => b.w - a.w);
  let lalu = '';
  return (kam) => {
    const w = innerWidth,
      h = innerHeight,
      skala = Math.min(2, devicePixelRatio);
    const k = [w, h, skala, ...kam.matrixWorld.elements, ...kam.projectionMatrix.elements].join();
    if (k === lalu) return;
    lalu = k;
    if (kanvas.width !== Math.floor(w * skala) || kanvas.height !== Math.floor(h * skala)) {
      kanvas.width = w * skala;
      kanvas.height = h * skala;
    }
    c.setTransform(skala, 0, 0, skala, 0, 0);
    c.clearRect(0, 0, w, h);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(22,32,35,.92)';
    c.fillStyle = '#fffdf5';
    c.lineWidth = 3.6;
    const dipakai = [...document.querySelectorAll('nav,header,#legenda,#detail,#utara,#label')].map((o) =>
      o.getBoundingClientRect(),
    );
    const nama = new Set();
    for (const { p, n, w: lebar } of ruas) {
      const teks = n.trim().replace(/^jalan\s+/i, 'Jl. ');
      if (nama.has(teks) || (lebar < 4 && kam.position.y > 750)) continue;
      c.font = lebar >= 7 ? 'bold 13px system-ui' : '600 11.5px system-ui';
      const panjang = c.measureText(teks).width + 20;
      let a = null,
        b = null,
        terbaik = null;
      for (let i = 0; i < p.length; i += 2) {
        v.set(p[i], 0.55, p[i + 1]).project(kam);
        if (v.z < -1 || v.z > 1) {
          a = b = null;
          continue;
        }
        const ujung = { x: ((1 + v.x) * w) / 2, y: ((1 - v.y) * h) / 2 };
        if (!a) {
          a = ujung;
          continue;
        }
        if (
          b &&
          Math.abs((ujung.y - a.y) * (b.x - a.x) - (ujung.x - a.x) * (b.y - a.y)) >
            6 * Math.hypot(ujung.x - a.x, ujung.y - a.y)
        )
          a = b;
        b = ujung;
        const dx = b.x - a.x,
          dy = b.y - a.y,
          d = Math.hypot(dx, dy);
        if (d < panjang) continue;
        const t = Math.max(
          panjang / (2 * d),
          Math.min(1 - panjang / (2 * d), ((w / 2 - a.x) * dx + (h / 2 - a.y) * dy) / (d * d)),
        );
        const x = a.x + t * dx,
          y = a.y + t * dy,
          hx = (panjang * Math.abs(dx / d)) / 2 + 10,
          hy = (panjang * Math.abs(dy / d)) / 2 + 10;
        const left = x - hx,
          right = x + hx,
          top = y - hy,
          bottom = y + hy;
        if (left < 5 || right > w - 5 || top < 5 || bottom > h - 16) continue;
        if (
          dipakai.some((o) => left < o.right + 5 && right > o.left - 5 && top < o.bottom + 5 && bottom > o.top - 5)
        )
          continue;
        const skor = Math.hypot(x - w / 2, y - h / 2);
        if (!terbaik || skor < terbaik.skor)
          terbaik = { skor, x, y, arah: Math.atan(dy / (dx || 0.01)), left, right, top, bottom };
      }
      if (!terbaik) continue;
      dipakai.push(terbaik);
      nama.add(teks);
      c.save();
      c.translate(terbaik.x, terbaik.y);
      c.rotate(terbaik.arah);
      c.strokeText(teks, 0, 0);
      c.fillText(teks, 0, 0);
      c.restore();
      if (nama.size >= (w < 700 ? 6 : 15)) break;
    }
  };
}
