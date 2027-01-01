export type TabelDigitasi = 'gis_pipa' | 'gis_aksesoris' | 'gis_area';
export type JenisArea = 'zona' | 'wilayah' | 'kecamatan' | 'spam' | 'aset';

export interface GeometriGeoJSON {
  type: string;
  coordinates: unknown;
}

export const JENIS_AREA: JenisArea[] = ['zona', 'wilayah', 'kecamatan', 'spam', 'aset'];

const STRING_FIELDS: Record<TabelDigitasi, string[]> = {
  gis_pipa: ['kode_pipa', 'nama_jalur', 'kategori', 'material', 'status', 'zona_dma', 'sumber_air'],
  gis_aksesoris: ['kode_aksesoris', 'nama_aksesoris', 'kategori', 'tipe', 'kondisi'],
  gis_area: ['jenis', 'kode', 'nama', 'kode_wilayah', 'kode_kecamatan', 'spam', 'warna'],
};

const NUMBER_FIELDS: Record<TabelDigitasi, string[]> = {
  gis_pipa: ['diameter_mm', 'tekanan_bar', 'tahun_pasang'],
  gis_aksesoris: ['diameter_mm'],
  gis_area: ['valve_id', 'bak_id'],
};

const IMPORT_NAMA = ['nama', 'name', 'namobj', 'wadmkc', 'kecamatan'];
const IMPORT_KODE = ['kode', 'kdc pum', 'kdcpum', 'id'];

function finitePosition(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Number(value[0]) >= -180 &&
    Number(value[0]) <= 180 &&
    Number(value[1]) >= -90 &&
    Number(value[1]) <= 90
  );
}

function validLine(coords: unknown): boolean {
  return (
    Array.isArray(coords) &&
    coords.length >= 2 &&
    coords.every(finitePosition) &&
    coords.every((p, i) => !i || p[0] !== coords[i - 1][0] || p[1] !== coords[i - 1][1])
  );
}

function validRing(coords: unknown): boolean {
  if (!Array.isArray(coords) || coords.length < 4 || !coords.every(finitePosition)) return false;
  const first = coords[0] as number[];
  const last = coords[coords.length - 1] as number[];
  return first[0] === last[0] && first[1] === last[1];
}

function validPolygonCoordinates(coords: unknown): boolean {
  return Array.isArray(coords) && coords.length > 0 && coords.every(validRing);
}

export function validateGeometry(
  geometry: unknown,
  tabel: TabelDigitasi,
): { ok: true; geometry: GeometriGeoJSON } | { ok: false; error: string } {
  if (!geometry || typeof geometry !== 'object') return { ok: false, error: 'Geometri tidak valid.' };
  const candidate = geometry as GeometriGeoJSON;
  if (tabel === 'gis_pipa') {
    if (candidate.type !== 'LineString' || !validLine(candidate.coordinates)) {
      return { ok: false, error: 'Pipa harus berupa garis dengan minimal dua titik koordinat yang valid.' };
    }
    return { ok: true, geometry: candidate };
  }
  if (tabel === 'gis_aksesoris') {
    if (candidate.type !== 'Point' || !finitePosition(candidate.coordinates)) {
      return { ok: false, error: 'Aksesoris harus berupa satu titik koordinat yang valid.' };
    }
    return { ok: true, geometry: candidate };
  }
  if (candidate.type === 'Polygon' && validPolygonCoordinates(candidate.coordinates)) {
    return { ok: true, geometry: { type: 'MultiPolygon', coordinates: [candidate.coordinates] } };
  }
  if (
    candidate.type === 'MultiPolygon' &&
    Array.isArray(candidate.coordinates) &&
    candidate.coordinates.length > 0 &&
    candidate.coordinates.every(validPolygonCoordinates)
  ) {
    return { ok: true, geometry: candidate };
  }
  return { ok: false, error: 'Area harus berupa poligon dengan cincin tertutup dan koordinat yang valid.' };
}

function angka(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = typeof value === 'string' ? Number(value.trim().replace(',', '.')) : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function normalizeProperties(tabel: TabelDigitasi, input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const source = input as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of STRING_FIELDS[tabel]) {
    const value = source[key];
    if (typeof value === 'string' || typeof value === 'number') {
      const text = String(value).trim();
      if (text) result[key] = text.slice(0, key === 'nama' ? 200 : key.startsWith('nama_') ? 255 : 120);
    }
  }
  for (const key of NUMBER_FIELDS[tabel]) {
    const value = angka(source[key]);
    if (value !== undefined) result[key] = value;
  }
  if (tabel === 'gis_area') {
    if (typeof source.jenis === 'string' && JENIS_AREA.includes(source.jenis as JenisArea)) {
      result.jenis = source.jenis;
    } else {
      delete result.jenis;
    }
    if (source.atribut && typeof source.atribut === 'object' && !Array.isArray(source.atribut)) {
      result.atribut = source.atribut;
    }
  } else if (tabel === 'gis_pipa' && source.spam !== undefined) {
    result.atribut = { spam: String(source.spam).trim().slice(0, 100) };
  } else if (tabel === 'gis_aksesoris') {
    if (source.atribut && typeof source.atribut === 'object' && !Array.isArray(source.atribut)) {
      result.atribut = source.atribut;
    }
    delete result.diameter_mm;
    if (source.diameter_mm !== undefined) {
      result.atribut = { ...((result.atribut as object) || {}), diameter_mm: angka(source.diameter_mm) };
      if ((result.atribut as Record<string, unknown>).diameter_mm === undefined) {
        delete (result.atribut as Record<string, unknown>).diameter_mm;
      }
    }
  }
  const atribut = { ...((result.atribut as Record<string, unknown>) ?? {}) };
  for (const key of ['referensi_aset', 'status_aset', 'pemeliharaan', 'dma', 'meter_induk', 'nomor_seri']) {
    if (typeof source[key] === 'string')
      atribut[key] = source[key].trim().slice(0, key === 'pemeliharaan' ? 2000 : 120) || null;
  }
  for (const key of ['kedalaman_cm', 'elevasi_m']) {
    if (source[key] !== undefined) atribut[key] = angka(source[key]) ?? null;
  }
  if (Object.keys(atribut).length) result.atribut = atribut;
  return result;
}

// Kolom yang dikosongkan berbeda dari kolom yang tidak dikirim.
export function patchDigitasi(tabel: TabelDigitasi, input: Record<string, unknown>) {
  const p = normalizeProperties(tabel, input);
  const optional = {
    gis_area: ['valve_id', 'bak_id', 'kode_wilayah', 'kode_kecamatan', 'kode', 'spam', 'warna'],
    gis_pipa: ['tekanan_bar', 'tahun_pasang', 'zona_dma', 'sumber_air'],
    gis_aksesoris: ['tipe'],
  };
  for (const k of optional[tabel]) if (input[k] === null || input[k] === '') p[k] = null;
  if (tabel === 'gis_aksesoris' && (input.diameter_mm === null || input.diameter_mm === '')) {
    p.atribut = { ...(p.atribut as object), diameter_mm: null };
  }
  return p;
}

export function mapImportProperties(input: unknown): {
  jenis: JenisArea;
  nama: string;
  kode?: string;
  atribut: Record<string, unknown>;
} {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const lookup = new Map(
    Object.entries(source).map(([key, value]) => [key.toLowerCase().replace(/[_\s]/g, ''), value]),
  );
  const namaKey = IMPORT_NAMA.map((key) => key.replace(/[_\s]/g, '')).find((key) => lookup.has(key));
  const kodeKey = IMPORT_KODE.map((key) => key.replace(/[_\s]/g, '')).find((key) => lookup.has(key));
  const nama =
    String(namaKey ? (lookup.get(namaKey) ?? '') : '')
      .trim()
      .slice(0, 200) || 'Area impor';
  const kode =
    String(kodeKey ? (lookup.get(kodeKey) ?? '') : '')
      .trim()
      .slice(0, 50) || undefined;
  const consumed = new Set([...IMPORT_NAMA, ...IMPORT_KODE].map((key) => key.replace(/[_\s]/g, '')));
  const atribut = Object.fromEntries(
    Object.entries(source).filter(([key]) => !consumed.has(key.toLowerCase().replace(/[_\s]/g, ''))),
  );
  return { jenis: JENIS_AREA[0], nama, kode, atribut };
}
