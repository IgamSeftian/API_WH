// Koneksi database ScanWH API (versi server preprod/Docker).
// Nilai koneksi dibaca dari .env (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME);
// jangan menulis kredensial langsung di file ini. Bila variabel tidak diisi,
// dipakai nilai bawaan yang sama dengan branch main.
const mysql = require('mysql2/promise');
// config.js memuat .env dari root project.
require('./config');

const env = process.env;

const connection = {
  host: env.DB_HOST || '127.0.0.1',
  port: Number(env.DB_PORT || 3306),
  user: env.DB_USER || 'root',
  password: env.DB_PASSWORD || '',
  database: env.DB_NAME || 'opration',
  connectionLimit: Number(env.DB_POOL_SIZE || 10),
};

const pool = mysql.createPool({
  ...connection,
  waitForConnections: true,
  charset: 'utf8mb4',
  // Kembalikan DATETIME sebagai string apa adanya agar payload konsisten dengan ekspor ScanWH.
  dateStrings: true,
});

// Untuk log: tanpa password.
const { password, ...connectionInfo } = connection;

module.exports = { pool, connection: connectionInfo };
