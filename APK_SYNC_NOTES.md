# Catatan AI: Sinkronisasi API untuk APK ScanWH

Gunakan dokumen ini sebagai kontrak saat menambahkan atau memperbaiki sinkronisasi API di APK. Jangan mengubah nama field atau endpoint tanpa mengubah kontrak server juga.

## Konfigurasi koneksi

- Simpan `baseUrl` dan token di pengaturan APK. Contoh format: `http://192.168.1.10:8080` tanpa slash di akhir.
- Port standar dari `.env` adalah `8080`. Untuk server lokal yang sedang dijalankan pada port alternatif, gunakan port yang ditampilkan oleh server (saat ini `18080`).
- `GET /api/health`, `GET /api/login`, dan `POST /api/logout` tidak membutuhkan token. Semua endpoint lain di bawah `/api` **wajib** token.
- Token didapat dari `GET /api/login` (field `Token`), bukan diketik operator. Kirim header `Authorization: Bearer <Token>` pada setiap request API lain. Jangan menaruh token di URL atau log.
- Bila request API dijawab **HTTP 401**, token sudah kedaluwarsa/dicabut: hapus token tersimpan dan kembali ke layar login.
- `API_TOKEN` bersama dari `.env` server masih diterima sebagai token (masa transisi APK lama), tapi APK baru tidak perlu menyimpannya.
- APK dan server harus dapat saling menjangkau di jaringan. Jangan hardcode `127.0.0.1` sebagai alamat server di APK; pada HP, alamat itu menunjuk ke HP sendiri.
- Dokumen panduan ini juga tersedia dari server di `GET /api/apk-sync-notes` sebagai Markdown. Endpoint itu mengikuti autentikasi API jika token diaktifkan.

## Login operator

Sebelum masuk Main Menu, APK memvalidasi akun ke server. Endpoint ini publik (tidak butuh token) dan menerima body JSON pada request GET:

```http
GET /api/login
Content-Type: application/json

{ "UserID": "igam", "Password": "123" }
```

- Sukses:
  ```json
  {
    "status": "Sukses", "Msg": "Login berhasil",
    "UserID": "igam", "Level": 1, "LevelName": "Full Akses",
    "Token": "<64 karakter hex>", "TokenExpiresAt": "2027-01-13 10:00:00"
  }
  ```
  Simpan `Token` (dan `TokenExpiresAt`) di penyimpanan aman APK, lalu kirim `Authorization: Bearer <Token>` di semua request berikutnya.
- Gagal: `{ "status": "Gagal", "Msg": "Password Salah" }` atau `{ "status": "Gagal", "Msg": "User tidak ditemukan" }`.
- Bandingkan `status` secara case-insensitive (`Sukses`/`sukses`). Pesan error dibaca dari `Msg` (fallback `msg`/`message`/`error`).
- Timeout 10 detik. Bila jaringan gagal, tolak login dan minta operator coba lagi.
- Akun tersimpan di tabel `Users` di server; akun default `igam/123` dibuat saat tabel masih kosong.
- Token berlaku `APK_TOKEN_TTL_DAYS` hari (default 30). Token langsung tidak berlaku bila user dihapus atau data user (UserID/password/level) diubah dari menu Master Users.
- Hak akses mengikuti `Level` user: Level 5 hanya boleh GET (POST/PUT/DELETE dijawab 403); hanya Level 1 yang boleh memanggil `/api/users`.
- Logout: `POST /api/logout` dengan header `Authorization: Bearer <Token>` untuk mencabut token, lalu hapus token di APK.

## Urutan saat mulai sinkronisasi

1. Panggil `GET /api/health`. Respons sukses berisi `ok: true` dan `database: "connected"`. Jika gagal, tetap izinkan pemakaian data lokal dan beri status belum tersinkron.
2. Panggil `GET /api/container` untuk membaca Container No aktif yang dipilih dari halaman web `/Countainer`.
3. Gunakan `container.ContainerNo` sebagai nomor container/pallet untuk layar Arrival Check baru. Bila `container` bernilai `null`, minta operator memilih atau mengaktifkan container; jangan mengarang nomor.
4. Saat layar container dibuka, ambil data server dengan `GET /api/arrival-checks?palletNo=<ContainerNo>&limit=5000`, lalu gabungkan dengan data lokal berdasarkan kunci `(PalletNo, SackNo)`.
5. Ambil foto terpisah hanya saat diperlukan dengan `GET /api/arrival-checks/:palletNo/:sackNo/photos` agar daftar record tetap ringan.

## Endpoint Container aktif

### Membaca container yang dipakai APK

```http
GET /api/container
Accept: application/json
Authorization: Bearer <Token>   # Token dari GET /api/login
```

Contoh respons:

```json
{
  "ok": true,
  "container": {
    "ContainerNo": "FBIU5663771",
    "UserID": "operator1",
    "IsActive": 1,
    "IsArrivalCheck": 0,
    "UpdateTime": "2026-12-07 12:30:00"
  },
  "containers": [
    {
      "ContainerNo": "FBIU5663771",
      "UserID": "operator1",
      "IsActive": 1,
      "IsArrivalCheck": 0,
      "UpdateTime": "2026-12-07 12:30:00"
    }
  ]
}
```

Bisa ada lebih dari satu container aktif. `container` tetap berisi yang pertama
(kompatibel dengan APK lama) dan `containers` berisi semua yang aktif
(`IsActive = 1`). Ketika belum ada container aktif, keduanya kosong
(`container: null`, `containers: []`). APK hanya perlu GET endpoint ini;
pengelolaan daftar dan pemilihan container aktif dilakukan melalui UI web
`/api/container` di browser.

## Daftar container yang belum arrival check

```http
GET /api/listing-pallets
Accept: application/json
Authorization: Bearer <Token>   # Token dari GET /api/login
```

Contoh respons:

```json
{ "ok": true, "count": 2, "pallets": ["FBIU5663771", "SEGU9064540"] }
```

`pallets` berisi string (bukan objek). Server menggabungkan master list
(`PALLET_LIST_TABLE`/`PALLET_LIST_COLUMN`) dengan tabel `Pallet_Listing`, lalu hanya
mengirim container dengan `IsArrivalCheck = false`. Container ditandai
`IsArrivalCheck = true` hanya setelah semua 20 karung terisi Standard (`ngNetoQty` dan
`ngNetoKg`) lewat `POST /api/arrival-checks`; jika kurang dari 20 karung nilainya tetap
false dan container masih muncul di daftar ini.

APK juga dapat mengirim daftar container lokalnya:

```http
POST /api/listing-pallets
Content-Type: application/json

{ "UserID": "igam", "pallets": ["FBIU5663771", "SEGU9064540"] }
```

Server melakukan upsert ke `Pallet_Listing` dan merespons
`{ "ok": true, "count": n, "affectedRows": n }`.

## GET Arrival Check

### Ambil semua karung untuk container aktif

```http
GET /api/arrival-checks?palletNo=FBIU5663771&limit=5000
```

Parameter:

- `palletNo`: nomor Container/Pallet, opsional untuk mengambil semua record.
- `sackNo`: nomor karung 1 sampai 20, opsional.
- `limit`: maksimum 5000; default 500.
- `offset`: untuk paging, default 0.
- `updatedSince`: format `YYYY-MM-DD HH:mm:ss` atau ISO 8601; hanya record dengan `UpdateTime >=` nilai ini.

Contoh respons:

```json
{
  "ok": true,
  "count": 1,
  "records": [
    {
      "PalletNo": "FBIU5663771",
      "SackNo": 1,
      "UserID": "operator1",
      "Addtime": "2026-12-07 12:30:00",
      "UpdateTime": "2026-12-07 12:35:00",
      "grossKg": 17.9,
      "ngNetoQty": 12,
      "ngNetoKg": 12.3,
      "optionalDefects": { "TNF": { "qty": 1, "kg": 0.1 } }
    }
  ]
}
```

Field lain untuk Qty/Kg dapat bernilai `null`. `optionalDefects` selalu berupa object; bisa `{}` bila kosong. Foto tidak ikut di response record.

## POST Arrival Check (push/upload record)

Gunakan `POST /api/arrival-checks` untuk membuat record baru atau mengirim perubahan. Ini adalah **upsert** berdasarkan pasangan `(PalletNo, SackNo)`.

```http
POST /api/arrival-checks
Content-Type: application/json
Authorization: Bearer <Token>   # Token dari GET /api/login
```

Contoh body:

```json
{
  "UserID": "operator1",
  "records": [
    {
      "palletNo": "FBIU5663771",
      "sackNo": 1,
      "grossKg": 17.9,
      "ngNetoQty": 12,
      "ngNetoKg": 12.3,
      "ngDrQty": 1,
      "ngDrKg": 0.4,
      "UpdateTime": "2026-12-07 12:35:00",
      "optionalDefects": {
        "TNF": { "qty": 1, "kg": 0.1 }
      }
    }
  ]
}
```

Server menerima nama field PascalCase atau camelCase. Field record utama mencakup `palletNo`, `sackNo`, `UserID`, `Addtime`, `UpdateTime`, `grossKg`, serta pasangan Qty/Kg berikut:

`ngNeto`, `ngMg`, `ngMf`, `ngDr`, `ngWr`, `ngIs`, `ngSc`, `ngCr`, `ngOs`, `ngUs`, `ngNem` — masing-masing memakai akhiran `Qty` dan `Kg` (contoh `ngDrQty`, `ngDrKg`).

Aturan penting untuk sinkronisasi:

- `SackNo` harus integer 1–20. Container/Pallet wajib diisi dan maksimal 11 karakter.
- POST bersifat snapshot untuk field Qty/Kg tetap. Field yang tidak disertakan akan disimpan sebagai `null`. Karena itu APK harus mengirim **snapshot lengkap** record, bukan hanya field yang berubah.
- `grossKg` adalah pengecualian: jika tidak dikirim atau bernilai `null`, nilai server yang sudah ada dipertahankan. Kirim angka untuk mengubahnya.
- `Addtime` tidak berubah saat record di-upsert ulang. `UpdateTime` boleh dikirim dengan format `YYYY-MM-DD HH:mm:ss` atau ISO 8601; bila tidak dikirim, server memakai waktu saat ini. Waktu tanpa zona dianggap waktu lokal server (WIB). Waktu dengan zona (`2026-12-07T02:30:00Z`, `...+07:00`) dikonversi ke waktu lokal server, jadi `toUtc().toIso8601String()` aman dipakai. Tanggal mustahil (mis. bulan 13) ditolak 400.
- Qty wajib bilangan bulat 0–2147483647 dan Kg angka 0–99999999.99, dikirim sebagai angka JSON (teks angka seperti `"0.5"` juga diterima). Nilai di luar itu ditolak 400.
- Optional defect dikirim dalam object `optionalDefects`, misalnya `{ "TNF": { "qty": 1, "kg": 0.1 } }`. GET dahulu dan gabungkan perubahan lokal dengan object dari server sebelum mengirim. Untuk **menghapus** satu optional defect di server, kirim key tersebut dengan `qty` dan `kg` bernilai `null` (mis. `{ "TNF": { "qty": null, "kg": null } }`). Key yang tidak dikirim sama sekali tidak dihapus.
- Record, optional defect, dan status container disimpan dalam satu transaksi. Bila respons bukan sukses, tidak ada bagian payload yang tersimpan, jadi aman dikirim ulang utuh.
- Server belum melakukan pemeriksaan konflik versi. Bila ada edit dari beberapa perangkat, lakukan GET terbaru, gabungkan dengan edit lokal berdasarkan `(PalletNo, SackNo)`, lalu POST snapshot lengkap. Jangan menimpa data server dengan cache lama tanpa merge.
- Respons sukses berisi `ok: true`, `count`, `affectedRows`, `optionalDefects` (jumlah defect yang disimpan), `optionalAffectedRows`, dan `optionalDefectsDeleted`.
- Angka Kg (`grossKg`, `ngNetoKg`, `kg` optional defect) di respons GET berupa angka JSON (`17.9`), bukan teks. Baca sebagai `num` lalu `toDouble()` di Dart.

## POST foto

Kirim foto lewat endpoint terpisah setelah foto tersedia di perangkat. Satu item foto diidentifikasi oleh `(PalletNo, SackNo, Type)`; upload ulang dengan kunci sama mengganti foto tersebut.

```http
POST /api/arrival-checks/photos
Content-Type: application/json
Authorization: Bearer <Token>   # Token dari GET /api/login
```

Contoh body:

```json
{
  "UserID": "operator1",
  "photos": [
    {
      "PalletNo": "FBIU5663771",
      "SackNo": 1,
      "Type": "Arrival",
      "Mime": "image/jpeg",
      "Base64": "/9j/4AAQSkZJRgABAQ..."
    }
  ]
}
```

`Mime` yang didukung: `image/jpeg`, `image/png`, `image/webp`. `Type` panjang 1–64 karakter dan boleh berisi huruf, angka, spasi, `.`, `_`, `-`, `/`, `&`, `(`, `)` (mis. `awal`, `neto`, `mg`, atau nama optional defect `TNF`). Batas default ukuran foto setelah decode adalah 8 MB per foto. Server juga menerima Data URL di field Base64, tetapi lebih baik APK mengirim Base64 tanpa prefix dan mengisi `Mime`.

Respons sukses berisi `ok: true`, `count`, dan `affectedRows`. Foto dapat dibaca kembali dari `GET /api/arrival-checks/:palletNo/:sackNo/photos`, yang mengembalikan array foto dengan `Type`, `Mime`, `Base64`, dan `UpdateTime`.

## Perilaku offline dan antrean

- Simpan perubahan lokal segera; jangan menunggu jaringan sebelum menyimpan hasil input operator.
- Catat item yang belum terkirim dalam antrean lokal, termasuk record dan foto terkait. Kirim ulang saat jaringan tersedia atau saat pengguna menekan sinkronisasi.
- Hapus item antrean hanya setelah server mengembalikan respons sukses. Pada timeout, pertahankan antrean karena server mungkin sudah menerima request.
- Karena endpoint POST adalah upsert, retry record dengan kunci yang sama aman. Foto dengan `(PalletNo, SackNo, Type)` yang sama juga menggantikan versi sebelumnya.
- Tampilkan status sinkronisasi dengan jelas: tersimpan lokal, sedang mengirim, berhasil, atau gagal dan akan dicoba lagi.
- Jangan menganggap HTTP 200 saja cukup bila JSON berisi `ok: false`; cek status HTTP dan `ok`.

## Penanganan error

- `400`: payload/field tidak valid. Tampilkan pesan `error`; jangan retry otomatis sebelum payload diperbaiki.
- `401`: token kosong atau salah saat server mewajibkan autentikasi. Minta operator/admin memperbaiki token di pengaturan.
- `404`: record/container yang diminta tidak ditemukan. Untuk GET satu record ini bukan gangguan jaringan.
- `409`: nomor container sudah terdaftar pada CRUD web.
- `5xx`, timeout, atau tidak ada koneksi: pertahankan data lokal dan jadwalkan retry.

## Checklist implementasi APK

- [ ] Pengaturan dapat menyimpan URL API dan token.
- [ ] Health check dijalankan tanpa token; request lainnya menyertakan Bearer token saat tersedia.
- [ ] APK membaca container aktif dari `GET /api/container` dan menangani `container: null`.
- [ ] Data awal diambil dari GET sebelum merge; record dicocokkan dengan `(PalletNo, SackNo)`.
- [ ] Push record mengirim seluruh snapshot Qty/Kg dan optional defect, serta menjaga `grossKg`.
- [ ] Foto dikirim ke endpoint foto terpisah dengan MIME yang benar.
- [ ] Data lokal/antrean tetap aman saat offline, timeout, atau HTTP error.
- [ ] Pesan error server dibaca dari properti `error`.

