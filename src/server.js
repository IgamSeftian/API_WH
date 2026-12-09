const config = require('./config');
const { connection } = require('./ConDB');
const { initSchema, pool } = require('./db');
const { app } = require('./app');

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// MySQL (terutama di Docker) bisa belum siap saat API start: coba beberapa kali.
async function initSchemaWithRetry() {
  const attempts = Math.max(1, config.db.connectRetries);
  for (let attempt = 1; ; attempt += 1) {
    try {
      await initSchema();
      return;
    } catch (error) {
      const retryable = !['ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_DBACCESS_DENIED_ERROR']
        .includes(error.code);
      if (!retryable || attempt >= attempts) throw error;
      console.warn(
        `[ScanWH API] Database belum siap (${error.code || error.message}), `
        + `coba lagi ${attempt}/${attempts - 1}...`,
      );
      await sleep(config.db.connectRetryDelayMs);
    }
  }
}

async function main() {
  try {
    await initSchemaWithRetry();
    console.log(
      `[ScanWH API] Database terhubung: ${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
    );
  } catch (error) {
    console.error('[ScanWH API] Gagal menyiapkan database:', error.message);
    console.error('Periksa DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME di .env.');
    process.exitCode = 1;
    await pool.end().catch(() => {});
    return;
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(`[ScanWH API] Berjalan di http://${config.host}:${config.port} (NODE_ENV=${config.nodeEnv})`);
    console.log(`[ScanWH API] Health check: http://127.0.0.1:${config.port}/api/health`);
    if (!config.apiToken) {
      console.warn('[ScanWH API] API_TOKEN kosong: endpoint terbuka tanpa autentikasi.');
    }
  });

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[ScanWH API] ${signal} diterima, menghentikan server...`);
    // Paksa keluar bila masih ada request/koneksi yang menggantung.
    setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
