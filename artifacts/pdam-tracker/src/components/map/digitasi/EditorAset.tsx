import { useState, useEffect, useRef } from 'react';
import { Check, X, Loader2, Network } from 'lucide-react';
import { KECAMATAN_LIST } from '@/services/pdamDataService';
import { JENIS_AREA as JENIS, type TabelDigitasi } from '@/lib/digitasi';
import { pipaDekat, type Fitur, type Kandidat } from '@/lib/topologiDigitasi';
import { Field, SelectField } from './Isian';
import { formatLuas, formatKeliling } from './Bentuk';
import { Relasi } from './Relasi';
import type { DigitasiPanelProps } from '../DigitasiPanel';

type Props = Pick<DigitasiPanelProps, 'valves' | 'bak' | 'wilayah' | 'features'> & {
  formTable: TabelDigitasi;
  formFeature: Fitur;
  form: Record<string, any>;
  setForm: (v: Record<string, any>) => void;
  liveMeasure: { luasM2: number; kelilingM: number } | null;
  liveAreaCustomerCount: number;
  busy: boolean;
  kurva: boolean;
  hindariTumpang: boolean;
  setHindariTumpang: (v: boolean) => void;
  simpan: (pilihan: Kandidat[]) => void;
  batal: () => void;
  simpul: boolean;
  snap: boolean;
};
export function EditorAset({
  formTable,
  formFeature,
  form,
  setForm,
  liveMeasure,
  liveAreaCustomerCount,
  hindariTumpang,
  setHindariTumpang,
  features,
  simpul,
  snap,
  valves,
  bak,
  wilayah,
  busy,
  simpan,
  batal,
  kurva,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const baru = !formFeature.properties._tabel;
  const point = baru && formTable === 'gis_aksesoris';
  const [pilihTab, setTab] = useState('Atribut');
  const [dekat] = useState(() => (point ? pipaDekat(features, formFeature.geometry.coordinates) : []));
  const [pilihan, pilih] = useState<Kandidat[]>(() => (dekat.length === 1 && (simpul || snap) ? dekat : []));
  const nama = formTable === 'gis_pipa' ? 'pipa' : formTable === 'gis_area' ? 'area' : 'aksesoris';
  const ubah = (k: string, v: string) => setForm({ ...form, [k]: v });
  const valve = valves.find((v) => v.id === Number(form.valve_id));
  const salahBak = Boolean(form.bak_id && valve?.bakId && valve.bakId !== Number(form.bak_id));
  const jumlah = pilihan.filter((p) => !p.ujung).length;
  const judul = simpul ? 'Buat simpul jaringan' : (baru ? 'Tambah ' : 'Ubah ') + (kurva ? 'pipa melengkung' : nama);
  return (
    <dialog
      ref={dialog}
      aria-label={judul}
      className="dg-editor"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) batal();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header className="dg-between">
        <div>
          <h2>{judul}</h2>
          <small>
            {formTable === 'gis_area' && liveMeasure
              ? formatLuas(liveMeasure.luasM2) +
                ' · ' +
                formatKeliling(liveMeasure.kelilingM) +
                ' · ' +
                liveAreaCustomerCount +
                ' pelanggan'
              : formTable === 'gis_pipa' && liveMeasure
                ? liveMeasure.kelilingM.toLocaleString('id-ID', { maximumFractionDigits: 2 }) +
                  ' m · ' +
                  formFeature.geometry.coordinates.length +
                  ' titik'
                : point
                  ? formFeature.geometry.coordinates.map((n: number) => n.toFixed(7)).join(', ') + ' · WGS 84'
                  : form.kode_aksesoris || 'Data jaringan'}
          </small>
        </div>
        <button className="dg-icon" aria-label="Tutup formulir" onClick={batal} disabled={busy}>
          <X />
        </button>
      </header>
      {!simpul && (
        <nav className="dg-tabs">
          {['Atribut', 'Jaringan', 'Perawatan'].map((t) => (
            <button key={t} aria-pressed={pilihTab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
      )}
      <div className="dg-fields">
        {pilihTab === 'Atribut' && (
          <>
            {point && (
              <section className="dg-connect col-span-2">
                <div className="flex items-center gap-2">
                  <Network size={16} />
                  <strong>Sambungan pipa</strong>
                  <small className="ml-auto">Radius 5 m</small>
                </div>
                {!dekat.length ? (
                  <p>
                    {simpul
                      ? 'Tidak ada pipa yang dapat diedit. Pilih titik lebih dekat ke jalur pipa.'
                      : 'Tidak ada pipa yang dapat diedit dalam 5 m. Titik disimpan pada koordinat asli.'}
                  </p>
                ) : (
                  <>
                    {dekat.map((p) => {
                      const checked = pilihan.includes(p);
                      return (
                        <label className="flex items-center gap-2" key={p.id}>
                          <input
                            type="checkbox"
                            disabled={!checked && pilihan.length === 2}
                            checked={checked}
                            onChange={() => pilih(checked ? pilihan.filter((v) => v !== p) : [...pilihan, p])}
                          />
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate">{p.nama}</strong>
                            <small>
                              {p.kode} · {p.ujung ? 'ujung' : 'di sepanjang pipa'}
                            </small>
                          </span>
                          <span>{p.jarak.toFixed(2).replace('.', ',')} m</span>
                        </label>
                      );
                    })}
                    <p>
                      {pilihan.length === 2
                        ? 'Kedua pipa akan disambung di perpotongan terdekat.'
                        : pilihan.length
                          ? jumlah
                            ? 'Pipa akan dibagi menjadi dua ruas. Panjang tiap ruas dihitung ulang.'
                            : simpul
                              ? 'Titik sudah di ujung pipa. Pilih ruas lain.'
                              : 'Titik akan ditempatkan di ujung pipa.'
                          : simpul
                            ? 'Pilih satu ruas atau dua pipa yang berpotongan.'
                            : 'Tanpa pilihan, titik disimpan tanpa membagi pipa.'}
                    </p>
                  </>
                )}
              </section>
            )}
            {!simpul && (
              <>
                {formTable === 'gis_pipa' ? (
                  <>
                    <Field
                      label="Kode pipa"
                      value={form.kode_pipa}
                      onChange={(value) => setForm({ ...form, kode_pipa: value })}
                    />
                    <Field
                      label="Nama jalur"
                      value={form.nama_jalur}
                      onChange={(value) => setForm({ ...form, nama_jalur: value })}
                    />
                    <SelectField
                      label="Kategori"
                      value={form.kategori}
                      options={['Distribusi', 'Transmisi', 'Retikulasi']}
                      onChange={(value) => setForm({ ...form, kategori: value })}
                    />
                    <SelectField
                      label="Material"
                      value={form.material}
                      options={['PVC', 'HDPE', 'DIP', 'ACP', 'Baja']}
                      onChange={(value) => setForm({ ...form, material: value })}
                    />
                    <Field
                      label="Diameter (mm)"
                      type="number"
                      value={form.diameter_mm}
                      onChange={(value) => setForm({ ...form, diameter_mm: value })}
                    />
                    <Field
                      label="Tekanan (bar)"
                      type="number"
                      value={form.tekanan_bar}
                      onChange={(value) => setForm({ ...form, tekanan_bar: value })}
                    />
                    <SelectField
                      label="Status"
                      value={form.status}
                      options={['Aktif', 'Tidak Aktif', 'Perbaikan']}
                      onChange={(value) => setForm({ ...form, status: value })}
                    />
                    <Field label="SPAM" value={form.spam} onChange={(value) => setForm({ ...form, spam: value })} />
                  </>
                ) : null}
                {formTable === 'gis_aksesoris' ? (
                  <>
                    <Field
                      label="Kode aksesoris"
                      value={form.kode_aksesoris}
                      onChange={(value) => setForm({ ...form, kode_aksesoris: value })}
                    />
                    <Field
                      label="Nama aksesoris"
                      value={form.nama_aksesoris}
                      onChange={(value) => setForm({ ...form, nama_aksesoris: value })}
                    />
                    <SelectField
                      label="Kategori"
                      value={form.kategori}
                      options={[
                        'valve',
                        'hydrant',
                        'air valve',
                        'washout',
                        'reservoir',
                        'bpt',
                        'ipa',
                        'sumber',
                        'pompa',
                        'meter induk',
                      ]}
                      onChange={(value) => setForm({ ...form, kategori: value })}
                    />
                    <Field label="Tipe" value={form.tipe} onChange={(value) => setForm({ ...form, tipe: value })} />
                    <Field
                      label="Diameter (mm)"
                      type="number"
                      value={form.diameter_mm ?? form.atribut?.diameter_mm}
                      onChange={(value) => setForm({ ...form, diameter_mm: value })}
                    />
                    <SelectField
                      label="Kondisi"
                      value={form.kondisi}
                      options={['Baik', 'Perlu Perbaikan', 'Rusak']}
                      onChange={(value) => setForm({ ...form, kondisi: value })}
                    />
                  </>
                ) : null}
                {formTable === 'gis_area' ? (
                  <>
                    <SelectField
                      label="Jenis area"
                      value={form.jenis}
                      options={JENIS}
                      onChange={(value) => setForm({ ...form, jenis: value })}
                    />
                    <Field
                      label="Nama area"
                      value={form.nama}
                      onChange={(value) => setForm({ ...form, nama: value })}
                    />
                    <Field label="Kode" value={form.kode} onChange={(value) => setForm({ ...form, kode: value })} />
                    <Field label="SPAM" value={form.spam} onChange={(value) => setForm({ ...form, spam: value })} />
                    <SelectField
                      label="Wilayah"
                      value={form.kode_wilayah}
                      options={wilayah.map((item) => ({ value: item.kode, label: `${item.kode} · ${item.nama}` }))}
                      onChange={(value) => setForm({ ...form, kode_wilayah: value })}
                    />
                    <SelectField
                      label="Kecamatan"
                      value={form.kode_kecamatan}
                      options={KECAMATAN_LIST.map((item) => ({
                        value: item.kode,
                        label: `${item.kode} · ${item.nama}`,
                      }))}
                      onChange={(value) => setForm({ ...form, kode_kecamatan: value })}
                    />
                    <SelectField
                      label="Valve terkait"
                      value={form.valve_id}
                      options={valves.map((item) => ({
                        value: String(item.id),
                        label: item.nama || `Valve ${item.id}`,
                      }))}
                      onChange={(value) =>
                        setForm({
                          ...form,
                          valve_id: value,
                          bak_id: valves.find((v) => String(v.id) === value)?.bakId ?? form.bak_id,
                        })
                      }
                    />
                    <SelectField
                      label="Bak terkait"
                      value={form.bak_id}
                      options={bak.map((item) => ({ value: String(item.id), label: item.nama || `Bak ${item.id}` }))}
                      onChange={(value) => setForm({ ...form, bak_id: value })}
                    />
                    <Field
                      label="Warna (opsional)"
                      value={form.warna}
                      onChange={(value) => setForm({ ...form, warna: value })}
                    />
                    <label className="col-span-2 flex cursor-pointer items-start gap-2 rounded-lg border border-emerald-100 bg-emerald-50/70 p-3 text-[11px] leading-relaxed text-emerald-950">
                      <input
                        type="checkbox"
                        checked={hindariTumpang}
                        onChange={(event) => setHindariTumpang(event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
                      />
                      <span>
                        <strong>Hindari tumpang tindih</strong>
                        <br />
                        Kurangi bagian yang sudah tertutup area dengan jenis sama.
                      </span>
                    </label>
                  </>
                ) : null}
              </>
            )}
          </>
        )}
        {pilihTab === 'Jaringan' && (
          <>
            {formTable === 'gis_pipa' && (
              <Field label="Sumber air" value={form.sumber_air} onChange={(v) => ubah('sumber_air', v)} />
            )}
            {formTable !== 'gis_area' && (
              <>
                <Field
                  label="Elevasi (m)"
                  type="number"
                  value={form.elevasi_m}
                  onChange={(v) => ubah('elevasi_m', v)}
                />
                <Field
                  label="Kedalaman (cm)"
                  type="number"
                  value={form.kedalaman_cm}
                  onChange={(v) => ubah('kedalaman_cm', v)}
                />
              </>
            )}
            <Relasi form={form} ubah={ubah} valves={valves} bak={bak} pipa={formTable === 'gis_pipa'} />
          </>
        )}
        {pilihTab === 'Perawatan' && (
          <>
            <Field label="Nomor aset" value={form.referensi_aset} onChange={(v) => ubah('referensi_aset', v)} />
            <Field label="Nomor seri" value={form.nomor_seri} onChange={(v) => ubah('nomor_seri', v)} />
            {formTable === 'gis_pipa' ? (
              <Field
                label="Tahun pasang"
                type="number"
                value={form.tahun_pasang}
                onChange={(v) => ubah('tahun_pasang', v)}
              />
            ) : (
              <SelectField
                label="Status aset"
                value={form.status_aset}
                options={['Aktif', 'Dalam perbaikan', 'Nonaktif', 'Dilepas']}
                onChange={(v) => ubah('status_aset', v)}
              />
            )}
            <label className="col-span-2 text-xs font-semibold text-slate-600">
              Catatan pemeliharaan
              <textarea
                className="dg-input mt-2 font-normal"
                rows={5}
                maxLength={2000}
                placeholder="Tanggal, pekerjaan, dan hasil pemeriksaan"
                value={form.pemeliharaan ?? ''}
                onChange={(e) => ubah('pemeliharaan', e.target.value)}
              />
            </label>
            <small className="col-span-2">Nama petugas dan waktu penyimpanan tercatat di riwayat aset.</small>
          </>
        )}
        {salahBak && <p className="col-span-2 dg-warning">Bak dan valve terkait tidak cocok. Periksa tab Atribut.</p>}
      </div>
      <footer className="flex items-center justify-end gap-3">
        <button className="dg-link" disabled={busy} onClick={batal}>
          Batal
        </button>
        <button
          className="dg-primary"
          disabled={busy || salahBak || (simpul && (!pilihan.length || !jumlah))}
          onClick={() => simpan(pilihan)}
        >
          {busy ? <Loader2 className="animate-spin" size={15} /> : <Check size={15} />}{' '}
          {simpul ? 'Buat simpul' : 'Simpan ke GIS'}
        </button>
      </footer>
    </dialog>
  );
}
