# Praya 3D

Model Three.js dipakai bersama oleh WebGIS dan penampil mandiri. Di WebGIS buka **Pemetaan GIS → Peta sebaran**, aktifkan **Kamera 3D**, lalu pilih **Jelajahi lokasi 3D**. Gunakan mesin MapLibre. Mode Leaflet hanya memiringkan peta. Pilihan lokasi memindahkan kamera tanpa mengubah filter pelanggan. Legenda dapat dibuka kembali melalui tombol di kanan.

WebGIS memuat model setelah 3D diaktifkan. Layer jaringan tetap berada di atas model. Penampil mandiri memuat paket geometri lokal per wilayah. Kedua peta memakai latar yang berbeda.

## Menjalankan

```bash
cd praya-3d
npm ci
npm run dev
```

Buka http://127.0.0.1:5188.

## Wilayah

| Kawasan | Parameter untuk penampil mandiri | Detail utama |
|---|---|---|
| Praya Barat | `?ke=penujak`, `?ke=batujai` | Bak terbuka, jembatan inspeksi, pintu air dan kolam olak |
| Pujut | `?ke=bandara`, `?ke=sengkol` | Sayap terminal, garbarata, apron serta deretan atap pasar |
| Kuta | `?ke=bilad`, `?ke=pantai` | Atap limas, pelataran masjid dan pesisir |
| Kuta | `?ke=sirkuit`, `?ke=pit` | Lintasan, pit lane, paddock dan tribun |

Bentuk tapak, garis pantai dan jalan bersumber dari [OpenStreetMap](https://www.openstreetmap.org/copyright) © OpenStreetMap contributors, ODbL. Rujukan denah mencakup way 202360717, 131492619, 702125112, 293489880, 942267289, 278760894 dan 1041715055 serta relasi 18265392. Penempatan visual mengacu juga pada [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9). Ketinggian, fasad, vegetasi, warna, perahu dan detail mekanis merupakan ilustrasi. Gunakan data survei PDAM untuk pekerjaan teknik.

Nama jalan mengikuti atribut OSM. Ruas tanpa nama dibiarkan kosong. Di WebGIS, layer nama jalan memakai OpenFreeMap untuk Esri dan citra Google tanpa label. Peta yang sudah berlabel memakai label bawaannya. Di penampil mandiri, label diambil dari paket lokal dan disaring ulang menurut arah kamera, skala dan ruang layar.

`src/lokasi.json` menyimpan tujuan kamera publik beserta ukuran tapak ilustratif dalam meter. Gerunung hanya muncul di WebGIS jika data bak memuat koordinat valid, nama Gerunung, dan `isDemo: false`. Penampil mandiri menandai lokasi contoh Gerunung pada mode Jaringan. Paket wilayah baru tidak memuat data pelanggan, lokasi bak internal ataupun pipa PDAM.

## Menyiapkan ulang data wilayah

Paket lokal dihasilkan dari [ekstrak Nusa Tenggara Geofabrik](https://download.geofabrik.de/asia/indonesia/nusa-tenggara.html) tanggal 31 Desember 2026. Berkas `.bin` berisi JSON terkompresi gzip. Sajikan sebagai berkas biner tanpa menambahkan header `Content-Encoding: gzip` secara manual. Dekompresi dilakukan oleh browser. Skrip memperbarui tiga paket dan `src/sirkuit.json`. Tinjau kembali tapak dan ID OSM bila menggunakan ekstrak lain.

```bash
python3 -m pip install osmium 'shapely>=2'
python3 siapkan_wilayah.py /path/to/nusa-tenggara-261231.osm.pbf
node --test tests/*.test.js
```

## Data Praya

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
