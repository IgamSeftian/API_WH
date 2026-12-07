const config = require('./config');
const { initSchema, pool } = require('./db');
const { app } = require('./app');

async function main() {
  try {
    await initSchema();
    console.log(
      `[ScanWH API] Database terhubung: ${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`,
    );
  } catch (error) {
    console.error('[ScanWH API] Gagal menyiapkan database:', error.message);
    console.error('Periksa DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME di .env.');
    process.exitCode = 1;
    await pool.end().catch(() => {});
    return;
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(`[ScanWH API] Berjalan di http://${config.host}:${config.port}`);
    console.log(`[ScanWH API] Health check: http://127.0.0.1:${config.port}/api/health`);
    if (!config.apiToken) {
      console.warn('[ScanWH API] API_TOKEN kosong: endpoint terbuka tanpa autentikasi.');
    }
  });

  const shutdown = async () => {
    console.log('[ScanWH API] Menghentikan server...');
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
