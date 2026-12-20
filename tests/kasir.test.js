import { describe, it, expect, vi } from "vitest";
import {
  DEFAULT_PRODUCTS,
  calculatePricing,
  buildSaleTransaction,
  buildDebtPaymentTransaction,
  formatEggConversion,
  formatIndonesianFullDate
} from "../src/lib/pricing.js";
import {
  searchCustomerSuggestions,
  aggregateCustomerDebts
} from "../src/lib/customers.js";
import {
  buildBatchUploadPayload,
  uploadPendingBatches
} from "../src/lib/sync.js";

function findSku(name) {
  return DEFAULT_PRODUCTS.find((p) => p.name === name);
}

describe("Logika Harga & Laba Bersih Toko Pak Adam", () => {
  it("Telur (K) 30 butir = Rp48.000 dengan satuan Butir", () => {
    const sku = findSku("Telur (K)");
    const res = calculatePricing(sku, 30);
    expect(res.qty).toBe(30);
    expect(res.unit).toBe("Butir");
    expect(res.suggestedTotal).toBe(48000);
    expect(res.finalTotal).toBe(48000);
    expect(res.netProfit).toBe(7000);
  });

  it("Telur (K) 43 butir = Rp68.800 dan override ke Rp69.000 mengubah laba", () => {
    const sku = findSku("Telur (K)");
    const base = calculatePricing(sku, 43);
    expect(base.suggestedTotal).toBe(68800);
    expect(formatEggConversion(43)).toBe("43 Butir = 1 Rak 13 Butir");

    const overridden = calculatePricing(sku, 43, 69000);
    expect(overridden.suggestedTotal).toBe(68800);
    expect(overridden.finalTotal).toBe(69000);
    expect(overridden.netProfit).toBeCloseTo(base.netProfit + 200, 2);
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

describe("Kontrak JSON & Batch Upload Anti-CORS", () => {
  it("Membagi antrean menjadi batch maks 50 & memakai text/plain;charset=utf-8", async () => {
    const sku = findSku("Tahu (K)");
    const items = Array.from({ length: 65 }, (_, i) =>
      buildSaleTransaction({
        clientTxId: `id-${i + 1}`,
        txDate: "2026-05-14",
        customerName: "-",
        product: sku,
        qty: 1
      })
    );

    const payload = buildBatchUploadPayload(items.slice(0, 2), "secret123");
    expect(payload.source).toBe("toko_pak_adam_pwa");
    expect(payload.action).toBe("batch_upload");
    expect(payload.syncKey).toBe("secret123");
    expect(payload.transactions).toHaveLength(2);

    const calls = [];
    const mockFetch = vi.fn(async (url, opts) => {
      calls.push({ url, opts });
      const body = JSON.parse(opts.body);
      const ids = body.transactions.map((t) => t.client_tx_id);
      if (calls.length === 2) {
        throw new Error("Jaringan terputus");
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            ok: true,
            insertedIds: ids,
            duplicateIds: [],
            skippedErrors: []
          })
      };
    });

    const confirmedBatches = [];
    const result = await uploadPendingBatches({
      url: "https://script.google.com/macros/s/demo/exec",
      syncKey: "secret123",
      pendingTransactions: items,
      fetchImpl: mockFetch,
      onBatchConfirmed: async (ids) => {
        confirmedBatches.push(ids);
      }
    });

    expect(calls).toHaveLength(2);
    expect(calls[0].opts.headers["Content-Type"]).toBe("text/plain;charset=utf-8");
    expect(calls[0].opts.redirect).toBe("follow");
    expect(JSON.parse(calls[0].opts.body).transactions).toHaveLength(50);

    // Batch 1 sukses (50 item), Batch 2 gagal -> sisa 15 item tetap pending!
    expect(result.stoppedEarly).toBe(true);
    expect(result.totalConfirmed).toBe(50);
    expect(confirmedBatches[0]).toHaveLength(50);
  });
});
