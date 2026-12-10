'use strict';
const db = require('./db');

class HttpError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const bad = (m, s = 400) => { throw new HttpError(m, s); };

const STATUSES = ['belum', 'sedang', 'hafal', 'lancar', 'baiki', 'ulang'];
const STATUS_LABEL = { belum: 'Belum mula', sedang: 'Sedang menghafal', hafal: 'Sudah hafal', lancar: 'Sudah lancar', baiki: 'Perlu diperbaiki', ulang: 'Perlu murajaah' };
const MEM = ['hafal', 'lancar', 'baiki', 'ulang'];
const CATEGORIES = ['Makhraj huruf', 'Sifat huruf', 'Mad asli', "Mad far'i", 'Ghunnah', "Ikhfa'", 'Idgham', 'Iqlab', 'Izhar', 'Qalqalah', "Waqaf dan ibtida'", 'Kesalahan baris', 'Tertinggal ayat', 'Tertukar ayat', 'Kesalahan lain'];
const SEVERITIES = ['Ringan', 'Sederhana', 'Serius'];
const RATING_KEYS = ['lancar', 'tepat', 'tajwid', 'makhraj', 'tanpa'];

/* ---------- tarikh ---------- */
const p2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const today = () => ymd(new Date());
const parseD = s => { const [a, b, c] = s.slice(0, 10).split('-').map(Number); return new Date(a, b - 1, c); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
const dayDiff = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);

/* ---------- validasi ---------- */
const str = (v, { max = 300, req = false, name = 'Medan' } = {}) => {
  if (v == null || String(v).trim() === '') { if (req) bad(`${name} diperlukan`); return null; }
  v = String(v).trim(); if (v.length > max) bad(`${name} terlalu panjang (maks ${max} aksara)`); return v;
};
const intv = (v, { min = -1e9, max = 1e9, req = false, name = 'Nombor' } = {}) => {
  if (v == null || v === '') { if (req) bad(`${name} diperlukan`); return null; }
  const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) bad(`${name} mesti nombor bulat antara ${min} dan ${max}`); return n;
};
const dateS = (v, { req = false, name = 'Tarikh' } = {}) => {
  if (v == null || v === '') { if (req) bad(`${name} diperlukan`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(parseD(v))) bad(`${name} tidak sah`); return v;
};
const dtS = (v, name = 'Tarikh dan masa') => {
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v || '')) bad(`${name} tidak sah`); return String(v).slice(0, 16).replace(' ', 'T');
};
const oneOf = (v, list, name = 'Pilihan') => { if (!list.includes(v)) bad(`${name} tidak sah`); return v; };
const surahOf = no => { const s = db.prepare('SELECT * FROM surah WHERE no=?').get(Number(no)); if (!s) bad('Surah tidak sah'); return s; };
function ayatRange(surah, from, to) {
  from = intv(from, { min: 1, req: true, name: 'Ayat mula' }); to = intv(to, { min: 1, req: true, name: 'Ayat akhir' });
  if (to < from || to > surah.ayat_count) bad(`Julat ayat tidak sah. ${surah.name} mempunyai ${surah.ayat_count} ayat.`);
  return [from, to];
}
function ayatText(surah, txt) {
  const m = String(txt || '').trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/); if (!m) bad('Nombor ayat tidak sah (cth: 5 atau 5-7)');
  const a = +m[1], b = m[2] ? +m[2] : a; if (a < 1 || b < a || b > surah.ayat_count) bad(`Nombor ayat tidak sah. ${surah.name} mempunyai ${surah.ayat_count} ayat.`);
  return m[2] ? `${a}-${b}` : String(a);
}

/* ---------- tetapan penilaian ---------- */
function getSettings() {
  const g = k => JSON.parse(db.prepare('SELECT value FROM settings WHERE key=?').get(k).value);
  return { weights: g('assessment_weights'), thresholds: g('grade_thresholds'), murajaahDays: Number(g('murajaah_threshold_days')) };
}
function overallPct(a, w) {
  let s = 0, t = 0; for (const k of RATING_KEYS) { s += w[k] * (a[k] / 5); t += w[k]; }
  return Math.round(s / t * 1000) / 10;
}
function gradeOf(p, th) { return p >= th.cemerlang ? 'Cemerlang' : p >= th.baik ? 'Baik' : p >= th.sederhana ? 'Sederhana' : 'Perlu bimbingan'; }
function decorateAssessment(a, set) { if (!a) return null; const p = overallPct(a, set.weights); return { ...a, overall_pct: p, grade: gradeOf(p, set.thresholds) }; }

/* ---------- ringkasan hafazan ---------- */
function ayatMap(studentId, surah) {
  const arr = Array(surah.ayat_count + 1).fill('belum');
  db.prepare('SELECT ayat_from,ayat_to,status FROM memorization_records WHERE student_id=? AND surah_no=? ORDER BY id').all(studentId, surah.no)
    .forEach(r => { for (let i = r.ayat_from; i <= Math.min(r.ayat_to, surah.ayat_count); i++) arr[i] = r.status; });
  return arr.slice(1);
}
function progressRows(studentId) {
  const rows = db.prepare(`SELECT s.no AS surah_no, s.idx, s.name, s.name_ar, s.ayat_count, p.status, p.start_date, p.finish_date, p.last_tasmi_date, p.fluency, p.teacher_note, p.updated_at,
      (SELECT COUNT(*) FROM tajwid_errors e WHERE e.student_id=? AND e.surah_no=s.no) AS error_count,
      (SELECT COUNT(*) FROM tajwid_errors e WHERE e.student_id=? AND e.surah_no=s.no AND e.fixed=0) AS open_errors
    FROM surah s LEFT JOIN memorization_progress p ON p.surah_no=s.no AND p.student_id=? ORDER BY s.idx`).all(studentId, studentId, studentId);
  const recs = db.prepare('SELECT surah_no,ayat_from,ayat_to,status FROM memorization_records WHERE student_id=? ORDER BY id').all(studentId);
  const cover = {};
  recs.forEach(r => { const m = cover[r.surah_no] || (cover[r.surah_no] = {}); for (let i = r.ayat_from; i <= r.ayat_to; i++) m[i] = r.status; });
  return rows.map(r => {
    const st = r.status || 'belum', cv = cover[r.surah_no] || {};
    const hafal = Object.entries(cv).filter(([a, s]) => s === 'hafal' && +a <= r.ayat_count).length;
    return { ...r, status: st, ayat_hafal: MEM.includes(st) ? r.ayat_count : hafal };
  });
}
function summaryOf(studentId) {
  const rows = progressRows(studentId), c = {}; STATUSES.forEach(s => c[s] = 0);
  let got = 0, total = 0;
  rows.forEach(r => { c[r.status]++; total += r.ayat_count; got += r.status === 'sedang' ? r.ayat_hafal : (MEM.includes(r.status) ? r.ayat_count : 0); });
  const last = db.prepare('SELECT session_at FROM tasmi_sessions WHERE student_id=? ORDER BY session_at DESC LIMIT 1').get(studentId);
  return {
    counts: c, dihafal: MEM.reduce((a, k) => a + c[k], 0), sedang: c.sedang, lancar: c.lancar, baiki: c.baiki, ulang: c.ulang, belum: c.belum,
    pct: Math.round(got / total * 1000) / 10,
    open_errors: db.prepare('SELECT COUNT(*) n FROM tajwid_errors WHERE student_id=? AND fixed=0').get(studentId).n,
    last_session: last ? last.session_at : null,
  };
}
function reviewData(studentId) {
  const last = {};
  db.prepare('SELECT surah_no, MAX(review_date) d FROM murajaah_records WHERE student_id=? GROUP BY surah_no').all(studentId).forEach(r => last[r.surah_no] = r.d);
  db.prepare("SELECT surah_no, MAX(substr(session_at,1,10)) d FROM tasmi_sessions WHERE student_id=? AND type='murajaah' GROUP BY surah_no").all(studentId)
    .forEach(r => { if (!last[r.surah_no] || r.d > last[r.surah_no]) last[r.surah_no] = r.d; });
  const rec = {};
  db.prepare('SELECT * FROM murajaah_records WHERE student_id=? ORDER BY review_date, id').all(studentId).forEach(r => rec[r.surah_no] = r);
  return { last, rec };
}
function dueFor(studentId) {
  const set = getSettings(), { last, rec } = reviewData(studentId), t = today(), out = [];
  db.prepare('SELECT p.*, s.name FROM memorization_progress p JOIN surah s ON s.no=p.surah_no WHERE p.student_id=?').all(studentId).forEach(p => {
    if (!MEM.includes(p.status)) return;
    const l = last[p.surah_no] || null, base = l || (p.finish_date || p.start_date || (p.updated_at || '').slice(0, 10) || t), r = rec[p.surah_no];
    const next = r && r.next_date && (!l || l <= r.review_date) ? r.next_date : addDays(base, 7);
    const since = dayDiff(base, t), over = dayDiff(next, t); let reason = '';
    if (p.status === 'ulang') reason = 'Ditanda perlu murajaah';
    else if (over >= 0) reason = over === 0 ? 'Tarikh murajaah ialah hari ini' : `Lewat ${over} hari daripada jadual`;
    else if (since >= set.murajaahDays) reason = `Sudah ${since} hari tidak diulang kaji`;
    if (reason) out.push({ surah_no: p.surah_no, name: p.name, status: p.status, last: l, next, since, over, reason });
  });
  return out.sort((a, b) => (b.status === 'ulang') - (a.status === 'ulang') || b.over - a.over);
}
function prioritiesFor(studentId) {
  const set = getSettings(), { last, rec } = reviewData(studentId), t = today(), out = [];
  const errs = db.prepare('SELECT surah_no, severity FROM tajwid_errors WHERE student_id=? AND fixed=0').all(studentId);
  const lastScore = {};
  db.prepare(`SELECT ts.surah_no, a.* FROM assessments a JOIN tasmi_sessions ts ON ts.id=a.session_id WHERE a.student_id=? ORDER BY ts.session_at, a.id`).all(studentId)
    .forEach(a => lastScore[a.surah_no] = overallPct(a, set.weights));
  db.prepare('SELECT p.*, s.name FROM memorization_progress p JOIN surah s ON s.no=p.surah_no WHERE p.student_id=? AND p.status<>?').all(studentId, 'belum').forEach(p => {
    let pts = 0; const why = [];
    const l = last[p.surah_no];
    if (MEM.includes(p.status)) {
      if (!l) { pts += 3; why.push('Belum pernah diulang kaji'); }
      else { const since = dayDiff(l, t); if (since >= set.murajaahDays) { pts += Math.min(5, since / 7); why.push(`Sudah ${since} hari tidak diulang kaji`); } }
      if (p.status !== 'lancar') { pts += p.status === 'baiki' ? 3 : p.status === 'ulang' ? 2 : 1; why.push('Belum lancar (' + STATUS_LABEL[p.status] + ')'); }
    }
    const es = errs.filter(e => e.surah_no === p.surah_no);
    if (es.length) { pts += es.reduce((a, e) => a + ({ Ringan: 1, Sederhana: 2, Serius: 3 }[e.severity]), 0); why.push(`${es.length} kesalahan belum diperbaiki`); }
    const sc = lastScore[p.surah_no]; if (sc != null && sc < set.thresholds.baik) { pts += sc < set.thresholds.sederhana ? 3 : 2; why.push(`Markah terkini rendah (${sc}%)`); }
    const r = rec[p.surah_no]; if (r && r.priority === 'tinggi') { pts += 4; why.push('Keutamaan tinggi ditetapkan guru'); }
    if (pts > 0) out.push({ surah_no: p.surah_no, name: p.name, status: p.status, score: Math.round(pts * 10) / 10, reasons: why });
  });
  return out.sort((a, b) => b.score - a.score);
}

module.exports = { HttpError, bad, STATUSES, STATUS_LABEL, MEM, CATEGORIES, SEVERITIES, RATING_KEYS, today, ymd, parseD, addDays, dayDiff,
  str, intv, dateS, dtS, oneOf, surahOf, ayatRange, ayatText, getSettings, overallPct, gradeOf, decorateAssessment, ayatMap, progressRows, summaryOf, dueFor, prioritiesFor };
