import {
  txToRow,
  rowToTx,
  priceToRow,
  rowToPrice,
  stockLogToRow,
  rowToStockLog,
  cashflowToRow,
  rowToCashflow,
  setoranToRow,
  rowToSetoran,
  manualDebtToRow,
  rowToManualDebt,
  orderToRow,
  rowToOrder,
  allocationPostToRow,
  rowToAllocationPost,
  customerMetaToRow,
  rowToCustomerMeta,
  dailyOpeningToRow,
  rowToDailyOpening,
  dailyProfitRowToLocal,
  stockSummaryRowToLocal,
  customerProfileRowToLocal,
  customerDebtRowToLocal
} from "./supabase.js";

export const APP_SOURCE_ID = "toko_pak_adam_pwa";
export const MAX_BATCH_SIZE = 50;
export const SUPABASE_PAGE_SIZE = 1000;
export const SUPABASE_UPSERT_CHUNK = 80;

const PK_BY_TABLE = {
  transactions: "client_tx_id",
  price_history: "client_price_id",
  stock_logs: "client_stock_id",
  cashflow_logs: "client_tx_id",
  setoran_tahu: "client_setor_id",
  manual_debts: "client_debt_id",
  customer_orders: "id",
  customer_aliases: "lama",
  customer_meta: "customer_key",
  allocation_posts: "id",
  daily_openings: "opening_date"
};

export async function fetchAllPaginated(
  client,
  table,
  { orderCol = null, ascending = true, pageSize = SUPABASE_PAGE_SIZE } = {}
) {
  const all = [];
  let from = 0;
  while (true) {
    let q = client.from(table).select("*").range(from, from + pageSize - 1);
    if (orderCol) {
      q = q.order(orderCol, { ascending });
    }
    const { data, error } = await q;
    if (error) {
      throw new Error(`Gagal baca ${table}: ${error.message}`);
    }
    const batch = Array.isArray(data) ? data : [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

async function upsertInChunks(client, table, rows, onConflict, chunkSize = SUPABASE_UPSERT_CHUNK) {
  const validRows = (rows || []).filter((r) => r && r[onConflict]);
  const confirmedIds = [];
  for (let i = 0; i < validRows.length; i += chunkSize) {
    const chunk = validRows.slice(i, i + chunkSize);
    const { error } = await client
      .from(table)
      .upsert(chunk, { onConflict });
    if (error) {
      throw new Error(`Gagal simpan ${table}: ${error.message}`);
    }
    for (const r of chunk) {
      confirmedIds.push(r[onConflict]);
    }
  }
  return confirmedIds;
}

/**
 * Push seluruh antrean pending & hapus outbox ke Supabase secara berurutan per tabel.
 * Mengonfirmasi setiap tabel segera setelah berhasil agar tahan gangguan jaringan.
 */
export async function pushPendingToSupabase(
  client,
  {
    pendingTransactions = [],
    pendingStockLogs = [],
    pendingPriceHistoryLogs = [],
    pendingSetoranLogs = [],
    pendingPengeluaranLogs = [],
    pendingManualDebts = [],
    outboxItems = [],
    onConfirmed = {}
  } = {}
) {
  const summary = {
    transactions: 0,
    stockLogs: 0,
    priceHistory: 0,
    setoran: 0,
    pengeluaran: 0,
    manualDebts: 0,
    outboxDone: 0,
    totalPushed: 0
  };

  // 1. Transactions — lewati transaksi yang masih berstatus "pending_payment" (tetap lokal sampai dibayar)
  if (pendingTransactions.length > 0) {
    const rows = pendingTransactions
      .filter((t) => t?.client_tx_id && t.payment_status !== "pending_payment")
      .map(txToRow);
    if (rows.length > 0) {
      const ids = await upsertInChunks(client, "transactions", rows, "client_tx_id");
      summary.transactions = ids.length;
      if (ids.length > 0 && typeof onConfirmed.transactions === "function") {
        await onConfirmed.transactions(ids);
      }
    }
  }

  // 2. Price History
  if (pendingPriceHistoryLogs.length > 0) {
    const rows = pendingPriceHistoryLogs
      .filter((p) => p?.client_price_id && String(p.sku || "").trim())
      .map(priceToRow);
    const ids = await upsertInChunks(client, "price_history", rows, "client_price_id");
    summary.priceHistory = ids.length;
    if (ids.length > 0 && typeof onConfirmed.priceHistory === "function") {
      await onConfirmed.priceHistory(ids);
    }
  }

  // 3. Stock Logs
  if (pendingStockLogs.length > 0) {
    const rows = pendingStockLogs
      .filter((s) => s?.client_stock_id && Number(s.qty) > 0)
      .map(stockLogToRow);
    const ids = await upsertInChunks(client, "stock_logs", rows, "client_stock_id");
    summary.stockLogs = ids.length;
    if (ids.length > 0 && typeof onConfirmed.stockLogs === "function") {
      await onConfirmed.stockLogs(ids);
    }
  }

  // 4. Cashflow / Pengeluaran Logs
  if (pendingPengeluaranLogs.length > 0) {
    const rows = pendingPengeluaranLogs
      .filter((e) => e?.client_tx_id && Number(e.amount) > 0)
      .map(cashflowToRow);
    const ids = await upsertInChunks(client, "cashflow_logs", rows, "client_tx_id");
    summary.pengeluaran = ids.length;
    if (ids.length > 0 && typeof onConfirmed.pengeluaranLogs === "function") {
      await onConfirmed.pengeluaranLogs(ids);
    }
  }

  // 5. Setoran Tahu
  if (pendingSetoranLogs.length > 0) {
    const rows = pendingSetoranLogs
      .filter((s) => s?.client_setor_id)
      .map(setoranToRow);
    const ids = await upsertInChunks(client, "setoran_tahu", rows, "client_setor_id");
    summary.setoran = ids.length;
    if (ids.length > 0 && typeof onConfirmed.setoranLogs === "function") {
      await onConfirmed.setoranLogs(ids);
    }
  }

  // 6. Manual Debts
  if (pendingManualDebts.length > 0) {
    const rows = pendingManualDebts
      .filter((d) => d?.client_debt_id && Number(d.amount) > 0)
      .map(manualDebtToRow);
    const ids = await upsertInChunks(client, "manual_debts", rows, "client_debt_id");
    summary.manualDebts = ids.length;
    if (ids.length > 0 && typeof onConfirmed.manualDebts === "function") {
      await onConfirmed.manualDebts(ids);
    }
  }

  // 7. Generic Outbox (jalankan upsert dulu, lalu delete agar delete terakhir tidak pernah tertimpa upsert!)
  const sortedOutbox = [...(outboxItems || [])].sort((a, b) => {
    const rank = (o) => (o?.op === "delete" ? 1 : 0);
    return rank(a) - rank(b);
  });
  const completedKeys = [];
  for (const opItem of sortedOutbox) {
    if (!opItem || !opItem.table || !opItem.pk) continue;
    const pkCol = PK_BY_TABLE[opItem.table];
    if (!pkCol) {
      completedKeys.push(opItem.key);
      continue;
    }

    if (opItem.op === "delete") {
      const { error } = await client
        .from(opItem.table)
        .delete()
        .eq(pkCol, opItem.pk);
      if (error) {
        throw new Error(`Gagal hapus ${opItem.table}/${opItem.pk}: ${error.message}`);
      }
      completedKeys.push(opItem.key);
    } else if (opItem.op === "upsert" && opItem.payload) {
      let row = opItem.payload;
      if (opItem.table === "customer_orders") row = orderToRow(row);
      else if (opItem.table === "allocation_posts") row = allocationPostToRow(row);
      else if (opItem.table === "customer_meta") row = customerMetaToRow(row);
      else if (opItem.table === "daily_openings") row = dailyOpeningToRow(row);
      else if (opItem.table === "customer_aliases") {
        row = {
          lama: String(row.lama || "").trim(),
          resmi: String(row.resmi || "").trim(),
          catatan: String(row.catatan || "").trim(),
          updated_at: new Date().toISOString()
        };
      }
      const { error } = await client
        .from(opItem.table)
        .upsert(row, { onConflict: pkCol });
      if (error) {
        throw new Error(`Gagal sinkron ${opItem.table}: ${error.message}`);
      }
      completedKeys.push(opItem.key);
    } else {
      completedKeys.push(opItem.key);
    }
  }

  if (completedKeys.length > 0) {
    summary.outboxDone = completedKeys.length;
    if (typeof onConfirmed.outbox === "function") {
      await onConfirmed.outbox(completedKeys);
    }
  }

  summary.totalPushed =
    summary.transactions +
    summary.stockLogs +
    summary.priceHistory +
    summary.setoran +
    summary.pengeluaran +
    summary.manualDebts +
    summary.outboxDone;

  return summary;
}

/**
 * Tarik seluruh data & SQL Views real-time dari Supabase.
 */
export async function pullAllFromSupabase(client) {
  const [
    rawTransactions,
    rawPriceHistory,
    rawStockLogs,
    rawCashflow,
    rawSetoran,
    rawManualDebts,
    rawOrders,
    rawAliases,
    rawMeta,
    rawAllocPosts,
    rawOpenings,
    vDailyProfits,
    vStockSummary,
    vCustomerProfiles,
    vCustomerDebts
  ] = await Promise.all([
    fetchAllPaginated(client, "transactions", {
      orderCol: "tx_date",
      ascending: false
    }),
    fetchAllPaginated(client, "price_history", {
      orderCol: "effective_date",
      ascending: true
    }),
    fetchAllPaginated(client, "stock_logs", {
      orderCol: "stock_date",
      ascending: false
    }),
    fetchAllPaginated(client, "cashflow_logs", {
      orderCol: "expense_date",
      ascending: false
    }),
    fetchAllPaginated(client, "setoran_tahu", {
      orderCol: "setor_date",
      ascending: false
    }),
    fetchAllPaginated(client, "manual_debts", {
      orderCol: "debt_date",
      ascending: false
    }),
    fetchAllPaginated(client, "customer_orders", {
      orderCol: "pickup_date",
      ascending: true
    }),
    fetchAllPaginated(client, "customer_aliases"),
    fetchAllPaginated(client, "customer_meta"),
    fetchAllPaginated(client, "allocation_posts", {
      orderCol: "sort_order",
      ascending: true
    }),
    fetchAllPaginated(client, "daily_openings"),
    fetchAllPaginated(client, "v_daily_profits", {
      orderCol: "date",
      ascending: true
    }),
    fetchAllPaginated(client, "v_stock_summary", {
      orderCol: "order",
      ascending: true
    }),
    fetchAllPaginated(client, "v_customer_profiles", {
      orderCol: "no",
      ascending: true
    }),
    fetchAllPaginated(client, "v_customer_debts")
  ]);

  const customerProfiles = rawCustomerProfiles(vCustomerProfiles);
  const customers = Array.from(
    new Set([
      ...customerProfiles.map((c) => c.nama),
      ...rawManualDebts.map((d) => String(d.customer_name || "").trim())
    ].filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "id"));

  const topThr = customerProfiles.slice(0, 30).map((p, idx) => ({
    rank: idx + 1,
    nama: p.nama,
    omzet: p.totalOmzet,
    laba: p.kontribusiLaba,
    frekuensiHari: p.frekuensiHari,
    statusLoyalitas: p.statusLoyalitas
  }));

  return {
    transactions: rawTransactions.map(rowToTx),
    priceHistory: rawPriceHistory.map((r, i) => rowToPrice(r, i)),
    stockLogs: rawStockLogs.map(rowToStockLog),
    pengeluaranLogs: rawCashflow.map(rowToCashflow),
    setoranLogs: rawSetoran.map(rowToSetoran),
    manualDebts: rawManualDebts.map(rowToManualDebt),
    customerOrders: rawOrders.map(rowToOrder),
    aliases: rawAliases.map((a) => ({
      lama: String(a.lama || "").trim(),
      resmi: String(a.resmi || "").trim(),
      catatan: String(a.catatan || "").trim()
    })),
    customerMeta: rawMeta.map(rowToCustomerMeta),
    allocationPosts: rawAllocPosts.map((p, i) => rowToAllocationPost(p, i)),
    dailyOpenings: rawOpenings.map(rowToDailyOpening),
    dailyProfits: vDailyProfits.map(dailyProfitRowToLocal),
    stocks: vStockSummary.map((s, i) => stockSummaryRowToLocal(s, i)),
    customerProfiles,
    customers,
    topThr,
    debts: vCustomerDebts.map(customerDebtRowToLocal)
  };
}

function rawCustomerProfiles(rows) {
  return (rows || []).map((r, i) => customerProfileRowToLocal(r, i));
}

export function subscribeSupabaseRealtime(client, onChange) {
  const tables = [
    "transactions",
    "price_history",
    "stock_logs",
    "cashflow_logs",
    "setoran_tahu",
    "manual_debts",
    "customer_orders",
    "allocation_posts"
  ];
  let channel = client.channel("tpa-realtime-sync");
  for (const tbl of tables) {
    channel = channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: tbl },
      (payload) => {
        if (typeof onChange === "function") {
          onChange(tbl, payload);
        }
      }
    );
  }
  channel.subscribe();
  return channel;
}
