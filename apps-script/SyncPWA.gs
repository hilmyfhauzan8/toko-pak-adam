/**
 * ============================================================================
 * ADD-ON SINKRONISASI KASIR PWA ("TOKO PAK ADAM")
 * ============================================================================
 * File ini TIDAK menimpa atau menghapus fungsi lama:
 *   - onOpen(), kunciRekapSemua(), formatRupiah_()
 *   - Bot Telegram @MaadaBot (botHandleUtang_, botHandleBonus_, dll.)
 *
 * CARA MENGGABUNGKAN DENGAN SCRIPT UTAMA (apps-script/Code.gs):
 * 1. Buka Google Sheets "TOKO PAK ADAM" -> Extensions -> Apps Script.
 * 2. Pada file "Code.gs", paste isi terbaru dari apps-script/Code.gs
 *    (Bot Telegram @MaadaBot; input operasional 100% lewat PWA).
 * 3. Pada file "SyncPWA.gs" (atau tanda + -> Script -> beri nama "SyncPWA"),
 *    paste SELURUH isi file apps-script/SyncPWA.gs ini.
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
  STOK_TELUR_SHEET: "Stok_Telur",
  STOK_TAHU_SHEET: "Stok_Tahu",
  ARUS_KAS_SHEET: "Arus_Kas",
  SETORAN_TAHU_SHEET: "Setoran_Tahu",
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

  if (action === "batch_upload_stock") {
    return pwaJsonResponse_(pwaBatchUploadStock_(ss, payload.stockLogs));
  }

  if (action === "batch_upload_setoran") {
    return pwaJsonResponse_(pwaBatchUploadSetoran_(ss, payload.setoranLogs));
  }

  if (action === "batch_upload_pengeluaran") {
    return pwaJsonResponse_(pwaBatchUploadPengeluaran_(ss, payload.pengeluaranLogs));
  }

  if (action === "batch_upload_price_history") {
    return pwaJsonResponse_(pwaBatchUploadPriceHistory_(ss, payload.priceHistoryLogs));
  }

  if (action === "batch_upload_manual_debts") {
    return pwaJsonResponse_(pwaBatchUploadManualDebts_(ss, payload.manualDebts));
  }

  if (action === "update_price_entry") {
    return pwaJsonResponse_(pwaUpdatePriceEntry_(ss, payload.entry));
  }

  if (action === "inspect_sheet") {
    return pwaJsonResponse_(pwaInspectSheet_(ss, payload));
  }

  return pwaJsonResponse_({
    ok: false,
    error: "Action tidak dikenal: " + action
  });
}

/**
 * Inspeksi read-only struktur tab dan rentang kecil untuk scripts/cek-sheet.mjs.
 */
function pwaInspectSheet_(ss, payload) {
  const tabName = String(payload.tab || "").trim();
  if (!tabName) {
    const sheets = ss.getSheets();
    const tabs = sheets.map(function (sh) {
      return {
        name: sh.getName(),
        lastRow: sh.getLastRow(),
        lastCol: sh.getLastColumn(),
        maxRows: sh.getMaxRows(),
        maxCols: sh.getMaxColumns()
      };
    });
    return {
      ok: true,
      spreadsheetName: ss.getName(),
      tabs: tabs
    };
  }

  const sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    return {
      ok: false,
      error: 'Tab "' + tabName + '" tidak ditemukan.'
    };
  }

  const rangeA1 = String(payload.range || "A1:Z20").trim();
  const rng = sheet.getRange(rangeA1);
  const res = {
    ok: true,
    tab: tabName,
    range: rangeA1,
    displayValues: rng.getDisplayValues()
  };

  if (payload.includeFormulas) {
    res.formulas = rng.getFormulas();
  }
  return res;
}

/**
 * Tarik data master terbaru dari Google Sheets:
 * - Referensi_Harga!A3:K (Riwayat Modal per Tanggal; abaikan M1:R7)
 * - Monitoring_Loyalitas!B3:B (Nama Resmi) & A3:K, Top 30 THR M13:Q42, Kamus Alias S3:U
 * - Utang (Piutang Baru A3:H & Utang Lama 2023-2025 J9:P)
 */
function pwaSyncMaster_(ss) {
  const tz = ss.getSpreadsheetTimeZone();

  // 1. Riwayat Harga & Modal per Tanggal dari Referensi_Harga!A3:K (abaikan M1:R7)
  const shRef = ss.getSheetByName(PWA_CONFIG.REF_SHEET);
  const priceHistory = pwaReadPriceHistory_(shRef, tz);
  const products = pwaResolveProductsFromPriceHistory_(priceHistory);

  // 2. Pelanggan Resmi, Profil Loyalitas (A3:K), Top 30 THR (M13:Q42), & Kamus Alias (S3:U)
  const customers = [];
  const customerSeen = {};
  const customerProfiles = [];
  const topThr = [];
  const aliases = [];
  const shLoyal = ss.getSheetByName(PWA_CONFIG.LOYAL_SHEET);

  if (shLoyal) {
    const loyalLastRow = shLoyal.getLastRow();
    if (loyalLastRow >= 3) {
      // Tabel utama A3:K terurut dari QUERY di B3 sehingga data aktif rapat di atas; stop di baris kosong pertama kolom B
      const profScanRows = Math.min(loyalLastRow - 2, 1000);
      const profRows = shLoyal.getRange(3, 1, profScanRows, 11).getValues();
      for (let i = 0; i < profRows.length; i++) {
        const nama = String(profRows[i][1] || "").trim();
        if (nama === "") break;

        if (!customerSeen[nama.toLowerCase()]) {
          customerSeen[nama.toLowerCase()] = true;
          customers.push(nama);
        }

        customerProfiles.push({
          no: Number(profRows[i][0]) || i + 1,
          nama: nama,
          frekuensiHari: Number(profRows[i][2]) || 0,
          totalTelur: Number(profRows[i][3]) || 0,
          totalTahu: Number(profRows[i][4]) || 0,
          infoHakBonus: String(profRows[i][5] || "-").trim(),
          statusPemberianBonus: String(profRows[i][6] || "-").trim(),
          totalOmzet: Number(profRows[i][7]) || 0,
          kontribusiLaba: Number(profRows[i][8]) || 0,
          terakhirBelanja: pwaFormatIsoDate_(profRows[i][9], tz),
          statusLoyalitas: String(profRows[i][10] || "-").trim()
        });
      }

      // Top 30 Pelanggan (THR): Header di M12:Q12, data di M13:Q42, Total di M43:Q43
      const thrRows = shLoyal.getRange("M13:Q42").getValues();
      for (let i = 0; i < thrRows.length; i++) {
        const nama = String(thrRows[i][0] || "").trim();
        if (nama === "") break;
        topThr.push({
          rank: topThr.length + 1,
          nama: nama,
          omzet: Number(thrRows[i][1]) || 0,
          laba: Number(thrRows[i][2]) || 0,
          frekuensiHari: Number(thrRows[i][3]) || 0,
          statusLoyalitas: String(thrRows[i][4] || "-").trim()
        });
      }

      // Kamus Alias (S3:U); perbesar batas 500 jika daftar alias melebihi 500 baris
      const aliasScanRows = Math.min(loyalLastRow - 2, 500);
      const aliasRows = shLoyal.getRange(3, 19, aliasScanRows, 3).getValues();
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

  // 3. Utang belum lunas (sisa > 0): Piutang Baru (A3:H) & Utang Lama (J9:P)
  // Hindari getDataRange() karena lastRow Utang mencapai 25.000+ akibat ARRAYFORMULA.
  const debts = [];
  const shUtang = ss.getSheetByName(PWA_CONFIG.UTANG_SHEET);
  if (shUtang) {
    // Piutang Baru: pindai kolom C (padat dari baris 3 karena FILTER), lalu baca hanya baris aktifnya.
    // Aman menampung hingga 25.000 baris setahun penuh sambil menjaga payload & memori tetap ringan.
    const utangMaxRow = Math.min(Math.max(shUtang.getLastRow(), 3), 25000);
    const utangColC = shUtang.getRange(3, 3, utangMaxRow - 2, 1).getValues();
    let baruCount = 0;
    for (let i = 0; i < utangColC.length; i++) {
      if (String(utangColC[i][0] || "").trim() === "") break;
      baruCount++;
    }
    if (baruCount > 0) {
      const baruRows = shUtang.getRange(3, 1, baruCount, 8).getValues();
      for (let i = 0; i < baruRows.length; i++) {
        const nama = String(baruRows[i][2] || "").trim();
        if (nama === "") break;
        const sisa = Number(baruRows[i][6]) || 0;
        if (sisa > 0) {
          debts.push({
            jenis: "Piutang Baru",
            tanggal: pwaFormatDate_(baruRows[i][1], tz),
            nama: nama,
            barang: String(baruRows[i][3] || "-").trim(),
            kredit: Number(baruRows[i][4]) || 0,
            debit: Number(baruRows[i][5]) || 0,
            sisa: sisa,
            status: String(baruRows[i][7] || "").trim()
          });
        }
      }
    }

    // Utang Lama 2023-2025: Header di baris 8 (J8:P8), data dimulai baris 9 (J9:P500).
    // Perbesar batas J9:P500 jika catatan utang lama melebihi 500 baris.
    const lamaRows = shUtang.getRange("J9:P500").getValues();
    for (let i = 0; i < lamaRows.length; i++) {
      const nama = String(lamaRows[i][1] || "").trim();
      if (nama === "") break;
      const sisa = Number(lamaRows[i][5]) || 0;
      if (sisa > 0) {
        debts.push({
          jenis: "Utang Lama",
          tanggal: pwaFormatDate_(lamaRows[i][0], tz),
          nama: nama,
          barang: String(lamaRows[i][2] || "Sisa utang").trim(),
          kredit: Number(lamaRows[i][3]) || 0,
          debit: Number(lamaRows[i][4]) || 0,
          sisa: sisa,
          status: String(lamaRows[i][6] || "").trim()
        });
      }
    }
  }

  // 4. Ringkasan & Log Terbaru Stok_Telur (H3:M7 & B3:F) + Stok_Tahu (H3:L6 & B3:F)
  const stocks = [];
  const stockLogs = [];

  const shTelur = ss.getSheetByName(PWA_CONFIG.STOK_TELUR_SHEET);
  if (shTelur) {
    const sumTelur = shTelur.getRange("H3:M7").getValues();
    for (let i = 0; i < sumTelur.length; i++) {
      const sName = String(sumTelur[i][0] || "").trim();
      if (!sName) continue;
      const masuk = Number(sumTelur[i][1]) || 0;
      const keluarNonJual = Number(sumTelur[i][2]) || 0;
      const terjualKasir = Number(sumTelur[i][3]) || 0;
      stocks.push({
        name: sName,
        jenis: "Telur",
        unit: "Butir",
        masuk: masuk,
        keluarNonJual: keluarNonJual,
        terjualKasir: terjualKasir,
        sisa: masuk - keluarNonJual - terjualKasir,
        order: i + 1
      });
    }
    pwaCollectRecentStockLogs_(shTelur, "Telur", "Butir", tz, stockLogs);
  }

  const shTahu = ss.getSheetByName(PWA_CONFIG.STOK_TAHU_SHEET);
  if (shTahu) {
    const sumTahu = shTahu.getRange("H3:L5").getValues();
    for (let i = 0; i < sumTahu.length; i++) {
      const sName = String(sumTahu[i][0] || "").trim();
      if (!sName) continue;
      const masuk = Number(sumTahu[i][1]) || 0;
      const keluarNonJual = Number(sumTahu[i][2]) || 0;
      const terjualKasir = Number(sumTahu[i][3]) || 0;
      stocks.push({
        name: sName,
        jenis: "Tahu",
        unit: "Bungkus",
        masuk: masuk,
        keluarNonJual: keluarNonJual,
        terjualKasir: terjualKasir,
        sisa: masuk - keluarNonJual - terjualKasir,
        order: 10 + i + 1
      });
    }
    pwaCollectRecentStockLogs_(shTahu, "Tahu", "Bungkus", tz, stockLogs);
  }

  stockLogs.sort(function (a, b) {
    return String(b.stock_date || "").localeCompare(String(a.stock_date || ""));
  });

  // 5. Riwayat Setoran Tahu (baca tail 250 baris aktif terakhir agar tetap cepat meski data ribuan baris)
  const setoranLogs = [];
  const shSetor = ss.getSheetByName(PWA_CONFIG.SETORAN_TAHU_SHEET);
  if (shSetor) {
    const setorMaxRow = Math.max(shSetor.getLastRow(), 3);
    const setorColBC = shSetor.getRange(3, 2, setorMaxRow - 2, 2).getValues();
    let setorLastRow = 2;
    for (let i = 0; i < setorColBC.length; i++) {
      if (
        String(setorColBC[i][0] || "").trim() !== "" ||
        String(setorColBC[i][1] || "").trim() !== ""
      ) {
        setorLastRow = 3 + i;
      }
    }
    if (setorLastRow >= 3) {
      const setorTailStart = Math.max(3, setorLastRow - 249);
      const setorTailLen = setorLastRow - setorTailStart + 1;
      const sRows = shSetor.getRange(setorTailStart, 2, setorTailLen, 12).getValues();
      for (let i = sRows.length - 1; i >= 0; i--) {
        const dtStr = pwaFormatIsoDate_(sRows[i][0], tz);
        if (!dtStr) continue;
        const supName = String(sRows[i][1] || "Anny").trim() || "Anny";
        setoranLogs.push({
          client_setor_id: String(sRows[i][11] || "").trim() || ("sheet-setor-r" + (setorTailStart + i)),
          setor_date: dtStr,
          supplier_name: supName,
          tahu_dibawa: Number(sRows[i][2]) || 0,
          tahu_pulang: Number(sRows[i][3]) || 0,
          tahu_terjual: Number(sRows[i][4]) || 0,
          kasir_terjual: Number(sRows[i][5]) || 0,
          modal_kotor: Number(sRows[i][6]) || 0,
          gaji_antar: Number(sRows[i][7]) || 0,
          celengan: Number(sRows[i][8]) || 0,
          total_setor: Number(sRows[i][9]) || 0,
          note: String(sRows[i][10] || "").trim()
        });
      }
    }
  }
  setoranLogs.sort(function (a, b) {
    return String(b.setor_date || "").localeCompare(String(a.setor_date || ""));
  });

  // 6. Riwayat Pengeluaran terbaru dari Arus_Kas (baca tail 300 baris aktif terakhir dari bawah data nyata)
  const pengeluaranLogs = [];
  const shKasSync = ss.getSheetByName(PWA_CONFIG.ARUS_KAS_SHEET);
  if (shKasSync) {
    const kasMaxRow = Math.max(shKasSync.getLastRow(), 3);
    // Pindai kolom B:E (abaikan rumus A & F) untuk menemukan baris data nyata terbawah
    const kasColBE = shKasSync.getRange(3, 2, kasMaxRow - 2, 4).getValues();
    let kasRealLastRow = 2;
    for (let i = 0; i < kasColBE.length; i++) {
      if (
        String(kasColBE[i][0] || "").trim() !== "" ||
        String(kasColBE[i][1] || "").trim() !== "" ||
        String(kasColBE[i][2] || "").trim() !== "" ||
        String(kasColBE[i][3] || "").trim() !== ""
      ) {
        kasRealLastRow = 3 + i;
      }
    }
    if (kasRealLastRow >= 3) {
      const kasTailStart = Math.max(3, kasRealLastRow - 299);
      const kasTailLen = kasRealLastRow - kasTailStart + 1;
      const kBG = shKasSync.getRange(kasTailStart, 2, kasTailLen, 6).getValues();
      const kL = shKasSync.getRange(kasTailStart, 12, kasTailLen, 1).getValues();
      for (let i = kBG.length - 1; i >= 0; i--) {
        const tipe = String(kBG[i][3] || "").trim();
        if (tipe !== "Keluar") continue;
        const kid = String(kL[i][0] || "").trim();
        // Lewati baris otomatis setoran (:setor, :gaji, :celengan)
        if (
          kid.indexOf(":setor") !== -1 ||
          kid.indexOf(":gaji") !== -1 ||
          kid.indexOf(":celengan") !== -1 ||
          kid.indexOf("-setor") !== -1 ||
          kid.indexOf("-gaji") !== -1 ||
          kid.indexOf("-celengan") !== -1
        ) {
          continue;
        }
        const dtStr = pwaFormatIsoDate_(kBG[i][0], tz);
        const nominal = Number(kBG[i][4]) || 0;
        if (!dtStr || nominal <= 0) continue;
        const ket = String(kBG[i][5] || "").trim();
        let method = "Tunai";
        if (ket.indexOf("[Transfer]") === 0) method = "Transfer";
        else if (ket.indexOf("[QRIS]") === 0) method = "QRIS";
        const cleanNote = ket.replace(/^\[(Tunai|Transfer|QRIS)\]\s*/i, "");
        pengeluaranLogs.push({
          client_tx_id: kid || ("sheet-exp-r" + (kasTailStart + i)),
          expense_date: dtStr,
          category: String(kBG[i][1] || "Operasional Lain").trim(),
          item: String(kBG[i][2] || "-").trim(),
          tipe: "Keluar",
          amount: Math.round(nominal),
          payment_method: method,
          note: cleanNote,
          keterangan_sheet: ket
        });
      }
    }
  }
  pengeluaranLogs.sort(function (a, b) {
    return String(b.expense_date || "").localeCompare(String(a.expense_date || ""));
  });

  // 7. Rekap Keuntungan Harian dari Input_Harian!B3:M
  const dailyProfits = pwaReadDailyProfits_(
    ss.getSheetByName(PWA_CONFIG.INPUT_SHEET),
    tz
  );

  return {
    ok: true,
    syncedAt: new Date().toISOString(),
    products: products,
    priceHistory: priceHistory,
    customers: customers,
    customerProfiles: customerProfiles,
    topThr: topThr,
    aliases: aliases,
    debts: debts,
    stocks: stocks,
    stockLogs: stockLogs.slice(0, 120),
    setoranLogs: setoranLogs.slice(0, 120),
    pengeluaranLogs: pengeluaranLogs.slice(0, 120),
    dailyProfits: dailyProfits
  };
}

function pwaReadDailyProfits_(shInput, tz) {
  if (!shInput) return [];
  const startRow = PWA_CONFIG.START_ROW;
  const maxRow = Math.max(shInput.getLastRow(), startRow);
  const scanLen = maxRow - startRow + 1;
  if (scanLen <= 0) return [];

  const rows = shInput.getRange(startRow, 2, scanLen, 12).getValues();
  const byDate = {};

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const cat = String(r[11] || "").trim();
    if (cat !== "Penjualan") continue;
    const dateIso = pwaFormatIsoDate_(r[0], tz);
    if (!dateIso) continue;
    const itemName = String(r[2] || "").trim();
    if (!itemName) continue;

    if (!byDate[dateIso]) {
      byDate[dateIso] = {
        date: dateIso,
        omzet: 0,
        labaTelur: 0,
        labaTahu: 0,
        labaTotal: 0,
        telurButir: 0,
        tahuBks: 0,
        txCount: 0
      };
    }

    const d = byDate[dateIso];
    const qty = Number(r[3]) || 0;
    const omzet = Number(r[5]) || 0;
    const laba = Number(r[10]) || 0;
    const low = itemName.toLowerCase();

    d.omzet += omzet;
    d.labaTotal += laba;
    d.txCount += 1;
    if (low.indexOf("telur") !== -1) {
      d.labaTelur += laba;
      d.telurButir += qty;
    } else if (low.indexOf("tahu") !== -1) {
      d.labaTahu += laba;
      d.tahuBks += qty;
    }
  }

  return Object.keys(byDate)
    .sort()
    .map(function (k) {
      const d = byDate[k];
      d.omzet = Math.round(d.omzet);
      d.labaTelur = Math.round(d.labaTelur * 100) / 100;
      d.labaTahu = Math.round(d.labaTahu * 100) / 100;
      d.labaTotal = Math.round(d.labaTotal * 100) / 100;
      return d;
    });
}

/**
 * Baca tabel utama Referensi_Harga!A3:K (abaikan M1:R7 Tabel_Ringkasan_Modal_Telur).
 * Urutan baris boleh acak/backfill; hasil diurutkan kronologis berdasarkan Tanggal Berlaku.
 */
function pwaReadPriceHistory_(shRef, tz) {
  if (!shRef) return [];
  const maxRow = Math.max(shRef.getLastRow(), PWA_CONFIG.START_ROW);
  const scanLen = maxRow - PWA_CONFIG.START_ROW + 1;
  if (scanLen <= 0) return [];

  const rows = shRef.getRange(PWA_CONFIG.START_ROW, 1, scanLen, 11).getValues();
  const list = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const dateIso = pwaFormatIsoDate_(r[1], tz);
    const sku = String(r[2] || "").trim();
    if (!dateIso && !sku) continue;
    if (!sku) continue;

    const isTahu = sku.toLowerCase().indexOf("tahu") !== -1;
    // Item Tahu memakai harga tetap langsung di aplikasi PWA, tidak ditarik dari Referensi_Harga
    if (isTahu) continue;
    const satuan = String(r[3] || "").trim() || "Rak";
    const jualRakBks = Math.round(Number(r[4]) || 0);
    const modalRakBks = Math.round(Number(r[6]) || 0);
    let jualButir = Math.round(Number(r[5]) || 0);
    if (jualButir === 0 && jualRakBks > 0) {
      jualButir = Math.ceil((jualRakBks / 30) / 100) * 100;
    }
    let modalButir = Number(r[7]) || 0;
    if (modalButir === 0 && modalRakBks > 0) {
      modalButir = Math.round((modalRakBks / 30) * 100) / 100;
    }

    list.push({
      rowNumber: PWA_CONFIG.START_ROW + i,
      no: Number(r[0]) || list.length + 1,
      tanggalBerlaku: dateIso || "2026-12-20",
      sku: sku,
      satuan: satuan,
      jualRakBks: jualRakBks,
      jualButir: jualButir,
      modalRakBks: modalRakBks,
      modalButir: modalButir,
      qtyRak: Number(r[8]) || 0,
      nota: String(r[9] || "").trim(),
      keterangan: String(r[10] || "").trim()
    });
  }

  list.sort(function (a, b) {
    if (a.tanggalBerlaku !== b.tanggalBerlaku) {
      return a.tanggalBerlaku < b.tanggalBerlaku ? -1 : 1;
    }
    return a.rowNumber - b.rowNumber;
  });

  return list;
}

/**
 * Ambil snapshot 9 SKU terbaru (compatibility field `products`):
 * - 5 SKU Telur dari riwayat Referensi_Harga!A3:K (Weighted Average bila >1 nota pada tanggal terbaru)
 * - 4 SKU Tahu selalu memakai harga tetap (K/B/KO modal 9k jual 10k; G modal 0 jual 10k)
 */
function pwaResolveProductsFromPriceHistory_(priceHistory) {
  const telurOrder = [
    "Telur (SK)",
    "Telur (K)",
    "Telur (S)",
    "Telur (B)",
    "Telur (P)"
  ];
  const fixedTahu = [
    { name: "Tahu (K)", jualRakBks: 10000, jualButir: 0, modalRakBks: 9000, modalButir: 0, jenis: "Tahu" },
    { name: "Tahu (B)", jualRakBks: 10000, jualButir: 0, modalRakBks: 9000, modalButir: 0, jenis: "Tahu" },
    { name: "Tahu (KO)", jualRakBks: 10000, jualButir: 0, modalRakBks: 9000, modalButir: 0, jenis: "Tahu" },
    { name: "Tahu (G)", jualRakBks: 10000, jualButir: 0, modalRakBks: 0, modalButir: 0, jenis: "Tahu" }
  ];

  const bySku = {};
  for (let i = 0; i < (priceHistory || []).length; i++) {
    const h = priceHistory[i];
    if (!h || !h.sku) continue;
    if (String(h.sku).toLowerCase().indexOf("tahu") !== -1) continue;
    if (!bySku[h.sku]) bySku[h.sku] = [];
    bySku[h.sku].push(h);
  }

  const products = [];
  for (let i = 0; i < telurOrder.length; i++) {
    const sku = telurOrder[i];
    const entries = bySku[sku];
    if (!entries || entries.length === 0) continue;

    let maxDate = entries[0].tanggalBerlaku;
    for (let j = 1; j < entries.length; j++) {
      if (entries[j].tanggalBerlaku > maxDate) {
        maxDate = entries[j].tanggalBerlaku;
      }
    }
    const latestGroup = [];
    for (let j = 0; j < entries.length; j++) {
      if (entries[j].tanggalBerlaku === maxDate) {
        latestGroup.push(entries[j]);
      }
    }

    const lastEntry = latestGroup[latestGroup.length - 1];
    let totalQty = 0;
    let totalWeightedModal = 0;
    for (let j = 0; j < latestGroup.length; j++) {
      const q = Number(latestGroup[j].qtyRak) || 0;
      if (q > 0) {
        totalQty += q;
        totalWeightedModal += q * (Number(latestGroup[j].modalRakBks) || 0);
      }
    }
    const modalRakBks =
      totalQty > 0
        ? Math.round(totalWeightedModal / totalQty)
        : Math.round(Number(lastEntry.modalRakBks) || 0);
    const modalButir = Math.round((modalRakBks / 30) * 100) / 100;

    products.push({
      name: sku,
      jualRakBks: Math.round(Number(lastEntry.jualRakBks) || 0),
      jualButir: Math.round(Number(lastEntry.jualButir) || 0),
      modalRakBks: modalRakBks,
      modalButir: modalButir,
      jenis: "Telur"
    });
  }

  for (let i = 0; i < fixedTahu.length; i++) {
    products.push(fixedTahu[i]);
  }
  return products;
}

/**
 * Tulis riwayat modal baru ke baris kosong berikutnya di Referensi_Harga!A:K (abaikan M:R).
 * Menulis rumus jual otomatis Telur (=G+5000 / =G+9000 & =ROUNDUP(E/30,-2)) kecuali bila ada override manual.
 */
function pwaBatchUploadPriceHistory_(ss, priceHistoryLogs) {
  if (!Array.isArray(priceHistoryLogs) || priceHistoryLogs.length === 0) {
    return {
      ok: true,
      insertedIds: [],
      duplicateIds: [],
      skippedErrors: []
    };
  }

  const shRef = ss.getSheetByName(PWA_CONFIG.REF_SHEET);
  if (!shRef) {
    return {
      ok: false,
      error: 'Tab "' + PWA_CONFIG.REF_SHEET + '" tidak ditemukan.'
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const tz = ss.getSpreadsheetTimeZone();
    const startRow = PWA_CONFIG.START_ROW;
    const sheetMaxRow = Math.max(shRef.getLastRow(), startRow);
    const scanLen = sheetMaxRow - startRow + 1;
    const existingRows = shRef.getRange(startRow, 1, scanLen, 11).getValues();

    let lastFilledRow = startRow - 1;
    let maxNo = 0;
    const existingCompositeKeys = {};

    for (let i = 0; i < existingRows.length; i++) {
      const r = existingRows[i];
      const dateIso = pwaFormatIsoDate_(r[1], tz);
      const sku = String(r[2] || "").trim();
      const hasData = dateIso !== "" || sku !== "";
      if (hasData) {
        lastFilledRow = startRow + i;
      }
      const rowNo = Number(r[0]) || 0;
      if (rowNo > maxNo) {
        maxNo = rowNo;
      }
      if (dateIso !== "" && sku !== "") {
        const keyModal = Math.round(Number(r[6]) || 0);
        const keyQty = Math.round((Number(r[8]) || 0) * 100) / 100;
        const keyNota = String(r[9] || "").trim().toLowerCase();
        existingCompositeKeys[
          dateIso + "|" + sku.toLowerCase() + "|" + keyModal + "|" + keyQty + "|" + keyNota
        ] = true;
      }
    }

    const insertedIds = [];
    const duplicateIds = [];
    const skippedErrors = [];
    const rowsAK = [];

    for (let k = 0; k < priceHistoryLogs.length; k++) {
      const item = priceHistoryLogs[k] || {};
      const id = String(item.client_price_id || "").trim();
      const sku = String(item.sku || "").trim();
      const dateIso = String(item.tanggalBerlaku || "").trim();
      const modalRak = Math.round(Number(item.modalRakBks) || 0);
      const qtyRak = Math.max(0, Math.round((Number(item.qtyRak) || 0) * 100) / 100);
      const nota = String(item.nota || "").trim();

      if (!id) {
        skippedErrors.push({ index: k, reason: "client_price_id kosong" });
        continue;
      }
      if (!sku || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || modalRak < 0) {
        skippedErrors.push({ client_price_id: id, reason: "sku, tanggalBerlaku, atau modal tidak valid" });
        continue;
      }

      if (sku.toLowerCase().indexOf("tahu") !== -1) {
        skippedErrors.push({ client_price_id: id, reason: "Item Tahu memakai harga tetap di aplikasi, tidak masuk Referensi_Harga" });
        continue;
      }

      const compKey =
        dateIso + "|" + sku.toLowerCase() + "|" + modalRak + "|" + qtyRak + "|" + nota.toLowerCase();
      if (existingCompositeKeys[compKey]) {
        duplicateIds.push(id);
        continue;
      }

      const rowNum = lastFilledRow + 1 + rowsAK.length;
      maxNo++;
      const satuan = String(item.satuan || "").trim() || "Rak";
      const overrideJual = Math.round(Number(item.overrideJualRak) || 0);

      let colEValue = Math.round(Number(item.jualRakBks) || 0);
      if (overrideJual > 0) {
        colEValue = overrideJual;
      } else if (sku === "Telur (SK)") {
        colEValue = "=IF(G" + rowNum + "<=32000,39000,G" + rowNum + "+8000)";
      } else if (sku === "Telur (B)") {
        colEValue = "=G" + rowNum + "+9000";
      } else if (sku === "Telur (K)" || sku === "Telur (S)") {
        colEValue = "=G" + rowNum + "+5000";
      }

      const colFValue = "=ROUNDUP(E" + rowNum + "/30,-2)";
      const colHValue = "=IFERROR(ROUND(G" + rowNum + "/30,2),0)";

      rowsAK.push([
        maxNo,
        pwaParseIsoDate_(dateIso),
        sku,
        satuan,
        colEValue,
        colFValue,
        modalRak,
        colHValue,
        qtyRak,
        nota,
        String(item.keterangan || "").trim()
      ]);

      existingCompositeKeys[compKey] = true;
      insertedIds.push(id);
    }

    if (rowsAK.length > 0) {
      const writeStartRow = lastFilledRow + 1;
      const rngAll = shRef.getRange(writeStartRow, 1, rowsAK.length, 11);
      rngAll.setValues(rowsAK);
      const rngDates = shRef.getRange(writeStartRow, 2, rowsAK.length, 1);
      if (typeof rngDates.setNumberFormat === "function") {
        rngDates.setNumberFormat("yyyy-mm-dd");
      }
      const rngMoney = shRef.getRange(writeStartRow, 5, rowsAK.length, 4);
      if (typeof rngMoney.setNumberFormat === "function") {
        rngMoney.setNumberFormat("#,##0");
      }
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

/**
 * Edit langsung harga jual & modal 1 baris Telur di Referensi_Harga!A3:K dari tab Harga PWA.
 * Menimpa nilai rumus per baris dengan angka statis aman (tidak ada ARRAYFORMULA di kolom E:H).
 */
function pwaUpdatePriceEntry_(ss, entry) {
  if (!entry || typeof entry !== "object") {
    return { ok: false, error: "Data edit harga kosong." };
  }

  const sku = String(entry.sku || "").trim();
  const dateIso = String(entry.tanggalBerlaku || "").trim();
  const modalRak = Math.round(Number(entry.modalRakBks) || 0);
  const jualRak = Math.round(Number(entry.jualRakBks) || 0);
  const jualButir =
    Math.round(Number(entry.jualButir) || 0) ||
    Math.ceil(jualRak / 30 / 100) * 100;
  const modalButir = Math.round((modalRak / 30) * 100) / 100;
  const nota = String(entry.nota || "").trim();
  const qtyRak = Math.max(0, Math.round((Number(entry.qtyRak) || 0) * 100) / 100);
  const keterangan = String(entry.keterangan || "").trim();
  const reqRowNum = Math.round(Number(entry.rowNumber) || 0);

  if (!sku || sku.toLowerCase().indexOf("tahu") !== -1) {
    return { ok: false, error: "Hanya harga SKU Telur yang dapat diedit di Referensi_Harga." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return { ok: false, error: "Format tanggal nota harus YYYY-MM-DD." };
  }
  if (jualRak <= 0 || modalRak < 0) {
    return { ok: false, error: "Harga jual harus > 0 dan modal tidak boleh negatif." };
  }

  const shRef = ss.getSheetByName(PWA_CONFIG.REF_SHEET);
  if (!shRef) {
    return { ok: false, error: 'Tab "' + PWA_CONFIG.REF_SHEET + '" tidak ditemukan.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const tz = ss.getSpreadsheetTimeZone();
    const startRow = PWA_CONFIG.START_ROW;
    const sheetMaxRow = Math.max(shRef.getLastRow(), startRow);
    const scanLen = sheetMaxRow - startRow + 1;
    const existingRows = shRef.getRange(startRow, 1, scanLen, 11).getValues();

    let lastFilledRow = startRow - 1;
    let maxNo = 0;
    let targetRow = 0;
    let fallbackDateSkuRow = 0;

    for (let i = 0; i < existingRows.length; i++) {
      const r = existingRows[i];
      const rowNum = startRow + i;
      const rDate = pwaFormatIsoDate_(r[1], tz);
      const rSku = String(r[2] || "").trim();
      const rNota = String(r[9] || "").trim();

      if (rDate !== "" || rSku !== "") {
        lastFilledRow = rowNum;
      }
      const rowNo = Number(r[0]) || 0;
      if (rowNo > maxNo) {
        maxNo = rowNo;
      }

      if (rSku === sku && rDate === dateIso) {
        fallbackDateSkuRow = rowNum;
        if (reqRowNum >= startRow && rowNum === reqRowNum) {
          targetRow = rowNum;
        } else if (
          targetRow === 0 &&
          nota !== "" &&
          rNota.replace(/^0+/, "") === nota.replace(/^0+/, "")
        ) {
          targetRow = rowNum;
        }
      }
    }

    if (targetRow === 0 && fallbackDateSkuRow > 0) {
      targetRow = fallbackDateSkuRow;
    }

    let mode = "updated";
    if (targetRow >= startRow) {
      // Timpa kolom E:H dengan nilai statis aman (tidak merusak rumus lain)
      shRef
        .getRange(targetRow, 5, 1, 4)
        .setValues([[jualRak, jualButir, modalRak, modalButir]]);
      if (keterangan !== "") {
        shRef.getRange(targetRow, 11).setValue(keterangan);
      }
    } else {
      mode = "inserted";
      targetRow = lastFilledRow + 1;
      maxNo++;
      shRef.getRange(targetRow, 1, 1, 11).setValues([[
        maxNo,
        pwaParseIsoDate_(dateIso),
        sku,
        "Rak",
        jualRak,
        jualButir,
        modalRak,
        modalButir,
        qtyRak,
        nota || "Edit Manual PWA",
        keterangan || "Edit dari tab Harga PWA"
      ]]);
      const rngDate = shRef.getRange(targetRow, 2, 1, 1);
      if (typeof rngDate.setNumberFormat === "function") {
        rngDate.setNumberFormat("yyyy-mm-dd");
      }
    }

    const rngMoney = shRef.getRange(targetRow, 5, 1, 4);
    if (typeof rngMoney.setNumberFormat === "function") {
      rngMoney.setNumberFormat("#,##0");
    }

    SpreadsheetApp.flush();

    const priceHistory = pwaReadPriceHistory_(shRef, tz);
    const products = pwaResolveProductsFromPriceHistory_(priceHistory);

    return {
      ok: true,
      mode: mode,
      updatedRow: targetRow,
      priceHistory: priceHistory,
      products: products
    };
  } finally {
    lock.releaseLock();
  }
}

function pwaCollectRecentStockLogs_(sheet, jenis, unit, tz, outList) {
  // Pindai B:E untuk menemukan baris data nyata terbawah (abaikan rumus kolom A sampai baris 20.002)
  // lalu baca tail 250 baris terakhir agar data backfill ribuan baris tetap tersinkron ke tablet.
  const maxRow = Math.max(sheet.getLastRow(), 3);
  const colBD = sheet.getRange(3, 2, maxRow - 2, 3).getValues();
  let lastFilledRow = 2;
  for (let i = 0; i < colBD.length; i++) {
    if (
      String(colBD[i][0] || "").trim() !== "" ||
      String(colBD[i][1] || "").trim() !== "" ||
      String(colBD[i][2] || "").trim() !== ""
    ) {
      lastFilledRow = 3 + i;
    }
  }
  if (lastFilledRow < 3) return;

  const tailStart = Math.max(3, lastFilledRow - 249);
  const tailLen = lastFilledRow - tailStart + 1;
  const bfRows = sheet.getRange(tailStart, 2, tailLen, 5).getValues();
  const oRows = sheet.getRange(tailStart, 15, tailLen, 1).getValues();
  for (let i = bfRows.length - 1; i >= 0; i--) {
    const itemName = String(bfRows[i][1] || "").trim();
    const qty = Number(bfRows[i][2]) || 0;
    if (!itemName && qty === 0) continue;
    if (!itemName || qty <= 0) continue;
    const status = String(bfRows[i][3] || "Masuk").trim() === "Keluar" ? "Keluar" : "Masuk";
    const clientStockId = String(oRows[i][0] || "").trim();
    outList.push({
      client_stock_id: clientStockId || ("sheet-" + jenis.toLowerCase() + "-r" + (tailStart + i)),
      stock_date: pwaFormatIsoDate_(bfRows[i][0], tz),
      item_name: itemName,
      jenis: jenis,
      qty: Math.round(qty),
      unit: unit,
      status: status,
      note: String(bfRows[i][4] || "").trim()
    });
  }
}

/**
 * Tulis batch transaksi ke Input_Harian secara idempoten (anti-duplikat).
 * KRITIS:
 * - Pindai baris kosong dengan mengecek kolom C (Pelanggan), D (Nama Barang), dan M (Kategori) agar baris pelunasan manual tidak tertimpa.
 * - DILARANG menulis ke kolom F (ARRAYFORMULA F3) & kolom I (ARRAYFORMULA I3) agar tidak #REF!.
 * - Tulis dalam 4 blok terpisah: A:E, G:H, J:M, dan W (lewati F, I, serta N:V).
 * - Gunakan LockService + operasi batch setValues().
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

    // Pindai kolom C (Pelanggan), D (Nama Barang), dan M (Kategori) via bulk getValues() agar cepat untuk 25.000+ baris
    // dan tidak menimpa baris pelunasan manual yang kolom D-nya kosong.
    const sheetMaxRow = Math.max(sheet.getLastRow(), startRow);
    const scanLen = sheetMaxRow - startRow + 1;
    const colCD = sheet.getRange(startRow, 3, scanLen, 2).getValues();
    const colM = sheet.getRange(startRow, 13, scanLen, 1).getValues();
    let lastFilledRow = startRow - 1;
    for (let i = 0; i < scanLen; i++) {
      const hasC = String(colCD[i][0] || "").trim() !== "";
      const hasD = String(colCD[i][1] || "").trim() !== "";
      const hasM = String(colM[i][0] || "").trim() !== "";
      if (hasC || hasD || hasM) {
        lastFilledRow = startRow + i;
      }
    }

    // Baca seluruh client_tx_id di W3:W (baris hasil copy-paste manual dengan W kosong otomatis dilewati)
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
    const rowsAE = [];
    const rowsGH = [];
    const rowsJM = [];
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

      const rawCategory = String(tx.category || "").trim();
      const category =
        rawCategory === "Pelunasan Utang"
          ? "Pelunasan Utang"
          : rawCategory === "Bonus"
            ? "Bonus"
            : "Penjualan";

      const txDateObj = pwaParseIsoDate_(tx.tx_date);
      const customerName = String(tx.customer_name || "-").trim() || "-";
      const paymentMethod = String(tx.payment_method || "Tunai").trim() || "Tunai";

      let itemName;
      let qty;
      let finalTotal;
      let paidAmount;
      let remainingDebt;
      let statusLabel;
      let netProfit;

      if (category === "Pelunasan Utang") {
        itemName = "Pelunasan Utang";
        qty = 0;
        finalTotal = 0;
        paidAmount = Math.max(0, Number(tx.paid_amount) || 0);
        remainingDebt = 0;
        // Konsisten dengan rumus Input_Harian!K3: IF(M<>"Penjualan", "✅ Lunas", ...)
        statusLabel = "✅ Lunas";
        netProfit = 0;
      } else if (category === "Bonus") {
        itemName = String(tx.item_name || "").trim();
        if (!itemName) {
          skippedErrors.push({ client_tx_id: txId, reason: "item_name kosong" });
          continue;
        }
        qty = Math.max(0, Math.round(Number(tx.qty) || 0));
        finalTotal = 0;
        paidAmount = 0;
        remainingDebt = 0;
        statusLabel = String(tx.status_label || "🎁 Bonus").trim() || "🎁 Bonus";
        netProfit = 0;
      } else {
        itemName = String(tx.item_name || "").trim();
        if (!itemName) {
          skippedErrors.push({ client_tx_id: txId, reason: "item_name kosong" });
          continue;
        }
        qty = Math.max(0, Math.round(Number(tx.qty) || 0));
        finalTotal = Math.max(0, Number(tx.final_total) || 0);
        paidAmount = Math.max(0, Number(tx.paid_amount) || 0);
        remainingDebt = Math.max(0, finalTotal - paidAmount);
        statusLabel = remainingDebt === 0 ? "✅ Lunas" : "⚠️ Belum Lunas";
        netProfit = Math.round((Number(tx.net_profit) || 0) * 100) / 100;
      }

      const rowNo = nextRow - 2;

      // Blok 1: A:E (kolom 1, lebar 5) — melewati F (ARRAYFORMULA)
      rowsAE.push([
        rowNo,          // A: No.
        txDateObj,      // B: Tanggal (objek Date dari tablet)
        customerName,   // C: Identitas Pelanggan
        itemName,       // D: Nama Barang
        qty             // E: Jumlah/Qty (Butir/Bungkus/0)
      ]);

      // Blok 2: G:H (kolom 7, lebar 2) — melewati I (ARRAYFORMULA)
      rowsGH.push([
        finalTotal,     // G: Harga Total (statis)
        paidAmount      // H: Bayar
      ]);

      // Blok 3: J:M (kolom 10, lebar 4) — melewati N:V
      rowsJM.push([
        paymentMethod,  // J: Metode Bayar
        statusLabel,    // K: Keterangan
        netProfit,      // L: Keuntungan Bersih (statis)
        category        // M: Kategori
      ]);

      // Blok 4: W (kolom 23, lebar 1)
      rowsW.push([txId]); // W: Client_TX_ID

      existingIds[txId] = true;
      insertedIds.push(txId);
      nextRow++;
    }

    if (rowsAE.length > 0) {
      const writeStartRow = lastFilledRow + 1;
      const rowCount = rowsAE.length;
      sheet.getRange(writeStartRow, 1, rowCount, 5).setValues(rowsAE);
      sheet.getRange(writeStartRow, 7, rowCount, 2).setValues(rowsGH);
      sheet.getRange(writeStartRow, 10, rowCount, 4).setValues(rowsJM);
      sheet.getRange(writeStartRow, 23, rowCount, 1).setValues(rowsW);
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

/**
 * Tulis batch log stok ke tab Stok_Telur dan Stok_Tahu secara idempoten (anti-duplikat).
 * KRITIS:
 * - Hanya tulis ke kolom B:F (Tanggal, Nama Barang, Qty, Status, Keterangan) & kolom O (Client_Stock_ID).
 * - JANGAN menyentuh kolom A (rumus =IF(...,"",ROW()-2)), G, maupun area ringkasan H:M / H:L.
 */
function pwaBatchUploadStock_(ss, stockLogs) {
  if (!Array.isArray(stockLogs) || stockLogs.length === 0) {
    return {
      ok: true,
      insertedIds: [],
      duplicateIds: [],
      skippedErrors: []
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const telurLogs = [];
    const tahuLogs = [];
    const skippedErrors = [];

    for (let i = 0; i < stockLogs.length; i++) {
      const log = stockLogs[i] || {};
      const itemName = String(log.item_name || "").trim();
      const lower = itemName.toLowerCase();
      if (lower.indexOf("tahu") !== -1) {
        tahuLogs.push({ index: i, log: log });
      } else if (lower.indexOf("telur") !== -1) {
        telurLogs.push({ index: i, log: log });
      } else {
        skippedErrors.push({
          client_stock_id: log.client_stock_id || "",
          reason: "item_name bukan Telur/Tahu"
        });
      }
    }

    const insertedIds = [];
    const duplicateIds = [];

    if (telurLogs.length > 0) {
      const shTelur = ss.getSheetByName(PWA_CONFIG.STOK_TELUR_SHEET);
      if (!shTelur) {
        return {
          ok: false,
          error: 'Tab "' + PWA_CONFIG.STOK_TELUR_SHEET + '" tidak ditemukan.'
        };
      }
      pwaWriteStockLogsToSheet_(
        shTelur,
        telurLogs,
        insertedIds,
        duplicateIds,
        skippedErrors
      );
    }

    if (tahuLogs.length > 0) {
      const shTahu = ss.getSheetByName(PWA_CONFIG.STOK_TAHU_SHEET);
      if (!shTahu) {
        return {
          ok: false,
          error: 'Tab "' + PWA_CONFIG.STOK_TAHU_SHEET + '" tidak ditemukan.'
        };
      }
      pwaWriteStockLogsToSheet_(
        shTahu,
        tahuLogs,
        insertedIds,
        duplicateIds,
        skippedErrors
      );
    }

    if (insertedIds.length > 0) {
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

function pwaWriteStockLogsToSheet_(
  sheet,
  wrappedLogs,
  insertedIds,
  duplicateIds,
  skippedErrors
) {
  const startRow = PWA_CONFIG.START_ROW;

  const headerO2 = String(sheet.getRange("O2").getValue() || "").trim();
  if (headerO2 === "") {
    sheet.getRange("O2").setValue("Client_Stock_ID");
  }

  const sheetMaxRow = Math.max(sheet.getLastRow(), startRow);
  const scanLen = sheetMaxRow - startRow + 1;
  const colBE = sheet.getRange(startRow, 2, scanLen, 4).getValues();
  const colO = sheet.getRange(startRow, 15, scanLen, 1).getValues();

  let lastFilledRow = startRow - 1;
  const existingIds = {};
  for (let i = 0; i < scanLen; i++) {
    const hasData =
      String(colBE[i][0] || "").trim() !== "" ||
      String(colBE[i][1] || "").trim() !== "" ||
      String(colBE[i][2] || "").trim() !== "" ||
      String(colBE[i][3] || "").trim() !== "";
    if (hasData) {
      lastFilledRow = startRow + i;
    }
    const existingId = String(colO[i][0] || "").trim();
    if (existingId !== "") {
      existingIds[existingId] = true;
    }
  }

  const rowsBF = [];
  const rowsO = [];

  for (let k = 0; k < wrappedLogs.length; k++) {
    const entry = wrappedLogs[k];
    const log = entry.log || {};
    const stockId = String(log.client_stock_id || "").trim();
    if (!stockId) {
      skippedErrors.push({ index: entry.index, reason: "client_stock_id kosong" });
      continue;
    }

    if (existingIds[stockId]) {
      duplicateIds.push(stockId);
      continue;
    }

    const itemName = String(log.item_name || "").trim();
    const qty = Math.max(0, Math.round(Number(log.qty) || 0));
    if (!itemName || qty <= 0) {
      skippedErrors.push({ client_stock_id: stockId, reason: "qty atau item tidak valid" });
      continue;
    }

    const txDateObj = pwaParseIsoDate_(log.stock_date);
    const status = String(log.status || "").trim() === "Keluar" ? "Keluar" : "Masuk";
    const note = String(log.note || "").trim();

    rowsBF.push([txDateObj, itemName, qty, status, note]);
    rowsO.push([stockId]);

    existingIds[stockId] = true;
    insertedIds.push(stockId);
  }

  if (rowsBF.length > 0) {
    const writeStartRow = lastFilledRow + 1;
    sheet.getRange(writeStartRow, 2, rowsBF.length, 5).setValues(rowsBF);
    sheet.getRange(writeStartRow, 15, rowsO.length, 1).setValues(rowsO);
  }
}

/**
 * Pastikan tab Setoran_Tahu ada beserta header & ringkasan celengan otomatis.
 */
function pwaEnsureSetoranTahuSheet_(ss) {
  let sh = ss.getSheetByName(PWA_CONFIG.SETORAN_TAHU_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PWA_CONFIG.SETORAN_TAHU_SHEET);
    const headers = [[
      "No.",
      "Tanggal",
      "Penggoreng",
      "Tahu Dibawa (Bks)",
      "Tahu Pulang (Bks)",
      "Terjual Fisik (Bks)",
      "Terjual Kasir (Bks)",
      "Modal Kotor (Rp)",
      "Gaji Antar (Rp)",
      "Celengan (Rp)",
      "Total Setor Bersih (Rp)",
      "Keterangan",
      "Client_Setor_ID"
    ]];
    sh.getRange(2, 1, 1, 13).setValues(headers)
      .setBackground("#1e3a5f")
      .setFontColor("#ffffff")
      .setFontWeight("bold");
    sh.setFrozenRows(2);
    sh.getRange("O2:P2").setValues([["Ringkasan Setoran Tahu", "Total (Rp)"]])
      .setBackground("#1e3a5f")
      .setFontColor("#ffffff")
      .setFontWeight("bold");
    sh.getRange("O3:P7").setValues([
      ["Total Setor Bersih", "=SUM(K3:K)"],
      ["Total Celengan Penggoreng", "=SUM(J3:J)"],
      ["Celengan Anny", '=SUMIFS(J3:J, C3:C, "Anny")'],
      ["Celengan Ika", '=SUMIFS(J3:J, C3:C, "Ika")'],
      ["Total Gaji Antar", "=SUM(I3:I)"]
    ]);
    sh.getRange("P3:P7").setNumberFormat('"Rp"#,##0');
    sh.getRange("H3:K1000").setNumberFormat('"Rp"#,##0');
    sh.getRange("B3:B1000").setNumberFormat("dddd, dd/mm/yyyy");
  }
  return sh;
}

/**
 * Pindai tab Arus_Kas pada kolom data nyata (B:G dan L) dengan mengabaikan rumus kolom A & F.
 * Menjamin baris Modal Awal, manual, setoran, maupun pengeluaran tidak pernah tertimpa.
 */
function pwaScanArusKas_(shKas) {
  const headerL2 = String(shKas.getRange("L2").getValue() || "").trim();
  if (headerL2 === "") {
    shKas.getRange("L2").setValue("Client_TX_ID");
  }
  const kasMaxRow = Math.max(shKas.getLastRow(), 3);
  const kasScanLen = kasMaxRow - 2;
  const kasColBG = shKas.getRange(3, 2, kasScanLen, 6).getValues();
  const kasColL = shKas.getRange(3, 12, kasScanLen, 1).getValues();
  let lastRow = 2;
  const rowById = {};
  for (let i = 0; i < kasScanLen; i++) {
    const rowNum = 3 + i;
    // Periksa B, C, D, E, G, dan L (abaikan kolom F karena berisi rumus SUMIFS sampai baris 20.002)
    const hasKasData =
      String(kasColBG[i][0] || "").trim() !== "" ||
      String(kasColBG[i][1] || "").trim() !== "" ||
      String(kasColBG[i][2] || "").trim() !== "" ||
      String(kasColBG[i][3] || "").trim() !== "" ||
      String(kasColBG[i][5] || "").trim() !== "";
    const kid = String(kasColL[i][0] || "").trim();
    if (hasKasData || kid !== "") {
      lastRow = rowNum;
    }
    if (kid !== "") {
      rowById[kid] = rowNum;
    }
  }
  return { lastRow: lastRow, rowById: rowById };
}

/**
 * Tulis batch Pengeluaran langsung ke tab Arus_Kas (Tipe = "Keluar") secara idempoten.
 * KRITIS:
 * - JANGAN menulis ke Input_Harian dan JANGAN sentuh Arus_Kas!A (rumus A3:A20002), I:J, atau K.
 * - Tulis hanya B:G + Client_TX_ID unik (`exp-...`) di kolom L.
 */
function pwaBatchUploadPengeluaran_(ss, pengeluaranLogs) {
  if (!Array.isArray(pengeluaranLogs) || pengeluaranLogs.length === 0) {
    return {
      ok: true,
      insertedIds: [],
      duplicateIds: [],
      skippedErrors: []
    };
  }

  const shKas = ss.getSheetByName(PWA_CONFIG.ARUS_KAS_SHEET);
  if (!shKas) {
    return {
      ok: false,
      error: 'Tab "' + PWA_CONFIG.ARUS_KAS_SHEET + '" tidak ditemukan.'
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const scan = pwaScanArusKas_(shKas);
    let kasLastRow = scan.lastRow;
    const kasRowById = scan.rowById;

    const insertedIds = [];
    const duplicateIds = [];
    const skippedErrors = [];
    const rowsAppendBG = [];
    const rowsAppendL = [];

    for (let i = 0; i < pengeluaranLogs.length; i++) {
      const log = pengeluaranLogs[i] || {};
      const id = String(log.client_tx_id || "").trim();
      if (!id) {
        skippedErrors.push({ index: i, reason: "client_tx_id kosong" });
        continue;
      }

      if (kasRowById[id]) {
        duplicateIds.push(id);
        continue;
      }

      const category = String(log.category || "Operasional Lain").trim() || "Operasional Lain";
      const item = String(log.item || "").trim();
      const amount = Math.max(0, Math.round(Number(log.amount) || 0));
      if (!item || amount <= 0) {
        skippedErrors.push({ client_tx_id: id, reason: "item atau nominal tidak valid" });
        continue;
      }

      const dtObj = pwaParseIsoDate_(log.expense_date);
      const method = String(log.payment_method || "Tunai").trim() || "Tunai";
      const cleanNote = String(log.note || "").trim();
      let ket = String(log.keterangan_sheet || "").trim();
      if (!ket) {
        ket = cleanNote ? "[" + method + "] " + cleanNote : "[" + method + "]";
      }

      rowsAppendBG.push([
        dtObj,
        category,
        item,
        "Keluar",
        amount,
        ket
      ]);
      rowsAppendL.push([id]);
      kasRowById[id] = kasLastRow + rowsAppendBG.length;
      insertedIds.push(id);
    }

    if (rowsAppendBG.length > 0) {
      shKas.getRange(kasLastRow + 1, 2, rowsAppendBG.length, 6).setValues(rowsAppendBG);
      shKas.getRange(kasLastRow + 1, 12, rowsAppendL.length, 1).setValues(rowsAppendL);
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

/**
 * Tulis batch Setoran Tahu ke tab Setoran_Tahu (13 kolom A:M) dan catat arus kas keluar ke Arus_Kas secara idempoten.
 * Mendukung pola 1 tanggal + 1 penggoreng = 1 setoran aktif (upsert jika direvisi).
 * KRITIS untuk Arus_Kas:
 * - JANGAN tulis kolom A (rumus =IF(B3="","",ROW()-2)), I:J (Ringkasan), maupun K.
 * - Pindai kolom B:G agar baris Modal Awal & baris manual lain tidak pernah tertimpa.
 * - Tulis hanya B:G + Client_TX_ID unik di kolom L (${id}:setor, ${id}:gaji, ${id}:celengan).
 * - Total baris keluar === modalKotor (tidak double counting).
 */
function pwaBatchUploadSetoran_(ss, setoranLogs) {
  if (!Array.isArray(setoranLogs) || setoranLogs.length === 0) {
    return {
      ok: true,
      insertedIds: [],
      duplicateIds: [],
      skippedErrors: []
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const tz = ss.getSpreadsheetTimeZone();
    const shSetor = pwaEnsureSetoranTahuSheet_(ss);
    const shKas = ss.getSheetByName(PWA_CONFIG.ARUS_KAS_SHEET);

    // 1. Pindai Setoran_Tahu (B3:M = 12 kolom)
    const setorMaxRow = Math.max(shSetor.getLastRow(), 3);
    const setorScanLen = setorMaxRow - 2;
    const setorRows = shSetor.getRange(3, 2, setorScanLen, 12).getValues();
    let setorLastRow = 2;
    const existingSetorById = {};
    const existingSetorByDateSup = {};
    for (let i = 0; i < setorRows.length; i++) {
      const rowNum = 3 + i;
      const dtIso = pwaFormatIsoDate_(setorRows[i][0], tz);
      const supName = String(setorRows[i][1] || "Anny").trim() || "Anny";
      const hasData =
        dtIso !== "" ||
        String(setorRows[i][1] || "").trim() !== "" ||
        String(setorRows[i][2] || "").trim() !== "";
      if (hasData) {
        setorLastRow = rowNum;
      }
      const eid = String(setorRows[i][11] || "").trim();
      const rec = {
        row: rowNum,
        id: eid,
        values: setorRows[i],
        dateIso: dtIso,
        supplier: supName
      };
      if (eid !== "") {
        existingSetorById[eid] = rec;
      }
      if (dtIso !== "") {
        existingSetorByDateSup[dtIso + "|" + supName.toLowerCase()] = rec;
      }
    }

    // 2. Pindai Arus_Kas (B:G dan L) — gunakan helper bersama pwaScanArusKas_
    let kasLastRow = 2;
    let kasRowById = {};
    if (shKas) {
      const scanKas = pwaScanArusKas_(shKas);
      kasLastRow = scanKas.lastRow;
      kasRowById = scanKas.rowById;
    }

    const insertedIds = [];
    const duplicateIds = [];
    const skippedErrors = [];
    const rowsSetorAppend = [];
    const rowsKasAppendBG = [];
    const rowsKasAppendL = [];
    let nextSetorNo = setorLastRow - 1;

    for (let i = 0; i < setoranLogs.length; i++) {
      const log = setoranLogs[i] || {};
      const id = String(log.client_setor_id || "").trim();
      if (!id) {
        skippedErrors.push({ index: i, reason: "client_setor_id kosong" });
        continue;
      }

      const dtObj = pwaParseIsoDate_(log.setor_date);
      const dateIso = pwaFormatIsoDate_(dtObj, tz);
      const supplierName = String(log.supplier_name || "Anny").trim() || "Anny";
      const dateSupKey = dateIso + "|" + supplierName.toLowerCase();

      const dibawa = Math.max(0, Math.round(Number(log.tahu_dibawa) || 0));
      const pulang = Math.max(0, Math.round(Number(log.tahu_pulang) || 0));
      const terjual = Math.max(0, Math.round(Number(log.tahu_terjual) || 0));
      const kasirTerjual = Math.max(0, Math.round(Number(log.kasir_terjual) || 0));
      const modalKotor = Math.max(0, Math.round(Number(log.modal_kotor) || 0));
      const gajiAntar = Math.max(0, Math.round(Number(log.gaji_antar) || 0));
      const celengan = Math.max(0, Math.round(Number(log.celengan) || 0));
      const totalSetor = Math.max(0, Math.round(Number(log.total_setor) || 0));
      const note = String(log.note || "").trim();

      const existingMatch =
        existingSetorById[id] || existingSetorByDateSup[dateSupKey] || null;
      const isExactSame =
        existingMatch &&
        existingMatch.id === id &&
        String(existingMatch.values[1] || "").trim() === supplierName &&
        Number(existingMatch.values[2]) === dibawa &&
        Number(existingMatch.values[3]) === pulang &&
        Number(existingMatch.values[4]) === terjual &&
        Number(existingMatch.values[6]) === modalKotor &&
        Number(existingMatch.values[7]) === gajiAntar &&
        Number(existingMatch.values[8]) === celengan &&
        Number(existingMatch.values[9]) === totalSetor &&
        String(existingMatch.values[10] || "").trim() === note;

      if (isExactSame) {
        duplicateIds.push(id);
        continue;
      }

      const prevExistingId = existingMatch ? existingMatch.id : "";

      if (existingMatch) {
        // Upsert baris Setoran_Tahu (B:M = 12 kolom) untuk (Tanggal + Penggoreng) ini
        shSetor
          .getRange(existingMatch.row, 2, 1, 12)
          .setValues([[
            dtObj,
            supplierName,
            dibawa,
            pulang,
            terjual,
            kasirTerjual,
            modalKotor,
            gajiAntar,
            celengan,
            totalSetor,
            note,
            id
          ]]);
        existingMatch.id = id;
        existingMatch.values = [
          dtObj,
          supplierName,
          dibawa,
          pulang,
          terjual,
          kasirTerjual,
          modalKotor,
          gajiAntar,
          celengan,
          totalSetor,
          note,
          id
        ];
        existingSetorById[id] = existingMatch;
      } else {
        rowsSetorAppend.push([
          nextSetorNo,
          dtObj,
          supplierName,
          dibawa,
          pulang,
          terjual,
          kasirTerjual,
          modalKotor,
          gajiAntar,
          celengan,
          totalSetor,
          note,
          id
        ]);
        nextSetorNo++;
        const newRec = {
          row: setorLastRow + rowsSetorAppend.length,
          id: id,
          values: rowsSetorAppend[rowsSetorAppend.length - 1].slice(1)
        };
        existingSetorById[id] = newRec;
        existingSetorByDateSup[dateSupKey] = newRec;
      }

      if (shKas) {
        const oldId = prevExistingId;
        const kasEntries = [
          {
            suffix: "setor",
            cat: "Setoran",
            item: "Setor Tahu (" + supplierName + ")",
            nominal: totalSetor,
            ket: "Setor tahu ke " + supplierName + " " + terjual + " bks (" + dibawa + " dibawa, " + pulang + " pulang)"
          },
          {
            suffix: "gaji",
            cat: "Setoran",
            item: "Gaji Antar Tahu (" + supplierName + ")",
            nominal: gajiAntar,
            ket: "Upah antar tahu " + supplierName + " " + terjual + " bks"
          },
          {
            suffix: "celengan",
            cat: "Setoran",
            item: "Celengan " + supplierName,
            nominal: celengan,
            ket: "Sisihan celengan harian tahu " + supplierName
          }
        ];

        for (let k = 0; k < kasEntries.length; k++) {
          const ke = kasEntries[k];
          const newKey = id + ":" + ke.suffix;
          const legacyDashKey = id + "-" + ke.suffix;
          const oldColonKey = oldId ? oldId + ":" + ke.suffix : "";
          const oldDashKey = oldId ? oldId + "-" + ke.suffix : "";
          const existingKasRow =
            kasRowById[newKey] ||
            kasRowById[legacyDashKey] ||
            (oldColonKey ? kasRowById[oldColonKey] : 0) ||
            (oldDashKey ? kasRowById[oldDashKey] : 0);

          if (existingKasRow) {
            shKas
              .getRange(existingKasRow, 2, 1, 6)
              .setValues([[
                dtObj,
                ke.cat,
                ke.item,
                "Keluar",
                ke.nominal,
                ke.nominal > 0 ? ke.ket : "Direvisi menjadi Rp0"
              ]]);
            shKas.getRange(existingKasRow, 12).setValue(newKey);
            kasRowById[newKey] = existingKasRow;
          } else if (ke.nominal > 0) {
            rowsKasAppendBG.push([
              dtObj,
              ke.cat,
              ke.item,
              "Keluar",
              ke.nominal,
              ke.ket
            ]);
            rowsKasAppendL.push([newKey]);
            kasRowById[newKey] = kasLastRow + rowsKasAppendBG.length;
          }
        }
      }

      insertedIds.push(id);
    }

    if (rowsSetorAppend.length > 0) {
      shSetor
        .getRange(setorLastRow + 1, 1, rowsSetorAppend.length, 13)
        .setValues(rowsSetorAppend);
    }
    if (shKas && rowsKasAppendBG.length > 0) {
      shKas
        .getRange(kasLastRow + 1, 2, rowsKasAppendBG.length, 6)
        .setValues(rowsKasAppendBG);
      shKas
        .getRange(kasLastRow + 1, 12, rowsKasAppendL.length, 1)
        .setValues(rowsKasAppendL);
    }
    if (insertedIds.length > 0) {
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
    // Gunakan jam 12:00 siang lokal agar perbedaan timezone antar server/sheet tidak pernah menggeser tanggal mundur ke kemarin
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
  }
  return new Date();
}

function pwaFormatDate_(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, "dd/MM/yyyy");
  }
  return String(val || "-").trim();
}

function pwaFormatIsoDate_(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, "yyyy-MM-dd");
  }
  const s = String(val || "").trim();
  if (!s || s === "-") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (dmy) {
    const dd = dmy[1].length === 1 ? "0" + dmy[1] : dmy[1];
    const mm = dmy[2].length === 1 ? "0" + dmy[2] : dmy[2];
    return dmy[3] + "-" + mm + "-" + dd;
  }
  return "";
}

function pwaBatchUploadManualDebts_(ss, manualDebts) {
  if (!Array.isArray(manualDebts) || manualDebts.length === 0) {
    return {
      ok: true,
      insertedIds: [],
      duplicateIds: [],
      skippedErrors: []
    };
  }

  const shUtang = ss.getSheetByName(PWA_CONFIG.UTANG_SHEET);
  if (!shUtang) {
    return {
      ok: false,
      error: 'Tab "' + PWA_CONFIG.UTANG_SHEET + '" tidak ditemukan.'
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(PWA_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const startRow = 9; // Tabel Utang Lama / Manual dimulai di J9:P
    const maxScan = 492; // J9:Q500
    const headerQ8 = String(shUtang.getRange("Q8").getValue() || "").trim();
    if (headerQ8 === "") {
      shUtang.getRange("Q8").setValue("Client_Debt_ID");
    }

    const colJM = shUtang.getRange(startRow, 10, maxScan, 4).getValues();
    const colQ = shUtang.getRange(startRow, 17, maxScan, 1).getValues();

    let lastFilledRow = startRow - 1;
    const existingIds = {};
    for (let i = 0; i < colJM.length; i++) {
      const hasData =
        String(colJM[i][0] || "").trim() !== "" ||
        String(colJM[i][1] || "").trim() !== "" ||
        String(colJM[i][2] || "").trim() !== "" ||
        String(colJM[i][3] || "").trim() !== "";
      if (hasData) {
        lastFilledRow = startRow + i;
      }
      const eid = String(colQ[i][0] || "").trim();
      if (eid !== "") {
        existingIds[eid] = true;
      }
    }

    const insertedIds = [];
    const duplicateIds = [];
    const skippedErrors = [];
    const rowsJP = [];
    const rowsQ = [];
    let nextRow = lastFilledRow + 1;

    for (let i = 0; i < manualDebts.length; i++) {
      const md = manualDebts[i] || {};
      const debtId = String(md.client_debt_id || "").trim();
      if (!debtId) {
        skippedErrors.push({ index: i, reason: "client_debt_id kosong" });
        continue;
      }
      if (existingIds[debtId]) {
        duplicateIds.push(debtId);
        continue;
      }

      const customerName = String(md.customer_name || "").trim();
      const amount = Math.round(Number(md.amount) || 0);
      if (!customerName || customerName === "-" || amount <= 0) {
        skippedErrors.push({
          client_debt_id: debtId,
          reason: "nama pelanggan / nominal tidak valid"
        });
        continue;
      }

      const debtDateObj = pwaParseIsoDate_(md.debt_date);
      const detail = String(md.detail || "Catatan utang manual").trim();
      const r = nextRow;

      rowsJP.push([
        debtDateObj,
        customerName,
        detail,
        amount,
        '=SUMIFS(Input_Harian!$H$3:$H, Input_Harian!$V$3:$V, K' + r + ', Input_Harian!$M$3:$M, "Pelunasan Utang")',
        "=M" + r + "-N" + r,
        '=IF(O' + r + '<=0, "✅ Lunas", "⚠️ Belum Lunas")'
      ]);
      rowsQ.push([debtId]);

      existingIds[debtId] = true;
      insertedIds.push(debtId);
      nextRow++;
    }

    if (rowsJP.length > 0) {
      const writeStart = lastFilledRow + 1;
      shUtang.getRange(writeStart, 10, rowsJP.length, 7).setValues(rowsJP);
      shUtang.getRange(writeStart, 17, rowsQ.length, 1).setValues(rowsQ);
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

function pwaJsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
