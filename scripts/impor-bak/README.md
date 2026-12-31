# Impor arsip bak November

Jalankan dari folder privat hasil ekstraksi paket November revisi kedua. Gunakan skrip dalam repo dengan path absolut. Paket dan foto tidak disimpan dalam Git. Proses ini berdiri sendiri dan tidak dijalankan oleh build maupun deployment.

- Pembacaan-Bak-November.csv berisi nama foto, nomor baris, nama lokasi, bulan, hari, sesi, tinggi dalam cm dan kode.
- sumber.csv memuat nama serta SHA-256 tiap foto.
- pemetaan.csv menghubungkan nomor baris dan nama lokasi ke bak_id serta nama_master.

Gunakan Python 3.10+, instal requirements.txt di lingkungan virtual dan pilih koneksi PostgreSQL yang berwenang melalui konfigurasi libpq. Pastikan nama database benar. Perintah tanpa opsi simpan adalah pratinjau. Jalankan dahulu pada database uji.

1. Jalankan tampung.py untuk validasi paket. Tambahkan --simpan untuk menulis ke dist_impor_bak. Angka nol dipertahankan. Pemeriksaan jumlah dan lokasi khusus untuk seleksi November yang disetujui.
2. Cocokkan pemetaan terhadap dist_bak. Pastikan tahun dan kedua jam WITA telah dikonfirmasi. Jika waktu belum diketahui atau berbeda tiap hari, cukup simpan di penampung.
3. Jalankan riwayat.py --tahun TAHUN --pagi HH:MM --sore HH:MM dengan nilai terverifikasi. Gunakan --demo untuk data contoh dan master demo. Tinjau pratinjau dan cadangan sebelum menambahkan --simpan. Konversi ke meter dilakukan saat menulis ke dist_pembacaan.
4. Bila ada ketidaksesuaian pada master, waktu, tinggi atau catatan yang sudah ada, periksa sumber dan hentikan impor. Jangan hapus riwayat untuk menghindari konflik.
