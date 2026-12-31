"""Impor foto pembacaan ke penampung PostgreSQL. Tidak mengubah master atau riwayat."""
import argparse
import calendar
import csv
from pathlib import Path
from hashlib import sha256
import re
import psycopg

DIR = Path.cwd()

def baca(path):
    with path.open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))

def ekstrak():
    sumber = {r['foto']: r['sha256'] for r in baca(DIR/'sumber.csv')}
    if not sumber or any(not re.fullmatch('[0-9a-f]{64}',h) for h in sumber.values()):
        raise ValueError('Sidik berkas sumber tidak lengkap.')
    paket = sha256(('seleksi-november-v2/' + ''.join(sorted(sumber.values()))).encode()).hexdigest()
    sel, lokasi, periode = {}, {}, set()
    for r in baca(DIR/'Pembacaan-Bak-November.csv'):
        i, bulan, d = (int(r[k]) for k in ('no_baris','bulan','hari'))
        sesi, n, kode, foto = (r[k].strip() for k in ('sesi','nama_lembar','kode','foto'))
        angka = r['tinggi_cm'].strip()
        if not angka or i==19 or n.casefold()=='bonjeruk':
            continue
        if not n or i<=0 or sesi not in ('pagi','sore') or lokasi.setdefault(i,n)!=n:
            raise ValueError('Lokasi atau sesi tidak konsisten pada baris '+str(i))
        if not 1<=d<=calendar.monthrange(2000,bulan)[1] or foto not in sumber:
            raise ValueError('Tanggal atau asal data tidak sah.')
        if (angka and (kode or not re.fullmatch(r'[0-9]{1,5}',angka))) or kode not in ('','T'):
            raise ValueError(f'Periksa {n}, {d} {sesi}.')
        k = (i,d,sesi)
        if k in sel: raise ValueError('Sel ganda '+str(k))
        periode.add(bulan)
        sel[k]=(paket,i,n,bulan,d,sesi,int(angka) if angka else None,kode or None,foto,sumber[foto])
    master = {int(r['no_baris']):r['nama_lembar'] for r in baca(DIR/'pemetaan.csv')}
    if periode!={11} or len(sel)!=672 or len(lokasi)!=15 or lokasi!=master or lokasi.get(1)!='Montong Dao':
        raise ValueError('Periksa kembali paket November dan pemetaan 15 lokasi.')
    return paket, list(sel.values())

DDL = """
CREATE TABLE IF NOT EXISTS public.dist_impor_bak (
    paket text NOT NULL, no_baris smallint NOT NULL, nama_lembar text NOT NULL,
    bulan smallint NOT NULL CHECK (bulan BETWEEN 1 AND 12),
    hari smallint NOT NULL CHECK (hari BETWEEN 1 AND 31),
    sesi text NOT NULL CHECK (sesi IN ('pagi','sore')),
    tinggi_cm integer CHECK (tinggi_cm >= 0),
    kode text CHECK (kode IS NULL OR (kode='T' AND tinggi_cm IS NULL)),
    foto text NOT NULL, sha256_foto text NOT NULL,
    dibuat timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(paket,no_baris,hari,sesi)
)
"""
KOLOM = 'paket,no_baris,nama_lembar,bulan,hari,sesi,tinggi_cm,kode,foto,sha256_foto'

def verifikasi(db,paket,data):
    isi = db.execute(f'SELECT {KOLOM} FROM public.dist_impor_bak WHERE paket=%s',(paket,)).fetchall()
    if set(isi)!=set(data):
        raise ValueError('Isi paket berbeda dari CSV. Transaksi dibatalkan tanpa menimpa data.')

def proses(db,paket,data):
    db.execute(DDL)
    with db.cursor() as c:
        c.executemany(f'INSERT INTO public.dist_impor_bak ({KOLOM}) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING',data)
        print('Sel baru',c.rowcount)
    verifikasi(db,paket,data)
    print('Sel, angka, nol, kode, kosong',db.execute("""
        SELECT count(*),count(tinggi_cm),count(*) FILTER (WHERE tinggi_cm=0),
               count(kode),count(*) FILTER (WHERE kode IS NULL AND tinggi_cm IS NULL)
        FROM public.dist_impor_bak WHERE paket=%s""",(paket,)).fetchone())

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--simpan',action='store_true',help='Tanpa opsi ini transaksi dibatalkan setelah pemeriksaan.')
    a=p.parse_args()
    paket,data=ekstrak()
    with psycopg.connect() as db:
        print('Database',db.info.dbname,'paket',paket)
        proses(db,paket,data)
        if not a.simpan: db.rollback()
    print('Tersimpan di penampung.' if a.simpan else 'Pratinjau. Tidak disimpan.')
