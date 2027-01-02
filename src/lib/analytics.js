import { isEggItemName, isTahuItemName } from "./pricing.js";

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des"
];

function parseIsoDateLocal(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function formatIsoDateLocal(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondayKey(isoDate) {
  const dt = parseIsoDateLocal(isoDate);
  if (!dt) return "";
  const day = dt.getDay(); // 0 = Sun, 1 = Mon...
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(dt);
  mon.setDate(dt.getDate() + diff);
  return formatIsoDateLocal(mon);
}

function formatWeekRangeLabel(mondayIso) {
  const mon = parseIsoDateLocal(mondayIso);
  if (!mon) return mondayIso;
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const d1 = mon.getDate();
  const d2 = sun.getDate();
  const m1 = SHORT_MONTHS_ID[mon.getMonth()];
  const m2 = SHORT_MONTHS_ID[sun.getMonth()];
  if (m1 === m2) return `${d1}–${d2} ${m1}`;
  return `${d1} ${m1}–${d2} ${m2}`;
}

function formatDayShortLabel(iso) {
  const dt = parseIsoDateLocal(iso);
  if (!dt) return iso;
  return `${dt.getDate()}/${dt.getMonth() + 1}`;
}

function formatMonthLabel(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if (!m) return ym;
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${SHORT_MONTHS_ID[idx]} ${m[1].slice(2)}`;
}

function fastStrCmp(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/**
 * Gabungkan rekap harian dari Supabase (`v_daily_profits`) dengan transaksi pending lokal
 * (atau seluruh transaksi lokal jika ringkasan server belum tersedia).
 */
export function mergeDailyProfits(syncedDailyProfits = [], localTransactions = []) {
  const map = new Map();
  const hasSyncedSummary =
    Array.isArray(syncedDailyProfits) && syncedDailyProfits.length > 0;

  const ensureDay = (dateStr) => {
    const clean = String(dateStr || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
    if (!map.has(clean)) {
      map.set(clean, {
        date: clean,
        omzet: 0,
        labaTelur: 0,
        labaTahu: 0,
        labaTotal: 0,
        telurButir: 0,
        tahuBks: 0,
        txCount: 0,
        hasPending: false
      });
    }
    return map.get(clean);
  };

  for (const row of syncedDailyProfits || []) {
    if (!row || !row.date) continue;
    const day = ensureDay(row.date);
    if (!day) continue;
    day.omzet += Number(row.omzet) || 0;
    day.labaTelur += Number(row.labaTelur) || 0;
    day.labaTahu += Number(row.labaTahu) || 0;
    day.labaTotal += Number(row.labaTotal) || 0;
    day.telurButir += Number(row.telurButir) || 0;
    day.tahuBks += Number(row.tahuBks) || 0;
    day.txCount += Number(row.txCount) || 0;
  }

  for (const tx of localTransactions || []) {
    if (!tx || tx.category !== "Penjualan") continue;
    if (tx.payment_status === "pending_payment") continue;
    if (hasSyncedSummary && tx.sync_status === "synced") continue;

    const day = ensureDay(tx.tx_date);
    if (!day) continue;
    const finalTotal = Number(tx.final_total) || 0;
    const netProfit = Number(tx.net_profit) || 0;
    const qty = Number(tx.qty) || 0;

    day.omzet += finalTotal;
    day.labaTotal += netProfit;
    day.txCount += 1;
    if (tx.sync_status === "pending") {
      day.hasPending = true;
    }
    if (isEggItemName(tx.item_name)) {
      day.labaTelur += netProfit;
      day.telurButir += qty;
    } else if (isTahuItemName(tx.item_name)) {
      day.labaTahu += netProfit;
      day.tahuBks += qty;
    }
  }

  return Array.from(map.values())
    .map((d) => ({
      ...d,
      labaTelur: Math.round(d.labaTelur * 100) / 100,
      labaTahu: Math.round(d.labaTahu * 100) / 100,
      labaTotal: Math.round(d.labaTotal * 100) / 100
    }))
    .sort((a, b) => fastStrCmp(a.date, b.date));
}

function buildProfitBucketKey(isoDate, period) {
  if (period === "weekly") return getMondayKey(isoDate);
  if (period === "monthly") return String(isoDate || "").slice(0, 7);
  if (period === "yearly") return String(isoDate || "").slice(0, 4);
  return String(isoDate || "");
}

/**
 * Hitung `pageOffset` agar `targetIsoDate` masuk ke jendela grafik periode aktif.
 */
export function computeProfitPageOffsetForDate(
  dailySummaries = [],
  period = "daily",
  targetIsoDate = "",
  windowSize = 10
) {
  const targetKey = buildProfitBucketKey(targetIsoDate, period);
  if (!targetKey) return { pageOffset: 0, bucketKey: null, exactMatch: false };

  const keySet = new Set();
  for (const d of dailySummaries || []) {
    if (!d || !d.date) continue;
    const k = buildProfitBucketKey(d.date, period);
    if (k) keySet.add(k);
  }
  const sortedKeys = Array.from(keySet).sort(fastStrCmp);
  if (sortedKeys.length === 0) {
    return { pageOffset: 0, bucketKey: null, exactMatch: false };
  }

  let idx = sortedKeys.indexOf(targetKey);
  const exactMatch = idx >= 0;
  if (idx < 0) {
    // Cari bucket terdekat (<= targetKey lebih diutamakan)
    idx = 0;
    for (let i = 0; i < sortedKeys.length; i++) {
      if (sortedKeys[i] <= targetKey) idx = i;
      else break;
    }
  }

  const size = Math.max(1, Math.round(Number(windowSize) || 10));
  const fromEnd = sortedKeys.length - 1 - idx;
  const pageOffset = Math.floor(fromEnd / size);
  return {
    pageOffset: Math.max(0, pageOffset),
    bucketKey: sortedKeys[idx],
    exactMatch
  };
}

/**
 * Agregasi data keuntungan berdasarkan periode: "daily" | "weekly" | "monthly" | "yearly".
 */
export function aggregateProfitByPeriod(
  dailySummaries = [],
  period = "daily",
  { pageOffset = 0, windowSize = 14 } = {}
) {
  const bucketMap = new Map();

  for (const d of dailySummaries || []) {
    if (!d || !d.date) continue;
    let key = d.date;
    let label = formatDayShortLabel(d.date);
    let fullLabel = d.date;

    if (period === "weekly") {
      key = getMondayKey(d.date);
      if (!key) continue;
      label = formatWeekRangeLabel(key);
      fullLabel = `Minggu ${label}`;
    } else if (period === "monthly") {
      key = d.date.slice(0, 7);
      label = formatMonthLabel(key);
      fullLabel = label;
    } else if (period === "yearly") {
      key = d.date.slice(0, 4);
      label = key;
      fullLabel = `Tahun ${key}`;
    }

    if (!bucketMap.has(key)) {
      bucketMap.set(key, {
        key,
        label,
        fullLabel,
        omzet: 0,
        labaTelur: 0,
        labaTahu: 0,
        labaTotal: 0,
        telurButir: 0,
        tahuBks: 0,
        txCount: 0,
        activeDays: 0,
        hasPending: false
      });
    }
    const b = bucketMap.get(key);
    b.omzet += Number(d.omzet) || 0;
    b.labaTelur += Number(d.labaTelur) || 0;
    b.labaTahu += Number(d.labaTahu) || 0;
    b.labaTotal += Number(d.labaTotal) || 0;
    b.telurButir += Number(d.telurButir) || 0;
    b.tahuBks += Number(d.tahuBks) || 0;
    b.txCount += Number(d.txCount) || 0;
    b.activeDays += 1;
    if (d.hasPending) b.hasPending = true;
  }

  const allBuckets = Array.from(bucketMap.values())
    .map((b) => ({
      ...b,
      labaTelur: Math.round(b.labaTelur),
      labaTahu: Math.round(b.labaTahu),
      labaTotal: Math.round(b.labaTotal)
    }))
    .sort((a, b) => fastStrCmp(a.key, b.key));

  const size = Math.max(1, Math.round(Number(windowSize) || 14));
  const safeOffset = Math.max(0, Math.round(Number(pageOffset) || 0));
  const endIdx = Math.max(0, allBuckets.length - safeOffset * size);
  const startIdx = Math.max(0, endIdx - size);
  const buckets = allBuckets.slice(startIdx, endIdx);

  // Skala grafik memakai `buckets`, tapi rangkuman KPI untuk:
  // - monthly: seluruh bulan (Jan–Des) pada tahun aktif
  // - yearly: seluruh tahun yang tercatat
  let summaryBuckets = buckets;
  let summaryScopeLabel = "";
  if (period === "monthly" && buckets.length > 0) {
    const activeYear = String(buckets[buckets.length - 1].key || "").slice(0, 4);
    summaryBuckets = allBuckets.filter((b) => String(b.key || "").startsWith(activeYear));
    summaryScopeLabel = `Jan–Des ${activeYear}`;
  } else if (period === "yearly") {
    summaryBuckets = allBuckets;
    summaryScopeLabel = "Semua Tahun";
  }

  let maxLaba = 0;
  for (const b of buckets) {
    if (b.labaTotal > maxLaba) maxLaba = b.labaTotal;
  }

  let totalLaba = 0;
  let totalOmzet = 0;
  let totalLabaTelur = 0;
  let totalLabaTahu = 0;
  let totalActiveDays = 0;
  let bestBucket = null;
  let worstBucket = null;

  for (const b of summaryBuckets) {
    totalLaba += b.labaTotal;
    totalOmzet += b.omzet;
    totalLabaTelur += b.labaTelur;
    totalLabaTahu += b.labaTahu;
    totalActiveDays += b.activeDays;
    if (!bestBucket || b.labaTotal > bestBucket.labaTotal) {
      bestBucket = b;
    }
    if (!worstBucket || b.labaTotal < worstBucket.labaTotal) {
      worstBucket = b;
    }
  }

  return {
    period,
    buckets,
    totalBuckets: allBuckets.length,
    canGoOlder: startIdx > 0,
    canGoNewer: safeOffset > 0,
    summaryScopeLabel,
    totalLaba,
    totalOmzet,
    totalLabaTelur,
    totalLabaTahu,
    totalActiveDays,
    avgLabaPerDay: totalActiveDays > 0 ? Math.round(totalLaba / totalActiveDays) : 0,
    maxLaba: Math.max(1, maxLaba),
    bestBucket,
    worstBucket
  };
}
