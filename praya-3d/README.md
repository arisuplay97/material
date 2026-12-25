# Praya 3D

Contoh peta 3D kota Praya (Three.js) dengan jaringan pipa PDAM. Berdiri sendiri: belum terhubung ke aplikasi `pdam-tracker` dan belum dipasang di web.

## Menjalankan

```bash
cd praya-3d
npm ci
npm run dev
```

Buka http://127.0.0.1:5188.

## Data

| Berkas | Isi | Di Git? |
|---|---|---|
| `public/data/kota.json`, `public/data/tutupan.png` | Bangunan, jalan, air, pohon hasil olahan OpenStreetMap | Ya |
| `public/data/jaringan.json` | Pipa dari tabel `gis_pipa` | Tidak, karena repo ini publik |
| `data/osm.json`, `data/pipa.ndjson` | Data mentah untuk `siapkan.py` | Tidak |

Tanpa `jaringan.json`, kota tetap tampil tetapi pipanya kosong.

`siapkan.py` membuat ketiga berkas `public/data` dari `data/osm.json` (Overpass, `out geom`, bbox `-8.730,116.250,-8.685,116.300`) dan `data/pipa.ndjson` (satu Feature GeoJSON EPSG:4326 per baris). Perlu `numpy`, `scipy`, `shapely`, dan `pillow`.

## Landmark

SMAN 1 Praya, Lapangan Muhajirin, dan Kantor PDAM dimodelkan di `src/landmark.js` dari foto jalan Oktober 2025 dan citra satelit. Ukuran, tinggi, dan sisi yang tidak terlihat di foto adalah perkiraan.

Data peta © OpenStreetMap contributors, lisensi ODbL.
