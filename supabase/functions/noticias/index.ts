// LiDesigner — leitor de notícias (RSS/Atom). O navegador não pode ler outros sites
// direto; esta função busca o RSS e devolve só título, resumo, imagem e link.
// - Só responde à dona (login conferido + OWNER_EMAIL). Não grava nada.
// - Só abre endereços públicos http/https, com limite de tempo e tamanho.
// Secrets: OWNER_EMAIL e APP_ORIGINS (os mesmos das outras funções).

const UA = "Mozilla/5.0 (compatible; LiDesigner/1.0; +https://app.lidesigner.com.br)";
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
    const r = await fetcher(x.href, { redirect: "manual", signal: AbortSignal.timeout(9000), headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/html;q=0.8, */*;q=0.5", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7" } });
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
export const isFeed = (s) => /<(rss|feed|rdf:RDF)[\s>]/i.test(s.slice(0, 3000));

export function parse(s, url) {
  const atom = !/<(rss|rdf:RDF)[\s>]/i.test(s.slice(0, 3000)), re = atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi, top = s.split(atom ? /<entry[\s>]/i : /<item[\s>]/i)[0];
  const link = (x) => { const ls = x.match(/<(?:atom:)?link\b[^>]*>/gi) || [], l = ls.find((t) => attr(t, "href") && (!attr(t, "rel") || attr(t, "rel") === "alternate")); return l ? attr(l, "href") : text(tag(x, "link")); };
  const site = abs(link(top), url) || new URL(url).origin + "/";
  const items = (s.match(re) || []).slice(0, 40).map((x) => {
    const html = tag(x, "content:encoded") || tag(x, "content") || "", sum = tag(x, "description") || tag(x, "summary") || tag(x, "media:description") || html, gid = text(tag(x, "guid") || tag(x, "id"));
    const href = (link(x) ? abs(link(x), url) : "") || (/^https?:/i.test(gid) ? abs(gid, url) : ""), md = (x.match(/<(?:media:content|media:thumbnail|enclosure|itunes:image)\b[^>]*>/gi) || []).find((t) => !/^(audio|video)/i.test(attr(t, "type")) && attr(t, "medium") !== "video" && (attr(t, "url") || attr(t, "href")));
    const im = (cdata(html) + cdata(sum)).match(/<img\b[^>]*>/gi) || [], pic = md ? attr(md, "url") || attr(md, "href") : (im.map((t) => attr(t, "src") || attr(t, "data-src")).find((u) => u && !/^data:|pixel|feedburner|\/1x1|gravatar|emoji/i.test(u)) || "");
    const d = Date.parse(text(tag(x, "pubDate") || tag(x, "published") || tag(x, "dc:date") || tag(x, "updated")));
    return { id: (gid || href).slice(0, 300), title: text(tag(x, "title")).slice(0, 240), link: href, date: Number.isFinite(d) ? Math.min(d, Date.now()) : null, img: (pic ? abs(pic, url) : "").replace(/^http:/, "https:"), text: text(sum).slice(0, 280), by: text(tag(x, "dc:creator") || tag(tag(x, "author"), "name")).slice(0, 80) };
  }).filter((i) => i.link && i.title);
  return { title: text(tag(top, "title")).slice(0, 120), site, items };
}
/** Acha o RSS a partir do endereço do site. */
async function find(u, fetcher, resolve) {
  u = String(u || "").trim(); if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  if (!safe(u)) throw new Error("endereco");
  const p = await open(u, fetcher, resolve); if (isFeed(p.body)) return { url: p.url, ...parse(p.body, p.url) };
  const l = (p.body.match(/<link\b[^>]*>/gi) || []).filter((t) => /application\/(rss|atom)\+xml/i.test(attr(t, "type"))).map((t) => abs(attr(t, "href"), p.url)).filter((x) => x && !/comments?\/feed|\/comments/i.test(x));
  const o = new URL(p.url), base = p.url.split(/[?#]/)[0].replace(/\/?$/, "/"), name = text(tag(p.body, "title"));
  for (const c of [...new Set([...l, base + "feed/", o.origin + "/feed/", o.origin + "/rss", o.origin + "/rss.xml", o.origin + "/feed.xml", o.origin + "/atom.xml", o.origin + "/index.xml"])].slice(0, 9)) {
    try { const f = await open(c, fetcher, resolve); if (isFeed(f.body)) { const r = parse(f.body, f.url); if (r.items.length || l.includes(c)) return { url: f.url, ...r, title: r.title || name }; } } catch { /* tenta o próximo */ }
  }
  throw new Error("semrss");
}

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
    if (b.action === "find") { try { return send(200, await find(String(b.url || "").slice(0, 600), fetcher, resolve)); } catch (e) { const m = String(e?.message || ""); return send(200, { error: /^(endereco|semrss)$/.test(m) ? m : "abrir" }); } }
    if (b.action === "read") {
      const l = [...new Set((Array.isArray(b.feeds) ? b.feeds : []).map(String))].slice(0, 80), out = []; let i = 0;
      await Promise.all(Array.from({ length: 10 }, async () => { while (i < l.length) { const u = l[i++]; try { const f = await open(u, fetcher, resolve); if (!isFeed(f.body)) throw new Error("semrss"); out.push({ url: u, ...parse(f.body, f.url) }); } catch { out.push({ url: u, error: "abrir" }); } } }));
      return send(200, { feeds: out });
    }
    return send(400, { error: "acao" });
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch, async (h) => { const o = await Promise.allSettled([Deno.resolveDns(h, "A"), Deno.resolveDns(h, "AAAA")]); return o.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); }));
