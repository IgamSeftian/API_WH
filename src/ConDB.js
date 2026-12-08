// Koneksi database ScanWH API.
// Semua pengaturan koneksi ada di file ini.
// Bila server/nama database berubah, cukup ubah nilai di bawah.
const mysql = require('mysql2/promise');

const connection = {
  host: '192.168.0.23',
  port: 3306,
  user: 'root',
  password: 'marl',
  database: 'opration',
  connectionLimit: 10,
};

const pool = mysql.createPool({
  ...connection,
  waitForConnections: true,
  charset: 'utf8mb4',
  // Kembalikan DATETIME sebagai string apa adanya agar payload konsisten dengan ekspor ScanWH.
  dateStrings: true,
});

module.exports = { pool, connection };
