export const DEFAULT_ALLOCATION_POSTS = [];

export function cloneDefaultAllocationPosts() {
  return DEFAULT_ALLOCATION_POSTS.map((p) => ({ ...p }));
}

/**
 * Hitung target harian otomatis dari Target Total & rentang tanggal (inklusif hari mulai - deadline).
 * Pembulatan ke atas ke kelipatan Rp1.000 (mis. Rp17.755 -> Rp18.000).
 */
export function computeAutoDailyTarget(totalTarget, startDate, dueDate) {
  const cleanTotal = Math.max(0, Math.round(Number(totalTarget) || 0));
  if (cleanTotal <= 0) return { days: 0, rawDaily: 0, roundedDaily: 0 };

  const parseIso = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "").trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const sMs = parseIso(startDate);
  const dMs = parseIso(dueDate);
  if (sMs === null || dMs === null || dMs < sMs) {
    return { days: 0, rawDaily: 0, roundedDaily: 0 };
  }
  const days = Math.floor((dMs - sMs) / 86400000) + 1;
  const rawDaily = Math.ceil(cleanTotal / days);
  const roundedDaily = Math.ceil(rawDaily / 1000) * 1000;
  return { days, rawDaily, roundedDaily };
}

export function validateAllocationPercentTotal(posts = []) {
  const activePercentPosts = (posts || []).filter(
    (p) => p && p.active !== false && p.type === "percent_remainder"
  );
  if (activePercentPosts.length === 0) {
    return { valid: true, totalPercent: 0 };
  }
  const totalPercent = activePercentPosts.reduce(
    (sum, p) => sum + Math.max(0, Number(p.amount) || 0),
    0
  );
  return {
    valid: Math.abs(totalPercent - 100) < 0.01,
    totalPercent: Math.round(totalPercent * 100) / 100
  };
}

/**
 * Hitung pembagian laba otomatis menggunakan skema Waterfall:
 * 1) Pos bertipe "daily_target" diisi berurutan dari prioritas #1 sampai habis.
 * 2) Sisa laba setelah seluruh pos prioritas terpenuhi dibagi ke pos "percent_remainder".
 */
export function calculateWaterfallAllocation({
  labaBersih = 0,
  posts = DEFAULT_ALLOCATION_POSTS,
  dayMultiplier = 1
} = {}) {
  const cleanLaba = Math.max(0, Math.round(Number(labaBersih) || 0));
  const multiplier = Math.max(1, Math.round(Number(dayMultiplier) || 1));

  const sortedAll = [...(posts || [])]
    .filter(Boolean)
    .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));

  const priorityPosts = sortedAll.filter(
    (p) => p.active !== false && p.type === "daily_target"
  );
  const percentPosts = sortedAll.filter(
    (p) => p.active !== false && p.type === "percent_remainder"
  );

  let remaining = cleanLaba;
  let totalPriorityTarget = 0;
  let totalPriorityAllocated = 0;
  const resultMap = new Map();

  for (const post of priorityPosts) {
    const unitDaily = Math.max(0, Math.round(Number(post.amount) || 0));
    const target = unitDaily * multiplier;
    const allocated = Math.min(remaining, target);
    const shortfall = Math.max(0, target - allocated);
    remaining = Math.max(0, remaining - allocated);

    totalPriorityTarget += target;
    totalPriorityAllocated += allocated;

    const progressPct =
      target > 0 ? Math.min(100, Math.round((allocated / target) * 100)) : 100;
    const status =
      shortfall === 0 ? "fulfilled" : allocated > 0 ? "partial" : "unmet";

    resultMap.set(post.id, {
      ...post,
      target,
      allocated,
      shortfall,
      progressPct,
      status
    });
  }

  const totalPriorityShortfall = Math.max(
    0,
    totalPriorityTarget - totalPriorityAllocated
  );
  const allPriorityFulfilled = totalPriorityShortfall === 0;
  const remainderAfterPriority = remaining;

  const totalPercentConfigured = percentPosts.reduce(
    (s, p) => s + Math.max(0, Number(p.amount) || 0),
    0
  );

  let distributedPercentAmount = 0;
  for (let i = 0; i < percentPosts.length; i++) {
    const post = percentPosts[i];
    const pct = Math.max(0, Number(post.amount) || 0);
    let allocated = 0;
    if (allPriorityFulfilled && remainderAfterPriority > 0 && totalPercentConfigured > 0) {
      if (i === percentPosts.length - 1 && Math.abs(totalPercentConfigured - 100) < 0.01) {
        allocated = Math.max(0, remainderAfterPriority - distributedPercentAmount);
      } else {
        allocated = Math.round((remainderAfterPriority * pct) / 100);
      }
      distributedPercentAmount += allocated;
    }
    const status =
      !allPriorityFulfilled || remainderAfterPriority === 0
        ? "waiting"
        : "fulfilled";

    resultMap.set(post.id, {
      ...post,
      target: pct,
      allocated,
      shortfall: 0,
      progressPct: allPriorityFulfilled && remainderAfterPriority > 0 ? 100 : 0,
      status
    });
  }

  const items = sortedAll.map((post) => {
    if (post.active === false) {
      return {
        ...post,
        target: post.type === "daily_target" ? (Number(post.amount) || 0) * multiplier : Number(post.amount) || 0,
        allocated: 0,
        shortfall: 0,
        progressPct: 0,
        status: "inactive"
      };
    }
    return resultMap.get(post.id);
  });

  return {
    labaBersih: cleanLaba,
    dayMultiplier: multiplier,
    totalPriorityTarget,
    totalPriorityAllocated,
    totalPriorityShortfall,
    remainderAfterPriority,
    allPriorityFulfilled,
    totalPercentConfigured: Math.round(totalPercentConfigured * 100) / 100,
    items
  };
}
