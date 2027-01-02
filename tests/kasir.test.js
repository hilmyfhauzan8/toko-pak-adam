import { describe, it, expect } from "vitest";
import {
  DEFAULT_PRODUCTS,
  FIXED_TAHU_PRODUCTS,
  sanitizeCatalogProducts,
  KASIR_GRID_BUTTONS,
  calculatePricing,
  computeAutoTelurPrices,
  resolvePriceForDate,
  resolveProductsForDate,
  buildPriceHistoryEntry,
  buildSaleTransaction,
  buildCartSaleTransactions,
  allocateSplitPaymentAcrossRows,
  buildDebtPaymentTransaction,
  buildBonusTransaction,
  settlePendingPaymentTransaction,
  recalculatePendingProfitFromMaster,
  isEggItemName,
  isTahuItemName,
  formatEggConversion,
  getTodayDateString,
  formatIndonesianFullDate
} from "../src/lib/pricing.js";
import {
  searchCustomerSuggestions,
  buildAliasMatchSet,
  matchesCustomerQueryWithAliases,
  aggregateCustomerDebts,
  buildManualDebtEntry,
  computeBonusProgress,
  findSimilarCustomers,
  buildMergedCustomerProfiles
} from "../src/lib/customers.js";
import { fetchAllPaginated, pushPendingToSupabase } from "../src/lib/sync.js";
import {
  PENGELUARAN_CATEGORIES,
  formatPengeluaranKeterangan,
  buildPengeluaranEntry
} from "../src/lib/pengeluaran.js";
import {
  TAHU_STOCK_GROUPS,
  DEFAULT_STOCK_TAHU_SUPPLIERS,
  normalizeTahuStockKey,
  convertRakToButir,
  combineRakAndButir,
  formatRakDecimalFromButir,
  formatTelurPhysicalStock,
  formatTahuPhysicalStock,
  buildStockLogEntry,
  evaluateSortirBalance,
  buildSortirNotaBatch,
  computeLiveStocks
} from "../src/lib/stock.js";
import {
  DEFAULT_ALLOCATION_POSTS,
  computeAutoDailyTarget,
  validateAllocationPercentTotal,
  calculateWaterfallAllocation
} from "../src/lib/allocation.js";
import {
  txToRow,
  rowToTx,
  orderToRow,
  rowToOrder,
  priceToRow,
  rowToPrice,
  allocationPostToRow,
  rowToAllocationPost,
  dailyProfitRowToLocal,
  stockSummaryRowToLocal,
  customerProfileRowToLocal,
  customerDebtRowToLocal
} from "../src/lib/supabase.js";
import { fetchAllPaginated, pushPendingToSupabase } from "../src/lib/sync.js";
import {
  mergeDailyProfits,
  aggregateProfitByPeriod,
  computeProfitPageOffsetForDate
} from "../src/lib/analytics.js";
import {
  DEFAULT_TAHU_SUPPLIERS,
  HARGA_MODAL_TAHU,
  formatIndonesianLongDate,
  getDailySoldBreakdown,
  calculateSetoranTahu,
  buildSetoranReportText,
  buildSetoranEntry
} from "../src/lib/setoran.js";

function findSku(name) {
  return DEFAULT_PRODUCTS.find((p) => p.name === name);
}

describe("Logika Harga & Laba Bersih Toko Pak Adam", () => {
  it("Telur (K) 30 butir = Rp49.000 dengan satuan Butir & modal Rp47.000 (Nota 21/12/26)", () => {
    const sku = findSku("Telur (K)");
    const res = calculatePricing(sku, 30);
    expect(res.qty).toBe(30);
    expect(res.unit).toBe("Butir");
    expect(res.suggestedTotal).toBe(49000);
    expect(res.finalTotal).toBe(49000);
    expect(res.netProfit).toBe(2000);
  });

  it("Telur (K) 43 butir = Rp71.100 dan override ke Rp71.500 mengubah laba", () => {
    const sku = findSku("Telur (K)");
    const base = calculatePricing(sku, 43);
    expect(base.suggestedTotal).toBe(71100);
    expect(formatEggConversion(43)).toBe("43 Butir = 1 Rak 13 Butir");

    const overridden = calculatePricing(sku, 43, 71500);
    expect(overridden.suggestedTotal).toBe(71100);
    expect(overridden.finalTotal).toBe(71500);
    expect(overridden.netProfit).toBeCloseTo(base.netProfit + 400, 2);
  });

  it("Telur (P) 30 butir menghasilkan laba negatif Rp-15.000 tanpa error", () => {
    const sku = findSku("Telur (P)");
    const res = calculatePricing(sku, 30);
    expect(res.suggestedTotal).toBe(30000);
    expect(res.modalTotal).toBe(45000);
    expect(res.netProfit).toBe(-15000);
  });

  it("Tahu (G) 1 bungkus menghasilkan laba Rp10.000 (modal Rp0)", () => {
    const sku = findSku("Tahu (G)");
    const res = calculatePricing(sku, 1);
    expect(res.unit).toBe("Bungkus");
    expect(res.suggestedTotal).toBe(10000);
    expect(res.modalTotal).toBe(0);
    expect(res.netProfit).toBe(10000);
  });

  it("Format tanggal Indonesia menampilkan hari dan dd/mm/yyyy", () => {
    expect(formatIndonesianFullDate("2026-12-15")).toBe("Selasa, 15/12/2026");
    expect(formatIndonesianFullDate("2026-12-20")).toBe("Minggu, 20/12/2026");
  });

  it("Pemetaan 8 tombol grid (4x2) mencakup seluruh 9 kode SKU resmi spreadsheet", () => {
    const allGridCodes = [
      ...KASIR_GRID_BUTTONS.telurRow.map((b) => b.code),
      ...KASIR_GRID_BUTTONS.tahuRow.map((b) => b.code),
      ...KASIR_GRID_BUTTONS.dualChoices.map((b) => b.code)
    ];
    expect(allGridCodes).toHaveLength(9);
    expect(allGridCodes).toEqual([
      "Telur (SK)",
      "Telur (K)",
      "Telur (S)",
      "Telur (B)",
      "Tahu (K)",
      "Tahu (B)",
      "Tahu (KO)",
      "Telur (P)",
      "Tahu (G)"
    ]);
    allGridCodes.forEach((code) => {
      expect(findSku(code)).toBeDefined();
    });

    const telurS = calculatePricing(findSku("Telur (S)"), 30);
    expect(telurS.suggestedTotal).toBe(52000);
    expect(telurS.netProfit).toBe(5000);

    const telurSk = calculatePricing(findSku("Telur (SK)"), 30);
    expect(telurSk.suggestedTotal).toBe(42000);
    expect(telurSk.modalTotal).toBe(34000);
    expect(telurSk.netProfit).toBe(8000);
  });

  it("Urutan DEFAULT_PRODUCTS mengikuti persis 9 SKU Referensi_Harga", () => {
    const sorted = [...DEFAULT_PRODUCTS].sort((a, b) => a.order - b.order);
    expect(sorted.map((p) => p.name)).toEqual([
      "Telur (SK)",
      "Telur (K)",
      "Telur (S)",
      "Telur (B)",
      "Telur (P)",
      "Tahu (K)",
      "Tahu (B)",
      "Tahu (KO)",
      "Tahu (G)"
    ]);
  });
});

describe("Transaksi Piutang & Pelunasan", () => {
  it("Dibayar < Harga Final otomatis menghasilkan Sisa Utang & Belum Lunas", () => {
    const tx = buildSaleTransaction({
      clientTxId: "tx-1",
      txDate: "2026-05-14",
      customerName: "Pak Budi",
      product: findSku("Tahu (B)"),
      qty: 5,
      paidAmount: 20000,
      paymentMethod: "Tunai"
    });
    expect(tx.final_total).toBe(50000);
    expect(tx.paid_amount).toBe(20000);
    expect(tx.remaining_debt).toBe(30000);
    expect(tx.status_label).toBe("⚠️ Belum Lunas");
    expect(tx.tx_date).toBe("2026-05-14");
  });

  it("Edit total belanja Telur (K) 15 btr dari Rp25.500 ke Rp25.000 dengan bayar Rp25.000 berstatus Lunas (sisa utang Rp0)", () => {
    const tx = buildSaleTransaction({
      clientTxId: "tx-edit-override-1",
      txDate: "2026-12-29",
      customerName: "-",
      product: findSku("Telur (K)"),
      qty: 15,
      finalTotalOverride: 25000,
      paidAmount: 25000,
      paymentMethod: "Tunai"
    });
    expect(tx.suggested_total).toBe(25500);
    expect(tx.final_total).toBe(25000);
    expect(tx.paid_amount).toBe(25000);
    expect(tx.remaining_debt).toBe(0);
    expect(tx.status_label).toBe("✅ Lunas");
  });

  it("Pelunasan Utang memetakan item_name Pelunasan Utang & qty 0", () => {
    const tx = buildDebtPaymentTransaction({
      clientTxId: "tx-pay-1",
      txDate: "2026-05-15",
      customerName: "Dg. Nanring",
      paidAmount: 150000,
      paymentMethod: "Transfer"
    });
    expect(tx.category).toBe("Pelunasan Utang");
    expect(tx.item_name).toBe("Pelunasan Utang");
    expect(tx.qty).toBe(0);
    expect(tx.unit).toBe("-");
    expect(tx.final_total).toBe(0);
    expect(tx.paid_amount).toBe(150000);
    expect(tx.remaining_debt).toBe(0);
    expect(tx.status_label).toBe("✅ Pelunasan");
    expect(tx.net_profit).toBe(0);
  });

  it("Keranjang multi-item (Telur (K) 15 + Tahu (B) 2) menghasilkan 2 baris dengan alokasi bayar waterfall", () => {
    const cart = [
      { productName: "Telur (K)", qty: 15, isPriceOverridden: false, finalTotalOverride: 0 },
      { productName: "Tahu (B)", qty: 2, isPriceOverridden: false, finalTotalOverride: 0 }
    ];

    // Total = 15*1700 (25.500) + 2*10.000 (20.000) = 45.500; Bayar Rp30.000 -> Utang Rp15.500
    const txs = buildCartSaleTransactions({
      cartItems: cart,
      txDate: "2026-12-21",
      customerName: "Dg. Lau",
      totalPaidAmount: 30000,
      paymentMethod: "Tunai"
    });

    expect(txs).toHaveLength(2);
    expect(txs[0].item_name).toBe("Telur (K)");
    expect(txs[0].qty).toBe(15);
    expect(txs[0].unit).toBe("Butir");
    expect(txs[0].final_total).toBe(25500);
    expect(txs[0].paid_amount).toBe(25500);
    expect(txs[0].remaining_debt).toBe(0);
    expect(txs[0].status_label).toBe("✅ Lunas");

    expect(txs[1].item_name).toBe("Tahu (B)");
    expect(txs[1].qty).toBe(2);
    expect(txs[1].unit).toBe("Bungkus");
    expect(txs[1].final_total).toBe(20000);
    expect(txs[1].paid_amount).toBe(4500);
    expect(txs[1].remaining_debt).toBe(15500);
    expect(txs[1].status_label).toBe("⚠️ Belum Lunas");
    expect(txs[0].client_tx_id).not.toBe(txs[1].client_tx_id);
  });
});

describe("Kamus Alias & Agregasi Utang", () => {
  const aliases = [
    { lama: "Jupiter Merah", resmi: "Pak Rudi", catatan: "Motor bebek merah" }
  ];
  const customers = ["Pak Rudi", "Bu Sitti"];

  it("Autocomplete mencocokkan nama lama/ciri ke nama resmi", () => {
    const res = searchCustomerSuggestions("Jupiter", customers, aliases);
    expect(res.length).toBeGreaterThan(0);
    expect(res[0].name).toBe("Pak Rudi");
    expect(res[0].aliasHint).toContain("Jupiter Merah");
  });

  it("Agregasi utang menggabungkan utang sync dan pelunasan pending lokal", () => {
    const syncedDebts = [
      { jenis: "Utang Lama", tanggal: "01/02/2024", nama: "Dg. Nanring", barang: "Sisa utang", sisa: 200000 },
      { jenis: "Utang Lama", tanggal: "05/03/2024", nama: "Dg. Ngemba", barang: "Sisa utang", sisa: 100000 }
    ];
    const pendingTx = [
      buildDebtPaymentTransaction({
        clientTxId: "p1",
        txDate: "2026-05-15",
        customerName: "Dg. Nanring",
        paidAmount: 50000
      })
    ];
    const list = aggregateCustomerDebts(syncedDebts, pendingTx, aliases, "nanring");
    expect(list).toHaveLength(1);
    expect(list[0].nama).toBe("Dg. Nanring");
    expect(list[0].effectiveRemaining).toBe(150000);
    expect(list[0].pendingPayments).toBe(50000);
  });
});

describe("Tab Pelanggan: Bonus Progress, Fuzzy Match, Overlay Pending, & Arsip Utang", () => {
  it("Kalkulasi progress bonus 300 btr telur & 50 bks tahu", () => {
    const p1 = computeBonusProgress(150, 25);
    expect(p1.telurPercent).toBe(50);
    expect(p1.tahuPercent).toBe(50);
    expect(p1.isEligibleBonus).toBe(false);

    const p2 = computeBonusProgress(300, 10);
    expect(p2.telurPercent).toBe(100);
    expect(p2.telurCycles).toBe(1);
    expect(p2.isEligibleBonus).toBe(true);

    const p3 = computeBonusProgress(0, 50);
    expect(p3.tahuPercent).toBe(100);
    expect(p3.tahuCycles).toBe(1);
    expect(p3.isEligibleBonus).toBe(true);
  });

  it("Deteksi kemiripan nama (fuzzy match) mencegah duplikat pelanggan", () => {
    const existing = ["Mas Ari", "Pak Mandor", "Dg. Nanring"];
    const aliases = [{ lama: "Jupiter Merah", resmi: "Pak Rudi", catatan: "" }];

    const res1 = findSimilarCustomers("Mas Arie", existing, aliases);
    expect(res1.length).toBeGreaterThan(0);
    expect(res1[0].nama).toBe("Mas Ari");

    const res2 = findSimilarCustomers("Dg Nanring", existing, aliases);
    expect(res2.length).toBeGreaterThan(0);
    expect(res2[0].nama).toBe("Dg. Nanring");
  });

  it("Gabungan profil pelanggan + arsip utang + lokal + Top THR + overlay transaksi pending", () => {
    const customerProfiles = [
      {
        no: 1,
        nama: "Mas Andi",
        frekuensiHari: 1,
        totalTelur: 150,
        totalTahu: 0,
        infoHakBonus: "Belum",
        statusPemberianBonus: "-",
        totalOmzet: 240000,
        kontribusiLaba: 35000,
        terakhirBelanja: "2026-12-01",
        statusLoyalitas: "👑 VIP / Grosir"
      }
    ];
    const syncedDebts = [
      {
        jenis: "Utang Lama",
        tanggal: "26/09/2023",
        nama: "Dg. Nanring",
        barang: "Sisa utang",
        sisa: 205000
      }
    ];
    const localCustomers = [
      {
        id: "bu rina",
        nama: "Bu Rina",
        aliasNote: "Baju hijau",
        whatsapp: "0812345",
        bonusGivenLocal: false
      }
    ];
    const topThr = [
      { rank: 1, nama: "Mas Andi", omzet: 240000, laba: 35000, frekuensiHari: 1, statusLoyalitas: "👑 VIP / Grosir" }
    ];
    const pendingTransactions = [
      buildSaleTransaction({
        clientTxId: "ov-1",
        txDate: "2026-12-20",
        customerName: "Mas Andi",
        product: findSku("Telur (K)"),
        qty: 150, // totalTelur jadi 300 -> berhak bonus! (5 rak x 49rb = 245rb)
        paidAmount: 245000
      }),
      buildDebtPaymentTransaction({
        clientTxId: "ov-2",
        txDate: "2026-12-20",
        customerName: "Dg. Nanring",
        paidAmount: 5000
      })
    ];

    const merged = buildMergedCustomerProfiles({
      customerProfiles,
      syncedDebts,
      localCustomers,
      aliases: [],
      topThr,
      pendingTransactions,
      referenceDateStr: "2026-12-20"
    });

    const andi = merged.find((p) => p.nama === "Mas Andi");
    expect(andi.thrRank).toBe(1);
    expect(andi.pendingCount).toBe(1);
    expect(andi.totalTelur).toBe(300);
    expect(andi.totalOmzet).toBe(485000);
    expect(andi.bonus.isEligibleBonus).toBe(true);
    expect(andi.frekuensiHari).toBe(2);

    const nanring = merged.find((p) => p.nama === "Dg. Nanring");
    expect(nanring.isDebtArchive).toBe(true);
    expect(nanring.sisaUtang).toBe(200000);
    expect(nanring.pendingCount).toBe(1);

    const rina = merged.find((p) => p.nama === "Bu Rina");
    expect(rina.isLocalOnly).toBe(true);
    expect(rina.aliasNote).toBe("Baju hijau");

    // Uji penanda >= 14 hari tidak datang untuk VIP / Aktif tanpa transaksi pending
    const inactiveCheck = buildMergedCustomerProfiles({
      customerProfiles,
      syncedDebts: [],
      localCustomers: [],
      aliases: [],
      topThr: [],
      pendingTransactions: [],
      referenceDateStr: "2026-12-20"
    });
    expect(inactiveCheck[0].daysSinceLast).toBe(19);
    expect(inactiveCheck[0].isInactiveWarning).toBe(true);
  });
});

describe("Pending Pembayaran & Pembeda Telur / Tahu", () => {
  it("Mendeteksi jenis Telur vs Tahu secara akurat untuk pewarnaan Riwayat", () => {
    expect(isEggItemName("Telur (K)")).toBe(true);
    expect(isTahuItemName("Telur (K)")).toBe(false);
    expect(isTahuItemName("Tahu (B)")).toBe(true);
    expect(isEggItemName("Tahu (B)")).toBe(false);
  });

  it("Menyimpan transaksi Pending Pembayaran dengan bayar 0, utang 0, dan ditahan dari upload/utang", async () => {
    const txs = buildCartSaleTransactions({
      cartItems: [
        { productName: "Tahu (B)", qty: 4, isPriceOverridden: false, finalTotalOverride: 0 }
      ],
      txDate: "2026-12-21",
      customerName: "Bu Ani",
      totalPaidAmount: 40000,
      paymentStatus: "pending_payment"
    });

    expect(txs).toHaveLength(1);
    const pendingPayTx = txs[0];
    expect(pendingPayTx.final_total).toBe(40000);
    expect(pendingPayTx.paid_amount).toBe(0);
    expect(pendingPayTx.remaining_debt).toBe(0);
    expect(pendingPayTx.payment_status).toBe("pending_payment");
    expect(pendingPayTx.status_label).toBe("⏳ Pending Bayar");

    // Tidak masuk Daftar Utang maupun overlay Pelanggan sebelum konfirmasi bayar
    expect(aggregateCustomerDebts([], [pendingPayTx], [], "")).toHaveLength(0);
    expect(
      buildMergedCustomerProfiles({ pendingTransactions: [pendingPayTx] })
    ).toHaveLength(0);
  });

  it("Konfirmasi bayar sebagian (mis. bayar 2 dari 4 Tahu Besar) otomatis mencatat Sisa Utang", () => {
    const [pendingPayTx] = buildCartSaleTransactions({
      cartItems: [
        { productName: "Tahu (B)", qty: 4, isPriceOverridden: false, finalTotalOverride: 0 }
      ],
      txDate: "2026-12-21",
      customerName: "Bu Ani",
      paymentStatus: "pending_payment"
    });

    // Bayar sebagian (Rp20.000 dari Rp40.000) -> sisa Rp20.000 jadi Utang
    const partial = settlePendingPaymentTransaction(pendingPayTx, {
      paidAmount: 20000,
      paymentMethod: "Tunai",
      customerName: "Bu Ani"
    });
    expect(partial.updatedTx.payment_status).toBe("settled");
    expect(partial.updatedTx.paid_amount).toBe(20000);
    expect(partial.updatedTx.remaining_debt).toBe(20000);
    expect(partial.updatedTx.status_label).toBe("⚠️ Belum Lunas");
    expect(partial.changeAmount).toBe(0);

    // Langsung terbaca di Daftar Utang
    const debts = aggregateCustomerDebts([], [partial.updatedTx], [], "");
    expect(debts).toHaveLength(1);
    expect(debts[0].effectiveRemaining).toBe(20000);

    // Bayar lebih (Rp50.000 untuk Rp40.000) -> dicatat Lunas Rp40.000 + Kembalian Rp10.000
    const over = settlePendingPaymentTransaction(pendingPayTx, {
      paidAmount: 50000,
      paymentMethod: "QRIS",
      customerName: "Bu Ani"
    });
    expect(over.updatedTx.paid_amount).toBe(40000);
    expect(over.updatedTx.remaining_debt).toBe(0);
    expect(over.updatedTx.payment_method).toBe("QRIS");
    expect(over.updatedTx.status_label).toBe("✅ Lunas");
    expect(over.changeAmount).toBe(10000);

    // Bayar kurang tanpa nama pelanggan -> ditolak
    expect(() =>
      settlePendingPaymentTransaction(pendingPayTx, {
        paidAmount: 10000,
        customerName: "-"
      })
    ).toThrow(/nama pelanggan/i);
  });
});

describe("Stok Telur & Tahu (Stok_Telur & Stok_Tahu)", () => {
  it("Konversi Rak ke Butir dan format fisik Telur & Tahu cocok dengan rumus Sheets", () => {
    expect(convertRakToButir(10)).toBe(300);
    expect(convertRakToButir(2.5)).toBe(75);
    expect(formatTelurPhysicalStock(200)).toBe("6 Rak 20 Butir");
    expect(formatTelurPhysicalStock(-305)).toBe("⚠️ Minus 305 Butir");
    expect(formatTahuPhysicalStock(64)).toBe("64 Bungkus");
    expect(formatTahuPhysicalStock(-95)).toBe("⚠️ Minus 95 Bks");
  });

  it("computeLiveStocks menggabungkan Sheets, mutasi stok pending, dan penjualan pending lokal", () => {
    const syncedStocks = [
      { name: "Telur (SK)", jenis: "Telur", unit: "Butir", masuk: 200, keluarNonJual: 0, terjualKasir: 0, sisa: 200, order: 1 },
      { name: "Tahu (K)", jenis: "Tahu", unit: "Bungkus", masuk: 125, keluarNonJual: 0, terjualKasir: 61, sisa: 64, order: 6 }
    ];
    const pendingStockLogs = [
      buildStockLogEntry({
        clientStockId: "stk-1",
        stockDate: "2026-12-21",
        itemName: "Telur (SK)",
        qty: 300,
        status: "Masuk",
        note: "10 Rak pagi"
      }),
      buildStockLogEntry({
        clientStockId: "stk-2",
        stockDate: "2026-12-21",
        itemName: "Telur (SK)",
        qty: 10,
        status: "Keluar",
        note: "Pecah"
      })
    ];
    const pendingTransactions = [
      buildSaleTransaction({
        clientTxId: "sale-1",
        txDate: "2026-12-21",
        customerName: "-",
        product: findSku("Telur (SK)"),
        qty: 45
      }),
      buildSaleTransaction({
        clientTxId: "sale-2",
        txDate: "2026-12-21",
        customerName: "-",
        product: findSku("Tahu (K)"),
        qty: 10
      })
    ];

    const live = computeLiveStocks({
      products: DEFAULT_PRODUCTS,
      syncedStocks,
      pendingStockLogs,
      pendingTransactions
    });

    expect(live).toHaveLength(8);

    const telurSk = live.find((s) => s.name === "Telur (SK)");
    expect(telurSk.totalMasuk).toBe(500); // 200 + 300
    expect(telurSk.totalKeluar).toBe(10);
    expect(telurSk.totalTerjual).toBe(45);
    expect(telurSk.sisa).toBe(445); // 500 - 10 - 45 = 445 -> 14 Rak 25 Butir
    expect(telurSk.physicalDisplay).toBe("14 Rak 25 Butir");

    const tahuSegitiga = live.find((s) => s.name === "Tahu Segitiga");
    expect(tahuSegitiga.totalTerjual).toBe(71); // 61 + 10
    expect(tahuSegitiga.sisa).toBe(54); // 125 - 71
    expect(tahuSegitiga.physicalDisplay).toBe("54 Bungkus");
  });

  it("Tahu Segitiga menggabungkan Tahu (K) & (B) untuk masuk, keluar, penjualan, dan bonus; default supplier Anny & Pak Amir", () => {
    expect(TAHU_STOCK_GROUPS).toEqual([
      "Tahu Segitiga",
      "Tahu Kotak",
      "Tahu Gilingan"
    ]);
    expect(DEFAULT_STOCK_TAHU_SUPPLIERS).toEqual(["Anny", "Pak Amir"]);
    expect(normalizeTahuStockKey("Tahu (K)")).toBe("Tahu Segitiga");
    expect(normalizeTahuStockKey("Tahu (B)")).toBe("Tahu Segitiga");
    expect(normalizeTahuStockKey("Tahu Segitiga")).toBe("Tahu Segitiga");
    expect(normalizeTahuStockKey("Tahu (KO)")).toBe("Tahu Kotak");
    expect(normalizeTahuStockKey("Tahu (G)")).toBe("Tahu Gilingan");

    const findSku = (name) => DEFAULT_PRODUCTS.find((p) => p.name === name);
    const live = computeLiveStocks({
      products: DEFAULT_PRODUCTS,
      syncedStocks: [
        { name: "Tahu (K)", masuk: 100, keluarNonJual: 2, terjualKasir: 60 },
        { name: "Tahu (B)", masuk: 80, keluarNonJual: 1, terjualKasir: 70 },
        { name: "Tahu Kotak", masuk: 20, keluarNonJual: 0, terjualKasir: 5 },
        { name: "Tahu Gilingan", masuk: 4, keluarNonJual: 0, terjualKasir: 1 }
      ],
      pendingStockLogs: [
        buildStockLogEntry({
          clientStockId: "stk-sg-1",
          stockDate: "2026-12-22",
          itemName: "Tahu Segitiga",
          qty: 50,
          status: "Masuk",
          note: "[Anny]"
        })
      ],
      pendingTransactions: [
        buildSaleTransaction({
          clientTxId: "sale-k",
          txDate: "2026-12-22",
          customerName: "-",
          product: findSku("Tahu (K)"),
          qty: 12
        }),
        buildSaleTransaction({
          clientTxId: "sale-b",
          txDate: "2026-12-22",
          customerName: "-",
          product: findSku("Tahu (B)"),
          qty: 8
        }),
        buildBonusTransaction({
          clientTxId: "bonus-b",
          txDate: "2026-12-22",
          customerName: "Mas Andi",
          itemName: "Tahu (B)",
          qty: 1
        })
      ]
    });

    const seg = live.find((s) => s.name === "Tahu Segitiga");
    expect(seg.totalMasuk).toBe(230); // 100 + 80 + 50
    expect(seg.totalKeluar).toBe(3); // 2 + 1
    expect(seg.totalTerjual).toBe(151); // 60 + 70 + 12 + 8 + 1
    expect(seg.sisa).toBe(76); // 230 - 3 - 151
    expect(seg.physicalDisplay).toBe("76 Bungkus");

    const kotak = live.find((s) => s.name === "Tahu Kotak");
    expect(kotak.sisa).toBe(15);

    const gil = live.find((s) => s.name === "Tahu Gilingan");
    expect(gil.sisa).toBe(3);
  });
});

describe("Terjual Hari Ini & Setor Uang Tahu", () => {
  it("getDailySoldBreakdown menghitung seluruh penjualan (termasuk Utang) & mengecualikan Tahu (G) dari wajib setor", () => {
    const txs = [
      buildSaleTransaction({
        clientTxId: "t1",
        txDate: "2026-12-21",
        customerName: "Pak A",
        product: findSku("Tahu (B)"),
        qty: 50,
        paidAmount: 0 // utang penuh tetap dihitung terjual & wajib setor
      }),
      buildSaleTransaction({
        clientTxId: "t2",
        txDate: "2026-12-21",
        customerName: "Pak B",
        product: findSku("Tahu (K)"),
        qty: 65
      }),
      buildSaleTransaction({
        clientTxId: "t3",
        txDate: "2026-12-21",
        customerName: "Bu C",
        product: findSku("Tahu (G)"),
        qty: 4
      }),
      buildSaleTransaction({
        clientTxId: "t4",
        txDate: "2026-12-21",
        customerName: "-",
        product: findSku("Telur (K)"),
        qty: 45
      })
    ];

    const summary = getDailySoldBreakdown(txs, "2026-12-21");
    expect(summary.telurTotalButir).toBe(45);
    expect(summary.telurPhysicalDisplay).toBe("1 Rak 15 Butir");
    expect(summary.tahuSetoranBungkus).toBe(115);
    expect(summary.tahuGilinganBungkus).toBe(4);
    expect(summary.tahuAllBungkus).toBe(119);
  });

  it("Kalkulasi Setoran Tahu cocok persis dengan contoh laporan harian (habis semua vs ada sisa pulang)", () => {
    // Contoh 1: 152 bks habis semua, bulat atas Rp40.000 + celengan Rp20.000 = Rp1.308.000
    const habis = calculateSetoranTahu({
      dibawa: 152,
      pulang: 0,
      roundingMode: "ceil",
      celengan: 20000
    });
    expect(habis.tahuTerjual).toBe(152);
    expect(habis.modalKotor).toBe(1368000);
    expect(habis.gajiFloor).toBe(35000);
    expect(habis.gajiCeil).toBe(40000);
    expect(habis.gajiAntar).toBe(40000);
    expect(habis.totalSetor).toBe(1308000);

    const textHabis = buildSetoranReportText({
      setorDate: "2026-12-19",
      ...habis
    });
    expect(formatIndonesianLongDate("2026-12-19")).toBe("Sabtu, 19 Desember 2026");
    expect(textHabis).toBe(
      "*Sabtu, 19 Desember 2026*\n\nTahu terjual: 152 bks\nRp1.368.000\n\nPotong: Rp40.000 + Rp20.000\n*Total: Rp1.308.000*"
    );

    // Contoh 2: 160 dibawa - 45 pulang = 115 bks terjual; default floor Rp25.000, ceil Rp30.000 -> Rp985.000
    const sisaFloor = calculateSetoranTahu({
      dibawa: 160,
      pulang: 45,
      roundingMode: "floor",
      celengan: 20000
    });
    expect(sisaFloor.tahuTerjual).toBe(115);
    expect(sisaFloor.modalKotor).toBe(1035000);
    expect(sisaFloor.gajiFloor).toBe(25000);
    expect(sisaFloor.gajiAntar).toBe(25000);
    expect(sisaFloor.totalSetor).toBe(990000);

    const sisaCeil = calculateSetoranTahu({
      dibawa: 160,
      pulang: 45,
      roundingMode: "ceil",
      celengan: 20000
    });
    expect(sisaCeil.gajiAntar).toBe(30000);
    expect(sisaCeil.totalSetor).toBe(985000);

    const textSisa = buildSetoranReportText({
      setorDate: "2023-12-08",
      ...sisaCeil
    });
    expect(textSisa).toContain("- Tahu yang dibawa ke pasar: 160 bks");
    expect(textSisa).toContain("- Tahu pulang: 45 bks");
    expect(textSisa).toContain("Tahu terjual: 115 bks\nRp1.035.000\n\nPotong: Rp30.000 + Rp20.000\n*Total: Rp985.000*");
  });

  it("Audit Setoran: jumlah 3 baris Arus_Kas === modalKotor (anti double-counting), upsert 1 tanggal, modal dinamis, & tanggal jam 04:30 WITA", () => {
    // (a) Pembuktian anti double-counting 3 baris Arus_Kas pada 152 bks & 115 bks
    for (const sample of [
      { dibawa: 152, pulang: 0, roundingMode: "ceil", expectedModal: 1368000 },
      { dibawa: 160, pulang: 45, roundingMode: "ceil", expectedModal: 1035000 }
    ]) {
      const calc = calculateSetoranTahu({
        dibawa: sample.dibawa,
        pulang: sample.pulang,
        roundingMode: sample.roundingMode,
        celengan: 20000
      });
      const sumTigaBarisArusKas =
        calc.totalSetor + calc.gajiAntar + calc.celengan;
      expect(calc.modalKotor).toBe(sample.expectedModal);
      expect(sumTigaBarisArusKas).toBe(calc.modalKotor);
    }

    // (b) Revisi / upsert pada tanggal sama mempertahankan clientSetorId & memperbarui total
    const awal = buildSetoranEntry({
      clientSetorId: "setor-2026-12-21",
      setorDate: "2026-12-21",
      tahuDibawa: 160,
      tahuPulang: 45,
      roundingMode: "floor",
      celengan: 20000
    });
    const revisi = buildSetoranEntry({
      clientSetorId: awal.client_setor_id,
      setorDate: "2026-12-21",
      tahuDibawa: 160,
      tahuPulang: 40,
      roundingMode: "ceil",
      celengan: 20000
    });
    expect(revisi.client_setor_id).toBe(awal.client_setor_id);
    expect(revisi.tahu_terjual).toBe(120);
    expect(revisi.total_setor).toBe(120 * 9000 - 30000 - 20000);

    // (c) Tanggal lokal jam 04:30 WITA (UTC 20:30 hari sebelumnya) TIDAK boleh mundur ke kemarin
    const subuhLocal = new Date(2026, 11, 21, 4, 30, 0);
    expect(getTodayDateString(subuhLocal)).toBe("2026-12-21");

    // (d) Modal tahu tetap Rp9.000 (tidak lagi ditarik dari Referensi_Harga)
    expect(HARGA_MODAL_TAHU).toBe(9000);
    const fixedCalc = calculateSetoranTahu({
      dibawa: 100,
      pulang: 0,
      modalPerBks: HARGA_MODAL_TAHU
    });
    expect(fixedCalc.modalKotor).toBe(900000);
  });

  it("Multi penggoreng (Anny, Pak Amir, Ika): Pak Amir tanpa gaji antar & celengan menghasilkan laporan murni tahu", () => {
    expect(DEFAULT_TAHU_SUPPLIERS.map((s) => s.name)).toEqual([
      "Anny",
      "Pak Amir",
      "Ika"
    ]);
    const pakAmirCfg = DEFAULT_TAHU_SUPPLIERS.find((s) => s.name === "Pak Amir");
    expect(pakAmirCfg.defaultRoundingMode).toBe("none");
    expect(pakAmirCfg.defaultCelengan).toBe(0);

    const pakAmirCalc = calculateSetoranTahu({
      dibawa: 30,
      pulang: 0,
      roundingMode: pakAmirCfg.defaultRoundingMode,
      celengan: pakAmirCfg.defaultCelengan
    });
    expect(pakAmirCalc.modalKotor).toBe(270000);
    expect(pakAmirCalc.gajiAntar).toBe(0);
    expect(pakAmirCalc.celengan).toBe(0);
    expect(pakAmirCalc.totalSetor).toBe(270000);

    const waText = buildSetoranReportText({
      setorDate: "2026-12-19",
      ...pakAmirCalc
    });
    expect(waText).toBe(
      "*Sabtu, 19 Desember 2026*\n\nTahu terjual: 30 bks\n*Total: Rp270.000*"
    );

    const entryAmir = buildSetoranEntry({
      clientSetorId: "setor-amir-1",
      setorDate: "2026-12-19",
      supplierName: "Pak Amir",
      tahuDibawa: 30,
      tahuPulang: 0,
      roundingMode: "none",
      celengan: 0
    });
    expect(entryAmir.supplier_name).toBe("Pak Amir");
  });
});


describe("Pengeluaran Harian (Arus_Kas Tipe = Keluar) & Revisi Setoran ke 0", () => {
  it("Validasi payload pengeluaran: Tipe Keluar, tag [Tunai]/[Transfer]/[QRIS], Prive, ID exp-, & tanggal 04:30 WITA", async () => {
    expect(PENGELUARAN_CATEGORIES).toContain("Prive");
    expect(PENGELUARAN_CATEGORIES).toContain("Kulakan");
    expect(PENGELUARAN_CATEGORIES).toContain("Operasional & Gaji");
    expect(PENGELUARAN_CATEGORIES).toContain("Admin & Pajak");
    expect(formatPengeluaranKeterangan("Transfer", "Beli rak")).toBe(
      "[Transfer] Beli rak"
    );
    expect(formatPengeluaranKeterangan("QRIS", "[QRIS] Parkir")).toBe(
      "[QRIS] Parkir"
    );

    const subuhDate = getTodayDateString(new Date(2026, 11, 21, 4, 30, 0));
    expect(subuhDate).toBe("2026-12-21");

    const expToko = buildPengeluaranEntry({
      expenseDate: subuhDate,
      category: "Operasional & Gaji",
      item: "Beli kantong kresek 2 pack",
      amount: 18000,
      paymentMethod: "Tunai",
      note: "Toko plastik"
    });
    expect(expToko.client_tx_id.startsWith("exp-")).toBe(true);
    expect(expToko.tipe).toBe("Keluar");
    expect(expToko.keterangan_sheet).toBe("[Tunai] Toko plastik");

    const expPrive = buildPengeluaranEntry({
      expenseDate: subuhDate,
      category: "Prive",
      item: "Belanja dapur",
      amount: 25000,
      paymentMethod: "QRIS"
    });
    expect(expPrive.category).toBe("Prive");
    expect(expPrive.keterangan_sheet).toBe("[QRIS]");

    // Item kosong atau nominal <= 0 wajib ditolak
    expect(() =>
      buildPengeluaranEntry({ item: "", amount: 10000 })
    ).toThrow(/wajib diisi/i);
    expect(() =>
      buildPengeluaranEntry({ item: "Es batu", amount: 0 })
    ).toThrow(/lebih dari Rp0/i);
  });

});

describe("Audit Prioritas 1-3: Recalculate Laba Pending, Tail Sync >1.000 Baris, & apps-script/Code.gs", () => {
  it("recalculatePendingProfitFromMaster memperbarui net_profit memakai modal baru tanpa mengubah bayar/utang", () => {
    const oldProducts = DEFAULT_PRODUCTS.map((p) => {
      if (p.name === "Telur (S)") return { ...p, modalRakBks: 45000, modalButir: 1500 };
      if (p.name === "Telur (K)") return { ...p, modalRakBks: 41000, modalButir: 1366.67 };
      return p;
    });

    const txOldS = buildSaleTransaction({
      clientTxId: "recalc-1",
      txDate: "2026-12-20",
      customerName: "Dg. Kumis",
      product: oldProducts.find((p) => p.name === "Telur (S)"),
      qty: 30,
      paidAmount: 0
    });
    expect(txOldS.net_profit).toBe(7000);
    expect(txOldS.remaining_debt).toBe(52000);

    // Transaksi custom harga & synced & pelunasan tidak boleh berubah bayar/utang atau ikut tersentuh jika synced
    const txSynced = {
      ...buildSaleTransaction({
        clientTxId: "recalc-synced",
        txDate: "2026-12-20",
        customerName: "-",
        product: oldProducts.find((p) => p.name === "Telur (S)"),
        qty: 30
      }),
      sync_status: "synced"
    };
    const txPelunasan = buildDebtPaymentTransaction({
      clientTxId: "recalc-pay",
      txDate: "2026-12-20",
      customerName: "Dg. Kumis",
      paidAmount: 25000
    });

    const res = recalculatePendingProfitFromMaster(
      [txOldS, txSynced, txPelunasan],
      DEFAULT_PRODUCTS
    );

    expect(res.updatedCount).toBe(1);
    expect(res.totalOldProfit).toBe(7000);
    expect(res.totalNewProfit).toBe(5000);
    expect(res.profitDelta).toBe(-2000);

    const updated = res.updatedTransactions[0];
    expect(updated.net_profit).toBe(5000);
    expect(updated.final_total).toBe(52000);
    expect(updated.paid_amount).toBe(0);
    expect(updated.remaining_debt).toBe(52000);
  });
});

describe("Riwayat Harga Berbasis Tanggal (Referensi_Harga!A3:K), Weighted Average, & Sortir", () => {
  const sampleHistory = [
    // Sengaja urut acak (Desember dulu, baru Maret, lalu 21 Des)
    {
      no: 1,
      tanggalBerlaku: "2026-12-20",
      sku: "Telur (S)",
      satuan: "Rak",
      jualRakBks: 51000,
      jualButir: 1700,
      modalRakBks: 46000,
      modalButir: 1533.33,
      qtyRak: 0,
      nota: "Master Default"
    },
    {
      no: 15,
      tanggalBerlaku: "2026-03-05",
      sku: "Telur (S)",
      satuan: "Rak",
      jualRakBks: 44000,
      jualButir: 1500,
      modalRakBks: 39000,
      modalButir: 1300,
      qtyRak: 30,
      nota: "00001201"
    },
    {
      no: 69,
      tanggalBerlaku: "2026-12-21",
      sku: "Telur (S)",
      satuan: "Rak",
      jualRakBks: 52000,
      jualButir: 1800,
      modalRakBks: 47000,
      modalButir: 1566.67,
      qtyRak: 67.93,
      nota: "00008514"
    },
    {
      no: 70,
      tanggalBerlaku: "2026-12-21",
      sku: "Telur (K)",
      satuan: "Rak",
      jualRakBks: 49000,
      jualButir: 1700,
      modalRakBks: 47000,
      modalButir: 1566.67,
      qtyRak: 8.07,
      nota: "00008514"
    }
  ];

  it("resolvePriceForDate memilih harga sesuai tanggal transaksi (Maret, kemarin, dan hari ini)", () => {
    const maret = resolvePriceForDate("Telur (S)", "2026-03-10", sampleHistory);
    expect(maret.modalRakBks).toBe(39000);
    expect(maret.jualRakBks).toBe(44000);
    expect(maret.jualButir).toBe(1500);
    expect(maret.tanggalBerlaku).toBe("2026-03-05");
    expect(maret.effectiveFrom).toBe("2026-03-06");

    // Aturan H+1: pada tanggal nota masuk (2026-12-21), nota 2026-12-21 BELUM berlaku!
    // Harus masih memakai nota sebelumnya (2026-12-20).
    const tglMasukNota = resolvePriceForDate("Telur (S)", "2026-12-21", sampleHistory);
    expect(tglMasukNota.modalRakBks).toBe(46000);
    expect(tglMasukNota.jualRakBks).toBe(51000);
    expect(tglMasukNota.jualButir).toBe(1700);
    expect(tglMasukNota.tanggalBerlaku).toBe("2026-12-20");

    // Pada H+1 (2026-12-22), nota 2026-12-21 baru mulai berlaku!
    const keesokanHari = resolvePriceForDate("Telur (S)", "2026-12-22", sampleHistory);
    expect(keesokanHari.modalRakBks).toBe(47000);
    expect(keesokanHari.jualRakBks).toBe(52000);
    expect(keesokanHari.jualButir).toBe(1800);
    expect(keesokanHari.tanggalBerlaku).toBe("2026-12-21");
    expect(keesokanHari.effectiveFrom).toBe("2026-12-22");

    // Tanggal sebelum catatan pertama fallback ke catatan paling awal
    const januari = resolvePriceForDate("Telur (S)", "2026-01-10", sampleHistory);
    expect(januari.modalRakBks).toBe(39000);
    expect(januari.tanggalBerlaku).toBe("2026-03-05");
  });

  it("Harga Tahu selalu tetap (K/B/KO modal 9k jual 10k; G modal 0 jual 10k) & sanitizeCatalogProducts membersihkan cache rusak", () => {
    const poisonedHistory = [
      {
        tanggalBerlaku: "2026-12-01",
        sku: "Tahu (K)",
        jualRakBks: 99000,
        modalRakBks: 88000,
        qtyRak: 10
      },
      {
        tanggalBerlaku: "2026-12-01",
        sku: "Tahu (G)",
        jualRakBks: 50000,
        modalRakBks: 20000,
        qtyRak: 5
      }
    ];
    for (const sku of ["Tahu (K)", "Tahu (B)", "Tahu (KO)"]) {
      const p = resolvePriceForDate(sku, "2026-12-22", poisonedHistory);
      expect(p.jualRakBks).toBe(10000);
      expect(p.modalRakBks).toBe(9000);
      expect(p.isFixedTahu).toBe(true);
    }
    const g = resolvePriceForDate("Tahu (G)", "2026-12-22", poisonedHistory);
    expect(g.jualRakBks).toBe(10000);
    expect(g.modalRakBks).toBe(0);
    expect(g.isFixedTahu).toBe(true);
    expect(FIXED_TAHU_PRODUCTS).toHaveLength(4);

    // Simulasi cache IndexedDB tablet rusak akibat deployment lama @7 (nama SKU jadi string Date & harga 0)
    const cleaned = sanitizeCatalogProducts([
      { name: "Fri Jan 02 2026 00:00:00 GMT+0800 (Central Indonesia Time)", jualRakBks: 0, modalRakBks: 57000, jenis: "Telur" },
      { name: "Mon Jan 05 2026 00:00:00 GMT+0800 (Central Indonesia Time)", jualRakBks: 0, modalRakBks: 57000, jenis: "Telur" }
    ]);
    expect(cleaned).toHaveLength(9);
    expect(cleaned.some((p) => p.name.includes("GMT+0800"))).toBe(false);
    expect(cleaned.find((p) => p.name === "Telur (S)").jualRakBks).toBe(52000);
    expect(cleaned.find((p) => p.name === "Tahu (G)").modalRakBks).toBe(0);
  });

  it("Weighted Average Telur (K) menghitung modal rata-rata tertimbang pada H+1 (2026-12-22) saat ada 2 nota di 2026-12-21", () => {
    const twoSources = [
      ...sampleHistory,
      {
        no: 71,
        tanggalBerlaku: "2026-12-21",
        sku: "Telur (K)",
        satuan: "Rak",
        jualRakBks: 49000,
        jualButir: 1700,
        modalRakBks: 42000,
        modalButir: 1400,
        qtyRak: 10,
        nota: "00008515"
      }
    ];
    const resolved = resolvePriceForDate("Telur (K)", "2026-12-22", twoSources);
    // (8.07 * 47000 + 10 * 42000) / (8.07 + 10) = 799290 / 18.07 = 44232.98 -> 44233
    expect(resolved.isWeightedAverage).toBe(true);
    expect(resolved.sourceCount).toBe(2);
    expect(resolved.modalRakBks).toBe(44233);
    expect(resolved.modalButir).toBeCloseTo(1474.43, 2);
  });

  it("computeAutoTelurPrices memakai aturan khusus SK (<=32k->39k, >=34k->+8k), K/S (+5k), B (+9k), ROUNDUP ke 100-an/butir, dan override", () => {
    const sk30 = computeAutoTelurPrices("Telur (SK)", 30000);
    expect(sk30.jualRakBks).toBe(39000);
    expect(sk30.jualButir).toBe(1300);

    const sk32 = computeAutoTelurPrices("Telur (SK)", 32000);
    expect(sk32.jualRakBks).toBe(39000);
    expect(sk32.jualButir).toBe(1300);

    const sk34 = computeAutoTelurPrices("Telur (SK)", 34000);
    expect(sk34.jualRakBks).toBe(42000);
    expect(sk34.jualButir).toBe(1400);

    const s = computeAutoTelurPrices("Telur (S)", 47000);
    expect(s.jualRakBks).toBe(52000);
    // 52000 / 30 = 1733.33 -> ROUNDUP(-2) = 1800
    expect(s.jualButir).toBe(1800);

    const b = computeAutoTelurPrices("Telur (B)", 47000);
    expect(b.jualRakBks).toBe(56000);
    // 56000 / 30 = 1866.67 -> ROUNDUP(-2) = 1900
    expect(b.jualButir).toBe(1900);

    const kOverride = computeAutoTelurPrices("Telur (K)", 47000, 49000);
    expect(kOverride.jualRakBks).toBe(49000);
    // 49000 / 30 = 1633.33 -> ROUNDUP(-2) = 1700
    expect(kOverride.jualButir).toBe(1700);
    expect(kOverride.isOverridden).toBe(true);
  });

  it("recalculatePendingProfitFromMaster mencocokkan setiap transaksi pending dengan tanggal transaksinya (aturan H+1)", () => {
    const prod21 = resolvePriceForDate("Telur (S)", "2026-12-21", sampleHistory);
    // Simulasikan transaksi tgl 21 (harus pakai nota tgl 20 = modal 46rb) & tgl 22 (harus pakai nota tgl 21 = modal 47rb)
    const wrongProd = { ...prod21, modalRakBks: 45000, modalButir: 1500 };

    const tx21 = buildSaleTransaction({
      clientTxId: "dt-21",
      txDate: "2026-12-21",
      customerName: "Pak A",
      product: wrongProd,
      qty: 30,
      paidAmount: 51000
    });
    const tx22 = buildSaleTransaction({
      clientTxId: "dt-22",
      txDate: "2026-12-22",
      customerName: "Pak B",
      product: wrongProd,
      qty: 30,
      finalTotalOverride: 51000,
      paidAmount: 51000
    });

    const recalc = recalculatePendingProfitFromMaster(
      [tx21, tx22],
      DEFAULT_PRODUCTS,
      sampleHistory
    );
    expect(recalc.updatedCount).toBe(2);
    const r21 = recalc.updatedTransactions.find((t) => t.client_tx_id === "dt-21");
    const r22 = recalc.updatedTransactions.find((t) => t.client_tx_id === "dt-22");
    // 2026-12-21 (H+1 dari 2026-12-20): modal 46rb -> 51rb - 46rb = 5000
    expect(r21.net_profit).toBe(5000);
    // 2026-12-22 (H+1 dari 2026-12-21): modal 47rb -> 51rb - 47rb = 4000, suggestedTotal naik jadi 52rb
    expect(r22.net_profit).toBe(4000);
    expect(r22.suggested_total).toBe(52000);
    expect(r22.final_total).toBe(51000);
  });

  it("combineRakAndButir & formatRakDecimalFromButir menghitung hasil sortir (8 Rak 2 Butir & 67 Rak 28 Butir)", () => {
    const qtyK = combineRakAndButir(8, 2);
    expect(qtyK).toBe(242);
    expect(formatRakDecimalFromButir(qtyK)).toBe(8.07);

    const qtyS = combineRakAndButir(67, 28);
    expect(qtyS).toBe(2038);
    expect(formatRakDecimalFromButir(qtyS)).toBe(67.93);
  });


  it("evaluateSortirBalance & buildSortirNotaBatch menghasilkan antrean Stok_Telur + Referensi_Harga pas selisih 0 (Nota 00008514)", () => {
    const bal = evaluateSortirBalance({
      targetSkRak: 5,
      targetSedangRak: 80,
      skRak: 5,
      skButir: 0,
      kRak: 8,
      kButir: 2,
      sRak: 67,
      sButir: 28,
      bRak: 4,
      bButir: 0
    });
    expect(bal.totalTargetButir).toBe(2550);
    expect(bal.totalSortirButir).toBe(2550);
    expect(bal.selisihButir).toBe(0);
    expect(bal.selisihSk).toBe(0);
    expect(bal.selisihSedang).toBe(0);
    expect(bal.isBalanced).toBe(true);

    const { stockEntries, priceEntries } = buildSortirNotaBatch({
      stockDate: "2026-12-21",
      nota: "00008514",
      modalSkRak: 34000,
      modalSedangRak: 47000,
      items: [
        { sku: "Telur (SK)", rak: 5, butir: 0 },
        { sku: "Telur (K)", rak: 8, butir: 2, overrideJualRak: 49000 },
        { sku: "Telur (S)", rak: 67, butir: 28 },
        { sku: "Telur (B)", rak: 4, butir: 0 }
      ]
    });

    expect(stockEntries).toHaveLength(4);
    expect(stockEntries.map((s) => [s.item_name, s.qty, s.status])).toEqual([
      ["Telur (SK)", 150, "Masuk"],
      ["Telur (K)", 242, "Masuk"],
      ["Telur (S)", 2038, "Masuk"],
      ["Telur (B)", 120, "Masuk"]
    ]);

    expect(priceEntries).toHaveLength(4);
    expect(priceEntries[1].sku).toBe("Telur (K)");
    expect(priceEntries[1].qtyRak).toBe(8.07);
    expect(priceEntries[1].modalRakBks).toBe(47000);
    expect(priceEntries[1].overrideJualRak).toBe(49000);
    expect(priceEntries[1].jualRakBks).toBe(49000);
    expect(priceEntries[2].sku).toBe("Telur (S)");
    expect(priceEntries[2].qtyRak).toBe(67.93);
    expect(priceEntries[2].jualRakBks).toBe(52000);
    expect(priceEntries[3].sku).toBe("Telur (B)");
    expect(priceEntries[3].jualRakBks).toBe(56000);
  });
});

describe("Kategori Pengeluaran Toko Pak Adam & Full Bonus Sync (Arus_Kas + Input_Harian + Stok + Monitoring_Loyalitas)", () => {
  it("PENGELUARAN_CATEGORIES hanya berisi 8 kategori pengeluaran resmi toko (tanpa BudgetBakers)", () => {
    expect(PENGELUARAN_CATEGORIES).toEqual([
      "Operasional & Gaji",
      "Kulakan",
      "Pembelian Aset",
      "Admin & Pajak",
      "Prive",
      "Penggantian",
      "Tabungan",
      "Lainnya"
    ]);
  });

  it("buildBonusTransaction membuat transaksi Bonus valid, mengurangi stok lokal, & menandai isBonusGiven tanpa menaikkan omzet", () => {
    const bonusTelur = buildBonusTransaction({
      clientTxId: "bonus-telur-1",
      txDate: "2026-12-22",
      customerName: "Mas Andi",
      itemName: "Telur (S)",
      qty: 5
    });
    expect(bonusTelur.category).toBe("Bonus");
    expect(bonusTelur.unit).toBe("Butir");
    expect(bonusTelur.final_total).toBe(0);
    expect(bonusTelur.paid_amount).toBe(0);
    expect(bonusTelur.remaining_debt).toBe(0);
    expect(bonusTelur.net_profit).toBe(0);
    expect(bonusTelur.status_label).toBe("🎁 Bonus");

    // Stok lokal ikut terpotong 5 butir Telur (S)
    const liveStocks = computeLiveStocks({
      products: DEFAULT_PRODUCTS,
      syncedStocks: [{ name: "Telur (S)", masuk: 100, keluarNonJual: 0, terjualKasir: 0 }],
      pendingStockLogs: [],
      pendingTransactions: [bonusTelur]
    });
    const telurS = liveStocks.find((s) => s.name === "Telur (S)");
    expect(telurS.localTerjual).toBe(5);
    expect(telurS.sisa).toBe(95);

    // Profil pelanggan langsung menampilkan isBonusGiven = true tanpa menaikkan totalTelur/totalOmzet
    const merged = buildMergedCustomerProfiles({
      customerProfiles: [
        {
          no: 1,
          nama: "Mas Andi",
          frekuensiHari: 3,
          totalTelur: 300,
          totalTahu: 0,
          infoHakBonus: "🎁 Dapat Bonus: 5 Butir Telur",
          statusPemberianBonus: "⚠️ Belum Diberi (5 Butir Telur)",
          totalOmzet: 520000,
          kontribusiLaba: 50000,
          terakhirBelanja: "2026-12-21",
          statusLoyalitas: "👑 VIP / Grosir"
        }
      ],
      pendingTransactions: [bonusTelur],
      referenceDateStr: "2026-12-22"
    });
    const andi = merged.find((p) => p.nama === "Mas Andi");
    expect(andi.isBonusGiven).toBe(true);
    expect(andi.totalTelur).toBe(300);
    expect(andi.totalOmzet).toBe(520000);
  });

});

describe("Catat Utang Manual Langsung di Daftar Utang (Utang!J:Q)", () => {
  it("buildManualDebtEntry & aggregateCustomerDebts menggabungkan utang manual lokal & menghitung sisa efektif", () => {
    const md = buildManualDebtEntry({
      clientDebtId: "debt-man-1",
      debtDate: "2026-12-20",
      customerName: "Dg. Kumis",
      detail: "Telur (S) 1 rak (catatan sementara)",
      amount: 52000
    });
    expect(md.client_debt_id).toBe("debt-man-1");
    expect(md.sync_status).toBe("pending");

    const aggregated = aggregateCustomerDebts([], [], [], "", [md]);
    expect(aggregated).toHaveLength(1);
    expect(aggregated[0].nama).toBe("Dg. Kumis");
    expect(aggregated[0].effectiveRemaining).toBe(52000);
    expect(aggregated[0].items[0].jenis).toBe("Utang Manual (Lokal)");
    expect(aggregated[0].items[0].barang).toBe("Telur (S) 1 rak (catatan sementara)");
  });


  it("aggregateCustomerDebts mendukung sorting terbesar, terkecil, terbaru, terlama, nama, & terbanyak_nota", () => {
    const synced = [
      { nama: "Budi", jenis: "Utang Lama", tanggal: "10/01/2025", barang: "Telur", sisa: 50000 },
      { nama: "Andi", jenis: "Piutang Baru", tanggal: "20/12/2026", barang: "Tahu", sisa: 20000 },
      { nama: "Citra", jenis: "Piutang Baru", tanggal: "15/06/2026", barang: "Telur", sisa: 100000 },
      { nama: "Andi", jenis: "Piutang Baru", tanggal: "18/12/2026", barang: "Telur", sisa: 10000 }
    ];
    expect(aggregateCustomerDebts(synced, [], [], "", [], "terbesar").map((d) => d.nama)).toEqual(["Citra", "Budi", "Andi"]);
    expect(aggregateCustomerDebts(synced, [], [], "", [], "terkecil").map((d) => d.nama)).toEqual(["Andi", "Budi", "Citra"]);
    expect(aggregateCustomerDebts(synced, [], [], "", [], "terbaru").map((d) => d.nama)).toEqual(["Andi", "Citra", "Budi"]);
    expect(aggregateCustomerDebts(synced, [], [], "", [], "terlama").map((d) => d.nama)).toEqual(["Budi", "Citra", "Andi"]);
    expect(aggregateCustomerDebts(synced, [], [], "", [], "nama").map((d) => d.nama)).toEqual(["Andi", "Budi", "Citra"]);
    expect(aggregateCustomerDebts(synced, [], [], "", [], "terbanyak_nota").map((d) => d.nama)).toEqual(["Andi", "Citra", "Budi"]);
  });
});

describe("Dashboard Keuntungan (Laba Harian, Mingguan, Bulanan, Tahunan)", () => {
  it("mergeDailyProfits menggabungkan data Sheets & transaksi pending lokal serta aggregateProfitByPeriod menghitung 4 periode", () => {
    const syncedDaily = [
      { date: "2026-01-29", omzet: 1000000, labaTelur: 150000, labaTahu: 99800, labaTotal: 249800, telurButir: 517, tahuBks: 151, txCount: 40 },
      { date: "2026-12-21", omzet: 800000, labaTelur: 120000, labaTahu: 50000, labaTotal: 170000, telurButir: 300, tahuBks: 50, txCount: 25 }
    ];
    const pendingTx = [
      buildSaleTransaction({
        clientTxId: "laba-tx-1",
        txDate: "2026-12-23",
        customerName: "-",
        product: DEFAULT_PRODUCTS.find((p) => p.name === "Telur (S)"),
        qty: 30
      }),
      buildSaleTransaction({
        clientTxId: "laba-tx-2",
        txDate: "2026-12-23",
        customerName: "-",
        product: DEFAULT_PRODUCTS.find((p) => p.name === "Tahu (B)"),
        qty: 10
      })
    ];

    const merged = mergeDailyProfits(syncedDaily, pendingTx);
    expect(merged).toHaveLength(3);
    expect(merged[2].date).toBe("2026-12-23");
    expect(merged[2].hasPending).toBe(true);
    expect(merged[2].labaTelur).toBe(5000);
    expect(merged[2].labaTahu).toBe(10000);
    expect(merged[2].labaTotal).toBe(15000);

    const daily = aggregateProfitByPeriod(merged, "daily");
    expect(daily.buckets).toHaveLength(3);
    expect(daily.totalLaba).toBe(249800 + 170000 + 15000);
    expect(daily.bestBucket.date ?? daily.bestBucket.key).toBe("2026-01-29");

    const weekly = aggregateProfitByPeriod(merged, "weekly");
    expect(weekly.buckets.length).toBeGreaterThanOrEqual(2);

    const monthly = aggregateProfitByPeriod(merged, "monthly");
    expect(monthly.buckets.map((b) => b.key)).toEqual(["2026-01", "2026-12"]);

    const yearly = aggregateProfitByPeriod(merged, "yearly");
    expect(yearly.buckets).toHaveLength(1);
    expect(yearly.buckets[0].key).toBe("2026");
    expect(yearly.buckets[0].labaTotal).toBe(434800);
  });

});

describe("Pembagian Keuangan Otomatis (Waterfall Allocation)", () => {
  const SAMPLE_POSTS = [
    { id: "pos-tagihan-rutin", name: "Tagihan Rutin Bulanan", type: "daily_target", amount: 139000, active: true, order: 1 },
    { id: "pos-pegadaian-1", name: "Perpanjang Pegadaian Cincin 1 (3,4g)", type: "daily_target", amount: 33000, active: true, order: 2 },
    { id: "pos-pegadaian-2", name: "Tabungan Lunas Pegadaian Cincin 2 (4,97g)", type: "daily_target", amount: 67000, active: true, order: 3 },
    { id: "pos-gaji-hilmy", name: "Gaji Pribadi Hilmy", type: "percent_remainder", amount: 60, active: true, order: 4 },
    { id: "pos-cadangan-toko", name: "Dana Cadangan & Modal Toko", type: "percent_remainder", amount: 40, active: true, order: 5 }
  ];

  it("DEFAULT_ALLOCATION_POSTS kosong agar user membuat pos sendiri tanpa tertimpa", () => {
    expect(DEFAULT_ALLOCATION_POSTS).toEqual([]);
  });

  it("Skenario 1: Laba di bawah total target prioritas (Rp160.000 < Rp239.000) membagi berurutan dan pos sisa dapat Rp0", () => {
    const res = calculateWaterfallAllocation({
      labaBersih: 160000,
      posts: SAMPLE_POSTS,
      dayMultiplier: 1
    });

    expect(res.totalPriorityTarget).toBe(239000); // 139k + 33k + 67k
    expect(res.allPriorityFulfilled).toBe(false);
    expect(res.remainderAfterPriority).toBe(0);

    const byId = Object.fromEntries(res.items.map((i) => [i.id, i]));
    expect(byId["pos-tagihan-rutin"].allocated).toBe(139000);
    expect(byId["pos-tagihan-rutin"].status).toBe("fulfilled");
    expect(byId["pos-pegadaian-1"].allocated).toBe(21000); // sisa 21k
    expect(byId["pos-pegadaian-1"].shortfall).toBe(12000);
    expect(byId["pos-pegadaian-1"].status).toBe("partial");
    expect(byId["pos-pegadaian-2"].allocated).toBe(0);
    expect(byId["pos-pegadaian-2"].status).toBe("unmet");
    expect(byId["pos-gaji-hilmy"].allocated).toBe(0);
    expect(byId["pos-cadangan-toko"].allocated).toBe(0);
  });

  it("Skenario 2: Laba pas target prioritas (Rp239.000) memenuhi semua pos wajib dan sisa bebas Rp0", () => {
    const res = calculateWaterfallAllocation({
      labaBersih: 239000,
      posts: SAMPLE_POSTS,
      dayMultiplier: 1
    });
    expect(res.allPriorityFulfilled).toBe(true);
    expect(res.totalPriorityShortfall).toBe(0);
    expect(res.remainderAfterPriority).toBe(0);
    const byId = Object.fromEntries(res.items.map((i) => [i.id, i]));
    expect(byId["pos-pegadaian-2"].allocated).toBe(67000);
    expect(byId["pos-gaji-hilmy"].allocated).toBe(0);
  });

  it("Skenario 3: Laba surplus (Rp339.000) & pengali 30 hari membagi sisa 60% / 40% dan validasi total persentase", () => {
    expect(validateAllocationPercentTotal(SAMPLE_POSTS).valid).toBe(true);
    const badPosts = SAMPLE_POSTS.map((p) =>
      p.id === "pos-gaji-hilmy" ? { ...p, amount: 70 } : p
    );
    expect(validateAllocationPercentTotal(badPosts).valid).toBe(false);

    const surplus = calculateWaterfallAllocation({
      labaBersih: 339000,
      posts: SAMPLE_POSTS,
      dayMultiplier: 1
    });
    expect(surplus.remainderAfterPriority).toBe(100000);
    const byId = Object.fromEntries(surplus.items.map((i) => [i.id, i]));
    expect(byId["pos-gaji-hilmy"].allocated).toBe(60000);
    expect(byId["pos-cadangan-toko"].allocated).toBe(40000);

    // Pengali 30 hari: target prioritas = 239.000 * 30 = 7.170.000; laba 8.170.000 -> sisa 1.000.000
    const monthly = calculateWaterfallAllocation({
      labaBersih: 8170000,
      posts: SAMPLE_POSTS,
      dayMultiplier: 30
    });
    expect(monthly.totalPriorityTarget).toBe(7170000);
    expect(monthly.remainderAfterPriority).toBe(1000000);
    const mById = Object.fromEntries(monthly.items.map((i) => [i.id, i]));
    expect(mById["pos-gaji-hilmy"].allocated).toBe(600000);
    expect(mById["pos-cadangan-toko"].allocated).toBe(400000);
  });
});

describe("Supabase Row Mappers & Pagination", () => {
  it("txToRow & rowToTx round-trip menyimpan payment_status pending_payment dengan aman", () => {
    const localTx = {
      client_tx_id: "tx-supa-1",
      tx_date: "2026-12-27",
      category: "Penjualan",
      customer_name: "Dg. Lau",
      item_name: "Telur (S)",
      qty: 30,
      unit: "Butir",
      suggested_total: 52000,
      final_total: 52000,
      paid_amount: 0,
      remaining_debt: 0,
      payment_method: "Tunai",
      payment_status: "pending_payment",
      status_label: "⏳ Pending Bayar",
      net_profit: 5000,
      created_by_email: "hilmyfhauzan8@gmail.com",
      created_by_name: "Hilmy",
      created_at: "2026-12-27T05:00:00.000Z"
    };
    const dbRow = txToRow(localTx);
    expect(dbRow.client_tx_id).toBe("tx-supa-1");
    expect(dbRow.payment_status).toBe("pending_payment");
    expect(dbRow.qty).toBe(30);
    expect(dbRow.created_by_name).toBe("Hilmy");
    expect(dbRow.created_by_email).toBe("hilmyfhauzan8@gmail.com");

    const back = rowToTx(dbRow);
    expect(back.sync_status).toBe("synced");
    expect(back.payment_status).toBe("pending_payment");
    expect(back.final_total).toBe(52000);
    expect(back.net_profit).toBe(5000);
    expect(back.created_by_name).toBe("Hilmy");
  });

  it("orderToRow & rowToOrder memetakan status open <-> pending dan pack/unpack items_json", () => {
    const row = orderToRow({
      id: "ord-1",
      customer_name: "Bu Sitti",
      pickup_date: "2026-12-28",
      item_name: "Tahu (B)",
      qty: 4,
      unit: "Bungkus",
      note: "Ambil pagi",
      status: "open"
    });
    expect(row.status).toBe("pending");
    expect(row.items_json).toEqual([
      { item_name: "Tahu (B)", qty: 4, unit: "Bungkus" }
    ]);

    const back = rowToOrder(row);
    expect(back.status).toBe("open");
    expect(back.item_name).toBe("Tahu (B)");
    expect(back.qty).toBe(4);
    expect(back.unit).toBe("Bungkus");
  });

  it("priceToRow, allocationPostToRow, dan view mappers menormalisasi tipe data dengan benar", () => {
    const pRow = priceToRow({
      client_price_id: "pr-1",
      tanggalBerlaku: "2026-12-21",
      sku: "Telur (S)",
      modalRakBks: 47000,
      jualRakBks: 52000,
      qtyRak: 67.93,
      nota: "00008514"
    });
    expect(pRow.sell_per_butir).toBe(1800);
    expect(pRow.cost_per_butir).toBeCloseTo(1566.67, 2);
    expect(rowToPrice(pRow, 0).tanggalBerlaku).toBe("2026-12-21");

    const aRow = allocationPostToRow({
      id: "pos-1",
      name: "Test Pos",
      type: "daily_target",
      amount: 50000,
      active: true,
      order: 1,
      dueDate: ""
    });
    expect(aRow.due_date).toBeNull();
    expect(rowToAllocationPost(aRow).dueDate).toBe("");

    expect(
      dailyProfitRowToLocal({
        date: "2026-12-27",
        omzet: "100000",
        laba_telur: "10000.5",
        laba_tahu: "5000",
        laba_total: "15000.5",
        telur_butir: "60",
        tahu_bks: "5",
        tx_count: "3"
      }).labaTotal
    ).toBe(15000.5);

    expect(
      stockSummaryRowToLocal({
        name: "Tahu Segitiga",
        jenis: "Tahu",
        unit: "Bungkus",
        masuk: "100",
        keluar_non_jual: "2",
        terjual_kasir: "40",
        sisa: "58",
        order: 6
      }).sisa
    ).toBe(58);

    const cp = customerProfileRowToLocal({
      no: 1,
      nama: "Dg. Lau",
      frekuensi_hari: 10,
      total_telur: 600,
      total_tahu: 50,
      total_omzet: "2500000",
      kontribusi_laba: "250000",
      terakhir_belanja: "2026-12-27",
      status_loyalitas: "👑 VIP / Grosir",
      hak_bonus_telur: 10,
      hak_bonus_tahu: 1
    });
    expect(cp.infoHakBonus).toBe("+10 btr Telur, +1 bks Tahu");
    expect(customerDebtRowToLocal({ jenis: "Utang Lama", nama: "A", sisa: "50000" }).sisa).toBe(50000);
  });

  it("fetchAllPaginated mengambil seluruh halaman > 1000 baris tanpa terpotong", async () => {
    const pages = [
      Array.from({ length: 1000 }, (_, i) => ({ id: i + 1 })),
      Array.from({ length: 1000 }, (_, i) => ({ id: i + 1001 })),
      Array.from({ length: 68 }, (_, i) => ({ id: i + 2001 }))
    ];
    let callIdx = 0;
    const mockClient = {
      from: () => ({
        select: () => ({
          range: () => ({
            order: async () => ({ data: pages[callIdx++] || [], error: null })
          })
        })
      })
    };
    const all = await fetchAllPaginated(mockClient, "transactions", {
      orderCol: "tx_date",
      ascending: false,
      pageSize: 1000
    });
    expect(all).toHaveLength(2068);
    expect(callIdx).toBe(3);
  });

  it("buildMergedCustomerProfiles tetap mereset bonus setelah transaksi Bonus tersinkron & tidak mendobel penjualan synced", () => {
    const syncedBonusTahu = {
      client_tx_id: "bonus-tahu-1",
      tx_date: "2026-12-28",
      category: "Bonus",
      customer_name: "Dg. Lau",
      item_name: "Tahu (B)",
      qty: 1,
      sync_status: "synced"
    };
    const syncedBonusTelur = {
      client_tx_id: "bonus-telur-1",
      tx_date: "2026-12-28",
      category: "Bonus",
      customer_name: "Dg. Lau",
      item_name: "Telur (S)",
      qty: 5,
      sync_status: "synced"
    };
    const syncedSale = {
      client_tx_id: "sale-synced-1",
      tx_date: "2026-12-28",
      category: "Penjualan",
      customer_name: "Dg. Lau",
      item_name: "Tahu (B)",
      qty: 10,
      final_total: 100000,
      net_profit: 10000,
      sync_status: "synced"
    };

    const profiles = buildMergedCustomerProfiles({
      customerProfiles: [
        {
          nama: "Dg. Lau",
          frekuensiHari: 5,
          totalTelur: 300,
          totalTahu: 50,
          totalOmzet: 1000000,
          kontribusiLaba: 120000,
          terakhirBelanja: "2026-12-28",
          statusLoyalitas: "⭐ Pelanggan Setia"
        }
      ],
      pendingTransactions: [syncedBonusTahu], // sengaja overlap untuk uji deduplikasi
      allTransactions: [syncedBonusTahu, syncedBonusTelur, syncedSale],
      referenceDateStr: "2026-12-29"
    });

    expect(profiles).toHaveLength(1);
    const lau = profiles[0];
    expect(lau.totalTahu).toBe(50); // tidak dobel dengan syncedSale
    expect(lau.bonus.tahuQty).toBe(0);
    expect(lau.bonus.telurQty).toBe(0);
    expect(lau.bonus.isEligibleBonus).toBe(false);
    expect(lau.isBonusGiven).toBe(true);
  });

  it("allocateSplitPaymentAcrossRows mendahulukan Tahu lalu Telur tanpa catatan ganda", () => {
    const raw = buildCartSaleTransactions({
      cartItems: [
        { productName: "Telur (S)", qty: 30, isPriceOverridden: false, finalTotalOverride: 0 },
        { productName: "Tahu (B)", qty: 2, isPriceOverridden: false, finalTotalOverride: 0 }
      ],
      products: DEFAULT_PRODUCTS,
      txDate: "2026-12-29",
      customerName: "Dg. Lau",
      totalPaidAmount: 72000,
      paymentMethod: "Campur",
      paymentStatus: "settled"
    });

    const allocated = allocateSplitPaymentAcrossRows(raw, [
      { method: "Tunai", amount: 30000 },
      { method: "QRIS", amount: 42000 }
    ]);

    const telurRow = allocated.find((r) => r.item_name === "Telur (S)");
    const tahuRow = allocated.find((r) => r.item_name === "Tahu (B)");

    expect(tahuRow.payment_method).toBe("Tunai");
    expect(tahuRow.paid_amount).toBe(20000);
    expect(tahuRow.remaining_debt).toBe(0);
    expect(tahuRow.notes).toBe("");

    expect(telurRow.payment_method).toBe("Campur");
    expect(telurRow.paid_amount).toBe(52000);
    expect(telurRow.remaining_debt).toBe(0);
    expect(telurRow.notes).toBe("Tunai Rp10.000 + QRIS Rp42.000");

    // Uji skenario pembayaran kurang (sisa utang jatuh di Telur)
    const partial = allocateSplitPaymentAcrossRows(raw, [
      { method: "QRIS", amount: 25000 },
      { method: "Tunai", amount: 15000 }
    ]);
    const pTahu = partial.find((r) => r.item_name === "Tahu (B)");
    const pTelur = partial.find((r) => r.item_name === "Telur (S)");
    expect(pTahu.payment_method).toBe("QRIS");
    expect(pTahu.paid_amount).toBe(20000);
    expect(pTahu.remaining_debt).toBe(0);
    expect(pTelur.payment_method).toBe("Campur");
    expect(pTelur.paid_amount).toBe(20000);
    expect(pTelur.remaining_debt).toBe(32000);
    expect(pTelur.status_label).toBe("⚠️ Belum Lunas");
    expect(pTelur.notes).toBe("QRIS Rp5.000 + Tunai Rp15.000");
  });

  it("buildAliasMatchSet & matchesCustomerQueryWithAliases cocok dua arah dan lewat catatan", () => {
    const aliases = [
      { lama: "Rizal", resmi: "Bang Rizal", catatan: "Jupiter Merah" }
    ];
    const fromOld = buildAliasMatchSet("rizal", aliases);
    const fromOfficial = buildAliasMatchSet("bang rizal", aliases);
    const fromNote = buildAliasMatchSet("jupiter", aliases);

    expect(matchesCustomerQueryWithAliases("Bang Rizal", "rizal", fromOld)).toBe(true);
    expect(matchesCustomerQueryWithAliases("Rizal", "bang rizal", fromOfficial)).toBe(true);
    expect(matchesCustomerQueryWithAliases("Bang Rizal", "jupiter", fromNote)).toBe(true);
    expect(matchesCustomerQueryWithAliases("Dg. Lau", "rizal", fromOld)).toBe(false);
  });

  it("pushPendingToSupabase melewati transaksi pending_payment agar tetap lokal", async () => {
    const uploadedRows = [];
    const confirmedIds = [];
    const mockClient = {
      from: () => ({
        upsert: async (chunk) => {
          uploadedRows.push(...chunk);
          return { error: null };
        }
      })
    };

    const res = await pushPendingToSupabase(mockClient, {
      pendingTransactions: [
        {
          client_tx_id: "tx-settled-1",
          tx_date: "2026-12-29",
          category: "Penjualan",
          customer_name: "Dg. Lau",
          item_name: "Tahu (B)",
          qty: 2,
          unit: "Bungkus",
          final_total: 20000,
          paid_amount: 20000,
          remaining_debt: 0,
          payment_method: "Tunai",
          payment_status: "settled"
        },
        {
          client_tx_id: "tx-pending-pay-1",
          tx_date: "2026-12-29",
          category: "Penjualan",
          customer_name: "Mas Bsr",
          item_name: "Tahu (K)",
          qty: 2,
          unit: "Bungkus",
          final_total: 20000,
          paid_amount: 0,
          remaining_debt: 0,
          payment_method: "Tunai",
          payment_status: "pending_payment"
        }
      ],
      onConfirmed: {
        transactions: async (ids) => confirmedIds.push(...ids)
      }
    });

    expect(res.transactions).toBe(1);
    expect(uploadedRows).toHaveLength(1);
    expect(uploadedRows[0].client_tx_id).toBe("tx-settled-1");
    expect(confirmedIds).toEqual(["tx-settled-1"]);
  });

  it("computeProfitPageOffsetForDate menemukan offset & bucket untuk tanggal tujuan", () => {
    const days = Array.from({ length: 25 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      omzet: 100000,
      labaTotal: 15000
    }));
    const latest = computeProfitPageOffsetForDate(days, "daily", "2026-12-25", 10);
    expect(latest.pageOffset).toBe(0);
    expect(latest.bucketKey).toBe("2026-12-25");
    expect(latest.exactMatch).toBe(true);

    const middle = computeProfitPageOffsetForDate(days, "daily", "2026-12-10", 10);
    expect(middle.pageOffset).toBe(1);
    expect(middle.bucketKey).toBe("2026-12-10");
    expect(middle.exactMatch).toBe(true);

    const monthly = computeProfitPageOffsetForDate(days, "monthly", "2026-12-05", 6);
    expect(monthly.pageOffset).toBe(0);
    expect(monthly.bucketKey).toBe("2026-12");
  });

  it("computeAutoDailyTarget membulatkan ke atas kelipatan Rp1.000 (Rp17.755 -> Rp18.000)", () => {
    const res = computeAutoDailyTarget(355100, "2027-01-01", "2027-01-20");
    expect(res.days).toBe(20);
    expect(res.rawDaily).toBe(17755);
    expect(res.roundedDaily).toBe(18000);

    const invalid = computeAutoDailyTarget(500000, "2027-01-20", "2027-01-01");
    expect(invalid.days).toBe(0);
    expect(invalid.roundedDaily).toBe(0);
  });

  it("aggregateProfitByPeriod merangkum penuh Jan-Des (bulanan) & Semua Tahun (tahunan) serta worstBucket", () => {
    const days = [
      { date: "2026-01-10", omzet: 500000, labaTelur: 50000, labaTahu: 20000, labaTotal: 70000 },
      { date: "2026-03-10", omzet: 100000, labaTelur: 10000, labaTahu: 5000, labaTotal: 15000 },
      { date: "2026-07-10", omzet: 300000, labaTelur: 30000, labaTahu: 10000, labaTotal: 40000 },
      { date: "2026-08-10", omzet: 250000, labaTelur: 25000, labaTahu: 10000, labaTotal: 35000 },
      { date: "2026-09-10", omzet: 200000, labaTelur: 20000, labaTahu: 10000, labaTotal: 30000 },
      { date: "2026-10-10", omzet: 220000, labaTelur: 22000, labaTahu: 10000, labaTotal: 32000 },
      { date: "2026-11-10", omzet: 240000, labaTelur: 24000, labaTahu: 10000, labaTotal: 34000 },
      { date: "2026-12-10", omzet: 260000, labaTelur: 26000, labaTahu: 10000, labaTotal: 36000 }
    ];
    // Window grafik hanya 6 bulan terakhir (Jul-Des), tapi KPI bulanan tetap mencakup Jan-Des!
    const monthly = aggregateProfitByPeriod(days, "monthly", { pageOffset: 0, windowSize: 6 });
    expect(monthly.buckets).toHaveLength(6);
    expect(monthly.summaryScopeLabel).toBe("Jan–Des 2026");
    expect(monthly.bestBucket.key).toBe("2026-01");
    expect(monthly.worstBucket.key).toBe("2026-03");
    expect(monthly.totalLaba).toBe(292000);
  });
});
