/** Pewarnaan dan pencocokan nama pada lapisan jaringan pipa (data QGIS). */

export const WARNA_TANPA_DATA = '#94a3b8';
export const LABEL_TANPA_DATA = 'Tanpa data';

const PALET = [
  '#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777',
  '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#b45309', '#9333ea', '#be123c',
];

/** Kunci pembanding nama: huruf kecil tanpa spasi dan tanda baca. Kosong atau "-" menjadi ''. */
export function kunciNama(s: unknown): string {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Warna tetap per nilai: diurutkan menurut kunci supaya warna tidak berubah saat data dimuat ulang. */
export function petaWarna(nilai: Iterable<string>): Map<string, string> {
  const kunci = Array.from(new Set(Array.from(nilai, kunciNama))).filter(Boolean).sort();
  const peta = new Map<string, string>();
  kunci.forEach((k, i) => peta.set(k, PALET[i % PALET.length]));
  return peta;
}

/** Kunci nama sumber tanpa nomor urut di belakang, mis. "Rsv. Gerunung II" menjadi "rsvgerunung". */
export function kunciSumber(s: unknown): string {
  return kunciNama(String(s ?? '').trim().replace(/\s+(i{1,3}|iv|v)$/i, ''));
}

function bedaSatuHuruf(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let beda = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++beda > 1) return false;
  return beda === 1;
}

/**
 * Apakah kolom "sumber" sebuah pipa menunjuk ke titik (reservoir, BPT) bernama ini.
 * Nomor urut diabaikan karena data pipa menulis "Rsv. Gerunung" untuk Gerunung I dan II,
 * dan satu huruf berbeda ditoleransi untuk salah ketik seperti Barabali / Barebali.
 */
export function sumberCocok(namaTitik: unknown, sumberPipa: unknown): boolean {
  const a = kunciSumber(namaTitik);
  const b = kunciSumber(sumberPipa);
  if (!a || !b) return false;
  return a === b || (a.length >= 8 && bedaSatuHuruf(a, b));
}

export type BarisLegenda = { label: string; warna: string; ruas: number; km: number };

/** Legenda pipa per nilai (SPAM atau sumber): terpanjang dulu, "Tanpa data" paling akhir. */
export function legendaPipa(pipa: Iterable<{ nilai: string; km: number }>): BarisLegenda[] {
  const daftar = Array.from(pipa);
  const warna = petaWarna(daftar.map((p) => p.nilai));
  const baris = new Map<string, BarisLegenda>();
  for (const p of daftar) {
    const kunci = kunciNama(p.nilai);
    const b = baris.get(kunci) ?? {
      label: kunci ? p.nilai.trim() : LABEL_TANPA_DATA,
      warna: warna.get(kunci) ?? WARNA_TANPA_DATA,
      ruas: 0,
      km: 0,
    };
    b.ruas += 1;
    b.km += p.km;
    baris.set(kunci, b);
  }
  return Array.from(baris.values()).sort(
    (a, b) => Number(a.label === LABEL_TANPA_DATA) - Number(b.label === LABEL_TANPA_DATA) || b.km - a.km,
  );
}

export type ModeWarnaPipa = 'bawaan' | 'spam' | 'sumber' | 'bahan';

const BUKAN_BAHAN = new Set(['transmisi', 'distribusi', 'retikulasi']);

/** Bahan pipa (PVC, HDPE, ...) dari beberapa kolom kandidat; kelas jaringan dan "-" bukan bahan. */
export function bahanPipa(kandidat: unknown[]): string {
  for (const v of kandidat) {
    const kunci = kunciNama(v);
    if (kunci && !BUKAN_BAHAN.has(kunci)) return String(v).trim().toUpperCase();
  }
  return '';
}

export type KelasPipa = 'transmisi' | 'distribusi' | 'retikulasi';

/** Salinan lokal saja. Ikuti satuan kolom diameter dan dia pada API gis/pipa. */
export function lengkapiDiameterQgis(fitur: Array<{
  geometry?: { type?: string } | null;
  properties?: Record<string, unknown> | null;
}>): void {
  for (const f of fitur) {
    if (f?.geometry?.type !== 'LineString' && f?.geometry?.type !== 'MultiLineString') continue;
    const p = f.properties;
    if (!p || typeof p !== 'object' || Number(p.diameter_mm) > 0) continue;
    const raw = String(p.diameter ?? p.dia ?? '').trim().replace(',', '.');
    const match = raw.match(/^(\d+(?:\.\d+)?)\s*(mm|in|inci|")?$/i);
    if (!match) continue;
    const nilai = Number(match[1]);
    if (!Number.isFinite(nilai) || nilai <= 0) continue;
    const inci = match[2] ? match[2].toLowerCase() !== 'mm' : nilai <= 48;
    p.diameter_mm = Math.round(inci ? nilai * 25.4 : nilai);
  }
}

/** Kelas pipa dari kolom kategori atau diameternya (mm). */
export function kelasPipa(kategori: unknown, diameterMm: number): KelasPipa {
  const k = String(kategori ?? '').toLowerCase();
  if (k.includes('transmisi') || diameterMm >= 200) return 'transmisi';
  if (k.includes('retikulasi') || diameterMm <= 90) return 'retikulasi';
  return 'distribusi';
}

/** Kunci satu baris legenda pipa; dipakai untuk sembunyikan dan ganti warna per baris. */
export function kunciBarisPipa(mode: ModeWarnaPipa, kelas: KelasPipa, nilai: unknown): string {
  return `pipa:${mode}:${mode === 'bawaan' ? kelas : kunciNama(nilai)}`;
}

export function kunciBarisTitik(kategori: string): string {
  return `titik:${kategori}`;
}

/** Pelanggan lebih jauh dari ini ke pipa mana pun tidak ditempelkan (meter). */
export const BATAS_TEMPEL_M = 150;

export interface PipaTempel {
  /** Titik-titik garis pipa sebagai [bujur, lintang]. */
  garis: number[][];
  spam: string;
  sumber: string;
  idPipa?: string;
}

export interface Tempelan {
  /**
   * yakin: pipa terdekat jelas lebih dekat daripada pipa SPAM lain;
   * ragu: ada pipa SPAM lain yang jaraknya hampir sama;
   * jauh: tidak ada pipa dalam batas jarak.
   */
  status: 'yakin' | 'ragu' | 'jauh';
  spam: string;
  sumber: string;
  /** Jarak ke pipa terdekat dalam meter; null bila jauh. */
  jarak: number | null;
  /** Urutan pipa terdekat di daftar masukan; -1 bila jauh. */
  pipa: number;
  /** Titik terdekat di garis pipa sebagai [bujur, lintang]; null bila jauh. */
  kaki: [number, number] | null;
}

/**
 * Perkiraan pipa yang melayani tiap titik pelanggan: pipa terdekat dalam batas jarak.
 * Ini taksiran dari jarak, bukan data sambungan rumah. Jarak dihitung ke garis pipa
 * (bukan ke titik ujungnya) pada bidang datar lokal, yang cukup teliti untuk jarak ratusan meter.
 * Titik tanpa koordinat sah menghasilkan null.
 */
export function tempelPelanggan(
  titik: { lat: number; lng: number }[],
  pipa: PipaTempel[],
  batas = BATAS_TEMPEL_M,
): (Tempelan | null)[] {
  const sah = (lat: unknown, lng: unknown) =>
    typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
  let jumlahLat = 0;
  let n = 0;
  for (const p of pipa) for (const c of p.garis) if (sah(c[1], c[0])) { jumlahLat += c[1]; n++; }
  const lat0 = n > 0 ? jumlahLat / n : 0;
  const mx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const my = 110540;

  // Ruas garis dimasukkan ke sel-sel petak selebar batas jarak, supaya tiap titik hanya memeriksa ruas di sekitarnya.
  type Ruas = { ax: number; ay: number; bx: number; by: number; pipa: number };
  const sel = new Map<string, Ruas[]>();
  const kunciPipa = pipa.map((p) => kunciNama(p.spam));
  pipa.forEach((p, i) => {
    for (let k = 1; k < p.garis.length; k++) {
      const a = p.garis[k - 1];
      const b = p.garis[k];
      if (!sah(a[1], a[0]) || !sah(b[1], b[0])) continue;
      const r: Ruas = { ax: a[0] * mx, ay: a[1] * my, bx: b[0] * mx, by: b[1] * my, pipa: i };
      const x0 = Math.floor(Math.min(r.ax, r.bx) / batas), x1 = Math.floor(Math.max(r.ax, r.bx) / batas);
      const y0 = Math.floor(Math.min(r.ay, r.by) / batas), y1 = Math.floor(Math.max(r.ay, r.by) / batas);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const kunci = x + ':' + y;
          const isi = sel.get(kunci);
          if (isi) isi.push(r);
          else sel.set(kunci, [r]);
        }
      }
    }
  });

  return titik.map((t) => {
    if (!sah(t.lat, t.lng)) return null;
    const px = t.lng * mx;
    const py = t.lat * my;
    const cx = Math.floor(px / batas);
    const cy = Math.floor(py / batas);
    // Jarak terdekat per SPAM, untuk menilai apakah ada SPAM lain yang hampir sama dekatnya.
    const perSpam = new Map<string, number>();
    let d1 = Infinity;
    let p1 = -1;
    let kx = 0;
    let ky = 0;
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (const r of sel.get(x + ':' + y) ?? []) {
          const dx = r.bx - r.ax;
          const dy = r.by - r.ay;
          const pj = dx * dx + dy * dy;
          const u = pj === 0 ? 0 : Math.max(0, Math.min(1, ((px - r.ax) * dx + (py - r.ay) * dy) / pj));
          const fx = r.ax + u * dx;
          const fy = r.ay + u * dy;
          const d = Math.hypot(px - fx, py - fy);
          if (d > batas) continue;
          if (d < d1) { d1 = d; p1 = r.pipa; kx = fx; ky = fy; }
          const k = kunciPipa[r.pipa];
          if (d < (perSpam.get(k) ?? Infinity)) perSpam.set(k, d);
        }
      }
    }
    if (p1 < 0) return { status: 'jauh', spam: '', sumber: '', jarak: null, pipa: -1, kaki: null };
    const ambang = Math.max(d1 * 2, d1 + 20);
    let ragu = false;
    for (const [k, d] of perSpam) if (k && k !== kunciPipa[p1] && d <= ambang) ragu = true;
    return { status: ragu ? 'ragu' : 'yakin', spam: pipa[p1].spam.trim(), sumber: pipa[p1].sumber.trim(), jarak: d1, pipa: p1, kaki: [kx / mx, ky / my] };
  });
}

export const LABEL_BELUM_DIDATA = 'Belum didata';

export interface PipaAset { spam: string; bahan: string; kelas: KelasPipa; km: number; kondisi: string; tahun: number | null }
export interface TitikAset { kategori: string; label: string; spam: string; kondisi: string; kapasitas: number | null }
export interface BarisHitung { label: string; jumlah: number }
export interface BarisSpam {
  nama: string;
  ruas: number;
  km: number;
  valve: number;
  reservoir: number;
  /** Jumlah kapasitas reservoir (m³) yang terisi datanya. */
  kapasitas: number;
  /** Pelanggan yang diperkirakan dilayani SPAM ini (dari pipa terdekat). */
  pelanggan: number;
}
export interface RingkasanAset {
  spam: BarisSpam[];
  kelas: Record<KelasPipa, { ruas: number; km: number }>;
  bahan: { label: string; ruas: number; km: number }[];
  titik: BarisHitung[];
  kondisiValve: BarisHitung[];
  kondisiReservoir: BarisHitung[];
  /** Jumlah ruas pipa yang kolomnya kosong. */
  kosong: { spam: number; bahan: number; kondisi: number; tahun: number };
  ruas: number;
  km: number;
}

const rapiKondisi = (s: string) => {
  const t = s.trim().toLowerCase();
  return t && t !== '-' ? t[0].toUpperCase() + t.slice(1) : LABEL_BELUM_DIDATA;
};

function hitung(nilai: string[]): BarisHitung[] {
  const m = new Map<string, number>();
  for (const v of nilai) m.set(v, (m.get(v) ?? 0) + 1);
  return Array.from(m, ([label, jumlah]) => ({ label, jumlah })).sort(
    (a, b) => Number(a.label === LABEL_BELUM_DIDATA) - Number(b.label === LABEL_BELUM_DIDATA) || b.jumlah - a.jumlah,
  );
}

/** Ringkasan aset jaringan dari atribut berkas; kolom kosong dihitung sebagai "belum didata", tidak ditebak. */
export function ringkasAset(pipa: PipaAset[], titik: TitikAset[], pelangganPerSpam: Map<string, number> = new Map()): RingkasanAset {
  const spam = new Map<string, BarisSpam>();
  const baris = (nama: string) => {
    const k = kunciNama(nama);
    let b = spam.get(k);
    if (!b) {
      b = { nama: k ? nama.trim() : LABEL_TANPA_DATA, ruas: 0, km: 0, valve: 0, reservoir: 0, kapasitas: 0, pelanggan: 0 };
      spam.set(k, b);
    }
    return b;
  };
  const kelas: RingkasanAset['kelas'] = { transmisi: { ruas: 0, km: 0 }, distribusi: { ruas: 0, km: 0 }, retikulasi: { ruas: 0, km: 0 } };
  const bahan = new Map<string, { label: string; ruas: number; km: number }>();
  const kosong = { spam: 0, bahan: 0, kondisi: 0, tahun: 0 };
  let km = 0;
  for (const p of pipa) {
    const b = baris(p.spam);
    b.ruas += 1;
    b.km += p.km;
    kelas[p.kelas].ruas += 1;
    kelas[p.kelas].km += p.km;
    km += p.km;
    const lb = p.bahan || LABEL_TANPA_DATA;
    const bb = bahan.get(lb) ?? { label: lb, ruas: 0, km: 0 };
    bb.ruas += 1;
    bb.km += p.km;
    bahan.set(lb, bb);
    if (!kunciNama(p.spam)) kosong.spam += 1;
    if (!p.bahan) kosong.bahan += 1;
    if (rapiKondisi(p.kondisi) === LABEL_BELUM_DIDATA) kosong.kondisi += 1;
    if (p.tahun === null) kosong.tahun += 1;
  }
  for (const t of titik) {
    if (t.kategori === 'reservoir') {
      const b = baris(t.spam);
      b.reservoir += 1;
      b.kapasitas += t.kapasitas ?? 0;
    } else if (t.kategori === 'valve') {
      baris(t.spam).valve += 1;
    }
  }
  for (const [nama, jumlah] of pelangganPerSpam) baris(nama).pelanggan += jumlah;
  const akhir = (label: string) => Number(label === LABEL_TANPA_DATA);
  return {
    spam: Array.from(spam.values()).sort((a, b) => akhir(a.nama) - akhir(b.nama) || b.km - a.km),
    kelas,
    bahan: Array.from(bahan.values()).sort((a, b) => akhir(a.label) - akhir(b.label) || b.km - a.km),
    titik: hitung(titik.map((t) => t.label)),
    kondisiValve: hitung(titik.filter((t) => t.kategori === 'valve').map((t) => rapiKondisi(t.kondisi))),
    kondisiReservoir: hitung(titik.filter((t) => t.kategori === 'reservoir').map((t) => rapiKondisi(t.kondisi))),
    kosong,
    ruas: pipa.length,
    km,
  };
}
