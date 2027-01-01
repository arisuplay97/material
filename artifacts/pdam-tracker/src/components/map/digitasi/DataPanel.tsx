import type { Pelanggan } from '@/types/pdam';
import { useMemo, useState } from 'react';
import { Upload, FileJson, FileArchive, ArrowDownToLine } from 'lucide-react';
import { toast } from 'sonner';
import type { Fitur } from '@/lib/topologiDigitasi';
import type { DigitasiPanelProps } from '../DigitasiPanel';
import { mapDbfFieldNames } from '@/lib/dbf-fields';
import { generateAreaKml } from '@/lib/kml';
const JENIS = ['zona', 'wilayah', 'kecamatan', 'spam', 'aset'];
const EPSG_4326 =
  'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';

function tanggalNama() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function unduh(blob: Blob, nama: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nama;
  link.click();
  URL.revokeObjectURL(url);
}

function daftarFitur(parsed: any): Fitur[] {
  if (Array.isArray(parsed)) return parsed.flatMap(daftarFitur);
  if (parsed?.type === 'FeatureCollection') return parsed.features || [];
  if (parsed?.type === 'Feature') return [parsed];
  return [];
}

function namaBerkas(value: string) {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'semua'
  );
}

function nilaiEkspor(value: unknown) {
  if (value == null) return '';
  if (Array.isArray(value) || (typeof value === 'object' && !(value instanceof Date))) return JSON.stringify(value);
  return String(value);
}

function nilaiDbf(value: unknown) {
  if (value == null) return '';
  if (Array.isArray(value) || (typeof value === 'object' && !(value instanceof Date))) return JSON.stringify(value);
  return value instanceof Date ? value.toISOString() : value;
}

function csvCell(value: unknown) {
  const text = nilaiEkspor(value);
  const safeText = typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

export function DataPanel({
  features,
  pelanggan,
  customerFilterLabel,
  onReload,
  busy,
  setBusy,
}: Pick<DigitasiPanelProps, 'features' | 'pelanggan' | 'customerFilterLabel' | 'onReload'> & {
  busy: boolean;
  setBusy: (v: boolean) => void;
}) {
  const [pilihJenis, setPilihJenis] = useState('semua');
  const [importPreview, setImportPreview] = useState<Fitur[]>([]);
  const [importJenis, setImportJenis] = useState('zona');
  const [outsideLombok, setOutsideLombok] = useState(false);
  const areaFeatures = useMemo(
    () =>
      features.filter(
        (feature) =>
          feature.properties?._tabel === 'gis_area' &&
          (pilihJenis === 'semua' || feature.properties?.jenis === pilihJenis),
      ),
    [features, pilihJenis],
  );
  const pelangganLayakEkspor = useMemo(
    () =>
      pelanggan.filter(
        (item) =>
          Number.isFinite(item.latitude) &&
          Number.isFinite(item.longitude) &&
          Math.abs(item.latitude) <= 90 &&
          Math.abs(item.longitude) <= 180,
      ),
    [pelanggan],
  );
  const eksporPelanggan = async (format: 'geojson' | 'shp' | 'csv') => {
    if (!pelangganLayakEkspor.length) {
      toast.error('Tidak ada pelanggan dengan koordinat yang dapat diunduh.');
      return;
    }
    const dasarNama = `pelanggan_${namaBerkas(customerFilterLabel)}_${tanggalNama()}`;
    const kolom = Array.from(new Set(pelangganLayakEkspor.flatMap((item) => Object.keys(item))));
    if (format === 'csv') {
      const kolomCsv = ['latitude', 'longitude', ...kolom.filter((key) => key !== 'latitude' && key !== 'longitude')];
      const header = kolomCsv.map((key) => (key === 'latitude' ? 'lat' : key === 'longitude' ? 'lng' : key));
      const rows = pelangganLayakEkspor.map((item) =>
        kolomCsv.map((key) => csvCell(item[key as keyof Pelanggan])).join(','),
      );
      const csv = `\uFEFF${[header.map(csvCell).join(','), ...rows].join('\r\n')}`;
      unduh(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${dasarNama}.csv`);
      return;
    }

    const collection = {
      type: 'FeatureCollection' as const,
      features: pelangganLayakEkspor.map((item) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [item.longitude, item.latitude] },
        properties: { ...item },
      })),
    };
    if (format === 'geojson') {
      unduh(new Blob([JSON.stringify(collection, null, 2)], { type: 'application/geo+json' }), `${dasarNama}.geojson`);
      return;
    }

    try {
      const shpwrite = await import('@mapbox/shp-write');
      const fieldNames = mapDbfFieldNames(kolom);
      const featuresShp = collection.features.map((feature) => ({
        ...feature,
        properties: Object.fromEntries(
          Object.entries(feature.properties).map(([key, value]) => [
            fieldNames.get(key) || key.slice(0, 10),
            nilaiDbf(value),
          ]),
        ),
      }));
      const shpBlob = await shpwrite.zip(
        {
          ...collection,
          features: featuresShp,
        } as any,
        {
          folder: 'pelanggan',
          filename: dasarNama,
          outputType: 'blob',
          compression: 'STORE',
          prj: EPSG_4326,
          types: { point: dasarNama },
        },
      );
      const pemetaan = [...fieldNames.entries()].filter(([asal, dbf]) => asal !== dbf);
      if (pemetaan.length) {
        const JSZip = (await import('jszip')).default;
        const zip = await JSZip.loadAsync(shpBlob as Blob);
        zip.file(
          'README_field_map.txt',
          `Peta nama kolom DBF untuk ${dasarNama}\n\nNama DBF\tKolom sumber\n${pemetaan.map(([asal, dbf]) => `${dbf}\t${asal}`).join('\n')}\n`,
        );
        unduh(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), `${dasarNama}.zip`);
      } else {
        unduh(shpBlob as Blob, `${dasarNama}.zip`);
      }
    } catch {
      toast.error('Berkas SHP pelanggan gagal dibuat.');
    }
  };

  const ekspor = async (format: 'geojson' | 'shp' | 'kml'): Promise<void> => {
    if (!areaFeatures.length) {
      toast.error('Belum ada area untuk diunduh.');
      return;
    }
    const collection = {
      type: 'FeatureCollection' as const,
      features: areaFeatures.map((feature) => ({
        ...feature,
        properties: Object.fromEntries(
          Object.entries(feature.properties || {}).filter(([key]) => !key.startsWith('_')),
        ),
      })),
    };
    const jenisNama = pilihJenis === 'semua' ? 'semua' : pilihJenis;
    if (format === 'kml') {
      const kml = generateAreaKml(collection.features as any, `Area ${jenisNama}`);
      unduh(
        new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }),
        `area_${jenisNama}_${tanggalNama()}.kml`,
      );
      return;
    }
    if (format === 'geojson') {
      unduh(
        new Blob([JSON.stringify(collection, null, 2)], { type: 'application/geo+json' }),
        `area_${jenisNama}_${tanggalNama()}.geojson`,
      );
      return;
    }
    try {
      const shpwrite = await import('@mapbox/shp-write');
      const blob = await shpwrite.zip(collection as any, {
        folder: 'area',
        filename: `area_${jenisNama}_${tanggalNama()}`,
        outputType: 'blob',
        compression: 'STORE',
        prj: EPSG_4326,
        types: { polygon: 'area', multipolygon: 'area' },
      });
      unduh(blob as Blob, `area_${jenisNama}_${tanggalNama()}.zip`);
    } catch {
      toast.error('Berkas SHP gagal dibuat.');
    }
  };

  const pratinjauArea = async (file?: File): Promise<void> => {
    if (!file) return;
    setImportPreview([]);
    try {
      let parsed: any;
      if (/\.zip$/i.test(file.name)) {
        const shpjs = (await import('shpjs')).default;
        parsed = await shpjs(await file.arrayBuffer());
      } else if (/\.kml$/i.test(file.name)) {
        const { kml } = await import('@tmcw/togeojson');
        const document = new DOMParser().parseFromString(await file.text(), 'application/xml');
        if (document.querySelector('parsererror')) throw new Error('KML tidak valid.');
        parsed = kml(document, { skipNullGeometry: true });
      } else {
        parsed = JSON.parse(await file.text());
        const crs = parsed?.crs;
        const crsName =
          typeof crs === 'string'
            ? crs
            : [crs?.properties?.name, crs?.properties?.href, crs?.properties?.code]
                .filter((value) => value !== undefined && value !== null)
                .join(' ');
        if (crsName && String(crsName).trim() !== '4326' && !/(?:EPSG(?:::?|\/)4326|CRS84)/i.test(String(crsName))) {
          toast.error(`CRS ${String(crsName)} tidak didukung. Ekspor ulang berkas ke EPSG:4326 sebelum mengunggah.`);
          return;
        }
      }
      const parsedFeatures = daftarFitur(parsed);
      if (parsedFeatures.length === 0) {
        toast.error('Berkas tidak berisi fitur poligon.');
        return;
      }
      const polygons = parsedFeatures.filter(
        (feature) => feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon',
      );
      if (!polygons.length) {
        toast.error('Berkas harus berisi poligon.');
        return;
      }
      const planar = (v: any): any => (Array.isArray(v) && typeof v[0] === 'number' ? v.slice(0, 2) : v.map(planar));
      const mapped = polygons.map((feature) => ({
        ...feature,
        geometry: { type: feature.geometry.type, coordinates: planar(feature.geometry.coordinates) },
        properties: feature.properties || {},
      }));
      const coords = mapped.flatMap((feature) => {
        const geometry = feature.geometry;
        const polygonsInFeature = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        return polygonsInFeature.flat(2);
      });
      setOutsideLombok(
        coords.some((point: any) => point[0] < 115.8 || point[0] > 116.8 || point[1] < -9.1 || point[1] > -8.1),
      );
      setImportPreview(mapped);

      toast.success(`${mapped.length.toLocaleString('id-ID')} poligon siap ditinjau.`);
    } catch {
      toast.error('Berkas tidak dapat dibaca. Gunakan KML, GeoJSON EPSG:4326, atau ZIP SHP dengan berkas .prj.');
    }
  };

  const unggahSHP = async () => {
    if (!importPreview.length) return;
    let tersimpan = 0;
    setBusy(true);
    try {
      for (let i = 0; i < importPreview.length; i += 2000) {
        const chunk = importPreview.slice(i, i + 2000);
        const response = await fetch('/api/gis/edit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ aksi: 'impor', tabel: 'gis_area', jenis: importJenis, features: chunk }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Impor area gagal.');
        tersimpan += chunk.length;
      }
      toast.success(`${importPreview.length.toLocaleString('id-ID')} poligon berhasil diunggah.`);
      setImportPreview([]);
      await onReload();
    } catch (error) {
      if (tersimpan) {
        setImportPreview(importPreview.slice(tersimpan));
        toast.info(tersimpan + ' poligon sudah tersimpan. Periksa sisa data sebelum melanjutkan.');
        await onReload();
      }
      toast.error(error instanceof Error ? error.message : 'Impor area gagal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">Data area</span>
          <select
            value={pilihJenis}
            onChange={(event) => setPilihJenis(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
          >
            <option value="semua">Semua jenis</option>
            {JENIS.map((jenis) => (
              <option key={jenis} value={jenis}>
                {jenis}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void ekspor('geojson')}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
          >
            <FileJson className="h-3.5 w-3.5" /> GeoJSON
          </button>
          <button
            type="button"
            onClick={() => void ekspor('shp')}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" /> SHP
          </button>
          <button
            type="button"
            onClick={() => void ekspor('kml')}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
          >
            KML
          </button>
        </div>
        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-2 py-2 text-[11px] font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700">
          <Upload className="h-3.5 w-3.5" /> Unggah area · SHP / GeoJSON / KML
          <input
            type="file"
            accept=".zip,.geojson,.json,.kml,application/zip,application/geo+json,application/json,application/vnd.google-earth.kml+xml"
            className="hidden"
            onChange={(event) => void pratinjauArea(event.target.files?.[0])}
          />
        </label>
        {importPreview.length > 0 ? (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
              <FileArchive className="h-3.5 w-3.5" /> {importPreview.length.toLocaleString('id-ID')} poligon siap
              diimpor
            </div>
            <select
              value={importJenis}
              onChange={(event) => setImportJenis(event.target.value)}
              className="w-full rounded-md border border-amber-200 bg-white px-2 py-1.5 text-xs"
            >
              {JENIS.map((jenis) => (
                <option key={jenis} value={jenis}>
                  {jenis}
                </option>
              ))}
            </select>
            {outsideLombok ? (
              <p className="text-[10px] leading-relaxed text-amber-800">
                Perhatian: sebagian poligon berada di luar perkiraan wilayah Lombok.
              </p>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void unggahSHP()}
              className="w-full rounded-md bg-amber-700 px-2 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              Impor ke GIS bersama
            </button>
          </div>
        ) : null}
      </div>
      <div className="space-y-2 rounded-lg border border-slate-100 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-700">Unduh pelanggan</div>
            <p className="mt-0.5 truncate text-[10px] text-slate-500" title={customerFilterLabel}>
              Filter: {customerFilterLabel}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
            {pelangganLayakEkspor.length.toLocaleString('id-ID')}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!pelangganLayakEkspor.length}
            title={`Unduh GeoJSON (${pelangganLayakEkspor.length} pelanggan)`}
            onClick={() => void eksporPelanggan('geojson')}
            className="flex items-center justify-center gap-1 rounded-lg bg-white px-2 py-2 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON {pelangganLayakEkspor.length.toLocaleString('id-ID')}
          </button>
          <button
            type="button"
            disabled={!pelangganLayakEkspor.length}
            title={`Unduh SHP (${pelangganLayakEkspor.length} pelanggan)`}
            onClick={() => void eksporPelanggan('shp')}
            className="flex items-center justify-center gap-1 rounded-lg bg-white px-2 py-2 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            SHP {pelangganLayakEkspor.length.toLocaleString('id-ID')}
          </button>
          <button
            type="button"
            disabled={!pelangganLayakEkspor.length}
            title={`Unduh CSV (${pelangganLayakEkspor.length} pelanggan)`}
            onClick={() => void eksporPelanggan('csv')}
            className="flex items-center justify-center gap-1 rounded-lg bg-white px-2 py-2 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            CSV {pelangganLayakEkspor.length.toLocaleString('id-ID')}
          </button>
        </div>
        <p className="text-[10px] leading-relaxed text-slate-500">
          Semua format memuat {pelangganLayakEkspor.length.toLocaleString('id-ID')} pelanggan yang sesuai filter
          wilayah/kecamatan aktif.
        </p>
      </div>
    </div>
  );
}
