export const APP_SOURCE_ID = "toko_pak_adam_pwa";
export const MAX_BATCH_SIZE = 50;

/**
 * Kirim POST dengan Content-Type text/plain;charset=utf-8 & redirect: "follow"
 * agar Google Apps Script Web App tidak terblokir preflight CORS OPTIONS.
 */
export async function postJsonAntiCors(endpointUrl, payload, fetchImpl = fetch) {
  const url = String(endpointUrl || "").trim();
  if (!url) {
    throw new Error("URL Apps Script belum diisi di menu Pengaturan.");
  }

  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    redirect: "follow",
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`Server mengembalikan HTTP ${response.status}`);
  }

  const rawText = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      "Respons server bukan JSON valid. Pastikan Web App Apps Script di-deploy dengan akses 'Anyone'."
    );
  }

  if (!parsed || parsed.ok === false) {
    throw new Error(parsed?.error || "Permintaan ditolak oleh server Apps Script.");
  }

  return parsed;
}

export function buildPingPayload(syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "ping",
    syncKey: String(syncKey || "").trim()
  };
}

export function buildSyncMasterPayload(syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "sync_master",
    syncKey: String(syncKey || "").trim()
  };
}

export function serializeTransactionForUpload(tx) {
  return {
    client_tx_id: tx.client_tx_id,
    tx_date: tx.tx_date,
    category: tx.category,
    customer_name: tx.customer_name || "-",
    item_name: tx.item_name,
    qty: Number(tx.qty) || 0,
    unit: tx.unit,
    suggested_total: Number(tx.suggested_total) || 0,
    final_total: Number(tx.final_total) || 0,
    paid_amount: Number(tx.paid_amount) || 0,
    remaining_debt: Number(tx.remaining_debt) || 0,
    payment_method: tx.payment_method || "Tunai",
    status_label: tx.status_label || "✅ Lunas",
    net_profit: Number(tx.net_profit) || 0,
    created_at: tx.created_at
  };
}

export function buildBatchUploadPayload(transactions, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "batch_upload",
    syncKey: String(syncKey || "").trim(),
    transactions: (transactions || []).map(serializeTransactionForUpload)
  };
}

export async function pingEndpoint(url, syncKey = "", fetchImpl = fetch) {
  return postJsonAntiCors(url, buildPingPayload(syncKey), fetchImpl);
}

export async function pullMasterData(url, syncKey = "", fetchImpl = fetch) {
  return postJsonAntiCors(url, buildSyncMasterPayload(syncKey), fetchImpl);
}

async function runBatchUploadLoop({
  url,
  items,
  batchSize = MAX_BATCH_SIZE,
  buildPayload,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch,
  fallbackErrorMessage = "Koneksi terputus saat upload."
}) {
  const total = items.length;
  if (total === 0) {
    return {
      totalPending: 0,
      totalConfirmed: 0,
      totalInserted: 0,
      totalDuplicates: 0,
      skippedErrors: [],
      stoppedEarly: false,
      errorMessage: null
    };
  }

  const effectiveBatchSize = Math.max(1, Math.min(MAX_BATCH_SIZE, batchSize));
  const totalBatches = Math.ceil(total / effectiveBatchSize);

  let totalInserted = 0;
  let totalDuplicates = 0;
  let totalConfirmed = 0;
  const allSkippedErrors = [];

  for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
    const start = batchIndex * effectiveBatchSize;
    const chunk = items.slice(start, start + effectiveBatchSize);

    if (typeof onBatchProgress === "function") {
      onBatchProgress({
        batchNumber: batchIndex + 1,
        totalBatches,
        processedCount: start,
        totalCount: total,
        percent: Math.round((start / total) * 100)
      });
    }

    try {
      const res = await postJsonAntiCors(url, buildPayload(chunk), fetchImpl);

      const insertedIds = Array.isArray(res.insertedIds) ? res.insertedIds : [];
      const duplicateIds = Array.isArray(res.duplicateIds) ? res.duplicateIds : [];
      const skippedErrors = Array.isArray(res.skippedErrors) ? res.skippedErrors : [];

      const confirmedIds = [...new Set([...insertedIds, ...duplicateIds])];
      if (confirmedIds.length > 0 && typeof onBatchConfirmed === "function") {
        await onBatchConfirmed(confirmedIds);
      }

      totalInserted += insertedIds.length;
      totalDuplicates += duplicateIds.length;
      totalConfirmed += confirmedIds.length;
      allSkippedErrors.push(...skippedErrors);

      if (typeof onBatchProgress === "function") {
        const doneCount = start + chunk.length;
        onBatchProgress({
          batchNumber: batchIndex + 1,
          totalBatches,
          processedCount: doneCount,
          totalCount: total,
          percent: Math.round((doneCount / total) * 100)
        });
      }
    } catch (err) {
      return {
        totalPending: total,
        totalConfirmed,
        totalInserted,
        totalDuplicates,
        skippedErrors: allSkippedErrors,
        stoppedEarly: true,
        errorMessage: err?.message || fallbackErrorMessage
      };
    }
  }

  return {
    totalPending: total,
    totalConfirmed,
    totalInserted,
    totalDuplicates,
    skippedErrors: allSkippedErrors,
    stoppedEarly: false,
    errorMessage: null
  };
}

/**
 * Mengirim antrean pending dalam batch maksimal 50 transaksi per request.
 * Setiap batch yang terkonfirmasi server langsung dipanggil via onBatchConfirmed
 * supaya aman jika koneksi putus di tengah jalan.
 */
export async function uploadPendingBatches({
  url,
  syncKey = "",
  pendingTransactions = [],
  batchSize = MAX_BATCH_SIZE,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch
}) {
  const uploadableTransactions = (pendingTransactions || []).filter(
    (t) => t && t.payment_status !== "pending_payment"
  );
  return runBatchUploadLoop({
    url,
    items: uploadableTransactions,
    batchSize,
    buildPayload: (chunk) => buildBatchUploadPayload(chunk, syncKey),
    onBatchProgress,
    onBatchConfirmed,
    fetchImpl,
    fallbackErrorMessage: "Koneksi terputus saat upload."
  });
}

export function serializeStockLogForUpload(log) {
  return {
    client_stock_id: log.client_stock_id,
    stock_date: log.stock_date,
    item_name: log.item_name,
    jenis: log.jenis,
    qty: Math.round(Number(log.qty) || 0),
    unit: log.unit,
    status: log.status === "Keluar" ? "Keluar" : "Masuk",
    note: String(log.note || "").trim(),
    created_at: log.created_at
  };
}

export function buildBatchUploadStockPayload(stockLogs, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "batch_upload_stock",
    syncKey: String(syncKey || "").trim(),
    stockLogs: (stockLogs || []).map(serializeStockLogForUpload)
  };
}

export async function uploadPendingStockBatches({
  url,
  syncKey = "",
  pendingStockLogs = [],
  batchSize = MAX_BATCH_SIZE,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch
}) {
  const validLogs = (pendingStockLogs || []).filter(
    (l) => l && l.client_stock_id && Number(l.qty) > 0
  );
  return runBatchUploadLoop({
    url,
    items: validLogs,
    batchSize,
    buildPayload: (chunk) => buildBatchUploadStockPayload(chunk, syncKey),
    onBatchProgress,
    onBatchConfirmed,
    fetchImpl,
    fallbackErrorMessage: "Koneksi terputus saat upload stok."
  });
}

export function serializeSetoranForUpload(log) {
  return {
    client_setor_id: log.client_setor_id,
    setor_date: log.setor_date,
    supplier_name: String(log.supplier_name || "Anny").trim() || "Anny",
    tahu_dibawa: Math.round(Number(log.tahu_dibawa) || 0),
    tahu_pulang: Math.round(Number(log.tahu_pulang) || 0),
    tahu_terjual: Math.round(Number(log.tahu_terjual) || 0),
    kasir_terjual: Math.round(Number(log.kasir_terjual) || 0),
    modal_kotor: Math.round(Number(log.modal_kotor) || 0),
    gaji_antar: Math.round(Number(log.gaji_antar) || 0),
    celengan: Math.round(Number(log.celengan) || 0),
    total_setor: Math.round(Number(log.total_setor) || 0),
    note: String(log.note || "").trim(),
    created_at: log.created_at
  };
}

export function buildBatchUploadSetoranPayload(setoranLogs, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "batch_upload_setoran",
    syncKey: String(syncKey || "").trim(),
    setoranLogs: (setoranLogs || []).map(serializeSetoranForUpload)
  };
}

export async function uploadPendingSetoranBatches({
  url,
  syncKey = "",
  pendingSetoranLogs = [],
  batchSize = MAX_BATCH_SIZE,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch
}) {
  const validLogs = (pendingSetoranLogs || []).filter(
    (l) => l && l.client_setor_id && Number(l.tahu_terjual) >= 0
  );
  return runBatchUploadLoop({
    url,
    items: validLogs,
    batchSize,
    buildPayload: (chunk) => buildBatchUploadSetoranPayload(chunk, syncKey),
    onBatchProgress,
    onBatchConfirmed,
    fetchImpl,
    fallbackErrorMessage: "Koneksi terputus saat upload setoran tahu."
  });
}

export function serializePengeluaranForUpload(log) {
  return {
    client_tx_id: log.client_tx_id,
    expense_date: log.expense_date,
    category: String(log.category || "Operasional Lain").trim(),
    item: String(log.item || "").trim(),
    tipe: "Keluar",
    amount: Math.max(0, Math.round(Number(log.amount) || 0)),
    payment_method: String(log.payment_method || "Tunai").trim() || "Tunai",
    note: String(log.note || "").trim(),
    keterangan_sheet: String(log.keterangan_sheet || "").trim(),
    created_at: log.created_at
  };
}

export function buildBatchUploadPengeluaranPayload(pengeluaranLogs, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "batch_upload_pengeluaran",
    syncKey: String(syncKey || "").trim(),
    pengeluaranLogs: (pengeluaranLogs || []).map(serializePengeluaranForUpload)
  };
}

export async function uploadPendingPengeluaranBatches({
  url,
  syncKey = "",
  pendingPengeluaranLogs = [],
  batchSize = MAX_BATCH_SIZE,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch
}) {
  const validLogs = (pendingPengeluaranLogs || []).filter(
    (l) => l && l.client_tx_id && Number(l.amount) > 0 && String(l.item || "").trim() !== ""
  );
  return runBatchUploadLoop({
    url,
    items: validLogs,
    batchSize,
    buildPayload: (chunk) => buildBatchUploadPengeluaranPayload(chunk, syncKey),
    onBatchProgress,
    onBatchConfirmed,
    fetchImpl,
    fallbackErrorMessage: "Koneksi terputus saat upload pengeluaran."
  });
}

export function serializePriceHistoryForUpload(entry) {
  return {
    client_price_id: entry.client_price_id,
    tanggalBerlaku: entry.tanggalBerlaku,
    sku: String(entry.sku || "").trim(),
    satuan: String(entry.satuan || "").trim(),
    jualRakBks: Math.round(Number(entry.jualRakBks) || 0),
    overrideJualRak: Math.round(Number(entry.overrideJualRak) || 0),
    modalRakBks: Math.round(Number(entry.modalRakBks) || 0),
    qtyRak: Math.max(0, Math.round((Number(entry.qtyRak) || 0) * 100) / 100),
    nota: String(entry.nota || "").trim(),
    keterangan: String(entry.keterangan || "").trim(),
    created_at: entry.created_at
  };
}

export function buildBatchUploadPriceHistoryPayload(priceHistoryLogs, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "batch_upload_price_history",
    syncKey: String(syncKey || "").trim(),
    priceHistoryLogs: (priceHistoryLogs || []).map(serializePriceHistoryForUpload)
  };
}

export async function uploadPendingPriceHistoryBatches({
  url,
  syncKey = "",
  pendingPriceHistoryLogs = [],
  batchSize = MAX_BATCH_SIZE,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch
}) {
  const validLogs = (pendingPriceHistoryLogs || []).filter(
    (l) => l && l.client_price_id && String(l.sku || "").trim() !== "" && Number(l.modalRakBks) > 0
  );
  return runBatchUploadLoop({
    url,
    items: validLogs,
    batchSize,
    buildPayload: (chunk) => buildBatchUploadPriceHistoryPayload(chunk, syncKey),
    onBatchProgress,
    onBatchConfirmed,
    fetchImpl,
    fallbackErrorMessage: "Koneksi terputus saat upload riwayat harga modal."
  });
}

export function buildUpdatePriceEntryPayload(entry, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "update_price_entry",
    syncKey: String(syncKey || "").trim(),
    entry: {
      rowNumber: Number(entry?.rowNumber) || 0,
      sku: String(entry?.sku || "").trim(),
      tanggalBerlaku: String(entry?.tanggalBerlaku || "").trim(),
      nota: String(entry?.nota || "").trim(),
      qtyRak: Math.max(0, Math.round((Number(entry?.qtyRak) || 0) * 100) / 100),
      modalRakBks: Math.round(Number(entry?.modalRakBks) || 0),
      jualRakBks: Math.round(Number(entry?.jualRakBks) || 0),
      jualButir: Math.round(Number(entry?.jualButir) || 0),
      keterangan: String(entry?.keterangan || "").trim()
    }
  };
}

export async function updatePriceEntryOnSheets({
  url,
  syncKey = "",
  entry,
  fetchImpl = fetch
}) {
  return postJsonAntiCors(
    url,
    buildUpdatePriceEntryPayload(entry, syncKey),
    fetchImpl
  );
}

export function serializeManualDebtForUpload(md) {
  return {
    client_debt_id: md.client_debt_id,
    debt_date: md.debt_date,
    customer_name: md.customer_name,
    detail: md.detail || "Catatan utang manual",
    amount: Math.round(Number(md.amount) || 0),
    created_at: md.created_at
  };
}

export function buildBatchUploadManualDebtsPayload(manualDebts, syncKey = "") {
  return {
    source: APP_SOURCE_ID,
    action: "batch_upload_manual_debts",
    syncKey: String(syncKey || "").trim(),
    manualDebts: (manualDebts || []).map(serializeManualDebtForUpload)
  };
}

export async function uploadPendingManualDebtBatches({
  url,
  syncKey = "",
  pendingManualDebts = [],
  batchSize = MAX_BATCH_SIZE,
  onBatchProgress = null,
  onBatchConfirmed = null,
  fetchImpl = fetch
}) {
  const valid = (pendingManualDebts || []).filter(
    (d) =>
      d &&
      d.client_debt_id &&
      String(d.customer_name || "").trim() !== "" &&
      Number(d.amount) > 0
  );
  return runBatchUploadLoop({
    url,
    items: valid,
    batchSize,
    buildPayload: (chunk) => buildBatchUploadManualDebtsPayload(chunk, syncKey),
    onBatchProgress,
    onBatchConfirmed,
    fetchImpl,
    fallbackErrorMessage: "Koneksi terputus saat upload catatan utang manual."
  });
}
