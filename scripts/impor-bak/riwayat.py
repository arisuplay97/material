"""Pindahkan angka yang sudah terverifikasi ke riwayat WebGIS sebagai impor arsip."""
import argparse
from datetime import datetime
from zoneinfo import ZoneInfo
from decimal import Decimal
import psycopg
from tampung import DIR, baca, ekstrak, verifikasi

WITA = ZoneInfo("Asia/Makassar")

def jadwal(pagi,sore):
    hasil = {k:datetime.strptime(s,'%H:%M').time() for k,s in [('pagi',pagi),('sore',sore)]}
    if not hasil['pagi'].hour < 12 <= hasil['sore'].hour:
        raise ValueError('Periksa jam pagi dan sore dalam WITA.')
    return hasil

def pindah(db,paket,data,peta,tahun,jam,*,uji=False,simpan=False):
    db.execute("SET LOCAL lock_timeout = '5s'")
    db.execute('LOCK TABLE public.dist_impor_bak IN SHARE MODE')
    verifikasi(db,paket,data)
    db.execute('LOCK TABLE public.dist_bak IN SHARE MODE')
    identitas = {r[1]:r[2] for r in data}
    tujuan, kapasitas = {}, {}
    for r in peta:
        if not str(r['bak_id']).strip(): continue
        i,bid = int(r['no_baris']),int(r['bak_id'])
        if i in tujuan or bid in kapasitas or identitas.get(i)!=r['nama_lembar']:
            raise ValueError(f'Pemetaan ganda atau salah di baris {i}.')
        master = db.execute('SELECT nama,tinggi_m,is_demo FROM public.dist_bak WHERE id=%s',(bid,)).fetchone()
        if not master or master[0]!=r['nama_master'] or master[2]!=uji:
            raise ValueError(f'Periksa nama, ID atau status demo master baris {i}.')
        tujuan[i]=bid
        kapasitas[bid]=master[1]
    angka = db.execute("""SELECT no_baris,bulan,hari,sesi,tinggi_cm,foto
        FROM public.dist_impor_bak WHERE paket=%s AND tinggi_cm IS NOT NULL
        ORDER BY no_baris,hari,sesi""",(paket,)).fetchall()
    kurang={row[0] for row in angka}-tujuan.keys()
    if kurang: raise ValueError('Bak belum dipetakan untuk baris '+str(sorted(kurang)))
    if not angka: raise ValueError('Tidak ada pembacaan angka.')
    awalan='Arsip '+paket+' | '
    kini=datetime.now(WITA)
    baru={}
    for i,bulan,hari,sesi,cm,foto in angka:
        bid=tujuan[i]
        waktu=datetime(tahun,bulan,hari,jam[sesi].hour,jam[sesi].minute,tzinfo=WITA)
        tinggi=Decimal(cm)/100
        if waktu>kini or tinggi>kapasitas[bid]:
            raise ValueError(f'Tanggal mendatang atau melebihi tinggi bak. Baris {i}, tanggal {hari} {sesi} ({cm} cm).')
        catatan=f'{awalan}{foto} baris {i} | tgl {hari} {sesi} WITA | {cm} cm'
        baru[catatan]=(bid,waktu,tinggi)
    if len(baru)!=len(angka): raise ValueError("Kunci arsip ganda.")
    if simpan: db.execute('LOCK TABLE public.dist_pembacaan IN SHARE ROW EXCLUSIVE MODE')
    terekam=db.execute("""SELECT catatan,bak_id,waktu,tinggi_m FROM public.dist_pembacaan
        WHERE starts_with(catatan,%s)""",(awalan,)).fetchall()
    if terekam:
        if len(terekam)==len(baru) and {c:(b,t,h) for c,b,t,h in terekam}==baru:
            return 0
        raise ValueError('Impor sebelumnya berbeda atau tidak lengkap. Tidak ditimpa.')
    # Jangan menambah catatan jika bak itu telah memiliki riwayat pada tanggal yang sama.
    hari_arsip={(b,t.date()) for b,t,h in baru.values()}
    bentrok=db.execute("""SELECT bak_id, (waktu AT TIME ZONE 'Asia/Makassar')::date
        FROM public.dist_pembacaan WHERE bak_id=ANY(%s) AND waktu >= %s AND waktu < %s""",
        (list(kapasitas),datetime(tahun,11,1,tzinfo=WITA),datetime(tahun,12,1,tzinfo=WITA))).fetchall()
    if hari_arsip.intersection(bentrok):
        raise ValueError('Sudah ada riwayat pada bak dan tanggal yang sama. Periksa sebelum melanjutkan.')
    if simpan:
        with db.cursor() as c:
            c.executemany("""INSERT INTO public.dist_pembacaan
                (bak_id,waktu,tinggi_m,catatan,petugas_nama,is_demo)
                VALUES (%s,%s,%s,%s,'Impor arsip',%s)""", [(*v,k,uji) for k,v in baru.items()])
            if c.rowcount!=len(baru): raise ValueError('Jumlah baris tidak cocok.')
    return len(baru)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--tahun',required=True,type=int)
    p.add_argument('--pagi',required=True,metavar='HH:MM')
    p.add_argument('--sore',required=True,metavar='HH:MM')
    p.add_argument('--demo',action='store_true',help='Hanya untuk bak berstatus demo.')
    p.add_argument('--simpan',action='store_true',help='Tanpa opsi ini hanya memeriksa.')
    a=p.parse_args()
    with psycopg.connect() as db:
        print('Database',db.info.dbname)
        n=pindah(db,*ekstrak(),baca(DIR/'pemetaan.csv'),a.tahun,jadwal(a.pagi,a.sore),uji=a.demo,simpan=a.simpan)
    print('Tersimpan' if a.simpan else 'Pratinjau tanpa penyimpanan',n,'angka baru.')
