/**
 * Pencarian pelanggan cerdas berbasis Nama Resmi & Kamus Alias.
 */
export function searchCustomerSuggestions(query, customers = [], aliases = [], limit = 8) {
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

  // 2. Cek daftar Nama Resmi dari Monitoring_Loyalitas
  for (const name of customers) {
    const clean = String(name || "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;

    if (!q || key.includes(q)) {
      seen.add(key);
      // Cari apakah ada alias untuk nama resmi ini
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
export function aggregateCustomerDebts(
  syncedDebts = [],
  pendingTransactions = [],
  aliases = [],
  query = ""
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

  let list = Array.from(map.values())
    .map((entry) => {
      const totalBeforePay = entry.syncedRemaining + entry.pendingNewDebt;
      const effectiveRemaining = Math.max(0, totalBeforePay - entry.pendingPayments);
      return {
        ...entry,
        effectiveRemaining
      };
    })
    .filter((entry) => entry.effectiveRemaining > 0 || entry.pendingPayments > 0);

  const q = String(query || "").trim().toLowerCase();
  if (q) {
    const aliasMatchedOfficials = new Set();
    for (const a of aliases) {
      const lama = String(a.lama || "").toLowerCase();
      const resmi = String(a.resmi || "").toLowerCase();
      if (lama.includes(q) || resmi.includes(q)) {
        if (resmi) aliasMatchedOfficials.add(resmi);
        if (lama) aliasMatchedOfficials.add(lama);
      }
    }

    list = list.filter((entry) => {
      const lowerName = entry.nama.toLowerCase();
      if (lowerName.includes(q)) return true;
      for (const term of aliasMatchedOfficials) {
        if (lowerName.includes(term)) return true;
      }
      return false;
    });
  }

  return list.sort((a, b) => b.effectiveRemaining - a.effectiveRemaining);
}
