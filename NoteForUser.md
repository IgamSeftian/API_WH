# NoteForUser - Lokasi UI Container dan User

Terakhir diperbarui: 11 Desember 2026 (alamat URL pendek `/MasterContainers` dan `/MasterUsers`, menu bar, halaman login yang langsung masuk `/Main`, halaman `/Main` dashboard gudang, halaman `/DataArrival` grid arrival check dengan Export Excel/Copy, halaman `/ContainerApk` untuk approval container kiriman APK, serta Level hak akses user).

Semua halaman UI ada di folder `public/` dan disajikan oleh API Express.

## Level Hak Akses (kolom Level di tabel Users)

| Level | Nama | Hak akses |
| --- | --- | --- |
| 1 | Full Akses | Semua menu, termasuk Master Users |
| 2 | Full Akses (tanpa Menu User) | Semua menu kecuali Master Users |
| 5 | Hanya View (tanpa Menu User) | Hanya melihat data; edit/tambah/hapus/approve disembunyikan dan ditolak server |

Level diatur di halaman **Master Users** (dropdown "Level Hak Akses"). Menu yang
tidak boleh diakses otomatis disembunyikan, dan halaman Master Users hanya bisa
dibuka oleh Level 1.

## Login (wajib sebelum halaman web)

- Link: `http://<host>:<port>/login`
- File: `public/login.html`, `public/login.js`, `public/login.css`
- Memakai akun dari tabel `Users` (sama dengan login APK).
- Setelah login langsung masuk ke halaman **Main** (`/Main`).
- Sesi berlaku 4 jam; tombol **Logout** ada di menu bar.

## UI Main Gudang

- Link: `http://<host>:<port>/Main` (wajib login; `/home` dan `/dashboard` dialihkan ke sini)
- File: `public/main.html`, `public/main.js`, `public/main.css`
- Isi: kartu ringkasan (total container, container aktif, arrival check selesai/belum,
  menunggu approval APK, total Berat Awal), tabel status container dengan progres
  karung x/20, antrian approval APK, aktivitas terbaru, dan akses cepat ke menu lain.

## UI Master Container

- Link: `http://<host>:<port>/MasterContainers`
- File: `public/container.html`, `public/container.js`, `public/container.css`
- URL alternatif (browser): `http://<host>:<port>/api/container`
- URL lama `/MasterContainer` dialihkan ke `/MasterContainers`
- URL lama `/Countainer` dialihkan ke `/api/container`
- API JSON di `/api/container` tetap dipakai APK (dibedakan dari header `Accept: text/html`)
- Menu bar (tombol **Menu**, bisa di-hide/show) ada di sebelah judul halaman.

## UI Master User

- Link: `http://<host>:<port>/MasterUsers` (hanya Level 1)
- File: `public/user.html`, `public/user.js` (style memakai `public/container.css`)
- URL alternatif (browser): `http://<host>:<port>/api/user`
- URL lama `/User` dialihkan ke `/MasterUsers`
- API JSON-nya dialihkan ke `/api/users`
- Form tambah/edit user berisi UserID, Password, dan **Level Hak Akses**.
- Menu bar (tombol **Menu**, bisa di-hide/show) ada di sebelah judul halaman.

## UI Container APK (approval)

- Link: `http://<host>:<port>/ContainerApk` (wajib login)
- File: `public/container-apk.html`, `public/container-apk.js`
- Menampilkan container yang dikirim APK ke tabel `Continers_apk` beserta status:
  - **Masuk Container**: sudah (atau belum) ada di tabel `Containers`.
  - **Approval**: menunggu atau disetujui (beserta user dan waktu approval).
- Tombol **Approve** / **Approve Terpilih** memasukkan container ke `Containers`,
  **Batalkan Approval** mengembalikan status, **Hapus** membuang dari daftar.
- API: `GET /api/container-apk`, `POST /api/container-apk/approve`,
  `POST /api/container-apk/:palletNo/unapprove`, `DELETE /api/container-apk/:palletNo`.

## Data Arrival Check

- Link: `http://<host>:<port>/DataArrival` (menu "Data Arrival Check"; `/` dialihkan ke sini)
- File: `public/data-arrival.html`, `public/data-arrival.js`, `public/data-arrival.css`
- Pilih **No Container** di combobox lalu tekan **Tampilkan**.
- Grid per karung (1..20): kolom NO (No. Sack), lalu tiap jenis
  STANDARD, OVER SIZE, UNDERSIZE, DRY ROT, WET ROT, MECH. DMG, CRACK, MALFORMATION,
  SCABIES, NEMATODE, INSECT, Optional (TNF, SKINY, ...), dan TOTAL; masing-masing
  punya child kolom **Tuber (Qty)** dan **Kg**.
- Tabel ringkasan container (Qty/Kg per jenis) di bawah grid.
- Tombol **Export Excel** mengunduh file `.xls` dan **Copy** menyalin grid
  (tab-separated) untuk langsung ditempel (Ctrl+V) di Excel.

## Menu bar

- File: `public/menu.js`, `public/menu.css` (dipakai halaman container & user).
- Tombol **Menu** di topbar membuka tautan: Main Gudang, Master Containers,
  Container APK, Master Users, Data Arrival Check, dan Logout. Status buka/tutup
  diingat browser (localStorage).

Contoh lokal: `http://127.0.0.1:8080/login`, `http://127.0.0.1:8080/Main`, `http://127.0.0.1:8080/DataArrival`, `http://127.0.0.1:8080/MasterContainers`, `http://127.0.0.1:8080/ContainerApk`, `http://127.0.0.1:8080/MasterUsers`.
