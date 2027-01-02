# Perivelle Admin V2 · Audit tahap pertama

Baseline GitHub `bc4402f`. Dashboard produksi tetap menjadi sumber fungsi. Prototype hanya menjadi acuan desain. Audit mencakup kode antarmuka, perbandingan dengan prototype dan pengujian lokal dengan respons API sintetis. Tidak ada akses tulis produksi.

| Menu | Fungsi asli yang perlu dipertahankan | Perbedaan dengan prototype dan tindakan |
| --- | --- | --- |
| Overview | Ringkasan, antrean prioritas, statistik, availability, content health, refresh dan pintasan | Pertahankan Overdue, batas 200 permintaan dan statistik asli. Tambah ringkasan kebutuhan tindakan serta pintasan Producers dan Website Content. |
| Commissions | Delapan antrean, tabel, papan, statistik, pencarian, filter, pagination, drawer, harga, status pembayaran, revisi, arsip, ekspor dan perlindungan perubahan | Prototype hanya memuat editor dasar. Pertahankan drawer asli dan seluruh validasi. |
| Availability | Open, Limited slots, Waitlist, Closed, batch, teks slot, preview dan simpan manual | Hindari mengubah teks slot menjadi kapasitas angka seperti contoh. |
| Portfolio | Works, Categories, grid/list, urutan, filter, featured, media, status, kredit dengan peran dan urutan | Kredit sudah bisa diatur pada karya tersimpan. Tambahkan Missing credits memakai relasi asli. Jangan menulis kredit sebelum identitas karya tersedia. |
| Services | Layanan, paket, add-on, harga, urutan dan status | Editor label di prototype tidak mencakup rincian ini. |
| Producers | Profil, visibilitas, OC Gallery, pengaturan latar, pola dan posisi, daftar Work credits | Pertahankan relasi kredit. Jangan menggantinya dengan centang sederhana yang menghilangkan peran atau urutan. |
| Freebies | Pencarian, filter, urutan, upload MP3, sampul, pratinjau dan simpan | Pertahankan penanganan upload yang belum selesai dan peringatan perubahan. |
| Used media | Media yang dipakai, unggahan sesi, pencarian, pemilih media dan sumber pemakaian | Bukan daftar lengkap objek Storage. Pertahankan batas ini. |
| Audio Player | Pengaktifan player, sumber pool, kelayakan audio dan trek lama | Daftar contoh tidak mewakili cara pool produksi bekerja. |
| Website Content | 16 bagian, 469 field unik, pencarian, reset, draft, preview, publish, riwayat, restore dan konflik | Tambah kontrol sembunyikan preview tanpa membongkar editor. Pertahankan registry dan alur simpan. |
| Studio Links | Tautan, validasi, indikator perubahan, simpan per halaman | Pertahankan editor asli. |
| Legal & Forms | Versi ToS, bagian ToS, formulir dan versi, validasi, preview serta aturan versi terbit | Jangan mengubah dokumen terbit atau snapshot persetujuan lama. |
| Settings | Pintasan pengaturan dan ekspor CSV dengan konfirmasi privasi | Reset data demo tidak boleh masuk aplikasi asli. |

## Perilaku lintas menu

Pertahankan autentikasi, keluar akun, jalur hash, Ctrl K, tema, navigasi seluler, keyboard, fokus dialog, indikator loading/error, pembatalan saat ada perubahan, dan pemeriksaan data usang. Needs action menghitung permintaan yang menunggu tinjauan atau sudah melewati tenggat. Jumlahnya bisa bertumpang tindih dengan Active. Status Revision termasuk In production.

## Verifikasi

Jalankan `python tests/admin-workspace-smoke.py` dari root dengan Python Playwright dan Chromium tersedia. Bila diperlukan tetapkan CHROMIUM_PATH ke executable Chromium. Uji mengisolasi semua permintaan jaringan dan menolak metode selain GET. Data contoh bukan data klien.

- Cocokkan key editor dengan registry, bukan hanya jumlah label. General 6, Welcome 9, Navigation 24, Home 38, Works 46, Services 47, Studio 19, Commission 82, Track 45, Freebies 25, FAQ 57, License 22, Footer 10, Player 22, System 3, SEO 14.
- Uji filter tanpa kredit, produser tertentu, kembali ke semua, dua pintasan, dan tampil/sembunyikan preview.
- Periksa lebar dokumen pada 13 rute di 390, 768, 1024, 1366 dan 1920 px. Ini bukan uji semua dialog atau perangkat fisik.

## Tahap berikut

1. Uji alur Commissions di staging dengan data sintetis. Bandingkan status, nilai harga, filter, CSV dan peringatan perubahan sebelum dan sesudah.
2. Uji CRUD dan konflik perubahan di Portfolio, Producers dan Services. Pastikan mengedit satu kredit tidak mengganti kredit lain.
3. Uji media, upload, audio dan tautan di lingkungan terisolasi. Pastikan referensi tidak terhapus.
4. Uji draft, publish, konflik dan restore CMS serta penguncian versi legal di staging. Jangan gunakan data klien untuk uji tersebut.

Belum diuji dalam tahap ini: operasi tulis backend, upload asli, pemutaran audio produksi, ekspor aktual, autentikasi baru dan perangkat fisik. Hasil smoke test tidak membuktikan kesetaraan seluruh fitur end-to-end.
