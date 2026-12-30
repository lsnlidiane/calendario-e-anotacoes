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
  return { tmdb: x.id, kind: k === "tv" ? "serie" : "filme", title, orig: cut(x.original_title || x.original_name, 200), year: yr(x.release_date || x.first_air_date), cover: img(x.poster_path), desc: cut(x.overview, 1200), src: x.overview ? "tmdb" : "", lang: x.original_language || "" }; };
const flat = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/* "Netflix Standard with Ads" e "Netflix" são o mesmo lugar */
const places = (l) => { const out = []; for (const p of (l || []).sort((a, b) => a.display_priority - b.display_priority)) { const n = cut(p.provider_name, 60).replace(/\s+(Standard|Basic)?\s*with Ads$/i, "").replace(/\s+Amazon Channel$|\s+Apple TV Channel$/i, "").replace(/^Amazon Prime Video$/i, "Prime Video").replace(/^Disney Plus$/i, "Disney+").replace(/^Apple TV Plus$/i, "Apple TV+").trim(); if (n && !out.includes(n)) out.push(n); } return out.slice(0, 3); };

/* Gostos: cada um vira gênero do TMDB. Séries não têm terror, suspense nem romance como gênero lá; esses vão por palavra-chave (procurada pelo nome). */
const GOSTO = { suspense: [{ g: 53 }, { k: ["thriller", "psychological thriller", "suspense"] }], terror: [{ g: 27, v: 6.3 }, { k: ["horror", "supernatural horror"] }], misterio: [{ g: 9648 }, { g: 9648 }], crime: [{ g: 80 }, { g: 80 }], reais: [{ g: 99, k: ["true crime", "serial killer"], n: 15 }, { g: 99, k: ["true crime", "serial killer"], n: 10 }],
  drama: [{ g: 18 }, { g: 18 }], comedia: [{ g: 35 }, { g: 35 }], romance: [{ g: 10749 }, { k: ["romance", "love"] }], fantasia: [{ g: 14 }, { g: 10765 }], ficcao: [{ g: 878 }, { g: 10765, k: ["space", "dystopia", "time travel", "alien"] }], acao: [{ g: 28 }, { g: 10759 }], aventura: [{ g: 12 }, { g: 10759 }], animacao: [{ g: 16 }, { g: 16 }], familia: [{ g: 10751 }, { g: 10751 }],
  documentario: [{ g: 99, n: 60 }, { g: 99, n: 25 }], historia: [{ g: 36 }, { k: ["period drama", "historical drama"] }], musica: [{ g: 10402 }, { k: ["music", "musician"] }], guerra: [{ g: 10752 }, { g: 10768 }], faroeste: [{ g: 37 }, { g: 37, n: 30 }], novela: [null, { g: 10766, n: 5, v: 6 }], nacional: [{ c: "BR", n: 40 }, { c: "BR", n: 15 }] };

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

  /* sem tradução no cadastro principal, o TMDB devolve o nome original: procura o nome brasileiro nos títulos alternativos */
  const br = async (o) => { if (!o || o.lang === "pt" || !o.orig || flat(o.title) !== flat(o.orig)) return o; const t = o.kind === "serie" ? "tv" : "movie";
    const n = await once(`n:${t}${o.tmdb}`, 864e5, async () => { const j = await tmdb(`/${t}/${o.tmdb}/alternative_titles`), l = (j.titles || j.results || []).filter((x) => x.iso_3166_1 === "BR" && x.title), a = l.find((x) => !x.type) || l[0]; return a ? cut(a.title, 200) : ""; }).catch(() => ""); return n ? { ...o, title: n } : o; };
  const nomes = async (l) => { const a = await Promise.all(l.map((x, i) => (i < 40 ? br(x) : x))); return a.map(({ lang: _l, ...x }) => x); };
  const porImdb = async (c, kind) => { const f = await once("f" + c, 36e5, () => tmdb("/find/" + c, { external_source: "imdb_id" })), t = f.tv_results?.[0], m = f.movie_results?.[0], x = kind === "serie" ? t || m : m || t; return x ? { x, k: x === t ? "serie" : "filme" } : null; };
  async function search(q) { q = cut(q, 120); if (!q) return []; const m = /^(.*\S)\s+\(?((?:19|20)\d{2})\)?$/.exec(q);
    /* duas páginas; quando o nome é de ator ou direção, entram os trabalhos mais conhecidos da pessoa */
    const run = async (s) => { const pg = (n) => tmdb("/search/multi", { query: s, include_adult: "false", region: "BR", page: String(n) }), a = await pg(1), b = a.total_pages > 1 ? await pg(2).catch(() => ({})) : {}, seen = new Set();
      return [...(a.results || []), ...(b.results || [])].flatMap((x) => (x.media_type === "person" ? x.known_for || [] : [x])).map((x) => item(x)).filter((x) => x && !seen.has(x.kind + x.tmdb) && seen.add(x.kind + x.tmdb)); };
    let l = await run(q); if (!l.length && m) l = (await run(m[1])).sort((a, b) => (b.year === +m[2]) - (a.year === +m[2])); return nomes(l.slice(0, 40)); }
  async function details(id, kind) { const t = kind === "serie" ? "tv" : "movie", d = await tmdb(`/${t}/${id}`, { append_to_response: "credits,external_ids,watch/providers" }), o = (await nomes([item(d, t)].filter(Boolean)))[0]; if (!o) throw new Error("tmdb");
    if (!o.desc) { const e = await tmdb(`/${t}/${id}`, { language: "en-US" }).catch(() => ({})); if (e.overview) { o.desc = cut(e.overview, 1200); o.src = "en"; } }
    o.genres = (d.genres || []).slice(0, 4).map((g) => cut(g.name, 40)); o.mins = d.runtime || null; o.imdb = /^tt\d+$/.test(d.external_ids?.imdb_id || "") ? d.external_ids.imdb_id : "";
    o.dir = (t === "tv" ? d.created_by || [] : (d.credits?.crew || []).filter((c) => c.job === "Director")).slice(0, 3).map((c) => cut(c.name, 80)).join(", "); o.cast = (d.credits?.cast || []).slice(0, 4).map((c) => cut(c.name, 80)).join(", ");
    o.where = places(d["watch/providers"]?.results?.BR?.flatrate).join(", ");
    if (t === "tv") { const s = {}, last = d.last_episode_to_air; (d.seasons || []).forEach((x) => { const n = +x.season_number, c = +x.episode_count; if (!(n > 0 && c > 0)) return; if (last && n > last.season_number) return; s[n] = last && n === last.season_number ? Math.min(c, +last.episode_number || c) : c; }); if (Object.keys(s).length) o.seasons = s; }
    return o; }

  const word = (w) => once("k:" + w, 6048e5, async () => ((await tmdb("/search/keyword", { query: w })).results || []).filter((x) => String(x.name).toLowerCase() === w).map((x) => x.id));
  /* uma categoria, num tipo: bem avaliados e conhecidos, com nome em letra latina e cartaz */
  async function byTaste(k, t, page) { const r = GOSTO[k][t === "tv" ? 1 : 0]; if (!r) return []; const q = { sort_by: "popularity.desc", include_adult: "false", "vote_average.gte": String(r.v || 6.8), "vote_count.gte": String(r.n || (t === "tv" ? 120 : 400)), page: String(page) };
    if (r.g) q.with_genres = String(r.g); if (r.c) q.with_origin_country = r.c;
    if (r.k) { const ids = (await Promise.all(r.k.map((w) => word(w).catch(() => [])))).flat(); if (!ids.length) return []; q.with_keywords = ids.join("|"); }
    const no = [...(t === "tv" ? [10763, 10764, 10767] : []), ...(["animacao", "familia"].includes(k) ? [] : [16])]; if (no.length) q.without_genres = no.join(",");
    const run = async (n) => ((await tmdb(`/discover/${t}`, { ...q, page: String(n) })).results || []).map((x) => item(x, t)).filter((x) => x && x.cover && /\p{Script=Latin}/u.test(x.title));
    let l = await run(page); if (!l.length && page > 1) l = await run(1); return (await nomes(l.slice(0, 14))).map((x) => ({ ...x, desc: "", src: "", g: k })); }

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
      if (b.imdb) { const c = String(b.imdb); if (!/^tt\d{6,10}$/.test(c)) return send(400, { error: "id" }); const h = await porImdb(c, b.kind); if (!h) return send(200, { item: null }); return send(200, { item: await once(h.k + h.x.id, 6e5, () => details(h.x.id, h.k)) }); }
      // Vários de uma vez, só o básico: completa a busca com o que veio de outros catálogos.
      if (Array.isArray(b.imdbs)) { const l = b.imdbs.slice(0, 16).filter((x) => /^tt\d{6,10}$/.test(x?.imdb || "")), r = await Promise.all(l.map((x) => porImdb(x.imdb, x.kind).then((h) => (h ? { ...item(h.x, h.k === "serie" ? "tv" : "movie"), imdb: x.imdb } : null)).catch(() => null))); return send(200, { list: await nomes(r.filter((x) => x && x.tmdb)) }); }
      // Filmes e séries em listas separadas, para um não tomar o lugar do outro. Título sem letra latina ainda não tem nome por aqui.
      if (b.alta) return send(200, { list: await once("alta", 36e5, async () => { const r = await Promise.allSettled(["movie", "tv"].map(async (t) => ((await tmdb(`/trending/${t}/week`)).results || []).map((x) => item(x, t)).filter((x) => x && x.cover && /\p{Script=Latin}/u.test(x.title)).slice(0, 18))); const l = r.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); if (!l.length) throw r[0].reason; return nomes(l); }) });
      // Indicações pelas categorias favoritas.
      if (Array.isArray(b.gosto)) { const ks = [...new Set(b.gosto.map(String))].filter((k) => Object.hasOwn(GOSTO, k)).slice(0, 8), pg = Math.min(5, Math.max(1, parseInt(b.pg, 10) || 1)); if (!ks.length) return send(200, { list: [] });
        const r = await Promise.allSettled(ks.flatMap((k) => ["tv", "movie"].map((t) => once(`g:${k}:${t}:${pg}`, 216e5, () => byTaste(k, t, pg))))), l = r.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); if (!l.length && r.some((x) => x.status !== "fulfilled")) throw r.find((x) => x.status !== "fulfilled").reason; return send(200, { list: l }); }
      const q = String(b.q || ""); return send(200, { list: await once("q:" + q.toLowerCase().trim(), 6e5, () => search(q)) });
    } catch (e) { return send(200, { error: e?.message === "chave" ? "chave" : "tmdb" }); }
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch));
