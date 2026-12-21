import { useEffect, useMemo, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { Activity, Download, Printer, Search, ShieldAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Pelanggan } from '@/types/pdam';
import { pelangganDalamArea } from '@/lib/pelangganArea';
import {
  analisisPipaPutus,
  analisisValveDitutup,
  bangunGrafJaringan,
  cariAreaTerdampak,
  type FiturJaringan,
  type HasilAnalisisJaringan,
} from '@/lib/analisisJaringan';

type ModePilih = 'valve' | 'pipa';

interface PilihanAnalisis {
  hasil: HasilAnalisisJaringan;
  nama: string;
}

interface ImpactAnalysisPanelProps {
  open: boolean;
  map: MapLibreMap | null;
  features: FiturJaringan[];
  customers: Pelanggan[];
  customerPipeIds: Map<string, string>;
  onClose: () => void;
  onPrint: (title: string) => void;
}

const featureCollection = (features: FiturJaringan[]) => ({
  type: 'FeatureCollection' as const,
  features: features as any[],
});

function idPipa(feature: FiturJaringan, index: number) {
  const props = feature.properties ?? {};
  return String(props.id ?? props.kode_pipa ?? props.kode ?? feature.id ?? `fitur-${index + 1}`);
}

function namaPipa(feature: FiturJaringan, index: number) {
  const props = feature.properties ?? {};
  const kode = teks(props.kode_pipa ?? props.kode ?? props.kd_pipa ?? props.id_pipa);
  const nama = teks(props.nama_jalur ?? props.nama_pipa ?? props.nama ?? props.name);
  if (kode && nama && kode.toLowerCase() !== nama.toLowerCase()) return `${kode} (${nama})`;
  return kode || nama || `Pipa #${idPipa(feature, index)}`;
}

function idValve(feature: FiturJaringan, index: number) {
  const props = feature.properties ?? {};
  return String(props.kode_aksesoris ?? props.id ?? props.kode ?? props.nama_aksesoris ?? `titik-${index + 1}`);
}

function kategoriTitik(feature: FiturJaringan) {
  const props = feature.properties ?? {};
  return [
    props.kategori,
    props._kat,
    props.jenis,
    props.tipe,
    props.nama_aksesoris,
  ].map((value) => String(value ?? '').toLowerCase()).join(' ');
}

function titikValve(feature: FiturJaringan) {
  const kategori = kategoriTitik(feature);
  return kategori.includes('valve') || kategori.includes('katup');
}

function teks(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function daftarTerbatas<T>(items: T[], label: (item: T) => string = (item) => String(item)) {
  const values = items.slice(0, 10).map(label);
  if (items.length > 10) values.push(`+${items.length - 10} lainnya`);
  return values;
}

function daftarSama(a: string[], b: string[]) {
  return a.length === b.length && a.every((value) => b.includes(value));
}

function simpanCsv(rows: Pelanggan[], pipeIds: Map<string, string>, pipeNames: Map<string, string>) {
  const headers = ['kode_pelanggan', 'nama_pelanggan', 'alamat', 'kode_kecamatan', 'kode_wilayah', 'nama_wilayah', 'id_pipa', 'nama_pipa'];
  const cell = (value: unknown) => {
    const text = String(value ?? '').replace(/[\r\n]+/g, ' ');
    const safeText = /^[\t=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };
  const content = `\uFEFF${headers.join(',')}\r\n${rows.map((row) => {
    const pipeId = pipeIds.get(row.kode_pelanggan);
    return [
      row.kode_pelanggan,
      row.nama_pelanggan,
      row.alamat,
      row.kode_kecamatan,
      row.kode_wilayah,
      row.nama_wilayah,
      pipeId,
      pipeId ? pipeNames.get(pipeId) ?? `Pipa #${pipeId}` : '',
    ].map(cell).join(',');
  }).join('\r\n')}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pelanggan_terdampak.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function simpanCsvPelangganDalamArea(rows: Pelanggan[]) {
  const headers = ['kode_pelanggan', 'nama_pelanggan', 'alamat', 'kode_kecamatan', 'kode_wilayah', 'nama_wilayah', 'golongan', 'status_sambungan', 'latitude', 'longitude'];
  const cell = (value: unknown) => {
    const text = String(value ?? '').replace(/[\r\n]+/g, ' ');
    const safeText = /^[\t=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };
  const content = `\uFEFF${headers.join(',')}\r\n${rows.map((row) => headers.map((field) => cell((row as any)[field])).join(',')).join('\r\n')}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pelanggan_dalam_area.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ImpactAnalysisPanel({
  open,
  map,
  features,
  customers,
  customerPipeIds,
  onClose,
  onPrint,
}: ImpactAnalysisPanelProps) {
  const [mode, setMode] = useState<ModePilih | null>(null);
  const [selection, setSelection] = useState<PilihanAnalisis | null>(null);
  const graph = useMemo(() => {
    const pipes = features.filter((feature) =>
      feature.geometry?.type === 'LineString' || feature.geometry?.type === 'MultiLineString');
    const points = features.filter((feature) => feature.geometry?.type === 'Point');
    return bangunGrafJaringan(pipes, points);
  }, [features]);
  const pipeNames = useMemo(() => new Map(
    features
      .filter((feature) => feature.geometry?.type === 'LineString' || feature.geometry?.type === 'MultiLineString')
      .map((feature, index) => [idPipa(feature, index), namaPipa(feature, index)] as const),
  ), [features]);

  const impactedAreas = useMemo(() => selection
    ? cariAreaTerdampak(features, selection.hasil.pipaTerdampak)
    : [], [features, selection]);
  const customersInImpactedAreas = useMemo(() => {
    const unique = new Map<string, Pelanggan>();
    const byArea = impactedAreas.map((area) => {
      const inside = pelangganDalamArea(area.geometry, customers);
      inside.forEach((customer) => {
        const key = customer.kode_pelanggan || customer.id || `${customer.longitude}:${customer.latitude}`;
        unique.set(key, customer);
      });
      return { area, count: inside.length };
    });
    return { byArea, unique: [...unique.values()] };
  }, [impactedAreas, customers]);
  const impactedCustomers = useMemo(() => {
    if (!selection) return [];
    const pipes = new Set(selection.hasil.pipaTerdampak);
    return customers.filter((customer) => pipes.has(customerPipeIds.get(customer.kode_pelanggan) ?? ''));
  }, [customers, customerPipeIds, selection]);
  const pipeDisplayName = (id: string) => pipeNames.get(id) ?? `Pipa #${id}`;
  const formatReason = (reason: string) => reason.replace(
    /\bPipa\s+([^\s.,;:]+)/g,
    (_match, id: string) => `Pipa ${pipeDisplayName(id)}`,
  );
  const countByDistrict = useMemo(() => {
    const counts = new Map<string, number>();
    for (const customer of impactedCustomers) {
      const key = `Kecamatan ${customer.kode_kecamatan || '—'}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [impactedCustomers]);
  const countByRegion = useMemo(() => {
    const counts = new Map<string, number>();
    for (const customer of impactedCustomers) {
      const key = customer.nama_wilayah || customer.kode_wilayah || 'Wilayah tidak diketahui';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [impactedCustomers]);

  const affectedPipes = useMemo(() => {
    const affected = new Set(selection?.hasil.pipaTerdampak ?? []);
    return features.filter((feature, index) =>
      affected.has(idPipa(feature, index))
      && (feature.geometry?.type === 'LineString' || feature.geometry?.type === 'MultiLineString'));
  }, [features, selection]);
  const affectedValves = useMemo(() => {
    const affected = new Set(selection?.hasil.valveDitutup.map((valve) => valve.id) ?? []);
    return features.filter((feature, index) =>
      affected.has(idValve(feature, index)) && feature.geometry?.type === 'Point');
  }, [features, selection]);

  useEffect(() => {
    if (!map) return;
    const pipes = selection ? affectedPipes : [];
    const valves = selection ? affectedValves : [];
    const pipeData = featureCollection(pipes);
    const valveData = featureCollection(valves);
    const apply = () => {
      if (!map.isStyleLoaded()) return;
      const pipeSource = map.getSource('pdam-dampak-pipa') as GeoJSONSource | undefined;
      if (pipeSource) pipeSource.setData(pipeData as any);
      else map.addSource('pdam-dampak-pipa', { type: 'geojson', data: pipeData as any });
      if (!map.getLayer('pdam-dampak-pipa-line')) {
        map.addLayer({
          id: 'pdam-dampak-pipa-line',
          type: 'line',
          source: 'pdam-dampak-pipa',
          paint: {
            'line-color': '#dc2626',
            'line-width': 6,
            'line-opacity': 0.95,
            'line-blur': 0.6,
          },
        });
      }

      const valveSource = map.getSource('pdam-dampak-valve') as GeoJSONSource | undefined;
      if (valveSource) valveSource.setData(valveData as any);
      else map.addSource('pdam-dampak-valve', { type: 'geojson', data: valveData as any });
      if (!map.getLayer('pdam-dampak-valve-circle')) {
        map.addLayer({
          id: 'pdam-dampak-valve-circle',
          type: 'circle',
          source: 'pdam-dampak-valve',
          paint: {
            'circle-radius': 11,
            'circle-color': '#f59e0b',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 3,
          },
        });
      }
    };
    const remove = () => {
      if (!map.isStyleLoaded()) return;
      if (map.getLayer('pdam-dampak-valve-circle')) map.removeLayer('pdam-dampak-valve-circle');
      if (map.getLayer('pdam-dampak-pipa-line')) map.removeLayer('pdam-dampak-pipa-line');
      if (map.getSource('pdam-dampak-valve')) map.removeSource('pdam-dampak-valve');
      if (map.getSource('pdam-dampak-pipa')) map.removeSource('pdam-dampak-pipa');
    };
    map.on('style.load', apply);
    map.on('load', apply);
    if (map.isStyleLoaded()) apply();
    return () => {
      map.off('style.load', apply);
      map.off('load', apply);
      remove();
    };
  }, [map, selection, affectedPipes, affectedValves]);

  useEffect(() => {
    if (!open || !map || !mode) return;
    const layerId = mode === 'valve' ? 'pdam-qgis-valves-circle' : 'pdam-qgis-pipes-line';
    const pick = (event: MapMouseEvent) => {
      if (!map.getLayer(layerId)) {
        toast.error('Layer pipa atau aksesoris belum tersedia.');
        return;
      }
      const found = map.queryRenderedFeatures(event.point, { layers: [layerId] });
      const feature = found.find((item) => mode === 'valve'
        ? titikValve(item as unknown as FiturJaringan)
        : true) as unknown as FiturJaringan | undefined;
      if (!feature) {
        toast.error(mode === 'valve' ? 'Pilih titik valve pada peta.' : 'Pilih garis pipa pada peta.');
        return;
      }
      const featureId = mode === 'valve'
        ? idValve(feature, 0)
        : idPipa(feature, 0);
      const props = feature.properties ?? {};
      const name = teks(mode === 'valve'
        ? props.nama_aksesoris ?? props.kode_aksesoris ?? featureId
        : namaPipa(feature, 0));
      const result = mode === 'valve'
        ? analisisValveDitutup(graph, featureId)
        : analisisPipaPutus(graph, featureId, [event.lngLat.lng, event.lngLat.lat]);
      setSelection({ hasil: result, nama: name || featureId });
      setMode(null);
    };
    map.getCanvas().style.cursor = 'crosshair';
    map.getContainer().dataset.kursorAlat = 'gambar';
    map.on('click', pick);
    return () => {
      map.off('click', pick);
      map.getCanvas().style.cursor = '';
      delete map.getContainer().dataset.kursorAlat;
    };
  }, [graph, map, mode, open]);

  if (!open) return null;

  const result = selection?.hasil;
  const title = selection ? `Analisis Terdampak – ${selection.nama}` : '';
  const pipaTerdampak = result?.pipaTerdampak.map(pipeDisplayName) ?? [];
  const ruasTerisolasi = result?.ruasAreaIsolasi.map(pipeDisplayName) ?? [];
  const bagianIsolasiSama = result ? daftarSama(result.pipaTerdampak, result.ruasAreaIsolasi) : false;
  const alasan = result ? daftarTerbatas(result.alasan, formatReason) : [];
  const impactedAreaNames = customersInImpactedAreas.byArea.map(({ area, count }) => (
    `${teks(area.properties?.nama ?? area.properties?.kode ?? area.properties?.id)} · ${count.toLocaleString('id-ID')} pelanggan di dalam`
  ));

  return (
    <section
      aria-label="Analisis terdampak"
      className="absolute left-[4.5rem] top-28 z-[55] hidden w-[min(20rem,calc(100vw-6rem))] max-h-[calc(100vh-13rem)] flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/95 shadow-xl shadow-slate-900/15 backdrop-blur-xl lg:flex"
    >
      <header className="flex items-start justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Activity className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Analisis terdampak</h2>
            <p className="text-xs text-slate-500">Penelusuran jaringan tanpa mengubah data</p>
          </div>
        </div>
        <button type="button" aria-label="Tutup analisis" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex flex-col gap-3 overflow-y-auto p-4">
        <p className="text-xs leading-5 text-slate-600">
          Pilih jenis analisis, lalu pilih valve atau pipa pada peta.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => { setSelection(null); setMode('valve'); }}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${mode === 'valve' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'}`}
          >
            <Search className="h-4 w-4" /> Tutup valve
          </button>
          <button
            type="button"
            onClick={() => { setSelection(null); setMode('pipa'); }}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${mode === 'pipa' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'}`}
          >
            <Search className="h-4 w-4" /> Pipa putus
          </button>
        </div>
        {mode && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            Pilih {mode === 'valve' ? 'valve' : 'pipa'} di peta
            <button type="button" onClick={() => setMode(null)} className="ml-auto text-emerald-700 underline">Batal</button>
          </div>
        )}

        {result && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            {result.status !== 'ok' ? (
              <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{result.status === 'tanpa-sumber' ? 'Reservoir/sumber belum terhubung ke jaringan ini' : result.pesan}</span>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-[11px] text-slate-500">Pipa terdampak</div>
                    <div className="mt-1 text-lg font-semibold text-slate-900">{result.pipaTerdampak.length}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-[11px] text-slate-500">Panjang total</div>
                    <div className="mt-1 text-lg font-semibold text-slate-900">{result.totalKm.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km</div>
                  </div>
                </div>
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-slate-700">Daftar pipa terdampak</h3>
                  <p className="text-xs text-slate-600">
                    {pipaTerdampak.length ? daftarTerbatas(pipaTerdampak).join(', ') : 'Tidak ada pipa yang terisolasi.'}
                  </p>
                </div>
                {result.mode === 'pipa-putus' && !bagianIsolasiSama && (
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-slate-700">Ruas yang terisolasi valve</h3>
                    <p className="text-xs text-slate-600">
                      {ruasTerisolasi.length ? daftarTerbatas(ruasTerisolasi).join(', ') : 'Tidak ada bagian yang dibatasi valve.'}
                    </p>
                  </div>
                )}
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-slate-700">Valve yang perlu ditutup</h3>
                  {result.valveDitutup.length > 0
                    ? daftarTerbatas(result.valveDitutup, (valve) => valve.nama).map((label, index) => <p key={`${index}-${label}`} className="text-xs text-slate-600">{label}</p>)
                    : <p className="text-xs text-slate-500">Tidak ada valve tambahan.</p>}
                </div>
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-slate-700">Pelanggan terdampak · {impactedCustomers.length}</h3>
                  <p className="text-xs text-slate-500">
                    {countByDistrict.length ? daftarTerbatas(countByDistrict, ([name, count]) => `${name}: ${count}`).join(' · ') : 'Belum ada pelanggan yang terhubung ke pipa terdampak.'}
                  </p>
                  {countByRegion.length > 0 && (
                    <p className="text-xs text-slate-500">
                      {daftarTerbatas(countByRegion, ([name, count]) => `${name}: ${count}`).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-slate-700">Area terdampak · {impactedAreas.length}</h3>
                  <p className="text-xs text-slate-500">
                    {impactedAreas.length
                      ? daftarTerbatas(impactedAreaNames).join(', ')
                      : 'Tidak ada area yang berpotongan dengan pipa terdampak.'}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
                  <h3 className="text-xs font-semibold text-emerald-900">
                    Pelanggan di dalam area terdampak: {customersInImpactedAreas.unique.length.toLocaleString('id-ID')} (unik)
                  </h3>
                  <p className="mt-1 text-[10px] leading-4 text-emerald-900/70">
                    Jumlah ini menghitung pelanggan di dalam poligon yang dilintasi pipa terdampak.
                  </p>
                </div>
                {result.alasan.length > 0 && (
                  <div className="rounded-xl border border-slate-100 bg-white p-3">
                    <h3 className="mb-1 text-xs font-semibold text-slate-700">Keterangan</h3>
                    {alasan.map((reason, index) => <p key={`${index}-${reason}`} className="text-xs leading-5 text-slate-600">{reason}</p>)}
                  </div>
                )}
              </>
            )}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => simpanCsv(impactedCustomers, customerPipeIds, pipeNames)}
                disabled={impactedCustomers.length === 0}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" /> Unduh CSV pelanggan terdampak
              </button>
              {customersInImpactedAreas.unique.length > 0 && (
                <button
                  type="button"
                  onClick={() => simpanCsvPelangganDalamArea(customersInImpactedAreas.unique)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                >
                  <Download className="h-4 w-4" /> CSV pelanggan dalam area
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onPrint(title)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Printer className="h-4 w-4" /> Cetak hasil analisis
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
