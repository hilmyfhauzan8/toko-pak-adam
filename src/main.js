import Alpine from "alpinejs";
import Swiper from "swiper";
import "swiper/css";
import "./style.css";
import {
  DEFAULT_PRODUCTS,
  KASIR_GRID_BUTTONS,
  PAYMENT_METHODS,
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
  formatRupiah,
  formatEggConversion,
  getTodayDateString,
  shiftDateString,
  formatDisplayDate,
  formatIndonesianFullDate
} from "./lib/pricing.js";
import {
  initDatabase,
  getProducts,
  replaceProducts,
  getPriceHistory,
  replacePriceHistory,
  getPriceHistoryLogs,
  addPriceHistoryLog,
  deletePriceHistoryLog,
  markPriceHistoryLogsSynced,
  getCustomers,
  replaceCustomers,
  getCustomerProfiles,
  replaceCustomerProfiles,
  getTopThr,
  replaceTopThr,
  getLocalCustomers,
  upsertLocalCustomer,
  mergeRemoteCustomerMeta,
  getAliases,
  replaceAliases,
  upsertAlias,
  deleteAliasByLama,
  getDebts,
  replaceDebts,
  getStocks,
  replaceStocks,
  getStockLogs,
  addStockLog,
  updateStockLog,
  deleteStockLog,
  markStockLogsSynced,
  replaceSyncedStockLogs,
  getDailyOpening,
  saveDailyOpening,
  mergeRemoteDailyOpenings,
  getSetoranLogs,
  addSetoranLog,
  updateSetoranLog,
  deleteSetoranLog,
  markSetoranLogsSynced,
  replaceSyncedSetoranLogs,
  getPengeluaranLogs,
  addPengeluaranLog,
  updatePengeluaranLog,
  deletePengeluaranLog,
  markPengeluaranLogsSynced,
  replaceSyncedPengeluaranLogs,
  addTransaction,
  updateTransaction,
  bulkUpdateTransactions,
  deleteTransaction,
  getAllTransactions,
  getPendingTransactions,
  markTransactionsSynced,
  replaceSyncedTransactions,
  clearPendingTransactions,
  enqueueOutboxOp,
  getSyncOutbox,
  removeSyncOutboxKeys,
  getSettings,
  saveSettings,
  getManualDebts,
  addManualDebt,
  deleteManualDebt,
  markManualDebtsSynced,
  replaceSyncedManualDebts,
  getCustomerOrders,
  addCustomerOrder,
  updateCustomerOrder,
  deleteCustomerOrder,
  replaceAllCustomerOrders,
  getDailyProfits,
  replaceDailyProfits,
  exportBackup,
  importBackup
} from "./lib/db.js";
import {
  pushPendingToSupabase,
  pullAllFromSupabase,
  subscribeSupabaseRealtime
} from "./lib/sync.js";
import {
  getSupabaseClient,
  getCurrentSession,
  signInOwner,
  signOutOwner,
  onAuthChange,
  fetchOwnAccessProfile,
  callManageStaff,
  callAutoBackup,
  priceToRow
} from "./lib/supabase.js";
import {
  PENGELUARAN_CATEGORIES,
  PENGELUARAN_QUICK_PRESETS,
  buildPengeluaranEntry
} from "./lib/pengeluaran.js";
import {
  TAHU_STOCK_GROUPS,
  DEFAULT_STOCK_TAHU_SUPPLIERS,
  normalizeTahuStockKey,
  convertRakToButir,
  combineRakAndButir,
  formatRakDecimalFromButir,
  formatTelurPhysicalStock,
  buildStockLogEntry,
  evaluateSortirBalance,
  buildSortirNotaBatch,
  computeLiveStocks
} from "./lib/stock.js";
import {
  DEFAULT_CELENGAN_TAHU,
  DEFAULT_TAHU_SUPPLIERS,
  HARGA_MODAL_TAHU,
  getDailySoldBreakdown,
  calculateSetoranTahu,
  buildSetoranReportText,
  buildSetoranEntry
} from "./lib/setoran.js";
import {
  searchCustomerSuggestions,
  buildAliasMatchSet,
  matchesCustomerQueryWithAliases,
  aggregateCustomerDebts,
  buildManualDebtEntry,
  findSimilarCustomers,
  buildMergedCustomerProfiles
} from "./lib/customers.js";
import {
  mergeDailyProfits,
  aggregateProfitByPeriod,
  computeProfitPageOffsetForDate
} from "./lib/analytics.js";
import {
  cloneDefaultAllocationPosts,
  computeAutoDailyTarget,
  validateAllocationPercentTotal,
  calculateWaterfallAllocation
} from "./lib/allocation.js";

const DUAL_SKU_CODES = ["Telur (P)", "Tahu (G)"];

function fastCmpAsc(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function fastCmpDesc(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  return sa > sb ? -1 : sa < sb ? 1 : 0;
}

function unwrapRaw(val) {
  return Alpine.raw ? Alpine.raw(val) : val;
}

// Cache non-reaktif di luar Proxy Alpine agar 8.000+ transaksi tidak di-loop berulang
const _perfCache = {
  pendingTx: { txRef: null, result: [] },
  pendingTxChrono: { txRef: null, result: [] },
  syncedTx: { txRef: null, result: [] },
  aliasCounts: { txRef: null, mdRef: null, ordRef: null, result: new Map() },
  mergedProfiles: {
    cpRef: null,
    debtsRef: null,
    lcRef: null,
    alRef: null,
    thrRef: null,
    txRef: null,
    date: "",
    result: []
  },
  filteredHistory: {
    key: "",
    txRef: null,
    alRef: null,
    result: []
  },
  dailySummary: { txRef: null, date: "", result: null },
  mergedDailyProfits: { dpRef: null, pendingRef: null, txRef: null, result: [] },
  profitDashboard: { mpRef: null, period: "", offset: -1, size: 0, result: null },
  cashPosition: { txRef: null, expRef: null, result: null }
};

function kasirApp() {
  return {
    // Status sistem & jaringan
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
    isReady: false,
    isFullscreen: false,
    theme: "dark", // "dark" | "light"

    // Supabase Auth & Real-Time Auto-Sync
    authReady: false,
    authSession: null,
    authUserEmail: "",
    authRole: "owner", // "owner" | "kasir"
    authDisplayName: "Hilmy",
    authError: "",
    authLoading: false,
    showLoginPassword: false,
    loginForm: {
      email: "",
      password: ""
    },
    showStaffModal: false,
    staffList: [],
    isLoadingStaff: false,
    isSavingStaff: false,
    staffForm: {
      email: "",
      display_name: "",
      password: "",
      role: "kasir"
    },
    resetPassTarget: null,
    resetPassValue: "",
    autoSyncStatus: "idle", // "idle" | "syncing" | "synced" | "offline" | "error"
    lastAutoSyncAt: null,
    lastAutoSyncError: "",
    pendingOutboxCount: 0,
    hasFullLocalTransactions: false,
    realtimeChannel: null,
    realtimeDebounceTimer: null,
    autoSyncTimer: null,
    autoSyncRunning: false,
    autoSyncQueued: false,
    authSub: null,

    // Navigasi layar: "kasir" | "riwayat" | "hutang" | "stok" | "pelanggan"
    activeScreen: "kasir",
    showMenuDrawer: false,
    showDualProductModal: false,
    showCustomerPickerModal: false,
    showConfirmModal: false,
    showSplitPayModal: false,
    splitPayContext: "kasir", // "kasir" | "editTx"
    splitPayActiveMethod: "",
    splitPayMethods: {
      Tunai: { active: false, amount: 0 },
      Transfer: { active: false, amount: 0 },
      QRIS: { active: false, amount: 0 }
    },
    splitPaySummary: "",
    showQrisModal: false,
    qrisDisplayAmount: 0,
    showSettingsModal: false,
    showBackupModal: false,
    showNewCustomerModal: false,
    showCustomerDetailModal: false,
    showAliasModal: false,
    aliasSearchQuery: "",
    showModalAliasSuggestions: false,
    aliasForm: {
      lama: "",
      resmi: "",
      catatan: "",
      editingLama: ""
    },
    showDetailAliasSuggestions: false,
    detailAliasForm: {
      lama: "",
      catatan: ""
    },
    showTxDetailModal: false,
    selectedTxDetail: null,
    showSettlePaymentModal: false,
    showSettleCustomerSuggestions: false,
    settlePayForm: {
      clientTxId: "",
      txDate: "",
      itemName: "",
      qty: 0,
      unit: "",
      finalTotal: 0,
      netProfit: 0,
      customerName: "",
      paidAmount: 0,
      paymentMethod: "Tunai"
    },
    confirmDialog: {
      open: false,
      title: "",
      message: "",
      confirmLabel: "Ya, Lanjutkan",
      danger: true,
      onConfirm: null
    },

    // Sticky Date
    stickyDate: getTodayDateString(),
    stickyDateLocked: true,

    // Data Master (IndexedDB)
    products: [...DEFAULT_PRODUCTS],
    priceHistory: [],
    priceHistoryLogs: [],
    stocks: [],
    stockLogs: [],
    setoranLogs: [],
    pengeluaranLogs: [],
    customers: [],
    customerProfiles: [],
    topThr: [],
    localCustomers: [],
    aliases: [],
    debts: [],

    // Transaksi Lokal (IndexedDB)
    allTransactions: [],

    // State Layar Kasir Utama (8 Tombol Grid 4x2 + Daftar Belanjaan Multi-Item + Numpad)
    editingTxId: null,
    editingTxCategory: null,
    editTxDate: getTodayDateString(),
    tabSwiper: null,
    selectedProductName: "Telur (K)",
    lastDualProductName: "Telur (P)",
    cartItems: [], // [{ productName, qty, isPriceOverridden, finalTotalOverride }]
    activeInput: "qty", // "qty" | "total" | "cash"
    qty: 0,
    isPriceOverridden: false,
    finalTotalOverride: 0,
    grandTotalOverride: null,
    totalInputFresh: false,
    totalEditBuffer: "",
    cashTouched: false,
    cashInput: 0,
    cashInputFresh: false,

    // State Pelanggan & Modal Konfirmasi
    customerName: "",
    customerLocked: false,
    showCustomerSuggestions: false,
    customerPickerQuery: "",
    paymentMethod: "Tunai",

    // State Tab Pelanggan
    pelangganSearch: "",
    pelangganFilter: "all", // "all" | "bonus" | "debt" | "vip" | "thr"
    pelangganSort: "omzet", // "omzet" | "laba" | "closest_bonus" | "inactive" | "name"
    pelangganViewMode: "list", // "list" | "card"
    newCustomerForm: {
      nama: "",
      aliasNote: "",
      whatsapp: ""
    },
    selectedCustomerDetailKey: "",
    showDetailRenameForm: false,
    showDetailMergeIntoForm: false,
    detailMergeTargetName: "",
    showDetailMergeTargetSuggestions: false,
    floatingSearchExpanded: false,
    detailEditForm: {
      nama: "",
      saveOldAsAlias: true,
      aliasNote: "",
      whatsapp: "",
      bonusGivenLocal: false
    },

    // State Layar Riwayat
    historyTab: "pending", // "pending" | "synced"
    historyFilter: "date", // "date" | "all"
    historyStatusFilter: "all", // "all" | "pending_payment"
    historyTypeFilter: "all", // "all" | "telur" | "tahu" | "pelunasan" | "bonus"
    historyPayFilter: "all", // "all" | "debt" | "tunai" | "transfer" | "qris"
    historySearch: "",
    historySortOrder: "newest", // "newest" | "oldest"
    historyVisibleLimit: 50,
    showSoldTelurDetail: false,
    showSoldTahuDetail: false,
    showTxCountDetail: false,

    // State Layar Daftar Hutang
    debtSearchQuery: "",
    debtSortBy: "terbesar", // "terbesar" | "terkecil" | "terbaru" | "terlama" | "nama" | "terbanyak_nota"
    selectedDebtCustomer: "",
    debtPayAmount: 0,
    debtPanelMode: "detail", // "detail" | "pay"
    manualDebts: [],
    showManualDebtModal: false,
    showManualDebtCustomerSuggestions: false,
    manualDebtActiveInput: "qty", // "qty" | "amount"
    customerOrders: [],
    dailyProfits: [],
    profitPeriod: "daily", // "daily" | "weekly" | "monthly" | "yearly"
    profitChartType: "bar", // "bar" | "line" | "omzet_laba"
    profitExtremeMode: "best", // "best" | "worst"
    profitPageOffset: 0,
    profitJumpDate: getTodayDateString(),
    selectedProfitBucketKey: null,
    cashOnHandAmount: 0,
    myPayableAmount: 0,
    myPayableNote: "",
    showCashSummaryDetails: false,
    allocationPosts: [],
    allocationExtras: {}, // { [postId]: { totalTarget, startDate, rawDaily } }
    allocationSavedMap: {}, // { [postId]: { [bucketKey]: amount } }
    allocationDayMode: "active_days", // "active_days" | "single_day" | "thirty_days"
    allocationSource: "selected_bar", // "selected_bar" | "period"
    showAllocationModal: false,
    editingAllocationId: null,
    allocationForm: {
      name: "",
      type: "daily_target",
      totalTarget: 0,
      startDate: getTodayDateString(),
      dueDate: "",
      amount: 0,
      rawDaily: 0,
      calcDays: 0,
      note: "",
      active: true
    },
    showOrdersModal: false,
    showOrderCustomerSuggestions: false,
    ordersViewTab: "open", // "open" | "done"
    orderForm: {
      pickupDate: shiftDateString(getTodayDateString(), 1),
      customerName: "",
      itemName: "Telur (S)",
      qtyRak: 0,
      qtyButir: 0,
      qtyBungkus: 0,
      note: ""
    },
    showEditTxModal: false,
    showEditTxCustomerSuggestions: false,
    editTxActiveInput: "qty", // "qty" | "total" | "cash"
    editTxForm: {
      clientTxId: null,
      txDate: getTodayDateString(),
      customerName: "",
      itemName: "Telur (K)",
      qty: 0,
      finalTotal: 0,
      priceTouched: false,
      paidAmount: 0,
      cashTouched: false,
      paymentMethod: "Tunai",
      notes: "",
      isPendingPayment: false
    },
    manualDebtForm: {
      debtDate: getTodayDateString(),
      customerName: "",
      itemName: "",
      qty: 0,
      detail: "",
      amount: 0,
      amountTouched: false
    },
    debtPaymentMethod: "Tunai",

    // State Layar Stok Telur & Tahu
    stockLogTab: "pending", // "pending" | "synced"
    stockTypeFilter: "all", // "all" | "Telur" | "Tahu"
    showStockModal: false,
    showEditPriceModal: false,
    isSavingPriceEdit: false,
    editPriceForm: {
      rowNumber: 0,
      sku: "Telur (SK)",
      tanggalBerlaku: getTodayDateString(),
      nota: "",
      qtyRak: 0,
      modalRakBks: 0,
      jualRakBks: 0,
      jualButir: 0,
      keterangan: ""
    },
    stockModalMode: "single", // "single" | "sortir"
    editingStockId: null,
    editingPriceId: null,
    stockTahuSuppliers: [...DEFAULT_STOCK_TAHU_SUPPLIERS],
    showAddStockSupplierInline: false,
    newStockSupplierName: "",
    stockForm: {
      itemName: "Telur (K)",
      supplierName: "Anny",
      status: "Masuk",
      qtyRak: 0,
      qtyButir: 0,
      qtyBungkus: 0,
      stockDate: getTodayDateString(),
      nota: "",
      modalRak: 0,
      overrideJualRak: "",
      note: ""
    },
    sortirForm: {
      stockDate: getTodayDateString(),
      nota: "",
      targetSkRak: 0,
      targetSedangRak: 0,
      modalSkRak: 34000,
      modalSedangRak: 47000,
      skRak: 0,
      skButir: 0,
      skOverrideJual: "",
      kRak: 0,
      kButir: 0,
      kOverrideJual: "",
      sRak: 0,
      sButir: 0,
      sOverrideJual: "",
      bRak: 0,
      bButir: 0,
      bOverrideJual: ""
    },

    // State Layar Setor Uang Tahu (Multi Penggoreng: Anny, Pak Amir, Ika)
    tahuSuppliers: [...DEFAULT_TAHU_SUPPLIERS],
    activeSetorSupplier: "Anny",
    dailySupplierOpenings: {},
    showAddSupplierInline: false,
    newSupplierName: "",
    setoranLogTab: "pending", // "pending" | "synced"
    editingSetoranId: null,
    setorForm: {
      dibawa: 0,
      pulang: 0,
      roundingMode: "floor", // "none" | "floor" | "ceil" | "custom"
      customGajiAntar: 0,
      celengan: DEFAULT_CELENGAN_TAHU,
      note: ""
    },

    // State Layar Pengeluaran (cashflow_logs Tipe = "Keluar")
    pengeluaranCategories: PENGELUARAN_CATEGORIES,
    pengeluaranPresets: PENGELUARAN_QUICK_PRESETS,
    pengeluaranTab: "pending", // "pending" | "synced"
    pengeluaranFilter: "date", // "date" | "all"
    editingPengeluaranId: null,
    expenseForm: {
      expenseDate: getTodayDateString(),
      category: "Operasional & Gaji",
      item: "",
      amount: 0,
      paymentMethod: "Tunai",
      note: ""
    },

    // State Modal Bonus Telur (Tab Pelanggan -> Pengeluaran cashflow_logs)
    showBonusTelurModal: false,
    bonusTelurForm: {
      customerId: "",
      customerName: "",
      sku: "Telur (S)",
      qty: 5,
      eligibleQty: 5
    },

    // Sync State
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
    cloudBackups: [],
    isLoadingCloudBackups: false,
    isRunningCloudBackup: false,
    cloudBackupError: "",

    // Toast Notification
    toast: {
      visible: false,
      type: "success",
      message: ""
    },
    toastTimer: null,

    async init() {
      window.addEventListener("online", () => {
        this.isOnline = true;
        if (this.autoSyncStatus === "offline") {
          this.autoSyncStatus = this.totalPendingUploadCount > 0 ? "idle" : "synced";
        }
      });
      window.addEventListener("offline", () => {
        this.isOnline = false;
        this.autoSyncStatus = "offline";
      });
      document.addEventListener("fullscreenchange", () => {
        this.isFullscreen = Boolean(document.fullscreenElement);
      });

      window.addEventListener("keydown", (e) => this.handleGlobalKeydown(e));

      await initDatabase();
      await this.loadAllFromDb();

      const settings = await getSettings();
      this.lastMasterSyncAt = settings.lastMasterSyncAt || null;
      this.lastAutoSyncAt = settings.lastMasterSyncAt || null;
      this.hasFullLocalTransactions = Boolean(settings.hasFullLocalTransactions);
      if (settings.authRole === "kasir" || settings.authRole === "owner") {
        this.authRole = settings.authRole;
      }
      if (settings.authDisplayName) {
        this.authDisplayName = settings.authDisplayName;
      }
      this.stickyDate = settings.stickyDate || getTodayDateString();
      this.stickyDateLocked = settings.stickyDateLocked !== false;
      this.pelangganViewMode =
        settings.pelangganViewMode === "card" ? "card" : "list";
      this.cashOnHandAmount = Number(settings.cashOnHandAmount) || 0;
      this.myPayableAmount = Number(settings.myPayableAmount) || 0;
      this.myPayableNote = String(settings.myPayableNote || "");
      this.allocationExtras =
        settings.allocationExtras && typeof settings.allocationExtras === "object"
          ? settings.allocationExtras
          : {};
      this.allocationSavedMap =
        settings.allocationSavedMap && typeof settings.allocationSavedMap === "object"
          ? settings.allocationSavedMap
          : {};
      this.applyTheme(settings.theme === "light" ? "light" : "dark");

      // Pastikan default Anny, Pak Amir, dan Ika selalu tersedia
      const savedSuppliers = Array.isArray(settings.tahuSuppliers)
        ? settings.tahuSuppliers
        : [];
      const mergedSups = [...DEFAULT_TAHU_SUPPLIERS];
      for (const s of savedSuppliers) {
        if (!s || !s.name) continue;
        const idx = mergedSups.findIndex(
          (m) => m.name.toLowerCase() === String(s.name).trim().toLowerCase()
        );
        if (idx >= 0) {
          mergedSups[idx] = { ...mergedSups[idx], ...s };
        } else {
          mergedSups.push(s);
        }
      }
      this.tahuSuppliers = mergedSups;

      // Default daftar penggoreng untuk input Stok Tahu: Anny & Pak Amir (+ tambahan manual)
      const savedStockSups = Array.isArray(settings.stockTahuSuppliers)
        ? settings.stockTahuSuppliers
        : [];
      const mergedStockSups = [...DEFAULT_STOCK_TAHU_SUPPLIERS];
      for (const raw of savedStockSups) {
        const name = String(raw || "").trim();
        if (!name) continue;
        if (!mergedStockSups.some((s) => s.toLowerCase() === name.toLowerCase())) {
          mergedStockSups.push(name);
        }
      }
      this.stockTahuSuppliers = mergedStockSups;

      if (Array.isArray(settings.allocationPosts)) {
        this.allocationPosts = settings.allocationPosts.map((p, idx) => ({
          ...p,
          order: Number(p.order) || idx + 1
        }));
      } else {
        this.allocationPosts = [];
      }

      await this.loadDailyOpeningForDate(this.stickyDate);
      this.expenseForm.expenseDate = this.stickyDate;

      // Cek sesi Supabase tersimpan (mendukung akses offline setelah login pertama)
      const session = await getCurrentSession();
      this.authSession = session;
      this.authUserEmail = session?.user?.email || "";
      this.authReady = true;

      if (!this.authSub) {
        this.authSub = onAuthChange((nextSession) => {
          this.authSession = nextSession;
          this.authUserEmail = nextSession?.user?.email || "";
          if (!nextSession) {
            this.stopRealtime();
          }
        });
      }

      if (session) {
        if (!this.isOnline) {
          this.autoSyncStatus = "offline";
        } else if (this.allTransactions.length === 0) {
          // Hanya tarik otomatis saat database lokal benar-benar masih kosong (login pertama di perangkat baru)
          const ok = await this.loadAccessProfile(session.user?.email);
          if (ok) {
            this.syncWithSupabase({ fullPull: true, silent: true });
          }
        } else {
          this.autoSyncStatus = this.totalPendingUploadCount > 0 ? "idle" : "synced";
        }
      }

      this.isReady = true;

      this.$nextTick(() => {
        this.initTabSwiper();
      });
    },

    get isOwner() {
      return this.authRole === "owner";
    },

    canModifyTx(tx) {
      if (!tx) return false;
      if (this.isOwner) return true;
      const yesterday = shiftDateString(getTodayDateString(), -1);
      return Boolean(tx.tx_date && tx.tx_date >= yesterday);
    },

    get currentActorStamp() {
      const email = String(this.authUserEmail || "").trim().toLowerCase();
      const name =
        String(this.authDisplayName || "").trim() ||
        (email ? email.split("@")[0] : "");
      return {
        created_by_email: email,
        created_by_name: name
      };
    },

    async loadAccessProfile(email) {
      const cleanEmail = String(email || this.authUserEmail || "").trim().toLowerCase();
      if (!cleanEmail) return false;
      try {
        const profile = await fetchOwnAccessProfile(cleanEmail);
        if (!profile || profile.is_active === false) {
          this.stopRealtime();
          try {
            await signOutOwner();
          } catch {
            // Abaikan
          }
          this.authSession = null;
          this.authUserEmail = "";
          this.authError =
            "Akun ini belum terdaftar atau sudah dinonaktifkan oleh Owner.";
          return false;
        }
        this.authRole = profile.role === "owner" ? "owner" : "kasir";
        this.authDisplayName =
          String(profile.display_name || "").trim() || cleanEmail.split("@")[0];
        await saveSettings({
          authRole: this.authRole,
          authDisplayName: this.authDisplayName
        });
        if (!this.isOwner && this.activeScreen === "laba") {
          this.activeScreen = "kasir";
        }
        return true;
      } catch {
        // Jika jaringan bermasalah, pertahankan role terakhir yang tersimpan lokal
        return true;
      }
    },

    async openStaffModal() {
      if (!this.isOwner) {
        this.showToast("Hanya Owner yang dapat mengelola akun karyawan.", "warning");
        return;
      }
      this.showStaffModal = true;
      this.resetPassTarget = null;
      this.resetPassValue = "";
      await this.loadStaffList();
    },

    async loadStaffList() {
      if (!this.isOwner || !this.isOnline) return;
      this.isLoadingStaff = true;
      try {
        const res = await callManageStaff("list");
        this.staffList = Array.isArray(res.staff) ? res.staff : [];
      } catch (err) {
        this.showToast(err?.message || "Gagal memuat daftar akun.", "error");
      } finally {
        this.isLoadingStaff = false;
      }
    },

    async createStaffAccount() {
      if (!this.isOwner) return;
      if (!this.isOnline) {
        this.showToast("Membuat akun karyawan membutuhkan koneksi internet.", "warning");
        return;
      }
      const f = this.staffForm;
      if (!String(f.display_name || "").trim() || !String(f.email || "").trim() || String(f.password || "").length < 6) {
        this.showToast("Isi nama, email valid, dan kata sandi min. 6 karakter.", "warning");
        return;
      }
      this.isSavingStaff = true;
      try {
        const res = await callManageStaff("create", {
          email: f.email,
          display_name: f.display_name,
          password: f.password,
          role: f.role === "owner" ? "owner" : "kasir"
        });
        this.staffForm = { email: "", display_name: "", password: "", role: "kasir" };
        await this.loadStaffList();
        this.showToast(res.message || "Akun karyawan berhasil dibuat.", "success");
      } catch (err) {
        this.showToast(err?.message || "Gagal membuat akun.", "error");
      } finally {
        this.isSavingStaff = false;
      }
    },

    async toggleStaffActive(staff) {
      if (!this.isOwner || !staff) return;
      try {
        await callManageStaff("toggle_active", {
          email: staff.email,
          is_active: !staff.is_active
        });
        await this.loadStaffList();
        this.showToast(
          `Akun ${staff.display_name || staff.email} ${!staff.is_active ? "diaktifkan" : "dinonaktifkan"}.`,
          "info"
        );
      } catch (err) {
        this.showToast(err?.message || "Gagal mengubah status akun.", "error");
      }
    },

    startResetStaffPassword(staff) {
      this.resetPassTarget = staff;
      this.resetPassValue = "";
    },

    async confirmResetStaffPassword() {
      if (!this.isOwner || !this.resetPassTarget) return;
      if (String(this.resetPassValue || "").length < 6) {
        this.showToast("Kata sandi baru minimal 6 karakter.", "warning");
        return;
      }
      try {
        await callManageStaff("reset_password", {
          email: this.resetPassTarget.email,
          password: this.resetPassValue
        });
        this.showToast(
          `Kata sandi ${this.resetPassTarget.display_name || this.resetPassTarget.email} diperbarui.`,
          "success"
        );
        this.resetPassTarget = null;
        this.resetPassValue = "";
      } catch (err) {
        this.showToast(err?.message || "Gagal mengubah kata sandi.", "error");
      }
    },

    deleteStaffAccount(staff) {
      if (!this.isOwner || !staff) return;
      this.openConfirmDialog({
        title: "Hapus Akun Karyawan?",
        message: `Hapus permanen akun ${staff.display_name || staff.email} (${staff.email})? Histori transaksi lama yang pernah diinput tetap aman.`,
        confirmLabel: "Ya, Hapus Akun",
        danger: true,
        onConfirm: async () => {
          try {
            await callManageStaff("delete", { email: staff.email });
            await this.loadStaffList();
            this.showToast("Akun dihapus.", "info");
          } catch (err) {
            this.showToast(err?.message || "Gagal menghapus akun.", "error");
          }
        }
      });
    },

    get autoSyncBadgeLabel() {
      const pending = this.totalPendingUploadCount;
      if (!this.isOnline) {
        return pending > 0 ? `Offline · Pending (${pending})` : "Offline";
      }
      if (this.autoSyncStatus === "syncing" || this.isUploading || this.isSyncingMaster) {
        return "Mengupload...";
      }
      if (this.autoSyncStatus === "error") {
        return pending > 0 ? `Gagal · Pending (${pending})` : "Gagal Sync";
      }
      if (pending > 0) {
        return `Pending Upload (${pending})`;
      }
      if (this.lastAutoSyncAt) {
        return "Tersinkron";
      }
      return "Online";
    },

    get autoSyncBadgeClass() {
      if (!this.isOnline || this.totalPendingUploadCount > 0) {
        return "bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-700/70";
      }
      if (this.autoSyncStatus === "error") {
        return "bg-rose-100 text-rose-800 border border-rose-300 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-700/70";
      }
      if (this.autoSyncStatus === "syncing" || this.isUploading || this.isSyncingMaster) {
        return "bg-blue-100 text-blue-800 border border-blue-300 dark:bg-blue-950/80 dark:text-blue-300 dark:border-blue-700/70";
      }
      return "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-700/70";
    },

    async handleLoginSubmit() {
      this.authError = "";
      if (!this.isOnline) {
        this.authError = "Login pertama kali membutuhkan koneksi internet.";
        return;
      }
      this.authLoading = true;
      try {
        const session = await signInOwner(
          this.loginForm.email,
          this.loginForm.password
        );
        this.authSession = session;
        this.authUserEmail = session?.user?.email || "";
        this.loginForm.password = "";
        const allowed = await this.loadAccessProfile(this.authUserEmail);
        if (!allowed) return;
        this.startRealtime();
        await this.syncWithSupabase({ fullPull: true, silent: false });
        this.$nextTick(() => {
          this.initTabSwiper();
          this.tabSwiper?.update();
          this.tabSwiper?.updateAutoHeight(150);
        });
      } catch (err) {
        this.authError = err?.message || "Gagal login.";
      } finally {
        this.authLoading = false;
      }
    },

    handleLogout() {
      const pending = this.totalPendingUploadCount;
      const msg =
        pending > 0
          ? `Masih ada ${pending} perubahan lokal belum tersinkron ke Supabase. Tetap keluar? (Data lokal tidak akan dihapus dari tablet ini.)`
          : `Keluar dari akun ${this.authUserEmail || "Toko Pak Adam"}?`;
      this.openConfirmDialog({
        title: "Keluar dari Akun?",
        message: msg,
        confirmLabel: "Ya, Keluar",
        danger: pending > 0,
        onConfirm: async () => {
          this.stopRealtime();
          try {
            await signOutOwner();
          } catch {
            // Abaikan error jaringan saat logout
          }
          this.authSession = null;
          this.authUserEmail = "";
          this.showMenuDrawer = false;
          this.showToast("Berhasil keluar dari akun.", "info");
        }
      });
    },

    startRealtime() {
      // Dinonaktifkan agar tidak menyebabkan lag full-pull berulang saat jualan.
      // Sinkronisasi dijalankan manual via tombol "Upload ke Database" / "Sinkronkan Sekarang".
      return;
    },

    stopRealtime() {
      if (this.realtimeDebounceTimer) {
        clearTimeout(this.realtimeDebounceTimer);
        this.realtimeDebounceTimer = null;
      }
      if (this.realtimeChannel) {
        try {
          getSupabaseClient().removeChannel(this.realtimeChannel);
        } catch {
          // Abaikan
        }
        this.realtimeChannel = null;
      }
    },

    scheduleAutoSync() {
      // Mode offline-first murni: seluruh input tetap di Pending Upload lokal tanpa lag jaringan.
      // User mengirim ke database secara manual dengan menekan "Upload ke Database".
      if (!this.isOnline) {
        this.autoSyncStatus = "offline";
      } else if (this.totalPendingUploadCount > 0) {
        this.autoSyncStatus = "idle";
      }
    },

    async syncWithSupabase({ fullPull = true, silent = true } = {}) {
      if (!this.authSession) return;
      if (!this.isOnline) {
        this.autoSyncStatus = "offline";
        if (!silent) {
          this.showToast(
            "Tablet sedang offline. Perubahan tersimpan aman di lokal dan akan otomatis tersinkron saat online.",
            "warning"
          );
        }
        return;
      }
      if (this.autoSyncRunning) {
        this.autoSyncQueued = true;
        return;
      }

      this.autoSyncRunning = true;
      this.autoSyncStatus = "syncing";
      this.lastAutoSyncError = "";
      if (!silent) {
        this.isSyncingMaster = true;
      }

      try {
        const client = getSupabaseClient();
        const [rawPendingTx, outboxItems] = await Promise.all([
          getPendingTransactions(),
          getSyncOutbox()
        ]);
        // Transaksi Pending Bayar tetap disimpan lokal sampai pembayaran dikonfirmasi selesai
        const pendingTx = rawPendingTx.filter(
          (t) => t && t.payment_status !== "pending_payment"
        );
        const pendingStock = this.stockLogs.filter((l) => l.sync_status === "pending");
        const pendingPrice = this.priceHistoryLogs.filter((l) => l.sync_status === "pending");
        const pendingSetoran = this.setoranLogs.filter((l) => l.sync_status === "pending");
        const pendingExpense = this.pengeluaranLogs.filter((l) => l.sync_status === "pending");
        const pendingDebts = this.manualDebts.filter((d) => d.sync_status === "pending");

        const pushRes = await pushPendingToSupabase(client, {
          pendingTransactions: pendingTx,
          pendingStockLogs: pendingStock,
          pendingPriceHistoryLogs: pendingPrice,
          pendingSetoranLogs: pendingSetoran,
          pendingPengeluaranLogs: pendingExpense,
          pendingManualDebts: pendingDebts,
          outboxItems,
          onConfirmed: {
            transactions: async (ids) => {
              await markTransactionsSynced(ids);
            },
            priceHistory: async (ids) => {
              await markPriceHistoryLogsSynced(ids);
            },
            stockLogs: async (ids) => {
              await markStockLogsSynced(ids);
            },
            pengeluaranLogs: async (ids) => {
              await markPengeluaranLogsSynced(ids);
            },
            setoranLogs: async (ids) => {
              await markSetoranLogsSynced(ids);
            },
            manualDebts: async (ids) => {
              await markManualDebtsSynced(ids);
            },
            outbox: async (keys) => {
              await removeSyncOutboxKeys(keys);
            }
          }
        });

        if (fullPull) {
          const remainingOutbox = await getSyncOutbox();
          const deletedTxIds = new Set(
            remainingOutbox
              .filter((o) => o.table === "transactions" && o.op === "delete")
              .map((o) => o.pk)
          );
          const deletedDebtIds = new Set(
            remainingOutbox
              .filter((o) => o.table === "manual_debts" && o.op === "delete")
              .map((o) => o.pk)
          );
          const remote = await pullAllFromSupabase(client);

          await Promise.all([
            replaceSyncedTransactions(remote.transactions, deletedTxIds),
            replacePriceHistory(remote.priceHistory),
            replaceSyncedStockLogs(remote.stockLogs),
            replaceSyncedPengeluaranLogs(remote.pengeluaranLogs),
            replaceSyncedSetoranLogs(remote.setoranLogs),
            replaceSyncedManualDebts(remote.manualDebts, deletedDebtIds),
            replaceAllCustomerOrders(remote.customerOrders, remainingOutbox),
            replaceAliases(remote.aliases),
            mergeRemoteCustomerMeta(remote.customerMeta, remainingOutbox),
            mergeRemoteDailyOpenings(remote.dailyOpenings, remainingOutbox),
            replaceDailyProfits(remote.dailyProfits),
            replaceStocks(remote.stocks),
            replaceCustomerProfiles(remote.customerProfiles),
            replaceCustomers(remote.customers),
            replaceTopThr(remote.topThr),
            replaceDebts(remote.debts)
          ]);

          // Sinkronkan produk katalog terbaru dari price_history (telur terbaru + tahu tetap)
          const resolvedProducts = resolveProductsForDate(
            this.stickyDate || getTodayDateString(),
            remote.priceHistory,
            this.products
          );
          if (resolvedProducts.length > 0) {
            await replaceProducts(resolvedProducts);
          }

          // Sinkronkan pos pembagian laba jika belum ada edit pending di outbox
          const hasDirtyAlloc = remainingOutbox.some(
            (o) => o.table === "allocation_posts"
          );
          if (!hasDirtyAlloc && Array.isArray(remote.allocationPosts)) {
            this.allocationPosts = remote.allocationPosts;
            await saveSettings({ allocationPosts: remote.allocationPosts });
          }

          this.hasFullLocalTransactions = true;
          await saveSettings({ hasFullLocalTransactions: true });
        }

        const nowIso = new Date().toISOString();
        await saveSettings({ lastMasterSyncAt: nowIso });
        this.lastMasterSyncAt = nowIso;
        this.lastAutoSyncAt = nowIso;
        this.autoSyncStatus = "synced";
        await this.loadAllFromDb();
        await this.loadDailyOpeningForDate(this.stickyDate);

        if (!silent) {
          const msg =
            pushRes.totalPushed > 0
              ? `Berhasil disinkronkan: ${pushRes.totalPushed} perubahan dikirim & data terbaru dimuat.`
              : `Data terbaru tersinkron (${this.allTransactions.length} transaksi, ${this.customerProfiles.length} pelanggan).`;
          this.showToast(msg, "success");
        }
      } catch (err) {
        this.autoSyncStatus = "error";
        this.lastAutoSyncError = err?.message || "Gagal sinkron ke Supabase.";
        if (!silent) {
          this.showToast(this.lastAutoSyncError, "error");
        }
      } finally {
        this.autoSyncRunning = false;
        if (!silent) {
          this.isSyncingMaster = false;
        }
        if (this.autoSyncQueued) {
          this.autoSyncQueued = false;
        }
      }
    },

    initTabSwiper() {
      const el = this.$refs?.tabSwiperEl;
      if (!el || this.tabSwiper) return;
      const order = [
        "laba",
        "kasir",
        "riwayat",
        "hutang",
        "stok",
        "inventori",
        "pengeluaran",
        "pelanggan"
      ];
      this.tabSwiper = new Swiper(el, {
        initialSlide: Math.max(0, order.indexOf(this.activeScreen)),
        slidesPerView: 1,
        spaceBetween: 0,
        speed: 280,
        autoHeight: true,
        threshold: 12,
        touchAngle: 35,
        resistanceRatio: 0.55,
        touchStartPreventDefault: false,
        noSwiping: true,
        noSwipingSelector: "input, textarea, select, [data-no-swipe]",
        observer: false,
        observeParents: false,
        on: {
          slideChange: (sw) => {
            const next = order[sw.activeIndex];
            if (
              next &&
              this.activeScreen !== "setoran" &&
              this.activeScreen !== next
            ) {
              this.activeScreen = next;
            }
          }
        }
      });

      this.$watch("activeScreen", (val) => {
        const idx = order.indexOf(val);
        if (idx >= 0 && this.tabSwiper) {
          if (this.tabSwiper.activeIndex !== idx) {
            this.tabSwiper.slideTo(idx, 260);
          }
          this.refreshSwiperHeight(180);
        }
      });

      const heightWatchKeys = [
        "historyTab",
        "historyStatusFilter",
        "historyFilter",
        "historyTypeFilter",
        "historyPayFilter",
        "historySearch",
        "showSoldTelurDetail",
        "showSoldTahuDetail",
        "showTxCountDetail",
        "stockLogTab",
        "stockTypeFilter",
        "pengeluaranTab",
        "pengeluaranFilter",
        "pelangganFilter",
        "pelangganSearch",
        "pelangganViewMode",
        "profitPeriod"
      ];
      for (const k of heightWatchKeys) {
        this.$watch(k, () => this.refreshSwiperHeight(40));
      }

      // Pantau perubahan tinggi seluruh isi tab secara otomatis (cegah scroll mentok / overscroll di SEMUA tab)
      if (typeof ResizeObserver !== "undefined" && !this._swiperResizeObserver) {
        this._swiperResizeObserver = new ResizeObserver(() => {
          if (this._swiperRafId) return;
          this._swiperRafId = requestAnimationFrame(() => {
            this._swiperRafId = null;
            this.tabSwiper?.updateAutoHeight(0);
          });
        });
        const slides = el.querySelectorAll(".swiper-slide > *");
        slides.forEach((child) => this._swiperResizeObserver.observe(child));
      }
    },

    refreshSwiperHeight(delayMs = 0) {
      if (!this.tabSwiper) return;
      if (this._swiperHeightTimer) {
        clearTimeout(this._swiperHeightTimer);
      }
      this.$nextTick(() => {
        this._swiperHeightTimer = setTimeout(() => {
          this.tabSwiper?.update();
          this.tabSwiper?.updateAutoHeight(0);
        }, delayMs);
      });
    },

    upsertLocalTxInState(tx) {
      if (!tx || !tx.client_tx_id) return;
      const idx = this.allTransactions.findIndex(
        (t) => t.client_tx_id === tx.client_tx_id
      );
      if (idx >= 0) {
        const copy = this.allTransactions.slice();
        copy[idx] = { ...copy[idx], ...tx };
        this.allTransactions = copy;
      } else {
        this.allTransactions = [tx, ...this.allTransactions];
      }
      this.refreshSwiperHeight(40);
    },

    removeLocalTxInState(clientTxId) {
      this.allTransactions = this.allTransactions.filter(
        (t) => t.client_tx_id !== clientTxId
      );
      this.refreshSwiperHeight(40);
    },

    upsertLocalPengeluaranInState(exp) {
      if (!exp || !exp.client_tx_id) return;
      const idx = this.pengeluaranLogs.findIndex(
        (l) => l.client_tx_id === exp.client_tx_id
      );
      if (idx >= 0) {
        const copy = this.pengeluaranLogs.slice();
        copy[idx] = { ...copy[idx], ...exp };
        this.pengeluaranLogs = copy;
      } else {
        this.pengeluaranLogs = [exp, ...this.pengeluaranLogs];
      }
      this.refreshSwiperHeight(40);
    },

    async loadAllFromDb() {
      const [
        products,
        priceHistory,
        priceHistoryLogs,
        customers,
        customerProfiles,
        topThr,
        localCustomers,
        aliases,
        debts,
        stocks,
        stockLogs,
        setoranLogs,
        pengeluaranLogs,
        manualDebts,
        customerOrders,
        dailyProfits,
        transactions,
        outboxItems
      ] = await Promise.all([
        getProducts(),
        getPriceHistory(),
        getPriceHistoryLogs(),
        getCustomers(),
        getCustomerProfiles(),
        getTopThr(),
        getLocalCustomers(),
        getAliases(),
        getDebts(),
        getStocks(),
        getStockLogs(),
        getSetoranLogs(),
        getPengeluaranLogs(),
        getManualDebts(),
        getCustomerOrders(),
        getDailyProfits(),
        getAllTransactions(),
        getSyncOutbox()
      ]);
      this.products = products.length > 0 ? products : [...DEFAULT_PRODUCTS];
      this.priceHistory = priceHistory.filter(
        (h) => h && !isTahuItemName(h.sku || h.name)
      );
      this.priceHistoryLogs = priceHistoryLogs;
      this.customers = customers;
      this.customerProfiles = customerProfiles;
      this.topThr = topThr;
      this.localCustomers = localCustomers;
      this.aliases = aliases;
      this.debts = debts;
      this.stocks = stocks;
      this.stockLogs = stockLogs;
      this.setoranLogs = setoranLogs;
      this.pengeluaranLogs = pengeluaranLogs;
      this.manualDebts = manualDebts;
      this.customerOrders = customerOrders;
      this.dailyProfits = dailyProfits;
      this.allTransactions = transactions;
      this.pendingOutboxCount = Array.isArray(outboxItems) ? outboxItems.length : 0;
    },

    // --- Computed Getters: Produk & Pricing Berbasis Tanggal ---
    get kasirGrid() {
      return KASIR_GRID_BUTTONS;
    },

    get activePricingDate() {
      return this.editingTxId !== null || this.showConfirmModal
        ? this.editTxDate || this.stickyDate
        : this.stickyDate;
    },

    get selectedTxDetailModalInfo() {
      const tx = this.selectedTxDetail;
      if (
        !tx ||
        tx.category !== "Penjualan" ||
        !isEggItemName(tx.item_name)
      ) {
        return null;
      }
      const qty = Math.max(0, Number(tx.qty) || 0);
      const finalTotal = Number(tx.final_total) || 0;
      const netProfit = Number(tx.net_profit) || 0;
      const totalModal = Math.max(0, Math.round(finalTotal - netProfit));
      const modalPerButir = qty > 0 ? Math.round(totalModal / qty) : 0;
      const modalPerRak = qty > 0 ? Math.round((totalModal / qty) * 30) : 0;
      const resolved = resolvePriceForDate(
        tx.item_name,
        tx.tx_date,
        this.combinedPriceHistory,
        this.products
      );
      const jualPerButir = qty > 0 ? Math.round(finalTotal / qty) : 0;
      const jualPerRak =
        qty > 0 ? Math.round((finalTotal / qty) * 30) : Number(resolved?.jualRakBks) || 0;
      return {
        totalModal,
        modalPerButir,
        modalPerRak,
        jualPerButir,
        jualPerRak
      };
    },

    get pendingPriceHistoryLogs() {
      return this.priceHistoryLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    },

    get pendingPriceHistoryLogsChronological() {
      return this.priceHistoryLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(a.created_at || "").localeCompare(String(b.created_at || ""))
        );
    },

    get combinedPriceHistory() {
      return [...(this.priceHistory || []), ...(this.pendingPriceHistoryLogs || [])];
    },

    get activeProducts() {
      return resolveProductsForDate(
        this.activePricingDate,
        this.combinedPriceHistory,
        this.products
      );
    },

    get telurProductsForStickyDate() {
      return this.productsForStickyDate.filter((p) => p.jenis === "Telur");
    },

    get tahuProductsForStickyDate() {
      return this.productsForStickyDate.filter((p) => p.jenis === "Tahu");
    },

    get productsForStickyDate() {
      return resolveProductsForDate(
        this.stickyDate,
        this.combinedPriceHistory,
        this.products
      );
    },

    get recentPriceHistoryDisplay() {
      return [...this.combinedPriceHistory]
        .filter((h) => h && !isTahuItemName(h.sku || h.name))
        .sort((a, b) =>
          String(b.tanggalBerlaku || "").localeCompare(
            String(a.tanggalBerlaku || "")
          )
        )
        .slice(0, 30);
    },

    get selectedProduct() {
      return (
        this.activeProducts.find((p) => p.name === this.selectedProductName) ||
        this.activeProducts[0] ||
        null
      );
    },

    get isDualProductSelected() {
      return DUAL_SKU_CODES.includes(this.selectedProductName);
    },

    get dualButtonInfo() {
      const code = this.isDualProductSelected
        ? this.selectedProductName
        : this.lastDualProductName;
      return (
        KASIR_GRID_BUTTONS.dualChoices.find((d) => d.code === code) ||
        KASIR_GRID_BUTTONS.dualChoices[0]
      );
    },

    get isSelectedTelur() {
      return this.selectedProduct?.jenis === "Telur";
    },

    get pricing() {
      const override = this.isPriceOverridden ? this.finalTotalOverride : null;
      return calculatePricing(this.selectedProduct, this.qty, override);
    },

    get allBasketItems() {
      const combined = this.cartItems.map((item) => {
        const prod =
          this.activeProducts.find((p) => p.name === item.productName) ||
          DEFAULT_PRODUCTS.find((p) => p.name === item.productName);
        const calc = calculatePricing(prod, item.qty, null);
        return {
          ...item,
          isActive: false,
          unit: calc.unit,
          suggestedTotal: calc.suggestedTotal,
          modalTotal: calc.modalTotal,
          finalTotal: calc.finalTotal,
          netProfit: calc.netProfit
        };
      });

      if (this.qty > 0 && this.selectedProduct) {
        const activeCalc = calculatePricing(this.selectedProduct, this.qty, null);
        combined.push({
          productName: this.selectedProduct.name,
          qty: this.qty,
          isPriceOverridden: false,
          finalTotalOverride: 0,
          isActive: true,
          unit: activeCalc.unit,
          suggestedTotal: activeCalc.suggestedTotal,
          modalTotal: activeCalc.modalTotal,
          finalTotal: activeCalc.finalTotal,
          netProfit: activeCalc.netProfit
        });
      }

      if (this.grandTotalOverride !== null && combined.length > 0) {
        const desired = Math.max(0, Math.round(Number(this.grandTotalOverride) || 0));
        const lastIdx = combined.length - 1;
        const othersSuggested = combined
          .slice(0, lastIdx)
          .reduce((s, it) => s + it.suggestedTotal, 0);

        if (desired >= othersSuggested) {
          const lastItem = combined[lastIdx];
          const lastFinal = desired - othersSuggested;
          lastItem.finalTotal = lastFinal;
          lastItem.finalTotalOverride = lastFinal;
          lastItem.isPriceOverridden = lastFinal !== lastItem.suggestedTotal;
          lastItem.netProfit =
            Math.round((lastFinal - (Number(lastItem.modalTotal) || 0)) * 100) / 100;
        } else {
          let remaining = desired;
          for (let i = 0; i < combined.length; i++) {
            const it = combined[i];
            const alloc = i === lastIdx ? remaining : Math.min(it.suggestedTotal, remaining);
            remaining = Math.max(0, remaining - alloc);
            it.finalTotal = alloc;
            it.finalTotalOverride = alloc;
            it.isPriceOverridden = alloc !== it.suggestedTotal;
            it.netProfit =
              Math.round((alloc - (Number(it.modalTotal) || 0)) * 100) / 100;
          }
        }
      }

      return combined;
    },

    get basketTotals() {
      let suggestedTotal = 0;
      let finalTotal = 0;
      let netProfit = 0;
      let hasOverride = false;
      for (const item of this.allBasketItems) {
        suggestedTotal += item.suggestedTotal;
        finalTotal += item.finalTotal;
        netProfit += item.netProfit;
        if (item.isPriceOverridden) hasOverride = true;
      }
      return {
        count: this.allBasketItems.length,
        suggestedTotal,
        finalTotal,
        netProfit: Math.round(netProfit * 100) / 100,
        hasOverride
      };
    },

    getSkuQty(code) {
      if (this.selectedProductName === code) {
        return Number(this.qty) || 0;
      }
      const found = this.cartItems.find((c) => c.productName === code);
      return found ? Number(found.qty) || 0 : 0;
    },

    get dualButtonTotalQty() {
      return this.getSkuQty("Telur (P)") + this.getSkuQty("Tahu (G)");
    },

    get effectivePaidAmount() {
      if (this.basketTotals.finalTotal === 0 && !this.cashTouched) {
        return 0;
      }
      if (!this.cashTouched) {
        return this.basketTotals.finalTotal;
      }
      return Math.max(0, Math.round(Number(this.cashInput) || 0));
    },

    get cashDisplayValue() {
      if (this.basketTotals.finalTotal === 0 && !this.cashTouched) {
        return "0";
      }
      return formatRupiah(this.effectivePaidAmount);
    },

    get debtAmountPreview() {
      if (this.basketTotals.finalTotal === 0) return 0;
      return Math.max(0, this.basketTotals.finalTotal - this.effectivePaidAmount);
    },

    get changeAmountPreview() {
      if (this.basketTotals.finalTotal === 0) return 0;
      return Math.max(0, this.effectivePaidAmount - this.basketTotals.finalTotal);
    },

    get eggConversionText() {
      return formatEggConversion(this.qty);
    },

    // --- Computed Getters: Pelanggan & Autocomplete ---
    get customerSuggestions() {
      return searchCustomerSuggestions(
        this.customerName,
        this.allKnownCustomerNames,
        this.aliases,
        8,
        this.localCustomers
      );
    },

    get pickerSuggestions() {
      return searchCustomerSuggestions(
        this.customerPickerQuery,
        this.allKnownCustomerNames,
        this.aliases,
        15,
        this.localCustomers
      );
    },

    get allKnownCustomerNames() {
      const set = new Set();
      for (const n of this.customers) {
        if (n) set.add(n);
      }
      for (const p of this.customerProfiles) {
        if (p?.nama) set.add(p.nama);
      }
      for (const d of this.debts) {
        if (d?.nama) set.add(d.nama);
      }
      for (const lc of this.localCustomers) {
        if (lc?.nama) set.add(lc.nama);
      }
      return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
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

    get mergedCustomerProfiles() {
      const cpRaw = unwrapRaw(this.customerProfiles);
      const debtsRaw = unwrapRaw(this.debts);
      const lcRaw = unwrapRaw(this.localCustomers);
      const alRaw = unwrapRaw(this.aliases);
      const thrRaw = unwrapRaw(this.topThr);
      const txRaw = unwrapRaw(this.allTransactions);
      const refDate = this.stickyDate || getTodayDateString();
      const c = _perfCache.mergedProfiles;
      if (
        c.cpRef === cpRaw &&
        c.debtsRef === debtsRaw &&
        c.lcRef === lcRaw &&
        c.alRef === alRaw &&
        c.thrRef === thrRaw &&
        c.txRef === txRaw &&
        c.date === refDate
      ) {
        return c.result;
      }
      const res = buildMergedCustomerProfiles({
        customerProfiles: cpRaw,
        syncedDebts: debtsRaw,
        localCustomers: lcRaw,
        aliases: alRaw,
        topThr: thrRaw,
        pendingTransactions: this.pendingTransactionsChronological,
        allTransactions: txRaw,
        referenceDateStr: refDate
      });
      c.cpRef = cpRaw;
      c.debtsRef = debtsRaw;
      c.lcRef = lcRaw;
      c.alRef = alRaw;
      c.thrRef = thrRaw;
      c.txRef = txRaw;
      c.date = refDate;
      c.result = res;
      return res;
    },

    get filteredCustomerProfiles() {
      const q = String(this.pelangganSearch || "").trim().toLowerCase();
      let list = this.mergedCustomerProfiles;

      if (q) {
        const aliasMatched = buildAliasMatchSet(q, this.aliases);
        list = list.filter(
          (p) =>
            p.searchBlob.includes(q) ||
            matchesCustomerQueryWithAliases(p.nama, q, aliasMatched)
        );
      }

      if (this.pelangganFilter === "bonus") {
        list = list.filter((p) => p.bonus.isEligibleBonus);
      } else if (this.pelangganFilter === "debt") {
        list = list.filter((p) => p.sisaUtang > 0);
      } else if (this.pelangganFilter === "vip") {
        list = list.filter((p) => p.isVipOrActive);
      } else if (this.pelangganFilter === "thr") {
        list = list.filter((p) => p.thrRank !== null);
      }

      const sorted = [...list];
      if (this.pelangganSort === "laba") {
        sorted.sort((a, b) => b.kontribusiLaba - a.kontribusiLaba);
      } else if (this.pelangganSort === "closest_bonus") {
        sorted.sort((a, b) => b.bonus.closestRatio - a.bonus.closestRatio);
      } else if (this.pelangganSort === "inactive") {
        sorted.sort(
          (a, b) => (b.daysSinceLast ?? -1) - (a.daysSinceLast ?? -1)
        );
      } else if (this.pelangganSort === "name") {
        sorted.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
      } else {
        // Default: Omzet Tertinggi (atau THR rank jika filter THR aktif)
        if (this.pelangganFilter === "thr") {
          sorted.sort((a, b) => (a.thrRank ?? 999) - (b.thrRank ?? 999));
        } else {
          sorted.sort((a, b) => b.totalOmzet - a.totalOmzet);
        }
      }

      return sorted;
    },

    get similarNewCustomerWarnings() {
      return findSimilarCustomers(
        this.newCustomerForm.nama,
        this.allKnownCustomerNames,
        this.aliases
      );
    },

    get selectedCustomerDetail() {
      if (!this.selectedCustomerDetailKey) return null;
      return (
        this.mergedCustomerProfiles.find(
          (p) => p.id === this.selectedCustomerDetailKey
        ) || null
      );
    },

    // --- Computed Getters: Riwayat & Hutang (Di-cache + tanpa Proxy loop) ---
    get pendingTransactions() {
      const rawTx = unwrapRaw(this.allTransactions);
      if (_perfCache.pendingTx.txRef === rawTx) {
        return _perfCache.pendingTx.result;
      }
      const res = rawTx
        .filter((t) => t.sync_status === "pending")
        .sort((a, b) => fastCmpDesc(a.created_at, b.created_at));
      _perfCache.pendingTx = { txRef: rawTx, result: res };
      return res;
    },

    get pendingTransactionsChronological() {
      const rawTx = unwrapRaw(this.allTransactions);
      if (_perfCache.pendingTxChrono.txRef === rawTx) {
        return _perfCache.pendingTxChrono.result;
      }
      const res = rawTx
        .filter((t) => t.sync_status === "pending")
        .sort((a, b) => fastCmpAsc(a.created_at, b.created_at));
      _perfCache.pendingTxChrono = { txRef: rawTx, result: res };
      return res;
    },

    get pendingPaymentTransactions() {
      return this.pendingTransactions.filter(
        (t) => t.payment_status === "pending_payment"
      );
    },

    get readyToUploadTransactions() {
      return this.pendingTransactionsChronological.filter(
        (t) => t.payment_status !== "pending_payment"
      );
    },

    get pendingStockLogs() {
      return this.stockLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    },

    get pendingStockLogsChronological() {
      return this.stockLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(a.created_at || "").localeCompare(String(b.created_at || ""))
        );
    },

    get syncedStockLogs() {
      return this.stockLogs
        .filter((l) => l.sync_status === "synced")
        .sort((a, b) =>
          String(b.stock_date || b.created_at || "").localeCompare(
            String(a.stock_date || a.created_at || "")
          )
        );
    },

    get filteredStockLogs() {
      const base =
        this.stockLogTab === "pending"
          ? this.pendingStockLogs
          : this.syncedStockLogs;
      if (this.stockTypeFilter === "all") return base;
      return base.filter((l) => l.jenis === this.stockTypeFilter);
    },

    get liveStocks() {
      return computeLiveStocks({
        products: this.products,
        syncedStocks: this.stocks,
        pendingStockLogs: this.pendingStockLogs,
        pendingTransactions: this.pendingTransactions
      });
    },

    get liveTelurStocks() {
      return this.liveStocks.filter((s) => s.jenis === "Telur");
    },

    get liveTahuStocks() {
      return this.liveStocks.filter((s) => s.jenis === "Tahu");
    },

    get stockFormItemIsTelur() {
      return isEggItemName(this.stockForm.itemName);
    },

    get stockFormComputedQty() {
      if (this.stockFormItemIsTelur) {
        return combineRakAndButir(
          this.stockForm.qtyRak,
          this.stockForm.qtyButir
        );
      }
      return Math.max(0, Math.round(Number(this.stockForm.qtyBungkus) || 0));
    },

    get stockFormQtyRakDecimal() {
      return formatRakDecimalFromButir(this.stockFormComputedQty);
    },

    get stockFormEggConversionLabel() {
      return formatTelurPhysicalStock(this.stockFormComputedQty);
    },

    get stockFormPricePreview() {
      const modalRak = Math.round(Number(this.stockForm.modalRak) || 0);
      if (this.stockForm.status !== "Masuk" || modalRak <= 0) {
        return null;
      }
      const auto = computeAutoTelurPrices(
        this.stockForm.itemName,
        modalRak,
        this.stockForm.overrideJualRak,
        this.products
      );
      const targetDate = this.stockForm.stockDate || this.stickyDate;
      const simulated = [
        ...this.combinedPriceHistory.filter(
          (h) => !this.editingPriceId || h.client_price_id !== this.editingPriceId
        ),
        {
          tanggalBerlaku: targetDate,
          sku: this.stockForm.itemName,
          qtyRak: this.stockFormItemIsTelur
            ? this.stockFormQtyRakDecimal
            : Math.max(0, Number(this.stockForm.qtyBungkus) || 0),
          modalRakBks: modalRak,
          jualRakBks: auto.jualRakBks,
          jualButir: auto.jualButir
        }
      ];
      const resolved = resolvePriceForDate(
        this.stockForm.itemName,
        targetDate,
        simulated,
        this.products
      );
      return {
        ...auto,
        weightedModalRak: resolved?.modalRakBks ?? auto.modalRakBks,
        isWeightedAverage: Boolean(resolved?.isWeightedAverage),
        sourceCount: resolved?.sourceCount ?? 1,
        totalQtyRak: resolved?.totalQtyRak ?? this.stockFormQtyRakDecimal
      };
    },

    get sortirBalance() {
      return evaluateSortirBalance(this.sortirForm);
    },

    get sortirRowPreviews() {
      const skModal = Math.round(Number(this.sortirForm.modalSkRak) || 0);
      const sdgModal = Math.round(Number(this.sortirForm.modalSedangRak) || 0);
      return {
        sk: computeAutoTelurPrices("Telur (SK)", skModal, this.sortirForm.skOverrideJual, this.products),
        k: computeAutoTelurPrices("Telur (K)", sdgModal, this.sortirForm.kOverrideJual, this.products),
        s: computeAutoTelurPrices("Telur (S)", sdgModal, this.sortirForm.sOverrideJual, this.products),
        b: computeAutoTelurPrices("Telur (B)", sdgModal, this.sortirForm.bOverrideJual, this.products)
      };
    },

    get pendingManualDebts() {
      return this.manualDebts
        .filter((d) => d && d.sync_status === "pending")
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    },

    get uploadablePendingTransactions() {
      return this.pendingTransactions.filter(
        (t) => t.payment_status !== "pending_payment"
      );
    },

    get totalPendingUploadCount() {
      return (
        this.uploadablePendingTransactions.length +
        this.pendingStockLogs.length +
        this.pendingSetoranLogs.length +
        this.pendingPengeluaranLogs.length +
        this.pendingPriceHistoryLogs.length +
        this.pendingManualDebts.length +
        this.pendingOutboxCount
      );
    },

    get pendingPengeluaranLogs() {
      return this.pengeluaranLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    },

    get pendingPengeluaranLogsChronological() {
      return this.pengeluaranLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(a.created_at || "").localeCompare(String(b.created_at || ""))
        );
    },

    get syncedPengeluaranLogs() {
      return this.pengeluaranLogs
        .filter((l) => l.sync_status === "synced")
        .sort((a, b) =>
          String(b.expense_date || b.created_at || "").localeCompare(
            String(a.expense_date || a.created_at || "")
          )
        );
    },

    get filteredPengeluaranList() {
      const base =
        this.pengeluaranTab === "pending"
          ? this.pendingPengeluaranLogs
          : this.syncedPengeluaranLogs;
      return this.pengeluaranFilter === "date"
        ? base.filter((l) => l.expense_date === this.stickyDate)
        : base;
    },

    get dailyPengeluaranSummary() {
      const todayRows = this.pengeluaranLogs.filter(
        (l) => l.expense_date === this.stickyDate
      );
      let tokoTunai = 0;
      let tokoNonTunai = 0;
      let priveTotal = 0;

      for (const l of todayRows) {
        const amt = Number(l.amount) || 0;
        if (l.category === "Prive/Gaji" || l.category === "Prive / Pribadi") {
          priveTotal += amt;
        } else if (l.payment_method === "Tunai") {
          tokoTunai += amt;
        } else {
          tokoNonTunai += amt;
        }
      }

      return {
        count: todayRows.length,
        tokoTunai,
        tokoNonTunai,
        priveTotal,
        grandTotal: tokoTunai + tokoNonTunai + priveTotal
      };
    },

    get dailySoldBreakdown() {
      return getDailySoldBreakdown(this.allTransactions, this.stickyDate);
    },

    get pendingSetoranLogs() {
      return this.setoranLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        );
    },

    get pendingSetoranLogsChronological() {
      return this.setoranLogs
        .filter((l) => l.sync_status === "pending")
        .sort((a, b) =>
          String(a.created_at || "").localeCompare(String(b.created_at || ""))
        );
    },

    get syncedSetoranLogs() {
      return this.setoranLogs
        .filter((l) => l.sync_status === "synced")
        .sort((a, b) =>
          String(b.setor_date || b.created_at || "").localeCompare(
            String(a.setor_date || a.created_at || "")
          )
        );
    },

    get filteredSetoranLogs() {
      return this.setoranLogTab === "pending"
        ? this.pendingSetoranLogs
        : this.syncedSetoranLogs;
    },

    get totalCelenganAccumulated() {
      return this.setoranLogs.reduce(
        (sum, l) => sum + (Number(l.celengan) || 0),
        0
      );
    },

    get celenganBySupplier() {
      const map = new Map();
      for (const l of this.setoranLogs) {
        const cel = Number(l?.celengan) || 0;
        if (cel <= 0) continue;
        const name = String(l.supplier_name || "Anny").trim() || "Anny";
        map.set(name, (map.get(name) || 0) + cel);
      }
      return Array.from(map.entries()).map(([name, total]) => ({ name, total }));
    },

    get activeSupplierConfig() {
      return (
        this.tahuSuppliers.find(
          (s) =>
            s.name.toLowerCase() ===
            String(this.activeSetorSupplier || "Anny").toLowerCase()
        ) || DEFAULT_TAHU_SUPPLIERS[0]
      );
    },

    get modalTahuPerBks() {
      return HARGA_MODAL_TAHU;
    },

    get setoranCalculation() {
      const mode = ["none", "floor", "ceil", "custom"].includes(
        this.setorForm.roundingMode
      )
        ? this.setorForm.roundingMode
        : "floor";
      return calculateSetoranTahu({
        dibawa: this.setorForm.dibawa,
        pulang: this.setorForm.pulang,
        roundingMode: mode,
        customGajiAntar:
          mode === "custom" ? this.setorForm.customGajiAntar : null,
        celengan: this.setorForm.celengan,
        modalPerBks: this.modalTahuPerBks
      });
    },

    get combinedSetoranSummary() {
      const perSupplier = this.tahuSuppliers.map((sup) => {
        const isCurrent =
          sup.name.toLowerCase() ===
          String(this.activeSetorSupplier || "").toLowerCase();
        const savedLog = this.setoranLogs.find(
          (l) =>
            l.setor_date === this.stickyDate &&
            String(l.supplier_name || "Anny").trim().toLowerCase() ===
              sup.name.toLowerCase()
        );
        const opening = this.dailySupplierOpenings?.[sup.name];

        let dibawa = 0;
        let pulang = 0;
        if (isCurrent) {
          dibawa = Math.max(0, Math.round(Number(this.setorForm.dibawa) || 0));
          pulang = Math.max(0, Math.round(Number(this.setorForm.pulang) || 0));
        } else if (opening && (opening.dibawa > 0 || opening.pulang > 0)) {
          dibawa = opening.dibawa;
          pulang = opening.pulang;
        } else if (savedLog) {
          dibawa = Number(savedLog.tahu_dibawa) || 0;
          pulang = Number(savedLog.tahu_pulang) || 0;
        }

        const terjual = Math.max(0, dibawa - pulang);
        return {
          name: sup.name,
          dibawa,
          pulang,
          terjual,
          isSavedToday: Boolean(savedLog)
        };
      });

      const totalDibawaAll = perSupplier.reduce((s, p) => s + p.dibawa, 0);
      const totalTerjualAll = perSupplier.reduce((s, p) => s + p.terjual, 0);

      return {
        perSupplier,
        totalDibawaAll,
        totalTerjualAll
      };
    },

    get setoranKasirDiff() {
      return (
        this.combinedSetoranSummary.totalTerjualAll -
        this.dailySoldBreakdown.tahuSetoranBungkus
      );
    },

    get setoranReportPreview() {
      return buildSetoranReportText({
        setorDate: this.stickyDate,
        ...this.setoranCalculation
      });
    },

    get settleCustomerSuggestions() {
      return searchCustomerSuggestions(
        this.settlePayForm.customerName,
        this.allKnownCustomerNames,
        this.aliases,
        8,
        this.localCustomers
      );
    },

    get settleEnteredPaid() {
      return Math.max(0, Math.round(Number(this.settlePayForm.paidAmount) || 0));
    },

    get settleRemainingDebt() {
      const total = Math.max(0, Number(this.settlePayForm.finalTotal) || 0);
      return Math.max(0, total - this.settleEnteredPaid);
    },

    get settleChangeAmount() {
      const total = Math.max(0, Number(this.settlePayForm.finalTotal) || 0);
      return Math.max(0, this.settleEnteredPaid - total);
    },

    get syncedTransactions() {
      const rawTx = unwrapRaw(this.allTransactions);
      if (_perfCache.syncedTx.txRef === rawTx) {
        return _perfCache.syncedTx.result;
      }
      const res = rawTx
        .filter((t) => t.sync_status === "synced")
        .sort((a, b) => {
          const dateCmp = fastCmpDesc(a?.tx_date, b?.tx_date);
          if (dateCmp !== 0) return dateCmp;
          const timeCmp = fastCmpDesc(
            a?.synced_at || a?.created_at,
            b?.synced_at || b?.created_at
          );
          if (timeCmp !== 0) return timeCmp;
          return fastCmpDesc(a?.client_tx_id, b?.client_tx_id);
        });
      _perfCache.syncedTx = { txRef: rawTx, result: res };
      return res;
    },

    get filteredHistoryList() {
      const rawTx = unwrapRaw(this.allTransactions);
      const rawAl = unwrapRaw(this.aliases);
      const q = String(this.historySearch || "").trim().toLowerCase();
      const cacheKey = `${this.historyTab}|${this.historyFilter}|${this.historyStatusFilter}|${this.historyTypeFilter}|${this.historyPayFilter}|${this.historySortOrder}|${this.stickyDate}|${q}`;
      const c = _perfCache.filteredHistory;
      if (c.key === cacheKey && c.txRef === rawTx && c.alRef === rawAl) {
        return c.result;
      }

      const base =
        this.historyTab === "pending"
          ? this.pendingTransactions
          : this.syncedTransactions;

      const byDate =
        this.historyFilter === "date"
          ? base.filter((t) => t.tx_date === this.stickyDate)
          : base;

      const byStatus =
        this.historyTab === "pending" &&
        this.historyStatusFilter === "pending_payment"
          ? byDate.filter((t) => t.payment_status === "pending_payment")
          : byDate;

      const byType =
        this.historyTypeFilter === "all"
          ? byStatus
          : byStatus.filter((t) => {
              if (this.historyTypeFilter === "telur") {
                return t.category === "Penjualan" && isEggItemName(t.item_name);
              }
              if (this.historyTypeFilter === "tahu") {
                return t.category === "Penjualan" && isTahuItemName(t.item_name);
              }
              if (this.historyTypeFilter === "pelunasan") {
                return t.category === "Pelunasan Utang";
              }
              if (this.historyTypeFilter === "bonus") {
                return t.category === "Bonus";
              }
              return true;
            });

      const byPay =
        this.historyPayFilter === "all"
          ? byType
          : byType.filter((t) => {
              if (this.historyPayFilter === "debt") {
                return Number(t.remaining_debt) > 0;
              }
              return (
                String(t.payment_method || "Tunai").toLowerCase() ===
                this.historyPayFilter
              );
            });

      let filtered = byPay;
      if (q) {
        const aliasMatched = buildAliasMatchSet(q, rawAl);
        filtered = byPay.filter((t) => {
          return (
            matchesCustomerQueryWithAliases(t.customer_name, q, aliasMatched) ||
            String(t.item_name || "").toLowerCase().includes(q) ||
            String(t.payment_method || "").toLowerCase().includes(q) ||
            String(t.status_label || "").toLowerCase().includes(q) ||
            String(t.tx_date || "").toLowerCase().includes(q)
          );
        });
      }

      const finalRes =
        this.historySortOrder === "oldest"
          ? filtered.slice().reverse()
          : filtered;

      c.key = cacheKey;
      c.txRef = rawTx;
      c.alRef = rawAl;
      c.result = finalRes;
      return finalRes;
    },

    get paginatedHistoryList() {
      return this.filteredHistoryList.slice(0, this.historyVisibleLimit);
    },

    get remainingHistoryCount() {
      return Math.max(0, this.filteredHistoryList.length - this.historyVisibleLimit);
    },

    showMoreHistory() {
      this.historyVisibleLimit += 50;
      this.refreshSwiperHeight(40);
    },

    resetHistoryLimit() {
      this.historyVisibleLimit = 50;
    },

    get dailySummary() {
      const rawTx = unwrapRaw(this.allTransactions);
      const dateStr = this.stickyDate;
      const c = _perfCache.dailySummary;
      if (c.txRef === rawTx && c.date === dateStr && c.result) {
        return c.result;
      }
      const todayRows = rawTx.filter((t) => t.tx_date === dateStr);
      let omzet = 0;
      let uangMasuk = 0;
      let utangBaru = 0;
      let labaBersih = 0;
      let pendingPaymentCount = 0;
      let pendingPaymentTotal = 0;
      let telurTxCount = 0;
      let tahuTxCount = 0;
      let pelunasanTxCount = 0;

      for (const tx of todayRows) {
        if (tx.category === "Penjualan") {
          if (isEggItemName(tx.item_name)) telurTxCount += 1;
          else if (isTahuItemName(tx.item_name)) tahuTxCount += 1;
        } else if (tx.category === "Pelunasan Utang") {
          pelunasanTxCount += 1;
        }
        if (tx.payment_status === "pending_payment") {
          pendingPaymentCount += 1;
          pendingPaymentTotal += Number(tx.final_total) || 0;
          continue;
        }
        if (tx.category === "Penjualan") {
          omzet += Number(tx.final_total) || 0;
          utangBaru += Number(tx.remaining_debt) || 0;
          labaBersih += Number(tx.net_profit) || 0;
        }
        uangMasuk += Number(tx.paid_amount) || 0;
      }

      const summaryRes = {
        count: todayRows.length,
        telurTxCount,
        tahuTxCount,
        pelunasanTxCount,
        omzet,
        uangMasuk,
        utangBaru,
        labaBersih: Math.round(labaBersih * 100) / 100,
        pendingPaymentCount,
        pendingPaymentTotal
      };
      c.txRef = rawTx;
      c.date = dateStr;
      c.result = summaryRes;
      return summaryRes;
    },

    get manualDebtCustomerSuggestions() {
      return searchCustomerSuggestions(
        this.manualDebtForm.customerName,
        this.customers,
        this.aliases,
        8,
        this.localCustomers
      );
    },

    get aggregatedDebts() {
      return aggregateCustomerDebts(
        this.debts,
        this.pendingTransactionsChronological,
        this.aliases,
        this.debtSearchQuery,
        this.manualDebts,
        this.debtSortBy
      );
    },

    get totalReceivableAmount() {
      return this.aggregatedDebts.reduce(
        (sum, d) => sum + (Number(d.effectiveRemaining) || 0),
        0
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

    // --- Theme (Light / Dark Mode) ---
    applyTheme(mode) {
      const nextTheme = mode === "light" ? "light" : "dark";
      this.theme = nextTheme;
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", nextTheme === "dark");
        try {
          localStorage.setItem("tpa_theme", nextTheme);
        } catch {}
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          metaTheme.setAttribute(
            "content",
            nextTheme === "dark" ? "#11131a" : "#f1f5f9"
          );
        }
      }
    },

    async toggleTheme() {
      const nextTheme = this.theme === "dark" ? "light" : "dark";
      this.applyTheme(nextTheme);
      await saveSettings({ theme: nextTheme });
    },

    // --- Sticky Date & Fullscreen Actions ---
    async toggleFullscreen() {
      try {
        if (!document.fullscreenElement) {
          const el = document.documentElement;
          if (el.requestFullscreen) {
            await el.requestFullscreen();
          } else if (el.webkitRequestFullscreen) {
            await el.webkitRequestFullscreen();
          }
        } else {
          if (document.exitFullscreen) {
            await document.exitFullscreen();
          } else if (document.webkitExitFullscreen) {
            await document.webkitExitFullscreen();
          }
        }
      } catch {
        this.showToast(
          "Mode layar penuh tidak didukung atau diblokir browser.",
          "warning"
        );
      }
    },

    async setStickyDate(newDate) {
      this.stickyDate = newDate || getTodayDateString();
      await saveSettings({ stickyDate: this.stickyDate });
      await this.loadDailyOpeningForDate(this.stickyDate);
      if (this.editingPengeluaranId === null) {
        this.expenseForm.expenseDate = this.stickyDate;
      }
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

    // --- Product & ActiveInput Selection (Simpan Kuantiti per Item ke Daftar Belanjaan) ---
    selectProduct(name) {
      // Saat Mode Edit: dibatasi 1 item saja — langsung ganti SKU tanpa menambah ke daftar belanjaan
      if (this.editingTxId !== null) {
        this.cartItems = [];
        this.selectedProductName = name;
        if (DUAL_SKU_CODES.includes(name)) {
          this.lastDualProductName = name;
        }
        this.showDualProductModal = false;
        this.isPriceOverridden = false;
        this.finalTotalOverride = 0;
        this.totalInputFresh = false;
        this.totalEditBuffer = "";
        this.activeInput = "qty";
        return;
      }

      if (name === this.selectedProductName) {
        this.showDualProductModal = false;
        this.activeInput = "qty";
        return;
      }

      // 1. Simpan item yang sedang aktif ke cartItems jika qty > 0
      const prevName = this.selectedProductName;
      const filteredCart = this.cartItems.filter((c) => c.productName !== prevName);
      if (this.qty > 0) {
        filteredCart.push({
          productName: prevName,
          qty: Number(this.qty) || 0,
          isPriceOverridden: Boolean(this.isPriceOverridden),
          finalTotalOverride: Number(this.finalTotalOverride) || 0
        });
      }

      // 2. Cek apakah item tujuan sudah ada di daftar belanjaan
      const existingNext = filteredCart.find((c) => c.productName === name);
      if (existingNext) {
        this.cartItems = filteredCart.filter((c) => c.productName !== name);
        this.qty = Number(existingNext.qty) || 0;
        this.isPriceOverridden = Boolean(existingNext.isPriceOverridden);
        this.finalTotalOverride = Number(existingNext.finalTotalOverride) || 0;
      } else {
        this.cartItems = filteredCart;
        this.qty = 0;
        this.isPriceOverridden = false;
        this.finalTotalOverride = 0;
      }

      this.selectedProductName = name;
      if (DUAL_SKU_CODES.includes(name)) {
        this.lastDualProductName = name;
      }
      this.showDualProductModal = false;
      this.totalInputFresh = false;
      this.activeInput = "qty";
    },

    removeBasketItem(productName) {
      if (this.selectedProductName === productName) {
        this.qty = 0;
        this.isPriceOverridden = false;
        this.finalTotalOverride = 0;
        this.totalInputFresh = false;
        this.totalEditBuffer = "";
      } else {
        this.cartItems = this.cartItems.filter((c) => c.productName !== productName);
      }
      if (this.allBasketItems.length === 0) {
        this.cashTouched = false;
        this.cashInput = 0;
      }
    },

    clearBasket() {
      this.cartItems = [];
      this.qty = 0;
      this.isPriceOverridden = false;
      this.finalTotalOverride = 0;
      this.grandTotalOverride = null;
      this.totalInputFresh = false;
      this.totalEditBuffer = "";
      this.cashTouched = false;
      this.cashInput = 0;
      this.cashInputFresh = false;
      this.activeInput = "qty";
    },

    openDualProductPicker() {
      this.showDualProductModal = true;
    },

    setActiveInput(target) {
      this.activeInput = target;
      if (target === "total") {
        this.totalInputFresh = true;
        this.totalEditBuffer = "";
      } else if (target === "cash") {
        this.cashInputFresh = true;
      }
    },

    // --- Customer Picker on Kasir ---
    openCustomerPicker() {
      this.customerPickerQuery =
        this.customerName === "-" ? "" : this.customerName;
      this.showCustomerPickerModal = true;
      this.$nextTick(() => {
        setTimeout(() => {
          this.$refs?.customerPickerInput?.focus();
        }, 60);
      });
    },

    pickCustomerFromModal(name) {
      this.customerName = name;
      this.customerLocked = Boolean(name && name !== "-");
      this.showCustomerPickerModal = false;
    },

    useTypedPickerCustomer() {
      const q = String(this.customerPickerQuery || "").trim();
      this.customerName = q || "-";
      this.customerLocked = Boolean(q && q !== "-");
      this.showCustomerPickerModal = false;
    },

    // --- Numpad Input Engine ---
    pressDigit(digitStr) {
      if (this.activeInput === "qty") {
        const currentStr = this.qty === 0 ? "" : String(this.qty);
        const nextStr = currentStr + digitStr;
        if (nextStr.length > 6) return;
        this.qty = parseInt(nextStr, 10) || 0;
        this.isPriceOverridden = false;
        this.grandTotalOverride = null;
        this.totalEditBuffer = "";
        return;
      }

      if (this.activeInput === "total") {
        const curGrand = this.basketTotals.finalTotal;
        const baseStr = this.totalInputFresh
          ? ""
          : this.totalEditBuffer !== ""
            ? this.totalEditBuffer
            : curGrand === 0
              ? ""
              : String(curGrand);
        const nextStr = baseStr + digitStr;
        if (nextStr.length > 9) return;
        this.totalEditBuffer = nextStr;
        this.totalInputFresh = false;
        this.applyGrandTotalOverride(parseInt(nextStr, 10) || 0);
        return;
      }

      if (this.activeInput === "cash") {
        const baseStr =
          this.cashInputFresh || !this.cashTouched || this.cashInput === 0
            ? ""
            : String(this.cashInput);
        const nextStr = baseStr + digitStr;
        if (nextStr.length > 9) return;
        this.cashInputFresh = false;
        this.cashTouched = true;
        this.cashInput = parseInt(nextStr, 10) || 0;
      }
    },

    applyGrandTotalOverride(targetGrandTotal) {
      const desired = Math.max(0, Math.round(Number(targetGrandTotal) || 0));
      if (this.allBasketItems.length === 0) return;
      this.grandTotalOverride = desired;
      this.isPriceOverridden = true;
    },

    pressBackspace() {
      if (this.activeInput === "qty") {
        const str = String(this.qty);
        this.qty = str.length <= 1 ? 0 : parseInt(str.slice(0, -1), 10) || 0;
        this.isPriceOverridden = false;
        this.grandTotalOverride = null;
        this.totalEditBuffer = "";
        return;
      }

      if (this.activeInput === "total") {
        const curGrand = this.basketTotals.finalTotal;
        const str =
          this.totalEditBuffer !== "" ? this.totalEditBuffer : String(curGrand);
        this.totalInputFresh = false;
        const nextStr = str.length <= 1 ? "" : str.slice(0, -1);
        this.totalEditBuffer = nextStr;
        this.applyGrandTotalOverride(parseInt(nextStr, 10) || 0);
        return;
      }

      if (this.activeInput === "cash") {
        if (!this.cashTouched) {
          this.cashTouched = true;
          this.cashInput = this.basketTotals.finalTotal;
        }
        this.cashInputFresh = false;
        const str = String(this.cashInput);
        this.cashInput =
          str.length <= 1 ? 0 : parseInt(str.slice(0, -1), 10) || 0;
      }
    },

    pressCE() {
      if (this.activeInput === "qty") {
        this.qty = 0;
        this.isPriceOverridden = false;
        this.finalTotalOverride = 0;
        this.grandTotalOverride = null;
        this.totalEditBuffer = "";
        if (this.allBasketItems.length === 0) {
          this.cashTouched = false;
          this.cashInput = 0;
        }
        return;
      }

      if (this.activeInput === "total") {
        this.resetTotalOverride();
        return;
      }

      if (this.activeInput === "cash") {
        this.cashTouched = true;
        this.cashInput = 0;
        this.cashInputFresh = false;
      }
    },

    pressSideTop() {
      if (this.activeInput === "qty") {
        if (this.isSelectedTelur) {
          this.qty = (Number(this.qty) || 0) + 15;
        } else {
          this.qty = (Number(this.qty) || 0) + 5;
        }
        this.isPriceOverridden = false;
        return;
      }
      if (this.activeInput === "total") {
        this.adjustTotalQuick(-500);
        return;
      }
      if (this.activeInput === "cash") {
        this.cashTouched = true;
        this.cashInput = 0;
        this.cashInputFresh = false;
      }
    },

    pressSideBottom() {
      if (this.activeInput === "qty") {
        if (this.isSelectedTelur) {
          this.qty = (Number(this.qty) || 0) + 30;
        } else {
          this.qty = (Number(this.qty) || 0) + 10;
        }
        this.isPriceOverridden = false;
        return;
      }
      if (this.activeInput === "total") {
        this.adjustTotalQuick(500);
        return;
      }
      if (this.activeInput === "cash") {
        this.cashTouched = false;
        this.cashInput = this.basketTotals.finalTotal;
        this.cashInputFresh = false;
      }
    },

    get sideTopLabel() {
      if (this.activeInput === "qty") {
        return this.isSelectedTelur ? "1/2 RAK" : "+5 BKS";
      }
      if (this.activeInput === "total") return "-500";
      return "UTANG 0";
    },

    get sideBottomLabel() {
      if (this.activeInput === "qty") {
        return this.isSelectedTelur ? "RAK" : "+10 BKS";
      }
      if (this.activeInput === "total") return "+500";
      return "UANG PAS";
    },

    setCashExactQuick() {
      this.cashTouched = false;
      this.cashInput = this.basketTotals.finalTotal;
      this.cashInputFresh = false;
    },

    setCashZeroQuick() {
      this.cashTouched = true;
      this.cashInput = 0;
      this.cashInputFresh = false;
    },

    adjustTotalQuick(delta) {
      const next = Math.max(0, this.basketTotals.finalTotal + delta);
      this.totalEditBuffer = String(next);
      this.applyGrandTotalOverride(next);
      this.totalInputFresh = false;
    },

    resetTotalOverride() {
      this.isPriceOverridden = false;
      this.finalTotalOverride = 0;
      this.grandTotalOverride = null;
      this.cartItems = this.cartItems.map((c) => ({
        ...c,
        isPriceOverridden: false,
        finalTotalOverride: 0
      }));
      this.totalInputFresh = false;
      this.totalEditBuffer = "";
    },

    syncConfirmCustomerDom() {
      this.$nextTick(() => {
        if (this.$refs?.confirmCustomerInput) {
          this.$refs.confirmCustomerInput.value =
            !this.customerName || this.customerName === "-"
              ? ""
              : this.customerName;
        }
      });
    },

    // --- ENTER -> Buka Modal Konfirmasi Transaksi ---
    pressEnter() {
      if (this.allBasketItems.length === 0) {
        this.activeInput = "qty";
        this.showToast("Masukkan jumlah barang terlebih dahulu.", "warning");
        return;
      }
      if (this.editingTxId === null) {
        this.editTxDate = this.stickyDate;
      }
      this.showCustomerSuggestions = false;
      this.showConfirmModal = true;
      this.syncConfirmCustomerDom();
    },

    pickCustomerSuggestion(item) {
      this.customerName = item.name;
      this.showCustomerSuggestions = false;
      this.syncConfirmCustomerDom();
    },

    setAnonymousCustomer() {
      this.customerName = "-";
      this.customerLocked = false;
      this.showCustomerSuggestions = false;
      this.showCustomerPickerModal = false;
      this.syncConfirmCustomerDom();
    },

    unlockCustomer() {
      this.customerLocked = false;
      this.customerName = "";
      this.syncConfirmCustomerDom();
    },

    shiftEditDate(delta) {
      this.editTxDate = shiftDateString(
        this.editTxDate || this.stickyDate,
        delta
      );
    },

    setEditDateToday() {
      this.editTxDate = getTodayDateString();
    },

    resetSaleState({ keepCustomer = false } = {}) {
      this.editingTxId = null;
      this.editingTxCategory = null;
      this.editTxDate = this.stickyDate;
      this.cartItems = [];
      this.activeInput = "qty";
      this.qty = 0;
      this.isPriceOverridden = false;
      this.finalTotalOverride = 0;
      this.grandTotalOverride = null;
      this.totalInputFresh = false;
      this.totalEditBuffer = "";
      this.cashTouched = false;
      this.cashInput = 0;
      this.cashInputFresh = false;
      this.paymentMethod = "Tunai";
      this.showConfirmModal = false;
      this.showSplitPayModal = false;
      this.splitPayContext = "kasir";
      this.splitPayActiveMethod = "";
      this.splitPaySummary = "";
      this.splitPayMethods = {
        Tunai: { active: false, amount: 0 },
        Transfer: { active: false, amount: 0 },
        QRIS: { active: false, amount: 0 }
      };
      this.showCustomerSuggestions = false;

      if (!keepCustomer) {
        this.customerName = "";
        this.customerLocked = false;
      } else {
        this.customerLocked = Boolean(
          String(this.customerName || "").trim() &&
            String(this.customerName || "").trim() !== "-"
        );
      }
      this.syncConfirmCustomerDom();
    },

    async saveSale({
      keepSameCustomer = false,
      pendingPayment = false,
      skipDuplicateCheck = false
    } = {}) {
      try {
        const itemsToSave =
          this.editingTxId !== null
            ? this.allBasketItems.slice(0, 1)
            : this.allBasketItems;
        const effectiveDate = this.editTxDate || this.stickyDate;
        const effectiveMethod = pendingPayment ? "Tunai" : this.paymentMethod;
        const activeSplitParts =
          !pendingPayment && this.paymentMethod === "Campur"
            ? ["Tunai", "Transfer", "QRIS"]
                .filter(
                  (m) =>
                    this.splitPayMethods[m]?.active &&
                    (Number(this.splitPayMethods[m]?.amount) || 0) > 0
                )
                .map((m) => ({
                  method: m,
                  amount: Math.round(Number(this.splitPayMethods[m].amount) || 0)
                }))
            : [];

        const rawTxList = buildCartSaleTransactions({
          cartItems: itemsToSave,
          products: this.activeProducts,
          txDate: effectiveDate,
          customerName: this.customerName,
          totalPaidAmount: pendingPayment ? 0 : this.effectivePaidAmount,
          paymentMethod: effectiveMethod,
          paymentStatus: pendingPayment ? "pending_payment" : "settled",
          editingTxId: this.editingTxId
        });

        const txList =
          !pendingPayment &&
          this.paymentMethod === "Campur" &&
          activeSplitParts.length >= 2
            ? allocateSplitPaymentAcrossRows(rawTxList, activeSplitParts)
            : rawTxList;

        // Deteksi transaksi duplikat KHUSUS pelanggan bernama (non "-")
        if (!skipDuplicateCheck) {
          const duplicates = txList.filter((candidate) => {
            const custKey = String(candidate.customer_name || "").trim().toLowerCase();
            if (!custKey || custKey === "-" || candidate.category !== "Penjualan") {
              return false;
            }
            return this.allTransactions.some((ex) => {
              if (!ex || ex.category !== "Penjualan") return false;
              if (this.editingTxId && ex.client_tx_id === this.editingTxId) return false;
              return (
                ex.tx_date === candidate.tx_date &&
                String(ex.customer_name || "").trim().toLowerCase() === custKey &&
                ex.item_name === candidate.item_name &&
                Number(ex.qty) === Number(candidate.qty) &&
                Number(ex.final_total) === Number(candidate.final_total)
              );
            });
          });

          if (duplicates.length > 0) {
            const dupDesc = duplicates
              .map(
                (d) =>
                  `${d.customer_name} (${d.item_name} · ${d.qty} ${d.unit} · ${formatRupiah(d.final_total)})`
              )
              .join(", ");
            this.openConfirmDialog({
              title: "Transaksi Serupa Sudah Tercatat",
              message: `Transaksi ini sudah diinput sebelumnya: ${dupDesc}. Apakah Anda ingin tetap menginputnya lagi?`,
              confirmLabel: "Ya, Input Lagi",
              danger: false,
              onConfirm: async () => {
                await this.saveSale({
                  keepSameCustomer,
                  pendingPayment,
                  skipDuplicateCheck: true
                });
              }
            });
            return;
          }
        }

        const isEditing = Boolean(this.editingTxId);
        const nowIso = new Date().toISOString();
        const actor = { ...this.currentActorStamp };
        const fallbackSplitNote =
          !pendingPayment && this.paymentMethod === "Campur" && txList.length === 1
            ? String(this.splitPaySummary || "").trim()
            : "";
        const toPersist = isEditing
          ? [
              {
                ...txList[0],
                notes: pendingPayment ? "" : txList[0].notes || fallbackSplitNote,
                ...actor,
                updated_at: nowIso
              }
            ]
          : txList.map((tx) => ({
              ...tx,
              notes: pendingPayment ? "" : tx.notes || fallbackSplitNote,
              ...actor,
              updated_at: nowIso
            }));

        // 1. Tutup card & reset form INSTAN (sebelum tulis IndexedDB & hitung ulang state berat)
        const totalFinal = txList.reduce((s, t) => s + t.final_total, 0);
        const totalDebt = txList.reduce((s, t) => s + t.remaining_debt, 0);
        const labelItems =
          txList.length === 1 ? txList[0].item_name : `${txList.length} item`;

        this.resetSaleState({ keepCustomer: keepSameCustomer });

        if (isEditing) {
          this.showToast(
            pendingPayment
              ? "⏳ Transaksi diperbarui sebagai Pending Pembayaran."
              : "Transaksi diperbarui di antrean lokal.",
            pendingPayment ? "warning" : "success"
          );
        } else if (pendingPayment) {
          this.showToast(
            `⏳ Pending Pembayaran: ${labelItems} — ${formatRupiah(totalFinal)}. Konfirmasi di tab Riwayat saat dibayar.`,
            "warning"
          );
        } else {
          this.showToast(
            totalDebt > 0
              ? `Disimpan: ${labelItems} (Utang ${formatRupiah(totalDebt)})`
              : `Disimpan: ${labelItems} — ${formatRupiah(totalFinal)}`,
            totalDebt > 0 ? "warning" : "success"
          );
        }

        // 2. Simpan ke IndexedDB & perbarui state di frame berikutnya agar tidak ada lag saat card menutup
        setTimeout(async () => {
          try {
            for (const savedTx of toPersist) {
              if (isEditing) {
                await updateTransaction(savedTx.client_tx_id, savedTx);
              } else {
                await addTransaction(savedTx);
              }
              this.upsertLocalTxInState(savedTx);
            }
            if (!this.stickyDateLocked) {
              await this.setStickyToday();
            }
          } catch (persistErr) {
            this.showToast(
              persistErr.message || "Gagal menyimpan transaksi ke lokal.",
              "error"
            );
          }
        }, 0);
      } catch (err) {
        this.showToast(err.message || "Gagal menyimpan transaksi.", "error");
      }
    },

    handleGlobalKeydown(e) {
      if (this.confirmDialog.open) {
        if (e.key === "Escape") {
          this.confirmDialogCancel();
        }
        return;
      }
      if (this.showMenuDrawer) {
        if (e.key === "Escape") {
          this.showMenuDrawer = false;
        }
        return;
      }
      if (this.showQrisModal) {
        if (e.key === "Escape") {
          this.showQrisModal = false;
        }
        return;
      }
      if (this.showTxDetailModal) {
        if (e.key === "Escape") {
          this.showTxDetailModal = false;
        }
        return;
      }
      if (this.showSettlePaymentModal) {
        if (e.key === "Escape") {
          this.showSettlePaymentModal = false;
        }
        return;
      }
      if (this.showBonusTelurModal) {
        if (e.key === "Escape") {
          this.showBonusTelurModal = false;
        }
        return;
      }
      if (this.showEditPriceModal) {
        if (e.key === "Escape") {
          this.showEditPriceModal = false;
        }
        return;
      }
      if (this.showStockModal) {
        if (e.key === "Escape") {
          this.showStockModal = false;
        }
        return;
      }
      if (this.activeScreen !== "kasir") {
        if (e.key === "Escape") {
          this.showSettingsModal = false;
          this.showBackupModal = false;
          this.showNewCustomerModal = false;
          this.showCustomerDetailModal = false;
        }
        return;
      }
      if (
        this.showSettingsModal ||
        this.showBackupModal ||
        this.showDualProductModal ||
        this.showCustomerPickerModal
      ) {
        if (e.key === "Escape") {
          this.showSettingsModal = false;
          this.showBackupModal = false;
          this.showDualProductModal = false;
          this.showCustomerPickerModal = false;
        }
        return;
      }

      if (this.showConfirmModal) {
        if (e.key === "Escape") {
          this.showConfirmModal = false;
          return;
        }
        if (
          e.key === "Enter" &&
          !this.showCustomerSuggestions &&
          document.activeElement?.tagName !== "BUTTON"
        ) {
          e.preventDefault();
          this.saveSale({ keepSameCustomer: false });
        }
        return;
      }

      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        this.pressDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        this.pressBackspace();
      } else if (e.key === "Delete" || e.key === "Escape") {
        e.preventDefault();
        this.pressCE();
      } else if (e.key === "Enter") {
        e.preventDefault();
        this.pressEnter();
      }
    },

    // --- QRIS & Metode Bayar ---
    openQrisModal(amount) {
      this.qrisDisplayAmount = Math.max(0, Math.round(Number(amount) || 0));
      this.showQrisModal = true;
    },

    selectPaymentMethod(method) {
      this.paymentMethod = method;
      if (method !== "Campur") {
        this.splitPaySummary = "";
      }
      if (method === "QRIS") {
        const nominal =
          this.effectivePaidAmount > 0
            ? this.effectivePaidAmount
            : this.basketTotals.finalTotal;
        this.openQrisModal(nominal);
      }
    },

    // --- Split Payment (Campur: Tunai / Transfer / QRIS, minimal 2 aktif) ---
    get splitPayActiveList() {
      return ["Tunai", "Transfer", "QRIS"].filter(
        (m) => this.splitPayMethods[m]?.active && (Number(this.splitPayMethods[m]?.amount) || 0) > 0
      );
    },

    get splitPayTotal() {
      return ["Tunai", "Transfer", "QRIS"].reduce((sum, m) => {
        const item = this.splitPayMethods[m];
        if (!item?.active) return sum;
        return sum + Math.max(0, Math.round(Number(item.amount) || 0));
      }, 0);
    },

    get splitPayTargetTotal() {
      return this.splitPayContext === "editTx"
        ? this.editTxEffectiveFinalTotal
        : this.basketTotals.finalTotal;
    },

    get splitPayRemaining() {
      return Math.max(0, this.splitPayTargetTotal - this.splitPayTotal);
    },

    get splitPayChange() {
      return Math.max(0, this.splitPayTotal - this.splitPayTargetTotal);
    },

    get splitPayCanApply() {
      return this.splitPayActiveList.length >= 2 && this.splitPayTotal > 0;
    },

    get splitPaySummaryPreview() {
      return this.splitPayActiveList
        .map((m) => `${m} ${formatRupiah(Math.round(Number(this.splitPayMethods[m].amount) || 0))}`)
        .join(" + ");
    },

    openSplitPayModal() {
      this.splitPayContext = "kasir";
      if (this.paymentMethod !== "Campur") {
        this.splitPayMethods = {
          Tunai: { active: false, amount: 0 },
          Transfer: { active: false, amount: 0 },
          QRIS: { active: false, amount: 0 }
        };
        this.splitPayActiveMethod = "";
      }
      this.showSplitPayModal = true;
    },

    openSplitPayForEditTx() {
      this.splitPayContext = "editTx";
      const next = {
        Tunai: { active: false, amount: 0 },
        Transfer: { active: false, amount: 0 },
        QRIS: { active: false, amount: 0 }
      };
      let firstActive = "";
      if (this.editTxForm.paymentMethod === "Campur" && this.editTxForm.notes) {
        const re = /(Tunai|Transfer|QRIS)\s+Rp([\d.]+)/gi;
        let match;
        while ((match = re.exec(String(this.editTxForm.notes))) !== null) {
          const method = ["Tunai", "Transfer", "QRIS"].find(
            (m) => m.toLowerCase() === match[1].toLowerCase()
          );
          const amt = Math.round(Number(match[2].replace(/\./g, "")) || 0);
          if (method && amt > 0) {
            next[method] = { active: true, amount: amt };
            if (!firstActive) firstActive = method;
          }
        }
      }
      this.splitPayMethods = next;
      this.splitPayActiveMethod = firstActive;
      this.showSplitPayModal = true;
    },

    activateSplitPayMethod(method) {
      if (!this.splitPayMethods[method]) return;
      this.splitPayMethods[method].active = true;
      this.splitPayActiveMethod = method;
      this.$nextTick(() => {
        const el = document.querySelector(`[data-split-input="${method}"]`);
        if (el) {
          el.focus();
          el.select?.();
        }
      });
    },

    disableSplitPayMethod(method) {
      if (!this.splitPayMethods[method]) return;
      this.splitPayMethods[method].active = false;
      this.splitPayMethods[method].amount = 0;
      if (this.splitPayActiveMethod === method) {
        const nextActive = ["Tunai", "Transfer", "QRIS"].find(
          (m) => this.splitPayMethods[m]?.active
        );
        this.splitPayActiveMethod = nextActive || "";
      }
    },

    fillSplitPayRemainder(method) {
      if (!this.splitPayMethods[method]) return;
      const otherSum = ["Tunai", "Transfer", "QRIS"]
        .filter((m) => m !== method && this.splitPayMethods[m]?.active)
        .reduce((s, m) => s + Math.max(0, Math.round(Number(this.splitPayMethods[m].amount) || 0)), 0);
      this.splitPayMethods[method].active = true;
      this.splitPayMethods[method].amount = Math.max(0, this.splitPayTargetTotal - otherSum);
      this.splitPayActiveMethod = method;
    },

    splitPressDigit(digitStr) {
      const m = this.splitPayActiveMethod;
      if (!m || !this.splitPayMethods[m]?.active) {
        this.showToast("Pilih minimal 1 metode bayar di sebelah kiri dulu.", "warning");
        return;
      }
      const cur = Math.max(0, Math.round(Number(this.splitPayMethods[m].amount) || 0));
      const nextStr = (cur === 0 ? "" : String(cur)) + String(digitStr);
      this.splitPayMethods[m].amount = Math.min(99999999, Number(nextStr) || 0);
    },

    splitPressBackspace() {
      const m = this.splitPayActiveMethod;
      if (!m || !this.splitPayMethods[m]?.active) return;
      const s = String(Math.max(0, Math.round(Number(this.splitPayMethods[m].amount) || 0)));
      this.splitPayMethods[m].amount = s.length <= 1 ? 0 : Number(s.slice(0, -1)) || 0;
    },

    splitPressCE() {
      const m = this.splitPayActiveMethod;
      if (!m || !this.splitPayMethods[m]?.active) return;
      this.splitPayMethods[m].amount = 0;
    },

    splitPressQuickAdd(delta) {
      const m = this.splitPayActiveMethod;
      if (!m || !this.splitPayMethods[m]?.active) return;
      const cur = Math.max(0, Math.round(Number(this.splitPayMethods[m].amount) || 0));
      this.splitPayMethods[m].amount = cur + delta;
    },

    applySplitPayment() {
      if (!this.splitPayCanApply) {
        this.showToast("Minimal pilih 2 metode bayar dengan nominal > Rp0.", "warning");
        return;
      }
      const total = this.splitPayTotal;
      const summary = this.splitPaySummaryPreview;
      if (this.splitPayContext === "editTx") {
        this.editTxForm.paymentMethod = "Campur";
        this.editTxForm.cashTouched = true;
        this.editTxForm.isPendingPayment = false;
        this.editTxForm.paidAmount = total;
        this.editTxForm.notes = summary;
      } else {
        this.paymentMethod = "Campur";
        this.cashTouched = true;
        this.cashInput = total;
        this.splitPaySummary = summary;
      }
      this.showSplitPayModal = false;
    },

    selectDebtPaymentMethod(method) {
      this.debtPaymentMethod = method;
      if (method === "QRIS") {
        this.openQrisModal(this.debtPayAmount);
      }
    },

    // --- Tab Pelanggan Actions ---
    openNewCustomerModal() {
      this.newCustomerForm = {
        nama: "",
        aliasNote: "",
        whatsapp: ""
      };
      this.showNewCustomerModal = true;
    },

    async saveNewCustomer() {
      try {
        const saved = await upsertLocalCustomer({
          nama: this.newCustomerForm.nama,
          aliasNote: this.newCustomerForm.aliasNote,
          whatsapp: this.newCustomerForm.whatsapp
        });
        await enqueueOutboxOp("customer_meta", saved.id, "upsert", saved);
        await this.loadAllFromDb();
        this.scheduleAutoSync();
        this.showNewCustomerModal = false;
        this.showToast(
          `Pelanggan "${saved.nama}" disimpan ke memori lokal.`,
          "success"
        );
      } catch (err) {
        this.showToast(err.message || "Gagal menambah pelanggan.", "error");
      }
    },

    openExistingFromFuzzy(nama) {
      this.showNewCustomerModal = false;
      const found = this.mergedCustomerProfiles.find(
        (p) => p.nama.toLowerCase() === String(nama || "").toLowerCase()
      );
      if (found) {
        this.openCustomerDetail(found);
      } else {
        this.pelangganSearch = nama;
      }
    },

    get activeFloatingSearchScreen() {
      return ["riwayat", "hutang", "pelanggan"].includes(this.activeScreen);
    },

    get showFloatingActionBar() {
      return (
        Boolean(this.authSession) &&
        ["riwayat", "hutang", "pelanggan", "stok", "pengeluaran"].includes(
          this.activeScreen
        )
      );
    },

    get floatingSearchQuery() {
      if (this.activeScreen === "riwayat") return this.historySearch || "";
      if (this.activeScreen === "hutang") return this.debtSearchQuery || "";
      if (this.activeScreen === "pelanggan") return this.pelangganSearch || "";
      return "";
    },

    set floatingSearchQuery(val) {
      if (this.activeScreen === "riwayat") this.historySearch = val;
      else if (this.activeScreen === "hutang") this.debtSearchQuery = val;
      else if (this.activeScreen === "pelanggan") this.pelangganSearch = val;
    },

    get floatingSearchPlaceholder() {
      if (this.activeScreen === "riwayat") return "Cari transaksi / alias...";
      if (this.activeScreen === "hutang") return "Cari nama / alias utang...";
      return "Cari pelanggan / alias...";
    },

    openFloatingSearch() {
      this.floatingSearchExpanded = true;
      this.$nextTick(() => {
        const el = this.$refs?.floatingSearchInput;
        if (el) {
          el.focus();
          el.select?.();
        }
      });
    },

    clearOrCloseFloatingSearch() {
      if (this.floatingSearchQuery.length > 0) {
        this.floatingSearchQuery = "";
        this.$nextTick(() => this.$refs?.floatingSearchInput?.focus());
      } else {
        this.floatingSearchExpanded = false;
      }
    },

    scrollPageTop() {
      window.scrollTo({ top: 0, behavior: "smooth" });
    },

    scrollPageBottom() {
      window.scrollTo({
        top: Math.max(
          document.body.scrollHeight,
          document.documentElement.scrollHeight
        ),
        behavior: "smooth"
      });
    },

    openCustomerDetail(entry) {
      if (!entry) return;
      this.selectedCustomerDetailKey = entry.id;
      this.showDetailRenameForm = false;
      this.showDetailMergeIntoForm = false;
      this.detailMergeTargetName = "";
      this.showDetailMergeTargetSuggestions = false;
      this.showDetailAliasSuggestions = false;
      this.detailEditForm = {
        nama: entry.nama || "",
        saveOldAsAlias: true,
        aliasNote: entry.aliasNote || "",
        whatsapp: entry.whatsapp || "",
        bonusGivenLocal: Boolean(entry.bonusGivenLocal)
      };
      this.detailAliasForm = { lama: "", catatan: "" };
      this.showCustomerDetailModal = true;
    },

    get aliasMergeableCountsMap() {
      const txRaw = unwrapRaw(this.allTransactions) || [];
      const mdRaw = unwrapRaw(this.manualDebts) || [];
      const ordRaw = unwrapRaw(this.customerOrders) || [];
      const c = _perfCache.aliasCounts;
      if (c.txRef === txRaw && c.mdRef === mdRaw && c.ordRef === ordRaw) {
        return c.result;
      }
      const map = new Map();
      const bump = (name) => {
        const key = String(name || "").trim().toLowerCase();
        if (!key) return;
        map.set(key, (map.get(key) || 0) + 1);
      };
      for (const t of txRaw) bump(t?.customer_name);
      for (const d of mdRaw) bump(d?.customer_name);
      for (const o of ordRaw) bump(o?.customer_name);
      c.txRef = txRaw;
      c.mdRef = mdRaw;
      c.ordRef = ordRaw;
      c.result = map;
      return map;
    },

    countAliasMergeableRecords(aliasLama) {
      const oldKey = String(aliasLama || "").trim().toLowerCase();
      if (!oldKey) return 0;
      return this.aliasMergeableCountsMap.get(oldKey) || 0;
    },

    buildAliasCandidateSuggestions(query, excludeName = "") {
      const q = String(query || "").trim().toLowerCase();
      const exKey = String(excludeName || "").trim().toLowerCase();
      const candidates = (this.mergedCustomerProfiles || []).filter((p) => {
        if (!p || !p.nama) return false;
        const pKey = String(p.nama).trim().toLowerCase();
        if (pKey === exKey) return false;
        if (!q) return true;
        return (
          pKey.includes(q) ||
          String(p.aliasNote || "").toLowerCase().includes(q)
        );
      });
      return candidates.slice(0, 8).map((p) => ({
        nama: p.nama,
        recordCount: this.countAliasMergeableRecords(p.nama),
        omzet: Number(p.totalOmzet) || 0
      }));
    },

    get detailAliasSuggestions() {
      return this.buildAliasCandidateSuggestions(
        this.detailAliasForm.lama,
        this.selectedCustomerDetail?.nama || ""
      );
    },

    get modalAliasSuggestions() {
      return this.buildAliasCandidateSuggestions(
        this.aliasForm.lama,
        this.aliasForm.resmi || ""
      );
    },

    get detailMergeTargetSuggestions() {
      return this.buildAliasCandidateSuggestions(
        this.detailMergeTargetName,
        this.selectedCustomerDetail?.nama || ""
      );
    },

    mergeCurrentCustomerInto(targetName) {
      const cleanTarget = String(targetName || this.detailMergeTargetName || "").trim();
      const entry = this.selectedCustomerDetail;
      if (!entry || !cleanTarget) {
        this.showToast("Pilih nama pelanggan resmi tujuan terlebih dahulu.", "warning");
        return;
      }
      if (cleanTarget.toLowerCase() === String(entry.nama || "").trim().toLowerCase()) {
        this.showToast("Pilih pelanggan lain sebagai tujuan penggabungan.", "warning");
        return;
      }
      this.showDetailMergeTargetSuggestions = false;
      this.showDetailMergeIntoForm = false;
      this.detailEditForm.nama = cleanTarget;
      this.detailEditForm.saveOldAsAlias = true;
      this.saveCustomerDetailLocal({ isMergeInto: true });
    },

    deleteCustomerNameToGeneral() {
      const entry = this.selectedCustomerDetail;
      if (!entry || !entry.nama) return;
      const oldName = String(entry.nama || "").trim();
      const oldKey = oldName.toLowerCase();
      const rawTx = unwrapRaw(this.allTransactions) || [];
      const matchingTx = rawTx.filter(
        (t) => String(t?.customer_name || "").trim().toLowerCase() === oldKey
      );
      const matchingOrders = (unwrapRaw(this.customerOrders) || []).filter(
        (o) => String(o?.customer_name || "").trim().toLowerCase() === oldKey
      );
      const matchingDebts = (unwrapRaw(this.manualDebts) || []).filter(
        (d) => String(d?.customer_name || "").trim().toLowerCase() === oldKey
      );
      const hasDebtWarning =
        (Number(entry.sisaUtang) || 0) > 0 || matchingDebts.length > 0;

      this.openConfirmDialog({
        title: `Hapus Nama Pelanggan "${oldName}"?`,
        message:
          `Semua ${matchingTx.length} transaksi` +
          (matchingOrders.length > 0 ? ` dan ${matchingOrders.length} pesanan` : "") +
          ` tetap tersimpan aman, hanya namanya yang diubah menjadi Pelanggan Umum (-).` +
          (hasDebtWarning
            ? `\n\n⚠️ Perhatian: pelanggan ini tercatat memiliki sisa utang ${formatRupiah(entry.sisaUtang || 0)}. Pastikan utangnya sudah beres sebelum menghapus namanya.`
            : ""),
        confirmLabel: "🗑️ Ya, Hapus Nama",
        danger: true,
        onConfirm: () => {
          this.showCustomerDetailModal = false;
          this.showDetailRenameForm = false;
          this.showDetailMergeIntoForm = false;
          this.showToast(
            `Menghapus nama "${oldName}" (diubah ke Pelanggan Umum)...`,
            "info"
          );

          setTimeout(() => {
            const nowIso = new Date().toISOString();
            const updatedTxList = matchingTx.map((t) => ({
              ...t,
              customer_name: "-",
              sync_status: "pending",
              updated_at: nowIso
            }));
            const updatedOrdersList = matchingOrders.map((ord) => ({
              ...ord,
              customer_name: "-",
              updated_at: nowIso
            }));

            if (updatedTxList.length > 0) {
              const mapUpd = new Map(updatedTxList.map((t) => [t.client_tx_id, t]));
              this.allTransactions = this.allTransactions.map(
                (t) => mapUpd.get(t.client_tx_id) || t
              );
            }
            if (updatedOrdersList.length > 0) {
              const mapOrd = new Map(updatedOrdersList.map((o) => [o.id, o]));
              this.customerOrders = this.customerOrders.map(
                (o) => mapOrd.get(o.id) || o
              );
            }
            this.localCustomers = this.localCustomers.filter(
              (c) => String(c?.id || "").toLowerCase() !== oldKey
            );
            this.aliases = this.aliases.filter(
              (a) =>
                String(a?.lama || "").trim().toLowerCase() !== oldKey &&
                String(a?.resmi || "").trim().toLowerCase() !== oldKey
            );
            this.pendingOutboxCount += updatedOrdersList.length + 1;
            this.refreshSwiperHeight(40);
            this.showToast(
              `Nama "${oldName}" dihapus. ${updatedTxList.length} transaksi kini tercatat sebagai Pelanggan Umum (-).`,
              "success"
            );

            setTimeout(async () => {
              try {
                if (updatedTxList.length > 0) {
                  await bulkUpdateTransactions(updatedTxList);
                }
                for (const updOrd of updatedOrdersList) {
                  await updateCustomerOrder(updOrd.id, updOrd);
                  await enqueueOutboxOp("customer_orders", updOrd.id, "upsert", updOrd);
                }
                await enqueueOutboxOp("customer_meta", oldKey, "delete");
                this.scheduleAutoSync();
              } catch (persistErr) {
                this.showToast(
                  persistErr.message || "Gagal menghapus nama pelanggan dari lokal.",
                  "error"
                );
              }
            }, 0);
          }, 0);
        }
      });
    },

    get filteredAliasesList() {
      const q = String(this.aliasSearchQuery || "").trim().toLowerCase();
      const sorted = [...(this.aliases || [])].sort((a, b) =>
        String(a.resmi || "").localeCompare(String(b.resmi || ""), "id") ||
        String(a.lama || "").localeCompare(String(b.lama || ""), "id")
      );
      if (!q) return sorted;
      return sorted.filter(
        (a) =>
          String(a.lama || "").toLowerCase().includes(q) ||
          String(a.resmi || "").toLowerCase().includes(q) ||
          String(a.catatan || "").toLowerCase().includes(q)
      );
    },

    openAliasModal(defaultResmi = "") {
      this.aliasSearchQuery = "";
      this.aliasForm = {
        lama: "",
        resmi: String(defaultResmi || "").trim(),
        catatan: "",
        editingLama: ""
      };
      this.showAliasModal = true;
    },

    editAliasEntry(alias) {
      if (!alias) return;
      this.aliasForm = {
        lama: String(alias.lama || "").trim(),
        resmi: String(alias.resmi || "").trim(),
        catatan: String(alias.catatan || "").trim(),
        editingLama: String(alias.lama || "").trim()
      };
    },

    resetAliasForm() {
      this.aliasForm = {
        lama: "",
        resmi: "",
        catatan: "",
        editingLama: ""
      };
    },

    async saveAliasCore({ lama, resmi, catatan = "", editingLama = "" }) {
      const cleanLama = String(lama || "").trim();
      const cleanResmi = String(resmi || "").trim();
      const cleanCat = String(catatan || "").trim();
      const oldLama = String(editingLama || "").trim();

      if (!cleanLama || !cleanResmi) {
        throw new Error("Nama alias dan nama resmi pelanggan wajib diisi.");
      }
      if (cleanLama.toLowerCase() === cleanResmi.toLowerCase()) {
        throw new Error("Nama alias tidak boleh sama persis dengan nama resmi.");
      }

      // Cegah alias melingkar (A -> B dan B -> A sekaligus)
      const reverseAlias = (this.aliases || []).find(
        (a) =>
          String(a.lama || "").trim().toLowerCase() === cleanResmi.toLowerCase() &&
          String(a.resmi || "").trim().toLowerCase() === cleanLama.toLowerCase()
      );
      if (reverseAlias) {
        throw new Error(
          `Arah terbalik sudah ada: "${reverseAlias.lama}" → "${reverseAlias.resmi}". Hapus dulu alias itu jika ingin membalik arah.`
        );
      }

      const existing = (this.aliases || []).find(
        (a) => String(a.lama || "").trim().toLowerCase() === cleanLama.toLowerCase()
      );
      if (
        existing &&
        existing.resmi.toLowerCase() !== cleanResmi.toLowerCase() &&
        oldLama.toLowerCase() !== cleanLama.toLowerCase()
      ) {
        throw new Error(
          `Alias "${cleanLama}" sudah dipakai oleh "${existing.resmi}". Hapus atau edit dulu alias tersebut.`
        );
      }

      if (oldLama && oldLama.toLowerCase() !== cleanLama.toLowerCase()) {
        await deleteAliasByLama(oldLama);
        await enqueueOutboxOp("customer_aliases", oldLama, "delete");
      }

      const saved = await upsertAlias({
        lama: cleanLama,
        resmi: cleanResmi,
        catatan: cleanCat
      });
      await enqueueOutboxOp("customer_aliases", cleanLama, "upsert", saved);
      this.aliases = await getAliases();
      this.pendingOutboxCount = (await getSyncOutbox()).length;
      return saved;
    },

    async saveAliasFromModal() {
      try {
        const saved = await this.saveAliasCore(this.aliasForm);
        this.resetAliasForm();
        this.showToast(
          `Alias "${saved.lama}" → "${saved.resmi}" disimpan. Tekan Upload ke Database untuk sinkron.`,
          "success"
        );
      } catch (err) {
        this.showToast(err?.message || "Gagal menyimpan alias.", "warning");
      }
    },

    async addAliasFromDetail() {
      const entry = this.selectedCustomerDetail;
      if (!entry) return;
      try {
        const saved = await this.saveAliasCore({
          lama: this.detailAliasForm.lama,
          resmi: entry.nama,
          catatan: this.detailAliasForm.catatan
        });
        this.detailAliasForm = { lama: "", catatan: "" };
        this.showDetailAliasSuggestions = false;
        this.showToast(
          `Alias "${saved.lama}" ditambahkan untuk "${saved.resmi}".`,
          "success"
        );
      } catch (err) {
        this.showToast(err?.message || "Gagal menambah alias.", "warning");
      }
    },

    removeAliasEntry(alias) {
      if (!alias?.lama) return;
      this.openConfirmDialog({
        title: "Hapus Alias Pelanggan?",
        message: `Hapus alias "${alias.lama}" → "${alias.resmi}"? (Riwayat transaksi tidak akan terhapus.)`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: async () => {
          await deleteAliasByLama(alias.lama);
          await enqueueOutboxOp("customer_aliases", alias.lama, "delete");
          this.aliases = await getAliases();
          this.pendingOutboxCount = (await getSyncOutbox()).length;
          if (this.aliasForm.editingLama === alias.lama) {
            this.resetAliasForm();
          }
          this.showToast(`Alias "${alias.lama}" dihapus.`, "info");
        }
      });
    },

    mergeAliasHistory(alias) {
      if (!alias?.lama || !alias?.resmi) return;
      const oldKey = String(alias.lama).trim().toLowerCase();
      const targetName = String(alias.resmi).trim();

      const matchingTx = this.allTransactions.filter(
        (t) => String(t.customer_name || "").trim().toLowerCase() === oldKey
      );
      const matchingDebts = this.manualDebts.filter(
        (d) => String(d.customer_name || "").trim().toLowerCase() === oldKey
      );
      const matchingOrders = (this.customerOrders || []).filter(
        (o) => String(o?.customer_name || "").trim().toLowerCase() === oldKey
      );

      if (
        matchingTx.length === 0 &&
        matchingDebts.length === 0 &&
        matchingOrders.length === 0
      ) {
        this.showToast(
          `Tidak ada riwayat transaksi, utang manual, atau pesanan atas nama "${alias.lama}".`,
          "info"
        );
        return;
      }

      const detailParts = [
        matchingTx.length > 0 ? `${matchingTx.length} transaksi` : "",
        matchingDebts.length > 0 ? `${matchingDebts.length} utang manual` : "",
        matchingOrders.length > 0 ? `${matchingOrders.length} pesanan pre-order` : ""
      ].filter(Boolean);

      this.openConfirmDialog({
        title: `Tarik "${alias.lama}" masuk ke "${targetName}"?`,
        message: `Ditemukan ${detailParts.join(", ")} atas nama "${alias.lama}". Semua akan dipindahkan ke "${targetName}" dan masuk antrean Pending Upload.`,
        confirmLabel: "🔀 Ya, Gabungkan",
        danger: false,
        onConfirm: () => {
          // 1. Toast & penutupan dialog tampil pada frame pertama (0 ms lag!)
          this.showToast(
            `Menggabungkan ${detailParts.join(" + ")} ke "${targetName}" di latar belakang...`,
            "success"
          );

          // 2. Re-assign array berat & tulis IndexedDB di background setelah frame pertama ter-render
          setTimeout(() => {
            const nowIso = new Date().toISOString();
            const updatedTxList = matchingTx.map((t) => ({
              ...t,
              customer_name: targetName,
              sync_status: "pending",
              updated_at: nowIso
            }));
            const updatedDebtsList = matchingDebts.map((md) => ({
              ...md,
              customer_name: targetName,
              sync_status: "pending",
              updated_at: nowIso
            }));
            const updatedOrdersList = matchingOrders.map((ord) => ({
              ...ord,
              customer_name: targetName,
              updated_at: nowIso
            }));

            if (updatedTxList.length > 0) {
              const mapUpd = new Map(updatedTxList.map((t) => [t.client_tx_id, t]));
              this.allTransactions = this.allTransactions.map(
                (t) => mapUpd.get(t.client_tx_id) || t
              );
            }
            if (updatedDebtsList.length > 0) {
              const mapDebts = new Map(
                updatedDebtsList.map((d) => [d.client_debt_id, d])
              );
              this.manualDebts = this.manualDebts.map(
                (d) => mapDebts.get(d.client_debt_id) || d
              );
            }
            if (updatedOrdersList.length > 0) {
              const mapOrders = new Map(updatedOrdersList.map((o) => [o.id, o]));
              this.customerOrders = this.customerOrders.map(
                (o) => mapOrders.get(o.id) || o
              );
              this.pendingOutboxCount += updatedOrdersList.length;
            }
            this.refreshSwiperHeight(40);
            this.showToast(
              `Selesai menggabungkan ${detailParts.join(" + ")} ke "${targetName}". Tekan Upload ke Database untuk sinkron.`,
              "success"
            );

            setTimeout(async () => {
              try {
                if (updatedTxList.length > 0) {
                  await bulkUpdateTransactions(updatedTxList);
                }
                for (const updMd of updatedDebtsList) {
                  await addManualDebt(updMd);
                }
                for (const updOrd of updatedOrdersList) {
                  await updateCustomerOrder(updOrd.id, updOrd);
                  await enqueueOutboxOp("customer_orders", updOrd.id, "upsert", updOrd);
                }
                this.scheduleAutoSync();
              } catch (persistErr) {
                this.showToast(
                  persistErr.message || "Gagal menyimpan penggabungan ke lokal.",
                  "error"
                );
              }
            }, 0);
          }, 0);
        }
      });
    },

    upsertLocalCustomerInState(meta) {
      if (!meta || !meta.id) return;
      const idx = this.localCustomers.findIndex((c) => c.id === meta.id);
      if (idx >= 0) {
        const copy = this.localCustomers.slice();
        copy[idx] = { ...copy[idx], ...meta };
        this.localCustomers = copy;
      } else {
        this.localCustomers = [...this.localCustomers, meta];
      }
    },

    upsertAliasInState(aliasObj) {
      if (!aliasObj || !aliasObj.lama) return;
      const key = String(aliasObj.lama).trim().toLowerCase();
      const idx = this.aliases.findIndex(
        (a) => String(a?.lama || "").trim().toLowerCase() === key
      );
      if (idx >= 0) {
        const copy = this.aliases.slice();
        copy[idx] = { ...copy[idx], ...aliasObj };
        this.aliases = copy;
      } else {
        this.aliases = [...this.aliases, aliasObj];
      }
    },

    saveCustomerMetaOnly() {
      const entry = this.selectedCustomerDetail;
      if (!entry) return;
      const targetName = String(entry.nama || "").trim();
      const targetKey = targetName.toLowerCase();
      const metaSnapshot = {
        id: targetKey,
        nama: targetName,
        aliasNote: String(this.detailEditForm.aliasNote || "").trim(),
        whatsapp: String(this.detailEditForm.whatsapp || "").trim(),
        bonusGivenLocal: Boolean(this.detailEditForm.bonusGivenLocal)
      };
      this.upsertLocalCustomerInState(metaSnapshot);
      this.showToast("Catatan & nomor WA disimpan.", "success");
      setTimeout(async () => {
        try {
          const savedMeta = await upsertLocalCustomer(metaSnapshot);
          await enqueueOutboxOp("customer_meta", savedMeta.id, "upsert", savedMeta);
          this.scheduleAutoSync();
        } catch (persistErr) {
          this.showToast(
            persistErr.message || "Gagal menyimpan catatan pelanggan.",
            "error"
          );
        }
      }, 0);
    },

    saveCustomerDetailLocal({ isMergeInto = false } = {}) {
      const entry = this.selectedCustomerDetail;
      if (!entry) return;
      const oldName = String(entry.nama || "").trim();
      const oldKey = oldName.toLowerCase();
      const newName = String(this.detailEditForm.nama || oldName).trim();

      if (!newName || newName === "-") {
        this.showToast("Nama pelanggan tidak boleh kosong atau '-'.", "warning");
        return;
      }

      if (newName === oldName) {
        this.showDetailRenameForm = false;
        this.saveCustomerMetaOnly();
        return;
      }

      const newKey = newName.toLowerCase();
      const matchingTx = this.allTransactions.filter(
        (t) => String(t.customer_name || "").trim().toLowerCase() === oldKey
      );
      const matchingDebts = this.manualDebts.filter(
        (d) => String(d.customer_name || "").trim().toLowerCase() === oldKey
      );
      const matchingOrders = (this.customerOrders || []).filter(
        (o) => String(o?.customer_name || "").trim().toLowerCase() === oldKey
      );
      const targetExists = (this.mergedCustomerProfiles || []).some(
        (p) => p.id === newKey && p.id !== oldKey
      );
      const saveOldAsAliasFlag = Boolean(
        this.detailEditForm.saveOldAsAlias && newKey !== oldKey
      );
      const editAliasNote = String(this.detailEditForm.aliasNote || "").trim();
      const editWhatsapp = String(this.detailEditForm.whatsapp || "").trim();
      const editBonusFlag = Boolean(this.detailEditForm.bonusGivenLocal);

      const parts = [
        matchingTx.length > 0 ? `${matchingTx.length} transaksi` : "",
        matchingDebts.length > 0 ? `${matchingDebts.length} utang manual` : "",
        matchingOrders.length > 0 ? `${matchingOrders.length} pesanan pre-order` : ""
      ].filter(Boolean);

      this.openConfirmDialog({
        title: isMergeInto
          ? `Gabungkan "${oldName}" ke "${newName}"?`
          : `Ubah Nama "${oldName}" → "${newName}"?`,
        message:
          (parts.length > 0
            ? `Sebanyak ${parts.join(", ")} atas nama "${oldName}" akan dipindahkan ke "${newName}" dan masuk antrean Upload ke Database.`
            : `Nama pelanggan akan diubah menjadi "${newName}".`) +
          (saveOldAsAliasFlag
            ? `\n\nNama "${oldName}" otomatis disimpan sebagai alias dari "${newName}".`
            : "") +
          (targetExists && !isMergeInto
            ? `\n\n⚠️ Nama "${newName}" sudah ada — riwayat keduanya akan digabung.`
            : ""),
        confirmLabel: isMergeInto ? "🔀 Ya, Gabungkan" : "💾 Ya, Simpan Nama Baru",
        danger: false,
        onConfirm: () => {
          // 1. Tutup form & tampilkan toast pada frame pertama (0 ms lag!)
          this.showDetailRenameForm = false;
          this.showDetailMergeIntoForm = false;
          this.detailMergeTargetName = "";
          this.showToast(
            `Memperbarui "${oldName}" → "${newName}" di latar belakang...`,
            "success"
          );

          // 2. Re-assign array berat & tulis IndexedDB di background setelah frame pertama ter-render
          setTimeout(() => {
            const nowIso = new Date().toISOString();
            const updatedTxList = matchingTx.map((t) => ({
              ...t,
              customer_name: newName,
              sync_status: "pending",
              updated_at: nowIso
            }));
            const updatedDebtsList = matchingDebts.map((md) => ({
              ...md,
              customer_name: newName,
              sync_status: "pending",
              updated_at: nowIso
            }));
            const updatedOrdersList = matchingOrders.map((ord) => ({
              ...ord,
              customer_name: newName,
              updated_at: nowIso
            }));
            const aliasesToMove = (this.aliases || [])
              .filter((a) => String(a?.resmi || "").trim().toLowerCase() === oldKey)
              .map((a) => ({
                lama: a.lama,
                resmi: newName,
                catatan: a.catatan || ""
              }));
            const newAliasObj = saveOldAsAliasFlag
              ? { lama: oldName, resmi: newName, catatan: "" }
              : null;
            const existingTargetMeta = (this.localCustomers || []).find(
              (lc) => lc && String(lc.id || "").toLowerCase() === newKey
            );
            const metaSnapshot = {
              id: newKey,
              nama: newName,
              aliasNote: editAliasNote || existingTargetMeta?.aliasNote || "",
              whatsapp: editWhatsapp || existingTargetMeta?.whatsapp || "",
              bonusGivenLocal: Boolean(
                editBonusFlag || existingTargetMeta?.bonusGivenLocal
              )
            };

            if (updatedTxList.length > 0) {
              const mapUpd = new Map(updatedTxList.map((t) => [t.client_tx_id, t]));
              this.allTransactions = this.allTransactions.map(
                (t) => mapUpd.get(t.client_tx_id) || t
              );
            }
            if (updatedDebtsList.length > 0) {
              const mapDebts = new Map(
                updatedDebtsList.map((d) => [d.client_debt_id, d])
              );
              this.manualDebts = this.manualDebts.map(
                (d) => mapDebts.get(d.client_debt_id) || d
              );
            }
            if (updatedOrdersList.length > 0) {
              const mapOrders = new Map(updatedOrdersList.map((o) => [o.id, o]));
              this.customerOrders = this.customerOrders.map(
                (o) => mapOrders.get(o.id) || o
              );
            }
            for (const updAl of aliasesToMove) {
              this.upsertAliasInState(updAl);
            }
            if (newAliasObj) {
              this.upsertAliasInState(newAliasObj);
            }
            this.upsertLocalCustomerInState(metaSnapshot);
            this.selectedCustomerDetailKey = newKey;
            this.detailEditForm = {
              ...this.detailEditForm,
              nama: newName,
              aliasNote: metaSnapshot.aliasNote,
              whatsapp: metaSnapshot.whatsapp,
              bonusGivenLocal: metaSnapshot.bonusGivenLocal
            };
            this.pendingOutboxCount +=
              updatedOrdersList.length +
              aliasesToMove.length +
              (newAliasObj ? 1 : 0) +
              1;
            this.refreshSwiperHeight(40);
            this.showToast(
              `Pelanggan diperbarui menjadi "${newName}". Tekan Upload ke Database untuk sinkron.`,
              "success"
            );

            setTimeout(async () => {
              try {
                if (updatedTxList.length > 0) {
                  await bulkUpdateTransactions(updatedTxList);
                }
                for (const updMd of updatedDebtsList) {
                  await addManualDebt(updMd);
                }
                for (const updOrd of updatedOrdersList) {
                  await updateCustomerOrder(updOrd.id, updOrd);
                  await enqueueOutboxOp("customer_orders", updOrd.id, "upsert", updOrd);
                }
                for (const a of aliasesToMove) {
                  const updAl = await upsertAlias(a);
                  await enqueueOutboxOp("customer_aliases", updAl.lama, "upsert", updAl);
                }
                if (newAliasObj) {
                  try {
                    const savedAl = await upsertAlias(newAliasObj);
                    await enqueueOutboxOp(
                      "customer_aliases",
                      savedAl.lama,
                      "upsert",
                      savedAl
                    );
                  } catch {
                    // Abaikan jika alias identik
                  }
                }
                const savedMeta = await upsertLocalCustomer(metaSnapshot);
                await enqueueOutboxOp("customer_meta", savedMeta.id, "upsert", savedMeta);
                this.scheduleAutoSync();
              } catch (persistErr) {
                this.showToast(
                  persistErr.message || "Gagal menyimpan perubahan nama ke lokal.",
                  "error"
                );
              }
            }, 0);
          }, 0);
        }
      });
    },

    get bonusTelurSkuOptions() {
      return this.telurProductsForStickyDate.filter((p) => p.name !== "Telur (P)");
    },

    get bonusTelurSelectedCost() {
      const prod =
        this.telurProductsForStickyDate.find(
          (p) => p.name === this.bonusTelurForm.sku
        ) || this.telurProductsForStickyDate[0];
      const modalButir = Number(prod?.modalButir) || 0;
      const qty = Math.max(1, Math.round(Number(this.bonusTelurForm.qty) || 0));
      return Math.round(modalButir * qty);
    },

    claimBonusTahu(entry) {
      if (!entry || (entry.bonus?.tahuQty || 0) < 50) return;
      const txDate = this.stickyDate || getTodayDateString();
      this.openConfirmDialog({
        title: "Konfirmasi Bonus Tahu?",
        message:
          `Berikan 1 bungkus Bonus Tahu (Tahu (B)) kepada "${entry.nama}"? ` +
          `Otomatis dicatat sebagai:\n` +
          `• Pengeluaran Rp${HARGA_MODAL_TAHU.toLocaleString("id-ID")} (Lainnya → cashflow_logs)\n` +
          `• Transaksi Bonus (mengurangi stok tahu & memperbarui loyalitas).`,
        confirmLabel: "🎁 Ya, Berikan Bonus Tahu",
        danger: false,
        onConfirm: () => {
          const actor = { ...this.currentActorStamp };
          const exp = {
            ...buildPengeluaranEntry({
              expenseDate: txDate,
              category: "Lainnya",
              item: `Bonus Tahu (1 bks) - ${entry.nama}`,
              amount: HARGA_MODAL_TAHU,
              paymentMethod: "Tunai",
              note: `Bonus loyalitas pelanggan (${entry.bonus.tahuQty} bks)`
            }),
            ...actor
          };
          const bonusTx = {
            ...buildBonusTransaction({
              txDate,
              customerName: entry.nama,
              itemName: "Tahu (B)",
              qty: 1
            }),
            ...actor
          };
          const metaSnapshot = {
            id: entry.id,
            nama: entry.nama,
            aliasNote: this.detailEditForm.aliasNote,
            whatsapp: this.detailEditForm.whatsapp,
            bonusGivenLocal: true
          };
          this.detailEditForm.bonusGivenLocal = true;
          this.upsertLocalPengeluaranInState(exp);
          this.upsertLocalTxInState(bonusTx);
          this.showToast(
            `Bonus Tahu untuk ${entry.nama} dikonfirmasi: Pengeluaran ${formatRupiah(HARGA_MODAL_TAHU)}, Stok & Loyalitas diperbarui.`,
            "success"
          );
          setTimeout(async () => {
            try {
              await addPengeluaranLog(exp);
              await addTransaction(bonusTx);
              const savedMeta = await upsertLocalCustomer(metaSnapshot);
              await enqueueOutboxOp("customer_meta", savedMeta.id, "upsert", savedMeta);
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menyimpan bonus tahu ke lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    openBonusTelurModal(entry) {
      if (!entry || (entry.bonus?.telurQty || 0) < 300) return;
      const eligibleQty = Math.max(
        5,
        Math.floor((entry.bonus.telurQty || 0) / 300) * 5
      );
      this.bonusTelurForm = {
        customerId: entry.id,
        customerName: entry.nama,
        sku: "Telur (S)",
        qty: 5,
        eligibleQty
      };
      this.showBonusTelurModal = true;
    },

    async confirmBonusTelur() {
      const f = this.bonusTelurForm;
      const qty = Math.max(1, Math.round(Number(f.qty) || 0));
      const amount = this.bonusTelurSelectedCost;
      if (!f.customerName || qty <= 0 || amount <= 0) {
        this.showToast("Pilih jenis telur dan jumlah butir yang valid.", "warning");
        return;
      }

      const txDate = this.stickyDate || getTodayDateString();
      const actor = { ...this.currentActorStamp };
      const exp = {
        ...buildPengeluaranEntry({
          expenseDate: txDate,
          category: "Lainnya",
          item: `Bonus Telur (${f.sku} ${qty} btr) - ${f.customerName}`,
          amount,
          paymentMethod: "Tunai",
          note: `Bonus loyalitas pelanggan (${f.sku}, ${qty} btr)`
        }),
        ...actor
      };
      const bonusTx = {
        ...buildBonusTransaction({
          txDate,
          customerName: f.customerName,
          itemName: f.sku,
          qty
        }),
        ...actor
      };
      const metaSnapshot = {
        id: f.customerId,
        nama: f.customerName,
        aliasNote: this.detailEditForm.aliasNote,
        whatsapp: this.detailEditForm.whatsapp,
        bonusGivenLocal: true
      };
      this.detailEditForm.bonusGivenLocal = true;
      this.showBonusTelurModal = false;
      this.upsertLocalPengeluaranInState(exp);
      this.upsertLocalTxInState(bonusTx);
      this.showToast(
        `Bonus Telur (${f.sku} ${qty} btr) untuk ${f.customerName} dikonfirmasi: Pengeluaran ${formatRupiah(amount)}, Stok & Loyalitas diperbarui.`,
        "success"
      );
      setTimeout(async () => {
        try {
          await addPengeluaranLog(exp);
          await addTransaction(bonusTx);
          const savedMeta = await upsertLocalCustomer(metaSnapshot);
          await enqueueOutboxOp("customer_meta", savedMeta.id, "upsert", savedMeta);
          this.scheduleAutoSync();
        } catch (persistErr) {
          this.showToast(
            persistErr.message || "Gagal menyimpan bonus telur ke lokal.",
            "error"
          );
        }
      }, 0);
    },

    startTransactionForCustomer(entry) {
      if (!entry) return;
      this.customerName = entry.nama;
      this.customerLocked = true;
      this.showCustomerDetailModal = false;
      this.activeScreen = "kasir";
      this.activeInput = "qty";
      this.showToast(`Pelanggan "${entry.nama}" dipilih di Kasir.`, "info");
    },

    goToDebtPaymentForCustomer(entry) {
      if (!entry) return;
      this.showCustomerDetailModal = false;
      this.activeScreen = "hutang";
      this.selectedDebtCustomer = entry.nama;
      this.debtPayAmount = entry.sisaUtang;
      this.debtPaymentMethod = "Tunai";
      this.debtPanelMode = "pay";
    },

    async copyWaReminder(entry) {
      if (!entry || entry.sisaUtang <= 0) return;
      const msg =
        `Assalamu'alaikum ${entry.nama}, mohon izin mengingatkan dari Toko Pak Adam ` +
        `mengenai sisa catatan belanja sebesar ${formatRupiah(entry.sisaUtang)}. ` +
        `Terima kasih banyak.`;
      try {
        await navigator.clipboard.writeText(msg);
        this.showToast("Teks pengingat WA berhasil disalin.", "success");
      } catch {
        this.showToast("Gagal menyalin ke clipboard browser.", "warning");
      }
    },

    // --- Debt Payment Mode Actions ---
    selectDebtCustomer(entry) {
      this.selectedDebtCustomer = entry.nama;
      this.debtPayAmount = entry.effectiveRemaining;
      this.debtPaymentMethod = "Tunai";
      this.debtPanelMode = "detail";
      this.$nextTick(() => this.tabSwiper?.updateAutoHeight(150));
    },

    openDebtPayForm() {
      this.debtPanelMode = "pay";
      if (this.selectedDebtEntry && (!this.debtPayAmount || this.debtPayAmount <= 0)) {
        this.debtPayAmount = this.selectedDebtEntry.effectiveRemaining;
      }
      this.$nextTick(() => this.tabSwiper?.updateAutoHeight(150));
    },

    setDebtPayFull() {
      if (this.selectedDebtEntry) {
        this.debtPayAmount = this.selectedDebtEntry.effectiveRemaining;
      }
    },

    useManualDebtCustomer() {
      const q = String(this.debtSearchQuery || "").trim();
      if (!q) return;
      const qLow = q.toLowerCase();
      const aliasHit = (this.aliases || []).find(
        (a) => String(a?.lama || "").trim().toLowerCase() === qLow
      );
      this.selectedDebtCustomer = aliasHit?.resmi || q;
      this.debtPayAmount = 0;
      this.debtPaymentMethod = "Tunai";
      this.debtPanelMode = "pay";
    },

    get manualDebtItemOptions() {
      const targetDate = this.manualDebtForm.debtDate || this.stickyDate;
      return resolveProductsForDate(
        targetDate,
        this.priceHistory,
        this.products
      );
    },

    get manualDebtSelectedProduct() {
      const sku = String(this.manualDebtForm.itemName || "").trim();
      if (!sku) return null;
      return (
        this.manualDebtItemOptions.find((p) => p.name === sku) ||
        DEFAULT_PRODUCTS.find((p) => p.name === sku) ||
        null
      );
    },

    get manualDebtSelectedIsTelur() {
      return isEggItemName(this.manualDebtForm.itemName);
    },

    get manualDebtEggConversion() {
      if (!this.manualDebtSelectedIsTelur) return "";
      const q = Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0));
      if (q <= 0) return "";
      return formatTelurPhysicalStock(q);
    },

    get manualDebtSuggestedAmount() {
      const prod = this.manualDebtSelectedProduct;
      const q = Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0));
      if (!prod || q <= 0) return 0;
      const calc = calculatePricing(prod, q);
      return Math.round(Number(calc.suggestedTotal) || 0);
    },

    get manualDebtSideTopLabel() {
      if (this.manualDebtActiveInput === "amount") return "+5rb";
      return this.manualDebtSelectedIsTelur ? "½ RAK" : "+1";
    },

    get manualDebtSideBottomLabel() {
      if (this.manualDebtActiveInput === "amount") return "+10rb";
      return this.manualDebtSelectedIsTelur ? "RAK" : "+5";
    },

    get profitWindowSize() {
      if (this.profitPeriod === "daily") return 10;
      if (this.profitPeriod === "weekly") return 8;
      if (this.profitPeriod === "monthly") return 6;
      return 15;
    },

    get mergedDailyProfits() {
      const dpRaw = unwrapRaw(this.dailyProfits) || [];
      const txRaw = unwrapRaw(this.allTransactions) || [];
      const hasServerSummary = dpRaw.length > 0;
      const pendingRef = hasServerSummary ? this.pendingTransactionsChronological : null;
      const c = _perfCache.mergedDailyProfits;
      if (
        hasServerSummary
          ? c.dpRef === dpRaw && c.pendingRef === pendingRef
          : c.dpRef === dpRaw && c.txRef === txRaw
      ) {
        return c.result;
      }
      const res = hasServerSummary
        ? mergeDailyProfits(dpRaw, pendingRef)
        : mergeDailyProfits([], txRaw);
      c.dpRef = dpRaw;
      c.pendingRef = pendingRef;
      c.txRef = txRaw;
      c.result = res;
      return res;
    },

    get profitDashboardData() {
      const mp = this.mergedDailyProfits;
      const period = this.profitPeriod;
      const offset = this.profitPageOffset;
      const size = this.profitWindowSize;
      const c = _perfCache.profitDashboard;
      if (c.mpRef === mp && c.period === period && c.offset === offset && c.size === size && c.result) {
        return c.result;
      }
      const res = aggregateProfitByPeriod(mp, period, {
        pageOffset: offset,
        windowSize: size
      });
      c.mpRef = mp;
      c.period = period;
      c.offset = offset;
      c.size = size;
      c.result = res;
      return res;
    },

    get cashPositionSummary() {
      const txRaw = unwrapRaw(this.allTransactions) || [];
      const expRaw = unwrapRaw(this.pengeluaranLogs) || [];
      const c = _perfCache.cashPosition;
      if (c.txRef !== txRaw || c.expRef !== expRaw || !c.result) {
        let totalTxPaidIn = 0;
        for (const tx of txRaw) {
          if (!tx || tx.payment_status === "pending_payment") continue;
          if (tx.category === "Penjualan" || tx.category === "Pelunasan Utang") {
            totalTxPaidIn += Number(tx.paid_amount) || 0;
          }
        }
        let totalCashflowOut = 0;
        let totalCashflowIn = 0;
        for (const e of expRaw) {
          if (!e) continue;
          const amt = Number(e.amount) || 0;
          const tipe = String(e.tipe || "Keluar").trim();
          if (tipe === "Masuk") totalCashflowIn += amt;
          else totalCashflowOut += amt;
        }
        const computed = {
          totalTxPaidIn: Math.round(totalTxPaidIn),
          totalCashflowIn: Math.round(totalCashflowIn),
          totalCashflowOut: Math.round(totalCashflowOut),
          estimatedSystemCash: Math.round(totalTxPaidIn + totalCashflowIn - totalCashflowOut)
        };
        c.txRef = txRaw;
        c.expRef = expRaw;
        c.result = computed;
      }

      const base = c.result;
      const receivables = Math.round(Number(this.totalReceivableAmount) || 0);
      const cashOnHand = Math.round(Number(this.cashOnHandAmount) || 0);
      const myPayable = Math.round(Number(this.myPayableAmount) || 0);
      return {
        ...base,
        receivables,
        cashOnHand,
        myPayable,
        netWorth: cashOnHand + receivables - myPayable,
        diffVsSystem: cashOnHand - base.estimatedSystemCash
      };
    },

    saveCashPositionInputs() {
      const nextCash = Math.max(0, Math.round(Number(this.cashOnHandAmount) || 0));
      const nextPayable = Math.max(0, Math.round(Number(this.myPayableAmount) || 0));
      const nextNote = String(this.myPayableNote || "").trim();
      this.openConfirmDialog({
        title: "Simpan Rangkuman Posisi Uang?",
        message:
          `Uang Dipegang: ${formatRupiah(nextCash)}\n` +
          `Utang Kita ke Orang: ${formatRupiah(nextPayable)}` +
          (nextNote ? `\nCatatan: ${nextNote}` : ""),
        confirmLabel: "💾 Ya, Simpan",
        danger: false,
        onConfirm: async () => {
          this.cashOnHandAmount = nextCash;
          this.myPayableAmount = nextPayable;
          this.myPayableNote = nextNote;
          await saveSettings({
            cashOnHandAmount: nextCash,
            myPayableAmount: nextPayable,
            myPayableNote: nextNote
          });
          this.showToast("Catatan uang dipegang & utang kita disimpan.", "success");
        }
      });
    },

    goToProfitDate(isoDate) {
      const target = String(isoDate || this.profitJumpDate || "").trim();
      if (!target) return;
      this.profitJumpDate = target;
      const res = computeProfitPageOffsetForDate(
        this.mergedDailyProfits,
        this.profitPeriod,
        target,
        this.profitWindowSize
      );
      if (!res.bucketKey) {
        this.showToast("Belum ada data penjualan untuk tanggal tersebut.", "warning");
        return;
      }
      this.profitPageOffset = res.pageOffset;
      this.selectedProfitBucketKey = res.bucketKey;
      if (!res.exactMatch) {
        this.showToast(
          `Tanggal ${formatIndonesianFullDate(target)} belum ada transaksi — menampilkan periode terdekat.`,
          "info"
        );
      }
    },

    goToProfitToday() {
      const today = getTodayDateString();
      this.profitJumpDate = today;
      this.profitPageOffset = 0;
      this.selectedProfitBucketKey = null;
    },

    get selectedProfitBucket() {
      const buckets = this.profitDashboardData.buckets || [];
      if (buckets.length === 0) return null;
      if (this.selectedProfitBucketKey) {
        const found = buckets.find((b) => b.key === this.selectedProfitBucketKey);
        if (found) return found;
      }
      return buckets[buckets.length - 1];
    },

    setProfitPeriod(p) {
      this.profitPeriod = p;
      this.profitPageOffset = 0;
      this.selectedProfitBucketKey = null;
      this.$nextTick(() => this.tabSwiper?.updateAutoHeight(150));
    },

    shiftProfitWindow(delta) {
      const next = Math.max(0, this.profitPageOffset + delta);
      this.profitPageOffset = next;
      this.selectedProfitBucketKey = null;
    },

    get profitMaxOmzet() {
      const buckets = this.profitDashboardData.buckets || [];
      let max = 1;
      for (const b of buckets) {
        if ((b.omzet || 0) > max) max = b.omzet;
      }
      return max;
    },

    get profitLineChartSvg() {
      const buckets = this.profitDashboardData.buckets || [];
      if (buckets.length === 0) {
        return {
          totalPoints: "",
          areaPoints: "",
          telurPoints: "",
          tahuPoints: "",
          dots: []
        };
      }
      const W = 600;
      const H = 190;
      const padX = 28;
      const padTop = 18;
      const padBottom = 16;
      const plotW = W - padX * 2;
      const plotH = H - padTop - padBottom;
      const maxVal = Math.max(1, this.profitDashboardData.maxLaba || 1);
      const n = buckets.length;

      const xFor = (i) => (n === 1 ? W / 2 : padX + (i / (n - 1)) * plotW);
      const yFor = (val) =>
        padTop + plotH - (Math.max(0, Number(val) || 0) / maxVal) * plotH;

      const dots = buckets.map((b, i) => ({
        key: b.key,
        label: b.label,
        labaTotal: b.labaTotal,
        x: Math.round(xFor(i) * 10) / 10,
        yTotal: Math.round(yFor(b.labaTotal) * 10) / 10,
        yTelur: Math.round(yFor(b.labaTelur) * 10) / 10,
        yTahu: Math.round(yFor(b.labaTahu) * 10) / 10
      }));

      const totalPoints = dots.map((d) => `${d.x},${d.yTotal}`).join(" ");
      const telurPoints = dots.map((d) => `${d.x},${d.yTelur}`).join(" ");
      const tahuPoints = dots.map((d) => `${d.x},${d.yTahu}`).join(" ");
      const baseY = padTop + plotH;
      const areaPoints =
        dots.length > 0
          ? `${dots[0].x},${baseY} ${totalPoints} ${dots[dots.length - 1].x},${baseY}`
          : "";

      return { totalPoints, areaPoints, telurPoints, tahuPoints, dots };
    },

    get profitLineChartSvgMarkup() {
      const svg = this.profitLineChartSvg;
      if (!svg.dots || svg.dots.length === 0) return "";
      const selectedKey = this.selectedProfitBucket?.key || "";
      const dotsMarkup = svg.dots
        .map((pt) => {
          const isSel = selectedKey === pt.key;
          const r = isSel ? 6 : 4;
          const fill = isSel ? "#f59e0b" : "#10b981";
          const lbl =
            pt.labaTotal >= 1000
              ? `${Math.round(pt.labaTotal / 1000)}k`
              : `${pt.labaTotal}`;
          const yText = Math.max(12, pt.yTotal - 9);
          return (
            `<circle cx="${pt.x}" cy="${pt.yTotal}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="2" />` +
            `<text x="${pt.x}" y="${yText}" text-anchor="middle" fill="currentColor" font-family="monospace" font-size="9" font-weight="900">${lbl}</text>`
          );
        })
        .join("");

      return (
        `<defs><linearGradient id="labaAreaGrad" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0%" stop-color="#10b981" stop-opacity="0.32" />` +
        `<stop offset="100%" stop-color="#10b981" stop-opacity="0.02" />` +
        `</linearGradient></defs>` +
        `<line x1="28" y1="18" x2="572" y2="18" stroke="currentColor" stroke-opacity="0.1" />` +
        `<line x1="28" y1="96" x2="572" y2="96" stroke="currentColor" stroke-opacity="0.1" />` +
        `<line x1="28" y1="174" x2="572" y2="174" stroke="currentColor" stroke-opacity="0.18" />` +
        `<polygon points="${svg.areaPoints}" fill="url(#labaAreaGrad)" />` +
        `<polyline points="${svg.telurPoints}" fill="none" stroke="#3b82f6" stroke-width="2" stroke-dasharray="4 3" stroke-linecap="round" stroke-linejoin="round" />` +
        `<polyline points="${svg.tahuPoints}" fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="2 3" stroke-opacity="0.8" stroke-linecap="round" stroke-linejoin="round" />` +
        `<polyline points="${svg.totalPoints}" fill="none" stroke="#10b981" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />` +
        dotsMarkup
      );
    },

    get allocationEffectiveLaba() {
      if (this.allocationSource === "selected_bar" && this.selectedProfitBucket) {
        return Math.max(0, Number(this.selectedProfitBucket.labaTotal) || 0);
      }
      return Math.max(0, Number(this.profitDashboardData.totalLaba) || 0);
    },

    get allocationEffectiveMultiplier() {
      if (this.allocationDayMode === "single_day") return 1;
      if (this.allocationDayMode === "thirty_days") return 30;
      if (this.allocationSource === "selected_bar" && this.selectedProfitBucket) {
        return Math.max(1, Number(this.selectedProfitBucket.activeDays) || 1);
      }
      return Math.max(1, Number(this.profitDashboardData.totalActiveDays) || 1);
    },

    get allocationSummary() {
      return calculateWaterfallAllocation({
        labaBersih: this.allocationEffectiveLaba,
        posts: this.allocationPosts,
        dayMultiplier: this.allocationEffectiveMultiplier
      });
    },

    get allocationPercentCheck() {
      return validateAllocationPercentTotal(this.allocationPosts);
    },

    get allocationActiveKey() {
      if (this.allocationSource === "selected_bar" && this.selectedProfitBucket?.key) {
        return `bar:${this.profitPeriod}:${this.selectedProfitBucket.key}`;
      }
      return `period:${this.profitPeriod}:off${this.profitPageOffset}`;
    },

    getAllocationExtra(postId) {
      return this.allocationExtras?.[postId] || {};
    },

    isAllocationSaved(postId) {
      const k = this.allocationActiveKey;
      return Boolean(this.allocationSavedMap?.[postId]?.[k]);
    },

    getAllocationSavedAmount(postId) {
      const k = this.allocationActiveKey;
      return Number(this.allocationSavedMap?.[postId]?.[k]) || 0;
    },

    toggleAllocationSaved(item) {
      if (!item || !item.id) return;
      const key = this.allocationActiveKey;
      const currentlySaved = this.isAllocationSaved(item.id);
      const labelPeriod =
        this.allocationSource === "selected_bar" && this.selectedProfitBucket
          ? this.selectedProfitBucket.fullLabel
          : "periode aktif";

      if (currentlySaved) {
        this.openConfirmDialog({
          title: "Batalkan Status 'Sudah Disisihkan'?",
          message: `Hapus tanda sudah disisihkan untuk pos "${item.name}" pada ${labelPeriod}?`,
          confirmLabel: "Ya, Batalkan",
          danger: true,
          onConfirm: async () => {
            const copy = { ...(this.allocationSavedMap || {}) };
            const postMap = { ...(copy[item.id] || {}) };
            delete postMap[key];
            copy[item.id] = postMap;
            this.allocationSavedMap = copy;
            await saveSettings({ allocationSavedMap: copy });
            this.showToast(`Status disisihkan "${item.name}" dibatalkan.`, "info");
          }
        });
        return;
      }

      const amt = Math.max(0, Math.round(Number(item.allocated) || 0));
      this.openConfirmDialog({
        title: "Tandai Sudah Disisihkan?",
        message: `Konfirmasi bahwa ${formatRupiah(amt)} untuk pos "${item.name}" (${labelPeriod}) sudah dimasukkan ke celengan / rekening khusus?`,
        confirmLabel: "✅ Ya, Sudah Disisihkan",
        danger: false,
        onConfirm: async () => {
          const copy = { ...(this.allocationSavedMap || {}) };
          copy[item.id] = { ...(copy[item.id] || {}), [key]: amt };
          this.allocationSavedMap = copy;
          await saveSettings({ allocationSavedMap: copy });
          this.showToast(`Pos "${item.name}" ditandai sudah disisihkan.`, "success");
        }
      });
    },

    recalcAllocationDailyTarget() {
      if (this.allocationForm.type !== "daily_target") return;
      const res = computeAutoDailyTarget(
        this.allocationForm.totalTarget,
        this.allocationForm.startDate,
        this.allocationForm.dueDate
      );
      this.allocationForm.calcDays = res.days;
      this.allocationForm.rawDaily = res.rawDaily;
      if (res.roundedDaily > 0) {
        this.allocationForm.amount = res.roundedDaily;
      }
    },

    openNewAllocationPost() {
      this.editingAllocationId = null;
      this.allocationForm = {
        name: "",
        type: "daily_target",
        totalTarget: 0,
        startDate: getTodayDateString(),
        dueDate: "",
        amount: 0,
        rawDaily: 0,
        calcDays: 0,
        note: "",
        active: true
      };
      this.showAllocationModal = true;
    },

    editAllocationPost(post) {
      if (!post) return;
      const extra = this.getAllocationExtra(post.id);
      this.editingAllocationId = post.id;
      this.allocationForm = {
        name: post.name || "",
        type: post.type === "percent_remainder" ? "percent_remainder" : "daily_target",
        totalTarget: Number(extra.totalTarget) || 0,
        startDate: extra.startDate || getTodayDateString(),
        dueDate: post.dueDate || "",
        amount: Number(post.amount) || 0,
        rawDaily: Number(extra.rawDaily) || 0,
        calcDays: Number(extra.calcDays) || 0,
        note: post.note || "",
        active: post.active !== false
      };
      this.showAllocationModal = true;
    },

    saveAllocationPost() {
      const f = this.allocationForm;
      const cleanName = String(f.name || "").trim();
      if (!cleanName) {
        this.showToast("Nama pos pembagian wajib diisi.", "warning");
        return;
      }
      const cleanAmount = Math.max(0, Number(f.amount) || 0);
      if (cleanAmount <= 0) {
        this.showToast("Nilai target / persentase harus lebih dari 0.", "warning");
        return;
      }
      if (f.type === "percent_remainder" && cleanAmount > 100) {
        this.showToast("Persentase tidak boleh melebihi 100%.", "warning");
        return;
      }

      const isEditing = Boolean(this.editingAllocationId);
      const targetId =
        this.editingAllocationId ||
        `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      let nextPosts;
      if (isEditing) {
        nextPosts = this.allocationPosts.map((p) =>
          p.id === targetId
            ? {
                ...p,
                name: cleanName,
                type: f.type,
                amount: cleanAmount,
                dueDate: String(f.dueDate || "").trim(),
                note: String(f.note || "").trim(),
                active: Boolean(f.active)
              }
            : p
        );
      } else {
        const maxOrder = this.allocationPosts.reduce(
          (m, p) => Math.max(m, Number(p.order) || 0),
          0
        );
        nextPosts = [
          ...this.allocationPosts,
          {
            id: targetId,
            name: cleanName,
            type: f.type,
            amount: cleanAmount,
            dueDate: String(f.dueDate || "").trim(),
            note: String(f.note || "").trim(),
            active: Boolean(f.active),
            order: maxOrder + 1
          }
        ];
      }

      const pctCheck = validateAllocationPercentTotal(nextPosts);
      if (!pctCheck.valid) {
        this.showToast(
          `Total pos 'Persentase Sisa' aktif saat ini ${pctCheck.totalPercent}% (harus 100%). Sesuaikan persentase pos lain agar pas 100%.`,
          "warning"
        );
        return;
      }

      const extraSnapshot =
        f.type === "daily_target"
          ? {
              totalTarget: Math.max(0, Math.round(Number(f.totalTarget) || 0)),
              startDate: String(f.startDate || "").trim(),
              rawDaily: Math.max(0, Math.round(Number(f.rawDaily) || 0)),
              calcDays: Math.max(0, Math.round(Number(f.calcDays) || 0))
            }
          : {};

      const descTarget =
        f.type === "daily_target"
          ? `${formatRupiah(cleanAmount)}/hari` +
            (extraSnapshot.totalTarget > 0
              ? ` (Target Total: ${formatRupiah(extraSnapshot.totalTarget)})`
              : "")
          : `${cleanAmount}% dari sisa laba`;

      this.openConfirmDialog({
        title: isEditing ? "Simpan Perubahan Pos?" : "Simpan Pos Pembagian Baru?",
        message:
          `Nama Pos: ${cleanName}\n` +
          `Nilai: ${descTarget}` +
          (f.startDate || f.dueDate
            ? `\nPeriode: ${f.startDate || "-"} s/d ${f.dueDate || "-"}`
            : "") +
          (f.note ? `\nCatatan: ${f.note}` : ""),
        confirmLabel: "💾 Ya, Simpan",
        danger: false,
        onConfirm: async () => {
          const nextExtras = {
            ...(this.allocationExtras || {}),
            [targetId]: extraSnapshot
          };
          this.allocationPosts = nextPosts;
          this.allocationExtras = nextExtras;
          this.showAllocationModal = false;
          this.showToast("Pos pembagian keuangan disimpan.", "success");
          await saveSettings({
            allocationPosts: nextPosts,
            allocationExtras: nextExtras
          });
          for (const p of nextPosts) {
            await enqueueOutboxOp("allocation_posts", p.id, "upsert", p);
          }
          this.scheduleAutoSync();
        }
      });
    },

    async toggleAllocationPostActive(post) {
      if (!post) return;
      const nextPosts = this.allocationPosts.map((p) =>
        p.id === post.id ? { ...p, active: p.active === false } : p
      );
      this.allocationPosts = nextPosts;
      await saveSettings({ allocationPosts: nextPosts });
      const changed = nextPosts.find((p) => p.id === post.id);
      if (changed) {
        await enqueueOutboxOp("allocation_posts", changed.id, "upsert", changed);
      }
      this.scheduleAutoSync();
    },

    async moveAllocationPost(post, delta) {
      if (!post) return;
      const sorted = [...this.allocationPosts].sort(
        (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999)
      );
      const idx = sorted.findIndex((p) => p.id === post.id);
      const targetIdx = idx + delta;
      if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return;
      const temp = sorted[idx];
      sorted[idx] = sorted[targetIdx];
      sorted[targetIdx] = temp;
      const reindexed = sorted.map((p, i) => ({ ...p, order: i + 1 }));
      this.allocationPosts = reindexed;
      await saveSettings({ allocationPosts: reindexed });
      for (const p of reindexed) {
        await enqueueOutboxOp("allocation_posts", p.id, "upsert", p);
      }
      this.scheduleAutoSync();
    },

    removeAllocationPost(post) {
      if (!post) return;
      this.openConfirmDialog({
        title: "Hapus Pos Pembagian?",
        message: `Hapus "${post.name}" dari daftar pembagian laba otomatis?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: async () => {
          const nextPosts = this.allocationPosts
            .filter((p) => p.id !== post.id)
            .map((p, i) => ({ ...p, order: i + 1 }));
          this.allocationPosts = nextPosts;
          await saveSettings({ allocationPosts: nextPosts });
          await enqueueOutboxOp("allocation_posts", post.id, "delete");
          for (const p of nextPosts) {
            await enqueueOutboxOp("allocation_posts", p.id, "upsert", p);
          }
          this.scheduleAutoSync();
          this.showToast("Pos pembagian dihapus.", "info");
        }
      });
    },

    resetAllocationPostsToDefault() {
      this.openConfirmDialog({
        title: "Reset Pos ke Default?",
        message:
          "Kembalikan daftar pembagian ke 5 pos awal (Tagihan Rutin Bulanan, Pegadaian Cincin 1 & 2, Gaji Hilmy 60%, Cadangan Toko 40%)?",
        confirmLabel: "🔄 Ya, Reset Default",
        danger: false,
        onConfirm: async () => {
          const existingIds = this.allocationPosts.map((p) => p.id);
          const fresh = cloneDefaultAllocationPosts();
          const freshIds = new Set(fresh.map((p) => p.id));
          this.allocationPosts = fresh;
          await saveSettings({ allocationPosts: fresh });
          for (const oldId of existingIds) {
            if (!freshIds.has(oldId)) {
              await enqueueOutboxOp("allocation_posts", oldId, "delete");
            }
          }
          for (const p of fresh) {
            await enqueueOutboxOp("allocation_posts", p.id, "upsert", p);
          }
          this.scheduleAutoSync();
          this.showToast("Daftar pos pembagian dikembalikan ke default.", "success");
        }
      });
    },

    get openCustomerOrders() {
      return (this.customerOrders || []).filter((o) => o && o.status !== "done");
    },

    get dueCustomerOrders() {
      const refDate = this.stickyDate || getTodayDateString();
      return this.openCustomerOrders.filter(
        (o) => !o.pickup_date || o.pickup_date <= refDate
      );
    },

    get upcomingCustomerOrders() {
      const refDate = this.stickyDate || getTodayDateString();
      return this.openCustomerOrders.filter(
        (o) => o.pickup_date && o.pickup_date > refDate
      );
    },

    get doneCustomerOrders() {
      return (this.customerOrders || [])
        .filter((o) => o && o.status === "done")
        .slice(0, 20);
    },

    get orderCustomerSuggestions() {
      return searchCustomerSuggestions(
        this.orderForm.customerName,
        this.customers,
        this.aliases,
        8,
        this.localCustomers
      );
    },

    get orderFormIsTelur() {
      return isEggItemName(this.orderForm.itemName);
    },

    get orderFormComputedQty() {
      if (this.orderFormIsTelur) {
        return combineRakAndButir(this.orderForm.qtyRak, this.orderForm.qtyButir);
      }
      return Math.max(0, Math.round(Number(this.orderForm.qtyBungkus) || 0));
    },

    get orderFormEggLabel() {
      return formatTelurPhysicalStock(this.orderFormComputedQty);
    },

    openOrdersModal() {
      this.ordersViewTab = "open";
      this.showOrderCustomerSuggestions = false;
      this.orderForm = {
        pickupDate: shiftDateString(this.stickyDate || getTodayDateString(), 1),
        customerName: "",
        itemName: "Telur (S)",
        qtyRak: 0,
        qtyButir: 0,
        qtyBungkus: 0,
        note: ""
      };
      this.showOrdersModal = true;
    },

    shiftOrderDate(delta) {
      this.orderForm.pickupDate = shiftDateString(
        this.orderForm.pickupDate || this.stickyDate,
        delta
      );
    },

    setOrderDateOffset(daysOffset) {
      this.orderForm.pickupDate = shiftDateString(
        getTodayDateString(),
        daysOffset
      );
    },

    async saveCustomerOrder() {
      const cust = String(this.orderForm.customerName || "").trim();
      if (!cust || cust === "-") {
        this.showToast("Nama pelanggan wajib diisi untuk pesanan.", "warning");
        return;
      }
      const itemName = String(this.orderForm.itemName || "").trim();
      const qty = this.orderFormComputedQty;
      if (!itemName || qty <= 0) {
        this.showToast("Pilih item dan masukkan jumlah pesanan lebih dari 0.", "warning");
        return;
      }
      const nowIso = new Date().toISOString();
      const order = {
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        pickup_date: this.orderForm.pickupDate || getTodayDateString(),
        customer_name: cust,
        item_name: itemName,
        qty,
        unit: isEggItemName(itemName) ? "Butir" : "Bungkus",
        note: String(this.orderForm.note || "").trim(),
        status: "open",
        ...this.currentActorStamp,
        created_at: nowIso,
        updated_at: nowIso
      };
      await addCustomerOrder(order);
      await enqueueOutboxOp("customer_orders", order.id, "upsert", order);
      await this.loadAllFromDb();
      this.scheduleAutoSync();
      this.orderForm = {
        ...this.orderForm,
        customerName: "",
        qtyRak: 0,
        qtyButir: 0,
        qtyBungkus: 0,
        note: ""
      };
      this.showToast(
        `Pesanan ${cust} (${itemName} ${qty} ${order.unit}) disimpan untuk ${formatIndonesianFullDate(order.pickup_date)}.`,
        "success"
      );
    },

    async fulfillOrderToKasir(order) {
      if (!order) return;
      const updated = await updateCustomerOrder(order.id, { status: "done" });
      if (updated) {
        await enqueueOutboxOp("customer_orders", order.id, "upsert", updated);
      }
      await this.loadAllFromDb();
      this.scheduleAutoSync();
      this.showOrdersModal = false;
      this.activeScreen = "kasir";
      this.customerName = order.customer_name;
      this.customerLocked = true;
      this.selectedProductName = order.item_name;
      if (DUAL_SKU_CODES.includes(order.item_name)) {
        this.lastDualProductName = order.item_name;
      }
      this.qty = Math.max(0, Math.round(Number(order.qty) || 0));
      this.isPriceOverridden = false;
      this.finalTotalOverride = 0;
      this.activeInput = "qty";
      this.syncConfirmCustomerDom();
      this.showToast(
        `Pesanan ${order.customer_name} (${order.item_name} ${order.qty} ${order.unit}) masuk ke Kasir.`,
        "success"
      );
    },

    async markOrderDone(order) {
      if (!order) return;
      const updated = await updateCustomerOrder(order.id, { status: "done" });
      if (updated) {
        await enqueueOutboxOp("customer_orders", order.id, "upsert", updated);
      }
      await this.loadAllFromDb();
      this.scheduleAutoSync();
      this.showToast(`Pesanan ${order.customer_name} ditandai selesai.`, "info");
    },

    async reopenOrder(order) {
      if (!order) return;
      const updated = await updateCustomerOrder(order.id, { status: "open" });
      if (updated) {
        await enqueueOutboxOp("customer_orders", order.id, "upsert", updated);
      }
      await this.loadAllFromDb();
      this.scheduleAutoSync();
      this.showToast(`Pesanan ${order.customer_name} dibuka kembali.`, "info");
    },

    removeCustomerOrder(order) {
      if (!order) return;
      this.openConfirmDialog({
        title: "Hapus Pesanan Pelanggan?",
        message: `Hapus pesanan ${order.customer_name} (${order.item_name} ${order.qty} ${order.unit})?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: async () => {
          await deleteCustomerOrder(order.id);
          await enqueueOutboxOp("customer_orders", order.id, "delete");
          await this.loadAllFromDb();
          this.scheduleAutoSync();
          this.showToast("Pesanan dihapus.", "info");
        }
      });
    },

    openManualDebtModal() {
      this.manualDebtActiveInput = "amount";
      this.manualDebtForm = {
        debtDate: this.stickyDate || getTodayDateString(),
        customerName: "",
        itemName: "",
        qty: 0,
        detail: "",
        amount: 0,
        amountTouched: false
      };
      this.showManualDebtCustomerSuggestions = false;
      this.showManualDebtModal = true;
    },

    onManualDebtItemChange() {
      if (this.manualDebtForm.itemName) {
        this.manualDebtActiveInput = "qty";
        this.manualDebtForm.amountTouched = false;
        this.syncManualDebtSuggestedAmount();
      } else {
        this.manualDebtForm.qty = 0;
        this.manualDebtActiveInput = "amount";
      }
    },

    syncManualDebtSuggestedAmount() {
      if (!this.manualDebtForm.amountTouched && this.manualDebtSelectedProduct) {
        this.manualDebtForm.amount = this.manualDebtSuggestedAmount;
      }
    },

    recalcManualDebtAmount() {
      this.manualDebtForm.amountTouched = false;
      this.manualDebtForm.amount = this.manualDebtSuggestedAmount;
    },

    manualDebtPressDigit(digitStr) {
      if (this.manualDebtActiveInput === "qty") {
        if (!this.manualDebtForm.itemName) {
          this.showToast("Pilih item dulu untuk input jumlah, atau pindah ke Nominal (Rp).", "warning");
          return;
        }
        const cur = Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0));
        const nextStr = (cur === 0 ? "" : String(cur)) + String(digitStr);
        this.manualDebtForm.qty = Math.min(99999, Number(nextStr) || 0);
        this.syncManualDebtSuggestedAmount();
      } else {
        this.manualDebtForm.amountTouched = true;
        const cur = Math.max(0, Math.round(Number(this.manualDebtForm.amount) || 0));
        const nextStr = (cur === 0 ? "" : String(cur)) + String(digitStr);
        this.manualDebtForm.amount = Math.min(99999999, Number(nextStr) || 0);
      }
    },

    manualDebtPressBackspace() {
      if (this.manualDebtActiveInput === "qty") {
        const s = String(Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0)));
        this.manualDebtForm.qty = s.length <= 1 ? 0 : Number(s.slice(0, -1)) || 0;
        this.syncManualDebtSuggestedAmount();
      } else {
        this.manualDebtForm.amountTouched = true;
        const s = String(Math.max(0, Math.round(Number(this.manualDebtForm.amount) || 0)));
        this.manualDebtForm.amount = s.length <= 1 ? 0 : Number(s.slice(0, -1)) || 0;
      }
    },

    manualDebtPressCE() {
      if (this.manualDebtActiveInput === "qty") {
        this.manualDebtForm.qty = 0;
        this.syncManualDebtSuggestedAmount();
      } else {
        this.manualDebtForm.amountTouched = true;
        this.manualDebtForm.amount = 0;
      }
    },

    manualDebtPressSideTop() {
      if (this.manualDebtActiveInput === "amount") {
        this.manualDebtForm.amountTouched = true;
        this.manualDebtForm.amount =
          Math.max(0, Math.round(Number(this.manualDebtForm.amount) || 0)) + 5000;
        return;
      }
      if (!this.manualDebtForm.itemName) return;
      const cur = Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0));
      this.manualDebtForm.qty = cur + (this.manualDebtSelectedIsTelur ? 15 : 1);
      this.syncManualDebtSuggestedAmount();
    },

    manualDebtPressSideBottom() {
      if (this.manualDebtActiveInput === "amount") {
        this.manualDebtForm.amountTouched = true;
        this.manualDebtForm.amount =
          Math.max(0, Math.round(Number(this.manualDebtForm.amount) || 0)) + 10000;
        return;
      }
      if (!this.manualDebtForm.itemName) return;
      const cur = Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0));
      this.manualDebtForm.qty = cur + (this.manualDebtSelectedIsTelur ? 30 : 5);
      this.syncManualDebtSuggestedAmount();
    },

    shiftManualDebtDate(delta) {
      this.manualDebtForm.debtDate = shiftDateString(
        this.manualDebtForm.debtDate || this.stickyDate,
        delta
      );
      this.syncManualDebtSuggestedAmount();
    },

    setManualDebtDateToday() {
      this.manualDebtForm.debtDate = getTodayDateString();
      this.syncManualDebtSuggestedAmount();
    },

    pickManualDebtCustomer(sug) {
      this.manualDebtForm.customerName = sug.name;
      this.showManualDebtCustomerSuggestions = false;
    },

    async saveManualDebt() {
      try {
        const sku = String(this.manualDebtForm.itemName || "").trim();
        const qtyVal = Math.max(0, Math.round(Number(this.manualDebtForm.qty) || 0));
        const userNote = String(this.manualDebtForm.detail || "").trim();
        let combinedDetail = userNote;
        if (sku && qtyVal > 0) {
          const unitLabel = isEggItemName(sku) ? "Butir" : "Bungkus";
          const itemLabel = `${sku} (${qtyVal} ${unitLabel})`;
          combinedDetail = userNote ? `${itemLabel} - ${userNote}` : itemLabel;
        } else if (sku && !userNote) {
          combinedDetail = sku;
        }

        const entry = buildManualDebtEntry({
          debtDate: this.manualDebtForm.debtDate || this.stickyDate,
          customerName: this.manualDebtForm.customerName,
          detail: combinedDetail,
          amount: this.manualDebtForm.amount
        });
        await addManualDebt({ ...entry, ...this.currentActorStamp });
        await this.loadAllFromDb();
        this.scheduleAutoSync();
        this.showManualDebtModal = false;
        this.selectedDebtCustomer = entry.customer_name;
        this.debtPanelMode = "detail";
        this.showToast(
          `Utang manual ${entry.customer_name} (${formatRupiah(entry.amount)}) dicatat.`,
          "success"
        );
      } catch (err) {
        this.showToast(err.message || "Gagal mencatat utang manual.", "error");
      }
    },

    removePendingManualDebt(clientDebtId) {
      if (!clientDebtId) return;
      this.openConfirmDialog({
        title: "Hapus Catatan Utang Manual?",
        message: "Hapus catatan utang manual lokal ini dari daftar utang?",
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: async () => {
          await deleteManualDebt(clientDebtId);
          await enqueueOutboxOp("manual_debts", clientDebtId, "delete");
          await this.loadAllFromDb();
          this.scheduleAutoSync();
          if (!this.selectedDebtEntry) {
            this.selectedDebtCustomer = "";
          }
          this.showToast("Catatan utang manual dihapus.", "info");
        }
      });
    },

    async saveDebtPayment() {
      try {
        const isEditingDebt =
          this.editingTxId !== null && this.editingTxCategory === "Pelunasan Utang";
        const effectiveDate = isEditingDebt
          ? this.editTxDate || this.stickyDate
          : this.stickyDate;
        const tx = {
          ...buildDebtPaymentTransaction({
            clientTxId: isEditingDebt ? this.editingTxId : undefined,
            txDate: effectiveDate,
            customerName: this.selectedDebtCustomer,
            paidAmount: this.debtPayAmount,
            paymentMethod: this.debtPaymentMethod
          }),
          ...this.currentActorStamp,
          updated_at: new Date().toISOString()
        };

        this.editingTxId = null;
        this.selectedDebtCustomer = "";
        this.debtPayAmount = 0;
        this.debtPaymentMethod = "Tunai";
        this.upsertLocalTxInState(tx);
        this.showToast(
          isEditingDebt
            ? "Pelunasan utang diperbarui."
            : `Pelunasan ${tx.customer_name} (${formatRupiah(tx.paid_amount)}) disimpan.`,
          "success"
        );

        setTimeout(async () => {
          try {
            if (isEditingDebt) {
              await updateTransaction(tx.client_tx_id, tx);
            } else {
              await addTransaction(tx);
            }
            if (!this.stickyDateLocked) {
              await this.setStickyToday();
            }
          } catch (persistErr) {
            this.showToast(
              persistErr.message || "Gagal menyimpan pelunasan ke lokal.",
              "error"
            );
          }
        }, 0);
      } catch (err) {
        this.showToast(err.message || "Gagal menyimpan pelunasan.", "error");
      }
    },

    // --- Queue Actions (Edit / Delete / Clear dengan In-App Dialog agar Fullscreen tidak keluar) ---
    openConfirmDialog({
      title,
      message,
      confirmLabel = "Hapus",
      danger = true,
      onConfirm
    }) {
      this.confirmDialog = {
        open: true,
        title,
        message,
        confirmLabel,
        danger,
        onConfirm
      };
    },

    async confirmDialogAccept() {
      const fn = this.confirmDialog?.onConfirm;
      this.confirmDialog.open = false;
      this.confirmDialog.onConfirm = null;
      if (typeof fn === "function") {
        await fn();
      }
    },

    confirmDialogCancel() {
      this.confirmDialog.open = false;
      this.confirmDialog.onConfirm = null;
    },

    get editTxItemOptions() {
      const targetDate = this.editTxForm.txDate || this.stickyDate;
      return resolveProductsForDate(
        targetDate,
        this.priceHistory,
        this.products
      );
    },

    get editTxSelectedProduct() {
      const sku = String(this.editTxForm.itemName || "").trim();
      return (
        this.editTxItemOptions.find((p) => p.name === sku) ||
        DEFAULT_PRODUCTS.find((p) => p.name === sku) ||
        this.editTxItemOptions[0]
      );
    },

    get editTxSelectedIsTelur() {
      return isEggItemName(this.editTxForm.itemName);
    },

    get editTxEggConversion() {
      if (!this.editTxSelectedIsTelur) return "";
      const q = Math.max(0, Math.round(Number(this.editTxForm.qty) || 0));
      return q > 0 ? formatTelurPhysicalStock(q) : "";
    },

    get editTxSuggestedTotal() {
      const prod = this.editTxSelectedProduct;
      const q = Math.max(0, Math.round(Number(this.editTxForm.qty) || 0));
      if (!prod || q <= 0) return 0;
      return Math.round(Number(calculatePricing(prod, q).suggestedTotal) || 0);
    },

    get editTxEffectiveFinalTotal() {
      return this.editTxForm.priceTouched
        ? Math.max(0, Math.round(Number(this.editTxForm.finalTotal) || 0))
        : this.editTxSuggestedTotal;
    },

    get editTxEffectivePaidAmount() {
      if (this.editTxForm.isPendingPayment) return 0;
      if (!this.editTxForm.cashTouched) return this.editTxEffectiveFinalTotal;
      return Math.max(0, Math.round(Number(this.editTxForm.paidAmount) || 0));
    },

    get editTxRemainingDebt() {
      if (this.editTxForm.isPendingPayment) return 0;
      return Math.max(0, this.editTxEffectiveFinalTotal - this.editTxEffectivePaidAmount);
    },

    get editTxChangeAmount() {
      if (this.editTxForm.isPendingPayment) return 0;
      return Math.max(0, this.editTxEffectivePaidAmount - this.editTxEffectiveFinalTotal);
    },

    get editTxCustomerSuggestions() {
      return searchCustomerSuggestions(
        this.editTxForm.customerName,
        this.customers,
        this.aliases,
        8,
        this.localCustomers
      );
    },

    get editTxSideTopLabel() {
      if (this.editTxActiveInput === "qty") {
        return this.editTxSelectedIsTelur ? "½ RAK" : "+5";
      }
      if (this.editTxActiveInput === "total") return "-500";
      return "UTANG 0";
    },

    get editTxSideBottomLabel() {
      if (this.editTxActiveInput === "qty") {
        return this.editTxSelectedIsTelur ? "RAK" : "+10";
      }
      if (this.editTxActiveInput === "total") return "+500";
      return "PAS";
    },

    editPendingTransaction(tx) {
      if (!tx) return;
      if (!this.canModifyTx(tx)) {
        this.showToast(
          "Karyawan hanya dapat mengedit transaksi hari ini dan kemarin (H-1).",
          "warning"
        );
        return;
      }
      if (tx.category === "Bonus") {
        this.showToast("Transaksi Bonus tidak dapat diedit; hapus lalu catat ulang bila keliru.", "warning");
        return;
      }
      this.editingTxId = tx.client_tx_id;
      this.editingTxCategory = tx.category || "Penjualan";
      this.editTxDate = tx.tx_date || this.stickyDate;

      if (tx.category === "Pelunasan Utang") {
        this.activeScreen = "hutang";
        this.selectedDebtCustomer = tx.customer_name;
        this.debtPayAmount = tx.paid_amount;
        this.debtPaymentMethod = tx.payment_method || "Tunai";
        this.debtPanelMode = "pay";
        return;
      }

      const isOverridden =
        Number(tx.final_total) !== Number(tx.suggested_total);
      const isPendingPay = tx.payment_status === "pending_payment";
      this.editTxActiveInput = "qty";
      this.showEditTxCustomerSuggestions = false;
      this.editTxForm = {
        clientTxId: tx.client_tx_id,
        txDate: tx.tx_date || this.stickyDate,
        customerName:
          !tx.customer_name || tx.customer_name === "-"
            ? ""
            : String(tx.customer_name).trim(),
        itemName: tx.item_name || "Telur (K)",
        qty: Math.max(0, Math.round(Number(tx.qty) || 0)),
        finalTotal: Number(tx.final_total) || 0,
        priceTouched: isOverridden,
        paidAmount: isPendingPay ? 0 : Number(tx.paid_amount) || 0,
        cashTouched:
          !isPendingPay &&
          (tx.payment_method === "Campur" ||
            Number(tx.paid_amount) !== Number(tx.final_total)),
        paymentMethod: isPendingPay ? "Tunai" : tx.payment_method || "Tunai",
        notes: isPendingPay ? "" : String(tx.notes || "").trim(),
        isPendingPayment: isPendingPay
      };
      this.showEditTxModal = true;
    },

    closeEditTxModal() {
      this.showEditTxModal = false;
      this.editingTxId = null;
      this.editingTxCategory = null;
      this.showEditTxCustomerSuggestions = false;
    },

    shiftEditTxDate(delta) {
      this.editTxForm.txDate = shiftDateString(
        this.editTxForm.txDate || this.stickyDate,
        delta
      );
    },

    setEditTxDateToday() {
      this.editTxForm.txDate = getTodayDateString();
    },

    onEditTxItemChange() {
      this.editTxForm.priceTouched = false;
      this.editTxActiveInput = "qty";
    },

    editTxPressDigit(d) {
      if (this.editTxActiveInput === "qty") {
        const cur = Math.max(0, Math.round(Number(this.editTxForm.qty) || 0));
        const nextStr = (cur === 0 ? "" : String(cur)) + String(d);
        this.editTxForm.qty = Math.min(99999, Number(nextStr) || 0);
        this.editTxForm.priceTouched = false;
      } else if (this.editTxActiveInput === "total") {
        const cur = this.editTxForm.priceTouched
          ? Math.max(0, Math.round(Number(this.editTxForm.finalTotal) || 0))
          : 0;
        const nextStr = (cur === 0 ? "" : String(cur)) + String(d);
        this.editTxForm.priceTouched = true;
        this.editTxForm.finalTotal = Math.min(99999999, Number(nextStr) || 0);
      } else {
        const cur = this.editTxForm.cashTouched
          ? Math.max(0, Math.round(Number(this.editTxForm.paidAmount) || 0))
          : 0;
        const nextStr = (cur === 0 ? "" : String(cur)) + String(d);
        this.editTxForm.cashTouched = true;
        this.editTxForm.isPendingPayment = false;
        this.editTxForm.paidAmount = Math.min(99999999, Number(nextStr) || 0);
      }
    },

    editTxPressBackspace() {
      if (this.editTxActiveInput === "qty") {
        const s = String(Math.max(0, Math.round(Number(this.editTxForm.qty) || 0)));
        this.editTxForm.qty = s.length <= 1 ? 0 : Number(s.slice(0, -1)) || 0;
        this.editTxForm.priceTouched = false;
      } else if (this.editTxActiveInput === "total") {
        const s = String(this.editTxEffectiveFinalTotal);
        this.editTxForm.priceTouched = true;
        this.editTxForm.finalTotal = s.length <= 1 ? 0 : Number(s.slice(0, -1)) || 0;
      } else {
        const s = String(this.editTxEffectivePaidAmount);
        this.editTxForm.cashTouched = true;
        this.editTxForm.paidAmount = s.length <= 1 ? 0 : Number(s.slice(0, -1)) || 0;
      }
    },

    editTxPressCE() {
      if (this.editTxActiveInput === "qty") {
        this.editTxForm.qty = 0;
        this.editTxForm.priceTouched = false;
      } else if (this.editTxActiveInput === "total") {
        this.editTxForm.priceTouched = false;
        this.editTxForm.finalTotal = this.editTxSuggestedTotal;
      } else {
        this.editTxForm.cashTouched = true;
        this.editTxForm.paidAmount = 0;
      }
    },

    editTxPressSideTop() {
      if (this.editTxActiveInput === "qty") {
        this.editTxForm.qty =
          (Math.max(0, Math.round(Number(this.editTxForm.qty) || 0))) +
          (this.editTxSelectedIsTelur ? 15 : 5);
        this.editTxForm.priceTouched = false;
      } else if (this.editTxActiveInput === "total") {
        this.editTxForm.priceTouched = true;
        this.editTxForm.finalTotal = Math.max(0, this.editTxEffectiveFinalTotal - 500);
      } else {
        this.editTxForm.cashTouched = true;
        this.editTxForm.isPendingPayment = false;
        this.editTxForm.paidAmount = 0;
      }
    },

    editTxPressSideBottom() {
      if (this.editTxActiveInput === "qty") {
        this.editTxForm.qty =
          (Math.max(0, Math.round(Number(this.editTxForm.qty) || 0))) +
          (this.editTxSelectedIsTelur ? 30 : 10);
        this.editTxForm.priceTouched = false;
      } else if (this.editTxActiveInput === "total") {
        this.editTxForm.priceTouched = true;
        this.editTxForm.finalTotal = this.editTxEffectiveFinalTotal + 500;
      } else {
        this.editTxForm.cashTouched = false;
        this.editTxForm.isPendingPayment = false;
        this.editTxForm.paidAmount = this.editTxEffectiveFinalTotal;
      }
    },

    async saveEditTxModal() {
      try {
        const f = this.editTxForm;
        const prod = this.editTxSelectedProduct;
        const qty = Math.max(0, Math.round(Number(f.qty) || 0));
        if (!prod || qty <= 0) {
          this.showToast("Jumlah barang harus lebih dari 0.", "warning");
          return;
        }
        const finalTotal = this.editTxEffectiveFinalTotal;
        const paidAmount = this.editTxEffectivePaidAmount;
        const isPendingFlag = Boolean(f.isPendingPayment);
        const effectiveMethod = isPendingFlag
          ? "Tunai"
          : f.paymentMethod || "Tunai";
        const effectiveNotes =
          !isPendingFlag && effectiveMethod === "Campur"
            ? String(f.notes || "").trim()
            : "";
        const updatedTx = buildSaleTransaction({
          clientTxId: f.clientTxId,
          txDate: f.txDate || this.stickyDate,
          customerName: f.customerName || "-",
          product: prod,
          qty,
          finalTotalOverride: f.priceTouched ? finalTotal : null,
          paidAmount,
          paymentMethod: effectiveMethod,
          paymentStatus: isPendingFlag ? "pending_payment" : "settled"
        });
        const savedTx = {
          ...updatedTx,
          notes: effectiveNotes,
          ...this.currentActorStamp,
          updated_at: new Date().toISOString()
        };
        // Tutup modal Edit INSTAN dulu baru tulis ke IndexedDB di frame berikutnya
        this.closeEditTxModal();
        this.showToast(
          isPendingFlag
            ? "⏳ Transaksi diperbarui sebagai Pending Pembayaran."
            : "Transaksi berhasil diperbarui.",
          isPendingFlag ? "warning" : "success"
        );
        setTimeout(async () => {
          try {
            await updateTransaction(savedTx.client_tx_id, savedTx);
            this.upsertLocalTxInState(savedTx);
          } catch (persistErr) {
            this.showToast(
              persistErr.message || "Gagal memperbarui transaksi di lokal.",
              "error"
            );
          }
        }, 0);
      } catch (err) {
        this.showToast(err.message || "Gagal memperbarui transaksi.", "error");
      }
    },

    cancelEdit() {
      this.editingTxId = null;
      this.editTxDate = this.stickyDate;
      if (this.activeScreen === "kasir") {
        this.resetSaleState({ keepCustomer: false });
      } else {
        this.selectedDebtCustomer = "";
        this.debtPayAmount = 0;
      }
    },

    removePendingTransaction(tx) {
      if (!this.canModifyTx(tx)) {
        this.showToast(
          "Karyawan hanya dapat menghapus transaksi hari ini dan kemarin (H-1).",
          "warning"
        );
        return;
      }
      this.openConfirmDialog({
        title: "Hapus Transaksi Pending?",
        message: `Hapus transaksi ${tx.item_name} (${tx.customer_name || "-"}) senilai ${formatRupiah(tx.category === "Penjualan" ? tx.final_total : tx.paid_amount)} dari antrean lokal?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: () => {
          if (this.editingTxId === tx.client_tx_id) {
            this.cancelEdit();
          }
          const txId = tx.client_tx_id;
          this.removeLocalTxInState(txId);
          this.pendingOutboxCount += 1;
          this.showToast("Transaksi dihapus.", "info");
          setTimeout(async () => {
            try {
              await deleteTransaction(txId);
              await enqueueOutboxOp("transactions", txId, "delete");
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menghapus transaksi dari lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    togglePendingPaymentFilter() {
      this.historyTab = "pending";
      if (this.historyStatusFilter === "pending_payment") {
        this.historyStatusFilter = "all";
      } else {
        this.historyStatusFilter = "pending_payment";
        // Otomatis tampilkan semua tanggal agar Pending Bayar dari hari lain tidak tersembunyi oleh Sticky Date
        this.historyFilter = "all";
      }
    },

    recalculatePendingProfits() {
      if (!this.isOwner) {
        this.showToast("Hanya Owner yang dapat menghitung ulang laba.", "warning");
        return;
      }
      const preview = recalculatePendingProfitFromMaster(
        this.pendingTransactions,
        this.products,
        this.combinedPriceHistory
      );

      if (preview.updatedCount === 0) {
        this.showToast(
          "Semua laba transaksi pending sudah sesuai dengan riwayat harga sesuai tanggal masing-masing.",
          "info"
        );
        return;
      }

      const deltaLabel =
        (preview.profitDelta >= 0 ? "+" : "") +
        formatRupiah(preview.profitDelta);

      this.openConfirmDialog({
        title: "Hitung Ulang Laba Antrean Pending?",
        message:
          `Sebanyak ${preview.updatedCount} transaksi Penjualan pending memiliki selisih laba terhadap Master & Riwayat Harga sesuai tanggal masing-masing transaksi ` +
          `(total laba: ${formatRupiah(preview.totalOldProfit)} → ${formatRupiah(preview.totalNewProfit)}, selisih ${deltaLabel}). ` +
          `Nominal belanja, bayar, dan utang pelanggan TIDAK berubah. Lanjutkan?`,
        confirmLabel: `Ya, Perbarui (${preview.updatedCount})`,
        danger: false,
        onConfirm: async () => {
          await bulkUpdateTransactions(preview.updatedTransactions);
          await this.loadAllFromDb();
          this.scheduleAutoSync();
          this.showToast(
            `Laba ${preview.updatedCount} transaksi pending diperbarui sesuai Master Harga terbaru (${deltaLabel}).`,
            "success"
          );
        }
      });
    },

    async setPelangganViewMode(mode) {
      this.pelangganViewMode = mode === "card" ? "card" : "list";
      await saveSettings({ pelangganViewMode: this.pelangganViewMode });
    },

    isEggTx(tx) {
      return tx?.category === "Penjualan" && isEggItemName(tx.item_name);
    },

    isTahuTx(tx) {
      return tx?.category === "Penjualan" && isTahuItemName(tx.item_name);
    },

    isPendingPaymentTx(tx) {
      return tx?.payment_status === "pending_payment";
    },

    historyRowClass(tx) {
      if (this.isPendingPaymentTx(tx)) {
        return "border-2 border-amber-400 border-l-[6px] border-l-amber-500 bg-amber-50/90 hover:border-amber-500 dark:border-amber-500/80 dark:border-l-amber-400 dark:bg-amber-950/35 dark:hover:border-amber-400";
      }
      if (tx?.category === "Bonus") {
        return "border border-pink-300 border-l-[5px] border-l-pink-500 bg-pink-50/80 hover:border-pink-500 dark:border-pink-500/40 dark:border-l-pink-400 dark:bg-pink-950/30 dark:hover:border-pink-400";
      }
      if (tx?.category === "Pelunasan Utang") {
        return "border border-purple-300 border-l-[5px] border-l-purple-500 bg-purple-50/60 hover:border-purple-500 dark:border-purple-500/40 dark:border-l-purple-400 dark:bg-purple-950/20 dark:hover:border-purple-400";
      }
      if (this.isEggTx(tx)) {
        return "border border-blue-300 border-l-[5px] border-l-blue-600 bg-blue-50/70 hover:border-blue-500 dark:border-blue-500/40 dark:border-l-blue-400 dark:bg-blue-950/25 dark:hover:border-blue-400";
      }
      return "border border-emerald-300 border-l-[5px] border-l-emerald-600 bg-emerald-50/70 hover:border-emerald-500 dark:border-emerald-500/40 dark:border-l-emerald-400 dark:bg-emerald-950/25 dark:hover:border-emerald-400";
    },

    openTransactionDetail(tx) {
      if (!tx) return;
      this.selectedTxDetail = tx;
      this.showTxDetailModal = true;
    },

    syncSettleCustomerDom() {
      this.$nextTick(() => {
        if (this.$refs?.settleCustomerInput) {
          this.$refs.settleCustomerInput.value =
            !this.settlePayForm.customerName ||
            this.settlePayForm.customerName === "-"
              ? ""
              : this.settlePayForm.customerName;
        }
      });
    },

    openSettlePaymentModal(tx) {
      if (!tx) return;
      const cleanName =
        !tx.customer_name || tx.customer_name === "-"
          ? ""
          : String(tx.customer_name).trim();
      this.settlePayForm = {
        clientTxId: tx.client_tx_id,
        txDate: tx.tx_date,
        itemName: tx.item_name,
        qty: Number(tx.qty) || 0,
        unit: tx.unit || "",
        finalTotal: Number(tx.final_total) || 0,
        netProfit: Number(tx.net_profit) || 0,
        customerName: cleanName,
        paidAmount: Number(tx.final_total) || 0,
        paymentMethod: PAYMENT_METHODS.includes(tx.payment_method)
          ? tx.payment_method
          : "Tunai"
      };
      this.showSettleCustomerSuggestions = false;
      this.showSettlePaymentModal = true;
      this.syncSettleCustomerDom();
    },

    openSettleFromTxDetail() {
      const tx = this.selectedTxDetail;
      if (!tx || tx.payment_status !== "pending_payment") return;
      this.showTxDetailModal = false;
      this.openSettlePaymentModal(tx);
    },

    pickSettleCustomerSuggestion(item) {
      this.settlePayForm.customerName = item.name;
      this.showSettleCustomerSuggestions = false;
      this.syncSettleCustomerDom();
    },

    setSettleAnonymousCustomer() {
      this.settlePayForm.customerName = "-";
      this.showSettleCustomerSuggestions = false;
      this.syncSettleCustomerDom();
    },

    async confirmSettlePayment() {
      try {
        const existing = this.allTransactions.find(
          (t) => t.client_tx_id === this.settlePayForm.clientTxId
        );
        if (!existing) {
          throw new Error("Transaksi tidak ditemukan di database lokal.");
        }

        const { updatedTx, remainingDebt, changeAmount, recordedPaid } =
          settlePendingPaymentTransaction(existing, {
            paidAmount: this.settlePayForm.paidAmount,
            paymentMethod: this.settlePayForm.paymentMethod,
            customerName: this.settlePayForm.customerName
          });

        const savedTx = {
          ...updatedTx,
          ...this.currentActorStamp,
          updated_at: new Date().toISOString()
        };
        // Tutup modal Konfirmasi Bayar INSTAN dulu
        this.showSettlePaymentModal = false;

        if (remainingDebt > 0) {
          this.showToast(
            `Bayar masuk ${formatRupiah(recordedPaid)} · Sisa Utang ${formatRupiah(remainingDebt)} (${updatedTx.customer_name}).`,
            "warning"
          );
        } else if (changeAmount > 0) {
          this.showToast(
            `Lunas: ${updatedTx.item_name} — Kembalian ${formatRupiah(changeAmount)}.`,
            "success"
          );
        } else {
          this.showToast(
            `Pembayaran masuk (Lunas): ${updatedTx.item_name} — ${formatRupiah(updatedTx.final_total)}.`,
            "success"
          );
        }

        setTimeout(async () => {
          try {
            await updateTransaction(savedTx.client_tx_id, savedTx);
            this.upsertLocalTxInState(savedTx);
          } catch (persistErr) {
            this.showToast(
              persistErr.message || "Gagal menyimpan pembayaran ke lokal.",
              "error"
            );
          }
        }, 0);
      } catch (err) {
        this.showToast(
          err.message || "Gagal mengonfirmasi pembayaran.",
          "error"
        );
      }
    },

    editFromTxDetail() {
      const tx = this.selectedTxDetail;
      if (!tx) return;
      this.showTxDetailModal = false;
      this.editPendingTransaction(tx);
    },

    deleteFromTxDetail() {
      const tx = this.selectedTxDetail;
      if (!tx) return;
      this.showTxDetailModal = false;
      this.removePendingTransaction(tx);
    },

    clearAllPendingHistory() {
      if (!this.isOwner) {
        this.showToast("Hanya Owner yang boleh menghapus semua riwayat.", "warning");
        return;
      }
      const count = this.pendingTransactions.length;
      if (count === 0) return;
      this.openConfirmDialog({
        title: "Hapus Semua Transaksi Pending?",
        message: `Hapus seluruh ${count} transaksi antrean lokal yang belum di-upload? Tindakan ini tidak bisa dibatalkan.`,
        confirmLabel: `Ya, Hapus Semua (${count})`,
        danger: true,
        onConfirm: async () => {
          if (this.editingTxId !== null) {
            this.cancelEdit();
          }
          await clearPendingTransactions();
          await this.loadAllFromDb();
          this.showToast(`Seluruh ${count} transaksi pending dihapus.`, "info");
        }
      });
    },

    // --- Edit Harga Telur Langsung dari Tab Harga -> price_history ---
    openEditPriceModal(item) {
      if (!this.isOwner) {
        this.showToast("Hanya Owner yang dapat mengubah harga.", "warning");
        return;
      }
      if (!item || isTahuItemName(item.name || item.sku)) return;
      const sku = item.sku || item.name;
      const modalRak = Math.round(Number(item.modalRakBks) || 0);
      const jualRak = Math.round(Number(item.jualRakBks) || 0);
      const jualButir =
        Math.round(Number(item.jualButir) || 0) ||
        Math.ceil(jualRak / 30 / 100) * 100;
      const dateStr =
        item.tanggalBerlaku && /^\d{4}-\d{2}-\d{2}$/.test(item.tanggalBerlaku)
          ? item.tanggalBerlaku
          : this.stickyDate;

      this.editPriceForm = {
        client_price_id: String(item.client_price_id || "").trim(),
        rowNumber: Number(item.rowNumber) || 0,
        sku,
        tanggalBerlaku: dateStr,
        nota: String(item.nota || "").trim(),
        qtyRak: Number(item.qtyRak ?? item.totalQtyRak) || 0,
        modalRakBks: modalRak,
        jualRakBks: jualRak,
        jualButir,
        keterangan: String(item.keterangan || "").trim()
      };
      this.showEditPriceModal = true;
    },

    onEditPriceJualRakChanged() {
      const jualRak = Math.max(0, Math.round(Number(this.editPriceForm.jualRakBks) || 0));
      this.editPriceForm.jualButir =
        jualRak > 0 ? Math.ceil(jualRak / 30 / 100) * 100 : 0;
    },

    applyAutoPriceToEditForm() {
      const auto = computeAutoTelurPrices(
        this.editPriceForm.sku,
        this.editPriceForm.modalRakBks,
        null,
        this.products
      );
      this.editPriceForm.jualRakBks = auto.jualRakBks;
      this.editPriceForm.jualButir = auto.jualButir;
    },

    async saveEditedPriceEntry() {
      const f = this.editPriceForm;
      const modalRak = Math.round(Number(f.modalRakBks) || 0);
      const jualRak = Math.round(Number(f.jualRakBks) || 0);
      const jualButir =
        Math.round(Number(f.jualButir) || 0) ||
        Math.ceil(jualRak / 30 / 100) * 100;

      if (jualRak <= 0 || modalRak < 0) {
        this.showToast("Harga jual wajib > Rp0 dan modal tidak boleh negatif.", "warning");
        return;
      }

      const canPushDirect = this.isOnline && Boolean(this.authSession);

      if (canPushDirect) {
        this.isSavingPriceEdit = true;
        try {
          const client = getSupabaseClient();
          const priceId =
            f.client_price_id ||
            `price-${f.tanggalBerlaku || this.stickyDate}-${String(f.sku || "").toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
          const rowPayload = priceToRow({
            client_price_id: priceId,
            tanggalBerlaku: f.tanggalBerlaku || this.stickyDate,
            sku: f.sku,
            qtyRak: Number(f.qtyRak) || 0,
            modalRakBks: modalRak,
            jualRakBks: jualRak,
            jualButir,
            nota: f.nota || "Edit Manual PWA",
            keterangan: f.keterangan || "Edit dari tab Harga PWA",
            ...this.currentActorStamp
          });
          const { error } = await client
            .from("price_history")
            .upsert(rowPayload, { onConflict: "client_price_id" });
          if (error) throw new Error(error.message);

          await this.syncWithSupabase({ fullPull: true, silent: true });
          this.showEditPriceModal = false;
          this.showToast(
            `Harga ${f.sku} (${f.tanggalBerlaku}) langsung diperbarui di Supabase!`,
            "success"
          );
          return;
        } catch (err) {
          this.showToast(
            `Gagal update langsung (${err.message}). Menyimpan ke antrean lokal...`,
            "warning"
          );
        } finally {
          this.isSavingPriceEdit = false;
        }
      }

      // Fallback offline: simpan ke antrean priceHistoryLogs lokal
      try {
        const entry = buildPriceHistoryEntry({
          clientPriceId: f.client_price_id || undefined,
          tanggalBerlaku: f.tanggalBerlaku || this.stickyDate,
          sku: f.sku,
          qtyRak: Number(f.qtyRak) || 0,
          modalRakBks: modalRak,
          overrideJualRak: jualRak,
          nota: f.nota || "Edit Manual PWA",
          keterangan: f.keterangan || "Edit dari tab Harga PWA"
        });
        entry.jualButir = jualButir;
        await addPriceHistoryLog({ ...entry, ...this.currentActorStamp });
        await this.loadAllFromDb();
        this.scheduleAutoSync();
        this.showEditPriceModal = false;
        this.showToast(
          `Perubahan harga ${f.sku} disimpan lokal (offline) dan akan otomatis tersinkron saat online.`,
          "info"
        );
      } catch (err) {
        this.showToast(err.message || "Gagal menyimpan perubahan harga.", "error");
      }
    },

    // --- Stock Management Actions (stock_logs, Sortir Nota, & price_history) ---
    openStockModal(itemName = "Telur (K)", status = "Masuk", mode = "single") {
      this.editingStockId = null;
      this.editingPriceId = null;
      this.showAddStockSupplierInline = false;
      this.newStockSupplierName = "";
      this.stockModalMode = mode === "sortir" ? "sortir" : "single";
      const normalizedItem = isTahuItemName(itemName)
        ? normalizeTahuStockKey(itemName)
        : itemName || "Telur (K)";
      const defaultSupplier =
        normalizedItem === "Tahu Kotak" ? "Pak Amir" : this.stockTahuSuppliers[0] || "Anny";
      const defaultNote =
        normalizedItem === "Tahu Segitiga" &&
        String(defaultSupplier).toLowerCase() === "anny"
          ? status === "Keluar"
            ? "Tahu pulang"
            : "Tahu yang dibawa ke pasar"
          : "";
      this.stockForm = {
        itemName: normalizedItem,
        supplierName: defaultSupplier,
        status: status === "Keluar" ? "Keluar" : "Masuk",
        qtyRak: 0,
        qtyButir: 0,
        qtyBungkus: 0,
        stockDate: this.stickyDate || getTodayDateString(),
        nota: "",
        modalRak: 0,
        overrideJualRak: "",
        note: defaultNote
      };
      const defaultSk =
        this.productsForStickyDate.find((p) => p.name === "Telur (SK)")?.modalRakBks || 34000;
      const defaultS =
        this.productsForStickyDate.find((p) => p.name === "Telur (S)")?.modalRakBks || 47000;
      this.sortirForm = {
        stockDate: this.stickyDate || getTodayDateString(),
        nota: "",
        targetSkRak: 0,
        targetSedangRak: 0,
        modalSkRak: defaultSk,
        modalSedangRak: defaultS,
        skRak: 0,
        skButir: 0,
        skOverrideJual: "",
        kRak: 0,
        kButir: 0,
        kOverrideJual: "",
        sRak: 0,
        sButir: 0,
        sOverrideJual: "",
        bRak: 0,
        bButir: 0,
        bOverrideJual: ""
      };
      this.showStockModal = true;
    },

    shiftSortirDate(delta) {
      this.sortirForm.stockDate = shiftDateString(
        this.sortirForm.stockDate || this.stickyDate,
        delta
      );
    },

    setSortirDateToday() {
      this.sortirForm.stockDate = getTodayDateString();
    },

    async saveSortirNotaEntries() {
      let batch;
      try {
        batch = buildSortirNotaBatch({
          stockDate: this.sortirForm.stockDate || this.stickyDate,
          nota: this.sortirForm.nota,
          modalSkRak: this.sortirForm.modalSkRak,
          modalSedangRak: this.sortirForm.modalSedangRak,
          items: [
            {
              sku: "Telur (SK)",
              rak: this.sortirForm.skRak,
              butir: this.sortirForm.skButir,
              modalRak: this.sortirForm.modalSkRak,
              overrideJualRak: this.sortirForm.skOverrideJual
            },
            {
              sku: "Telur (K)",
              rak: this.sortirForm.kRak,
              butir: this.sortirForm.kButir,
              modalRak: this.sortirForm.modalSedangRak,
              overrideJualRak: this.sortirForm.kOverrideJual
            },
            {
              sku: "Telur (S)",
              rak: this.sortirForm.sRak,
              butir: this.sortirForm.sButir,
              modalRak: this.sortirForm.modalSedangRak,
              overrideJualRak: this.sortirForm.sOverrideJual
            },
            {
              sku: "Telur (B)",
              rak: this.sortirForm.bRak,
              butir: this.sortirForm.bButir,
              modalRak: this.sortirForm.modalSedangRak,
              overrideJualRak: this.sortirForm.bOverrideJual
            }
          ]
        });
      } catch (err) {
        this.showToast(err.message || "Gagal memvalidasi hasil sortir nota.", "error");
        return;
      }

      const { stockEntries, priceEntries } = batch;
      const summaryLines = stockEntries.map(
        (se) => `• ${se.item_name}: ${se.qty} btr (${Math.floor(se.qty / 30)} Rak ${se.qty % 30} Btr)`
      );
      this.openConfirmDialog({
        title: "Simpan Hasil Sortir Nota?",
        message:
          `Tanggal: ${formatIndonesianFullDate(this.sortirForm.stockDate || this.stickyDate)}\n` +
          (this.sortirForm.nota ? `No. Nota: ${this.sortirForm.nota}\n` : "") +
          `${summaryLines.join("\n")}\n\n` +
          `Otomatis membuat ${stockEntries.length} entri stok telur & ${priceEntries.length} entri modal ke antrean.`,
        confirmLabel: "✅ Ya, Simpan Sortir",
        danger: false,
        onConfirm: () => {
          const actor = { ...this.currentActorStamp };
          const stampedStocks = stockEntries.map((se) => ({ ...se, ...actor }));
          const stampedPrices = priceEntries.map((pe) => ({ ...pe, ...actor }));
          this.stockLogs = [...stampedStocks, ...this.stockLogs];
          this.priceHistoryLogs = [...stampedPrices, ...this.priceHistoryLogs];
          this.showStockModal = false;
          this.refreshSwiperHeight(40);
          this.showToast(
            `Sortir Nota dicatat: ${stockEntries.length} entri stok telur & ${priceEntries.length} entri modal masuk antrean.`,
            "success"
          );
          setTimeout(async () => {
            try {
              for (const se of stampedStocks) {
                await addStockLog(se);
              }
              for (const pe of stampedPrices) {
                await addPriceHistoryLog(pe);
              }
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menyimpan hasil sortir ke lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    applyDefaultTahuStockNote() {
      const curNote = String(this.stockForm.note || "").trim();
      const isAutoDefault =
        curNote === "" ||
        curNote === "Tahu yang dibawa ke pasar" ||
        curNote === "Tahu pulang";
      if (!isAutoDefault) return;

      const isAnnySegitiga =
        this.stockForm.itemName === "Tahu Segitiga" &&
        String(this.stockForm.supplierName || "").trim().toLowerCase() === "anny";

      if (isAnnySegitiga) {
        this.stockForm.note =
          this.stockForm.status === "Keluar"
            ? "Tahu pulang"
            : "Tahu yang dibawa ke pasar";
      } else if (curNote === "Tahu yang dibawa ke pasar" || curNote === "Tahu pulang") {
        this.stockForm.note = "";
      }
    },

    setStockFormStatus(status) {
      this.stockForm.status = status === "Keluar" ? "Keluar" : "Masuk";
      this.applyDefaultTahuStockNote();
    },

    switchStockModalTab(tab) {
      if (tab === "sortir") {
        this.stockModalMode = "sortir";
        return;
      }
      this.stockModalMode = "single";
      if (tab === "tahu") {
        if (!isTahuItemName(this.stockForm.itemName)) {
          this.stockForm.itemName =
            this.stockForm.supplierName === "Pak Amir"
              ? "Tahu Kotak"
              : "Tahu Segitiga";
        }
        this.stockForm.modalRak = 0;
        this.stockForm.nota = "";
        this.stockForm.overrideJualRak = "";
        this.applyDefaultTahuStockNote();
      } else if (!isEggItemName(this.stockForm.itemName)) {
        this.stockForm.itemName = "Telur (K)";
        this.applyDefaultTahuStockNote();
      }
    },

    selectStockTahuSupplier(name) {
      this.stockForm.supplierName = name;
      if (name === "Pak Amir") {
        this.stockForm.itemName = "Tahu Kotak";
      } else if (name === "Anny") {
        this.stockForm.itemName = "Tahu Segitiga";
      }
      this.applyDefaultTahuStockNote();
    },

    async addCustomStockTahuSupplier() {
      const name = String(this.newStockSupplierName || "").trim();
      if (!name) return;
      const existing = this.stockTahuSuppliers.find(
        (s) => s.toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        this.stockForm.supplierName = existing;
      } else {
        const next = [...this.stockTahuSuppliers, name];
        this.stockTahuSuppliers = next;
        this.stockForm.supplierName = name;
        await saveSettings({ stockTahuSuppliers: next });
      }
      this.newStockSupplierName = "";
      this.showAddStockSupplierInline = false;
      this.showToast(`Penggoreng "${this.stockForm.supplierName}" siap dipilih.`, "success");
    },

    selectStockFormItem(name) {
      this.stockForm.itemName = name;
    },

    addStockQuickRak(delta) {
      const cur = Math.max(0, Math.floor(Number(this.stockForm.qtyRak) || 0));
      this.stockForm.qtyRak = Math.max(0, cur + delta);
    },

    addStockQuickButir(delta) {
      const total = combineRakAndButir(
        this.stockForm.qtyRak,
        (Number(this.stockForm.qtyButir) || 0) + delta
      );
      this.stockForm.qtyRak = Math.floor(total / 30);
      this.stockForm.qtyButir = total % 30;
    },

    addStockQuickBungkus(delta) {
      const cur = Math.max(0, Math.round(Number(this.stockForm.qtyBungkus) || 0));
      this.stockForm.qtyBungkus = Math.max(0, cur + delta);
    },

    shiftStockDate(delta) {
      this.stockForm.stockDate = shiftDateString(
        this.stockForm.stockDate || this.stickyDate,
        delta
      );
    },

    setStockDateToday() {
      this.stockForm.stockDate = getTodayDateString();
    },

    editPendingStockLog(log) {
      if (!log || log.sync_status !== "pending") return;
      this.stockModalMode = "single";
      this.showAddStockSupplierInline = false;
      this.newStockSupplierName = "";
      this.editingStockId = log.client_stock_id;
      const isTelur = isEggItemName(log.item_name);
      const totalQty = Math.max(0, Math.round(Number(log.qty) || 0));
      const linkedPrice = this.priceHistoryLogs.find(
        (p) =>
          p.sync_status === "pending" &&
          p.client_stock_id === log.client_stock_id
      );
      this.editingPriceId = linkedPrice?.client_price_id || null;

      let parsedSupplier = "Anny";
      let cleanNote = String(log.note || "").trim();
      if (!isTelur) {
        const match = /^\[([^\]]+)\]\s*(.*)$/.exec(cleanNote);
        if (match) {
          parsedSupplier = match[1].trim();
          cleanNote = match[2].trim();
        } else if (normalizeTahuStockKey(log.item_name) === "Tahu Kotak") {
          parsedSupplier = "Pak Amir";
        }
      }

      this.stockForm = {
        itemName: isTelur ? log.item_name : normalizeTahuStockKey(log.item_name),
        supplierName: parsedSupplier,
        status: log.status === "Keluar" ? "Keluar" : "Masuk",
        qtyRak: isTelur ? Math.floor(totalQty / 30) : 0,
        qtyButir: isTelur ? totalQty % 30 : 0,
        qtyBungkus: isTelur ? 0 : totalQty,
        stockDate: log.stock_date || this.stickyDate,
        nota: linkedPrice?.nota || "",
        modalRak: Number(linkedPrice?.modalRakBks) || 0,
        overrideJualRak:
          Number(linkedPrice?.overrideJualRak) > 0
            ? Number(linkedPrice.overrideJualRak)
            : "",
        note: cleanNote
      };
      this.showStockModal = true;
    },

    saveStockLogEntry() {
      let entry;
      const isTelur = isEggItemName(this.stockForm.itemName);
      const supplierName = !isTelur
        ? String(this.stockForm.supplierName || "").trim()
        : "";
      const rawNote = String(this.stockForm.note || "").trim();
      const combinedNote = supplierName
        ? rawNote
          ? `[${supplierName}] ${rawNote}`
          : `[${supplierName}]`
        : rawNote;

      try {
        entry = buildStockLogEntry({
          clientStockId: this.editingStockId || undefined,
          stockDate: this.stockForm.stockDate || this.stickyDate,
          itemName: this.stockForm.itemName,
          qty: this.stockFormComputedQty,
          status: this.stockForm.status,
          note: combinedNote
        });
      } catch (err) {
        this.showToast(err.message || "Gagal memvalidasi catatan stok.", "error");
        return;
      }

      const modalVal = isTelur ? Math.round(Number(this.stockForm.modalRak) || 0) : 0;
      const qtyLabel = isTelur
        ? `${entry.qty} Butir (${formatTelurPhysicalStock(entry.qty)})`
        : `${entry.qty} Bungkus`;
      const isEditing = Boolean(this.editingStockId);

      const lines = [
        `Jenis: ${entry.status === "Keluar" ? "📤 Keluar Non-Jual" : "📥 Stok Masuk"}`,
        `Barang: ${entry.item_name}`,
        ...(supplierName ? [`Penggoreng: ${supplierName}`] : []),
        `Jumlah: ${qtyLabel}`,
        `Tanggal: ${formatIndonesianFullDate(entry.stock_date)}`,
        ...(entry.status === "Masuk" && modalVal > 0
          ? [`Modal Baru: ${formatRupiah(modalVal)}/rak (masuk antrean Referensi Harga)`]
          : []),
        ...(entry.note ? [`Keterangan: ${entry.note}`] : [])
      ];

      this.openConfirmDialog({
        title: isEditing ? "Update Catatan Stok?" : "Simpan Catatan Stok?",
        message: lines.join("\n"),
        confirmLabel: isEditing ? "💾 Ya, Update" : "✅ Ya, Simpan",
        danger: entry.status === "Keluar",
        onConfirm: () => {
          const actor = { ...this.currentActorStamp };
          const savedStock = { ...entry, ...actor };
          const overrideJualRak = this.stockForm.overrideJualRak;
          const notaVal = this.stockForm.nota;
          const editingPriceId = this.editingPriceId;
          let savedPriceEntry = null;
          if (isTelur && entry.status === "Masuk" && modalVal > 0) {
            savedPriceEntry = {
              ...buildPriceHistoryEntry({
                clientPriceId: editingPriceId || undefined,
                clientStockId: entry.client_stock_id,
                tanggalBerlaku: entry.stock_date,
                sku: entry.item_name,
                qtyRak: formatRakDecimalFromButir(entry.qty),
                modalRakBks: modalVal,
                overrideJualRak,
                nota: notaVal,
                keterangan: entry.note
              }),
              ...actor
            };
          }

          if (isEditing) {
            const idx = this.stockLogs.findIndex(
              (s) => s.client_stock_id === savedStock.client_stock_id
            );
            if (idx >= 0) {
              const copy = this.stockLogs.slice();
              copy[idx] = { ...copy[idx], ...savedStock };
              this.stockLogs = copy;
            } else {
              this.stockLogs = [savedStock, ...this.stockLogs];
            }
          } else {
            this.stockLogs = [savedStock, ...this.stockLogs];
          }

          if (savedPriceEntry) {
            const pIdx = this.priceHistoryLogs.findIndex(
              (p) => p.client_price_id === savedPriceEntry.client_price_id
            );
            if (pIdx >= 0) {
              const copy = this.priceHistoryLogs.slice();
              copy[pIdx] = { ...copy[pIdx], ...savedPriceEntry };
              this.priceHistoryLogs = copy;
            } else {
              this.priceHistoryLogs = [savedPriceEntry, ...this.priceHistoryLogs];
            }
          } else if (editingPriceId) {
            this.priceHistoryLogs = this.priceHistoryLogs.filter(
              (p) => p.client_price_id !== editingPriceId
            );
          }

          this.showStockModal = false;
          this.editingStockId = null;
          this.editingPriceId = null;
          this.refreshSwiperHeight(40);
          this.showToast(
            isEditing
              ? `Mutasi stok diperbarui: ${entry.item_name} ${entry.status} ${entry.qty} ${entry.unit}${savedPriceEntry ? " + Modal Baru" : ""}.`
              : `Stok ${entry.status} dicatat: ${entry.item_name} (${entry.qty} ${entry.unit})${savedPriceEntry ? " + antrean Referensi Harga" : ""}.`,
            "success"
          );

          setTimeout(async () => {
            try {
              if (isEditing) {
                await updateStockLog(savedStock.client_stock_id, savedStock);
              } else {
                await addStockLog(savedStock);
              }
              if (savedPriceEntry) {
                await addPriceHistoryLog(savedPriceEntry);
              } else if (editingPriceId) {
                await deletePriceHistoryLog(editingPriceId);
              }
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menyimpan catatan stok ke lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    removePendingStockLog(log) {
      if (!log) return;
      this.openConfirmDialog({
        title: "Hapus Catatan Stok Pending?",
        message: `Hapus catatan stok ${log.status} ${log.item_name} (${log.qty} ${log.unit}) dari antrean lokal?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: () => {
          const stockId = log.client_stock_id;
          const linkedPriceIds = this.priceHistoryLogs
            .filter(
              (p) =>
                p.sync_status === "pending" && p.client_stock_id === stockId
            )
            .map((p) => p.client_price_id);
          this.stockLogs = this.stockLogs.filter(
            (s) => s.client_stock_id !== stockId
          );
          if (linkedPriceIds.length > 0) {
            const setIds = new Set(linkedPriceIds);
            this.priceHistoryLogs = this.priceHistoryLogs.filter(
              (p) => !setIds.has(p.client_price_id)
            );
          }
          this.pendingOutboxCount += 1 + linkedPriceIds.length;
          this.refreshSwiperHeight(40);
          this.showToast("Catatan stok dihapus.", "info");
          setTimeout(async () => {
            try {
              await deleteStockLog(stockId);
              await enqueueOutboxOp("stock_logs", stockId, "delete");
              for (const pid of linkedPriceIds) {
                await deletePriceHistoryLog(pid);
                await enqueueOutboxOp("price_history", pid, "delete");
              }
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menghapus catatan stok dari lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    removePendingPriceHistoryLog(log) {
      if (!log || log.sync_status !== "pending") return;
      this.openConfirmDialog({
        title: "Hapus Antrean Harga Modal?",
        message: `Hapus catatan modal ${log.sku} (${formatRupiah(log.modalRakBks)}) tanggal ${formatIndonesianFullDate(log.tanggalBerlaku)} dari antrean lokal?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: () => {
          const priceId = log.client_price_id;
          this.priceHistoryLogs = this.priceHistoryLogs.filter(
            (p) => p.client_price_id !== priceId
          );
          this.pendingOutboxCount += 1;
          this.refreshSwiperHeight(40);
          this.showToast("Antrean modal baru dihapus.", "info");
          setTimeout(async () => {
            try {
              await deletePriceHistoryLog(priceId);
              await enqueueOutboxOp("price_history", priceId, "delete");
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menghapus antrean modal dari lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    // --- Setor Uang Tahu Actions (Subuh -> Pulang -> setoran_tahu) ---
    applySupplierFormState(supplierName) {
      const supName = String(supplierName || "Anny").trim() || "Anny";
      const cfg =
        this.tahuSuppliers.find(
          (s) => s.name.toLowerCase() === supName.toLowerCase()
        ) || DEFAULT_TAHU_SUPPLIERS[0];

      const savedToday = this.setoranLogs.find(
        (l) =>
          l.setor_date === this.stickyDate &&
          String(l.supplier_name || "Anny").trim().toLowerCase() ===
            supName.toLowerCase()
      );
      const opening = this.dailySupplierOpenings?.[cfg.name];

      const dibawa =
        opening && (opening.dibawa > 0 || opening.pulang > 0)
          ? opening.dibawa
          : savedToday
            ? Number(savedToday.tahu_dibawa) || 0
            : 0;
      const pulang =
        opening && (opening.dibawa > 0 || opening.pulang > 0)
          ? opening.pulang
          : savedToday
            ? Number(savedToday.tahu_pulang) || 0
            : 0;

      this.editingSetoranId = null;
      this.setorForm = {
        dibawa,
        pulang,
        roundingMode: cfg.defaultRoundingMode || "floor",
        customGajiAntar: savedToday ? Number(savedToday.gaji_antar) || 0 : 0,
        celengan: savedToday
          ? Number(savedToday.celengan) || 0
          : cfg.defaultCelengan ?? DEFAULT_CELENGAN_TAHU,
        note: savedToday?.note || ""
      };
    },

    async loadDailyOpeningForDate(dateStr) {
      const rec = await getDailyOpening(dateStr);
      this.dailySupplierOpenings = rec?.suppliers || {};
      this.applySupplierFormState(this.activeSetorSupplier);
    },

    async selectSetorSupplier(supplierName) {
      await this.saveDailyOpeningSilent();
      this.activeSetorSupplier = supplierName;
      this.applySupplierFormState(supplierName);
    },

    async saveSupplierDefaults(patch) {
      const updated = this.tahuSuppliers.map((s) =>
        s.name.toLowerCase() === this.activeSetorSupplier.toLowerCase()
          ? { ...s, ...patch }
          : s
      );
      this.tahuSuppliers = updated;
      await saveSettings({ tahuSuppliers: updated });
    },

    async addCustomTahuSupplier() {
      const name = String(this.newSupplierName || "").trim();
      if (!name) return;
      const exists = this.tahuSuppliers.some(
        (s) => s.name.toLowerCase() === name.toLowerCase()
      );
      if (!exists) {
        const next = [
          ...this.tahuSuppliers,
          { name, defaultRoundingMode: "floor", defaultCelengan: 20000 }
        ];
        this.tahuSuppliers = next;
        await saveSettings({ tahuSuppliers: next });
      }
      this.newSupplierName = "";
      this.showAddSupplierInline = false;
      await this.selectSetorSupplier(name);
      this.showToast(`Penggoreng "${name}" dipilih.`, "success");
    },

    async saveDailyOpeningSilent() {
      const dibawa = Math.max(0, Math.round(Number(this.setorForm.dibawa) || 0));
      const pulang = Math.max(0, Math.round(Number(this.setorForm.pulang) || 0));
      this.dailySupplierOpenings = {
        ...this.dailySupplierOpenings,
        [this.activeSetorSupplier]: { dibawa, pulang }
      };
      const savedOpening = await saveDailyOpening(
        this.stickyDate,
        this.activeSetorSupplier,
        { dibawa, pulang }
      );
      await enqueueOutboxOp("daily_openings", savedOpening.date, "upsert", savedOpening);
      this.scheduleAutoSync();
    },

    async saveSetorDibawaOpening() {
      const val = Math.max(0, Math.round(Number(this.setorForm.dibawa) || 0));
      this.setorForm.dibawa = val;
      await this.saveDailyOpeningSilent();
      this.showToast(
        `Tahu dibawa (${this.activeSetorSupplier}: ${val} bks) disimpan untuk ${formatIndonesianFullDate(this.stickyDate)}.`,
        "success"
      );
    },

    async openSetoranScreen() {
      await this.loadDailyOpeningForDate(this.stickyDate);
      this.activeScreen = "setoran";
    },

    fillDibawaFromKasir() {
      const otherTerjual = this.combinedSetoranSummary.perSupplier
        .filter(
          (p) =>
            p.name.toLowerCase() !== this.activeSetorSupplier.toLowerCase()
        )
        .reduce((s, p) => s + p.terjual, 0);
      const remainingKasir = Math.max(
        0,
        this.dailySoldBreakdown.tahuSetoranBungkus - otherTerjual
      );
      this.setorForm.dibawa = remainingKasir;
      this.setorForm.pulang = 0;
      this.saveDailyOpeningSilent();
      this.showToast(
        `Diisi untuk ${this.activeSetorSupplier}: ${remainingKasir} bks (sisa catatan Kasir).`,
        "info"
      );
    },

    triggerHabisSemua() {
      const kasirSold = this.dailySoldBreakdown.tahuSetoranBungkus;
      const otherTerjual = this.combinedSetoranSummary.perSupplier
        .filter(
          (p) =>
            p.name.toLowerCase() !== this.activeSetorSupplier.toLowerCase()
        )
        .reduce((s, p) => s + p.terjual, 0);
      const dibawa = Math.max(0, Math.round(Number(this.setorForm.dibawa) || 0));
      const remainingKasir = Math.max(0, kasirSold - otherTerjual);

      if (dibawa === 0 && remainingKasir > 0) {
        this.openConfirmDialog({
          title: `Konfirmasi Habis Semua (${this.activeSetorSupplier})?`,
          message: `Anda belum mengisi Tahu dibawa subuh untuk ${this.activeSetorSupplier}. Sisa catatan Kasir yang belum teralokasi hari ini adalah ${remainingKasir} bks. Isi Tahu Dibawa = ${remainingKasir} bks dan Pulang = 0 bks?`,
          confirmLabel: `Ya, Set ${remainingKasir} bks Habis`,
          danger: false,
          onConfirm: async () => {
            this.setorForm.dibawa = remainingKasir;
            this.setorForm.pulang = 0;
            await this.saveDailyOpeningSilent();
            this.showToast(
              `Habis Semua untuk ${this.activeSetorSupplier} (${remainingKasir} bks).`,
              "success"
            );
          }
        });
        return;
      }

      const projectedTotalAll = otherTerjual + dibawa;
      const diff = projectedTotalAll - kasirSold;
      const msg =
        diff === 0
          ? `Total gabungan semua penggoreng (${projectedTotalAll} bks) cocok persis dengan Kasir (${kasirSold} bks). Tetapkan Tahu Pulang ${this.activeSetorSupplier} = 0 bks?`
          : `⚠️ Cek Sebelum Pulang: Dengan ${this.activeSetorSupplier} habis (${dibawa} bks), total gabungan menjadi ${projectedTotalAll} bks, sedangkan di Kasir tercatat ${kasirSold} bks (selisih ${Math.abs(diff)} bks${diff > 0 ? " belum terinput di Kasir" : " berlebih di Kasir"}). Tetap set Pulang = 0 bks?`;

      this.openConfirmDialog({
        title: diff === 0 ? "Konfirmasi Habis Semua" : "Cek Selisih Catatan Tahu",
        message: msg,
        confirmLabel: "Ya, Benar Habis Semua",
        danger: diff !== 0,
        onConfirm: async () => {
          this.setorForm.pulang = 0;
          await this.saveDailyOpeningSilent();
          this.showToast(
            `Tahu Pulang ${this.activeSetorSupplier} diset ke 0 bks.`,
            "success"
          );
        }
      });
    },

    async setSetorRounding(mode) {
      if (mode === "custom") {
        this.setorForm.roundingMode = "custom";
        this.setorForm.customGajiAntar = this.setoranCalculation.gajiAntar;
      } else {
        const cleanMode = ["none", "floor", "ceil"].includes(mode)
          ? mode
          : "floor";
        this.setorForm.roundingMode = cleanMode;
        await this.saveSupplierDefaults({ defaultRoundingMode: cleanMode });
      }
    },

    async setSetorCelenganQuick(amount) {
      const val = Math.max(0, Math.round(Number(amount) || 0));
      this.setorForm.celengan = val;
      await this.saveSupplierDefaults({ defaultCelengan: val });
    },

    async copySetoranReport(customText = null) {
      const txt = customText || this.setoranReportPreview;
      try {
        await navigator.clipboard.writeText(txt);
        this.showToast(
          `Laporan ${this.activeSetorSupplier} disalin — siap tempel di WhatsApp.`,
          "success"
        );
      } catch {
        this.showToast("Gagal menyalin ke clipboard browser.", "warning");
      }
    },

    buildReportFromSavedLog(log) {
      if (!log) return "";
      return buildSetoranReportText({
        setorDate: log.setor_date,
        tahuDibawa: log.tahu_dibawa,
        tahuPulang: log.tahu_pulang,
        tahuTerjual: log.tahu_terjual,
        modalKotor: log.modal_kotor,
        gajiAntar: log.gaji_antar,
        celengan: log.celengan,
        totalSetor: log.total_setor
      });
    },

    async saveSetoranToQueue() {
      try {
        // Pola 1 tanggal + 1 penggoreng = 1 setoran aktif (upsert)
        const supName = String(this.activeSetorSupplier || "Anny").trim() || "Anny";
        const sameDateSupExisting = this.setoranLogs.find(
          (l) =>
            l.setor_date === this.stickyDate &&
            String(l.supplier_name || "Anny").trim().toLowerCase() ===
              supName.toLowerCase()
        );
        const targetId =
          this.editingSetoranId ||
          sameDateSupExisting?.client_setor_id ||
          undefined;

        const entry = buildSetoranEntry({
          clientSetorId: targetId,
          setorDate: this.stickyDate,
          supplierName: supName,
          tahuDibawa: this.setorForm.dibawa,
          tahuPulang: this.setorForm.pulang,
          kasirTerjual: this.dailySoldBreakdown.tahuSetoranBungkus,
          roundingMode: ["none", "floor", "ceil", "custom"].includes(
            this.setorForm.roundingMode
          )
            ? this.setorForm.roundingMode
            : "floor",
          customGajiAntar:
            this.setorForm.roundingMode === "custom"
              ? this.setorForm.customGajiAntar
              : null,
          celengan: this.setorForm.celengan,
          modalPerBks: this.modalTahuPerBks,
          note: this.setorForm.note
        });

        const savedEntry = {
          ...entry,
          ...this.currentActorStamp,
          updated_at: new Date().toISOString()
        };
        const isUpdate = Boolean(targetId && sameDateSupExisting);
        const roundingToSave =
          this.setorForm.roundingMode === "custom"
            ? this.activeSupplierConfig.defaultRoundingMode
            : this.setorForm.roundingMode;
        const celenganToSave = Number(this.setorForm.celengan) || 0;

        if (isUpdate) {
          const idx = this.setoranLogs.findIndex(
            (l) => l.client_setor_id === savedEntry.client_setor_id
          );
          if (idx >= 0) {
            const copy = this.setoranLogs.slice();
            copy[idx] = { ...copy[idx], ...savedEntry };
            this.setoranLogs = copy;
          } else {
            this.setoranLogs = [savedEntry, ...this.setoranLogs];
          }
        } else {
          this.setoranLogs = [savedEntry, ...this.setoranLogs];
        }
        this.editingSetoranId = null;
        this.refreshSwiperHeight(40);
        this.showToast(
          isUpdate
            ? `Setoran ${supName} (${formatIndonesianFullDate(this.stickyDate)}) diperbarui → ${formatRupiah(savedEntry.total_setor)}.`
            : `Setoran ${supName} disimpan (${savedEntry.tahu_terjual} bks → ${formatRupiah(savedEntry.total_setor)}).`,
          "success"
        );

        setTimeout(async () => {
          try {
            await this.saveDailyOpeningSilent();
            await this.saveSupplierDefaults({
              defaultRoundingMode: roundingToSave,
              defaultCelengan: celenganToSave
            });
            if (isUpdate) {
              await updateSetoranLog(savedEntry.client_setor_id, savedEntry);
            } else {
              await addSetoranLog(savedEntry);
            }
            this.scheduleAutoSync();
          } catch (persistErr) {
            this.showToast(
              persistErr.message || "Gagal menyimpan setoran tahu ke lokal.",
              "error"
            );
          }
        }, 0);
      } catch (err) {
        this.showToast(err.message || "Gagal menyimpan setoran tahu.", "error");
      }
    },

    editPendingSetoran(log) {
      if (!log || log.sync_status !== "pending") return;
      const supName = String(log.supplier_name || "Anny").trim() || "Anny";
      this.activeSetorSupplier = supName;
      this.editingSetoranId = log.client_setor_id;
      this.setorForm.dibawa = Number(log.tahu_dibawa) || 0;
      this.setorForm.pulang = Number(log.tahu_pulang) || 0;
      this.setorForm.celengan = Number(log.celengan) || 0;
      this.setorForm.roundingMode =
        Number(log.gaji_antar) === 0 && Number(log.celengan) === 0
          ? "none"
          : "custom";
      this.setorForm.customGajiAntar = Number(log.gaji_antar) || 0;
      this.setorForm.note = log.note || "";
      this.showToast(`Setoran ${supName} dimuat untuk diedit.`, "info");
    },

    cancelEditSetoran() {
      this.editingSetoranId = null;
      this.applySupplierFormState(this.activeSetorSupplier);
    },

    removePendingSetoran(log) {
      if (!log) return;
      const supName = log.supplier_name || "Anny";
      this.openConfirmDialog({
        title: `Hapus Catatan Setoran (${supName})?`,
        message: `Hapus catatan setoran tahu ${supName} tanggal ${formatIndonesianFullDate(log.setor_date)} (${log.tahu_terjual} bks, ${formatRupiah(log.total_setor)}) dari antrean lokal?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: () => {
          const setorId = log.client_setor_id;
          if (this.editingSetoranId === setorId) {
            this.cancelEditSetoran();
          }
          this.setoranLogs = this.setoranLogs.filter(
            (l) => l.client_setor_id !== setorId
          );
          this.pendingOutboxCount += 1;
          this.refreshSwiperHeight(40);
          this.showToast(`Catatan setoran ${supName} dihapus.`, "info");
          setTimeout(async () => {
            try {
              await deleteSetoranLog(setorId);
              await enqueueOutboxOp("setoran_tahu", setorId, "delete");
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menghapus catatan setoran dari lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    // --- Pengeluaran Actions (cashflow_logs Tipe = "Keluar") ---
    openPengeluaranScreen() {
      if (this.editingPengeluaranId === null) {
        this.expenseForm.expenseDate = this.stickyDate || getTodayDateString();
      }
      this.activeScreen = "pengeluaran";
    },

    shiftExpenseDate(delta) {
      this.expenseForm.expenseDate = shiftDateString(
        this.expenseForm.expenseDate || this.stickyDate,
        delta
      );
    },

    setExpenseDateToday() {
      this.expenseForm.expenseDate = getTodayDateString();
    },

    addExpenseQuickAmount(delta) {
      const cur = Math.max(0, Number(this.expenseForm.amount) || 0);
      this.expenseForm.amount = cur + delta;
    },

    resetSetoranFormKeepDefaults() {
      const cfg = this.activeSupplierConfig;
      this.editingSetoranId = null;
      this.setorForm = {
        dibawa: 0,
        pulang: 0,
        roundingMode: cfg.defaultRoundingMode || "floor",
        customGajiAntar: 0,
        celengan: cfg.defaultCelengan ?? DEFAULT_CELENGAN_TAHU,
        note: ""
      };
      this.showToast(
        `Input setoran ${this.activeSetorSupplier} dikosongkan (pengaturan default tetap).`,
        "info"
      );
    },

    applyExpensePreset(preset) {
      if (!preset) return;
      this.expenseForm.category = preset.category;
      this.expenseForm.item = preset.item;
    },

    resetExpenseForm() {
      this.editingPengeluaranId = null;
      this.expenseForm = {
        expenseDate: this.stickyDate || getTodayDateString(),
        category: "Operasional & Gaji",
        item: "",
        amount: 0,
        paymentMethod: "Tunai",
        note: ""
      };
    },

    async savePengeluaranToQueue() {
      let entry;
      try {
        entry = buildPengeluaranEntry({
          clientTxId: this.editingPengeluaranId || undefined,
          expenseDate: this.expenseForm.expenseDate || this.stickyDate,
          category: this.expenseForm.category,
          item: this.expenseForm.item,
          amount: this.expenseForm.amount,
          paymentMethod: this.expenseForm.paymentMethod,
          note: this.expenseForm.note
        });
      } catch (err) {
        this.showToast(err.message || "Gagal memvalidasi pengeluaran.", "error");
        return;
      }

      const isEditing = Boolean(this.editingPengeluaranId);
      const lines = [
        `Tanggal: ${formatIndonesianFullDate(entry.expense_date)}`,
        `Kategori: ${entry.category}`,
        `Item: ${entry.item}`,
        `Nominal: ${formatRupiah(entry.amount)}`,
        `Metode: ${entry.payment_method}`,
        ...(entry.note ? [`Catatan: ${entry.note}`] : [])
      ];

      this.openConfirmDialog({
        title: isEditing ? "Update Pengeluaran?" : "Simpan Pengeluaran?",
        message: lines.join("\n"),
        confirmLabel: isEditing ? "💾 Ya, Update" : "✅ Ya, Simpan",
        danger: false,
        onConfirm: () => {
          const savedEntry = {
            ...entry,
            ...this.currentActorStamp,
            updated_at: new Date().toISOString()
          };
          this.upsertLocalPengeluaranInState(savedEntry);
          this.resetExpenseForm();
          this.showToast(
            isEditing
              ? `Pengeluaran diperbarui: ${savedEntry.item} (${formatRupiah(savedEntry.amount)}).`
              : `Pengeluaran dicatat: ${savedEntry.item} (${formatRupiah(savedEntry.amount)} · ${savedEntry.payment_method}).`,
            "success"
          );
          setTimeout(async () => {
            try {
              if (isEditing) {
                await updatePengeluaranLog(savedEntry.client_tx_id, savedEntry);
              } else {
                await addPengeluaranLog(savedEntry);
              }
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menyimpan pengeluaran ke lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    editPendingPengeluaran(log) {
      if (!log || log.sync_status !== "pending") return;
      this.editingPengeluaranId = log.client_tx_id;
      this.expenseForm = {
        expenseDate: log.expense_date || this.stickyDate,
        category: log.category || "Operasional",
        item: log.item || "",
        amount: Number(log.amount) || 0,
        paymentMethod: PAYMENT_METHODS.includes(log.payment_method)
          ? log.payment_method
          : "Tunai",
        note: log.note || ""
      };
      this.showToast("Pengeluaran dimuat untuk diedit.", "info");
    },

    cancelEditPengeluaran() {
      this.resetExpenseForm();
    },

    removePendingPengeluaran(log) {
      if (!log) return;
      this.openConfirmDialog({
        title: "Hapus Pengeluaran Pending?",
        message: `Hapus pengeluaran "${log.item}" (${formatRupiah(log.amount)}) tanggal ${formatIndonesianFullDate(log.expense_date)} dari antrean lokal?`,
        confirmLabel: "Ya, Hapus",
        danger: true,
        onConfirm: () => {
          const expId = log.client_tx_id;
          if (this.editingPengeluaranId === expId) {
            this.resetExpenseForm();
          }
          this.pengeluaranLogs = this.pengeluaranLogs.filter(
            (l) => l.client_tx_id !== expId
          );
          this.pendingOutboxCount += 1;
          this.refreshSwiperHeight(40);
          this.showToast("Pengeluaran dihapus.", "info");
          setTimeout(async () => {
            try {
              await deletePengeluaranLog(expId);
              await enqueueOutboxOp("cashflow_logs", expId, "delete");
              this.scheduleAutoSync();
            } catch (persistErr) {
              this.showToast(
                persistErr.message || "Gagal menghapus pengeluaran dari lokal.",
                "error"
              );
            }
          }, 0);
        }
      });
    },

    // --- Sync Actions ---
    async testConnection() {
      if (!this.isOnline) {
        this.showToast("Perangkat sedang offline.", "error");
        return;
      }
      this.isTestingConnection = true;
      try {
        const client = getSupabaseClient();
        const { count, error } = await client
          .from("transactions")
          .select("*", { count: "exact", head: true });
        if (error) throw new Error(error.message);
        this.showToast(
          `Koneksi Supabase sukses! (${count ?? 0} transaksi tersedia di database).`,
          "success"
        );
      } catch (err) {
        this.showToast(err.message || "Gagal terhubung ke Supabase.", "error");
      } finally {
        this.isTestingConnection = false;
      }
    },

    async syncMaster() {
      await this.syncWithSupabase({ fullPull: true, silent: false });
    },

    uploadPendingToSheets() {
      const pending = this.totalPendingUploadCount;
      if (!this.isOnline) {
        this.showToast(
          "Perangkat sedang offline. Data aman tersimpan lokal; upload lagi saat ada internet.",
          "warning"
        );
        return;
      }
      if (pending === 0) {
        this.syncWithSupabase({ fullPull: true, silent: false });
        return;
      }
      this.openConfirmDialog({
        title: `Upload ${pending} Perubahan ke Database?`,
        message: `Seluruh ${pending} data pending (termasuk transaksi baru, edit, dan hapus) akan dikirim ke Supabase lalu data lokal disegarkan.`,
        confirmLabel: `☁️ Ya, Upload (${pending})`,
        danger: false,
        onConfirm: async () => {
          await this.syncWithSupabase({ fullPull: true, silent: false });
        }
      });
    },

    // --- Backup & Restore ---
    openBackupModal() {
      this.showMenuDrawer = false;
      this.showBackupModal = true;
      if (this.isOwner && this.isOnline) {
        this.loadCloudBackups();
      }
    },

    formatFileSize(bytes) {
      const n = Number(bytes) || 0;
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
      return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    },

    async loadCloudBackups() {
      if (!this.isOwner || !this.isOnline) return;
      this.isLoadingCloudBackups = true;
      this.cloudBackupError = "";
      try {
        const res = await callAutoBackup("list");
        this.cloudBackups = Array.isArray(res.files) ? res.files : [];
      } catch (err) {
        this.cloudBackupError = err?.message || "Gagal memuat daftar backup cloud.";
      } finally {
        this.isLoadingCloudBackups = false;
      }
    },

    async runManualCloudBackup() {
      if (!this.isOwner) return;
      if (!this.isOnline) {
        this.showToast("Perlu koneksi internet untuk backup ke cloud.", "warning");
        return;
      }
      this.isRunningCloudBackup = true;
      this.cloudBackupError = "";
      try {
        const res = await callAutoBackup("backup", { trigger: "manual" });
        this.showToast(
          `Backup cloud tersimpan: ${res.file} (${this.formatFileSize(res.sizeBytes)}).`,
          "success"
        );
        await this.loadCloudBackups();
      } catch (err) {
        this.cloudBackupError = err?.message || "Gagal membuat backup cloud.";
        this.showToast(this.cloudBackupError, "error");
      } finally {
        this.isRunningCloudBackup = false;
      }
    },

    async downloadCloudBackup(fileName) {
      if (!this.isOwner || !fileName) return;
      try {
        const res = await callAutoBackup("download", { file: fileName });
        if (res.url) {
          const a = document.createElement("a");
          a.href = res.url;
          a.download = fileName;
          a.target = "_blank";
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          a.remove();
          this.showToast(`Mengunduh ${fileName}...`, "info");
        }
      } catch (err) {
        this.showToast(err?.message || "Gagal mengunduh file backup.", "error");
      }
    },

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
      a.download = `backup-toko-pak-adam-${getTodayDateString()}.json`;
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

    // --- Helpers ---
    formatRupiah,
    formatDisplayDate,
    formatIndonesianFullDate,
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

// Otomatis muat ulang halaman saat versi Service Worker baru aktif
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}
