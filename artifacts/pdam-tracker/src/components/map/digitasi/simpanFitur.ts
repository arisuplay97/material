import { toast } from 'sonner';
import { validateGeometry, type TabelDigitasi } from '@/lib/digitasi';
import type { Fitur, Kandidat } from '@/lib/topologiDigitasi';
import { formatLuas, formatKeliling } from './Bentuk';
function metrikAreaTersimpan(result: any) {
  const properties = result?.feature?.properties;
  if (properties?.luas_m2 == null || properties?.keliling_m == null) return null;
  const luas = Number(properties.luas_m2);
  const keliling = Number(properties.keliling_m);
  if (!Number.isFinite(luas) || !Number.isFinite(keliling)) return null;
  return `${formatLuas(luas)} · ${formatKeliling(keliling)}`;
}

export async function simpanFitur({
  formFeature,
  formTable,
  form,
  hindariTumpang,
  pilihan,
  simpul,
  snapshot,
  kirim,
}: {
  formFeature: Fitur;
  formTable: TabelDigitasi;
  form: Record<string, unknown>;
  hindariTumpang: boolean;
  pilihan: Kandidat[];
  simpul: boolean;
  snapshot: (id: string | number) => Fitur | undefined;
  kirim: (body: Record<string, unknown>) => Promise<any>;
}) {
  let ok;
  if (formFeature.properties?._tabel) {
    const drawIds: Array<string | number> = formFeature.properties._drawIds || [];
    const snapshots = drawIds.map((id) => snapshot(id)).filter((item): item is Fitur => !!item);
    const geometry =
      snapshots.length === 0
        ? undefined
        : formFeature.geometry?.type === 'MultiPolygon'
          ? { type: 'MultiPolygon', coordinates: snapshots.map((snapshot: any) => snapshot.geometry.coordinates) }
          : snapshots[0].geometry;
    if (drawIds.length !== snapshots.length) {
      toast.error('Bentuk belum lengkap. Muat ulang dan pilih objek kembali.');
      return;
    }
    const berubah =
      geometry && JSON.stringify(geometry.coordinates) !== JSON.stringify(formFeature.geometry?.coordinates);
    ok = await kirim({
      aksi: 'ubah',
      tabel: formTable,
      id: formFeature.properties.id,
      ...(berubah ? { geometry } : {}),
      properties: form,
      diubah_pada: formFeature.properties.diubah_pada,
      ...(formTable === 'gis_area' ? { hindari_tumpang: hindariTumpang } : {}),
    });
    if (!ok) return;
  } else {
    const checked = validateGeometry(formFeature.geometry, formTable);
    if (checked.ok === false) {
      toast.error(checked.error);
      return;
    }
    ok = await kirim({
      aksi: pilihan.length ? 'sambung' : 'tambah',
      tabel: simpul ? 'gis_pipa' : formTable,
      ...(pilihan.length ? { pipa: pilihan.map(({ id, versi }) => ({ id, versi })) } : {}),
      geometry: checked.geometry,
      properties: form,
      ...(formTable === 'gis_area' ? { hindari_tumpang: hindariTumpang } : {}),
    });
    if (!ok) return;
  }
  if (pilihan.length) {
    const n = ok.ruas_baru.length;
    toast.success(n ? 'Sambungan tersimpan. ' + n + ' ruas baru.' : 'Titik tersimpan di ujung pipa.');
    return true;
  }
  const pesan = [formFeature.properties?._tabel ? 'Perubahan tersimpan.' : 'Objek baru tersimpan.'];
  if (formTable === 'gis_area') {
    const luas = metrikAreaTersimpan(ok);
    if (luas) pesan.push(luas + '.');
    if (ok.jumlah_pelanggan != null)
      pesan.push(Number(ok.jumlah_pelanggan).toLocaleString('id-ID') + ' pelanggan di dalam area.');
    if (Number(ok.clipped_m2) > 0)
      pesan.push(
        Number(ok.clipped_m2).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' m² tumpang tindih dipangkas.',
      );
  }
  toast.success(pesan.join(' '));
  return true;
}
