'use strict';
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('./db');
const L = require('./lib');
const { HttpError, bad, str, intv, dateS, dtS, oneOf, surahOf, ayatRange, ayatText } = L;

const ops = require('./ops');
const app = express();
app.disable('x-powered-by');
app.use('/api/notes', express.json({ limit: '8mb' }));
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.get('/healthz', (req, res) => { try { db.prepare('SELECT 1').get(); res.json({ ok: true }); } catch { res.status(503).json({ ok: false }); } });
app.use(express.json({ limit: '700kb' }));
app.use(cookieParser());

/* ---------- header keselamatan ---------- */
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  });
  next();
});
/* CSRF: semua permintaan menukar data mesti membawa header tersuai (tidak boleh dihantar silang-asal tanpa CORS) */
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD'].includes(req.method) && req.get('X-SPHA') !== '1') return res.status(403).json({ error: 'Permintaan ditolak (CSRF)' });
  next();
});

/* ---------- sesi & pengesahan ---------- */
const SID = 'spha_sid', SESSION_HOURS = 12;
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString();
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)').run(sha(token), userId, exp);
  res.cookie(SID, token, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1', maxAge: SESSION_HOURS * 3600e3, path: '/' });
}
db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
const publicUser = u => ({ id: u.id, username: u.username, role: u.role, full_name: u.full_name, email: u.email, phone: u.phone, active: u.active, must_change_password: u.must_change_password });

function auth(req, res, next) {
  const tok = req.cookies[SID];
  if (!tok) return res.status(401).json({ error: 'Sila log masuk' });
  const row = db.prepare(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).get(sha(tok));
  if (!row || row.expires_at < new Date().toISOString() || !row.active) return res.status(401).json({ error: 'Sesi tamat. Sila log masuk semula.' });
  req.user = row; req.token = tok; next();
}
const only = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Anda tidak mempunyai kebenaran untuk tindakan ini' });
/* pengguna yang mesti menukar kata laluan hanya boleh akses /me, /password, /logout */
const mustChangeGate = (req, res, next) => (req.user.must_change_password ? res.status(403).json({ error: 'Sila tukar kata laluan dahulu', code: 'MUST_CHANGE' }) : next());

function audit(req, action, entity, id, summary, before, after) {
  const u = req.user || {};
  db.prepare('INSERT INTO audit_logs(user_id,user_name,action,entity,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?)')
    .run(u.id ?? null, u.full_name ?? req.auditName ?? null, action, entity, id == null ? null : String(id), summary || null, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);
}
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------- skop akses murid (RBAC dikuatkuasakan di sini) ---------- */
function scope(u) {
  if (u.role === 'admin') return { sql: 'SELECT id FROM students', args: [] };
  if (u.role === 'teacher') return { sql: 'SELECT student_id FROM teacher_students WHERE teacher_id=?', args: [u.id] };
  return { sql: 'SELECT student_id FROM parent_students WHERE parent_id=?', args: [u.id] };
}
function studentFor(req, id, write = false) {
  id = Number(id);
  const s = Number.isInteger(id) && db.prepare('SELECT * FROM students WHERE id=?').get(id);
  if (!s) bad('Murid tidak ditemui', 404);
  const sc = scope(req.user);
  if (!db.prepare(`SELECT 1 FROM (${sc.sql}) WHERE ${req.user.role === 'teacher' ? 'student_id' : req.user.role === 'parent' ? 'student_id' : 'id'}=?`).get(...sc.args, id)) bad('Murid tidak ditemui', 404);
  if (write && req.user.role === 'parent') bad('Ibu bapa tidak dibenarkan mengubah rekod', 403);
  return s;
}
const canWrite = only('admin', 'teacher');
const sidOf = req => Number(req.params.id);

/* ================= AUTH ================= */
const attempts = new Map();
const DUMMY = bcrypt.hashSync('dummy-password-for-timing', 10);
app.post('/api/login', wrap((req, res) => {
  const username = String(req.body.username || '').trim(), password = String(req.body.password || '');
  const key = req.ip + '|' + username.toLowerCase(), a = attempts.get(key);
  if (a && a.until > Date.now()) return res.status(429).json({ error: 'Terlalu banyak cubaan. Cuba lagi dalam beberapa minit.' });
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(username);
  const ok = bcrypt.compareSync(password, u ? u.password_hash : DUMMY) && u && u.active;
  if (!ok) {
    const n = (a ? a.n : 0) + 1; attempts.set(key, { n, until: n >= 5 ? Date.now() + 15 * 60e3 : 0 });
    req.auditName = username; audit(req, 'login_gagal', 'auth', null, `Log masuk gagal: ${username}`);
    return res.status(401).json({ error: 'Nama pengguna atau kata laluan salah' });
  }
  attempts.delete(key); startSession(res, u.id); req.user = u; audit(req, 'login', 'auth', u.id, 'Log masuk');
  res.json({ user: publicUser(u) });
}));
app.post('/api/logout', auth, wrap((req, res) => {
  db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(req.token)); audit(req, 'logout', 'auth', req.user.id, 'Log keluar');
  res.clearCookie(SID); res.json({ ok: true });
}));
app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));
app.put('/api/me', auth, mustChangeGate, wrap((req, res) => {
  const b = req.body, before = publicUser(req.user);
  db.prepare('UPDATE users SET full_name=?, email=?, phone=? WHERE id=?').run(str(b.full_name, { req: true, name: 'Nama', max: 120 }), str(b.email, { max: 120 }), str(b.phone, { max: 40 }), req.user.id);
  audit(req, 'kemaskini', 'profil', req.user.id, 'Profil dikemas kini', before, publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)));
  res.json({ ok: true });
}));
app.post('/api/password', auth, wrap((req, res) => {
  const { current, next } = req.body;
  if (!bcrypt.compareSync(String(current || ''), req.user.password_hash)) bad('Kata laluan semasa salah', 400);
  if (typeof next !== 'string' || next.length < 8) bad('Kata laluan baharu mesti sekurang-kurangnya 8 aksara');
  if (next === current) bad('Kata laluan baharu mesti berbeza');
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?').run(bcrypt.hashSync(next, 10), req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(req.user.id, sha(req.token));
  audit(req, 'tukar_kata_laluan', 'profil', req.user.id, 'Kata laluan ditukar'); res.json({ ok: true });
}));

/* semua laluan di bawah memerlukan login & kata laluan telah ditukar */
const api = express.Router();
app.use('/api', auth, mustChangeGate, api);

api.get('/meta', (req, res) => res.json({
  surah: db.prepare('SELECT * FROM surah ORDER BY idx').all(), statuses: L.STATUSES.map(k => ({ k, l: L.STATUS_LABEL[k] })),
  categories: L.CATEGORIES, severities: L.SEVERITIES, ...L.getSettings(),
}));

/* ================= PENGGUNA (admin) ================= */
const genPass = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 10 }, () => c[crypto.randomInt(c.length)]).join(''); };
function createUser(req, role, b) {
  const username = str(b.username, { req: true, name: 'Nama pengguna', max: 32 });
  if (!/^[a-z0-9._-]{3,32}$/i.test(username)) bad('Nama pengguna: 3–32 aksara (huruf, nombor, . _ -)');
  const temp = genPass();
  const tx = db.transaction(() => {
    const r = db.prepare('INSERT INTO users(username,password_hash,role,full_name,email,phone,must_change_password) VALUES (?,?,?,?,?,?,1)')
      .run(username, bcrypt.hashSync(temp, 10), role, str(b.full_name, { req: true, name: 'Nama penuh', max: 120 }), str(b.email, { max: 120 }), str(b.phone, { max: 40 }));
    if (role === 'teacher') db.prepare('INSERT INTO teachers(user_id,staff_no,notes) VALUES (?,?,?)').run(r.lastInsertRowid, str(b.staff_no, { max: 40 }), str(b.notes, { max: 500 }));
    else db.prepare('INSERT INTO parents(user_id,notes) VALUES (?,?)').run(r.lastInsertRowid, str(b.notes, { max: 500 }));
    return r.lastInsertRowid;
  });
  const id = tx(); audit(req, 'tambah', role === 'teacher' ? 'guru' : 'ibu_bapa', id, `Akaun ${username} dicipta`, null, { username, role, full_name: b.full_name });
  return { id, username, temp_password: temp };
}
const userRow = (id, role) => { const u = db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(Number(id), role); if (!u) bad('Pengguna tidak ditemui', 404); return u; };
for (const [role, path_, extraTbl] of [['teacher', 'teachers', 'teachers'], ['parent', 'parents', 'parents']]) {
  api.get('/' + path_, only('admin'), (req, res) => {
    const rows = db.prepare(`SELECT u.id,u.username,u.full_name,u.email,u.phone,u.active,u.must_change_password,e.notes ${role === 'teacher' ? ',e.staff_no' : ''},
      (SELECT COUNT(*) FROM ${role === 'teacher' ? 'teacher_students WHERE teacher_id' : 'parent_students WHERE parent_id'}=u.id) AS student_count
      ${role === 'teacher' ? ",(SELECT COUNT(*) FROM tasmi_sessions s WHERE s.teacher_id=u.id) AS session_count" : ''}
      FROM users u JOIN ${extraTbl} e ON e.user_id=u.id WHERE u.role=? ORDER BY u.full_name`).all(role);
    res.json(rows);
  });
  api.post('/' + path_, only('admin'), wrap((req, res) => res.status(201).json(createUser(req, role, req.body))));
  api.put('/' + path_ + '/:id', only('admin'), wrap((req, res) => {
    const u = userRow(req.params.id, role), b = req.body;
    const before = { ...publicUser(u), ...db.prepare(`SELECT * FROM ${extraTbl} WHERE user_id=?`).get(u.id) };
    db.prepare('UPDATE users SET full_name=?, email=?, phone=? WHERE id=?').run(str(b.full_name, { req: true, name: 'Nama penuh', max: 120 }), str(b.email, { max: 120 }), str(b.phone, { max: 40 }), u.id);
    if (role === 'teacher') db.prepare('UPDATE teachers SET staff_no=?, notes=? WHERE user_id=?').run(str(b.staff_no, { max: 40 }), str(b.notes, { max: 500 }), u.id);
    else db.prepare('UPDATE parents SET notes=? WHERE user_id=?').run(str(b.notes, { max: 500 }), u.id);
    audit(req, 'kemaskini', role === 'teacher' ? 'guru' : 'ibu_bapa', u.id, `${u.username} dikemas kini`, before, b); res.json({ ok: true });
  }));
}
api.post('/users/:id/reset-password', only('admin'), wrap((req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=? AND role<>'admin'").get(Number(req.params.id)); if (!u) bad('Pengguna tidak ditemui', 404);
  const temp = genPass(); db.prepare('UPDATE users SET password_hash=?, must_change_password=1 WHERE id=?').run(bcrypt.hashSync(temp, 10), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); audit(req, 'reset_kata_laluan', 'pengguna', u.id, `Kata laluan ${u.username} diset semula`);
  res.json({ temp_password: temp });
}));
api.patch('/users/:id/active', only('admin'), wrap((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(req.params.id)); if (!u) bad('Pengguna tidak ditemui', 404);
  if (u.id === req.user.id) bad('Anda tidak boleh menyahaktifkan akaun sendiri');
  const active = req.body.active ? 1 : 0; db.prepare('UPDATE users SET active=? WHERE id=?').run(active, u.id);
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  audit(req, active ? 'aktifkan' : 'nyahaktif', 'pengguna', u.id, `${u.username} ${active ? 'diaktifkan' : 'dinyahaktifkan'}`, { active: u.active }, { active }); res.json({ ok: true });
}));
/* hubungan guru/ibu bapa <-> murid (set penuh) */
function setLinks(req, table, ownerCol, ownerId, studentIds, extra) {
  if (!Array.isArray(studentIds)) bad('Senarai murid tidak sah');
  const ids = [...new Set(studentIds.map(Number))];
  ids.forEach(i => { if (!db.prepare('SELECT 1 FROM students WHERE id=?').get(i)) bad('Murid tidak ditemui'); });
  const before = db.prepare(`SELECT student_id FROM ${table} WHERE ${ownerCol}=?`).all(ownerId).map(r => r.student_id);
  db.transaction(() => {
    db.prepare(`DELETE FROM ${table} WHERE ${ownerCol}=?`).run(ownerId);
    ids.forEach(i => db.prepare(`INSERT INTO ${table}(${ownerCol},student_id${extra ? ',relation' : ''}) VALUES (?,?${extra ? ',?' : ''})`).run(...[ownerId, i, ...(extra ? [extra] : [])]));
  })();
  return { before, after: ids };
}
api.get('/teachers/:id/students', only('admin'), (req, res) => res.json(db.prepare('SELECT student_id FROM teacher_students WHERE teacher_id=?').all(Number(req.params.id)).map(r => r.student_id)));
api.put('/teachers/:id/students', only('admin'), wrap((req, res) => {
  const u = userRow(req.params.id, 'teacher'), d = setLinks(req, 'teacher_students', 'teacher_id', u.id, req.body.student_ids);
  audit(req, 'tetapan_murid', 'guru', u.id, `Murid jagaan ${u.full_name}: ${d.after.length} murid`, { student_ids: d.before }, { student_ids: d.after }); res.json({ ok: true });
}));
api.get('/parents/:id/students', only('admin'), (req, res) => res.json(db.prepare('SELECT student_id, relation FROM parent_students WHERE parent_id=?').all(Number(req.params.id))));
api.put('/parents/:id/students', only('admin'), wrap((req, res) => {
  const u = userRow(req.params.id, 'parent'), d = setLinks(req, 'parent_students', 'parent_id', u.id, req.body.student_ids, str(req.body.relation, { max: 30 }));
  audit(req, 'tetapan_anak', 'ibu_bapa', u.id, `Anak ${u.full_name}: ${d.after.length} murid`, { student_ids: d.before }, { student_ids: d.after }); res.json({ ok: true });
}));

/* ================= KELAS ================= */
api.get('/classes', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id';
  const rows = db.prepare(`SELECT c.*, u.full_name AS teacher_name, (SELECT COUNT(*) FROM students s WHERE s.class_id=c.id AND s.active=1) AS student_count FROM classes c LEFT JOIN users u ON u.id=c.teacher_id
    ${req.user.role === 'admin' ? '' : `WHERE c.id IN (SELECT class_id FROM students WHERE id IN (SELECT ${col} FROM (${sc.sql})))`} ORDER BY c.name`).all(...(req.user.role === 'admin' ? [] : sc.args));
  if (req.user.role === 'admin') rows.forEach(c => {
    const ids = db.prepare('SELECT id FROM students WHERE class_id=? AND active=1').all(c.id).map(r => r.id), sm = ids.map(L.summaryOf);
    c.avg_pct = sm.length ? Math.round(sm.reduce((a, s) => a + s.pct, 0) / sm.length * 10) / 10 : null;
    c.open_errors = sm.reduce((a, s) => a + s.open_errors, 0);
    c.sessions_30d = db.prepare("SELECT COUNT(*) n FROM tasmi_sessions WHERE student_id IN (SELECT id FROM students WHERE class_id=?) AND session_at>=?").get(c.id, L.addDays(L.today(), -30)).n;
  });
  res.json(rows);
}));
const classBody = b => ({ name: str(b.name, { req: true, name: 'Nama kelas', max: 60 }), teacher_id: b.teacher_id ? (userRow(b.teacher_id, 'teacher').id) : null, year: intv(b.year, { min: 2000, max: 2100 }) });
api.post('/classes', only('admin'), wrap((req, res) => {
  const c = classBody(req.body), r = db.prepare('INSERT INTO classes(name,teacher_id,year) VALUES (?,?,?)').run(c.name, c.teacher_id, c.year);
  audit(req, 'tambah', 'kelas', r.lastInsertRowid, `Kelas ${c.name} dicipta`, null, c); res.status(201).json({ id: r.lastInsertRowid });
}));
api.put('/classes/:id', only('admin'), wrap((req, res) => {
  const before = db.prepare('SELECT * FROM classes WHERE id=?').get(sidOf(req)); if (!before) bad('Kelas tidak ditemui', 404);
  const c = classBody(req.body); db.prepare('UPDATE classes SET name=?,teacher_id=?,year=? WHERE id=?').run(c.name, c.teacher_id, c.year, before.id);
  audit(req, 'kemaskini', 'kelas', before.id, `Kelas ${c.name} dikemas kini`, before, c); res.json({ ok: true });
}));
api.delete('/classes/:id', only('admin'), wrap((req, res) => {
  const before = db.prepare('SELECT * FROM classes WHERE id=?').get(sidOf(req)); if (!before) bad('Kelas tidak ditemui', 404);
  db.prepare('DELETE FROM classes WHERE id=?').run(before.id); audit(req, 'padam', 'kelas', before.id, `Kelas ${before.name} dipadam`, before); res.json({ ok: true });
}));
api.put('/classes/:id/students', only('admin'), wrap((req, res) => {
  const c = db.prepare('SELECT * FROM classes WHERE id=?').get(sidOf(req)); if (!c) bad('Kelas tidak ditemui', 404);
  const ids = [...new Set((req.body.student_ids || []).map(Number))]; ids.forEach(i => { if (!db.prepare('SELECT 1 FROM students WHERE id=?').get(i)) bad('Murid tidak ditemui'); });
  const before = db.prepare('SELECT id FROM students WHERE class_id=?').all(c.id).map(r => r.id);
  db.transaction(() => { db.prepare('UPDATE students SET class_id=NULL WHERE class_id=?').run(c.id); ids.forEach(i => db.prepare('UPDATE students SET class_id=? WHERE id=?').run(c.id, i)); })();
  audit(req, 'tetapan_murid', 'kelas', c.id, `Murid kelas ${c.name}: ${ids.length} murid`, { student_ids: before }, { student_ids: ids }); res.json({ ok: true });
}));
api.post('/classes/:id/assign-teacher', only('admin'), wrap((req, res) => {
  const c = db.prepare('SELECT * FROM classes WHERE id=?').get(sidOf(req)); if (!c) bad('Kelas tidak ditemui', 404);
  if (!c.teacher_id) bad('Tetapkan guru kelas dahulu');
  const ids = db.prepare('SELECT id FROM students WHERE class_id=?').all(c.id);
  db.transaction(() => ids.forEach(s => db.prepare('INSERT OR IGNORE INTO teacher_students(teacher_id,student_id) VALUES (?,?)').run(c.teacher_id, s.id)))();
  audit(req, 'tetapan_murid', 'kelas', c.id, `Guru kelas ${c.name} ditugaskan kepada ${ids.length} murid`); res.json({ count: ids.length });
}));

/* ================= MURID ================= */
function studentBody(b, id) {
  const reg = str(b.reg_no, { req: true, name: 'Nombor pendaftaran', max: 40 });
  const dup = db.prepare('SELECT id FROM students WHERE reg_no=? AND id IS NOT ?').get(reg, id || null); if (dup) bad('Nombor pendaftaran sudah digunakan', 409);
  const cls = b.class_id ? Number(b.class_id) : null; if (cls && !db.prepare('SELECT 1 FROM classes WHERE id=?').get(cls)) bad('Kelas tidak ditemui');
  return { reg_no: reg, full_name: str(b.full_name, { req: true, name: 'Nama penuh', max: 120 }), dob: dateS(b.dob, { name: 'Tarikh lahir' }),
    gender: b.gender ? oneOf(b.gender, ['L', 'P'], 'Jantina') : null, class_id: cls, target_surahs: intv(b.target_surahs, { min: 0, max: 37, name: 'Sasaran surah' }), notes: str(b.notes, { max: 1000 }) };
}
const studentPublic = s => { const { photo, ...r } = s; return { ...r, has_photo: !!photo }; };
function studentCard(s) {
  const sm = L.summaryOf(s.id), due = L.dueFor(s.id);
  return { ...studentPublic(s), class_name: s.class_id ? (db.prepare('SELECT name FROM classes WHERE id=?').get(s.class_id) || {}).name : null,
    teachers: db.prepare('SELECT u.id,u.full_name FROM teacher_students ts JOIN users u ON u.id=ts.teacher_id WHERE ts.student_id=?').all(s.id),
    summary: sm, due_count: due.length };
}
api.get('/students', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id', w = [`s.id IN (SELECT ${col} FROM (${sc.sql}))`], args = [...sc.args];
  const q = String(req.query.q || '').trim(); if (q) { w.push('(s.full_name LIKE ? OR s.reg_no LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
  if (req.query.class_id) { w.push('s.class_id=?'); args.push(Number(req.query.class_id)); }
  if (req.query.teacher_id) { w.push('s.id IN (SELECT student_id FROM teacher_students WHERE teacher_id=?)'); args.push(Number(req.query.teacher_id)); }
  if (req.query.active !== undefined && req.query.active !== '') { w.push('s.active=?'); args.push(req.query.active === '1' ? 1 : 0); }
  let rows = db.prepare(`SELECT * FROM students s WHERE ${w.join(' AND ')} ORDER BY s.full_name LIMIT 1000`).all(...args).map(studentCard);
  if (req.query.status) rows = rows.filter(r => r.summary.counts[req.query.status] > 0);
  if (req.query.sort === 'pct') rows.sort((a, b) => b.summary.pct - a.summary.pct);
  res.json(rows);
}));
api.post('/students', only('admin'), wrap((req, res) => {
  const b = studentBody(req.body), r = db.prepare('INSERT INTO students(reg_no,full_name,dob,gender,class_id,target_surahs,notes) VALUES (?,?,?,?,?,?,?)').run(b.reg_no, b.full_name, b.dob, b.gender, b.class_id, b.target_surahs, b.notes);
  audit(req, 'tambah', 'murid', r.lastInsertRowid, `Murid ${b.full_name} didaftarkan`, null, b); res.status(201).json({ id: r.lastInsertRowid });
}));
api.get('/students/:id', wrap((req, res) => {
  const s = studentFor(req, req.params.id), c = studentCard(s);
  const par = req.user.role === 'teacher' ? [] : db.prepare('SELECT u.id,u.full_name,ps.relation FROM parent_students ps JOIN users u ON u.id=ps.parent_id WHERE ps.student_id=?').all(s.id);
  res.json({ ...c, parents: req.user.role === 'parent' ? [] : par });
}));
api.put('/students/:id', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id), b = studentBody(req.body, s.id), before = studentPublic(s);
  db.prepare('UPDATE students SET reg_no=?,full_name=?,dob=?,gender=?,class_id=?,target_surahs=?,notes=? WHERE id=?').run(b.reg_no, b.full_name, b.dob, b.gender, b.class_id, b.target_surahs, b.notes, s.id);
  audit(req, 'kemaskini', 'murid', s.id, `Murid ${b.full_name} dikemas kini`, before, b); res.json({ ok: true });
}));
api.patch('/students/:id/active', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id), a = req.body.active ? 1 : 0; db.prepare('UPDATE students SET active=? WHERE id=?').run(a, s.id);
  audit(req, a ? 'aktifkan' : 'nyahaktif', 'murid', s.id, `${s.full_name} ${a ? 'diaktifkan' : 'dinyahaktifkan'}`, { active: s.active }, { active: a }); res.json({ ok: true });
}));
api.delete('/students/:id', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id), n = db.prepare('SELECT COUNT(*) n FROM tasmi_sessions WHERE student_id=?').get(s.id).n;
  db.prepare('DELETE FROM students WHERE id=?').run(s.id);
  audit(req, 'padam', 'murid', s.id, `Murid ${s.full_name} dipadam bersama semua rekodnya (${n} sesi tasmi')`, studentPublic(s)); res.json({ ok: true });
}));
api.put('/students/:id/teachers', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id), ids = [...new Set((req.body.teacher_ids || []).map(Number))];
  ids.forEach(i => userRow(i, 'teacher'));
  const before = db.prepare('SELECT teacher_id FROM teacher_students WHERE student_id=?').all(s.id).map(r => r.teacher_id);
  db.transaction(() => { db.prepare('DELETE FROM teacher_students WHERE student_id=?').run(s.id); ids.forEach(i => db.prepare('INSERT INTO teacher_students(teacher_id,student_id) VALUES (?,?)').run(i, s.id)); })();
  audit(req, 'tetapan_guru', 'murid', s.id, `Guru bagi ${s.full_name} dikemas kini`, { teacher_ids: before }, { teacher_ids: ids }); res.json({ ok: true });
}));
api.get('/students/:id/links', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id);
  res.json({ teacher_ids: db.prepare('SELECT teacher_id FROM teacher_students WHERE student_id=?').all(s.id).map(r => r.teacher_id), parents: db.prepare('SELECT parent_id,relation FROM parent_students WHERE student_id=?').all(s.id) });
}));
api.put('/students/:id/parents', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id), list = Array.isArray(req.body.parents) ? req.body.parents : bad('Data tidak sah');
  list.forEach(p => userRow(p.parent_id, 'parent'));
  const before = db.prepare('SELECT parent_id,relation FROM parent_students WHERE student_id=?').all(s.id);
  db.transaction(() => { db.prepare('DELETE FROM parent_students WHERE student_id=?').run(s.id); list.forEach(p => db.prepare('INSERT OR REPLACE INTO parent_students(parent_id,student_id,relation) VALUES (?,?,?)').run(Number(p.parent_id), s.id, str(p.relation, { max: 30 }))); })();
  audit(req, 'tetapan_ibu_bapa', 'murid', s.id, `Ibu bapa bagi ${s.full_name} dikemas kini`, before, list); res.json({ ok: true });
}));
/* gambar murid */
api.put('/students/:id/photo', only('admin'), wrap((req, res) => {
  const s = studentFor(req, req.params.id), d = String(req.body.data || '');
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d)) bad('Format gambar tidak sah (JPEG/PNG/WebP)');
  if (d.length > 500000) bad('Gambar terlalu besar');
  db.prepare('UPDATE students SET photo=? WHERE id=?').run(d, s.id); audit(req, 'kemaskini', 'murid', s.id, `Gambar ${s.full_name} dikemas kini`); res.json({ ok: true });
}));
api.delete('/students/:id/photo', only('admin'), wrap((req, res) => { const s = studentFor(req, req.params.id); db.prepare('UPDATE students SET photo=NULL WHERE id=?').run(s.id); audit(req, 'kemaskini', 'murid', s.id, 'Gambar dibuang'); res.json({ ok: true }); }));
api.get('/students/:id/photo', wrap((req, res) => {
  const s = studentFor(req, req.params.id); if (!s.photo) return res.status(404).end();
  const m = s.photo.match(/^data:(image\/\w+);base64,(.*)$/); res.set('Content-Type', m[1]).set('Cache-Control', 'private, max-age=300').send(Buffer.from(m[2], 'base64'));
}));

/* ================= HAFAZAN: PROGRESS & AYAT ================= */
api.get('/students/:id/progress', wrap((req, res) => { const s = studentFor(req, req.params.id); res.json({ rows: L.progressRows(s.id), summary: L.summaryOf(s.id) }); }));
api.put('/students/:id/progress/:surah', canWrite, wrap((req, res) => {
  const s = studentFor(req, req.params.id, true), sr = surahOf(req.params.surah), b = req.body;
  const status = oneOf(b.status, L.STATUSES, 'Status');
  const old = db.prepare('SELECT * FROM memorization_progress WHERE student_id=? AND surah_no=?').get(s.id, sr.no) || { status: 'belum' };
  let start = dateS(b.start_date, { name: 'Tarikh mula' }) ?? old.start_date ?? null, fin = dateS(b.finish_date, { name: 'Tarikh selesai' });
  if (b.start_date === '' || b.start_date === null) start = null;
  if (fin == null && b.finish_date !== '' && b.finish_date !== null) fin = old.finish_date ?? null;
  if (status !== 'belum' && !start) start = L.today();
  if (['hafal', 'lancar'].includes(status) && !fin) fin = L.today();
  if (['belum', 'sedang'].includes(status)) fin = null;
  if (b.finish_date && fin && start && fin < start) bad('Tarikh selesai tidak boleh sebelum tarikh mula');
  const fluency = intv(b.fluency, { min: 1, max: 5, name: 'Tahap kelancaran' }), note = str(b.teacher_note, { max: 1000 });
  db.prepare(`INSERT INTO memorization_progress(student_id,surah_no,status,start_date,finish_date,fluency,teacher_note,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(student_id,surah_no) DO UPDATE SET status=excluded.status,start_date=excluded.start_date,finish_date=excluded.finish_date,fluency=excluded.fluency,teacher_note=excluded.teacher_note,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .run(s.id, sr.no, status, start, fin, fluency, note, req.user.id);
  audit(req, 'kemaskini', 'status_hafazan', `${s.id}:${sr.no}`, `${s.full_name} – ${sr.name}: ${L.STATUS_LABEL[old.status]} → ${L.STATUS_LABEL[status]}`, old, { status, start_date: start, finish_date: fin, fluency, teacher_note: note });
  res.json({ ok: true });
}));
api.get('/students/:id/ayat/:surah', wrap((req, res) => { const s = studentFor(req, req.params.id), sr = surahOf(req.params.surah); res.json({ ayat_count: sr.ayat_count, map: L.ayatMap(s.id, sr) }); }));
api.get('/students/:id/records', wrap((req, res) => {
  const s = studentFor(req, req.params.id);
  res.json(db.prepare(`SELECT r.*, sr.name AS surah_name, u.full_name AS by_name FROM memorization_records r JOIN surah sr ON sr.no=r.surah_no LEFT JOIN users u ON u.id=r.recorded_by WHERE r.student_id=? ${req.query.surah_no ? 'AND r.surah_no=?' : ''} ORDER BY r.id DESC LIMIT 300`).all(...[s.id, ...(req.query.surah_no ? [Number(req.query.surah_no)] : [])]));
}));
api.post('/students/:id/records', canWrite, wrap((req, res) => {
  const s = studentFor(req, req.params.id, true), sr = surahOf(req.body.surah_no), [a, b] = ayatRange(sr, req.body.ayat_from, req.body.ayat_to);
  const status = oneOf(req.body.status, ['belum', 'sedang', 'hafal'], 'Status ayat'), date = dateS(req.body.record_date, { name: 'Tarikh' }) || L.today();
  const r = db.prepare('INSERT INTO memorization_records(student_id,surah_no,ayat_from,ayat_to,status,record_date,recorded_by) VALUES (?,?,?,?,?,?,?)').run(s.id, sr.no, a, b, status, date, req.user.id);
  audit(req, 'tambah', 'rekod_ayat', r.lastInsertRowid, `${s.full_name} – ${sr.name} ayat ${a}-${b}: ${status}`, null, { surah_no: sr.no, a, b, status }); res.status(201).json({ id: r.lastInsertRowid });
}));
api.delete('/records/:id', canWrite, wrap((req, res) => {
  const r = db.prepare('SELECT * FROM memorization_records WHERE id=?').get(sidOf(req)); if (!r) bad('Rekod tidak ditemui', 404);
  studentFor(req, r.student_id, true); db.prepare('DELETE FROM memorization_records WHERE id=?').run(r.id); audit(req, 'padam', 'rekod_ayat', r.id, `Rekod ayat ${r.ayat_from}-${r.ayat_to} dipadam`, r); res.json({ ok: true });
}));

/* ================= SESI TASMI' + PENILAIAN + KESALAHAN ================= */
function ratingsOf(a) {
  const o = {}; for (const k of L.RATING_KEYS) o[k] = intv(a && a[k], { min: 1, max: 5, req: true, name: 'Penilaian ' + k }); o.notes = str(a && a.notes, { max: 600 }); return o;
}
function errorBody(e, student, defaults = {}) {
  const sr = surahOf(e.surah_no ?? defaults.surah_no);
  return { surah_no: sr.no, ayat: ayatText(sr, e.ayat), category: oneOf(e.category, L.CATEGORIES, 'Kategori'), description: str(e.description, { req: true, name: 'Penerangan', max: 600 }),
    severity: oneOf(e.severity, L.SEVERITIES, 'Tahap'), error_date: dateS(e.error_date ?? defaults.error_date, { req: true, name: 'Tarikh kesalahan' }), correction_note: str(e.correction_note, { max: 600 }), fixed: e.fixed ? 1 : 0 };
}
function sessionRows(where, args) {
  const set = L.getSettings();
  return db.prepare(`SELECT ts.*, sr.name AS surah_name, st.full_name AS student_name, u.full_name AS teacher_name,
      a.id AS a_id, a.lancar,a.tepat,a.tajwid,a.makhraj,a.tanpa, a.notes AS a_notes,
      (SELECT COUNT(*) FROM tajwid_errors e WHERE e.session_id=ts.id) AS error_count
    FROM tasmi_sessions ts JOIN surah sr ON sr.no=ts.surah_no JOIN students st ON st.id=ts.student_id JOIN users u ON u.id=ts.teacher_id LEFT JOIN assessments a ON a.session_id=ts.id
    WHERE ${where} ORDER BY ts.session_at DESC, ts.id DESC LIMIT 500`).all(...args).map(r => {
    const as = r.a_id ? L.decorateAssessment({ lancar: r.lancar, tepat: r.tepat, tajwid: r.tajwid, makhraj: r.makhraj, tanpa: r.tanpa, notes: r.a_notes }, set) : null;
    ['a_id', 'lancar', 'tepat', 'tajwid', 'makhraj', 'tanpa', 'a_notes'].forEach(k => delete r[k]); r.assessment = as; return r;
  });
}
api.get('/sessions', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id', w = [`ts.student_id IN (SELECT ${col} FROM (${sc.sql}))`], args = [...sc.args];
  if (req.query.student_id) { w.push('ts.student_id=?'); args.push(Number(req.query.student_id)); }
  if (req.query.type) { w.push('ts.type=?'); args.push(String(req.query.type)); }
  if (req.query.teacher_id && req.user.role === 'admin') { w.push('ts.teacher_id=?'); args.push(Number(req.query.teacher_id)); }
  if (req.query.from) { w.push('substr(ts.session_at,1,10)>=?'); args.push(String(req.query.from)); }
  if (req.query.to) { w.push('substr(ts.session_at,1,10)<=?'); args.push(String(req.query.to)); }
  res.json(sessionRows(w.join(' AND '), args));
}));
api.get('/sessions/:id', wrap((req, res) => {
  const ss = db.prepare('SELECT student_id FROM tasmi_sessions WHERE id=?').get(sidOf(req)); if (!ss) bad('Sesi tidak ditemui', 404);
  studentFor(req, ss.student_id);
  const row = sessionRows('ts.id=?', [sidOf(req)])[0];
  row.errors = db.prepare('SELECT e.*, sr.name AS surah_name FROM tajwid_errors e JOIN surah sr ON sr.no=e.surah_no WHERE e.session_id=? ORDER BY e.id').all(row.id);
  res.json(row);
}));
api.post('/sessions', canWrite, wrap((req, res) => {
  const b = req.body, s = studentFor(req, b.student_id, true), sr = surahOf(b.surah_no), [a, z] = ayatRange(sr, b.ayat_from, b.ayat_to);
  const when = dtS(b.session_at), type = oneOf(b.type, ['baharu', 'murajaah'], 'Jenis tasmi\''), status = oneOf(b.status || 'selesai', ['selesai', 'perlu_ulang', 'tidak_selesai'], 'Status sesi');
  const rt = ratingsOf(b.assessment); const errs = (Array.isArray(b.errors) ? b.errors : []).map(e => errorBody({ ...e, surah_no: e.surah_no || sr.no }, s, { error_date: when.slice(0, 10) }));
  const setStatus = b.set_status ? oneOf(b.set_status, L.STATUSES, 'Status surah') : null;
  const out = db.transaction(() => {
    const r = db.prepare('INSERT INTO tasmi_sessions(student_id,teacher_id,session_at,type,surah_no,ayat_from,ayat_to,status,notes) VALUES (?,?,?,?,?,?,?,?,?)').run(s.id, req.user.id, when, type, sr.no, a, z, status, str(b.notes, { max: 1000 }));
    const sid = r.lastInsertRowid;
    db.prepare('INSERT INTO assessments(session_id,student_id,lancar,tepat,tajwid,makhraj,tanpa,notes) VALUES (?,?,?,?,?,?,?,?)').run(sid, s.id, rt.lancar, rt.tepat, rt.tajwid, rt.makhraj, rt.tanpa, rt.notes);
    errs.forEach(e => db.prepare('INSERT INTO tajwid_errors(student_id,session_id,surah_no,ayat,category,description,severity,error_date,correction_note,fixed,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(s.id, sid, e.surah_no, e.ayat, e.category, e.description, e.severity, e.error_date, e.correction_note, 0, req.user.id));
    db.prepare(`INSERT INTO memorization_progress(student_id,surah_no,status,last_tasmi_date,updated_by) VALUES (?,?,'belum',?,?) ON CONFLICT(student_id,surah_no) DO UPDATE SET last_tasmi_date=excluded.last_tasmi_date`).run(s.id, sr.no, when.slice(0, 10), req.user.id);
    /* status surah hanya berubah jika guru memilihnya secara eksplisit (tiada perubahan automatik) */
    if (setStatus) {
      const old = db.prepare('SELECT * FROM memorization_progress WHERE student_id=? AND surah_no=?').get(s.id, sr.no);
      if (old.status !== setStatus) {
        const start = old.start_date || (setStatus !== 'belum' ? when.slice(0, 10) : null), fin = ['hafal', 'lancar'].includes(setStatus) ? (old.finish_date || when.slice(0, 10)) : (['belum', 'sedang'].includes(setStatus) ? null : old.finish_date);
        db.prepare("UPDATE memorization_progress SET status=?,start_date=?,finish_date=?,updated_by=?,updated_at=datetime('now') WHERE student_id=? AND surah_no=?").run(setStatus, start, fin, req.user.id, s.id, sr.no);
        audit(req, 'kemaskini', 'status_hafazan', `${s.id}:${sr.no}`, `${s.full_name} – ${sr.name}: ${L.STATUS_LABEL[old.status]} → ${L.STATUS_LABEL[setStatus]} (melalui sesi tasmi')`, { status: old.status }, { status: setStatus });
      }
    }
    db.prepare('SELECT parent_id FROM parent_students WHERE student_id=?').all(s.id).forEach(p =>
      db.prepare('INSERT INTO notifications(user_id,type,title,body,link) VALUES (?,?,?,?,?)').run(p.parent_id, 'tasmi', "Rekod tasmi' baharu", `${s.full_name}: ${sr.name} ayat ${a}-${z}`, `#murid-${s.id}`));
    return sid;
  })();
  audit(req, 'tambah', 'sesi_tasmi', out, `${s.full_name} – ${sr.name} ayat ${a}-${z} (${type}), ${errs.length} kesalahan`, null, { ...b, errors: errs.length });
  res.status(201).json({ id: out });
}));
api.put('/sessions/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM tasmi_sessions WHERE id=?').get(sidOf(req)); if (!before) bad('Sesi tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true), b = req.body, sr = surahOf(b.surah_no), [a, z] = ayatRange(sr, b.ayat_from, b.ayat_to);
  const when = dtS(b.session_at), type = oneOf(b.type, ['baharu', 'murajaah']), status = oneOf(b.status, ['selesai', 'perlu_ulang', 'tidak_selesai']), rt = ratingsOf(b.assessment);
  const bAss = db.prepare('SELECT * FROM assessments WHERE session_id=?').get(before.id);
  db.transaction(() => {
    db.prepare('UPDATE tasmi_sessions SET session_at=?,type=?,surah_no=?,ayat_from=?,ayat_to=?,status=?,notes=? WHERE id=?').run(when, type, sr.no, a, z, status, str(b.notes, { max: 1000 }), before.id);
    db.prepare(`INSERT INTO assessments(session_id,student_id,lancar,tepat,tajwid,makhraj,tanpa,notes) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(session_id) DO UPDATE SET lancar=excluded.lancar,tepat=excluded.tepat,tajwid=excluded.tajwid,makhraj=excluded.makhraj,tanpa=excluded.tanpa,notes=excluded.notes`).run(before.id, s.id, rt.lancar, rt.tepat, rt.tajwid, rt.makhraj, rt.tanpa, rt.notes);
  })();
  audit(req, 'kemaskini', 'sesi_tasmi', before.id, `Sesi tasmi' ${s.full_name} dikemas kini`, { ...before, assessment: bAss }, { session_at: when, type, surah_no: sr.no, ayat_from: a, ayat_to: z, status, assessment: rt }); res.json({ ok: true });
}));
api.delete('/sessions/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM tasmi_sessions WHERE id=?').get(sidOf(req)); if (!before) bad('Sesi tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true); db.prepare('DELETE FROM tasmi_sessions WHERE id=?').run(before.id);
  audit(req, 'padam', 'sesi_tasmi', before.id, `Sesi tasmi' ${s.full_name} (${before.session_at}) dipadam`, before); res.json({ ok: true });
}));

/* ---- kesalahan tajwid ---- */
api.get('/errors', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id', w = [`e.student_id IN (SELECT ${col} FROM (${sc.sql}))`], args = [...sc.args];
  for (const [k, c] of [['student_id', 'e.student_id'], ['surah_no', 'e.surah_no'], ['category', 'e.category'], ['severity', 'e.severity']]) if (req.query[k]) { w.push(`${c}=?`); args.push(req.query[k]); }
  if (req.query.fixed === '0' || req.query.fixed === '1') { w.push('e.fixed=?'); args.push(Number(req.query.fixed)); }
  if (req.query.from) { w.push('e.error_date>=?'); args.push(String(req.query.from)); }
  if (req.query.to) { w.push('e.error_date<=?'); args.push(String(req.query.to)); }
  res.json(db.prepare(`SELECT e.*, sr.name AS surah_name, st.full_name AS student_name, u.full_name AS teacher_name FROM tajwid_errors e JOIN surah sr ON sr.no=e.surah_no JOIN students st ON st.id=e.student_id LEFT JOIN users u ON u.id=e.recorded_by
    WHERE ${w.join(' AND ')} ORDER BY e.error_date DESC, e.id DESC LIMIT 1000`).all(...args));
}));
api.post('/errors', canWrite, wrap((req, res) => {
  const s = studentFor(req, req.body.student_id, true), e = errorBody(req.body, s);
  let sid = null; if (req.body.session_id) { const ss = db.prepare('SELECT * FROM tasmi_sessions WHERE id=? AND student_id=?').get(Number(req.body.session_id), s.id); if (!ss) bad('Sesi tidak sepadan'); sid = ss.id; }
  const r = db.prepare('INSERT INTO tajwid_errors(student_id,session_id,surah_no,ayat,category,description,severity,error_date,correction_note,fixed,fixed_at,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(s.id, sid, e.surah_no, e.ayat, e.category, e.description, e.severity, e.error_date, e.correction_note, e.fixed, e.fixed ? L.today() : null, req.user.id);
  audit(req, 'tambah', 'kesalahan_tajwid', r.lastInsertRowid, `${s.full_name} – ${surahOf(e.surah_no).name} ayat ${e.ayat}: ${e.category} (${e.severity})`, null, e); res.status(201).json({ id: r.lastInsertRowid });
}));
api.put('/errors/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM tajwid_errors WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true), e = errorBody(req.body, s);
  db.prepare('UPDATE tajwid_errors SET surah_no=?,ayat=?,category=?,description=?,severity=?,error_date=?,correction_note=?,fixed=?,fixed_at=? WHERE id=?')
    .run(e.surah_no, e.ayat, e.category, e.description, e.severity, e.error_date, e.correction_note, e.fixed, e.fixed ? (before.fixed ? before.fixed_at : L.today()) : null, before.id);
  audit(req, 'kemaskini', 'kesalahan_tajwid', before.id, `Kesalahan ${s.full_name} dikemas kini`, before, e); res.json({ ok: true });
}));
api.patch('/errors/:id/fixed', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM tajwid_errors WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true), f = req.body.fixed ? 1 : 0;
  db.prepare('UPDATE tajwid_errors SET fixed=?, fixed_at=? WHERE id=?').run(f, f ? L.today() : null, before.id);
  audit(req, 'kemaskini', 'kesalahan_tajwid', before.id, `Status pembetulan ${s.full_name}: ${f ? 'sudah diperbaiki' : 'belum diperbaiki'}`, { fixed: before.fixed }, { fixed: f }); res.json({ ok: true });
}));
api.delete('/errors/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM tajwid_errors WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true); db.prepare('DELETE FROM tajwid_errors WHERE id=?').run(before.id);
  audit(req, 'padam', 'kesalahan_tajwid', before.id, `Kesalahan ${s.full_name} dipadam`, before); res.json({ ok: true });
}));

/* ================= MURAJAAH ================= */
api.get('/murajaah', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id', w = [`m.student_id IN (SELECT ${col} FROM (${sc.sql}))`], args = [...sc.args];
  if (req.query.student_id) { w.push('m.student_id=?'); args.push(Number(req.query.student_id)); }
  if (req.query.from) { w.push('m.review_date>=?'); args.push(String(req.query.from)); }
  if (req.query.to) { w.push('m.review_date<=?'); args.push(String(req.query.to)); }
  res.json(db.prepare(`SELECT m.*, sr.name AS surah_name, st.full_name AS student_name FROM murajaah_records m JOIN surah sr ON sr.no=m.surah_no JOIN students st ON st.id=m.student_id WHERE ${w.join(' AND ')} ORDER BY m.review_date DESC, m.id DESC LIMIT 1000`).all(...args));
}));
const murBody = (b, st) => { const sr = surahOf(b.surah_no); return { surah_no: sr.no, review_date: dateS(b.review_date, { req: true, name: 'Tarikh murajaah' }), repetitions: intv(b.repetitions ?? 1, { min: 1, max: 999, req: true, name: 'Bilangan ulangan' }),
  fluency: intv(b.fluency, { min: 1, max: 5, req: true, name: 'Tahap kelancaran' }), weakness: str(b.weakness, { max: 600 }), next_date: dateS(b.next_date, { name: 'Tarikh seterusnya' }), priority: oneOf(b.priority || 'normal', ['normal', 'tinggi'], 'Keutamaan') }; };
api.post('/murajaah', canWrite, wrap((req, res) => {
  const s = studentFor(req, req.body.student_id, true), m = murBody(req.body);
  if (m.next_date && m.next_date < m.review_date) bad('Tarikh seterusnya tidak boleh sebelum tarikh murajaah');
  const r = db.prepare('INSERT INTO murajaah_records(student_id,surah_no,review_date,repetitions,fluency,weakness,next_date,priority,recorded_by) VALUES (?,?,?,?,?,?,?,?,?)').run(s.id, m.surah_no, m.review_date, m.repetitions, m.fluency, m.weakness, m.next_date, m.priority, req.user.id);
  audit(req, 'tambah', 'murajaah', r.lastInsertRowid, `${s.full_name} – ${surahOf(m.surah_no).name}: ${m.repetitions}× kelancaran ${m.fluency}/5`, null, m); res.status(201).json({ id: r.lastInsertRowid });
}));
api.put('/murajaah/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM murajaah_records WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true), m = murBody(req.body);
  db.prepare('UPDATE murajaah_records SET surah_no=?,review_date=?,repetitions=?,fluency=?,weakness=?,next_date=?,priority=? WHERE id=?').run(m.surah_no, m.review_date, m.repetitions, m.fluency, m.weakness, m.next_date, m.priority, before.id);
  audit(req, 'kemaskini', 'murajaah', before.id, `Murajaah ${s.full_name} dikemas kini`, before, m); res.json({ ok: true });
}));
api.delete('/murajaah/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM murajaah_records WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true); db.prepare('DELETE FROM murajaah_records WHERE id=?').run(before.id); audit(req, 'padam', 'murajaah', before.id, `Murajaah ${s.full_name} dipadam`, before); res.json({ ok: true });
}));
api.get('/students/:id/due', wrap((req, res) => { const s = studentFor(req, req.params.id); res.json(L.dueFor(s.id)); }));
api.get('/students/:id/priorities', wrap((req, res) => { const s = studentFor(req, req.params.id); res.json(L.prioritiesFor(s.id)); }));


/* ================= LAPORAN BULANAN (Fasa 4) ================= */
const PDFDocument = require('pdfkit');
const monthOf = v => { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''))) bad('Bulan tidak sah (YYYY-MM)'); return String(v); };
const prevMonth = m => { const [y, mo] = m.split('-').map(Number), d = new Date(y, mo - 2, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
function ratingAvgs(studentId, month, set) {
  const rows = db.prepare(`SELECT a.* FROM assessments a JOIN tasmi_sessions ts ON ts.id=a.session_id WHERE a.student_id=? AND substr(ts.session_at,1,7)=?`).all(studentId, month);
  if (!rows.length) return { n: 0, overall: null, crit: null };
  const crit = {}; L.RATING_KEYS.forEach(k => crit[k] = Math.round(rows.reduce((a, r) => a + r[k], 0) / rows.length * 10) / 10);
  return { n: rows.length, overall: Math.round(rows.reduce((a, r) => a + L.overallPct(r, set.weights), 0) / rows.length * 10) / 10, crit };
}
const CRIT_LABEL = { lancar: 'Kelancaran hafazan', tepat: 'Ketepatan ayat', tajwid: 'Penguasaan tajwid', makhraj: 'Makhraj huruf', tanpa: 'Hafazan tanpa mushaf' };
function reportData(s, month) {
  const set = L.getSettings(), prev = prevMonth(month), id = s.id;
  const sess = db.prepare('SELECT * FROM tasmi_sessions WHERE student_id=? AND substr(session_at,1,7)=?').all(id, month);
  const baharu = sess.filter(x => x.type === 'baharu'), murS = sess.filter(x => x.type === 'murajaah');
  const murR = db.prepare('SELECT COUNT(*) n FROM murajaah_records WHERE student_id=? AND substr(review_date,1,7)=?').get(id, month).n;
  const newSurahs = db.prepare(`SELECT sr.name FROM memorization_progress p JOIN surah sr ON sr.no=p.surah_no WHERE p.student_id=? AND p.status IN ('hafal','lancar','baiki','ulang') AND substr(p.finish_date,1,7)=? ORDER BY sr.idx`).all(id, month).map(r => r.name);
  const cur = ratingAvgs(id, month, set), pv = ratingAvgs(id, prev, set);
  const strengths = [], weaknesses = [];
  if (cur.crit) { const arr = Object.entries(cur.crit).sort((a, b) => b[1] - a[1]); arr.filter(([, v]) => v >= 4).forEach(([k, v]) => strengths.push({ label: CRIT_LABEL[k], v })); arr.filter(([, v]) => v < 3.5).reverse().forEach(([k, v]) => weaknesses.push({ label: CRIT_LABEL[k], v })); }
  const errRec = db.prepare('SELECT COUNT(*) n FROM tajwid_errors WHERE student_id=? AND substr(error_date,1,7)=?').get(id, month).n;
  const errFixed = db.prepare('SELECT COUNT(*) n FROM tajwid_errors WHERE student_id=? AND fixed=1 AND substr(fixed_at,1,7)=?').get(id, month).n;
  const open = db.prepare('SELECT e.*, sr.name AS surah_name FROM tajwid_errors e JOIN surah sr ON sr.no=e.surah_no WHERE e.student_id=? AND e.fixed=0 ORDER BY CASE e.severity WHEN \'Serius\' THEN 0 WHEN \'Sederhana\' THEN 1 ELSE 2 END, e.error_date DESC').all(id);
  const cat = {}; open.forEach(e => cat[e.category] = (cat[e.category] || 0) + 1);
  const saved = db.prepare('SELECT teacher_comment, next_target, created_at FROM monthly_reports WHERE student_id=? AND month=?').get(id, month) || {};
  return {
    month, sessions_total: sess.length, sessions_baharu: baharu.length, new_ayat: baharu.reduce((a, x) => a + x.ayat_to - x.ayat_from + 1, 0),
    new_surahs: newSurahs, murajaah_sessions: murS.length + murR, active_days: new Set(sess.map(x => x.session_at.slice(0, 10))).size,
    fluency: { cur: cur.crit ? cur.crit.lancar : null, prev: pv.crit ? pv.crit.lancar : null }, tajwid: { cur: cur.crit ? cur.crit.tajwid : null, prev: pv.crit ? pv.crit.tajwid : null },
    overall: { cur: cur.overall, prev: pv.overall, n: cur.n, grade: cur.overall != null ? L.gradeOf(cur.overall, set.thresholds) : null }, criteria: cur.crit,
    strengths, weaknesses, errors: { recorded: errRec, fixed_in_month: errFixed, open_now: open.length, open_top_categories: Object.entries(cat).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => ({ category: c, n })), open_list: open.slice(0, 10).map(e => ({ surah: e.surah_name, ayat: e.ayat, category: e.category, severity: e.severity, description: e.description })) },
    teacher_comment: saved.teacher_comment || null, next_target: saved.next_target || null, comment_saved: !!saved.created_at,
    overall_progress: L.summaryOf(id),
  };
}
api.get('/students/:id/report-months', wrap((req, res) => {
  const s = studentFor(req, req.params.id), ms = new Set();
  db.prepare('SELECT DISTINCT substr(session_at,1,7) m FROM tasmi_sessions WHERE student_id=?').all(s.id).forEach(r => ms.add(r.m));
  db.prepare('SELECT DISTINCT substr(review_date,1,7) m FROM murajaah_records WHERE student_id=?').all(s.id).forEach(r => ms.add(r.m));
  const now = new Date(); ms.add(now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0'));
  res.json([...ms].sort().reverse());
}));
api.get('/students/:id/report', wrap((req, res) => { const s = studentFor(req, req.params.id); res.json(reportData(s, monthOf(req.query.month))); }));
api.put('/students/:id/report', canWrite, wrap((req, res) => {
  const s = studentFor(req, req.params.id, true), month = monthOf(req.body.month), comment = str(req.body.teacher_comment, { max: 2000 }), target = str(req.body.next_target, { max: 1000 });
  const before = db.prepare('SELECT * FROM monthly_reports WHERE student_id=? AND month=?').get(s.id, month);
  db.prepare(`INSERT INTO monthly_reports(student_id,month,data,teacher_comment,next_target) VALUES (?,?,'{}',?,?) ON CONFLICT(student_id,month) DO UPDATE SET teacher_comment=excluded.teacher_comment,next_target=excluded.next_target`).run(s.id, month, comment, target);
  audit(req, before ? 'kemaskini' : 'tambah', 'laporan_bulanan', `${s.id}:${month}`, `Ulasan guru ${s.full_name} (${month})`, before ? { teacher_comment: before.teacher_comment, next_target: before.next_target } : null, { teacher_comment: comment, next_target: target });
  if (!before) db.prepare('SELECT parent_id FROM parent_students WHERE student_id=?').all(s.id).forEach(p => db.prepare('INSERT INTO notifications(user_id,type,title,body,link) VALUES (?,?,?,?,?)').run(p.parent_id, 'laporan', 'Laporan bulanan tersedia', `${s.full_name}: laporan ${month}`, `#murid-${s.id}`));
  res.json({ ok: true });
}));
const pdfText = t => String(t ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E -ÿ\n]/g, '?');
const BLN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
api.get('/students/:id/report.pdf', wrap((req, res) => {
  const s = studentFor(req, req.params.id), month = monthOf(req.query.month), r = reportData(s, month);
  const cls = s.class_id ? (db.prepare('SELECT name FROM classes WHERE id=?').get(s.class_id) || {}).name : null;
  const teachers = db.prepare('SELECT u.full_name FROM teacher_students ts JOIN users u ON u.id=ts.teacher_id WHERE ts.student_id=?').all(s.id).map(t => t.full_name).join(', ');
  const doc = new PDFDocument({ size: 'A4', margin: 42, info: { Title: `Laporan Hafazan ${month} - ${pdfText(s.full_name)}` } });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="laporan-hafazan-${month}-${s.id}.pdf"` });
  doc.pipe(res);
  const EM = '#0f6b4f', GOLD = '#b8892b', INK = '#1d2b26', MUT = '#5d6d66', W = doc.page.width - 84;
  const [yy, mm] = month.split('-').map(Number);
  doc.rect(0, 0, doc.page.width, 92).fill(EM);
  doc.fillColor('#fff').font('Helvetica-Bold').fontSize(18).text('LAPORAN BULANAN HAFAZAN AL-QURAN', 42, 26).font('Helvetica').fontSize(11).text(`Juzuk 30  |  ${BLN[mm - 1]} ${yy}`, 42, 52);
  doc.fillColor(GOLD).rect(42, 76, 60, 3).fill();
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(14).text(pdfText(s.full_name), 42, 110).font('Helvetica').fontSize(10).fillColor(MUT)
    .text(`No. pendaftaran: ${pdfText(s.reg_no)}   |   Kelas: ${pdfText(cls || '-')}   |   Guru: ${pdfText(teachers || '-')}`, 42, 130);
  let y = 156; const box = (x, w, label, val, sub) => { doc.roundedRect(x, y, w, 56, 6).lineWidth(.8).strokeColor('#e4dccb').stroke(); doc.fillColor(EM).font('Helvetica-Bold').fontSize(18).text(String(val), x + 10, y + 8, { width: w - 20 }); doc.fillColor(MUT).font('Helvetica').fontSize(8.5).text(label, x + 10, y + 32, { width: w - 20 }); if (sub) doc.fontSize(7.5).text(sub, x + 10, y + 43, { width: w - 20 }); };
  const bw = (W - 24) / 4;
  box(42, bw, "Sesi tasmi'", r.sessions_total, `${r.sessions_baharu} hafazan baharu`); box(42 + (bw + 8), bw, 'Ayat baharu', r.new_ayat); box(42 + 2 * (bw + 8), bw, 'Surah baharu dihafal', r.new_surahs.length, r.new_surahs.slice(0, 2).join(', ')); box(42 + 3 * (bw + 8), bw, 'Sesi murajaah', r.murajaah_sessions);
  y += 70;
  const h2 = t => { if (y > 740) { doc.addPage(); y = 50; } doc.fillColor(EM).font('Helvetica-Bold').fontSize(11.5).text(t, 42, y); y = doc.y + 4; doc.moveTo(42, y).lineTo(42 + W, y).lineWidth(.6).strokeColor('#e4dccb').stroke(); y += 6; };
  const p = (t, o = {}) => { if (y > 770) { doc.addPage(); y = 50; } doc.fillColor(o.color || INK).font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size || 10).text(pdfText(t), 42 + (o.indent || 0), y, { width: W - (o.indent || 0) }); y = doc.y + (o.gap ?? 3); };
  const delta = (c, pv) => (c == null ? '-' : String(c)) + (c != null && pv != null ? `  (bulan lalu ${pv}, ${c >= pv ? 'meningkat' : 'menurun'} ${Math.abs(Math.round((c - pv) * 10) / 10)})` : '');
  h2('Perkembangan kelancaran dan tajwid');
  p(`Markah keseluruhan: ${r.overall.cur == null ? 'tiada penilaian bulan ini' : r.overall.cur + '%  (' + r.overall.grade + ')  - ' + r.overall.n + ' sesi dinilai'}${r.overall.prev != null && r.overall.cur != null ? `  | bulan lalu ${r.overall.prev}%` : ''}`);
  p('Kelancaran hafazan (1-5): ' + delta(r.fluency.cur, r.fluency.prev)); p('Penguasaan tajwid (1-5): ' + delta(r.tajwid.cur, r.tajwid.prev), { gap: 8 });
  if (r.criteria) { h2('Purata penilaian mengikut kriteria (1-5)'); Object.entries(r.criteria).forEach(([k, v]) => { doc.fillColor(INK).font('Helvetica').fontSize(10).text(CRIT_LABEL[k], 42, y, { width: 170 }); doc.rect(215, y + 2, 200, 8).fill('#efe6d2'); doc.rect(215, y + 2, 200 * v / 5, 8).fill(EM); doc.fillColor(INK).text(String(v), 425, y, { width: 40 }); y += 16; }); y += 6; }
  h2('Kekuatan'); p(r.strengths.length ? r.strengths.map(x => `${x.label} (${x.v}/5)`).join('; ') : 'Belum ada kriteria dengan purata 4 ke atas bulan ini.', { gap: 8 });
  h2('Kelemahan yang perlu diperbaiki'); p(r.weaknesses.length ? r.weaknesses.map(x => `${x.label} (${x.v}/5)`).join('; ') : 'Tiada kriteria dengan purata di bawah 3.5.');
  if (r.errors.open_top_categories.length) p('Jenis kesalahan tajwid paling kerap (belum diperbaiki): ' + r.errors.open_top_categories.map(c => `${c.category} (${c.n})`).join(', '), { gap: 8 });
  h2('Kesalahan tajwid'); p(`Direkod bulan ini: ${r.errors.recorded}   |   Telah diperbaiki bulan ini: ${r.errors.fixed_in_month}   |   Masih belum diperbaiki: ${r.errors.open_now}`);
  r.errors.open_list.forEach(e => p(`- ${e.surah} ayat ${e.ayat} [${e.category}, ${e.severity}]: ${e.description}`, { size: 9, indent: 8, gap: 2 })); y += 6;
  h2('Ulasan guru'); p(r.teacher_comment || 'Belum ada ulasan guru bagi bulan ini.', { gap: 8 });
  h2('Sasaran hafazan bulan berikutnya'); p(r.next_target || 'Belum ditetapkan.', { gap: 8 });
  h2('Status keseluruhan setakat ini'); const o = r.overall_progress; p(`Pencapaian hafazan: ${o.pct}%  |  Dihafal: ${o.dihafal}/37  |  Lancar: ${o.lancar}  |  Sedang dihafal: ${o.sedang}  |  Perlu diperbaiki: ${o.baiki}  |  Perlu murajaah: ${o.ulang}`);
  doc.fillColor(MUT).fontSize(8).text(`Dijana oleh SPHA pada ${L.today()}`, 42, doc.page.height - 50, { width: W, align: 'center' });
  doc.end();
}));


/* ================= FASA 5: REKOD HARIAN, AKTIVITI, LAPORAN ================= */
function dailyBody(b) {
  let sr = null, a = null, z = null, newA = 0;
  if (b.surah_no) { sr = surahOf(b.surah_no); [a, z] = ayatRange(sr, b.ayat_from, b.ayat_to); newA = (b.new_ayat === '' || b.new_ayat == null) ? z - a + 1 : intv(b.new_ayat, { min: 0, max: 300, name: 'Jumlah ayat baharu' }); }
  const mur = Array.isArray(b.murajaah_surahs) ? [...new Set(b.murajaah_surahs.map(n => surahOf(n).no))] : [];
  const minutes = intv(b.minutes === '' ? 0 : b.minutes ?? 0, { min: 0, max: 1440, name: 'Tempoh (minit)' }) || 0, notes = str(b.notes, { max: 1000 });
  if (!sr && !mur.length && !minutes && !notes) bad('Rekod kosong. Isi sekurang-kurangnya satu aktiviti.');
  return { activity_date: dateS(b.activity_date, { req: true, name: 'Tarikh' }), surah_no: sr ? sr.no : null, ayat_from: a, ayat_to: z, new_ayat: newA, minutes, murajaah_surahs: JSON.stringify(mur), notes };
}
api.get('/daily', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id', w = [`d.student_id IN (SELECT ${col} FROM (${sc.sql}))`], args = [...sc.args];
  if (req.query.student_id) { w.push('d.student_id=?'); args.push(Number(req.query.student_id)); }
  if (req.query.from) { w.push('d.activity_date>=?'); args.push(String(req.query.from)); }
  if (req.query.to) { w.push('d.activity_date<=?'); args.push(String(req.query.to)); }
  res.json(db.prepare(`SELECT d.*, sr.name AS surah_name, u.full_name AS by_name FROM daily_activities d LEFT JOIN surah sr ON sr.no=d.surah_no LEFT JOIN users u ON u.id=d.recorded_by WHERE ${w.join(' AND ')} ORDER BY d.activity_date DESC, d.id DESC LIMIT 1000`).all(...args).map(r => ({ ...r, murajaah_surahs: JSON.parse(r.murajaah_surahs || '[]') })));
}));
api.post('/daily', canWrite, wrap((req, res) => {
  const s = studentFor(req, req.body.student_id, true), d = dailyBody(req.body);
  const r = db.prepare('INSERT INTO daily_activities(student_id,activity_date,surah_no,ayat_from,ayat_to,new_ayat,minutes,murajaah_surahs,notes,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?)').run(s.id, d.activity_date, d.surah_no, d.ayat_from, d.ayat_to, d.new_ayat, d.minutes, d.murajaah_surahs, d.notes, req.user.id);
  audit(req, 'tambah', 'rekod_harian', r.lastInsertRowid, `${s.full_name} – rekod harian ${d.activity_date}`, null, d); res.status(201).json({ id: r.lastInsertRowid });
}));
api.put('/daily/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM daily_activities WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true), d = dailyBody(req.body);
  db.prepare('UPDATE daily_activities SET activity_date=?,surah_no=?,ayat_from=?,ayat_to=?,new_ayat=?,minutes=?,murajaah_surahs=?,notes=? WHERE id=?').run(d.activity_date, d.surah_no, d.ayat_from, d.ayat_to, d.new_ayat, d.minutes, d.murajaah_surahs, d.notes, before.id);
  audit(req, 'kemaskini', 'rekod_harian', before.id, `${s.full_name} – rekod harian dikemas kini`, before, d); res.json({ ok: true });
}));
api.delete('/daily/:id', canWrite, wrap((req, res) => {
  const before = db.prepare('SELECT * FROM daily_activities WHERE id=?').get(sidOf(req)); if (!before) bad('Rekod tidak ditemui', 404);
  const s = studentFor(req, before.student_id, true); db.prepare('DELETE FROM daily_activities WHERE id=?').run(before.id);
  audit(req, 'padam', 'rekod_harian', before.id, `${s.full_name} – rekod harian dipadam`, before); res.json({ ok: true });
}));
/* peta aktiviti (heatmap) + statistik konsistensi */
api.get('/students/:id/activity', wrap((req, res) => {
  const s = studentFor(req, req.params.id), year = intv(req.query.year || L.today().slice(0, 4), { min: 2000, max: 2100, name: 'Tahun' }), y = String(year);
  const days = {}, mark = (d, k) => { if (!d.startsWith(y)) return; (days[d] = days[d] || { b: 0, m: 0, t: 0 })[k]++; };
  let ses = { b: 0, m: 0 };
  db.prepare('SELECT substr(session_at,1,10) d, type FROM tasmi_sessions WHERE student_id=?').all(s.id).forEach(r => { mark(r.d, 't'); if (r.type === 'baharu') { mark(r.d, 'b'); if (r.d.startsWith(y)) ses.b++; } else { mark(r.d, 'm'); if (r.d.startsWith(y)) ses.m++; } });
  db.prepare('SELECT activity_date d, surah_no, new_ayat, murajaah_surahs ms FROM daily_activities WHERE student_id=?').all(s.id).forEach(r => { if (r.surah_no || r.new_ayat > 0) { mark(r.d, 'b'); if (r.d.startsWith(y)) ses.b++; } const n = JSON.parse(r.ms || '[]').length; if (n) { mark(r.d, 'm'); if (r.d.startsWith(y)) ses.m += n; } });
  db.prepare('SELECT review_date d FROM murajaah_records WHERE student_id=?').all(s.id).forEach(r => { mark(r.d, 'm'); if (r.d.startsWith(y)) ses.m++; });
  Object.values(days).forEach(v => { v.c = v.b && v.m ? 'kedua' : v.b ? 'baharu' : 'murajaah'; });
  const today = L.today(), last = y === today.slice(0, 4) ? today : `${y}-12-31`, total = L.dayDiff(`${y}-01-01`, last) + 1;
  let longest = 0, run = 0; for (let i = 0; i < total; i++) { if (days[L.addDays(`${y}-01-01`, i)]) { run++; longest = Math.max(longest, run); } else run = 0; }
  let cur = 0, d = last; if (!days[d]) d = L.addDays(d, -1); while (d >= `${y}-01-01` && days[d]) { cur++; d = L.addDays(d, -1); }
  const active = Object.keys(days).length;
  res.json({ year, days, stats: { active_days: active, inactive_days: Math.max(0, total - active), longest_streak: longest, current_streak: cur, hafazan_sessions: ses.b, murajaah_sessions: ses.m } });
}));

/* laporan admin: JSON / Excel / PDF */
function reportTable(type, f) {
  const set = L.getSettings(), inP = d => !!d && (f.month ? d.startsWith(f.month) : f.year ? d.startsWith(f.year) : true);
  let sql = 'SELECT s.* FROM students s WHERE s.active=1'; const a = [];
  if (f.class_id) { sql += ' AND s.class_id=?'; a.push(Number(f.class_id)); }
  if (f.teacher_id) { sql += ' AND s.id IN (SELECT student_id FROM teacher_students WHERE teacher_id=?)'; a.push(Number(f.teacher_id)); }
  if (f.student_id) { sql += ' AND s.id=?'; a.push(Number(f.student_id)); }
  const stu = db.prepare(sql + ' ORDER BY s.full_name').all(...a), ids = new Set(stu.map(x => x.id)), name = {}; stu.forEach(x => name[x.id] = x.full_name);
  const cls = id => id ? (db.prepare('SELECT name FROM classes WHERE id=?').get(id) || {}).name || '' : '';
  const tch = id => db.prepare('SELECT u.full_name FROM teacher_students ts JOIN users u ON u.id=ts.teacher_id WHERE ts.student_id=?').all(id).map(t => t.full_name).join(', ');
  const per = f.month ? 'Bulan ' + f.month : f.year ? 'Tahun ' + f.year : 'Keseluruhan';
  const R = (title, columns, rows) => ({ title: `${title} (${per})`, columns, rows });
  switch (type) {
    case 'hafazan': return R('Laporan hafazan individu', ['Murid', 'Kelas', 'Guru', 'Dihafal', 'Lancar', 'Sedang', 'Perlu diperbaiki', 'Perlu murajaah', 'Pencapaian %'], stu.map(x => { const m = L.summaryOf(x.id); return [x.full_name, cls(x.class_id), tch(x.id), m.dihafal, m.lancar, m.sedang, m.baiki, m.ulang, m.pct]; }));
    case 'tasmi': return R("Laporan tasmi'", ['Tarikh', 'Murid', 'Surah', 'Ayat', 'Jenis', 'Guru', 'Kesalahan', 'Markah %'], sessionRows('1=1', []).filter(x => ids.has(x.student_id) && inP(x.session_at.slice(0, 10))).map(x => [x.session_at.replace('T', ' '), x.student_name, x.surah_name, `${x.ayat_from}-${x.ayat_to}`, x.type === 'baharu' ? 'Hafazan baharu' : 'Murajaah', x.teacher_name, x.error_count, x.assessment ? x.assessment.overall_pct : '']));
    case 'tajwid': return R('Laporan kesalahan tajwid', ['Tarikh', 'Murid', 'Surah', 'Ayat', 'Kategori', 'Tahap', 'Status'], db.prepare('SELECT e.*, sr.name sn FROM tajwid_errors e JOIN surah sr ON sr.no=e.surah_no ORDER BY e.error_date DESC').all().filter(e => ids.has(e.student_id) && inP(e.error_date)).map(e => [e.error_date, name[e.student_id], e.sn, e.ayat, e.category, e.severity, e.fixed ? 'Sudah diperbaiki' : 'Belum diperbaiki']));
    case 'murajaah': return R('Laporan murajaah', ['Tarikh', 'Murid', 'Surah', 'Ulangan', 'Kelancaran', 'Seterusnya', 'Keutamaan'], db.prepare('SELECT m.*, sr.name sn FROM murajaah_records m JOIN surah sr ON sr.no=m.surah_no ORDER BY m.review_date DESC').all().filter(m => ids.has(m.student_id) && inP(m.review_date)).map(m => [m.review_date, name[m.student_id], m.sn, m.repetitions, m.fluency, m.next_date || '', m.priority === 'tinggi' ? 'Tinggi' : 'Biasa']));
    case 'penilaian': return R('Laporan penilaian', ['Tarikh', 'Murid', 'Surah', 'Kelancaran', 'Ketepatan', 'Tajwid', 'Makhraj', 'Tanpa mushaf', 'Markah %', 'Gred'], sessionRows('1=1', []).filter(x => x.assessment && ids.has(x.student_id) && inP(x.session_at.slice(0, 10))).map(x => [x.session_at.slice(0, 10), x.student_name, x.surah_name, x.assessment.lancar, x.assessment.tepat, x.assessment.tajwid, x.assessment.makhraj, x.assessment.tanpa, x.assessment.overall_pct, x.assessment.grade]));
    case 'bulanan': { const m = f.month || L.today().slice(0, 7); f = { ...f, month: m }; return R('Laporan perkembangan bulanan', ['Murid', 'Sesi', 'Ayat baharu', 'Surah baharu', 'Murajaah', 'Markah %', 'Kesalahan direkod', 'Diperbaiki', 'Belum diperbaiki'], stu.map(x => { const r = reportData(x, m); return [x.full_name, r.sessions_total, r.new_ayat, r.new_surahs.length, r.murajaah_sessions, r.overall.cur ?? '', r.errors.recorded, r.errors.fixed_in_month, r.errors.open_now]; })); }
    case 'guru': { const lim = f.month ? s2 => s2.startsWith(f.month) : f.year ? s2 => s2.startsWith(f.year) : () => true; return R('Laporan prestasi guru', ['Guru', 'Murid', 'Sesi tasmi\'', 'Jumlah sesi', 'Purata kemajuan murid %'], db.prepare("SELECT id, full_name FROM users WHERE role='teacher' AND active=1 ORDER BY full_name").all().map(t => { const mine = db.prepare('SELECT student_id FROM teacher_students WHERE teacher_id=?').all(t.id).map(r => r.student_id), ses = db.prepare('SELECT session_at FROM tasmi_sessions WHERE teacher_id=?').all(t.id); const pc = mine.map(i => L.summaryOf(i).pct); return [t.full_name, mine.length, ses.filter(x => lim(x.session_at)).length, ses.length, pc.length ? Math.round(pc.reduce((x, y) => x + y, 0) / pc.length * 10) / 10 : '']; })); }
    case 'kelas': return R('Laporan prestasi kelas', ['Kelas', 'Guru kelas', 'Murid', 'Purata kemajuan %', 'Kesalahan belum diperbaiki', "Sesi 30 hari"], db.prepare('SELECT c.*, u.full_name tn FROM classes c LEFT JOIN users u ON u.id=c.teacher_id ORDER BY c.name').all().map(c => { const m = db.prepare('SELECT id FROM students WHERE class_id=? AND active=1').all(c.id).map(r => L.summaryOf(r.id)); return [c.name, c.tn || '', m.length, m.length ? Math.round(m.reduce((x, y) => x + y.pct, 0) / m.length * 10) / 10 : '', m.reduce((x, y) => x + y.open_errors, 0), db.prepare('SELECT COUNT(*) n FROM tasmi_sessions WHERE student_id IN (SELECT id FROM students WHERE class_id=?) AND substr(session_at,1,10)>=?').get(c.id, L.addDays(L.today(), -30)).n]; }));
    default: return bad('Jenis laporan tidak dikenali');
  }
}
api.get('/reports/:type', only('admin'), wrap(async (req, res) => {
  const f = { month: req.query.month ? monthOf(req.query.month) : '', year: req.query.year ? String(intv(req.query.year, { min: 2000, max: 2100 })) : '', class_id: req.query.class_id, teacher_id: req.query.teacher_id, student_id: req.query.student_id };
  const t = reportTable(req.params.type, f), fmt = req.query.format || 'json';
  if (fmt === 'json') return res.json(t);
  audit(req, 'eksport', 'laporan', req.params.type, `${t.title} dieksport (${fmt})`);
  const fname = `laporan-${req.params.type}-${L.today()}`;
  if (fmt === 'xlsx') {
    const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Laporan'); ws.addRow([t.title]).font = { bold: true, size: 13 }; ws.addRow([]); const h = ws.addRow(t.columns);
    h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F6B4F' } }; });
    t.rows.forEach(r => ws.addRow(r)); t.columns.forEach((c, i) => { ws.getColumn(i + 1).width = Math.min(40, Math.max(c.length + 2, ...t.rows.map(r => String(r[i] ?? '').length + 2))); });
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${fname}.xlsx"` }); return res.send(Buffer.from(await wb.xlsx.writeBuffer()));
  }
  if (fmt === 'pdf') {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 }); res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fname}.pdf"` }); doc.pipe(res);
    const W = doc.page.width - 72, cw = W / t.columns.length; let y = 36; doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f6b4f').text(pdfText(t.title), 36, y); y += 28;
    const row = (cells, bold) => { const hgt = Math.max(...cells.map(c => doc.heightOfString(pdfText(c), { width: cw - 6, fontSize: 8 }))) + 6; if (y + hgt > doc.page.height - 40) { doc.addPage(); y = 36; } if (bold) doc.rect(36, y - 2, W, hgt).fill('#0f6b4f'); doc.fillColor(bold ? '#fff' : '#1d2b26').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8); cells.forEach((c, i) => doc.text(pdfText(c), 36 + i * cw + 3, y + 1, { width: cw - 6 })); y += hgt; if (!bold) doc.moveTo(36, y - 2).lineTo(36 + W, y - 2).lineWidth(.3).strokeColor('#e4dccb').stroke(); };
    row(t.columns, true); t.rows.forEach(r => row(r.map(v => v ?? ''))); if (!t.rows.length) doc.fillColor('#5d6d66').text('Tiada data.', 36, y + 4); doc.end(); return;
  }
  bad('Format tidak sah');
}));

/* ================= NOTA & BAHAN ================= */
const NOTE_MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const NOTE_MAX = 5 * 1024 * 1024;
function noteVisible(req, n) {
  if (!n.student_id) return true;
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id';
  return !!db.prepare(`SELECT 1 FROM (${sc.sql}) WHERE ${col}=?`).get(...sc.args, n.student_id);
}
function noteWriteGate(req, n) {
  if (!n.student_id) { if (req.user.role !== 'admin') bad('Hanya pentadbir boleh mengurus nota umum', 403); return; }
  studentFor(req, n.student_id, true);
}
const noteRow = r => ({ id: r.id, student_id: r.student_id, student_name: r.student_name || null, title: r.title, body: r.body, file_name: r.file_name, file_size: r.file_size, by_name: r.by_name, created_at: r.created_at });
api.get('/notes', wrap((req, res) => {
  const sc = scope(req.user), col = req.user.role === 'admin' ? 'id' : 'student_id', a = [...sc.args]; let w = `(n.student_id IS NULL OR n.student_id IN (SELECT ${col} FROM (${sc.sql})))`;
  if (req.query.student_id) { w += ' AND (n.student_id=? OR n.student_id IS NULL)'; a.push(Number(req.query.student_id)); }
  res.json(db.prepare(`SELECT n.id,n.student_id,n.title,n.body,n.file_name,n.file_size,n.created_at,s.full_name student_name,u.full_name by_name FROM notes n LEFT JOIN students s ON s.id=n.student_id LEFT JOIN users u ON u.id=n.created_by WHERE ${w} ORDER BY n.created_at DESC, n.id DESC LIMIT 500`).all(...a).map(noteRow));
}));
function noteBody(b) {
  const title = str(b.title, { req: true, name: 'Tajuk', max: 150 }), body = str(b.body, { max: 5000 }); let f = { name: null, mime: null, size: null, data: null };
  if (b.file && b.file.data) {
    const name = str(b.file.name, { req: true, name: 'Nama fail', max: 150 }).replace(/[\\/\r\n"]/g, '_'), ext = (name.split('.').pop() || '').toLowerCase();
    if (!NOTE_MIME[ext]) bad('Jenis fail tidak dibenarkan (PDF, PNG, JPG, TXT, DOCX, XLSX, PPTX sahaja)');
    const buf = Buffer.from(String(b.file.data), 'base64'); if (!buf.length) bad('Fail kosong'); if (buf.length > NOTE_MAX) bad('Fail terlalu besar (maksimum 5 MB)', 413);
    f = { name, mime: NOTE_MIME[ext], size: buf.length, data: buf };
  }
  if (!body && !f.data) bad('Isi kandungan nota atau lampirkan fail');
  return { title, body, f, student_id: b.student_id ? Number(b.student_id) : null };
}
api.post('/notes', canWrite, wrap((req, res) => {
  const n = noteBody(req.body); noteWriteGate(req, n);
  const r = db.prepare('INSERT INTO notes(student_id,title,body,file_name,file_mime,file_size,file_data,created_by) VALUES (?,?,?,?,?,?,?,?)').run(n.student_id, n.title, n.body, n.f.name, n.f.mime, n.f.size, n.f.data, req.user.id);
  audit(req, 'tambah', 'nota', r.lastInsertRowid, `Nota "${n.title}"${n.f.name ? ' + fail ' + n.f.name : ''}`, null, { title: n.title, student_id: n.student_id, file: n.f.name });
  if (n.student_id) db.prepare('SELECT parent_id FROM parent_students WHERE student_id=?').all(n.student_id).forEach(p => db.prepare('INSERT INTO notifications(user_id,type,title,body,link) VALUES (?,?,?,?,?)').run(p.parent_id, 'nota', 'Nota baharu: ' + n.title, '', '#murid-' + n.student_id));
  res.status(201).json({ id: r.lastInsertRowid });
}));
api.get('/notes/:id/file', wrap((req, res) => {
  const n = db.prepare('SELECT * FROM notes WHERE id=?').get(Number(req.params.id)); if (!n || !noteVisible(req, n) || !n.file_data) bad('Fail tidak ditemui', 404);
  res.set({ 'Content-Type': n.file_mime, 'Content-Disposition': `attachment; filename="${n.file_name.replace(/[^\w.\- ]/g, '_')}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" }); res.send(n.file_data);
}));
api.put('/notes/:id', canWrite, wrap((req, res) => {
  const n = db.prepare('SELECT id,student_id,title FROM notes WHERE id=?').get(Number(req.params.id)); if (!n) bad('Nota tidak ditemui', 404); noteWriteGate(req, n);
  const title = str(req.body.title, { req: true, name: 'Tajuk', max: 150 }), body = str(req.body.body, { max: 5000 });
  db.prepare('UPDATE notes SET title=?, body=? WHERE id=?').run(title, body, n.id); audit(req, 'kemaskini', 'nota', n.id, `Nota "${title}" dikemas kini`, { title: n.title }, { title }); res.json({ ok: true });
}));
api.delete('/notes/:id', canWrite, wrap((req, res) => {
  const n = db.prepare('SELECT id,student_id,title FROM notes WHERE id=?').get(Number(req.params.id)); if (!n) bad('Nota tidak ditemui', 404); noteWriteGate(req, n);
  db.prepare('DELETE FROM notes WHERE id=?').run(n.id); audit(req, 'padam', 'nota', n.id, `Nota "${n.title}" dipadam`, n); res.json({ ok: true });
}));

/* ================= DASHBOARD ================= */
function buckets(period) {
  const out = [], now = new Date(); const n = period === 'y' ? 5 : 12;
  for (let i = n - 1; i >= 0; i--) {
    if (period === 'w') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * i); out.push({ key: L.ymd(d), label: d.getDate() + '/' + (d.getMonth() + 1) }); }
    else if (period === 'y') out.push({ key: String(now.getFullYear() - i), label: String(now.getFullYear() - i) });
    else { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); out.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'][d.getMonth()] }); }
  }
  return out;
}
function series(u, period) {
  const bs = buckets(period), idx = {}; bs.forEach((b, i) => idx[b.key] = i);
  const sc = scope(u), col = u.role === 'admin' ? 'id' : 'student_id';
  const rows = db.prepare(`SELECT substr(session_at,1,10) d, type, ayat_from, ayat_to FROM tasmi_sessions WHERE student_id IN (SELECT ${col} FROM (${sc.sql})) AND substr(session_at,1,10) >= ?`).all(...sc.args, bs[0].key.length === 4 ? bs[0].key + '-01-01' : bs[0].key.length === 7 ? bs[0].key + '-01' : bs[0].key);
  const baharu = bs.map(() => 0), mur = bs.map(() => 0), ayat = bs.map(() => 0);
  rows.forEach(r => { const k = period === 'w' ? L.ymd((() => { const d = L.parseD(r.d); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })()) : period === 'y' ? r.d.slice(0, 4) : r.d.slice(0, 7), i = idx[k]; if (i == null) return;
    if (r.type === 'baharu') { baharu[i]++; ayat[i] += r.ayat_to - r.ayat_from + 1; } else mur[i]++; });
  return { labels: bs.map(b => b.label), baharu, murajaah: mur, ayat };
}
api.get('/dashboard', wrap((req, res) => {
  const u = req.user, period = ['w', 'm', 'y'].includes(req.query.period) ? req.query.period : 'm', sc = scope(u), col = u.role === 'admin' ? 'id' : 'student_id';
  const ids = db.prepare(`SELECT id FROM students WHERE id IN (SELECT ${col} FROM (${sc.sql}))`).all(...sc.args).map(r => r.id);
  const t = L.today(), flagged = ids.map(id => {
    const s = db.prepare('SELECT * FROM students WHERE id=?').get(id), sm = L.summaryOf(id), due = L.dueFor(id);
    const idle = sm.last_session ? L.dayDiff(sm.last_session, t) : null;
    return { id, full_name: s.full_name, active: s.active, class_id: s.class_id, sm, due: due.length, idle, target: s.target_surahs, score: sm.open_errors + due.length * 2 + (s.active && (idle == null || idle > 14) ? 3 : 0) };
  });
  const act = flagged.filter(f => f.active);
  const attention = act.filter(f => f.score >= 4).sort((a, b) => b.score - a.score).slice(0, 8).map(f => ({ id: f.id, full_name: f.full_name, open_errors: f.sm.open_errors, due: f.due, idle_days: f.idle, pct: f.sm.pct }));
  const base = { series: series(u, period), attention, period };
  if (u.role === 'admin') {
    const cnt = r => db.prepare(`SELECT COUNT(*) n FROM users WHERE role='${r}'`).get().n;
    const full = act.filter(f => f.sm.dihafal === 37).length;
    const teacherPerf = db.prepare("SELECT id, full_name FROM users WHERE role='teacher' AND active=1").all().map(tc => {
      const stu = db.prepare('SELECT student_id FROM teacher_students WHERE teacher_id=?').all(tc.id).map(r => r.student_id), set = new Set(stu), mine = flagged.filter(f => set.has(f.id));
      return { id: tc.id, full_name: tc.full_name, students: stu.length, sessions_30d: db.prepare('SELECT COUNT(*) n FROM tasmi_sessions WHERE teacher_id=? AND substr(session_at,1,10)>=?').get(tc.id, L.addDays(t, -30)).n,
        sessions_total: db.prepare('SELECT COUNT(*) n FROM tasmi_sessions WHERE teacher_id=?').get(tc.id).n, avg_pct: mine.length ? Math.round(mine.reduce((a, f) => a + f.sm.pct, 0) / mine.length * 10) / 10 : null };
    });
    const dist = [0, 0, 0, 0, 0]; act.forEach(f => dist[Math.min(4, Math.floor(f.sm.pct / 20))]++);
    return res.json({ ...base, role: 'admin', counts: { students: ids.length, active_students: act.length, teachers: cnt('teacher'), parents: cnt('parent'), classes: db.prepare('SELECT COUNT(*) n FROM classes').get().n, completed_37: full,
      surah_memorized_total: act.reduce((a, f) => a + f.sm.dihafal, 0) }, distribution: dist, teacherPerf, recent: db.prepare('SELECT id,ts,user_name,action,entity,summary FROM audit_logs ORDER BY id DESC LIMIT 12').all() });
  }
  if (u.role === 'teacher') {
    const todays = db.prepare(`SELECT COUNT(*) n FROM tasmi_sessions WHERE teacher_id=? AND substr(session_at,1,10)=?`).get(u.id, t).n;
    const met = act.filter(f => f.target != null && f.sm.dihafal >= f.target).length, unmet = act.filter(f => f.target != null && f.sm.dihafal < f.target).length;
    return res.json({ ...base, role: 'teacher', counts: { students: ids.length, sessions_today: todays, memorizing: act.filter(f => f.sm.sedang > 0).length, target_met: met, target_unmet: unmet, need_murajaah: act.filter(f => f.due > 0).length },
      recent: sessionRows(`ts.teacher_id=? AND ts.student_id IN (SELECT student_id FROM teacher_students WHERE teacher_id=?)`, [u.id, u.id]).slice(0, 8) });
  }
  res.json({ role: 'parent', children: ids.map(id => studentCard(db.prepare('SELECT * FROM students WHERE id=?').get(id))), series: base.series, period });
}));

/* ================= NOTIFIKASI ================= */
api.get('/notifications', (req, res) => res.json(db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id)));
api.post('/notifications/read', (req, res) => { db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id); res.json({ ok: true }); });

/* ================= TETAPAN / AUDIT / BACKUP (admin) ================= */
api.get('/settings', only('admin'), (req, res) => res.json(L.getSettings()));
api.put('/settings', only('admin'), wrap((req, res) => {
  const b = req.body, before = L.getSettings(), w = {};
  for (const k of L.RATING_KEYS) { const n = Number(b.weights && b.weights[k]); if (!(n >= 0 && n <= 10)) bad('Pemberat mesti antara 0 dan 10'); w[k] = n; }
  if (Object.values(w).reduce((a, x) => a + x, 0) <= 0) bad('Sekurang-kurangnya satu pemberat mesti lebih daripada 0');
  const th = { cemerlang: intv(b.thresholds && b.thresholds.cemerlang, { min: 1, max: 100, req: true, name: 'Cemerlang' }), baik: intv(b.thresholds && b.thresholds.baik, { min: 1, max: 100, req: true, name: 'Baik' }), sederhana: intv(b.thresholds && b.thresholds.sederhana, { min: 1, max: 100, req: true, name: 'Sederhana' }) };
  if (!(th.cemerlang > th.baik && th.baik > th.sederhana)) bad('Ambang gred mesti menurun: Cemerlang > Baik > Sederhana');
  const days = intv(b.murajaahDays, { min: 1, max: 365, req: true, name: 'Ambang murajaah (hari)' });
  const up = db.prepare('UPDATE settings SET value=? WHERE key=?');
  db.transaction(() => { up.run(JSON.stringify(w), 'assessment_weights'); up.run(JSON.stringify(th), 'grade_thresholds'); up.run(String(days), 'murajaah_threshold_days'); })();
  audit(req, 'kemaskini', 'tetapan', null, 'Konfigurasi penilaian dikemas kini', before, { weights: w, thresholds: th, murajaahDays: days }); res.json({ ok: true });
}));
api.get('/audit', only('admin'), (req, res) => {
  const w = ['1=1'], args = [];
  if (req.query.entity) { w.push('entity=?'); args.push(String(req.query.entity)); }
  if (req.query.before) { w.push('id<?'); args.push(Number(req.query.before)); }
  res.json(db.prepare(`SELECT * FROM audit_logs WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 60`).all(...args));
});
api.get('/admin/backups', only('admin'), (req, res) => res.json(ops.listBackups()));
api.post('/admin/backups', only('admin'), wrap(async (req, res) => { const f = await ops.backupNow(db); audit(req, 'backup', 'sistem', null, 'Sandaran disimpan di pelayan'); res.status(201).json({ file: path.basename(f) }); }));
api.get('/admin/backup', only('admin'), wrap(async (req, res) => {
  const tmp = path.join(os.tmpdir(), `spha-backup-${Date.now()}.db`); await db.backup(tmp);
  audit(req, 'backup', 'sistem', null, 'Sandaran pangkalan data dimuat turun');
  res.download(tmp, `spha-sandaran-${L.today()}.db`, () => fs.unlink(tmp, () => {}));
}));

api.use((req, res) => res.status(404).json({ error: 'Tidak ditemui' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { etag: true, setHeaders: r => r.setHeader('Cache-Control', 'no-cache') }));
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && /UNIQUE constraint/.test(err.message || '')) return res.status(409).json({ error: 'Data sudah wujud (pendua)' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON tidak sah' });
  console.error(err); res.status(500).json({ error: 'Ralat pelayan' });
});

/* ---------- akaun admin pertama ---------- */
function bootstrapAdmin() {
  if (db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) return;
  const pass = process.env.ADMIN_PASSWORD || genPass();
  db.prepare("INSERT INTO users(username,password_hash,role,full_name,must_change_password) VALUES ('admin',?,'admin','Pentadbir',1)").run(bcrypt.hashSync(pass, 10));
  console.log('\n=== AKAUN ADMIN DICIPTA ===\n  Nama pengguna : admin\n  Kata laluan   : ' + pass + '\n  (Anda akan diminta menukar kata laluan pada log masuk pertama)\n===========================\n');
}
bootstrapAdmin();

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  if (process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== '1') console.warn('AMARAN: COOKIE_SECURE=1 tidak ditetapkan; guna HTTPS di pengeluaran.');
  const srv = app.listen(PORT, () => console.log(`SPHA berjalan di http://localhost:${PORT}`)); ops.schedule(db);
  const bye = () => { srv.close(() => { try { db.close(); } catch { /* abai */ } process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
module.exports = app;
