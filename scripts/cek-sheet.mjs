import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Cari .env.local di folder utama proyek (satu level di atas folder scripts/)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "..", ".env.local");

if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq === -1) continue;
        const key = trimmed.slice(0, eq).trim();
        const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
        if (!(key in process.env)) process.env[key] = val;
    }
}

const args = process.argv.slice(2);
const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : undefined;
};

if (!process.env.GAS_URL) {
    console.error("ERROR: GAS_URL belum ditemukan. Pastikan file .env.local ada di folder root proyek.");
    process.exit(1);
}

const payload = {
    source: "toko_pak_adam_pwa",
    syncKey: process.env.PWA_SYNC_KEY || "",
    action: "inspect_sheet",
    tab: getArg("--tab"),
    range: getArg("--range"),
    includeFormulas: args.includes("--formulas"),
};

const res = await fetch(process.env.GAS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    redirect: "follow",
    body: JSON.stringify(payload),
});

const text = await res.text();
let data;
try {
    data = JSON.parse(text);
} catch {
    console.error(
        `ERROR: Respons bukan JSON (HTTP ${res.status}). Pastikan Apps Script sudah di-deploy ke New version dan akses diset "Anyone".`
    );
    console.error(text.slice(0, 300));
    process.exit(1);
}

console.log(JSON.stringify(data, null, 2));