# NoteForAi - API WH (ScanWH API)

## Ringkasan
REST API Node.js/Express untuk menerima data **Arrival Check** dari aplikasi Android
**ScanWH** (Flutter) dan menyimpannya ke MySQL. Sejak 7 Des 2026 API dipisahkan dari
repo Flutter (`C:\Igam\ScanWH\api`) menjadi project mandiri di `C:\Igam\API_WH`.

Selain API, project ini menyajikan **halaman data** (grid Arrival Check + child grid
foto) untuk memeriksa data yang sudah masuk tanpa membuka HeidiSQL/phpMyAdmin.

## Stack
- Node.js (CommonJS, `require`)
- Express 4, `cors`, `dotenv`, `mysql2/promise` (connection pool), `pdfkit` (PDF report)
- Frontend statis vanilla HTML/CSS/JS (tanpa build step, tanpa framework)
- MySQL/MariaDB

## Struktur Folder
```
API_WH/
├─ src/
│  ├─ app.js       # routes, validasi, middleware auth + error, static serving
│  ├─ ConDB.js     # pengaturan koneksi DB + pool MySQL (ubah koneksi di sini)
│  ├─ config.js    # baca .env (PORT, API_TOKEN, batas ukuran, pallet list, WhatsApp)
│  ├─ whatsapp.js  # pengirim WhatsApp Cloud API (Meta) + normalisasi nomor
│  ├─ download.js  # PDF Report Arrival Check/Berat Awal + ZIP foto (untuk /api/Download)
│  ├─ docimport.js # isi template surat impor (.doc) halaman /DocImport
│  ├─ doc-templates/ # template RTF bertoken surat (Pabean, Karantina Kuasa, Karantina Tugas)
│  ├─ linkcrypt.js # enkripsi/dekripsi AES-256-GCM parameter URL (salt dari config)
│  ├─ db.js        # skema CREATE TABLE IF NOT EXISTS + migrasi
│  └─ server.js    # entrypoint: initSchema lalu listen, graceful shutdown
├─ public/
│  ├─ index.html      # halaman data
│  ├─ styles.css      # tema biru/putih
│  ├─ app.js          # fetch API, render grid + child grid foto
│  ├─ container.html  # halaman Master Container (/api/container)
│  ├─ container.css   # style halaman container (dipakai juga halaman user)
│  ├─ container.js    # CRUD container, detail KG/Qty + gambar
│  ├─ user.html       # halaman Master User (/api/user)
│  ├─ user.js         # CRUD user + setting password
│  ├─ tracelog.html   # halaman Trace Log (/TraceLog, level 1)
│  ├─ tracelog.js     # filter/paging + detail log
│  ├─ browser-query.html # halaman Browser Query (/BrowserQuery, level 1)
│  ├─ browser-query.js   # editor SQL + tampilan hasil
│  ├─ control.html       # halaman Control (/Control, level 1)
│  ├─ control.js         # pengaturan notifikasi WA + versi ScanWH
│  ├─ doc-import.html    # halaman Doc Import (/DocImport): form surat impor
│  ├─ doc-import.js      # kirim isian form lalu unduh .doc
│  ├─ doc-import.css     # style tombol buat dokumen
│  ├─ admin-tools.css    # style bersama Trace Log & Browser Query
├─ installer/
│  ├─ install.bat      # dijalankan di mesin target (dari dalam exe)
│  ├─ uninstall.bat    # disalin ke folder instalasi
│  ├─ build-exe.ps1    # builder IExpress (payload.zip + node.zip)
│  └─ build-exe.bat    # wrapper klik-dua-kali untuk builder
├─ tools/
│  └─ encrypt-link.js  # buat parameter q terenkripsi untuk URL /api/Download
├─ dist/
│  └─ API_WH_Setup.exe # hasil build, tidak di-commit
├─ BuatExe.ps1     # wrapper build installer (meneruskan ke installer/build-exe.ps1)
├─ APK_SYNC_NOTES.md # kontrak sinkronisasi APK, disajikan di GET /api/apk-sync-notes
├─ start.ps1       # jalankan API di background (prompt kembali) + logs/api.log
├─ stat.ps1        # cek proses, port, dan health API (exit 0 = sehat)
├─ stop.ps1        # hentikan proses node API
├─ push.ps1        # commit semua perubahan lalu git push
├─ start-api.cmd   # jalankan API (foreground) + tulis logs/api.log
├─ stop-api.bat    # hentikan proses node milik folder ini
├─ .env            # konfigurasi aktif (JANGAN commit, berisi kredensial)
├─ .env.example    # template konfigurasi
├─ package.json    # npm start / npm run dev (node --watch)
├─ NoteForAi.md    # dokumen ini
└─ README.md       # panduan singkat
```

## Konfigurasi (`src/config.js`, `src/ConDB.js`)
Konfigurasi umum dibaca dari `.env` di root project. Koneksi database (host, port,
user, password, nama DB, pool) diatur langsung di `src/ConDB.js` — ubah di file
itu bila server database berubah. Nilai `DB_*` lama di `.env` sudah tidak dipakai.

| Key | Default | Keterangan |
| --- | --- | --- |
| `PORT` | 8080 | Port HTTP |
| `HOST` | 0.0.0.0 | Agar bisa diakses HP di LAN |
| `PALLET_LIST_TABLE` | `Containers` | Tabel sumber GET `/api/listing-pallets` |
| `PALLET_LIST_COLUMN` | `ContainerNo` | Kolom sumber daftar container |
| `API_TOKEN` | (kosong) | Jika diisi, semua `/api/*` (kecuali health) wajib token |
| `PHOTO_MAX_BYTES` | 8388608 | Batas 1 foto setelah base64 di-decode |
| `BODY_LIMIT` | 40mb | Batas payload JSON |
| `DEFAULT_LOGIN_USER` | `igam` | Akun login default, diisi hanya saat tabel `Users` kosong |
| `DEFAULT_LOGIN_PASSWORD` | `123` | Password akun login default |
| `TRACE_LOG` | `1` | `0`/`false`/`off` mematikan pencatatan `TraceLog` |
| `TRACE_MAX_CHARS` | 20000 | Batas panjang `TraceLog.Deskripsi` (sisanya dipotong) |
| `WA_TOKEN` | (kosong) | Token WhatsApp Cloud API (Meta); kosong = notifikasi WA mati |
| `WA_PHONE_NUMBER_ID` | (kosong) | Phone Number ID WhatsApp Cloud API |
| `WA_API_VERSION` | `v22.0` | Versi Graph API WhatsApp |
| `DOWNLOAD_SALT` | `M@rl` | Salt enkripsi parameter `q` di URL `/api/Download` |

Konfigurasi aktif saat ini: MySQL remote `192.168.0.23:3306`, user `root`,
database `opration` (lihat `src/ConDB.js`).

## Skema Database
Tabel `Arrival_Check_*`, `Containers`, `Continers_apk`, `TraceLog`, dan `Users` dibuat otomatis
saat start. Tabel `Container_Active` (lama) **tidak** lagi dibuat otomatis oleh API.
`Arrival_Check_Tmp` — PK (`PalletNo`, `SackNo`)
- `PalletNo` VARCHAR(11), `SackNo` TINYINT UNSIGNED
- `UserID` VARCHAR(100), `Addtime` DATETIME, `UpdateTime` DATETIME
- `grossKg` DECIMAL(10,2)
- Pasangan Qty/Kg per jenis NG: `ngNeto`, `ngMg`, `ngMf`, `ngDr`, `ngWr`, `ngIs`,
  `ngSc`, `ngCr`, `ngOs`, `ngUs`, `ngNem` (Qty INT, Kg DECIMAL(10,2))

`Arrival_Check_Photos` — PK (`PalletNo`, `SackNo`, `Type`)
- `Mime` VARCHAR(32), `Base64` LONGTEXT, `UserID`, `UpdateTime`

`Arrival_Check_Optional_Defects` — PK (`PalletNo`, `SackNo`, `DefectName`)
- `Qty` INT NULL, `Kg` DECIMAL(10,2) NULL, `UserID`, `UpdateTime`

`Containers` — PK (`ContainerNo`)
- `UserID`, `IsArrivalCheck` TINYINT(1) DEFAULT 0, `IsActive` TINYINT(1) DEFAULT 0,
  `Addtime`, `UpdateTime`
- Migrasi startup menambah kolom `IsArrivalCheck`/`IsActive` bila tabel lama belum
  memilikinya; isi `Container_Active` lama dipindahkan sekali ke `IsActive = 1`.
- `IsActive` boleh 1 pada banyak baris (banyak container aktif sekaligus).

`Container_Active` — tabel lama satu baris (`Id` = 1); tidak dipakai lagi setelah migrasi
(dan tidak dibuat otomatis).

`TraceLog` — jejak aktivitas API (dibuat otomatis)
- `Id` BIGINT UNSIGNED AUTO_INCREMENT (PK), `Addtime` DATETIME (index)
- `Tipe` VARCHAR(16): `GET`, `PUSH` (POST), `UPDATE` (PUT/PATCH), `DELETE`
- `Deskripsi` LONGTEXT: method + URL + status + durasi, lalu body mentahan
  yang dikirim APK (JSON disanitasi: field `Password` dijadikan `***`),
  dipotong sesuai `TRACE_MAX_CHARS`.
- Dicatat oleh middleware untuk semua `/api/*` kecuali `/api/health`,
  `/api/tracelog`, `/api/query`, dan `/api/settings` (aktivitas halaman Trace Log/
  Browser Query/Control tidak ikut dicatat); GET `/api/session` dari halaman
  `/TraceLog`, `/BrowserQuery`, dan `/Control` juga tidak dicatat; kegagalan
  menulis log tidak menggagalkan request.

`Users` — PK (`UserID`) untuk validasi `GET /api/login`
- `Password` VARCHAR(100) (disimpan apa adanya), `Level` TINYINT DEFAULT 1, `Addtime`, `UpdateTime`
- `WhatappsNo` VARCHAR(20) NULL: nomor WhatsApp user (dinormalisasi, mis. `628123456789`);
  migrasi startup menambah kolom bila belum ada.
- `FonnteTokenWA` VARCHAR(100) NULL: token Fonnte WhatsApp per user (kredensial;
  API hanya mengembalikan `HasFonnteToken` 0/1, token tidak pernah dikirim balik);
  migrasi startup menambah kolom bila belum ada.
- `Level` hak akses halaman web: 1 = Full Akses, 2 = Full Akses tanpa Menu User,
  5 = hanya View tanpa Menu User. Migrasi startup menambah kolom `Level` bila belum ada.
- Dibuat otomatis; bila tabel kosong diisi satu akun default dari
  `DEFAULT_LOGIN_USER`/`DEFAULT_LOGIN_PASSWORD` (Level 1). Akun lain lewat UI Master Users.

`App_Settings` — pengaturan aplikasi (dibuat otomatis)
- `Name` VARCHAR(64) PK, `Value` TEXT NULL, `UserID`, `UpdateTime`
- Dipakai halaman `/Control`: `WaNotifMulai`, `WaNotifSelesai` (daftar nomor WA
  dipisah koma), `FonnteToken` (token gateway Fonnte untuk mengirim WA),
  `ScanWhVersion` (versi APK wajib untuk save/push; kosong =
  validasi mati), dan `LoginVersionAllowed` (versi APK yang boleh login; kosong =
  semua versi boleh).

`Continers_apk` (nama tabel sesuai permintaan; dulu `Pallet_Listing`) — PK (`PalletNo`)
- Daftar container yang dikirim APK lewat `POST /api/listing-pallets`; `UserID`, `UpdateTime`.
- Butuh approval sebelum masuk ke `Containers`: `IsApproved` TINYINT(1) DEFAULT 0,
  `ApprovedBy`, `ApprovedAt`, `Addtime`, `UpdateTime`.
- Ikut digabungkan pada `GET /api/listing-pallets` (tetap disaring `IsArrivalCheck = 0`).
- Dibuat otomatis saat start. Bila tabel lama `Pallet_Listing` ada, isinya dipindahkan sekali.

Pool memakai `dateStrings: true` supaya DATETIME dikembalikan sebagai string
`YYYY-MM-DD HH:mm:ss` (konsisten dengan payload ekspor aplikasi).

## Endpoint
Semua response JSON `{ ok: true, ... }`; error `{ ok: false, error }`.
Jika `API_TOKEN` diisi: header `Authorization: Bearer <token>` atau `x-api-token`.

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/api/health` | Cek server + koneksi DB (tanpa token) |
| GET | `/api/login` | Validasi akun operator (tanpa token); body JSON `{ UserID, Password, Version }` |
| POST | `/api/arrival-checks` | Upsert satu/banyak record (`{ UserID, records: [...] }`) |
| POST | `/api/arrival-checks/photos` | Upsert foto (`{ UserID, photos: [{ PalletNo, SackNo, Type, Mime, Base64 }] }`) |
| GET | `/api/arrival-checks?palletNo=&sackNo=&limit=&offset=&updatedSince=` | Daftar record (limit 1..5000, default 500; `updatedSince` filter `UpdateTime >=`) |
| GET | `/api/listing-pallets` | Gabungan master list + `Continers_apk` dengan `IsArrivalCheck = 0`, unik, trim/uppercase |
| POST | `/api/listing-pallets` | Upsert daftar container dari APK ke `Continers_apk` (`{ UserID, pallets: [...] }`), menunggu approval |
| GET | `/api/container-apk` | Daftar `Continers_apk` + status approval dan `InContainers` (sudah masuk `Containers` atau belum) |
| POST | `/api/container-apk/approve` | Setujui container APK (`{ UserID, pallets: [...] }`): masukkan ke `Containers` lalu `IsApproved = 1` |
| POST | `/api/container-apk/:palletNo/unapprove` | Batalkan approval (container tetap di `Containers`) |
| DELETE | `/api/container-apk/:palletNo` | Hapus container APK dari daftar |
| GET | `/api/arrival-checks/:palletNo/:sackNo` | Satu record |
| GET | `/api/arrival-checks/:palletNo/:sackNo/photos` | Foto milik record (Type, Mime, Base64, UpdateTime) |
| GET | `/api/Download` | Unduh container: body JSON `{ UserID, ContainerNo, Type }`; `Type: "Report"` -> PDF Report Arrival Check + Berat Awal, `Type: "Foto"` -> ZIP semua foto (`{ContainerNo}_Foto.zip`). Bisa juga lewat query `?ContainerNo=&Type=` (nilai boleh Base64 URL-safe hasil XOR salt `DOWNLOAD_SALT` dari QR APK), atau `?q=` berisi `ContainerNo=...&Type=...` terenkripsi (barcode; buat dengan `node tools/encrypt-link.js`) |
| GET | `/api/arrival-checks/:palletNo/:sackNo/optional-defects` | Optional defect milik record |
| GET | `/api/pallets` | Daftar palet + jumlah karung |
| GET | `/api/container` | Container aktif: `container` (pertama) + `containers` (semua aktif) |
| POST | `/api/container` | Tandai satu container aktif (tidak menonaktifkan yang lain) |
| DELETE | `/api/container` | Nonaktifkan semua container aktif |
| GET | `/api/containers` | Daftar container (`IsActive`, `IsArrivalCheck`, `BeratAwal` = total `grossKg`) + `active` pertama |
| POST | `/api/containers` | Tambah container (`{ ContainerNo, UserID }`); 409 bila sudah ada |
| PUT | `/api/containers/:containerNo` | Ubah `ContainerNo`/`UserID` container (404 bila tidak ada, 409 bila bentrok); jika `ContainerNo` berubah, nomor lama ikut diganti di `Arrival_Check_Tmp`, `Arrival_Check_Photos`, `Arrival_Check_Optional_Defects`, dan `Continers_apk` (satu transaksi) |
| POST | `/api/containers/:containerNo/activate` | Aktifkan container |
| POST | `/api/containers/:containerNo/deactivate` | Nonaktifkan container |
| DELETE | `/api/containers/:containerNo` | Hapus container + foto (`Arrival_Check_Photos`) & optional defect miliknya |
| GET | `/api/apk-sync-notes` | Dokumen `APK_SYNC_NOTES.md` (Markdown) untuk APK; mengikuti auth token |
| GET | `/api/users` | Daftar user (tanpa password) |
| POST | `/api/users` | Tambah user (`{ UserID, Password }`); 409 bila sudah ada |
| PUT | `/api/users/:userId` | Ubah `UserID`/`Password` user (404 bila tidak ada, 409 bila bentrok) |
| DELETE | `/api/users/:userId` | Hapus user |
| GET | `/api/tracelog` | Data TraceLog untuk halaman Trace Log (sesi web level 1; filter `tipe`, `q`, `limit`, `offset`) |
| DELETE | `/api/tracelog` | Hapus semua data TraceLog (tombol "Hapus Semua"; sesi web level 1) |
| POST | `/api/query` | Jalankan satu perintah SQL dari halaman Browser Query (`{ sql }`; sesi web level 1) |
| GET | `/api/settings` | Pengaturan `WaNotifMulai`, `WaNotifSelesai`, `ScanWhVersion` + status WA (sesi web level 1) |
| PUT | `/api/settings` | Simpan pengaturan (`{ WaNotifMulai, WaNotifSelesai, ScanWhVersion }`; sesi web level 1) |
| GET | `/` | Halaman data (static dari `public/`) |
| GET | `/api/container` (browser) | Halaman kelola container bila `Accept: text/html` |
| GET | `/api/user` (browser) | Halaman kelola user bila `Accept: text/html` (JSON dialihkan ke `/api/users`) |
| GET | `/TraceLog` | Halaman Trace Log (hanya level 1 / Full Akses) |
| GET | `/BrowserQuery` | Halaman Browser Query (hanya level 1 / Full Akses) |
| GET | `/Control` | Halaman Control: notifikasi WA & versi ScanWH (hanya level 1 / Full Akses) |
| GET | `/DocImport` | Halaman Doc Import: form pembuatan surat impor (.doc) |
| POST | `/api/doc-import/generate` | Buat surat impor (.doc) dari template: body `{ docType, fields }` (lihat bagian Doc Import) |

### Login operator (`GET /api/login`)

APK memvalidasi login ke server sebelum masuk Main Menu. Endpoint ini publik
(tidak memerlukan `API_TOKEN`) dan memakai body JSON pada request GET:

```json
{ "UserID": "igam", "Password": "123", "Version": "1.0.0+1" }
```

`Version` adalah versi APK. Bila `LoginVersionAllowed` di `/Control` diisi,
versi harus sama (versi penuh `1.0.0+1`, atau tanpa akhiran build `1.0.0`);
kosong = semua versi boleh. Response selalu HTTP 200 untuk kredensial yang
diproses (kecuali body kosong -> 400): sukses
`{ "status": "Sukses", "VersionAllowed": true, "Msg": "Login berhasil" }`,
versi ditolak `{ "status": "Gagal", "VersionAllowed": false,
"Msg": "Program anda belum Update,, tidak bisa login" }`, akun gagal
`{ "status": "Gagal", "Msg": "Password Salah" }` atau
`{ "status": "Gagal", "Msg": "User tidak ditemukan" }`. APK membandingkan
`status` secara case-insensitive dan membaca `VersionAllowed`.
Akun dicek ke tabel `Users`.
Sesi 4 jam disimpan di sisi APK; tidak ada endpoint tambahan.

### Penanda IsArrivalCheck

`Containers.IsArrivalCheck` menjadi 1 hanya jika semua 20 karung container sudah
diisi Standard (`ngNetoQty` dan `ngNetoKg` terisi); kurang dari 20 tetap 0. Status
dihitung ulang setiap `POST /api/arrival-checks`.
`GET /api/listing-pallets` tidak menyaring `IsArrivalCheck`: container yang sudah
selesai Arrival Check tetap dikirim ke APK selama `Containers.IsActive = 1`
(baik dari master list maupun `Continers_apk`).
Halaman kelola container (`/api/container` di browser) menampilkan status ini per container.

### Notifikasi WhatsApp Mulai/Selesai

Dikirim saat `POST /api/arrival-checks`:
- **Mulai**: container yang sebelumnya belum punya karung sama sekali menerima
  karung pertamanya. Pesan: `ContainerNo <No> Telah memulai Arrival Check`.
- **Selesai**: `Containers.IsArrivalCheck` berubah dari 0 ke 1 (20/20 Standard).
  Pesan: `ContainerNo <No> Telah Selesai Arrival Check, anda dapat melihat detail
  pada https://apiwh.saprodi.click/Main`.
Nomor penerima diatur di halaman `/Control` (List Nomor Notifikasi Mulai/Selesai,
dipilih dari `Users.WhatappsNo`). Pengiriman memakai token **Fonnte**
(`App_Settings.FonnteToken`, `GET https://api.fonnte.com/send?token=&target=&message=`);
bila token kosong tetapi `WA_TOKEN`/`WA_PHONE_NUMBER_ID` diisi, dipakai WhatsApp
Cloud API (Meta). Pengiriman berjalan di latar belakang (tidak menahan respons
APK); kegagalan hanya dicatat di console.

### Validasi versi ScanWH

Bila `ScanWhVersion` diisi di `/Control`, `POST /api/arrival-checks`,
`POST /api/arrival-checks/photos`, dan `POST /api/listing-pallets` menolak
request (HTTP 400) saat versi APK tidak sama dengan versi wajib. Versi APK dibaca
dari header `X-ScanWH-Version` atau field body `AppVersion`/`Version`. Kosong =
validasi mati.

### Panduan GET, push (POST), dan CRUD melalui UI

Contoh di bawah memakai PowerShell. Ganti `$baseUrl` dengan alamat server yang bisa dijangkau perangkat, dan isi `$headers` bila `API_TOKEN` aktif. Health bersifat publik; endpoint API lainnya tetap memerlukan token jika konfigurasi token diaktifkan.

```powershell
$baseUrl = 'http://192.168.0.23:8080'
$headers = @{ Authorization = 'Bearer TOKEN_ANDA' }
```

#### GET data

Ambil daftar pallet untuk pilihan/filter aplikasi:

```powershell
Invoke-RestMethod "$baseUrl/api/listing-pallets" -Headers $headers
```

Ambil semua karung untuk satu pallet (maksimum 5000), termasuk Berat Awal,
field Qty/KG, waktu, dan `optionalDefects`:

```powershell
Invoke-RestMethod "$baseUrl/api/arrival-checks?palletNo=SEGU9064540&limit=5000" -Headers $headers
```

Ambil satu record. Jika kombinasi pallet dan karung tidak ada, server merespons
HTTP 404. Foto dibaca terpisah agar Base64 tidak membebani daftar record:

```powershell
Invoke-RestMethod "$baseUrl/api/arrival-checks/SEGU9064540/1" -Headers $headers
Invoke-RestMethod "$baseUrl/api/arrival-checks/SEGU9064540/1/photos" -Headers $headers
```

#### Push atau simpan data dengan POST

HP 1 dapat mengirim Berat Awal minimal. Server membuat record bila belum ada;
record bisa dibaca perangkat lain melalui GET:

```powershell
$body = @{
  UserID = 'operator1'
  records = @(@{ palletNo = 'SEGU9064540'; sackNo = 1; grossKg = 17.90 })
} | ConvertTo-Json -Depth 8
Invoke-RestMethod "$baseUrl/api/arrival-checks" -Method Post -Headers $headers `
  -ContentType 'application/json' -Body $body
```

Untuk HP 2, GET pallet terlebih dahulu, gabungkan hasil server dengan edit lokal,
lalu kirim snapshot lengkap record. Sertakan `grossKg` hasil GET supaya Berat Awal
tetap tersedia. POST adalah upsert snapshot penuh untuk kolom Qty/KG tetap yang
dikirim aplikasi lama: field tersebut yang tidak dikirim akan menjadi `NULL`.
Optional defect yang dikirim disimpan di tabel tersendiri. Field `grossKg` yang
tidak dikirim atau `null` mempertahankan nilai server; angka yang dikirim
mengubahnya.

```powershell
$body = @{
  UserID = 'operator2'
  records = @(@{
    palletNo = 'SEGU9064540'; sackNo = 1; grossKg = 17.90
    ngNetoQty = 12; ngNetoKg = 12.30; ngDrQty = 1; ngDrKg = 0.40
    optionalDefects = @{ TNF = @{ qty = 1; kg = 0.10 } }
  })
} | ConvertTo-Json -Depth 8
Invoke-RestMethod "$baseUrl/api/arrival-checks" -Method Post -Headers $headers `
  -ContentType 'application/json' -Body $body
```

Foto di-push melalui endpoint khusus `POST /api/arrival-checks/photos` dengan
payload `{ UserID, photos: [{ PalletNo, SackNo, Type, Mime, Base64 }] }`.

#### Operasi CRUD melalui halaman web

Buka `http://<alamat-server>:8080/`. Halaman ini saat ini menyediakan operasi
berikut:

- **Read Arrival Check:** gunakan filter Container No, Karung, dan Limit lalu
  tekan **Tampilkan**. Pilih baris untuk membaca foto. Centang muat ulang otomatis
  untuk refresh berkala. **Reset** mengosongkan filter dan memuat ulang grid.
- **Create/Update Container No aktif:** isi Container No dan User, lalu tekan
  **Simpan**. UI mengirim `POST /api/container` dan container itu ditandai aktif
  tanpa menonaktifkan yang lain (`IsActive = 1`). Nilai ini dapat dibaca melalui
  `GET /api/container`; **Nonaktifkan Semua** mengirim `DELETE /api/container`.
- **Kelola container:** halaman `http://<alamat-server>:8080/MasterContainers` atau
  `http://<alamat-server>:8080/api/container` (browser) untuk tambah/edit/hapus serta
  mengaktifkan/menonaktifkan banyak container sekaligus.
- **Kelola user:** halaman `http://<alamat-server>:8080/MasterUsers` atau
  `http://<alamat-server>:8080/api/user` (browser) untuk
  menambah user dan mengatur password. Grid user tidak menampilkan password,
  tetapi `GET /api/users` ikut mengembalikan `Password` agar form Edit/Password
  terisi otomatis (nilai di TraceLog tetap disamarkan `***`). Saat menambah user,
  UserID, Password, dan No. WhatsApp wajib diisi; edit mengirim password lewat
  `PUT /api/users/:userId`.
- **Login halaman web:** `http://<alamat-server>:8080/login` (wajib sebelum membuka
  halaman web). Setelah login langsung masuk ke **`/Main`** (dashboard gudang);
  `next` hanya dipakai bila halaman yang dituju sebelumnya memang memintanya.
  Sesi disimpan di cookie `scanwh_session`
  (HttpOnly, 4 jam); logout lewat `POST /logout`. Halaman memakai tabel `Users`
  yang sama dengan login APK. Menu bar di topbar (tombol **Menu**, bisa
  hide/show, tersimpan di localStorage) berisi tautan Main Gudang, Master Containers,
  Container APK, Data Arrival Check, Doc Import, sub menu **Tools Admin** (Master Users,
  Trace Log, Browser Query; hanya untuk level 1), dan Logout.
- **Main Gudang:** halaman `http://<alamat-server>:8080/Main` (wajib login;
  `/home` dan `/dashboard` dialihkan ke sini). Menampilkan KPI (total container,
  aktif, arrival check selesai/belum, menunggu approval APK, total Berat Awal),
  tabel status container (Berat Awal, karung x/20, progres, status),
  antrian approval APK, dan aktivitas terbaru. Data diambil dari
  `/api/containers`, `/api/arrival-checks`, `/api/container-apk`, `/api/health`.
- **Data Arrival Check:** halaman `http://<alamat-server>:8080/DataArrival`
  (wajib login; `/` dialihkan ke sini). Pilih No Container (combobox gabungan
  `/api/listing-pallets`, `/api/containers`, `/api/pallets`) lalu **Tampilkan**.
  Grid: `NO (No. Sack)` 1..20 + child kolom `Tuber (Qty)`/`Kg` untuk STANDARD,
  OVER SIZE, UNDERSIZE, DRY ROT, WET ROT, MECH. DMG, CRACK, MALFORMATION, SCABIES,
  NEMATODE, INSECT, Optional (kolom per nama defect), dan TOTAL. Ada tabel
  ringkasan container, tombol **Export Excel** (`.xls` HTML) dan **Copy**
  (tab-separated, siap tempel di Excel).
- **Arrival Check:** UI belum menyediakan form create, edit, atau delete record.
  Data Arrival Check hanya ditampilkan; pembuatan/pembaruan dilakukan lewat
  `POST /api/arrival-checks` dari APK atau klien API. Tidak ada endpoint DELETE.

UI halaman web (Master Containers, Master Users) wajib login lewat `/login`
(cookie sesi). UI belum mengirim header token API: bila `API_TOKEN` diisi,
permintaan API dari UI akan menerima 401 sampai UI ditambah dukungan input/token.
Jangan menonaktifkan token untuk jaringan yang tidak tepercaya hanya agar UI bisa
memuat data.

### Doc Import (halaman `/DocImport`)

Membuat surat impor `.doc` (isi RTF dari template surat contoh di
`C:\Igam\Contoh\Surat2`, disimpan di `src/doc-templates/` sebagai RTF bertoken
`@@NAMA@@`). Endpoint `POST /api/doc-import/generate` menerima body JSON
`{ docType, fields }` dan membalas file `application/msword` (nama file
`<Jenis Surat> - <BL/Invoice>.doc`):

- `docType`: `surat-kuasa-pabean`, `surat-kuasa-karantina`, atau `surat-tugas-karantina`.
- `fields`: `nomorSurat`, `tanggalSurat`, `namaMt`, `koli`, `blNo`, `blTgl`, `invNo`, `invTgl`,
  `nilai`, `penerbit`, `phytoNo`, `phytoTgl`, `cooNo`, `cooTgl`, `kepNo`, `kepTgl`.
  Tanggal dikirim `YYYY-MM-DD` lalu diformat `3 Desember 2026` (KEPMENTAN:
  `1-Okt-2026`). Field kosong menjadi teks kosong.
- `nomorSurat` dipakai baris `Nomor : <no> /ADM-IMP/MARL/ <bulan> /<tahun>`: bulan
  ditulis romawi dan tahun 2 digit, keduanya diambil otomatis dari `tanggalSurat`.
- Di halaman: `tanggalSurat` default tanggal hari ini, `nomorSurat` default nomor
  terpakai + 1 bila masih tahun yang sama (mulai 1 bila tahun berganti) dan naik
  lagi +1 setelah Surat Kuasa Pabean dibuat (masih bisa diedit), dan
  `kepNo`/`kepTgl` default dari proses sebelumnya; ketiganya disimpan di
  localStorage (`scanwh-doc-import-last`) setelah dokumen berhasil dibuat.
- `namaMt` hanya angkanya (mis. `84` -> "84 MT Certified Seed Potatoes Variety Bliss");
  `koli` hanya angka (unit BAGS tetap dari template); `nilai` hanya angka (prefix AUD tetap).
- Pemakaian per surat: Pabean semua field; Karantina Kuasa: invoice, BL, nilai,
  nama barang, phytosanitary, tanggal surat; Karantina Tugas: hanya tanggal surat.
- Sesi web level 5 (view) tidak bisa generate (POST /api ditolak 403); tombol di
  halaman dinonaktifkan.

### Aturan validasi (di `src/app.js`)
- `PalletNo`: wajib, di-trim, uppercase, maks 11 karakter.
- `SackNo`: integer 1..20.
- Field Qty: angka >= 0 dan integer; field Kg: angka >= 0; kosong => `NULL`.
- `UpdateTime`/`Addtime`: format `YYYY-MM-DD HH:mm:ss` atau ISO `T`; default sekarang.
  `Addtime` tidak ikut di-update saat upsert ulang.
- Nama optional defect: maks 64 karakter, hanya `A-Za-z0-9 ._-/&()`, wajib.
- Foto: `Type` 1..64 karakter `[A-Za-z0-9 ._\-/&()]` (boleh nama optional defect), Mime hanya `image/jpeg|png|webp`,
  Base64 valid, ukuran <= `PHOTO_MAX_BYTES`.
- Input PascalCase dan camelCase sama-sama diterima.
- POST adalah snapshot penuh untuk kolom Qty/KG lama: field yang tidak dikirim diubah menjadi `NULL`. `grossKg` aman dipertahankan bila tidak dikirim atau `null`, dan hanya berubah jika diberi angka. Tidak ada cek konflik versi; untuk HP 2 lakukan GET, gabungkan data lokal, lalu POST lengkap dengan Berat Awal.
- GET daftar/satu record menggabungkan `Arrival_Check_Optional_Defects` dalam `optionalDefects` object dengan pasangan `qty`/`kg`; foto tetap tidak dimuat ke respons record.

## Halaman Data (`public/`)
- URL: `http://<host>:<port>/` (contoh `http://127.0.0.1:8080/`).
- **Grid utama**: semua kolom `Arrival_Check_Tmp`, header sticky, scroll
  horizontal/vertikal. Filter Container No, Karung, Limit; tombol Tampilkan/Reset.
  (Label UI memakai "Container No"; nama kolom/parameter tetap `PalletNo` /
  `palletNo` agar kompatibel dengan aplikasi Flutter dan skema database.)
- **Child grid foto**: klik sebuah baris -> panel foto memuat
  `GET /api/arrival-checks/:palletNo/:sackNo/photos` dan menampilkan thumbnail
  (`data:<Mime>;base64,...`). Klik foto untuk memperbesar (overlay, Esc menutup).
- **Halaman Master Container**: `http://<host>:<port>/MasterContainers` (URL pendek,
  langsung halaman) atau `http://<host>:<port>/api/container` (browser);
  `/MasterContainer` dialihkan ke `/MasterContainers`, `/Countainer` dialihkan ke
  `/api/container`. APK tetap menerima JSON di `/api/container` (dibedakan dari
  header `Accept`). Fitur:
  - Grid daftar container dengan kolom **Berat Awal** (SUM `grossKg` semua karung
    container) sebelum **Arrival Check**; aktif/nonaktif boleh banyak.
  - Tambah/Edit memakai **popup modal**; tombol **+ Tambah** ada di header
    "Daftar Container".
  - Tombol ikon **Download** (tooltip "Download") di kolom Aksi mengunduh semua
    foto container (Berat Awal, Standard, defect) sebagai satu file
    `{ContainerNo}_Foto.zip`; ZIP dibuat di browser tanpa library.
  - Nilai Kg selalu 2 desimal (24.7 tampil 24,70); Qty bilangan bulat.
  - Tombol **Detail** membuka child grid horizontal per karung:
    `Karung | Berat Awal [Kg, Foto] | Standard [Qty, Kg, Foto] | Total Defect
    [Qty, Kg] | Defect [Qty, Kg, Foto] | Optional [Qty, Kg, Foto]`. Total Defect
    = jumlah semua defect tetap + optional defect. Header 2 baris sticky saat
    di-scroll dengan teks tipe di tengah kolom child-nya; kolom Karung tetap
    (sticky) saat grid digeser kanan/kiri. Panel gambar tampil di kanan grid;
    hanya satu gambar tampil dan membuka gambar lain menutup yang sebelumnya.
   - Hapus container memakai konfirmasi dua kali dan ikut menghapus foto +
     optional defect miliknya.
- **Halaman Trace Log** (`/TraceLog`, hanya level 1): tabel `TraceLog` terbaru
  lebih dulu (ID, Waktu, Tipe, Deskripsi), filter tipe GET/PUSH/UPDATE/DELETE,
  pencarian isi log, pilihan limit 100–1000, paging, dan panel detail saat baris
  diklik. Tombol **Hapus Semua** (konfirmasi dua kali) menghapus seluruh data
  TraceLog. Ini fitur **UI web** (tampilan), bukan endpoint untuk APK.
- **Halaman Browser Query** (`/BrowserQuery`, hanya level 1): editor SQL
  (Ctrl+Enter menjalankan) dan tabel hasil dinamis untuk SELECT; perintah lain
  menampilkan jumlah baris terpengaruh; error SQL ditampilkan di halaman. Perintah
  `USE` ditolak agar database koneksi pool tidak berubah. Ini fitur **UI web**,
  bukan endpoint untuk APK.
- Status koneksi DB (health) di kanan atas, refresh tiap 30 detik.
- Opsional "Muat ulang otomatis tiap 10 detik".
- UI belum mengirim token. Jika `API_TOKEN` diisi, halaman akan 401 — untuk
  sementara kosongkan token atau tambahkan input token di UI (belum dibuat).

## Alur Data dari Aplikasi Flutter
- Aplikasi (Setting) diisi URL API + token, lalu setiap simpan/autosave Arrival
  Check mengirim POST (debounce ±2 detik); foto diunggah sekali per berkas.
- Jika server tidak terjangkau, data tetap lokal dan dicoba lagi pada simpan
  berikutnya. API tidak perlu pengetahuan offline.

## Menjalankan
```bash
npm install       # jika node_modules belum ada
npm start         # produksi
npm run dev       # node --watch
```
Cek: `curl http://127.0.0.1:8080/api/health`.

Script PowerShell di root project:

```powershell
.\start.ps1   # start API di background, prompt langsung kembali
.\stat.ps1    # cek proses/port/health (exit 0 = berjalan & DB terhubung)
.\stop.ps1    # hentikan API
.\push.ps1    # commit semua perubahan lalu push ke git
```

## Konvensi & Catatan Implementasi
- Bahasa komentar/pesan error: Indonesia; kode: JavaScript CommonJS.
- Error tak terduga -> 500 dengan pesan generik (detail hanya non-production).
- Static file disajikan sebelum middleware auth supaya `index.html` tetap terbuka.
- `node_modules` ikut tersalin saat pemisahan, jadi bisa langsung jalan tanpa
  `npm install` (tetap disarankan `npm install` bila memindah mesin).
- Port 8080 sering dipakai instance lama dari `C:\Igam\ScanWH\api`; untuk uji
  cepat gunakan `PORT=8090 npm start` agar tidak bentrok.
- Verifikasi cepat tanpa MySQL: `node --check src/*.js`; dengan MySQL:
  start server lalu `GET /api/health` harus `database: "connected"`.

## Installer (.exe sekali jalan)
Build dari root project melalui `BuatExe.ps1`:

```powershell
 powershell -ExecutionPolicy Bypass -File .\BuatExe.ps1
```

Skrip ini meneruskan proses ke `installer\build-exe.ps1`, sehingga hasil dan
proses installer tetap sama. Versi Node portable dapat dipilih:

```powershell
 powershell -ExecutionPolicy Bypass -File .\BuatExe.ps1 -NodeVersion v22.12.0
```

Alternatif wrapper lama:
```bat
installer\build-exe.bat
```
`installer\build-exe.ps1` melakukan: (1) menyalin `src`, `public`, `node_modules`, dokumen,
`start-api.cmd`, `stop-api.bat`, `uninstall.bat` ke `.build\payload\` lalu
membuat `payload.zip`; (2) memakai/mengunduh Node portable
`node-v22.12.0-win-x64.zip` (cache di `%TEMP%\scanwh-node-...zip`); (3) menulis
`.build\package.sed`; (4) menjalankan `iexpress /N /Q /M` hingga menghasilkan
`dist\API_WH_Setup.exe` (± 34 MB). Build butuh internet hanya untuk unduhan Node
pertama kali.

Saat exe dijalankan, IExpress mengekstrak `install.bat`, `payload.zip`, `node.zip`
ke folder temp lalu menjalankan `install.bat`:
- target default `%LOCALAPPDATA%\Programs\ScanWH API` (tidak perlu admin),
  bisa dioverride env `APIWH_TARGET`;
- `.env` hanya dibuat dari `.env.default` bila belum ada (upgrade tidak menimpa);
- shortcut Desktop + Startup (`ScanWH API.lnk`) untuk user saat ini;
- menjalankan `start-api.cmd` dan membuka `http://127.0.0.1:<PORT>/`;
- env `APIWH_NO_AUTOSTART=1` melewati shortcut/start, `APIWH_SILENT=1`
  melewati `pause` (dipakai saat menguji instalasi).

Catatan IExpress: SED wajib CRLF, gunakan format kanonis (`%TargetName%` di
`[Options]`, nilai riil di `[Strings]`), path SED **jangan** dibungkus tanda kutip
pada `Start-Process -ArgumentList`, dan prosesnya harus ditunggu karena
`iexpress.exe` adalah GUI-subsystem (bisa keluar sebelum paket selesai).

Kredensial DB ikut terbungkus di dalam `.env.default` (exe dapat diekstrak siapa
pun yang memilikinya). Untuk distribusi eksternal, kosongkan/ganti kredensial
setelah instalasi atau sediakan layar konfigurasi.

## Ide Lanjutan (belum dikerjakan)
- Pagination + sorting di grid, ekspor CSV.
- Endpoint thumbnail (resize) agar payload foto lebih kecil.
- Input token API di halaman UI / login sederhana.
- Hapus folder lama `C:\Igam\ScanWH\api` setelah yakin tidak dipakai.

## Riwayat Perubahan (dicatat oleh AI)

<!-- MARK: AI-CHANGELOG -->

Entri ditandai `[AI]` ditulis oleh asisten AI (opencode). Tanggal format `YYYY-MM-DD`.

- [AI] 2026-12-11: `GET /api/login` — cari user dengan `LOWER(UserID) = LOWER(?)`
  agar user yang ada tidak dianggap "tidak ditemukan" karena beda huruf besar/kecil;
  UserID di-trim. `validateUserId` menolak UserID yang mengandung spasi.
- [AI] 2026-12-11: TraceLog mencatat **response** juga (bukan hanya request):
  `Deskripsi` = method + URL + status + durasi, `Body:` request, `Response:` body
  yang dikirim server (disanitasi field `Password`, dipotong `TRACE_MAX_CHARS`).
- [AI] 2026-12-11: `start.ps1`/`stat.ps1`/`stop.ps1` mendeteksi API yang dijalankan
  lewat `npm start` (command line relatif `src/server.js`) dan proses pemilik port
  dari `.env`; start tidak lagi gagal `EADDRINUSE` bila API sudah berjalan, stat
  melewati health check bila port tidak listen dan mencoba ulang sekali bila gagal.
- [AI] 2026-12-11: Halaman web Master Container/User: login sesi cookie
  (`/login`, `POST /logout`, `/api/session`), menu bar hide/show, URL pendek
  `/MasterContainers` dan `/MasterUsers` (yang lama dialihkan).
- [AI] 2026-12-11: `Pallet_Listing` -> `Continers_apk` (nama sesuai permintaan) dengan
  approval (`IsApproved`, `ApprovedBy`, `ApprovedAt`); API
  `/api/container-apk` (+ approve/unapprove/delete) dan halaman `/ContainerApk`.
  Isi tabel lama dipindahkan sekali saat start.
- [AI] 2026-12-11: Halaman `/Main` (dashboard gudang) dan login sukses selalu
  diarahkan ke `/Main`; `/home` dan `/dashboard` dialihkan ke sana.
- [AI] 2026-12-11: Halaman `/DataArrival` (combobox No Container + grid 2 baris
  header per karung, Optional per nama defect, TOTAL, ringkasan container,
  Export Excel dan Copy). `/` dialihkan ke `/DataArrival`.
- [AI] 2026-12-11: Perbaikan Copy/Export `/DataArrival`: Total Qty dibulatkan dan
  Total Kg `toFixed(2)` agar tidak ada artefak floating point (UI sudah benar,
  matrix teks belum).
- [AI] 2026-12-11: Card "Status Container" di `/Main`: kolom **Progres** diganti
  nama menjadi **Awal**, ditambah kolom **Progres ACheck** (jumlah karung yang
  sudah terisi Standard `ngNetoQty` + `ngNetoKg`; `20/20` = Arrival Check
  selesai), dan kolom **User** dihapus. KPI selesai/belum ikut memakai hitungan
  Standard 20/20.
- [AI] 2026-12-11: Card "Status Container" di `/Main` dirapikan: header rata tengah,
  nilai Berat Awal/Arrival Check/Status rata tengah, kolom Karung dihapus, dan
  kolom **Awal** memakai progress bar + teks `x/20` (penuh 100% hijau bila 20/20).
- [AI] 2026-12-11: `GET /api/listing-pallets` hanya mengirim container yang
  `Containers.IsActive = 1` ke APK (filter `IsArrivalCheck = 0` tetap berlaku);
  diterapkan setelah daftar master list + `Continers_apk` digabung.
- [AI] 2026-12-11: Report di `/DataArrival`: tombol **Report Arrival Check**
  (form ARRIVAL CHECK seperti contoh, semua jenis defect + Optional, Tubers/KG,
  20 baris) dan **Report Berat Awal** (pilih 3 No Container berbeda, hanya
  kolom KG/grossKg). Bisa Print/PDF dan Download HTML.
- [AI] 2026-12-11: Perbaikan Report Arrival Check: baris No 20 tetap bergaris
  bawah (aturan global `tbody tr:last-child td` dihapus khusus report), dan
  footer di bawah tabel hanya "Check by" + tanda tangan (tulisan "ARRIVAL CHECK",
  "No.container :", dan "Date :" beserta titik-titiknya dihapus).
- [AI] 2026-12-11: Perbaikan Report Berat Awal: 3 container dirender dalam satu
  lembar/kertas (satu `report-sheet`, masing-masing `report-form`), header kolom
  `No | RAW | KG` terpisah (bukan RAW dengan sub KG), baris No 20 bergaris bawah,
  dan footer ("Arrival Check", "No.cont :", "Date :") dihapus.
- [AI] 2026-12-11: Report Arrival Check: tanda tangan `(........)` dipindah tepat di
  bawah baris "Check by : ......" dan diisi `UserID` dari `Arrival_Check_Tmp`
  (unik, dipisah koma; titik-titik bila tidak ada record).
- [AI] 2026-12-11: Report Berat Awal: lembar A4 portrait (print `@page` portrait
  untuk report ini), judul "ARRIVAL CHECK" hanya sekali di tengah atas, 3 tabel
  diperkecil agar muat 1 halaman, dan label "CONTAINER NUMBER :" diganti
  "No. Cont :". Report Arrival Check tetap landscape.
- [AI] 2026-12-11: Report Arrival Check: perbaikan print (print CSS tidak lagi
  memakai `position: absolute`/`visibility` sehingga header tabel ikut tercetak;
  `print-color-adjust: exact`, `thead` table-header-group, `th` static),
  UserID dipindah ke atas garis titik-titik "Check by", dan barcode Code 39 (SVG,
  dibuat sendiri di `data-arrival.js`) berisi ContainerNo + UserID + tanggal
  (YYYYMMDD) di pojok kanan bawah, sejajar Check by.
- [AI] 2026-12-11: Barcode Report Arrival Check diganti menjadi **QR Code** dengan
  logo di tengah (`public/Logo.png`, disalin dari `C:\Igam\Contoh\Logo.png`).
  Library `qrcode-generator` (MIT, Kazuhiko Arase) di-vendor di
  `public/vendor/qrcode.js`; QR dirender sebagai SVG inline (ECC level H) berisi
  ContainerNo + UserID + tanggal, logo di-embed sebagai data URI agar ikut
  terekspor saat Download HTML. Kode Code 39 dihapus.
- [AI] 2026-12-11: Report Berat Awal dirapikan: "Date :" hanya sekali di bawah judul
  "ARRIVAL CHECK", 3 tabel dibuat memanjang mengisi kertas A4 portrait (font
  diperbesar ke 11px), dan garis pembatas vertikal antar tabel dihapus.
- [AI] 2026-12-11: Report Berat Awal: validasi "wajib 3 container" dihapus - cukup
  1-3 No Container (kosong diabaikan, duplikat tetap ditolak); default hanya
  container pertama. Nilai Kg (grossKg) diperbesar ke 14px, rata tengah kiri-kanan.
- [AI] 2026-12-11: Kolom **Level** di tabel `Users` untuk hak akses
  (1 = Full Akses, 2 = Full Akses tanpa Menu User, 5 = hanya View tanpa Menu User);
  migrasi startup menambah kolom bila belum ada, CRUD `/api/users` menerima
  `Level`, sesi web menyimpan level, `/api/session` mengembalikan `level` +
  `levelLabel`, `GET /api/login` (APK) menambah `Level`/`LevelName` pada respons sukses.
  Halaman Master Users hanya untuk level 1; menu User disembunyikan untuk level 2
  dan 5; level 5 hanya boleh GET (POST/PUT/DELETE dari sesi web ditolak 403) dan
  kontrol edit disembunyikan di UI.
- [AI] 2026-12-14: Halaman `/ContainerApk`: kolom **Sudah ada di DB** ditambahkan
  (Ya/Tidak berdasarkan keberadaan Container No di tabel `Containers`), kolom
  **Diperbarui** dihapus; bila sudah ada di DB maka tombol **Approve** tidak
  ditampilkan dan kolom **Approval** berisi `-`.
- [AI] 2026-12-14: Halaman admin baru `/TraceLog` dan `/BrowserQuery` (menu hanya
  tampil untuk level 1 / Full Akses, halaman & endpoint menolak level lain):
  `GET /api/tracelog` (filter tipe GET/PUSH/UPDATE/DELETE, pencarian isi, limit/offset)
  menampilkan tabel TraceLog dengan detail per baris, dan `POST /api/query`
  menjalankan satu perintah SQL dari editor (hasil tabel dinamis, BLOB diringkas,
  error SQL ditampilkan). Perintah `USE` ditolak agar database koneksi pool tidak berubah.
- [AI] 2026-12-14: Penegasan: `/TraceLog` dan `/BrowserQuery` adalah fitur **UI web**
  (tampilan), bukan untuk APK/klien API. `/api/tracelog` dan `/api/query` hanya
  menerima sesi web level 1 (tanpa sesi level 1 -> 403), menu disembunyikan untuk
  level lain, dan halaman HTML-nya tidak bisa diakses langsung tanpa level 1.
- [AI] 2026-12-14: Request ke `/api/tracelog` (halaman Trace Log) dan `/api/query`
  (halaman Browser Query) tidak lagi dicatat ke tabel `TraceLog`
  (`TRACE_SKIP_PATHS` di middleware pencatat).
- [AI] 2026-12-14: Halaman `/TraceLog`: tombol **Hapus Semua** (konfirmasi dua kali)
  memanggil `DELETE /api/tracelog` untuk menghapus seluruh data TraceLog; GET
  `/api/session` yang dipanggil halaman `/TraceLog` tidak dicatat ke TraceLog.
- [AI] 2026-12-14: GET `/api/session` dari halaman `/BrowserQuery` juga tidak
  dicatat ke TraceLog.
- [AI] 2026-12-14: `/MasterContainers`: field **User / Operator** pada modal
  Tambah dan Edit diisi nama user sesi login (`/api/session`) dan dinonaktifkan
  (`disabled`, tidak bisa diedit).
- [AI] 2026-12-14: `/BrowserQuery`: card **Hasil** punya tombol **Copy** (aktif
  bila ada baris hasil) untuk menyalin header + baris sebagai teks tab-separated
  (CRLF) siap ditempel di Excel; nilai NULL menjadi sel kosong dan BLOB diringkas.
- [AI] 2026-12-14: `/MasterContainers`: tombol **Muat Ulang** juga memuat ulang
  card **Detail Container** bila sedang terbuka.
- [AI] 2026-12-14: Menu bar: Master Users, Trace Log, dan Browser Query dipindah
  ke sub menu **Tools Admin** yang buka/tutup halus (transisi 0.5 detik) saat
  kursor hover dan bisa diklik untuk buka/tutup; sub menu disembunyikan untuk
  level selain 1.
- [AI] 2026-12-15: Kolom `Users.WhatappsNo` (VARCHAR 20, opsional, dinormalisasi
  ke `62...`): migrasi startup, CRUD `/api/users`, serta form dan kolom di
  halaman Master Users.
- [AI] 2026-12-15: Notifikasi WhatsApp Cloud API (Meta) untuk Arrival Check:
  pesan Mulai saat karung pertama container disimpan dan Selesai saat
  `IsArrivalCheck` berubah 0 -> 1. Pengirim di `src/whatsapp.js`, konfigurasi
  `.env` `WA_TOKEN`/`WA_PHONE_NUMBER_ID`/`WA_API_VERSION`, nomor penerima diatur
  di halaman `/Control`. Pengiriman tidak menahan respons APK.
- [AI] 2026-12-15: Tabel `App_Settings` + endpoint `GET/PUT /api/settings` dan
  halaman `/Control` (sub menu Tools Admin, level 1) untuk mengatur nomor
  notifikasi Mulai/Selesai dan versi ScanWH wajib.
- [AI] 2026-12-15: Validasi versi ScanWH pada push/save APK: bila
  `ScanWhVersion` diisi, `POST /api/arrival-checks`, `POST /api/arrival-checks/photos`,
  dan `POST /api/listing-pallets` menolak (HTTP 400) versi APK yang tidak sama
  persis dengan versi wajib (header `X-ScanWH-Version` atau body
  `AppVersion`/`Version`).
- [AI] 2026-12-15: `GET /api/login` menerima `Version` dan membalas
  `VersionAllowed`: bila `LoginVersionAllowed` di `/Control` diisi, hanya versi
  itu (atau versi tanpa akhiran build) yang boleh login; kosong = semua boleh.
  Versi ditolak dibalas `{ status: "Gagal", VersionAllowed: false,
  Msg: "Program anda belum Update,, tidak bisa login" }`.
- [AI] 2026-12-15: Kolom `Users.FonnteTokenWA` (VARCHAR 100, opsional): migrasi
  startup, diterima CRUD `/api/users` (PUT tanpa field = tidak berubah, string
  kosong = hapus), dan input di modal Master Users. Token tidak dikembalikan API
  (hanya `HasFonnteToken` 0/1 untuk indikator di grid).
- [AI] 2026-12-15: Halaman `/Control`: nomor notifikasi Mulai/Selesai dipilih lewat
  daftar centang (boleh lebih dari satu nomor) yang diambil dari `Users.WhatappsNo`;
  nomor tersimpan yang sudah tidak ada di tabel Users tetap ditampilkan (ditandai)
  agar tidak hilang diam-diam. Nilai tetap disimpan sebagai teks dipisah koma.
- [AI] 2026-12-15: Halaman `/Control`: daftar centang diganti grid pindah
  (atas = nomor tersedia + tombol **Add**, bawah = nomor sudah dimasukkan +
  tombol **Hapus**), label menjadi "List Nomor Notifikasi Mulai/Selesai", dan
  input **Token Fonnte WA** (`App_Settings.FonnteToken`). Pengiriman notifikasi
  memakai Fonnte (`https://api.fonnte.com/send?token=&target=&message=`) bila
  token diisi; fallback ke WhatsApp Cloud API (Meta) bila token kosong dan
  `WA_TOKEN`/`WA_PHONE_NUMBER_ID` dikonfigurasi. Isi pesan mengikuti contoh APK:
  `ContainerNo <No> Telah memulai Arrival Check` dan `ContainerNo <No> Telah
  Selesai Arrival Check, anda dapat melihat detail pada
  https://apiwh.saprodi.click/Main`.
- [AI] 2026-12-15: Halaman `/Control`: Token Fonnte WA (baris pertama) dan kedua
  grid List Nomor Notifikasi dipindah ke card baru **Notifikasi Setting**; tombol
  **Simpan**/**Muat Ulang** dipindah ke pojok kanan atas card itu (card **Versi
  ScanWH** hanya berisi input versi).
- [AI] 2026-12-15: `/MasterUsers`: `GET /api/users` mengembalikan `Password`
  (grid tetap tidak menampilkannya) agar form **Edit/Password** terisi otomatis
  dari `Users.Password`; saat **Tambah**, kolom UserID, Password, dan No.
  WhatsApp wajib diisi (validasi browser + pesan error).
- [AI] 2026-12-15: `FonnteTokenWA`/`FonnteToken` tetap opsional: validasi "tidak
  boleh mengandung spasi" dihapus (hanya trim dan batas 100 karakter), sehingga
  pesan error itu tidak muncul lagi.
- [AI] 2026-12-15: Perbaikan `/MasterUsers`: submit form memakai isi textbox
  Token Fonnte (`fonnteTokenInput.value`), bukan elemen input; sebelumnya saat
  textbox kosong token tersimpan sebagai `[object Object]`. Data lama yang
  terlanjur `[object Object]` bisa dibersihkan:
  `UPDATE Users SET FonnteTokenWA = NULL WHERE FonnteTokenWA = '[object Object]';`
- [AI] 2026-12-15: `GET /api/Download` (body JSON `{ UserID, ContainerNo, Type }`,
  query juga diterima): `Type: "Report"` mengembalikan PDF (`application/pdf`,
  `{ContainerNo}_Report.pdf`) berisi Report Arrival Check (landscape, 20 baris,
  semua defect + optional, Check by, QR + logo) dan Report Berat Awal (portrait);
  `Type: "Foto"` mengembalikan ZIP (`{ContainerNo}_Foto.zip`) berisi semua foto
  container dengan nama `{ContainerNo}/{SackNo}_{Type}.{ext}` (setara tombol
  Download di `/MasterContainers`). Pembuat PDF/ZIP di `src/download.js`
  (dependency baru `pdfkit`; QR memakai vendor `qrcode.js`).
- [AI] 2026-12-15: `GET /api/Download` diuji dengan data asli container
  CXRU1589061: ZIP 96 foto ±14,8 MB dan PDF 2 halaman berhasil. URL siap
  dijadikan barcode/QR (langsung mengunduh saat di-scan):
  `http://<server>:8080/api/Download?ContainerNo=<No>&Type=Foto|Report`
  (query didukung; `UserID` tidak wajib; butuh `API_TOKEN` kosong).
- [AI] 2026-12-15: QR Code dihapus dari Report Arrival Check di **kedua** tempat:
  PDF `/api/Download` (`src/download.js`) dan halaman web `/DataArrival`
  (`public/data-arrival.js`). Footer report tinggal "Check by" + garis tanda
  tangan; `vendor/qrcode.js` tidak lagi dimuat halaman data dan style barcode-nya
  dihapus.
- [AI] 2026-12-15: Parameter `q` terenkripsi untuk `/api/Download` (dipakai
  barcode): `src/linkcrypt.js` (AES-256-GCM, kunci scrypt dari salt
  `DOWNLOAD_SALT` default `M@rl`, hasil base64url); isi `q` adalah query string
  `ContainerNo=...&Type=...` yang didekripsi server. `q` salah/salt beda -> 400.
  Generator: `node tools/encrypt-link.js "ContainerNo=CXRU1589061&Type=Report"`
  mencetak `q` dan contoh URL.
- [AI] 2026-12-17: `/api/Download` menerima parameter QR dari APK: seluruh query
  string mentah tanpa `=` di-decode Base64 URL-safe (padding opsional) lalu XOR
  per byte dengan salt `DOWNLOAD_SALT` (default `M@rl`, diulang) menjadi
  `ContainerNo=<no>&Type=<Foto|Report>` (`decodeXorPayload` di
  `src/linkcrypt.js`). Decode/format salah -> 400 `Parameter tidak valid`;
  container tanpa data/foto -> 404 `Record tidak ditemukan`. Parameter `q`
  (AES) dan query `?ContainerNo=&Type=` tetap didukung. Round-trip encode APK ->
  decode server diuji untuk Type Foto dan Report. Bila `API_TOKEN` diisi, URL QR
  tetap kena auth (tidak bisa dibuka dari browser/HP lain tanpa token); saat ini
  token kosong.
- [AI] 2026-12-17: Format QR APK diubah (menggantikan format seluruh query string
  mentah di atas): URL menjadi `?ContainerNo=<encoded>&Type=<encoded>` dan tiap
  nilai di-decode terpisah (Base64 URL-safe tanpa padding -> XOR salt). Hasil
  decode dipakai bila valid untuk field (ContainerNo 1-11 alfanumerik, Type
  Foto/Report); selain itu nilai asli dipakai, sehingga query biasa dan `q`
  (AES) tetap berjalan. Parameter hilang/tidak valid -> 400 `Parameter tidak
  valid`; container tanpa data/foto -> 404 `Record tidak ditemukan`. Round-trip
  per nilai dan ketiga mode (QR, plain, `q`) diuji.
- [AI] 2026-12-17: `GET /api/listing-pallets` tidak lagi menyaring
  `IsArrivalCheck = 0`: filter dihapus dari master list dan `Continers_apk`,
  jadi container yang sudah selesai Arrival Check tetap ditarik APK asalkan
  `Containers.IsActive = 1` (filter aktif tetap). Kolom `IsArrivalCheck` tidak
  lagi wajib ada di `PALLET_LIST_TABLE`.
- [AI] 2026-12-23: Halaman baru `/DocImport` (form) + `POST /api/doc-import/generate`
  untuk membuat surat impor `.doc` (RTF) dari template surat contoh: Surat Kuasa
  Pabean, Surat Kuasa Karantina, Surat Tugas Karantina. Template RTF bertoken
  disimpan di `src/doc-templates/` (dibuat dari dokumen Word asli, gambar logo
  dikonversi ke PNG agar file kecil), pengisian & format tanggal Indonesia di
  `src/docimport.js` (escape RTF untuk isian). Halaman memakai sesi login yang
  sama; link Doc Import ditambahkan ke menu semua halaman web.
- [AI] 2026-12-23: `/DocImport` diperbaiki: logo kop header diganti dari
  `C:\Igam\Contoh\LogoCop.png` (sebelumnya hasil konversi logo lama di dokumen);
  Tanggal Surat default hari ini; Nomor Surat jadi isian dengan preview
  `Nomor: <no> /ADM-IMP/MARL/ <bulan romawi> /<tahun 2 digit>` (bulan dan tahun
  mengikuti Tanggal Surat, nomor default nomor terpakai + 1 selama tahun sama);
  No./Tgl. KEPMENTAN default dari proses sebelumnya. Nilai terakhir disimpan di
  localStorage `scanwh-doc-import-last`.
- [AI] 2026-12-23: Template Doc Import: `\picscalex`/`\picscaley` gambar kop
  dikembalikan ke nilai asli dokumen (32/29) - sebelumnya ikut diubah ke 100
  sehingga logo tampil 3x lebih besar dan tata letak bergeser. Ukuran kertas
  (A4), margin, dan jumlah halaman sekarang sama dengan dokumen asli di
  `C:\Igam\Contoh\Surat2` (1 halaman); yang diganti hanya isi gambar logonya.
  Nomor Surat otomatis naik +1 setelah Surat Kuasa Pabean berhasil dibuat
  (tetap bisa diedit) dan melanjutkan nomor terakhir saat halaman dibuka lagi.
- [AI] 2026-12-23: Gambar kop Doc Import tidak lagi terpotong di bagian bawah:
  gambar dari `LogoCop.png` di-render pada kanvas yang rasionya sama dengan
  `\picwgoal/\pichgoal` dokumen asli (margin putih otomatis), sehingga logo
  tampil utuh. Ukuran kertas, margin, dan jumlah halaman (1) tetap sama dengan
  dokumen contoh.
- [AI] 2026-12-23: Kop logo masih terpotong bawah setelah perbaikan rasio
  sebelumnya; sekarang kanvas logo mengikuti kotak tampilan efektif
  (`picwgoal * picscalex`) / (`pichgoal * picscaley`), jadi logo tampil sedikit
  lebih kecil dengan margin putih kiri-kanan dan tidak terpotong.
- [AI] 2026-12-23: `/MasterContainers` - edit No Container sekarang ikut
  memperbarui nomor container di semua tabel terkait (`Arrival_Check_Tmp`,
  `Arrival_Check_Photos`, `Arrival_Check_Optional_Defects`, `Continers_apk`)
  dalam satu transaksi bersama tabel `Containers` (rollback semua bila ada
  bentrok, 409); pesan sukses menampilkan jumlah baris yang ikut dipindah.

