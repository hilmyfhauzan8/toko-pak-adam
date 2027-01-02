import { generateUUID, normalizeDateString } from "./pricing.js";

/**
 * Bangun himpunan nama (lowercase) yang terhubung melalui Kamus Alias
 * berdasarkan query pencarian (mencocokkan nama lama, nama resmi, & catatan).
 */
export function buildAliasMatchSet(query, aliases = []) {
  const q = String(query || "").trim().toLowerCase();
  const matched = new Set();
  if (!q) return matched;

  for (const a of aliases || []) {
    const lama = String(a?.lama || "").trim().toLowerCase();
    const resmi = String(a?.resmi || "").trim().toLowerCase();
    const catatan = String(a?.catatan || "").trim().toLowerCase();
    if (!lama && !resmi) continue;

    if (
      (lama && lama.includes(q)) ||
      (resmi && resmi.includes(q)) ||
      (catatan && catatan.includes(q))
    ) {
      if (lama) matched.add(lama);
      if (resmi) matched.add(resmi);
    }
  }
  return matched;
}

/**
 * Cek apakah nama pelanggan cocok dengan query secara langsung atau via Kamus Alias.
 */
export function matchesCustomerQueryWithAliases(customerName, query, aliasMatchSet) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const lowerName = String(customerName || "").trim().toLowerCase();
  if (!lowerName) return false;
  if (lowerName.includes(q)) return true;
  if (aliasMatchSet && aliasMatchSet.size > 0) {
    for (const term of aliasMatchSet) {
      if (lowerName.includes(term)) return true;
    }
  }
  return false;
}

/**
 * Pencarian pelanggan cerdas berbasis Nama Resmi, Pelanggan Lokal, & Kamus Alias.
 */
export function searchCustomerSuggestions(
  query,
  customers = [],
  aliases = [],
  limit = 8,
  localCustomers = []
) {
  const q = String(query || "").trim().toLowerCase();
  const results = [];
  const seen = new Set();

  // 1. Cek kecocokan di Kamus Alias terlebih dahulu (jika query diisi)
  if (q.length > 0) {
    for (const a of aliases) {
      const lama = String(a.lama || "").trim();
      const resmi = String(a.resmi || "").trim();
      const catatan = String(a.catatan || "").trim();
      if (!resmi) continue;

      const matchLama = lama.toLowerCase().includes(q);
      const matchResmi = resmi.toLowerCase().includes(q);
      const matchCatatan = catatan.toLowerCase().includes(q);

      if (matchLama || matchResmi || matchCatatan) {
        const key = resmi.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push({
            name: resmi,
            aliasHint: lama ? `${lama} → ${resmi}` : "",
            note: catatan,
            source: "alias"
          });
        }
      }
    }
  }

  // 2. Cek metadata pelanggan (termasuk catatan ciri)
  const localMetaMap = new Map();
  for (const lc of localCustomers) {
    const clean = String(lc?.nama || "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!localMetaMap.has(key)) localMetaMap.set(key, lc);
    if (!q) continue; // Saat query kosong, gabung & urutkan alfabetis bersama daftar resmi
    if (seen.has(key)) continue;
    const note = String(lc.aliasNote || "").trim();
    if (key.includes(q) || note.toLowerCase().includes(q)) {
      seen.add(key);
      results.push({
        name: clean,
        aliasHint: note ? `Ciri: ${note}` : "",
        note: lc.whatsapp || "",
        source: "customer"
      });
    }
  }

  // 3. Cek daftar Nama Resmi (+ semua nama saat query kosong, diurutkan alfabetis tanpa memprioritaskan metadata)
  if (!q) {
    const allNames = [];
    for (const lc of localCustomers) {
      const clean = String(lc?.nama || "").trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const note = String(lc.aliasNote || "").trim();
      allNames.push({
        name: clean,
        aliasHint: note ? `Ciri: ${note}` : "",
        note: lc.whatsapp || "",
        source: "customer"
      });
    }
    for (const name of customers) {
      const clean = String(name || "").trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const relatedAlias = aliases.find(
        (a) => String(a.resmi || "").trim().toLowerCase() === key
      );
      const meta = localMetaMap.get(key);
      const note = String(meta?.aliasNote || "").trim();
      allNames.push({
        name: clean,
        aliasHint: relatedAlias
          ? `Alias: ${relatedAlias.lama}`
          : note
            ? `Ciri: ${note}`
            : "",
        note: relatedAlias?.catatan || meta?.whatsapp || "",
        source: "customer"
      });
    }
    allNames.sort((a, b) => a.name.localeCompare(b.name, "id"));
    return allNames.slice(0, limit);
  }

  for (const name of customers) {
    const clean = String(name || "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;

    if (key.includes(q)) {
      seen.add(key);
      const relatedAlias = aliases.find(
        (a) => String(a.resmi || "").trim().toLowerCase() === key
      );
      results.push({
        name: clean,
        aliasHint: relatedAlias ? `Alias: ${relatedAlias.lama}` : "",
        note: relatedAlias?.catatan || "",
        source: "customer"
      });
    }
  }

  return results.slice(0, limit);
}

/**
 * Gabungkan daftar utang hasil sync (Piutang Baru & Utang Lama) dengan transaksi
 * lokal yang masih pending (utang baru atau pelunasan belum ter-upload).
 */
export function buildManualDebtEntry({
  clientDebtId,
  debtDate,
  customerName,
  detail = "",
  amount,
  nowIso = new Date().toISOString()
}) {
  const cleanName = String(customerName || "").trim();
  if (!cleanName || cleanName === "-") {
    throw new Error("Nama pelanggan wajib diisi untuk mencatat utang.");
  }
  const cleanAmount = Math.round(Number(amount) || 0);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error("Nominal utang harus lebih dari Rp0.");
  }
  const cleanDetail = String(detail || "").trim() || "Catatan utang manual";
  const id = String(clientDebtId || "").trim() || `debt-${generateUUID()}`;

  return {
    client_debt_id: id,
    debt_date: normalizeDateString(debtDate),
    customer_name: cleanName,
    detail: cleanDetail,
    amount: cleanAmount,
    sync_status: "pending",
    created_at: nowIso,
    updated_at: nowIso,
    synced_at: null
  };
}

export function toSortableDebtIsoDate(dateStr) {
  const s = String(dateStr || "").trim();
  if (!s || s === "-") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return "";
}

export function aggregateCustomerDebts(
  syncedDebts = [],
  pendingTransactions = [],
  aliases = [],
  query = "",
  manualDebts = [],
  sortBy = "terbesar"
) {
  const map = new Map();

  const ensureEntry = (name) => {
    const clean = String(name || "").trim();
    const key = clean.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        nama: clean,
        syncedRemaining: 0,
        pendingNewDebt: 0,
        pendingPayments: 0,
        effectiveRemaining: 0,
        items: []
      });
    }
    return map.get(key);
  };

  for (const d of syncedDebts) {
    if (!d || !d.nama || Number(d.sisa) <= 0) continue;
    const entry = ensureEntry(d.nama);
    entry.syncedRemaining += Number(d.sisa) || 0;
    entry.items.push({
      jenis: d.jenis || "Piutang Baru",
      tanggal: d.tanggal || "-",
      barang: d.barang || "-",
      sisa: Number(d.sisa) || 0
    });
  }

  for (const tx of pendingTransactions) {
    if (!tx || tx.sync_status !== "pending") continue;
    if (tx.payment_status === "pending_payment") continue;
    const cust = String(tx.customer_name || "").trim();
    if (!cust || cust === "-") continue;

    if (tx.category === "Penjualan" && Number(tx.remaining_debt) > 0) {
      const entry = ensureEntry(cust);
      entry.pendingNewDebt += Number(tx.remaining_debt) || 0;
      entry.items.push({
        jenis: "Utang Baru (Lokal)",
        tanggal: tx.tx_date,
        barang: `${tx.item_name} (${tx.qty} ${tx.unit})`,
        sisa: Number(tx.remaining_debt) || 0
      });
    } else if (tx.category === "Pelunasan Utang" && Number(tx.paid_amount) > 0) {
      const entry = ensureEntry(cust);
      entry.pendingPayments += Number(tx.paid_amount) || 0;
    }
  }

  for (const md of manualDebts || []) {
    if (!md || md.sync_status !== "pending") continue;
    const cust = String(md.customer_name || "").trim();
    const amt = Number(md.amount) || 0;
    if (!cust || cust === "-" || amt <= 0) continue;
    const entry = ensureEntry(cust);
    entry.pendingNewDebt += amt;
    entry.items.push({
      jenis: "Utang Manual (Lokal)",
      tanggal: md.debt_date || "-",
      barang: md.detail || "Catatan utang manual",
      sisa: amt,
      client_debt_id: md.client_debt_id
    });
  }

  let list = Array.from(map.values())
    .map((entry) => {
      const totalBeforePay = entry.syncedRemaining + entry.pendingNewDebt;
      const effectiveRemaining = Math.max(0, totalBeforePay - entry.pendingPayments);
      const isoDates = entry.items
        .map((i) => toSortableDebtIsoDate(i.tanggal))
        .filter(Boolean)
        .sort();
      return {
        ...entry,
        effectiveRemaining,
        oldestDate: isoDates[0] || "",
        latestDate: isoDates[isoDates.length - 1] || ""
      };
    })
    .filter((entry) => entry.effectiveRemaining > 0 || entry.pendingPayments > 0);

  const q = String(query || "").trim().toLowerCase();
  if (q) {
    const aliasMatchedOfficials = buildAliasMatchSet(q, aliases);
    list = list.filter((entry) =>
      matchesCustomerQueryWithAliases(entry.nama, q, aliasMatchedOfficials)
    );
  }

  if (sortBy === "terkecil") {
    return list.sort((a, b) => a.effectiveRemaining - b.effectiveRemaining);
  }
  if (sortBy === "terbaru") {
    return list.sort(
      (a, b) =>
        (b.latestDate || "").localeCompare(a.latestDate || "") ||
        b.effectiveRemaining - a.effectiveRemaining
    );
  }
  if (sortBy === "terlama") {
    return list.sort(
      (a, b) =>
        (a.oldestDate || "9999-12-31").localeCompare(
          b.oldestDate || "9999-12-31"
        ) || b.effectiveRemaining - a.effectiveRemaining
    );
  }
  if (sortBy === "nama") {
    return list.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
  }
  if (sortBy === "terbanyak_nota") {
    return list.sort(
      (a, b) =>
        (b.items?.length || 0) - (a.items?.length || 0) ||
        b.effectiveRemaining - a.effectiveRemaining
    );
  }
  return list.sort((a, b) => b.effectiveRemaining - a.effectiveRemaining);
}

/**
 * Hitung progress bonus (Telur target 300 btr = bonus 5 btr, Tahu target 50 bks = bonus 1 bks).
 */
export function computeBonusProgress(totalTelur = 0, totalTahu = 0) {
  const telurQty = Math.max(0, Number(totalTelur) || 0);
  const tahuQty = Math.max(0, Number(totalTahu) || 0);

  const telurCycles = Math.floor(telurQty / 300);
  const tahuCycles = Math.floor(tahuQty / 50);

  const telurDisplayQty = telurQty >= 300 ? 300 : telurQty;
  const tahuDisplayQty = tahuQty >= 50 ? 50 : tahuQty;

  const telurPercent = Math.min(100, Math.round((telurQty / 300) * 100));
  const tahuPercent = Math.min(100, Math.round((tahuQty / 50) * 100));

  const isEligibleBonus = telurQty >= 300 || tahuQty >= 50;
  const closestRatio = isEligibleBonus
    ? 1 + Math.max(telurQty / 300, tahuQty / 50)
    : Math.max((telurQty % 300) / 300, (tahuQty % 50) / 50);

  return {
    telurQty,
    tahuQty,
    telurCycles,
    tahuCycles,
    telurDisplayQty,
    tahuDisplayQty,
    telurPercent,
    tahuPercent,
    isEligibleBonus,
    closestRatio
  };
}

/**
 * Normalisasi ejaan Indonesia untuk deteksi kemiripan nama (fuzzy match).
 */
export function normalizeFuzzyName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ie/g, "i")
    .replace(/oe/g, "u")
    .replace(/dj/g, "j")
    .replace(/tj/g, "c")
    .replace(/(.)\1+/g, "$1");
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

/**
 * Cek kemiripan nama pelanggan baru terhadap daftar pelanggan & Kamus Alias untuk mencegah duplikat.
 */
export function findSimilarCustomers(inputName, existingNames = [], aliases = []) {
  const raw = String(inputName || "").trim();
  if (raw.length < 2) return [];
  const normInput = normalizeFuzzyName(raw);
  const rawLower = raw.toLowerCase();
  const matches = [];
  const seen = new Set();

  const checkCandidate = (name, hint = "") => {
    const clean = String(name || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;

    const normCand = normalizeFuzzyName(clean);
    const exactSame = key === rawLower;
    const normalizedSame = normCand === normInput;
    const dist = levenshtein(normInput, normCand);
    const threshold = normInput.length >= 6 ? 2 : 1;
    const containsMatch =
      normInput.length >= 4 &&
      (normCand.includes(normInput) || normInput.includes(normCand));

    if (exactSame || normalizedSame || dist <= threshold || containsMatch) {
      seen.add(key);
      matches.push({
        nama: clean,
        hint,
        exact: exactSame,
        distance: exactSame ? 0 : normalizedSame ? 0.5 : dist
      });
    }
  };

  for (const name of existingNames) {
    checkCandidate(name);
  }
  for (const a of aliases) {
    if (a.lama) {
      checkCandidate(a.resmi, `Alias: ${a.lama}`);
    }
  }

  return matches.sort((a, b) => a.distance - b.distance).slice(0, 4);
}

function diffDaysBetweenIso(fromIso, toIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fromIso || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(toIso || ""))) {
    return null;
  }
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.floor((toUtc - fromUtc) / 86400000);
}

/**
 * Gabungkan customerProfiles (Sheets), arsip utang (Utang Lama / Baru), pelanggan lokal,
 * Top 30 THR, Kamus Alias, dan overlay real-time transaksi pending lokal.
 */
export function buildMergedCustomerProfiles({
  customerProfiles = [],
  syncedDebts = [],
  localCustomers = [],
  aliases = [],
  topThr = [],
  pendingTransactions = [],
  allTransactions = [],
  referenceDateStr = ""
}) {
  const map = new Map();

  const ensureEntry = (name) => {
    const clean = String(name || "").trim();
    const key = clean.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        id: key,
        nama: clean,
        frekuensiHari: 0,
        totalTelur: 0,
        totalTahu: 0,
        infoHakBonus: "-",
        statusPemberianBonus: "-",
        totalOmzet: 0,
        kontribusiLaba: 0,
        terakhirBelanja: "",
        sheetsLastDate: "",
        statusLoyalitas: "🆕 Baru / Sekali Beli",
        syncedDebt: 0,
        pendingDebt: 0,
        pendingPayments: 0,
        sisaUtang: 0,
        pendingCount: 0,
        pendingDates: new Set(),
        isFromSheets: false,
        isDebtArchive: false,
        isLocalOnly: false,
        thrRank: null,
        aliasList: [],
        aliasNote: "",
        whatsapp: "",
        bonusGivenLocal: false,
        bonusTelurGivenCount: 0,
        bonusTahuGivenCount: 0
      });
    }
    return map.get(key);
  };

  // 1. Profil dari Monitoring_Loyalitas!A3:K
  for (const p of customerProfiles) {
    if (!p || !p.nama) continue;
    const entry = ensureEntry(p.nama);
    entry.isFromSheets = true;
    entry.frekuensiHari = Number(p.frekuensiHari) || 0;
    entry.totalTelur = Number(p.totalTelur) || 0;
    entry.totalTahu = Number(p.totalTahu) || 0;
    entry.infoHakBonus = String(p.infoHakBonus || "-").trim();
    entry.statusPemberianBonus = String(p.statusPemberianBonus || "-").trim();
    entry.totalOmzet = Number(p.totalOmzet) || 0;
    entry.kontribusiLaba = Number(p.kontribusiLaba) || 0;
    entry.terakhirBelanja = String(p.terakhirBelanja || "").trim();
    entry.sheetsLastDate = entry.terakhirBelanja;
    entry.statusLoyalitas = String(p.statusLoyalitas || "-").trim();
  }

  // 2. Pelanggan dari tabel Utang (Piutang Baru & Arsip Utang Lama 2023-2025)
  for (const d of syncedDebts) {
    if (!d || !d.nama || Number(d.sisa) <= 0) continue;
    const entry = ensureEntry(d.nama);
    entry.syncedDebt += Number(d.sisa) || 0;
    if (!entry.isFromSheets && d.jenis === "Utang Lama") {
      entry.isDebtArchive = true;
      entry.statusLoyalitas = "Arsip Utang";
    }
  }

  // 3. Pelanggan Lokal dari IndexedDB (aliasNote, WA, bonusGivenLocal)
  for (const lc of localCustomers) {
    if (!lc || !lc.nama) continue;
    const entry = ensureEntry(lc.nama);
    if (!entry.isFromSheets && !entry.isDebtArchive) {
      entry.isLocalOnly = true;
      entry.statusLoyalitas = "🆕 Baru (Lokal)";
    }
    entry.aliasNote = String(lc.aliasNote || "").trim();
    entry.whatsapp = String(lc.whatsapp || "").trim();
    entry.bonusGivenLocal = Boolean(lc.bonusGivenLocal);
  }

  // 4. Kamus Alias dari Monitoring_Loyalitas!S3:U
  for (const a of aliases) {
    const resmi = String(a.resmi || "").trim();
    const lama = String(a.lama || "").trim();
    if (!resmi || !lama) continue;
    const entry = map.get(resmi.toLowerCase());
    if (entry) {
      entry.aliasList.push({
        lama,
        catatan: String(a.catatan || "").trim()
      });
    }
  }

  // 5. Peringkat Top 30 THR (Monitoring_Loyalitas!M13:Q42)
  for (const t of topThr) {
    if (!t || !t.nama) continue;
    const entry = map.get(String(t.nama).trim().toLowerCase());
    if (entry) {
      entry.thrRank = Number(t.rank) || null;
    }
  }

  // 6. Overlay Real-Time Transaksi Pending Lokal
  for (const tx of pendingTransactions) {
    if (!tx || tx.sync_status !== "pending") continue;
    if (tx.payment_status === "pending_payment") continue;
    const cust = String(tx.customer_name || "").trim();
    if (!cust || cust === "-") continue;

    const entry = ensureEntry(cust);
    if (!entry.isFromSheets && !entry.isDebtArchive) {
      entry.isLocalOnly = true;
      if (entry.statusLoyalitas === "🆕 Baru / Sekali Beli") {
        entry.statusLoyalitas = "🆕 Baru (Lokal)";
      }
    }
    entry.pendingCount += 1;

    if (tx.category === "Penjualan") {
      entry.totalOmzet += Number(tx.final_total) || 0;
      entry.kontribusiLaba += Number(tx.net_profit) || 0;
      const itemLow = String(tx.item_name || "").toLowerCase();
      if (itemLow.includes("telur")) {
        entry.totalTelur += Number(tx.qty) || 0;
      } else if (itemLow.includes("tahu")) {
        entry.totalTahu += Number(tx.qty) || 0;
      }
      entry.pendingDebt += Number(tx.remaining_debt) || 0;
      if (tx.tx_date) {
        if (!entry.terakhirBelanja || tx.tx_date > entry.terakhirBelanja) {
          entry.terakhirBelanja = tx.tx_date;
        }
        entry.pendingDates.add(tx.tx_date);
      }
    } else if (tx.category === "Pelunasan Utang") {
      entry.pendingPayments += Number(tx.paid_amount) || 0;
    }
  }

  // 6b. Hitung siklus Bonus dari SELURUH transaksi Bonus (pending + synced, deduplikasi client_tx_id)
  // agar hitungan bonus tetap ter-reset ke 0/50 & 0/300 setelah upload ke Supabase.
  const seenBonusIds = new Set();
  const bonusCandidates = [...(allTransactions || []), ...(pendingTransactions || [])];
  for (let i = 0; i < bonusCandidates.length; i++) {
    const tx = bonusCandidates[i];
    if (!tx || tx.category !== "Bonus") continue;
    const dedupKey = tx.client_tx_id || `__idx_${i}_${tx.tx_date}_${tx.customer_name}_${tx.item_name}`;
    if (seenBonusIds.has(dedupKey)) continue;
    seenBonusIds.add(dedupKey);
    const cust = String(tx.customer_name || "").trim();
    if (!cust || cust === "-") continue;

    const entry = ensureEntry(cust);
    entry.bonusGivenLocal = true;
    const bItem = String(tx.item_name || "").toLowerCase();
    if (bItem.includes("tahu")) {
      entry.bonusTahuGivenCount += 1;
    } else if (bItem.includes("telur")) {
      entry.bonusTelurGivenCount += 1;
    }
  }

  // 7. Finalisasi metrik turunan (reset hitungan bonus ke 0 setelah bonus diberikan)
  return Array.from(map.values()).map((entry) => {
    const netTelurForBonus = Math.max(
      0,
      entry.totalTelur - entry.bonusTelurGivenCount * 300
    );
    const netTahuForBonus = Math.max(
      0,
      entry.totalTahu - entry.bonusTahuGivenCount * 50
    );
    const bonus = computeBonusProgress(netTelurForBonus, netTahuForBonus);
    const sisaUtang = Math.max(
      0,
      entry.syncedDebt + entry.pendingDebt - entry.pendingPayments
    );
    let extraPendingDays = 0;
    for (const d of entry.pendingDates) {
      if (d !== entry.sheetsLastDate) extraPendingDays++;
    }
    const frekuensiTotal = entry.isFromSheets
      ? entry.frekuensiHari + extraPendingDays
      : Math.max(entry.frekuensiHari, entry.pendingDates.size);

    const isBonusGiven =
      entry.statusPemberianBonus.startsWith("✅") ||
      (entry.bonusGivenLocal && !bonus.isEligibleBonus);
    const isEligibleNotGiven = bonus.isEligibleBonus && !isBonusGiven;

    const daysSinceLast = referenceDateStr
      ? diffDaysBetweenIso(entry.terakhirBelanja, referenceDateStr)
      : null;

    const isVipOrActive =
      entry.statusLoyalitas.includes("VIP") ||
      entry.statusLoyalitas.includes("Langganan Aktif");
    const isInactiveWarning =
      isVipOrActive && daysSinceLast !== null && daysSinceLast >= 14;

    const searchBlob = [
      entry.nama,
      entry.aliasNote,
      ...entry.aliasList.map((a) => `${a.lama} ${a.catatan}`)
    ]
      .join(" ")
      .toLowerCase();

    return {
      ...entry,
      frekuensiHari: frekuensiTotal,
      kontribusiLaba: Math.round(entry.kontribusiLaba * 100) / 100,
      sisaUtang,
      bonus,
      isBonusGiven,
      isEligibleNotGiven,
      daysSinceLast,
      isVipOrActive,
      isInactiveWarning,
      searchBlob
    };
  });
}
