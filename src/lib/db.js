import Dexie from "dexie";
import {
  DEFAULT_PRODUCTS,
  sanitizeCatalogProducts,
  getTodayDateString
} from "./pricing.js";
import { DEFAULT_TAHU_SUPPLIERS } from "./setoran.js";

export const db = new Dexie("toko_pak_adam_db");

db.version(1).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  customers: "name",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  settings: "key"
});

db.version(2).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  settings: "key"
});

db.version(3)
  .stores({
    transactions:
      "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
    products: "name, jenis, order",
    customers: "name",
    customerProfiles: "nama, statusLoyalitas, totalOmzet",
    topThr: "rank, nama",
    localCustomers: "id, nama",
    aliases: "++id, lama, resmi",
    debts: "++id, nama, jenis",
    settings: "key"
  })
  .upgrade(async (tx) => {
    const orderMap = new Map(DEFAULT_PRODUCTS.map((p) => [p.name, p.order]));
    await tx
      .table("products")
      .toCollection()
      .modify((p) => {
        if (orderMap.has(p.name)) {
          p.order = orderMap.get(p.name);
        }
      });
  });

db.version(4).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  settings: "key"
});

db.version(5).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs: "client_setor_id, sync_status, setor_date, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(6).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(7).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  pengeluaranLogs:
    "client_tx_id, sync_status, expense_date, category, payment_method, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(8).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  priceHistory: "++id, sku, tanggalBerlaku, nota",
  priceHistoryLogs:
    "client_price_id, sync_status, tanggalBerlaku, sku, created_at",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  pengeluaranLogs:
    "client_tx_id, sync_status, expense_date, category, payment_method, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(9).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  priceHistory: "++id, sku, tanggalBerlaku, nota",
  priceHistoryLogs:
    "client_price_id, sync_status, tanggalBerlaku, sku, created_at",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  manualDebts:
    "client_debt_id, sync_status, debt_date, customer_name, created_at",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  pengeluaranLogs:
    "client_tx_id, sync_status, expense_date, category, payment_method, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(10).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  priceHistory: "++id, sku, tanggalBerlaku, nota",
  priceHistoryLogs:
    "client_price_id, sync_status, tanggalBerlaku, sku, created_at",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  manualDebts:
    "client_debt_id, sync_status, debt_date, customer_name, created_at",
  customerOrders: "id, status, pickup_date, customer_name, created_at",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  pengeluaranLogs:
    "client_tx_id, sync_status, expense_date, category, payment_method, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(11).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  priceHistory: "++id, sku, tanggalBerlaku, nota",
  priceHistoryLogs:
    "client_price_id, sync_status, tanggalBerlaku, sku, created_at",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  manualDebts:
    "client_debt_id, sync_status, debt_date, customer_name, created_at",
  customerOrders: "id, status, pickup_date, customer_name, created_at",
  dailyProfits: "date",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  pengeluaranLogs:
    "client_tx_id, sync_status, expense_date, category, payment_method, created_at",
  dailyOpenings: "date",
  settings: "key"
});

db.version(12).stores({
  transactions:
    "client_tx_id, sync_status, tx_date, category, customer_name, created_at",
  products: "name, jenis, order",
  priceHistory: "++id, sku, tanggalBerlaku, nota",
  priceHistoryLogs:
    "client_price_id, sync_status, tanggalBerlaku, sku, created_at",
  customers: "name",
  customerProfiles: "nama, statusLoyalitas, totalOmzet",
  topThr: "rank, nama",
  localCustomers: "id, nama",
  aliases: "++id, lama, resmi",
  debts: "++id, nama, jenis",
  manualDebts:
    "client_debt_id, sync_status, debt_date, customer_name, created_at",
  customerOrders: "id, status, pickup_date, customer_name, created_at",
  dailyProfits: "date",
  stocks: "name, jenis, order",
  stockLogs:
    "client_stock_id, sync_status, stock_date, item_name, status, created_at",
  setoranLogs:
    "client_setor_id, sync_status, setor_date, supplier_name, created_at",
  pengeluaranLogs:
    "client_tx_id, sync_status, expense_date, category, payment_method, created_at",
  dailyOpenings: "date",
  syncOutbox: "key, table, op, updated_at",
  settings: "key"
});

function toPlainData(val) {
  if (val === undefined || val === null) return val;
  return JSON.parse(JSON.stringify(val));
}

const DEFAULT_SETTINGS = {
  appsScriptUrl: "",
  syncKey: "",
  lastMasterSyncAt: null,
  stickyDate: getTodayDateString(),
  stickyDateLocked: true,
  theme: "dark",
  pelangganViewMode: "list",
  tahuSuppliers: DEFAULT_TAHU_SUPPLIERS
};

/**
 * Inisialisasi database lokal dan seed 9 SKU default jika tabel products masih kosong.
 */
export async function initDatabase() {
  const count = await db.products.count();
  if (count === 0) {
    await db.products.bulkPut(DEFAULT_PRODUCTS);
  }
}

export async function getProducts() {
  const rows = await db.products.toArray();
  return sanitizeCatalogProducts(rows);
}

export async function getPriceHistory() {
  const rows = await db.priceHistory.toArray();
  return rows.sort((a, b) =>
    String(a.tanggalBerlaku || "").localeCompare(String(b.tanggalBerlaku || ""))
  );
}

export async function replacePriceHistory(history) {
  if (!Array.isArray(history)) return;
  const clean = history
    .map((h) => ({
      rowNumber: Number(h.rowNumber) || 0,
      no: Number(h.no) || 0,
      tanggalBerlaku: String(h.tanggalBerlaku || "").trim(),
      sku: String(h.sku || "").trim(),
      satuan: String(h.satuan || "").trim(),
      jualRakBks: Math.round(Number(h.jualRakBks) || 0),
      jualButir: Math.round(Number(h.jualButir) || 0),
      modalRakBks: Math.round(Number(h.modalRakBks) || 0),
      modalButir: Number(h.modalButir) || 0,
      qtyRak: Number(h.qtyRak) || 0,
      nota: String(h.nota || "").trim(),
      keterangan: String(h.keterangan || "").trim()
    }))
    .filter((h) => h.sku && h.tanggalBerlaku && !h.sku.toLowerCase().includes("tahu"));

  await db.transaction("rw", db.priceHistory, async () => {
    await db.priceHistory.clear();
    if (clean.length > 0) {
      await db.priceHistory.bulkAdd(clean);
    }
  });
}

export async function getPriceHistoryLogs() {
  const rows = await db.priceHistoryLogs.toArray();
  return rows.sort((a, b) =>
    String(b.tanggalBerlaku || b.created_at || "").localeCompare(
      String(a.tanggalBerlaku || a.created_at || "")
    )
  );
}

export async function addPriceHistoryLog(entry) {
  await db.priceHistoryLogs.put(entry);
  return entry;
}

export async function deletePriceHistoryLog(clientPriceId) {
  await db.priceHistoryLogs.delete(clientPriceId);
}

export async function markPriceHistoryLogsSynced(
  clientPriceIds,
  syncedAt = new Date().toISOString()
) {
  if (!Array.isArray(clientPriceIds) || clientPriceIds.length === 0) return 0;
  const idSet = new Set(clientPriceIds);
  let count = 0;
  await db.transaction("rw", db.priceHistoryLogs, async () => {
    for (const id of idSet) {
      const existing = await db.priceHistoryLogs.get(id);
      if (existing && existing.sync_status !== "synced") {
        await db.priceHistoryLogs.update(id, {
          sync_status: "synced",
          synced_at: syncedAt,
          updated_at: syncedAt
        });
        count++;
      }
    }
  });
  return count;
}

export async function replaceProducts(products) {
  if (!Array.isArray(products) || products.length === 0) return;
  const normalized = sanitizeCatalogProducts(products).map(
    ({ isFixedTahu: _, ...rest }) => rest
  );
  await db.transaction("rw", db.products, async () => {
    await db.products.clear();
    await db.products.bulkPut(normalized);
  });
}

export async function getCustomers() {
  const rows = await db.customers.toArray();
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b, "id"));
}

export async function replaceCustomers(names) {
  if (!Array.isArray(names)) return;
  const unique = Array.from(
    new Set(names.map((n) => String(n || "").trim()).filter(Boolean))
  ).map((name) => ({ name }));
  await db.transaction("rw", db.customers, async () => {
    await db.customers.clear();
    if (unique.length > 0) {
      await db.customers.bulkPut(unique);
    }
  });
}

export async function getCustomerProfiles() {
  return db.customerProfiles.toArray();
}

export async function replaceCustomerProfiles(profiles) {
  if (!Array.isArray(profiles)) return;
  const clean = profiles
    .map((p, idx) => ({
      no: Number(p.no) || idx + 1,
      nama: String(p.nama || "").trim(),
      frekuensiHari: Number(p.frekuensiHari) || 0,
      totalTelur: Number(p.totalTelur) || 0,
      totalTahu: Number(p.totalTahu) || 0,
      infoHakBonus: String(p.infoHakBonus || "-").trim(),
      statusPemberianBonus: String(p.statusPemberianBonus || "-").trim(),
      totalOmzet: Number(p.totalOmzet) || 0,
      kontribusiLaba: Number(p.kontribusiLaba) || 0,
      terakhirBelanja: String(p.terakhirBelanja || "").trim(),
      statusLoyalitas: String(p.statusLoyalitas || "-").trim()
    }))
    .filter((p) => p.nama);

  await db.transaction("rw", db.customerProfiles, async () => {
    await db.customerProfiles.clear();
    if (clean.length > 0) {
      await db.customerProfiles.bulkPut(clean);
    }
  });
}

export async function getTopThr() {
  const rows = await db.topThr.toArray();
  return rows.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
}

export async function replaceTopThr(list) {
  if (!Array.isArray(list)) return;
  const clean = list
    .map((t, idx) => ({
      rank: Number(t.rank) || idx + 1,
      nama: String(t.nama || "").trim(),
      omzet: Number(t.omzet) || 0,
      laba: Number(t.laba) || 0,
      frekuensiHari: Number(t.frekuensiHari) || 0,
      statusLoyalitas: String(t.statusLoyalitas || "-").trim()
    }))
    .filter((t) => t.nama);

  await db.transaction("rw", db.topThr, async () => {
    await db.topThr.clear();
    if (clean.length > 0) {
      await db.topThr.bulkPut(clean);
    }
  });
}

export async function getLocalCustomers() {
  return db.localCustomers.toArray();
}

export async function upsertLocalCustomer(record) {
  const nama = String(record?.nama || "").trim();
  if (!nama) {
    throw new Error("Nama pelanggan wajib diisi.");
  }
  const id = String(record.id || nama.toLowerCase()).trim().toLowerCase();
  const now = new Date().toISOString();
  const existing = await db.localCustomers.get(id);
  const entry = {
    id,
    nama,
    aliasNote: String(record.aliasNote ?? existing?.aliasNote ?? "").trim(),
    whatsapp: String(record.whatsapp ?? existing?.whatsapp ?? "").trim(),
    bonusGivenLocal: Boolean(
      record.bonusGivenLocal ?? existing?.bonusGivenLocal ?? false
    ),
    createdAt: existing?.createdAt || record.createdAt || now,
    updatedAt: now
  };
  await db.localCustomers.put(entry);
  return entry;
}

export async function deleteLocalCustomer(id) {
  await db.localCustomers.delete(String(id || "").toLowerCase());
}

export async function getAliases() {
  return db.aliases.toArray();
}

export async function replaceAliases(aliases) {
  if (!Array.isArray(aliases)) return;
  const clean = aliases
    .map((a) => ({
      lama: String(a.lama || "").trim(),
      resmi: String(a.resmi || "").trim(),
      catatan: String(a.catatan || "").trim()
    }))
    .filter((a) => a.lama && a.resmi);
  await db.transaction("rw", db.aliases, async () => {
    await db.aliases.clear();
    if (clean.length > 0) {
      await db.aliases.bulkAdd(clean);
    }
  });
}

export async function upsertAlias(alias) {
  const lama = String(alias?.lama || "").trim();
  const resmi = String(alias?.resmi || "").trim();
  const catatan = String(alias?.catatan || "").trim();
  if (!lama || !resmi) {
    throw new Error("Nama alias dan nama resmi pelanggan wajib diisi.");
  }
  await db.transaction("rw", db.aliases, async () => {
    const matches = await db.aliases
      .filter((a) => String(a.lama || "").trim().toLowerCase() === lama.toLowerCase())
      .toArray();
    for (const m of matches) {
      await db.aliases.delete(m.id);
    }
    await db.aliases.add({ lama, resmi, catatan });
  });
  return { lama, resmi, catatan };
}

export async function deleteAliasByLama(lama) {
  const target = String(lama || "").trim().toLowerCase();
  if (!target) return;
  await db.transaction("rw", db.aliases, async () => {
    const matches = await db.aliases
      .filter((a) => String(a.lama || "").trim().toLowerCase() === target)
      .toArray();
    for (const m of matches) {
      await db.aliases.delete(m.id);
    }
  });
}

export async function getDebts() {
  return db.debts.toArray();
}

export async function replaceDebts(debts) {
  if (!Array.isArray(debts)) return;
  const clean = debts
    .map((d) => ({
      jenis: String(d.jenis || "Piutang Baru").trim(),
      tanggal: String(d.tanggal || "-").trim(),
      nama: String(d.nama || "").trim(),
      barang: String(d.barang || "-").trim(),
      kredit: Number(d.kredit) || 0,
      debit: Number(d.debit) || 0,
      sisa: Number(d.sisa) || 0,
      status: String(d.status || "").trim()
    }))
    .filter((d) => d.nama && d.sisa > 0);

  await db.transaction("rw", db.debts, async () => {
    await db.debts.clear();
    if (clean.length > 0) {
      await db.debts.bulkAdd(clean);
    }
  });
}

export async function getStocks() {
  const rows = await db.stocks.toArray();
  return rows.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

export async function replaceStocks(stocks) {
  if (!Array.isArray(stocks)) return;
  const clean = stocks
    .map((s, idx) => ({
      name: String(s.name || "").trim(),
      jenis: String(s.jenis || (String(s.name || "").toLowerCase().includes("tahu") ? "Tahu" : "Telur")).trim(),
      unit: String(s.unit || (String(s.name || "").toLowerCase().includes("tahu") ? "Bungkus" : "Butir")).trim(),
      masuk: Number(s.masuk) || 0,
      keluarNonJual: Number(s.keluarNonJual) || 0,
      terjualKasir: Number(s.terjualKasir) || 0,
      sisa: Number(s.sisa) || 0,
      order: Number(s.order) || idx + 1
    }))
    .filter((s) => s.name);

  await db.transaction("rw", db.stocks, async () => {
    await db.stocks.clear();
    if (clean.length > 0) {
      await db.stocks.bulkPut(clean);
    }
  });
}

export async function getStockLogs() {
  const rows = await db.stockLogs.toArray();
  return rows.sort((a, b) =>
    String(b.created_at || b.stock_date || "").localeCompare(
      String(a.created_at || a.stock_date || "")
    )
  );
}

export async function addStockLog(entry) {
  await db.stockLogs.put(entry);
  return entry;
}

export async function updateStockLog(clientStockId, updatedEntry) {
  await db.stockLogs.put({
    ...updatedEntry,
    client_stock_id: clientStockId,
    updated_at: new Date().toISOString()
  });
}

export async function deleteStockLog(clientStockId) {
  await db.stockLogs.delete(clientStockId);
}

export async function markStockLogsSynced(
  clientStockIds,
  syncedAt = new Date().toISOString()
) {
  if (!Array.isArray(clientStockIds) || clientStockIds.length === 0) return 0;
  const idSet = new Set(clientStockIds);
  let count = 0;
  await db.transaction("rw", db.stockLogs, async () => {
    for (const id of idSet) {
      const existing = await db.stockLogs.get(id);
      if (existing && existing.sync_status !== "synced") {
        await db.stockLogs.update(id, {
          sync_status: "synced",
          synced_at: syncedAt,
          updated_at: syncedAt
        });
        count++;
      }
    }
  });
  return count;
}

export async function replaceSyncedStockLogs(remoteLogs) {
  if (!Array.isArray(remoteLogs)) return;
  const nowIso = new Date().toISOString();
  const clean = remoteLogs
    .map((l, idx) => ({
      client_stock_id:
        String(l.client_stock_id || "").trim() ||
        `sheet-${String(l.jenis || "stok").toLowerCase()}-${l.stock_date || "d"}-${idx + 1}`,
      stock_date: String(l.stock_date || "").trim(),
      item_name: String(l.item_name || "").trim(),
      jenis:
        String(l.jenis || "").trim() ||
        (String(l.item_name || "").toLowerCase().includes("tahu")
          ? "Tahu"
          : "Telur"),
      qty: Math.round(Number(l.qty) || 0),
      unit:
        String(l.unit || "").trim() ||
        (String(l.item_name || "").toLowerCase().includes("tahu")
          ? "Bungkus"
          : "Butir"),
      status: l.status === "Keluar" ? "Keluar" : "Masuk",
      note: String(l.note || "").trim(),
      created_by_email: String(l.created_by_email || "").trim(),
      created_by_name: String(l.created_by_name || "").trim(),
      sync_status: "synced",
      created_at: String(l.created_at || l.stock_date || nowIso),
      updated_at: nowIso,
      synced_at: nowIso
    }))
    .filter((l) => l.item_name && l.qty > 0);

  await db.transaction("rw", db.stockLogs, async () => {
    await db.stockLogs.where("sync_status").equals("synced").delete();
    if (clean.length > 0) {
      await db.stockLogs.bulkPut(clean);
    }
  });
}

export async function addTransaction(tx) {
  await db.transactions.put(tx);
  return tx;
}

export async function updateTransaction(clientTxId, updatedTx) {
  await db.transactions.put({
    ...updatedTx,
    client_tx_id: clientTxId,
    updated_at: new Date().toISOString()
  });
}

export async function bulkUpdateTransactions(txList) {
  if (!Array.isArray(txList) || txList.length === 0) return 0;
  await db.transaction("rw", db.transactions, async () => {
    await db.transactions.bulkPut(txList);
  });
  return txList.length;
}

export async function deleteTransaction(clientTxId) {
  await db.transactions.delete(clientTxId);
}

function compareTxByDateDesc(a, b) {
  const dateCmp = String(b?.tx_date || "").localeCompare(String(a?.tx_date || ""));
  if (dateCmp !== 0) return dateCmp;
  const timeCmp = String(b?.synced_at || b?.created_at || "").localeCompare(
    String(a?.synced_at || a?.created_at || "")
  );
  if (timeCmp !== 0) return timeCmp;
  return String(b?.client_tx_id || "").localeCompare(String(a?.client_tx_id || ""));
}

export async function getAllTransactions() {
  const rows = await db.transactions.toArray();
  return rows.sort(compareTxByDateDesc);
}

export async function getPendingTransactions() {
  const rows = await db.transactions
    .where("sync_status")
    .equals("pending")
    .toArray();
  // Urutkan kronologis terlama dulu agar nomor urut di Sheets rapi
  return rows.sort((a, b) =>
    String(a.created_at || "").localeCompare(String(b.created_at || ""))
  );
}

export async function getSyncedTransactions() {
  const rows = await db.transactions
    .where("sync_status")
    .equals("synced")
    .toArray();
  return rows.sort(compareTxByDateDesc);
}

export async function markTransactionsSynced(clientTxIds, syncedAt = new Date().toISOString()) {
  if (!Array.isArray(clientTxIds) || clientTxIds.length === 0) return 0;
  const idSet = new Set(clientTxIds);
  let count = 0;
  await db.transaction("rw", db.transactions, async () => {
    for (const id of idSet) {
      const existing = await db.transactions.get(id);
      if (existing && existing.sync_status !== "synced") {
        await db.transactions.update(id, {
          sync_status: "synced",
          synced_at: syncedAt,
          updated_at: syncedAt
        });
        count++;
      }
    }
  });
  return count;
}

export async function clearPendingTransactions() {
  return db.transactions.where("sync_status").equals("pending").delete();
}

export async function clearSyncedTransactions() {
  return db.transactions.where("sync_status").equals("synced").delete();
}

export async function enqueueOutboxOp(table, pkValue, op = "delete", payload = null) {
  const cleanTable = String(table || "").trim();
  const cleanId = String(pkValue || "").trim();
  if (!cleanTable || !cleanId) return null;
  const key = `${cleanTable}:${cleanId}`;
  const entry = {
    key,
    table: cleanTable,
    pk: cleanId,
    op,
    payload: payload ? toPlainData(payload) : null,
    updated_at: new Date().toISOString()
  };
  await db.transaction("rw", db.syncOutbox, async () => {
    // Bersihkan kunci format lama (${table}:${op}:${pk}) jika masih tersisa agar tidak terjadi zombie record
    await db.syncOutbox.delete(`${cleanTable}:upsert:${cleanId}`);
    await db.syncOutbox.delete(`${cleanTable}:delete:${cleanId}`);
    await db.syncOutbox.put(entry);
  });
  return entry;
}

export async function getSyncOutbox() {
  const all = await db.syncOutbox.toArray();
  // Deduplikasi per (table, pk) dengan menjaga timestamp terbaru
  const latestMap = new Map();
  for (const item of all) {
    if (!item || !item.table || !item.pk) continue;
    const mapKey = `${item.table}:${item.pk}`;
    const prev = latestMap.get(mapKey);
    if (!prev || String(item.updated_at || "") >= String(prev.updated_at || "")) {
      latestMap.set(mapKey, item);
    }
  }
  return Array.from(latestMap.values());
}

export async function removeSyncOutboxKeys(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return;
  await db.syncOutbox.bulkDelete(keys);
}

export async function replaceSyncedTransactions(remoteTxs, deletedIds = new Set()) {
  if (!Array.isArray(remoteTxs)) return;
  const filtered = remoteTxs.filter(
    (t) => t && t.client_tx_id && !deletedIds.has(t.client_tx_id)
  );
  await db.transaction("rw", db.transactions, async () => {
    const pendingRows = await db.transactions
      .where("sync_status")
      .equals("pending")
      .toArray();
    const pendingIds = new Set(pendingRows.map((p) => p.client_tx_id));
    await db.transactions.where("sync_status").equals("synced").delete();
    const toPut = filtered.filter((t) => !pendingIds.has(t.client_tx_id));
    if (toPut.length > 0) {
      await db.transactions.bulkPut(toPut);
    }
  });
}

export async function replaceSyncedManualDebts(remoteDebts, deletedIds = new Set()) {
  if (!Array.isArray(remoteDebts)) return;
  const filtered = remoteDebts.filter(
    (d) => d && d.client_debt_id && !deletedIds.has(d.client_debt_id)
  );
  await db.transaction("rw", db.manualDebts, async () => {
    const pendingRows = await db.manualDebts
      .where("sync_status")
      .equals("pending")
      .toArray();
    const pendingIds = new Set(pendingRows.map((p) => p.client_debt_id));
    await db.manualDebts.where("sync_status").equals("synced").delete();
    const toPut = filtered.filter((d) => !pendingIds.has(d.client_debt_id));
    if (toPut.length > 0) {
      await db.manualDebts.bulkPut(toPut);
    }
  });
}

export async function replaceAllCustomerOrders(remoteOrders, outboxItems = []) {
  if (!Array.isArray(remoteOrders)) return;
  const deletedIds = new Set(
    outboxItems
      .filter((o) => o.table === "customer_orders" && o.op === "delete")
      .map((o) => o.pk)
  );
  const pendingUpserts = outboxItems
    .filter((o) => o.table === "customer_orders" && o.op === "upsert" && o.payload)
    .map((o) => o.payload);
  const pendingIds = new Set(pendingUpserts.map((p) => p.id));

  await db.transaction("rw", db.customerOrders, async () => {
    await db.customerOrders.clear();
    const clean = remoteOrders.filter(
      (o) => o && o.id && !deletedIds.has(o.id) && !pendingIds.has(o.id)
    );
    const merged = [...clean, ...pendingUpserts];
    if (merged.length > 0) {
      await db.customerOrders.bulkPut(toPlainData(merged));
    }
  });
}

export async function mergeRemoteCustomerMeta(remoteMeta = [], outboxItems = []) {
  if (!Array.isArray(remoteMeta)) return;
  const dirtyIds = new Set(
    outboxItems
      .filter((o) => o.table === "customer_meta")
      .map((o) => String(o.pk || "").toLowerCase())
  );
  await db.transaction("rw", db.localCustomers, async () => {
    for (const meta of remoteMeta) {
      if (!meta || !meta.id) continue;
      if (dirtyIds.has(String(meta.id).toLowerCase())) continue;
      const existing = await db.localCustomers.get(meta.id);
      await db.localCustomers.put({
        ...existing,
        ...meta
      });
    }
  });
}

export async function mergeRemoteDailyOpenings(remoteOpenings = [], outboxItems = []) {
  if (!Array.isArray(remoteOpenings)) return;
  const dirtyDates = new Set(
    outboxItems
      .filter((o) => o.table === "daily_openings")
      .map((o) => o.pk)
  );
  await db.transaction("rw", db.dailyOpenings, async () => {
    for (const o of remoteOpenings) {
      if (!o || !o.date || dirtyDates.has(o.date)) continue;
      await db.dailyOpenings.put(toPlainData(o));
    }
  });
}

export async function getDailyOpening(dateStr) {
  const rec = await db.dailyOpenings.get(dateStr);
  if (!rec) {
    return { date: dateStr, suppliers: {} };
  }
  const suppliers = { ...(rec.suppliers || {}) };
  // Kompatibilitas mundur dengan v5 yang menyimpan tahuDibawa di root
  if (!rec.suppliers && Number(rec.tahuDibawa) > 0) {
    suppliers.Anny = { dibawa: Number(rec.tahuDibawa) || 0, pulang: 0 };
  }
  return { ...rec, suppliers };
}

export async function saveDailyOpening(dateStr, dataOrSupplierName, supplierData = null) {
  const existing = await getDailyOpening(dateStr);
  const suppliers = { ...(existing.suppliers || {}) };

  if (typeof dataOrSupplierName === "string") {
    const sup = String(dataOrSupplierName || "Anny").trim() || "Anny";
    const cur = suppliers[sup] || { dibawa: 0, pulang: 0 };
    suppliers[sup] = {
      dibawa:
        supplierData?.dibawa !== undefined
          ? Math.max(0, Math.round(Number(supplierData.dibawa) || 0))
          : cur.dibawa,
      pulang:
        supplierData?.pulang !== undefined
          ? Math.max(0, Math.round(Number(supplierData.pulang) || 0))
          : cur.pulang
    };
  } else if (dataOrSupplierName && typeof dataOrSupplierName === "object") {
    const cur = suppliers.Anny || { dibawa: 0, pulang: 0 };
    suppliers.Anny = {
      dibawa:
        dataOrSupplierName.tahuDibawa !== undefined
          ? Math.max(0, Math.round(Number(dataOrSupplierName.tahuDibawa) || 0))
          : cur.dibawa,
      pulang: cur.pulang
    };
  }

  const next = toPlainData({
    date: dateStr,
    suppliers,
    updatedAt: new Date().toISOString()
  });
  await db.dailyOpenings.put(next);
  return next;
}

export async function getSetoranLogs() {
  const rows = await db.setoranLogs.toArray();
  return rows.sort((a, b) =>
    String(b.setor_date || b.created_at || "").localeCompare(
      String(a.setor_date || a.created_at || "")
    )
  );
}

export async function addSetoranLog(entry) {
  const clean = toPlainData(entry);
  await db.setoranLogs.put(clean);
  return clean;
}

export async function updateSetoranLog(clientSetorId, updatedEntry) {
  const clean = toPlainData({
    ...updatedEntry,
    client_setor_id: clientSetorId,
    updated_at: new Date().toISOString()
  });
  await db.setoranLogs.put(clean);
}

export async function deleteSetoranLog(clientSetorId) {
  await db.setoranLogs.delete(clientSetorId);
}

export async function markSetoranLogsSynced(
  clientSetorIds,
  syncedAt = new Date().toISOString()
) {
  if (!Array.isArray(clientSetorIds) || clientSetorIds.length === 0) return 0;
  const idSet = new Set(clientSetorIds);
  let count = 0;
  await db.transaction("rw", db.setoranLogs, async () => {
    for (const id of idSet) {
      const existing = await db.setoranLogs.get(id);
      if (existing && existing.sync_status !== "synced") {
        await db.setoranLogs.update(id, {
          sync_status: "synced",
          synced_at: syncedAt,
          updated_at: syncedAt
        });
        count++;
      }
    }
  });
  return count;
}

export async function replaceSyncedSetoranLogs(remoteLogs) {
  if (!Array.isArray(remoteLogs)) return;
  const nowIso = new Date().toISOString();
  const clean = remoteLogs
    .map((l, idx) => ({
      client_setor_id:
        String(l.client_setor_id || "").trim() ||
        `sheet-setor-${l.setor_date || "d"}-${idx + 1}`,
      setor_date: String(l.setor_date || "").trim(),
      supplier_name: String(l.supplier_name || "Anny").trim() || "Anny",
      tahu_dibawa: Math.round(Number(l.tahu_dibawa) || 0),
      tahu_pulang: Math.round(Number(l.tahu_pulang) || 0),
      tahu_terjual: Math.round(Number(l.tahu_terjual) || 0),
      kasir_terjual: Math.round(Number(l.kasir_terjual) || 0),
      modal_kotor: Math.round(Number(l.modal_kotor) || 0),
      gaji_antar: Math.round(Number(l.gaji_antar) || 0),
      celengan: Math.round(Number(l.celengan) || 0),
      total_setor: Math.round(Number(l.total_setor) || 0),
      note: String(l.note || "").trim(),
      created_by_email: String(l.created_by_email || "").trim(),
      created_by_name: String(l.created_by_name || "").trim(),
      sync_status: "synced",
      created_at: String(l.created_at || l.setor_date || nowIso),
      updated_at: nowIso,
      synced_at: nowIso
    }))
    .filter((l) => l.setor_date);

  await db.transaction("rw", db.setoranLogs, async () => {
    await db.setoranLogs.where("sync_status").equals("synced").delete();
    if (clean.length > 0) {
      await db.setoranLogs.bulkPut(clean);
    }
  });
}

export async function getPengeluaranLogs() {
  const rows = await db.pengeluaranLogs.toArray();
  return rows.sort((a, b) =>
    String(b.expense_date || b.created_at || "").localeCompare(
      String(a.expense_date || a.created_at || "")
    )
  );
}

export async function addPengeluaranLog(entry) {
  await db.pengeluaranLogs.put(entry);
  return entry;
}

export async function updatePengeluaranLog(clientTxId, updatedEntry) {
  await db.pengeluaranLogs.put({
    ...updatedEntry,
    client_tx_id: clientTxId,
    updated_at: new Date().toISOString()
  });
}

export async function deletePengeluaranLog(clientTxId) {
  await db.pengeluaranLogs.delete(clientTxId);
}

export async function markPengeluaranLogsSynced(
  clientTxIds,
  syncedAt = new Date().toISOString()
) {
  if (!Array.isArray(clientTxIds) || clientTxIds.length === 0) return 0;
  const idSet = new Set(clientTxIds);
  let count = 0;
  await db.transaction("rw", db.pengeluaranLogs, async () => {
    for (const id of idSet) {
      const existing = await db.pengeluaranLogs.get(id);
      if (existing && existing.sync_status !== "synced") {
        await db.pengeluaranLogs.update(id, {
          sync_status: "synced",
          synced_at: syncedAt,
          updated_at: syncedAt
        });
        count++;
      }
    }
  });
  return count;
}

export async function replaceSyncedPengeluaranLogs(remoteLogs) {
  if (!Array.isArray(remoteLogs)) return;
  const nowIso = new Date().toISOString();
  const clean = remoteLogs
    .map((l, idx) => ({
      client_tx_id:
        String(l.client_tx_id || "").trim() ||
        `sheet-exp-${l.expense_date || "d"}-${idx + 1}`,
      expense_date: String(l.expense_date || "").trim(),
      category: String(l.category || "Operasional Lain").trim(),
      item: String(l.item || "-").trim(),
      tipe: "Keluar",
      amount: Math.round(Number(l.amount) || 0),
      payment_method: String(l.payment_method || "Tunai").trim(),
      note: String(l.note || "").trim(),
      keterangan_sheet: String(l.keterangan_sheet || "").trim(),
      created_by_email: String(l.created_by_email || "").trim(),
      created_by_name: String(l.created_by_name || "").trim(),
      sync_status: "synced",
      created_at: String(l.created_at || l.expense_date || nowIso),
      updated_at: nowIso,
      synced_at: nowIso
    }))
    .filter((l) => l.expense_date && l.amount > 0);

  await db.transaction("rw", db.pengeluaranLogs, async () => {
    await db.pengeluaranLogs.where("sync_status").equals("synced").delete();
    if (clean.length > 0) {
      await db.pengeluaranLogs.bulkPut(clean);
    }
  });
}

export async function getManualDebts() {
  const rows = await db.manualDebts.toArray();
  return rows.sort((a, b) =>
    String(b.created_at || b.debt_date || "").localeCompare(
      String(a.created_at || a.debt_date || "")
    )
  );
}

export async function addManualDebt(entry) {
  const clean = toPlainData(entry);
  await db.manualDebts.put(clean);
  return clean;
}

export async function deleteManualDebt(clientDebtId) {
  await db.manualDebts.delete(clientDebtId);
}

export async function markManualDebtsSynced(
  clientDebtIds,
  syncedAt = new Date().toISOString()
) {
  if (!Array.isArray(clientDebtIds) || clientDebtIds.length === 0) return 0;
  const idSet = new Set(clientDebtIds);
  let count = 0;
  await db.transaction("rw", db.manualDebts, async () => {
    for (const id of idSet) {
      const existing = await db.manualDebts.get(id);
      if (existing && existing.sync_status !== "synced") {
        await db.manualDebts.update(id, {
          sync_status: "synced",
          synced_at: syncedAt,
          updated_at: syncedAt
        });
        count++;
      }
    }
  });
  return count;
}

export async function getCustomerOrders() {
  const rows = await db.customerOrders.toArray();
  return rows.sort((a, b) =>
    String(a.pickup_date || "").localeCompare(String(b.pickup_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || ""))
  );
}

export async function addCustomerOrder(order) {
  const clean = toPlainData(order);
  await db.customerOrders.put(clean);
  return clean;
}

export async function updateCustomerOrder(id, patch) {
  const existing = await db.customerOrders.get(id);
  if (!existing) return null;
  const next = toPlainData({
    ...existing,
    ...patch,
    id,
    updated_at: new Date().toISOString()
  });
  await db.customerOrders.put(next);
  return next;
}

export async function deleteCustomerOrder(id) {
  await db.customerOrders.delete(id);
}

export async function getDailyProfits() {
  const rows = await db.dailyProfits.toArray();
  return rows.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
}

export async function replaceDailyProfits(rows) {
  if (!Array.isArray(rows)) return;
  const clean = rows
    .map((r) => ({
      date: String(r?.date || "").trim(),
      omzet: Math.round(Number(r?.omzet) || 0),
      labaTelur: Math.round((Number(r?.labaTelur) || 0) * 100) / 100,
      labaTahu: Math.round((Number(r?.labaTahu) || 0) * 100) / 100,
      labaTotal: Math.round((Number(r?.labaTotal) || 0) * 100) / 100,
      telurButir: Math.round(Number(r?.telurButir) || 0),
      tahuBks: Math.round(Number(r?.tahuBks) || 0),
      txCount: Math.round(Number(r?.txCount) || 0)
    }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));

  await db.transaction("rw", db.dailyProfits, async () => {
    await db.dailyProfits.clear();
    if (clean.length > 0) {
      await db.dailyProfits.bulkPut(clean);
    }
  });
}

export async function getSettings() {
  const rows = await db.settings.toArray();
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    merged[row.key] = row.value;
  }
  return merged;
}

export async function saveSettings(partial) {
  const entries = Object.entries(partial || {}).map(([key, value]) => ({
    key,
    value: toPlainData(value)
  }));
  await db.settings.bulkPut(entries);
  return getSettings();
}

export async function exportBackup({ includeSecret = false } = {}) {
  const [
    transactions,
    products,
    priceHistory,
    priceHistoryLogs,
    customers,
    customerProfiles,
    topThr,
    localCustomers,
    aliases,
    debts,
    manualDebts,
    stocks,
    stockLogs,
    setoranLogs,
    pengeluaranLogs,
    customerOrders,
    dailyProfits,
    dailyOpenings,
    syncOutbox,
    settings
  ] = await Promise.all([
    db.transactions.toArray(),
    db.products.toArray(),
    db.priceHistory.toArray(),
    db.priceHistoryLogs.toArray(),
    db.customers.toArray(),
    db.customerProfiles.toArray(),
    db.topThr.toArray(),
    db.localCustomers.toArray(),
    db.aliases.toArray(),
    db.debts.toArray(),
    db.manualDebts.toArray(),
    db.stocks.toArray(),
    db.stockLogs.toArray(),
    db.setoranLogs.toArray(),
    db.pengeluaranLogs.toArray(),
    db.customerOrders.toArray(),
    db.dailyProfits.toArray(),
    db.dailyOpenings.toArray(),
    db.syncOutbox.toArray(),
    getSettings()
  ]);

  const safeSettings = { ...settings };
  if (!includeSecret) {
    delete safeSettings.syncKey;
  }

  return {
    app: "toko_pak_adam_pwa",
    version: 7,
    exported_at: new Date().toISOString(),
    transactions,
    products,
    priceHistory,
    priceHistoryLogs,
    customers: customers.map((c) => c.name),
    customerProfiles,
    topThr,
    localCustomers,
    aliases,
    debts,
    manualDebts,
    stocks,
    stockLogs,
    setoranLogs,
    pengeluaranLogs,
    customerOrders,
    dailyProfits,
    dailyOpenings,
    syncOutbox,
    settings: safeSettings
  };
}

export async function importBackup(backupData) {
  if (!backupData || typeof backupData !== "object") {
    throw new Error("Format file backup JSON tidak valid.");
  }

  const incomingTx = Array.isArray(backupData.transactions)
    ? backupData.transactions
    : [];

  let addedTransactions = 0;
  let skippedDuplicates = 0;

  await db.transaction("rw", db.transactions, async () => {
    const existingKeys = new Set(await db.transactions.toCollection().primaryKeys());
    const toInsert = [];

    for (const tx of incomingTx) {
      if (!tx || !tx.client_tx_id) continue;
      if (existingKeys.has(tx.client_tx_id)) {
        skippedDuplicates++;
        continue;
      }
      existingKeys.add(tx.client_tx_id);
      toInsert.push({
        ...tx,
        sync_status: tx.sync_status === "synced" ? "synced" : "pending"
      });
    }

    if (toInsert.length > 0) {
      await db.transactions.bulkAdd(toInsert);
      addedTransactions = toInsert.length;
    }
  });

  if (Array.isArray(backupData.products) && backupData.products.length > 0) {
    await replaceProducts(backupData.products);
  }
  if (Array.isArray(backupData.priceHistory) && backupData.priceHistory.length > 0) {
    await replacePriceHistory(backupData.priceHistory);
  }
  if (Array.isArray(backupData.priceHistoryLogs) && backupData.priceHistoryLogs.length > 0) {
    await db.transaction("rw", db.priceHistoryLogs, async () => {
      const existingKeys = new Set(
        await db.priceHistoryLogs.toCollection().primaryKeys()
      );
      const toAdd = [];
      for (const l of backupData.priceHistoryLogs) {
        if (!l || !l.client_price_id || existingKeys.has(l.client_price_id)) {
          continue;
        }
        existingKeys.add(l.client_price_id);
        toAdd.push({
          ...l,
          sync_status: l.sync_status === "synced" ? "synced" : "pending"
        });
      }
      if (toAdd.length > 0) {
        await db.priceHistoryLogs.bulkAdd(toAdd);
      }
    });
  }
  if (Array.isArray(backupData.customers) && backupData.customers.length > 0) {
    await replaceCustomers(backupData.customers);
  }
  if (Array.isArray(backupData.customerProfiles) && backupData.customerProfiles.length > 0) {
    await replaceCustomerProfiles(backupData.customerProfiles);
  }
  if (Array.isArray(backupData.topThr) && backupData.topThr.length > 0) {
    await replaceTopThr(backupData.topThr);
  }
  if (Array.isArray(backupData.localCustomers) && backupData.localCustomers.length > 0) {
    for (const lc of backupData.localCustomers) {
      if (lc && lc.nama) {
        await upsertLocalCustomer(lc);
      }
    }
  }
  if (Array.isArray(backupData.aliases) && backupData.aliases.length > 0) {
    await replaceAliases(backupData.aliases);
  }
  if (Array.isArray(backupData.debts) && backupData.debts.length > 0) {
    await replaceDebts(backupData.debts);
  }
  if (Array.isArray(backupData.stocks) && backupData.stocks.length > 0) {
    await replaceStocks(backupData.stocks);
  }
  if (Array.isArray(backupData.stockLogs) && backupData.stockLogs.length > 0) {
    await db.transaction("rw", db.stockLogs, async () => {
      const existingKeys = new Set(
        await db.stockLogs.toCollection().primaryKeys()
      );
      const toAdd = [];
      for (const l of backupData.stockLogs) {
        if (!l || !l.client_stock_id || existingKeys.has(l.client_stock_id)) {
          continue;
        }
        existingKeys.add(l.client_stock_id);
        toAdd.push({
          ...l,
          sync_status: l.sync_status === "synced" ? "synced" : "pending"
        });
      }
      if (toAdd.length > 0) {
        await db.stockLogs.bulkAdd(toAdd);
      }
    });
  }
  if (Array.isArray(backupData.setoranLogs) && backupData.setoranLogs.length > 0) {
    await db.transaction("rw", db.setoranLogs, async () => {
      const existingKeys = new Set(
        await db.setoranLogs.toCollection().primaryKeys()
      );
      const toAdd = [];
      for (const l of backupData.setoranLogs) {
        if (!l || !l.client_setor_id || existingKeys.has(l.client_setor_id)) {
          continue;
        }
        existingKeys.add(l.client_setor_id);
        toAdd.push({
          ...l,
          sync_status: l.sync_status === "synced" ? "synced" : "pending"
        });
      }
      if (toAdd.length > 0) {
        await db.setoranLogs.bulkAdd(toAdd);
      }
    });
  }
  if (Array.isArray(backupData.pengeluaranLogs) && backupData.pengeluaranLogs.length > 0) {
    await db.transaction("rw", db.pengeluaranLogs, async () => {
      const existingKeys = new Set(
        await db.pengeluaranLogs.toCollection().primaryKeys()
      );
      const toAdd = [];
      for (const l of backupData.pengeluaranLogs) {
        if (!l || !l.client_tx_id || existingKeys.has(l.client_tx_id)) {
          continue;
        }
        existingKeys.add(l.client_tx_id);
        toAdd.push({
          ...l,
          sync_status: l.sync_status === "synced" ? "synced" : "pending"
        });
      }
      if (toAdd.length > 0) {
        await db.pengeluaranLogs.bulkAdd(toAdd);
      }
    });
  }
  if (Array.isArray(backupData.dailyOpenings) && backupData.dailyOpenings.length > 0) {
    await db.dailyOpenings.bulkPut(backupData.dailyOpenings);
  }
  if (Array.isArray(backupData.customerOrders) && backupData.customerOrders.length > 0) {
    await db.customerOrders.bulkPut(toPlainData(backupData.customerOrders));
  }
  if (Array.isArray(backupData.manualDebts) && backupData.manualDebts.length > 0) {
    await db.manualDebts.bulkPut(toPlainData(backupData.manualDebts));
  }
  if (Array.isArray(backupData.dailyProfits) && backupData.dailyProfits.length > 0) {
    await db.dailyProfits.bulkPut(toPlainData(backupData.dailyProfits));
  }
  if (Array.isArray(backupData.syncOutbox) && backupData.syncOutbox.length > 0) {
    await db.syncOutbox.bulkPut(toPlainData(backupData.syncOutbox));
  }

  if (backupData.settings && typeof backupData.settings === "object") {
    const current = await getSettings();
    const patch = {};
    if (!current.appsScriptUrl && backupData.settings.appsScriptUrl) {
      patch.appsScriptUrl = backupData.settings.appsScriptUrl;
    }
    if (!current.syncKey && backupData.settings.syncKey) {
      patch.syncKey = backupData.settings.syncKey;
    }
    if (Object.keys(patch).length > 0) {
      await saveSettings(patch);
    }
  }

  return {
    addedTransactions,
    skippedDuplicates
  };
}
