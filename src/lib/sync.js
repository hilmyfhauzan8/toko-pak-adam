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
  const total = uploadableTransactions.length;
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
    const chunk = uploadableTransactions.slice(start, start + effectiveBatchSize);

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
      const payload = buildBatchUploadPayload(chunk, syncKey);
      const res = await postJsonAntiCors(url, payload, fetchImpl);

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
        errorMessage: err?.message || "Koneksi terputus saat upload."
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
