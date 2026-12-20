# Kasir Toko Pak Adam (Offline-First PWA)

Aplikasi web kasir input cepat (**offline-first PWA**) untuk tablet **Redmi Pad 2 Pro (orientasi landscape)** dan HP Android. Semua transaksi dan pelunasan utang disimpan instan di memori lokal (**IndexedDB / Dexie.js**) tanpa memerlukan internet, lalu dikirim sekaligus ke **Google Sheets (`TOKO PAK ADAM`)** melalui tombol **Upload ke Sheets**.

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

## 2. Menggabungkan Backend Google Apps Script (`apps-script/sync_addon.gs`)

Jangan hapus atau menimpa fungsi lama (`onOpen`, `kunciRekapSemua`, `formatRupiah_`, maupun seluruh fungsi Bot Telegram `@MaadaBot`).

1. Buka Google Sheets **TOKO PAK ADAM** → menu **Extensions → Apps Script**.
2. Di file skrip lama Anda (`Kode.gs`), ubah **hanya nama fungsi**:
   ```javascript
   function doPost(e) {
   ```
   menjadi:
   ```javascript
   function handleTelegramWebhook_(e) {
   ```
   *(Biarkan seluruh isi kode Bot Telegram di dalamnya tetap utuh).*
3. Klik tanda **`+` → Script** di panel kiri editor Apps Script, beri nama `SyncPWA`, lalu tempel seluruh isi file [`apps-script/sync_addon.gs`](./apps-script/sync_addon.gs).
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
4. Tunggu workflow **Deploy Kasir PWA ke GitHub Pages** selesai (centang hijau di tab **Actions**), lalu buka ulang link `https://username.github.io/toko-pak-adam/`.

---

## 4. Install ke Layar Utama Redmi Pad 2 Pro (Mode Offline)

1. Buka URL GitHub Pages aplikasi di **Google Chrome** pada **Redmi Pad 2 Pro** dalam kondisi **Online** (pertama kali saja agar Service Worker mengunduh & menyimpan seluruh aset ke memori tablet).
2. Ketuk menu **⋮ (pojok kanan atas Chrome)** → pilih **Install app / Tambahkan ke layar utama**.
3. Buka ikon **Kasir Pak Adam** dari layar utama (akan tampil fullscreen seperti aplikasi kasir asli dalam orientasi landscape).
4. Masuk ke menu **⚙️ Pengaturan**:
   - Tempel **Apps Script Web App URL** (`/exec`).
   - Masukkan **Sync Secret Key / PIN** (sama dengan `PWA_SYNC_KEY`).
   - Tekan **🔌 Test Koneksi**, lalu **🔄 Tarik Master Terbaru**, kemudian **💾 Simpan**.
5. Setelah itu, aplikasi **100% bisa dipakai dalam Mode Pesawat / tanpa sinyal di pasar**. Ketika sinyal tersedia, tekan tombol **☁️ Update (N)** di pojok kanan atas (atau di layar **Riwayat**) untuk mengirim antrean transaksi secara batch (maksimal 50 transaksi per request, anti-duplikat) masuk ke Google Sheets.

---

## 5. Struktur Proyek

- `index.html` & `src/main.js` — Antarmuka kasir dark-mode bergaya numpad tablet landscape (`Kasir`, `Riwayat`, `Daftar Hutang`, `Harga`, modal `Konfirmasi Transaksi`, `Alpine.js` + `Tailwind CSS` lokal).
- `src/lib/pricing.js` — Master 9 SKU default, rumus harga Telur (Butir & Rak) / Tahu, override harga, dan pembuat payload JSON transaksi.
- `src/lib/db.js` — Penyimpanan lokal IndexedDB (Dexie.js), backup & restore JSON.
- `src/lib/sync.js` — Layanan sinkronisasi anti-CORS (`text/plain;charset=utf-8`), batch uploader max 50 item, siap diarahkan ke REST API (mis. Laravel + MySQL) di masa depan.
- `src/lib/customers.js` — Autocomplete pelanggan berbasis Nama Resmi & Kamus Alias, serta agregasi piutang lokal.
- `apps-script/sync_addon.gs` — Add-on router `doPost(e)` untuk Apps Script tanpa mengganggu Bot Telegram dan `kunciRekapSemua()`.
