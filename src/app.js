const path = require('node:path');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const { pool } = require('./db');

const app = express();

app.disable('x-powered-by');
app.use(cors());
// verify menyimpan body mentahan agar bisa dicatat ke TraceLog apa adanya.
app.use(express.json({
  limit: config.bodyLimit,
  verify: (req, res, buf) => { req.rawBody = buf; },
}));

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
        result[key] = /password/i.test(key) ? '***' : redact(item);
      }
      return result;
    }
    return value;
  };
  try {
    return JSON.stringify(redact(JSON.parse(text)));
  } catch {
    return text.replace(/("?password"?\s*[:=]\s*)"[^"]*"/gi, '$1"***"');
  }
}

// Catat setiap push/get/update (dan delete) dari APK ke tabel TraceLog,
// termasuk body mentahan yang dikirim. Health dilewati agar log tidak penuh.
app.use('/api', (req, res, next) => {
  if (!config.traceEnabled || req.path === '/health') return next();
  const started = Date.now();
  res.on('finish', () => {
    const parts = [
      `${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - started} ms)`,
    ];
    if (req.rawBody && req.rawBody.length) {
      parts.push(`Body: ${sanitizeTraceBody(req.rawBody.toString('utf8'))}`);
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
  return res.sendFile(path.join(__dirname, '..', 'public', 'container.html'));
});
// URL lama dialihkan ke lokasi baru.
app.get('/Countainer', (req, res) => {
  res.redirect(302, '/api/container');
});
// Halaman kelola user: browser (Accept text/html) mendapat halaman,
// klien API tetap mendapat JSON dari handler /api/user di bawah.
app.get('/api/user', (req, res, next) => {
  if (!(req.get('accept') || '').includes('text/html')) return next();
  return res.sendFile(path.join(__dirname, '..', 'public', 'user.html'));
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

function mysqlDateTime(value) {
  if (value === undefined || value === null || value === '') {
    const now = new Date();
    const pad = (number) => String(number).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
      + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }
  const text = String(value).trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?/);
  if (!match) throw new ValidationError(`Format waktu tidak valid: ${text}`);
  return `${match[1]} ${match[2]}${match[3] || ':00'}`;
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
  const sackNo = Number(value);
  if (!Number.isInteger(sackNo) || sackNo < 1 || sackNo > MAX_SACKS) {
    throw new ValidationError(`SackNo harus bilangan bulat 1-${MAX_SACKS}: ${value}`);
  }
  return sackNo;
}

function optionalNumber(value, field, { integer = false } = {}) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new ValidationError(`${field} harus angka >= 0: ${value}`);
  }
  if (integer && !Number.isInteger(number)) {
    throw new ValidationError(`${field} harus bilangan bulat: ${value}`);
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
      if (qty === null && kg === null) return null;
      return {
        PalletNo: record.PalletNo,
        SackNo: record.SackNo,
        DefectName: name,
        Qty: qty,
        Kg: kg,
        UserID: record.UserID,
        UpdateTime: record.UpdateTime,
      };
    })
    .filter(Boolean);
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

async function upsertRecords(records) {
  if (records.length === 0) return 0;
  const rowPlaceholder = `(${COLUMNS.map(() => '?').join(', ')})`;
  const placeholders = records.map(() => rowPlaceholder).join(', ');
  const values = records.flatMap((record) => COLUMNS.map((column) => record[column]));
  const updates = UPDATE_COLUMNS.map((column) => column === 'grossKg'
    ? '`grossKg`=COALESCE(VALUES(`grossKg`), `Arrival_Check_Tmp`.`grossKg`)'
    : `\`${column}\`=VALUES(\`${column}\`)`).join(', ');
  const sql = `INSERT INTO \`Arrival_Check_Tmp\` (${COLUMNS.map((c) => `\`${c}\``).join(', ')}) `
    + `VALUES ${placeholders} ON DUPLICATE KEY UPDATE ${updates}`;
  const [result] = await pool.query(sql, values);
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

async function upsertOptionalDefects(defects) {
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
  const [result] = await pool.query(sql, values);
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
async function syncContainersArrivalCheck(palletNos) {
  const pallets = [...new Set(
    palletNos.map((value) => String(value ?? '').trim().toUpperCase()).filter(Boolean),
  )];
  if (pallets.length === 0) return 0;
  const placeholders = pallets.map(() => '?').join(', ');
  const [result] = await pool.query(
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

function auth(req, res, next) {
  if (!config.apiToken) return next();
  const header = req.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ')
    ? header.slice(7).trim()
    : (req.get('x-api-token') || '').trim();
  if (token !== config.apiToken) {
    return res.status(401).json({ ok: false, error: 'Token API tidak valid' });
  }
  return next();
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
      'SELECT `Password` FROM `Users` WHERE `UserID` = ? LIMIT 1',
      [userId],
    );
    if (rows.length === 0) {
      return res.json({ status: 'Gagal', Msg: 'User tidak ditemukan' });
    }
    if (String(rows[0].Password) !== password) {
      return res.json({ status: 'Gagal', Msg: 'Password Salah' });
    }
    return res.json({ status: 'Sukses', Msg: 'Login berhasil' });
  } catch (error) {
    return next(error);
  }
});

app.use('/api', auth);

// Panduan sinkronisasi yang bisa dibaca klien APK atau alat bantu pengembangan.
app.get('/api/apk-sync-notes', (req, res, next) => {
  res.type('text/markdown; charset=utf-8');
  res.sendFile(path.join(__dirname, '..', 'APK_SYNC_NOTES.md'), (error) => {
    if (error) next(error);
  });
});

// Upsert satu/banyak record Arrival Check (payload sama dengan ekspor JSON ScanWH).
app.post('/api/arrival-checks', async (req, res, next) => {
  try {
    const body = req.body || {};
    const fallbackUserId = body.UserID ?? body.userId;
    const input = Array.isArray(body) ? body : body.records;
    const list = Array.isArray(input) ? input : [body];
    if (list.length === 0) {
      throw new ValidationError('records tidak boleh kosong');
    }
    const records = list.map((item) => normalizeRecord(item, fallbackUserId));
    const optionalDefects = list.flatMap((item, index) => normalizeOptionalDefects(item, records[index]));
    const affected = await upsertRecords(records);
    const optionalAffected = await upsertOptionalDefects(optionalDefects);
    // Hitung ulang IsArrivalCheck: 1 hanya jika semua 20 karung sudah diisi Standard.
    await syncContainersArrivalCheck(records.map((record) => record.PalletNo));
    res.json({
      ok: true,
      count: records.length,
      affectedRows: affected,
      optionalDefects: optionalDefects.length,
      optionalAffectedRows: optionalAffected,
    });
  } catch (error) {
    next(error);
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
    const limit = Math.min(Math.max(Number(req.query.limit) || 500, 1), 5000);
    const offset = Math.min(Math.max(Math.floor(Number(req.query.offset) || 0), 0), 1000000);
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
      if (result.affectedRows === 0) {
        const [rows] = await pool.query('SELECT 1 FROM `Containers` WHERE `ContainerNo` = ?', [containerNo]);
        if (!rows.length) return res.status(404).json({ ok: false, error: 'Container No tidak ditemukan' });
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
  if (userId.length > 100) throw new ValidationError('UserID maksimal 100 karakter');
  return userId;
}

function validatePassword(value) {
  const password = String(value ?? '');
  if (!password) throw new ValidationError('Password wajib diisi');
  if (password.length > 100) throw new ValidationError('Password maksimal 100 karakter');
  return password;
}

app.get('/api/users', async (req, res, next) => {
  try {
    const [users] = await pool.query(
      'SELECT `UserID`, `Addtime`, `UpdateTime` FROM `Users` ORDER BY `UserID`',
    );
    res.json({ ok: true, count: users.length, users });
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
    try {
      await pool.query('INSERT INTO `Users` (`UserID`, `Password`) VALUES (?, ?)', [userId, password]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ ok: false, error: 'UserID sudah terdaftar' });
      }
      throw error;
    }
    const [rows] = await pool.query('SELECT `UserID`, `Addtime`, `UpdateTime` FROM `Users` WHERE `UserID` = ?', [userId]);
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
    try {
      const [result] = await pool.query(
        'UPDATE `Users` SET `UserID` = ?, `Password` = ?, `UpdateTime` = CURRENT_TIMESTAMP WHERE `UserID` = ?',
        [userId, password, oldId],
      );
      if (result.affectedRows === 0) {
        return res.status(404).json({ ok: false, error: 'User tidak ditemukan' });
      }
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ ok: false, error: 'UserID sudah terdaftar' });
      }
      throw error;
    }
    const [rows] = await pool.query('SELECT `UserID`, `Addtime`, `UpdateTime` FROM `Users` WHERE `UserID` = ?', [userId]);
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

// Daftar container untuk APK: master list + daftar yang dikirim APK (Pallet_Listing),
// hanya yang IsArrivalCheck = false.
app.get('/api/listing-pallets', async (req, res, next) => {
  try {
    const table = sqlIdentifier(config.palletListTable, 'PALLET_LIST_TABLE');
    const column = sqlIdentifier(config.palletListColumn, 'PALLET_LIST_COLUMN');
    const [masterRows] = await pool.query(
      `SELECT DISTINCT ${column} AS pallet FROM ${table} `
      + `WHERE ${column} IS NOT NULL AND ${column} <> '' AND \`IsArrivalCheck\` = 0`,
    );
    const [pushedRows] = await pool.query(
      'SELECT p.`PalletNo` AS pallet FROM `Pallet_Listing` p '
      + 'LEFT JOIN `Containers` c ON c.`ContainerNo` = p.`PalletNo` '
      + 'WHERE c.`ContainerNo` IS NULL OR c.`IsArrivalCheck` = 0',
    );
    const pallets = [...new Set(
      [...masterRows, ...pushedRows]
        .map((row) => String(row.pallet ?? '').trim().toUpperCase())
        .filter(Boolean),
    )].sort();
    res.json({ ok: true, count: pallets.length, pallets });
  } catch (error) {
    next(error);
  }
});

// Daftar container dari APK (upsert ke Pallet_Listing).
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
      'INSERT INTO `Pallet_Listing` (`PalletNo`, `UserID`) VALUES '
      + `${placeholders} ON DUPLICATE KEY UPDATE `
      + '`UserID`=VALUES(`UserID`), `UpdateTime`=CURRENT_TIMESTAMP',
      values,
    );
    res.json({ ok: true, count: pallets.length, affectedRows: result.affectedRows });
  } catch (error) {
    next(error);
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
    ...(status >= 500 && process.env.NODE_ENV !== 'production'
      ? { detail: error.message }
      : {}),
  });
});

module.exports = { app, ValidationError };
