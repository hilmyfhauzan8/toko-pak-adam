export const DEFAULT_ALLOCATION_POSTS = [
  {
    id: "pos-tagihan-rutin",
    name: "Tagihan Rutin Bulanan",
    type: "daily_target",
    amount: 139000,
    active: true,
    order: 1,
    dueDate: "",
    note: "Total Rp4.168.890/bln (Rp138.963/hr): Bank BRI Rp3.080.000 (Tgl 24), Listrik Rp600.000 (Tgl 20), Wifi XL Satu Rp276.390 (Tgl 28), BPJS Rp142.500 (Tgl 01), Oli Motor Rp70.000 (Tgl 25)."
  },
  {
    id: "pos-pegadaian-1",
    name: "Perpanjang Pegadaian Cincin 1 (3,4g)",
    type: "daily_target",
    amount: 33000,
    active: true,
    order: 2,
    dueDate: "2027-01-07",
    note: "Est. sewa modal Rp492.480"
  },
  {
    id: "pos-pegadaian-2",
    name: "Tabungan Lunas Pegadaian Cincin 2 (4,97g)",
    type: "daily_target",
    amount: 67000,
    active: true,
    order: 3,
    dueDate: "2027-04-23",
    note: "Est. pelunasan Rp8.090.907"
  },
  {
    id: "pos-gaji-hilmy",
    name: "Gaji Pribadi Hilmy",
    type: "percent_remainder",
    amount: 60,
    active: true,
    order: 4,
    dueDate: "",
    note: "60% dari sisa laba setelah semua pos prioritas terpenuhi"
  },
  {
    id: "pos-cadangan-toko",
    name: "Dana Cadangan & Modal Toko",
    type: "percent_remainder",
    amount: 40,
    active: true,
    order: 5,
    dueDate: "",
    note: "40% dari sisa laba setelah semua pos prioritas terpenuhi"
  }
];

export function cloneDefaultAllocationPosts() {
  return DEFAULT_ALLOCATION_POSTS.map((p) => ({ ...p }));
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
