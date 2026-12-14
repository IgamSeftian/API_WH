# ScanWH API

REST API untuk menerima data **Arrival Check** dari aplikasi ScanWH (Flutter) dan
menyimpannya ke MySQL pada tabel `Arrival_Check_Tmp` (dan `Arrival_Check_Photos`
untuk foto). Skema tabel sama dengan menu **Export Data > SQL** di aplikasi.

Semua konfigurasi, termasuk koneksi database (`DB_HOST`, `DB_PORT`, `DB_USER`,
`DB_PASSWORD`, `DB_NAME`), dibaca dari `.env` (lihat `.env.example`). Jangan menulis
kredensial di kode; `.env` tidak di-commit.

Untuk deploy produksi di server Linux dengan subdomain, lihat bagian
[Deploy produksi (Docker + nginx)](#deploy-produksi-docker--nginx).

## Menjalankan

1. Pastikan MySQL/XAMPP berjalan dan database sudah ada, misalnya:
   ```sql
   CREATE DATABASE scanwh CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
   API otomatis membuat tabel `Arrival_Check_Tmp` dan `Arrival_Check_Photos`
   jika belum ada.
2. Salin `.env.example` menjadi `.env` (sudah tersedia), sesuaikan koneksi MySQL dan `API_TOKEN`.
3. Jalankan dari folder ini:
   ```bash
   npm install
   npm start
   ```
4. Cek: `http://127.0.0.1:8080/api/health`.

Untuk diakses dari HP Android, pakai IP LAN PC (contoh `http://192.168.1.10:8080`)
dan izinkan port 8080 di Windows Firewall.

## Endpoint

Semua endpoint mengembalikan JSON. Selain `health`, `login`, `logout` dan `session`, semua
`/api/*` wajib login: halaman web lewat `/login` (cookie), APK lewat header
`Authorization: Bearer <Token>` dengan `Token` dari `GET /api/login`. `API_TOKEN` (opsional)
tetap diterima sebagai token bersama untuk APK lama.

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/api/health` | Status server dan koneksi database. |
| GET | `/api/login` | Validasi akun operator (publik). Body JSON: `{ "UserID": "igam", "Password": "123" }`. |
| GET | `/api/apk-sync-notes` | Dokumen Markdown panduan sinkronisasi untuk APK. |
| POST | `/api/arrival-checks` | Upsert satu/banyak record. Body: `{ "UserID": "igam", "records": [...] }`. |
| POST | `/api/arrival-checks/photos` | Upsert foto. Body: `{ "UserID": "igam", "photos": [{ "PalletNo", "SackNo", "Type", "Mime", "Base64" }] }`. |
| GET | `/api/arrival-checks?palletNo=&sackNo=&limit=&offset=&updatedSince=` | Daftar record (paging & filter waktu opsional). |
| GET | `/api/listing-pallets` | Gabungan master list + `Pallet_Listing` dengan `IsArrivalCheck = 0`. |
| POST | `/api/listing-pallets` | Upsert daftar container dari APK ke `Pallet_Listing`. Body: `{ "UserID": "igam", "pallets": [...] }`. |
| GET | `/api/arrival-checks/:palletNo/:sackNo` | Satu record. |
| GET | `/api/arrival-checks/:palletNo/:sackNo/photos` | Foto milik record (Base64). |
| GET | `/api/pallets` | Daftar palet dan jumlah karung di database. |

### Contoh upsert

```bash
curl -X POST http://127.0.0.1:8080/api/arrival-checks \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TOKEN_ANDA" \
  -d '{
    "UserID": "igam",
    "records": [{
      "palletNo": "FBIU5663771",
      "sackNo": 9,
      "UpdateTime": "2026-12-07 09:30:00",
      "grossKg": 0.31,
      "ngNetoQty": 12,
      "ngNetoKg": 0.28,
      "ngDrQty": 2,
      "ngDrKg": 0.03
    }]
  }'
```

Field record yang diterima sama dengan payload ekspor JSON ScanWH:
`palletNo`, `sackNo`, `grossKg`, `ngNetoQty`, `ngNetoKg`, `ngMgQty`, `ngMgKg`,
`ngMfQty`, `ngMfKg`, `ngDrQty`, `ngDrKg`, `ngWrQty`, `ngWrKg`, `ngIsQty`,
`ngIsKg`, `ngScQty`, `ngScKg`, `ngCrQty`, `ngCrKg`, `ngOsQty`, `ngOsKg`,
`ngUsQty`, `ngUsKg`, `ngNemQty`, `ngNemKg`, `UserID`, `Addtime`, `UpdateTime`.
Nama PascalCase (`PalletNo`, `SackNo`) juga diterima. Field Qty/KG yang tidak dikirim dianggap `NULL` (snapshot penuh, untuk kompatibilitas APK lama). `grossKg` yang tidak dikirim atau `null` mempertahankan nilai server; kirim angka untuk mengubahnya. `Addtime` tidak berubah saat record di-upsert ulang. POST tidak melakukan deteksi konflik versi, jadi APK lintas perangkat perlu GET dahulu lalu mengirim snapshot lengkap beserta `grossKg`.

Aturan validasi dan penyimpanan:

- Qty harus bilangan bulat 0–2147483647, Kg angka 0–99999999.99 (angka JSON atau teks angka seperti `"0.5"`). Nilai lain (boolean, `"0x10"`, terlalu besar) ditolak **400**, bukan 500.
- `UpdateTime`/`Addtime`/`updatedSince`: `YYYY-MM-DD HH:mm[:ss]` atau ISO 8601. Tanggal yang mustahil (mis. bulan 13) ditolak 400. Waktu dengan zona (`Z`, `+07:00`) dikonversi ke waktu lokal server (`TZ`); tanpa zona dianggap sudah waktu lokal.
- `limit` harus bilangan bulat 1–5000 dan `offset` 0–1000000; selain itu 400.
- Record, optional defect, dan status `IsArrivalCheck` disimpan dalam **satu transaksi**: bila ada yang gagal, tidak ada yang tersimpan.
- Optional defect yang dikirim dengan `qty` **dan** `kg` kosong/`null` **dihapus** dari server (respons `optionalDefectsDeleted`). Defect yang tidak dikirim sama sekali tetap dibiarkan.
- Angka DECIMAL (`grossKg`, `...Kg`, `kg` defect, `BeratAwal`) dikembalikan sebagai angka JSON (`17.9`), bukan teks.

GET daftar record menyertakan `optionalDefects` sebagai object `{ nama: { qty, kg } }` (kosong bila tidak ada), dan tetap membatasi hasil maksimum 5000 dengan urutan `PalletNo`, `SackNo`. Satu record GET juga menyertakan field tersebut. Daftar pallet dinormalisasi trim/uppercase dan duplikat dihapus; sumber master diatur melalui `PALLET_LIST_TABLE` dan `PALLET_LIST_COLUMN` di `.env`, digabung dengan isi `Pallet_Listing` (hasil `POST /api/listing-pallets` dari APK). `Containers.IsArrivalCheck` otomatis menjadi 1 saat APK mengirim data Standard (`ngNetoQty` dan `ngNetoKg`), dan `GET /api/listing-pallets` hanya mengirim container yang masih bernilai 0.

### Verifikasi sinkronisasi dua perangkat

Gunakan database development/test, bukan database operasional. Dengan token aktif, jalankan GET health, GET listing, GET pallet kosong, lalu POST record uji dan GET ulang untuk memastikan `grossKg` serta defect terbaca. Ulangi POST record sama dengan field defect dan `grossKg` dari GET sebelumnya; pastikan Berat Awal tetap sama. Coba tanpa token/salah token (401), `SackNo: 21` (400), dan record tak ada pada GET tunggal (404). Hapus record uji dari database test setelah verifikasi.

## Installer Windows (.exe)

Bangun installer sekali klik dari folder `installer`:

```bat
installer\build-exe.bat
```

Hasilnya `dist\API_WH_Setup.exe` (sekitar 34 MB). Jalankan exe tersebut: aplikasi
menyalin API + Node.js portable ke `%LOCALAPPDATA%\Programs\ScanWH API`,
membuat shortcut Desktop dan auto-start saat login, lalu menjalankan API dan
membuka `http://127.0.0.1:8080/`. Koneksi DB diambil dari `.env` yang ikut
dibungkus (tidak menimpa `.env` lama saat upgrade). Uninstall lewat
`uninstall.bat` di folder instalasi.

## Halaman data

Buka `http://127.0.0.1:8080/` di browser. Halaman menampilkan grid seluruh
`Arrival_Check_Tmp` dengan filter palet/karung; klik satu baris untuk melihat
child grid foto milik palet-karung tersebut (klik foto untuk memperbesar).

Kelola daftar Container No melalui `http://127.0.0.1:8080/api/container` (browser;
`/Countainer` dialihkan ke sana). Halaman ini mendukung tambah, lihat, edit, hapus,
serta mengaktifkan/menonaktifkan container. Boleh ada lebih dari satu container
aktif: `GET /api/container` mengembalikan `container` (pertama) dan `containers`
(semua yang aktif) untuk dibaca aplikasi ScanWH.

## Sinkronisasi dari aplikasi

Di aplikasi buka **Setting**, isi **URL API** (contoh `http://192.168.1.10:8080`)
dan token bila dipakai, lalu tekan **Simpan**. Setiap penyimpanan/autosave
Arrival Check mengirim data ke API secara otomatis (debounce ±2 detik).
Foto diunggah sekali per berkas; jika server tidak terjangkau, data tetap
tersimpan lokal dan akan dicoba lagi pada penyimpanan berikutnya.

### Token di halaman web

Halaman web cukup login lewat `/login`; tidak perlu token. Tombol **Token API** di halaman
lama (`/`, `/api/container`) hanya dipakai bila belum login.

## Deploy produksi (Docker + nginx)

Untuk server Linux yang sudah punya Docker, nginx, dan certbot. API dan MySQL
khusus berjalan di Docker Compose; API hanya listen di `127.0.0.1:18080` dan
MySQL tidak di-publish ke host, jadi akses dari luar hanya lewat nginx (HTTPS).

1. DNS: record `A` subdomain (mis. `apiwh`) ke IP publik server.
2. Ambil kode dan isi konfigurasi:
   ```bash
   sudo git clone https://github.com/IgamSeftian/API_WH.git /opt/api_wh
   cd /opt/api_wh
   cp .env.example .env
   openssl rand -hex 24   # pakai sebagai API_TOKEN
   nano .env              # isi API_TOKEN, DB_USER, DB_PASSWORD, MYSQL_ROOT_PASSWORD
   ```
3. Jalankan:
   ```bash
   docker compose up -d --build
   docker compose ps                       # api & mysql harus healthy
   curl http://127.0.0.1:18080/api/health
   ```
4. nginx + HTTPS: salin `deploy/nginx-apiwh.conf` ke
   `/etc/nginx/sites-available/apiwh`, sesuaikan `server_name`, lalu:
   ```bash
   sudo ln -s /etc/nginx/sites-available/apiwh /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d apiwh.saprodi.click
   ```
5. APK: URL `https://apiwh.saprodi.click`, lalu login dengan akun di tabel `Users` (token otomatis dari `GET /api/login`).

Update versi: `git pull && docker compose up -d --build`. Log: `docker compose logs -f api`.
Backup database: `docker compose exec mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction scanwh' > backup.sql`.

Catatan: user MySQL dibuat otomatis dari `DB_USER`/`DB_PASSWORD` hanya saat volume
`mysql-data` masih kosong (start pertama). Mengubah nilai itu kemudian tidak
mengubah user yang sudah ada.

## Catatan

- Base64 foto disimpan di `Arrival_Check_Photos.Base64` (LONGTEXT). Batas ukuran
  per foto diatur `PHOTO_MAX_BYTES` (default 8 MB).
- Payload maksimum `BODY_LIMIT` (default 40 MB) untuk mengakomodasi beberapa foto.
- Setiap push/get/update/delete dari APK dicatat ke tabel `TraceLog`
  (`Tipe`, `Deskripsi` berisi kode mentahan yang dikirim, `Addtime`).
  Matikan dengan `TRACE_LOG=0`; batasi panjang dengan `TRACE_MAX_CHARS`.
- Untuk produksi, jalankan di balik reverse proxy HTTPS dan isi `API_TOKEN`.
- CORS mati secara default (APK tidak butuh CORS). Isi `CORS_ORIGINS` hanya bila
  ada aplikasi web di domain lain yang memanggil API ini.
- Detail error SQL hanya dikirim ke klien bila `NODE_ENV=development`.
