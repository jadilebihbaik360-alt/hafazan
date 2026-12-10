'use strict';
/* Pulihkan pangkalan data daripada fail sandaran. Hentikan pelayan dahulu.
   Penggunaan: npm run restore -- /laluan/ke/spha-sandaran.db */
const fs = require('fs'), path = require('path');
const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.error('Penggunaan: npm run restore -- <fail-sandaran.db>'); process.exit(1); }
const dest = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'spha.db');
const Database = require('better-sqlite3');
const chk = new Database(src, { readonly: true });
try { if (chk.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('integrity'); chk.prepare('SELECT COUNT(*) FROM users').get(); chk.prepare('SELECT COUNT(*) FROM surah').get(); }
catch (e) { console.error('Fail sandaran tidak sah atau rosak.'); process.exit(1); }
chk.close();
fs.mkdirSync(path.dirname(dest), { recursive: true });
if (fs.existsSync(dest)) { const bk = dest + '.sebelum-pulih-' + Date.now(); fs.copyFileSync(dest, bk); console.log('Salinan data semasa disimpan: ' + bk); }
for (const x of ['-wal', '-shm']) fs.rmSync(dest + x, { force: true });
fs.copyFileSync(src, dest); console.log('Pangkalan data dipulihkan ke ' + dest);
