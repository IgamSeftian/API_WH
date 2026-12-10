const config = require('./config');
const { pool } = require('./ConDB');

// Skema sama dengan yang dihasilkan menu Export Data (SQL) di aplikasi ScanWH.
const CREATE_ARRIVAL_TABLE = `
CREATE TABLE IF NOT EXISTS \`Arrival_Check_Tmp\` (
  \`PalletNo\` VARCHAR(11) NOT NULL,
  \`SackNo\` TINYINT UNSIGNED NOT NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`Addtime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  \`grossKg\` DECIMAL(10,2) NULL,
  \`ngNetoQty\` INT NULL, \`ngNetoKg\` DECIMAL(10,2) NULL,
  \`ngMgQty\` INT NULL, \`ngMgKg\` DECIMAL(10,2) NULL,
  \`ngMfQty\` INT NULL, \`ngMfKg\` DECIMAL(10,2) NULL,
  \`ngDrQty\` INT NULL, \`ngDrKg\` DECIMAL(10,2) NULL,
  \`ngWrQty\` INT NULL, \`ngWrKg\` DECIMAL(10,2) NULL,
  \`ngIsQty\` INT NULL, \`ngIsKg\` DECIMAL(10,2) NULL,
  \`ngScQty\` INT NULL, \`ngScKg\` DECIMAL(10,2) NULL,
  \`ngCrQty\` INT NULL, \`ngCrKg\` DECIMAL(10,2) NULL,
  \`ngOsQty\` INT NULL, \`ngOsKg\` DECIMAL(10,2) NULL,
  \`ngUsQty\` INT NULL, \`ngUsKg\` DECIMAL(10,2) NULL,
  \`ngNemQty\` INT NULL, \`ngNemKg\` DECIMAL(10,2) NULL,
  PRIMARY KEY (\`PalletNo\`, \`SackNo\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

const CREATE_PHOTOS_TABLE = `
CREATE TABLE IF NOT EXISTS \`Arrival_Check_Photos\` (
  \`PalletNo\` VARCHAR(11) NOT NULL,
  \`SackNo\` TINYINT UNSIGNED NOT NULL,
  \`Type\` VARCHAR(64) NOT NULL,
  \`Mime\` VARCHAR(32) NOT NULL,
  \`Base64\` LONGTEXT NOT NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`PalletNo\`, \`SackNo\`, \`Type\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

const CREATE_OPTIONAL_DEFECTS_TABLE = `
CREATE TABLE IF NOT EXISTS \`Arrival_Check_Optional_Defects\` (
  \`PalletNo\` VARCHAR(11) NOT NULL,
  \`SackNo\` TINYINT UNSIGNED NOT NULL,
  \`DefectName\` VARCHAR(64) NOT NULL,
  \`Qty\` INT NULL,
  \`Kg\` DECIMAL(10,2) NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`PalletNo\`, \`SackNo\`, \`DefectName\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

const CREATE_CONTAINERS_TABLE = `
CREATE TABLE IF NOT EXISTS \`Containers\` (
  \`ContainerNo\` VARCHAR(11) NOT NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`IsArrivalCheck\` TINYINT(1) NOT NULL DEFAULT 0,
  \`IsActive\` TINYINT(1) NOT NULL DEFAULT 0,
  \`Addtime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`ContainerNo\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

// Jejak aktivitas API (push/get/update dari APK). Deskripsi memuat kode mentahan
// yang dikirim APK, dipotong sesuai TRACE_MAX_CHARS.
const CREATE_TRACE_LOG_TABLE = `
CREATE TABLE IF NOT EXISTS \`TraceLog\` (
  \`Id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`Tipe\` VARCHAR(16) NOT NULL,
  \`Deskripsi\` LONGTEXT NULL,
  \`Addtime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`Id\`),
  KEY \`idx_TraceLog_Addtime\` (\`Addtime\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

// Akun operator untuk GET /api/login. Password disimpan apa adanya (plain text)
// sesuai kebutuhan internal; jangan pakai di jaringan terbuka.
const CREATE_USERS_TABLE = `
CREATE TABLE IF NOT EXISTS \`Users\` (
  \`UserID\` VARCHAR(100) NOT NULL,
  \`Password\` VARCHAR(100) NOT NULL,
  \`Addtime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`UserID\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

async function initSchema() {
  await pool.query(CREATE_ARRIVAL_TABLE);
  await pool.query(CREATE_PHOTOS_TABLE);
  await pool.query(CREATE_OPTIONAL_DEFECTS_TABLE);
  await pool.query(CREATE_CONTAINERS_TABLE);
  await pool.query(CREATE_TRACE_LOG_TABLE);
  await pool.query(CREATE_USERS_TABLE);
  // Seed satu akun default hanya bila tabel Users masih kosong, supaya APK bisa
  // login setelah instalasi. Akun lain ditambah langsung lewat SQL.
  const [userCount] = await pool.query('SELECT COUNT(*) AS `total` FROM `Users`');
  if (Number(userCount[0]?.total || 0) === 0) {
    await pool.query('INSERT INTO `Users` (`UserID`, `Password`) VALUES (?, ?)', [
      config.defaultLoginUser,
      config.defaultLoginPassword,
    ]);
  }
  // Database lama mungkin belum punya kolom IsArrivalCheck; CREATE TABLE tidak mengubah tabel yang sudah ada.
  const [isArrivalCheckColumns] = await pool.query(
    'SHOW COLUMNS FROM `Containers` LIKE ?',
    ['IsArrivalCheck'],
  );
  if (isArrivalCheckColumns.length === 0) {
    await pool.query(
      'ALTER TABLE `Containers` ADD COLUMN `IsArrivalCheck` TINYINT(1) NOT NULL DEFAULT 0 AFTER `UserID`',
    );
  }
  // Banyak container boleh aktif sekaligus. Container_Active lama dipindahkan sekali ke flag IsActive.
  const [isActiveColumns] = await pool.query(
    'SHOW COLUMNS FROM `Containers` LIKE ?',
    ['IsActive'],
  );
  if (isActiveColumns.length === 0) {
    await pool.query(
      'ALTER TABLE `Containers` ADD COLUMN `IsActive` TINYINT(1) NOT NULL DEFAULT 0 AFTER `IsArrivalCheck`',
    );
    const [legacyTables] = await pool.query("SHOW TABLES LIKE 'Container_Active'");
    if (legacyTables.length > 0) {
      await pool.query(
        'INSERT INTO `Containers` (`ContainerNo`, `UserID`, `IsActive`) '
        + 'SELECT `ContainerNo`, `UserID`, 1 FROM `Container_Active` '
        + 'ON DUPLICATE KEY UPDATE `IsActive` = 1',
      );
    }
  }
  // Type foto bisa berupa nama optional defect (maks 64 karakter).
  const [photoTypeColumns] = await pool.query(
    'SHOW COLUMNS FROM `Arrival_Check_Photos` LIKE ?',
    ['Type'],
  );
  if (photoTypeColumns.length && String(photoTypeColumns[0].Type).toLowerCase() !== 'varchar(64)') {
    await pool.query('ALTER TABLE `Arrival_Check_Photos` MODIFY COLUMN `Type` VARCHAR(64) NOT NULL');
  }
}

module.exports = { pool, initSchema };
