// LiDesigner — busca de livros por nome ou código de barras (catalogo.js).
// - Só responde à dona e à convidada da conta de casa. Não lê nem grava dados do app.
// Implante com "Verify JWT" desligado: o login é conferido aqui dentro.
// Secrets: OWNER_EMAIL e APP_ORIGINS (os mesmos das outras funções).
// Opcional: GOOGLE_BOOKS_KEY, uma chave do Google só da "Books API". Sem ela, usa os outros catálogos.
import { search } from "../../../catalogo.js";

export function createHandler(env, fetcher) {
  const get = (k) => String(env(k) || "").trim();
  return async (req) => {
    const origin = req.headers.get("origin") || "", allowed = get("APP_ORIGINS").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
    const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
    if (allowed.includes(origin)) cors["Access-Control-Allow-Origin"] = origin;
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return send(405, { error: "metodo" });
    if (origin && !allowed.includes(origin)) return send(403, { error: "origem" });
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!token) return send(401, { error: "login" });
    const who = await fetcher(get("SUPABASE_URL") + "/auth/v1/user", { headers: { Authorization: "Bearer " + token, apikey: get("SUPABASE_ANON_KEY") || req.headers.get("apikey") || "" } });
    if (!who.ok) return send(401, { error: "login" });
    const user = await who.json(), owner = get("OWNER_EMAIL").toLowerCase(), key = get("SUPABASE_SERVICE_ROLE_KEY");
    let ok = !!owner && !!user.email_confirmed_at && String(user.email || "").toLowerCase() === owner;
    if (!ok && key && /^[0-9a-f-]{36}$/i.test(user.id || "")) {
      const r = await fetcher(get("SUPABASE_URL") + "/rest/v1/casa?select=owner_id&active=is.true&member_id=eq." + user.id, { headers: { apikey: key, ...(/^eyJ/.test(key) ? { Authorization: "Bearer " + key } : {}) } });
      ok = r.ok && (await r.json()).length === 1;
    }
    if (!ok) return send(403, { error: "dona" });
    let b = {}; try { b = await req.json(); } catch { /* sem corpo */ }
    return send(200, await search(b.q, { get: fetcher, key: get("GOOGLE_BOOKS_KEY") }));
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch));
