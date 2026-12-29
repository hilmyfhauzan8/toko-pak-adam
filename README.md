# Toko Pak Adam

Aplikasi kasir (PWA) **offline-first** untuk operasional harian **Toko Pak Adam** (telur & tahu), dirancang nyaman di **Redmi Pad 2 Pro (landscape)** maupun HP Android, dengan backend **Supabase (PostgreSQL)** dan hosting gratis **GitHub Pages**.

Seluruh transaksi, stok, pengeluaran, setoran tahu, piutang, dan pesanan pelanggan disimpan secara **instan di memori lokal (`IndexedDB / Dexie.js`)** agar tetap cepat dan aman tanpa sinyal di pasar, lalu dikirim ke Supabase melalui tombol **`Upload ke Database`**.

---

## Teknologi Utama

| Lapisan | Teknologi |
| --- | --- |
| Frontend PWA | **Vite 6**, **Alpine.js 3**, **Tailwind CSS 3**, **Swiper**, **Chart.js**, **`vite-plugin-pwa`** |
| Penyimpanan Lokal | **IndexedDB** via **Dexie.js** (offline-first, antrean pending & outbox anti-duplikat) |
| Backend & Database | **Supabase** (PostgreSQL 17, Auth Email+Password, RLS, Storage, Edge Functions, `pg_cron` + `pg_net` + Vault) |
| Hosting & CI/CD | **GitHub Pages** (auto-deploy dari branch `main` lewat [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)) |
| Unit Test | **Vitest** |

---

## Fitur Utama

1. **📊 Laba (Khusus Owner)**
   - Visualisasi omzet & laba bersih (**Harian, Mingguan, Bulanan, Tahunan**) dengan pilihan grafik (Bar, Line, dll.).
   - **Pembagian Laba Otomatis** dinamis (tambah, edit, hapus, ubah urutan, aktif/nonaktif): pos `Target Harian` diprioritaskan dulu lalu sisa laba dibagi ke pos `Persentase Sisa`.
   - Terkunci di sisi UI **dan** SQL view (`v_daily_profits`) agar akun `kasir` tidak bisa melihat laba.

2. **🧮 Kasir**
   - Grid **8 tombol (4×2)** untuk 9 SKU resmi:
     - **Telur (`Butir`):** `Telur (SK)`, `Telur (K)`, `Telur (S)`, `Telur (B)`, dan `Telur (P)` (pilihan tombol ganda, laba negatif diizinkan).
     - **Tahu (`Bungkus`):** `Tahu (K)`, `Tahu (B)`, `Tahu (KO)`, dan `Tahu (G)` (pilihan tombol ganda, modal Rp0).
   - Numpad statis ramah sentuhan (`½ RAK`, `✓ RAK`, `AUTO PAS`, `UTANG 0`), keranjang multi-item, **Sticky Date**, dan deteksi transaksi duplikat untuk pelanggan bernama.
   - Metode bayar: **Tunai**, **Transfer**, **QRIS** (pop-up QRIS Toko Pak Adam), **`Campur`** (split-payment dengan kalkulator mini, minimal 2 metode; untuk keranjang multi-item otomatis memprioritaskan baris **Tahu** dulu lalu **Telur**), dan **`⏳ Pending Bayar`**.

3. **🧾 Riwayat**
   - Filter **Pending Upload / Pending Bayar / Tersinkron**, **Tanggal / Semua Tanggal**, **Jenis** (`Telur`, `Tahu`, `Pelunasan`, `Bonus`), dan **Bayar** (`Ada Utang`, `Tunai`, `QRIS`, `Transfer`).
   - Transaksi **`⏳ Pending Bayar`** tetap disimpan **lokal** dan **tidak ikut di-upload** ke Supabase sampai pembayarannya dikonfirmasi selesai.
   - Ringkasan telur & tahu terjual harian (`Tahu (G)` dipisah dari hitungan setoran penggoreng).
   - Modal **Detail Transaksi** (termasuk modal & harga jual per butir untuk telur), modal **Edit Transaksi** lengkap dengan kalkulator mini & **`Campur`**, serta dialog konfirmasi in-app (tidak keluar dari mode fullscreen).

4. **💳 Daftar Utang & Pelunasan**
   - Gabungan piutang tersinkron, utang lokal, dan utang manual (dengan kalkulator mini pemilihan 9 SKU).
   - Sorting (terbesar, terkecil, terbaru, terlama, nama, terbanyak nota), rincian item per pelanggan, dan pelunasan dengan pilihan metode bayar + kalender sinkron.

5. **🏷️ Harga**
   - Kartu terpisah **Telur** (berbasis `Tanggal Berlaku` dengan aturan **H+1**: nota masuk hari ini berlaku mulai besok) dan **Tahu** (harga tetap di aplikasi: `Tahu (K)/(B)/(KO)` modal Rp9.000 jual Rp10.000; `Tahu (G)` modal Rp0 jual Rp10.000).
   - Edit harga telur langsung dari aplikasi → tersinkron ke tabel `price_history`.

6. **📦 Stok & Setor Uang Tahu**
   - **Stok Telur (5 SKU)** dilengkapi mode batch **Input Hasil Sortir Nota** (indikator selisih sortir real-time; otomatis mencatat stok masuk + riwayat modal baru).
   - **Stok Tahu (3 jenis):** `Tahu Segitiga` (gabungan `Tahu (K)` & `Tahu (B)`), `Tahu Kotak`, dan `Tahu Gilingan`, dengan pilihan penggoreng (**Anny**, **Pak Amir**, atau tambah baru).
   - **Setor Uang Tahu** multi-penggoreng (**Anny**, **Pak Amir**, **Ika**) lengkap dengan hitung `Dibawa - Pulang`, potongan gaji antar (`Rp5.000 / 20 bks` pembulatan fleksibel), celengan penggoreng, dan format laporan WhatsApp.

7. **💸 Pengeluaran**
   - Tercatat langsung ke `cashflow_logs` (`tipe = 'Keluar'`) dengan 12 kategori (`Penjualan`, `Pembelian Aset`, `Kulakan`, `Operasional & Gaji`, `Admin & Pajak`, `Prive`, `Modal Awal`, `Pelunasan Utang`, `Penggantian`, `Setoran`, `Tabungan`, `Lainnya`) + tombol preset cepat & dialog konfirmasi.

8. **👥 Pelanggan, Bonus, & Kamus Alias**
   - Tampilan **List** / **Card**, peringkat **Top 30 THR**, nomor WA & catatan lokal.
   - **Bonus otomatis** berbasis transaksi `category = 'Bonus'` (satu sumber kebenaran): **300 btr Telur = 5 btr**, **50 bks Tahu = 1 bks**. Setelah dikonfirmasi, otomatis mencatat pengeluaran modal ke `cashflow_logs`, mengurangi stok, menandai transaksi pink di Riwayat, dan mereset progres pelanggan ke `0`.
   - **Kamus Alias & `🔀 Gabung` Riwayat:** mendukung pencarian dua arah (nama lama, nama resmi, & catatan alias) di **semua layar** (`Kasir`, `Riwayat`, `Daftar Utang`, `Pelanggan`, `Edit Transaksi`, `Konfirmasi Bayar`, `Catat Utang Manual`, & `Pesanan Pre-Order`).

9. **📋 Pesanan Pelanggan (Pre-Order WA)**
   - Pengingat mencolok untuk pesanan jatuh tempo setiap subuh, dengan tombol 1-tap masuk ke layar **Kasir**.

10. **🔐 Multi-Role (`Owner` & `Kasir`) + Audit Trail**
    - Login email & kata sandi (pendaftaran publik dimatikan).
    - **Owner** dapat mengelola akun karyawan (tambah, edit, nonaktifkan, reset kata sandi, hapus) langsung dari menu aplikasi melalui Edge Function `manage-staff`.
    - **Kasir** tidak dapat mengakses tab/API `Laba` dan hanya dapat mengedit atau menghapus transaksi **hari ini & kemarin (H-1, `Asia/Makassar`)**—ditegakkan di UI **dan** policy RLS PostgreSQL.
    - Setiap transaksi, stok, pengeluaran, setoran, dan pesanan mencatat nama penjaga (`created_by_name`).

11. **☁️ Backup Otomatis Harian & Restore**
    - **Backup Cloud Otomatis (Supabase Storage):** berjalan otomatis tiap **00:00 WITA** (`pg_cron` `0 16 * * *` → `pg_net` → Edge Function `auto-backup` dengan token internal di Vault) ke bucket privat khusus Owner `backups`.
    - Retensi otomatis menyimpan **90 snapshot `auto-*`** terbaru dan **30 snapshot `manual-*`** terbaru.
    - Tersedia juga tombol **`☁️ Backup ke Cloud Sekarang`**, daftar & unduh snapshot cloud (signed URL 60 detik), serta **Export / Import Backup JSON lokal** (termasuk `manualDebts`, `dailyProfits`, dan `syncOutbox`).

---

## Menjalankan & Build Lokal

Pastikan **Node.js** sudah terpasang:

```bash
# Install dependensi
npm install

# Jalankan mode development
npm run dev

# Jalankan unit test
npm test

# Build produksi ke folder dist/
npm run build
```

*(Windows PowerShell: jika muncul error `npm.ps1 cannot be loaded`, gunakan `npm.cmd install`, `npm.cmd test`, `npm.cmd run build`.)*

---

## Install PWA di Tablet / HP

1. Buka URL GitHub Pages aplikasi di **Google Chrome** dalam keadaan online (pertama kali agar aset PWA ter-cache).
2. Ketuk menu **⋮** → **Install app / Tambahkan ke layar utama**.
3. Login dengan akun **Owner** atau **Kasir** yang sudah didaftarkan.
4. Untuk mengirim data lokal ke Supabase, tekan tombol **`Upload ke Database`**.

---

## Struktur Proyek

```text
├── index.html                           # Seluruh tampilan layar & modal (Alpine.js + Tailwind CSS)
├── vite.config.js                       # Konfigurasi Vite + PWA (base: './')
├── .github/workflows/deploy.yml         # Auto-deploy GitHub Pages dari branch main
├── src/
│   ├── main.js                          # State utama, aksi UI, Swiper, Chart.js, sinkronisasi
│   ├── style.css                        # Styling Tailwind & tema dark/light
│   └── lib/
│       ├── pricing.js                   # 9 SKU, harga H+1 telur, keranjang, split-pay Campur
│       ├── customers.js                 # Search/alias dua arah, utang, loyalitas & bonus
│       ├── stock.js                     # Stok telur/tahu, sortir nota, konversi rak/butir
│       ├── setoran.js                   # Kalkulasi setor tahu multi-penggoreng & teks WA
│       ├── pengeluaran.js               # Kategori & preset pengeluaran cashflow_logs
│       ├── analytics.js                 # Agregasi grafik laba per periode
│       ├── allocation.js                # Perhitungan pembagian laba dinamis
│       ├── db.js                        # IndexedDB (Dexie.js), outbox, backup/restore JSON
│       ├── supabase.js                  # Client Supabase, Auth, mapper row <-> lokal, RPC helpers
│       └── sync.js                      # Push/pull paginasi ke Supabase (lewatkan pending_payment)
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql      # Skema tabel, view, indeks, & RLS awal
│   │   ├── 0002_staff_and_audit.sql     # Multi-role owner/kasir & kolom audit penjaga
│   │   ├── 0003_fix_bonus_and_rls.sql   # Rumus bonus tunggal, kunci Laba, RLS Kasir H-1
│   │   └── 0004_auto_backup.sql         # pg_cron, pg_net, Vault token, bucket privat backups
│   └── functions/
│       ├── manage-staff/index.ts        # Edge Function kelola akun karyawan (Owner only)
│       └── auto-backup/index.ts         # Edge Function backup harian & manual ke Storage
└── tests/
    └── kasir.test.js                    # Unit test Vitest (logika harga, alias, bonus, sync, dll.)
```
