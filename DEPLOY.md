# Panduan penerapan SPHA (skala kecil: 1 guru, beberapa murid)

## Pilihan A – Di rumah / sekolah (paling mudah, percuma)
1. Pasang Node.js 22 di laptop, kemudian: `npm install && npm start`.
2. Catat kata laluan admin yang dicetak di konsol (tukar semasa log masuk pertama).
3. iPad pada WiFi yang sama: buka `http://<IP-laptop>:3000` di Safari. (Cari IP laptop: Windows `ipconfig`, Mac `ipconfig getifaddr en0`.)
4. Ini HTTP biasa. Jangan dedahkan port ini ke internet.
5. Data ada di `data/spha.db`. Salin fail itu (atau guna Tetapan -> Muat turun sandaran) setiap minggu.

## Pilihan B – Hos di internet (boleh diakses di mana-mana)
Sesuai jika mahu guna dari rumah atau melibatkan ibu bapa. Perlu HTTPS dan **cakera kekal**.
1. Pilih perkhidmatan yang menyokong Docker + volume kekal (cth. Fly.io, Railway, Render berbayar, atau VPS).
2. Bina daripada `Dockerfile` di folder ini.
3. Lekatkan volume kekal pada `/data`.
4. Tetapkan pemboleh ubah: `ADMIN_PASSWORD=<kata laluan kuat sementara>` (pilihan; jika tiada, ia dicetak dalam log).
5. Pastikan hanya **satu** salinan aplikasi berjalan (SQLite tidak sesuai untuk berbilang pelayan).
6. Buka alamat HTTPS, log masuk sebagai `admin`, tukar kata laluan.
7. Muat turun sandaran melalui Tetapan setiap minggu dan simpan di tempat lain.
Langkah tepat berbeza mengikut perkhidmatan; semak dokumentasi mereka untuk "volume/persistent disk".

## Pilihan B2 – VPS sendiri dengan HTTPS automatik (docker compose)
1. Arahkan domain (rekod A) ke IP VPS; pasang Docker.
2. Dalam folder projek, buat fail `.env`: `DOMAIN=hafazan.contoh.com` dan `ADMIN_PASSWORD=<kata laluan sementara>`.
3. `docker compose up -d --build`. Caddy mendapatkan sijil HTTPS sendiri; data kekal dalam volume `spha-data`.
4. Semak: `https://domain/healthz` memulangkan `{"ok":true}`.
(Fail ini belum diuji di mesin pembangunan kerana tiada docker; uji di VPS dengan data palsu dahulu.)

## Sandaran
- Pelayan menyimpan sandaran automatik setiap 24 jam di `<folder data>/backups` (simpan 14 terkini, disahkan dengan integrity check). Ubah dengan `BACKUP_EVERY_HOURS` (0 = mati), `BACKUP_KEEP`, `BACKUP_DIR`.
- Ia berada pada cakera yang sama dengan data. **Muat turun salinan ke tempat lain** (Tetapan) sekurang-kurangnya mingguan.

## Senarai semak sebelum guna sebenar
- [ ] HTTPS aktif dan `COOKIE_SECURE=1` (sudah dalam Dockerfile)
- [ ] Kata laluan admin ditukar; akaun guru/ibu bapa dicipta dengan kata laluan sementara
- [ ] Volume kekal dipasang pada `/data` (uji: mulakan semula, data masih ada)
- [ ] Satu salinan aplikasi sahaja
- [ ] Uji pulih sandaran sekali (`npm run restore`)
- [ ] Percubaan dengan 1 murid dahulu seminggu, kemudian tambah yang lain
- [ ] Beritahu ibu bapa data apa yang disimpan (persetujuan privasi)

## Cara menggunakan untuk seorang guru
- Anda boleh guna akaun `admin` sahaja: ia boleh mendaftar murid dan merekod tasmi', tajwid, penilaian dan murajaah.
- Pilihan: cipta akaun guru berasingan dan tugaskan 3 murid kepadanya jika mahu paparan "guru".
- Akaun ibu bapa hanya perlu dicipta jika mahu ibu bapa melihat laporan.

## Pulihkan sandaran
Hentikan pelayan, kemudian `npm run restore -- fail-sandaran.db`, dan mulakan semula.
