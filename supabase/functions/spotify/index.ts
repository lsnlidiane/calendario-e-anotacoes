// LiDesigner — liga a conta do Spotify da pessoa ao Foco (autorização com PKCE, sem senha nem chave secreta).
// O acesso longo fica só em public.spotify_links; o app recebe um passe curto, de 1 hora.
// Secrets: APP_ORIGINS e OWNER_EMAIL (os mesmos das outras funções). E SPOTIFY_CLIENT_ID, o Client ID do app criado em developer.spotify.com.
const SCOPES = "user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative";
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rnd = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));

export function createHandler(env, fetcher) {
  const get = (k) => String(env(k) || "").trim(), client = get("SPOTIFY_CLIENT_ID"), base = () => get("SUPABASE_URL"), back = () => base() + "/functions/v1/spotify";
  const apps = () => get("APP_ORIGINS").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  const db = (path, o = {}) => { const key = get("SUPABASE_SERVICE_ROLE_KEY"); return fetcher(base() + "/rest/v1/spotify_links" + path, { ...o, headers: { apikey: key, ...(/^eyJ/.test(key) ? { Authorization: "Bearer " + key } : {}), "Content-Type": "application/json", ...(o.headers || {}) } }); };
  const save = async (id, v) => { const r = await db("?on_conflict=owner_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ owner_id: id, ...v, updated_at: new Date().toISOString() }) }); if (!r.ok) throw new Error("banco"); };
  const row = async (q) => { const r = await db("?select=*&" + q); if (!r.ok) throw new Error("banco"); return (await r.json())[0]; };
  const token = async (p) => { const r = await fetcher("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: client, ...p }).toString() }); const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) { const e = new Error("spotify"); e.gone = j.error === "invalid_grant"; e.client = j.error === "invalid_client"; throw e; } return j; };
  const until = (j) => new Date(Date.now() + (Math.max(120, +j.expires_in || 3600) - 60) * 1000).toISOString();

  return async (req) => {
    const origin = req.headers.get("origin") || "", allowed = apps(), url = new URL(req.url);
    // Volta do Spotify: quem prova de quem é o pedido é o código de estado, usado uma vez e válido por 10 minutos.
    if (req.method === "GET") {
      const go = (r) => new Response(null, { status: 302, headers: { Location: allowed[0] + "/index.html?spotify=" + r + "#v=foco", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      const st = url.searchParams.get("state") || "", code = url.searchParams.get("code") || "";
      if (!/^[\w-]{20,80}$/.test(st)) return go("erro");
      try {
        const x = await row("state=eq." + st); if (!x || Date.now() - Date.parse(x.state_at) > 6e5) return go("erro");
        await save(x.owner_id, { state: null, verifier: null, state_at: null });
        if (!code) return go("nao");
        const j = await token({ grant_type: "authorization_code", code, redirect_uri: back(), code_verifier: x.verifier });
        await save(x.owner_id, { refresh: j.refresh_token, access: j.access_token, expires_at: until(j) }); return go("ok");
      } catch { return go("erro"); }
    }
    const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
    if (allowed.includes(origin)) cors["Access-Control-Allow-Origin"] = origin;
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return send(405, { error: "metodo" });
    if (!allowed.includes(origin)) return send(403, { error: "origem" });
    const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!t) return send(401, { error: "login" });
    const who = await fetcher(base() + "/auth/v1/user", { headers: { Authorization: "Bearer " + t, apikey: get("SUPABASE_ANON_KEY") || req.headers.get("apikey") || "" } }); if (!who.ok) return send(401, { error: "login" });
    const user = await who.json(); if (!/^[0-9a-f-]{36}$/i.test(user.id || "") || !user.email_confirmed_at || String(user.email || "").toLowerCase() !== get("OWNER_EMAIL").toLowerCase()) return send(403, { error: "dona" });
    let b = {}; try { b = await req.json(); } catch { /* sem corpo */ }
    if (!client) return send(200, { error: "config" });
    try {
      if (b.action === "start") {
        // Um pedido falso mostra se o Client ID existe, antes de mandar a pessoa para o Spotify.
        try { await token({ grant_type: "refresh_token", refresh_token: "teste" }); } catch (e) { if (e.client) return send(200, { error: "cliente" }); }
        const v = rnd(64), st = rnd(32), ch = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
        await save(user.id, { state: st, verifier: v, state_at: new Date().toISOString() });
        return send(200, { url: "https://accounts.spotify.com/authorize?" + new URLSearchParams({ client_id: client, response_type: "code", redirect_uri: back(), scope: SCOPES, state: st, code_challenge_method: "S256", code_challenge: ch }) });
      }
      if (b.action === "off") { const r = await db("?owner_id=eq." + user.id, { method: "DELETE" }); return send(r.ok ? 200 : 500, r.ok ? { ok: true } : { error: "banco" }); }
      if (b.action === "token") {
        const x = await row("owner_id=eq." + user.id); if (!x || !x.refresh) return send(200, { linked: false });
        if (x.access && Date.parse(x.expires_at) > Date.now() + 6e4) return send(200, { linked: true, token: x.access, exp: Date.parse(x.expires_at) });
        try { const j = await token({ grant_type: "refresh_token", refresh_token: x.refresh }), e = until(j); await save(user.id, { access: j.access_token, expires_at: e, ...(j.refresh_token ? { refresh: j.refresh_token } : {}) }); return send(200, { linked: true, token: j.access_token, exp: Date.parse(e) }); }
        catch (e) { if (!e.gone) throw e; await save(user.id, { refresh: null, access: null, expires_at: null }); return send(200, { linked: false }); }
      }
      return send(400, { error: "acao" });
    } catch (e) { return send(200, { error: String(e?.message) === "banco" ? "banco" : "spotify" }); }
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch));
