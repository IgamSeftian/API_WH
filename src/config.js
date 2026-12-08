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
  },
};
