import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const BUCKET_NAME = "backups";
const PAGE_SIZE = 1000;
const AUTO_KEEP_COUNT = 90;
const MANUAL_KEEP_COUNT = 30;
const SAFE_FILE_RE = /^(auto|manual)-\d{4}-\d{2}-\d{2}(?:_\d{6})?\.json$/;

const BACKUP_TABLES: Array<{
  table: string;
  columns?: string;
  orderCols: string[];
}> = [
  { table: "transactions", orderCols: ["tx_date", "client_tx_id"] },
  { table: "price_history", orderCols: ["effective_date", "client_price_id"] },
  { table: "stock_logs", orderCols: ["stock_date", "client_stock_id"] },
  { table: "cashflow_logs", orderCols: ["expense_date", "client_tx_id"] },
  { table: "setoran_tahu", orderCols: ["setor_date", "client_setor_id"] },
  { table: "manual_debts", orderCols: ["debt_date", "client_debt_id"] },
  { table: "customer_orders", orderCols: ["pickup_date", "id"] },
  { table: "customer_aliases", orderCols: ["lama"] },
  { table: "customer_meta", orderCols: ["customer_key"] },
  { table: "allocation_posts", orderCols: ["sort_order", "id"] },
  { table: "daily_openings", orderCols: ["opening_date"] },
  {
    table: "store_access",
    columns: "email, role, display_name, is_active, created_at",
    orderCols: ["email"]
  }
];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-backup-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json"
    }
  });
}

function getWitaStamp(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Makassar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${map.hour}${map.minute}${map.second}`;
  return { dateStr, timeStr };
}

async function fetchAllRows(
  admin: ReturnType<typeof createClient>,
  table: string,
  columns = "*",
  orderCols: string[] = []
) {
  const rows: unknown[] = [];
  let offset = 0;

  while (true) {
    let query = admin
      .from(table)
      .select(columns)
      .range(offset, offset + PAGE_SIZE - 1);
    for (const col of orderCols) {
      query = query.order(col, { ascending: true });
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`Gagal membaca tabel ${table}: ${error.message}`);
    }
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return rows;
}

async function pruneOldBackups(
  admin: ReturnType<typeof createClient>,
  prefix: "auto-" | "manual-",
  keepCount: number
) {
  const { data, error } = await admin.storage
    .from(BUCKET_NAME)
    .list("", {
      limit: 500,
      sortBy: { column: "name", order: "desc" }
    });
  if (error || !Array.isArray(data)) return 0;

  const matching = data
    .filter((f) => f.name.startsWith(prefix) && f.name.endsWith(".json"))
    .sort((a, b) => b.name.localeCompare(a.name));

  const toDelete = matching.slice(keepCount).map((f) => f.name);
  if (toDelete.length === 0) return 0;

  const { error: rmErr } = await admin.storage.from(BUCKET_NAME).remove(toDelete);
  if (rmErr) {
    return 0;
  }
  return toDelete.length;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonRes({ ok: false, error: "Server env belum lengkap." }, 500);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "backup").trim();

    // --- Dual Auth: (1) Internal cron token via Vault, OR (2) Owner JWT ---
    let authMode: "cron" | "owner" | null = null;
    let actorEmail = "auto-cron";

    const cronToken = String(req.headers.get("x-backup-token") || "").trim();
    if (cronToken) {
      const { data: isValid, error: tokErr } = await admin.rpc(
        "verify_backup_cron_token",
        { p_token: cronToken }
      );
      if (!tokErr && isValid === true) {
        authMode = "cron";
      } else {
        return jsonRes({ ok: false, error: "Token cron backup tidak valid." }, 401);
      }
    } else {
      const authHeader = req.headers.get("Authorization") || "";
      const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!jwt) {
        return jsonRes({ ok: false, error: "Token otentikasi kosong." }, 401);
      }
      const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
      if (userErr || !userData?.user?.email) {
        return jsonRes({ ok: false, error: "Sesi login tidak valid." }, 401);
      }
      const email = userData.user.email.trim().toLowerCase();
      const { data: access, error: accErr } = await admin
        .from("store_access")
        .select("email, role, is_active")
        .ilike("email", email)
        .maybeSingle();

      if (accErr || !access || access.role !== "owner" || access.is_active !== true) {
        return jsonRes(
          { ok: false, error: "Hanya Owner yang berhak mengakses backup cloud." },
          403
        );
      }
      authMode = "owner";
      actorEmail = email;
    }

    if (authMode === "cron" && action !== "backup") {
      return jsonRes(
        { ok: false, error: "Token cron hanya diizinkan membuat backup baru." },
        403
      );
    }

    if (action === "list") {
      const { data, error } = await admin.storage
        .from(BUCKET_NAME)
        .list("", {
          limit: 120,
          sortBy: { column: "name", order: "desc" }
        });
      if (error) return jsonRes({ ok: false, error: error.message }, 400);
      const files = (data || [])
        .filter((f) => f.name.endsWith(".json"))
        .map((f) => ({
          name: f.name,
          size: Number(f.metadata?.size) || 0,
          created_at: f.created_at || f.updated_at || null,
          kind: f.name.startsWith("auto-") ? "auto" : "manual"
        }))
        .sort((a, b) => b.name.localeCompare(a.name));
      return jsonRes({ ok: true, files });
    }

    if (action === "download") {
      const file = String(body?.file || "").trim();
      if (!SAFE_FILE_RE.test(file)) {
        return jsonRes({ ok: false, error: "Nama file backup tidak valid." }, 400);
      }
      const { data, error } = await admin.storage
        .from(BUCKET_NAME)
        .createSignedUrl(file, 60, { download: file });
      if (error || !data?.signedUrl) {
        return jsonRes(
          { ok: false, error: error?.message || "Gagal membuat tautan unduhan." },
          400
        );
      }
      return jsonRes({ ok: true, url: data.signedUrl, file });
    }

    if (action === "delete") {
      const file = String(body?.file || "").trim();
      if (!SAFE_FILE_RE.test(file)) {
        return jsonRes({ ok: false, error: "Nama file backup tidak valid." }, 400);
      }
      const { error } = await admin.storage.from(BUCKET_NAME).remove([file]);
      if (error) return jsonRes({ ok: false, error: error.message }, 400);
      return jsonRes({ ok: true, deleted: file });
    }

    if (action === "backup") {
      const now = new Date();
      const { dateStr, timeStr } = getWitaStamp(now);
      const isCron = authMode === "cron" || body?.trigger === "cron";
      const fileName = isCron
        ? `auto-${dateStr}.json`
        : `manual-${dateStr}_${timeStr}.json`;

      const tables: Record<string, unknown[]> = {};
      const counts: Record<string, number> = {};

      for (const def of BACKUP_TABLES) {
        const rows = await fetchAllRows(
          admin,
          def.table,
          def.columns || "*",
          def.orderCols
        );
        tables[def.table] = rows;
        counts[def.table] = rows.length;
      }

      const payload = {
        format: "toko-pak-adam-cloud-backup",
        version: 1,
        created_at: now.toISOString(),
        wita_date: dateStr,
        wita_time: timeStr,
        trigger: isCron ? "cron" : "manual",
        created_by: actorEmail,
        counts,
        tables
      };

      const encoded = new TextEncoder().encode(JSON.stringify(payload));
      const { error: uploadErr } = await admin.storage
        .from(BUCKET_NAME)
        .upload(fileName, encoded, {
          contentType: "application/json",
          upsert: isCron
        });

      if (uploadErr) {
        return jsonRes({ ok: false, error: uploadErr.message }, 500);
      }

      const pruned = isCron
        ? await pruneOldBackups(admin, "auto-", AUTO_KEEP_COUNT)
        : await pruneOldBackups(admin, "manual-", MANUAL_KEEP_COUNT);

      return jsonRes({
        ok: true,
        file: fileName,
        sizeBytes: encoded.byteLength,
        witaDate: dateStr,
        counts,
        pruned
      });
    }

    return jsonRes({ ok: false, error: "Aksi tidak dikenal." }, 400);
  } catch (err) {
    return jsonRes(
      { ok: false, error: err instanceof Error ? err.message : "Server error" },
      500
    );
  }
});
