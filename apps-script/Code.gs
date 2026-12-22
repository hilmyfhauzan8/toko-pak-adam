// =========================================================
// BAGIAN 1: KONFIGURASI & FUNGSI KUNCI REKAP (TIDAK DIUBAH)
// =========================================================
const CONFIG = {
  SHEET_NAME: "Input_Harian",
  START_ROW: 3,
  COL_DATE: 2,          // Kolom B: Tanggal
  COL_ITEM: 4,          // Kolom D: Nama Barang
  COL_HARGA_TOTAL: 7,   // Kolom G: Harga Total
  COL_LABA_BERSIH: 12,  // Kolom L: Keuntungan Bersih
  // Tab Referensi_Harga sekarang memakai riwayat modal per tanggal (A3:K).
  // PWA menghitung harga & laba sesuai Tanggal Berlaku; rumus fallback manual VLOOKUP memakai $C$3:$H.
  REF_RANGE: "Referensi_Harga!$C$3:$H"
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Toko Pak Adam")
    .addItem("Kunci Rekap (Amankan Harga & Laba)", "kunciRekapSemua")
    .addToUi();
}

function kunciRekapSemua() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  const ui = SpreadsheetApp.getUi();

  if (!sheet) {
    ui.alert(`Error: Tab "${CONFIG.SHEET_NAME}" tidak ditemukan.`);
    return;
  }

  const startRow = CONFIG.START_ROW;
  const colD = sheet.getRange(`D${startRow}:D`).getValues();
  let lastFilledRow = startRow - 1;

  for (let i = 0; i < colD.length; i++) {
    if (String(colD[i][0]).trim() !== "") {
      lastFilledRow = i + startRow;
    }
  }

  if (lastFilledRow < startRow) {
    ui.alert("Info", "Belum ada data transaksi di tab Input_Harian untuk dikunci.", ui.ButtonSet.OK);
    return;
  }

  const numRows = lastFilledRow - (startRow - 1);
  const dates = sheet.getRange(startRow, CONFIG.COL_DATE, numRows, 1).getValues();
  const rangeG = sheet.getRange(startRow, CONFIG.COL_HARGA_TOTAL, numRows, 1);
  const rangeL = sheet.getRange(startRow, CONFIG.COL_LABA_BERSIH, numRows, 1);

  const valuesG = rangeG.getValues();
  const formulasG = rangeG.getFormulas();
  const valuesL = rangeL.getValues();
  const formulasL = rangeL.getFormulas();

  let unlockedCount = 0;
  let totalLabaUnlocked = 0;

  for (let i = 0; i < numRows; i++) {
    const hasFormula = formulasG[i][0] !== "" || formulasL[i][0] !== "";
    if (hasFormula) {
      unlockedCount++;
      const valL = Number(valuesL[i][0]);
      if (!isNaN(valL)) {
        totalLabaUnlocked += valL;
      }
    }
  }

  if (unlockedCount === 0) {
    ui.alert(
      "Sudah Terkunci",
      `Seluruh data transaksi (baris ${startRow} s.d. ${lastFilledRow}) sudah dalam bentuk angka permanen.\nTidak ada rumus aktif yang perlu dikunci.`,
      ui.ButtonSet.OK
    );
    return;
  }

  const tz = ss.getSpreadsheetTimeZone();
  let lastDateLabel = "-";
  for (let i = numRows - 1; i >= 0; i--) {
    if (dates[i][0] instanceof Date) {
      lastDateLabel = Utilities.formatDate(dates[i][0], tz, "dd/MM/yyyy");
      break;
    } else if (String(dates[i][0]).trim() !== "") {
      lastDateLabel = String(dates[i][0]).trim();
      break;
    }
  }

  const formattedLaba = formatRupiah_(totalLabaUnlocked);

  const response = ui.alert(
    "Konfirmasi Kunci Rekap",
    `Detail data yang akan dikunci permanen:\n\n` +
    `• Rentang Baris : Baris ${startRow} s.d. ${lastFilledRow}\n` +
    `• Baris Aktif (Belum Terkunci) : ${unlockedCount} baris\n` +
    `• Tanggal Transaksi Terakhir : ${lastDateLabel}\n` +
    `• Total Keuntungan Bersih : ${formattedLaba}\n\n` +
    `Setelah dikunci, angka Harga Total dan Keuntungan Bersih tidak akan berubah meskipun harga modal di Referensi_Harga diperbarui.\n\n` +
    `Lanjutkan mengunci data sekarang?`,
    ui.ButtonSet.YES_NO
  );

  if (response !== ui.Button.YES) {
    return;
  }

  rangeG.setValues(valuesG);
  rangeL.setValues(valuesL);

  const nextRow = lastFilledRow + 1;
  const ref = CONFIG.REF_RANGE;

  if (sheet.getRange(nextRow, CONFIG.COL_HARGA_TOTAL).getFormula() === "") {
    const formulaG = `=IF(D${nextRow}="", "", IFS(REGEXMATCH(D${nextRow}, "Tahu"), E${nextRow} * IFERROR(VLOOKUP(D${nextRow}, ${ref}, 3, 0), 0), REGEXMATCH(D${nextRow}, "Telur"), (INT(E${nextRow}/30) * IFERROR(VLOOKUP(D${nextRow}, ${ref}, 3, 0), 0)) + (MOD(E${nextRow}, 30) * IFERROR(VLOOKUP(D${nextRow}, ${ref}, 4, 0), 0)), TRUE, 0))`;
    sheet.getRange(nextRow, CONFIG.COL_HARGA_TOTAL).setFormula(formulaG);
  }

  if (sheet.getRange(nextRow, CONFIG.COL_LABA_BERSIH).getFormula() === "") {
    const formulaL = `=IF(D${nextRow}="", "", G${nextRow} - IF(REGEXMATCH(D${nextRow}, "Tahu"), E${nextRow} * IFERROR(VLOOKUP(D${nextRow}, ${ref}, 5, 0), 0), IF(REGEXMATCH(D${nextRow}, "Telur"), (INT(E${nextRow}/30) * IFERROR(VLOOKUP(D${nextRow}, ${ref}, 5, 0), 0)) + (MOD(E${nextRow}, 30) * IFERROR(VLOOKUP(D${nextRow}, ${ref}, 6, 0), 0)), 0)))`;
    sheet.getRange(nextRow, CONFIG.COL_LABA_BERSIH).setFormula(formulaL);
  }

  SpreadsheetApp.flush();

  ui.alert(
    "Berhasil Dikunci",
    `${unlockedCount} baris transaksi berhasil dikunci permanen.\nBaris ${nextRow} sudah siap dengan rumus segar untuk input berikutnya.`,
    ui.ButtonSet.OK
  );
}

function formatRupiah_(amount) {
  const num = Number(amount) || 0;
  return "Rp" + Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}


// =========================================================
// BAGIAN 2: BOT TELEGRAM ASISTEN TOKO (DENGAN KAMUS ALIAS)
// =========================================================
const BOT_CONFIG = {
  TOKEN: "8069930973:AAEyVAQIKGxtY-2NXuHUl0TbYxyTAWIhCP4",
  SHEET_ID: "1OQGwfjLFK-gfoCTGci4dCaS-XudaunNR04judFtFjNE",
  WEBHOOK_URL: "https://script.google.com/macros/s/AKfycbzmQNqoz1JxewGb4DSfgCRIdeepE6M0v_R0l3Ln7Iltk9QSV1HtSsy7JBq8kEHi76Po/exec"
};

const HELP_KEYWORDS = [
  "start", "help", "menu", "bantuan", "daftar",
  "list", "perintah", "panduan", "cek", "info", "?"
];

function handleTelegramWebhook_(e) {
  let chatId = null;
  try {
    if (!e || !e.postData || !e.postData.contents) return;
    const contents = JSON.parse(e.postData.contents);
    if (!contents.message || !contents.message.text) return;

    chatId = contents.message.chat.id;
    const rawText = contents.message.text.trim();

    // Bersihkan emoji tombol keyboard atau garis miring "/" di awal teks
    const cleanText = rawText.replace(/^[^\p{L}\p{N}?]+/gu, "").trim();
    const parts = cleanText.split(/\s+/);
    const keyword = (parts[0] || "").toLowerCase();
    const arg = parts.slice(1).join(" ").trim();

    const ss = SpreadsheetApp.openById(BOT_CONFIG.SHEET_ID);

    if (HELP_KEYWORDS.indexOf(keyword) !== -1) {
      botReply_(chatId, botGetMenuText_());
    } else if (keyword === "utang" || keyword === "piutang") {
      botReply_(chatId, botHandleUtang_(ss, arg, false));
    } else if (keyword === "bonus" || keyword === "loyalitas") {
      botReply_(chatId, botHandleBonus_(ss, arg));
    } else if (keyword === "alias" || keyword === "kamus") {
      botReply_(chatId, botHandleAlias_(ss, arg));
    } else if (keyword === "stok" || keyword === "stock") {
      botReply_(chatId, botHandleStok_(ss));
    } else if (keyword === "kas" || keyword === "saldo") {
      botReply_(chatId, botHandleKas_(ss));
    } else if (keyword === "rekap" || keyword === "laba" || keyword === "untung") {
      botReply_(chatId, botHandleRekap_(ss, arg));
    } else if (keyword === "harga") {
      botReply_(chatId, botHandleHarga_(ss, arg));
    } else if (keyword === "thr" || keyword === "top") {
      botReply_(chatId, botHandleTopThr_(ss, arg));
    } else {
      // Fallback: langsung ketik nama pelanggan atau nama lama (alias)
      const profil = botHandleCekPelanggan_(ss, cleanText);
      if (profil) {
        botReply_(chatId, profil);
      } else {
        botReply_(
          chatId,
          `❓ Perintah atau nama *"${rawText}"* tidak dikenali.\n\nKetik *help* atau tap tombol *📋 Daftar Perintah* di bawah untuk melihat semua cara mengecek data.`
        );
      }
    }
  } catch (err) {
    if (chatId) {
      botReply_(chatId, "⚠️ Terjadi kendala sistem: " + err.message);
    }
  }
}

// ---------------------------------------------------------
// HELPER KAMUS ALIAS (Monitoring_Loyalitas!S3:U)
// ---------------------------------------------------------
function botGetAliasList_(ss) {
  const shLoyal = ss.getSheetByName("Monitoring_Loyalitas");
  if (!shLoyal) return [];

  const lastRow = shLoyal.getLastRow();
  if (lastRow < 3) return [];

  // Kolom S (19), T (20), U (21)
  const rows = shLoyal.getRange(3, 19, lastRow - 2, 3).getValues();
  const aliases = [];

  for (let i = 0; i < rows.length; i++) {
    const lama = String(rows[i][0] || "").trim();
    const resmi = String(rows[i][1] || "").trim();
    const catatan = String(rows[i][2] || "").trim();
    if (lama !== "" && resmi !== "") {
      aliases.push({ lama: lama, resmi: resmi, catatan: catatan });
    }
  }
  return aliases;
}

function botResolveCustomerQuery_(ss, rawQuery) {
  const q = String(rawQuery || "").trim();
  const qLower = q.toLowerCase();
  if (!qLower) {
    return {
      originalQuery: "",
      officialNames: [],
      searchTerms: [],
      aliasNotes: []
    };
  }

  const aliases = botGetAliasList_(ss);
  const officialSet = {};
  const termSet = {};
  const aliasNotes = [];

  termSet[qLower] = q;

  // 1. Cek kecocokan terhadap kolom Nama Lama/Ciri (kolom S)
  aliases.forEach(a => {
    if (a.lama.toLowerCase().includes(qLower)) {
      officialSet[a.resmi.toLowerCase()] = a.resmi;
      termSet[a.resmi.toLowerCase()] = a.resmi;
      termSet[a.lama.toLowerCase()] = a.lama;
      const note = a.catatan
        ? `🔄 Alias terdeteksi: *"${a.lama}"* → *${a.resmi}* _(${a.catatan})_`
        : `🔄 Alias terdeteksi: *"${a.lama}"* → *${a.resmi}*`;
      if (aliasNotes.indexOf(note) === -1) aliasNotes.push(note);
    }
  });

  // 2. Tarik semua alias lain yang terhubung ke Nama Resmi yang sama
  const targetOfficials = Object.keys(officialSet);
  aliases.forEach(a => {
    const resmiLower = a.resmi.toLowerCase();
    if (resmiLower.includes(qLower) || targetOfficials.indexOf(resmiLower) !== -1) {
      officialSet[resmiLower] = a.resmi;
      termSet[resmiLower] = a.resmi;
      termSet[a.lama.toLowerCase()] = a.lama;
    }
  });

  return {
    originalQuery: q,
    officialNames: Object.values(officialSet),
    searchTerms: Object.keys(termSet),
    aliasNotes: aliasNotes
  };
}

function botMatchesTerms_(candidateName, searchTerms) {
  const nameLower = String(candidateName || "").toLowerCase();
  return searchTerms.some(term => nameLower.includes(term));
}

// ---------------------------------------------------------
// 1. CEK UTANG (MENDUKUNG NAMA RESMI & NAMA ALIAS)
// ---------------------------------------------------------
function botHandleUtang_(ss, namaQuery, skipAliasBanner) {
  const sheet = ss.getSheetByName("Utang");
  if (!sheet) return "❌ Tab Utang tidak ditemukan.";

  const tz = ss.getSpreadsheetTimeZone();
  const resolved = botResolveCustomerQuery_(ss, namaQuery);

  // Hindari getDataRange() karena lastRow tab Utang mencapai 25.000+ akibat ARRAYFORMULA.
  // Baca Piutang Baru (Kolom A-H, mulai baris 3, stop di baris kosong pertama kolom C)
  const piutangBaru = [];
  const baruRows = sheet.getRange("A3:H5000").getValues();
  for (let i = 0; i < baruRows.length; i++) {
    const nama = String(baruRows[i][2] || "").trim();
    if (!nama) break;
    piutangBaru.push({
      jenis: "Piutang Baru",
      tanggal: botFormatDate_(baruRows[i][1], tz),
      nama: nama,
      barang: String(baruRows[i][3] || "-").trim(),
      kredit: Number(baruRows[i][4]) || 0,
      debit: Number(baruRows[i][5]) || 0,
      sisa: Number(baruRows[i][6]) || 0,
      status: String(baruRows[i][7] || "").trim()
    });
  }

  // Baca Utang Lama 2023-2025 (Header di J8:P8, data mulai baris 9: J9:P500)
  const utangLama = [];
  const lamaRows = sheet.getRange("J9:P500").getValues();
  for (let i = 0; i < lamaRows.length; i++) {
    const nama = String(lamaRows[i][1] || "").trim();
    if (!nama) break;
    utangLama.push({
      jenis: "Utang Lama",
      tanggal: botFormatDate_(lamaRows[i][0], tz),
      nama: nama,
      barang: String(lamaRows[i][2] || "Sisa utang").trim(),
      kredit: Number(lamaRows[i][3]) || 0,
      debit: Number(lamaRows[i][4]) || 0,
      sisa: Number(lamaRows[i][5]) || 0,
      status: String(lamaRows[i][6] || "").trim()
    });
  }

  const semuaUtang = piutangBaru.concat(utangLama);

  // A. Jika user mengetik nama spesifik (misal: "utang Jupiter Merah" atau "utang Dg. Lau")
  if (resolved.originalQuery !== "") {
    const matches = semuaUtang.filter(u => botMatchesTerms_(u.nama, resolved.searchTerms));
    const displayTarget = resolved.officialNames.length === 1
      ? resolved.officialNames[0]
      : resolved.originalQuery;

    let prefixLines = [];
    if (!skipAliasBanner && resolved.aliasNotes.length > 0) {
      prefixLines.push(resolved.aliasNotes.join("\n"));
    }

    if (matches.length === 0) {
      const notFoundMsg = `✅ Tidak ditemukan catatan utang atas nama *${displayTarget}*.`;
      return prefixLines.length > 0
        ? prefixLines.join("\n") + "\n\n" + notFoundMsg
        : notFoundMsg;
    }

    let totalSisaOrang = 0;
    let lines = [`🔍 *DETAIL UTANG: ${displayTarget.toUpperCase()}*`];
    if (prefixLines.length > 0) {
      lines.push(prefixLines.join("\n"));
    }
    lines.push("");

    matches.forEach((u, idx) => {
      totalSisaOrang += u.sisa;
      lines.push(
        `${idx + 1}. *${u.nama}* (${u.jenis})\n` +
        `   • Tanggal : ${u.tanggal}\n` +
        `   • Barang  : ${u.barang}\n` +
        `   • Awal    : ${formatRupiah_(u.kredit)} | Bayar: ${formatRupiah_(u.debit)}\n` +
        `   • Sisa    : *${formatRupiah_(u.sisa)}* (${u.status})`
      );
    });

    if (matches.length > 1) {
      lines.push(`\n💰 *Total Sisa Utang:* ${formatRupiah_(totalSisaOrang)}`);
    }
    return lines.join("\n");
  }

  // B. Jika user mengetik "utang": tampilkan semua yang belum lunas
  const aktifBaru = piutangBaru.filter(u => u.sisa > 0);
  const aktifLama = utangLama.filter(u => u.sisa > 0);

  if (aktifBaru.length === 0 && aktifLama.length === 0) {
    return "🎉 *Alhamdulillah!* Tidak ada piutang yang belum lunas saat ini.";
  }

  let lines = ["📒 *DAFTAR PIUTANG BELUM LUNAS*\n"];

  if (aktifBaru.length > 0) {
    lines.push("*▸ Piutang Baru (Input Harian):*");
    aktifBaru.forEach((u, i) => {
      lines.push(`${i + 1}. *${u.nama}* — *${formatRupiah_(u.sisa)}* (${u.barang}, ${u.tanggal})`);
    });
    lines.push("");
  }

  if (aktifLama.length > 0) {
    lines.push("*▸ Utang Lama (2023–2025):*");
    aktifLama.forEach((u, i) => {
      lines.push(`${i + 1}. *${u.nama}* — *${formatRupiah_(u.sisa)}* (${u.tanggal})`);
    });
    lines.push("");
  }

  const grandTotal = [...aktifBaru, ...aktifLama].reduce((sum, u) => sum + u.sisa, 0);
  lines.push(`💰 *TOTAL BELUM TERTAGIH: ${formatRupiah_(grandTotal)}*`);
  lines.push(`\n_Ketik: "utang [nama/alias]" untuk rincian per orang._`);

  return lines.join("\n");
}

// ---------------------------------------------------------
// 2. CEK BONUS & STATUS PEMBERIAN BONUS (DENGAN KAMUS ALIAS)
// ---------------------------------------------------------
function botHandleBonus_(ss, namaQuery) {
  const sheet = ss.getSheetByName("Monitoring_Loyalitas");
  if (!sheet) return "❌ Tab Monitoring_Loyalitas tidak ditemukan.";

  // Baca hanya tabel utama A3:K500 dan berhenti di baris kosong pertama kolom B (hindari getDataRange())
  const data = sheet.getRange("A3:K500").getValues();
  const resolved = botResolveCustomerQuery_(ss, namaQuery);
  const customers = [];

  for (let i = 0; i < data.length; i++) {
    const nama = String(data[i][1] || "").trim();
    if (!nama) break;
    customers.push({
      nama: nama,
      hari: Number(data[i][2]) || 0,
      telur: Number(data[i][3]) || 0,
      tahu: Number(data[i][4]) || 0,
      infoBonus: String(data[i][5] || "-").trim(),
      statusBonus: String(data[i][6] || "-").trim(),
      omzet: Number(data[i][7]) || 0,
      tier: String(data[i][10] || "-").trim()
    });
  }

  // A. Jika user mengetik nama atau alias spesifik: "bonus Jupiter Merah"
  if (resolved.originalQuery !== "") {
    const matches = customers.filter(c => botMatchesTerms_(c.nama, resolved.searchTerms));
    const displayTarget = resolved.officialNames.length === 1
      ? resolved.officialNames[0]
      : resolved.originalQuery;

    if (matches.length === 0) {
      let msg = `❌ Pelanggan *${displayTarget}* belum tercatat di Monitoring_Loyalitas.`;
      if (resolved.aliasNotes.length > 0) {
        msg = resolved.aliasNotes.join("\n") + "\n\n" + msg;
      }
      return msg;
    }

    let lines = [`🎁 *CEK BONUS PELANGGAN: ${displayTarget.toUpperCase()}*`];
    if (resolved.aliasNotes.length > 0) {
      lines.push(resolved.aliasNotes.join("\n"));
    }
    lines.push("");

    matches.forEach(c => {
      const rak = Math.floor(c.telur / 30);
      const btr = c.telur % 30;
      lines.push(
        `👤 *${c.nama}* (${c.tier})\n` +
        `• Beli Telur : ${c.telur} btr (${rak} rak ${btr} btr)\n` +
        `• Beli Tahu  : ${c.tahu} bungkus\n` +
        `• Info Bonus : ${c.infoBonus}\n` +
        `• Status     : *${c.statusBonus}*\n` +
        `• Total Omzet: ${formatRupiah_(c.omzet)}`
      );
    });
    return lines.join("\n");
  }

  // B. Jika user mengetik "bonus"
  const belumDiberi = customers.filter(c => c.statusBonus.startsWith("⚠️"));
  const sudahDiberi = customers.filter(c => c.statusBonus.startsWith("✅"));
  const hampirDapat = customers.filter(c => {
    const sisaTahu = 50 - (c.tahu % 50);
    const sisaTelur = 300 - (c.telur % 300);
    const dekatTahu = c.tahu > 0 && sisaTahu <= 10;
    const dekatTelur = c.telur > 0 && sisaTelur <= 60;
    return dekatTahu || dekatTelur;
  });

  let lines = ["🎁 *MONITORING BONUS PELANGGAN*\n"];

  if (belumDiberi.length > 0) {
    lines.push("*⚠️ BERHAK BONUS (BELUM DIBERI):*");
    belumDiberi.forEach((c, i) => {
      lines.push(`${i + 1}. *${c.nama}* — ${c.statusBonus}\n   _(Total: ${c.tahu} bks tahu, ${c.telur} btr telur)_`);
    });
    lines.push("");
  } else {
    lines.push("✅ *Tidak ada tunggakan bonus yang belum diberikan.*\n");
  }

  if (sudahDiberi.length > 0) {
    lines.push("*✅ SUDAH DIBERI BONUS:*");
    sudahDiberi.forEach((c, i) => {
      lines.push(`${i + 1}. *${c.nama}* — ${c.statusBonus}`);
    });
    lines.push("");
  }

  if (hampirDapat.length > 0) {
    lines.push("*🔥 HAMPIR TEMBUS BONUS (Sisa ≤10 Bks / ≤2 Rak):*");
    hampirDapat.forEach((c, i) => {
      lines.push(`${i + 1}. *${c.nama}* — ${c.infoBonus}`);
    });
  }

  return lines.join("\n");
}

// ---------------------------------------------------------
// 3. CEK DAFTAR KAMUS ALIAS PELANGGAN
// ---------------------------------------------------------
function botHandleAlias_(ss, query) {
  const aliases = botGetAliasList_(ss);
  if (aliases.length === 0) {
    return "ℹ️ Kamus Alias di `Monitoring_Loyalitas!S3:U` masih kosong.";
  }

  const q = query.toLowerCase();
  const filtered = q
    ? aliases.filter(a =>
        a.lama.toLowerCase().includes(q) ||
        a.resmi.toLowerCase().includes(q) ||
        a.catatan.toLowerCase().includes(q)
      )
    : aliases;

  if (filtered.length === 0) {
    return `❌ Tidak ditemukan data alias untuk *"${query}"*.`;
  }

  let lines = ["🔄 *KAMUS ALIAS PELANGGAN*\n"];
  filtered.forEach((a, i) => {
    const ket = a.catatan ? ` _(${a.catatan})_` : "";
    lines.push(`${i + 1}. *${a.lama}* → *${a.resmi}*${ket}`);
  });
  return lines.join("\n");
}

// ---------------------------------------------------------
// 4. CEK STOK TELUR & TAHU REAL-TIME
// ---------------------------------------------------------
function botHandleStok_(ss) {
  const shTelur = ss.getSheetByName("Stok_Telur");
  const shTahu = ss.getSheetByName("Stok_Tahu");

  let lines = ["📦 *SISA STOK REAL-TIME*\n", "*🥚 STOK TELUR:*"];

  if (shTelur) {
    const dTelur = shTelur.getRange("H3:M7").getValues();
    dTelur.forEach(r => {
      if (r[0]) {
        lines.push(`• *${r[0]}*: ${r[5]} (${r[4]} btr)`);
      }
    });
  }

  lines.push("\n*🟨 STOK TAHU:*");
  if (shTahu) {
    const dTahu = shTahu.getRange("H3:L6").getValues();
    dTahu.forEach(r => {
      if (r[0]) {
        const sisaText = typeof r[4] === "number" ? `${r[4]} bungkus` : r[4];
        lines.push(`• *${r[0]}*: ${sisaText}`);
      }
    });
  }

  return lines.join("\n");
}

// ---------------------------------------------------------
// 5. CEK SALDO KAS TUNAI
// ---------------------------------------------------------
function botHandleKas_(ss) {
  const shKas = ss.getSheetByName("Arus_Kas");
  if (!shKas) return "❌ Tab Arus_Kas tidak ditemukan.";

  const ringkasan = shKas.getRange("I3:J7").getValues();
  return [
    "💵 *RINGKASAN ARUS KAS TOKO*\n",
    `• Kas Masuk (Jual & Lunas) : ${formatRupiah_(ringkasan[0][1])}`,
    `• Modal / Masuk Lainnya   : ${formatRupiah_(ringkasan[1][1])}`,
    `• Total Kas Keluar        : ${formatRupiah_(ringkasan[2][1])}`,
    `━━━━━━━━━━━━━━━━━━`,
    `💰 *SALDO KAS TUNAI : ${formatRupiah_(ringkasan[3][1])}*`,
    `🔎 Selisih vs Input Harian : ${formatRupiah_(ringkasan[4][1])}`
  ].join("\n");
}

// ---------------------------------------------------------
// 6. CEK REKAP HARIAN & LABA BERSIH
// ---------------------------------------------------------
function botHandleRekap_(ss, tglQuery) {
  const shInput = ss.getSheetByName("Input_Harian");
  if (!shInput) return "❌ Tab Input_Harian tidak ditemukan.";

  const tz = ss.getSpreadsheetTimeZone();
  const rekapRows = shInput.getRange("O3:T50").getValues().filter(r => r[1] !== "");

  if (rekapRows.length === 0) {
    return "ℹ️ Belum ada data di tabel Rekap_Keuntungan_Bersih.";
  }

  let targetRow = rekapRows[rekapRows.length - 1];
  if (tglQuery !== "") {
    const found = rekapRows.find(r => botFormatDate_(r[1], tz).includes(tglQuery));
    if (!found) {
      return `❌ Rekap untuk tanggal *"${tglQuery}"* tidak ditemukan.`;
    }
    targetRow = found;
  }

  return [
    `📊 *REKAP PENJUALAN & LABA*\n`,
    `• Tanggal       : *${botFormatDate_(targetRow[1], tz)}*`,
    `• Telur Terjual : *${targetRow[2]}*`,
    `• Tahu Terjual  : *${targetRow[3]} bungkus*`,
    `• Untung Bersih : *${formatRupiah_(targetRow[4])}*`,
    `• Status Kunci  : ${targetRow[5]}`
  ].join("\n");
}

// ---------------------------------------------------------
// 7. CEK REFERENSI HARGA JUAL & MODAL
// ---------------------------------------------------------
function botHandleHarga_(ss, itemQuery) {
  const shRef = ss.getSheetByName("Referensi_Harga");
  if (!shRef) return "❌ Tab Referensi_Harga tidak ditemukan.";

  const tz = ss.getSpreadsheetTimeZone();
  const maxRow = Math.max(shRef.getLastRow(), 3);
  const rawRows = shRef.getRange(3, 1, maxRow - 2, 11).getValues();
  const latestBySku = {};

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const nama = String(r[2] || "").trim();
    if (!nama) continue;
    const tglIso = r[1] instanceof Date
      ? Utilities.formatDate(r[1], tz, "yyyy-MM-dd")
      : String(r[1] || "").trim();
    const cur = latestBySku[nama];
    if (!cur || tglIso >= cur.tglIso) {
      latestBySku[nama] = {
        nama: nama,
        tglIso: tglIso || "-",
        jualRak: Number(r[4]) || 0,
        jualBtr: Number(r[5]) || 0,
        modalRak: Number(r[6]) || 0
      };
    }
  }

  const rows = Object.keys(latestBySku).map(k => latestBySku[k]);
  const q = itemQuery.toLowerCase();
  const filtered = q ? rows.filter(r => r.nama.toLowerCase().includes(q)) : rows;

  if (filtered.length === 0) {
    return `❌ Barang *"${itemQuery}"* tidak ada di Referensi_Harga.`;
  }

  let lines = ["🏷️ *DAFTAR HARGA & MODAL TERBARU*\n"];
  filtered.forEach(r => {
    const nama = r.nama;
    if (nama.toLowerCase().includes("telur")) {
      lines.push(
        `• *${nama}* (${r.tglIso}): Jual ${formatRupiah_(r.jualRak)}/rak (${formatRupiah_(r.jualBtr)}/btr) | Modal ${formatRupiah_(r.modalRak)}/rak`
      );
    } else {
      lines.push(
        `• *${nama}* (${r.tglIso}): Jual ${formatRupiah_(r.jualRak)}/bks | Modal ${formatRupiah_(r.modalRak)}/bks`
      );
    }
  });
  return lines.join("\n");
}

// ---------------------------------------------------------
// 8. CEK TOP PELANGGAN THR
// ---------------------------------------------------------
function botHandleTopThr_(ss, limitStr) {
  const shLoyal = ss.getSheetByName("Monitoring_Loyalitas");
  if (!shLoyal) return "❌ Tab Monitoring_Loyalitas tidak ditemukan.";

  let limit = parseInt(limitStr, 10);
  if (isNaN(limit) || limit < 1) limit = 10;
  if (limit > 30) limit = 30;

  const rows = shLoyal.getRange("M13:Q42").getValues().filter(r => String(r[0] || "").trim() !== "");
  const sliced = rows.slice(0, limit);

  let lines = [`🏆 *TOP ${sliced.length} PELANGGAN (THR)*\n`];
  sliced.forEach((r, idx) => {
    lines.push(`${idx + 1}. *${r[0]}* — ${formatRupiah_(r[1])} (${r[4]})`);
  });
  lines.push(`\n_Ketik "top 30" untuk melihat seluruh 30 daftar THR._`);
  return lines.join("\n");
}

// ---------------------------------------------------------
// 9. FALLBACK: KETIK LANGSUNG NAMA PELANGGAN ATAU ALIAS
// ---------------------------------------------------------
function botHandleCekPelanggan_(ss, namaQuery) {
  const resolved = botResolveCustomerQuery_(ss, namaQuery);
  if (resolved.originalQuery.length < 2) return null;

  const shLoyal = ss.getSheetByName("Monitoring_Loyalitas");
  const shUtang = ss.getSheetByName("Utang");
  const displayTarget = resolved.officialNames.length === 1
    ? resolved.officialNames[0]
    : resolved.originalQuery;

  let foundAny = resolved.aliasNotes.length > 0;
  let lines = [`👤 *PROFIL PELANGGAN: ${displayTarget.toUpperCase()}*`];

  if (resolved.aliasNotes.length > 0) {
    lines.push(resolved.aliasNotes.join("\n"));
  }
  lines.push("");

  if (shLoyal) {
    // Baca hanya A3:K500 dan berhenti di baris kosong pertama kolom B (hindari getDataRange())
    const dLoyal = shLoyal.getRange("A3:K500").getValues();
    for (let i = 0; i < dLoyal.length; i++) {
      const nama = String(dLoyal[i][1] || "").trim();
      if (!nama) break;
      if (botMatchesTerms_(nama, resolved.searchTerms)) {
        foundAny = true;
        lines.push(
          `*${nama}* (${dLoyal[i][10]})\n` +
          `• Belanja : ${dLoyal[i][3]} btr telur, ${dLoyal[i][4]} bks tahu\n` +
          `• Omzet   : ${formatRupiah_(dLoyal[i][7])}\n` +
          `• Bonus   : ${dLoyal[i][5]} (${dLoyal[i][6]})`
        );
      }
    }
  }

  if (shUtang) {
    const utangMsg = botHandleUtang_(ss, namaQuery, true);
    if (!utangMsg.startsWith("✅ Tidak ditemukan")) {
      foundAny = true;
      lines.push("\n" + utangMsg);
    }
  }

  return foundAny ? lines.join("\n") : null;
}

// ---------------------------------------------------------
// 10. DAFTAR PERINTAH (HELP / MENU / BANTUAN / DAFTAR / ?)
// ---------------------------------------------------------
function botGetMenuText_() {
  return [
    "📋 *DAFTAR PERINTAH BOT TOKO PAK ADAM*\n",
    "*1. Cek Piutang / Utang (Dukung Nama & Alias)*",
    "• `utang` — Tampilkan semua piutang belum lunas",
    "• `utang Jupiter Merah` — Otomatis arahkan ke nama resmi & cek utangnya\n",
    "*2. Cek Bonus & Kamus Alias*",
    "• `bonus` — Daftar yang berhak, sudah diberi, & hampir dapat bonus",
    "• `bonus Mas Ari` — Cek progres bonus pelanggan (bisa pakai nama lama)",
    "• `alias` — Lihat daftar Kamus Alias (Nama Lama → Nama Resmi)\n",
    "*3. Cek Stok, Kas & Laba*",
    "• `stok` — Sisa stok telur (rak+butir) & tahu (bungkus)",
    "• `kas` — Saldo kas tunai laci & cek selisih",
    "• `rekap` — Volume terjual & laba bersih hari terakhir",
    "• `rekap 14/05/2026` — Cek rekap tanggal tertentu",
    "• `harga` — Daftar harga jual & modal (bisa juga: `harga telur k`)\n",
    "*4. Cek Pelanggan & THR*",
    "• `top 10` atau `top 30` — Daftar peringkat penerima THR",
    "• `[nama atau alias]` — Langsung ketik nama/ciri untuk cek profil, bonus, & utangnya sekaligus"
  ].join("\n");
}

function botFormatDate_(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, "dd/MM/yyyy");
  }
  return String(val || "-").trim();
}

function botReply_(chatId, message) {
  const safeMsg = message.length > 4000 ? message.substring(0, 3980) + "\n...(terpotong)" : message;
  const payload = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: chatId,
      text: safeMsg,
      parse_mode: "Markdown",
      reply_markup: {
        keyboard: [
          [{ text: "📒 Utang" }, { text: "🎁 Bonus" }, { text: "📦 Stok" }],
          [{ text: "💵 Kas" }, { text: "📊 Rekap" }, { text: "🏆 Top THR" }],
          [{ text: "🔄 Alias" }, { text: "🏷️ Harga" }, { text: "📋 Daftar Perintah" }]
        ],
        resize_keyboard: true,
        is_persistent: true
      }
    })
  };
  UrlFetchApp.fetch(`https://api.telegram.org/bot${BOT_CONFIG.TOKEN}/sendMessage`, payload);
}

function setWebhook() {
  const webhookRes = UrlFetchApp.fetch(
    `https://api.telegram.org/bot${BOT_CONFIG.TOKEN}/setWebhook?url=${BOT_CONFIG.WEBHOOK_URL}`
  );
  Logger.log("Webhook: " + webhookRes.getContentText());

  const commandsPayload = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      commands: [
        { command: "help", description: "Tampilkan daftar semua perintah & contoh cek" },
        { command: "utang", description: "Cek semua piutang atau ketik: utang [nama/alias]" },
        { command: "bonus", description: "Cek pelanggan berhak bonus / hampir tembus" },
        { command: "alias", description: "Cek daftar Kamus Alias (Nama Lama -> Nama Resmi)" },
        { command: "stok", description: "Cek sisa stok telur & tahu real-time" },
        { command: "kas", description: "Cek saldo kas tunai saat ini" },
        { command: "rekap", description: "Cek rekap penjualan & laba bersih harian" },
        { command: "harga", description: "Cek daftar harga jual & modal barang" },
        { command: "thr", description: "Cek daftar 10–30 pelanggan teratas THR" }
      ]
    })
  };
  const cmdRes = UrlFetchApp.fetch(
    `https://api.telegram.org/bot${BOT_CONFIG.TOKEN}/setMyCommands`,
    commandsPayload
  );
  Logger.log("Commands: " + cmdRes.getContentText());
}

