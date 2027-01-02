import { idbGet, idbSet } from '@/services/indexedDbStorage';

const KUNCI = 'jaringan_cloud_cache_v1';

interface Simpanan {
  signature: string;
  json: unknown;
}

// Salinan di memori: selama jaringan tidak berubah, objek yang sama dikembalikan sehingga peta tidak digambar ulang.
let diMemori: Simpanan | null = null;

/**
 * Memuat jaringan pipa dari server. Tanda perubahan diperiksa lebih dulu; seluruh jaringan
 * hanya ditarik bila tanda itu berbeda dari salinan di perangkat. Mengembalikan null bila server tidak menjawab.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function muatJaringanCloud(): Promise<any | null> {
  let tanda = '';
  try {
    const res = await fetch(`/api/gis/pipa?meta=1&t=${Date.now()}`);
    if (!res.ok) return null;
    const meta = await res.json();
    // Server lama mengabaikan ?meta=1 dan langsung mengirim seluruh jaringan.
    if (meta && Array.isArray(meta.features)) return meta;
    tanda = typeof meta?.signature === 'string' ? meta.signature : '';
  } catch {
    return null;
  }

  if (tanda) {
    if (diMemori?.signature === tanda) return diMemori.json;
    const simpanan = await idbGet<Simpanan>(KUNCI).catch(() => null);
    if (simpanan && simpanan.signature === tanda && simpanan.json) {
      diMemori = simpanan;
      return simpanan.json;
    }
  }

  const res = await fetch(`/api/gis/pipa?t=${Date.now()}`);
  if (!res.ok) return null;
  const json = await res.json();
  if (json && typeof json.signature === 'string' && json.signature && Array.isArray(json.features) && json.features.length > 0) {
    diMemori = { signature: json.signature, json };
    // Kegagalan cache lokal tidak boleh membatalkan data server yang sudah valid.
    void idbSet(KUNCI, diMemori).catch((err) => console.warn('Cache jaringan tidak tersimpan', err));
  }
  return json;
}
