/**
 * ============================================================================
 * ADD-ON SINKRONISASI KASIR PWA ("TOKO PAK ADAM")
 * ============================================================================
 * File ini TIDAK menimpa atau menghapus fungsi lama:
 *   - onOpen(), kunciRekapSemua(), formatRupiah_()
 *   - Bot Telegram @MaadaBot (botHandleUtang_, botHandleBonus_, dll.)
 *
 * CARA MENGGABUNGKAN DENGAN SCRIPT LAMA (app-script-code.txt):
 * 1. Buka Google Sheets "TOKO PAK ADAM" -> Extensions -> Apps Script.
 * 2. Pada file script lama Anda, UBAH nama fungsi:
 *      function doPost(e) {
 *    menjadi:
 *      function handleTelegramWebhook_(e) {
 *    (Jangan ubah isi di dalamnya agar Bot Telegram tetap berjalan normal!)
 * 3. Buat file baru di Apps Script (klik tanda + -> Script, beri nama "SyncPWA")
 *    lalu paste SELURUH isi file sync_addon.gs ini.
 * 4. (Sangat Disarankan) Buka Project Settings -> Script Properties, tambahkan:
 *      Property: PWA_SYNC_KEY
 *      Value   : PIN/Secret pilihan Anda (mis. adam2026rahasiaku)
 *    Lalu masukkan key yang sama di menu Pengaturan aplikasi Kasir PWA.
 * 5. Klik Deploy -> Manage deployments -> Edit (ikon pensil) ->
 *    Version: "New version" -> Execute as: "Me" -> Who has access: "Anyone" -> Deploy.
 *    (Jika belum pernah deploy Web App, klik Deploy -> New deployment -> Web app).
 * 6. Salin Web App URL (/exec) ke menu Pengaturan di aplikasi Kasir PWA.
 *    Catatan: Jika URL Web App berubah, jalankan ulang fungsi setWebhook() sekali
 *    dari editor Apps Script agar webhook Telegram tetap mengarah ke URL aktif.
 * ============================================================================
 */

const PWA_CONFIG = {
  SOURCE_ID: "toko_pak_adam_pwa",
  SHEET_ID: "1OQGwfjLFK-gfoCTGci4dCaS-XudaunNR04judFtFjNE",
  INPUT_SHEET: "Input_Harian",
  REF_SHEET: "Referensi_Harga",
  LOYAL_SHEET: "Monitoring_Loyalitas",
  UTANG_SHEET: "Utang",
  START_ROW: 3,
  LOCK_TIMEOUT_MS: 15000
};

/**
 * Router utama doPost(e) yang melayani Telegram Webhook (@MaadaBot)
 * DAN aplikasi Kasir PWA (Toko Pak Adam).
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return pwaJsonResponse_({ ok: false, error: "Payload kosong." });
    }

    const payload = JSON.parse(e.postData.contents);

    // 1. Jika berasal dari Telegram Bot (@MaadaBot), teruskan ke handler lama
    if (
      payload.message ||
      payload.edited_message ||
      payload.callback_query ||
      payload.update_id !== undefined
    ) {
      if (typeof handleTelegramWebhook_ === "function") {
        return handleTelegramWebhook_(e);
      }
      return pwaJsonResponse_({
        ok: false,
        error: "Handler Telegram (handleTelegramWebhook_) belum digabungkan."
      });
    }

    // 2. Jika berasal dari Kasir Toko Pak Adam PWA
    if (payload.source === PWA_CONFIG.SOURCE_ID) {
      return pwaHandleRequest_(payload);
    }

    return pwaJsonResponse_({
      ok: false,
      error: "Sumber request tidak dikenali."
    });
  } catch (err) {
    return pwaJsonResponse_({
      ok: false,
      error: "Error server: " + err.message
    });
  }
}

/**
 * Handler opsional GET untuk cek cepat di browser bahwa Web App aktif.
 */
function doGet() {
  return pwaJsonResponse_({
    ok: true,
    service: "Toko Pak Adam Sync & Bot Endpoint",
    time: new Date().toISOString()
  });
}

function pwaHandleRequest_(payload) {
  // Validasi Sync Secret Key jika diset di Script Properties
  const expectedKey = String(
    PropertiesService.getScriptProperties().getProperty("PWA_SYNC_KEY") || ""
  ).trim();

  if (expectedKey !== "") {
    const providedKey = String(payload.syncKey || "").trim();
    if (providedKey !== expectedKey) {
      return pwaJsonResponse_({
        ok: false,
        error: "Sync Secret Key salah atau belum diisi."
      });
    }
  }

  const ss = SpreadsheetApp.openById(PWA_CONFIG.SHEET_ID);
  const action = String(payload.action || "").trim();

  if (action === "ping") {
    return pwaJsonResponse_({
      ok: true,
      spreadsheetName: ss.getName(),
      serverTime: new Date().toISOString()
    });
  }

  if (action === "sync_master") {
    return pwaJsonResponse_(pwaSyncMaster_(ss));
  }

  if (action === "batch_upload") {
    return pwaJsonResponse_(pwaBatchUpload_(ss, payload.transactions));
  }

  return pwaJsonResponse_({
    ok: false,
    error: "Action tidak dikenal: " + action
  });
}

/**
 * Tarik data master terbaru dari Google Sheets:
 * - Referensi_Harga!B3:F11
 * - Monitoring_Loyalitas!B3:B (Nama Resmi)
 * - Monitoring_Loyalitas!S3:U (Kamus Alias)
 * - Utang (Piutang Baru A3:H & Utang Lama 2023-2025 J8:P / J9:P)
 */
function pwaSyncMaster_(ss) {
  const tz = ss.getSpreadsheetTimeZone();

  // 1. Produk dari Referensi_Harga!B3:F11
  const products = [];
  const shRef = ss.getSheetByName(PWA_CONFIG.REF_SHEET);
  if (shRef) {
    const refRows = shRef.getRange("B3:F11").getValues();
    for (let i = 0; i < refRows.length; i++) {
      const name = String(refRows[i][0] || "").trim();
      if (!name) continue;
      const isTahu = name.toLowerCase().indexOf("tahu") !== -1;
      products.push({
        name: name,
        jualRakBks: Number(refRows[i][1]) || 0,
        jualButir: Number(refRows[i][2]) || 0,
        modalRakBks: Number(refRows[i][3]) || 0,
        modalButir: Number(refRows[i][4]) || 0,
        jenis: isTahu ? "Tahu" : "Telur"
      });
    }
  }

  // 2. Pelanggan Resmi & Kamus Alias dari Monitoring_Loyalitas
  const customers = [];
  const customerSeen = {};
  const aliases = [];
  const shLoyal = ss.getSheetByName(PWA_CONFIG.LOYAL_SHEET);

  if (shLoyal) {
    const lastRow = shLoyal.getLastRow();
    if (lastRow >= 3) {
      const colB = shLoyal.getRange(3, 2, lastRow - 2, 1).getValues();
      for (let i = 0; i < colB.length; i++) {
        const nama = String(colB[i][0] || "").trim();
        if (nama !== "" && !customerSeen[nama.toLowerCase()]) {
          customerSeen[nama.toLowerCase()] = true;
          customers.push(nama);
        }
      }

      const aliasRows = shLoyal.getRange(3, 19, lastRow - 2, 3).getValues();
      for (let i = 0; i < aliasRows.length; i++) {
        const lama = String(aliasRows[i][0] || "").trim();
        const resmi = String(aliasRows[i][1] || "").trim();
        const catatan = String(aliasRows[i][2] || "").trim();
        if (lama !== "" && resmi !== "") {
          aliases.push({ lama: lama, resmi: resmi, catatan: catatan });
        }
      }
    }
  }

  // 3. Utang belum lunas (sisa > 0): Piutang Baru (A3:H) & Utang Lama (J8:P / J9:P)
  const debts = [];
  const shUtang = ss.getSheetByName(PWA_CONFIG.UTANG_SHEET);
  if (shUtang) {
    const data = shUtang.getDataRange().getValues();

    // Piutang Baru: Kolom A-H mulai baris 3 (index 2)
    for (let i = 2; i < data.length; i++) {
      const nama = String(data[i][2] || "").trim();
      const sisa = Number(data[i][6]) || 0;
      if (nama !== "" && sisa > 0) {
        debts.push({
          jenis: "Piutang Baru",
          tanggal: pwaFormatDate_(data[i][1], tz),
          nama: nama,
          barang: String(data[i][3] || "-").trim(),
          kredit: Number(data[i][4]) || 0,
          debit: Number(data[i][5]) || 0,
          sisa: sisa,
          status: String(data[i][7] || "").trim()
        });
      }
    }

    // Utang Lama 2023-2025: Kolom J-P mulai baris 8/9 (index 7+)
    // Pengecekan sisa > 0 otomatis melewati baris header (jika baris 8 header) maupun baris kosong.
    for (let i = 7; i < data.length; i++) {
      const nama = String(data[i][10] || "").trim();
      const sisa = Number(data[i][14]) || 0;
      if (nama !== "" && sisa > 0) {
        debts.push({
          jenis: "Utang Lama",
          tanggal: pwaFormatDate_(data[i][9], tz),
          nama: nama,
          barang: String(data[i][11] || "Sisa utang").trim(),
          kredit: Number(data[i][12]) || 0,
          debit: Number(data[i][13]) || 0,
          sisa: sisa,
          status: String(data[i][15] || "").trim()
        });
      }
    }
  }

  return {
    ok: true,
    syncedAt: new Date().toISOString(),
    products: products,
    customers: customers,
    aliases: aliases,
    debts: debts
  };
}

/**
 * Tulis batch transaksi ke Input_Harian secara idempoten (anti-duplikat).
 * KRITIS:
 * - Pindai baris kosong dari kolom D (D3:D), DILARANG pakai getLastRow()/appendRow().
 * - Tulis HANYA kolom A:M dan kolom W (lewati N:V agar Rekap & Kamus Alias aman).
 * - Gunakan LockService + satu operasi batch setValues().
 */
function pwaBatchUpload_(ss, transactions) {
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return {
      ok: true,
      insertedIds: [],
      duplicateIds: [],
      skippedErrors: []
    };
  }

  const sheet = ss.getSheetByName(PWA_CONFIG.INPUT_SHEET);
  if (!sheet) {
    return {
      ok: false,
      error: 'Tab "' + PWA_CONFIG.INPUT_SHEET + '" tidak ditemukan.'
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const startRow = PWA_CONFIG.START_ROW;

    // Pastikan header W2 terisi
    const headerW2 = String(sheet.getRange("W2").getValue() || "").trim();
    if (headerW2 === "") {
      sheet.getRange("W2").setValue("Client_TX_ID");
    }

    // Pindai kolom D (D3:D) untuk menemukan baris data terakhir yang benar-benar terisi
    const sheetMaxRow = Math.max(sheet.getLastRow(), startRow);
    const colD = sheet.getRange(startRow, 4, sheetMaxRow - startRow + 1, 1).getValues();
    let lastFilledRow = startRow - 1;
    for (let i = 0; i < colD.length; i++) {
      if (String(colD[i][0] || "").trim() !== "") {
        lastFilledRow = startRow + i;
      }
    }

    // Baca seluruh client_tx_id yang sudah ada di W3:W
    const existingIds = {};
    const scanRows = Math.max(lastFilledRow - startRow + 1, sheetMaxRow - startRow + 1);
    if (scanRows > 0) {
      const colW = sheet.getRange(startRow, 23, scanRows, 1).getValues();
      for (let i = 0; i < colW.length; i++) {
        const existingId = String(colW[i][0] || "").trim();
        if (existingId !== "") {
          existingIds[existingId] = true;
        }
      }
    }

    const insertedIds = [];
    const duplicateIds = [];
    const skippedErrors = [];
    const rowsAM = [];
    const rowsW = [];

    let nextRow = lastFilledRow + 1;

    for (let i = 0; i < transactions.length; i++) {
      const tx = transactions[i] || {};
      const txId = String(tx.client_tx_id || "").trim();

      if (!txId) {
        skippedErrors.push({ index: i, reason: "client_tx_id kosong" });
        continue;
      }

      if (existingIds[txId]) {
        duplicateIds.push(txId);
        continue;
      }

      const category =
        String(tx.category || "").trim() === "Pelunasan Utang"
          ? "Pelunasan Utang"
          : "Penjualan";

      const txDateObj = pwaParseIsoDate_(tx.tx_date);
      const customerName = String(tx.customer_name || "-").trim() || "-";
      const paymentMethod = String(tx.payment_method || "Tunai").trim() || "Tunai";

      let itemName;
      let qty;
      let unit;
      let finalTotal;
      let paidAmount;
      let remainingDebt;
      let statusLabel;
      let netProfit;

      if (category === "Pelunasan Utang") {
        itemName = "Pelunasan Utang";
        qty = 0;
        unit = "-";
        finalTotal = 0;
        paidAmount = Math.max(0, Number(tx.paid_amount) || 0);
        remainingDebt = 0;
        statusLabel = "✅ Pelunasan";
        netProfit = 0;
      } else {
        itemName = String(tx.item_name || "").trim();
        if (!itemName) {
          skippedErrors.push({ client_tx_id: txId, reason: "item_name kosong" });
          continue;
        }
        qty = Math.max(0, Math.round(Number(tx.qty) || 0));
        unit = itemName.toLowerCase().indexOf("tahu") !== -1 ? "Bungkus" : "Butir";
        finalTotal = Math.max(0, Number(tx.final_total) || 0);
        paidAmount = Math.max(0, Number(tx.paid_amount) || 0);
        remainingDebt = Math.max(0, finalTotal - paidAmount);
        statusLabel = remainingDebt === 0 ? "✅ Lunas" : "⚠️ Belum Lunas";
        netProfit = Math.round((Number(tx.net_profit) || 0) * 100) / 100;
      }

      const rowNo = nextRow - 2;
      rowsAM.push([
        rowNo,          // A: No.
        txDateObj,      // B: Tanggal (objek Date dari tablet)
        customerName,   // C: Identitas Pelanggan
        itemName,       // D: Nama Barang
        qty,            // E: Jumlah/Qty (Butir/Bungkus/0)
        unit,           // F: Satuan (Butir/Bungkus/-)
        finalTotal,     // G: Harga Total (statis)
        paidAmount,     // H: Bayar
        remainingDebt,  // I: Sisa Utang
        paymentMethod,  // J: Metode Bayar
        statusLabel,    // K: Keterangan
        netProfit,      // L: Keuntungan Bersih (statis)
        category        // M: Kategori
      ]);
      rowsW.push([txId]); // W: Client_TX_ID

      existingIds[txId] = true;
      insertedIds.push(txId);
      nextRow++;
    }

    if (rowsAM.length > 0) {
      const writeStartRow = lastFilledRow + 1;
      sheet.getRange(writeStartRow, 1, rowsAM.length, 13).setValues(rowsAM);
      sheet.getRange(writeStartRow, 23, rowsW.length, 1).setValues(rowsW);
      SpreadsheetApp.flush();
    }

    return {
      ok: true,
      insertedIds: insertedIds,
      duplicateIds: duplicateIds,
      skippedErrors: skippedErrors
    };
  } finally {
    lock.releaseLock();
  }
}

function pwaParseIsoDate_(dateStr) {
  const s = String(dateStr || "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date();
}

function pwaFormatDate_(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, "dd/MM/yyyy");
  }
  return String(val || "-").trim();
}

function pwaJsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
