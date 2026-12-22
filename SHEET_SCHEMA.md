# Skema Spreadsheet `TOKO PAK ADAM`

Dokumentasi ringkas struktur aktual Google Sheets **TOKO PAK ADAM** (hasil inspeksi read-only).  
> **Catatan Keamanan:** Dokumen ini tidak memuat kredensial, nama pribadi pelanggan, maupun nominal utang/transaksi per individu.

---

## 1. Daftar Tab & Ukuran Saat Ini

| Nama Tab | `lastRow` | `lastCol` | `maxRows` | `maxCols` | Fungsi Utama |
| :--- | ---: | ---: | ---: | ---: | :--- |
| `Input_Harian` | 25.003 | 22 (`V`) | 25.003 | 29 | Log transaksi harian, rekap harian, & lookup alias |
| `Referensi_Harga` | 72 | 18 (`R`) | 20.005 | 27 | Riwayat modal per tanggal (`A1:K`) & ringkasan (`M1:R7`) |
| `Monitoring_Loyalitas` | 1.000 | 21 (`U`) | 1.000 | 26 | Skor loyalitas, bonus, ringkasan, Top 30 THR, & Kamus Alias |
| `Utang` | 25.437 | 16 (`P`) | 25.437 | 28 | Piutang Baru (dari `Input_Harian`), ringkasan, & Utang Lama (2023–2025) |
| `Arus_Kas` | 20.002 | 10 (`J`) | 20.002 | 26 | Log kas masuk/keluar & saldo kas tunai |
| `Stok_Telur` | 20.002 | 13 (`M`) | 20.002 | 28 | Log stok masuk/keluar & sisa stok 5 SKU telur |
| `Stok_Tahu` | 20.002 | 12 (`L`) | 20.002 | 27 | Log stok masuk/keluar & sisa stok 4 SKU tahu |

> **Aturan Kritis `getLastRow()`:** Tab `Input_Harian`, `Utang`, `Monitoring_Loyalitas`, `Arus_Kas`, `Stok_Telur`, dan `Stok_Tahu` memiliki `lastRow` sangat besar karena rumus baris / `ARRAYFORMULA` terisi hingga ke bawah sheet. **DILARANG** memakai `sheet.getLastRow()` atau `sheet.appendRow()` untuk mencari baris kosong — selalu pindai kolom kunci (`D3:D` di `Input_Harian`).

---

## 2. Peta Kolom `Input_Harian`

- **Header:** Baris 2 (`A2:M2`, `O2:T2`)
- **Data Transaksi:** Mulai Baris 3 (`A3:M`) + kolom `W` (`Client_TX_ID`, saat ini masih kosong hingga `lastCol = V`)

| Kolom | Header | Jenis | Rumus / Aturan | Status Penulisan Sync |
| :---: | :--- | :--- | :--- | :--- |
| `A` | No. | Rumus per baris | `=IF(B3="","",ROW()-2)` (sudah terisi di baris kosong) | Boleh ditulis statis atau dibiarkan |
| `B` | Tanggal | **Input** | Objek `Date` tanggal transaksi (tampilan `Hari, dd/mm/yyyy`) | **Wajib tulis** |
| `C` | Identitas Pelanggan | **Input** | Nama resmi/alias atau `"-"` | **Wajib tulis** |
| `D` | Nama Barang | **Input** | Salah satu dari 9 SKU atau `"Pelunasan Utang"` | **Wajib tulis** (dipindai bersama `C` & `M` untuk baris kosong) |
| `E` | Jumlah/Qty | **Input** | Angka **Butir** (Telur) / **Bungkus** (Tahu) / `0` (Pelunasan) | **Wajib tulis** |
| `F` | Satuan | **`ARRAYFORMULA` (`F3`)** | Seragam `"Butir"` untuk semua `Telur` dan `"Bungkus"` untuk semua `Tahu` | **JANGAN TIMPA** (menulis nilai statis akan menyebabkan `#REF!` pada `F3`) |
| `G` | Harga Total | **Input / Rumus VLOOKUP** | `G3:G71` statis (terkunci); `G72:G25003` memakai `VLOOKUP` ke `Referensi_Harga!$B$3:$F$11` | **Wajib tulis statis** (`0` untuk Pelunasan) |
| `H` | Bayar | **Input** | Nominal dibayar | **Wajib tulis** |
| `I` | Sisa Utang | **`ARRAYFORMULA` (`I3`)** | `=ARRAYFORMULA(IF(D3:D="","", IF(M3:M="Pelunasan Utang",0, G3:G-H3:H)))` | **JANGAN TIMPA** (menulis nilai statis akan menyebabkan `#REF!` pada `I3`) |
| `J` | Metode Bayar | Rumus default / Input | Rumus awal `=IF(D3<>"","Tunai","")` | **Wajib tulis** (`"Tunai"` / `"Transfer"` / `"QRIS"`) |
| `K` | Keterangan | Rumus per baris | `=IF(D3="","", IF(M3<>"Penjualan","✅ Lunas", IF(I3=0,"✅ Lunas","⚠️ Belum Lunas")))` | Tulis statis atau biarkan rumus |
| `L` | Keuntungan Bersih | **Input / Rumus VLOOKUP** | `L3:L71` statis (terkunci); `L72:L25003` memakai `VLOOKUP` ke `Referensi_Harga!$B$3:$F$11` | **Wajib tulis statis** (`0` untuk Pelunasan) |
| `M` | Kategori | **Input** | `"Penjualan"` / `"Pelunasan Utang"` / `"Bonus"` | **Wajib tulis** |
| `N` | *(Kosong)* | Pemisah | Kosong | **DILARANG SENTUH** |
| `O:T` | Tabel Rekap Harian | **Area Rekap** | Header `O2:T2`, data mulai `O3:T` (`No.`, `Tanggal Rekap`, `Telur Terjual`, `Tahu Terjual`, `Total Untung Bersih`, `Cek Status Kunci`) | **TERLARANG DITIMPA** |
| `U` | *(Kosong)* | Pemisah | Kosong | **DILARANG SENTUH** |
| `V` | Nama Resmi (Alias) | **`ARRAYFORMULA` (`V3`)** | `=ARRAYFORMULA(IF(C3:C="","", IFERROR(VLOOKUP(C3:C, Monitoring_Loyalitas!$S$3:$T$500, 2, FALSE), C3:C)))` | **TERLARANG DITIMPA** |
| `W` | `Client_TX_ID` | **Input Sync** | UUID unik dari tablet untuk idempotensi anti-duplikat (header `W2`) | **Wajib tulis** |

> **Catatan Satuan Telur:** Di aplikasi wajib input dan kirim `Jumlah/Qty` (`E`) dalam satuan **Butir** (bukan Rak). Di `Input_Harian!F3`, `ARRAYFORMULA` menampilkan `"Butir"` untuk semua item `Telur` dan `"Bungkus"` untuk semua item `Tahu`.

---

## 3. Peta `Referensi_Harga`

- **Tabel Utama (`Tabel_Riwayat_Modal_per_Tanggal`, `A1:K`):** Header di baris 2 (`A2:K2`), data mulai baris 3 (`A3:K`):
  - `A`: `No.`
  - `B`: `Tanggal Berlaku` (`YYYY-MM-DD`, urutan baris boleh acak/backfill)
  - `C`: `Nama Barang (SKU)` (`Telur (SK)`, `Telur (K)`, `Telur (S)`, `Telur (B)`, `Telur (P)`, `Tahu (K)`, `Tahu (B)`, `Tahu (KO)`, `Tahu (G)`)
  - `D`: `Satuan (Rak / Bungkus)` (`"Rak"` / `"Bungkus"`)
  - `E`: `Harga Jual / Rak atau Bungkus (Rp)` (`=G{row}+5000` untuk `SK/K/S`, `=G{row}+9000` untuk `B`, atau override/tetap)
  - `F`: `Harga Jual / Butir (Rp)` (`=ROUNDUP(E{row}/30,-2)` khusus `Telur`, `0` untuk `Tahu`)
  - `G`: `Harga Modal / Rak atau Bungkus (Rp)`
  - `H`: `Harga Modal / Butir (Rp)` (`=IFERROR(ROUND(G{row}/30,2),0)` khusus `Telur`, `0` untuk `Tahu`)
  - `I`: `Qty (Rak)` (dipakai sebagai bobot *Weighted Average Cost* bila ada beberapa nota pada tanggal yang sama)
  - `J`: `No. Nota / Sumber`
  - `K`: `Keterangan`
- **Tabel Ringkasan (`Tabel_Ringkasan_Modal_Telur`, `M1:R7`):** Hanya ringkasan visual/rumus Sheets — **dilarang** dibaca/ditulis oleh Apps Script sync.
- **PWA IndexedDB (`version(8)`):** Menyimpan snapshot sinkron `priceHistory` serta antrean lokal `priceHistoryLogs` (`action: "batch_upload_price_history"`).

---

## 4. Peta `Monitoring_Loyalitas`

Semua area di tab ini digerakkan rumus (`QUERY`, `BYROW`, `ARRAYFORMULA`), **kecuali** tabel Kamus Alias (`S3:U`) yang diisi manual.

1. **Tabel Utama Loyalitas (`A2:K`)**
   - **Header:** `A2:K2` (`No.`, `Nama Pelanggan`, `Frekuensi Datang (Hari)`, `Total Telur (Butir)`, `Total Tahu (Bungkus)`, `Info Hak Bonus`, `Status Pemberian Bonus`, `Total Omzet (Rp)`, `Kontribusi Laba (Rp)`, `Terakhir Belanja`, `Status Loyalitas`)
   - **Data mulai baris 3 (`A3:K`):**
     - `B3`: `QUERY(Input_Harian!B3:M, "select C, sum(G) where C is not null and C <> '-' and M = 'Penjualan' group by C order by sum(G) desc ...")`
     - `C3:J3`: `BYROW(B3:B, LAMBDA(...))` membaca `Input_Harian!V3:V`
     - `A3` & `K3`: `ARRAYFORMULA`
2. **Ringkasan Loyalitas (`M2:N9`)**
   - **Header:** `M2:N2` (`Ringkasan Loyalitas`, `Nilai`)
   - **Metrik:** `M3:N9` (Total pelanggan, repeat, berhak bonus belum diberi, omzet teridentifikasi, omzet tanpa nama `"-"`, total omzet validasi `=N6+N7`, pelanggan omzet tertinggi)
3. **Top 30 Pelanggan (THR) (`M12:Q43`)**
   - **Header:** **`M12:Q12`** (`Top 30 Pelanggan (THR)`, `Total Omzet (Rp)`, `Kontribusi Laba (Rp)`, `Frekuensi (Hari)`, `Status Loyalitas`)
   - **Data (30 baris):** **`M13:Q42`** — rumus di `M13`: `=IFERROR(ARRAY_CONSTRAIN(SORT(FILTER({B3:B, H3:I, C3:C, K3:K}, B3:B<>""), 2, FALSE, 3, FALSE), 30, 5), "")`
   - **Baris Total:** **`M43:Q43`** (`Total Top 30 Pelanggan`, `=SUM(N13:N42)`, dst.)
4. **Kamus Alias Pelanggan (`S2:U`)**
   - **Header:** **`S2:U2`** (`Nama Lama/Ciri`, `Nama Resmi`, `Catatan Ciri`)
   - **Data Input Manual:** **`S3:U`** (direferensikan oleh `Input_Harian!V3` untuk rentang `$S$3:$T$100`)

---

## 5. Peta `Utang`

1. **Tabel Piutang Baru (`A2:H`)**
   - **Header:** **`A2:H2`** (`No.`, `Tanggal`, `Nama Pelanggan`, `Detail Barang`, `Kredit`, `Debit`, `Total`, `Status`)
   - **Data mulai baris 3 (`A3:H`):**
     - `A3`: `=ARRAYFORMULA(IF(B3:B="", "", ROW(B3:B)-2))`
     - `B3` (mengisi `B:E`): `=IFERROR(FILTER({Input_Harian!B3:B, Input_Harian!V3:V, Input_Harian!D3:D, Input_Harian!I3:I}, Input_Harian!I3:I>0), "")`
     - `F3` (`Debit`): `ARRAYFORMULA` menghitung `SUMIFS(Input_Harian!H3:H, Input_Harian!V3:V, C3:C, Input_Harian!M3:M, "Pelunasan Utang")` dikurangi pengurang utang lama dengan referensi `$N$9:$N$12` dan `$K$9:$K$12` *(catatan: perlebar batas baris `$9:$12` jika kelak ada Utang Lama baru di baris `13+`)*.
     - `G3` (`Total/Sisa`): `=ARRAYFORMULA(IF(C3:C="", "", E3:E - F3:F))`
     - `H3` (`Status`): `=ARRAYFORMULA(IF(C3:C="", "", IF(G3:G<=0, "✅ Lunas", "⚠️ Belum Lunas")))`
2. **Ringkasan Utang (`J2:K5`)**
   - **Header:** `J2:K2` (`Ringkasan Utang`, `Nominal (Rp)`)
   - `K3`: `=SUM(G3:G)` (Sisa Piutang Baru)
   - `K4`: `=SUM(O9:O12)` (Sisa Piutang Lama 2023–2025)
   - `K5`: `=K3+K4` (Total Piutang Belum Tertagih)
3. **Tabel Utang Lama 2023–2025 (`J8:P`)**
   - **Header:** **`J8:P8`** (`Tanggal`, `Nama Pelanggan`, `Detail Barang`, `Kredit`, `Debit`, `Total`, `Status`)
   - **Data mulai baris 9 (`J9:P12+`):**
     - `J:M`: input statis tanggal, nama, detail, kredit awal
     - `N` (`Debit`): `=SUMIFS(Input_Harian!$H$3:$H, Input_Harian!$V$3:$V, K9, Input_Harian!$M$3:$M, "Pelunasan Utang")`
     - `O` (`Total/Sisa`): `=M9-N9`
     - `P` (`Status`): `=IF(O9<=0, "✅ Lunas", "⚠️ Belum Lunas")`

---

## 6. Peta `Arus_Kas`, `Stok_Telur`, & `Stok_Tahu`

### `Arus_Kas`
- **Log Mutasi Kas (`A2:G` & `L2`):** Header `A2:G2` (`No.`, `Tanggal`, `Kategori`, `Item`, `Tipe`, `Nominal (Rp)`, `Keterangan`) + `L2` (`Client_TX_ID`).
  - `A3:A20002`: **rumus per baris** `=IF(B3="","",ROW()-2)` (bukan `ARRAYFORMULA`; **dilarang menimpa** atau menjadikannya `ARRAYFORMULA` agar tidak `#REF!`).
  - `F3:F20002`: **rumus per baris** `=IF(B3="", "", SUMIFS(Input_Harian!$H$3:$H, Input_Harian!$B$3:$B, B3, Input_Harian!$M$3:$M, C3, Input_Harian!$J$3:$J, "Tunai"))` terpasang hingga baris `20.002`.
    - Untuk baris rekap `"Penjualan"` / `"Pelunasan Utang"` (`Tipe = "Masuk"`), tulis hanya `B:E` & `G` agar rumus `F` tetap menarik dari `Input_Harian`.
    - Untuk baris `"Keluar"` (setoran/biaya/celengan/pengeluaran) atau `"Modal Awal"` (`Tipe = "Masuk"`, `Kategori = "Modal Awal"`), aman menulis nilai nominal statis ke `F` (karena per-row formula, bukan `ARRAYFORMULA`).
  - **Konvensi Pengeluaran dari PWA (`batch_upload_pengeluaran`, Dexie `version(7)` tabel `pengeluaranLogs`):**
    - **Kategori:** `Kulakan Telur`, `Plastik / Kemasan`, `Bensin / Transport`, `Parkir / Retribusi`, `Operasional Lain`, `Prive / Pribadi`, `Lainnya`.
    - **Kolom `E`:** wajib `"Keluar"` agar terhitung di `J5` (`Total Kas Keluar`).
    - **Tag Metode Bayar di Kolom `G` (`Keterangan`):** diawali `[Tunai]`, `[Transfer]`, atau `[QRIS]` untuk memisahkan kas laci tunai vs non-tunai (karena `J3` hanya menghitung kas masuk `Tunai`, sedangkan `J5` menjumlah seluruh baris `Keluar`).
    - **Prefix ID di Kolom `L` (`Client_TX_ID`):** `exp-<uuid>` (terpisah dari `:setor`, `:gaji`, `:celengan` milik `batch_upload_setoran`).
  - **Batas Baca `Utang` (`pwaSyncMaster_`):** Piutang Baru memindai `Utang!A3:H5000` (berhenti di baris kosong pertama kolom `C`).
- **Ringkasan Arus Kas (`I2:J7`):** Header `I2:J2`, nilai di `J3:J7` (`J3` Kas Masuk Jual & Pelunasan, `J4` Modal/Masuk Lainnya, `J5` Kas Keluar `E="Keluar"`, `J6 = J3 + J4 - J5` Saldo Kas Tunai, `J7` Cek Selisih vs `Input_Harian`).

### `Stok_Telur`
- **Log Stok (`A2:F` & `O2`):** Header `A2:F2` (`No.`, `Tanggal`, `Nama Barang`, `Jumlah/Qty (Butir)`, `Status`, `Keterangan`) + `O2` (`Client_Stock_ID`). `A3`: `=IF(C3="","",ROW()-2)`.
- **Ringkasan Stok (`H2:M7`):** Header `H2:M2`, 5 SKU Telur di `H3:M7` (`Masuk`, `Keluar Non-Jual`, `Terjual Kasir` via `SUMIFS(Input_Harian!$E$3:$E, Input_Harian!$D$3:$D, H3)`, `Sisa = I3 - J3 - K3`, `Sisa Fisik` dalam Rak + Butir).

### `Stok_Tahu`
- **Log Stok (`A2:F` & `O2`):** Header `A2:F2` (`No.`, `Tanggal`, `Nama Barang`, `Jumlah/Qty (Bungkus)`, `Status`, `Keterangan`) + `O2` (`Client_Stock_ID`). `A3`: `=IF(B3="","",ROW()-2)`.
- **Ringkasan Stok (`H2:L6`):** Header `H2:L2` (`Nama Barang`, `Masuk (Bks)`, `Keluar Non-Jual`, `Terjual Kasir`, `Sisa Stock (Bks)`).

### `Setoran_Tahu` *(Otomatis Dibuat oleh Sync Setoran)*
- **Log Harian (`A2:M`):** `No.`, `Tanggal`, `Penggoreng`, `Tahu Dibawa (Bks)`, `Tahu Pulang (Bks)`, `Terjual Fisik (Bks)`, `Terjual Kasir (Bks)`, `Modal Kotor (Rp)`, `Gaji Antar (Rp)`, `Celengan (Rp)`, `Total Setor Bersih (Rp)`, `Keterangan`, `Client_Setor_ID` (pola **1 tanggal + 1 penggoreng = 1 setoran aktif** / upsert).
- **Ringkasan (`O2:P7`):** `Total Setor Bersih` (`=SUM(K3:K)`), `Total Celengan Penggoreng` (`=SUM(J3:J)`), `Celengan Anny` (`=SUMIFS(J3:J, C3:C, "Anny")`), `Celengan Ika` (`=SUMIFS(J3:J, C3:C, "Ika")`), `Total Gaji Antar` (`=SUM(I3:I)`).
