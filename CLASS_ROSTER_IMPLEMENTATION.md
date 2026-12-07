# Pengembangan Sistem Kelas TemanTumbuh

Branch: `feature/class-roster-username-login`

## Keputusan desain
- Login siswa memakai username + password.
- Guru BK mengimpor roster melalui file Excel dan hanya dapat membuat akun di kelas miliknya.
- Setiap Guru BK memiliki kelasnya sendiri (`per_teacher`).
- Guru BK tetap mendaftar dengan email, menunggu persetujuan Admin, dan masuk dengan email + password.
- Akun siswa lama dan tabel progres/chat tidak dihapus atau dibuat ulang.

## File
- `supabase/migrations/202612070001_class_roster_username_login.sql`: migrasi tambahan untuk kelas, username, proteksi relasi, dan ringkasan roster admin.
- `supabase/functions/student-login-lookup/index.ts`: memetakan username siswa ke alias email internal Supabase Auth.
- `supabase/functions/import-students/index.ts`: membuat akun siswa massal melalui Supabase Auth Admin API; hanya menerima token Guru BK aktif yang disetujui.
- `templates/temantumbuh_student_import_template.csv`: contoh header dan baris data Excel.

## Format Excel
Kolom wajib: `Nama`, `Kelas`, `Username`, `Password Awal`.
- Satu file/proses maksimal 200 siswa.
- Username 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.
- Password awal minimal 8 karakter.
- Kelas dalam setiap baris harus sama dengan kelas yang dipilih pada layar impor.
- Password awal tidak disimpan di tabel riwayat impor atau log.
- Siswa wajib mengganti password setelah login pertama.

## Cara kerja login username
Supabase Auth tetap menjadi satu-satunya pemeriksa password. Username siswa dipetakan ke alias email internal `<username>@students.temantumbuh.invalid`; alamat ini bukan alamat email untuk menerima pesan. Siswa masuk melalui `signInWithPassword({ email: alias, password })`. Email Guru BK/Admin tetap menggunakan alur login email yang sekarang.

## Deploy
1. Backup database Supabase terlebih dahulu.
2. Jalankan SQL migration di SQL Editor.
3. Deploy Edge Functions `student-login-lookup` dan `import-students`.
4. Pastikan secrets standar Supabase tersedia pada Edge Functions: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. Jangan pernah memasukkan service role key ke frontend/GitHub.
5. Uji login siswa dan impor pada akun uji sebelum mengaktifkan UI produksi.

## Catatan integrasi frontend
UI login dan dashboard Guru BK harus dihubungkan ke Edge Functions pada langkah integrasi berikutnya. Jangan mengubah alur login Guru BK/Admin. Untuk siswa lama, lakukan pemetaan username dan alias Auth secara terencana; jangan menghapus atau mengganti UUID akun karena UUID tersebut menjadi pemilik progres dan riwayat chat.
