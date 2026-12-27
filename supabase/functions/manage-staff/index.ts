import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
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

async function findAuthUserByEmail(
  admin: ReturnType<typeof createClient>,
  email: string
) {
  const target = email.trim().toLowerCase();
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200
    });
    if (error) throw new Error(error.message);
    const users = data?.users || [];
    const found = users.find(
      (u) => (u.email || "").trim().toLowerCase() === target
    );
    if (found) return found;
    if (users.length < 200) return null;
    page += 1;
  }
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

    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonRes({ ok: false, error: "Token otentikasi kosong." }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData?.user?.email) {
      return jsonRes({ ok: false, error: "Sesi login tidak valid." }, 401);
    }

    const callerEmail = userData.user.email.trim().toLowerCase();
    const { data: callerAccess, error: accessErr } = await admin
      .from("store_access")
      .select("email, role, is_active")
      .ilike("email", callerEmail)
      .maybeSingle();

    if (
      accessErr ||
      !callerAccess ||
      callerAccess.role !== "owner" ||
      callerAccess.is_active !== true
    ) {
      return jsonRes(
        { ok: false, error: "Hanya Owner yang berhak mengelola akun." },
        403
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "list").trim();

    if (action === "list") {
      const { data, error } = await admin
        .from("store_access")
        .select("email, role, display_name, is_active, created_at")
        .order("role", { ascending: false })
        .order("display_name", { ascending: true });
      if (error) return jsonRes({ ok: false, error: error.message }, 400);
      return jsonRes({ ok: true, staff: data || [] });
    }

    const targetEmail = String(body?.email || "").trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes("@")) {
      return jsonRes({ ok: false, error: "Email tidak valid." }, 400);
    }

    if (action === "create") {
      const password = String(body?.password || "");
      const displayName = String(body?.display_name || "").trim();
      const role = body?.role === "owner" ? "owner" : "kasir";

      if (!displayName) {
        return jsonRes({ ok: false, error: "Nama penjaga wajib diisi." }, 400);
      }
      if (password.length < 6) {
        return jsonRes(
          { ok: false, error: "Kata sandi minimal 6 karakter." },
          400
        );
      }

      const existingAuth = await findAuthUserByEmail(admin, targetEmail);
      if (existingAuth) {
        const { error: updAuthErr } = await admin.auth.admin.updateUserById(
          existingAuth.id,
          {
            password,
            email_confirm: true,
            user_metadata: { display_name: displayName }
          }
        );
        if (updAuthErr) {
          return jsonRes({ ok: false, error: updAuthErr.message }, 400);
        }
      } else {
        const { error: createAuthErr } = await admin.auth.admin.createUser({
          email: targetEmail,
          password,
          email_confirm: true,
          user_metadata: { display_name: displayName }
        });
        if (createAuthErr) {
          return jsonRes({ ok: false, error: createAuthErr.message }, 400);
        }
      }

      const { error: upsertErr } = await admin.from("store_access").upsert(
        {
          email: targetEmail,
          role,
          display_name: displayName,
          is_active: true
        },
        { onConflict: "email" }
      );
      if (upsertErr) {
        return jsonRes({ ok: false, error: upsertErr.message }, 400);
      }

      return jsonRes({ ok: true, message: `Akun ${displayName} siap digunakan.` });
    }

    if (action === "toggle_active") {
      if (targetEmail === callerEmail) {
        return jsonRes(
          { ok: false, error: "Akun Owner sendiri tidak boleh dinonaktifkan." },
          400
        );
      }
      const isActive = Boolean(body?.is_active);
      const { error } = await admin
        .from("store_access")
        .update({ is_active: isActive })
        .ilike("email", targetEmail);
      if (error) return jsonRes({ ok: false, error: error.message }, 400);
      return jsonRes({ ok: true });
    }

    if (action === "update_profile") {
      const displayName = String(body?.display_name || "").trim();
      const role = body?.role === "owner" ? "owner" : "kasir";
      if (!displayName) {
        return jsonRes({ ok: false, error: "Nama tidak boleh kosong." }, 400);
      }
      if (targetEmail === callerEmail && role !== "owner") {
        return jsonRes(
          { ok: false, error: "Role Owner sendiri tidak boleh diturunkan." },
          400
        );
      }
      const { error } = await admin
        .from("store_access")
        .update({ display_name: displayName, role })
        .ilike("email", targetEmail);
      if (error) return jsonRes({ ok: false, error: error.message }, 400);
      return jsonRes({ ok: true });
    }

    if (action === "reset_password") {
      const password = String(body?.password || "");
      if (password.length < 6) {
        return jsonRes(
          { ok: false, error: "Kata sandi baru minimal 6 karakter." },
          400
        );
      }
      const existingAuth = await findAuthUserByEmail(admin, targetEmail);
      if (!existingAuth) {
        return jsonRes(
          { ok: false, error: "User tidak ditemukan di Auth." },
          404
        );
      }
      const { error } = await admin.auth.admin.updateUserById(existingAuth.id, {
        password
      });
      if (error) return jsonRes({ ok: false, error: error.message }, 400);
      return jsonRes({ ok: true });
    }

    if (action === "delete") {
      if (targetEmail === callerEmail) {
        return jsonRes(
          { ok: false, error: "Akun Owner sendiri tidak boleh dihapus." },
          400
        );
      }
      await admin.from("store_access").delete().ilike("email", targetEmail);
      const existingAuth = await findAuthUserByEmail(admin, targetEmail);
      if (existingAuth) {
        await admin.auth.admin.deleteUser(existingAuth.id);
      }
      return jsonRes({ ok: true });
    }

    return jsonRes({ ok: false, error: "Aksi tidak dikenal." }, 400);
  } catch (err) {
    return jsonRes(
      { ok: false, error: err instanceof Error ? err.message : "Server error" },
      500
    );
  }
});
