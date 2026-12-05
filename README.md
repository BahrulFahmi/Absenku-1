# AbsenKu — edisi perusahaan

Sistem absensi dan manajemen karyawan (React + Vite + Supabase). Satu instalasi = satu perusahaan:
setiap klien mendapat proyek Supabase dan situs web sendiri.

- Portal karyawan: absen masuk/pulang dengan selfie dan GPS, istirahat, pengajuan cuti/izin/lembur/koreksi, slip gaji.
- Panel HR/admin: dashboard, karyawan, organisasi, lokasi & radius, shift, persetujuan, penggajian, laporan, pengumuman, WhatsApp, audit log.

## Arsitektur singkat

| Bagian | Isi |
| --- | --- |
| `supabase/migrations/0001_schema.sql` | Tabel, fungsi bantu (`has_perm`, `directory`, `public_settings`), PIN bcrypt |
| `supabase/migrations/0002_guards_rls.sql` | Trigger aturan bisnis + RLS + bucket Storage `selfies` & `attachments` |
| `supabase/migrations/0003_harden_functions.sql` | Cabut akses eksekusi fungsi internal |
| `supabase/migrations/0004_settings_shape.sql` | Menjaga bentuk pengaturan (semua role wajib ada) |
| `supabase/migrations/0005_pin_only_login.sql` | PIN unik per karyawan, dicari lewat HMAC berkunci rahasia + bcrypt |
| `supabase/migrations/0006_trash.sql` | Tempat Sampah: hanya Super Admin yang dapat menghapus (pindah ke sampah), memulihkan, atau hapus permanen |
| `supabase/migrations/0007_renumber_nik.sql` | Ubah ID semua karyawan ke format baru (awalan + nomor urut), dengan pratinjau |
| `supabase/migrations/0008_watzap.sql` | Kunci Watzap disimpan di skema `private` (tidak pernah ke browser); nomor HP rekan kerja ikut di `directory()` |
| `supabase/migrations/0009_wa_outbox_lock.sql` | Kotak keluar WhatsApp hanya bisa diubah admin; status "terhubung" selalu mengikuti kunci tersimpan |
| `supabase/migrations/0010_wa_provider.sql` | Pilihan penyedia WhatsApp: Watzap atau Fonnte |
| `supabase/functions/auth-login` | Login cukup PIN 6 angka, atau email + kata sandi. Batas 10 gagal per IP / 10 menit dan 300 gagal PIN total / 10 menit |
| `supabase/functions/admin-users` | Buat akun karyawan, reset PIN (PIN dibuat server dan dijamin unik), ganti kata sandi (khusus HR) |
| `supabase/functions/maps-resolve` | Mengurai link pendek Google Maps (`maps.app.goo.gl`) untuk form lokasi (khusus pengguna login) |
| `supabase/functions/wa-send` | Kirim notifikasi WhatsApp lewat Watzap.id atau Fonnte. Batas 60 pesan/jam per pengguna; karyawan hanya bisa mengirim ke nomor karyawan |
| `src/lib/places.js` | Titik lokasi dari link Google Maps/OSM, teks "lat, lng", atau pencarian nama tempat (OpenStreetMap Nominatim) |
| `src/lib/sync.js` | Memuat data sesuai hak akses dan mengirim perubahan ke Supabase |
| `src/lib/schema.js` | Pemetaan koleksi aplikasi ke tabel |
| `supabase/seed/` | Data uji perusahaan contoh (hanya untuk proyek uji) |

Yang dijaga server, bukan hanya tampilan:

- Jam absen memakai jam server. Lokasi dicek ulang terhadap radius, hari kerja, dan jendela check-in shift.
- Foto/lokasi simulasi ditolak. Data check-in tidak bisa diubah karyawan.
- Karyawan hanya membaca data miliknya. Nama dan nomor HP rekan kerja tersedia lewat `directory()` tanpa gaji, email, dan alamat.
- Hanya Payroll yang bisa mengubah gaji. Hanya Super Admin yang bisa memberi role Admin/Payroll.
- Pengajuan tidak bisa disetujui sendiri dan tidak bisa diputuskan dua kali.
- HR/Admin hanya dapat menonaktifkan data. Hanya Super Admin yang dapat menghapus: data pindah ke Tempat Sampah
  (tidak terlihat pengguna lain), lalu dapat dipulihkan atau dihapus permanen. Hapus langsung lewat API ditolak.
- Approver otomatis ditentukan server. Status penggajian harus berurutan. Audit log tidak bisa diubah atau dihapus.

## Instalasi untuk klien baru

1. Buat proyek Supabase baru untuk klien.
2. Jalankan semua file di `supabase/migrations/` berurutan (0001 sampai 0010), lewat SQL Editor atau `supabase db push`.
3. Deploy Edge Functions:
   - `supabase functions deploy auth-login --no-verify-jwt`
   - `supabase functions deploy admin-users`
   - `supabase functions deploy maps-resolve`
   - `supabase functions deploy wa-send`
4. Isi pengaturan awal dan akun Super Admin pertama. Contoh lengkapnya ada di `supabase/seed/make-seed.mjs`:
   - baris `settings` (nama perusahaan, zona waktu, role & permission);
   - satu user di `auth.users`, satu baris `profiles` dengan role `superadmin`, dan PIN lewat `select set_pin(...)`.
5. Buat file `.env` berisi URL proyek dan kunci *publishable* (bukan service role):

   ```
   VITE_SUPABASE_URL=https://<proyek>.supabase.co
   VITE_SUPABASE_KEY=sb_publishable_...
   ```

6. Jalankan `npm install`, lalu `npm run build`. Unggah isi `dist/` ke hosting statis (Netlify, Vercel, atau lainnya).
7. Login sebagai Super Admin. Isi departemen, jabatan, lokasi, dan shift, lalu tambahkan karyawan.
   PIN awal tiap karyawan muncul sekali di layar HR. Karyawan login cukup dengan PIN itu.
   PIN saja sudah memberi akses, jadi minta karyawan merahasiakannya.
8. WhatsApp (opsional). Klien berlangganan Watzap.id atau Fonnte sendiri, lalu:
   - di dashboard penyedia, pindai QR dengan WhatsApp nomor perusahaan;
   - Watzap: salin API key dan number key. Fonnte: salin token device (menu Device);
   - di AbsenKu buka menu WhatsApp › Hubungkan WhatsApp, pilih penyedia, tempel kunci, klik "Simpan & periksa".
   Kunci diperiksa ke penyedia dulu (tanpa mengirim pesan), lalu disimpan di server. Setelah itu notifikasi terkirim otomatis
   ke nomor HP di data karyawan. Tidak perlu server tambahan.

## Proyek uji

`supabase/seed/seed.sql` berisi perusahaan contoh "PT Nusantara Contoh". Buat ulang dengan perintah:
`node supabase/seed/make-seed.mjs > supabase/seed/seed.sql`.
Akun uji (email / kata sandi / PIN):

| Peran | Email | Kata sandi | PIN |
| --- | --- | --- | --- |
| Karyawan | budi@nusantara.co.id | budi1234 | 111111 |
| Atasan | rudi@nusantara.co.id | rudi1234 | 222222 |
| Admin HR + Payroll | rina@nusantara.co.id | admin1234 | 333333 |
| Super Admin | super@nusantara.co.id | super1234 | 444444 |

Jangan pakai akun ini di proyek produksi.

## Menjalankan lokal

```bash
npm install
npm run dev
```

## Catatan

- WhatsApp memakai API Watzap.id atau Fonnte (WhatsApp tidak resmi, lewat nomor yang dipindai QR). Kirim dalam jumlah wajar
  agar nomor tidak diblokir WhatsApp. Pesan yang gagal tetap bisa dikirim manual dari kotak keluar.
- Riwayat absensi yang dimuat ke aplikasi dibatasi 400 hari terakhir. Data lama tetap tersimpan di database.
