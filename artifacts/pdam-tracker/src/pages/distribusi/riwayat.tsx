import React, { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { DemoBadge, LoadState, MUTED, PAGE, PANEL, PageHeader, ROW, TD, TH } from '@/components/distribusi/parts';
import { Bak, Pembacaan, Sumber, SumberInput, Valve, ValveInput, adaDataDemo, angka, cmKeMeter, dariBar, meterKeCmTeks, keBar, keWaktuLokal, kirimDistribusi, satuanLabel, useDistribusi, waktuLokalSekarang } from '@/lib/distribusi';

type Jenis = 'semua' | 'sumber' | 'bak' | 'valve';
const JENIS_LABEL = { sumber: 'Debit sumber', bak: 'Tinggi bak', valve: 'Putaran valve' } as const;
const JENIS: { key: Jenis; label: string }[] = [
  { key: 'semua', label: 'Semua' },
  { key: 'sumber', label: 'Debit sumber' },
  { key: 'bak', label: 'Tinggi bak' },
  { key: 'valve', label: 'Putaran valve' },
];
const RENTANG = [
  { key: 7, label: '7 hari' },
  { key: 30, label: '30 hari' },
  { key: 90, label: '90 hari' },
];

interface Baris {
  key: string;
  jenis: 'sumber' | 'bak' | 'valve';
  waktu: string;
  objek: string;
  nilai: string;
  petugas: string;
  isDemo: boolean;
  catatan: string | null;
  bisaEdit: boolean;
  jejak: string | null;
  sumber:
    | { jenis: 'bak'; data: Pembacaan; bak: Bak | undefined }
    | { jenis: 'valve'; data: ValveInput; valve: Valve | undefined }
    | { jenis: 'sumber'; data: SumberInput; sumber: Sumber | undefined };
}

const tanggalJam = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

const INPUT =
  'h-11 text-[16px] md:h-8 md:text-[13px] w-full rounded-lg border border-[#e4e4e7] dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 tabular-nums outline-none focus:border-[#1368f6]';

function Kolom({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={cn('block text-[12px] mb-1', MUTED)}>{label}</span>
      {children}
    </label>
  );
}

function FormEdit({ baris, onBatal, onSimpan }: { baris: Baris; onBatal: () => void; onSimpan: () => Promise<void> }) {
  const src = baris.sumber;
  const bak = src.jenis === 'bak' ? src.bak : undefined;
  const [waktu, setWaktu] = useState(keWaktuLokal(src.data.waktu));
  const [nilai, setNilai] = useState(src.jenis === 'bak' ? meterKeCmTeks(src.data.tinggi) : String(src.jenis === 'valve' ? src.data.putaran : src.data.debit));
  const [tekanan, setTekanan] = useState(
    src.jenis === 'bak' && src.data.tekanan !== null && bak ? String(Number(dariBar(src.data.tekanan, bak).toFixed(3))) : '',
  );
  const [catatan, setCatatan] = useState(src.data.catatan ?? '');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = new Date(waktu);
    if (Number.isNaN(d.getTime())) return setGalat('Isi waktu catatan.');
    setSibuk(true);
    setGalat(null);
    try {
      const w = d.toISOString();
      const n = Number(nilai.replace(',', '.'));
      if (src.jenis === 'bak') {
        const tinggi = cmKeMeter(nilai);
        if (!Number.isFinite(tinggi)) {
          setGalat('Isi tinggi air dalam cm.');
          setSibuk(false);
          return;
        }
        const t = tekanan.trim() === '' ? null : Number(tekanan.replace(',', '.'));
        await kirimDistribusi('edit-pembacaan', {
          id: src.data.id,
          waktu: w,
          tinggi,
          tekanan: t === null ? null : bak ? keBar(t, bak) : t,
          catatan,
        });
      } else if (src.jenis === 'sumber') {
        await kirimDistribusi('edit-sumber', { id: src.data.id, waktu: w, debit: n, catatan });
      } else {
        await kirimDistribusi('edit-valve', { id: src.data.id, waktu: w, putaran: n, catatan });
      }
      await onSimpan();
    } catch (err) {
      setGalat((err as Error).message || 'Gagal menyimpan perubahan.');
      setSibuk(false);
    }
  };

  return (
    <form onSubmit={simpan} className="px-4 py-4 bg-[#fafafa] dark:bg-zinc-950/40">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[180px_140px_140px_1fr]">
        <Kolom label="Tanggal & jam">
          <input type="datetime-local" required max={waktuLokalSekarang()} value={waktu} onChange={(e) => setWaktu(e.target.value)} className={INPUT} />
        </Kolom>
        <Kolom label={src.jenis === 'bak' ? 'Tinggi air (cm)' : src.jenis === 'sumber' ? 'Debit (L/detik)' : 'Putaran' + (src.valve ? ' (maks. ' + angka(src.valve.putaranPenuh, 0) + ')' : '')}>
          <input inputMode="decimal" required value={nilai} onChange={(e) => setNilai(e.target.value)} className={INPUT} />
        </Kolom>
        {src.jenis === 'bak' ? (
          <Kolom label={'Tekanan outlet' + (bak ? ' (' + satuanLabel(bak) + ')' : '')}>
            <input inputMode="decimal" placeholder="Kosong" value={tekanan} onChange={(e) => setTekanan(e.target.value)} className={INPUT} />
          </Kolom>
        ) : (
          <div className="hidden lg:block" />
        )}
        <Kolom label="Catatan">
          <input maxLength={300} value={catatan} onChange={(e) => setCatatan(e.target.value)} className={INPUT} />
        </Kolom>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={sibuk} className="h-10 md:h-8 rounded-lg bg-[#18181b] dark:bg-zinc-100 px-3.5 md:px-3 text-[13px] font-medium text-white dark:text-zinc-900 disabled:opacity-60">
          {sibuk ? 'Menyimpan…' : 'Simpan perubahan'}
        </button>
        <button type="button" onClick={onBatal} disabled={sibuk} className={cn('h-10 md:h-8 rounded-lg px-3 text-[13px]', MUTED)}>
          Batal
        </button>
        {galat ? (
          <span role="alert" className="text-[12.5px] text-[#DC2626]">{galat}</span>
        ) : (
          <span className={cn('text-[12.5px]', MUTED)}>Nilai sebelumnya tetap tercatat dan baris ini diberi tanda Diedit.</span>
        )}
      </div>
    </form>
  );
}

function Segmen<T extends string | number>({ nilai, pilihan, onPilih }: { nilai: T; pilihan: { key: T; label: string }[]; onPilih: (k: T) => void }) {
  return (
    <div className="flex rounded-lg border border-[#e4e4e7] dark:border-zinc-700 p-0.5">
      {pilihan.map((p) => (
        <button
          key={String(p.key)}
          type="button"
          onClick={() => onPilih(p.key)}
          aria-pressed={nilai === p.key}
          className={cn('h-7 rounded-md px-2.5 text-[12.5px] transition-colors', nilai === p.key ? 'bg-[#f4f4f5] dark:bg-zinc-800 font-medium' : MUTED)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export default function RiwayatInput() {
  const [rentang, setRentang] = useState(30);
  const [jenis, setJenis] = useState<Jenis>('semua');
  const { data, loading, error, muat } = useDistribusi(rentang);
  const [edit, setEdit] = useState<string | null>(null);
  const isMobile = useIsMobile();

  const baris = useMemo<Baris[]>(() => {
    if (!data) return [];
    const bakById = new Map(data.bak.map((b) => [b.id, b]));
    const valveById = new Map([...data.valves, ...(data.valvesArsip ?? [])].map((v) => [v.id, v]));
    const rows: Baris[] = [];
    for (const p of data.pembacaan) {
      const bak = bakById.get(p.bakId);
      rows.push({
        key: 'b' + p.id,
        jenis: 'bak',
        waktu: p.waktu,
        objek: bak?.nama ?? 'Bak',
        nilai: meterKeCmTeks(p.tinggi) + ' cm' + (p.tekanan !== null && bak ? ', ' + angka(dariBar(p.tekanan, bak)) + ' ' + satuanLabel(bak) : ''),
        petugas: p.petugas,
        isDemo: p.isDemo,
        catatan: p.catatan,
        bisaEdit: p.bisaEdit,
        jejak: p.edit
          ? `Diedit ${tanggalJam(p.edit.pada)} oleh ${p.edit.oleh}. Sebelumnya ${meterKeCmTeks(p.edit.sebelum.tinggi)} cm, ${tanggalJam(p.edit.sebelum.waktu)}`
          : null,
        sumber: { jenis: 'bak', data: p, bak },
      });
    }
    for (const v of data.valveInputs) {
      const valve = valveById.get(v.valveId);
      const pct = valve ? Math.min(100, (v.putaran / valve.putaranPenuh) * 100) : null;
      rows.push({
        key: 'v' + v.id,
        jenis: 'valve',
        waktu: v.waktu,
        objek: valve?.nama ?? 'Valve',
        nilai: angka(v.putaran, 1).replace(',0', '') + (valve ? ' dari ' + angka(valve.putaranPenuh, 0) + ' putaran, ' + angka(pct ?? 0, 0) + '%' : ' putaran'),
        petugas: v.petugas,
        isDemo: v.isDemo,
        catatan: v.catatan,
        bisaEdit: v.bisaEdit,
        jejak: v.edit
          ? `Diedit ${tanggalJam(v.edit.pada)} oleh ${v.edit.oleh}. Sebelumnya ${angka(v.edit.sebelum.putaran, 1).replace(',0', '')} putaran, ${tanggalJam(v.edit.sebelum.waktu)}`
          : null,
        sumber: { jenis: 'valve', data: v, valve },
      });
    }
    const sumberById = new Map([...data.sumber, ...data.sumberArsip].map((s) => [s.id, s]));
    for (const s of data.sumberInputs) {
      const sumber = sumberById.get(s.sumberId);
      rows.push({
        key: 's' + s.id,
        jenis: 'sumber',
        waktu: s.waktu,
        objek: sumber?.nama ?? 'Sumber',
        nilai: s.debit <= 0 ? 'Mati, 0 L/detik' : angka(s.debit, 1) + ' L/detik',
        petugas: s.petugas,
        isDemo: s.isDemo,
        catatan: s.catatan,
        bisaEdit: s.bisaEdit,
        jejak: s.edit
          ? `Diedit ${tanggalJam(s.edit.pada)} oleh ${s.edit.oleh}. Sebelumnya ${angka(s.edit.sebelum.debit, 1)} L/detik, ${tanggalJam(s.edit.sebelum.waktu)}`
          : null,
        sumber: { jenis: 'sumber', data: s, sumber },
      });
    }
    return rows.sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());
  }, [data]);

  const tampil = jenis === 'semua' ? baris : baris.filter((b) => b.jenis === jenis);

  return (
    <div className={PAGE}>
      <PageHeader title="Riwayat input" demo={data ? adaDataDemo(data) : false}>
        <Segmen<Jenis> nilai={jenis} pilihan={JENIS} onPilih={setJenis} />
        <Segmen<number> nilai={rentang} pilihan={RENTANG} onPilih={setRentang} />
      </PageHeader>

      {!data ? (
        <LoadState loading={loading} error={error} />
      ) : (
        <section className={PANEL}>
          <div className="px-5 py-3.5 flex items-baseline justify-between gap-3">
            <h2 className="text-[14px] font-semibold">Catatan petugas</h2>
            <span className={cn('text-[12.5px] tabular-nums', MUTED)}>{angka(tampil.length, 0)} catatan</span>
          </div>
          <ul className="md:hidden">
            {tampil.map((r) => (
              <li key={r.key} className={ROW}>
                <div className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[13.5px] font-medium">{r.objek}</span>
                    <span className="text-[13.5px] font-medium tabular-nums text-right">{r.nilai}</span>
                  </div>
                  <div className={cn('mt-1 flex items-center justify-between gap-3 text-[12.5px]', MUTED)}>
                    <span className="tabular-nums">
                      {tanggalJam(r.waktu)} · {r.isDemo ? <DemoBadge /> : r.petugas}
                    </span>
                    {r.bisaEdit && (
                      <button
                        type="button"
                        onClick={() => setEdit(edit === r.key ? null : r.key)}
                        aria-expanded={edit === r.key}
                        className="-my-2 -mr-2 h-10 px-2 text-[13px] font-medium text-[#1368f6]"
                      >
                        {edit === r.key ? 'Tutup' : 'Edit'}
                      </button>
                    )}
                  </div>
                  {r.catatan && <p className={cn('mt-1.5 text-[12.5px]', MUTED)}>{r.catatan}</p>}
                  {r.jejak && (
                    <p className={cn('mt-1.5 text-[12px]', MUTED)}>
                      <span className="font-medium text-[#18181b] dark:text-zinc-200">Diedit</span>
                      {r.jejak.slice('Diedit'.length)}
                    </p>
                  )}
                </div>
                {isMobile && edit === r.key && (
                  <FormEdit
                    baris={r}
                    onBatal={() => setEdit(null)}
                    onSimpan={async () => {
                      await muat();
                      setEdit(null);
                    }}
                  />
                )}
              </li>
            ))}
            {tampil.length === 0 && (
              <li className={cn(ROW, 'px-4 py-8 text-center text-[13px]', MUTED)}>Belum ada catatan pada rentang ini.</li>
            )}
          </ul>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className={ROW}>
                  <th className={TH}>Tanggal &amp; jam</th>
                  <th className={TH}>Jenis</th>
                  <th className={TH}>Objek</th>
                  <th className={TH}>Nilai</th>
                  <th className={TH}>Petugas</th>
                  <th className={TH}>Catatan</th>
                  <th className={TH}><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {tampil.map((r) => (
                  <React.Fragment key={r.key}>
                    <tr className={ROW}>
                      <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>{tanggalJam(r.waktu)}</td>
                      <td className={cn(TD, 'whitespace-nowrap', MUTED)}>{JENIS_LABEL[r.jenis]}</td>
                      <td className={cn(TD, 'whitespace-nowrap')}>{r.objek}</td>
                      <td className={cn(TD, 'whitespace-nowrap tabular-nums font-medium')}>{r.nilai}</td>
                      <td className={cn(TD, 'whitespace-nowrap')}>{r.isDemo ? <DemoBadge /> : r.petugas}</td>
                      <td className={cn(TD, MUTED)}>
                        {r.catatan || ''}
                        {r.jejak && (
                          <div className="text-[12px]">
                            <span className="font-medium text-[#18181b] dark:text-zinc-200">Diedit</span>
                            {r.jejak.slice('Diedit'.length)}
                          </div>
                        )}
                      </td>
                      <td className={cn(TD, 'whitespace-nowrap text-right')}>
                        {r.bisaEdit && (
                          <button
                            type="button"
                            onClick={() => setEdit(edit === r.key ? null : r.key)}
                            aria-expanded={edit === r.key}
                            className="text-[12.5px] font-medium text-[#1368f6] hover:underline"
                          >
                            {edit === r.key ? 'Tutup' : 'Edit'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {!isMobile && edit === r.key && (
                      <tr className={ROW}>
                        <td colSpan={7} className="p-0">
                          <FormEdit
                            baris={r}
                            onBatal={() => setEdit(null)}
                            onSimpan={async () => {
                              await muat();
                              setEdit(null);
                            }}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                {tampil.length === 0 && (
                  <tr className={ROW}>
                    <td colSpan={7} className={cn(TD, 'py-8 text-center', MUTED)}>Belum ada catatan pada rentang ini.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
