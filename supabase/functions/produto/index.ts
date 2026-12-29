// LiDesigner — Lista de compras: lê a página de um produto (link colado) ou procura o produto em mercados
// on-line brasileiros e devolve nome, foto, marca, categoria e preço de hoje. Não grava nada.
// - Só responde à dona (login conferido + OWNER_EMAIL) e à convidada da casa, como as outras funções.
// - Só abre endereços públicos http/https, com limite de tempo e tamanho.
// Secrets: OWNER_EMAIL e APP_ORIGINS (os mesmos das outras funções).

const UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
const MAX = 4e6, NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", atilde: "ã", otilde: "õ", acirc: "â", ecirc: "ê", ocirc: "ô", ccedil: "ç", agrave: "à", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Atilde: "Ã", Otilde: "Õ", Ccedil: "Ç", Agrave: "À", uuml: "ü" };
export const decode = (s) => String(s || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; }
  return NAMED[e] ?? m;
});
const cdata = (s) => { const t = String(s || ""), c = t.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/); return c ? c[1] : decode(t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")); };
export const text = (h) => decode(cdata(h).replace(/<(script|style|figure|figcaption)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const tag = (x, n) => { const m = x.match(new RegExp("<(?:" + n + ")(?:\\s[^>]*)?>([\\s\\S]*?)</(?:" + n + ")\\s*>", "i")); return m ? m[1] : ""; };
const attr = (x, a) => { const m = String(x).match(new RegExp("\\s" + a + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i")); return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : ""; };
const abs = (u, b) => { try { const x = new URL(String(u || "").trim(), b); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };

/** Só endereço público: nada de rede interna, IP privado, porta estranha ou usuário/senha no link. */
export function safe(u) {
  let x; try { x = new URL(u); } catch { return null; }
  const h = x.hostname.toLowerCase().replace(/\.$/, "");
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || (x.port && !["80", "443"].includes(x.port))) return null;
  if (!h.includes(".") || h.includes(":") || /^[\d.]+$/.test(h) || /^0x/.test(h) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|arpa|nip\.io|sslip\.io|localtest\.me)$/.test(h)) return null;
  return x;
}
async function open(u, fetcher, resolve) {
  for (let i = 0; i < 6; i++) {
    const x = safe(u); if (!x) throw new Error("endereco");
    if (resolve) { const ips = await resolve(x.hostname); if (ips.some(priv)) throw new Error("endereco"); }
    const r = await fetcher(x.href, { redirect: "manual", signal: AbortSignal.timeout(9000), headers: { "User-Agent": UA, Accept: "text/html,application/json;q=0.9,*/*;q=0.5", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7" } });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = abs(r.headers.get("location"), x.href); await r.body?.cancel(); continue; }
    if (!r.ok) { await r.body?.cancel(); throw new Error("http " + r.status); }
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; parts.push(value); if (n > MAX) { await rd.cancel(); break; } }
    const b = new Uint8Array(n); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; }
    const head = new TextDecoder("latin1").decode(b.slice(0, 1200)), cs = ((r.headers.get("content-type") || "").match(/charset=["']?([\w-]+)/i) || head.match(/encoding=["']([\w-]+)/i) || head.match(/charset=["']?([\w-]+)/i) || [])[1] || "utf-8";
    let s; try { s = new TextDecoder(cs).decode(b); } catch { s = new TextDecoder().decode(b); }
    return { url: x.href, body: s.replace(/^\uFEFF/, "") };
  }
  throw new Error("redireciona");
}
export function priv(ip) {
  const v = String(ip).toLowerCase().replace(/^::ffff:/, "");
  if (v.includes(":")) return v === "::" || v === "::1" || /^(fc|fd|fe[89ab])/.test(v);
  const [a, b] = v.split(".").map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
}

const num = (v) => { if (v == null) return null; let s = String(v).replace(/[^\d.,]/g, ""); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else s = s.replace(/,/g, ""); const n = parseFloat(s); return Number.isFinite(n) && n > 0 && n < 1e6 ? Math.round(n * 100) / 100 : null; };
const meta = (h, k) => { const re = new RegExp("<meta\\b[^>]*(?:property|name|itemprop)\\s*=\\s*[\"']" + k.replace(/[:.]/g, "\\$&") + "[\"'][^>]*>", "i"), m = h.match(re); return m ? attr(m[0], "content") : ""; };

/** Página de produto: JSON-LD Product, depois Open Graph e microdados. */
export function readProduct(h, url) {
  let p = null;
  for (const m of h.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const all = [], walk = (x) => { if (!x || typeof x !== "object") return; if (Array.isArray(x)) return x.forEach(walk); all.push(x); if (x["@graph"]) walk(x["@graph"]); if (x.mainEntity) walk(x.mainEntity); };
    walk(j); p = all.find((x) => [].concat(x["@type"] || []).some((t) => /^(Product|ProductGroup|IndividualProduct)$/i.test(String(t)))) || p; if (p) break;
  }
  const first = (v) => Array.isArray(v) ? v[0] : v, img = (v) => { v = first(v); return typeof v === "string" ? v : v && (v.url || v.contentUrl) || ""; };
  let price = null, cur = "";
  if (p) { const offs = [].concat(p.offers || []), o = offs.flatMap((x) => x && x.offers ? [].concat(x.offers) : [x]).filter(Boolean); for (const x of o) { const v = num(x.price ?? x.lowPrice ?? (x.priceSpecification && x.priceSpecification.price)); if (v) { price = price == null ? v : Math.min(price, v); cur = x.priceCurrency || cur; } } }
  if (price == null) { price = num(meta(h, "product:price:amount") || meta(h, "og:price:amount") || meta(h, "price")); cur = meta(h, "product:price:currency") || meta(h, "og:price:currency") || cur; }
  if (price == null) { const m = h.match(/itemprop\s*=\s*["']price["'][^>]*content\s*=\s*["']([^"']+)/i); if (m) price = num(m[1]); }
  const name = text((p && p.name) || meta(h, "og:title") || tag(h, "title")).replace(/\s*[|\-–]\s*[^|\-–]{2,40}$/, "").slice(0, 160);
  // tem loja que põe o endereço da página no lugar da foto: aí vale a do Open Graph
  const a = img(p && p.image), og = meta(h, "og:image:secure_url") || meta(h, "og:image") || meta(h, "twitter:image"), foto = (u) => /\.(jpe?g|png|webp|avif|gif)(\W|$)|\/(arquivos|images?|img|media|files|fotos?)\//i.test(u);
  const pic = a && (foto(a) || !og) ? a : og || a;
  const brand = p && p.brand ? text(typeof p.brand === "string" ? p.brand : p.brand.name || "") : "";
  const cat = p && p.category ? text(String(first(p.category))) : "";
  return { name, img: pic ? abs(pic, url).replace(/^http:/, "https:") : "", price, currency: cur || (price ? "BRL" : ""), brand: brand.slice(0, 60), cat: cat.slice(0, 80), store: new URL(url).hostname.replace(/^www\./, "") };
}

/* mercados on-line que usam a vitrine VTEX: busca pública, foto de estúdio (fundo branco) e preço de hoje */
const STORES = [["Carrefour", "https://mercado.carrefour.com.br"], ["Savegnago", "https://www.savegnago.com.br"], ["Pague Menos", "https://www.paguemenos.com.br"]];
async function vtex(q, base, fetcher) {
  const r = await fetcher(base + "/api/catalog_system/pub/products/search?ft=" + encodeURIComponent(q) + "&_from=0&_to=5", { signal: AbortSignal.timeout(7000), headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) return []; let j; try { j = await r.json(); } catch { return []; }
  return (Array.isArray(j) ? j : []).map((p) => { const it = (p.items || [])[0] || {}, sel = (it.sellers || []).find((s) => s.commertialOffer && s.commertialOffer.Price > 0) || (it.sellers || [])[0] || {}, o = sel.commertialOffer || {};
    const im = ((it.images || [])[0] || {}).imageUrl || ""; return { name: String(p.productName || "").slice(0, 160), brand: String(p.brand || "").slice(0, 60), img: im.replace(/^http:/, "https:").replace(/(\/ids\/\d+)(-\d+-\d+)?\//, "$1-400-400/"), price: num(o.Price), ean: it.ean || "", cat: String(((p.categories || [])[0] || "").split("/").filter(Boolean).pop() || "") };
  }).filter((x) => x.name && x.price);
}
const words = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(" ").filter((w) => w.length > 1);
async function search(q, fetcher) {
  q = String(q || "").trim().slice(0, 80); if (q.length < 2) return null;
  const want = words(q);
  for (const [store, base] of STORES) {
    let l = []; try { l = await vtex(q, base, fetcher); } catch { continue; }
    const good = l.filter((x) => { const w = words(x.name); return want.every((a) => w.some((b) => b.startsWith(a) || a.startsWith(b))); });
    const use = good; if (!use.length) continue;
    const ps = use.map((x) => x.price).sort((a, b) => a - b), mid = ps[Math.floor((ps.length - 1) / 2)];
    return { store, price: mid, low: ps[0], high: ps[ps.length - 1], n: ps.length, top: use[0] };
  }
  return { none: true };
}

/* busca "inteligente" das mesmas vitrines: entende erro de digitação e devolve várias opções. Quem decide se bate é o app. */
const SMART: [string, string][] = [["Savegnago", "https://www.savegnago.com.br"], ["Pague Menos", "https://www.paguemenos.com.br"]];
async function smart(q, store, base, fetcher) {
  const r = await fetcher(base + "/_v/api/intelligent-search/product_search/?count=16&page=1&locale=pt-BR&query=" + encodeURIComponent(q), { signal: AbortSignal.timeout(7000), headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) return []; let j; try { j = await r.json(); } catch { return []; }
  return (Array.isArray(j?.products) ? j.products : []).map((p) => { const it = (p.items || [])[0] || {}, o = (((it.sellers || [])[0] || {}).commertialOffer) || {}, im = String(((it.images || [])[0] || {}).imageUrl || "");
    return { name: String(p.productName || "").slice(0, 160), brand: String(p.brand || "").slice(0, 60), img: im.replace(/^http:/, "https:").replace(/(\/ids\/\d+)(-\d+-\d+)?\//, "$1-400-400/"), price: num(o.Price), ean: String(it.ean || ""), store };
  }).filter((x) => x.name && /^https:\/\//.test(x.img));
}
export async function options(q, fetcher) {
  q = String(q || "").trim().slice(0, 80); if (q.length < 3) return [];
  const got = await Promise.all(SMART.map(async ([s, b]) => {
    let l = []; try { l = await smart(q, s, b, fetcher); } catch { /* segue */ }
    if (!l.length) { try { l = (await vtex(q, b, fetcher)).map((x) => ({ name: x.name, brand: x.brand, img: x.img, price: x.price, ean: x.ean, store: s })).filter((x) => /^https:\/\//.test(x.img)); } catch { /* segue */ } }
    return l; }));
  const seen = new Set(); return got.flat().filter((x) => { const k = x.ean || x.name; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30);
}

/** Completa o que está sendo digitado: "pip" vira pipoca, milho pipoca, pipoca yoki… e volta com os produtos de cada termo, intercalados. */
export async function complete(q, kind, fetcher) {
  q = String(q || "").trim().slice(0, 60); if (q.length < 3) return [];
  const [store, base] = SMART[kind === "farmacia" ? 1 : 0], flat = (s) => words(s).join(" "), Q = flat(q); let terms = [];
  try { const r = await fetcher(base + "/_v/api/intelligent-search/autocomplete_suggestions/?locale=pt-BR&query=" + encodeURIComponent(q), { signal: AbortSignal.timeout(4000), headers: { "User-Agent": UA, Accept: "application/json" } });
    if (r.ok) { const j = await r.json(); terms = (Array.isArray(j?.searches) ? j.searches : []).map((x) => String(x.term || "")).filter(Boolean); } } catch { /* segue com o que foi digitado */ }
  const head = terms.filter((x) => flat(x).startsWith(Q)), rest = terms.filter((x) => !flat(x).startsWith(Q) && flat(x).split(" ").some((w) => w.startsWith(Q.split(" ")[0])));
  const use = [...new Set([...head.slice(0, 1), ...rest.slice(0, 1), ...head.slice(1, 3)])].slice(0, 4); if (!use.length) use.push(q);
  const got = await Promise.all(use.map(async (x) => { let l = []; try { l = await smart(x, store, base, fetcher); } catch { /* segue */ } if (!l.length) { try { l = (await vtex(x, base, fetcher)).map((p) => ({ name: p.name, brand: p.brand, img: p.img, price: p.price, ean: p.ean, store })); } catch { /* segue */ } } return l.filter((p) => p.price); }));
  const out = [], seen = new Set(); for (let i = 0; i < 16; i++) for (const l of got) { const p = l[i], k = p && (p.ean || p.name); if (!p || seen.has(k)) continue; seen.add(k); out.push(p); }
  return out.slice(0, 30);
}
/** Loja que só mostra a página depois de uma verificação (Mercado Livre, por exemplo): não insiste nem contorna, só avisa. */
export function wall(f) { return /account-verification|captcha|\/challenge|\/(login|signin)([/?]|$)/i.test(f.url) || (/<title[^>]*>\s*(just a moment|access denied|robot check|attention required|pardon our interruption)/i.test(f.body) && !/ld\+json/i.test(f.body)); }

export function createHandler(env, fetcher, resolve) {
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
    const user = await who.json(), owner = get("OWNER_EMAIL").toLowerCase();
    let ok = !!owner && !!user.email_confirmed_at && String(user.email || "").toLowerCase() === owner;
    // A convidada da conta de casa também lê as próprias notícias.
    const key = get("SUPABASE_SERVICE_ROLE_KEY");
    if (!ok && key && /^[0-9a-f-]{36}$/i.test(user.id || "")) {
      const r = await fetcher(get("SUPABASE_URL") + "/rest/v1/casa?select=owner_id&active=is.true&member_id=eq." + user.id, { headers: { apikey: key, ...(/^eyJ/.test(key) ? { Authorization: "Bearer " + key } : {}) } });
      ok = r.ok && (await r.json()).length === 1;
    }
    if (!ok) return send(403, { error: "dona" });
    let b = {}; try { b = await req.json(); } catch { /* sem corpo */ }
    if (b.action === "link") { try { const f = await open(String(b.url || "").slice(0, 800), fetcher, resolve); if (wall(f)) return send(200, { error: "bloqueio" }); return send(200, readProduct(f.body, f.url)); } catch (e) { return send(200, { error: String(e?.message) === "endereco" ? "endereco" : "abrir" }); } }
    if (b.action === "completa") return send(200, { l: await complete(b.q, b.kind, fetcher) });
    if (b.action === "opcoes") {
      const qs = [...new Set((Array.isArray(b.q) ? b.q : [b.q]).map((s) => String(s || "").trim()).filter(Boolean))].slice(0, 12), out = {}; let i = 0;
      await Promise.all(Array.from({ length: 4 }, async () => { while (i < qs.length) { const q = qs[i++]; try { out[q] = await options(q, fetcher); } catch { out[q] = null; } } }));
      return send(200, { results: out });
    }
    if (b.action === "busca") {
      const qs = [...new Set((Array.isArray(b.q) ? b.q : [b.q]).map((s) => String(s || "").trim()).filter(Boolean))].slice(0, 12), out = {}; let i = 0;
      await Promise.all(Array.from({ length: 4 }, async () => { while (i < qs.length) { const q = qs[i++]; try { out[q] = await search(q, fetcher); } catch { out[q] = null; } } }));
      return send(200, { results: out });
    }
    return send(400, { error: "acao" });
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch, async (h) => { const o = await Promise.allSettled([Deno.resolveDns(h, "A"), Deno.resolveDns(h, "AAAA")]); return o.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); }));
