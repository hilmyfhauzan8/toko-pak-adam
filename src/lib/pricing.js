/**
 * Harga tetap item Tahu langsung di dalam aplikasi (tidak perlu tarik referensi dari spreadsheet).
 * - Tahu (K), Tahu (B), Tahu (KO): modal Rp9.000, jual Rp10.000
 * - Tahu (G): gratis dari penggoreng (modal Rp0), jual Rp10.000 (laba 100%)
 */
export const FIXED_TAHU_PRODUCTS = [
  {
    name: "Tahu (K)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 9000,
    modalButir: 0,
    jenis: "Tahu",
    order: 6,
    isFixedTahu: true
  },
  {
    name: "Tahu (B)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 9000,
    modalButir: 0,
    jenis: "Tahu",
    order: 7,
    isFixedTahu: true
  },
  {
    name: "Tahu (KO)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 9000,
    modalButir: 0,
    jenis: "Tahu",
    order: 8,
    isFixedTahu: true
  },
  {
    name: "Tahu (G)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 0,
    modalButir: 0,
    jenis: "Tahu",
    order: 9,
    isFixedTahu: true
  }
];

/**
 * Master default 9 SKU (5 Telur seed offline selaras Nota 21/12/26 + 4 Tahu harga tetap).
 */
export const DEFAULT_PRODUCTS = [
  {
    name: "Telur (SK)",
    jualRakBks: 42000,
    jualButir: 1400,
    modalRakBks: 34000,
    modalButir: 1133.33,
    jenis: "Telur",
    order: 1
  },
  {
    name: "Telur (K)",
    jualRakBks: 49000,
    jualButir: 1700,
    modalRakBks: 47000,
    modalButir: 1566.67,
    jenis: "Telur",
    order: 2
  },
  {
    name: "Telur (S)",
    jualRakBks: 52000,
    jualButir: 1800,
    modalRakBks: 47000,
    modalButir: 1566.67,
    jenis: "Telur",
    order: 3
  },
  {
    name: "Telur (B)",
    jualRakBks: 56000,
    jualButir: 1900,
    modalRakBks: 47000,
    modalButir: 1566.67,
    jenis: "Telur",
    order: 4
  },
  {
    name: "Telur (P)",
    jualRakBks: 30000,
    jualButir: 1000,
    modalRakBks: 45000,
    modalButir: 1500,
    jenis: "Telur",
    order: 5
  },
  ...FIXED_TAHU_PRODUCTS.map(({ isFixedTahu: _, ...rest }) => rest)
];

export const CANONICAL_SKU_ORDER = DEFAULT_PRODUCTS.map((p) => p.name);

/**
 * Bersihkan & normalisasi katalog 9 SKU agar kebal terhadap cache IndexedDB rusak
 * (mis. bila Web App deployment lama mengembalikan string tanggal pada nama SKU)
 * dan selalu mengunci harga 4 SKU Tahu sesuai FIXED_TAHU_PRODUCTS.
 */
export function sanitizeCatalogProducts(rawProducts = []) {
  const incomingMap = new Map();
  for (const p of Array.isArray(rawProducts) ? rawProducts : []) {
    const name = String(p?.name || "").trim();
    if (!name || !CANONICAL_SKU_ORDER.includes(name)) continue;
    incomingMap.set(name, p);
  }

  return DEFAULT_PRODUCTS.map((def, idx) => {
    if (def.jenis === "Tahu") {
      const fixed = FIXED_TAHU_PRODUCTS.find((t) => t.name === def.name) || def;
      return { ...fixed, order: idx + 1 };
    }
    const inc = incomingMap.get(def.name);
    const jualRak = Math.round(Number(inc?.jualRakBks) || 0);
    const modalRak = Math.round(Number(inc?.modalRakBks) || 0);
    if (!inc || jualRak <= 0) {
      return { ...def, order: idx + 1 };
    }
    const jualButir =
      Math.round(Number(inc.jualButir) || 0) || Math.ceil(jualRak / 30 / 100) * 100;
    const modalButir =
      Number(inc.modalButir) > 0
        ? Number(inc.modalButir)
        : Math.round((modalRak / 30) * 100) / 100;
    return {
      name: def.name,
      jualRakBks: jualRak,
      jualButir,
      modalRakBks: modalRak,
      modalButir,
      jenis: "Telur",
      order: idx + 1
    };
  });
}

export const PRIORITY_SKU_NAMES = ["Tahu (B)", "Tahu (K)", "Telur (K)"];

export const KASIR_GRID_BUTTONS = {
  telurRow: [
    { code: "Telur (SK)", shortTop: "Telur", shortBottom: "Spesial Kecil", label: "Telur Spesial Kecil" },
    { code: "Telur (K)", shortTop: "Telur", shortBottom: "Kecil", label: "Telur Kecil" },
    { code: "Telur (S)", shortTop: "Telur", shortBottom: "Sedang", label: "Telur Sedang" },
    { code: "Telur (B)", shortTop: "Telur", shortBottom: "Besar", label: "Telur Besar" }
  ],
  tahuRow: [
    { code: "Tahu (K)", shortTop: "Tahu", shortBottom: "Kecil", label: "Tahu Kecil" },
    { code: "Tahu (B)", shortTop: "Tahu", shortBottom: "Besar", label: "Tahu Besar" },
    { code: "Tahu (KO)", shortTop: "Tahu", shortBottom: "Kotak", label: "Tahu Kotak" }
  ],
  dualChoices: [
    { code: "Telur (P)", shortTop: "Telur (P)", shortBottom: "Pecah", label: "Telur Pecah" },
    { code: "Tahu (G)", shortTop: "Tahu (G)", shortBottom: "Gilingan", label: "Tahu Gilingan" }
  ]
};

export const PAYMENT_METHODS = ["Tunai", "Transfer", "QRIS"];

export function isTahuItemName(itemName) {
  return String(itemName || "").toLowerCase().includes("tahu");
}

export function isEggItemName(itemName) {
  return String(itemName || "").toLowerCase().includes("telur");
}

/**
 * Hitung harga jual otomatis & modal per butir mengikuti rumus live Referensi_Harga:
 * - Telur (SK): modal <= 32.000 -> 39.000 (1.300/btr); modal > 32.000 -> Modal + 8.000 (34.000 -> 42.000 / 1.400/btr)
 * - Telur (K), Telur (S): Jual/Rak = Modal + 5.000
 * - Telur (B): Jual/Rak = Modal + 9.000
 * - Telur (P): pakai override atau fallback harga tetap
 * - Jual/Butir = ROUNDUP(JualRak / 30, -2) (kelipatan Rp100 ke atas)
 */
export function computeAutoTelurPrices(
  sku,
  modalRakBks,
  overrideJualRak = null,
  fallbackProducts = DEFAULT_PRODUCTS
) {
  const cleanSku = String(sku || "").trim();
  const isTahu = isTahuItemName(cleanSku);
  const modalRak = Math.max(0, Math.round(Number(modalRakBks) || 0));
  const overrideVal = Number(overrideJualRak);
  const hasOverride =
    overrideJualRak !== null &&
    overrideJualRak !== undefined &&
    overrideJualRak !== "" &&
    Number.isFinite(overrideVal) &&
    overrideVal > 0;

  const fb = (fallbackProducts || DEFAULT_PRODUCTS).find((p) => p && p.name === cleanSku);
  let jualRakBks = Math.round(Number(fb?.jualRakBks) || 0);

  if (hasOverride) {
    jualRakBks = Math.round(overrideVal);
  } else if (cleanSku === "Telur (SK)") {
    jualRakBks = modalRak <= 32000 ? 39000 : modalRak + 8000;
  } else if (cleanSku === "Telur (B)") {
    jualRakBks = modalRak + 9000;
  } else if (cleanSku === "Telur (K)" || cleanSku === "Telur (S)") {
    jualRakBks = modalRak + 5000;
  }

  const jualButir = isTahu ? 0 : Math.ceil(jualRakBks / 30 / 100) * 100;
  const modalButir = isTahu ? 0 : Math.round((modalRak / 30) * 100) / 100;

  return {
    jualRakBks,
    jualButir,
    modalRakBks: modalRak,
    modalButir,
    isOverridden: hasOverride
  };
}

/**
 * Cari harga & modal efektif untuk 1 SKU pada `txDate`:
 * - Item TAHU: selalu memakai harga tetap dari FIXED_TAHU_PRODUCTS (tidak membaca spreadsheet).
 * - Item TELUR (Aturan H+1): nota modal yang masuk pada tanggal X baru mulai berlaku
 *   keesokan harinya (X + 1 hari), sehingga filter yang dipakai adalah `tanggalNota < txDate`.
 * - Pilih tanggal nota terbaru yang memenuhi `< txDate`. Jika ada beberapa nota di tanggal
 *   yang sama, hitung Weighted Average Cost modal/rak berdasarkan Qty (Rak).
 * - Jika belum ada nota `< txDate` (backfill sebelum nota pertama), fallback ke nota paling awal.
 */
export function resolvePriceForDate(
  sku,
  txDate,
  priceHistory = [],
  fallbackProducts = DEFAULT_PRODUCTS
) {
  const cleanSku = String(sku || "").trim();
  const targetDate = normalizeDateString(txDate);

  // Tahu selalu memakai harga default tetap di dalam aplikasi
  if (isTahuItemName(cleanSku)) {
    const fixedTahu =
      FIXED_TAHU_PRODUCTS.find((p) => p.name === cleanSku) ||
      DEFAULT_PRODUCTS.find((p) => p.name === cleanSku) ||
      null;
    if (!fixedTahu) return null;
    return {
      ...fixedTahu,
      isFixedTahu: true,
      tanggalBerlaku: "Tetap",
      effectiveFrom: "Tetap",
      isWeightedAverage: false,
      sourceCount: 0,
      totalQtyRak: 0
    };
  }

  const fbList = sanitizeCatalogProducts(fallbackProducts);
  const fbProduct =
    fbList.find((p) => p && p.name === cleanSku) ||
    DEFAULT_PRODUCTS.find((p) => p && p.name === cleanSku) ||
    null;

  const skuRows = (priceHistory || [])
    .filter((h) => h && String(h.sku || h.name || "").trim() === cleanSku)
    .map((h, idx) => ({
      ...h,
      sku: cleanSku,
      tanggalBerlaku: normalizeDateString(h.tanggalBerlaku),
      _order: idx
    }));

  if (skuRows.length === 0) {
    return fbProduct
      ? {
          ...fbProduct,
          isFixedTahu: false,
          tanggalBerlaku: targetDate,
          effectiveFrom: targetDate,
          isWeightedAverage: false,
          sourceCount: 0,
          totalQtyRak: 0
        }
      : null;
  }

  // Aturan H+1: nota telur yang masuk hari ini berlaku mulai besok (tanggalNota < txDate)
  const eligible = skuRows.filter((h) => h.tanggalBerlaku < targetDate);
  let chosenDate = "";
  let pool = [];

  if (eligible.length > 0) {
    chosenDate = eligible.reduce(
      (max, h) => (h.tanggalBerlaku > max ? h.tanggalBerlaku : max),
      eligible[0].tanggalBerlaku
    );
    pool = eligible.filter((h) => h.tanggalBerlaku === chosenDate);
  } else {
    chosenDate = skuRows.reduce(
      (min, h) => (h.tanggalBerlaku < min ? h.tanggalBerlaku : min),
      skuRows[0].tanggalBerlaku
    );
    pool = skuRows.filter((h) => h.tanggalBerlaku === chosenDate);
  }

  const lastEntry = pool[pool.length - 1];

  let totalQtyRak = 0;
  let weightedSum = 0;
  for (const row of pool) {
    const q = Number(row.qtyRak) || 0;
    if (q > 0) {
      totalQtyRak += q;
      weightedSum += q * (Number(row.modalRakBks) || 0);
    }
  }

  const modalRakBks =
    totalQtyRak > 0
      ? Math.round(weightedSum / totalQtyRak)
      : Math.round(Number(lastEntry.modalRakBks) || 0);
  const modalButir = Math.round((modalRakBks / 30) * 100) / 100;

  let jualRakBks = Math.round(Number(lastEntry.jualRakBks) || 0);
  if (jualRakBks <= 0) {
    jualRakBks = computeAutoTelurPrices(cleanSku, modalRakBks, null, fbList).jualRakBks;
  }
  const jualButir =
    Math.round(Number(lastEntry.jualButir) || 0) || Math.ceil(jualRakBks / 30 / 100) * 100;

  return {
    name: cleanSku,
    jualRakBks,
    jualButir,
    modalRakBks,
    modalButir,
    jenis: "Telur",
    isFixedTahu: false,
    order: fbProduct?.order ?? 99,
    rowNumber: Number(lastEntry.rowNumber) || 0,
    nota: String(lastEntry.nota || "").trim(),
    keterangan: String(lastEntry.keterangan || "").trim(),
    tanggalBerlaku: chosenDate,
    effectiveFrom: shiftDateString(chosenDate, 1),
    isWeightedAverage: pool.length > 1 && totalQtyRak > 0,
    sourceCount: pool.length,
    totalQtyRak: Math.round(totalQtyRak * 100) / 100
  };
}

/**
 * Bangun daftar lengkap 9 SKU kanonis aktif sesuai tanggal `txDate`.
 */
export function resolveProductsForDate(
  txDate,
  priceHistory = [],
  fallbackProducts = DEFAULT_PRODUCTS
) {
  const baseList = sanitizeCatalogProducts(fallbackProducts);
  return baseList.map((base, idx) => {
    const resolved = resolvePriceForDate(base.name, txDate, priceHistory, baseList);
    return {
      ...(resolved || base),
      order: idx + 1
    };
  });
}

/**
 * Bangun entri antrean lokal riwayat modal baru untuk Referensi_Harga!A:K.
 */
export function buildPriceHistoryEntry({
  clientPriceId,
  clientStockId = "",
  tanggalBerlaku,
  sku,
  qtyRak = 0,
  modalRakBks,
  overrideJualRak = null,
  nota = "",
  keterangan = "",
  nowIso = new Date().toISOString()
}) {
  const cleanSku = String(sku || "").trim();
  if (!cleanSku) {
    throw new Error("SKU wajib dipilih untuk catatan modal.");
  }
  const modal = Math.round(Number(modalRakBks) || 0);
  if (modal <= 0) {
    throw new Error("Harga Modal / Rak harus lebih dari Rp0.");
  }
  const isTahu = isTahuItemName(cleanSku);
  const cleanQtyRak = Math.max(0, Math.round((Number(qtyRak) || 0) * 100) / 100);
  const calc = computeAutoTelurPrices(cleanSku, modal, overrideJualRak);

  return {
    client_price_id: clientPriceId || `prc-${generateUUID()}`,
    client_stock_id: String(clientStockId || "").trim(),
    tanggalBerlaku: normalizeDateString(tanggalBerlaku),
    sku: cleanSku,
    satuan: isTahu ? "Bungkus" : "Rak",
    jualRakBks: calc.jualRakBks,
    jualButir: calc.jualButir,
    overrideJualRak: calc.isOverridden ? calc.jualRakBks : 0,
    modalRakBks: calc.modalRakBks,
    modalButir: calc.modalButir,
    qtyRak: cleanQtyRak,
    nota: String(nota || "").trim(),
    keterangan: String(keterangan || "").trim(),
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}

/**
 * Hitung harga saran, modal, harga final, dan laba bersih sesuai jenis SKU.
 * Catatan bisnis:
 * - Tahu dihitung per bungkus.
 * - Telur wajib satuan butir (1 rak = 30 butir).
 * - Laba negatif diizinkan (mis. Telur (P) atau diskon pasar).
 */
export function calculatePricing(product, rawQty, customFinalTotal = null) {
  const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
  if (!product) {
    return {
      qty: 0,
      unit: "Butir",
      rak: 0,
      sisaButir: 0,
      suggestedTotal: 0,
      modalTotal: 0,
      finalTotal: 0,
      netProfit: 0
    };
  }

  const isTahu = product.jenis === "Tahu" || String(product.name).toLowerCase().includes("tahu");
  let unit = "Butir";
  let rak = 0;
  let sisaButir = 0;
  let suggestedTotal = 0;
  let modalTotal = 0;

  if (isTahu) {
    unit = "Bungkus";
    suggestedTotal = Math.round(qty * (Number(product.jualRakBks) || 0));
    modalTotal = qty * (Number(product.modalRakBks) || 0);
  } else {
    unit = "Butir";
    rak = Math.floor(qty / 30);
    sisaButir = qty % 30;
    suggestedTotal = Math.round(
      rak * (Number(product.jualRakBks) || 0) +
        sisaButir * (Number(product.jualButir) || 0)
    );
    modalTotal =
      rak * (Number(product.modalRakBks) || 0) +
      sisaButir * (Number(product.modalButir) || 0);
  }

  const hasOverride =
    customFinalTotal !== null &&
    customFinalTotal !== undefined &&
    customFinalTotal !== "" &&
    !Number.isNaN(Number(customFinalTotal));

  const finalTotal = hasOverride
    ? Math.max(0, Math.round(Number(customFinalTotal)))
    : suggestedTotal;

  const netProfit = Math.round((finalTotal - modalTotal) * 100) / 100;

  return {
    qty,
    unit,
    rak,
    sisaButir,
    suggestedTotal,
    modalTotal: Math.round(modalTotal * 100) / 100,
    finalTotal,
    netProfit
  };
}

/**
 * Bangun objek transaksi Penjualan sesuai kontrak JSON bersih.
 */
export function buildSaleTransaction({
  clientTxId,
  txDate,
  customerName,
  product,
  qty,
  finalTotalOverride = null,
  paidAmount = null,
  paymentMethod = "Tunai",
  paymentStatus = "settled",
  nowIso = new Date().toISOString()
}) {
  if (!product) {
    throw new Error("Produk wajib dipilih.");
  }
  const pricing = calculatePricing(product, qty, finalTotalOverride);
  if (pricing.qty <= 0) {
    throw new Error("Jumlah barang harus lebih dari 0.");
  }

  const cleanCustomer = String(customerName || "").trim() || "-";
  const isPendingPayment = paymentStatus === "pending_payment";
  const cleanPaid = isPendingPayment
    ? 0
    : paidAmount === null || paidAmount === undefined || paidAmount === ""
      ? pricing.finalTotal
      : Math.max(0, Math.round(Number(paidAmount) || 0));

  const remainingDebt = isPendingPayment
    ? 0
    : Math.max(0, pricing.finalTotal - cleanPaid);
  const statusLabel = isPendingPayment
    ? "⏳ Pending Bayar"
    : remainingDebt === 0
      ? "✅ Lunas"
      : "⚠️ Belum Lunas";
  const method = PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : "Tunai";

  return {
    client_tx_id: clientTxId || generateUUID(),
    tx_date: normalizeDateString(txDate),
    category: "Penjualan",
    customer_name: cleanCustomer,
    item_name: product.name,
    qty: pricing.qty,
    unit: pricing.unit,
    suggested_total: pricing.suggestedTotal,
    final_total: pricing.finalTotal,
    paid_amount: cleanPaid,
    remaining_debt: remainingDebt,
    payment_method: method,
    payment_status: isPendingPayment ? "pending_payment" : "settled",
    status_label: statusLabel,
    net_profit: pricing.netProfit,
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}

/**
 * Bangun daftar transaksi Penjualan (1 baris per SKU untuk Input_Harian)
 * dari keranjang multi-item, dengan alokasi pembayaran tunai secara waterfall.
 */
export function buildCartSaleTransactions({
  cartItems = [],
  products = DEFAULT_PRODUCTS,
  txDate,
  customerName,
  totalPaidAmount = null,
  paymentMethod = "Tunai",
  paymentStatus = "settled",
  editingTxId = null
}) {
  const validItems = (cartItems || []).filter((item) => Number(item?.qty) > 0);
  if (validItems.length === 0) {
    throw new Error("Daftar belanjaan masih kosong. Masukkan jumlah barang dahulu.");
  }

  const calculated = validItems.map((item) => {
    const product =
      products.find((p) => p.name === item.productName) ||
      DEFAULT_PRODUCTS.find((p) => p.name === item.productName);
    if (!product) {
      throw new Error(`Produk "${item.productName}" tidak ditemukan.`);
    }
    const override = item.isPriceOverridden ? item.finalTotalOverride : null;
    const pricing = calculatePricing(product, item.qty, override);
    return { item, product, pricing };
  });

  const isPendingPayment = paymentStatus === "pending_payment";
  const grandTotal = calculated.reduce(
    (sum, entry) => sum + entry.pricing.finalTotal,
    0
  );

  let remainingCash = isPendingPayment
    ? 0
    : totalPaidAmount === null || totalPaidAmount === undefined || totalPaidAmount === ""
      ? grandTotal
      : Math.max(0, Math.round(Number(totalPaidAmount) || 0));

  const baseMs = Date.now();
  return calculated.map((entry, idx) => {
    const itemPaid = isPendingPayment
      ? 0
      : Math.min(entry.pricing.finalTotal, remainingCash);
    if (!isPendingPayment) {
      remainingCash = Math.max(0, remainingCash - itemPaid);
    }

    const nowIso = new Date(baseMs + idx).toISOString();
    return buildSaleTransaction({
      clientTxId: idx === 0 && editingTxId ? editingTxId : undefined,
      txDate,
      customerName,
      product: entry.product,
      qty: entry.item.qty,
      finalTotalOverride: entry.item.isPriceOverridden
        ? entry.item.finalTotalOverride
        : null,
      paidAmount: itemPaid,
      paymentMethod,
      paymentStatus: isPendingPayment ? "pending_payment" : "settled",
      nowIso
    });
  });
}

/**
 * Alokasikan pembayaran Campur (split payment) ke daftar baris transaksi multi-item.
 * Prioritas alokasi: baris Tahu didahulukan (karena selalu kelipatan Rp10.000),
 * kemudian baris Telur. Baris yang tertutup penuh oleh 1 metode otomatis memakai
 * metode tunggal tersebut tanpa catatan ganda; hanya baris yang benar-benar terpecah
 * yang diberi `payment_method = "Campur"` dan rincian `notes`.
 */
export function allocateSplitPaymentAcrossRows(txList = [], splitParts = []) {
  const validParts = (splitParts || [])
    .map((p) => ({
      method: PAYMENT_METHODS.includes(p?.method) ? p.method : "Tunai",
      remaining: Math.max(0, Math.round(Number(p?.amount) || 0))
    }))
    .filter((p) => p.remaining > 0);

  if (!Array.isArray(txList) || txList.length === 0 || validParts.length === 0) {
    return txList;
  }

  const order = txList
    .map((tx, idx) => ({
      idx,
      priority: isTahuItemName(tx?.item_name) ? 0 : 1
    }))
    .sort((a, b) => a.priority - b.priority || a.idx - b.idx);

  const result = txList.map((tx) => ({ ...tx }));
  const formatRp = (val) => `Rp${Math.round(Number(val) || 0).toLocaleString("id-ID")}`;

  for (const { idx } of order) {
    const tx = result[idx];
    const rowTotal = Math.max(0, Math.round(Number(tx.final_total) || 0));
    let needed = rowTotal;
    const allocs = [];

    for (const part of validParts) {
      if (needed <= 0) break;
      if (part.remaining <= 0) continue;
      const take = Math.min(needed, part.remaining);
      part.remaining -= take;
      needed -= take;
      allocs.push({ method: part.method, amount: take });
    }

    const rowPaid = rowTotal - needed;
    const rowDebt = Math.max(0, rowTotal - rowPaid);

    let rowMethod = validParts[0]?.method || "Tunai";
    let rowNotes = "";
    if (allocs.length === 1) {
      rowMethod = allocs[0].method;
      rowNotes = "";
    } else if (allocs.length >= 2) {
      rowMethod = "Campur";
      rowNotes = allocs.map((a) => `${a.method} ${formatRp(a.amount)}`).join(" + ");
    }

    result[idx] = {
      ...tx,
      paid_amount: rowPaid,
      remaining_debt: rowDebt,
      payment_method: rowMethod,
      notes: rowNotes,
      status_label: rowDebt === 0 ? "✅ Lunas" : "⚠️ Belum Lunas"
    };
  }

  return result;
}

/**
 * Konfirmasi pembayaran untuk transaksi yang sebelumnya berstatus Pending Pembayaran.
 * Mendukung pembayaran penuh (Lunas), lebih (dengan Kembalian), maupun sebagian/Rp0 (menjadi Utang).
 */
export function settlePendingPaymentTransaction(
  tx,
  {
    paidAmount = null,
    paymentMethod = "Tunai",
    customerName,
    nowIso = new Date().toISOString()
  } = {}
) {
  if (!tx) {
    throw new Error("Transaksi tidak ditemukan.");
  }

  const finalTotal = Math.max(0, Math.round(Number(tx.final_total) || 0));
  const enteredPaid =
    paidAmount === null || paidAmount === undefined || paidAmount === ""
      ? finalTotal
      : Math.max(0, Math.round(Number(paidAmount) || 0));

  const recordedPaid = Math.min(finalTotal, enteredPaid);
  const remainingDebt = Math.max(0, finalTotal - recordedPaid);
  const changeAmount = Math.max(0, enteredPaid - finalTotal);

  const rawCustomer =
    customerName !== undefined ? customerName : tx.customer_name;
  const cleanCustomer = String(rawCustomer || "").trim() || "-";

  if (remainingDebt > 0 && cleanCustomer === "-") {
    throw new Error(
      "Isi nama pelanggan terlebih dahulu karena ada sisa utang."
    );
  }

  const method = PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : "Tunai";
  const statusLabel = remainingDebt === 0 ? "✅ Lunas" : "⚠️ Belum Lunas";

  return {
    updatedTx: {
      ...tx,
      customer_name: cleanCustomer,
      paid_amount: recordedPaid,
      remaining_debt: remainingDebt,
      payment_method: method,
      payment_status: "settled",
      status_label: statusLabel,
      updated_at: nowIso
    },
    recordedPaid,
    remainingDebt,
    changeAmount
  };
}

/**
 * Hitung ulang net_profit & suggested_total antrean pending Penjualan memakai Master Harga terbaru
 * sesuai tanggal masing-masing transaksi (`tx.tx_date`) bila `priceHistory` tersedia.
 * Tidak mengubah final_total, paid_amount, maupun remaining_debt yang sudah disepakati saat transaksi.
 */
export function recalculatePendingProfitFromMaster(
  pendingTransactions = [],
  products = DEFAULT_PRODUCTS,
  priceHistoryOrNowIso = [],
  nowIso = new Date().toISOString()
) {
  const catalog =
    Array.isArray(products) && products.length > 0 ? products : DEFAULT_PRODUCTS;
  const priceHistory = Array.isArray(priceHistoryOrNowIso)
    ? priceHistoryOrNowIso
    : [];
  const effectiveNowIso =
    typeof priceHistoryOrNowIso === "string" ? priceHistoryOrNowIso : nowIso;

  const updatedTransactions = [];
  let updatedCount = 0;
  let totalOldProfit = 0;
  let totalNewProfit = 0;

  for (const tx of pendingTransactions || []) {
    if (!tx || tx.sync_status !== "pending" || tx.category !== "Penjualan") {
      continue;
    }
    const product =
      priceHistory.length > 0
        ? resolvePriceForDate(tx.item_name, tx.tx_date, priceHistory, catalog)
        : catalog.find((p) => p && p.name === tx.item_name) ||
          DEFAULT_PRODUCTS.find((p) => p && p.name === tx.item_name);
    if (!product) continue;

    const recalc = calculatePricing(product, tx.qty, tx.final_total);
    const oldProfit = Math.round((Number(tx.net_profit) || 0) * 100) / 100;
    const newProfit = recalc.netProfit;
    const oldSuggested = Number(tx.suggested_total) || 0;

    if (newProfit !== oldProfit || recalc.suggestedTotal !== oldSuggested) {
      updatedCount++;
      totalOldProfit += oldProfit;
      totalNewProfit += newProfit;
      updatedTransactions.push({
        ...tx,
        suggested_total: recalc.suggestedTotal,
        net_profit: newProfit,
        updated_at: effectiveNowIso
      });
    }
  }

  totalOldProfit = Math.round(totalOldProfit * 100) / 100;
  totalNewProfit = Math.round(totalNewProfit * 100) / 100;
  const profitDelta = Math.round((totalNewProfit - totalOldProfit) * 100) / 100;

  return {
    updatedTransactions,
    updatedCount,
    totalOldProfit,
    totalNewProfit,
    profitDelta
  };
}

/**
 * Bangun objek transaksi Pelunasan Utang sesuai kontrak JSON bersih.
 * Nama Barang diisi "Pelunasan Utang" agar tidak bentrok dengan regex Tahu/Telur di Apps Script.
 */
export function buildDebtPaymentTransaction({
  clientTxId,
  txDate,
  customerName,
  paidAmount,
  paymentMethod = "Tunai",
  nowIso = new Date().toISOString()
}) {
  const cleanCustomer = String(customerName || "").trim();
  if (!cleanCustomer || cleanCustomer === "-") {
    throw new Error("Nama pelanggan wajib dipilih untuk pelunasan utang.");
  }

  const cleanPaid = Math.max(0, Math.round(Number(paidAmount) || 0));
  if (cleanPaid <= 0) {
    throw new Error("Nominal pembayaran pelunasan harus lebih dari Rp0.");
  }

  const method = PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : "Tunai";

  return {
    client_tx_id: clientTxId || generateUUID(),
    tx_date: normalizeDateString(txDate),
    category: "Pelunasan Utang",
    customer_name: cleanCustomer,
    item_name: "Pelunasan Utang",
    qty: 0,
    unit: "-",
    suggested_total: 0,
    final_total: 0,
    paid_amount: cleanPaid,
    remaining_debt: 0,
    payment_method: method,
    status_label: "✅ Pelunasan",
    net_profit: 0,
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}

/**
 * Bangun objek transaksi Bonus Pelanggan untuk Input_Harian (M = "Bonus").
 * Otomatis mengurangi stok fisik (Stok_Telur/Stok_Tahu!K3) & memperbarui Monitoring_Loyalitas!G3,
 * tanpa masuk omzet Penjualan dan tanpa menambah Utang (I3 = 0).
 */
export function buildBonusTransaction({
  clientTxId,
  txDate,
  customerName,
  itemName,
  qty,
  nowIso = new Date().toISOString()
}) {
  const cleanCustomer = String(customerName || "").trim();
  if (!cleanCustomer || cleanCustomer === "-") {
    throw new Error("Nama pelanggan wajib ada untuk catatan bonus.");
  }
  const cleanItem = String(itemName || "").trim();
  if (!cleanItem) {
    throw new Error("SKU barang bonus wajib dipilih.");
  }
  const cleanQty = Math.max(1, Math.round(Number(qty) || 0));
  const unit = isEggItemName(cleanItem) ? "Butir" : "Bungkus";

  return {
    client_tx_id: clientTxId || generateUUID(),
    tx_date: normalizeDateString(txDate),
    category: "Bonus",
    customer_name: cleanCustomer,
    item_name: cleanItem,
    qty: cleanQty,
    unit,
    suggested_total: 0,
    final_total: 0,
    paid_amount: 0,
    remaining_debt: 0,
    payment_method: "Tunai",
    status_label: "🎁 Bonus",
    net_profit: 0,
    payment_status: "settled",
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}

export function formatRupiah(amount) {
  const num = Number(amount) || 0;
  const rounded = Math.round(num);
  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rounded < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

export function formatEggConversion(qty) {
  const total = Math.max(0, Math.floor(Number(qty) || 0));
  const rak = Math.floor(total / 30);
  const butir = total % 30;
  return `${total} Butir = ${rak} Rak ${butir} Butir`;
}

export function generateUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getTodayDateString(now = new Date()) {
  const dt = now instanceof Date ? now : new Date(now);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function normalizeDateString(val) {
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return getTodayDateString();
}

export function shiftDateString(dateStr, deltaDays) {
  const normalized = normalizeDateString(dateStr);
  const [y, m, d] = normalized.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, "0");
  const nd = String(dt.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export function formatDisplayDate(dateStr) {
  const normalized = normalizeDateString(dateStr);
  const [y, m, d] = normalized.split("-");
  return `${d}/${m}/${y}`;
}

const INDONESIAN_DAYS = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu"
];

export function formatIndonesianFullDate(dateStr) {
  const normalized = normalizeDateString(dateStr);
  const [y, m, d] = normalized.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = INDONESIAN_DAYS[dt.getDay()] || "";
  return `${dayName}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}
