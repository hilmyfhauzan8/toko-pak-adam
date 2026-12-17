import Alpine from "alpinejs";
import "./style.css";
import {
  DEFAULT_PRODUCTS,
  PRIORITY_SKU_NAMES,
  PAYMENT_METHODS,
  calculatePricing,
  buildSaleTransaction,
  buildDebtPaymentTransaction,
  formatRupiah,
  formatEggConversion,
  getTodayDateString,
  shiftDateString,
  formatDisplayDate
} from "./lib/pricing.js";
import {
  initDatabase,
  getProducts,
  replaceProducts,
  getCustomers,
  replaceCustomers,
  getAliases,
  replaceAliases,
  getDebts,
  replaceDebts,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  getAllTransactions,
  markTransactionsSynced,
  clearSyncedTransactions,
  getSettings,
  saveSettings,
  exportBackup,
  importBackup
} from "./lib/db.js";
import {
  pingEndpoint,
  pullMasterData,
  uploadPendingBatches
} from "./lib/sync.js";
import {
  searchCustomerSuggestions,
  aggregateCustomerDebts
} from "./lib/customers.js";

function kasirApp() {
  return {
    // Status sistem & jaringan
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
    isReady: false,

    // Mode & Navigasi
    mode: "jual", // "jual" | "utang"
    queueTab: "pending", // "pending" | "synced"
    showSettingsModal: false,
    showBackupModal: false,
    showSecretKey: false,

    // Sticky Date
    stickyDate: getTodayDateString(),
    stickyDateLocked: true,

    // Data Master (IndexedDB)
    products: [...DEFAULT_PRODUCTS],
    customers: [],
    aliases: [],
    debts: [],

    // Transaksi Lokal (IndexedDB)
    allTransactions: [],

    // Form Jualan
    editingTxId: null,
    selectedProductName: "Tahu (B)",
    qty: 1,
    isPriceOverridden: false,
    finalTotalInput: 10000,
    isPaidOverridden: false,
    paidAmountInput: 10000,
    paymentMethod: "Tunai",
    customerName: "",
    customerLocked: false,
    showCustomerSuggestions: false,

    // Form Bayar Utang
    debtSearchQuery: "",
    selectedDebtCustomer: "",
    debtPayAmount: 0,
    debtPaymentMethod: "Tunai",

    // Pengaturan & Sync State
    settingsForm: {
      appsScriptUrl: "",
      syncKey: ""
    },
    lastMasterSyncAt: null,
    isSyncingMaster: false,
    isTestingConnection: false,
    isUploading: false,
    uploadProgress: {
      batchNumber: 0,
      totalBatches: 0,
      processedCount: 0,
      totalCount: 0,
      percent: 0
    },

    // Backup State
    backupIncludeSecret: false,

    // Toast Notification
    toast: {
      visible: false,
      type: "success", // "success" | "warning" | "error" | "info"
      message: ""
    },
    toastTimer: null,

    async init() {
      window.addEventListener("online", () => {
        this.isOnline = true;
      });
      window.addEventListener("offline", () => {
        this.isOnline = false;
      });

      await initDatabase();
      await this.loadAllFromDb();

      const settings = await getSettings();
      this.settingsForm.appsScriptUrl = settings.appsScriptUrl || "";
      this.settingsForm.syncKey = settings.syncKey || "";
      this.lastMasterSyncAt = settings.lastMasterSyncAt || null;
      this.stickyDate = settings.stickyDate || getTodayDateString();
      this.stickyDateLocked = settings.stickyDateLocked !== false;

      this.selectProduct("Tahu (B)", false);
      this.isReady = true;
    },

    async loadAllFromDb() {
      const [products, customers, aliases, debts, transactions] =
        await Promise.all([
          getProducts(),
          getCustomers(),
          getAliases(),
          getDebts(),
          getAllTransactions()
        ]);
      this.products = products.length > 0 ? products : [...DEFAULT_PRODUCTS];
      this.customers = customers;
      this.aliases = aliases;
      this.debts = debts;
      this.allTransactions = transactions;
    },

    // --- Computed Getters ---
    get priorityProducts() {
      return PRIORITY_SKU_NAMES.map((name) =>
        this.products.find((p) => p.name === name)
      ).filter(Boolean);
    },

    get secondaryProducts() {
      return this.products.filter(
        (p) => !PRIORITY_SKU_NAMES.includes(p.name)
      );
    },

    get selectedProduct() {
      return (
        this.products.find((p) => p.name === this.selectedProductName) ||
        this.products[0] ||
        null
      );
    },

    get isSelectedTelur() {
      return this.selectedProduct?.jenis === "Telur";
    },

    get pricing() {
      const override = this.isPriceOverridden ? this.finalTotalInput : null;
      return calculatePricing(this.selectedProduct, this.qty, override);
    },

    get remainingDebtPreview() {
      const paid = Math.max(0, Math.round(Number(this.paidAmountInput) || 0));
      return Math.max(0, this.pricing.finalTotal - paid);
    },

    get eggConversionText() {
      return formatEggConversion(this.qty);
    },

    get customerSuggestions() {
      return searchCustomerSuggestions(
        this.customerName,
        this.customers,
        this.aliases,
        8
      );
    },

    get matchedAliasHint() {
      const q = String(this.customerName || "").trim().toLowerCase();
      if (!q) return null;
      return (
        this.aliases.find(
          (a) =>
            String(a.lama || "").trim().toLowerCase() === q ||
            String(a.resmi || "").trim().toLowerCase() === q
        ) || null
      );
    },

    get pendingTransactions() {
      return this.allTransactions
        .filter((t) => t.sync_status === "pending")
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    },

    get pendingTransactionsChronological() {
      return this.allTransactions
        .filter((t) => t.sync_status === "pending")
        .sort((a, b) =>
          String(a.created_at || "").localeCompare(String(b.created_at || ""))
        );
    },

    get syncedTransactions() {
      return this.allTransactions
        .filter((t) => t.sync_status === "synced")
        .sort((a, b) =>
          String(b.synced_at || b.created_at || "").localeCompare(
            String(a.synced_at || a.created_at || "")
          )
        );
    },

    get dailySummary() {
      const todayRows = this.allTransactions.filter(
        (t) => t.tx_date === this.stickyDate
      );
      let omzet = 0;
      let uangMasuk = 0;
      let utangBaru = 0;
      let labaBersih = 0;

      for (const tx of todayRows) {
        if (tx.category === "Penjualan") {
          omzet += Number(tx.final_total) || 0;
          utangBaru += Number(tx.remaining_debt) || 0;
          labaBersih += Number(tx.net_profit) || 0;
        }
        uangMasuk += Number(tx.paid_amount) || 0;
      }

      return {
        count: todayRows.length,
        omzet,
        uangMasuk,
        utangBaru,
        labaBersih: Math.round(labaBersih * 100) / 100
      };
    },

    get aggregatedDebts() {
      return aggregateCustomerDebts(
        this.debts,
        this.pendingTransactionsChronological,
        this.aliases,
        this.debtSearchQuery
      );
    },

    get selectedDebtEntry() {
      if (!this.selectedDebtCustomer) return null;
      return (
        this.aggregatedDebts.find(
          (d) =>
            d.nama.toLowerCase() ===
            this.selectedDebtCustomer.trim().toLowerCase()
        ) || null
      );
    },

    // --- Sticky Date Actions ---
    async setStickyDate(newDate) {
      this.stickyDate = newDate || getTodayDateString();
      await saveSettings({ stickyDate: this.stickyDate });
    },

    async shiftStickyDate(delta) {
      await this.setStickyDate(shiftDateString(this.stickyDate, delta));
    },

    async setStickyToday() {
      await this.setStickyDate(getTodayDateString());
    },

    async toggleStickyLock() {
      this.stickyDateLocked = !this.stickyDateLocked;
      await saveSettings({ stickyDateLocked: this.stickyDateLocked });
    },

    // --- Sale Input Actions ---
    selectProduct(name, resetQty = true) {
      this.selectedProductName = name;
      const prod = this.products.find((p) => p.name === name);
      if (resetQty && prod) {
        this.qty = prod.jenis === "Tahu" ? 1 : 0;
      }
      this.isPriceOverridden = false;
      this.isPaidOverridden = false;
      this.syncCalculatedInputs();
    },

    syncCalculatedInputs() {
      const calc = this.pricing;
      if (!this.isPriceOverridden) {
        this.finalTotalInput = calc.suggestedTotal;
      }
      if (!this.isPaidOverridden) {
        this.paidAmountInput = this.isPriceOverridden
          ? Math.max(0, Math.round(Number(this.finalTotalInput) || 0))
          : calc.suggestedTotal;
      }
    },

    setQty(val) {
      this.qty = Math.max(0, Math.floor(Number(val) || 0));
      this.isPriceOverridden = false;
      this.syncCalculatedInputs();
    },

    addQty(delta) {
      this.setQty((Number(this.qty) || 0) + delta);
    },

    onQtyInput() {
      this.qty = Math.max(0, Math.floor(Number(this.qty) || 0));
      this.isPriceOverridden = false;
      this.syncCalculatedInputs();
    },

    adjustFinalPrice(delta) {
      const current = Number(this.finalTotalInput) || 0;
      this.isPriceOverridden = true;
      this.finalTotalInput = Math.max(0, Math.round(current + delta));
      if (!this.isPaidOverridden) {
        this.paidAmountInput = this.finalTotalInput;
      }
    },

    onFinalPriceInput() {
      this.isPriceOverridden = true;
      this.finalTotalInput = Math.max(
        0,
        Math.round(Number(this.finalTotalInput) || 0)
      );
      if (!this.isPaidOverridden) {
        this.paidAmountInput = this.finalTotalInput;
      }
    },

    resetFinalPrice() {
      this.isPriceOverridden = false;
      this.syncCalculatedInputs();
    },

    onPaidInput() {
      this.isPaidOverridden = true;
      this.paidAmountInput = Math.max(
        0,
        Math.round(Number(this.paidAmountInput) || 0)
      );
    },

    setPaidExact() {
      this.isPaidOverridden = false;
      this.paidAmountInput = this.pricing.finalTotal;
    },

    setPaidZero() {
      this.isPaidOverridden = true;
      this.paidAmountInput = 0;
    },

    pickCustomerSuggestion(item) {
      this.customerName = item.name;
      this.showCustomerSuggestions = false;
    },

    setAnonymousCustomer() {
      this.customerName = "-";
      this.customerLocked = false;
      this.showCustomerSuggestions = false;
    },

    unlockCustomer() {
      this.customerLocked = false;
      this.customerName = "";
    },

    resetSaleForm({ keepCustomer = false } = {}) {
      this.editingTxId = null;
      const prod = this.selectedProduct;
      this.qty = prod?.jenis === "Tahu" ? 1 : 0;
      this.isPriceOverridden = false;
      this.isPaidOverridden = false;
      this.paymentMethod = "Tunai";
      if (!keepCustomer) {
        this.customerName = "";
        this.customerLocked = false;
      } else {
        this.customerLocked = Boolean(
          String(this.customerName || "").trim() &&
            String(this.customerName || "").trim() !== "-"
        );
      }
      this.showCustomerSuggestions = false;
      this.syncCalculatedInputs();
    },

    async saveSale({ keepSameCustomer = false } = {}) {
      try {
        const tx = buildSaleTransaction({
          clientTxId: this.editingTxId || undefined,
          txDate: this.stickyDate,
          customerName: this.customerName,
          product: this.selectedProduct,
          qty: this.qty,
          finalTotalOverride: this.isPriceOverridden
            ? this.finalTotalInput
            : null,
          paidAmount: this.paidAmountInput,
          paymentMethod: this.paymentMethod
        });

        if (this.editingTxId) {
          await updateTransaction(this.editingTxId, tx);
          this.showToast("Transaksi berhasil diperbarui di antrean lokal.", "success");
        } else {
          await addTransaction(tx);
          this.showToast(
            tx.remaining_debt > 0
              ? `Tersimpan (Utang ${formatRupiah(tx.remaining_debt)})`
              : `Tersimpan (${tx.item_name} — ${formatRupiah(tx.final_total)})`,
            tx.remaining_debt > 0 ? "warning" : "success"
          );
        }

        await this.loadAllFromDb();
        if (!this.stickyDateLocked) {
          await this.setStickyToday();
        }
        this.resetSaleForm({ keepCustomer: keepSameCustomer });
      } catch (err) {
        this.showToast(err.message || "Gagal menyimpan transaksi.", "error");
      }
    },

    handleEnterSave(event) {
      if (this.showCustomerSuggestions) {
        this.showCustomerSuggestions = false;
        return;
      }
      event.preventDefault();
      this.saveSale({ keepSameCustomer: false });
    },

    // --- Debt Payment Mode Actions ---
    selectDebtCustomer(entry) {
      this.selectedDebtCustomer = entry.nama;
      this.debtPayAmount = entry.effectiveRemaining;
      this.debtPaymentMethod = "Tunai";
    },

    setDebtPayFull() {
      if (this.selectedDebtEntry) {
        this.debtPayAmount = this.selectedDebtEntry.effectiveRemaining;
      }
    },

    useManualDebtCustomer() {
      const q = String(this.debtSearchQuery || "").trim();
      if (!q) return;
      this.selectedDebtCustomer = q;
      this.debtPayAmount = 0;
      this.debtPaymentMethod = "Tunai";
    },

    async saveDebtPayment() {
      try {
        const tx = buildDebtPaymentTransaction({
          clientTxId: this.editingTxId || undefined,
          txDate: this.stickyDate,
          customerName: this.selectedDebtCustomer,
          paidAmount: this.debtPayAmount,
          paymentMethod: this.debtPaymentMethod
        });

        if (this.editingTxId) {
          await updateTransaction(this.editingTxId, tx);
          this.showToast("Pelunasan utang berhasil diperbarui.", "success");
        } else {
          await addTransaction(tx);
          this.showToast(
            `Pelunasan ${tx.customer_name} (${formatRupiah(tx.paid_amount)}) disimpan ke antrean.`,
            "success"
          );
        }

        this.editingTxId = null;
        this.selectedDebtCustomer = "";
        this.debtPayAmount = 0;
        this.debtPaymentMethod = "Tunai";
        await this.loadAllFromDb();
        if (!this.stickyDateLocked) {
          await this.setStickyToday();
        }
      } catch (err) {
        this.showToast(err.message || "Gagal menyimpan pelunasan.", "error");
      }
    },

    // --- Queue Actions (Edit / Delete / Clear) ---
    editPendingTransaction(tx) {
      if (!tx) return;
      this.editingTxId = tx.client_tx_id;
      this.stickyDate = tx.tx_date;

      if (tx.category === "Pelunasan Utang") {
        this.mode = "utang";
        this.selectedDebtCustomer = tx.customer_name;
        this.debtPayAmount = tx.paid_amount;
        this.debtPaymentMethod = tx.payment_method || "Tunai";
        return;
      }

      this.mode = "jual";
      this.selectedProductName = tx.item_name;
      this.qty = Number(tx.qty) || 0;
      this.isPriceOverridden =
        Number(tx.final_total) !== Number(tx.suggested_total);
      this.finalTotalInput = Number(tx.final_total) || 0;
      this.isPaidOverridden =
        Number(tx.paid_amount) !== Number(tx.final_total);
      this.paidAmountInput = Number(tx.paid_amount) || 0;
      this.paymentMethod = tx.payment_method || "Tunai";
      this.customerName = tx.customer_name === "-" ? "" : tx.customer_name;
      this.customerLocked = false;
      this.showToast("Mode Edit aktif. Silakan ubah lalu simpan.", "info");
    },

    cancelEdit() {
      this.editingTxId = null;
      if (this.mode === "jual") {
        this.resetSaleForm({ keepCustomer: false });
      } else {
        this.selectedDebtCustomer = "";
        this.debtPayAmount = 0;
      }
    },

    async removePendingTransaction(tx) {
      if (
        !window.confirm(
          `Hapus transaksi ${tx.item_name} (${tx.customer_name}) dari antrean lokal?`
        )
      ) {
        return;
      }
      if (this.editingTxId === tx.client_tx_id) {
        this.cancelEdit();
      }
      await deleteTransaction(tx.client_tx_id);
      await this.loadAllFromDb();
      this.showToast("Transaksi dihapus dari antrean lokal.", "info");
    },

    async clearSyncedHistory() {
      const count = this.syncedTransactions.length;
      if (count === 0) return;
      if (
        !window.confirm(
          `Hapus ${count} riwayat transaksi yang sudah terkirim ke Sheets dari memori tablet?`
        )
      ) {
        return;
      }
      await clearSyncedTransactions();
      await this.loadAllFromDb();
      this.showToast(`${count} riwayat terkirim dibersihkan.`, "info");
    },

    // --- Sync & Upload Actions ---
    async saveSettingsModal() {
      const cleanedUrl = String(this.settingsForm.appsScriptUrl || "").trim();
      const cleanedKey = String(this.settingsForm.syncKey || "").trim();
      await saveSettings({
        appsScriptUrl: cleanedUrl,
        syncKey: cleanedKey
      });
      this.settingsForm.appsScriptUrl = cleanedUrl;
      this.settingsForm.syncKey = cleanedKey;
      this.showToast("Pengaturan koneksi disimpan lokal.", "success");
    },

    async testConnection() {
      if (!this.isOnline) {
        this.showToast("Perangkat sedang offline.", "error");
        return;
      }
      await this.saveSettingsModal();
      this.isTestingConnection = true;
      try {
        const res = await pingEndpoint(
          this.settingsForm.appsScriptUrl,
          this.settingsForm.syncKey
        );
        this.showToast(
          `Koneksi sukses! Terhubung ke "${res.spreadsheetName || "TOKO PAK ADAM"}".`,
          "success"
        );
      } catch (err) {
        this.showToast(err.message || "Gagal terhubung ke Apps Script.", "error");
      } finally {
        this.isTestingConnection = false;
      }
    },

    async syncMaster() {
      if (!this.isOnline) {
        this.showToast("Tidak bisa Tarik Master saat offline.", "warning");
        return;
      }
      if (!String(this.settingsForm.appsScriptUrl || "").trim()) {
        this.showSettingsModal = true;
        this.showToast("Isi URL Apps Script Web App terlebih dahulu.", "warning");
        return;
      }

      this.isSyncingMaster = true;
      try {
        const res = await pullMasterData(
          this.settingsForm.appsScriptUrl,
          this.settingsForm.syncKey
        );
        if (Array.isArray(res.products) && res.products.length > 0) {
          await replaceProducts(res.products);
        }
        if (Array.isArray(res.customers)) {
          await replaceCustomers(res.customers);
        }
        if (Array.isArray(res.aliases)) {
          await replaceAliases(res.aliases);
        }
        if (Array.isArray(res.debts)) {
          await replaceDebts(res.debts);
        }

        const syncedAt = new Date().toISOString();
        await saveSettings({ lastMasterSyncAt: syncedAt });
        this.lastMasterSyncAt = syncedAt;
        await this.loadAllFromDb();
        this.syncCalculatedInputs();

        this.showToast(
          `Master diperbarui: ${res.products?.length || 0} SKU, ${res.customers?.length || 0} pelanggan, ${res.aliases?.length || 0} alias, ${res.debts?.length || 0} utang.`,
          "success"
        );
      } catch (err) {
        this.showToast(err.message || "Gagal Tarik Master.", "error");
      } finally {
        this.isSyncingMaster = false;
      }
    },

    async uploadPendingToSheets() {
      const pending = this.pendingTransactionsChronological;
      if (pending.length === 0) return;

      if (!this.isOnline) {
        this.showToast(
          "Tablet masih offline. Data aman di memori lokal, upload nanti saat ada sinyal.",
          "warning"
        );
        return;
      }
      if (!String(this.settingsForm.appsScriptUrl || "").trim()) {
        this.showSettingsModal = true;
        this.showToast("Isi URL Apps Script di Pengaturan sebelum upload.", "warning");
        return;
      }

      this.isUploading = true;
      this.uploadProgress = {
        batchNumber: 1,
        totalBatches: Math.ceil(pending.length / 50),
        processedCount: 0,
        totalCount: pending.length,
        percent: 0
      };

      try {
        const result = await uploadPendingBatches({
          url: this.settingsForm.appsScriptUrl,
          syncKey: this.settingsForm.syncKey,
          pendingTransactions: pending,
          onBatchProgress: (progress) => {
            this.uploadProgress = progress;
          },
          onBatchConfirmed: async (confirmedIds) => {
            await markTransactionsSynced(confirmedIds);
            await this.loadAllFromDb();
          }
        });

        if (result.stoppedEarly) {
          this.showToast(
            `Upload berhenti di tengah (${result.totalConfirmed}/${result.totalPending} tersinkron). Error: ${result.errorMessage}`,
            "warning"
          );
        } else if (result.skippedErrors.length > 0) {
          this.showToast(
            `Upload selesai: ${result.totalInserted} masuk, ${result.totalDuplicates} duplikat, ${result.skippedErrors.length} dilewati.`,
            "warning"
          );
        } else {
          this.showToast(
            `Sukses upload! ${result.totalInserted} transaksi masuk ke Google Sheets${result.totalDuplicates > 0 ? ` (${result.totalDuplicates} sudah ada sebelumnya)` : ""}.`,
            "success"
          );
        }
      } finally {
        this.isUploading = false;
      }
    },

    // --- Backup & Restore ---
    async downloadBackupJson() {
      const data = await exportBackup({
        includeSecret: this.backupIncludeSecret
      });
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup-kasir-pak-adam-${getTodayDateString()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.showToast("File backup JSON berhasil diunduh.", "success");
    },

    async handleRestoreBackup(event) {
      const file = event.target?.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        const result = await importBackup(json);
        await this.loadAllFromDb();
        const settings = await getSettings();
        this.settingsForm.appsScriptUrl = settings.appsScriptUrl || "";
        this.settingsForm.syncKey = settings.syncKey || "";
        this.showToast(
          `Restore selesai: ${result.addedTransactions} transaksi ditambahkan (${result.skippedDuplicates} duplikat dilewati).`,
          "success"
        );
      } catch (err) {
        this.showToast(
          err.message || "Gagal membaca file backup JSON.",
          "error"
        );
      } finally {
        event.target.value = "";
      }
    },

    // --- Helpers untuk Template ---
    formatRupiah,
    formatDisplayDate,
    paymentMethods: PAYMENT_METHODS,

    showToast(message, type = "info") {
      this.toast = { visible: true, type, message };
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.toast.visible = false;
      }, 4000);
    }
  };
}

window.kasirApp = kasirApp;
window.Alpine = Alpine;
Alpine.start();
