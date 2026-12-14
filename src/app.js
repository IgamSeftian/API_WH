const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const { pool } = require('./db');

const app = express();

app.disable('x-powered-by');
if (config.trustProxy !== false) app.set('trust proxy', config.trustProxy);

// Header keamanan dasar untuk halaman web dan respons API.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; "
      + "style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; "
      + "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  });
  next();
});

// CORS hanya untuk origin yang didaftarkan di CORS_ORIGINS. APK (bukan browser) dan
// halaman web dari server ini sendiri tidak membutuhkan CORS.
if (config.corsOrigins.length) {
  app.use(cors({
    origin: config.corsOrigins.includes('*') ? '*' : config.corsOrigins,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Token', 'Accept'],
  }));
}
// verify menyimpan body mentahan agar bisa dicatat ke TraceLog apa adanya.
app.use(express.json({
  limit: config.bodyLimit,
  verify: (req, res, buf) => { req.rawBody = buf; },
}));
// Form login halaman web (application/x-www-form-urlencoded).
app.use(express.urlencoded({ extended: false }));

// --- Sesi login halaman web (cookie) ---
// Token sesi disimpan di memori; restart server membuat semua sesi harus login ulang.
const SESSION_COOKIE = 'scanwh_session';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const sessions = new Map();

// Hak akses level user: 1 = Full Akses, 2 = Full Akses tanpa menu User,
// 5 = hanya lihat (view) tanpa menu User.
const LEVEL_LABELS = { 1: 'Full Akses', 2: 'Full Akses (tanpa Menu User)', 5: 'Hanya View (tanpa Menu User)' };
const LEVEL_VALUES = Object.keys(LEVEL_LABELS).map(Number);

function parseCookies(header) {
  const result = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

function getSession(req) {
  const token = parseCookies(req.get('cookie'))[SESSION_COOKIE];
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

// Atribut Secure ditambahkan saat request lewat HTTPS (req.secure butuh TRUST_PROXY di balik nginx).
function cookieFlags(req) {
  return `Path=/; HttpOnly; SameSite=Lax${req.secure ? '; Secure' : ''}`;
}

function setSession(req, res, userId, level = 1) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, level: Number(level), expiresAt: Date.now() + SESSION_TTL_MS });
  res.setHeader('Set-Cookie',
    `${SESSION_COOKIE}=${token}; ${cookieFlags(req)}; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
  return token;
}

function clearSession(req, res) {
  const token = parseCookies(req.get('cookie'))[SESSION_COOKIE];
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieFlags(req)}; Max-Age=0`);
}

// Halaman web wajib login; bila belum, alihkan ke /login?next=<url>.
function requirePageLogin(req, res, next) {
  if (getSession(req)) return next();
  return res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}`);
}

// Halaman khusus level tertentu (mis. Master Users hanya level 1).
function requirePageLevel(allowed) {
  return (req, res, next) => {
    const session = getSession(req);
    if (!session) return res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}`);
    if (!allowed.includes(Number(session.level))) return res.redirect(302, '/Main');
    return next();
  };
}

function levelLabel(level) {
  return LEVEL_LABELS[Number(level)] || `Level ${level}`;
}

const TRACE_TYPES = { GET: 'GET', POST: 'PUSH', PUT: 'UPDATE', PATCH: 'UPDATE', DELETE: 'DELETE' };

function truncateTrace(text, max) {
  if (!max || text.length <= max) return text;
  return `${text.slice(0, max)}...[dipotong ${text.length - max} karakter]`;
}

// Sembunyikan password sebelum body dicatat; jangan simpan rahasia di log.
function sanitizeTraceBody(text) {
  const redact = (value) => {
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === 'object') {
      const result = {};
      for (const [key, item] of Object.entries(value)) {
        result[key] = /password|token/i.test(key) ? '***' : redact(item);
      }
      return result;
    }
    return value;
  };
  try {
    return JSON.stringify(redact(JSON.parse(text)));
  } catch {
    return text.replace(/("?(?:password|token)"?\s*[:=]\s*)"[^"]*"/gi, '$1"***"');
  }
}

// Catat setiap push/get/update (dan delete) dari APK ke tabel TraceLog,
// termasuk body mentahan yang dikirim dan data yang dikembalikan (response).
// Health dilewati agar log tidak penuh.
app.use('/api', (req, res, next) => {
  if (!config.traceEnabled || req.path === '/health') return next();
  const started = Date.now();
  let responseBody = null;
  const capture = (chunk) => {
    if (responseBody === null && typeof chunk === 'string') responseBody = chunk;
  };
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    capture(JSON.stringify(body));
    return originalJson(body);
  };
  const originalSend = res.send.bind(res);
  res.send = (body) => {
    capture(body);
    return originalSend(body);
  };
  res.on('finish', () => {
    const parts = [
      `${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - started} ms)`,
    ];
    if (req.rawBody && req.rawBody.length) {
      parts.push(`Body: ${sanitizeTraceBody(req.rawBody.toString('utf8'))}`);
    }
    if (responseBody) {
      parts.push(`Response: ${sanitizeTraceBody(responseBody)}`);
    }
    const deskripsi = truncateTrace(parts.join('\n'), config.traceMaxChars);
    pool.query('INSERT INTO `TraceLog` (`Tipe`, `Deskripsi`) VALUES (?, ?)', [
      TRACE_TYPES[req.method] || req.method,
      deskripsi,
    ]).catch((error) => console.error('[ScanWH API] Gagal menulis TraceLog:', error.message));
  });
  return next();
});
// Halaman kelola container: browser (Accept text/html) mendapat halaman,
// klien API tetap mendapat JSON dari handler /api/container di bawah.
app.get('/api/container', (req, res, next) => {
  if (!(req.get('accept') || '').includes('text/html')) return next();
  if (!getSession(req)) return res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}`);
  return res.sendFile(path.join(__dirname, '..', 'public', 'container.html'));
});
// URL lama dialihkan ke lokasi baru.
app.get('/Countainer', (req, res) => {
  res.redirect(302, '/api/container');
});
// Halaman Master Container di URL pendek.
app.get('/MasterContainers', requirePageLogin, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'container.html'));
});
app.get('/MasterContainer', (req, res) => {
  res.redirect(302, '/MasterContainers');
});
// Halaman Master User di URL pendek (hanya level 1 / Full Akses).
app.get('/MasterUsers', requirePageLevel([1]), (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'user.html'));
});
app.get('/User', (req, res) => {
  res.redirect(302, '/MasterUsers');
});
// Halaman daftar container dari APK (menunggu approval).
app.get('/ContainerApk', requirePageLogin, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'container-apk.html'));
});
// Halaman utama gudang: ringkasan stok & pengolahan gudang.
app.get('/Main', requirePageLogin, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'main.html'));
});
// Halaman Data Arrival Check (grid per karung + export/copy untuk Excel).
app.get('/DataArrival', requirePageLogin, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'data-arrival.html'));
});
// Alias lama / halaman data direktori: arahkan ke /DataArrival.
app.get('/', requirePageLogin, (req, res) => {
  res.redirect(302, '/DataArrival');
});
app.get(['/home', '/dashboard'], (req, res) => {
  res.redirect(302, '/Main');
});
// Halaman kelola user: browser (Accept text/html) mendapat halaman,
// klien API tetap mendapat JSON dari handler /api/user di bawah.
app.get('/api/user', (req, res, next) => {
  if (!(req.get('accept') || '').includes('text/html')) return next();
  const session = getSession(req);
  if (!session) return res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}`);
  if (Number(session.level) !== 1) return res.redirect(302, '/Main');
  return res.sendFile(path.join(__dirname, '..', 'public', 'user.html'));
});
// Halaman HTML yang tidak boleh diakses langsung lewat express.static
// (harus lewat URL ber-login / level di atas).
const PROTECTED_PAGES = ['main.html', 'container.html', 'user.html', 'container-apk.html', 'data-arrival.html'];
app.use((req, res, next) => {
  const name = path.basename(req.path);
  if (!PROTECTED_PAGES.includes(name)) return next();
  const session = getSession(req);
  if (!session) return res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}`);
  if (name === 'user.html' && Number(session.level) !== 1) return res.redirect(302, '/Main');
  return next();
});
// Halaman data (grid Arrival Check + foto).
app.use(express.static(path.join(__dirname, '..', 'public')));

const QTY_FIELDS = [
  'ngNetoQty', 'ngMgQty', 'ngMfQty', 'ngDrQty', 'ngWrQty',
  'ngIsQty', 'ngScQty', 'ngCrQty', 'ngOsQty', 'ngUsQty', 'ngNemQty',
];
const KG_FIELDS = [
  'grossKg', 'ngNetoKg', 'ngMgKg', 'ngMfKg', 'ngDrKg', 'ngWrKg',
  'ngIsKg', 'ngScKg', 'ngCrKg', 'ngOsKg', 'ngUsKg', 'ngNemKg',
];
const COLUMNS = ['PalletNo', 'SackNo', 'UserID', 'Addtime', 'UpdateTime', ...KG_FIELDS, ...QTY_FIELDS];
const UPDATE_COLUMNS = COLUMNS.filter(
  (column) => column !== 'PalletNo' && column !== 'SackNo' && column !== 'Addtime',
);

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

function pick(source, ...keys) {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

function formatLocalDateTime(date) {
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

// Terima "YYYY-MM-DD HH:mm[:ss[.fff]]" atau ISO 8601. Waktu tanpa zona dianggap waktu lokal
// server; waktu dengan Z/+07:00 dikonversi ke waktu lokal server (TZ) agar tidak bergeser.
function mysqlDateTime(value) {
  if (value === undefined || value === null || value === '') {
    return formatLocalDateTime(new Date());
  }
  const text = String(value).trim();
  const match = text.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i,
  );
  if (!match) throw new ValidationError(`Format waktu tidak valid: ${text}`);
  const [, y, mo, d, h, mi, s = '00', zone] = match;
  const parts = [y, mo, d, h, mi, s].map(Number);
  const utc = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]));
  const valid = utc.getUTCFullYear() === parts[0] && utc.getUTCMonth() === parts[1] - 1
    && utc.getUTCDate() === parts[2] && utc.getUTCHours() === parts[3]
    && utc.getUTCMinutes() === parts[4] && utc.getUTCSeconds() === parts[5];
  if (!valid || parts[0] < 1000) throw new ValidationError(`Waktu tidak valid: ${text}`);
  if (!zone) return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
  let offsetMinutes = 0;
  if (zone.toUpperCase() !== 'Z') {
    const sign = zone.startsWith('-') ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
  }
  return formatLocalDateTime(new Date(utc.getTime() - offsetMinutes * 60000));
}

function validatePalletNo(value) {
  const palletNo = String(value ?? '').trim().toUpperCase();
  if (!palletNo) throw new ValidationError('PalletNo wajib diisi');
  if (palletNo.length > 11) throw new ValidationError(`PalletNo maksimal 11 karakter: ${palletNo}`);
  return palletNo;
}

function validateContainerNo(value) {
  const containerNo = String(value ?? '').trim().toUpperCase();
  if (!containerNo) throw new ValidationError('Container No wajib diisi');
  if (containerNo.length > 11) {
    throw new ValidationError(`Container No maksimal 11 karakter: ${containerNo}`);
  }
  return containerNo;
}

const MAX_SACKS = 20;

function validateSackNo(value) {
  const text = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  const sackNo = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isInteger(sackNo) || sackNo < 1 || sackNo > MAX_SACKS) {
    throw new ValidationError(`SackNo harus bilangan bulat 1-${MAX_SACKS}: ${value}`);
  }
  return sackNo;
}

// Batas sesuai kolom database: INT (Qty) dan DECIMAL(10,2) (Kg).
const MAX_QTY = 2147483647;
const MAX_KG = 99999999.99;

// Hanya angka JSON atau teks angka desimal biasa ("12", "0.5"); boolean, array, hex, dll ditolak.
function optionalNumber(value, field, { integer = false } = {}) {
  if (value === undefined || value === null) return null;
  let number;
  if (typeof value === 'number') {
    number = value;
  } else if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') return null;
    number = /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
  } else {
    number = NaN;
  }
  if (!Number.isFinite(number) || number < 0) {
    throw new ValidationError(`${field} harus angka >= 0: ${value}`);
  }
  if (integer && !Number.isInteger(number)) {
    throw new ValidationError(`${field} harus bilangan bulat: ${value}`);
  }
  const max = integer ? MAX_QTY : MAX_KG;
  if (number > max) throw new ValidationError(`${field} terlalu besar (maks ${max}): ${value}`);
  return number;
}

// limit/offset query: kosong = default, selain bilangan bulat dalam rentang = 400.
function queryInteger(value, name, { min, max, fallback }) {
  if (value === undefined || value === '') return fallback;
  const text = String(value).trim();
  const number = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new ValidationError(`${name} harus bilangan bulat ${min}-${max}: ${value}`);
  }
  return number;
}

function normalizeRecord(input, fallbackUserId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError('Record harus berupa objek');
  }
  const userId = String(pick(input, 'UserID', 'userId') ?? fallbackUserId ?? '').trim();
  if (!userId) throw new ValidationError('UserID wajib diisi');
  if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
  const updateTime = mysqlDateTime(pick(input, 'UpdateTime', 'updatedAt'));
  const record = {
    PalletNo: validatePalletNo(pick(input, 'palletNo', 'PalletNo')),
    SackNo: validateSackNo(pick(input, 'sackNo', 'SackNo')),
    UserID: userId,
    Addtime: mysqlDateTime(pick(input, 'Addtime', 'createdAt') ?? updateTime),
    UpdateTime: updateTime,
  };
  for (const field of QTY_FIELDS) {
    record[field] = optionalNumber(input[field], field, { integer: true });
  }
  for (const field of KG_FIELDS) {
    record[field] = optionalNumber(input[field], field);
  }
  return record;
}

function normalizeOptionalDefects(input, record) {
  const source = input.optionalDefects;
  if (source === undefined || source === null) return [];
  let entries;
  if (Array.isArray(source)) {
    entries = source.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new ValidationError('Optional defect harus berupa objek');
      }
      return [pick(item, 'name', 'Name', 'DefectName'), item];
    });
  } else if (typeof source === 'object') {
    entries = Object.entries(source);
  } else {
    throw new ValidationError('optionalDefects harus berupa objek atau array');
  }
  return entries
    .map(([rawName, value]) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new ValidationError(`Nilai optional defect ${rawName} harus berupa objek`);
      }
      const name = validateDefectName(rawName ?? pick(value, 'name', 'Name', 'DefectName'));
      const qty = optionalNumber(pick(value, 'qty', 'Qty'), name, { integer: true });
      const kg = optionalNumber(pick(value, 'kg', 'Kg'), name);
      return {
        PalletNo: record.PalletNo,
        SackNo: record.SackNo,
        DefectName: name,
        Qty: qty,
        Kg: kg,
        UserID: record.UserID,
        UpdateTime: record.UpdateTime,
        // qty dan kg sama-sama kosong/null = operator menghapus defect ini.
        remove: qty === null && kg === null,
      };
    });
}

function validateDefectName(value) {
  const name = String(value ?? '').trim();
  if (!name) throw new ValidationError('Nama optional defect wajib diisi');
  if (name.length > 64) {
    throw new ValidationError(`Nama optional defect maksimal 64 karakter: ${name}`);
  }
  if (!/^[A-Za-z0-9 ._\-/&()]+$/.test(name)) {
    throw new ValidationError(`Nama optional defect tidak valid: ${name}`);
  }
  return name;
}

function validatePhotoType(value) {
  const type = String(value ?? '').trim();
  if (!type) throw new ValidationError('Type foto wajib diisi');
  if (type.length > 64) throw new ValidationError(`Type foto maksimal 64 karakter: ${type}`);
  if (!/^[A-Za-z0-9 ._\-/&()]+$/.test(type)) {
    throw new ValidationError(`Type foto tidak valid: ${type}`);
  }
  return type;
}

function normalizePhoto(input, fallbackUserId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError('Foto harus berupa objek');
  }
  const userId = String(pick(input, 'UserID', 'userId') ?? fallbackUserId ?? '').trim();
  if (!userId) throw new ValidationError('UserID wajib diisi');
  const type = validatePhotoType(pick(input, 'Type', 'type'));
  let raw = String(pick(input, 'Base64', 'base64', 'data') ?? '').trim();
  let mime = String(pick(input, 'Mime', 'mime') ?? '').trim().toLowerCase();
  if (raw.startsWith('data:')) {
    const comma = raw.indexOf(',');
    const header = comma < 0 ? raw.slice(5) : raw.slice(5, comma);
    if (!mime) mime = header.split(';')[0].trim().toLowerCase();
    raw = comma < 0 ? '' : raw.slice(comma + 1);
  }
  if (!raw) throw new ValidationError(`Base64 foto ${type} kosong`);
  if (!mime) mime = 'image/jpeg';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    throw new ValidationError(`Mime foto tidak didukung: ${mime}`);
  }
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length === 0) throw new ValidationError(`Base64 foto ${type} tidak valid`);
  if (bytes.length > config.photoMaxBytes) {
    throw new ValidationError(`Foto ${type} terlalu besar (${bytes.length} byte)`);
  }
  return {
    PalletNo: validatePalletNo(pick(input, 'PalletNo', 'palletNo')),
    SackNo: validateSackNo(pick(input, 'SackNo', 'sackNo')),
    Type: type,
    Mime: mime,
    Base64: bytes.toString('base64'),
    UserID: userId,
    UpdateTime: mysqlDateTime(pick(input, 'UpdateTime', 'updatedAt')),
  };
}

async function upsertRecords(records, db = pool) {
  if (records.length === 0) return 0;
  const rowPlaceholder = `(${COLUMNS.map(() => '?').join(', ')})`;
  const placeholders = records.map(() => rowPlaceholder).join(', ');
  const values = records.flatMap((record) => COLUMNS.map((column) => record[column]));
  const updates = UPDATE_COLUMNS.map((column) => column === 'grossKg'
    ? '`grossKg`=COALESCE(VALUES(`grossKg`), `Arrival_Check_Tmp`.`grossKg`)'
    : `\`${column}\`=VALUES(\`${column}\`)`).join(', ');
  const sql = `INSERT INTO \`Arrival_Check_Tmp\` (${COLUMNS.map((c) => `\`${c}\``).join(', ')}) `
    + `VALUES ${placeholders} ON DUPLICATE KEY UPDATE ${updates}`;
  const [result] = await db.query(sql, values);
  return result.affectedRows;
}

async function attachOptionalDefects(rows) {
  if (!rows.length) return rows;
  const keys = rows.map((row) => [row.PalletNo, row.SackNo]);
  const where = keys.map(() => '(`PalletNo` = ? AND `SackNo` = ?)').join(' OR ');
  const [defects] = await pool.query(
    `SELECT \`PalletNo\`, \`SackNo\`, \`DefectName\`, \`Qty\`, \`Kg\` FROM \`Arrival_Check_Optional_Defects\` WHERE ${where} ORDER BY \`DefectName\``,
    keys.flat(),
  );
  const grouped = new Map();
  for (const defect of defects) {
    const key = `${defect.PalletNo}\u0000${defect.SackNo}`;
    if (!grouped.has(key)) grouped.set(key, {});
    grouped.get(key)[defect.DefectName] = { qty: defect.Qty, kg: defect.Kg };
  }
  return rows.map((row) => ({
    ...row,
    optionalDefects: grouped.get(`${row.PalletNo}\u0000${row.SackNo}`) || {},
  }));
}

function sqlIdentifier(value, label) {
  const name = String(value || '').trim();
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`${label} konfigurasi tidak valid`);
  return `\`${name}\``;
}

async function upsertOptionalDefects(defects, db = pool) {
  if (defects.length === 0) return 0;
  const columns = ['PalletNo', 'SackNo', 'DefectName', 'Qty', 'Kg', 'UserID', 'UpdateTime'];
  const placeholders = defects
    .map(() => `(${columns.map(() => '?').join(', ')})`)
    .join(', ');
  const values = defects.flatMap((defect) => columns.map((column) => defect[column]));
  const sql = `INSERT INTO \`Arrival_Check_Optional_Defects\` (${columns.map((c) => `\`${c}\``).join(', ')}) `
    + `VALUES ${placeholders} ON DUPLICATE KEY UPDATE `
    + '`Qty`=VALUES(`Qty`), `Kg`=VALUES(`Kg`), '
    + '`UserID`=VALUES(`UserID`), `UpdateTime`=VALUES(`UpdateTime`)';
  const [result] = await db.query(sql, values);
  return result.affectedRows;
}

async function deleteOptionalDefects(defects, db = pool) {
  if (defects.length === 0) return 0;
  const where = defects.map(() => '(`PalletNo` = ? AND `SackNo` = ? AND `DefectName` = ?)').join(' OR ');
  const values = defects.flatMap((defect) => [defect.PalletNo, defect.SackNo, defect.DefectName]);
  const [result] = await db.query(`DELETE FROM \`Arrival_Check_Optional_Defects\` WHERE ${where}`, values);
  return result.affectedRows;
}

async function upsertPhotos(photos) {
  if (photos.length === 0) return 0;
  const columns = ['PalletNo', 'SackNo', 'Type', 'Mime', 'Base64', 'UserID', 'UpdateTime'];
  const placeholders = photos
    .map(() => `(${columns.map(() => '?').join(', ')})`)
    .join(', ');
  const values = photos.flatMap((photo) => columns.map((column) => photo[column]));
  const sql = `INSERT INTO \`Arrival_Check_Photos\` (${columns.map((c) => `\`${c}\``).join(', ')}) `
    + `VALUES ${placeholders} ON DUPLICATE KEY UPDATE `
    + '`Mime`=VALUES(`Mime`), `Base64`=VALUES(`Base64`), '
    + '`UserID`=VALUES(`UserID`), `UpdateTime`=VALUES(`UpdateTime`)';
  const [result] = await pool.query(sql, values);
  return result.affectedRows;
}

// IsArrivalCheck = 1 hanya jika semua MAX_SACKS karung container sudah diisi
// Standard (ngNetoQty dan ngNetoKg); kurang dari itu tetap 0. Dihitung ulang
// setiap record dikirim agar container yang sudah lengkap tidak ditarik APK lagi.
async function syncContainersArrivalCheck(palletNos, db = pool) {
  const pallets = [...new Set(
    palletNos.map((value) => String(value ?? '').trim().toUpperCase()).filter(Boolean),
  )];
  if (pallets.length === 0) return 0;
  const placeholders = pallets.map(() => '?').join(', ');
  const [result] = await db.query(
    'UPDATE `Containers` c '
    + 'LEFT JOIN (SELECT `PalletNo`, COUNT(DISTINCT `SackNo`) AS `Sacks` FROM `Arrival_Check_Tmp` '
    + `WHERE \`PalletNo\` IN (${placeholders}) `
    + 'AND `ngNetoQty` IS NOT NULL AND `ngNetoKg` IS NOT NULL GROUP BY `PalletNo`) a '
    + 'ON a.`PalletNo` = c.`ContainerNo` '
    + 'SET c.`IsArrivalCheck` = IF(COALESCE(a.`Sacks`, 0) >= ?, 1, 0) '
    + `WHERE c.\`ContainerNo\` IN (${placeholders})`,
    [...pallets, MAX_SACKS, ...pallets],
  );
  return result.affectedRows;
}

const tokenDigest = (value) => crypto.createHash('sha256').update(String(value)).digest();
const expectedTokenDigest = config.apiToken ? tokenDigest(config.apiToken) : null;

function requestToken(req) {
  const header = req.get('authorization') || '';
  return header.toLowerCase().startsWith('bearer ')
    ? header.slice(7).trim()
    : (req.get('x-api-token') || '').trim();
}

// Token login APK: dibuat saat GET /api/login berhasil, disimpan sebagai hash.
async function createUserToken(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  // Bersihkan token kedaluwarsa sekalian agar tabel tidak terus membesar.
  await pool.query('DELETE FROM `ApiTokens` WHERE `ExpiresAt` <= NOW()');
  await pool.query(
    'INSERT INTO `ApiTokens` (`TokenHash`, `UserID`, `ExpiresAt`) '
    + 'VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))',
    [tokenDigest(token).toString('hex'), userId, config.apkTokenTtlDays],
  );
  const [rows] = await pool.query(
    'SELECT `ExpiresAt` FROM `ApiTokens` WHERE `TokenHash` = ?',
    [tokenDigest(token).toString('hex')],
  );
  return { token, expiresAt: rows[0]?.ExpiresAt ?? null };
}

// Level diambil dari tabel Users saat itu juga, jadi perubahan level atau user
// yang dihapus langsung berlaku tanpa menunggu token kedaluwarsa.
async function findUserToken(token) {
  const [rows] = await pool.query(
    'SELECT u.`UserID`, u.`Level` FROM `ApiTokens` t '
    + 'JOIN `Users` u ON u.`UserID` = t.`UserID` '
    + 'WHERE t.`TokenHash` = ? AND t.`ExpiresAt` > NOW() LIMIT 1',
    [tokenDigest(token).toString('hex')],
  );
  return rows[0] || null;
}

async function revokeUserTokens(userId) {
  await pool.query('DELETE FROM `ApiTokens` WHERE `UserID` = ?', [userId]);
}

// /api/* wajib salah satu dari:
// 1. sesi login halaman web (cookie dari /login),
// 2. token login APK dari GET /api/login (Authorization: Bearer <token>),
// 3. API_TOKEN bersama dari .env (opsional, untuk APK lama selama masa transisi).
// Hasilnya disimpan di req.authUser; level user dipakai untuk pembatasan hak akses.
async function auth(req, res, next) {
  try {
    const session = getSession(req);
    if (session) {
      req.authUser = { userId: session.userId, level: Number(session.level) || 1, via: 'session' };
      return next();
    }
    const token = requestToken(req);
    if (!token) {
      return res.status(401).json({ ok: false, error: 'Silakan login terlebih dahulu' });
    }
    // Bandingkan hash dengan timingSafeEqual agar waktu respons tidak membocorkan isi token.
    if (expectedTokenDigest && crypto.timingSafeEqual(tokenDigest(token), expectedTokenDigest)) {
      req.authUser = { userId: null, level: 1, via: 'api-token' };
      return next();
    }
    const user = await findUserToken(token);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Token tidak valid atau sudah kedaluwarsa, silakan login ulang' });
    }
    req.authUser = { userId: user.UserID, level: Number(user.Level) || 1, via: 'user-token' };
    return next();
  } catch (error) {
    return next(error);
  }
}

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      ok: true,
      database: 'connected',
      time: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      ok: false,
      database: 'error',
      error: 'Database tidak dapat dihubungi',
    });
  }
});

// Login operator: publik seperti /api/health agar bisa dipakai sebelum sesi ada.
// APK mengirim GET dengan body JSON { UserID, Password }.
app.get('/api/login', async (req, res, next) => {
  try {
    const body = req.body || {};
    const userId = String(pick(body, 'UserID', 'userId', 'Username', 'username') ?? '').trim();
    const password = String(pick(body, 'Password', 'password') ?? '');
    if (!userId || !password) {
      return res.status(400).json({ status: 'Gagal', Msg: 'UserID dan Password wajib diisi' });
    }
    const [rows] = await pool.query(
      'SELECT `UserID`, `Password`, `Level` FROM `Users` WHERE LOWER(`UserID`) = LOWER(?) LIMIT 1',
      [userId],
    );
    if (rows.length === 0) {
      return res.json({ status: 'Gagal', Msg: 'User tidak ditemukan' });
    }
    if (String(rows[0].Password) !== password) {
      return res.json({ status: 'Gagal', Msg: 'Password Salah' });
    }
    const level = Number(rows[0].Level) || 1;
    const { token, expiresAt } = await createUserToken(rows[0].UserID);
    return res.json({
      status: 'Sukses',
      Msg: 'Login berhasil',
      UserID: rows[0].UserID,
      Level: level,
      LevelName: levelLabel(level),
      // APK menyimpan Token lalu mengirim "Authorization: Bearer <Token>" di request berikutnya.
      Token: token,
      TokenExpiresAt: expiresAt,
    });
  } catch (error) {
    return next(error);
  }
});

// Info sesi untuk halaman UI (menu bar); publik agar halaman tahu status login.
app.get('/api/session', (req, res) => {
  const session = getSession(req);
  const level = session ? Number(session.level) || 1 : null;
  res.json({
    ok: true,
    loggedIn: Boolean(session),
    userId: session ? session.userId : null,
    level,
    levelLabel: level ? levelLabel(level) : null,
  });
});

// Logout APK: token yang dikirim dicabut. Selalu ok agar APK bisa langsung keluar.
app.post('/api/logout', async (req, res, next) => {
  try {
    const token = requestToken(req);
    if (token) {
      await pool.query('DELETE FROM `ApiTokens` WHERE `TokenHash` = ?', [tokenDigest(token).toString('hex')]);
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.use('/api', auth);

// --- Login halaman web (session cookie) ---
// Hanya menerima tujuan internal agar tidak jadi open redirect.
function safeNextUrl(value) {
  const next = String(value || '').trim();
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/login')) return '/Main';
  return next;
}

async function checkUserPassword(userId, password) {
  const normalized = String(userId ?? '').trim();
  if (!normalized) return { ok: false, msg: 'UserID dan Password wajib diisi' };
  const [rows] = await pool.query(
    'SELECT `UserID`, `Password`, `Level` FROM `Users` WHERE LOWER(`UserID`) = LOWER(?) LIMIT 1',
    [normalized],
  );
  if (rows.length === 0) return { ok: false, msg: 'User tidak ditemukan' };
  if (String(rows[0].Password) !== String(password ?? '')) return { ok: false, msg: 'Password Salah' };
  return { ok: true, userId: rows[0].UserID, level: Number(rows[0].Level) || 1 };
}

app.get('/login', (req, res) => {
  const session = getSession(req);
  const next = safeNextUrl(req.query.next);
  if (session) return res.redirect(302, next);
  return res.sendFile(path.join(__dirname, '..', 'public', 'login.html'));
});

app.post('/login', async (req, res, next) => {
  try {
    const body = req.body || {};
    const userId = String(pick(body, 'UserID', 'userId', 'Username', 'username') ?? '').trim();
    const password = String(pick(body, 'Password', 'password') ?? '');
    const next = safeNextUrl(body.next);
    const result = await checkUserPassword(userId, password);
    if (!result.ok) {
      return res.redirect(302, `/login?error=${encodeURIComponent(result.msg)}&next=${encodeURIComponent(next)}`);
    }
    setSession(req, res, result.userId, result.level);
    // Setelah login sukses selalu masuk ke menu utama gudang.
    return res.redirect(302, '/Main');
  } catch (error) {
    return next(error);
  }
});

app.post('/logout', (req, res) => {
  clearSession(req, res);
  res.redirect(302, '/login');
});

// Batasi hak akses sesuai level user (sesi web maupun token login APK).
// API_TOKEN bersama dianggap Full Akses.
app.use('/api', (req, res, next) => {
  if (!req.authUser) return next();
  const level = Number(req.authUser.level) || 1;
  const isUsersPath = req.path === '/users' || req.path.startsWith('/users/')
    || req.path === '/user' || req.path.startsWith('/user/');
  if (isUsersPath && level !== 1) {
    return res.status(403).json({ ok: false, error: 'Level Anda tidak punya akses ke menu User' });
  }
  if (level === 5 && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return res.status(403).json({ ok: false, error: 'Level Anda hanya bisa melihat data (view)' });
  }
  return next();
});

// Panduan sinkronisasi yang bisa dibaca klien APK atau alat bantu pengembangan.
app.get('/api/apk-sync-notes', (req, res, next) => {
  res.type('text/markdown; charset=utf-8');
  res.sendFile(path.join(__dirname, '..', 'APK_SYNC_NOTES.md'), (error) => {
    if (error) next(error);
  });
});

// Upsert satu/banyak record Arrival Check (payload sama dengan ekspor JSON ScanWH).
app.post('/api/arrival-checks', async (req, res, next) => {
  let connection;
  try {
    const body = req.body || {};
    const fallbackUserId = body.UserID ?? body.userId;
    const input = Array.isArray(body) ? body : body.records;
    const list = Array.isArray(input) ? input : [body];
    if (list.length === 0) {
      throw new ValidationError('records tidak boleh kosong');
    }
    const records = list.map((item) => normalizeRecord(item, fallbackUserId));
    const defects = list.flatMap((item, index) => normalizeOptionalDefects(item, records[index]));
    const upserts = defects.filter((defect) => !defect.remove);
    const removals = defects.filter((defect) => defect.remove);
    // Record, optional defect, dan status container disimpan dalam satu transaksi:
    // bila satu bagian gagal, tidak ada yang tersimpan setengah jalan.
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const affected = await upsertRecords(records, connection);
    const optionalAffected = await upsertOptionalDefects(upserts, connection);
    const optionalDeleted = await deleteOptionalDefects(removals, connection);
    // Hitung ulang IsArrivalCheck: 1 hanya jika semua 20 karung sudah diisi Standard.
    await syncContainersArrivalCheck(records.map((record) => record.PalletNo), connection);
    await connection.commit();
    res.json({
      ok: true,
      count: records.length,
      affectedRows: affected,
      optionalDefects: upserts.length,
      optionalAffectedRows: optionalAffected,
      optionalDefectsDeleted: optionalDeleted,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

app.post('/api/arrival-checks/photos', async (req, res, next) => {
  try {
    const body = req.body || {};
    const fallbackUserId = body.UserID ?? body.userId;
    const list = Array.isArray(body) ? body : body.photos;
    if (!Array.isArray(list) || list.length === 0) {
      throw new ValidationError('photos tidak boleh kosong');
    }
    const photos = list.map((item) => normalizePhoto(item, fallbackUserId));
    const affected = await upsertPhotos(photos);
    res.json({ ok: true, count: photos.length, affectedRows: affected });
  } catch (error) {
    next(error);
  }
});

app.get('/api/arrival-checks', async (req, res, next) => {
  try {
    const filters = [];
    const values = [];
    if (req.query.palletNo) {
      filters.push('`PalletNo` = ?');
      values.push(validatePalletNo(req.query.palletNo));
    }
    if (req.query.sackNo !== undefined) {
      filters.push('`SackNo` = ?');
      values.push(validateSackNo(req.query.sackNo));
    }
    // Untuk tarik data bertahap (mis. Berat Awal seluruh container) tanpa memuat ulang semua record.
    if (req.query.updatedSince) {
      filters.push('`UpdateTime` >= ?');
      values.push(mysqlDateTime(req.query.updatedSince));
    }
    const limit = queryInteger(req.query.limit, 'limit', { min: 1, max: 5000, fallback: 500 });
    const offset = queryInteger(req.query.offset, 'offset', { min: 0, max: 1000000, fallback: 0 });
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT * FROM \`Arrival_Check_Tmp\` ${where} ORDER BY \`PalletNo\`, \`SackNo\` LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    res.json({ ok: true, count: rows.length, records: await attachOptionalDefects(rows) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/arrival-checks/:palletNo/:sackNo', async (req, res, next) => {
  try {
    const palletNo = validatePalletNo(req.params.palletNo);
    const sackNo = validateSackNo(req.params.sackNo);
    const [rows] = await pool.query(
      'SELECT * FROM `Arrival_Check_Tmp` WHERE `PalletNo` = ? AND `SackNo` = ? LIMIT 1',
      [palletNo, sackNo],
    );
    if (rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Record tidak ditemukan' });
    }
    const [record] = await attachOptionalDefects(rows);
    return res.json({ ok: true, record });
  } catch (error) {
    return next(error);
  }
});

app.get('/api/arrival-checks/:palletNo/:sackNo/optional-defects', async (req, res, next) => {
  try {
    const palletNo = validatePalletNo(req.params.palletNo);
    const sackNo = validateSackNo(req.params.sackNo);
    const [rows] = await pool.query(
      'SELECT * FROM `Arrival_Check_Optional_Defects` WHERE `PalletNo` = ? AND `SackNo` = ? ORDER BY `DefectName`',
      [palletNo, sackNo],
    );
    return res.json({ ok: true, count: rows.length, optionalDefects: rows });
  } catch (error) {
    return next(error);
  }
});

app.get('/api/arrival-checks/:palletNo/:sackNo/photos', async (req, res, next) => {
  try {
    const palletNo = validatePalletNo(req.params.palletNo);
    const sackNo = validateSackNo(req.params.sackNo);
    const [rows] = await pool.query(
      'SELECT `Type`, `Mime`, `Base64`, `UpdateTime` FROM `Arrival_Check_Photos` '
      + 'WHERE `PalletNo` = ? AND `SackNo` = ? ORDER BY `Type`',
      [palletNo, sackNo],
    );
    return res.json({ ok: true, count: rows.length, photos: rows });
  } catch (error) {
    return next(error);
  }
});

// Bisa lebih dari satu container aktif sekaligus.
async function getActiveContainers() {
  const [rows] = await pool.query(
    'SELECT `ContainerNo`, `UserID`, `IsActive`, `IsArrivalCheck`, `UpdateTime` FROM `Containers` '
    + 'WHERE `IsActive` = 1 ORDER BY `UpdateTime` DESC, `ContainerNo`',
  );
  return rows;
}

// Container No aktif yang diinput lewat halaman web; dibaca aplikasi APK.
// `container` = yang pertama (kompatibel APK lama), `containers` = semua yang aktif.
app.get('/api/container', async (req, res, next) => {
  try {
    const containers = await getActiveContainers();
    res.json({ ok: true, container: containers[0] || null, containers });
  } catch (error) {
    next(error);
  }
});

app.post('/api/container', async (req, res, next) => {
  try {
    const body = req.body || {};
    const containerNo = validateContainerNo(pick(body, 'ContainerNo', 'containerNo'));
    const userId = String(pick(body, 'UserID', 'userId') ?? '').trim();
    if (!userId) throw new ValidationError('UserID wajib diisi');
    if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
    await pool.query(
      'INSERT INTO `Containers` (`ContainerNo`, `UserID`, `IsActive`) VALUES (?, ?, 1) '
      + 'ON DUPLICATE KEY UPDATE `UserID`=VALUES(`UserID`), `IsActive`=1, '
      + '`UpdateTime`=CURRENT_TIMESTAMP',
      [containerNo, userId],
    );
    const containers = await getActiveContainers();
    res.json({ ok: true, container: containers[0] || null, containers });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/container', async (req, res, next) => {
  try {
    const [result] = await pool.query('UPDATE `Containers` SET `IsActive` = 0 WHERE `IsActive` = 1');
    res.json({ ok: true, deleted: result.affectedRows > 0, deactivated: result.affectedRows });
  } catch (error) {
    next(error);
  }
});

app.get('/api/containers', async (req, res, next) => {
  try {
    const [containers] = await pool.query(
      'SELECT c.`ContainerNo`, c.`UserID`, c.`IsActive`, c.`IsArrivalCheck`, c.`Addtime`, c.`UpdateTime`, '
      + 'a.`BeratAwal` FROM `Containers` c '
      + 'LEFT JOIN (SELECT `PalletNo`, SUM(`grossKg`) AS `BeratAwal` '
      + 'FROM `Arrival_Check_Tmp` GROUP BY `PalletNo`) a ON a.`PalletNo` = c.`ContainerNo` '
      + 'ORDER BY c.`UpdateTime` DESC, c.`ContainerNo`',
    );
    const active = containers.filter((item) => Number(item.IsActive) === 1);
    res.json({ ok: true, count: containers.length, containers, active: active[0] || null });
  } catch (error) {
    next(error);
  }
});

app.post('/api/containers', async (req, res, next) => {
  try {
    const body = req.body || {};
    const containerNo = validateContainerNo(pick(body, 'ContainerNo', 'containerNo'));
    const userId = String(pick(body, 'UserID', 'userId') ?? '').trim();
    if (!userId) throw new ValidationError('UserID wajib diisi');
    if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
    try {
      await pool.query('INSERT INTO `Containers` (`ContainerNo`, `UserID`) VALUES (?, ?)', [containerNo, userId]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ ok: false, error: 'Container No sudah terdaftar' });
      }
      throw error;
    }
    const [rows] = await pool.query('SELECT `ContainerNo`, `UserID`, `IsActive`, `IsArrivalCheck`, `Addtime`, `UpdateTime` FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    return res.status(201).json({ ok: true, container: rows[0] });
  } catch (error) {
    return next(error);
  }
});

app.put('/api/containers/:containerNo', async (req, res, next) => {
  try {
    const oldNo = validateContainerNo(req.params.containerNo);
    const body = req.body || {};
    const containerNo = validateContainerNo(pick(body, 'ContainerNo', 'containerNo'));
    const userId = String(pick(body, 'UserID', 'userId') ?? '').trim();
    if (!userId) throw new ValidationError('UserID wajib diisi');
    if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
    try {
      const [result] = await pool.query(
        'UPDATE `Containers` SET `ContainerNo` = ?, `UserID` = ?, `UpdateTime` = CURRENT_TIMESTAMP WHERE `ContainerNo` = ?',
        [containerNo, userId, oldNo],
      );
      // affectedRows menghitung baris yang cocok (flag FOUND_ROWS mysql2), jadi 0 = nomor lama tidak ada.
      if (result.affectedRows === 0) {
        return res.status(404).json({ ok: false, error: 'Container No tidak ditemukan' });
      }
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ ok: false, error: 'Container No sudah terdaftar' });
      }
      throw error;
    }
    const [rows] = await pool.query('SELECT `ContainerNo`, `UserID`, `IsActive`, `IsArrivalCheck`, `Addtime`, `UpdateTime` FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    return res.json({ ok: true, container: rows[0] });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/containers/:containerNo', async (req, res, next) => {
  let connection;
  try {
    const containerNo = validateContainerNo(req.params.containerNo);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query('DELETE FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ ok: false, error: 'Container No tidak ditemukan' });
    }
    // Foto dan optional defect milik container ikut dihapus.
    const [photos] = await connection.query('DELETE FROM `Arrival_Check_Photos` WHERE `PalletNo` = ?', [containerNo]);
    const [defects] = await connection.query('DELETE FROM `Arrival_Check_Optional_Defects` WHERE `PalletNo` = ?', [containerNo]);
    await connection.commit();
    return res.json({
      ok: true,
      deleted: true,
      photosDeleted: photos.affectedRows,
      optionalDefectsDeleted: defects.affectedRows,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    return next(error);
  } finally {
    if (connection) connection.release();
  }
});

// Mengaktifkan container tanpa menonaktifkan container aktif lainnya.
app.post('/api/containers/:containerNo/activate', async (req, res, next) => {
  try {
    const containerNo = validateContainerNo(req.params.containerNo);
    const [rows] = await pool.query('SELECT 1 FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    if (!rows.length) return res.status(404).json({ ok: false, error: 'Container No tidak ditemukan' });
    await pool.query('UPDATE `Containers` SET `IsActive` = 1 WHERE `ContainerNo` = ?', [containerNo]);
    const [container] = await pool.query('SELECT `ContainerNo`, `UserID`, `IsActive`, `IsArrivalCheck`, `Addtime`, `UpdateTime` FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    return res.json({ ok: true, container: container[0] });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/containers/:containerNo/deactivate', async (req, res, next) => {
  try {
    const containerNo = validateContainerNo(req.params.containerNo);
    const [rows] = await pool.query('SELECT 1 FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    if (!rows.length) return res.status(404).json({ ok: false, error: 'Container No tidak ditemukan' });
    await pool.query('UPDATE `Containers` SET `IsActive` = 0 WHERE `ContainerNo` = ?', [containerNo]);
    const [container] = await pool.query('SELECT `ContainerNo`, `UserID`, `IsActive`, `IsArrivalCheck`, `Addtime`, `UpdateTime` FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
    return res.json({ ok: true, container: container[0] });
  } catch (error) {
    return next(error);
  }
});

// Kelola akun operator (tabel Users). Password dikirim/diubah lewat endpoint ini;
// daftar user tidak pernah mengembalikan password.
function validateUserId(value) {
  const userId = String(value ?? '').trim();
  if (!userId) throw new ValidationError('UserID wajib diisi');
  if (/\s/.test(userId)) throw new ValidationError('UserID tidak boleh mengandung spasi');
  if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
  return userId;
}

function validatePassword(value) {
  const password = String(value ?? '');
  if (!password) throw new ValidationError('Password wajib diisi');
  if (password.length > 100) throw new ValidationError('Password maksimal 100 karakter');
  return password;
}

// Level hak akses: 1 = Full Akses, 2 = Full Akses tanpa menu User, 5 = hanya view.
function validateLevel(value, fallback = 1) {
  if (value === undefined || value === null || value === '') return fallback;
  const level = Number(value);
  if (!LEVEL_VALUES.includes(level)) {
    throw new ValidationError(`Level tidak valid. Pilihan: ${LEVEL_VALUES.join(', ')}`);
  }
  return level;
}

app.get('/api/users', async (req, res, next) => {
  try {
    const [users] = await pool.query(
      'SELECT `UserID`, `Level`, `Addtime`, `UpdateTime` FROM `Users` ORDER BY `UserID`',
    );
    res.json({
      ok: true,
      count: users.length,
      users,
      levels: LEVEL_VALUES.map((value) => ({ level: value, label: LEVEL_LABELS[value] })),
    });
  } catch (error) {
    next(error);
  }
});

// Alias JSON untuk /api/user (halaman HTML ditangani lebih awal untuk browser).
app.get('/api/user', (req, res) => {
  res.redirect(307, '/api/users');
});

app.post('/api/users', async (req, res, next) => {
  try {
    const body = req.body || {};
    const userId = validateUserId(pick(body, 'UserID', 'userId', 'Username', 'username'));
    const password = validatePassword(pick(body, 'Password', 'password'));
    const level = validateLevel(pick(body, 'Level', 'level'));
    try {
      await pool.query('INSERT INTO `Users` (`UserID`, `Password`, `Level`) VALUES (?, ?, ?)', [userId, password, level]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ ok: false, error: 'UserID sudah terdaftar' });
      }
      throw error;
    }
    const [rows] = await pool.query('SELECT `UserID`, `Level`, `Addtime`, `UpdateTime` FROM `Users` WHERE `UserID` = ?', [userId]);
    return res.status(201).json({ ok: true, user: rows[0] });
  } catch (error) {
    return next(error);
  }
});

app.put('/api/users/:userId', async (req, res, next) => {
  try {
    const oldId = validateUserId(req.params.userId);
    const body = req.body || {};
    const userId = pick(body, 'UserID', 'userId', 'Username', 'username') !== undefined
      ? validateUserId(pick(body, 'UserID', 'userId', 'Username', 'username'))
      : oldId;
    const password = validatePassword(pick(body, 'Password', 'password'));
    const [current] = await pool.query('SELECT `Level` FROM `Users` WHERE `UserID` = ?', [oldId]);
    if (current.length === 0) {
      return res.status(404).json({ ok: false, error: 'User tidak ditemukan' });
    }
    const level = validateLevel(pick(body, 'Level', 'level'), Number(current[0].Level) || 1);
    try {
      const [result] = await pool.query(
        'UPDATE `Users` SET `UserID` = ?, `Password` = ?, `Level` = ?, `UpdateTime` = CURRENT_TIMESTAMP WHERE `UserID` = ?',
        [userId, password, level, oldId],
      );
      if (result.affectedRows === 0) {
        return res.status(404).json({ ok: false, error: 'User tidak ditemukan' });
      }
      // UserID/password/level diubah: APK user ini harus login ulang.
      await revokeUserTokens(oldId);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ ok: false, error: 'UserID sudah terdaftar' });
      }
      throw error;
    }
    const [rows] = await pool.query('SELECT `UserID`, `Level`, `Addtime`, `UpdateTime` FROM `Users` WHERE `UserID` = ?', [userId]);
    return res.json({ ok: true, user: rows[0] });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/users/:userId', async (req, res, next) => {
  try {
    const userId = validateUserId(req.params.userId);
    const [result] = await pool.query('DELETE FROM `Users` WHERE `UserID` = ?', [userId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, error: 'User tidak ditemukan' });
    }
    await revokeUserTokens(userId);
    return res.json({ ok: true, deleted: true });
  } catch (error) {
    return next(error);
  }
});

app.get('/api/pallets', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT `PalletNo`, COUNT(*) AS `Sacks` FROM `Arrival_Check_Tmp` GROUP BY `PalletNo` ORDER BY `PalletNo`',
    );
    res.json({ ok: true, count: rows.length, pallets: rows });
  } catch (error) {
    next(error);
  }
});

// Daftar container untuk APK: master list + daftar yang dikirim APK (Continers_apk),
// hanya yang IsArrivalCheck = false dan container aktif (Containers.IsActive = 1).
app.get('/api/listing-pallets', async (req, res, next) => {
  try {
    const table = sqlIdentifier(config.palletListTable, 'PALLET_LIST_TABLE');
    const column = sqlIdentifier(config.palletListColumn, 'PALLET_LIST_COLUMN');
    const [masterRows] = await pool.query(
      `SELECT DISTINCT ${column} AS pallet FROM ${table} `
      + `WHERE ${column} IS NOT NULL AND ${column} <> '' AND \`IsArrivalCheck\` = 0`,
    );
    const [pushedRows] = await pool.query(
      'SELECT p.`PalletNo` AS pallet FROM `Continers_apk` p '
      + 'LEFT JOIN `Containers` c ON c.`ContainerNo` = p.`PalletNo` '
      + 'WHERE c.`ContainerNo` IS NULL OR c.`IsArrivalCheck` = 0',
    );
    // Hanya container yang IsActive = 1 yang dikirim ke APK.
    const [activeRows] = await pool.query(
      'SELECT `ContainerNo` FROM `Containers` WHERE `IsActive` = 1',
    );
    const activeSet = new Set(
      activeRows.map((row) => String(row.ContainerNo ?? '').trim().toUpperCase()).filter(Boolean),
    );
    const pallets = [...new Set(
      [...masterRows, ...pushedRows]
        .map((row) => String(row.pallet ?? '').trim().toUpperCase())
        .filter(Boolean),
    )].filter((pallet) => activeSet.has(pallet)).sort();
    res.json({ ok: true, count: pallets.length, pallets });
  } catch (error) {
    next(error);
  }
});

// Daftar container dari APK (upsert ke Continers_apk, menunggu approval).
app.post('/api/listing-pallets', async (req, res, next) => {
  try {
    const body = req.body || {};
    const list = Array.isArray(body) ? body : body.pallets;
    if (!Array.isArray(list) || list.length === 0) {
      throw new ValidationError('pallets tidak boleh kosong');
    }
    const userId = String(pick(body, 'UserID', 'userId') ?? '').trim();
    if (!userId) throw new ValidationError('UserID wajib diisi');
    if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
    const pallets = [...new Set(list.map(validatePalletNo))];
    const placeholders = pallets.map(() => '(?, ?)').join(', ');
    const values = pallets.flatMap((palletNo) => [palletNo, userId]);
    const [result] = await pool.query(
      'INSERT INTO `Continers_apk` (`PalletNo`, `UserID`) VALUES '
      + `${placeholders} ON DUPLICATE KEY UPDATE `
      + '`UserID`=VALUES(`UserID`), `UpdateTime`=CURRENT_TIMESTAMP',
      values,
    );
    res.json({ ok: true, count: pallets.length, affectedRows: result.affectedRows });
  } catch (error) {
    next(error);
  }
});

// Daftar container dari APK untuk halaman /ContainerApk, lengkap status approval
// dan status sudah masuk ke tabel Containers atau belum.
app.get('/api/container-apk', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT p.`PalletNo`, p.`UserID`, p.`IsApproved`, p.`ApprovedBy`, p.`ApprovedAt`, '
      + 'p.`Addtime`, p.`UpdateTime`, '
      + 'IF(c.`ContainerNo` IS NULL, 0, 1) AS `InContainers`, c.`IsActive`, c.`IsArrivalCheck` '
      + 'FROM `Continers_apk` p LEFT JOIN `Containers` c ON c.`ContainerNo` = p.`PalletNo` '
      + 'ORDER BY p.`IsApproved` ASC, p.`UpdateTime` DESC, p.`PalletNo`',
    );
    res.json({ ok: true, count: rows.length, containers: rows });
  } catch (error) {
    next(error);
  }
});

// Approve satu/banyak container APK: masukkan ke tabel Containers lalu tandai disetujui.
app.post('/api/container-apk/approve', async (req, res, next) => {
  let connection;
  try {
    const body = req.body || {};
    const list = Array.isArray(body) ? body : body.pallets;
    if (!Array.isArray(list) || list.length === 0) {
      throw new ValidationError('pallets tidak boleh kosong');
    }
    const approver = String(pick(body, 'UserID', 'userId') ?? '').trim();
    if (!approver) throw new ValidationError('UserID wajib diisi');
    const pallets = [...new Set(list.map(validatePalletNo))];
    connection = await pool.getConnection();
    await connection.beginTransaction();
    let inserted = 0;
    for (const palletNo of pallets) {
      const [source] = await connection.query(
        'SELECT `PalletNo`, `UserID` FROM `Continers_apk` WHERE `PalletNo` = ?',
        [palletNo],
      );
      if (source.length === 0) {
        await connection.rollback();
        return res.status(404).json({ ok: false, error: `Container APK tidak ditemukan: ${palletNo}` });
      }
      const [result] = await connection.query(
        'INSERT INTO `Containers` (`ContainerNo`, `UserID`) VALUES (?, ?) '
        + 'ON DUPLICATE KEY UPDATE `UpdateTime` = CURRENT_TIMESTAMP',
        [palletNo, source[0].UserID],
      );
      if (result.affectedRows === 1) inserted += 1;
      await connection.query(
        'UPDATE `Continers_apk` SET `IsApproved` = 1, `ApprovedBy` = ?, `ApprovedAt` = CURRENT_TIMESTAMP '
        + 'WHERE `PalletNo` = ?',
        [approver, palletNo],
      );
    }
    await connection.commit();
    return res.json({ ok: true, count: pallets.length, inserted });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    return next(error);
  } finally {
    if (connection) connection.release();
  }
});

// Batalkan approval (container tetap ada di tabel Containers).
app.post('/api/container-apk/:palletNo/unapprove', async (req, res, next) => {
  try {
    const palletNo = validatePalletNo(req.params.palletNo);
    const [result] = await pool.query(
      'UPDATE `Continers_apk` SET `IsApproved` = 0, `ApprovedBy` = NULL, `ApprovedAt` = NULL '
      + 'WHERE `PalletNo` = ?',
      [palletNo],
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, error: 'Container APK tidak ditemukan' });
    }
    return res.json({ ok: true, unapproved: true });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/container-apk/:palletNo', async (req, res, next) => {
  try {
    const palletNo = validatePalletNo(req.params.palletNo);
    const [result] = await pool.query('DELETE FROM `Continers_apk` WHERE `PalletNo` = ?', [palletNo]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ ok: false, error: 'Container APK tidak ditemukan' });
    }
    return res.json({ ok: true, deleted: true });
  } catch (error) {
    return next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan' });
});

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  const status = error.status || 500;
  if (status >= 500) console.error('[ScanWH API]', error);
  res.status(status).json({
    ok: false,
    error: status >= 500 ? 'Terjadi kesalahan pada server' : error.message,
    ...(status >= 500 && config.exposeErrorDetail
      ? { detail: error.message }
      : {}),
  });
});

module.exports = { app, ValidationError };
