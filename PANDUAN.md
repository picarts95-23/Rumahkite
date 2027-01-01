# Rumah Kite: panduan pemasangan

Grup WhatsApp → Fonnte (nomor bot) → Supabase → web. Cadangan harian → Google Spreadsheet.

## 1. Database (Supabase)
1. Buat proyek, region Singapore. SQL Editor: jalankan `supabase/1_skema.sql`, lalu file data awal (disimpan pribadi, tidak ada di repositori).
2. Authentication > Users > Add user untuk tiap anggota. Matikan pendaftaran umum (Allow new users to sign up).
3. SQL Editor (ganti contoh ini; nomor diawali 62):

       insert into akses values ('istri@email.com','Istri','istri'), ('suami@email.com','Suami','suami');
       insert into anggota values ('628111','Istri','istri'), ('628222','Suami','suami');

4. SQL Editor: jalankan `supabase/3_pengaturan.sql` (menu Profil dan masuk dengan nomor HP).

5. SQL Editor: jalankan `supabase/4_ramadhan_resep.sql` (Ramadhan, Resep, warna jadwal).

6. SQL Editor: jalankan `supabase/5_kalender_sehat.sql` (Kalender, Sehat, pengingat), lalu perbarui fungsi WhatsApp.
7. SQL Editor: jalankan `supabase/6_latihan_menu.sql` (jadwal dan pengingat latihan, menu 30 hari), lalu perbarui fungsi WhatsApp dari `supabase/pasang-di-dashboard/wa-webhook.ts`.

Pengingat vitamin diatur di web: Sehat › Vitamin. Jadwal latihan dan jamnya: Sehat › Pengaturan. Ketik `pengingat` di grup untuk melihat daftarnya.

## 2. Fungsi server
Edge Functions: buat `wa-webhook` (index.ts + parser.js) dan `cadangan` (index.ts). Untuk keduanya **matikan "Verify JWT"**; masing-masing memakai kunci sendiri.
Secrets: `WEBHOOK_KEY`, `BACKUP_KEY` (dua teks acak panjang yang berbeda) dan `FONNTE_TOKEN`.

## 3. WhatsApp (Fonnte)
1. Siapkan nomor khusus bot, masukkan ke grup keluarga.
2. fonnte.com: tambah device, pindai QR, Autoread ON, aktifkan pesan grup, isi Webhook:
   `https://ID-PROYEK.supabase.co/functions/v1/wa-webhook?key=WEBHOOK_KEY`
3. Kirim satu pesan di grup, jalankan `select * from log_webhook order by id desc;`, salin `pengirim`:

       insert into grup values ('ID_GRUP','Keluarga');

## 4. Web
Isi `web/config.js` (Project URL dan anon/publishable key, **bukan** service_role). Seret folder `web` saja ke app.netlify.com/drop.

## 5. Cadangan Google Spreadsheet
Buat spreadsheet baru (jangan spreadsheet lama), tempel `cadangan-google-sheet/Kode.gs`, ikuti petunjuk di baris atasnya.
Bagikan hanya kepada suami/istri. Cadangan berjalan tiap malam, satu arah (mengubah spreadsheet tidak mengubah web).

## 6. Jurnal, program pribadi, foto, dan menu
Jalankan `supabase/8_pribadi.sql` di SQL Editor. Program makan dan latihan pribadi disimpan di tabel `program_pribadi` (tidak ditaruh di GitHub).
- Jurnal dan riwayat kesehatan: hanya pemiliknya lewat aplikasi (pemegang akun database tetap bisa melihat tabel). Tidak ikut cadangan Spreadsheet.
- Program dan foto profil: terlihat oleh suami dan istri.
- Atur → Menu & kunci: sembunyikan menu atau kunci dengan PIN (berlaku per perangkat).

## 7. Judul kategori dan catat makan tanpa "kal"
Jalankan `supabase/9_judul_kategori.sql`, lalu perbarui fungsi `smart-handler` dengan isi `supabase/pasang-di-dashboard/wa-webhook.ts`.
Di grup: `sarapan nasi 1, telur rebus 2` atau `nasi 1, tempe 2`; batalkan dengan `batal makan`.

## Siapa melihat apa
| | Suami/Istri | Anak |
|---|---|---|
| Uang rumah tangga, proyek | ya | tidak |
| Buku pribadi | ya, kecuali disembunyikan pemiliknya | tidak |
| Jadwal | semua | jadwal anak dan keluarga |
| Perintah WA | semua | hanya `agenda` |

Balasan bot di grup terlihat oleh semua anggota grup. Jika anak ada di grup, ia bisa membaca balasan saldo.

## Batasan
- Fonnte bukan API resmi WhatsApp: nomor bot bisa diblokir, pesan melewati server Fonnte, paket gratis dibatasi.
- Sambungan Fonnte, fungsi server, dan cadangan Sheet belum diuji di layanan aslinya.
