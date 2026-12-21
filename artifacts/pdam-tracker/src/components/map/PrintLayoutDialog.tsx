import { jsPDF } from 'jspdf';
import * as maplibregl from 'maplibre-gl';
import {
  ArrowDownToLine,
  FileImage,
  LoaderCircle,
  MapPinned,
  Printer,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Map as MapLibreMap, MapOptions } from 'maplibre-gl';
import { PDAM_LOGO_BASE64 } from '@/services/logoBase64';
import type { Pelanggan } from '@/types/pdam';
import {
  batasiUkuranCetak,
  bingkaiPetaMm,
  intervalGridBagus,
  KUNCI_TEMPLATE_CETAK,
  meterPerPiksel,
  panjangSkalaBagus,
  penyebutSkala,
  TEMPLATE_STANDAR_CETAK,
  ukuranHalamanMm,
  ukuranHalamanPiksel,
  type ItemLegendaCetak,
  type OpsiCetakPeta,
  type UkuranKertas,
} from '@/lib/cetakPeta';

type BasemapOption = { key: string; label: string };
type GridLine = {
  sumbu: 'bujur' | 'lintang';
  nilai: number;
  awal: { x: number; y: number };
  akhir: { x: number; y: number };
};
type ExtentPiksel = { x: number; y: number; lebar: number; tinggi: number };
type PetaTangkapan = {
  dataUrl: string;
  lebar: number;
  tinggi: number;
  bounds: [[number, number], [number, number]];
  grid: GridLine[];
  extentInset?: ExtentPiksel;
  meterPerPiksel: number;
  bearing: number;
};
type TemplateCetak = { nama: string; opsi: OpsiCetakPeta };

type Props = {
  map: MapLibreMap | null;
  authorName?: string;
  getLegendItems: (bounds: [[number, number], [number, number]], customers: Pelanggan[]) => ItemLegendaCetak[];
  legendCustomers: Pelanggan[];
  basemapKey: string;
  basemapOptions: BasemapOption[];
  onBasemapChange: (key: string) => void;
  onClose: () => void;
  initialTitle?: string;
  initialSubtitle?: string;
};

const PREVIEW_DPI = 72;
const BATAS_TUNGGU_MS = 45_000;
const EXTENT_LOMBOK_TENGAH: [[number, number], [number, number]] = [
  [115.95, -8.98],
  [116.62, -8.39],
];

function tanggalWita() {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function bacaTemplateCetak(): TemplateCetak[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(KUNCI_TEMPLATE_CETAK) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is TemplateCetak =>
      item &&
      typeof item.nama === 'string' &&
      item.opsi &&
      typeof item.opsi === 'object' &&
      ['A4', 'A3', 'A1'].includes(item.opsi.kertas)
    );
  } catch {
    return [];
  }
}

function simpanTemplateCetak(templates: TemplateCetak[]) {
  try {
    localStorage.setItem(KUNCI_TEMPLATE_CETAK, JSON.stringify(templates));
  } catch {}
}

function jedaPeta(map: MapLibreMap, event: 'load' | 'idle') {
  return new Promise<void>((resolve, reject) => {
    let timer = 0;
    const selesai = () => {
      clearTimeout(timer);
      resolve();
    };
    timer = window.setTimeout(() => {
      map.off(event, selesai);
      reject(new Error('Peta terlalu lama disiapkan. Periksa koneksi peta dasar lalu coba lagi.'));
    }, BATAS_TUNGGU_MS);
    map.once(event, selesai);
  });
}

function tambahGambarGaya(sumber: MapLibreMap, tujuan: MapLibreMap) {
  for (const nama of sumber.listImages()) {
    if (tujuan.hasImage(nama)) continue;
    try {
      const gambar = sumber.getImage(nama);
      tujuan.addImage(nama, gambar.data, {
        pixelRatio: gambar.pixelRatio,
        sdf: gambar.sdf,
        stretchX: gambar.stretchX,
        stretchY: gambar.stretchY,
        content: gambar.content,
        textFitWidth: gambar.textFitWidth,
        textFitHeight: gambar.textFitHeight,
      });
    } catch {
      continue;
    }
  }
}

function buatGrid(map: MapLibreMap): GridLine[] {
  const [[barat, selatan], [timur, utara]] = map.getBounds().toArray();
  const intervalBujur = intervalGridBagus(timur - barat, 6);
  const intervalLintang = intervalGridBagus(utara - selatan, 6);
  const hasil: GridLine[] = [];
  if (!(intervalBujur > 0) || !(intervalLintang > 0)) return hasil;

  const awalBujur = Math.ceil(barat / intervalBujur) * intervalBujur;
  for (let nilai = awalBujur; nilai < timur && hasil.length < 30; nilai += intervalBujur) {
    const awal = map.project([nilai, selatan]);
    const akhir = map.project([nilai, utara]);
    hasil.push({
      sumbu: 'bujur',
      nilai,
      awal: { x: awal.x, y: awal.y },
      akhir: { x: akhir.x, y: akhir.y },
    });
  }

  const awalLintang = Math.ceil(selatan / intervalLintang) * intervalLintang;
  for (let nilai = awalLintang; nilai < utara && hasil.length < 60; nilai += intervalLintang) {
    const awal = map.project([barat, nilai]);
    const akhir = map.project([timur, nilai]);
    hasil.push({
      sumbu: 'lintang',
      nilai,
      awal: { x: awal.x, y: awal.y },
      akhir: { x: akhir.x, y: akhir.y },
    });
  }
  return hasil;
}

function buatKotakInset(map: MapLibreMap, bounds: [[number, number], [number, number]]): ExtentPiksel {
  const [[barat, selatan], [timur, utara]] = bounds;
  const titik = [
    map.project([barat, selatan]),
    map.project([barat, utara]),
    map.project([timur, selatan]),
    map.project([timur, utara]),
  ];
  const xs = titik.map((p) => p.x);
  const ys = titik.map((p) => p.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    lebar: Math.max(...xs) - Math.min(...xs),
    tinggi: Math.max(...ys) - Math.min(...ys),
  };
}

async function tangkapPeta(
  mapUtama: MapLibreMap,
  lebar: number,
  tinggi: number,
  inset = false,
): Promise<PetaTangkapan> {
  const wadah = document.createElement('div');
  Object.assign(wadah.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${lebar}px`,
    height: `${tinggi}px`,
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  document.body.appendChild(wadah);

  let petaCetak: MapLibreMap | null = null;
  try {
    const pilihan: MapOptions = {
      container: wadah,
      style: mapUtama.getStyle(),
      interactive: false,
      attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      pixelRatio: 1,
      fadeDuration: 0,
      renderWorldCopies: true,
    };
    petaCetak = new maplibregl.Map(pilihan);
    await jedaPeta(petaCetak, 'load');
    tambahGambarGaya(mapUtama, petaCetak);

    const boundsUtama = mapUtama.getBounds().toArray() as [[number, number], [number, number]];
    if (inset) {
      const kamera = petaCetak.cameraForBounds(EXTENT_LOMBOK_TENGAH, { padding: 8 });
      petaCetak.jumpTo({
        ...(kamera ?? { center: [116.285, -8.685], zoom: 9.15 }),
        bearing: 0,
        pitch: 0,
      });
    } else {
      const kamera = petaCetak.cameraForBounds(boundsUtama, {
        bearing: mapUtama.getBearing(),
        padding: 8,
      });
      petaCetak.jumpTo({
        ...(kamera ?? {
          center: mapUtama.getCenter(),
          zoom: mapUtama.getZoom(),
        }),
        bearing: mapUtama.getBearing(),
        pitch: 0,
      });
    }
    petaCetak.triggerRepaint();
    await jedaPeta(petaCetak, 'idle');

    const canvas = petaCetak.getCanvas();
    let dataUrl: string;
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        throw new Error('Peta dasar membatasi ekspor. Ganti ke Esri atau OpenStreetMap, lalu coba lagi.');
      }
      throw error;
    }

    const kotakInset = inset ? buatKotakInset(petaCetak, boundsUtama) : undefined;
    return {
      dataUrl,
      lebar: canvas.width,
      tinggi: canvas.height,
      bounds: petaCetak.getBounds().toArray() as [[number, number], [number, number]],
      grid: inset ? [] : buatGrid(petaCetak),
      extentInset: kotakInset,
      meterPerPiksel: meterPerPiksel(petaCetak.getCenter().lat, petaCetak.getZoom()),
      bearing: inset ? 0 : mapUtama.getBearing(),
    };
  } finally {
    petaCetak?.remove();
    wadah.remove();
  }
}

function batasWebGl(map: MapLibreMap) {
  const canvas = map.getCanvas();
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) return { lebar: 4096, tinggi: 4096 };
  try {
    const renderbuffer = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    return {
      lebar: Math.min(renderbuffer || 4096, viewport?.[0] || 4096),
      tinggi: Math.min(renderbuffer || 4096, viewport?.[1] || 4096),
    };
  } catch {
    return { lebar: 4096, tinggi: 4096 };
  }
}

function muatGambar(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const gambar = new Image();
    gambar.onload = () => resolve(gambar);
    gambar.onerror = () => reject(new Error('Gambar peta tidak dapat dibaca.'));
    gambar.src = dataUrl;
  });
}

function potongGarisKeBingkai(
  awal: { x: number; y: number },
  akhir: { x: number; y: number },
  lebar: number,
  tinggi: number,
) {
  let t0 = 0;
  let t1 = 1;
  const dx = akhir.x - awal.x;
  const dy = akhir.y - awal.y;
  const p = [-dx, dx, -dy, dy];
  const q = [awal.x, lebar - awal.x, awal.y, tinggi - awal.y];
  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  return [
    { x: awal.x + t0 * dx, y: awal.y + t0 * dy },
    { x: awal.x + t1 * dx, y: awal.y + t1 * dy },
  ] as const;
}

function fontCetak(titik: number, tebal = false) {
  const ukuranMm = titik * 25.4 / 72;
  return `${tebal ? 'bold ' : ''}${ukuranMm.toFixed(3)}px Arial, sans-serif`;
}

function potongTeks(ctx: CanvasRenderingContext2D, teks: string, lebarMm: number) {
  const maksimum = lebarMm;
  if (ctx.measureText(teks).width <= maksimum) return teks;
  let hasil = teks;
  while (hasil.length > 2 && ctx.measureText(`${hasil}…`).width > maksimum) {
    hasil = hasil.slice(0, -1);
  }
  return `${hasil}…`;
}

function bungkusTeks(ctx: CanvasRenderingContext2D, teks: string, lebarMm: number) {
  const maksimum = lebarMm;
  const kata = teks.split(/\s+/).filter(Boolean);
  const baris: string[] = [];
  let aktif = '';
  for (const bagian of kata) {
    const kandidat = aktif ? `${aktif} ${bagian}` : bagian;
    if (aktif && ctx.measureText(kandidat).width > maksimum) {
      baris.push(aktif);
      aktif = bagian;
    } else {
      aktif = kandidat;
    }
  }
  if (aktif) baris.push(aktif);
  return baris;
}

function labelGrid(sumbu: GridLine['sumbu'], nilai: number) {
  const arah = sumbu === 'bujur'
    ? nilai >= 0 ? 'BT' : 'BB'
    : nilai >= 0 ? 'LU' : 'LS';
  return `${Math.abs(nilai).toFixed(2)}°${arah}`;
}

async function susunHalaman(
  opsi: OpsiCetakPeta,
  dpi: number,
  peta: PetaTangkapan,
  inset: PetaTangkapan | null,
  legenda: ItemLegendaCetak[],
): Promise<HTMLCanvasElement> {
  const ukuranMm = ukuranHalamanMm(opsi.kertas, opsi.orientasi);
  const ukuranPx = ukuranHalamanPiksel(opsi.kertas, opsi.orientasi, dpi);
  const bingkai = bingkaiPetaMm(opsi);
  const rasio = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = ukuranPx.lebar;
  canvas.height = ukuranPx.tinggi;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas cetak tidak tersedia.');
  ctx.scale(rasio, rasio);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ukuranMm.lebar, ukuranMm.tinggi);

  const tepi = 12;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.25;
  ctx.strokeRect(5, 5, ukuranMm.lebar - 10, ukuranMm.tinggi - 10);

  if (opsi.tampilkanKop) {
    const logo = await muatGambar(PDAM_LOGO_BASE64);
    const skalaLogo = Math.min(15 / logo.width, 15 / logo.height);
    ctx.drawImage(logo, tepi, tepi, logo.width * skalaLogo, logo.height * skalaLogo);
    ctx.fillStyle = '#064e3b';
    ctx.font = fontCetak(12, true);
    ctx.textBaseline = 'top';
    ctx.fillText('PDAM Tirta Ardhia Rinjani', tepi + 19, tepi + 1);
    ctx.fillStyle = '#64748b';
    ctx.font = fontCetak(7);
    ctx.fillText('SISTEM INFORMASI GEOGRAFIS', tepi + 19, tepi + 8);
    ctx.strokeStyle = '#d1d5db';
    ctx.beginPath();
    ctx.moveTo(tepi, tepi + 20);
    ctx.lineTo(ukuranMm.lebar - tepi, tepi + 20);
    ctx.stroke();
  }

  const atasJudul = tepi + (opsi.tampilkanKop ? 27 : 0);
  ctx.fillStyle = '#0f172a';
  ctx.font = fontCetak(15, true);
  ctx.fillText(potongTeks(ctx, opsi.judul || 'Peta jaringan PDAM', ukuranMm.lebar - tepi * 2), tepi, atasJudul);
  ctx.fillStyle = '#475569';
  ctx.font = fontCetak(9);
  if (opsi.subjudul) {
    ctx.fillText(potongTeks(ctx, opsi.subjudul, ukuranMm.lebar - tepi * 2), tepi, atasJudul + 7);
  }
  const metadata = [
    opsi.tanggal && `Tanggal ${opsi.tanggal} WITA`,
    opsi.pembuat && `Pembuat ${opsi.pembuat}`,
    `Skala 1:${penyebutSkala(peta.meterPerPiksel, dpi).toLocaleString('id-ID')}`,
  ].filter(Boolean).join('  ·  ');
  ctx.fillStyle = '#64748b';
  ctx.font = fontCetak(7);
  ctx.fillText(potongTeks(ctx, metadata, ukuranMm.lebar - tepi * 2), tepi, atasJudul + 14);

  const gambarPeta = await muatGambar(peta.dataUrl);
  ctx.drawImage(gambarPeta, bingkai.x, bingkai.y, bingkai.lebar, bingkai.tinggi);
  ctx.save();
  ctx.beginPath();
  ctx.rect(bingkai.x, bingkai.y, bingkai.lebar, bingkai.tinggi);
  ctx.clip();
  if (opsi.tampilkanGrid) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.44)';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 0.18;
    ctx.font = fontCetak(6);
    for (const garis of peta.grid) {
      const awal = {
        x: garis.awal.x * bingkai.lebar / peta.lebar,
        y: garis.awal.y * bingkai.tinggi / peta.tinggi,
      };
      const akhir = {
        x: garis.akhir.x * bingkai.lebar / peta.lebar,
        y: garis.akhir.y * bingkai.tinggi / peta.tinggi,
      };
      ctx.beginPath();
      ctx.moveTo(bingkai.x + awal.x, bingkai.y + awal.y);
      ctx.lineTo(bingkai.x + akhir.x, bingkai.y + akhir.y);
      ctx.stroke();
      const potongan = potongGarisKeBingkai(awal, akhir, bingkai.lebar, bingkai.tinggi);
      if (!potongan) continue;
      const ujung = garis.sumbu === 'bujur'
        ? potongan.reduce((a, b) => a.y < b.y ? a : b)
        : potongan.reduce((a, b) => a.x < b.x ? a : b);
      const teks = labelGrid(garis.sumbu, garis.nilai);
      const x = bingkai.x + ujung.x + (garis.sumbu === 'lintang' ? 0.8 : 1);
      const y = bingkai.y + ujung.y + (garis.sumbu === 'bujur' ? 0.8 : 1);
      const lebarLabel = ctx.measureText(teks).width + 1.2;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(x - 0.4, y - 0.25, lebarLabel, 3.2);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(teks, x, y);
    }
  }
  ctx.restore();

  if (opsi.tampilkanSkala) {
    const panjangMeter = panjangSkalaBagus(
      peta.meterPerPiksel,
      gambarPeta.width,
    );
    const panjangMm = panjangMeter / peta.meterPerPiksel / rasio;
    const x = bingkai.x + 6;
    const y = bingkai.y + bingkai.tinggi - 9;
    const bagian = panjangMm / 4;
    ctx.lineWidth = 0.25;
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#ffffff';
      ctx.fillRect(x + i * bagian, y, bagian, 2);
      ctx.strokeStyle = '#0f172a';
      ctx.strokeRect(x + i * bagian, y, bagian, 2);
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = fontCetak(7);
    const labelPanjang = panjangMeter >= 1000
      ? `${(panjangMeter / 1000).toLocaleString('id-ID')} km`
      : `${panjangMeter.toLocaleString('id-ID')} m`;
    ctx.fillText(labelPanjang, x, y - 4.2);
  }

  if (opsi.tampilkanArahUtara) {
    const x = bingkai.x + bingkai.lebar - 13;
    const y = bingkai.y + 20;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((peta.bearing * Math.PI) / 180);
    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.lineTo(0, -6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(-3, -2);
    ctx.lineTo(0, -3.5);
    ctx.lineTo(3, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#0f172a';
    ctx.font = fontCetak(7, true);
    ctx.textAlign = 'center';
    ctx.fillText('U', x, y - 16);
    ctx.textAlign = 'start';
  }

  if (opsi.tampilkanLegenda && legenda.length > 0) {
    const grup = [
      ['pipa', 'Jaringan pipa'],
      ['aksesoris', 'Aksesoris'],
      ['area', 'Area'],
      ['pelanggan', 'Pelanggan'],
    ] as const;
    const itemPerGrup = grup
      .map(([id, judul]) => ({ id, judul, items: legenda.filter((item) => item.grup === id) }))
      .filter((bagian) => bagian.items.length > 0);
    const jumlahItem = itemPerGrup.reduce((sum, bagian) => sum + bagian.items.length, 0);
    const jumlahKolom = jumlahItem > 8 ? 2 : 1;
    const lebarKolom = jumlahKolom === 2 ? 39 : 45;
    const tinggiBaris = 4.2;
    const tinggiJudulGrup = 4;
    const baris = itemPerGrup.reduce(
      (jumlah, bagian) => jumlah + tinggiJudulGrup + Math.ceil(bagian.items.length / jumlahKolom) * tinggiBaris,
      0,
    );
    const lebarKotak = jumlahKolom * lebarKolom + 8;
    const tinggiKotak = Math.min(bingkai.tinggi - 8, 8 + baris);
    const x = bingkai.x + 4;
    const y = bingkai.y + 4;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.25;
    ctx.fillRect(x, y, lebarKotak, tinggiKotak);
    ctx.strokeRect(x, y, lebarKotak, tinggiKotak);
    ctx.fillStyle = '#0f172a';
    ctx.font = fontCetak(7, true);
    ctx.fillText('Legenda', x + 3, y + 2);
    let offsetY = 6.3;
    for (const bagian of itemPerGrup) {
      ctx.fillStyle = '#475569';
      ctx.font = fontCetak(6.2, true);
      ctx.fillText(bagian.judul, x + 3, y + offsetY);
      offsetY += tinggiJudulGrup;
      ctx.font = fontCetak(6.2);
      for (let index = 0; index < bagian.items.length; index += jumlahKolom) {
        for (let kolom = 0; kolom < jumlahKolom; kolom += 1) {
          const item = bagian.items[index + kolom];
          if (!item) continue;
          const itemX = x + 3 + kolom * lebarKolom;
          const itemY = y + offsetY;
          ctx.strokeStyle = item.warna;
          ctx.fillStyle = item.warna;
          ctx.lineWidth = item.bentuk === 'garis' ? 1.4 : 0.35;
          if (item.bentuk === 'garis') {
            ctx.beginPath();
            ctx.moveTo(itemX, itemY + 1.2);
            ctx.lineTo(itemX + 5, itemY + 1.2);
            ctx.stroke();
          } else if (item.bentuk === 'titik') {
            ctx.beginPath();
            ctx.arc(itemX + 2.5, itemY + 1.3, 1.4, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(itemX + 1, itemY, 3, 2.7);
            ctx.strokeRect(itemX + 1, itemY, 3, 2.7);
          }
          ctx.fillStyle = '#334155';
          ctx.fillText(potongTeks(ctx, item.label, lebarKolom - 8), itemX + 7, itemY);
        }
        offsetY += tinggiBaris;
      }
    }
  }

  if (opsi.tampilkanInset && inset) {
    const gambarInset = await muatGambar(inset.dataUrl);
    const lebarInset = Math.min(54, bingkai.lebar * 0.34);
    const tinggiInset = lebarInset * gambarInset.height / gambarInset.width;
    const x = bingkai.x + bingkai.lebar - lebarInset - 4;
    const y = bingkai.y + bingkai.tinggi - tinggiInset - 5;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 1, y - 5, lebarInset + 2, tinggiInset + 6);
    ctx.drawImage(gambarInset, x, y, lebarInset, tinggiInset);
    if (inset.extentInset) {
      const kotak = inset.extentInset;
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 0.7;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, lebarInset, tinggiInset);
      ctx.clip();
      ctx.strokeRect(
        x + (kotak.x / inset.lebar) * lebarInset,
        y + (kotak.y / inset.tinggi) * tinggiInset,
        (kotak.lebar / inset.lebar) * lebarInset,
        (kotak.tinggi / inset.tinggi) * tinggiInset,
      );
      ctx.restore();
    }
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.3;
    ctx.strokeRect(x, y, lebarInset, tinggiInset);
    ctx.fillStyle = '#334155';
    ctx.font = fontCetak(6, true);
    ctx.fillText('Lombok Tengah', x + 1, y - 4);
  }

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(bingkai.x, bingkai.y, bingkai.lebar, bingkai.tinggi);

  if (opsi.catatan.trim()) {
    const y = ukuranMm.tinggi - 12 - 15;
    ctx.fillStyle = '#334155';
    ctx.font = fontCetak(7, true);
    ctx.fillText('Catatan', tepi, y);
    ctx.font = fontCetak(7);
    const baris = bungkusTeks(ctx, opsi.catatan, ukuranMm.lebar - tepi * 2).slice(0, 2);
    baris.forEach((barisTeks, index) => {
      ctx.fillText(barisTeks, tepi, y + 4 + index * 3.5);
    });
  }
  return canvas;
}

function unduhDataUrl(dataUrl: string, nama: string) {
  const tautan = document.createElement('a');
  tautan.href = dataUrl;
  tautan.download = nama;
  document.body.appendChild(tautan);
  tautan.click();
  tautan.remove();
}

function tanggalBerkas() {
  const sekarang = new Date();
  const tahun = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric' }).format(sekarang);
  const bulan = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', month: '2-digit' }).format(sekarang);
  const hari = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', day: '2-digit' }).format(sekarang);
  return `${tahun}${bulan}${hari}`;
}

export function PrintLayoutDialog({
  map,
  authorName,
  getLegendItems,
  legendCustomers,
  basemapKey,
  basemapOptions,
  onBasemapChange,
  onClose,
  initialTitle,
  initialSubtitle,
}: Props) {
  const [opsi, setOpsi] = useState<OpsiCetakPeta>(() => ({
    ...TEMPLATE_STANDAR_CETAK,
    judul: initialTitle ?? TEMPLATE_STANDAR_CETAK.judul,
    subjudul: initialSubtitle ?? TEMPLATE_STANDAR_CETAK.subjudul,
    pembuat: authorName || 'Admin PDAM',
    tanggal: tanggalWita(),
  }));
  const [templateLokal, setTemplateLokal] = useState<TemplateCetak[]>(() => bacaTemplateCetak());
  const [templateDipilih, setTemplateDipilih] = useState('Standar PDAM A3 lanskap');
  const [namaTemplateBaru, setNamaTemplateBaru] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [tangkapan, setTangkapan] = useState<PetaTangkapan | null>(null);
  const [tangkapanInset, setTangkapanInset] = useState<PetaTangkapan | null>(null);
  const [sedangMemuat, setSedangMemuat] = useState(false);
  const [sedangMengekspor, setSedangMengekspor] = useState(false);
  const [pesan, setPesan] = useState('');
  const [peringatanDpi, setPeringatanDpi] = useState('');
  const [templateTersimpan, setTemplateTersimpan] = useState('');

  const ukuranPratinjau = useMemo(
    () => ukuranHalamanPiksel(opsi.kertas, opsi.orientasi, PREVIEW_DPI),
    [opsi.kertas, opsi.orientasi],
  );
  const bingkaiPratinjau = useMemo(() => bingkaiPetaMm(opsi), [opsi]);
  const ukuranMm = useMemo(() => ukuranHalamanMm(opsi.kertas, opsi.orientasi), [opsi.kertas, opsi.orientasi]);
  const templates = useMemo<TemplateCetak[]>(
    () => [{ nama: 'Standar PDAM A3 lanskap', opsi: TEMPLATE_STANDAR_CETAK }, ...templateLokal],
    [templateLokal],
  );
  const legendItems = useMemo(
    () => tangkapan ? getLegendItems(tangkapan.bounds, legendCustomers) : [],
    [getLegendItems, legendCustomers, tangkapan],
  );

  useEffect(() => {
    let batal = false;
    if (!map) {
      setPesan('Peta belum siap untuk dicetak.');
      return;
    }
    const skala = PREVIEW_DPI / 25.4;
    const lebarPeta = Math.max(64, Math.round(bingkaiPratinjau.lebar * skala));
    const tinggiPeta = Math.max(64, Math.round(bingkaiPratinjau.tinggi * skala));
    setSedangMemuat(true);
    setPesan('');
    void (async () => {
      try {
        const utama = await tangkapPeta(map, lebarPeta, tinggiPeta);
        const inset = opsi.tampilkanInset
          ? await tangkapPeta(map, Math.max(360, Math.round(lebarPeta * 0.32)), Math.max(240, Math.round(tinggiPeta * 0.32)), true)
          : null;
        if (batal) return;
        setTangkapan(utama);
        setTangkapanInset(inset);
      } catch (error) {
        if (batal) return;
        setPesan(error instanceof Error ? error.message : 'Pratinjau peta gagal dibuat.');
        setTangkapan(null);
        setTangkapanInset(null);
      } finally {
        if (!batal) setSedangMemuat(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, [
    map,
    basemapKey,
    bingkaiPratinjau.lebar,
    bingkaiPratinjau.tinggi,
    opsi.kertas,
    opsi.orientasi,
    opsi.tampilkanInset,
  ]);

  useEffect(() => {
    if (!tangkapan) {
      setPreviewUrl('');
      return;
    }
    let batal = false;
    const timer = window.setTimeout(() => {
      void susunHalaman(opsi, PREVIEW_DPI, tangkapan, tangkapanInset, legendItems)
        .then((canvas) => {
          if (!batal) setPreviewUrl(canvas.toDataURL('image/png'));
        })
        .catch((error) => {
          if (!batal) setPesan(error instanceof Error ? error.message : 'Pratinjau layout gagal dibuat.');
        });
    }, 80);
    return () => {
      batal = true;
      clearTimeout(timer);
    };
  }, [opsi, tangkapan, tangkapanInset, legendItems]);

  const ubahOpsi = <K extends keyof OpsiCetakPeta>(kunci: K, nilai: OpsiCetakPeta[K]) => {
    setOpsi((sebelumnya) => ({ ...sebelumnya, [kunci]: nilai }));
    setPesan('');
    setPeringatanDpi('');
  };

  const terapkanTemplate = (nama: string) => {
    const template = templates.find((item) => item.nama === nama);
    if (!template) return;
    setTemplateDipilih(nama);
    setOpsi({
      ...TEMPLATE_STANDAR_CETAK,
      ...template.opsi,
      pembuat: template.opsi.pembuat || authorName || 'Admin PDAM',
      tanggal: template.opsi.tanggal || tanggalWita(),
    });
    setPesan('');
  };

  const simpanTemplate = () => {
    const nama = namaTemplateBaru.trim();
    if (!nama) {
      setTemplateTersimpan('Isi nama layout terlebih dahulu.');
      return;
    }
    const berikut = [...templateLokal.filter((item) => item.nama !== nama), { nama, opsi: { ...opsi } }];
    setTemplateLokal(berikut);
    simpanTemplateCetak(berikut);
    setTemplateDipilih(nama);
    setNamaTemplateBaru('');
    setTemplateTersimpan(`Layout “${nama}” tersimpan.`);
  };

  const hapusTemplate = () => {
    if (templateDipilih === 'Standar PDAM A3 lanskap') return;
    const berikut = templateLokal.filter((item) => item.nama !== templateDipilih);
    setTemplateLokal(berikut);
    simpanTemplateCetak(berikut);
    setTemplateDipilih('Standar PDAM A3 lanskap');
    terapkanTemplate('Standar PDAM A3 lanskap');
    setTemplateTersimpan('Layout tersimpan dihapus.');
  };

  const ekspor = async (format: 'pdf' | 'png') => {
    if (!map) return;
    setSedangMengekspor(true);
    setPesan('');
    setPeringatanDpi('');
    try {
      const batas = batasWebGl(map);
      const ukuran = batasiUkuranCetak(opsi.kertas, opsi.orientasi, opsi.dpi, batas);
      if (ukuran.dikurangi) {
        setPeringatanDpi(`${opsi.kertas} dicetak ${ukuran.dpi} dpi karena batas kartu grafis.`);
      }
      const bingkai = bingkaiPetaMm(opsi);
      const skala = ukuran.dpi / 25.4;
      const peta = await tangkapPeta(
        map,
        Math.max(64, Math.round(bingkai.lebar * skala)),
        Math.max(64, Math.round(bingkai.tinggi * skala)),
      );
      const inset = opsi.tampilkanInset
        ? await tangkapPeta(map, Math.max(360, Math.round(bingkai.lebar * skala * 0.32)), Math.max(240, Math.round(bingkai.tinggi * skala * 0.32)), true)
        : null;
      const halaman = await susunHalaman(opsi, ukuran.dpi, peta, inset, getLegendItems(peta.bounds, legendCustomers));
      const dataUrl = halaman.toDataURL('image/png');
      const nama = `peta_webgis_${tanggalBerkas()}`;
      if (format === 'png') {
        unduhDataUrl(dataUrl, `${nama}.png`);
      } else {
        const ukuranHalaman = ukuranHalamanMm(opsi.kertas, opsi.orientasi);
        const pdf = new jsPDF({
          orientation: opsi.orientasi,
          unit: 'mm',
          format: [ukuranHalaman.lebar, ukuranHalaman.tinggi],
          compress: true,
        });
        pdf.addImage(dataUrl, 'PNG', 0, 0, ukuranHalaman.lebar, ukuranHalaman.tinggi, undefined, 'FAST');
        pdf.save(`${nama}.pdf`);
      }
    } catch (error) {
      setPesan(error instanceof Error
        ? error.message
        : 'Ekspor gagal. Ganti peta dasar ke Esri atau OpenStreetMap lalu coba lagi.');
    } finally {
      setSedangMengekspor(false);
    }
  };

  const peringatanPetaDasar = Boolean(pesan.toLocaleLowerCase('id-ID').includes('peta dasar'));
  const pilihanKertas = (['A4', 'A3', 'A1'] as UkuranKertas[]);
  const skalaPratinjau = ukuranPratinjau.lebar / ukuranMm.lebar;

  return (
    <div className="fixed inset-0 z-[3000] bg-slate-950/60 p-2 backdrop-blur-sm lg:p-4">
      <section className="mx-auto flex h-full w-full max-w-[1680px] flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/95 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Printer className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-900">Cetak layout peta</h2>
              <p className="truncate text-xs text-slate-500">Atur halaman, periksa pratinjau, lalu unduh hasilnya.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup layout cetak"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px]">
          <div className="relative flex min-h-[35vh] min-w-0 items-center justify-center overflow-auto bg-slate-100 p-3 lg:min-h-0 lg:p-6">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Pratinjau layout peta"
                className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-xl ring-1 ring-slate-300"
                style={{ aspectRatio: `${ukuranMm.lebar}/${ukuranMm.tinggi}` }}
              />
            ) : (
              <div className="flex flex-col items-center gap-3 text-center text-sm text-slate-500">
                {sedangMemuat ? <LoaderCircle className="h-7 w-7 animate-spin text-emerald-600" /> : <MapPinned className="h-7 w-7 text-slate-400" />}
                <span>{sedangMemuat ? 'Menyiapkan peta untuk pratinjau…' : 'Pratinjau belum tersedia.'}</span>
              </div>
            )}
            {sedangMemuat && previewUrl && (
              <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                Memperbarui peta…
              </div>
            )}
            <div className="absolute bottom-3 left-3 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-600 shadow-sm">
              {opsi.kertas} · {opsi.orientasi === 'landscape' ? 'Lanskap' : 'Potret'} · pratinjau {Math.round(skalaPratinjau * 25.4)} dpi
            </div>
          </div>

          <aside className="flex min-h-0 flex-col border-t border-slate-200 bg-white lg:border-l lg:border-t-0">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 lg:p-5">
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Layout tersimpan</h3>
                  <span className="text-[10px] text-slate-400">Ukuran cetak</span>
                </div>
                <div className="flex gap-2">
                  <select
                    value={templateDipilih}
                    onChange={(event) => terapkanTemplate(event.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  >
                    {templates.map((template) => <option key={template.nama} value={template.nama}>{template.nama}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={hapusTemplate}
                    disabled={templateDipilih === 'Standar PDAM A3 lanskap'}
                    title="Hapus layout pilihan"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    value={namaTemplateBaru}
                    onChange={(event) => setNamaTemplateBaru(event.target.value)}
                    placeholder="Nama layout baru"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                  <button
                    type="button"
                    onClick={simpanTemplate}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    <Save className="h-4 w-4" />
                    Simpan
                  </button>
                </div>
                {templateTersimpan && <p className="text-xs text-emerald-700">{templateTersimpan}</p>}
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Halaman</h3>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-xs font-medium text-slate-600">
                    Kertas
                    <select
                      value={opsi.kertas}
                      onChange={(event) => ubahOpsi('kertas', event.target.value as UkuranKertas)}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500"
                    >
                      {pilihanKertas.map((kertas) => <option key={kertas} value={kertas}>{kertas}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">
                    Arah kertas
                    <select
                      value={opsi.orientasi}
                      onChange={(event) => ubahOpsi('orientasi', event.target.value as OpsiCetakPeta['orientasi'])}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500"
                    >
                      <option value="portrait">Potret</option>
                      <option value="landscape">Lanskap</option>
                    </select>
                  </label>
                </div>
                <label className="space-y-1 text-xs font-medium text-slate-600">
                  Resolusi
                  <select
                    value={opsi.dpi}
                    onChange={(event) => ubahOpsi('dpi', Number(event.target.value) as OpsiCetakPeta['dpi'])}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500"
                  >
                    <option value={150}>150 dpi</option>
                    <option value={300}>300 dpi</option>
                  </select>
                </label>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Keterangan peta</h3>
                <label className="block space-y-1 text-xs font-medium text-slate-600">
                  Judul
                  <input value={opsi.judul} onChange={(event) => ubahOpsi('judul', event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500" />
                </label>
                <label className="block space-y-1 text-xs font-medium text-slate-600">
                  Subjudul
                  <input value={opsi.subjudul} onChange={(event) => ubahOpsi('subjudul', event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-xs font-medium text-slate-600">
                    Pembuat
                    <input value={opsi.pembuat} onChange={(event) => ubahOpsi('pembuat', event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500" />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">
                    Tanggal WITA
                    <input value={opsi.tanggal} onChange={(event) => ubahOpsi('tanggal', event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-500" />
                  </label>
                </div>
                <label className="block space-y-1 text-xs font-medium text-slate-600">
                  Catatan
                  <textarea
                    value={opsi.catatan}
                    onChange={(event) => ubahOpsi('catatan', event.target.value)}
                    rows={2}
                    className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    placeholder="Tambahkan keterangan untuk halaman cetak"
                  />
                </label>
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Isi layout</h3>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['tampilkanKop', 'Kop dan logo PDAM'],
                    ['tampilkanLegenda', 'Legenda'],
                    ['tampilkanSkala', 'Skala batang'],
                    ['tampilkanArahUtara', 'Panah utara'],
                    ['tampilkanGrid', 'Grid koordinat'],
                    ['tampilkanInset', 'Peta inset'],
                  ] as const).map(([kunci, label]) => (
                    <label key={kunci} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50/50">
                      <input
                        type="checkbox"
                        checked={opsi[kunci]}
                        onChange={(event) => ubahOpsi(kunci, event.target.checked)}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </section>

              {peringatanDpi && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  {peringatanDpi}
                </div>
              )}
              {pesan && (
                <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
                  <p>{pesan}</p>
                  {peringatanPetaDasar && (
                    <label className="flex items-center gap-2">
                      <span className="shrink-0 font-medium">Ganti peta dasar</span>
                      <select
                        value={basemapKey}
                        onChange={(event) => onBasemapChange(event.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-rose-200 bg-white px-2 text-xs text-slate-700"
                      >
                        {basemapOptions.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              )}
            </div>

            <footer className="shrink-0 space-y-2 border-t border-slate-200 bg-slate-50/80 p-4">
              {peringatanDpi && <p className="text-xs text-amber-800">{peringatanDpi}</p>}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!map || sedangMemuat || sedangMengekspor}
                  onClick={() => void ekspor('pdf')}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sedangMengekspor ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                  Unduh PDF
                </button>
                <button
                  type="button"
                  disabled={!map || sedangMemuat || sedangMengekspor}
                  onClick={() => void ekspor('png')}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sedangMengekspor ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileImage className="h-4 w-4" />}
                  Unduh PNG
                </button>
              </div>
              {sedangMengekspor && (
                <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                  <ArrowDownToLine className="h-3 w-3" />
                  Merender peta pada resolusi cetak…
                </p>
              )}
            </footer>
          </aside>
        </div>
      </section>
    </div>
  );
}
