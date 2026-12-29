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

### Tampilan kota dan kualitas gambar

Jika data pipa tersedia, halaman utama tetap membuka jaringan. Tanpa data pipa, kamera membuka Masjid Agung Praya dalam mode Kota. Memilih landmark mengaktifkan mode Kota agar bangunan tidak transparan. Pilih Jaringan untuk melihat pipa lagi.

| Parameter | Fungsi |
|---|---|
| `?ke=masjid` | Halaman Masjid Agung Praya |
| `?ke=lap` | Lapangan Muhajirin, dengan sekolah dan pendopo di sekitarnya |
| `?ke=masjid&fokus=0` | Ketajaman merata. Tombol fokus di bawah kompas mengubah efek miniatur. |
| `?ke=lap&bersih` | Sembunyikan kontrol, tetap cantumkan atribusi peta |
| `?ringan` | Kurangi resolusi bayangan, detail vegetasi dan efek pascaproses. Otomatis untuk layar sentuh dengan penunjuk utama kasar. |
| `?hd` | Pakai kualitas tinggi pada perangkat sentuh yang mendukung WebGL 2 |
| `?foto` | Render satu frame untuk tangkapan layar otomatis. Hapus parameter ini untuk navigasi interaktif. |

### Tangkapan layar PNG

Saat server Vite berjalan di port 5188, buka terminal kedua di folder ini. Arahkan variabel `CHROME` ke Chrome atau Chromium lokal. Perintah pertama menyimpan dua sudut standar. Perintah kedua mengambil tampak depan masjid. Direktori bawaan adalah `~/shots-3d`. Resolusi bawaan 1920 × 1080 dapat diubah melalui `WIDTH` dan `HEIGHT`. Untuk perangkat dengan memori grafik terbatas, gunakan ukuran lebih kecil.

```sh
CHROME=/usr/bin/chromium node foto.mjs
CHROME=/usr/bin/chromium node foto.mjs 'Masjid-Agung-Fasad-HD::v=-800.5,-540,285,1.395,1.016&mode=kota&bersih'
```

### Acuan dan batas ketelitian

Model khusus Masjid Agung di `src/masjid.js` menggunakan sumbu lokal dari kubah ke kolam. Lapangan, panggung, kios dan pendopo di `src/landmark.js` menggunakan denah lokal Muhajirin. Posisi relatif mengikuti tampak udara. Tinggi bangunan, detail fasad yang tertutup, vegetasi, kendaraan dan semburan air adalah perkiraan visual. Bangunan lain masih menggunakan data OpenStreetMap dan bentuk yang dibuat oleh program. Gunakan hasil ini untuk visualisasi. Pengukuran aset di lapangan memerlukan data survei.

Acuan visual yang digunakan untuk memeriksa bentuk dan tata letak meliputi [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9), [fasad masjid](https://insidelombok.id/lombok-tengah/renovasi-masjid-agung-praya-pemda-loteng-siapkan-anggaran-rp50-miliar/), [pandangan dari udara](https://ntb.indozone.id/lifestyle/2486595209/kenapa-lombok-dijuluki-pulau-seribu-masjid-ini-sejarah-dan-faktanya), [pendopo](https://ebsp.kemenpora.go.id/esarpras/index.php/property/534/id/alun_alun_muhajirin), [kolam](https://koranlombok.id/2024/04/16/air-mancur-habiskan-anggaran-3-miliar-pemanfaatannya-seperti-apa/) dan [jalur taman](https://mataram.antaranews.com/berita/402763/alun-alun-tastura-lombok-tengah-jadi-sumber-pad-2025). Foto dan citra referensi tidak disertakan dalam aplikasi.

### Kantor Bupati, PDAM dan SMAN 1

Pilih **Kantor Bupati** atau buka `?ke=bupati`. Denah menggunakan sumbu kubah sebagai pusat dan menghadap Jalan Raden Puguh. Model mengacu pada citra udara dan [tampak depan dari Diskominfo Lombok Tengah](https://diskominfo.lomboktengahkab.go.id/uploads/playlist/proklim.png). Permukaan tanah diperluas 390 m ke barat untuk memuat tapak di tepi peta. Tutupan lahan pada perluasan ini berupa ilustrasi. Ornamen, lambang, kendaraan, elevasi dan sebagian sisi gedung adalah pendekatan visual. `?ke=pdam` dan `?ke=sma` membuka tampak dua kompleks di sekitar Muhajirin.

### Simbol jaringan

Sumbu pipa mengikuti koordinat di `jaringan.json`. Ketebalan simbol menyesuaikan jarak kamera dan ukuran layar, sehingga tidak dapat diukur sebagai diameter fisik. Klik ruas untuk melihat data. Warna mengikuti kelas diameter. Diameter yang belum diisi dikelompokkan terpisah. Tanpa berkas jaringan, aplikasi tidak menampilkan ruas simulasi. Jalankan `node --test tests/*.test.js` untuk menguji geometri dan pengelompokan diameter.
