'use strict';
/* ============================================================
   SPHA – antara muka pelanggan. Semua kawalan akses sebenar dikuatkuasakan di pelayan;
   penyembunyian menu/butang di sini hanyalah untuk kemudahan pengguna.
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = n => String(n).padStart(2, '0');
const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const fmtD = s => { if (!s) return '–'; const [a, b, c] = s.slice(0, 10).split('-').map(Number); return c + ' ' + BULAN[b - 1] + ' ' + a; };
const fmtDT = s => s ? fmtD(s) + ', ' + s.slice(11, 16) : '–';
const fmtTS = s => { if (!s) return '–'; const d = new Date(s.replace(' ', 'T') + (s.includes('T') ? '' : 'Z')); return fmtD(`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`) + ', ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const todayS = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const nowLocal = () => { const d = new Date(); return `${todayS()}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const f1 = n => n == null ? '–' : (Math.round(n * 10) / 10).toFixed(1);
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const ROLE = { admin: 'Pentadbir', teacher: 'Guru', parent: 'Ibu bapa' };
const STC = { belum: '#8a948f', sedang: '#2f7fc1', hafal: '#3aa86f', lancar: '#0b5d43', baiki: '#d9622b', ulang: '#7c5cbf' };
const RATE = [['lancar', 'Kelancaran hafazan'], ['tepat', 'Ketepatan ayat'], ['tajwid', 'Penguasaan tajwid'], ['makhraj', 'Makhraj huruf'], ['tanpa', 'Hafazan tanpa mushaf']];
const SESS_STATUS = { selesai: 'Selesai', perlu_ulang: 'Perlu diulang', tidak_selesai: 'Tidak selesai' };
const TAHAPC = { Ringan: 'r', Sederhana: 's', Serius: 'x' };
const ICONS = { home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M17 5a3.5 3.5 0 0 1 0 7M22 20c0-3-2-5-5-5.5"/>',
  book: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>', alert: '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>', repeat: '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', cls: '<path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6"/>', log: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>' };
const ico = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

let ME = null, META = null, CUR = null;
const ui = { period: 'm', tab: 'surah', f: { murid: { q: '', class_id: '', teacher_id: '', status: '', active: '' }, tasmi: { student_id: '', type: '', from: '', to: '' }, tajwid: { student_id: '', fixed: '', category: '', severity: '' }, audit: { entity: '' } }, auditLast: null };

/* ---------- API ---------- */
async function api(method, url, body) {
  const r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json', 'X-SPHA': '1' }, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let j = null; try { j = await r.json(); } catch { /* bukan JSON */ }
  if (!r.ok) {
    if (r.status === 401 && ME) { ME = null; showLogin('Sesi tamat. Sila log masuk semula.'); }
    if (r.status === 403 && j && j.code === 'MUST_CHANGE') { showChangePassword(true); }
    const e = new Error((j && j.error) || 'Ralat pelayan'); e.status = r.status; throw e;
  }
  return j;
}
const qs = o => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); }); const s = p.toString(); return s ? '?' + s : ''; };
const GET = (u, q) => api('GET', u + (q ? qs(q) : '')), POST = (u, b) => api('POST', u, b || {}), PUT = (u, b) => api('PUT', u, b || {}), DEL = u => api('DELETE', u), PATCH = (u, b) => api('PATCH', u, b || {});
function toast(m, e) { const t = document.createElement('div'); t.className = 'toast' + (e ? ' e' : ''); t.textContent = m; $('#toasts').appendChild(t); setTimeout(() => t.remove(), e ? 5000 : 2600); }
const canWrite = () => ME && (ME.role === 'admin' || ME.role === 'teacher');
const isAdmin = () => ME && ME.role === 'admin';

/* ---------- komponen kecil ---------- */
const pill = k => { const s = META.statuses.find(x => x.k === k); return `<span class="pill" style="background:${STC[k]}">${esc(s ? s.l : k)}</span>`; };
const pbar = (p, c) => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, p))}%${c ? `;background:${c}` : ''}"></i></div>`;
const initials = n => String(n).split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avatar = (s, lg) => s.has_photo ? `<img class="av ${lg ? 'lg' : ''}" src="/api/students/${s.id}/photo" alt="">` : `<div class="av ${lg ? 'lg' : ''}">${esc(initials(s.full_name))}</div>`;
const surahName = no => (META.surah.find(s => s.no === +no) || {}).name || '?';
const surahLabel = s => `${s.idx}. ${s.name} (${s.ayat_count} ayat)`;
const empty = t => `<div class="empty">${t}</div>`;
const gradeTag = a => a ? `<span class="tag ${a.overall_pct >= META.thresholds.baik ? 'r' : a.overall_pct >= META.thresholds.sederhana ? 's' : 'x'}">${f1(a.overall_pct)}% · ${esc(a.grade)}</span>` : '–';
const niceMax = m => { if (m <= 4) return 4; const p = Math.pow(10, Math.floor(Math.log10(m))), n = m / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
function barChart({ labels, series, h = 200 }) {
  const W = 640, l = 34, r = 6, t = 10, b = 26, n = labels.length, max = niceMax(Math.max(0, ...series.flatMap(s => s.values))), tk = max % 4 === 0 ? 4 : 5, gw = (W - l - r) / n, k = series.length, bw = Math.min(28, gw * .72 / k), ih = h - t - b; let g = '';
  for (let i = 0; i <= tk; i++) { const v = max / tk * i, y = t + ih - ih * v / max; g += `<line x1="${l}" x2="${W - r}" y1="${y}" y2="${y}" stroke="#e9dfc8"/><text x="${l - 6}" y="${y + 3.5}" text-anchor="end">${+v.toFixed(1)}</text>`; }
  labels.forEach((lb, i) => { const cx = l + gw * i + gw / 2; series.forEach((s, j) => { const v = s.values[i], bh = ih * v / max, x = cx - bw * k / 2 + bw * j; g += `<rect x="${x}" y="${t + ih - bh}" width="${bw}" height="${Math.max(bh, v > 0 ? 1.5 : 0)}" rx="3" fill="${s.color}"><title>${esc(lb)} · ${esc(s.name)}: ${v}</title></rect>`; }); if (n <= 14 || i % 2 === 0) g += `<text x="${cx}" y="${h - 8}" text-anchor="middle">${esc(lb)}</text>`; });
  return `<div class="ch"><svg viewBox="0 0 ${W} ${h}" role="img">${g}</svg></div>`;
}
function lineChart({ labels, values, name = 'Markah', min = 0, max = 100, step = 25, h = 190 }) {
  const W = 640, l = 38, r = 14, t = 10, b = 26, n = labels.length, ih = h - t - b, x = i => l + (n === 1 ? (W - l - r) / 2 : (W - l - r) * i / (n - 1)); let g = '';
  for (let v = min; v <= max; v += step) { const y = t + ih - ih * (v - min) / (max - min); g += `<line x1="${l}" x2="${W - r}" y1="${y}" y2="${y}" stroke="#e9dfc8"/><text x="${l - 6}" y="${y + 3.5}" text-anchor="end">${v}</text>`; }
  const st = Math.ceil(n / 8); labels.forEach((lb, i) => { if (i % st === 0 || i === n - 1) g += `<text x="${x(i)}" y="${h - 8}" text-anchor="middle">${esc(lb)}</text>`; });
  const pts = values.map((v, i) => [x(i), t + ih - ih * (v - min) / (max - min), v]);
  g += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="#0f6b4f" stroke-width="2.5" stroke-linejoin="round"/>` + pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#fff" stroke="#0f6b4f" stroke-width="2"><title>${esc(labels[i])} · ${name}: ${f1(p[2])}</title></circle>`).join('');
  return `<div class="ch"><svg viewBox="0 0 ${W} ${h}" role="img">${g}</svg></div>`;
}
const hbars = (items, { color = '#0f6b4f', max } = {}) => { if (!items.length) return empty('Tiada data.'); const m = max || Math.max(...items.map(i => i.v)) || 1; return items.map(i => `<div class="hb"><span class="t" title="${esc(i.l)}">${esc(i.l)}</span><div class="bar"><i style="width:${Math.max(2, i.v / m * 100)}%;background:${i.c || color}"></i></div><b>${i.txt ?? i.v}</b></div>`).join(''); };
const legend = items => `<div class="legend">${items.map(i => `<span><i class="dot" style="background:${i.c}"></i>${esc(i.l)}</span>`).join('')}</div>`;

/* ---------- borang & modal ---------- */
function closeModal() { $('#modal').innerHTML = ''; document.body.classList.remove('print-modal'); }
function fieldHTML(f, v) {
  const id = 'f_' + f.k, val = v[f.k] ?? ''; let inp = '';
  const opts = (f.opts || []).map(o => Array.isArray(o) ? o : [o, o]);
  switch (f.type) {
    case 'select': inp = `<select id="${id}" name="${f.k}">${f.blank != null ? `<option value="">${esc(f.blank)}</option>` : ''}${opts.map(([a, b]) => `<option value="${esc(a)}" ${String(val) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`; break;
    case 'textarea': inp = `<textarea id="${id}" name="${f.k}" placeholder="${esc(f.ph || '')}">${esc(val)}</textarea>`; break;
    case 'rating': inp = `<input type="hidden" name="${f.k}" value="${val}"><div class="rate" role="group">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-act="rate" data-v="${n}" class="${n <= val ? 'on' : ''}">${n}</button>`).join('')}</div>`; break;
    case 'checks': { const sel = new Set((val || []).map(String)); inp = `${opts.length > 10 ? `<input class="inp" type="search" data-act-filter placeholder="Tapis senarai…" style="margin-bottom:6px">` : ''}<div class="checks" id="${id}">${opts.map(([a, b]) => `<label data-t="${esc(String(b).toLowerCase())}"><input type="checkbox" name="${f.k}" value="${esc(a)}" ${sel.has(String(a)) ? 'checked' : ''}>${esc(b)}</label>`).join('')}</div>`; break; }
    case 'errors': inp = `<div id="errrows"></div><button type="button" class="btn sm" data-act="addErrRow">${ico('plus', 14)} Tambah kesalahan</button>`; break;
    default: inp = `<input id="${id}" name="${f.k}" type="${f.type || 'text'}" value="${esc(val)}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} ${f.type === 'number' ? 'inputmode="numeric"' : ''} placeholder="${esc(f.ph || '')}" ${f.type === 'password' ? 'autocomplete="new-password"' : ''}>`;
  }
  return `<div class="fld ${f.full ? 'full' : ''}"><label for="${id}">${esc(f.label)}${f.req ? ' *' : ''}</label>${inp}${f.help ? `<span class="help">${esc(f.help)}</span>` : ''}</div>`;
}
function errRowHTML(surahNo, date) {
  return `<div class="errrow"><input name="e_ayat" placeholder="Ayat" aria-label="Ayat"><select name="e_cat" aria-label="Kategori">${META.categories.map(c => `<option>${esc(c)}</option>`).join('')}</select><select name="e_sev" aria-label="Tahap">${META.severities.map(c => `<option ${c === 'Sederhana' ? 'selected' : ''}>${c}</option>`).join('')}</select>
    <input class="full" name="e_desc" placeholder="Penerangan kesalahan" aria-label="Penerangan"><input class="full" name="e_fix" placeholder="Catatan pembetulan (pilihan)" aria-label="Pembetulan"><button type="button" class="btn sm dng full" data-act="delErrRow">Buang baris</button></div>`;
}
function collect(form, fields) {
  const o = {};
  fields.forEach(f => {
    if (f.type === 'checks') o[f.k] = $$(`input[name="${f.k}"]:checked`, form).map(i => i.value);
    else if (f.type === 'errors') o[f.k] = $$('.errrow', form).map(r => ({ ayat: $('[name=e_ayat]', r).value.trim(), category: $('[name=e_cat]', r).value, severity: $('[name=e_sev]', r).value, description: $('[name=e_desc]', r).value.trim(), correction_note: $('[name=e_fix]', r).value.trim() })).filter(e => e.ayat || e.description);
    else { const el = form.elements[f.k]; o[f.k] = el ? el.value.trim() : ''; }
  });
  return o;
}
function formModal({ title, fields, values = {}, submit = 'Simpan', onSave, small, after }) {
  $('#modal').innerHTML = `<div class="back" data-act="modalbg"><form class="modal ${small ? 'sm' : ''}" novalidate role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><div class="bd">${fields.map(f => fieldHTML(f, values)).join('')}<div class="ferr" id="ferr" hidden></div></div><div class="ft"><button type="button" class="btn" data-act="close">Batal</button><button class="btn pri" type="submit">${esc(submit)}</button></div></form></div>`;
  const form = $('#modal form');
  form.addEventListener('submit', async e => {
    e.preventDefault(); const v = collect(form, fields), btn = $('button[type=submit]', form), err = $('#ferr');
    for (const f of fields) if (f.req && (v[f.k] === '' || v[f.k] == null)) { err.hidden = false; err.textContent = `Sila isi: ${f.label}.`; return; }
    btn.disabled = true;
    try { await onSave(v); closeModal(); } catch (ex) { err.hidden = false; err.textContent = ex.message; btn.disabled = false; }
  });
  if (after) after(form);
  const first = $('input:not([type=hidden]),select,textarea', form); if (first) first.focus();
  return form;
}
function infoModal(html, { print } = {}) { $('#modal').innerHTML = `<div class="back" data-act="modalbg"><div class="modal" role="dialog" aria-modal="true"><div class="bd" style="display:block;padding-top:20px">${html}</div><div class="ft">${print ? '<button class="btn" data-act="printModal">Cetak</button>' : ''}<button class="btn pri" data-act="close">Tutup</button></div></div></div>`; }
function confirmBox(msg, onYes, label = 'Padam') {
  $('#modal').innerHTML = `<div class="back" data-act="modalbg"><div class="modal sm" role="alertdialog" aria-modal="true"><h3>Sahkan</h3><div class="bd" style="display:block"><p style="margin:0">${msg}</p></div><div class="ft"><button class="btn" data-act="close">Batal</button><button class="btn dngf" id="cfYes">${esc(label)}</button></div></div></div>`;
  $('#cfYes').onclick = async () => { closeModal(); try { await onYes(); } catch (e) { toast(e.message, true); } }; $('#cfYes').focus();
}
const tmpPassModal = (name, user, pass) => infoModal(`<h3 style="margin:0 0 10px">Kata laluan sementara</h3><p>Akaun <b>${esc(name)}</b> (${esc(user)}). Berikan kata laluan ini kepada pengguna. <b>Ia hanya dipaparkan sekali</b> dan pengguna diwajibkan menukarnya semasa log masuk pertama.</p><div style="font-size:26px;font-weight:700;letter-spacing:.06em;background:var(--beige);border-radius:12px;padding:14px;text-align:center;user-select:all">${esc(pass)}</div>`);

/* ============================================================
   LOG MASUK / SHELL
   ============================================================ */
function showLogin(msg) {
  $('#modal').innerHTML = ''; document.title = 'Log masuk · SPHA';
  $('#app').innerHTML = `<div class="login-wrap"><form class="login" id="loginForm" novalidate><div class="logo">ح</div><h1>Sistem Pengurusan Hafazan Al-Quran</h1><div class="sub">Juzuk 30 · Log masuk untuk meneruskan</div>
    ${msg ? `<div class="alert err" style="margin:14px 0 0">${esc(msg)}</div>` : ''}<div class="fld"><label for="lu">Nama pengguna</label><input id="lu" autocomplete="username" autofocus></div>
    <div class="fld"><label for="lp">Kata laluan</label><input id="lp" type="password" autocomplete="current-password"></div><div class="ferr" id="lerr" hidden style="margin-top:12px"></div><button class="btn pri" type="submit">Log masuk</button></form></div>`;
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); const er = $('#lerr'); er.hidden = true;
    try { const r = await POST('/login', { username: $('#lu').value.trim(), password: $('#lp').value }); ME = r.user; if (ME.must_change_password) return showChangePassword(true); await start(); }
    catch (ex) { er.hidden = false; er.textContent = ex.message; }
  });
}
function showChangePassword(forced) {
  $('#app').innerHTML = `<div class="login-wrap"><form class="login" id="pwForm" novalidate><div class="logo">ح</div><h1>Tukar kata laluan</h1><div class="sub">Untuk keselamatan, sila tetapkan kata laluan baharu (sekurang-kurangnya 8 aksara).</div>
    <div class="fld"><label for="pc">Kata laluan semasa / sementara</label><input id="pc" type="password" autocomplete="current-password"></div><div class="fld"><label for="pn">Kata laluan baharu</label><input id="pn" type="password" autocomplete="new-password"></div>
    <div class="fld"><label for="pn2">Ulang kata laluan baharu</label><input id="pn2" type="password" autocomplete="new-password"></div><div class="ferr" id="lerr" hidden style="margin-top:12px"></div><button class="btn pri" type="submit">Simpan & teruskan</button></form></div>`;
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault(); const er = $('#lerr'); er.hidden = true;
    if ($('#pn').value !== $('#pn2').value) { er.hidden = false; er.textContent = 'Kata laluan baharu tidak sepadan'; return; }
    try { await api('POST', '/password', { current: $('#pc').value, next: $('#pn').value }); ME.must_change_password = 0; toast('Kata laluan dikemas kini'); await start(); }
    catch (ex) { er.hidden = false; er.textContent = ex.message; }
  });
}
const NAV = {
  admin: [['dashboard', 'Dashboard', 'home'], ['murid', 'Murid', 'users'], ['guru', 'Guru', 'user'], ['ibubapa', 'Ibu bapa', 'link'], ['kelas', 'Kelas', 'cls'], ['laporan', 'Laporan', 'book'], ['nota', 'Nota & bahan', 'book'], ['notifikasi', 'Notifikasi', 'bell'], ['audit', 'Audit log', 'log'], ['tetapan', 'Tetapan', 'gear'], ['akaun', 'Akaun saya', 'user']],
  teacher: [['dashboard', 'Dashboard', 'home'], ['murid', 'Murid saya', 'users'], ['tasmi', "Sesi tasmi'", 'mic'], ['tajwid', 'Kesalahan tajwid', 'alert'], ['murajaah', 'Murajaah', 'repeat'], ['nota', 'Nota & bahan', 'book'], ['notifikasi', 'Notifikasi', 'bell'], ['akaun', 'Akaun saya', 'user']],
  parent: [['dashboard', 'Anak saya', 'home'], ['nota', 'Nota & bahan', 'book'], ['notifikasi', 'Notifikasi', 'bell'], ['akaun', 'Akaun saya', 'user']],
};
async function start() {
  META = await GET('/meta');
  $('#app').innerHTML = `<div class="app"><aside id="side"><div class="brand"><div class="logo">ح</div><div><b>SPHA</b><small>Hafazan Juzuk 30</small></div></div><nav id="nav"></nav>
    <div class="side-foot"><div style="margin-bottom:8px"><b>${esc(ME.full_name)}</b><br>${ROLE[ME.role]}</div><button class="btn sm" data-act="logout" style="width:100%;justify-content:center">Log keluar</button></div></aside>
    <div class="main"><header class="top"><button class="btn sm" id="menuBtn" data-act="menu" aria-label="Menu" style="display:none">☰</button><h1 id="pgTitle"></h1><button class="btn sm" data-act="notif" aria-label="Notifikasi">${ico('bell', 16)}<span id="nbadge"></span></button></header><main id="view"></main></div></div>`;
  $('#nav').innerHTML = NAV[ME.role].map(([k, l, i]) => `<a href="#${k}" data-nav="${k}">${ico(i, 19)}<span>${l}</span></a>`).join('');
  refreshBadge(); await render();
}
async function refreshBadge() { try { const n = (await GET('/notifications')).filter(x => !x.is_read).length; const b = $('#nbadge'); if (b) b.innerHTML = n ? `<span class="badge">${n}</span>` : ''; } catch { /* abai */ } }
function route() {
  const h = location.hash.slice(1) || 'dashboard', m = h.match(/^murid-(\d+)$/); if (m) return { p: 'profile', id: +m[1] };
  return { p: NAV[ME.role].some(n => n[0] === h) ? h : 'dashboard' };
}
async function render(keep) {
  if (!ME || !META) return; const r = route(), y = window.scrollY, view = $('#view'); CUR = r;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === r.p || (r.p === 'profile' && a.dataset.nav === 'murid') || (r.p === 'profile' && ME.role === 'parent' && a.dataset.nav === 'dashboard')));
  try {
    const out = r.p === 'profile' ? await pgProfile(r.id) : await PG[r.p]();
    if (CUR !== r) return; $('#pgTitle').textContent = out.title; document.title = out.title + ' · SPHA'; view.innerHTML = out.html;
    if (out.after) out.after();
  } catch (e) { view.innerHTML = `<div class="card empty">${esc(e.message)}<br><a href="#dashboard">← Kembali ke dashboard</a></div>`; $('#pgTitle').textContent = 'Ralat'; }
  window.scrollTo(0, keep ? y : 0);
}

/* ============================================================
   DASHBOARD
   ============================================================ */
const stat = (n, l, extra = '') => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div>${extra}</div>`;
const periodSeg = () => `<div class="seg">${[['w', 'Mingguan'], ['m', 'Bulanan'], ['y', 'Tahunan']].map(([k, l]) => `<button data-act="period" data-p="${k}" class="${ui.period === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const seriesCards = s => `<div class="card sec"><div class="row"><h2 style="margin:0">Graf perkembangan hafazan</h2><span class="sp"></span>${periodSeg()}</div><div class="grid g2" style="margin-top:14px"><div><div class="sub">Sesi tasmi' (baharu vs murajaah)</div>${barChart({ labels: s.labels, series: [{ name: 'Hafazan baharu', color: '#0f6b4f', values: s.baharu }, { name: 'Murajaah', color: '#c9a24b', values: s.murajaah }] })}${legend([{ l: 'Hafazan baharu', c: '#0f6b4f' }, { l: 'Murajaah', c: '#c9a24b' }])}</div><div><div class="sub">Ayat baharu dihafal</div>${barChart({ labels: s.labels, series: [{ name: 'Ayat baharu', color: '#3b6ea5', values: s.ayat }] })}</div></div></div>`;
const attentionCard = a => `<div class="card"><h2>Murid yang memerlukan perhatian</h2>${a.length ? a.map(x => `<div class="row" style="padding:7px 0;border-bottom:1px solid #f0e9d9;flex-wrap:nowrap"><div class="sp" style="min-width:0"><a href="#murid-${x.id}"><b>${esc(x.full_name)}</b></a><div class="sub">${x.open_errors} kesalahan belum diperbaiki · ${x.due} surah perlu murajaah · ${x.idle_days == null ? 'belum pernah tasmi\'' : x.idle_days + ' hari sejak tasmi\' terakhir'}</div></div><span class="tag">${f1(x.pct)}%</span></div>`).join('') : empty('Tiada murid yang memerlukan perhatian khas.')}</div>`;
const PG = {};
PG.dashboard = async () => {
  const d = await GET('/dashboard', { period: ui.period });
  if (d.role === 'admin') {
    const c = d.counts, mx = Math.max(1, ...d.distribution);
    return { title: 'Dashboard Pentadbir', html: `<div class="grid g6">${stat(c.students, 'Jumlah murid')}${stat(c.teachers, 'Guru')}${stat(c.parents, 'Ibu bapa')}${stat(c.classes, 'Kelas')}${stat(c.active_students, 'Murid aktif')}${stat(c.completed_37, 'Murid hafal 37 surah')}</div>
      <div class="grid g3 sec"><div class="card"><h2>Jumlah surah dihafal</h2><div class="n score" style="font-size:34px;font-weight:700;color:var(--em-d)">${c.surah_memorized_total}</div><div class="sub">gabungan semua murid aktif</div></div>
      <div class="card" style="grid-column:span 2"><h2>Statistik pencapaian hafazan <small>bilangan murid mengikut peratus</small></h2>${hbars(d.distribution.map((v, i) => ({ l: `${i * 20}–${i === 4 ? 100 : i * 20 + 19}%`, v })), { max: mx })}</div></div>
      ${seriesCards(d.series)}
      <div class="grid g2 sec"><div class="card"><h2>Prestasi guru</h2>${d.teacherPerf.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Guru</th><th>Murid</th><th>Sesi 30 hari</th><th>Jumlah sesi</th><th>Purata kemajuan</th></tr></thead><tbody>${d.teacherPerf.map(t => `<tr><td>${esc(t.full_name)}</td><td>${t.students}</td><td>${t.sessions_30d}</td><td>${t.sessions_total}</td><td>${t.avg_pct == null ? '–' : f1(t.avg_pct) + '%'}</td></tr>`).join('')}</tbody></table></div>` : empty('Belum ada guru.')}</div>${attentionCard(d.attention)}</div>
      <div class="card sec"><h2>Aktiviti terkini sistem</h2>${d.recent.length ? `<div class="hist"><ul>${d.recent.map(r => `<li><span class="tag">${esc(r.action)}</span> <b>${esc(r.entity)}</b> — ${esc(r.summary || '')}<small>${esc(r.user_name || '–')} · ${fmtTS(r.ts)}</small></li>`).join('')}</ul></div>` : empty('Tiada aktiviti.')}</div>` };
  }
  if (d.role === 'teacher') {
    const c = d.counts;
    return { title: 'Dashboard Guru', html: `<div class="grid g6">${stat(c.students, 'Murid di bawah jagaan')}${stat(c.sessions_today, "Sesi tasmi' hari ini")}${stat(c.memorizing, 'Murid sedang menghafal')}${stat(c.target_met, 'Mencapai sasaran')}${stat(c.target_unmet, 'Belum capai sasaran')}${stat(c.need_murajaah, 'Perlu murajaah')}</div>
      <div class="row sec">${`<button class="btn pri" data-act="newSession">${ico('plus', 16)} Sesi tasmi' baharu</button>`}</div>${seriesCards(d.series)}
      <div class="grid g2 sec">${attentionCard(d.attention)}<div class="card"><h2>Aktiviti terkini</h2>${d.recent.length ? d.recent.map(s => `<div style="padding:7px 0;border-bottom:1px solid #f0e9d9"><a href="#murid-${s.student_id}"><b>${esc(s.student_name)}</b></a> – ${esc(s.surah_name)} ayat ${s.ayat_from}–${s.ayat_to}<div class="sub">${fmtDT(s.session_at)} · ${s.type === 'baharu' ? 'Hafazan baharu' : 'Murajaah'} · ${s.assessment ? f1(s.assessment.overall_pct) + '%' : ''}</div></div>`).join('') : empty("Belum ada sesi tasmi'.")}</div></div>` };
  }
  const ch = d.children;
  return { title: 'Anak saya', html: ch.length ? `<p class="sub" style="margin-top:0">Anda hanya dapat melihat anak yang dipautkan kepada akaun anda. Rekod hanya boleh dilihat, tidak boleh diubah.</p><div class="grid g2">${ch.map(s => `<div class="card"><div class="row" style="flex-wrap:nowrap">${avatar(s, true)}<div class="sp" style="min-width:0"><h2 style="margin:0 0 4px;font-size:18px">${esc(s.full_name)}</h2><div class="sub">${esc(s.class_name || 'Tiada kelas')} · Guru: ${esc(s.teachers.map(t => t.full_name).join(', ') || '–')}</div></div></div>
      <div style="margin:14px 0 6px;display:flex;justify-content:space-between"><b>Pencapaian hafazan</b><b>${f1(s.summary.pct)}%</b></div>${pbar(s.summary.pct)}
      <div class="row" style="margin-top:14px;gap:18px"><div><b class="score" style="font-size:20px">${s.summary.dihafal}</b><div class="sub">Dihafal</div></div><div><b class="score" style="font-size:20px">${s.summary.lancar}</b><div class="sub">Lancar</div></div><div><b class="score" style="font-size:20px">${s.summary.sedang}</b><div class="sub">Sedang dihafal</div></div><div><b class="score" style="font-size:20px">${s.summary.baiki}</b><div class="sub">Perlu diperbaiki</div></div></div>
      <a class="btn pri" style="margin-top:16px" href="#murid-${s.id}">Lihat perkembangan</a></div>`).join('')}</div>${seriesCards(d.series)}` : `<div class="card empty">Belum ada anak yang dipautkan kepada akaun anda. Sila hubungi pentadbir sekolah.</div>` };
};

/* ============================================================
   SENARAI MURID
   ============================================================ */
function studentFormFields(classes) {
  return [{ k: 'reg_no', label: 'Nombor pendaftaran', req: 1 }, { k: 'full_name', label: 'Nama penuh', req: 1 }, { k: 'dob', label: 'Tarikh lahir', type: 'date' }, { k: 'gender', label: 'Jantina', type: 'select', blank: '— Pilih —', opts: [['L', 'Lelaki'], ['P', 'Perempuan']] },
    { k: 'class_id', label: 'Kelas', type: 'select', blank: '— Tiada kelas —', opts: classes.map(c => [c.id, c.name]) }, { k: 'target_surahs', label: 'Sasaran bilangan surah', type: 'number', min: 0, max: 37, help: 'Digunakan untuk menentukan sama ada murid mencapai sasaran.' }, { k: 'notes', label: 'Maklumat tambahan', type: 'textarea', full: 1 }];
}
async function studentList() {
  const f = ui.f.murid, rows = await GET('/students', { q: f.q, class_id: f.class_id, teacher_id: f.teacher_id, status: f.status, active: f.active, sort: ui.sortPct ? 'pct' : '' });
  if (!rows.length) return empty('Tiada murid ditemui.');
  return `<div class="sub" style="margin-bottom:8px">${rows.length} murid</div><div class="card"><div class="tw"><table class="tbl rs"><thead><tr><th>Murid</th><th>Kelas</th><th>Guru</th><th>Kemajuan</th><th>Surah dihafal</th><th>Kesalahan</th><th>Murajaah</th><th></th></tr></thead><tbody>${rows.map(s => `<tr${s.active ? '' : ' style="opacity:.55"'}>
    <td data-l="Murid"><div class="row" style="flex-wrap:nowrap;gap:10px">${avatar(s)}<div><a href="#murid-${s.id}"><b>${esc(s.full_name)}</b></a>${s.active ? '' : ' <span class="tag x">Tidak aktif</span>'}<div class="sub">${esc(s.reg_no)}</div></div></div></td>
    <td data-l="Kelas">${esc(s.class_name || '–')}</td><td data-l="Guru">${esc(s.teachers.map(t => t.full_name).join(', ') || '–')}</td><td data-l="Kemajuan" style="min-width:110px">${pbar(s.summary.pct)}<div class="sub">${f1(s.summary.pct)}%</div></td>
    <td data-l="Dihafal">${s.summary.dihafal}/37 <span class="sub">(${s.summary.lancar} lancar)</span></td><td data-l="Kesalahan">${s.summary.open_errors ? `<span class="tag x">${s.summary.open_errors} belum</span>` : '–'}</td><td data-l="Murajaah">${s.due_count ? `<span class="tag s">${s.due_count} surah</span>` : '–'}</td>
    <td class="ac"><div class="act">${isAdmin() ? `<button class="btn sm ghost" data-act="editStudent" data-id="${s.id}" title="Ubah">${ico('edit', 15)}</button><button class="btn sm ghost" data-act="linkStudent" data-id="${s.id}" title="Guru & ibu bapa">${ico('link', 15)}</button><button class="btn sm ghost" data-act="toggleStudent" data-id="${s.id}" data-a="${s.active ? 0 : 1}" title="${s.active ? 'Nyahaktif' : 'Aktifkan'}">${s.active ? '⏸' : '▶'}</button><button class="btn sm ghost dng" data-act="delStudent" data-id="${s.id}" data-n="${esc(s.full_name)}" title="Padam">${ico('trash', 15)}</button>` : `<a class="btn sm" href="#murid-${s.id}">Buka</a>`}</div></td></tr>`).join('')}</tbody></table></div></div>`;
}
PG.murid = async () => {
  const f = ui.f.murid, [classes, teachers] = await Promise.all([GET('/classes'), isAdmin() ? GET('/teachers') : []]);
  return { title: isAdmin() ? 'Pengurusan Murid' : 'Murid Saya', html: `<div class="row" style="margin-bottom:14px"><p class="sub sp" style="margin:0">${isAdmin() ? 'Daftar, ubah dan urus semua murid.' : 'Murid yang ditugaskan kepada anda.'}</p>${isAdmin() ? `<button class="btn pri" data-act="newStudent">${ico('plus', 16)} Daftar murid</button>` : ''}</div>
    <div class="filters"><input type="search" placeholder="Cari nama / no. pendaftaran…" value="${esc(f.q)}" data-f="murid.q" aria-label="Cari">
    <select data-f="murid.class_id" aria-label="Kelas"><option value="">Semua kelas</option>${classes.map(c => `<option value="${c.id}" ${f.class_id == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    ${isAdmin() ? `<select data-f="murid.teacher_id" aria-label="Guru"><option value="">Semua guru</option>${teachers.map(t => `<option value="${t.id}" ${f.teacher_id == t.id ? 'selected' : ''}>${esc(t.full_name)}</option>`).join('')}</select>` : ''}
    <select data-f="murid.status" aria-label="Status hafazan"><option value="">Semua status hafazan</option>${META.statuses.map(s => `<option value="${s.k}" ${f.status === s.k ? 'selected' : ''}>Ada surah: ${s.l}</option>`).join('')}</select>
    ${isAdmin() ? `<select data-f="murid.active" aria-label="Aktif"><option value="">Aktif & tidak aktif</option><option value="1" ${f.active === '1' ? 'selected' : ''}>Aktif sahaja</option><option value="0" ${f.active === '0' ? 'selected' : ''}>Tidak aktif</option></select>` : ''}
    <select data-sort="1" aria-label="Susunan"><option value="">Susun: Nama</option><option value="pct" ${ui.sortPct ? 'selected' : ''}>Susun: Pencapaian tertinggi</option></select></div><div id="listwrap">${await studentList()}</div>` };
};
PG.murid.list = studentList;

/* ============================================================
   PROFIL HAFAZAN MURID
   ============================================================ */
let PROF = null;
async function pgProfile(id) {
  const [s, prog, sessions, errors, murs] = await Promise.all([GET('/students/' + id), GET(`/students/${id}/progress`), GET('/sessions', { student_id: id }), GET('/errors', { student_id: id }), GET('/murajaah', { student_id: id })]);
  PROF = { s, prog, sessions, errors, murs }; const sm = prog.summary;
  const sibs = ME.role === 'parent' ? await GET('/students') : [];
  const tabs = [['surah', 'Surah (37)'], ['tasmi', `Sesi tasmi' (${sessions.length})`], ['tajwid', `Tajwid (${errors.filter(e => !e.fixed).length} belum)`], ['nilai', 'Penilaian'], ['mur', 'Murajaah'], ['harian', 'Harian & konsistensi'], ['laporan', 'Laporan bulanan'], ['sejarah', 'Sejarah']];
  if (!tabs.some(t => t[0] === ui.tab)) ui.tab = 'surah';
  return { title: s.full_name, html: `${sibs.length > 1 ? `<div class="chips noprint" style="margin-bottom:14px">${sibs.map(x => `<button data-act="goStudent" data-id="${x.id}" class="${x.id === s.id ? 'on' : ''}">${esc(x.full_name)}</button>`).join('')}</div>` : ''}
    <div class="card"><div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:18px">${avatar(s, true)}<div class="sp" style="min-width:0"><h2 style="font-size:22px;margin-bottom:6px">${esc(s.full_name)} ${s.active ? '' : '<span class="tag x">Tidak aktif</span>'}</h2>
      <dl class="kv"><dt>No. pendaftaran</dt><dd>${esc(s.reg_no)}</dd><dt>Kelas</dt><dd>${esc(s.class_name || '–')}</dd><dt>Guru</dt><dd>${esc(s.teachers.map(t => t.full_name).join(', ') || '–')}</dd>${s.dob ? `<dt>Tarikh lahir</dt><dd>${fmtD(s.dob)}</dd>` : ''}${s.target_surahs != null ? `<dt>Sasaran</dt><dd>${s.target_surahs} surah (${sm.dihafal >= s.target_surahs ? '<span class="tag r">dicapai</span>' : '<span class="tag s">belum dicapai</span>'})</dd>` : ''}${s.notes ? `<dt>Catatan</dt><dd>${esc(s.notes)}</dd>` : ''}</dl></div>
      ${isAdmin() ? `<div class="noprint" style="display:flex;flex-direction:column;gap:6px"><button class="btn sm" data-act="editStudent" data-id="${s.id}">Ubah</button><button class="btn sm" data-act="linkStudent" data-id="${s.id}">Guru & ibu bapa</button><button class="btn sm" data-act="photo" data-id="${s.id}">Gambar</button></div>` : ''}</div>
      <div style="margin:16px 0 6px;display:flex;justify-content:space-between"><b>Pencapaian hafazan keseluruhan</b><b>${f1(sm.pct)}%</b></div><div class="bar big"><i style="width:${sm.pct}%"></i></div>
      <div class="grid g6" style="margin-top:14px">${[['dihafal', 'Telah dihafal'], ['lancar', 'Lancar'], ['sedang', 'Sedang dihafal'], ['baiki', 'Perlu diperbaiki'], ['ulang', 'Perlu murajaah'], ['belum', 'Belum mula']].map(([k, l]) => `<div style="background:var(--beige);border-radius:12px;padding:10px 12px"><div class="score" style="font-size:22px">${sm[k]}</div><div class="sub">${l}</div></div>`).join('')}</div></div>
    <div class="tabs noprint" role="tablist">${tabs.map(([k, l]) => `<button data-act="tab" data-t="${k}" class="${ui.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="tabbody">${tabBody()}</div>`, after() { if (ui.tab === 'mur' && !PROF.mur) loadMur(); if (ui.tab === 'harian') loadAct(); if (ui.tab === 'laporan') loadReport(); if (ui.tab === 'sejarah') loadHistory(); } };
}
function tabBody() {
  const { s, prog, sessions, errors, murs } = PROF, w = canWrite();
  if (ui.tab === 'surah') {
    const mon = {}; sessions.filter(x => x.type === 'baharu').forEach(x => { const k = x.session_at.slice(0, 7); mon[k] = (mon[k] || 0) + x.ayat_to - x.ayat_from + 1; });
    const ks = Object.keys(mon).sort().slice(-12);
    return `<div class="card"><h2>Status hafazan 37 surah <small>klik surah untuk butiran & rekod ayat</small></h2>${legend(META.statuses.map(x => ({ l: x.l, c: STC[x.k] })))}<div class="sgrid" style="margin-top:12px">${prog.rows.map(r => `<button class="sg" style="--c:${STC[r.status]}" data-act="surahDetail" data-no="${r.surah_no}"><div class="t"><b>${r.idx}. ${esc(r.name)}</b><span class="ar">${r.name_ar}</span></div>${pill(r.status)}${pbar(r.ayat_hafal / r.ayat_count * 100, STC[r.status])}<div class="sub">${r.ayat_hafal}/${r.ayat_count} ayat${r.open_errors ? ` · <span style="color:var(--red)">${r.open_errors} salah</span>` : ''}</div></button>`).join('')}</div></div>
      <div class="card sec"><h2>Graf perkembangan hafazan <small>ayat baharu mengikut bulan</small></h2>${ks.length ? barChart({ labels: ks.map(k => BULAN[+k.slice(5) - 1] + " '" + k.slice(2, 4)), series: [{ name: 'Ayat baharu', color: '#0f6b4f', values: ks.map(k => mon[k]) }] }) : empty("Graf dipaparkan selepas sesi tasmi' hafazan baharu direkod.")}</div>`;
  }
  if (ui.tab === 'tasmi') return `<div class="card"><div class="row"><h2 style="margin:0">Sejarah sesi tasmi'</h2><span class="sp"></span>${w ? `<button class="btn pri sm" data-act="newSession" data-sid="${s.id}">${ico('plus', 15)} Sesi baharu</button>` : ''}</div><div style="margin-top:10px">${sessionTable(sessions, false)}</div></div>`;
  if (ui.tab === 'tajwid') {
    const jc = {}; errors.forEach(e => jc[e.category] = (jc[e.category] || 0) + 1); const top = Object.entries(jc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([l, v]) => ({ l, v }));
    return `<div class="card"><div class="row"><h2 style="margin:0">Rekod kesalahan tajwid <small>${errors.filter(e => !e.fixed).length} belum diperbaiki · ${errors.filter(e => e.fixed).length} sudah diperbaiki</small></h2><span class="sp"></span>${w ? `<button class="btn pri sm" data-act="newError" data-sid="${s.id}">${ico('plus', 15)} Tambah kesalahan</button>` : ''}</div><div style="margin-top:10px">${errTable(errors, false)}</div></div>
      <div class="card sec"><h2>Jenis kesalahan paling kerap</h2>${hbars(top, { color: '#c9a24b' })}</div>`;
  }
  if (ui.tab === 'nilai') {
    const L = sessions.filter(x => x.assessment).slice().reverse(), mm = {}; L.forEach(x => (mm[x.session_at.slice(0, 7)] = mm[x.session_at.slice(0, 7)] || []).push(x.assessment.overall_pct));
    return `<div class="card"><h2>Perkembangan markah penilaian</h2>${L.length ? lineChart({ labels: L.slice(-20).map(x => fmtD(x.session_at).replace(/ \d{4}$/, '')), values: L.slice(-20).map(x => x.assessment.overall_pct) }) : empty("Belum ada penilaian. Penilaian dibuat dalam setiap sesi tasmi'.")}</div>
      <div class="card sec"><h2>Perbandingan prestasi bulanan</h2>${Object.keys(mm).length ? `<div class="tw"><table class="tbl"><thead><tr><th>Bulan</th><th>Sesi dinilai</th><th>Purata markah</th><th>Perubahan</th></tr></thead><tbody>${Object.keys(mm).sort().map((k, i, a) => { const v = avg(mm[k]), pv = i ? avg(mm[a[i - 1]]) : null; return `<tr><td>${BULAN[+k.slice(5) - 1]} ${k.slice(0, 4)}</td><td>${mm[k].length}</td><td><b>${f1(v)}%</b></td><td>${pv == null ? '–' : `<span style="color:${v >= pv ? 'var(--em)' : 'var(--red)'}">${v >= pv ? '▲' : '▼'} ${f1(Math.abs(v - pv))}</span>`}</td></tr>`; }).join('')}</tbody></table></div>` : empty('Tiada data.')}</div>
      <div class="card sec"><h2>Sejarah penilaian</h2>${assessTable(sessions.filter(x => x.assessment))}</div>`;
  }
  if (ui.tab === 'harian') return '<div id="actbody">' + empty('Memuatkan…') + '</div>';
  if (ui.tab === 'laporan') return '<div id="repbody">' + empty('Memuatkan…') + '</div>';
  if (ui.tab === 'sejarah') return '<div id="histbody">' + empty('Memuatkan…') + '</div>';
  return `<div id="murbody">${PROF.mur ? murBody() : empty('Memuatkan…')}</div>`;
}
const curMonth = () => todayS().slice(0, 7);
const monthLabel = m => BULAN[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
const trend = (c, p) => c == null ? '–' : `<b>${c}</b>${p != null ? ` <span class="sub">(bulan lalu ${p}) <b style="color:${c >= p ? 'var(--em)' : 'var(--red)'}">${c >= p ? '▲' : '▼'} ${f1(Math.abs(c - p))}</b></span>` : ''}`;
async function loadReport() {
  const sid = PROF.s.id, el = $('#repbody'); if (!el) return;
  const months = await GET(`/students/${sid}/report-months`); if (!ui.repMonth || !months.includes(ui.repMonth)) ui.repMonth = months.includes(curMonth()) ? curMonth() : months[0];
  const r = await GET(`/students/${sid}/report`, { month: ui.repMonth }), w = canWrite(), e = r.errors;
  el.innerHTML = `<div class="row noprint" style="margin-bottom:14px"><select class="inp" data-rep="1" aria-label="Bulan">${months.map(m => `<option value="${m}" ${m === ui.repMonth ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select><span class="sp"></span><a class="btn pri" href="/api/students/${sid}/report.pdf?month=${ui.repMonth}">⬇ Muat turun PDF</a><button class="btn" data-act="print">Cetak</button></div>
    <div class="card"><h2>Laporan bulanan — ${monthLabel(r.month)}</h2><div class="grid g6" style="grid-template-columns:repeat(4,minmax(0,1fr))">${[[r.sessions_total, "Sesi tasmi'"], [r.new_ayat, 'Ayat baharu'], [r.new_surahs.length, 'Surah baharu dihafal'], [r.murajaah_sessions, 'Sesi murajaah']].map(([n, l]) => `<div style="background:var(--beige);border-radius:12px;padding:10px 12px"><div class="score" style="font-size:22px">${n}</div><div class="sub">${l}</div></div>`).join('')}</div>
      ${r.new_surahs.length ? `<p style="margin-bottom:0">Surah baharu dihafal: <b>${r.new_surahs.map(esc).join(', ')}</b></p>` : ''}</div>
    <div class="grid g2 sec"><div class="card"><h2>Perkembangan kelancaran & tajwid</h2><dl class="kv"><dt>Markah keseluruhan</dt><dd>${r.overall.cur == null ? 'Tiada penilaian bulan ini' : `<b>${r.overall.cur}%</b> · ${esc(r.overall.grade)} <span class="sub">(${r.overall.n} sesi)</span>${r.overall.prev != null ? ` <span class="sub">bulan lalu ${r.overall.prev}%</span>` : ''}`}</dd><dt>Kelancaran (1–5)</dt><dd>${trend(r.fluency.cur, r.fluency.prev)}</dd><dt>Tajwid (1–5)</dt><dd>${trend(r.tajwid.cur, r.tajwid.prev)}</dd></dl>
      ${r.criteria ? '<div style="margin-top:12px">' + RATE.map(([k, l]) => `<div class="hb"><span class="t">${l}</span><div class="bar"><i style="width:${r.criteria[k] * 20}%"></i></div><b>${r.criteria[k]}</b></div>`).join('') + '</div>' : ''}</div>
      <div class="card"><h2>Kekuatan & kelemahan</h2><div class="sub">Kekuatan</div><p style="margin:2px 0 10px">${r.strengths.length ? r.strengths.map(x => `<span class="tag r">${esc(x.label)} ${x.v}</span>`).join(' ') : 'Belum ada kriteria dengan purata 4 ke atas.'}</p><div class="sub">Perlu diperbaiki</div><p style="margin:2px 0 10px">${r.weaknesses.length ? r.weaknesses.map(x => `<span class="tag x">${esc(x.label)} ${x.v}</span>`).join(' ') : 'Tiada kriteria di bawah 3.5.'}</p>
      <div class="sub">Jenis kesalahan paling kerap (belum diperbaiki)</div><p style="margin:2px 0">${e.open_top_categories.length ? e.open_top_categories.map(c => `<span class="tag s">${esc(c.category)} (${c.n})</span>`).join(' ') : '–'}</p></div></div>
    <div class="card sec"><h2>Kesalahan tajwid</h2><div class="row" style="gap:24px"><div><b class="score" style="font-size:22px">${e.recorded}</b><div class="sub">Direkod bulan ini</div></div><div><b class="score" style="font-size:22px;color:var(--em)">${e.fixed_in_month}</b><div class="sub">Diperbaiki bulan ini</div></div><div><b class="score" style="font-size:22px;color:var(--red)">${e.open_now}</b><div class="sub">Masih belum diperbaiki</div></div></div>
      ${e.open_list.length ? `<div style="margin-top:10px">${e.open_list.map(x => `<div style="padding:5px 0;border-bottom:1px solid #f0e9d9"><span class="tag ${TAHAPC[x.severity]}">${x.severity}</span> <b>${esc(x.surah)}</b> ayat ${esc(x.ayat)} · ${esc(x.category)}<div class="sub">${esc(x.description)}</div></div>`).join('')}</div>` : ''}</div>
    <div class="card sec"><h2>Ulasan guru & sasaran bulan berikutnya</h2>${w ? `<div class="fld"><label>Ulasan guru</label><textarea id="rc" rows="3">${esc(r.teacher_comment || '')}</textarea></div><div class="fld" style="margin-top:10px"><label>Sasaran hafazan bulan berikutnya</label><textarea id="rt2" rows="2">${esc(r.next_target || '')}</textarea></div><div class="ferr" id="rerr2" hidden></div><button class="btn pri" style="margin-top:10px" data-act="saveReport">Simpan ulasan${r.comment_saved ? '' : ' & maklumkan ibu bapa'}</button>` : `<dl class="kv"><dt>Ulasan guru</dt><dd>${esc(r.teacher_comment || 'Belum ada ulasan guru bagi bulan ini.')}</dd><dt>Sasaran</dt><dd>${esc(r.next_target || 'Belum ditetapkan.')}</dd></dl>`}</div>`;
}
ui.hist = { from: todayS().slice(0, 4) + '-01-01', to: todayS() };
async function loadHistory() {
  const sid = PROF.s.id, el = $('#histbody'); if (!el) return; const q = { from: ui.hist.from, to: ui.hist.to };
  const [ss, es, ms] = await Promise.all([GET('/sessions', { student_id: sid, ...q }), GET('/errors', { student_id: sid, ...q }), GET('/murajaah', { student_id: sid, ...q })]), L = ss.filter(x => x.assessment).reverse();
  const yr = +todayS().slice(0, 4);
  el.innerHTML = `<div class="card noprint"><div class="row"><div class="fld"><label>Dari</label><input class="inp" type="date" data-hist="from" value="${ui.hist.from}"></div><div class="fld"><label>Hingga</label><input class="inp" type="date" data-hist="to" value="${ui.hist.to}"></div><div class="fld"><label>Tahun</label><select class="inp" data-hist="year">${[yr, yr - 1, yr - 2, yr - 3].map(y => `<option value="${y}" ${ui.hist.from.slice(0, 4) == y && ui.hist.to.slice(0, 4) == y ? 'selected' : ''}>${y}</option>`).join('')}<option value="" ${ui.hist.from.slice(0, 4) != ui.hist.to.slice(0, 4) ? 'selected' : ''}>Julat tersuai</option></select></div>
      <div class="fld"><label>Bulan</label><select class="inp" data-hist="month"><option value="">Semua bulan</option>${BULAN.map((b, i) => `<option value="${i + 1}">${b}</option>`).join('')}</select></div></div></div>
    <div class="card sec"><h2>Graf perkembangan markah <small>${fmtD(ui.hist.from)} – ${fmtD(ui.hist.to)}</small></h2>${L.length ? lineChart({ labels: L.slice(-24).map(x => fmtD(x.session_at).replace(/ \d{4}$/, '')), values: L.slice(-24).map(x => x.assessment.overall_pct) }) : empty('Tiada penilaian dalam julat ini.')}</div>
    <div class="card sec"><h2>Sesi tasmi' <small>${ss.length}</small></h2>${sessionTable(ss, false)}</div><div class="card sec"><h2>Kesalahan tajwid <small>${es.length}</small></h2>${errTable(es, false)}</div><div class="card sec"><h2>Murajaah <small>${ms.length}</small></h2>${murTable(ms, false)}</div>`;
}
async function loadMur() { PROF.mur = { due: await GET(`/students/${PROF.s.id}/due`), pr: await GET(`/students/${PROF.s.id}/priorities`) }; const b = $('#murbody'); if (b) b.innerHTML = murBody(); }
function murBody() {
  const { s, murs, mur } = PROF, w = canWrite();
  return `<div class="grid g2"><div class="card"><h2>🔔 Peringatan murajaah <small>${mur.due.length} surah</small></h2>${mur.due.length ? mur.due.map(d => `<div class="row" style="padding:7px 0;border-bottom:1px solid #f0e9d9;flex-wrap:nowrap"><div class="sp"><b>${esc(d.name)}</b><div class="sub">${esc(d.reason)}${d.last ? ' · terakhir ' + fmtD(d.last) : ''}</div></div>${w ? `<button class="btn sm" data-act="newMur" data-sid="${s.id}" data-surah="${d.surah_no}">Rekod</button>` : ''}</div>`).join('') : empty('Tiada surah tertunggak.')}</div>
    <div class="card"><h2>Keutamaan murajaah <small>cadangan automatik</small></h2>${mur.pr.length ? mur.pr.slice(0, 8).map(p => `<div class="row" style="padding:7px 0;border-bottom:1px solid #f0e9d9;flex-wrap:nowrap"><div class="sp"><b>${esc(p.name)}</b> ${pill(p.status)}<div class="sub">${p.reasons.map(esc).join(' · ')}</div></div><span class="tag s">${p.score}</span></div>`).join('') + `<div class="sub" style="margin-top:8px">Cadangan sahaja. Status hafazan tidak berubah tanpa pengesahan guru.</div>` : empty('Tiada surah yang memerlukan keutamaan.')}</div></div>
    <div class="card sec"><div class="row"><h2 style="margin:0">Sejarah murajaah</h2><span class="sp"></span>${w ? `<button class="btn pri sm" data-act="newMur" data-sid="${s.id}">${ico('plus', 15)} Rekod murajaah</button>` : ''}</div><div style="margin-top:10px">${murTable(murs, false)}</div></div>`;
}

/* ---------- jadual bersama ---------- */
const actBtns = (e, id) => canWrite() ? `<button class="btn sm ghost" data-act="edit_${e}" data-id="${id}" title="Ubah">${ico('edit', 15)}</button><button class="btn sm ghost dng" data-act="del_${e}" data-id="${id}" title="Padam">${ico('trash', 15)}</button>` : '';
function sessionTable(list, showStudent = true) {
  if (!list.length) return empty("Belum ada sesi tasmi'.");
  return `<div class="tw"><table class="tbl rs"><thead><tr><th>Tarikh & masa</th>${showStudent ? '<th>Murid</th>' : ''}<th>Jenis</th><th>Surah & ayat</th><th>Salah</th><th>Markah</th><th>Guru</th><th>Status</th><th></th></tr></thead><tbody>${list.map(x => `<tr><td data-l="Tarikh">${fmtDT(x.session_at)}</td>${showStudent ? `<td data-l="Murid"><a href="#murid-${x.student_id}">${esc(x.student_name)}</a></td>` : ''}<td data-l="Jenis">${x.type === 'baharu' ? 'Hafazan baharu' : 'Murajaah'}</td><td data-l="Surah">${esc(x.surah_name)} ${x.ayat_from}–${x.ayat_to}</td><td data-l="Salah">${x.error_count}</td><td data-l="Markah">${gradeTag(x.assessment)}</td><td data-l="Guru">${esc(x.teacher_name)}</td><td data-l="Status">${SESS_STATUS[x.status]}</td>
    <td class="ac"><div class="act"><button class="btn sm ghost" data-act="viewSession" data-id="${x.id}">Lihat</button>${actBtns('sess', x.id)}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function assessTable(list) {
  if (!list.length) return empty('Belum ada penilaian.');
  return `<div class="tw"><table class="tbl rs"><thead><tr><th>Tarikh</th><th>Surah</th>${RATE.map(r => `<th title="${r[1]}">${r[1].split(' ')[0]}${r[0] === 'tanpa' ? ' (tanpa mushaf)' : ''}</th>`).join('')}<th>Keseluruhan</th></tr></thead><tbody>${list.map(x => `<tr><td data-l="Tarikh">${fmtD(x.session_at)}</td><td data-l="Surah">${esc(x.surah_name)}</td>${RATE.map(r => `<td data-l="${r[1]}">${x.assessment[r[0]]}</td>`).join('')}<td data-l="Markah">${gradeTag(x.assessment)}</td></tr>`).join('')}</tbody></table></div>`;
}
function errTable(list, showStudent = true) {
  if (!list.length) return empty('Tiada rekod kesalahan.');
  return `<div class="tw"><table class="tbl rs"><thead><tr><th>Tarikh</th>${showStudent ? '<th>Murid</th>' : ''}<th>Surah</th><th>Ayat</th><th>Kategori</th><th>Tahap</th><th>Penerangan & pembetulan</th><th>Status</th><th></th></tr></thead><tbody>${list.map(e => `<tr><td data-l="Tarikh">${fmtD(e.error_date)}</td>${showStudent ? `<td data-l="Murid"><a href="#murid-${e.student_id}">${esc(e.student_name)}</a></td>` : ''}<td data-l="Surah">${esc(e.surah_name)}</td><td data-l="Ayat">${esc(e.ayat)}</td><td data-l="Kategori">${esc(e.category)}</td><td data-l="Tahap"><span class="tag ${TAHAPC[e.severity]}">${e.severity}</span></td>
    <td data-l="Butiran">${esc(e.description)}${e.correction_note ? `<div class="note" style="margin-top:4px"><b>Pembetulan:</b> ${esc(e.correction_note)}</div>` : ''}<div class="sub">Direkod oleh ${esc(e.teacher_name || '–')}</div></td>
    <td data-l="Status">${e.fixed ? `<span class="tag r">✓ Sudah diperbaiki</span><div class="sub">${fmtD(e.fixed_at)}</div>` : '<span class="tag x">Belum diperbaiki</span>'}${canWrite() ? `<div style="margin-top:6px"><button class="btn sm" data-act="fixErr" data-id="${e.id}" data-f="${e.fixed ? 0 : 1}">${e.fixed ? 'Buka semula' : 'Tandakan selesai'}</button></div>` : ''}</td><td class="ac"><div class="act">${actBtns('err', e.id)}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function murTable(list, showStudent = true) {
  if (!list.length) return empty('Belum ada rekod murajaah.');
  return `<div class="tw"><table class="tbl rs"><thead><tr><th>Tarikh</th>${showStudent ? '<th>Murid</th>' : ''}<th>Surah</th><th>Ulangan</th><th>Kelancaran</th><th>Seterusnya</th><th>Keutamaan</th><th>Kelemahan</th><th></th></tr></thead><tbody>${list.map(r => `<tr><td data-l="Tarikh">${fmtD(r.review_date)}</td>${showStudent ? `<td data-l="Murid"><a href="#murid-${r.student_id}">${esc(r.student_name)}</a></td>` : ''}<td data-l="Surah">${esc(r.surah_name)}</td><td data-l="Ulangan">${r.repetitions}×</td><td data-l="Kelancaran"><span class="score">${r.fluency}</span>/5</td><td data-l="Seterusnya">${fmtD(r.next_date)}</td><td data-l="Keutamaan">${r.priority === 'tinggi' ? '<span class="tag x">Tinggi</span>' : 'Biasa'}</td><td data-l="Kelemahan" class="note">${esc(r.weakness || '')}</td><td class="ac"><div class="act">${actBtns('mur', r.id)}</div></td></tr>`).join('')}</tbody></table></div>`;
}

/* ============================================================
   HALAMAN GURU: tasmi', tajwid, murajaah
   ============================================================ */
async function myStudents() { return GET('/students', { active: '1' }); }
PG.tasmi = async () => { const f = ui.f.tasmi, st = await myStudents();
  return { title: "Sesi Tasmi'", html: `<div class="row" style="margin-bottom:14px"><p class="sub sp" style="margin:0">Semua sesi tasmi' bagi murid jagaan anda.</p><button class="btn pri" data-act="newSession">${ico('plus', 16)} Sesi baharu</button></div>
    <div class="filters"><select data-f="tasmi.student_id"><option value="">Semua murid</option>${st.map(s => `<option value="${s.id}" ${f.student_id == s.id ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>
    <select data-f="tasmi.type"><option value="">Semua jenis</option><option value="baharu" ${f.type === 'baharu' ? 'selected' : ''}>Hafazan baharu</option><option value="murajaah" ${f.type === 'murajaah' ? 'selected' : ''}>Murajaah</option></select>
    <input type="date" data-f="tasmi.from" value="${f.from}" aria-label="Dari"><input type="date" data-f="tasmi.to" value="${f.to}" aria-label="Hingga"></div><div class="card" id="listwrap">${sessionTable(await GET('/sessions', f))}</div>` }; };
PG.tasmi.list = async () => sessionTable(await GET('/sessions', ui.f.tasmi));
PG.tajwid = async () => { const f = ui.f.tajwid, st = await myStudents();
  return { title: 'Kesalahan Tajwid', html: `<div class="row" style="margin-bottom:14px"><p class="sub sp" style="margin:0">Rekod kesalahan tajwid semua murid jagaan anda.</p><button class="btn pri" data-act="newError">${ico('plus', 16)} Tambah kesalahan</button></div>
    <div class="filters"><select data-f="tajwid.student_id"><option value="">Semua murid</option>${st.map(s => `<option value="${s.id}" ${f.student_id == s.id ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>
    <select data-f="tajwid.fixed"><option value="">Semua status</option><option value="0" ${f.fixed === '0' ? 'selected' : ''}>Belum diperbaiki</option><option value="1" ${f.fixed === '1' ? 'selected' : ''}>Sudah diperbaiki</option></select>
    <select data-f="tajwid.category"><option value="">Semua kategori</option>${META.categories.map(c => `<option ${f.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select data-f="tajwid.severity"><option value="">Semua tahap</option>${META.severities.map(c => `<option ${f.severity === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div class="card" id="listwrap">${errTable(await GET('/errors', f))}</div>` }; };
PG.tajwid.list = async () => errTable(await GET('/errors', ui.f.tajwid));
PG.murajaah = async () => { const st = await myStudents(), due = st.filter(s => s.due_count > 0).sort((a, b) => b.due_count - a.due_count), recs = await GET('/murajaah');
  return { title: 'Murajaah', html: `<div class="card"><h2>🔔 Murid yang perlu murajaah <small>${due.length} murid</small></h2>${due.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Murid</th><th>Surah tertunggak</th><th></th></tr></thead><tbody>${due.map(s => `<tr><td><a href="#murid-${s.id}"><b>${esc(s.full_name)}</b></a></td><td>${s.due_count} surah</td><td style="text-align:right"><button class="btn sm" data-act="goMur" data-id="${s.id}">Buka murajaah</button></td></tr>`).join('')}</tbody></table></div>` : empty('Tiada murid yang perlu murajaah sekarang.')}</div>
    <div class="card sec"><div class="row"><h2 style="margin:0">Rekod murajaah terkini</h2><span class="sp"></span><button class="btn pri sm" data-act="newMur">${ico('plus', 15)} Rekod murajaah</button></div><div style="margin-top:10px">${murTable(recs.slice(0, 100))}</div></div>` }; };

/* ============================================================
   ADMIN: guru, ibu bapa, kelas, audit, tetapan
   ============================================================ */
const userCols = role => role === 'teacher' ? ['Guru', 'No. staf', 'Murid', 'Sesi'] : ['Ibu bapa', '', 'Anak', ''];
async function userPage(role) {
  const rows = await GET(role === 'teacher' ? '/teachers' : '/parents'), T = role === 'teacher';
  return { title: T ? 'Pengurusan Guru' : 'Pengurusan Ibu Bapa', html: `<div class="row" style="margin-bottom:14px"><p class="sub sp" style="margin:0">${T ? 'Daftar guru dan tetapkan murid di bawah jagaan mereka.' : 'Daftar ibu bapa dan pautkan kepada anak (seorang ibu bapa boleh mempunyai ramai anak).'}</p><button class="btn pri" data-act="newUser" data-role="${role}">${ico('plus', 16)} ${T ? 'Daftar guru' : 'Daftar ibu bapa'}</button></div>
    <div class="card">${rows.length ? `<div class="tw"><table class="tbl rs"><thead><tr><th>Nama</th><th>Nama pengguna</th><th>Hubungan</th>${T ? '<th>Murid jagaan</th><th>Sesi tasmi\'</th>' : '<th>Anak</th>'}<th>Status</th><th></th></tr></thead><tbody>${rows.map(u => `<tr${u.active ? '' : ' style="opacity:.55"'}><td data-l="Nama"><b>${esc(u.full_name)}</b></td><td data-l="Pengguna">${esc(u.username)}${u.must_change_password ? ' <span class="tag s">belum tukar kata laluan</span>' : ''}</td><td data-l="Hubungi">${esc(u.email || '')}${u.phone ? '<div class="sub">' + esc(u.phone) + '</div>' : ''}</td>${T ? `<td data-l="Murid">${u.student_count}</td><td data-l="Sesi">${u.session_count}</td>` : `<td data-l="Anak">${u.student_count}</td>`}<td data-l="Status">${u.active ? '<span class="tag r">Aktif</span>' : '<span class="tag x">Tidak aktif</span>'}</td>
      <td class="ac"><div class="act"><button class="btn sm" data-act="linkUser" data-role="${role}" data-id="${u.id}">${T ? 'Murid' : 'Anak'}</button><button class="btn sm ghost" data-act="editUser" data-role="${role}" data-id="${u.id}" title="Ubah">${ico('edit', 15)}</button><button class="btn sm ghost" data-act="resetPw" data-id="${u.id}" data-n="${esc(u.full_name)}" data-u="${esc(u.username)}" title="Set semula kata laluan">🔑</button><button class="btn sm ghost" data-act="toggleUser" data-id="${u.id}" data-a="${u.active ? 0 : 1}" title="${u.active ? 'Nyahaktif' : 'Aktifkan'}">${u.active ? '⏸' : '▶'}</button></div></td></tr>`).join('')}</tbody></table></div>` : empty('Belum ada akaun.')}</div>` };
}
PG.guru = () => userPage('teacher'); PG.ibubapa = () => userPage('parent');
PG.kelas = async () => { const rows = await GET('/classes');
  return { title: 'Pengurusan Kelas', html: `<div class="row" style="margin-bottom:14px"><p class="sub sp" style="margin:0">Cipta kelas, tetapkan guru kelas dan urus murid dalam kelas.</p><button class="btn pri" data-act="newClass">${ico('plus', 16)} Kelas baharu</button></div>
    <div class="card">${rows.length ? `<div class="tw"><table class="tbl rs"><thead><tr><th>Kelas</th><th>Guru kelas</th><th>Murid</th><th>Purata kemajuan</th><th>Kesalahan belum</th><th>Sesi 30 hari</th><th></th></tr></thead><tbody>${rows.map(c => `<tr><td data-l="Kelas"><b>${esc(c.name)}</b>${c.year ? `<div class="sub">${c.year}</div>` : ''}</td><td data-l="Guru">${esc(c.teacher_name || '–')}</td><td data-l="Murid">${c.student_count}</td><td data-l="Kemajuan" style="min-width:110px">${c.avg_pct == null ? '–' : pbar(c.avg_pct) + `<div class="sub">${f1(c.avg_pct)}%</div>`}</td><td data-l="Salah">${c.open_errors}</td><td data-l="Sesi">${c.sessions_30d}</td>
      <td class="ac"><div class="act"><button class="btn sm" data-act="classMembers" data-id="${c.id}" data-n="${esc(c.name)}">Murid</button><button class="btn sm ghost" data-act="assignClass" data-id="${c.id}" title="Tetapkan guru kelas kepada semua murid kelas">${ico('link', 15)}</button><button class="btn sm ghost" data-act="editClass" data-id="${c.id}" title="Ubah">${ico('edit', 15)}</button><button class="btn sm ghost dng" data-act="delClass" data-id="${c.id}" data-n="${esc(c.name)}" title="Padam">${ico('trash', 15)}</button></div></td></tr>`).join('')}</tbody></table></div>` : empty('Belum ada kelas.')}</div>` }; };
async function auditList(append) {
  const rows = await GET('/audit', { entity: ui.f.audit.entity, before: append ? ui.auditLast : '' }); if (rows.length) ui.auditLast = rows[rows.length - 1].id;
  const html = rows.map(h => `<li><span class="tag ${h.action === 'padam' ? 'x' : h.action === 'tambah' ? 'r' : h.action.startsWith('login') || h.action === 'logout' ? '' : 's'}">${esc(h.action)}</span> <b>${esc(h.entity)}</b> — ${esc(h.summary || '')}<small>${esc(h.user_name || '–')} · ${fmtTS(h.ts)}</small>${h.before_json || h.after_json ? `<details class="j"><summary>Nilai sebelum / selepas</summary>${h.before_json ? `<pre>Sebelum: ${esc(JSON.stringify(JSON.parse(h.before_json), null, 1))}</pre>` : ''}${h.after_json ? `<pre>Selepas: ${esc(JSON.stringify(JSON.parse(h.after_json), null, 1))}</pre>` : ''}</details>` : ''}</li>`).join('');
  return { html, more: rows.length === 60 };
}
PG.audit = async () => { ui.auditLast = null; const a = await auditList(false), ents = ['murid', 'guru', 'ibu_bapa', 'kelas', 'status_hafazan', 'rekod_ayat', 'sesi_tasmi', 'kesalahan_tajwid', 'murajaah', 'tetapan', 'auth', 'sistem', 'profil'];
  return { title: 'Audit Log', html: `<div class="filters"><select data-f="audit.entity"><option value="">Semua entiti</option>${ents.map(e => `<option ${ui.f.audit.entity === e ? 'selected' : ''}>${e}</option>`).join('')}</select></div><div class="card"><div class="hist"><ul id="auditUl">${a.html || ''}</ul>${a.html ? '' : empty('Tiada rekod.')}</div>${a.more ? '<div style="text-align:center;margin-top:10px"><button class="btn" data-act="auditMore">Papar lagi</button></div>' : ''}</div>` }; };
PG.tetapan = async () => { const [s, bk] = await Promise.all([GET('/settings'), GET('/admin/backups')]);
  return { title: 'Tetapan Sistem', html: `<div class="grid g2"><div class="card"><h2>Pengiraan markah penilaian</h2><p class="sub" style="margin-top:0">Markah keseluruhan = purata berpemberat bagi 5 kriteria (skala 1–5), ditukar kepada peratus. Pengiraan dibuat pada paparan, jadi perubahan tetapan terpakai kepada semua rekod secara konsisten.</p>
    <form id="setForm" class="bd" style="padding:0;gap:10px">${RATE.map(([k, l]) => `<div class="fld"><label>Pemberat: ${l}</label><input class="inp" name="w_${k}" type="number" min="0" max="10" step="0.5" value="${s.weights[k]}"></div>`).join('')}
    <div class="fld"><label>Ambang gred Cemerlang (%)</label><input class="inp" name="t_cemerlang" type="number" value="${s.thresholds.cemerlang}"></div><div class="fld"><label>Ambang gred Baik (%)</label><input class="inp" name="t_baik" type="number" value="${s.thresholds.baik}"></div>
    <div class="fld"><label>Ambang gred Sederhana (%)</label><input class="inp" name="t_sederhana" type="number" value="${s.thresholds.sederhana}"></div><div class="fld"><label>Peringatan murajaah selepas (hari)</label><input class="inp" name="days" type="number" min="1" value="${s.murajaahDays}"></div>
    <div class="ferr" id="serr" hidden></div><div class="fld full" style="grid-column:1/-1"><button class="btn pri" type="submit">Simpan tetapan</button></div></form></div>
    <div class="card"><h2>Sandaran & perlindungan data</h2><p class="sub" style="margin-top:0">Semua data disimpan dalam pangkalan data pelayan (SQLite). Muat turun salinan sandaran secara berkala dan simpan di tempat selamat.</p><a class="btn pri" href="/api/admin/backup">${'⬇'} Muat turun sandaran pangkalan data</a>
    <button class="btn" data-act="srvBackup" style="margin-left:6px">Simpan sandaran di pelayan</button><p class="sub">Sandaran automatik harian disimpan di pelayan (simpan ${'14'} terkini). Ada ${bk.length} salinan${bk[0] ? ', terkini: ' + esc(bk[0].name) : ''}. Tetap muat turun salinan ke tempat lain; sandaran di pelayan yang sama tidak melindungi jika cakera rosak.</p>
    <p class="sub" style="margin-top:14px"><b>Pulihkan:</b> hentikan pelayan, kemudian jalankan <code>npm run restore -- fail-sandaran.db</code> dan mulakan semula. Salinan data semasa disimpan automatik sebelum diganti.</p></div></div>`,
    after() { $('#setForm').addEventListener('submit', async e => { e.preventDefault(); const f = e.target.elements, er = $('#serr'); er.hidden = true;
      try { await PUT('/settings', { weights: Object.fromEntries(RATE.map(([k]) => [k, f['w_' + k].value])), thresholds: { cemerlang: f.t_cemerlang.value, baik: f.t_baik.value, sederhana: f.t_sederhana.value }, murajaahDays: f.days.value }); META = await GET('/meta'); toast('Tetapan disimpan'); } catch (ex) { er.hidden = false; er.textContent = ex.message; } }); } }; };
PG.akaun = async () => { const me = (await GET('/me')).user; ME = me;
  return { title: 'Akaun Saya', html: `<div class="grid g2"><div class="card"><h2>Profil</h2><form id="meForm" class="bd" style="padding:0;display:grid;gap:12px;grid-template-columns:1fr">${fieldHTML({ k: 'full_name', label: 'Nama penuh' }, me)}${fieldHTML({ k: 'email', label: 'E-mel' }, me)}${fieldHTML({ k: 'phone', label: 'Telefon' }, me)}<div class="sub">Nama pengguna: <b>${esc(me.username)}</b> · Peranan: <b>${ROLE[me.role]}</b></div><div class="ferr" id="merr" hidden></div><button class="btn pri" type="submit">Simpan profil</button></form></div>
    <div class="card"><h2>Tukar kata laluan</h2><form id="pwForm2" class="bd" style="padding:0;display:grid;gap:12px;grid-template-columns:1fr">${fieldHTML({ k: 'cur', label: 'Kata laluan semasa', type: 'password' }, {})}${fieldHTML({ k: 'nw', label: 'Kata laluan baharu (min. 8 aksara)', type: 'password' }, {})}<div class="ferr" id="perr" hidden></div><button class="btn pri" type="submit">Tukar kata laluan</button></form></div></div>`,
    after() {
      $('#meForm').addEventListener('submit', async e => { e.preventDefault(); const f = e.target.elements, er = $('#merr'); er.hidden = true; try { await PUT('/me', { full_name: f.full_name.value, email: f.email.value, phone: f.phone.value }); ME.full_name = f.full_name.value; toast('Profil disimpan'); const n = $('.side-foot b'); if (n) n.textContent = ME.full_name; } catch (ex) { er.hidden = false; er.textContent = ex.message; } });
      $('#pwForm2').addEventListener('submit', async e => { e.preventDefault(); const f = e.target.elements, er = $('#perr'); er.hidden = true; try { await api('POST', '/password', { current: f.cur.value, next: f.nw.value }); toast('Kata laluan ditukar'); e.target.reset(); } catch (ex) { er.hidden = false; er.textContent = ex.message; } }); } }; };

/* ============================================================
   TINDAKAN (borang CRUD)
   ============================================================ */
const reload = (keep = true) => render(keep).then(refreshBadge);
async function sessionForm(studentId, id) {
  let sess = null, students = [];
  if (id) sess = await GET('/sessions/' + id); else students = studentId ? [] : await myStudents();
  const ratingsF = RATE.map(([k, l]) => ({ k: 'r_' + k, label: l + ' (1–5)', type: 'rating', req: 1 }));
  const v = sess ? { session_at: sess.session_at, type: sess.type, surah_no: sess.surah_no, ayat_from: sess.ayat_from, ayat_to: sess.ayat_to, status: sess.status, notes: sess.notes, ...Object.fromEntries(RATE.map(([k]) => ['r_' + k, sess.assessment ? sess.assessment[k] : ''])), a_notes: sess.assessment && sess.assessment.notes } : { session_at: nowLocal(), type: 'baharu', status: 'selesai', student_id: studentId || '' };
  const fields = [...(id || studentId ? [] : [{ k: 'student_id', label: 'Nama murid', type: 'select', blank: '— Pilih murid —', opts: students.map(s => [s.id, s.full_name]), req: 1, full: 1 }]),
    { k: 'session_at', label: 'Tarikh dan masa', type: 'datetime-local', req: 1 }, { k: 'type', label: "Jenis tasmi'", type: 'select', opts: [['baharu', 'Hafazan baharu'], ['murajaah', 'Murajaah']] },
    { k: 'surah_no', label: 'Surah', type: 'select', opts: META.surah.map(s => [s.no, surahLabel(s)]), req: 1, full: 1 }, { k: 'ayat_from', label: 'Ayat mula', type: 'number', min: 1, req: 1 }, { k: 'ayat_to', label: 'Ayat akhir', type: 'number', min: 1, req: 1 },
    { k: 'status', label: 'Status sesi', type: 'select', opts: Object.entries(SESS_STATUS) }, ...(id ? [] : [{ k: 'set_status', label: 'Kemas kini status surah (pilihan)', type: 'select', blank: '— Tiada perubahan —', opts: META.statuses.map(s => [s.k, s.l]), help: 'Status tidak berubah secara automatik. Pilih hanya jika anda mengesahkannya.' }]),
    ...ratingsF, { k: 'a_notes', label: 'Catatan penilaian', type: 'textarea', full: 1 }, { k: 'notes', label: 'Catatan guru', type: 'textarea', full: 1 }, ...(id ? [] : [{ k: 'errors', label: "Kesalahan tajwid dalam sesi ini (boleh lebih daripada satu)", type: 'errors', full: 1 }])];
  formModal({ title: id ? "Ubah sesi tasmi'" : "Sesi tasmi' baharu", fields, values: v,
    onSave: async x => { const body = { student_id: studentId || (sess && sess.student_id) || x.student_id, session_at: x.session_at, type: x.type, surah_no: x.surah_no, ayat_from: x.ayat_from, ayat_to: x.ayat_to, status: x.status, notes: x.notes, assessment: { ...Object.fromEntries(RATE.map(([k]) => [k, x['r_' + k]])), notes: x.a_notes } };
      if (!id) { body.errors = x.errors; if (x.set_status) body.set_status = x.set_status; await POST('/sessions', body); toast("Sesi tasmi' disimpan"); } else { await PUT('/sessions/' + id, body); toast('Sesi dikemas kini'); }
      await reload(); } });
}
async function errorForm(studentId, id) {
  let e = null, students = []; if (id) e = (await GET('/errors')).find(x => x.id == id); else if (!studentId) students = await myStudents();
  const sid = studentId || (e && e.student_id);
  formModal({ title: id ? 'Ubah kesalahan tajwid' : 'Tambah kesalahan tajwid', values: e || { error_date: todayS(), severity: 'Sederhana', fixed: 0 },
    fields: [...(sid ? [] : [{ k: 'student_id', label: 'Nama murid', type: 'select', blank: '— Pilih murid —', opts: students.map(s => [s.id, s.full_name]), req: 1, full: 1 }]), { k: 'surah_no', label: 'Nama surah', type: 'select', opts: META.surah.map(s => [s.no, surahLabel(s)]), req: 1 }, { k: 'ayat', label: 'Nombor ayat', req: 1, ph: 'cth: 5 atau 5-7' },
      { k: 'category', label: 'Jenis kesalahan', type: 'select', opts: META.categories, req: 1 }, { k: 'severity', label: 'Tahap kesalahan', type: 'select', opts: META.severities }, { k: 'error_date', label: 'Tarikh kesalahan', type: 'date', req: 1 }, { k: 'fixed', label: 'Status pembetulan', type: 'select', opts: [[0, 'Belum diperbaiki'], [1, 'Sudah diperbaiki']] },
      { k: 'description', label: 'Penerangan kesalahan', type: 'textarea', req: 1, full: 1 }, { k: 'correction_note', label: 'Catatan pembetulan', type: 'textarea', full: 1 }],
    onSave: async x => { const b = { ...x, student_id: sid || x.student_id, fixed: Number(x.fixed) }; if (id) await PUT('/errors/' + id, b); else await POST('/errors', b); toast('Rekod disimpan'); await reload(); } });
}
async function murForm(studentId, id, surah) {
  let m = null, students = []; if (id) m = (await GET('/murajaah')).find(x => x.id == id); else if (!studentId) students = await myStudents();
  const sid = studentId || (m && m.student_id), d7 = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  formModal({ title: id ? 'Ubah murajaah' : 'Rekod murajaah', values: m || { review_date: todayS(), repetitions: 1, next_date: d7(4), priority: 'normal', surah_no: surah || '' },
    fields: [...(sid ? [] : [{ k: 'student_id', label: 'Nama murid', type: 'select', blank: '— Pilih murid —', opts: students.map(s => [s.id, s.full_name]), req: 1, full: 1 }]), { k: 'surah_no', label: 'Surah diulang kaji', type: 'select', opts: META.surah.map(s => [s.no, surahLabel(s)]), req: 1, full: 1 }, { k: 'review_date', label: 'Tarikh murajaah', type: 'date', req: 1 }, { k: 'repetitions', label: 'Bilangan ulangan', type: 'number', min: 1, req: 1 },
      { k: 'fluency', label: 'Tahap kelancaran (1–5)', type: 'rating', req: 1 }, { k: 'next_date', label: 'Tarikh murajaah seterusnya', type: 'date', help: 'Dicadangkan mengikut kelancaran; boleh diubah.' }, { k: 'priority', label: 'Keutamaan (ditetapkan guru)', type: 'select', opts: [['normal', 'Biasa'], ['tinggi', 'Tinggi']] }, { k: 'weakness', label: 'Catatan kelemahan', type: 'textarea', full: 1 }],
    after: f => { f.addEventListener('click', ev => { if (ev.target.closest('.rate button') && !f.dataset.touched) { setTimeout(() => { const k = +f.elements.fluency.value || 3, d = new Date(f.elements.review_date.value || todayS()); d.setDate(d.getDate() + [0, 1, 1, 2, 4, 7, 14][k]); f.elements.next_date.value = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }, 0); } }); f.elements.next_date.addEventListener('input', () => f.dataset.touched = 1); },
    onSave: async x => { const b = { ...x, student_id: sid || x.student_id }; if (id) await PUT('/murajaah/' + id, b); else await POST('/murajaah', b); toast('Rekod murajaah disimpan'); if (PROF) PROF.mur = null; await reload(); } });
}
async function viewSession(id) {
  const x = await GET('/sessions/' + id), all = (await GET('/sessions', { student_id: x.student_id })).filter(s => s.assessment && s.id !== x.id && s.session_at < x.session_at), prev = all[0];
  infoModal(`<h3 style="margin:0 0 4px">Laporan tasmi' — ${esc(x.student_name)}</h3><div class="sub" style="margin-bottom:12px">${fmtDT(x.session_at)} · ${x.type === 'baharu' ? 'Hafazan baharu' : 'Murajaah'} · Guru: ${esc(x.teacher_name)}</div>
    <dl class="kv"><dt>Surah</dt><dd>${esc(x.surah_name)} ayat ${x.ayat_from}–${x.ayat_to}</dd><dt>Status sesi</dt><dd>${SESS_STATUS[x.status]}</dd><dt>Bilangan kesalahan</dt><dd>${x.errors.length}</dd><dt>Catatan guru</dt><dd>${esc(x.notes || '–')}</dd></dl>
    <h4 style="margin:16px 0 6px">Penilaian</h4>${x.assessment ? RATE.map(([k, l]) => `<div class="hb"><span class="t">${l}</span><div class="bar"><i style="width:${x.assessment[k] * 20}%"></i></div><b>${x.assessment[k]}/5</b></div>`).join('') + `<div style="margin-top:8px">Markah keseluruhan: ${gradeTag(x.assessment)}${prev ? ` <span class="sub">vs sesi terdahulu (${fmtD(prev.session_at)}): ${f1(prev.assessment.overall_pct)}% → <b style="color:${x.assessment.overall_pct >= prev.assessment.overall_pct ? 'var(--em)' : 'var(--red)'}">${x.assessment.overall_pct >= prev.assessment.overall_pct ? '▲' : '▼'} ${f1(Math.abs(x.assessment.overall_pct - prev.assessment.overall_pct))}</b></span>` : ''}</div>${x.assessment.notes ? `<div class="note" style="margin-top:6px">${esc(x.assessment.notes)}</div>` : ''}` : '–'}
    <h4 style="margin:16px 0 6px">Senarai kesalahan</h4>${x.errors.length ? x.errors.map(e => `<div style="padding:6px 0;border-bottom:1px solid #f0e9d9"><span class="tag ${TAHAPC[e.severity]}">${e.severity}</span> <b>${esc(e.category)}</b> · ayat ${esc(e.ayat)} · ${e.fixed ? '✓ diperbaiki' : 'belum diperbaiki'}<div class="sub">${esc(e.description)}${e.correction_note ? ' — ' + esc(e.correction_note) : ''}</div></div>`).join('') : '<div class="sub">Tiada kesalahan direkod.</div>'}`, { print: true });
}
async function surahDetail(no) {
  const row = PROF.prog.rows.find(r => r.surah_no === no), sid = PROF.s.id, [am, recs] = await Promise.all([GET(`/students/${sid}/ayat/${no}`), GET(`/students/${sid}/records`, { surah_no: no })]), w = canWrite();
  $('#modal').innerHTML = `<div class="back" data-act="modalbg"><div class="modal" role="dialog" aria-modal="true"><h3>${row.idx}. ${esc(row.name)} <span class="ar" style="float:right">${row.name_ar}</span></h3><div class="bd" style="display:block">
    <div>${pill(row.status)} <span class="sub">${row.ayat_count} ayat · ${row.error_count} kesalahan (${row.open_errors} belum diperbaiki)</span></div>
    <h4 style="margin:14px 0 4px">Peta ayat</h4><div class="ayat">${am.map.map((s, i) => `<i class="${s}" title="Ayat ${i + 1}: ${s}">${i + 1}</i>`).join('')}</div>${legend([{ l: 'Belum mula', c: '#e9dfc8' }, { l: 'Sedang menghafal', c: '#cfe3f5' }, { l: 'Sudah hafal', c: '#2e9e6b' }])}
    ${w ? `<h4 style="margin:16px 0 6px">Rekod ayat (pilih julat)</h4><div class="row" id="recForm" style="gap:8px"><input class="inp" id="rf" type="number" min="1" max="${row.ayat_count}" placeholder="Dari" style="width:80px"><input class="inp" id="rt" type="number" min="1" max="${row.ayat_count}" placeholder="Hingga" style="width:80px"><select class="inp" id="rs"><option value="hafal">Sudah hafal</option><option value="sedang">Sedang menghafal</option><option value="belum">Belum mula</option></select><button class="btn pri sm" data-act="addRec" data-no="${no}">Tambah</button></div><div class="ferr" id="rerr" hidden></div>` : ''}
    ${recs.length ? `<div style="margin-top:8px;max-height:130px;overflow:auto">${recs.map(r => `<div class="row" style="padding:3px 0;font-size:13px"><span class="sp">Ayat ${r.ayat_from}–${r.ayat_to}: <b>${r.status}</b> <span class="sub">${fmtD(r.record_date)} · ${esc(r.by_name || '')}</span></span>${w ? `<button class="btn sm ghost dng" data-act="delRec" data-id="${r.id}" data-no="${no}">${ico('trash', 14)}</button>` : ''}</div>`).join('')}</div>` : ''}
    <h4 style="margin:16px 0 6px">Status & catatan guru</h4>
    ${w ? `<div class="grid g2" style="gap:10px"><div class="fld"><label>Status hafazan</label><select class="inp" id="ps">${META.statuses.map(s => `<option value="${s.k}" ${s.k === row.status ? 'selected' : ''}>${s.l}</option>`).join('')}</select></div><div class="fld"><label>Tahap kelancaran (1–5)</label><select class="inp" id="pf"><option value="">–</option>${[1, 2, 3, 4, 5].map(n => `<option ${row.fluency === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="fld"><label>Tarikh mula</label><input class="inp" id="pd1" type="date" value="${row.start_date || ''}"></div><div class="fld"><label>Tarikh selesai</label><input class="inp" id="pd2" type="date" value="${row.finish_date || ''}"></div></div>
      <div class="fld" style="margin-top:10px"><label>Catatan guru</label><textarea id="pn">${esc(row.teacher_note || '')}</textarea></div><div class="ferr" id="perr" hidden></div>`
      : `<dl class="kv"><dt>Tarikh mula</dt><dd>${fmtD(row.start_date)}</dd><dt>Tarikh selesai</dt><dd>${fmtD(row.finish_date)}</dd><dt>Tasmi' terakhir</dt><dd>${fmtD(row.last_tasmi_date)}</dd><dt>Kelancaran</dt><dd>${row.fluency ? row.fluency + '/5' : '–'}</dd><dt>Catatan guru</dt><dd>${esc(row.teacher_note || '–')}</dd></dl>`}
    ${w ? `<div class="sub" style="margin-top:6px">Tasmi' terakhir: ${fmtD(row.last_tasmi_date)}</div>` : ''}</div><div class="ft"><button class="btn" data-act="close">Tutup</button>${w ? `<button class="btn pri" data-act="saveProg" data-no="${no}">Simpan status</button>` : ''}</div></div></div>`;
}
const PF = ['ps', 'pf', 'pd1', 'pd2', 'pn'];
const snapProg = () => PF.map(i => { const e = $('#' + i); return e ? [i, e.value] : null; }).filter(Boolean);
const restoreProg = k => k.forEach(([i, v]) => { const e = $('#' + i); if (e) e.value = v; });
const linkOpts = (list, k = 'full_name') => list.map(x => [x.id, x[k]]);
async function linkStudent(id) {
  const [teachers, parents, links, s] = await Promise.all([GET('/teachers'), GET('/parents'), GET(`/students/${id}/links`), GET('/students/' + id)]), rel = {}; links.parents.forEach(p => rel[p.parent_id] = p.relation);
  formModal({ title: `Guru & ibu bapa — ${s.full_name}`, values: { teacher_ids: links.teacher_ids, parent_ids: links.parents.map(p => p.parent_id), relation: 'Ibu/Bapa' }, fields: [{ k: 'teacher_ids', label: 'Guru yang bertanggungjawab', type: 'checks', opts: linkOpts(teachers.filter(t => t.active)), full: 1 }, { k: 'parent_ids', label: 'Akaun ibu bapa', type: 'checks', opts: linkOpts(parents.filter(p => p.active)), full: 1 }, { k: 'relation', label: 'Hubungan (untuk pautan baharu)', type: 'select', opts: ['Ibu/Bapa', 'Ibu', 'Bapa', 'Penjaga'] }],
    onSave: async x => { await PUT(`/students/${id}/teachers`, { teacher_ids: x.teacher_ids }); await PUT(`/students/${id}/parents`, { parents: x.parent_ids.map(pid => ({ parent_id: pid, relation: rel[pid] || x.relation })) }); toast('Pautan dikemas kini'); await reload(); } });
}
function resizePhoto(file) {
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const m = 240, k = Math.min(1, m / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', .85)); }; img.onerror = () => rej(new Error('Gambar tidak dapat dibaca')); img.src = u; });
}


/* ============================================================
   FASA 5: HARIAN, HEATMAP, LAPORAN, NOTIFIKASI
   ============================================================ */
const HC = { baharu: '#3aa86f', murajaah: '#c9a24b', kedua: '#0b5d43' }, HCN = '#ebe4d2', HL = { baharu: 'Hafazan baharu', murajaah: 'Murajaah', kedua: 'Hafazan + murajaah' };
ui.actYear = +todayS().slice(0, 4); ui.calM = todayS().slice(0, 7);
const sw = c => `<i style="display:inline-block;width:11px;height:11px;background:${c};border-radius:2px"></i>`;
function heatmap(days, year) {
  const c = 12, g = 3, start = new Date(year, 0, 1), off = (start.getDay() + 6) % 7, n = Math.round((new Date(year, 11, 31) - start) / 864e5) + 1, cols = Math.ceil((n + off) / 7), W = cols * (c + g) + 28, H = 7 * (c + g) + 20; let o = '';
  BULAN.forEach((b, m) => { const w = Math.floor((Math.round((new Date(year, m, 1) - start) / 864e5) + off) / 7); o += `<text x="${28 + w * (c + g)}" y="10" font-size="9" fill="#5d6d66">${b}</text>`; });
  ['Isn', 'Rab', 'Jum'].forEach((d, i) => o += `<text x="0" y="${16 + i * 2 * (c + g) + 10}" font-size="8" fill="#5d6d66">${d}</text>`);
  for (let i = 0; i < n; i++) { const d = new Date(year, 0, 1 + i), k = `${year}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, x = 28 + Math.floor((i + off) / 7) * (c + g), y = 16 + ((i + off) % 7) * (c + g), v = days[k]; o += `<rect x="${x}" y="${y}" width="${c}" height="${c}" rx="2" fill="${v ? HC[v.c] : HCN}"><title>${fmtD(k)}: ${v ? HL[v.c] + (v.t ? ` (${v.t} sesi tasmi')` : '') : 'Tiada aktiviti'}</title></rect>`; }
  return `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Peta aktiviti ${year}">${o}</svg></div><div class="row" style="gap:12px;font-size:12px;margin-top:6px"><span>${sw(HCN)} Tiada</span>${Object.keys(HC).map(k => `<span>${sw(HC[k])} ${HL[k]}</span>`).join('')}</div>`;
}
function monthCal(days, ym) {
  const [y, m] = ym.split('-').map(Number), off = (new Date(y, m - 1, 1).getDay() + 6) % 7, nd = new Date(y, m, 0).getDate(); let cells = ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'].map(d => `<div class="calh">${d}</div>`).join('') + '<div></div>'.repeat(off);
  for (let d = 1; d <= nd; d++) { const k = `${ym}-${p2(d)}`, v = days[k]; cells += `<div class="cald" ${canWrite() ? `data-act="newDay" data-date="${k}"` : ''} style="${v ? `background:${HC[v.c]};color:#fff` : ''}" title="${v ? HL[v.c] : 'Tiada aktiviti'}">${d}</div>`; }
  return `<div class="row"><button class="btn sm" data-act="calNav" data-d="-1" aria-label="Bulan sebelum">‹</button><b class="sp" style="text-align:center">${BULAN[m - 1]} ${y}</b><button class="btn sm" data-act="calNav" data-d="1" aria-label="Bulan seterusnya">›</button></div><div class="calg">${cells}</div>`;
}
async function loadAct() {
  const sid = PROF.s.id, el = $('#actbody'); if (!el) return;
  const [a, ds] = await Promise.all([GET(`/students/${sid}/activity`, { year: ui.actYear }), GET('/daily', { student_id: sid, from: ui.actYear + '-01-01', to: ui.actYear + '-12-31' })]); PROF.act = a; PROF.daily = ds;
  const st = a.stats, perM = BULAN.map((_, i) => Object.keys(a.days).filter(k => k.startsWith(`${a.year}-${p2(i + 1)}`)).length), w = canWrite();
  el.innerHTML = `<div class="grid g4">${stat(st.active_days, 'Hari aktif')}${stat(st.inactive_days, 'Hari tidak aktif')}${stat(st.longest_streak, 'Rentetan terpanjang (hari)')}${stat(st.current_streak, 'Rentetan semasa (hari)')}</div>
  <div class="card sec"><div class="row"><h2 style="margin:0">Peta aktiviti ${a.year}</h2><span class="sp"></span><button class="btn sm" data-act="actYear" data-d="-1">‹</button><button class="btn sm" data-act="actYear" data-d="1">›</button></div><div style="margin-top:10px">${heatmap(a.days, a.year)}</div><div class="sub" style="margin-top:8px">Sesi hafazan: <b>${st.hafazan_sessions}</b> · Sesi murajaah: <b>${st.murajaah_sessions}</b>. Sesi tasmi' dikira sebagai hafazan baharu atau murajaah mengikut jenisnya.</div></div>
  <div class="grid g2"><div class="card sec"><h2>Kalendar bulanan</h2><div id="calbox">${monthCal(a.days, ui.calM)}</div></div><div class="card sec"><h2>Konsistensi <small>hari aktif sebulan</small></h2>${barChart({ labels: BULAN, series: [{ name: 'Hari aktif', color: '#0f6b4f', values: perM }] })}</div></div>
  <div class="card sec"><div class="row"><h2 style="margin:0">Rekod harian <small>${ds.length}</small></h2><span class="sp"></span>${w ? `<button class="btn pri sm" data-act="newDay">${ico('plus', 15)} Rekod baharu</button>` : ''}</div><div style="margin-top:10px">${ds.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Tarikh</th><th>Hafazan</th><th>Murajaah</th><th>Minit</th><th>Catatan</th>${w ? '<th></th>' : ''}</tr></thead><tbody>${ds.map(d => `<tr><td>${fmtD(d.activity_date)}</td><td>${d.surah_no ? `${esc(d.surah_name)} ${d.ayat_from}–${d.ayat_to} (+${d.new_ayat})` : '–'}</td><td>${d.murajaah_surahs.length ? d.murajaah_surahs.map(n => esc(surahName(n))).join(', ') : '–'}</td><td>${d.minutes || '–'}</td><td>${esc(d.notes || '')}</td>${w ? `<td class="nw"><button class="btn sm" data-act="edit_day" data-id="${d.id}" aria-label="Ubah">${ico('edit', 14)}</button> <button class="btn sm" data-act="del_day" data-id="${d.id}" aria-label="Padam">${ico('trash', 14)}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : empty('Belum ada rekod harian bagi tahun ini.')}</div></div>`;
}
function dayForm(id, date) {
  const d = id ? PROF.daily.find(x => x.id == id) : null;
  formModal({ title: id ? 'Ubah rekod harian' : 'Rekod harian baharu', values: d || { activity_date: date || todayS() }, fields: [
    { k: 'activity_date', label: 'Tarikh', type: 'date', req: 1 }, { k: 'minutes', label: 'Tempoh (minit)', type: 'number', min: 0, max: 1440 },
    { k: 'surah_no', label: 'Hafazan baharu: surah', type: 'select', blank: '— Tiada hafazan baharu —', opts: META.surah.map(s => [s.no, surahLabel(s)]), full: 1 },
    { k: 'ayat_from', label: 'Dari ayat', type: 'number', min: 1 }, { k: 'ayat_to', label: 'Hingga ayat', type: 'number', min: 1 },
    { k: 'murajaah_surahs', label: 'Surah yang diulang kaji', type: 'checks', opts: META.surah.map(s => [s.no, s.name]), full: 1 }, { k: 'notes', label: 'Catatan', type: 'textarea', full: 1 }],
    onSave: async v => { v.student_id = PROF.s.id; if (id) await PUT('/daily/' + id, v); else await POST('/daily', v); toast('Rekod harian disimpan'); await loadAct(); } });
}
const RTYPES = [['hafazan', 'Hafazan individu'], ['tasmi', "Tasmi'"], ['tajwid', 'Kesalahan tajwid'], ['murajaah', 'Murajaah'], ['penilaian', 'Penilaian'], ['bulanan', 'Perkembangan bulanan'], ['guru', 'Prestasi guru'], ['kelas', 'Prestasi kelas']];
ui.rep = { type: 'hafazan', month: todayS().slice(0, 7), class_id: '', teacher_id: '', student_id: '' };
PG.laporan = async () => {
  const [cl, tc, st] = await Promise.all([GET('/classes'), GET('/teachers'), GET('/students', { active: '1' })]), r = ui.rep, o = (a, v, b) => `<select class="inp" data-lap="${v}">${b != null ? `<option value="">${b}</option>` : ''}${a.map(([k, l]) => `<option value="${esc(k)}" ${String(r[v]) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return { title: 'Laporan', html: `<div class="card noprint"><div class="row" style="align-items:flex-end;gap:10px"><div class="fld"><label>Jenis laporan</label>${o(RTYPES, 'type')}</div><div class="fld"><label>Bulan</label><input class="inp" type="month" data-lap="month" value="${r.month}"></div><div class="fld"><label>Kelas</label>${o(cl.map(c => [c.id, c.name]), 'class_id', 'Semua')}</div><div class="fld"><label>Guru</label>${o(tc.map(c => [c.id, c.full_name]), 'teacher_id', 'Semua')}</div><div class="fld"><label>Murid</label>${o(st.map(c => [c.id, c.full_name]), 'student_id', 'Semua')}</div></div>
    <div class="row" style="margin-top:10px"><a class="btn sm" id="lx" href="#">Muat turun Excel</a><a class="btn sm" id="lp" href="#">Muat turun PDF</a><button class="btn sm" data-act="printModal2">Cetak</button></div></div><div id="lapbody" class="card sec">${empty('Memuatkan…')}</div>`, after: loadLap };
};
async function loadLap() {
  const r = ui.rep, q = { month: r.month, class_id: r.class_id, teacher_id: r.teacher_id, student_id: r.student_id }, el = $('#lapbody'); if (!el) return;
  const t = await GET('/reports/' + r.type, q); el.innerHTML = `<h2>${esc(t.title)} <small>${t.rows.length} baris</small></h2>${t.rows.length ? `<div class="tw"><table class="tbl"><thead><tr>${t.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(x => `<tr>${x.map(v => `<td>${esc(v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('Tiada data untuk penapis ini.')}`;
  $('#lx').href = '/api/reports/' + r.type + qs({ ...q, format: 'xlsx' }); $('#lp').href = '/api/reports/' + r.type + qs({ ...q, format: 'pdf' });
}
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.lap; if (k) { ui.rep[k] = e.target.value; loadLap(); } });
PG.notifikasi = async () => {
  const n = await GET('/notifications'); return { title: 'Notifikasi', html: `<div class="card"><div class="row"><h2 style="margin:0">Notifikasi <small>${n.filter(x => !x.is_read).length} belum dibaca</small></h2><span class="sp"></span><button class="btn sm" data-act="readAll">Tandakan semua dibaca</button></div><div style="margin-top:8px">${n.length ? n.map(x => `<div style="padding:9px 0;border-bottom:1px solid #f0e9d9;${x.is_read ? 'opacity:.65' : 'font-weight:600'}">${x.link ? `<a href="${esc(x.link)}">${esc(x.title)}</a>` : esc(x.title)}<div class="sub" style="font-weight:400">${esc(x.body || '')} · ${fmtDT(x.created_at)}</div></div>`).join('') : empty('Tiada notifikasi.')}</div></div>` };
};


/* ---------- NOTA & BAHAN ---------- */
const sizeS = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
PG.nota = async () => {
  const n = await GET('/notes'), w = canWrite(); PG.nota.cache = n;
  return { title: 'Nota & bahan', html: `<div class="card"><div class="row"><h2 style="margin:0">Nota & bahan <small>${n.length}</small></h2><span class="sp"></span>${w ? `<button class="btn pri sm" data-act="newNote">${ico('plus', 15)} Nota baharu</button>` : ''}</div><div style="margin-top:8px">${n.length ? n.map(x => `<div style="padding:11px 0;border-bottom:1px solid #f0e9d9"><div class="row" style="flex-wrap:nowrap"><div class="sp" style="min-width:0"><b>${esc(x.title)}</b> <span class="tag ${x.student_id ? 's' : 'r'}">${x.student_id ? esc(x.student_name) : 'Semua murid'}</span>${x.body ? `<div style="white-space:pre-wrap;margin-top:4px">${esc(x.body)}</div>` : ''}${x.file_name ? `<div style="margin-top:6px"><a class="btn sm" href="/api/notes/${x.id}/file" download>⬇ ${esc(x.file_name)} (${sizeS(x.file_size)})</a></div>` : ''}<div class="sub">${esc(x.by_name || '')} · ${fmtDT(x.created_at)}</div></div>${w && (isAdmin() || x.student_id) ? `<div class="nw"><button class="btn sm" data-act="edit_note" data-id="${x.id}" aria-label="Ubah">${ico('edit', 14)}</button> <button class="btn sm" data-act="del_note" data-id="${x.id}" aria-label="Padam">${ico('trash', 14)}</button></div>` : ''}</div></div>`).join('') : empty('Belum ada nota.')}</div></div>` };
};
const fileB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('Gagal membaca fail')); r.readAsDataURL(f); });
async function noteForm(id) {
  const old = id ? PG.nota.cache.find(x => x.id == id) : null, st = old ? [] : await myStudents();
  formModal({ title: old ? 'Ubah nota' : 'Nota baharu', values: old || {}, fields: [
    ...(old ? [] : [{ k: 'student_id', label: 'Untuk murid', type: 'select', blank: isAdmin() ? 'Semua murid (nota umum)' : '— Pilih murid —', opts: st.map(s => [s.id, s.full_name]), req: !isAdmin(), full: 1 }]),
    { k: 'title', label: 'Tajuk', req: 1, full: 1 }, { k: 'body', label: 'Kandungan', type: 'textarea', full: 1 },
    ...(old ? [] : [{ k: 'file', label: 'Lampiran (pilihan)', type: 'file', full: 1, help: 'PDF, PNG, JPG, TXT, DOCX, XLSX, PPTX. Maksimum 5 MB.' }])],
    onSave: async v => {
      if (old) await PUT('/notes/' + id, { title: v.title, body: v.body });
      else { const fe = $('#f_file'), f = fe && fe.files[0]; if (f && f.size > 5242880) throw new Error('Fail melebihi 5 MB'); await POST('/notes', { student_id: v.student_id, title: v.title, body: v.body, file: f ? { name: f.name, data: await fileB64(f) } : null }); }
      toast('Nota disimpan'); render(true);
    } });
}

const ACT = {
  newNote() { return noteForm(); }, edit_note(el) { return noteForm(el.dataset.id); },
  del_note(el) { confirmBox('Padam nota ini (termasuk lampiran)?', async () => { await DEL('/notes/' + el.dataset.id); toast('Nota dipadam'); render(true); }); },
  async srvBackup() { await POST('/admin/backups'); toast('Sandaran disimpan'); render(true); },
  newDay(el) { return dayForm(null, el && el.dataset.date); }, edit_day(el) { return dayForm(el.dataset.id); },
  del_day(el) { confirmBox('Padam rekod harian ini?', async () => { await DEL('/daily/' + el.dataset.id); toast('Rekod dipadam'); await loadAct(); }); },
  actYear(el) { ui.actYear += +el.dataset.d; ui.calM = ui.actYear + ui.calM.slice(4); return loadAct(); },
  calNav(el) { const [y, m] = ui.calM.split('-').map(Number), d = new Date(y, m - 1 + +el.dataset.d, 1); ui.calM = d.getFullYear() + '-' + p2(d.getMonth() + 1); $('#calbox').innerHTML = monthCal(PROF.act.days, ui.calM); },
  printModal2() { window.print(); },
  async readAll() { await POST('/notifications/read', { all: true }); refreshBadge(); render(true); },
  menu() { document.body.classList.toggle('open'); },
  close() { closeModal(); },
  modalbg(el, e) { if (e.target === el) closeModal(); },
  async logout() { try { await POST('/logout'); } catch { /* abai */ } ME = null; META = null; PROF = null; ui.tab = 'surah'; ui.repMonth = null; location.hash = ''; showLogin(); },
  rate(el) { const wrap = el.parentElement, v = +el.dataset.v; wrap.previousElementSibling.value = v; $$('button', wrap).forEach((b, i) => b.classList.toggle('on', i < v)); },
  addErrRow() { $('#errrows').insertAdjacentHTML('beforeend', errRowHTML()); },
  delErrRow(el) { el.closest('.errrow').remove(); },
  period(el) { ui.period = el.dataset.p; return render(true); },
  tab(el) { ui.tab = el.dataset.t; $$('.tabs button').forEach(b => b.classList.toggle('on', b === el)); $('#tabbody').innerHTML = tabBody(); if (ui.tab === 'mur' && !PROF.mur) return loadMur(); if (ui.tab === 'harian') return loadAct(); if (ui.tab === 'laporan') return loadReport(); if (ui.tab === 'sejarah') return loadHistory(); },
  goStudent(el) { location.hash = 'murid-' + el.dataset.id; },
  goMur(el) { ui.tab = 'mur'; location.hash = 'murid-' + el.dataset.id; },
  printModal() { document.body.classList.add('print-modal'); window.print(); setTimeout(() => document.body.classList.remove('print-modal'), 500); },
  async notif() { const n = await GET('/notifications'); infoModal(`<h3 style="margin:0 0 10px">Notifikasi</h3>${n.length ? n.map(x => `<div style="padding:8px 0;border-bottom:1px solid #f0e9d9;${x.is_read ? 'opacity:.6' : ''}"><b>${esc(x.title)}</b><div>${esc(x.body || '')}</div><div class="sub">${fmtTS(x.created_at)}${x.link ? ` · <a href="${esc(x.link)}" data-act="close">Buka</a>` : ''}</div></div>`).join('') : empty('Tiada notifikasi.')}`); await POST('/notifications/read'); refreshBadge(); },
  /* murid */
  async newStudent() { const classes = await GET('/classes'); formModal({ title: 'Daftar murid baharu', fields: studentFormFields(classes), onSave: async v => { await POST('/students', v); toast('Murid didaftarkan'); await reload(); } }); },
  async editStudent(el) { const [s, classes] = await Promise.all([GET('/students/' + el.dataset.id), GET('/classes')]); formModal({ title: 'Ubah maklumat murid', values: s, fields: studentFormFields(classes), onSave: async v => { await PUT('/students/' + s.id, v); toast('Maklumat dikemas kini'); await reload(); } }); },
  linkStudent(el) { return linkStudent(el.dataset.id); },
  toggleStudent(el) { return PATCH(`/students/${el.dataset.id}/active`, { active: el.dataset.a === '1' }).then(() => reload()); },
  delStudent(el) { confirmBox(`Padam murid <b>${esc(el.dataset.n)}</b> dan <b>semua rekod hafazannya</b> (sesi tasmi', kesalahan, murajaah)? Tindakan ini tidak boleh dibuat asal. Pertimbangkan "nyahaktif" sebagai ganti.`, async () => { await DEL('/students/' + el.dataset.id); toast('Murid dipadam'); if (CUR.p === 'profile') location.hash = 'murid'; else await reload(); }); },
  async photo(el) { const id = el.dataset.id; $('#modal').innerHTML = `<div class="back" data-act="modalbg"><div class="modal sm"><h3>Gambar murid</h3><div class="bd" style="display:block"><input type="file" id="phf" accept="image/jpeg,image/png,image/webp"><div class="ferr" id="perr" hidden></div></div><div class="ft"><button class="btn dng" data-act="rmPhoto" data-id="${id}">Buang gambar</button><button class="btn" data-act="close">Batal</button><button class="btn pri" data-act="savePhoto" data-id="${id}">Simpan</button></div></div></div>`; },
  async savePhoto(el) { const f = $('#phf').files[0], er = $('#perr'); if (!f) { er.hidden = false; er.textContent = 'Pilih gambar dahulu'; return; } try { await PUT(`/students/${el.dataset.id}/photo`, { data: await resizePhoto(f) }); closeModal(); toast('Gambar disimpan'); await reload(); } catch (e) { er.hidden = false; er.textContent = e.message; } },
  async rmPhoto(el) { await DEL(`/students/${el.dataset.id}/photo`); closeModal(); await reload(); },
  /* surah */
  surahDetail(el) { return surahDetail(+el.dataset.no); },
  async saveProg(el) { const no = +el.dataset.no, er = $('#perr'); er.hidden = true; try { await PUT(`/students/${PROF.s.id}/progress/${no}`, { status: $('#ps').value, fluency: $('#pf').value, start_date: $('#pd1').value, finish_date: $('#pd2').value, teacher_note: $('#pn').value }); closeModal(); toast('Status dikemas kini'); await reload(); } catch (e) { er.hidden = false; er.textContent = e.message; } },
  async addRec(el) { const er = $('#rerr'); er.hidden = true; try { const keep = snapProg(); await POST(`/students/${PROF.s.id}/records`, { surah_no: +el.dataset.no, ayat_from: $('#rf').value, ayat_to: $('#rt').value, status: $('#rs').value }); await reload(); await surahDetail(+el.dataset.no); restoreProg(keep); } catch (e) { er.hidden = false; er.textContent = e.message; } },
  async delRec(el) { const keep = snapProg(); await DEL('/records/' + el.dataset.id); await reload(); await surahDetail(+el.dataset.no); restoreProg(keep); },
  /* sesi / kesalahan / murajaah */
  newSession(el) { return sessionForm(el.dataset.sid ? +el.dataset.sid : null); }, edit_sess(el) { return sessionForm(null, el.dataset.id); }, viewSession(el) { return viewSession(el.dataset.id); },
  del_sess(el) { confirmBox("Padam sesi tasmi' ini bersama penilaiannya? (Kesalahan yang direkod dalam sesi kekal sebagai rekod kesalahan.)", async () => { await DEL('/sessions/' + el.dataset.id); toast('Sesi dipadam'); await reload(); }); },
  newError(el) { return errorForm(el.dataset.sid ? +el.dataset.sid : null); }, edit_err(el) { return errorForm(null, el.dataset.id); },
  del_err(el) { confirmBox('Padam rekod kesalahan ini?', async () => { await DEL('/errors/' + el.dataset.id); toast('Rekod dipadam'); await reload(); }); },
  async fixErr(el) { await PATCH(`/errors/${el.dataset.id}/fixed`, { fixed: el.dataset.f === '1' }); await reload(); },
  newMur(el) { return murForm(el.dataset.sid ? +el.dataset.sid : null, null, el.dataset.surah ? +el.dataset.surah : null); }, edit_mur(el) { return murForm(null, el.dataset.id); },
  del_mur(el) { confirmBox('Padam rekod murajaah ini?', async () => { await DEL('/murajaah/' + el.dataset.id); toast('Rekod dipadam'); if (PROF) PROF.mur = null; await reload(); }); },
  /* guru & ibu bapa */
  newUser(el) { const T = el.dataset.role === 'teacher'; formModal({ title: T ? 'Daftar guru' : 'Daftar ibu bapa', fields: [{ k: 'full_name', label: 'Nama penuh', req: 1, full: 1 }, { k: 'username', label: 'Nama pengguna (log masuk)', req: 1, help: '3–32 aksara: huruf, nombor, . _ -' }, ...(T ? [{ k: 'staff_no', label: 'No. staf' }] : []), { k: 'email', label: 'E-mel', type: 'email' }, { k: 'phone', label: 'Telefon' }, { k: 'notes', label: 'Catatan', type: 'textarea', full: 1 }],
    onSave: async v => { const r = await POST(T ? '/teachers' : '/parents', v); await reload(); setTimeout(() => tmpPassModal(v.full_name, r.username, r.temp_password), 0); } }); },
  async editUser(el) { const T = el.dataset.role === 'teacher', u = (await GET(T ? '/teachers' : '/parents')).find(x => x.id == el.dataset.id); formModal({ title: 'Ubah maklumat', values: u, fields: [{ k: 'full_name', label: 'Nama penuh', req: 1, full: 1 }, ...(T ? [{ k: 'staff_no', label: 'No. staf' }] : []), { k: 'email', label: 'E-mel', type: 'email' }, { k: 'phone', label: 'Telefon' }, { k: 'notes', label: 'Catatan', type: 'textarea', full: 1 }], onSave: async v => { await PUT((T ? '/teachers/' : '/parents/') + u.id, v); toast('Dikemas kini'); await reload(); } }); },
  resetPw(el) { confirmBox(`Set semula kata laluan <b>${esc(el.dataset.n)}</b>? Semua sesi aktif pengguna ini akan ditamatkan.`, async () => { const r = await POST(`/users/${el.dataset.id}/reset-password`); tmpPassModal(el.dataset.n, el.dataset.u, r.temp_password); }, 'Set semula'); },
  toggleUser(el) { return PATCH(`/users/${el.dataset.id}/active`, { active: el.dataset.a === '1' }).then(() => reload()).catch(e => toast(e.message, true)); },
  async linkUser(el) { const T = el.dataset.role === 'teacher', id = el.dataset.id, [stu, cur] = await Promise.all([GET('/students'), GET(`/${T ? 'teachers' : 'parents'}/${id}/students`)]);
    formModal({ title: T ? 'Murid di bawah jagaan guru' : 'Anak yang dipautkan', values: { ids: cur.map(x => T ? x : x.student_id), relation: 'Ibu/Bapa' }, fields: [{ k: 'ids', label: 'Pilih murid', type: 'checks', opts: stu.map(s => [s.id, `${s.full_name} (${s.reg_no})`]), full: 1 }, ...(T ? [] : [{ k: 'relation', label: 'Hubungan', type: 'select', opts: ['Ibu/Bapa', 'Ibu', 'Bapa', 'Penjaga'] }])],
      onSave: async v => { await PUT(`/${T ? 'teachers' : 'parents'}/${id}/students`, { student_ids: v.ids, relation: v.relation }); toast('Dikemas kini'); await reload(); } }); },
  /* kelas */
  async newClass() { const t = await GET('/teachers'); formModal({ title: 'Kelas baharu', fields: [{ k: 'name', label: 'Nama kelas', req: 1 }, { k: 'year', label: 'Tahun', type: 'number' }, { k: 'teacher_id', label: 'Guru kelas', type: 'select', blank: '— Belum ditetapkan —', opts: linkOpts(t.filter(x => x.active)), full: 1 }], onSave: async v => { await POST('/classes', v); toast('Kelas dicipta'); await reload(); } }); },
  async editClass(el) { const [t, cl] = await Promise.all([GET('/teachers'), GET('/classes')]), c = cl.find(x => x.id == el.dataset.id); formModal({ title: 'Ubah kelas', values: c, fields: [{ k: 'name', label: 'Nama kelas', req: 1 }, { k: 'year', label: 'Tahun', type: 'number' }, { k: 'teacher_id', label: 'Guru kelas', type: 'select', blank: '— Belum ditetapkan —', opts: linkOpts(t.filter(x => x.active)), full: 1 }], onSave: async v => { await PUT('/classes/' + c.id, v); toast('Kelas dikemas kini'); await reload(); } }); },
  delClass(el) { confirmBox(`Padam kelas <b>${esc(el.dataset.n)}</b>? Murid dalam kelas ini tidak dipadam; mereka akan menjadi "tiada kelas".`, async () => { await DEL('/classes/' + el.dataset.id); toast('Kelas dipadam'); await reload(); }); },
  async classMembers(el) { const id = el.dataset.id, stu = await GET('/students'); formModal({ title: `Murid kelas ${el.dataset.n}`, values: { ids: stu.filter(s => s.class_id == id).map(s => s.id) }, fields: [{ k: 'ids', label: 'Tambah / keluarkan murid (murid yang dipilih akan berada dalam kelas ini)', type: 'checks', opts: stu.map(s => [s.id, `${s.full_name}${s.class_name && s.class_id != id ? ' — kini: ' + s.class_name : ''}`]), full: 1 }], onSave: async v => { await PUT(`/classes/${id}/students`, { student_ids: v.ids }); toast('Murid kelas dikemas kini'); await reload(); } }); },
  assignClass(el) { confirmBox('Tugaskan guru kelas kepada semua murid dalam kelas ini?', async () => { const r = await POST(`/classes/${el.dataset.id}/assign-teacher`); toast(`${r.count} murid ditugaskan`); }, 'Tugaskan'); },
  async saveReport() { const er = $('#rerr2'); er.hidden = true; try { await PUT(`/students/${PROF.s.id}/report`, { month: ui.repMonth, teacher_comment: $('#rc').value, next_target: $('#rt2').value }); toast('Ulasan disimpan'); await loadReport(); } catch (e) { er.hidden = false; er.textContent = e.message; } },
  async auditMore() { const a = await auditList(true); $('#auditUl').insertAdjacentHTML('beforeend', a.html); if (!a.more) $('[data-act=auditMore]').remove(); },
};
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (el && ACT[el.dataset.act]) { if (el.tagName === 'A' && el.dataset.act !== 'close') e.preventDefault(); try { await ACT[el.dataset.act](el, e); } catch (ex) { toast(ex.message, true); } }
  if (document.body.classList.contains('open') && !e.target.closest('#side') && !e.target.closest('#menuBtn')) document.body.classList.remove('open');
  if (e.target.closest('#nav a')) document.body.classList.remove('open');
});
let tmr;
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.f && el.type === 'search') { const [a, b] = el.dataset.f.split('.'); ui.f[a][b] = el.value; clearTimeout(tmr); tmr = setTimeout(async () => { const w = $('#listwrap'), pg = PG[CUR.p]; if (w && pg && pg.list) w.innerHTML = await pg.list(); }, 250); }
  if (el.hasAttribute('data-act-filter')) { const q = el.value.toLowerCase(); $$('.checks label', el.parentElement).forEach(l => l.style.display = l.dataset.t.includes(q) ? '' : 'none'); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.f && el.type !== 'search') { const [a, b] = el.dataset.f.split('.'); ui.f[a][b] = el.value; render(true); }
  if (el.dataset.rep) { ui.repMonth = el.value; loadReport(); }
  if (el.dataset.hist) {
    const k = el.dataset.hist, h = ui.hist;
    if (k === 'from' || k === 'to') h[k] = el.value || h[k];
    else { const yel = $('[data-hist=year]'), mel = $('[data-hist=month]'), y = yel.value, m = mel.value; if (y) { if (m) { const last = new Date(+y, +m, 0).getDate(); h.from = `${y}-${p2(m)}-01`; h.to = `${y}-${p2(m)}-${p2(last)}`; } else { h.from = y + '-01-01'; h.to = y + '-12-31'; } } }
    loadHistory();
  }
  if (el.dataset.sort) { ui.sortPct = el.value === 'pct'; render(true); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
window.addEventListener('hashchange', () => { closeModal(); if (ME && META) render(); });
const mq = window.matchMedia('(max-width:900px)'); const setMenu = () => { const b = $('#menuBtn'); if (b) b.style.display = mq.matches ? 'inline-flex' : 'none'; }; mq.addEventListener('change', setMenu); new MutationObserver(setMenu).observe(document.body, { childList: true, subtree: true });

(async function boot() { try { const r = await GET('/me'); ME = r.user; if (ME.must_change_password) return showChangePassword(true); await start(); } catch { showLogin(); } })();
