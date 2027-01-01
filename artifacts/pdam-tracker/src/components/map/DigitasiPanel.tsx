import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { PenTool, History, X, Loader2, Network, ChevronRight, Undo2 } from 'lucide-react';
import { AlatGambar } from './digitasi/AlatGambar';
import { LogAset, type Riwayat } from './digitasi/LogAset';
import { Marker } from 'maplibre-gl';
import { type Pos, type Fitur, type Kandidat } from '@/lib/topologiDigitasi';
import { useKanvas } from './digitasi/useKanvas';
import { DataPanel } from './digitasi/DataPanel';
import { Bentuk } from './digitasi/Bentuk';
import { EditorAset } from './digitasi/EditorAset';
import { Aset, Jaringan } from './digitasi/Daftar';
import { Presisi } from './digitasi/Presisi';
import { Kurva } from './digitasi/Kurva';
import './digitasi/panel.css';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { simpanFitur } from './digitasi/simpanFitur';
import type { TabelDigitasi } from '@/lib/digitasi';
import { requestGisEdit } from '@/lib/gisEditClient';
import { measureGeometri } from '@/lib/geodesic-metrics';
import { pelangganDalamArea } from '@/lib/pelangganArea';
import type { Pelanggan } from '@/types/pdam';
export type ModeDigitasi =
  | 'kurva'
  | 'simpul'
  | 'cek'
  | 'aset'
  | 'presisi'
  | 'data'
  | 'pipa'
  | 'aksesoris'
  | 'area'
  | 'edit'
  | 'hapus'
  | 'potong'
  | 'gabung'
  | 'riwayat'
  | null;
function atributBaru(tabel: TabelDigitasi): Record<string, unknown> {
  if (tabel === 'gis_area') return { jenis: 'zona', nama: '' };
  if (tabel === 'gis_aksesoris') return { kategori: 'valve', kondisi: 'Baik' };
  return { nama_jalur: 'Jalur baru', kategori: 'Distribusi', material: 'PVC', status: 'Aktif', diameter_mm: 100 };
}

export interface DigitasiPanelProps {
  map: MapLibreMap | null;
  features: Fitur[];
  featureClick: Fitur | null;
  onFeatureClickHandled: () => void;
  pelanggan: Pelanggan[];
  semuaPelanggan: Pelanggan[];
  customerFilterLabel: string;
  wilayah: Array<{ kode: string; nama: string }>;
  valves: Array<{ id: number; nama?: string; nama_aksesoris?: string; bakId?: number; kodePeta?: string }>;
  bak: Array<{ id: number; nama?: string; nama_bak?: string }>;
  onReload: () => Promise<void> | void;
  onCloseFeaturePopup?: () => void;
  onPanelOpenChange?: (opened: boolean) => void;
  onEditModeChange?: (editing: boolean) => void;
  forceDisableTools?: boolean;
  open?: boolean;
  tebalPipa: number;
  setTebalPipa: (v: number) => void;
}

export function DigitasiPanel({
  map,
  tebalPipa,
  setTebalPipa,
  features,
  featureClick,
  onFeatureClickHandled,
  pelanggan,
  semuaPelanggan,
  customerFilterLabel,
  wilayah,
  valves,
  bak,
  onReload,
  onCloseFeaturePopup,
  onPanelOpenChange,
  onEditModeChange,
  forceDisableTools = false,
  open,
}: DigitasiPanelProps) {
  const [openedState, setOpened] = useState(false);
  const opened = open ?? openedState;
  const [mode, setMode] = useState<ModeDigitasi>(null);
  const [drawReady, setDrawReady] = useState(false);
  const [formFeature, setFormFeature] = useState<Fitur | null>(null);
  const [geometryEditFeature, setGeometryEditFeature] = useState<Fitur | null>(null);
  const [formTable, setFormTable] = useState<TabelDigitasi>('gis_pipa');
  const [form, setForm] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [riwayat, setRiwayat] = useState<Riwayat[]>([]);

  const [konfirmasi, setKonfirmasi] = useState<Riwayat | null>(null);
  const [subjek, setSubjek] = useState<Fitur>();
  const [memuat, setMemuat] = useState(false);
  const riwayatId = useRef(0);
  const marker = useRef<Marker | null>(null);
  const fokus = (pos: Pos) => {
    if (!map) return;
    marker.current?.remove();
    const dot = document.createElement('div');
    dot.className = 'dg-marker';
    marker.current = new Marker({ element: dot }).setLngLat(pos).addTo(map);
    map.flyTo({ center: pos, zoom: 18, duration: 600, offset: window.innerWidth < 768 ? [0, -130] : [-115, 0] });
  };
  useEffect(
    () => () => {
      marker.current?.remove();
      marker.current = null;
    },
    [mode, map, opened],
  );
  const [hapusFeature, setHapusFeature] = useState<Fitur | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [hindariTumpang, setHindariTumpang] = useState(true);
  const [liveMeasure, setLiveMeasure] = useState<{ luasM2: number; kelilingM: number } | null>(null);
  const [liveAreaGeometry, setLiveAreaGeometry] = useState<any>(null);
  const [splitArea, setSplitArea] = useState<Fitur | null>(null);
  const [mergeIds, setMergeIds] = useState<number[]>([]);
  const [mainMergeId, setMainMergeId] = useState<number | null>(null);
  const [confirmGabung, setConfirmGabung] = useState(false);
  const drawRef = useRef<any>(null);
  const drawingFeatureIds = useRef<Array<string | number>>([]);
  const snapEnabledRef = useRef(snapEnabled);
  const splitAreaRef = useRef(splitArea);
  const modeRef = useRef(mode);
  const onReloadRef = useRef(onReload);
  snapEnabledRef.current = snapEnabled;
  splitAreaRef.current = splitArea;
  modeRef.current = mode;
  onReloadRef.current = onReload;

  const cursorTool: 'gambar' | 'bentuk' | 'pilih' | undefined = formFeature
    ? undefined
    : geometryEditFeature && !forceDisableTools
      ? 'bentuk'
      : opened && !forceDisableTools
        ? mode === 'kurva' ||
          mode === 'simpul' ||
          mode === 'pipa' ||
          mode === 'aksesoris' ||
          mode === 'area' ||
          (mode === 'potong' && splitArea)
          ? 'gambar'
          : mode === 'edit' || mode === 'hapus' || mode === 'gabung' || mode === 'potong'
            ? 'pilih'
            : undefined
        : undefined;

  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    const canvas = map.getCanvas();
    if (cursorTool) {
      container.dataset.kursorAlat = cursorTool;
      if (cursorTool === 'gambar') canvas.style.cursor = 'crosshair';
    }
    return () => {
      if (cursorTool && container.dataset.kursorAlat === cursorTool) {
        delete container.dataset.kursorAlat;
        canvas.style.removeProperty('cursor');
      }
    };
  }, [cursorTool, map]);

  const areaFeatures = useMemo(() => features.filter((f) => f.properties?._tabel === 'gis_area'), [features]);
  const liveAreaCustomerCount = useMemo(
    () => (liveAreaGeometry ? pelangganDalamArea(liveAreaGeometry, semuaPelanggan).length : 0),
    [liveAreaGeometry, semuaPelanggan],
  );

  const finishDrawing = useCallback((id: string | number) => {
    const draw = drawRef.current;
    const snapshot = draw?.getSnapshotFeature(id);
    if (!snapshot) return;
    if (snapshot.properties?.mode === 'edit-bentuk') return;
    drawingFeatureIds.current = [id];
    if (snapshot.properties?.mode === 'draw-split') {
      const target = splitAreaRef.current;
      if (!target) {
        toast.error('Pilih area yang akan dipotong terlebih dahulu.');
        draw.removeFeatures([id]);
        drawingFeatureIds.current = [];
        return;
      }
      setBusy(true);
      void (async () => {
        try {
          const ok = await kirim({
            aksi: 'potong',
            tabel: 'gis_area',
            id: target.properties.id,
            garis: snapshot.geometry,
            diubah_pada: target.properties.diubah_pada,
          });
          if (!ok) {
            draw.removeFeatures([id]);
            drawingFeatureIds.current = [];
            setLiveMeasure(null);
            setLiveAreaGeometry(null);
            return;
          }
          toast.success('Area berhasil dipotong menjadi beberapa bagian.');
          draw.removeFeatures([id]);
          drawingFeatureIds.current = [];
          draw.setMode('edit-bentuk');
          setSplitArea(null);
          setMode(null);
          setLiveMeasure(null);
          setLiveAreaGeometry(null);
          await onReloadRef.current();
        } catch {
          toast.error('Area gagal dipotong. Periksa koneksi lalu coba lagi.');
        } finally {
          setBusy(false);
        }
      })();
      return;
    }
    const table =
      snapshot.properties?.mode === 'draw-pipa'
        ? 'gis_pipa'
        : snapshot.properties?.mode === 'draw-aksesoris'
          ? 'gis_aksesoris'
          : 'gis_area';
    setLiveMeasure(measureGeometri(snapshot.geometry));
    setLiveAreaGeometry(table === 'gis_area' ? snapshot.geometry : null);
    setFormTable(table);
    if (table === 'gis_area') setHindariTumpang(true);
    setForm(atributBaru(table));
    setFormFeature(snapshot as Fitur);
  }, []);

  useKanvas({
    map,
    opened,
    forceDisableTools,
    drawRef,
    drawingFeatureIds,
    modeRef,
    snapEnabledRef,
    finishDrawing,
    setLiveAreaGeometry,
    setLiveMeasure,
    setDrawReady,
  });

  useEffect(() => {
    if (opened && !forceDisableTools) return;
    drawingFeatureIds.current = [];
    setMode(null);
    setFormFeature(null);
    setGeometryEditFeature(null);
    setSplitArea(null);
    setLiveMeasure(null);
    setLiveAreaGeometry(null);
    setMergeIds([]);
    setMainMergeId(null);
    setConfirmGabung(false);
  }, [opened, forceDisableTools]);

  useEffect(() => {
    onEditModeChange?.(opened && !!cursorTool);
  }, [opened, cursorTool, onEditModeChange]);

  useEffect(() => {
    if (!opened || !drawReady || !map) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && !hapusFeature && !confirmGabung && !konfirmasi && !formFeature) {
        if (drawingFeatureIds.current.length > 0) {
          drawRef.current?.removeFeatures(drawingFeatureIds.current);
          drawingFeatureIds.current = [];
        }
        setMode(null);
        setFormFeature(null);
        setGeometryEditFeature(null);
        setSplitArea(null);
        setLiveMeasure(null);
        setLiveAreaGeometry(null);
        drawRef.current?.setMode('edit-bentuk');
      }
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [opened, drawReady, map, busy, hapusFeature, confirmGabung, konfirmasi, formFeature]);

  const pilihMode = (next: ModeDigitasi) => {
    if (busy) return;
    setMode(next);
    setMergeIds([]);
    setMainMergeId(null);
    if (next !== 'riwayat') setSubjek(undefined);
    setFormFeature(null);
    setGeometryEditFeature(null);
    setSplitArea(null);
    setLiveMeasure(null);
    setLiveAreaGeometry(null);
    if (drawingFeatureIds.current.length > 0) drawRef.current?.removeFeatures(drawingFeatureIds.current);
    drawingFeatureIds.current = [];
    if (next === 'pipa') drawRef.current?.setMode('draw-pipa');
    else if (next === 'aksesoris' || next === 'simpul') drawRef.current?.setMode('draw-aksesoris');
    else if (next === 'area') drawRef.current?.setMode('draw-area');
    else if (next === 'potong') drawRef.current?.setMode('edit-bentuk');
    else drawRef.current?.setMode('edit-bentuk');
  };

  const klikFitur = useCallback(
    (feature: Fitur): void => {
      const initial = feature.properties || {};
      if (initial._aksi !== 'atribut' && (!['edit', 'hapus', 'potong'].includes(mode || '') || splitArea)) return;
      const lengkap = features.find(
        (f) => f.properties?._tabel === initial._tabel && String(f.properties?.id) === String(initial.id),
      );
      if (lengkap) feature = lengkap;
      const props = { ...feature.properties };
      if (props._tabel === 'gis_pipa' && props.spam === '-') props.spam = '';
      if (!props._tabel) {
        toast.error('Fitur ini hanya bisa diedit dari QGIS.');
        return;
      }
      if (initial._aksi === 'atribut') {
        setFormTable(props._tabel as TabelDigitasi);
        if (props._tabel === 'gis_area') setHindariTumpang(true);
        setForm(props);
        setFormFeature(feature);
        if (props._tabel === 'gis_pipa') setLiveMeasure(measureGeometri(feature.geometry));
        if (props._tabel === 'gis_area') {
          setLiveMeasure(measureGeometri(feature.geometry));
          setLiveAreaGeometry(feature.geometry);
        }
        onCloseFeaturePopup?.();
        return;
      }
      if (mode === 'hapus') {
        setHapusFeature(feature);
        onCloseFeaturePopup?.();
        return;
      }
      if (mode === 'potong') {
        if (props._tabel !== 'gis_area') {
          toast.error('Pilih area GIS yang akan dipotong.');
          return;
        }
        setSplitArea(feature);
        drawRef.current?.setMode('draw-split');
        onCloseFeaturePopup?.();
        toast.info(`Gambarkan garis potong untuk “${props.nama || 'area'}”.`);
        return;
      }
      if (mode === 'edit') {
        if (geometryEditFeature || formFeature) return;
        const table = props._tabel as TabelDigitasi;
        const sourceFeature =
          features.find((item) => item.properties?._tabel === table && String(item.properties?.id) === String(props.id)) ||
          feature;
        const parts =
          sourceFeature.geometry?.type === 'MultiPolygon'
            ? sourceFeature.geometry.coordinates.map((coordinates: any) => ({ type: 'Polygon', coordinates }))
            : [sourceFeature.geometry];
        const drawFeatures = parts.map((geometry: any) => ({
          type: 'Feature',
          id: crypto.randomUUID(),
          geometry,
          properties: { ...props, mode: 'edit-bentuk' },
        }));
        const draw = drawRef.current;
        const ids = drawFeatures.map((item: any) => item.id);
        draw?.addFeatures(drawFeatures);
        draw?.setMode('edit-bentuk');
        if (ids.length > 0) draw?.selectFeature(ids[0], 'edit-bentuk');
        drawingFeatureIds.current = ids;
        setGeometryEditFeature({ ...sourceFeature, properties: { ...props, _drawIds: ids } });
        if (table === 'gis_area') setHindariTumpang(true);
        setLiveMeasure(measureGeometri(sourceFeature.geometry));
        setLiveAreaGeometry(table === 'gis_area' ? sourceFeature.geometry : null);
        onCloseFeaturePopup?.();
        return;
      }
    },
    [features, formFeature, geometryEditFeature, mode, splitArea, onCloseFeaturePopup],
  );

  useEffect(() => {
    if (!featureClick) return;
    klikFitur(featureClick);
    onFeatureClickHandled();
  }, [featureClick, klikFitur, onFeatureClickHandled]);

  async function kirim(body: Record<string, unknown>) {
    const { ok, status, result } = await requestGisEdit(body);
    if (!ok) {
      if (status === 409) {
        toast.error(result.error || 'Objek sudah berubah. Peta dimuat ulang.');
        await onReloadRef.current();
      } else {
        toast.error(result.error || 'Perubahan tidak dapat disimpan.');
      }
      return false;
    }
    return result;
  }

  const simpan = async (pilihan: Kandidat[]): Promise<void> => {
    if (!formFeature) return;
    setBusy(true);
    let tersimpan = false;
    try {
      const ok = await simpanFitur({
        formFeature,
        formTable,
        form,
        hindariTumpang,
        pilihan,
        simpul: mode === 'simpul',
        snapshot: (id) => drawRef.current?.getSnapshotFeature(id),
        kirim,
      });
      if (!ok) return;
      tersimpan = true;
      const featureIds = [...drawingFeatureIds.current];
      drawingFeatureIds.current = [];
      setFormFeature(null);
      setGeometryEditFeature(null);
      setMode(mode === 'aset' ? 'aset' : null);
      setLiveMeasure(null);
      setLiveAreaGeometry(null);
      setSplitArea(null);
      try {
        if (featureIds.length > 0) drawRef.current?.removeFeatures(featureIds);
        drawRef.current?.setMode('edit-bentuk');
      } catch {}
      await onReloadRef.current();
    } catch {
      toast.error(
        tersimpan ? 'Perubahan tersimpan, tetapi peta gagal dimuat ulang.' : 'Koneksi terganggu. Perubahan belum tersimpan.',
      );
    } finally {
      setBusy(false);
    }
  };

  const hapus = async () => {
    if (!hapusFeature) return;
    setBusy(true);
    try {
      const props = hapusFeature.properties;
      const ok = await kirim({ aksi: 'hapus', tabel: props._tabel, id: props.id, diubah_pada: props.diubah_pada });
      if (ok) {
        toast.success('Objek berhasil dihapus.');
        await onReload();
      }
    } catch {
      toast.error('Objek gagal dihapus. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy(false);
      setHapusFeature(null);
    }
  };

  const muatRiwayat = async (f?: Fitur) => {
    const id = ++riwayatId.current;
    setSubjek(f);
    pilihMode('riwayat');
    setRiwayat([]);
    setMemuat(true);
    try {
      const query = new URLSearchParams({ riwayat: '1' });
      if (f) {
        query.set('tabel', f.properties._tabel);
        query.set('id', String(f.properties.id));
      }
      const res = await fetch('/api/gis/edit?' + query, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error();
      if (id === riwayatId.current) setRiwayat(data.riwayat || []);
    } catch {
      toast.error('Riwayat tidak dapat dimuat.');
    } finally {
      if (id === riwayatId.current) setMemuat(false);
    }
  };
  const baru = (coords: Pos | Pos[]) => {
    const garis = Array.isArray(coords[0]);
    const geometry = { type: garis ? 'LineString' : 'Point', coordinates: coords };
    setFormTable(garis ? 'gis_pipa' : 'gis_aksesoris');
    setForm(atributBaru(garis ? 'gis_pipa' : 'gis_aksesoris'));
    setFormFeature({ type: 'Feature', geometry, properties: {} });
    setLiveMeasure(garis ? measureGeometri(geometry) : null);
  };
  const batalRiwayat = async (logId: number) => {
    setBusy(true);
    try {
      if (await kirim({ aksi: 'batal', log_id: logId })) {
        toast.success('Perubahan berhasil dibatalkan.');
        await Promise.all([onReload(), muatRiwayat(subjek)]);
      }
    } catch {
      toast.error('Perubahan tidak dapat dibatalkan.');
    } finally {
      setBusy(false);
    }
  };

  const gabungArea = async (): Promise<void> => {
    const selected = areaFeatures.filter((feature) => mergeIds.includes(Number(feature.properties?.id)));
    if (selected.length < 2) {
      toast.error('Pilih sedikitnya dua area untuk digabung.');
      return;
    }
    const jenis = new Set(selected.map((feature) => feature.properties?.jenis));
    if (jenis.size !== 1) {
      toast.error('Area yang digabung harus memiliki jenis yang sama.');
      return;
    }
    const idUtama = selected.some((feature) => Number(feature.properties?.id) === mainMergeId)
      ? mainMergeId
      : Number(selected[0].properties?.id);
    setBusy(true);
    try {
      const ok = await kirim({
        aksi: 'gabung',
        tabel: 'gis_area',
        ids: selected.map((feature) => Number(feature.properties?.id)),
        id_utama: idUtama,
        versi: Object.fromEntries(
          selected.map((feature) => [String(feature.properties?.id), feature.properties?.diubah_pada]),
        ),
      });
      if (!ok) return;
      toast.success(`${selected.length} area berhasil digabung.`);
      setMergeIds([]);
      setMainMergeId(null);
      setMode(null);
      await onReload();
    } catch {
      toast.error('Area gagal digabung. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const ubahPanelTerbuka = (value: boolean) => {
    if (!value) pilihMode(null);
    setOpened(value);
    onPanelOpenChange?.(value);
  };

  const gambar = !['cek', 'aset', 'data', 'riwayat'].includes(mode || '');
  return (
    <>
      {!opened && open === undefined && (
        <button className="fixed right-16 top-24 z-[1100]" onClick={() => ubahPanelTerbuka(true)}>
          Digitasi
        </button>
      )}
      {opened && (
        <section
          style={{ visibility: konfirmasi || hapusFeature || confirmGabung ? 'hidden' : 'visible' }}
          className="dg-panel"
          aria-label="Panel digitasi"
        >
          <header>
            <span className="dg-emblem">
              <PenTool size={17} />
            </span>
            <h2>Digitasi jaringan</h2>
            {!drawReady && <Loader2 className="animate-spin" size={14} />}
            <button
              type="button"
              className="dg-icon ml-auto"
              aria-label="Riwayat"
              title="Riwayat perubahan"
              disabled={busy}
              aria-pressed={mode === 'riwayat'}
              onClick={() => (mode === 'riwayat' ? pilihMode(null) : muatRiwayat())}
            >
              <History />
            </button>
            <button
              type="button"
              className="dg-icon"
              aria-label="Tutup digitasi"
              disabled={busy}
              onClick={() => ubahPanelTerbuka(false)}
            >
              <X />
            </button>
          </header>
          <nav className="dg-tabs">
            <button disabled={busy} aria-pressed={gambar} onClick={() => pilihMode(null)}>
              Gambar
            </button>
            <button disabled={busy} aria-pressed={mode === 'cek'} onClick={() => pilihMode('cek')}>
              Jaringan
            </button>
            <button disabled={busy} aria-pressed={mode === 'aset'} onClick={() => pilihMode('aset')}>
              Aset
            </button>
            <button disabled={busy} aria-pressed={mode === 'data'} onClick={() => pilihMode('data')}>
              Data
            </button>
          </nav>
          <div className="dg-body" key={mode || 'gambar'}>
            {gambar && (
              <>
                <AlatGambar
                  {...{ drawReady, busy, mode, pilihMode, snapEnabled, setSnapEnabled, tebalPipa, setTebalPipa }}
                />
                {mode === 'presisi' && (
                  <Presisi
                    fokus={fokus}
                    buat={(pos, akhir) => {
                      fokus(pos);
                      baru(akhir ? [pos, akhir] : pos);
                    }}
                  />
                )}
                {mode === 'kurva' && map && <Kurva map={map} snap={snapEnabled} selesai={baru} />}
                {mode === 'simpul' && (
                  <div className="dg-note">
                    Klik satu pipa untuk membaginya, atau pilih perpotongan dua pipa. Periksa ruas yang akan disambung
                    sebelum menyimpan.
                  </div>
                )}
                <Bentuk
                  {...{
                    mode,
                    splitArea,
                    liveMeasure,
                    liveAreaGeometry,
                    liveAreaCustomerCount,
                    areaFeatures,
                    mergeIds,
                    setMergeIds,
                    mainMergeId,
                    setMainMergeId,
                    busy,
                    setConfirmGabung,
                    geometryEditFeature,
                  }}
                  lanjut={() => {
                    if (!geometryEditFeature) return;
                    setFormTable(geometryEditFeature.properties._tabel);
                    setForm(geometryEditFeature.properties);
                    setFormFeature(geometryEditFeature);
                  }}
                  batal={() => pilihMode(null)}
                />
                {mode ? (
                  <button className="dg-link" disabled={busy} onClick={() => pilihMode(null)}>
                    <Undo2 size={14} />
                    Batalkan alat
                  </button>
                ) : (
                  <button className="dg-review" onClick={() => pilihMode('cek')}>
                    <Network size={16} />
                    Periksa jaringan
                    <ChevronRight className="ml-auto" size={14} />
                  </button>
                )}
              </>
            )}
            {mode === 'cek' && <Jaringan {...{ features, fokus }} />}
            {mode === 'aset' && (
              <Aset
                {...{ features, fokus }}
                edit={(f) => klikFitur({ ...f, properties: { ...f.properties, _aksi: 'atribut' } })}
                riwayat={muatRiwayat}
              />
            )}
            {mode === 'data' && <DataPanel {...{ features, pelanggan, customerFilterLabel, onReload, busy, setBusy }} />}
            {mode === 'riwayat' && <LogAset {...{ subjek, riwayat, busy, setKonfirmasi, memuat, muatRiwayat }} />}
          </div>
        </section>
      )}
      {formFeature && (
        <EditorAset
          {...{
            formTable,
            formFeature,
            form,
            setForm,
            liveMeasure,
            liveAreaCustomerCount,
            hindariTumpang,
            setHindariTumpang,
            features,
            valves,
            bak,
            wilayah,
            busy,
            simpan,
          }}
          kurva={mode === 'kurva'}
          simpul={mode === 'simpul'}
          snap={snapEnabled}
          batal={() => pilihMode(mode === 'aset' ? 'aset' : null)}
        />
      )}
      <AlertDialog open={!!konfirmasi} onOpenChange={(v) => !v && setKonfirmasi(null)}>
        <AlertDialogContent className="z-[2400]">
          <AlertDialogHeader>
            <AlertDialogTitle>Batalkan perubahan?</AlertDialogTitle>
            <AlertDialogDescription>
              Semua objek dalam transaksi “{konfirmasi?.label}” akan dikembalikan ke kondisi sebelumnya. Tindakan ini
              tercatat di riwayat.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Kembali</AlertDialogCancel>
            <AlertDialogAction onClick={() => konfirmasi && batalRiwayat(konfirmasi.id)}>
              Batalkan perubahan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!hapusFeature} onOpenChange={(open) => !open && setHapusFeature(null)}>
        <AlertDialogContent className="z-[2400]">
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus objek digitasi?</AlertDialogTitle>
            <AlertDialogDescription>
              Objek ini akan dihapus dari GIS bersama dan perubahan tercatat di riwayat. Penghapusan dapat dibatalkan dari
              menu Riwayat.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={() => void hapus()} className="bg-red-600 hover:bg-red-700">
              Ya, hapus objek
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmGabung} onOpenChange={setConfirmGabung}>
        <AlertDialogContent className="z-[2400]">
          <AlertDialogHeader>
            <AlertDialogTitle>Gabungkan {mergeIds.length} area?</AlertDialogTitle>
            <AlertDialogDescription>
              Geometri area pilihan akan disatukan. Atribut area utama dipertahankan, sementara perubahan lainnya tercatat di
              riwayat dan dapat dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => void gabungArea()}
              className="bg-indigo-700 hover:bg-indigo-800"
            >
              Ya, gabungkan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
