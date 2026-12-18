const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = process.env;

module.exports = {
  port: Number(env.PORT || 8080),
  host: env.HOST || '0.0.0.0',
  // Kosongkan API_TOKEN untuk mematikan autentikasi (hanya untuk jaringan lokal tepercaya).
  apiToken: (env.API_TOKEN || '').trim(),
  bodyLimit: env.BODY_LIMIT || '40mb',
  // Batas ukuran satu foto setelah base64 di-decode.
  photoMaxBytes: Number(env.PHOTO_MAX_BYTES || 8 * 1024 * 1024),
  // Sumber GET /api/listing-pallets; daftar container yang dikirim ke APK.
  palletListTable: env.PALLET_LIST_TABLE || 'Containers',
  palletListColumn: env.PALLET_LIST_COLUMN || 'ContainerNo',
  // Akun default di tabel Users, hanya diisi saat tabel masih kosong.
  defaultLoginUser: (env.DEFAULT_LOGIN_USER || 'igam').trim(),
  defaultLoginPassword: env.DEFAULT_LOGIN_PASSWORD || '123',
  // Pencatatan TraceLog: bisa dimatikan dan dibatasi panjang Deskripsi.
  traceEnabled: !['0', 'false', 'off'].includes(String(env.TRACE_LOG || '1').trim().toLowerCase()),
  traceMaxChars: Number(env.TRACE_MAX_CHARS || 20000),
  // WhatsApp Cloud API (Meta) untuk notifikasi Mulai/Selesai Arrival Check.
  waToken: (env.WA_TOKEN || '').trim(),
  waPhoneNumberId: (env.WA_PHONE_NUMBER_ID || '').trim(),
  waApiVersion: (env.WA_API_VERSION || 'v22.0').trim(),
  // Salt untuk parameter q (AES) dan QR XOR di URL /api/Download (barcode).
  downloadSalt: env.DOWNLOAD_SALT || 'M@rl',
};
