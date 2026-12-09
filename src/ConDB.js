// Koneksi database ScanWH API.
// Nilai koneksi dibaca dari .env (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME);
// jangan menulis kredensial langsung di file ini.
const mysql = require('mysql2/promise');
const config = require('./config');

const { connectRetries, connectRetryDelayMs, ...connection } = config.db;

const pool = mysql.createPool({
  ...connection,
  waitForConnections: true,
  charset: 'utf8mb4',
  // Kembalikan DATETIME sebagai string apa adanya agar payload konsisten dengan ekspor ScanWH.
  dateStrings: true,
  // DECIMAL (grossKg, Kg, SUM) dikembalikan sebagai angka JSON, bukan teks "10.00".
  decimalNumbers: true,
});

// Untuk log: tanpa password.
const connectionInfo = {
  host: connection.host,
  port: connection.port,
  user: connection.user,
  database: connection.database,
};

module.exports = { pool, connection: connectionInfo };
