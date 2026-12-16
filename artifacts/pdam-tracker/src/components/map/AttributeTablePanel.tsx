import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { ChevronDown, ChevronUp, Download, LoaderCircle, Search, Table2, X, ZoomIn } from 'lucide-react';
import { toast } from 'sonner';
import { normalizeProperties, type TabelDigitasi } from '@/lib/digitasi';
import { requestGisEdit } from '@/lib/gisEditClient';
import type { Pelanggan } from '@/types/pdam';

type TableKey = 'pipa' | 'aksesoris' | 'area' | 'pelanggan';
type Feature = {
  type: 'Feature';
  geometry: any;
  properties?: Record<string, any>;
};
type Row = {
  key: string;
  id: string | number;
  table?: TabelDigitasi;
  properties: Record<string, any>;
  geometry: any;
  customer?: Pelanggan;
  areaCustomerCount?: number;
  legacy: boolean;
  searchText: string;
};

const expectedTable: Record<Exclude<TableKey, 'pelanggan'>, TabelDigitasi> = {
  pipa: 'gis_pipa',
  aksesoris: 'gis_aksesoris',
  area: 'gis_area',
};

const columns: Record<TableKey, Array<[string, string]>> = {
  pipa: [
    ['kode_pipa', 'Kode'],
    ['nama_jalur', 'Nama jalur'],
    ['kategori', 'Kategori'],
    ['material', 'Material'],
    ['diameter_mm', 'Diameter'],
    ['status', 'Status'],
    ['spam', 'SPAM'],
  ],
  aksesoris: [
    ['kode_aksesoris', 'Kode'],
    ['nama_aksesoris', 'Nama aksesoris'],
    ['kategori', 'Kategori'],
    ['tipe', 'Jenis'],
    ['diameter_mm', 'Diameter'],
    ['kondisi', 'Kondisi'],
    ['spam', 'SPAM'],
  ],
  area: [
    ['nama', 'Nama area'],
    ['kode', 'Kode'],
    ['jenis', 'Jenis'],
    ['kode_wilayah', 'Wilayah'],
    ['kode_kecamatan', 'Kecamatan'],
    ['spam', 'SPAM'],
    ['luas_m2', 'Luas (m²)'],
    ['pelanggan', 'Pelanggan'],
  ],
  pelanggan: [
    ['kode_pelanggan', 'Kode pelanggan'],
    ['nama_pelanggan', 'Nama'],
    ['alamat', 'Alamat'],
    ['kode_kecamatan', 'Kecamatan'],
    ['kode_wilayah', 'Wilayah'],
    ['golongan', 'Golongan'],
    ['status_sambungan', 'Status'],
  ],
};

const editableFields: Record<TabelDigitasi, Set<string>> = {
  gis_pipa: new Set(['kode_pipa', 'nama_jalur', 'kategori', 'material', 'diameter_mm', 'tekanan_bar', 'tahun_pasang', 'status', 'zona_dma', 'sumber_air', 'spam']),
  gis_aksesoris: new Set(['kode_aksesoris', 'nama_aksesoris', 'kategori', 'tipe', 'kondisi', 'diameter_mm']),
  gis_area: new Set(['jenis', 'kode', 'nama', 'valve_id', 'bak_id', 'kode_wilayah', 'kode_kecamatan', 'spam', 'warna']),
};

const filterable = [
  ['kategori', 'Kategori'],
  ['jenis', 'Jenis'],
  ['status', 'Status'],
  ['material', 'Material'],
  ['spam', 'SPAM'],
  ['kode_kecamatan', 'Kecamatan'],
] as const;

const featureCollection = (features: Feature[]) => ({
  type: 'FeatureCollection' as const,
  features,
});

function textValue(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function fieldValue(row: Row, field: string): unknown {
  if (row.customer) return field === 'status' ? row.customer.status_sambungan : (row.customer as any)[field];
  if (field === 'pelanggan') return row.areaCustomerCount ?? 0;
  const props = row.properties;
  if (field === 'material') return props.material ?? props.jns_pipa ?? props.atribut?.material;
  if (field === 'spam') return props.spam ?? props.atribut?.spam;
  if (field === 'kategori') return props.kategori ?? props._kat;
  if (field === 'jenis') return props.jenis ?? props._jenis;
  if (field === 'kode_kecamatan') return props.kode_kecamatan ?? props.kecamatan;
  return props[field];
}

function featureRows(features: Feature[], tableKey: Exclude<TableKey, 'pelanggan'>, areaCounts: Record<number, number>): Row[] {
  const expectedGeometry = tableKey === 'pipa' ? ['LineString', 'MultiLineString']
    : tableKey === 'aksesoris' ? ['Point']
      : ['Polygon', 'MultiPolygon'];
  const table = expectedTable[tableKey];
  return features.flatMap((feature, index) => {
    const geometry = feature?.geometry;
    if (!geometry || !expectedGeometry.includes(geometry.type)) return [];
    const properties = feature.properties ?? {};
    const id = properties.id ?? properties.fid ?? properties.kode_pipa ?? properties.kode_aksesoris ?? properties.kode ?? index;
    const isEditable = properties._tabel === table;
    const row: Row = {
      key: `${tableKey}:${properties._tabel ?? 'legacy'}:${id}:${index}`,
      id,
      table: isEditable ? table : undefined,
      properties,
      geometry,
      areaCustomerCount: tableKey === 'area' ? areaCounts[Number(id)] ?? 0 : undefined,
      legacy: !properties._tabel,
      searchText: '',
    };
    row.searchText = [id, ...Object.values(properties).map(textValue)].join(' ').toLocaleLowerCase('id-ID');
    return [row];
  });
}

function customerRows(customers: Pelanggan[]): Row[] {
  return customers.map((customer) => ({
    key: `pelanggan:${customer.kode_pelanggan}`,
    id: customer.kode_pelanggan,
    properties: customer as any,
    geometry: Number.isFinite(customer.longitude) && Number.isFinite(customer.latitude)
      ? { type: 'Point', coordinates: [customer.longitude, customer.latitude] }
      : null,
    customer,
    legacy: false,
    searchText: Object.values(customer).map(textValue).join(' ').toLocaleLowerCase('id-ID'),
  }));
}

function collectCoordinates(value: unknown, output: Array<[number, number]>) {
  if (!Array.isArray(value)) return;
  if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    if (Number.isFinite(value[0]) && Number.isFinite(value[1])) output.push([value[0], value[1]]);
    return;
  }
  value.forEach((item) => collectCoordinates(item, output));
}

function csvCell(value: unknown) {
  const text = textValue(value);
  const safe = typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(rows: Row[], table: TableKey, tableColumns: Array<[string, string]>) {
  const lines = [
    tableColumns.map(([, label]) => csvCell(label)).join(','),
    ...rows.map((row) => tableColumns.map(([field]) => csvCell(fieldValue(row, field))).join(',')),
  ];
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `tabel_${table}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function AttributeTablePanel({
  open,
  features,
  customers,
  map,
  onClose,
  onReload,
  onLihatPelangganArea,
}: {
  open: boolean;
  features: Feature[];
  customers: Pelanggan[];
  map: MapLibreMap | null;
  onClose: () => void;
  onReload: () => Promise<unknown>;
  onLihatPelangganArea: (area: { id: number; nama: string; jenis?: string }) => void;
}) {
  const [table, setTable] = useState<TableKey>('pipa');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ field: string; direction: 1 | -1 }>({ field: 'id', direction: 1 });
  const [page, setPage] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [highlightRows, setHighlightRows] = useState<Row[]>([]);
  const [height, setHeight] = useState(() => Math.min(420, Math.round(window.innerHeight * 0.4)));
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditing] = useState<{ key: string; field: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [areaCounts, setAreaCounts] = useState<Record<number, number>>({});
  const resizeRef = useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);
  const columnsForTable = columns[table];

  useEffect(() => {
    if (!open || table !== 'area') return;
    let active = true;
    void fetch('/api/gis/edit?pelanggan_area=ringkas', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || 'Jumlah pelanggan area gagal dimuat.');
        return result.jumlah as Array<{ id: number; jumlah: number }>;
      })
      .then((counts) => {
        if (active) setAreaCounts(Object.fromEntries(counts.map((item) => [Number(item.id), Number(item.jumlah)])));
      })
      .catch(() => {
        if (active) setAreaCounts({});
      });
    return () => { active = false; };
  }, [open, table, features]);

  const rows = useMemo(
    () => table === 'pelanggan' ? customerRows(customers) : featureRows(features, table, areaCounts),
    [table, features, customers, areaCounts],
  );

  const availableFilters = useMemo(() => filterable.flatMap(([field, label]) => {
    const values = new Set(rows.map((row) => textValue(fieldValue(row, field))).filter(Boolean));
    return values.size > 0 ? [{ field, label, values: Array.from(values).sort((a, b) => a.localeCompare(b, 'id-ID')) }] : [];
  }), [rows]);

  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('id-ID');
    const result = rows.filter((row) => {
      if (normalizedQuery && !row.searchText.includes(normalizedQuery)) return false;
      for (const [field, value] of Object.entries(filters)) {
        if (value && textValue(fieldValue(row, field)) !== value) return false;
      }
      return true;
    });
    result.sort((a, b) => {
      const first = fieldValue(a, sort.field);
      const second = fieldValue(b, sort.field);
      const numeric = Number(first) - Number(second);
      const comparison = first != null && second != null && textValue(first).trim() !== '' && textValue(second).trim() !== '' && Number.isFinite(numeric)
        ? numeric
        : textValue(first).localeCompare(textValue(second), 'id-ID', { numeric: true, sensitivity: 'base' });
      return comparison * sort.direction;
    });
    return result;
  }, [rows, query, filters, sort]);

  const highlightGeoJson = useMemo(() => featureCollection(highlightRows.flatMap((row) => {
    if (!row.geometry) return [];
    return [{ type: 'Feature' as const, geometry: row.geometry, properties: {} }];
  })), [highlightRows]);

  useEffect(() => {
    if (!open || !map) return;
    const sourceId = 'pdam-sorot-source';
    const layerIds = ['pdam-sorot-fill', 'pdam-sorot-outline', 'pdam-sorot-point'];
    const apply = () => {
      if (!map.isStyleLoaded()) return;
      if (!map.getSource(sourceId)) map.addSource(sourceId, { type: 'geojson', data: highlightGeoJson as any });
      else (map.getSource(sourceId) as GeoJSONSource).setData(highlightGeoJson as any);
      if (!map.getLayer(layerIds[0])) {
        map.addLayer({
          id: layerIds[0], type: 'fill', source: sourceId,
          filter: ['==', ['geometry-type'], 'Polygon'],
          paint: { 'fill-color': '#fb7185', 'fill-opacity': 0.23 },
        });
      }
      if (!map.getLayer(layerIds[1])) {
        map.addLayer({
          id: layerIds[1], type: 'line', source: sourceId,
          paint: { 'line-color': '#e11d48', 'line-width': 4, 'line-opacity': 0.95 },
        });
      }
      if (!map.getLayer(layerIds[2])) {
        map.addLayer({
          id: layerIds[2], type: 'circle', source: sourceId,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: { 'circle-radius': 9, 'circle-color': '#f43f5e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 },
        });
      }
    };
    const clear = () => {
      if (!map.isStyleLoaded()) return;
      layerIds.forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
    apply();
    map.on('style.load', apply);
    return () => {
      map.off('style.load', apply);
      clear();
    };
  }, [open, map, highlightGeoJson]);

  useEffect(() => {
    setPage(0);
  }, [table, query, filters]);

  if (!open) return null;

  const focusRows = (targetRows: Row[]) => {
    const coordinates: Array<[number, number]> = [];
    targetRows.forEach((row) => collectCoordinates(row.geometry?.coordinates, coordinates));
    if (!coordinates.length) return;
    setHighlightRows(targetRows);
    const longitudes = coordinates.map(([lng]) => lng);
    const latitudes = coordinates.map(([, lat]) => lat);
    let west = Math.min(...longitudes);
    let east = Math.max(...longitudes);
    let south = Math.min(...latitudes);
    let north = Math.max(...latitudes);
    if (east - west < 0.001) { west -= 0.001; east += 0.001; }
    if (north - south < 0.001) { south -= 0.001; north += 0.001; }
    map?.fitBounds([[west, south], [east, north]], {
      padding: { top: 90, right: 70, bottom: height + 24, left: 90 },
      maxZoom: 18,
      duration: 650,
    });
  };

  const toggleSelected = (key: string) => {
    setSelectedKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const saveCell = async (row: Row) => {
    if (!editing || !row.table) return;
    const normalized = normalizeProperties(row.table, { [editing.field]: editValue });
    if (!Object.keys(normalized).length) {
      toast.error('Kolom ini tidak dapat diubah lewat WebGIS.');
      setEditing(null);
      return;
    }
    setSaving(true);
    const result = await requestGisEdit({
      aksi: 'ubah',
      tabel: row.table,
      id: row.id,
      diubah_pada: row.properties.diubah_pada,
      properties: { [editing.field]: editValue },
    });
    if (!result.ok) {
      toast.error(result.result?.error || 'Perubahan tidak dapat disimpan.');
      if (result.status === 409) await onReload();
    } else {
      toast.success('Atribut berhasil disimpan.');
      await onReload();
    }
    setSaving(false);
    setEditing(null);
  };

  const sortBy = (field: string) => {
    setSort((previous) => ({
      field,
      direction: previous.field === field ? (previous.direction === 1 ? -1 : 1) : 1,
    }));
  };

  const resizeStart = (event: PointerEvent<HTMLDivElement>) => {
    resizeRef.current = { pointerId: event.pointerId, startY: event.clientY, startHeight: height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const resizeMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = resizeRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    setHeight(Math.max(240, Math.min(window.innerHeight - 150, current.startHeight + current.startY - event.clientY)));
  };
  const resizeEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (resizeRef.current?.pointerId === event.pointerId) resizeRef.current = null;
  };

  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pageRows = filteredRows.slice(page * pageSize, (page + 1) * pageSize);
  const selectedRows = rows.filter((row) => selectedKeys.has(row.key));

  return (
    <section
      aria-label="Tabel atribut GIS"
      className="absolute bottom-0 left-[4.25rem] right-3 z-[35] hidden overflow-hidden rounded-t-2xl border border-white/80 bg-white/95 shadow-2xl shadow-slate-900/20 backdrop-blur-xl lg:flex lg:flex-col dark:border-zinc-700 dark:bg-zinc-950/95"
      style={{ height: collapsed ? 68 : height }}
    >
      <div
        role="separator"
        aria-label="Ubah tinggi tabel"
        aria-orientation="horizontal"
        className="group flex h-2 shrink-0 cursor-row-resize items-center justify-center"
        onPointerDown={resizeStart}
        onPointerMove={resizeMove}
        onPointerUp={resizeEnd}
        onPointerCancel={resizeEnd}
      >
        <span className="h-1 w-12 rounded-full bg-slate-300 transition-colors group-hover:bg-emerald-500 dark:bg-zinc-700" />
      </div>

      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 pb-2.5 dark:border-zinc-800">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Table2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold text-slate-900 dark:text-zinc-100">Tabel atribut</h2>
            <p className="text-[10.5px] text-slate-500 dark:text-zinc-400">
              {filteredRows.length.toLocaleString('id-ID')} fitur · klik baris untuk melihat di peta
            </p>
          </div>
          <div className="ml-1 flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-zinc-900">
            {(['pipa', 'aksesoris', 'area', 'pelanggan'] as TableKey[]).map((key) => (
              <button
                type="button"
                key={key}
                onClick={() => {
                  setTable(key);
                  setSelectedKeys(new Set());
                  setHighlightRows([]);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium capitalize transition-colors ${
                  table === key
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-zinc-800 dark:text-emerald-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {key.charAt(0).toLocaleUpperCase('id-ID') + key.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="relative hidden w-52 sm:block">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari atribut…"
              className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-[11px] outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:ring-emerald-950"
            />
          </label>
          <button
            type="button"
            onClick={() => downloadCsv(filteredRows, table, columnsForTable)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:text-emerald-300"
          >
            <Download className="h-3.5 w-3.5" /> Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Buka tabel atribut' : 'Ciutkan tabel atribut'}
            aria-expanded={!collapsed}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup tabel atribut"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className={`flex min-h-0 flex-1 flex-col ${collapsed ? 'hidden' : ''}`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2 dark:border-zinc-900">
          {availableFilters.map(({ field, label, values }) => (
            <select
              key={field}
              aria-label={`Filter ${label}`}
              value={filters[field] ?? ''}
              onChange={(event) => setFilters((current) => ({ ...current, [field]: event.target.value }))}
              className="h-7 max-w-40 rounded-lg border border-slate-200 bg-white px-2 text-[10.5px] text-slate-600 outline-none focus:border-emerald-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
            >
              <option value="">Semua {label.toLocaleLowerCase('id-ID')}</option>
              {values.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          ))}
          <div className="ml-auto flex items-center gap-2 text-[10.5px] text-slate-500 dark:text-zinc-400">
            <span>{selectedKeys.size.toLocaleString('id-ID')} dipilih</span>
            <button
              type="button"
              disabled={!selectedRows.length}
              onClick={() => focusRows(selectedRows)}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 font-medium text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
            >
              <ZoomIn className="h-3.5 w-3.5" /> Zoom ke terpilih
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto [scrollbar-width:thin]">
          <table className="w-full min-w-[760px] border-collapse text-left text-[11px]">
            <thead className="sticky top-0 z-[1] bg-slate-50/95 text-[10px] uppercase tracking-wide text-slate-500 backdrop-blur dark:bg-zinc-900/95 dark:text-zinc-400">
              <tr>
                <th className="w-9 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua di halaman"
                    checked={pageRows.length > 0 && pageRows.every((row) => selectedKeys.has(row.key))}
                    onChange={(event) => {
                      const next = new Set(selectedKeys);
                      pageRows.forEach((row) => event.target.checked ? next.add(row.key) : next.delete(row.key));
                      setSelectedKeys(next);
                    }}
                  />
                </th>
                <th className="w-14 px-2 py-2.5">
                  <button type="button" onClick={() => sortBy('id')} className="inline-flex items-center gap-1">
                    ID <span className="text-emerald-600">{sort.field === 'id' ? (sort.direction === 1 ? '↑' : '↓') : '↕'}</span>
                  </button>
                </th>
                {columnsForTable.map(([field, label]) => (
                  <th key={field} className="whitespace-nowrap px-3 py-2.5">
                    <button type="button" onClick={() => sortBy(field)} className="inline-flex items-center gap-1">
                      {label} <span className="text-emerald-600">{sort.field === field ? (sort.direction === 1 ? '↑' : '↓') : '↕'}</span>
                    </button>
                  </th>
                ))}
                {table !== 'pelanggan' && <th className="whitespace-nowrap px-3 py-2.5">Sumber</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-900">
              {pageRows.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => focusRows([row])}
                  className={`cursor-pointer transition-colors hover:bg-emerald-50/60 dark:hover:bg-emerald-950/20 ${
                    selectedKeys.has(row.key) ? 'bg-emerald-50/50 dark:bg-emerald-950/15' : ''
                  }`}
                >
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selectedKeys.has(row.key)}
                      aria-label={`Pilih ${String(row.id)}`}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => toggleSelected(row.key)}
                    />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 font-mono text-[10px] text-slate-500">{row.id}</td>
                  {columnsForTable.map(([field]) => {
                    const value = textValue(fieldValue(row, field));
                    const isEditable = Boolean(row.table && editableFields[row.table].has(field));
                    const isEditing = editing?.key === row.key && editing.field === field;
                    const isAreaCustomerLink = table === 'area' && field === 'pelanggan' && row.table === 'gis_area';
                    return (
                      <td
                        key={field}
                        onDoubleClick={(event) => {
                          event.stopPropagation();
                          if (!isEditable) return;
                          setEditing({ key: row.key, field });
                          setEditValue(value);
                        }}
                        title={isEditable ? 'Klik dua kali untuk mengubah' : value}
                        className={`max-w-56 truncate px-3 py-2 text-slate-700 dark:text-zinc-200 ${
                          isEditable ? 'cursor-text' : ''
                        }`}
                      >
                        {isEditing ? (
                          <input
                            autoFocus
                            value={editValue}
                            disabled={saving}
                            onChange={(event) => setEditValue(event.target.value)}
                            onBlur={() => { if (!saving) setEditing(null); }}
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') { event.preventDefault(); void saveCell(row); }
                              if (event.key === 'Escape') setEditing(null);
                            }}
                            className="h-7 min-w-24 rounded border border-emerald-400 bg-white px-2 text-[11px] outline-none ring-2 ring-emerald-100 dark:bg-zinc-950"
                          />
                        ) : isAreaCustomerLink ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              onLihatPelangganArea({
                                id: Number(row.properties.id),
                                nama: String(row.properties.nama || row.properties.kode || `Area ${row.properties.id}`),
                                jenis: row.properties.jenis ? String(row.properties.jenis) : undefined,
                              });
                            }}
                            className="font-semibold text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900 dark:text-emerald-300"
                          >
                            {value}
                          </button>
                        ) : value || <span className="text-slate-300 dark:text-zinc-700">—</span>}
                      </td>
                    );
                  })}
                  {table !== 'pelanggan' && (
                    <td className="px-3 py-2">
                      {row.legacy ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">QGIS lama</span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">WebGIS</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {!pageRows.length && (
                <tr><td colSpan={columnsForTable.length + 3} className="px-4 py-10 text-center text-slate-500 dark:text-zinc-400">Tidak ada data yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="flex shrink-0 items-center justify-between border-t border-slate-100 px-4 py-2 text-[10.5px] text-slate-500 dark:border-zinc-900 dark:text-zinc-400">
          <span>Baris {(page * pageSize + 1).toLocaleString('id-ID')}–{Math.min((page + 1) * pageSize, filteredRows.length).toLocaleString('id-ID')} dari {filteredRows.length.toLocaleString('id-ID')}</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} className="rounded-md px-2 py-1 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-zinc-800">Sebelumnya</button>
            <span>{page + 1} / {pageCount}</span>
            <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => value + 1)} className="rounded-md px-2 py-1 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-zinc-800">Berikutnya</button>
          </div>
        </footer>
      </div>
      {saving && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/50 backdrop-blur-[1px] dark:bg-zinc-950/50">
          <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
            <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" /> Menyimpan perubahan…
          </span>
        </div>
      )}
    </section>
  );
}

export default memo(AttributeTablePanel);
