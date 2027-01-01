import { Ruler } from 'lucide-react';
import { SelectField } from './Isian';
import type { Fitur } from '@/lib/topologiDigitasi';
import type { ModeDigitasi } from '../DigitasiPanel';
export function formatLuas(value: number) {
  return `${Math.round(value).toLocaleString('id-ID')} m² · ${(value / 10_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`;
}

export function formatKeliling(value: number) {
  return `keliling ${Math.round(value).toLocaleString('id-ID')} m`;
}

export function Bentuk({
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
  lanjut,
  batal,
}: {
  mode: ModeDigitasi;
  splitArea: Fitur | null;
  liveMeasure: { luasM2: number; kelilingM: number } | null;
  liveAreaGeometry: unknown;
  liveAreaCustomerCount: number;
  areaFeatures: Fitur[];
  mergeIds: number[];
  setMergeIds: (ids: number[]) => void;
  mainMergeId: number | null;
  setMainMergeId: (id: number | null) => void;
  busy: boolean;
  setConfirmGabung: (v: boolean) => void;
  geometryEditFeature: Fitur | null;
  lanjut: () => void;
  batal: () => void;
}) {
  return (
    <>
      {mode === 'pipa' || mode === 'aksesoris' || mode === 'area' || mode === 'potong' ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/75 px-3 py-2 text-[11px] leading-relaxed text-emerald-900">
          {mode === 'pipa'
            ? 'Klik untuk menambah titik, klik dua kali untuk menyelesaikan garis.'
            : mode === 'aksesoris'
              ? 'Klik peta untuk menempatkan satu titik aksesoris.'
              : mode === 'potong'
                ? splitArea
                  ? `Area dipilih: ${splitArea.properties?.nama || splitArea.properties?.kode || 'Tanpa nama'}. Gambar garis hingga memotong area sepenuhnya.`
                  : 'Pilih area GIS pada peta, lalu gambar garis potong hingga melewati batas area.'
                : 'Klik untuk membentuk area, lalu klik titik awal untuk menutup poligon.'}
          {liveMeasure && mode !== 'aksesoris' ? (
            <div className="mt-1 flex items-center gap-1.5 font-semibold">
              <Ruler className="h-3.5 w-3.5" /> ≈ {liveMeasure.luasM2 > 0 ? `${formatLuas(liveMeasure.luasM2)} · ` : ''}
              {formatKeliling(liveMeasure.kelilingM)}
            </div>
          ) : null}
          {liveAreaGeometry ? (
            <div className="mt-1 font-semibold">
              ≈ {liveAreaCustomerCount.toLocaleString('id-ID')} pelanggan di dalam
            </div>
          ) : null}
          <span className="ml-1 text-emerald-700">Esc untuk membatalkan.</span>
        </div>
      ) : null}
      {mode === 'gabung' ? (
        <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-950">
            <span>Pilih area sejenis</span>
            <span>{mergeIds.length} dipilih</span>
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-white p-2">
            {areaFeatures.length ? (
              areaFeatures.map((feature) => {
                const id = Number(feature.properties?.id);
                const checked = mergeIds.includes(id);
                return (
                  <label
                    key={id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-slate-700 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => {
                        const next = event.target.checked ? [...mergeIds, id] : mergeIds.filter((item) => item !== id);
                        setMergeIds(next);
                        if (event.target.checked && mainMergeId === null) setMainMergeId(id);
                        if (!event.target.checked && mainMergeId === id) setMainMergeId(next[0] ?? null);
                      }}
                      className="h-3.5 w-3.5 accent-emerald-700"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {feature.properties?.nama || feature.properties?.kode || `Area ${id}`}
                    </span>
                    <span className="text-[9px] uppercase text-slate-400">{feature.properties?.jenis || '—'}</span>
                  </label>
                );
              })
            ) : (
              <p className="p-2 text-[11px] text-slate-500">Tidak ada area GIS yang tersedia.</p>
            )}
          </div>
          {mergeIds.length > 0 ? (
            <SelectField
              label="Pertahankan atribut dari area utama"
              value={mainMergeId}
              options={areaFeatures
                .filter((feature) => mergeIds.includes(Number(feature.properties?.id)))
                .map((feature) => ({
                  value: String(feature.properties?.id),
                  label: feature.properties?.nama || `Area ${feature.properties?.id}`,
                }))}
              onChange={(value) => setMainMergeId(value ? Number(value) : null)}
            />
          ) : null}
          <button
            type="button"
            disabled={busy || mergeIds.length < 2}
            onClick={() => setConfirmGabung(true)}
            className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Gabungkan area terpilih
          </button>
        </div>
      ) : null}
      {mode === 'edit' || mode === 'hapus' ? (
        <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-900">
          {mode === 'edit'
            ? 'Pilih pipa, aksesoris, atau area yang dapat diedit. Tarik titik simpul untuk mengubah bentuk.'
            : 'Pilih objek digitasi pada peta untuk menghapusnya.'}
        </div>
      ) : null}
      {geometryEditFeature ? (
        <div className="flex gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-2">
          <div className="min-w-0 flex-1">
            {liveMeasure ? (
              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-emerald-900">
                <Ruler className="h-3 w-3" /> ≈ {liveMeasure.luasM2 > 0 ? `${formatLuas(liveMeasure.luasM2)} · ` : ''}
                {formatKeliling(liveMeasure.kelilingM)}
              </div>
            ) : null}
            {liveAreaGeometry ? (
              <div className="mb-1 text-[10px] font-semibold text-emerald-900">
                ≈ {liveAreaCustomerCount.toLocaleString('id-ID')} pelanggan di dalam
              </div>
            ) : null}

            <button className="dg-primary" onClick={lanjut}>
              Lanjut ke atribut
            </button>
          </div>
          <button type="button" onClick={batal}>
            Batal
          </button>
        </div>
      ) : null}
    </>
  );
}
