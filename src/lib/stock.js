import {
  DEFAULT_PRODUCTS,
  buildPriceHistoryEntry,
  generateUUID,
  isEggItemName,
  isTahuItemName,
  normalizeDateString
} from "./pricing.js";

export const STOCK_STATUS_OPTIONS = ["Masuk", "Keluar"];

export const TAHU_STOCK_GROUPS = [
  "Tahu Segitiga",
  "Tahu Kotak",
  "Tahu Gilingan"
];

export const DEFAULT_STOCK_TAHU_SUPPLIERS = ["Anny", "Pak Amir"];

export function normalizeTahuStockKey(itemName) {
  const clean = String(itemName || "").trim().toLowerCase();
  if (!clean) return "";
  if (
    clean === "tahu segitiga" ||
    clean === "tahu (k)" ||
    clean === "tahu (b)" ||
    clean === "tahu kecil" ||
    clean === "tahu besar"
  ) {
    return "Tahu Segitiga";
  }
  if (clean === "tahu kotak" || clean === "tahu (ko)") {
    return "Tahu Kotak";
  }
  if (clean === "tahu gilingan" || clean === "tahu (g)") {
    return "Tahu Gilingan";
  }
  return String(itemName || "").trim();
}

const SKU_FRIENDLY_LABELS = {
  "Telur (SK)": "Telur Spesial Kecil",
  "Telur (K)": "Telur Kecil",
  "Telur (S)": "Telur Sedang",
  "Telur (B)": "Telur Besar",
  "Telur (P)": "Telur Pecah",
  "Tahu Segitiga": "Gabungan Tahu (K) & (B)",
  "Tahu Kotak": "Stok Tahu (KO)",
  "Tahu Gilingan": "Stok Tahu (G)",
  "Tahu (K)": "Tahu Kecil",
  "Tahu (B)": "Tahu Besar",
  "Tahu (KO)": "Tahu Kotak",
  "Tahu (G)": "Tahu Gilingan"
};

/**
 * Konversi jumlah Rak menjadi Butir (1 Rak = 30 Butir).
 */
export function convertRakToButir(rakAmount) {
  const num = Number(rakAmount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 30);
}

/**
 * Gabungkan input 2 kolom Telur (Rak + Butir) menjadi total Butir bulat positif.
 */
export function combineRakAndButir(rak, butir) {
  const cleanRak = Math.max(0, Math.floor(Number(rak) || 0));
  const cleanButir = Math.max(0, Math.round(Number(butir) || 0));
  return cleanRak * 30 + cleanButir;
}

/**
 * Konversi total Butir menjadi angka desimal Rak (2 angka belakang koma) untuk kolom Qty (Rak) Referensi_Harga.
 */
export function formatRakDecimalFromButir(totalButir) {
  const qty = Math.max(0, Number(totalButir) || 0);
  if (qty <= 0) return 0;
  return Math.round((qty / 30) * 100) / 100;
}

/**
 * Format sisa stok Telur persis seperti rumus Stok_Telur!M3:
 * "X Rak Y Butir" jika >= 0, atau "⚠️ Minus Z Butir" jika negatif.
 */
export function formatTelurPhysicalStock(totalButir) {
  const qty = Math.round(Number(totalButir) || 0);
  if (qty < 0) {
    return `⚠️ Minus ${Math.abs(qty)} Butir`;
  }
  const rak = Math.floor(qty / 30);
  const butir = qty % 30;
  return `${rak} Rak ${butir} Butir`;
}

/**
 * Format sisa stok Tahu persis seperti rumus Stok_Tahu!L3:
 * "<N> Bungkus" jika >= 0, atau "⚠️ Minus Z Bks" jika negatif.
 */
export function formatTahuPhysicalStock(totalBungkus) {
  const qty = Math.round(Number(totalBungkus) || 0);
  if (qty < 0) {
    return `⚠️ Minus ${Math.abs(qty)} Bks`;
  }
  return `${qty} Bungkus`;
}

/**
 * Bangun entri mutasi stok (Masuk / Keluar Non-Jual) untuk tab Stok_Telur / Stok_Tahu.
 * Satuan disimpan dalam Butir untuk Telur dan Bungkus untuk Tahu.
 */
export function buildStockLogEntry({
  clientStockId,
  stockDate,
  itemName,
  qty,
  status = "Masuk",
  note = "",
  nowIso = new Date().toISOString()
}) {
  const cleanItem = String(itemName || "").trim();
  if (!cleanItem || (!isEggItemName(cleanItem) && !isTahuItemName(cleanItem))) {
    throw new Error("Pilih jenis barang Telur atau Tahu terlebih dahulu.");
  }

  const cleanQty = Math.round(Number(qty) || 0);
  if (cleanQty <= 0) {
    throw new Error("Jumlah stok harus lebih dari 0.");
  }

  const cleanStatus = status === "Keluar" ? "Keluar" : "Masuk";
  const isTelur = isEggItemName(cleanItem);

  return {
    client_stock_id: clientStockId || generateUUID(),
    stock_date: normalizeDateString(stockDate),
    item_name: cleanItem,
    jenis: isTelur ? "Telur" : "Tahu",
    qty: cleanQty,
    unit: isTelur ? "Butir" : "Bungkus",
    status: cleanStatus,
    note: String(note || "").trim(),
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}

/**
 * Evaluasi keseimbangan butir pada mode Input Hasil Sortir Nota:
 * Selisih Sortir = Total Butir Hasil Sortir (SK+K+S+B) - Target Nota ((Target SK + Target Sedang) * 30).
 */
export function evaluateSortirBalance({
  targetSkRak = 0,
  targetSedangRak = 0,
  skRak = 0,
  skButir = 0,
  kRak = 0,
  kButir = 0,
  sRak = 0,
  sButir = 0,
  bRak = 0,
  bButir = 0
} = {}) {
  const targetSk = Math.max(0, Math.round((Number(targetSkRak) || 0) * 30));
  const targetSedang = Math.max(0, Math.round((Number(targetSedangRak) || 0) * 30));
  const totalTargetButir = targetSk + targetSedang;

  const totalSk = combineRakAndButir(skRak, skButir);
  const totalK = combineRakAndButir(kRak, kButir);
  const totalS = combineRakAndButir(sRak, sButir);
  const totalB = combineRakAndButir(bRak, bButir);
  const totalSedangSortir = totalK + totalS + totalB;
  const totalSortirButir = totalSk + totalSedangSortir;

  const selisihButir = totalSortirButir - totalTargetButir;
  const selisihSk = totalSk - targetSk;
  const selisihSedang = totalSedangSortir - targetSedang;

  return {
    targetSkButir: targetSk,
    targetSedangButir: targetSedang,
    totalTargetButir,
    totalSkButir: totalSk,
    totalKButir: totalK,
    totalSButir: totalS,
    totalBButir: totalB,
    totalSedangSortirButir: totalSedangSortir,
    totalSortirButir,
    selisihButir,
    selisihSk,
    selisihSedang,
    isBalanced: totalTargetButir > 0 && selisihButir === 0
  };
}

/**
 * Bangun batch antrean Stok_Telur (Masuk) + Referensi_Harga!A:K sekaligus
 * dari form Input Hasil Sortir Nota (SK, K, S, B).
 */
export function buildSortirNotaBatch({
  stockDate,
  nota = "",
  modalSkRak = 0,
  modalSedangRak = 0,
  items = [],
  nowIso = new Date().toISOString()
} = {}) {
  const cleanDate = normalizeDateString(stockDate);
  const cleanNota = String(nota || "").trim();
  const baseModalSk = Math.max(0, Math.round(Number(modalSkRak) || 0));
  const baseModalSedang = Math.max(0, Math.round(Number(modalSedangRak) || 0));

  const stockEntries = [];
  const priceEntries = [];

  for (const row of items || []) {
    if (!row || !row.sku) continue;
    const sku = String(row.sku).trim();
    if (!isEggItemName(sku)) continue;

    const totalButir = combineRakAndButir(row.rak, row.butir);
    if (totalButir <= 0) continue;

    const rakCount = Math.floor(totalButir / 30);
    const remButir = totalButir % 30;
    const fisikLabel =
      remButir > 0 ? `${rakCount} Rak ${remButir} Butir` : `${rakCount} Rak`;
    const noteText = cleanNota
      ? `Sortir Nota ${cleanNota} (${fisikLabel})`
      : `Hasil Sortir (${fisikLabel})`;

    const stockEntry = buildStockLogEntry({
      stockDate: cleanDate,
      itemName: sku,
      qty: totalButir,
      status: "Masuk",
      note: noteText,
      nowIso
    });
    stockEntries.push(stockEntry);

    const explicitModal = Math.round(Number(row.modalRak) || 0);
    const effectiveModal =
      explicitModal > 0
        ? explicitModal
        : sku === "Telur (SK)"
          ? baseModalSk
          : baseModalSedang;

    if (effectiveModal > 0) {
      const priceEntry = buildPriceHistoryEntry({
        clientStockId: stockEntry.client_stock_id,
        tanggalBerlaku: cleanDate,
        sku,
        qtyRak: formatRakDecimalFromButir(totalButir),
        modalRakBks: effectiveModal,
        overrideJualRak: row.overrideJualRak,
        nota: cleanNota,
        keterangan: noteText,
        nowIso
      });
      priceEntries.push(priceEntry);
    }
  }

  if (stockEntries.length === 0) {
    throw new Error("Isi minimal 1 hasil sortir telur (SK, K, S, atau B) lebih dari 0 butir.");
  }

  return {
    stockEntries,
    priceEntries
  };
}

/**
 * Hitung ringkasan stok real-time per SKU dengan menggabungkan:
 * - Data terakhir dari Google Sheets (Stok_Telur!H3:M7 & Stok_Tahu!H3:L6)
 * - Overlay mutasi stok lokal yang masih pending upload
 * - Overlay penjualan lokal di tab Kasir/Riwayat yang masih pending upload
 */
export function computeLiveStocks({
  products = DEFAULT_PRODUCTS,
  syncedStocks = [],
  pendingStockLogs = [],
  pendingTransactions = []
} = {}) {
  const baseCatalog =
    Array.isArray(products) && products.length > 0
      ? [...products].sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      : [...DEFAULT_PRODUCTS];

  // Kelompokkan syncedStocks: Telur per SKU (5), Tahu digabung jadi 3 jenis (Segitiga/Kotak/Gilingan)
  const syncedMap = new Map();
  const addSynced = (key, s) => {
    const prev = syncedMap.get(key) || {
      masuk: 0,
      keluarNonJual: 0,
      terjualKasir: 0,
      order: s?.order
    };
    syncedMap.set(key, {
      masuk: prev.masuk + (Number(s?.masuk) || 0),
      keluarNonJual: prev.keluarNonJual + (Number(s?.keluarNonJual) || 0),
      terjualKasir: prev.terjualKasir + (Number(s?.terjualKasir) || 0),
      order: prev.order ?? s?.order
    });
  };
  for (const s of syncedStocks || []) {
    if (!s || !s.name) continue;
    const key = isTahuItemName(s.name)
      ? normalizeTahuStockKey(s.name)
      : s.name;
    addSynced(key, s);
  }

  // Pastikan 5 SKU Telur + 3 Jenis Tahu selalu tampil
  const orderedNames = [];
  const seen = new Set();
  for (const p of baseCatalog) {
    if (p?.name && isEggItemName(p.name) && !seen.has(p.name)) {
      seen.add(p.name);
      orderedNames.push(p.name);
    }
  }
  for (const s of syncedStocks || []) {
    if (s?.name && isEggItemName(s.name) && !seen.has(s.name)) {
      seen.add(s.name);
      orderedNames.push(s.name);
    }
  }
  for (const group of TAHU_STOCK_GROUPS) {
    if (!seen.has(group)) {
      seen.add(group);
      orderedNames.push(group);
    }
  }

  const localMasukMap = new Map();
  const localKeluarMap = new Map();
  for (const log of pendingStockLogs || []) {
    if (!log || log.sync_status !== "pending" || !log.item_name) continue;
    const qty = Math.max(0, Math.round(Number(log.qty) || 0));
    if (qty <= 0) continue;
    const key = isTahuItemName(log.item_name)
      ? normalizeTahuStockKey(log.item_name)
      : log.item_name;
    if (log.status === "Keluar") {
      localKeluarMap.set(key, (localKeluarMap.get(key) || 0) + qty);
    } else {
      localMasukMap.set(key, (localMasukMap.get(key) || 0) + qty);
    }
  }

  const localTerjualMap = new Map();
  for (const tx of pendingTransactions || []) {
    if (
      !tx ||
      tx.sync_status !== "pending" ||
      (tx.category !== "Penjualan" && tx.category !== "Bonus") ||
      !tx.item_name
    ) {
      continue;
    }
    const qty = Math.max(0, Math.round(Number(tx.qty) || 0));
    if (qty <= 0) continue;
    const key = isTahuItemName(tx.item_name)
      ? normalizeTahuStockKey(tx.item_name)
      : tx.item_name;
    localTerjualMap.set(key, (localTerjualMap.get(key) || 0) + qty);
  }

  return orderedNames.map((name, index) => {
    const synced = syncedMap.get(name);
    const isTelur = isEggItemName(name);
    const jenis = isTelur ? "Telur" : "Tahu";
    const unit = isTelur ? "Butir" : "Bungkus";

    const syncedMasuk = Number(synced?.masuk) || 0;
    const syncedKeluar = Number(synced?.keluarNonJual) || 0;
    const syncedTerjual = Number(synced?.terjualKasir) || 0;

    const localMasuk = localMasukMap.get(name) || 0;
    const localKeluar = localKeluarMap.get(name) || 0;
    const localTerjual = localTerjualMap.get(name) || 0;

    const totalMasuk = syncedMasuk + localMasuk;
    const totalKeluar = syncedKeluar + localKeluar;
    const totalTerjual = syncedTerjual + localTerjual;
    const sisa = totalMasuk - totalKeluar - totalTerjual;

    return {
      name,
      friendlyName: SKU_FRIENDLY_LABELS[name] || name,
      jenis,
      unit,
      order: synced?.order ?? index + 1,
      syncedMasuk,
      syncedKeluar,
      syncedTerjual,
      localMasuk,
      localKeluar,
      localTerjual,
      totalMasuk,
      totalKeluar,
      totalTerjual,
      sisa,
      physicalDisplay: isTelur
        ? formatTelurPhysicalStock(sisa)
        : formatTahuPhysicalStock(sisa),
      hasLocalOverlay: localMasuk > 0 || localKeluar > 0 || localTerjual > 0
    };
  });
}
