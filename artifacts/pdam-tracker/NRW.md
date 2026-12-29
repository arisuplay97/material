# Neraca air bulanan

Menu **NRW** membuka `/nrw`. Admin memiliki akses otomatis. Untuk petugas, centang **NRW** pada pengaturan akun. Izin ini mencakup baca, input, ekspor dan koreksi semua wilayah. Sesi tamu tidak memiliki akses. Server membuat tabel PostgreSQL `nrw_bulanan` saat permintaan pertama yang sah, sehingga pengguna database perlu hak membuat tabel saat pemasangan.

## Sumber dan batas

Gunakan volume m³ untuk satu wilayah dan satu bulan kalender WITA. Cocokkan periode baca meter induk dan pemakaian pada rekap rekening. Catat referensi keduanya. Angka pada dashboard berasal dari input manual atau impor melalui template Excel. Belum ada penarikan otomatis dari billing, estimasi produksi sumber atau pembacaan tinggi bak.

- **Total masuk** merupakan seluruh air olahan yang masuk melewati batas yang dipilih, termasuk pasokan dari luar. Hindari menghitung dua kali meter yang berurutan. Jika bak berada di hulu batas, gunakan volume aktual yang disalurkan dari bak.
- **Transfer internal keluar** adalah aliran terukur yang diteruskan ke unit internal lain, di luar wilayah laporan. Di tingkat sistem penuh isikan 0. Penjualan air curah kepada pembeli eksternal masuk volume tertagih.
- **Volume tertagih** mencakup pemakaian resmi bermeter dan tanpa meter yang sudah diterbitkan rekeningnya. Pembayaran pelanggan tidak memengaruhi volume ini.
- **Konsumsi resmi tak tertagih** dan **estimasi kehilangan nonfisik** bersifat opsional. Isikan nol hanya jika diketahui nihil. Sel kosong berarti belum diketahui. Kehilangan fisik merupakan estimasi sisa neraca, sehingga tidak menunjukkan lokasi atau ukuran kebocoran tertentu.
- Lingkup Sistem, Cabang dan DMA memiliki neraca sendiri. Gunakan nama unik yang konsisten, misalnya kode DMA berikut nama cabang. Wilayah berbeda tidak dijumlahkan. Periksa aliran lintas batas, perubahan simpanan bak, beda periode dan kalibrasi meter sebelum menafsirkan selisih.

## Perhitungan

| Besaran | Rumus |
|---|---|
| Masuk bersih | Total masuk − transfer internal keluar |
| Volume NRW | Masuk bersih − volume tertagih |
| NRW (%) | 100 × volume NRW ÷ masuk bersih |
| Kehilangan air | NRW dalam m³ − konsumsi resmi tak tertagih |
| Estimasi kehilangan fisik | Kehilangan air − estimasi kehilangan nonfisik |
| Gabungan periode | 100 × jumlah volume NRW ÷ jumlah volume masuk bersih pada bulan yang terisi |

Acuan perhitungan mengikuti [neraca air yang dijelaskan Bank Dunia](https://ppp.worldbank.org/sites/default/files/2022-04/EE_NRW_report_2019_082.pdf#page=27) dan [pemantauan DMA dari JICA](https://openjicareport.jica.go.jp/pdf/12264008_02.pdf#page=110). Untuk wilayah internal, penyebut menggunakan aliran masuk bersih setelah transfer keluar. Angka volume disimpan dalam m³ dengan hingga tiga desimal, dikonversi ke liter bulat saat dihitung. Persentase ditampilkan dengan dua desimal. Bulan yang belum diisi tetap kosong. Perubahan dibandingkan bulan kalender sebelumnya dalam poin persentase.

## Validasi dan koreksi

Gunakan **Input laporan** atau **Impor Excel → Unduh template**. Pakai format teks YYYY-MM untuk bulan dan angka tanpa rumus untuk volume. Satu berkas memuat hingga 500 laporan baru. Impor ditolak seluruhnya bila satu saja baris tidak valid atau sudah tersimpan. Periksa ulang pasokan nol, tagihan yang melampaui pasokan dan komponen yang melebihi NRW. Aplikasi menahan hasil semacam ini agar petugas memeriksa selisihnya.

**Koreksi** mencatat versi baru untuk wilayah dan bulan yang sama. Database mempertahankan versi sebelumnya beserta nama petugas dan waktu simpan. Dashboard dan ekspor hanya mengambil versi terakhir. Perubahan bersamaan pada versi yang sama ditolak. Pengujian rumus dapat dijalankan dengan `node --test tests/nrw.test.ts` dari folder ini menggunakan Node 24.
