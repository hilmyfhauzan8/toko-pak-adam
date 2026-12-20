import Dexie from "dexie";
import { DEFAULT_PRODUCTS, getTodayDateString } from "./pricing.js";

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

const DEFAULT_SETTINGS = {
  appsScriptUrl: "",
  syncKey: "",
  lastMasterSyncAt: null,
  stickyDate: getTodayDateString(),
  stickyDateLocked: true,
  theme: "dark"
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
  return rows.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

export async function replaceProducts(products) {
  if (!Array.isArray(products) || products.length === 0) return;
  const orderMap = new Map(DEFAULT_PRODUCTS.map((p) => [p.name, p.order]));
  const normalized = products.map((p, idx) => ({
    name: String(p.name || "").trim(),
    jualRakBks: Number(p.jualRakBks) || 0,
    jualButir: Number(p.jualButir) || 0,
    modalRakBks: Number(p.modalRakBks) || 0,
    modalButir: Number(p.modalButir) || 0,
    jenis:
      p.jenis === "Tahu" || String(p.name).toLowerCase().includes("tahu")
        ? "Tahu"
        : "Telur",
    order: orderMap.get(String(p.name || "").trim()) ?? 10 + idx
  }));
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

export async function deleteTransaction(clientTxId) {
  await db.transactions.delete(clientTxId);
}

export async function getAllTransactions() {
  const rows = await db.transactions.toArray();
  return rows.sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || ""))
  );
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
  return rows.sort((a, b) =>
    String(b.synced_at || b.created_at || "").localeCompare(
      String(a.synced_at || a.created_at || "")
    )
  );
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

export async function clearSyncedTransactions() {
  return db.transactions.where("sync_status").equals("synced").delete();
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
  const entries = Object.entries(partial).map(([key, value]) => ({
    key,
    value
  }));
  await db.settings.bulkPut(entries);
  return getSettings();
}

export async function exportBackup({ includeSecret = false } = {}) {
  const [transactions, products, customers, aliases, debts, settings] =
    await Promise.all([
      db.transactions.toArray(),
      db.products.toArray(),
      db.customers.toArray(),
      db.aliases.toArray(),
      db.debts.toArray(),
      getSettings()
    ]);

  const safeSettings = { ...settings };
  if (!includeSecret) {
    delete safeSettings.syncKey;
  }

  return {
    app: "toko_pak_adam_pwa",
    version: 1,
    exported_at: new Date().toISOString(),
    transactions,
    products,
    customers: customers.map((c) => c.name),
    aliases,
    debts,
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
  if (Array.isArray(backupData.customers) && backupData.customers.length > 0) {
    await replaceCustomers(backupData.customers);
  }
  if (Array.isArray(backupData.aliases) && backupData.aliases.length > 0) {
    await replaceAliases(backupData.aliases);
  }
  if (Array.isArray(backupData.debts) && backupData.debts.length > 0) {
    await replaceDebts(backupData.debts);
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
