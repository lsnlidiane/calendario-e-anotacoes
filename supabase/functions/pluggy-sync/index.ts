// LiDesigner — leitura dos bancos pela Pluggy (somente leitura).
//
// - As chaves da Pluggy ficam só nos Secrets do Supabase e nunca vão ao navegador.
// - Só responde à dona: valida o login e compara o e-mail com OWNER_EMAIL.
// - Não grava nada no banco e não faz pagamentos: devolve contas e lançamentos.
//
// Secrets: PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ITEM_IDS (separados
// por vírgula), OWNER_EMAIL e APP_ORIGINS (o mesmo da google-sync).

const API = "https://api.pluggy.ai";

export function createHandler(env, fetcher) {
  const get = (k) => String(env(k) || "").trim();
  return async (req) => {
    const origin = req.headers.get("origin") || "";
    const allowed = get("APP_ORIGINS").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
    const cors = {
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    };
    if (allowed.includes(origin)) cors["Access-Control-Allow-Origin"] = origin;
    const send = (status, body) => new Response(JSON.stringify(body), {
      status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return send(405, { error: "metodo" });
    if (origin && !allowed.includes(origin)) return send(403, { error: "origem" });

    // Quem está chamando?
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return send(401, { error: "login" });
    // Login emprestado a um conector (Claude) traz client_id: não vale aqui.
    try { if (JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).client_id) return send(403, { error: "dona" }); } catch (_) { /* o login é conferido abaixo */ }
    const who = await fetcher(get("SUPABASE_URL") + "/auth/v1/user", {
      headers: { Authorization: "Bearer " + token, apikey: get("SUPABASE_ANON_KEY") || req.headers.get("apikey") || "" },
    });
    if (!who.ok) return send(401, { error: "login" });
    const user = await who.json();
    const owner = get("OWNER_EMAIL").toLowerCase();
    if (!owner) return send(200, { error: "config", missing: ["OWNER_EMAIL"] });
    if (!user.email_confirmed_at || String(user.email || "").toLowerCase() !== owner) return send(403, { error: "dona" });

    const missing = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_ITEM_IDS"].filter((k) => !get(k));
    if (missing.length) return send(200, { error: "config", missing });
    const items = [...new Set(get("PLUGGY_ITEM_IDS").split(/[\s,;]+/).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 10);
    if (!items.length) return send(200, { error: "config", missing: ["PLUGGY_ITEM_IDS"] });

    let body = {};
    try { body = await req.json(); } catch (_) { /* sem corpo */ }
    const day = (ms) => new Date(ms).toISOString().slice(0, 10), now = Date.now();
    const from = /^\d{4}-\d{2}-\d{2}$/.test(body.from || "") && body.from > day(now - 400 * 864e5) ? body.from : day(now - 90 * 864e5);
    const to = day(now + 370 * 864e5);

    try {
      const a = await fetcher(API + "/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: get("PLUGGY_CLIENT_ID"), clientSecret: get("PLUGGY_CLIENT_SECRET") }),
      });
      if (!a.ok) return send(200, { error: a.status === 401 || a.status === 403 || a.status === 400 ? "chaves" : "pluggy" });
      const key = (await a.json()).apiKey;
      const call = async (path) => {
        const r = await fetcher(API + path, { headers: { "X-API-KEY": key } });
        if (!r.ok) throw Object.assign(new Error("pluggy " + r.status), { status: r.status });
        return r.json();
      };
      const banks = await Promise.all(items.map(async (id) => {
        const out = { id, name: "", status: "", expires: null, accounts: [], ok: false };
        try {
          const it = await call("/items/" + id);
          out.name = (it.connector && it.connector.name) || "";
          out.status = it.status || ""; out.expires = it.consentExpiresAt || null; out.updated = it.lastUpdatedAt || it.updatedAt || null;
          const list = (await call("/accounts?itemId=" + id)).results || [];
          for (const c of list) {
            const tx = []; let next = null, page = 0;
            do {
              const p = new URLSearchParams(next ? (String(next).includes("=") ? String(next).split("?").pop() : "cursor=" + encodeURIComponent(next)) : "");
              p.set("accountId", c.id); if (!p.get("dateFrom")) p.set("dateFrom", from); if (!p.get("dateTo")) p.set("dateTo", to);
              const r = await call("/v2/transactions?" + p.toString());
              for (const t of r.results || []) {
                const m = t.creditCardMetadata || {};
                tx.push({ id: t.id, date: t.date, desc: t.description || t.descriptionRaw || "", amount: t.amountInAccountCurrency ?? t.amount,
                  type: t.type, status: t.status, category: t.category || null, n: m.installmentNumber || null, of: m.totalInstallments || null });
              }
              next = r.next || null;
            } while (next && ++page < 20);
            const d = c.creditData || {};
            out.accounts.push({ id: c.id, type: c.type, subtype: c.subtype, name: c.marketingName || c.name || "", balance: c.balance,
              close: d.balanceCloseDate || null, due: d.balanceDueDate || null, complete: !next, tx });
          }
          out.ok = true;
        } catch (e) { out.error = e && e.status ? e.status : "falha"; }
        return out;
      }));
      return send(200, { from, banks });
    } catch (_) { return send(200, { error: "pluggy" }); }
  };
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch));
