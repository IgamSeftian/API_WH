const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  charset: 'utf8mb4',
  // Kembalikan DATETIME sebagai string apa adanya agar payload konsisten dengan ekspor ScanWH.
  dateStrings: true,
});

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

// Container No aktif yang diinput dari halaman web lalu dibaca aplikasi APK.
// Selalu satu baris (Id = 1).
const CREATE_CONTAINER_TABLE = `
CREATE TABLE IF NOT EXISTS \`Container_Active\` (
  \`Id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`ContainerNo\` VARCHAR(11) NOT NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`Id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

// Daftar container yang dikirim APK (POST /api/listing-pallets) dan ikut
// digabungkan pada GET /api/listing-pallets.
const CREATE_PALLET_LISTING_TABLE = `
CREATE TABLE IF NOT EXISTS \`Pallet_Listing\` (
  \`PalletNo\` VARCHAR(11) NOT NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`PalletNo\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

const CREATE_CONTAINERS_TABLE = `
CREATE TABLE IF NOT EXISTS \`Containers\` (
  \`ContainerNo\` VARCHAR(11) NOT NULL,
  \`UserID\` VARCHAR(100) NOT NULL,
  \`IsArrivalCheck\` TINYINT(1) NOT NULL DEFAULT 0,
  \`Addtime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`UpdateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`ContainerNo\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

async function initSchema() {
  await pool.query(CREATE_ARRIVAL_TABLE);
  await pool.query(CREATE_PHOTOS_TABLE);
  await pool.query(CREATE_OPTIONAL_DEFECTS_TABLE);
  await pool.query(CREATE_CONTAINER_TABLE);
  await pool.query(CREATE_CONTAINERS_TABLE);
  await pool.query(CREATE_PALLET_LISTING_TABLE);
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
  // Type foto bisa berupa nama optional defect (maks 64 karakter).
  const [photoTypeColumns] = await pool.query(
    'SHOW COLUMNS FROM `Arrival_Check_Photos` LIKE ?',
    ['Type'],
  );
  if (photoTypeColumns.length && String(photoTypeColumns[0].Type).toLowerCase() !== 'varchar(64)') {
    await pool.query('ALTER TABLE `Arrival_Check_Photos` MODIFY COLUMN `Type` VARCHAR(64) NOT NULL');
  }
  await pool.query(
    'INSERT IGNORE INTO `Containers` (`ContainerNo`, `UserID`, `Addtime`, `UpdateTime`) '
    + 'SELECT `ContainerNo`, `UserID`, `UpdateTime`, `UpdateTime` FROM `Container_Active` WHERE `Id` = 1',
  );
}

module.exports = { pool, initSchema };
