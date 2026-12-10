/* Operasi pengeluaran: sandaran berjadual, kesihatan, penutupan bersih */
const fs = require('fs'), path = require('path');
const dbFile = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'spha.db');
const dir = process.env.BACKUP_DIR || path.join(path.dirname(dbFile), 'backups');
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP) || 14);
const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);

async function backupNow(db) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `spha-${stamp()}.db`);
  await db.backup(f);
  const chk = new (require('better-sqlite3'))(f, { readonly: true });
  const ok = chk.pragma('integrity_check', { simple: true }) === 'ok'; chk.close();
  if (!ok) { fs.rmSync(f, { force: true }); throw new Error('Sandaran gagal pemeriksaan integriti'); }
  fs.readdirSync(dir).filter(n => /^spha-.*\.db$/.test(n)).sort().slice(0, -KEEP).forEach(n => fs.rmSync(path.join(dir, n), { force: true }));
  return f;
}
function listBackups() { try { return fs.readdirSync(dir).filter(n => /^spha-.*\.db$/.test(n)).sort().reverse().map(n => ({ name: n, bytes: fs.statSync(path.join(dir, n)).size })); } catch { return []; } }
function schedule(db) {
  const hrs = Number(process.env.BACKUP_EVERY_HOURS ?? 24); if (!hrs) return;
  const run = () => backupNow(db).then(f => console.log('Sandaran auto:', f)).catch(e => console.error('Sandaran auto GAGAL:', e.message));
  setTimeout(run, 60e3).unref(); setInterval(run, hrs * 3600e3).unref();
}
module.exports = { backupNow, listBackups, schedule, dir };
