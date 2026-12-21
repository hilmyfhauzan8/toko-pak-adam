import {
  formatRupiah,
  generateUUID,
  isEggItemName,
  isTahuItemName,
  normalizeDateString
} from "./pricing.js";
import { formatTelurPhysicalStock } from "./stock.js";

export const TAHU_SETORAN_SKUS = ["Tahu (K)", "Tahu (B)", "Tahu (KO)"];
export const TAHU_GRATIS_SKU = "Tahu (G)";
export const HARGA_MODAL_TAHU = 9000;
export const GAJI_ANTAR_PER_KELIPATAN = 5000;
export const KELIPATAN_TAHU_GAJI = 20;
export const DEFAULT_CELENGAN_TAHU = 20000;

export const DEFAULT_TAHU_SUPPLIERS = [
  { name: "Anny", defaultRoundingMode: "floor", defaultCelengan: 20000 },
  { name: "Pak Amir", defaultRoundingMode: "none", defaultCelengan: 0 },
  { name: "Ika", defaultRoundingMode: "floor", defaultCelengan: 20000 }
];

/**
 * Ambil modal per bungkus Tahu dari master produk Referensi_Harga (fallback HARGA_MODAL_TAHU).
 */
export function getModalTahuFromProducts(products = []) {
  const candidates = ["Tahu (B)", "Tahu (K)", "Tahu (KO)"];
  for (const name of candidates) {
    const found = (products || []).find((p) => p && p.name === name);
    const modal = Number(found?.modalRakBks);
    if (Number.isFinite(modal) && modal > 0) {
      return Math.round(modal);
    }
  }
  return HARGA_MODAL_TAHU;
}

const TELUR_SKU_META = [
  { name: "Telur (SK)", label: "Telur Spesial Kecil" },
  { name: "Telur (K)", label: "Telur Kecil" },
  { name: "Telur (S)", label: "Telur Sedang" },
  { name: "Telur (B)", label: "Telur Besar" },
  { name: "Telur (P)", label: "Telur Pecah" }
];

const TAHU_SKU_META = [
  { name: "Tahu (K)", label: "Tahu Kecil", isGratis: false },
  { name: "Tahu (B)", label: "Tahu Besar", isGratis: false },
  { name: "Tahu (KO)", label: "Tahu Kotak", isGratis: false },
  { name: "Tahu (G)", label: "Tahu Gilingan (Gratis / Laba 100%)", isGratis: true }
];

const INDO_DAYS = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu"
];

const INDO_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember"
];

/**
 * Format tanggal panjang Bahasa Indonesia untuk laporan WhatsApp, mis. "Sabtu, 19 Desember 2026".
 */
export function formatIndonesianLongDate(dateStr) {
  const normalized = normalizeDateString(dateStr);
  const [y, m, d] = normalized.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = INDO_DAYS[dt.getDay()] || "";
  const monthName = INDO_MONTHS[m - 1] || "";
  return `${dayName}, ${d} ${monthName} ${y}`;
}

/**
 * Hitung total & rincian per SKU Telur dan Tahu yang terjual pada tanggal tertentu.
 * Seluruh penjualan pada tanggal tersebut dihitung (termasuk Lunas, Utang, maupun Pending Bayar).
 * Tahu (G) dipisahkan dari total wajib setor ke penggoreng tahu.
 */
export function getDailySoldBreakdown(transactions = [], dateStr = "") {
  const telurMap = new Map();
  const tahuMap = new Map();

  for (const tx of transactions || []) {
    if (!tx || tx.category !== "Penjualan") continue;
    if (dateStr && tx.tx_date !== dateStr) continue;
    const itemName = String(tx.item_name || "").trim();
    const qty = Math.max(0, Math.round(Number(tx.qty) || 0));
    if (!itemName || qty <= 0) continue;

    if (isEggItemName(itemName)) {
      telurMap.set(itemName, (telurMap.get(itemName) || 0) + qty);
    } else if (isTahuItemName(itemName)) {
      tahuMap.set(itemName, (tahuMap.get(itemName) || 0) + qty);
    }
  }

  const telurBySku = TELUR_SKU_META.map((meta) => ({
    ...meta,
    qty: telurMap.get(meta.name) || 0
  }));
  // Sertakan SKU telur lain jika ada nama non-standar
  for (const [name, qty] of telurMap.entries()) {
    if (!TELUR_SKU_META.some((m) => m.name === name)) {
      telurBySku.push({ name, label: name, qty });
    }
  }

  const tahuBySku = TAHU_SKU_META.map((meta) => ({
    ...meta,
    qty: tahuMap.get(meta.name) || 0
  }));
  for (const [name, qty] of tahuMap.entries()) {
    if (!TAHU_SKU_META.some((m) => m.name === name)) {
      tahuBySku.push({ name, label: name, qty, isGratis: false });
    }
  }

  const telurTotalButir = telurBySku.reduce((s, x) => s + x.qty, 0);
  const tahuGilinganBungkus = tahuMap.get(TAHU_GRATIS_SKU) || 0;
  const tahuSetoranBungkus = tahuBySku
    .filter((x) => !x.isGratis)
    .reduce((s, x) => s + x.qty, 0);
  const tahuAllBungkus = tahuSetoranBungkus + tahuGilinganBungkus;

  return {
    telurTotalButir,
    telurPhysicalDisplay: formatTelurPhysicalStock(telurTotalButir),
    telurBySku,
    tahuAllBungkus,
    tahuSetoranBungkus,
    tahuGilinganBungkus,
    tahuBySku
  };
}

/**
 * Kalkulasi setoran tahu ke penggoreng tahu (modal Rp9.000/bks),
 * gaji antar (Rp5.000 per kelipatan 20 bks terjual, bisa bulat bawah/atas/manual),
 * dan potongan celengan (default Rp20.000).
 */
export function calculateSetoranTahu({
  dibawa = 0,
  pulang = 0,
  roundingMode = "floor",
  customGajiAntar = null,
  celengan = DEFAULT_CELENGAN_TAHU,
  modalPerBks = HARGA_MODAL_TAHU
} = {}) {
  const tahuDibawa = Math.max(0, Math.round(Number(dibawa) || 0));
  const tahuPulang = Math.max(0, Math.round(Number(pulang) || 0));
  const tahuTerjual = Math.max(0, tahuDibawa - tahuPulang);

  const modalKotor = tahuTerjual * modalPerBks;
  const gajiFloor =
    Math.floor(tahuTerjual / KELIPATAN_TAHU_GAJI) * GAJI_ANTAR_PER_KELIPATAN;
  const gajiCeil =
    Math.ceil(tahuTerjual / KELIPATAN_TAHU_GAJI) * GAJI_ANTAR_PER_KELIPATAN;

  const hasCustomGaji =
    customGajiAntar !== null &&
    customGajiAntar !== undefined &&
    customGajiAntar !== "" &&
    !Number.isNaN(Number(customGajiAntar));

  const gajiAntar = hasCustomGaji
    ? Math.max(0, Math.round(Number(customGajiAntar)))
    : roundingMode === "none"
      ? 0
      : roundingMode === "ceil"
        ? gajiCeil
        : gajiFloor;

  const potongCelengan = Math.max(0, Math.round(Number(celengan) || 0));
  const totalSetor = Math.max(0, modalKotor - gajiAntar - potongCelengan);

  return {
    tahuDibawa,
    tahuPulang,
    tahuTerjual,
    modalKotor,
    gajiFloor,
    gajiCeil,
    gajiAntar,
    celengan: potongCelengan,
    totalSetor,
    estimasiMarginToko: tahuTerjual * 1000
  };
}

/**
 * Bangun teks laporan setoran tahu siap kirim WhatsApp.
 */
export function buildSetoranReportText({
  setorDate,
  tahuDibawa = 0,
  tahuPulang = 0,
  tahuTerjual = 0,
  modalKotor = 0,
  gajiAntar = 0,
  celengan = 0,
  totalSetor = 0
}) {
  const header = `*${formatIndonesianLongDate(setorDate)}*`;
  const cleanGaji = Math.max(0, Number(gajiAntar) || 0);
  const cleanCelengan = Math.max(0, Number(celengan) || 0);
  const potonganParts = [];
  if (cleanGaji > 0) {
    potonganParts.push(formatRupiah(cleanGaji));
  }
  if (cleanCelengan > 0) {
    potonganParts.push(formatRupiah(cleanCelengan));
  }

  const lines = [header, ""];

  if (Number(tahuPulang) > 0) {
    lines.push(`- Tahu yang dibawa ke pasar: ${tahuDibawa} bks`);
    lines.push(`- Tahu pulang: ${tahuPulang} bks`);
    lines.push("");
  }

  lines.push(`Tahu terjual: ${tahuTerjual} bks`);
  if (potonganParts.length > 0) {
    lines.push(formatRupiah(modalKotor));
    lines.push("");
    lines.push(`Potong: ${potonganParts.join(" + ")}`);
  }
  lines.push(`*Total: ${formatRupiah(totalSetor)}*`);

  return lines.join("\n");
}

/**
 * Bangun record setoran untuk antrean IndexedDB dan sinkronisasi ke Sheets (Setoran_Tahu & Arus_Kas).
 */
export function buildSetoranEntry({
  clientSetorId,
  setorDate,
  supplierName = "Anny",
  tahuDibawa,
  tahuPulang,
  kasirTerjual = 0,
  roundingMode = "floor",
  customGajiAntar = null,
  celengan = DEFAULT_CELENGAN_TAHU,
  modalPerBks = HARGA_MODAL_TAHU,
  note = "",
  nowIso = new Date().toISOString()
}) {
  const calc = calculateSetoranTahu({
    dibawa: tahuDibawa,
    pulang: tahuPulang,
    roundingMode,
    customGajiAntar,
    celengan,
    modalPerBks
  });

  if (calc.tahuDibawa <= 0 && calc.tahuTerjual <= 0) {
    throw new Error("Masukkan jumlah Tahu dibawa / terjual terlebih dahulu.");
  }

  const cleanSupplier = String(supplierName || "Anny").trim() || "Anny";
  const normalizedDate = normalizeDateString(setorDate);
  const autoNote =
    calc.tahuPulang === 0
      ? "Habis Semua"
      : `Sisa pulang ${calc.tahuPulang} bks`;
  const cleanNote = String(note || "").trim() || autoNote;

  return {
    client_setor_id: clientSetorId || generateUUID(),
    setor_date: normalizedDate,
    supplier_name: cleanSupplier,
    tahu_dibawa: calc.tahuDibawa,
    tahu_pulang: calc.tahuPulang,
    tahu_terjual: calc.tahuTerjual,
    kasir_terjual: Math.max(0, Math.round(Number(kasirTerjual) || 0)),
    modal_kotor: calc.modalKotor,
    gaji_antar: calc.gajiAntar,
    celengan: calc.celengan,
    total_setor: calc.totalSetor,
    note: cleanNote,
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}
