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

/** Data da matéria. Alguns sites escrevem em português ("qua, 23 dez 2026 16:26:39 -0300"). Sem data confiável devolve null, nunca "agora". */
const MES = { jan: "Jan", fev: "Feb", feb: "Feb", mar: "Mar", abr: "Apr", apr: "Apr", mai: "May", may: "May", jun: "Jun", jul: "Jul", ago: "Aug", aug: "Aug", set: "Sep", sep: "Sep", out: "Oct", oct: "Oct", nov: "Nov", dez: "Dec", dec: "Dec" };
export function quando(s, now = Date.now()) {
  s = String(s || "").trim(); if (!s) return null;
  const m = /(\d{1,2})(?:\s+de\s+|[\s-]+)(\p{L}{3})\p{L}*\.?(?:\s+de\s+|[\s,-]+)(\d{4})(.*)$/iu.exec(s), me = m && MES[m[2].toLowerCase()];
  let d = me ? Date.parse(m[1] + " " + me + " " + m[3] + m[4].replace(/\bBRT\b/, "-0300")) : NaN; if (!Number.isFinite(d)) d = Date.parse(s);
  if (!Number.isFinite(d) || d <= 0 || d > now + 6e5) return null; return Math.min(d, now);
}

export function parse(s, url, max = 40) {
  const atom = !/<(rss|rdf:RDF)[\s>]/i.test(s.slice(0, 3000)), re = atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi, top = s.split(atom ? /<entry[\s>]/i : /<item[\s>]/i)[0];
  const link = (x) => { const ls = x.match(/<(?:atom:)?link\b[^>]*>/gi) || [], l = ls.find((t) => attr(t, "href") && (!attr(t, "rel") || attr(t, "rel") === "alternate")); return l ? attr(l, "href") : text(tag(x, "link")); };
  const site = abs(link(top), url) || new URL(url).origin + "/";
  const items = (s.match(re) || []).slice(0, max).map((x) => {
    const html = tag(x, "content:encoded") || tag(x, "content") || "", sum = tag(x, "description") || tag(x, "summary") || tag(x, "media:description") || html, gid = text(tag(x, "guid") || tag(x, "id"));
    const href = (link(x) ? abs(link(x), url) : "") || (/^https?:/i.test(gid) ? abs(gid, url) : ""), md = (x.match(/<(?:media:content|media:thumbnail|enclosure|itunes:image)\b[^>]*>/gi) || []).find((t) => !/^(audio|video)/i.test(attr(t, "type")) && attr(t, "medium") !== "video" && (attr(t, "url") || attr(t, "href")));
    const im = (cdata(html) + cdata(sum)).match(/<img\b[^>]*>/gi) || [], pic = md ? attr(md, "url") || attr(md, "href") : (im.map((t) => attr(t, "src") || attr(t, "data-src")).find((u) => u && !/^data:|pixel|feedburner|\/1x1|gravatar|emoji/i.test(u)) || "");
    const d = quando(text(tag(x, "pubDate") || tag(x, "published") || tag(x, "dc:date") || tag(x, "updated")));
    return { id: (gid || href).slice(0, 300), title: text(tag(x, "title")).slice(0, 240), link: href, date: d, img: (pic ? abs(pic, url) : "").replace(/^http:/, "https:"), text: text(sum).slice(0, 280), by: text(tag(x, "source") || tag(x, "dc:creator") || tag(tag(x, "author"), "name")).slice(0, 80), from: attr((x.match(/<source\b[^>]*>/i) || [""])[0], "url").replace(/^https?:\/\/(www\.)?/, "").split("/")[0].slice(0, 80) };
  }).filter((i) => i.link && i.title).map((i) => {
    // No Google Notícias o título traz " - Veículo" no fim e o resumo só repete o título.
    if (!/^https:\/\/news\.google\.com\//.test(url)) return i;
    const c = i.title.replace(/\s+-\s+[^-]{2,40}$/, ""); return { ...i, title: c || i.title, text: "" };
  });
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

/** Título, resumo e foto de uma página, para guardar o link e ler depois. */
export async function pagina(u, fetcher, resolve) {
  u = String(u || "").trim().slice(0, 1500); if (!/^https?:\/\//i.test(u)) u = "https://" + u; if (!safe(u)) throw new Error("endereco");
  if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(u)) { const r = await fetcher("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(u), { signal: AbortSignal.timeout(8000), headers: { "User-Agent": UA } }); if (!r.ok) throw new Error("abrir"); const j = await r.json(); return { title: String(j.title || "").slice(0, 240), src: String(j.author_name || "YouTube").slice(0, 80), img: String(j.thumbnail_url || ""), text: "", date: null }; }
  const p = await open(u, fetcher, resolve), ms = p.body.match(/<meta\b[^>]*>/gi) || [], me = (...ns) => { for (const n of ns) { const t = ms.find((x) => (attr(x, "property") || attr(x, "name") || attr(x, "itemprop")).toLowerCase() === n && attr(x, "content")); if (t) return text(attr(t, "content")); } return ""; };
  const d = Date.parse(me("article:published_time", "datepublished", "date")), img = me("og:image:secure_url", "og:image", "twitter:image");
  return { title: (me("og:title", "twitter:title") || text(tag(p.body, "title"))).slice(0, 240), src: (me("og:site_name") || new URL(p.url).hostname.replace(/^www\./, "")).slice(0, 80), img: (img ? abs(img, p.url) : "").replace(/^http:/, "https:"), text: me("og:description", "description", "twitter:description").slice(0, 280), date: Number.isFinite(d) ? Math.min(d, Date.now()) : null };
}

/* ---------- indicações de livros, filmes e séries numa página ----------
   Lê os dados estruturados, títulos, listas, negritos e textos entre aspas, e devolve os nomes prováveis. Quem confere se existe é o app, nos catálogos. */
const NOPE = /^(leia( tamb[eé]m| mais)?|veja( mais| tamb[eé]m)?|confira|saiba mais|compartilh\w*|coment[aá]rios?|sinopse|resumo|conclus[aã]o|introdu[cç][aã]o|sum[aá]rio|[ií]ndice|autora?|editora|p[aá]ginas|g[eê]nero|onde (assistir|comprar|ler)|comprar?|compre|dispon[ií]vel|elenco|dire[cç][aã]o|nota|ano|newsletter|publicidade|continua|mais lidas|relacionad\w*|posts?|categorias?|tags?|sobre( n[oó]s| o autor| a autora)?|contato|menu|in[ií]cio|home|perguntas frequentes|faq|refer[eê]ncias|fontes?|cr[eé]ditos|foto|imagem|amazon|clique|assine|siga|inscreva|kindle|share|related|read more|b[oô]nus|dicas?|instagram|facebook|twitter|whatsapp|pinterest|telegram|tiktok|youtube|netflix|prime video|disney\+?|hbo ?max|max|globoplay|apple tv\+?|cap[ií]tulos?|temporadas?|epis[oó]dios?|usu[aá]rios|imprensa|adorocinema|filtros?|t[ií]tulo original|assistir em streaming|deseja ver|inicial|programa[cç][aã]o|v[ií]deos?|trailers?|not[ií]cias|streaming|televis[aã]o|a[cç][aã]o|aventura|anima[cç][aã]o|com[eé]dias?( dram[aá]tica| rom[aâ]ntica| musical)?|drama|suspense|terror|policial|fantasia|fic[cç][aã]o( cient[ií]fica)?|romance|document[aá]rio|guerra|faroeste|fam[ií]lia|biografia|hist[oó]ri[ac]o?|musical|m[uú]sica|esporte|espionagem|er[oó]tico|thriller|horror|crime|mist[eé]rio)\b[\s:!.]*$/i;
const NT = "(?!\\p{L}+\\s*:)(?:\\p{Lu}\\.(?:\\s?\\p{Lu}\\.)*|\\p{Lu}[\\p{L}'’-]*)", NM = "(?!(?:O|A|Os|As|Um|Uma|The|Parte|Volume|Temporada|Livro|Filme)\\s)" + NT + "(?:\\s+(?:(?:d[aeo]s?|e|van|von|de la|le|di|&)\\s+)?" + NT + "){0,6}";
/** "3. Garota Exemplar, de Gillian Flynn (2012)" vira { t, a, y, n }. */
export function linha(s) {
  let t = String(s || "").replace(/\p{Extended_Pictographic}|\uFE0F|\u20E3/gu, " ").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim(), n = false, a = "", y = null, m;
  t = t.replace(/^(?:[-•*·–—>►▶✔✅]+\s*)+/, "").replace(/^[([]?\d{1,2}:\d{2}(?::\d{2})?[)\]]?\s*[-–—|:]?\s*/, ""); if ((m = /^(?:#|n[ºo°]\.?\s*)?\d{1,3}(?:\s*[.)ºª:–—-]+\s*|\s+(?=["“«]))/i.exec(t)) && m[0].length < t.length) { n = true; t = t.slice(m[0].length); }
  t = t.replace(/^(?:t[ií]tulo|livro|filme|s[eé]rie)\s*:\s*/i, () => { n = true; return ""; }).trim();
  if ((m = /\s*[([](?:[^()[\]]*?\b)?((?:19|20)\d{2})(?:\s*[-–—]\s*(?:\d{4}|presente|atual)?)?[^()[\]]*[)\]]\s*/.exec(t))) { y = +m[1]; const pos = t.slice(m.index + m[0].length), x = new RegExp("^[\\s,–—|-]*(?:de|do|da|por|by)\\s+(" + NM + ")", "u").exec(pos); if (x) a = x[1]; t = m.index > 1 ? t.slice(0, m.index).trim() : pos.trim(); }
  const cru = limpo(t), q = /^["“”«']([^"“”«»]{2,90})["“”»'](.*)$/u.exec(t); let rest = "";
  if (q) { t = q[1]; rest = q[2]; n = true; m = new RegExp("^[\\s,–—(|-]*(?:(?:de|do|da|por|by|escrito por|autora?:)\\s+)?(" + NM + ")", "u").exec(rest); if (m) a = m[1]; }
  else if ((m = new RegExp("^(.{2,90}?)\\s*\\((" + NM + ")\\)", "u").exec(t)) && / /.test(m[2])) { t = m[1]; a = m[2]; }
  else if (n && (m = /^(.{2,60}?)\s+(?:é|foi|traz|conta|narra|mostra|te faz|vai)\s+\S/.exec(t))) return { t: limpo(t), a: "", y, n, alt: { t: limpo(m[1]), a: "" } };
  else if ((m = new RegExp("^(.{2,90}?)(?:\\s*[,–—|(-]\\s*|\\s+)(?:por|by|escrito por|autora?:)\\s+(" + NM + ")", "u").exec(t)) || (m = new RegExp("^(.{2,90}?)\\s*[,–—|-]\\s*(?:de|do|da)\\s+(" + NM + ")", "u").exec(t)) || (m = new RegExp("^(.{2,90}?)\\s+[–—|-]\\s+(" + NM + ")\\s*(?:$|[,(:.])", "u").exec(t))) { t = m[1]; a = m[2]; }
  else if ((m = new RegExp("^(.{4,80}?)\\s+de\\s+(" + NM + ")$", "u").exec(t)) && / /.test(m[2]) && !/^(?:d[aeo]s?|e)$/i.test(m[2].split(" ")[1])) return { t: limpo(t), a: "", y, n, alt: { t: limpo(m[1]), a: m[2] } };
  else if (!a && (m = new RegExp("^([^,]{2,80}),\\s+(" + NM + ")$", "u").exec(t)) && / /.test(m[2])) return { t: limpo(t), a: "", y, n, alt: { t: limpo(m[1]), a: m[2] } };
  return { t: limpo(t), a: limpo(a), y, n, ...(a && !q ? { r: cru } : {}) };
}
const limpo = (s) => String(s || "").replace(/\s*[([](?:netflix|prime video|amazon prime|disney\+?|hbo( max)?|max|globoplay|apple tv\+?|filme|livro|s[eé]rie)[)\]]\s*$/i, "").replace(/^[\s"“”«»'‘’*_:;,.–—|-]+|[\s"“”«»'‘*_:;,–—|-]+$/g, "").replace(/([^.])\.$/, "$1").trim();
const serve = (c) => { const x = c.t; return x.length > 1 && x.length <= 90 && x.split(" ").length <= 14 && /\p{L}/u.test(x) && !NOPE.test(x) && !/[?]$/.test(x) && !/^(os|as|top|\d+)\s+(\d+\s+)?(melhores|livros|filmes|s[eé]ries)\b/i.test(x) && !/^(melhores\s+)?(livros|filmes|s[eé]ries)\s+(de|para|que|sobre|do|da)\b/i.test(x); };
export function indicacoes(html) {
  const G = {}, put = (g, c) => { if (c && serve(c)) (G[g] = G[g] || []).push(c); };
  const plano = !/<\/(p|div|li|h[1-6]|body|span|a|td)>/i.test(html);
  if (plano) { String(html).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).forEach((x) => { const c = linha(x); if (serve(c)) put(c.n || c.a || c.alt || c.y ? "li" : "txt", c); (x.match(/[“"«][^”"»]{2,90}[”"»][^“"«]{0,60}/g) || []).forEach((k) => put("aspas", linha(k))); }); }
  else {
    /* dados estruturados */
    const walk = (o, d) => { if (!o || typeof o !== "object" || d > 8) return; if (Array.isArray(o)) return o.forEach((x) => walk(x, d + 1)); const ty = [].concat(o["@type"] || []).join(" "), au = [].concat(o.author || o.creator || [])[0];
      if (/Book|Movie|TVSeries|TVSeason|CreativeWorkSeries/.test(ty) && o.name) { const c = linha(text(o.name)); return put("ld", { t: c.t, a: limpo(text(typeof au === "string" ? au : au?.name || "")) || c.a, y: +(String(o.datePublished || o.dateCreated || "").match(/\d{4}/) || [])[0] || c.y, n: true }); }
      if (/ListItem/.test(ty) && !o.item?.name && o.name) return put("ldi", { ...linha(text(o.name)), n: true }); if (/ListItem/.test(ty) && typeof o.item?.name === "string" && !/Book|Movie|TV/.test([].concat(o.item["@type"] || []).join(" "))) return put("ldi", { ...linha(text(o.item.name)), n: true });
      if (/BreadcrumbList|SiteNavigation|Organization|Person/.test(ty)) return; Object.values(o).forEach((x) => walk(x, d + 1)); };
    for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1].trim()), 0); } catch { /* bloco ruim */ } }
    let h = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|svg|nav|footer|aside|iframe|template|select|button)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<(header|form)\b[\s\S]*?<\/\1\s*>/gi, (m) => (/<h[2-6]\b/i.test(m) || m.length > 20000 ? m : " "));
    /* Goodreads e Letterboxd têm marcas próprias */
    for (const m of h.matchAll(/<a\b[^>]*class="[^"]*bookTitle[^"]*"[^>]*>([\s\S]*?)<\/a>([\s\S]{0,1500}?)(?=class="[^"]*bookTitle|$)/gi)) { const c = linha(text(m[1])), a = m[2].match(/class="[^"]*authorName[^"]*"[^>]*>([\s\S]*?)<\/a>/i); put("ld", { t: c.t, y: c.y, n: true, a: a ? text(a[1]) : c.a }); }
    for (const m of h.matchAll(/\sdata-(?:item|film)-(?:full-display-)?name="([^"]+)"/gi)) put("ld", { ...linha(decode(m[1])), n: true });
    /* miolo da página: <main>, ou o <article> quando um só tem quase tudo (em listas, cada obra pode ser um <article>) */
    const total = text(h).length, main = /<main\b[^>]*>([\s\S]*)<\/main\s*>/i.exec(h), arts = [...h.matchAll(/<article\b[^>]*>[\s\S]*?<\/article\s*>/gi)].map((m) => m[0]).sort((a, b) => b.length - a.length);
    if (arts[0] && text(arts[0]).length > Math.max(600, total * .5)) h = arts[0]; else if (main && text(main[1]).length > 300) h = main[1];
    const corte = h.search(/<[^>]+(?:id|class)="[^"]*\b(comments|comentarios|relacionad\w*|leia-tambem)\b[^"]*"/i); if (corte > h.length * .5) h = h.slice(0, corte);
    /* blocos iguais têm a mesma classe: a classe separa a lista de verdade das caixas laterais */
    const cl = (at) => (attr(" " + at, "class").split(/\s+/).filter((x) => x && !/\d/.test(x))[0] || ""), OBRA = /\/(?:filmes?|movies?|films?|series?|title|tv|shows?|livros?|books?|dp|gp\/product|works?|obras?|produtos?|products?)[\/-][^"'\s]*[\w-]{2,}/i;
    const heads = [...h.matchAll(/<(h[1-6])\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)];
    heads.forEach((m, i) => { const g = m[1].toLowerCase(), at = m.index + m[0].length, src = h.slice(at, Math.min(at + 6000, heads[i + 1] ? heads[i + 1].index : h.length)), c = linha(text(m[3])), f = text(src).slice(0, 900);
      if (!c.a && !c.alt) { const x = new RegExp("(?:[Aa]utora?(?:\\(a\\))?s?\\s*:|[Ee]scrito por|\\b[Ll]ivro de)\\s*(" + NM + ")", "u").exec(f.slice(0, 500)); if (x) c.a = limpo(x[1]); }
      const yy = !c.y && /(?:ano|lan[cç]amento|estreia)[^:\d]{0,15}:\s*[^\d]{0,12}((?:19|20)\d{2})/i.exec(f); if (yy) c.y = +yy[1];
      const og = /(?:T[ií]tulo original|Original title|Nome original)\s*:?\s*(?:<[^>]+>\s*)+:?\s*([^<]{2,90})/i.exec(src) || /(?:T[ií]tulo original|Nome original)\s*:\s*([^<]{2,90})/i.exec(src); if (og) c.o = limpo(decode(og[1]));
      c.k = OBRA.test((m[3].match(/<a\b[^>]*>/i) || [""])[0]) || !!c.o; put(g + "." + cl(m[2]), c); });
    /* listas e parágrafos; os que guardam um título dentro já foram lidos pelo título */
    for (const m of h.matchAll(/<(li|p|figcaption|td)\b[^>]*>((?:(?!<(?:li|p|td|h[1-6])\b)[\s\S])*?)<\/\1\s*>/gi)) { const g = m[1].toLowerCase(), tx = text(m[2]);
      if (tx.length <= 130) { const c = linha(tx); c.k = OBRA.test((m[2].match(/<a\b[^>]*>/i) || [""])[0]); if (g !== "p" || c.n || (c.a && tx.length <= c.t.length + c.a.length + 16 && !/^(comece|depois|outr[oa]|tamb[eé]m|j[aá]|se|para|em|no|na|com|foto|cena|texto)\b/i.test(tx))) put(g, c); } else if (g === "li") { const c = linha(tx.split(/[:.]\s/)[0]); if (c.a || c.n) put(g, c); }
      (tx.match(/[“"«][^”"»]{2,90}[”"»][^“"«]{0,60}/g) || []).forEach((k) => put("aspas", linha(k))); }
    for (const e of h.matchAll(/<(strong|b|em|i|cite)\b[^>]*>([^<]*(?:<(?!\/?(?:strong|b|em|i|cite)\b)[^>]*>[^<]*)*)<\/\1\s*>(?=([\s\S]{0,160}))/gi)) { const c = linha(text(e[2])); if (!c.a) { const x = new RegExp("^[\\s,–—(|-]*(?:de|do|da|por|by)\\s+(" + NM + ")", "u").exec(text(e[3])); if (x) c.a = limpo(x[1]); } if (!c.y) { const y = /^\s*[([]((?:19|20)\d{2})[)\]]/.exec(text(e[3])); if (y) c.y = +y[1]; } put(/^(strong|b)$/i.test(e[1]) ? "forte" : "ital", c); }
    for (const m of h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) { if (!OBRA.test(attr(m[1], "href"))) continue; const tx = text(m[2]); if (tx && tx.length < 100) put("a." + cl(m[1]), { ...linha(tx), k: true }); }
    for (const m of h.matchAll(/<img\b[^>]*>/gi)) { const al = attr(m[0], "alt").replace(/^(capa|p[oô]ster|cartaz|imagem|foto|cena|cover|poster)\s+((d[aeo]s?|of|for)\s+)?((livro|filme|s[eé]rie)\s+)?/i, ""); if (al && al.length < 90) put("img", linha(al)); }
  }
  /* cada grupo ganha nota: nomes numerados, com autor ou ano valem mais; blocos iguais que levam à página de uma obra também */
  const bom = (c) => !!(c.n || c.a || c.alt || c.y || c.o), peso = { ld: 3, ldi: .9, h1: 0, h2: 1.6, h3: 1.7, h4: 1.5, h5: 1.2, h6: 1, li: 1.1, p: 1.1, forte: 1.1, ital: 1.1, aspas: 1.1, td: 1, a: 1, img: .5, figcaption: .8, txt: .6 };
  const grupos = Object.keys(G).map((k) => { const l = G[k].filter((c, i) => G[k].findIndex((d) => flat(d.t) === flat(c.t)) === i).slice(0, 80), w = peso[k.split(".")[0]] || 0, b = l.filter(bom).length, o = l.filter((c) => c.k).length, n = l.length, pts = w * ((b >= 3 ? Math.min(b, 40) : b * .4) + (o >= 3 ? Math.min(o, 40) * (/^h/.test(k) ? 1.5 : .7) : 0) + (/^h[2-6]\./.test(k) && n >= 5 ? Math.min(n, 30) * .5 : Math.min(n, 10) * .1));
    return { k, pts, l: b >= n * .5 ? l.filter((c) => bom(c) || c.k) : l, forte: b >= 3 || o >= 3 }; }).filter((g) => g.pts > 0 && g.l.length).sort((a, b) => b.pts - a.pts);
  /* o melhor grupo vem primeiro; os seguintes são reserva, para o app tentar se quase nada bater nos catálogos */
  const out = [], tidos = []; for (const g of grupos) { const nomes = g.l.map((c) => flat(c.t)); if (tidos.some((t) => nomes.filter((x) => t.has(x)).length >= nomes.length * .8)) continue; tidos.push(new Set(nomes)); out.push(g.l.map((c) => ({ t: c.t, a: c.a || "", y: c.y || null, certo: g.forte, ...(c.o ? { o: c.o } : {}), ...(c.alt ? { alt: c.alt } : {}), ...(c.r && flat(c.r) !== flat(c.t) ? { r: c.r } : {}) }))); if (out.length >= 5) break; }
  /* sem grupo forte (texto corrido), junta tudo numa lista só */
  if (out.length > 1 && !grupos[0].forte) { const seen = new Set(), all = out.flat().filter((c) => { const f = flat(c.t); return !seen.has(f) && seen.add(f); }).slice(0, 80); return [all]; }
  return out;
}
/** Endereço da próxima página de uma lista, quando existe. */
export function proxima(html, url) {
  const u = new URL(url), at = +(u.searchParams.get("page") || u.searchParams.get("pagina") || u.searchParams.get("p") || (u.pathname.match(/\/(?:page|pagina)\/(\d+)/) || [])[1] || 1) || 1, tags = html.match(/<(?:a|link)\b[^>]*>/gi) || [], rel = tags.find((t) => /\bnext\b/i.test(attr(t, "rel")) && attr(t, "href")), ok = (h) => { const x = abs(h, url); return x && new URL(x).host === u.host && x !== url ? x : ""; };
  if (rel && ok(attr(rel, "href"))) return ok(attr(rel, "href")); const base = u.pathname.replace(/\/(?:page|pagina)\/\d+\/?$/, "").replace(/\/$/, "");
  for (const t of tags) { const x = ok(attr(t, "href")); if (!x) continue; const y = new URL(x), n = +(y.searchParams.get("page") || y.searchParams.get("pagina") || y.searchParams.get("p") || (y.pathname.match(/\/(?:page|pagina)\/(\d+)/) || [])[1] || 0); if (n === at + 1 && y.pathname.replace(/\/(?:page|pagina)\/\d+\/?$/, "").replace(/\/$/, "") === base) return x; }
  /* o AdoroCinema esconde os links das páginas no código */
  if (/(^|\.)adorocinema\.com$/.test(u.hostname) && /\/(melhores|filmes-todos|series-tv|agenda|numero-cinemas)/.test(u.pathname) && /pagination/i.test(html)) { u.searchParams.set("page", String(at + 1)); return u.href; }
  return "";
}
const monta = (x) => { const l = x ? indicacoes(x) : []; return { itens: l[0] || [], mais: l.slice(1) }; };
export async function lista(b, fetcher, resolve) {
  if (b.text) return { title: "", src: "", ...monta(String(b.text).slice(0, 60000)) };
  let u = String(b.url || "").trim().slice(0, 1500); if (!/^https?:\/\//i.test(u)) u = "https://" + u; if (!safe(u)) throw new Error("endereco"); const p = await open(u, fetcher, resolve), host = new URL(p.url).hostname.replace(/^www\./, "");
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) { const m = /"shortDescription":("(?:[^"\\]|\\.)*")/.exec(p.body); let d = ""; try { d = JSON.parse(m[1]); } catch { /* sem descrição */ } return { title: text(tag(p.body, "title")).slice(0, 200), src: "YouTube", ...monta(d) }; }
  const og = (p.body.match(/<meta\b[^>]*>/gi) || []).find((x) => /og:site_name/i.test(x)); return { title: text(tag(p.body, "title")).slice(0, 200), src: (og ? text(attr(og, "content")) : "").slice(0, 60) || host, ...monta(p.body), prox: proxima(p.body, p.url) };
}

/** Canal do YouTube pelo link, pelo @ ou pelo nome. Só vídeos longos (UULF…), sem Shorts nem lives; se o canal não tiver, o RSS normal. */
export async function canal(q, fetcher, resolve) {
  q = String(q || "").trim().slice(0, 300); const F = "https://www.youtube.com/feeds/videos.xml?", tries = []; let m;
  const feed = async (id) => { for (const u of [F + "playlist_id=UULF" + id.slice(2), F + "channel_id=" + id]) { try { const f = await open(u, fetcher, resolve); if (!isFeed(f.body)) continue; const r = parse(f.body, u); if (r.items.length) return { url: u, title: r.items[0].by || r.title, items: r.items }; } catch { /* tenta o outro */ } } return null; };
  const page = async (u) => { const p = await open(u, fetcher, resolve), id = (p.body.match(/feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/) || p.body.match(/"externalId":"(UC[\w-]{22})"/) || [])[1]; return id ? feed(id) : null; };
  if ((m = q.match(/(UC[\w-]{22})/))) return [await feed(m[1])].filter(Boolean);
  if ((m = q.match(/[?&]list=((?:PL|OL)[\w-]{10,60})/))) { const u = F + "playlist_id=" + m[1], f = await open(u, fetcher, resolve), r = parse(f.body, u); return r.items.length ? [{ url: u, title: r.title, items: r.items }] : []; }
  if ((m = q.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|live|embed)\/)([\w-]{11})/))) {
    const r = await fetcher("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + m[1]), { signal: AbortSignal.timeout(8000), headers: { "User-Agent": UA } }); if (!r.ok) return [];
    const a = String((await r.json()).author_url || ""); if (/^https:\/\/www\.youtube\.com\//.test(a)) tries.push(a);
  } else if ((m = q.match(/youtube\.com\/((?:c|user)\/[^/?#\s]+|@[^/?#\s]+)/i))) tries.push("https://www.youtube.com/" + m[1]);
  else if (/^@\S+$/.test(q)) tries.push("https://www.youtube.com/" + encodeURI(q));
  else if (!/[/:]/.test(q)) { const k = flat(q), j = k.replace(/ /g, ""); if (j.length > 1) [j, "canal" + j, j + "oficial", k.replace(/ /g, "-"), k.replace(/ /g, "_")].forEach((h) => tries.push("https://www.youtube.com/@" + h)); }
  const seen = new Set(), out = (await Promise.all([...new Set(tries)].map((u) => page(u).catch(() => null)))).filter((x) => x && !seen.has(x.url) && seen.add(x.url));
  return out.slice(0, 5);
}

// Portais conhecidos e suas editorias. Só aparece na busca o que abrir de verdade na hora.
const G1 = "https://g1.globo.com/rss/g1/", FO = "https://feeds.folha.uol.com.br/", U = "https://rss.uol.com.br/feed/";
const KNOWN = [
  ["g1 globo", "g1.globo.com", [["G1: principais", G1], ["G1: Brasil", G1 + "brasil/"], ["G1: São Paulo", G1 + "sao-paulo/"], ["G1: Mundo", G1 + "mundo/"], ["G1: Política", G1 + "politica/"], ["G1: Economia", G1 + "economia/"], ["G1: Educação", G1 + "educacao/"], ["G1: Tecnologia", G1 + "tecnologia/"], ["G1: Saúde", G1 + "saude/"], ["G1: Pop & Arte", G1 + "pop-arte/"], ["G1: Turismo", G1 + "turismo-e-viagem/"], ["G1: Meio ambiente", G1 + "meio-ambiente/"]]],
  ["ge globo esporte globoesporte", "ge.globo.com", [["ge: esportes", "https://ge.globo.com/rss/ge/"], ["ge: futebol", "https://ge.globo.com/rss/ge/futebol/"]]],
  ["o globo oglobo", "oglobo.globo.com", [["O Globo", "https://oglobo.globo.com/rss/oglobo"]]],
  ["folha de s paulo sao paulo folha", "folha.uol.com.br", [["Folha: em cima da hora", FO + "emcimadahora/rss091.xml"], ["Folha: Cotidiano", FO + "cotidiano/rss091.xml"], ["Folha: Mercado", FO + "mercado/rss091.xml"], ["Folha: Mundo", FO + "mundo/rss091.xml"], ["Folha: Ilustrada", FO + "ilustrada/rss091.xml"], ["Folha: Tec", FO + "tec/rss091.xml"], ["Folha: Ciência", FO + "ciencia/rss091.xml"], ["Folha: Educação", FO + "educacao/rss091.xml"]]],
  ["uol noticias", "uol.com.br", [["UOL Notícias", U + "noticias.xml"], ["UOL Economia", U + "economia.xml"], ["UOL Tecnologia", U + "tecnologia.xml"], ["UOL Cinema", U + "cinema.xml"]]],
  ["estadao estado de s paulo", "estadao.com.br", []], ["cnn brasil", "cnnbrasil.com.br", [["CNN Brasil", "https://www.cnnbrasil.com.br/feed/"]]],
  ["bbc brasil", "bbc.com", [["BBC News Brasil", "https://feeds.bbci.co.uk/portuguese/rss.xml"]]], ["metropoles", "metropoles.com", [["Metrópoles", "https://www.metropoles.com/feed"]]],
  ["agencia brasil ebc", "agenciabrasil.ebc.com.br", [["Agência Brasil: últimas", "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml"], ["Agência Brasil: Educação", "https://agenciabrasil.ebc.com.br/rss/educacao/feed.xml"]]],
  ["r7 record", "r7.com", []], ["terra", "terra.com.br", []], ["ig", "ig.com.br", []], ["band", "band.uol.com.br", []], ["sbt news", "sbtnews.sbt.com.br", []], ["nexo jornal", "nexojornal.com.br", []], ["valor economico", "valor.globo.com", [["Valor Econômico", "https://pox.globo.com/rss/valor"]]],
  ["exame", "exame.com", [["Exame", "https://exame.com/feed/"]]], ["veja", "veja.abril.com.br", [["Veja", "https://veja.abril.com.br/feed"]]], ["superinteressante super", "super.abril.com.br", [["Superinteressante", "https://super.abril.com.br/feed/"]]], ["infomoney", "infomoney.com.br", [["InfoMoney", "https://www.infomoney.com.br/feed/"]]],
  ["tecnoblog", "tecnoblog.net", [["Tecnoblog", "https://tecnoblog.net/feed/"]]], ["canaltech", "canaltech.com.br", [["Canaltech", "https://canaltech.com.br/rss/"]]], ["tecmundo", "tecmundo.com.br", [["TecMundo", "https://rss.tecmundo.com.br/feed"]]], ["olhar digital", "olhardigital.com.br", [["Olhar Digital", "https://olhardigital.com.br/feed/"]]],
  ["omelete", "omelete.com.br", []], ["b9", "b9.com.br", [["B9", "https://www.b9.com.br/feed/"]]], ["abduzeedo design", "abduzeedo.com", [["Abduzeedo", "https://abduzeedo.com/rss.xml"]]], ["dezeen design", "dezeen.com", [["Dezeen", "https://www.dezeen.com/feed/"]]], ["its nice that design", "itsnicethat.com", []], ["creative bloq design", "creativebloq.com", [["Creative Bloq", "https://www.creativebloq.com/feeds.xml"]]], ["smashing magazine design", "smashingmagazine.com", [["Smashing Magazine", "https://www.smashingmagazine.com/feed/"]]], ["design culture", "designculture.com.br", [["Design Culture", "https://designculture.com.br/feed/"]]],
];
const flat = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const gnews = (q) => "https://news.google.com/rss/search?q=" + encodeURIComponent(q) + "&hl=pt-BR&gl=BR&ceid=BR:pt-419";
/** O RSS do Google não traz foto: procura a mesma manchete no RSS do próprio jornal e usa a foto de lá. Nunca atrasa mais de 6 s. */
export async function fotos(items, fetcher, resolve) {
  const alvo = items.slice(0, 16).filter((i) => !i.img && i.from), ws = (t) => new Set(flat(t).split(" ").filter((w) => w.length > 2)), by = {}, jobs = [];
  const quick = (u, o) => fetcher(u, { ...o, signal: AbortSignal.timeout(5000) });
  alvo.forEach((i) => (by[i.from] = by[i.from] || []).push(i));
  const casa = async (u, l) => { try { const f = await open(u, quick, resolve); if (!isFeed(f.body)) return; const r = parse(f.body, f.url, 100).items.filter((x) => x.img).map((x) => ({ x, w: ws(x.title) }));
    l.forEach((i) => { if (i.img) return; const w = ws(i.title); let best = null, bs = 0; r.forEach((y) => { let c = 0; w.forEach((k) => { if (y.w.has(k)) c++; }); const sc = c / Math.max(w.size, y.w.size, 1); if (sc > bs) { bs = sc; best = y.x; } }); if (best && bs >= .7) i.img = best.img; }); } catch { /* sem foto, tudo bem */ } };
  Object.entries(by).slice(0, 10).forEach(([h, l]) => { const k = KNOWN.find(([, d]) => h === d || h.endsWith("." + d)); if (k && k[2].length) k[2].slice(0, 7).forEach(([, u]) => jobs.push(casa(u, l))); else { jobs.push(casa("https://" + h + "/feed/", l)); l.slice(0, 2).forEach((i) => jobs.push(casa("https://" + h + "/?feed=rss2&s=" + encodeURIComponent(i.title), [i]))); } });
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 6000))]); return items;
}
/** Procura sites pelo nome (ou endereço) e devolve só as opções que abrem agora. */
export async function search(q, fetcher, resolve) {
  q = String(q || "").trim().slice(0, 200); const url = /^\S+\.\S{2,}$/.test(q), host = url ? (safe(/^https?:/i.test(q) ? q : "https://" + q)?.hostname || "").replace(/^www\./, "") : "", k = flat(host || q); if (k.length < 2) throw new Error("endereco");
  const pick = KNOWN.filter(([n, h]) => host ? host === h || host.endsWith("." + h) || h.endsWith("." + host) : (" " + n + " ").includes(" " + k + " ") || (" " + k + " ").includes(" " + n.split(" ")[0] + " ") || (k.length > 3 && (n.startsWith(k) || flat(h).replace(/ /g, "").startsWith(k.replace(/ /g, "")))));
  const c = [], seen = new Set(), put = (title, u, more = {}) => { const key = String(u).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""); if (safe(u) && !seen.has(key)) { seen.add(key); c.push({ title, url: u, ...more }); } };
  pick.slice(0, 3).forEach(([, , l]) => l.forEach(([t, u]) => put(t, u, { top: 1 })));
  const jobs = [];
  if (host) jobs.push(find(q, fetcher, resolve).then((r) => put(r.title || host, r.url, { top: 1 })).catch(() => {}));
  // Catálogo aberto de busca do Feedly: devolve os RSS que existem com esse nome.
  jobs.push((async () => { const r = await fetcher("https://cloud.feedly.com/v3/search/feeds?count=20&locale=pt-BR&query=" + encodeURIComponent(host || q), { signal: AbortSignal.timeout(6000), headers: { "User-Agent": UA, Accept: "application/json" } }); if (!r.ok) return; const j = await r.json(); (j.results || []).forEach((x) => { const u = String(x.feedId || "").replace(/^feed\//, ""); if (/^https?:/.test(u)) put(text(x.title).slice(0, 120) || u, u, { subs: +x.subscribers || 0, web: String(x.website || "") }); }); })().catch(() => {}));
  await Promise.all(jobs);
  const hs = [...new Set([host, ...pick.slice(0, 2).map((p) => p[1])].filter(Boolean))].slice(0, 2);
  hs.forEach((h) => put("Tudo de " + h, gnews("site:" + h + " when:7d"), { via: "Google Notícias" }));
  if (!host) put("Notícias sobre “" + q + "”", gnews(q + " when:14d"), { via: "Google Notícias, vários sites" });
  const g = c.filter((x) => x.via), l = [...c.filter((x) => !x.via).slice(0, 22), ...g], out = []; let i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => { while (i < l.length) { const n = i++, x = l[n]; try {
    const f = await open(x.url, (u, o) => fetcher(u, { ...o, signal: AbortSignal.timeout(6000) }), resolve); if (!isFeed(f.body)) continue;
    const p = parse(f.body, f.url), last = Math.max(0, ...p.items.map((y) => y.date || 0)); if (!p.items.length || (last && Date.now() - last > 2 * 365 * 864e5)) continue;
    out.push({ n, title: x.title, url: x.url, host: x.via ? "" : new URL(p.site).hostname.replace(/^www\./, ""), via: x.via || "", subs: x.subs || 0, top: x.top || 0, last, ex: p.items[0].title });
  } catch { /* não abriu: não vira opção */ } } }));
  const old = Date.now() - 45 * 864e5, w = (x) => (x.via ? 0 : x.top ? 4 : 2) + (x.last && x.last < old ? -1.5 : 0);
  return out.sort((a, b) => w(b) - w(a) || (a.top && b.top ? a.n - b.n : b.subs - a.subs) || a.n - b.n).slice(0, 18).map(({ n: _n, top: _t, ...x }) => x);
}

/* ---------- lugares ----------
   Do link que o Google Maps compartilha saem nome, endereço e ponto no mapa. Site, telefone e horário vêm do OpenStreetMap, quando o lugar está lá.
   Photon e Nominatim são serviços abertos: uma consulta por pedido da pessoa, com pausa entre elas e memória curta. */
const RUA = /^(?:r|rua|av|avenida|al|alameda|p[cç]a?|pra[cç]a|tv|travessa|rod|rodovia|estr|estrada|largo|lgo|via|viela|vila|parque|pq|quadra|sqn|sqs|cln|cls|km|ladeira|passagem|beco|marginal|setor|viaduto)\.?\s/i;
const limpa = (x, n) => String(x || "").replace(/\s+/g, " ").trim().slice(0, n || 200);
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null; };
/** "Padaria X, R. Tal, 12 - Bairro, São Paulo - SP" vira nome e endereço. */
export function nomeEnd(t) {
  const x = limpa(t, 500); if (/^(?:r|rua|av|avenida|al|alameda|rod|rodovia|estr|estrada|travessa|tv)\.?\s[^,]+,\s*(?:\d|s\/?n)/i.test(x)) return { name: "", addr: x };
  /* o Google separa com vírgula ou com traço: "Sesc Ipiranga - R. Bom Pastor, 822 - Ipiranga, São Paulo - SP" */
  let best = null; for (const m of x.matchAll(/(?:,\s*|\s[-–]\s)(?=(\S.*))/g)) { const r = m[1], forte = /^(?:r|rua|av|avenida|al|alameda|p[cç]a|pra[cç]a|tv|travessa|rod|rodovia|estr|estrada|largo|lgo|ladeira|viaduto)\.?\s/i.test(r), n = /^[^,]+?(?:,\s*|\s)(?:\d+|s\/?n)\b/i.test(r), v = forte ? (n ? 3 : 2) : RUA.test(r) && n ? 1 : 0; if (v > (best ? best.v : 0)) best = { v, i: m.index, r }; }
  if (best) return { name: x.slice(0, best.i).trim(), addr: best.r };
  const l = x.split(/,\s*/); if (l.length < 2) return { name: x, addr: "" }; let k = l.findIndex((y, z) => z > 0 && (/\d{5}-?\d{3}/.test(y) || /\s-\s[A-Z]{2}$/.test(y))); if (k < 0) k = 1; return { name: l.slice(0, k).join(", "), addr: l.slice(k).join(", ") };
}
const doMaps = (h) => /(^|\.)google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(h) || /^(maps\.app\.goo\.gl|goo\.gl|g\.co|share\.google|maps\.google\.com)$/.test(h);
/** Lê um endereço do Google Maps, sem abrir a página. */
export function lerMaps(u) {
  let x; try { x = new URL(u); } catch { return null; } if (!doMaps(x.hostname)) return null; const o = { name: "", addr: "", lat: null, lon: null }, dec = (v) => { try { return decodeURIComponent(v.replace(/\+/g, " ")); } catch { return v.replace(/\+/g, " "); } };
  const m = /\/maps\/(?:place|search)\/([^/@?]+)/.exec(x.pathname), cru = m ? dec(m[1]) : x.searchParams.get("query") || x.searchParams.get("q") || x.searchParams.get("destination") || x.searchParams.get("daddr") || "";
  const pt = /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/.exec(cru); if (pt) { o.lat = num(pt[1]); o.lon = num(pt[2]); } else if (cru && !/^https?:/i.test(cru)) Object.assign(o, nomeEnd(cru));
  const d = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(u), a = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u), ll = /[?&](?:ll|sll|center)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i.exec(u), c = d || (o.lat == null && (ll || a)); if (c) { o.lat = num(c[1]); o.lon = num(c[2]); }
  return o.name || o.addr || o.lat != null ? o : null;
}
const KINDS = { bar: "Bar", pub: "Bar", biergarten: "Bar", nightclub: "Balada", cafe: "Café", restaurant: "Restaurante", fast_food: "Lanchonete", ice_cream: "Sorveteria", food_court: "Praça de alimentação", library: "Biblioteca", school: "Escola", university: "Universidade", college: "Faculdade", language_school: "Escola de idiomas", coworking_space: "Coworking", coworking: "Coworking", museum: "Museu", theatre: "Teatro", cinema: "Cinema", arts_centre: "Centro cultural", gallery: "Galeria", artwork: "Obra de arte", park: "Parque", garden: "Jardim", nature_reserve: "Parque", viewpoint: "Mirante", attraction: "Atração", zoo: "Zoológico", theme_park: "Parque de diversões", beach: "Praia", books: "Livraria", bakery: "Padaria", mall: "Shopping", supermarket: "Supermercado", hotel: "Hotel", fitness_centre: "Academia", sports_centre: "Centro esportivo", place_of_worship: "Templo", marketplace: "Mercado", pharmacy: "Farmácia", hospital: "Hospital", clinic: "Clínica", station: "Estação" };
const pausa = {}; const vez = async (k) => { const t = Math.max(Date.now(), (pausa[k] || 0) + (k === "photon" ? 250 : 1100)), e = t - Date.now(); pausa[k] = t; if (e > 6000) throw new Error("cheio"); if (e > 0) await new Promise((r) => setTimeout(r, e)); };
const OSM = "LiDesigner/1.0 (https://app.lidesigner.com.br)";
const json = async (u, fetcher) => { const r = await fetcher(u, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": OSM, Referer: "https://app.lidesigner.com.br/", Accept: "application/json", "Accept-Language": "pt-BR,pt;q=0.9" } }); if (!r.ok) throw new Error("http " + r.status); return r.json(); };
const vistos = new Map(); const memo = async (k, f) => { const h = vistos.get(k); if (h && Date.now() - h.t < 36e5) return h.v; const v = await f(); if (vistos.size > 200) vistos.clear(); vistos.set(k, { t: Date.now(), v }); return v; };
/** Busca por nome ou endereço; perto da pessoa primeiro, quando ela deixou usar a localização. */
export async function buscaLugar(b, fetcher) {
  const q = limpa(b.q, 160), lat = num(b.lat), lon = num(b.lon); if (q.length < 2) return [];
  const u = new URL("https://photon.komoot.io/api/"); u.searchParams.set("q", q); u.searchParams.set("limit", "30"); u.searchParams.set("bbox", "-74.1,-33.8,-28.8,5.4"); if (lat != null && lon != null) { u.searchParams.set("lat", String(Math.round(lat * 100) / 100)); u.searchParams.set("lon", String(Math.round(lon * 100) / 100)); }
  const d = await memo(u.href, async () => { await vez("photon"); return json(u.href, fetcher); }), seen = new Set();
  return (d.features || []).filter((f) => String(f.properties?.countrycode || "BR").toUpperCase() === "BR").map((f) => { const p = f.properties || {}, c = f.geometry?.coordinates || [], rua = p.street || (p.osm_key === "highway" ? p.name : ""), end = [[rua, p.housenumber].filter(Boolean).join(", "), p.district || p.locality, [...new Set([p.city || p.county, p.state].filter(Boolean))].join(" - ")].filter(Boolean).join(", ");
    return { name: limpa(p.osm_key === "highway" ? "" : p.name) || rua, addr: limpa(end, 300), lat: num(c[1]), lon: num(c[0]), kind: KINDS[p.osm_value] || "", osm: /^[NWR]$/.test(p.osm_type) && p.osm_id ? p.osm_type + p.osm_id : "" }; })
    .filter((x) => { const k = flat(x.name + "|" + x.addr); return x.name && !seen.has(k) && seen.add(k); }).slice(0, 10);
}
/** Busca completa (Nominatim), só quando a pessoa pede: o serviço não aceita busca a cada letra. O app lê o resultado. */
export async function buscaForte(b, fetcher) {
  const q = limpa(b.q, 160), lat = num(b.lat), lon = num(b.lon); if (q.length < 2) return []; const u = new URL("https://nominatim.openstreetmap.org/search"); Object.entries({ q, format: "jsonv2", limit: "12", countrycodes: "br", addressdetails: "1", extratags: "1", "accept-language": "pt-BR" }).forEach(([k, v]) => u.searchParams.set(k, v));
  if (lat != null && lon != null) u.searchParams.set("viewbox", [lon - .4, lat + .4, lon + .4, lat - .4].map((x) => x.toFixed(2)).join(","));
  const d = await memo(u.href, async () => { await vez("nominatim"); return json(u.href, fetcher); }); return (Array.isArray(d) ? d : []).slice(0, 12);
}
/** Site, telefone e horário de um lugar do OpenStreetMap. */
export async function fichaLugar(osm, fetcher) {
  if (!/^[NWR]\d{1,14}$/.test(osm || "")) return {}; const d = await memo("osm" + osm, async () => { await vez("nominatim"); return json("https://nominatim.openstreetmap.org/lookup?format=jsonv2&extratags=1&addressdetails=1&accept-language=pt-BR&osm_ids=" + osm, fetcher); }), x = d[0]; if (!x) return {};
  const t = x.extratags || {}, a = x.address || {}, site = String(t.website || t["contact:website"] || t.url || "").trim(), cep = a.postcode || "";
  return { site: /^https?:\/\//i.test(site) ? site.slice(0, 500) : /^[\w-]+(\.[\w-]+)+/.test(site) ? "https://" + site.slice(0, 490) : "", tel: limpa(t.phone || t["contact:phone"] || t["contact:whatsapp"], 60), hours: limpa(t.opening_hours, 200), kind: KINDS[x.type] || "", cep };
}
const longe = (a, b) => { const k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k; return Math.hypot(x, y) * 6371; };
export async function lugar(b, fetcher, resolve) {
  const cru = String(b.url || "").slice(0, 3000), m = /https?:\/\/[^\s<>"]+/i.exec(cru); if (!m) throw new Error("endereco"); let u = m[0], o = null, corpo = "", fim = u; const dica = limpa(cru.slice(0, m.index).split(/\r?\n/)[0], 160);
  if (!doMaps((safe(u) || {}).hostname || "")) { /* site comum: nome pelo título da página */ const p = await open(u, fetcher, resolve), og = (n) => { const t = (p.body.match(/<meta\b[^>]*>/gi) || []).find((x) => new RegExp("(?:property|name)=[\"']" + n + "[\"']", "i").test(x)); return t ? limpa(text(attr(t, "content")), 200) : ""; };
    const nome = og("og:site_name") || og("og:title") || limpa(text(tag(p.body, "title")), 120); let addr = "", tel = "", lat = null, lon = null; const walk = (v, d) => { if (!v || typeof v !== "object" || d > 6 || addr) return; if (Array.isArray(v)) return v.forEach((z) => walk(z, d + 1)); const a = v.address; if (a) { addr = typeof a === "string" ? limpa(a, 300) : limpa([a.streetAddress, a.addressLocality, a.addressRegion].filter((z) => typeof z === "string").join(", "), 300); tel = limpa(typeof v.telephone === "string" ? v.telephone : "", 60); lat = num(v.geo?.latitude); lon = num(v.geo?.longitude); } Object.values(v).forEach((z) => walk(z, d + 1)); };
    for (const j of p.body.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(j[1].trim()), 0); } catch { /* bloco ruim */ } }
    return { name: dica || nome, addr, lat, lon, tel, site: p.url.slice(0, 500), maps: "", kind: "", img: "" }; }
  /* segue o link curto até o endereço que traz o lugar escrito */
  for (let i = 0; i < 7; i++) { const x = safe(u); if (!x) throw new Error("endereco"); if (/^consent\./.test(x.hostname) && x.searchParams.get("continue")) { u = x.searchParams.get("continue"); continue; } if (!doMaps(x.hostname)) break; fim = u;
    const l = lerMaps(u); if (l) { o = { ...l, ...(o && o.name && !l.name ? { name: o.name, addr: o.addr } : {}) }; if (o.name) break; }
    if (resolve) { const ips = await resolve(x.hostname); if (ips.some(priv)) throw new Error("endereco"); }
    const r = await fetcher(x.href, { redirect: "manual", signal: AbortSignal.timeout(9000), headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "pt-BR,pt;q=0.9" } });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = abs(r.headers.get("location"), x.href); await r.body?.cancel(); continue; }
    corpo = r.ok ? (await r.text()).slice(0, 900000) : ""; const pr = /https:\/\/(?:www\.)?google\.[a-z.]+\/maps\/place\/[^"'\\\s<>]+/.exec(decode(corpo)); if (pr && !o?.name) { corpo = ""; if (pr[0] !== u) { u = pr[0]; continue; } } break; }
  o = o || { name: "", addr: "", lat: null, lon: null }; if (!o.name && dica && !RUA.test(dica)) o.name = dica; if (!o.name && !o.addr && o.lat == null) throw new Error("lugar");
  /* o que a página do Maps mostra a quem recebe o link: tipo e foto */
  let kind = "", img = ""; try { const p = corpo ? { body: corpo } : await open(fim, fetcher, resolve), og = (n) => { const t = (p.body.match(/<meta\b[^>]*>/gi) || []).find((x) => new RegExp("(?:property|name|itemprop)=[\"']" + n + "[\"']", "i").test(x)); return t ? limpa(attr(t, "content"), 900) : ""; };
    const ti = og("og:title") || og("name"), ds = og("og:description") || og("description"), im = og("og:image") || og("image"); if (/ · /.test(ti)) { const [n, ...e] = ti.split(" · "); if (!o.name) o.name = n; if (!o.addr) o.addr = e.join(" · "); } const k = /^(?:[★☆½\s\d.,()]+·\s*)?([^·★☆]{3,40})$/.exec(ds); if (/[★☆]/.test(ds) && k) kind = limpa(k[1], 40); if (/^https:\/\/lh\d\.googleusercontent\.com\//.test(im)) img = im.slice(0, 700); } catch { /* fica o que o link já trouxe */ }
  /* mesmo lugar no OpenStreetMap: site, telefone, horário e o ponto que faltar */
  let f = {}; try { const cid = (o.addr.match(/([^,\-]+)\s-\s[A-Z]{2}\b/) || [])[1] || "", l = o.name ? await buscaLugar({ q: o.name + (cid ? " " + limpa(cid) : ""), lat: o.lat, lon: o.lon }, fetcher) : [], n = flat(o.name), a = l.find((x) => { const y = flat(x.name), igual = y === n || (y.length > 5 && n.includes(y)) || (n.length > 5 && y.includes(n)); return igual && (o.lat != null ? longe(o, x) < .4 : !!x.addr && flat(o.addr).includes(flat(x.addr.split(",")[0]).replace(/^(rua|r|avenida|av|alameda|al|praca|pc|travessa|tv|rodovia|rod|estrada|estr|largo) /, ""))); });
    if (a) { if (o.lat == null) { o.lat = a.lat; o.lon = a.lon; } if (!o.addr) o.addr = a.addr; kind = kind || a.kind; f = await fichaLugar(a.osm, fetcher); }
    else if (o.lat == null && o.addr) { const g = (await buscaLugar({ q: o.addr.replace(/\s-\s/g, ", ").replace(/,?\s*\d{5}-?\d{3}.*/, "") }, fetcher))[0]; if (g) { o.lat = g.lat; o.lon = g.lon; } } } catch { /* sem o mapa aberto, segue */ }
  return { name: limpa(o.name) || limpa(o.addr.split(",")[0]) || "Lugar", addr: limpa(o.addr, 300), lat: o.lat, lon: o.lon, site: f.site || "", tel: f.tel || "", hours: f.hours || "", kind: kind || f.kind || "", img, maps: m[0].slice(0, 1500) };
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
    if (b.action === "search") { try { return send(200, { options: await search(b.q, fetcher, resolve) }); } catch (e) { return send(200, { error: String(e?.message) === "endereco" ? "nome" : "abrir" }); } }
    if (b.action === "pagina") { try { return send(200, await pagina(b.url, fetcher, resolve)); } catch { return send(200, { error: "abrir" }); } }
    if (b.action === "indicacoes") { try { return send(200, await lista(b, fetcher, resolve)); } catch (e) { return send(200, { error: String(e?.message) === "endereco" ? "endereco" : "abrir" }); } }
    if (b.action === "lugar") { try { return send(200, { lugar: b.osm ? await fichaLugar(String(b.osm), fetcher) : await lugar(b, fetcher, resolve) }); } catch (e) { const m = String(e?.message || ""); return send(200, { error: /^(endereco|lugar)$/.test(m) ? m : "abrir" }); } }
    if (b.action === "lugares") { try { return send(200, b.forte ? { nom: await buscaForte(b, fetcher) } : { list: await buscaLugar(b, fetcher) }); } catch (e) { console.warn("mapa", b.forte ? "nominatim" : "photon", String(e?.message || e).slice(0, 160)); return send(200, { error: "abrir" }); } }
    if (b.action === "canal") { try { return send(200, { canais: await canal(b.q, fetcher, resolve) }); } catch { return send(200, { error: "abrir" }); } }
    if (b.action === "read") {
      const l = [...new Set((Array.isArray(b.feeds) ? b.feeds : []).map(String))].slice(0, 80), out = []; let i = 0;
      await Promise.all(Array.from({ length: 10 }, async () => { while (i < l.length) { const u = l[i++]; try { const f = await open(u, fetcher, resolve); if (!isFeed(f.body)) throw new Error("semrss"); out.push({ url: u, ...parse(f.body, f.url) }); } catch { out.push({ url: u, error: "abrir" }); } } }));
      const g = out.find((f) => /^https:\/\/news\.google\.com\/rss\?/.test(f.url) && f.items); if (g) await fotos(g.items, fetcher, resolve);
      return send(200, { feeds: out });
    }
    return send(400, { error: "acao" });
  };
}
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(createHandler((k) => Deno.env.get(k), fetch, async (h) => { const o = await Promise.allSettled([Deno.resolveDns(h, "A"), Deno.resolveDns(h, "AAAA")]); return o.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); }));
