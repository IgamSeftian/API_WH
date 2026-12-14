const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = process.env;

function list(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

// TRUST_PROXY: kosong/false = tidak percaya header X-Forwarded-*; true, angka (jumlah hop),
// atau daftar subnet Express seperti "loopback, uniquelocal" saat API di balik nginx/Docker.
function trustProxy(value) {
  const text = String(value || '').trim();
  if (!text || text.toLowerCase() === 'false') return false;
  if (text.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(text)) return Number(text);
  return text;
}

const nodeEnv = env.NODE_ENV || 'development';

module.exports = {
  nodeEnv,
  // Detail error SQL hanya dikirim ke klien saat NODE_ENV=development.
  exposeErrorDetail: nodeEnv === 'development',
  port: Number(env.PORT || 8080),
  host: env.HOST || '0.0.0.0',
  // Kosongkan API_TOKEN untuk mematikan autentikasi (hanya untuk jaringan lokal tepercaya).
  apiToken: (env.API_TOKEN || '').trim(),
  // Origin browser lain yang boleh memanggil API (dipisah koma). Kosong = hanya halaman
  // dari server ini sendiri. "*" = semua origin (tidak disarankan).
  corsOrigins: list(env.CORS_ORIGINS),
  trustProxy: trustProxy(env.TRUST_PROXY),
  bodyLimit: env.BODY_LIMIT || '40mb',
  // Batas ukuran satu foto setelah base64 di-decode.
  photoMaxBytes: Number(env.PHOTO_MAX_BYTES || 8 * 1024 * 1024),
  // Sumber GET /api/listing-pallets; tabel ini wajib punya kolom IsArrivalCheck.
  palletListTable: env.PALLET_LIST_TABLE || 'Containers',
  palletListColumn: env.PALLET_LIST_COLUMN || 'ContainerNo',
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'scanwh',
    connectionLimit: Number(env.DB_POOL_SIZE || 10),
    // Percobaan koneksi saat start (berguna di Docker saat MySQL belum siap).
    connectRetries: Number(env.DB_CONNECT_RETRIES || 10),
    connectRetryDelayMs: Number(env.DB_CONNECT_RETRY_DELAY_MS || 3000),
  },
  // Akun default di tabel Users, hanya diisi saat tabel masih kosong.
  defaultLoginUser: (env.DEFAULT_LOGIN_USER || 'igam').trim(),
  defaultLoginPassword: env.DEFAULT_LOGIN_PASSWORD || '123',
  // Pencatatan TraceLog: bisa dimatikan dan dibatasi panjang Deskripsi.
  traceEnabled: !['0', 'false', 'off'].includes(String(env.TRACE_LOG || '1').trim().toLowerCase()),
  traceMaxChars: Number(env.TRACE_MAX_CHARS || 20000),
  // Masa berlaku token login APK (GET /api/login), dalam hari.
  apkTokenTtlDays: Math.max(1, Math.floor(Number(env.APK_TOKEN_TTL_DAYS || 30)) || 30),
};
