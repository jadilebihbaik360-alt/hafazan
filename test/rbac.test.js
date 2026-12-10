'use strict';
const os = require('os'), path = require('path'), fs = require('fs');
const dbf = path.join(os.tmpdir(), `spha-test-${process.pid}.db`);
process.env.DB_PATH = dbf; process.env.ADMIN_PASSWORD = 'AdminPass123';
const test = require('node:test'), assert = require('node:assert/strict');
const app = require('../src/server.js');
let base, server;
test.before(() => new Promise(r => { server = app.listen(0, () => { base = 'http://127.0.0.1:' + server.address().port; r(); }); }));
test.after(() => { server.close(); for (const s of ['', '-wal', '-shm']) fs.rmSync(dbf + s, { force: true }); });

function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'X-SPHA': '1' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j, res: r };
  };
  return { get: u => call('GET', u), post: (u, b) => call('POST', u, b), put: (u, b) => call('PUT', u, b), del: u => call('DELETE', u), patch: (u, b) => call('PATCH', u, b), raw: call };
}
async function login(user, pass, newPass) {
  const c = client(); const r = await c.post('/api/login', { username: user, password: pass }); assert.equal(r.status, 200, 'login ' + user);
  if (r.body.user.must_change_password) { const p = await c.post('/api/password', { current: pass, next: newPass }); assert.equal(p.status, 200); }
  return c;
}
const S = {};

test('log masuk & sekatan asas', async () => {
  const c = client();
  assert.equal((await c.get('/api/students')).status, 401);
  assert.equal((await c.post('/api/login', { username: 'admin', password: 'salah' })).status, 401);
  assert.equal((await c.raw('POST', '/api/login', { username: 'admin', password: 'AdminPass123' }, { 'X-SPHA': '' })).status, 403, 'CSRF header diperlukan');
  const r = await c.post('/api/login', { username: 'admin', password: 'AdminPass123' }); assert.equal(r.status, 200);
  assert.equal((await c.get('/api/students')).status, 403, 'mesti tukar kata laluan dahulu');
  assert.equal((await c.post('/api/password', { current: 'AdminPass123', next: 'short' })).status, 400);
  assert.equal((await c.post('/api/password', { current: 'AdminPass123', next: 'AdminNew12345' })).status, 200);
  assert.equal((await c.get('/api/students')).status, 200);
});

test('admin: cipta guru, ibu bapa, kelas, murid & pautan', async () => {
  S.admin = await login('admin', 'AdminNew12345');
  const mk = async (p, b) => { const r = await S.admin.post(p, b); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body; };
  S.t1 = await mk('/api/teachers', { username: 'guru1', full_name: 'Ustaz Ali' }); S.t2 = await mk('/api/teachers', { username: 'guru2', full_name: 'Ustazah Aminah' });
  S.p1 = await mk('/api/parents', { username: 'ibu1', full_name: 'Puan Siti' }); S.p2 = await mk('/api/parents', { username: 'ibu2', full_name: 'Encik Ahmad' });
  assert.ok(S.t1.temp_password.length >= 10);
  assert.equal((await S.admin.post('/api/teachers', { username: 'guru1', full_name: 'Dup' })).status, 409);
  const cls = await mk('/api/classes', { name: '5 Al-Farabi', teacher_id: S.t1.id });
  S.a = (await mk('/api/students', { reg_no: 'A001', full_name: 'Murid A', gender: 'L', class_id: cls.id, target_surahs: 3 })).id;
  S.b = (await mk('/api/students', { reg_no: 'B001', full_name: 'Murid B', gender: 'P', target_surahs: 3 })).id;
  S.c = (await mk('/api/students', { reg_no: 'C001', full_name: 'Murid C' })).id;
  assert.equal((await S.admin.post('/api/students', { reg_no: 'A001', full_name: 'Dup' })).status, 409);
  assert.equal((await S.admin.put(`/api/teachers/${S.t1.id}/students`, { student_ids: [S.a, S.b] })).status, 200);
  assert.equal((await S.admin.put(`/api/teachers/${S.t2.id}/students`, { student_ids: [S.c] })).status, 200);
  assert.equal((await S.admin.put(`/api/students/${S.a}/parents`, { parents: [{ parent_id: S.p1.id, relation: 'Ibu' }] })).status, 200);
  assert.equal((await S.admin.put(`/api/parents/${S.p1.id}/students`, { student_ids: [S.a, S.b], relation: 'Ibu' })).status, 200, 'satu ibu bapa, ramai anak');
  assert.equal((await S.admin.put(`/api/parents/${S.p2.id}/students`, { student_ids: [S.c], relation: 'Bapa' })).status, 200);
  S.g1 = await login('guru1', S.t1.temp_password, 'GuruPass1234'); S.g2 = await login('guru2', S.t2.temp_password, 'GuruPass1234');
  S.i1 = await login('ibu1', S.p1.temp_password, 'IbuPass12345'); S.i2 = await login('ibu2', S.p2.temp_password, 'IbuPass12345');
});

test('guru hanya nampak murid yang ditugaskan', async () => {
  const l1 = (await S.g1.get('/api/students')).body.map(s => s.id).sort(), l2 = (await S.g2.get('/api/students')).body.map(s => s.id);
  assert.deepEqual(l1, [S.a, S.b].sort()); assert.deepEqual(l2, [S.c]);
  for (const u of ['', '/progress', '/due', '/priorities', '/records', '/photo']) assert.equal((await S.g2.get(`/api/students/${S.a}${u}`)).status, 404, 'guru2 -> murid A ' + u);
  assert.equal((await S.g1.get(`/api/students/${S.c}`)).status, 404);
  assert.equal((await S.g1.get('/api/sessions')).body.length, 0);
});

test('guru tidak boleh akses fungsi pentadbiran', async () => {
  for (const [m, u, b] of [['get', '/api/teachers'], ['get', '/api/parents'], ['get', '/api/audit'], ['get', '/api/settings'], ['get', '/api/admin/backup'], ['post', '/api/students', { reg_no: 'X', full_name: 'X' }],
    ['post', '/api/classes', { name: 'X' }], ['put', `/api/students/${S.a}`, { reg_no: 'A001', full_name: 'Hack' }], ['del', `/api/students/${S.a}`], ['post', `/api/users/${S.p1.id}/reset-password`], ['put', '/api/settings', {}]])
    assert.equal((await S.g1[m](u, b)).status, 403, `${m} ${u}`);
});

test('guru: sesi tasmi\' + penilaian + kesalahan (atomik) & status tidak berubah automatik', async () => {
  const body = { student_id: S.a, session_at: '2026-12-01T09:30', type: 'baharu', surah_no: 78, ayat_from: 1, ayat_to: 10, status: 'selesai', notes: 'Baik',
    assessment: { lancar: 4, tepat: 4, tajwid: 3, makhraj: 3, tanpa: 5, notes: 'ok' }, errors: [{ ayat: '3', category: "Ikhfa'", severity: 'Sederhana', description: 'x' }, { ayat: '5-6', category: 'Mad asli', severity: 'Ringan', description: 'y' }] };
  const r = await S.g1.post('/api/sessions', body); assert.equal(r.status, 201, JSON.stringify(r.body));
  const d = (await S.g1.get(`/api/sessions/${r.body.id}`)).body; assert.equal(d.errors.length, 2); assert.equal(d.assessment.overall_pct, 76); assert.equal(d.assessment.grade, 'Baik');
  assert.equal((await S.g1.get(`/api/students/${S.a}/progress`)).body.rows[0].status, 'belum', 'status tidak berubah tanpa pengesahan guru');
  assert.equal((await S.g1.post('/api/sessions', { ...body, ayat_to: 99 })).status, 400, 'ayat melebihi had');
  assert.equal((await S.g1.post('/api/sessions', { ...body, assessment: { ...body.assessment, tajwid: 9 } })).status, 400);
  assert.equal((await S.g1.get('/api/errors')).body.length, 2, 'kegagalan tidak meninggalkan rekod separuh');
  assert.equal((await S.g2.post('/api/sessions', body)).status, 404, 'guru2 tidak boleh rekod untuk murid A');
  assert.equal((await S.g1.put(`/api/students/${S.a}/progress/78`, { status: 'sedang', teacher_note: 'mula' })).status, 200);
  const p = (await S.g1.get(`/api/students/${S.a}/progress`)).body.rows[0]; assert.equal(p.status, 'sedang'); assert.ok(p.start_date); assert.equal(p.last_tasmi_date, '2026-12-01');
  assert.equal((await S.g1.post(`/api/students/${S.a}/records`, { surah_no: 78, ayat_from: 1, ayat_to: 5, status: 'hafal' })).status, 201);
  assert.equal((await S.g1.get(`/api/students/${S.a}/progress`)).body.rows[0].ayat_hafal, 5);
  S.sess = r.body.id;
});

test('ibu bapa: baca anak sendiri sahaja, tiada tulis', async () => {
  assert.deepEqual((await S.i1.get('/api/students')).body.map(s => s.id).sort(), [S.a, S.b].sort());
  assert.deepEqual((await S.i2.get('/api/students')).body.map(s => s.id), [S.c]);
  assert.equal((await S.i2.get(`/api/students/${S.a}`)).status, 404);
  assert.equal((await S.i2.get(`/api/sessions?student_id=${S.a}`)).body.length, 0);
  assert.equal((await S.i1.get(`/api/sessions?student_id=${S.a}`)).body.length, 1);
  assert.equal((await S.i1.get('/api/errors')).body.length, 2);
  assert.equal((await S.i2.get('/api/errors')).body.length, 0);
  assert.equal((await S.i1.get(`/api/students/${S.a}`)).body.parents.length, 0, 'ibu bapa tidak nampak ibu bapa lain');
  for (const [m, u, b] of [['post', '/api/sessions', { student_id: S.a }], ['put', `/api/sessions/${S.sess}`, {}], ['del', `/api/sessions/${S.sess}`], ['put', `/api/students/${S.a}/progress/78`, { status: 'lancar' }],
    ['post', '/api/errors', { student_id: S.a }], ['post', '/api/murajaah', { student_id: S.a }], ['post', `/api/students/${S.a}/records`, {}], ['get', '/api/teachers'], ['get', '/api/audit'], ['put', `/api/students/${S.a}`, { reg_no: 'A001', full_name: 'X' }]])
    assert.ok([403, 404].includes((await S.i1[m](u, b)).status), `${m} ${u} mesti ditolak`);
  const err = (await S.i1.get('/api/errors')).body[0]; assert.equal((await S.i1.patch(`/api/errors/${err.id}/fixed`, { fixed: 1 })).status, 403);
  assert.equal((await S.i1.get('/api/dashboard')).body.children.length, 2);
  const notes = (await S.i1.get('/api/notifications')).body; assert.equal(notes.length, 1); assert.equal((await S.i2.get('/api/notifications')).body.length, 0);
});

test('guru2 tidak boleh ubah/padam rekod guru1 (IDOR)', async () => {
  const err = (await S.g1.get('/api/errors')).body[0];
  assert.equal((await S.g2.patch(`/api/errors/${err.id}/fixed`, { fixed: 1 })).status, 404);
  assert.equal((await S.g2.del(`/api/errors/${err.id}`)).status, 404);
  assert.equal((await S.g2.del(`/api/sessions/${S.sess}`)).status, 404);
  assert.equal((await S.g2.get(`/api/sessions/${S.sess}`)).status, 404);
  assert.equal((await S.g1.patch(`/api/errors/${err.id}/fixed`, { fixed: 1 })).status, 200);
});

test('murajaah, keutamaan & peringatan', async () => {
  await S.g1.put(`/api/students/${S.b}/progress/114`, { status: 'hafal' });
  const m = await S.g1.post('/api/murajaah', { student_id: S.b, surah_no: 114, review_date: '2026-11-01', repetitions: 3, fluency: 2, next_date: '2026-11-05', priority: 'tinggi', weakness: 'ayat 4' }); assert.equal(m.status, 201);
  assert.equal((await S.g1.post('/api/murajaah', { student_id: S.b, surah_no: 114, review_date: '2026-11-10', fluency: 2, next_date: '2026-11-01' })).status, 400);
  const due = (await S.g1.get(`/api/students/${S.b}/due`)).body; assert.equal(due[0].surah_no, 114);
  const pr = (await S.g1.get(`/api/students/${S.b}/priorities`)).body; assert.ok(pr[0].score > 0 && pr[0].reasons.some(r => /Keutamaan tinggi/.test(r)));
  assert.equal((await S.g1.get(`/api/students/${S.b}/progress`)).body.rows.find(r => r.surah_no === 114).status, 'hafal', 'tiada tukar status automatik');
  assert.equal((await S.g2.get(`/api/murajaah?student_id=${S.b}`)).body.length, 0);
});

test('laporan bulanan: skop, ulasan guru, notifikasi & PDF', async () => {
  const m = '2026-12';
  const r = (await S.i1.get(`/api/students/${S.a}/report?month=${m}`)); assert.equal(r.status, 200);
  assert.equal(r.body.sessions_total, 1); assert.equal(r.body.new_ayat, 10); assert.equal(r.body.errors.recorded, 2);
  assert.equal((await S.i2.get(`/api/students/${S.a}/report?month=${m}`)).status, 404, 'ibu bapa lain');
  assert.equal((await S.g2.get(`/api/students/${S.a}/report?month=${m}`)).status, 404, 'guru lain');
  assert.equal((await S.g1.get(`/api/students/${S.a}/report?month=2026-13`)).status, 400);
  assert.equal((await S.i1.put(`/api/students/${S.a}/report`, { month: m, teacher_comment: 'x' })).status, 403, 'ibu bapa tidak boleh tulis ulasan');
  const before = (await S.i1.get('/api/notifications')).body.length;
  assert.equal((await S.g1.put(`/api/students/${S.a}/report`, { month: m, teacher_comment: 'Bagus', next_target: 'Al-Infitar' })).status, 200);
  assert.equal((await S.i1.get('/api/notifications')).body.length, before + 1);
  assert.equal((await S.i1.get(`/api/students/${S.a}/report?month=${m}`)).body.teacher_comment, 'Bagus');
  assert.equal((await client().get(`/api/students/${S.a}/report?month=${m}`)).status, 401, 'tanpa log masuk ditolak');
});
test('muat turun PDF laporan', async () => {
  const login1 = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SPHA': '1' }, body: JSON.stringify({ username: 'ibu1', password: 'IbuPass12345' }) });
  const ck = login1.headers.get('set-cookie').split(';')[0];
  const ok = await fetch(base + `/api/students/${S.a}/report.pdf?month=2026-12`, { headers: { cookie: ck } });
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'application/pdf');
  const buf = Buffer.from(await ok.arrayBuffer()); assert.equal(buf.slice(0, 5).toString(), '%PDF-'); assert.ok(buf.length > 2000);
  const login2 = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SPHA': '1' }, body: JSON.stringify({ username: 'ibu2', password: 'IbuPass12345' }) });
  const bad = await fetch(base + `/api/students/${S.a}/report.pdf?month=2026-12`, { headers: { cookie: login2.headers.get('set-cookie').split(';')[0] } });
  assert.equal(bad.status, 404, 'ibu bapa lain tidak boleh muat turun PDF');
});
test('rekod harian, heatmap & laporan admin (Excel/PDF)', async () => {
  const d = await S.g1.post('/api/daily', { student_id: S.a, activity_date: '2026-12-02', surah_no: 78, ayat_from: 11, ayat_to: 15, minutes: 20, murajaah_surahs: [79], notes: 'ok' }); assert.equal(d.status, 201, JSON.stringify(d.body));
  assert.equal((await S.g1.post('/api/daily', { student_id: S.a, activity_date: '2026-12-02' })).status, 400, 'rekod kosong');
  assert.equal((await S.g1.post('/api/daily', { student_id: S.a, activity_date: '2026-12-02', surah_no: 78, ayat_from: 1, ayat_to: 99 })).status, 400);
  assert.equal((await S.g2.post('/api/daily', { student_id: S.a, activity_date: '2026-12-02', notes: 'x' })).status, 404);
  assert.equal((await S.i1.post('/api/daily', { student_id: S.a, activity_date: '2026-12-02', notes: 'x' })).status, 403);
  assert.equal((await S.i1.get(`/api/daily?student_id=${S.a}`)).body.length, 1); assert.equal((await S.i2.get(`/api/daily?student_id=${S.a}`)).body.length, 0);
  const act = await S.i1.get(`/api/students/${S.a}/activity?year=2026`); assert.equal(act.status, 200); assert.equal(act.body.days['2026-12-02'].c, 'kedua'); assert.equal(act.body.days['2026-12-01'].c, 'baharu'); assert.ok(act.body.stats.active_days >= 2);
  assert.equal((await S.i2.get(`/api/students/${S.a}/activity`)).status, 404);
  for (const t of ['hafazan', 'tasmi', 'tajwid', 'murajaah', 'penilaian', 'bulanan', 'guru', 'kelas']) { const r = await S.admin.get(`/api/reports/${t}?month=2026-12`); assert.equal(r.status, 200, t); assert.ok(Array.isArray(r.body.rows)); }
  assert.equal((await S.admin.get('/api/reports/tasmi?month=2026-12')).body.rows.length, 1);
  assert.equal((await S.admin.get('/api/reports/xyz')).status, 400);
  for (const t of ['hafazan', 'tasmi', 'kelas']) { assert.equal((await S.g1.get(`/api/reports/${t}`)).status, 403); assert.equal((await S.i1.get(`/api/reports/${t}`)).status, 403); }
  const ck = (await (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SPHA': '1' }, body: JSON.stringify({ username: 'admin', password: 'AdminNew12345' }) })).headers.get('set-cookie')).split(';')[0];
  const x = Buffer.from(await (await fetch(base + '/api/reports/hafazan?format=xlsx', { headers: { cookie: ck } })).arrayBuffer()); assert.equal(x.slice(0, 2).toString(), 'PK');
  const p = Buffer.from(await (await fetch(base + '/api/reports/tasmi?format=pdf&month=2026-12', { headers: { cookie: ck } })).arrayBuffer()); assert.equal(p.slice(0, 5).toString(), '%PDF-');
});
test('sandaran pelayan & healthz', async () => {
  assert.equal((await fetch(base + '/healthz')).status, 200);
  assert.equal((await S.g1.post('/api/admin/backups', {})).status, 403); assert.equal((await S.i1.get('/api/admin/backups')).status, 403);
  const r = await S.admin.post('/api/admin/backups', {}); assert.equal(r.status, 201, JSON.stringify(r.body));
  const l = await S.admin.get('/api/admin/backups'); assert.ok(l.body.length >= 1 && l.body[0].bytes > 0);
});
test('nota & bahan: skop, fail, jenis dibenarkan', async () => {
  const pdf = Buffer.from('%PDF-1.4 test').toString('base64');
  const a = await S.g1.post('/api/notes', { title: 'Nota Ahmad', body: 'Ulang surah 78', student_id: S.a, file: { name: 'nota.pdf', data: pdf } }); assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal((await S.admin.post('/api/notes', { title: 'Umum', body: 'Jadual' })).status, 201);
  assert.equal((await S.g1.post('/api/notes', { title: 'Umum', body: 'x' })).status, 403, 'guru tak boleh nota umum');
  assert.equal((await S.g2.post('/api/notes', { title: 'x', body: 'y', student_id: S.a })).status, 404);
  assert.equal((await S.i1.post('/api/notes', { title: 'x', body: 'y', student_id: S.a })).status, 403);
  assert.equal((await S.g1.post('/api/notes', { title: 'x', file: { name: 'a.exe', data: pdf } })).status, 400);
  assert.equal((await S.g1.post('/api/notes', { title: 'x', student_id: S.a })).status, 400, 'kosong');
  assert.equal((await S.g1.post('/api/notes', { title: 'x', student_id: S.a, file: { name: 'a.pdf', data: Buffer.alloc(5.5 * 1024 * 1024).toString('base64') } })).status, 413);
  assert.equal((await S.i1.get('/api/notes')).body.length, 2); assert.equal((await S.i2.get('/api/notes')).body.length, 1, 'ibu lain hanya nota umum');
  assert.equal((await S.g2.get('/api/notes')).body.length, 1);
  const ck = (await (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SPHA': '1' }, body: JSON.stringify({ username: 'admin', password: 'AdminNew12345' }) })).headers.get('set-cookie')).split(';')[0];
  const f = await fetch(base + `/api/notes/${a.body.id}/file`, { headers: { cookie: ck } }); assert.equal(f.status, 200); assert.match(f.headers.get('content-disposition'), /attachment/); assert.equal(f.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await S.i2.get(`/api/notes/${a.body.id}/file`)).status, 404); assert.equal((await S.i1.del(`/api/notes/${a.body.id}`)).status, 403);
  assert.equal((await S.g1.del(`/api/notes/${a.body.id}`)).status, 200);
});
test('dashboard mengikut peranan', async () => {
  const a = (await S.admin.get('/api/dashboard?period=w')).body; assert.equal(a.counts.students, 3); assert.equal(a.counts.teachers, 2); assert.equal(a.counts.parents, 2); assert.equal(a.series.labels.length, 12);
  const t = (await S.g1.get('/api/dashboard')).body; assert.equal(t.counts.students, 2);
  assert.equal((await S.g1.get('/api/dashboard')).body.children, undefined);
});

test('tetapan penilaian boleh dikonfigurasi admin & pengiraan konsisten', async () => {
  assert.equal((await S.admin.put('/api/settings', { weights: { lancar: 2, tepat: 1, tajwid: 1, makhraj: 1, tanpa: 1 }, thresholds: { cemerlang: 80, baik: 60, sederhana: 40 }, murajaahDays: 10 })).status, 200);
  const d = (await S.g1.get(`/api/sessions/${S.sess}`)).body; assert.equal(d.assessment.overall_pct, 76.7);
  assert.equal((await S.admin.put('/api/settings', { weights: { lancar: 0, tepat: 0, tajwid: 0, makhraj: 0, tanpa: 0 }, thresholds: { cemerlang: 80, baik: 60, sederhana: 40 }, murajaahDays: 10 })).status, 400);
  assert.equal((await S.admin.put('/api/settings', { weights: { lancar: 1, tepat: 1, tajwid: 1, makhraj: 1, tanpa: 1 }, thresholds: { cemerlang: 50, baik: 60, sederhana: 40 }, murajaahDays: 10 })).status, 400);
});

test('audit log merekod siapa, apa, nilai sebelum/selepas', async () => {
  const a = (await S.admin.get('/api/audit')).body; assert.ok(a.length > 10);
  const upd = a.find(x => x.entity === 'status_hafazan'); assert.ok(upd && upd.user_name === 'Ustaz Ali' && upd.before_json && upd.after_json);
  assert.ok(a.some(x => x.action === 'login_gagal'));
  assert.ok(!JSON.stringify(a).includes('password_hash'));
});

test('nyahaktif akaun menamatkan sesi; padam murid cascade', async () => {
  assert.equal((await S.admin.patch(`/api/users/${S.t2.id}/active`, { active: false })).status, 200);
  assert.equal((await S.g2.get('/api/students')).status, 401);
  assert.equal((await S.admin.patch(`/api/users/1/active`, { active: false })).status, 400, 'tidak boleh nyahaktif diri sendiri');
  assert.equal((await S.admin.del(`/api/students/${S.a}`)).status, 200);
  assert.equal((await S.admin.get('/api/errors')).body.length, 0);
  const bk = await fetch(base + '/api/admin/backup', { headers: { cookie: 'x' } }); assert.equal(bk.status, 401);
});
