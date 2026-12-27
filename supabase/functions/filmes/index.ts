// LiDesigner — filmes e séries do TMDB em português: busca, ficha, onde assistir e o que está em alta.
// - Só responde à dona e à convidada da conta de casa. Não lê nem grava dados do app.
// Implante com "Verify JWT" desligado: o login é conferido aqui dentro.
// Secrets: OWNER_EMAIL e APP_ORIGINS (os mesmos das outras funções) e TMDB_KEY (chave gratuita do themoviedb.org).
// Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.
const T = "https://api.themoviedb.org/3";
const yr = (v) => { const n = parseInt(String(v || "").slice(0, 4), 10); return n > 1870 && n < 2200 ? n : null; };
const cut = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
const img = (p) => (/^\/[\w.-]+$/.test(p || "") ? "https://image.tmdb.org/t/p/w342" + p : "");
const item = (x, type) => { const k = type || x.media_type; if (k !== "movie" && k !== "tv") return null; const title = cut(x.title || x.name, 200); if (!title || !x.id) return null;
  return { tmdb: x.id, kind: k === "tv" ? "serie" : "filme", title, orig: cut(x.original_title || x.original_name, 200), year: yr(x.release_date || x.first_air_date), cover: img(x.poster_path), desc: cut(x.overview, 1200), src: x.overview ? "tmdb" : "" }; };
/* "Netflix Standard with Ads" e "Netflix" são o mesmo lugar */
const places = (l) => { const out = []; for (const p of (l || []).sort((a, b) => a.display_priority - b.display_priority)) { const n = cut(p.provider_name, 60).replace(/\s+(Standard|Basic)?\s*with Ads$/i, "").replace(/\s+Amazon Channel$|\s+Apple TV Channel$/i, "").replace(/^Amazon Prime Video$/i, "Prime Video").replace(/^Disney Plus$/i, "Disney+").replace(/^Apple TV Plus$/i, "Apple TV+").trim(); if (n && !out.includes(n)) out.push(n); } return out.slice(0, 3); };

export function createHandler(env, fetcher) {
  const get = (k) => String(env(k) || "").trim(), seen = new Map(), memo = new Map();
  const tmdb = async (path, q = {}) => { const key = get("TMDB_KEY"), v4 = /^eyJ/.test(key), u = new URL(T + path); Object.entries({ language: "pt-BR", ...q, ...(v4 ? {} : { api_key: key }) }).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetcher(u.toString(), { headers: { Accept: "application/json", ...(v4 ? { Authorization: "Bearer " + key } : {}) }, signal: AbortSignal.timeout(8000) }); if (r.status === 401) throw new Error("chave"); if (!r.ok) throw new Error("tmdb"); return r.json(); };
  /* respostas iguais voltam da memória por alguns minutos */
  const once = async (k, ms, f) => { const h = memo.get(k); if (h && h.t > Date.now()) return h.v; const v = await f(); if (memo.size > 300) memo.clear(); memo.set(k, { v, t: Date.now() + ms }); return v; };
  const allowed1 = async (req, token) => { const h = seen.get(token); if (h && h > Date.now()) return 200;
    const who = await fetcher(get("SUPABASE_URL") + "/auth/v1/user", { headers: { Authorization: "Bearer " + token, apikey: get("SUPABASE_ANON_KEY") || req.headers.get("apikey") || "" } }); if (!who.ok) return 401;
    const user = await who.json(), owner = get("OWNER_EMAIL").toLowerCase(), key = get("SUPABASE_SERVICE_ROLE_KEY"); let ok = !!owner && !!user.email_confirmed_at && String(user.email || "").toLowerCase() === owner;
    if (!ok && key && /^[0-9a-f-]{36}$/i.test(user.id || "")) { const r = await fetcher(get("SUPABASE_URL") + "/rest/v1/casa?select=owner_id&active=is.true&member_id=eq." + user.id, { headers: { apikey: key, ...(/^eyJ/.test(key) ? { Authorization: "Bearer " + key } : {}) } }); ok = r.ok && (await r.json()).length === 1; }
    if (!ok) return 403; if (seen.size > 50) seen.clear(); seen.set(token, Date.now() + 3e5); return 200; };

  async function search(q) { q = cut(q, 120); if (!q) return []; const m = /^(.*\S)\s+\(?((?:19|20)\d{2})\)?$/.exec(q), run = async (s) => ((await tmdb("/search/multi", { query: s, include_adult: "false", region: "BR" })).results || []).map((x) => item(x)).filter(Boolean);
    let l = await run(q); if (!l.length && m) l = (await run(m[1])).sort((a, b) => (b.year === +m[2]) - (a.year === +m[2])); return l.slice(0, 20); }
  async function details(id, kind) { const t = kind === "serie" ? "tv" : "movie", d = await tmdb(`/${t}/${id}`, { append_to_response: "credits,external_ids,watch/providers" }), o = item(d, t); if (!o) throw new Error("tmdb");
    if (!o.desc) { const e = await tmdb(`/${t}/${id}`, { language: "en-US" }).catch(() => ({})); if (e.overview) { o.desc = cut(e.overview, 1200); o.src = "en"; } }
    o.genres = (d.genres || []).slice(0, 4).map((g) => cut(g.name, 40)); o.mins = d.runtime || null; o.imdb = /^tt\d+$/.test(d.external_ids?.imdb_id || "") ? d.external_ids.imdb_id : "";
    o.dir = (t === "tv" ? d.created_by || [] : (d.credits?.crew || []).filter((c) => c.job === "Director")).slice(0, 3).map((c) => cut(c.name, 80)).join(", "); o.cast = (d.credits?.cast || []).slice(0, 4).map((c) => cut(c.name, 80)).join(", ");
    o.where = places(d["watch/providers"]?.results?.BR?.flatrate).join(", ");
    if (t === "tv") { const s = {}, last = d.last_episode_to_air; (d.seasons || []).forEach((x) => { const n = +x.season_number, c = +x.episode_count; if (!(n > 0 && c > 0)) return; if (last && n > last.season_number) return; s[n] = last && n === last.season_number ? Math.min(c, +last.episode_number || c) : c; }); if (Object.keys(s).length) o.seasons = s; }
    return o; }

  return async (req) => {
    const origin = req.headers.get("origin") || "", list = get("APP_ORIGINS").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
    const cors = { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400", Vary: "Origin" };
    if (list.includes(origin)) cors["Access-Control-Allow-Origin"] = origin;
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return send(405, { error: "metodo" });
    if (origin && !list.includes(origin)) return send(403, { error: "origem" });
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!token) return send(401, { error: "login" });
    const ok = await allowed1(req, token); if (ok !== 200) return send(ok, { error: ok === 401 ? "login" : "dona" });
    if (!get("TMDB_KEY")) return send(200, { error: "config" });
    let b = {}; try { b = await req.json(); } catch { /* sem corpo */ }
    try {
      if (b.id) { const id = parseInt(b.id, 10), k = b.kind === "serie" ? "serie" : "filme"; if (!(id > 0)) return send(400, { error: "id" }); return send(200, { item: await once(k + id, 6e5, () => details(id, k)) }); }
      // Itens guardados antes do TMDB: acha pelo código do IMDb.
      if (b.imdb) { const c = String(b.imdb); if (!/^tt\d{6,10}$/.test(c)) return send(400, { error: "id" }); const f = await once("f" + c, 36e5, () => tmdb("/find/" + c, { external_source: "imdb_id" })), t = f.tv_results?.[0], m = f.movie_results?.[0], x = b.kind === "serie" ? t || m : m || t; if (!x) return send(200, { item: null }); const k = x === t ? "serie" : "filme"; return send(200, { item: await once(k + x.id, 6e5, () => details(x.id, k)) }); }
      // Filmes e séries em listas separadas, para um não tomar o lugar do outro. Título sem letra latina ainda não tem nome por aqui.
      if (b.alta) return send(200, { list: await once("alta", 36e5, async () => { const r = await Promise.allSettled(["movie", "tv"].map(async (t) => ((await tmdb(`/trending/${t}/week`)).results || []).map((x) => item(x, t)).filter((x) => x && x.cover && /\p{Script=Latin}/u.test(x.title)).slice(0, 18))); const l = r.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); if (!l.length) throw r[0].reason; return l; }) });
      const q = String(b.q || ""); return send(200, { list: await once("q:" + q.toLowerCase().trim(), 6e5, () => search(q)) });
    } catch (e) { return send(200, { error: e?.message === "chave" ? "chave" : "tmdb" }); }
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch));
