# Toko Pak Adam

Aplikasi web transaksi dan pelunasan utang **Toko Pak Adam** yang berjalan **offline** di tablet **Redmi Pad 2 Pro (orientasi landscape)** dan HP Android. Semua transaksi dan pelunasan utang disimpan instan di memori lokal (**IndexedDB / Dexie.js**) tanpa memerlukan internet, lalu dikirim sekaligus ke **Google Sheets (`TOKO PAK ADAM`)** melalui tombol **Update ke Sheets**.

Seluruh laporan, loyalitas, bonus, stok real-time, `kunciRekapSemua()`, dan Bot Telegram (`@MaadaBot`) tetap berjalan di Google Sheets.

---

## 1. Menjalankan & Build Proyek Lokal

Pastikan **Node.js** sudah terpasang, lalu jalankan perintah berikut di folder proyek:

```bash
# Install dependensi
npm install

# Jalankan mode development
npm run dev

# Jalankan unit test logika harga, utang, & payload JSON
npm test

# Build file statis siap deploy ke folder dist/
npm run build
```

*(Catatan khusus Windows PowerShell jika muncul error `npm.ps1 cannot be loaded`: gunakan `npm.cmd install`, `npm.cmd run build`, dst.)*

---

## 2. Menggabungkan Backend Google Apps Script (`apps-script/Code.gs` & `apps-script/SyncPWA.gs`)

Jangan hapus atau menimpa fungsi lama (`onOpen`, `kunciRekapSemua`, `formatRupiah_`, maupun seluruh fungsi Bot Telegram `@MaadaBot`).

1. Buka Google Sheets **TOKO PAK ADAM** → menu **Extensions → Apps Script**.
2. Pada file **`Code.gs`**, paste isi terbaru dari [`apps-script/Code.gs`](./apps-script/Code.gs) *(sudah memakai `handleTelegramWebhook_(e)` agar tidak bentrok dengan `doPost(e)`)*.
3. Pada file **`SyncPWA.gs`** (atau klik **`+` → Script**, beri nama `SyncPWA`), tempel seluruh isi file [`apps-script/SyncPWA.gs`](./apps-script/SyncPWA.gs).
4. **(Sangat Disarankan)** Buka **Project Settings (ikon gerigi) → Script Properties → Add script property**:
   - **Property:** `PWA_SYNC_KEY`
   - **Value:** PIN/Secret rahasia Anda (mis. `pakadam-2026-aman`)
5. Klik **Deploy → Manage deployments** (atau **New deployment** jika baru pertama kali):
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Klik **Deploy**, lalu salin **Web App URL** (`/exec`).
6. *(Jika Web App URL berubah dari sebelumnya)* jalankan fungsi **`setWebhook`** sekali dari editor Apps Script agar `@MaadaBot` tetap terhubung ke URL aktif.

---

## 3. Deploy Gratis ke GitHub Pages (HTTPS)

Aplikasi ini memakai **Vite** dan `base: './'` di [`vite.config.js`](./vite.config.js) sehingga **JANGAN** deploy langsung dari root branch `main` (karena `index.html` di root masih berupa source mentah sebelum di-build). Yang harus di-deploy adalah hasil build di folder `dist/`.

Repositori ini sudah dilengkapi workflow otomatis di [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml). Langkahnya:

1. Pastikan seluruh perubahan (termasuk `package-lock.json` dan `.github/workflows/deploy.yml`) sudah di-push ke branch `main`.
2. Buka repositori di GitHub → **Settings → Pages**.
3. Di bagian **Build and deployment → Source**, ubah dari *Deploy from a branch* menjadi **GitHub Actions**.
4. Tunggu workflow **Deploy Toko Pak Adam ke GitHub Pages** selesai (centang hijau di tab **Actions**), lalu buka ulang link `https://username.github.io/toko-pak-adam/`.

---

## 4. Install ke Layar Utama Redmi Pad 2 Pro (Mode Offline)

1. Buka URL GitHub Pages aplikasi di **Google Chrome** pada **Redmi Pad 2 Pro** dalam kondisi **Online** (pertama kali saja agar aset aplikasi tersimpan otomatis ke memori tablet).
2. Ketuk menu **⋮ (pojok kanan atas Chrome)** → pilih **Install app / Tambahkan ke layar utama**.
3. Buka ikon **Toko Pak Adam** dari layar utama (akan tampil fullscreen dalam orientasi landscape).
4. Masuk ke menu **☰ → Pengaturan Koneksi**:
   - Tempel **Apps Script Web App URL** (`/exec`).
   - Masukkan **Sync Secret Key / PIN** (sama dengan `PWA_SYNC_KEY`).
   - Tekan **🔌 Test Koneksi**, lalu **🔄 Tarik Master**, kemudian **💾 Simpan**.
5. Setelah itu, aplikasi **100% bisa dipakai dalam Mode Pesawat / tanpa sinyal di pasar**. Ketika sinyal tersedia, buka menu **☰ → ☁️ Update ke Sheets** untuk mengirim antrean transaksi secara batch (maksimal 50 transaksi per request, anti-duplikat) masuk ke Google Sheets.

---

## 5. Struktur Proyek

- `index.html` & `src/main.js` — Antarmuka light/dark mode bergaya numpad tablet landscape (`Kasir`, `Riwayat`, `Daftar Utang`, `Harga`, `Pelanggan`, modal `Konfirmasi Transaksi`, `Alpine.js` + `Tailwind CSS` lokal).
- `src/lib/pricing.js` — Master 9 SKU default, rumus harga Telur (Butir & Rak) / Tahu, override harga, dan pembuat payload JSON transaksi.
- `src/lib/db.js` — Penyimpanan lokal IndexedDB (Dexie.js), backup & restore JSON.
- `src/lib/sync.js` — Layanan sinkronisasi anti-CORS (`text/plain;charset=utf-8`), batch uploader max 50 item, siap diarahkan ke REST API (mis. Laravel + MySQL) di masa depan.
- `src/lib/customers.js` — Autocomplete pelanggan berbasis Nama Resmi & Kamus Alias, serta agregasi piutang lokal.
- `apps-script/Code.gs` — Skrip utama Google Sheets (`onOpen`, `kunciRekapSemua`, & Bot Telegram `@MaadaBot`).
- `apps-script/SyncPWA.gs` — Add-on router `doPost(e)` untuk Apps Script tanpa mengganggu Bot Telegram dan `kunciRekapSemua()`.
