'use strict';
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'spha.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS roles (role TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL REFERENCES roles(role),
  full_name TEXT NOT NULL,
  email TEXT, phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS teachers (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, staff_no TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS parents (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, notes TEXT);
CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  year INTEGER, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reg_no TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  dob TEXT, gender TEXT CHECK (gender IN ('L','P')),
  class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  target_surahs INTEGER,
  notes TEXT, photo TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS parent_students (
  parent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  relation TEXT, PRIMARY KEY (parent_id, student_id)
);
CREATE TABLE IF NOT EXISTS teacher_students (
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (teacher_id, student_id)
);
CREATE TABLE IF NOT EXISTS surah (
  no INTEGER PRIMARY KEY, idx INTEGER NOT NULL UNIQUE, name TEXT NOT NULL, name_ar TEXT NOT NULL, ayat_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memorization_progress (
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  surah_no INTEGER NOT NULL REFERENCES surah(no),
  status TEXT NOT NULL DEFAULT 'belum' CHECK (status IN ('belum','sedang','hafal','lancar','baiki','ulang')),
  start_date TEXT, finish_date TEXT, last_tasmi_date TEXT,
  fluency INTEGER CHECK (fluency BETWEEN 1 AND 5),
  teacher_note TEXT,
  updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (student_id, surah_no)
);
CREATE TABLE IF NOT EXISTS memorization_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  surah_no INTEGER NOT NULL REFERENCES surah(no),
  ayat_from INTEGER NOT NULL, ayat_to INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('belum','sedang','hafal')),
  record_date TEXT NOT NULL, recorded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (ayat_from >= 1 AND ayat_to >= ayat_from)
);
CREATE TABLE IF NOT EXISTS tasmi_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  session_at TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('baharu','murajaah')),
  surah_no INTEGER NOT NULL REFERENCES surah(no),
  ayat_from INTEGER NOT NULL, ayat_to INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'selesai' CHECK (status IN ('selesai','perlu_ulang','tidak_selesai')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (ayat_from >= 1 AND ayat_to >= ayat_from)
);
CREATE INDEX IF NOT EXISTS ix_sess_student ON tasmi_sessions(student_id, session_at);
CREATE TABLE IF NOT EXISTS assessments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL UNIQUE REFERENCES tasmi_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  lancar INTEGER NOT NULL CHECK (lancar BETWEEN 1 AND 5),
  tepat INTEGER NOT NULL CHECK (tepat BETWEEN 1 AND 5),
  tajwid INTEGER NOT NULL CHECK (tajwid BETWEEN 1 AND 5),
  makhraj INTEGER NOT NULL CHECK (makhraj BETWEEN 1 AND 5),
  tanpa INTEGER NOT NULL CHECK (tanpa BETWEEN 1 AND 5),
  notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tajwid_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  session_id INTEGER REFERENCES tasmi_sessions(id) ON DELETE SET NULL,
  surah_no INTEGER NOT NULL REFERENCES surah(no),
  ayat TEXT NOT NULL,
  category TEXT NOT NULL, description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('Ringan','Sederhana','Serius')),
  error_date TEXT NOT NULL, correction_note TEXT,
  fixed INTEGER NOT NULL DEFAULT 0, fixed_at TEXT,
  recorded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_err_student ON tajwid_errors(student_id, fixed);
CREATE TABLE IF NOT EXISTS murajaah_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  surah_no INTEGER NOT NULL REFERENCES surah(no),
  review_date TEXT NOT NULL,
  repetitions INTEGER NOT NULL DEFAULT 1 CHECK (repetitions >= 1),
  fluency INTEGER NOT NULL CHECK (fluency BETWEEN 1 AND 5),
  weakness TEXT, next_date TEXT,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','tinggi')),
  recorded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_mur_student ON murajaah_records(student_id, surah_no, review_date);
CREATE TABLE IF NOT EXISTS daily_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  activity_date TEXT NOT NULL, surah_no INTEGER REFERENCES surah(no),
  ayat_from INTEGER, ayat_to INTEGER, new_ayat INTEGER NOT NULL DEFAULT 0,
  minutes INTEGER NOT NULL DEFAULT 0, murajaah_surahs TEXT, notes TEXT,
  recorded_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, body TEXT, link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS monthly_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  month TEXT NOT NULL, data TEXT NOT NULL, teacher_comment TEXT, next_target TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (student_id, month)
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT,
  file_name TEXT, file_mime TEXT, file_size INTEGER, file_data BLOB,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  user_id INTEGER, user_name TEXT, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT,
  summary TEXT, before_json TEXT, after_json TEXT
);
CREATE INDEX IF NOT EXISTS ix_audit_ts ON audit_logs(id DESC);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

const SURAH = [
[78,"An-Naba'","النبأ",40],[79,"An-Nazi'at","النازعات",46],[80,"'Abasa","عبس",42],[81,"At-Takwir","التكوير",29],
[82,"Al-Infitar","الانفطار",19],[83,"Al-Mutaffifin","المطففين",36],[84,"Al-Inshiqaq","الانشقاق",25],[85,"Al-Buruj","البروج",22],
[86,"At-Tariq","الطارق",17],[87,"Al-A'la","الأعلى",19],[88,"Al-Ghashiyah","الغاشية",26],[89,"Al-Fajr","الفجر",30],
[90,"Al-Balad","البلد",20],[91,"Ash-Shams","الشمس",15],[92,"Al-Lail","الليل",21],[93,"Ad-Duha","الضحى",11],
[94,"Ash-Sharh","الشرح",8],[95,"At-Tin","التين",8],[96,"Al-'Alaq","العلق",19],[97,"Al-Qadr","القدر",5],
[98,"Al-Bayyinah","البينة",8],[99,"Az-Zalzalah","الزلزلة",8],[100,"Al-'Adiyat","العاديات",11],[101,"Al-Qari'ah","القارعة",11],
[102,"At-Takathur","التكاثر",8],[103,"Al-'Asr","العصر",3],[104,"Al-Humazah","الهمزة",9],[105,"Al-Fil","الفيل",5],
[106,"Quraysh","قريش",4],[107,"Al-Ma'un","الماعون",7],[108,"Al-Kawthar","الكوثر",3],[109,"Al-Kafirun","الكافرون",6],
[110,"An-Nasr","النصر",3],[111,"Al-Masad","المسد",5],[112,"Al-Ikhlas","الإخلاص",4],[113,"Al-Falaq","الفلق",5],[114,"An-Nas","الناس",6]];

const seed = db.transaction(() => {
  const ir = db.prepare('INSERT OR IGNORE INTO roles(role,description) VALUES (?,?)');
  ir.run('admin', 'Pentadbir'); ir.run('teacher', 'Guru'); ir.run('parent', 'Ibu bapa');
  const is = db.prepare('INSERT OR IGNORE INTO surah(no,idx,name,name_ar,ayat_count) VALUES (?,?,?,?,?)');
  SURAH.forEach(([no, name, ar, ay], i) => is.run(no, i + 1, name, ar, ay));
  const ist = db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)');
  ist.run('assessment_weights', JSON.stringify({ lancar: 1, tepat: 1, tajwid: 1, makhraj: 1, tanpa: 1 }));
  ist.run('grade_thresholds', JSON.stringify({ cemerlang: 85, baik: 70, sederhana: 50 }));
  ist.run('murajaah_threshold_days', '14');
});
seed();

module.exports = db;
