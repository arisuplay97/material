import { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, PencilLine } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { FormBak } from '@/components/distribusi/FormBak';
import { DemoBadge, StatusDot } from '@/components/distribusi/parts';
import { ambilFormBak, meterKeCmTeks, statusBak, useBakTerpilih, waktuTeks, type Pembacaan } from '@/lib/distribusi';

export default function PenjagaBak() {
  const { user, logout } = useAuth();
  const [data, setData] = useState<Awaited<ReturnType<typeof ambilFormBak>>>();
  const [error, setError] = useState('');
  const [bak, pilih] = useBakTerpilih(data?.bak);
  const [edit, setEdit] = useState<Pembacaan>();
  const terakhir = data?.terakhir.find((r) => r.bakId === bak?.id);
  const aktif = useRef<AbortController | null>(null);

  const muat = useCallback(async () => {
    aktif.current?.abort();
    const ctrl = new AbortController();
    aktif.current = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 30000);
    setError('');
    try {
      const hasil = await ambilFormBak(ctrl.signal);
      if (!ctrl.signal.aborted) setData(hasil);
    } catch (e) {
      if (aktif.current === ctrl) setError(ctrl.signal.aborted ? 'Koneksi terputus.' : (e as Error).message);
    } finally {
      clearTimeout(timer);
    }
  }, []);
  useEffect(() => {
    void muat();
    return () => aktif.current?.abort();
  }, [muat]);

  return (
    <main className="h-dvh overflow-y-auto bg-slate-50 dark:bg-zinc-950 text-foreground">
      <header className="flex items-center gap-3 px-5 py-3 bg-background border-b">
        <img src="/slip.png" alt="" className="size-8 object-contain" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold truncate">{user?.name}</div>
          <div className="text-xs text-muted-foreground">Perumdam Tirta Ardhia Rinjani</div>
        </div>
        <button onClick={logout} className="flex gap-2 items-center text-sm h-11">
          <LogOut size={16} /> Keluar
        </button>
      </header>
      <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
        {error ? (
          <div role="alert">
            {error}{' '}
            <button className="text-primary underline" onClick={muat}>
              Muat ulang
            </button>
          </div>
        ) : !data || !bak ? (
          <p role="status">{data ? 'Belum ada bak yang ditugaskan. Hubungi admin.' : 'Memuat lokasi…'}</p>
        ) : (
          <>
            <div className="px-1">
              <div className="flex gap-2 items-center text-xs text-muted-foreground mb-1">
                {bak.spam || 'Lokasi bak'} {bak.isDemo && <DemoBadge />}
              </div>
              {data.bak.length === 1 ? (
                <h1 className="text-2xl font-semibold tracking-tight">{bak.nama}</h1>
              ) : (
                <select
                  aria-label="Lokasi bak"
                  disabled={!!edit}
                  className="h-12 rounded-lg px-3 border bg-background w-full text-base font-medium"
                  value={bak.id}
                  onChange={(e) => pilih(Number(e.target.value))}
                >
                  {data.bak.map((b) => (
                    <option key={b.id} value={b.id}>
                      {[b.nama, b.spam].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <FormBak
              key={edit ? 'edit-' + edit.id : bak.id}
              bak={bak}
              edit={edit}
              onBatal={() => setEdit(undefined)}
              tersimpan={async () => {
                await muat();
                setEdit(undefined);
              }}
            />
            {terakhir && !edit && (
              <section className="flex items-center justify-between pl-1 gap-2">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Input terakhir Anda · {waktuTeks(terakhir.waktu)}</p>
                  <div className="flex items-center flex-wrap gap-3">
                    <strong className="text-base tabular-nums">{meterKeCmTeks(terakhir.tinggi)} cm</strong>
                    <StatusDot {...statusBak(bak, terakhir.tinggi)} />
                  </div>
                </div>
                <button
                  onClick={() => setEdit(terakhir)}
                  className="h-11 text-sm font-medium px-2 text-primary flex gap-1.5 items-center"
                >
                  <PencilLine size={15} /> Koreksi
                </button>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
