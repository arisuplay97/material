import { ChevronDown, ChevronUp, Layers3, RotateCcw, X } from 'lucide-react';
import {
  AREA_LAYER_TYPES,
  type LayerGroup,
  type LayerSettings,
  type LayerVisibilityTarget,
} from '@/lib/layerManager';

const GROUP_LABELS: Record<LayerGroup, string> = {
  pelanggan: 'Pelanggan',
  aksesoris: 'Aksesoris / valve',
  pipa: 'Pipa',
  area: 'Area GIS',
  batas: 'Batas kecamatan',
  basemap: 'Peta dasar',
};

type LayerManagerPanelProps = {
  settings: LayerSettings;
  visible: {
    pelanggan: boolean;
    aksesoris: boolean;
    pipa: boolean;
    area: Record<(typeof AREA_LAYER_TYPES)[number]['id'], boolean>;
    batas: boolean;
    basemap: boolean;
  };
  basemaps: Record<string, { name: string }>;
  basemapKey: string;
  onClose: () => void;
  onMove: (from: number, to: number) => void;
  onOpacityChange: (group: LayerGroup, opacity: number) => void;
  onVisibilityChange: (target: LayerVisibilityTarget, visible: boolean) => void;
  onBasemapChange: (key: string) => void;
  onReset: () => void;
};

export function LayerManagerPanel({
  settings,
  visible,
  basemaps,
  basemapKey,
  onClose,
  onMove,
  onOpacityChange,
  onVisibilityChange,
  onBasemapChange,
  onReset,
}: LayerManagerPanelProps) {
  return (
    <section className="absolute left-[68px] top-28 z-[42] hidden max-h-[calc(100%-14rem)] w-[min(22rem,calc(100%-6rem))] flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/95 shadow-xl shadow-slate-900/15 backdrop-blur-xl lg:flex dark:border-zinc-700/80 dark:bg-zinc-900/95">
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
            <Layers3 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Pengelola layer</h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">Atur urutan dan tampilan peta</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onReset} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200">
            <RotateCcw className="h-3.5 w-3.5" /> Atur ulang
          </button>
          <button type="button" onClick={onClose} aria-label="Tutup pengelola layer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {settings.order.map((group, index) => (
          <article key={group} className="rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div className="flex items-center gap-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={group === 'area' ? Object.values(visible.area).every(Boolean) : visible[group]}
                  onChange={(event) => {
                    const next = event.target.checked;
                    if (group === 'area') onVisibilityChange('area-all', next);
                    else onVisibilityChange(group, next);
                  }}
                  className="h-4 w-4 accent-emerald-600"
                  aria-label={`Tampilkan ${GROUP_LABELS[group]}`}
                />
                <span className="truncate text-xs font-semibold text-slate-800 dark:text-zinc-100">{GROUP_LABELS[group]}</span>
              </label>
              <div className="flex shrink-0">
                <button
                  type="button"
                  aria-label={`Naikkan ${GROUP_LABELS[group]}`}
                  disabled={index === 0 || group === 'basemap'}
                  onClick={() => onMove(index, index - 1)}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-zinc-800"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Turunkan ${GROUP_LABELS[group]}`}
                  disabled={index >= settings.order.length - 2 || group === 'basemap'}
                  onClick={() => onMove(index, index + 1)}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-zinc-800"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </div>

            {group === 'area' && (
              <div className="mt-2 space-y-1 border-l border-slate-200 pl-3 dark:border-zinc-700">
                {AREA_LAYER_TYPES.map((area) => (
                  <label key={area.id} className="flex cursor-pointer items-center gap-2 py-1 text-[11px] text-slate-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={visible.area[area.id]}
                      onChange={(event) => onVisibilityChange(`area:${area.id}`, event.target.checked)}
                      className="h-3.5 w-3.5 accent-emerald-600"
                    />
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: area.color }} />
                    {area.label}
                  </label>
                ))}
              </div>
            )}

            {group === 'basemap' && (
              <select
                value={basemapKey}
                onChange={(event) => onBasemapChange(event.target.value)}
                aria-label="Pilih peta dasar"
                className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              >
                {Object.entries(basemaps).map(([key, basemap]) => (
                  <option key={key} value={key}>{basemap.name}</option>
                ))}
              </select>
            )}

            <div className="mt-3 flex items-center gap-2">
              <span className="w-14 shrink-0 text-[10px] text-slate-500 dark:text-zinc-400">Opasitas</span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={settings.opacity[group]}
                onChange={(event) => onOpacityChange(group, Number(event.target.value))}
                aria-label={`Opasitas ${GROUP_LABELS[group]}`}
                className="h-1.5 flex-1 cursor-pointer accent-emerald-600"
              />
              <span className="w-8 text-right text-[10px] tabular-nums text-slate-500 dark:text-zinc-400">{settings.opacity[group]}%</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
