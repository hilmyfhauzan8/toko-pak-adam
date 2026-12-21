/**
 * Master default 9 SKU dari Referensi_Harga!B3:F11
 * Digunakan sebagai seed offline sebelum sinkronisasi pertama.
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
    jualRakBks: 48000,
    jualButir: 1600,
    modalRakBks: 42000,
    modalButir: 1400,
    jenis: "Telur",
    order: 2
  },
  {
    name: "Telur (S)",
    jualRakBks: 50000,
    jualButir: 1700,
    modalRakBks: 46000,
    modalButir: 1533.33,
    jenis: "Telur",
    order: 3
  },
  {
    name: "Telur (B)",
    jualRakBks: 56000,
    jualButir: 1900,
    modalRakBks: 46000,
    modalButir: 1533.33,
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
  {
    name: "Tahu (K)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 9000,
    modalButir: 0,
    jenis: "Tahu",
    order: 6
  },
  {
    name: "Tahu (B)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 9000,
    modalButir: 0,
    jenis: "Tahu",
    order: 7
  },
  {
    name: "Tahu (KO)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 9000,
    modalButir: 0,
    jenis: "Tahu",
    order: 8
  },
  {
    name: "Tahu (G)",
    jualRakBks: 10000,
    jualButir: 0,
    modalRakBks: 0,
    modalButir: 0,
    jenis: "Tahu",
    order: 9
  }
];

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
 * Hitung ulang net_profit & suggested_total antrean pending Penjualan memakai Master Harga terbaru,
 * tanpa mengubah final_total, paid_amount, maupun remaining_debt yang sudah disepakati saat transaksi.
 */
export function recalculatePendingProfitFromMaster(
  pendingTransactions = [],
  products = DEFAULT_PRODUCTS,
  nowIso = new Date().toISOString()
) {
  const catalog =
    Array.isArray(products) && products.length > 0 ? products : DEFAULT_PRODUCTS;
  const updatedTransactions = [];
  let updatedCount = 0;
  let totalOldProfit = 0;
  let totalNewProfit = 0;

  for (const tx of pendingTransactions || []) {
    if (!tx || tx.sync_status !== "pending" || tx.category !== "Penjualan") {
      continue;
    }
    const product =
      catalog.find((p) => p && p.name === tx.item_name) ||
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
        updated_at: nowIso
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
