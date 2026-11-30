import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Pencil } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { INPUT_DISTRIBUSI, MODULE_OPTIONS, ModuleKey } from '@/lib/access';
import { useDistribusi } from '@/lib/distribusi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface Account {
  id: number;
  name: string;
  username: string;
  isAdmin: boolean;
  modules: ModuleKey[];
  sumberIds: number[];
  bakIds: number[];
  isActive: boolean;
}

interface FormState {
  id: number | null;
  name: string;
  username: string;
  password: string;
  isAdmin: boolean;
  modules: ModuleKey[];
  sumberIds: number[];
  bakIds: number[];
}

const EMPTY_FORM: FormState = { id: null, name: '', username: '', password: '', isAdmin: false, modules: [], sumberIds: [], bakIds: [] };

/** Daftar centang lokasi tugas. Tidak ada yang dicentang berarti semua lokasi. */
function PilihLokasi({
  judul,
  semua,
  daftar,
  terpilih,
  onUbah,
}: {
  judul: string;
  semua: string;
  daftar: { id: number; nama: string }[];
  terpilih: number[];
  onUbah: (ids: number[]) => void;
}) {
  // Id yang sudah tidak ada di Master dibuang saat daftar diubah.
  const ada = terpilih.filter((id) => daftar.some((d) => d.id === id));
  return (
    <div className="space-y-1.5">
      <div className="text-[12.5px] font-medium">{judul}</div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {daftar.map((d) => (
          <label key={d.id} className="flex items-center gap-2 text-[12.5px]">
            <Checkbox
              checked={ada.includes(d.id)}
              onCheckedChange={(v) => onUbah(v === true ? [...ada, d.id] : ada.filter((id) => id !== d.id))}
            />
            {d.nama}
          </label>
        ))}
      </div>
      <p className="text-[12px] text-[#71717a]">{ada.length === 0 ? semua : 'Hanya yang dicentang.'}</p>
    </div>
  );
}

async function api(method: string, body?: unknown) {
  const res = await fetch('/api/users', {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || `Permintaan gagal (HTTP ${res.status}).`);
  return data;
}

function accessSummary(a: Account): string {
  if (a.isAdmin) return 'Semua modul dan kelola akun';
  const labels = MODULE_OPTIONS.filter((m) => a.modules.includes(m.key)).map((m) => m.label);
  return labels.length > 0 ? labels.join(', ') : 'Ringkasan utama saja';
}

export function UserAccounts() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const { data: distribusi } = useDistribusi(1);

  const load = useCallback(async () => {
    try {
      const data = await api('GET');
      setAccounts(data.users);
      setLoadError('');
    } catch (e: any) {
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isSelf = (id: number | null) => id !== null && String(id) === user?.id;
  const isNew = form?.id === null;

  const INPUT_KEYS = INPUT_DISTRIBUSI.map((m) => m.key);
  // Distribusi dicentang: ketiga hak isi ikut dicentang. Minimal satu hak isi harus tersisa.
  const toggleModule = (key: ModuleKey, checked: boolean) =>
    setForm((f) => {
      if (!f) return f;
      let mods = checked ? [...f.modules.filter((m) => m !== key), key] : f.modules.filter((m) => m !== key);
      if (key === 'distribusi') mods = checked ? [...mods.filter((m) => !INPUT_KEYS.includes(m)), ...INPUT_KEYS] : mods.filter((m) => !INPUT_KEYS.includes(m));
      if (INPUT_KEYS.includes(key) && !checked && !mods.some((m) => INPUT_KEYS.includes(m))) return f;
      return { ...f, modules: mods };
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      if (isNew) {
        await api('POST', form);
        toast.success(`Akun ${form.name} dibuat.`);
      } else {
        await api('PATCH', {
          id: form.id,
          name: form.name,
          modules: form.modules,
          sumberIds: form.sumberIds,
          bakIds: form.bakIds,
          ...(isSelf(form.id) ? {} : { isAdmin: form.isAdmin }),
          ...(form.password ? { password: form.password } : {}),
        });
        toast.success(form.password ? 'Akun diperbarui dan kata sandi diganti.' : 'Akun diperbarui.');
      }
      setForm(null);
      await load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (a: Account, isActive: boolean) => {
    try {
      await api('PATCH', { id: a.id, isActive });
      toast.success(isActive ? `Akun ${a.name} diaktifkan kembali.` : `Akun ${a.name} dinonaktifkan.`);
      await load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="rounded-xl border border-[#e5e7eb] dark:border-zinc-800 bg-white dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] dark:border-zinc-800 px-5 py-3.5">
        <div>
          <h2 className="text-[14px] font-semibold text-[#18181b] dark:text-zinc-100">Akun pengguna</h2>
          <p className="mt-0.5 text-[12.5px] text-[#71717a]">
            Tiap petugas memakai akunnya sendiri. Akses di luar modul yang dicentang ditolak oleh server.
          </p>
        </div>
        <Button size="sm" onClick={() => setForm(EMPTY_FORM)}>
          <Plus className="h-3.5 w-3.5" />
          <span>Tambah akun</span>
        </Button>
      </div>

      {loading ? (
        <p className="px-5 py-8 text-[13px] text-[#71717a]">Memuat daftar akun…</p>
      ) : loadError ? (
        <p className="px-5 py-8 text-[13px] text-[#dc2626]">{loadError}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#e5e7eb] dark:border-zinc-800 text-[12px] text-[#71717a]">
                <th className="px-5 py-2.5 font-medium">Nama</th>
                <th className="px-3 py-2.5 font-medium">Akses</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="border-b border-[#f4f4f5] dark:border-zinc-800/70 last:border-0">
                  <td className="px-5 py-3">
                    <div className="font-medium text-[#18181b] dark:text-zinc-100">
                      {a.name}
                      {isSelf(a.id) && <span className="ml-1.5 font-normal text-[#71717a]">(Anda)</span>}
                    </div>
                    <div className="text-[12px] text-[#71717a]">{a.username}</div>
                  </td>
                  <td className="px-3 py-3 text-[#3f3f46] dark:text-zinc-300">
                    <span className="font-medium">{a.isAdmin ? 'Admin' : 'Petugas'}</span>
                    <span className="text-[#71717a]"> · {accessSummary(a)}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className={a.isActive ? 'text-[#15803d]' : 'text-[#a1a1aa]'}>
                      {a.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setForm({ id: a.id, name: a.name, username: a.username, password: '', isAdmin: a.isAdmin, modules: a.modules, sumberIds: a.sumberIds ?? [], bakIds: a.bakIds ?? [] })
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Ubah</span>
                      </Button>
                      {!isSelf(a.id) && (
                        <Button variant="outline" size="sm" onClick={() => setActive(a, !a.isActive)}>
                          {a.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="sm:max-w-[460px]">
          {form && (
            <form onSubmit={submit} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{isNew ? 'Tambah akun' : 'Ubah akun'}</DialogTitle>
                <DialogDescription>
                  {isNew
                    ? 'Sampaikan username dan kata sandi ini langsung ke petugas yang bersangkutan.'
                    : form.username}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5">
                <Label htmlFor="acc-name">Nama</Label>
                <Input
                  id="acc-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  maxLength={120}
                  required
                />
              </div>

              {isNew && (
                <div className="space-y-1.5">
                  <Label htmlFor="acc-username">Username</Label>
                  <Input
                    id="acc-username"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                    pattern="[a-z0-9][a-z0-9._\-]{2,31}"
                    title="3-32 karakter: huruf kecil, angka, titik, strip, atau garis bawah"
                    placeholder="mis. budi.praya"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="acc-password">{isNew ? 'Kata sandi' : 'Kata sandi baru'}</Label>
                <Input
                  id="acc-password"
                  type="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  minLength={8}
                  required={isNew}
                  placeholder={isNew ? 'Minimal 8 karakter' : 'Kosongkan bila tidak diganti'}
                />
              </div>

              <div className="space-y-2">
                <Label>Hak akses</Label>
                <label className="flex items-start gap-2.5 rounded-lg border border-[#e4e4e7] dark:border-zinc-700 px-3 py-2.5">
                  <Checkbox
                    className="mt-0.5"
                    checked={form.isAdmin}
                    disabled={isSelf(form.id)}
                    onCheckedChange={(v) => setForm({ ...form, isAdmin: v === true })}
                  />
                  <span className="text-[13px] leading-snug">
                    <span className="font-medium">Admin</span>
                    <span className="block text-[12px] text-[#71717a]">Semua modul, termasuk mengelola akun.</span>
                  </span>
                </label>

                {!form.isAdmin && (
                  <div className="divide-y divide-[#f4f4f5] dark:divide-zinc-800 rounded-lg border border-[#e4e4e7] dark:border-zinc-700">
                    {MODULE_OPTIONS.map((m) => (
                      <label key={m.key} className="flex items-start gap-2.5 px-3 py-2.5">
                        <Checkbox
                          className="mt-0.5"
                          checked={form.modules.includes(m.key)}
                          onCheckedChange={(v) => toggleModule(m.key, v === true)}
                        />
                        <span className="text-[13px] leading-snug">
                          <span className="font-medium">{m.label}</span>
                          <span className="block text-[12px] text-[#71717a]">{m.desc}</span>
                        </span>
                        {m.key === 'distribusi' && form.modules.includes('distribusi') && (
                          <span className="ml-auto flex shrink-0 flex-col gap-1.5 pl-3" onClick={(e) => e.stopPropagation()}>
                            {INPUT_DISTRIBUSI.map((i) => (
                              <label key={i.key} className="flex items-center gap-2 text-[12.5px]" title={i.desc}>
                                <Checkbox checked={form.modules.includes(i.key)} onCheckedChange={(v) => toggleModule(i.key, v === true)} />
                                {i.label}
                              </label>
                            ))}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                )}

                {!form.isAdmin && form.modules.includes('distribusi') && distribusi && (
                  <div className="space-y-3 rounded-lg border border-[#e4e4e7] dark:border-zinc-700 px-3 py-2.5">
                    {form.modules.includes('in_sumber') && distribusi.sumber.length > 0 && (
                      <PilihLokasi
                        judul="Sumber yang boleh diisi"
                        semua="Tidak ada yang dicentang: boleh mengisi semua sumber."
                        daftar={distribusi.sumber}
                        terpilih={form.sumberIds}
                        onUbah={(sumberIds) => setForm({ ...form, sumberIds })}
                      />
                    )}
                    {(form.modules.includes('in_bak') || form.modules.includes('in_valve')) && distribusi.bak.length > 0 && (
                      <PilihLokasi
                        judul="Bak yang boleh diisi (tinggi air dan putaran valvenya)"
                        semua="Tidak ada yang dicentang: boleh mengisi semua bak."
                        daftar={distribusi.bak}
                        terpilih={form.bakIds}
                        onUbah={(bakIds) => setForm({ ...form, bakIds })}
                      />
                    )}
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Menyimpan…' : isNew ? 'Buat akun' : 'Simpan'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
