# SPHA – Sistem Pengurusan Hafazan Al-Quran (Juzuk 30)

Aplikasi web berbilang pengguna (Admin / Guru / Ibu bapa) untuk sekolah atau pusat tahfiz.
**Status: Fasa 1–6 siap (kod). Penerapan sebenar perlu dibuat oleh anda di VPS/hos; lihat DEPLOY.md.**

## Menjalankan
```bash
npm install
npm start            # http://localhost:3000
npm test             # 17 ujian RBAC / keselamatan
```
Semasa permulaan pertama, akaun `admin` dicipta dan **kata laluan rawak dicetak di konsol** (atau tetapkan `ADMIN_PASSWORD`). Admin diwajibkan menukarnya semasa log masuk pertama.
Pemboleh ubah persekitaran: `PORT`, `DB_PATH` (lalai `data/spha.db`), `COOKIE_SECURE=1` (wajib jika di belakang HTTPS), `ADMIN_PASSWORD`.
Sandaran: Tetapan → Muat turun sandaran. Pulihkan: hentikan pelayan, `npm run restore -- fail.db`.

## Seni bina
- **Backend:** Node.js 22 + Express 5, `better-sqlite3` (SQLite, mod WAL, kunci asing aktif). Skema ditulis serasi PostgreSQL supaya boleh dipindahkan ke Supabase/Postgres kemudian.
- **Frontend:** JavaScript asli (SPA, tanpa build), servis statik dari `public/`. CSP ketat (tiada skrip sebaris).
- **Pengesahan:** kata laluan bcrypt; sesi token rawak 256-bit (disimpan sebagai hash SHA-256 di DB), kuki `HttpOnly` + `SameSite=Lax`; tamat 12 jam; had cubaan log masuk (5 gagal = kunci 15 min); kata laluan sementara dijana pelayan dan wajib ditukar.
- **CSRF:** semua permintaan mengubah data wajib membawa header `X-SPHA`.
- **RBAC dikuatkuasakan di pelayan** (`src/server.js`): setiap laluan menyemak peranan; setiap akses data murid melalui `studentFor()`/`scope()` – guru hanya murid dalam `teacher_students`, ibu bapa hanya `parent_students` (baca sahaja). Akses tanpa kebenaran memulangkan 404 (tidak mendedahkan kewujudan rekod). Menu yang disembunyikan di frontend hanyalah kemudahan.
- **Audit log:** setiap tambah/ubah/padam/log masuk direkod (siapa, bila, nilai sebelum & selepas).

## Skema pangkalan data (`src/db.js`)
users, roles, teachers, parents, students, classes, parent_students, teacher_students, surah (37, diseed), memorization_progress, memorization_records (ayat), tasmi_sessions, assessments, tajwid_errors, murajaah_records, daily_activities*, notifications, monthly_reports*, audit_logs, settings, sessions.
(* jadual sudah wujud, modul/UI belum dibina.)

## Andaian
- Kelas tidak memberi akses automatik kepada guru kelas; akses hanya melalui penugasan guru–murid (butang "Tetapkan guru kelas kepada semua murid" disediakan).
- "Telah dihafal" = hafal + lancar + perlu diperbaiki + perlu murajaah. Peratus pencapaian mengikut ayat.
- **Status hafazan tidak pernah berubah automatik.** Guru mesti memilihnya (dalam borang sesi atau butiran surah).
- Markah keseluruhan = purata berpemberat 5 kriteria; pemberat & ambang gred boleh dikonfigurasi admin dan dikira semasa paparan (konsisten untuk semua rekod).
- Murajaah dianggap tertunggak jika tarikh jadual dilepasi, atau melebihi ambang hari (lalai 14), atau berstatus "perlu murajaah". Cadangan jarak mengikut kelancaran: 1→1 hari, 2→1, 3→2, 4→4, 5→7 (boleh diubah guru).
- Padam murid memadam semua rekodnya (cascade) dan direkod dalam audit log; "nyahaktif" disyorkan.

## Fasa 4 (siap)
Laporan bulanan setiap murid (tab "Laporan bulanan"): sesi tasmi', surah & ayat baharu, murajaah, perkembangan kelancaran/tajwid berbanding bulan lalu, kekuatan & kelemahan, kesalahan diperbaiki/belum, ulasan guru dan sasaran bulan berikutnya. PDF dijana di pelayan (`/api/students/:id/report.pdf?month=YYYY-MM`) dengan semakan akses yang sama seperti paparan. Guru menyimpan ulasan; ibu bapa dimaklumkan sekali apabila ulasan pertama bulan itu disimpan. Tab "Sejarah" membolehkan ibu bapa memilih tarikh/bulan/tahun. Nota: PDF menggunakan fon Helvetica; aksara Arab dalam nama/catatan dipaparkan sebagai `?`.

## Belum dibina
- **Fasa 5 (siap):** rekod harian (kalendar + senarai), heatmap tahunan + rentetan konsistensi, laporan admin (8 jenis; Excel, PDF, cetak), pusat notifikasi. Nota: sesi tasmi' dikira sebagai hafazan baharu/murajaah dalam heatmap; aksara Arab dalam PDF dipaparkan sebagai `?`; integrasi WhatsApp/e-mel belum dibina.
- **Fasa 6:** penerapan production (HTTPS, proses pengurusan, sandaran berjadual).

## Nota & bahan
Menu "Nota & bahan": teks dan/atau lampiran (PDF, PNG, JPG, TXT, DOCX, XLSX, PPTX, maks 5 MB; disimpan dalam pangkalan data dan masuk sandaran). Nota umum (semua murid) hanya boleh dicipta pentadbir; nota murid boleh dicipta pentadbir atau guru yang ditugaskan. Ibu bapa hanya membaca/muat turun nota umum dan nota anak sendiri; mereka dimaklumkan bila nota murid baharu ditambah. Muat turun dihantar sebagai `attachment` dengan `nosniff`.
