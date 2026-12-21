import {
  PAYMENT_METHODS,
  generateUUID,
  normalizeDateString
} from "./pricing.js";

export const PENGELUARAN_CATEGORIES = [
  "Kulakan Telur",
  "Plastik / Kemasan",
  "Bensin / Transport",
  "Parkir / Retribusi",
  "Operasional Lain",
  "Prive / Pribadi",
  "Lainnya"
];

/**
 * Format kolom Keterangan untuk tab Arus_Kas dengan penanda metode bayar
 * agar kas tunai laci ([Tunai]) mudah dibedakan dari non-tunai ([Transfer] / [QRIS]).
 */
export function formatPengeluaranKeterangan(
  paymentMethod = "Tunai",
  note = ""
) {
  const method = PAYMENT_METHODS.includes(paymentMethod)
    ? paymentMethod
    : "Tunai";
  const tag = `[${method}]`;
  const cleanNote = String(note || "").trim();
  if (!cleanNote) return tag;
  if (cleanNote.startsWith(tag)) return cleanNote;
  const stripped = cleanNote.replace(/^\[(Tunai|Transfer|QRIS)\]\s*/i, "");
  return stripped ? `${tag} ${stripped}` : tag;
}

/**
 * Bangun record pengeluaran lokal untuk antrean IndexedDB dan upload ke Arus_Kas (Tipe = "Keluar").
 * Tidak pernah ditulis ke Input_Harian agar Arus_Kas!J7, Utang!I3, & regex F3 aman.
 */
export function buildPengeluaranEntry({
  clientTxId,
  expenseDate,
  category = "Operasional Lain",
  item,
  amount,
  paymentMethod = "Tunai",
  note = "",
  nowIso = new Date().toISOString()
}) {
  const cleanCategory =
    String(category || "").trim() || "Operasional Lain";
  const cleanItem = String(item || "").trim();
  if (!cleanItem) {
    throw new Error("Item / deskripsi pengeluaran wajib diisi.");
  }

  const cleanAmount = Math.round(Number(amount) || 0);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error("Nominal pengeluaran harus lebih dari Rp0.");
  }

  const method = PAYMENT_METHODS.includes(paymentMethod)
    ? paymentMethod
    : "Tunai";

  let id = String(clientTxId || "").trim();
  if (!id) {
    id = `exp-${generateUUID()}`;
  } else if (!id.startsWith("exp-")) {
    id = `exp-${id}`;
  }

  const normalizedDate = normalizeDateString(expenseDate);
  const cleanNote = String(note || "").trim();

  return {
    client_tx_id: id,
    expense_date: normalizedDate,
    category: cleanCategory,
    item: cleanItem,
    tipe: "Keluar",
    amount: cleanAmount,
    payment_method: method,
    note: cleanNote,
    keterangan_sheet: formatPengeluaranKeterangan(method, cleanNote),
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}
