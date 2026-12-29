import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL =
  import.meta.env?.VITE_SUPABASE_URL ||
  "https://kmodllknprzktmkbdqkp.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_Fi-2gE9Ye5sWjp27JRQEjQ_ScBhBqkF";

export const AUTH_STORAGE_KEY = "tpa_supabase_auth";

let _client = null;

export function getSupabaseClient() {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: AUTH_STORAGE_KEY
      }
    });
  }
  return _client;
}

export async function getCurrentSession(client = getSupabaseClient()) {
  const { data, error } = await client.auth.getSession();
  if (error) {
    return null;
  }
  return data?.session || null;
}

export async function signInOwner(
  email,
  password,
  client = getSupabaseClient()
) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error("Email dan kata sandi wajib diisi.");
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password
  });
  if (error) {
    if (/invalid login credentials/i.test(error.message || "")) {
      throw new Error("Email atau kata sandi salah.");
    }
    throw new Error(error.message || "Gagal login ke Supabase.");
  }
  return data.session;
}

export async function signOutOwner(client = getSupabaseClient()) {
  const { error } = await client.auth.signOut();
  if (error) {
    throw new Error(error.message || "Gagal logout.");
  }
}

export function onAuthChange(callback, client = getSupabaseClient()) {
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    if (typeof callback === "function") {
      callback(session, _event);
    }
  });
  return data?.subscription || null;
}

export async function fetchOwnAccessProfile(email, client = getSupabaseClient()) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) return null;
  const { data, error } = await client
    .from("store_access")
    .select("email, role, display_name, is_active")
    .ilike("email", cleanEmail)
    .maybeSingle();
  if (error) {
    throw new Error(error.message || "Gagal memeriksa hak akses akun.");
  }
  return data || null;
}

export async function callManageStaff(action, payload = {}, client = getSupabaseClient()) {
  const { data, error } = await client.functions.invoke("manage-staff", {
    body: { action, ...payload }
  });
  if (error) {
    throw new Error(error.message || "Gagal memanggil layanan kelola karyawan.");
  }
  if (!data || data.ok === false) {
    throw new Error(data?.error || "Operasi kelola karyawan ditolak.");
  }
  return data;
}

export async function callAutoBackup(action = "list", payload = {}, client = getSupabaseClient()) {
  const { data, error } = await client.functions.invoke("auto-backup", {
    body: { action, ...payload }
  });
  if (error) {
    throw new Error(error.message || "Gagal memanggil layanan backup cloud.");
  }
  if (!data || data.ok === false) {
    throw new Error(data?.error || "Operasi backup cloud ditolak.");
  }
  return data;
}

function cleanIsoDateOrNull(val) {
  const s = String(val || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function cleanIsoDateFallback(val) {
  const s = String(val || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function cleanTimestamp(val) {
  if (!val) return new Date().toISOString();
  const s = String(val).trim();
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

// =========================================================================
// PURE ROW MAPPERS (Local Dexie <-> Supabase PostgreSQL)
// =========================================================================

export function txToRow(tx) {
  const allowedCats = ["Penjualan", "Pelunasan Utang", "Bonus"];
  const category = allowedCats.includes(tx.category)
    ? tx.category
    : "Penjualan";
  const paymentStatus =
    tx.payment_status === "pending_payment" ? "pending_payment" : "paid";
  return {
    client_tx_id: String(tx.client_tx_id || "").trim(),
    tx_date: cleanIsoDateFallback(tx.tx_date),
    category,
    customer_name: String(tx.customer_name || "-").trim() || "-",
    item_name: String(tx.item_name || "-").trim() || "-",
    qty: Math.round(Number(tx.qty) || 0),
    unit: String(tx.unit || "").trim(),
    suggested_total: Number(tx.suggested_total) || 0,
    final_total: Number(tx.final_total) || 0,
    paid_amount: Number(tx.paid_amount) || 0,
    remaining_debt: Number(tx.remaining_debt) || 0,
    payment_method: String(tx.payment_method || "Tunai").trim() || "Tunai",
    payment_status: paymentStatus,
    status_label: String(tx.status_label || "✅ Lunas").trim() || "✅ Lunas",
    net_profit: Number(tx.net_profit) || 0,
    cost_per_unit:
      tx.cost_per_unit !== undefined && tx.cost_per_unit !== null && tx.cost_per_unit !== ""
        ? Number(tx.cost_per_unit)
        : null,
    sell_per_unit:
      tx.sell_per_unit !== undefined && tx.sell_per_unit !== null && tx.sell_per_unit !== ""
        ? Number(tx.sell_per_unit)
        : null,
    notes: String(tx.notes || "").trim(),
    legacy_row_no:
      tx.legacy_row_no !== undefined && tx.legacy_row_no !== null
        ? Number(tx.legacy_row_no)
        : null,
    created_by_email: String(tx.created_by_email || "").trim(),
    created_by_name: String(tx.created_by_name || "").trim(),
    created_at: cleanTimestamp(tx.created_at),
    updated_at: cleanTimestamp(tx.updated_at || tx.created_at)
  };
}

export function rowToTx(row) {
  return {
    client_tx_id: String(row.client_tx_id || "").trim(),
    tx_date: String(row.tx_date || "").slice(0, 10),
    category: row.category || "Penjualan",
    customer_name: String(row.customer_name || "-"),
    item_name: String(row.item_name || ""),
    qty: Math.round(Number(row.qty) || 0),
    unit: String(row.unit || ""),
    suggested_total: Number(row.suggested_total) || 0,
    final_total: Number(row.final_total) || 0,
    paid_amount: Number(row.paid_amount) || 0,
    remaining_debt: Number(row.remaining_debt) || 0,
    payment_method: row.payment_method || "Tunai",
    payment_status:
      row.payment_status === "pending_payment" ? "pending_payment" : "paid",
    status_label: row.status_label || "✅ Lunas",
    net_profit: Number(row.net_profit) || 0,
    cost_per_unit:
      row.cost_per_unit !== null && row.cost_per_unit !== undefined
        ? Number(row.cost_per_unit)
        : null,
    sell_per_unit:
      row.sell_per_unit !== null && row.sell_per_unit !== undefined
        ? Number(row.sell_per_unit)
        : null,
    notes: String(row.notes || ""),
    legacy_row_no:
      row.legacy_row_no !== null && row.legacy_row_no !== undefined
        ? Number(row.legacy_row_no)
        : null,
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim(),
    sync_status: "synced",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    synced_at: row.updated_at || new Date().toISOString()
  };
}

export function priceToRow(p) {
  const modalRak = Math.round(Number(p.modalRakBks ?? p.cost_per_rak) || 0);
  const jualRak = Math.round(
    Number(p.overrideJualRak || p.jualRakBks || p.sell_per_rak) || 0
  );
  const isTelur = String(p.sku || "").toLowerCase().includes("telur");
  const jualButir =
    Math.round(Number(p.jualButir ?? p.sell_per_butir) || 0) ||
    (isTelur && jualRak > 0 ? Math.ceil(jualRak / 30 / 100) * 100 : 0);
  const modalButir =
    Number(p.modalButir ?? p.cost_per_butir) ||
    (isTelur && modalRak > 0 ? Math.round((modalRak / 30) * 100) / 100 : 0);

  return {
    client_price_id: String(p.client_price_id || "").trim(),
    effective_date: cleanIsoDateFallback(p.tanggalBerlaku || p.effective_date),
    sku: String(p.sku || "").trim(),
    satuan: String(p.satuan || (isTelur ? "Rak" : "Bungkus")).trim(),
    sell_per_rak: jualRak,
    sell_per_butir: jualButir,
    cost_per_rak: modalRak,
    cost_per_butir: modalButir,
    qty_rak: Math.max(0, Math.round((Number(p.qtyRak ?? p.qty_rak) || 0) * 100) / 100),
    nota: String(p.nota || "").trim(),
    notes: String(p.keterangan ?? p.notes ?? "").trim(),
    created_by_email: String(p.created_by_email || "").trim(),
    created_by_name: String(p.created_by_name || "").trim(),
    created_at: cleanTimestamp(p.created_at),
    updated_at: cleanTimestamp(p.updated_at || p.created_at)
  };
}

export function rowToPrice(row, idx = 0) {
  return {
    client_price_id: String(row.client_price_id || "").trim(),
    rowNumber: idx + 1,
    no: idx + 1,
    tanggalBerlaku: String(row.effective_date || "").slice(0, 10),
    sku: String(row.sku || "").trim(),
    satuan: String(row.satuan || "Rak").trim(),
    jualRakBks: Math.round(Number(row.sell_per_rak) || 0),
    jualButir: Math.round(Number(row.sell_per_butir) || 0),
    modalRakBks: Math.round(Number(row.cost_per_rak) || 0),
    modalButir: Number(row.cost_per_butir) || 0,
    qtyRak: Number(row.qty_rak) || 0,
    nota: String(row.nota || "").trim(),
    keterangan: String(row.notes || "").trim(),
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim()
  };
}

export function stockLogToRow(s) {
  const isTahu = String(s.item_name || "").toLowerCase().includes("tahu");
  return {
    client_stock_id: String(s.client_stock_id || "").trim(),
    stock_date: cleanIsoDateFallback(s.stock_date),
    item_name: String(s.item_name || "").trim(),
    jenis: s.jenis === "Tahu" || isTahu ? "Tahu" : "Telur",
    qty: Math.round(Number(s.qty) || 0),
    unit: String(s.unit || (isTahu ? "Bungkus" : "Butir")).trim(),
    status: s.status === "Keluar" ? "Keluar" : "Masuk",
    note: String(s.note || "").trim(),
    created_by_email: String(s.created_by_email || "").trim(),
    created_by_name: String(s.created_by_name || "").trim(),
    created_at: cleanTimestamp(s.created_at),
    updated_at: cleanTimestamp(s.updated_at || s.created_at)
  };
}

export function rowToStockLog(row) {
  return {
    client_stock_id: String(row.client_stock_id || "").trim(),
    stock_date: String(row.stock_date || "").slice(0, 10),
    item_name: String(row.item_name || "").trim(),
    jenis: row.jenis === "Tahu" ? "Tahu" : "Telur",
    qty: Math.round(Number(row.qty) || 0),
    unit: String(row.unit || (row.jenis === "Tahu" ? "Bungkus" : "Butir")),
    status: row.status === "Keluar" ? "Keluar" : "Masuk",
    note: String(row.note || ""),
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim(),
    sync_status: "synced",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    synced_at: row.updated_at || new Date().toISOString()
  };
}

export function cashflowToRow(e) {
  return {
    client_tx_id: String(e.client_tx_id || "").trim(),
    expense_date: cleanIsoDateFallback(e.expense_date),
    category: String(e.category || "Operasional & Gaji").trim(),
    item: String(e.item || "-").trim(),
    tipe: e.tipe === "Masuk" ? "Masuk" : "Keluar",
    amount: Math.max(0, Number(e.amount) || 0),
    payment_method: String(e.payment_method || "Tunai").trim() || "Tunai",
    note: String(e.note || "").trim(),
    keterangan_sheet: String(e.keterangan_sheet || "").trim(),
    created_by_email: String(e.created_by_email || "").trim(),
    created_by_name: String(e.created_by_name || "").trim(),
    created_at: cleanTimestamp(e.created_at),
    updated_at: cleanTimestamp(e.updated_at || e.created_at)
  };
}

export function rowToCashflow(row) {
  return {
    client_tx_id: String(row.client_tx_id || "").trim(),
    expense_date: String(row.expense_date || "").slice(0, 10),
    category: String(row.category || "Operasional & Gaji").trim(),
    item: String(row.item || "-").trim(),
    tipe: row.tipe === "Masuk" ? "Masuk" : "Keluar",
    amount: Math.round(Number(row.amount) || 0),
    payment_method: String(row.payment_method || "Tunai").trim(),
    note: String(row.note || ""),
    keterangan_sheet: String(row.keterangan_sheet || ""),
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim(),
    sync_status: "synced",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    synced_at: row.updated_at || new Date().toISOString()
  };
}

export function setoranToRow(s) {
  return {
    client_setor_id: String(s.client_setor_id || "").trim(),
    setor_date: cleanIsoDateFallback(s.setor_date),
    supplier_name: String(s.supplier_name || "Anny").trim() || "Anny",
    tahu_dibawa: Math.round(Number(s.tahu_dibawa) || 0),
    tahu_pulang: Math.round(Number(s.tahu_pulang) || 0),
    tahu_terjual: Math.round(Number(s.tahu_terjual) || 0),
    kasir_terjual: Math.round(Number(s.kasir_terjual) || 0),
    modal_kotor: Math.round(Number(s.modal_kotor) || 0),
    gaji_antar: Math.round(Number(s.gaji_antar) || 0),
    celengan: Math.round(Number(s.celengan) || 0),
    total_setor: Math.round(Number(s.total_setor) || 0),
    note: String(s.note || "").trim(),
    created_by_email: String(s.created_by_email || "").trim(),
    created_by_name: String(s.created_by_name || "").trim(),
    created_at: cleanTimestamp(s.created_at),
    updated_at: cleanTimestamp(s.updated_at || s.created_at)
  };
}

export function rowToSetoran(row) {
  return {
    client_setor_id: String(row.client_setor_id || "").trim(),
    setor_date: String(row.setor_date || "").slice(0, 10),
    supplier_name: String(row.supplier_name || "Anny").trim() || "Anny",
    tahu_dibawa: Math.round(Number(row.tahu_dibawa) || 0),
    tahu_pulang: Math.round(Number(row.tahu_pulang) || 0),
    tahu_terjual: Math.round(Number(row.tahu_terjual) || 0),
    kasir_terjual: Math.round(Number(row.kasir_terjual) || 0),
    modal_kotor: Math.round(Number(row.modal_kotor) || 0),
    gaji_antar: Math.round(Number(row.gaji_antar) || 0),
    celengan: Math.round(Number(row.celengan) || 0),
    total_setor: Math.round(Number(row.total_setor) || 0),
    note: String(row.note || ""),
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim(),
    sync_status: "synced",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    synced_at: row.updated_at || new Date().toISOString()
  };
}

export function manualDebtToRow(d) {
  return {
    client_debt_id: String(d.client_debt_id || "").trim(),
    debt_date: cleanIsoDateFallback(d.debt_date),
    customer_name: String(d.customer_name || "").trim(),
    detail: String(d.detail || "Catatan utang manual").trim(),
    amount: Math.round(Number(d.amount) || 0),
    is_legacy: Boolean(d.is_legacy),
    created_by_email: String(d.created_by_email || "").trim(),
    created_by_name: String(d.created_by_name || "").trim(),
    created_at: cleanTimestamp(d.created_at),
    updated_at: cleanTimestamp(d.updated_at || d.created_at)
  };
}

export function rowToManualDebt(row) {
  return {
    client_debt_id: String(row.client_debt_id || "").trim(),
    debt_date: String(row.debt_date || "").slice(0, 10),
    customer_name: String(row.customer_name || "").trim(),
    detail: String(row.detail || "Catatan utang manual"),
    amount: Math.round(Number(row.amount) || 0),
    is_legacy: Boolean(row.is_legacy),
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim(),
    sync_status: "synced",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    synced_at: row.updated_at || new Date().toISOString()
  };
}

export function orderToRow(o) {
  const dbStatus =
    o.status === "done"
      ? "done"
      : o.status === "cancelled"
        ? "cancelled"
        : "pending";
  const items = Array.isArray(o.items_json)
    ? o.items_json
    : o.item_name
      ? [
          {
            item_name: String(o.item_name).trim(),
            qty: Math.round(Number(o.qty) || 0),
            unit: String(o.unit || "").trim()
          }
        ]
      : [];

  return {
    id: String(o.id || "").trim(),
    customer_name: String(o.customer_name || "").trim(),
    pickup_date: cleanIsoDateOrNull(o.pickup_date),
    items_json: items,
    note: String(o.note || "").trim(),
    status: dbStatus,
    created_by_email: String(o.created_by_email || "").trim(),
    created_by_name: String(o.created_by_name || "").trim(),
    created_at: cleanTimestamp(o.created_at),
    updated_at: cleanTimestamp(o.updated_at || o.created_at)
  };
}

export function rowToOrder(row) {
  const items = Array.isArray(row.items_json) ? row.items_json : [];
  const first = items[0] || {};
  return {
    id: String(row.id || "").trim(),
    customer_name: String(row.customer_name || "").trim(),
    pickup_date: row.pickup_date ? String(row.pickup_date).slice(0, 10) : "",
    item_name: String(first.item_name || row.item_name || "").trim(),
    qty: Math.round(Number(first.qty ?? row.qty) || 0),
    unit: String(first.unit || row.unit || "").trim(),
    note: String(row.note || ""),
    status: row.status === "done" ? "done" : "open",
    created_by_email: String(row.created_by_email || "").trim(),
    created_by_name: String(row.created_by_name || "").trim(),
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString()
  };
}

export function allocationPostToRow(p, idx = 0) {
  return {
    id: String(p.id || "").trim(),
    name: String(p.name || "").trim(),
    type:
      p.type === "percent_remainder" ? "percent_remainder" : "daily_target",
    amount: Math.max(0, Number(p.amount) || 0),
    active: p.active !== false,
    sort_order: Math.max(1, Math.round(Number(p.order ?? p.sort_order) || idx + 1)),
    due_date: cleanIsoDateOrNull(p.dueDate ?? p.due_date),
    note: String(p.note || "").trim(),
    updated_at: new Date().toISOString()
  };
}

export function rowToAllocationPost(row, idx = 0) {
  return {
    id: String(row.id || "").trim(),
    name: String(row.name || "").trim(),
    type:
      row.type === "percent_remainder" ? "percent_remainder" : "daily_target",
    amount: Number(row.amount) || 0,
    active: row.active !== false,
    order: Number(row.sort_order) || idx + 1,
    dueDate: row.due_date ? String(row.due_date).slice(0, 10) : "",
    note: String(row.note || "")
  };
}

export function customerMetaToRow(lc) {
  const nama = String(lc.nama || "").trim();
  const key = String(lc.id || lc.customer_key || nama).trim().toLowerCase();
  return {
    customer_key: key,
    nama,
    whatsapp: String(lc.whatsapp || "").trim(),
    alias_note: String(lc.aliasNote ?? lc.alias_note ?? "").trim(),
    bonus_telur_given: Number(lc.bonus_telur_given) || 0,
    bonus_tahu_given: Number(lc.bonus_tahu_given) || 0,
    updated_at: new Date().toISOString()
  };
}

export function rowToCustomerMeta(row) {
  return {
    id: String(row.customer_key || "").trim().toLowerCase(),
    nama: String(row.nama || "").trim(),
    whatsapp: String(row.whatsapp || "").trim(),
    aliasNote: String(row.alias_note || "").trim(),
    bonusGivenLocal:
      (Number(row.bonus_telur_given) || 0) > 0 ||
      (Number(row.bonus_tahu_given) || 0) > 0,
    bonus_telur_given: Number(row.bonus_telur_given) || 0,
    bonus_tahu_given: Number(row.bonus_tahu_given) || 0,
    updatedAt: row.updated_at || new Date().toISOString()
  };
}

export function dailyOpeningToRow(o) {
  return {
    opening_date: cleanIsoDateFallback(o.date || o.opening_date),
    suppliers_json: o.suppliers || o.suppliers_json || {},
    updated_at: new Date().toISOString()
  };
}

export function rowToDailyOpening(row) {
  return {
    date: String(row.opening_date || "").slice(0, 10),
    suppliers: row.suppliers_json && typeof row.suppliers_json === "object" ? row.suppliers_json : {},
    updatedAt: row.updated_at || new Date().toISOString()
  };
}

export function dailyProfitRowToLocal(r) {
  return {
    date: String(r.date || "").slice(0, 10),
    omzet: Math.round(Number(r.omzet) || 0),
    labaTelur: Math.round((Number(r.laba_telur) || 0) * 100) / 100,
    labaTahu: Math.round((Number(r.laba_tahu) || 0) * 100) / 100,
    labaTotal: Math.round((Number(r.laba_total) || 0) * 100) / 100,
    telurButir: Math.round(Number(r.telur_butir) || 0),
    tahuBks: Math.round(Number(r.tahu_bks) || 0),
    txCount: Math.round(Number(r.tx_count) || 0)
  };
}

export function stockSummaryRowToLocal(r, idx = 0) {
  return {
    name: String(r.name || "").trim(),
    jenis: r.jenis === "Tahu" ? "Tahu" : "Telur",
    unit: String(r.unit || (r.jenis === "Tahu" ? "Bungkus" : "Butir")),
    masuk: Math.round(Number(r.masuk) || 0),
    keluarNonJual: Math.round(Number(r.keluar_non_jual) || 0),
    terjualKasir: Math.round(Number(r.terjual_kasir) || 0),
    sisa: Math.round(Number(r.sisa) || 0),
    order: Number(r.order) || idx + 1
  };
}

export function customerProfileRowToLocal(r, idx = 0) {
  const bTelur = Number(r.hak_bonus_telur) || 0;
  const bTahu = Number(r.hak_bonus_tahu) || 0;
  const bonusParts = [];
  if (bTelur > 0) bonusParts.push(`+${bTelur} btr Telur`);
  if (bTahu > 0) bonusParts.push(`+${bTahu} bks Tahu`);
  return {
    no: Number(r.no) || idx + 1,
    nama: String(r.nama || "").trim(),
    frekuensiHari: Number(r.frekuensi_hari) || 0,
    totalTelur: Number(r.total_telur) || 0,
    totalTahu: Number(r.total_tahu) || 0,
    infoHakBonus: bonusParts.length > 0 ? bonusParts.join(", ") : "-",
    statusPemberianBonus: bTelur > 0 || bTahu > 0 ? "Siap Diberikan" : "-",
    totalOmzet: Math.round(Number(r.total_omzet) || 0),
    kontribusiLaba: Math.round(Number(r.kontribusi_laba) || 0),
    terakhirBelanja: r.terakhir_belanja ? String(r.terakhir_belanja).slice(0, 10) : "",
    statusLoyalitas: String(r.status_loyalitas || "-").trim()
  };
}

export function customerDebtRowToLocal(r) {
  return {
    jenis: String(r.jenis || "Piutang Baru").trim(),
    tanggal: r.tanggal ? String(r.tanggal).slice(0, 10) : "-",
    nama: String(r.nama || "").trim(),
    barang: String(r.barang || "-").trim(),
    kredit: Math.round(Number(r.kredit) || 0),
    debit: Math.round(Number(r.debit) || 0),
    sisa: Math.round(Number(r.sisa) || 0),
    status: String(r.status || "⚠️ Belum Lunas").trim()
  };
}
