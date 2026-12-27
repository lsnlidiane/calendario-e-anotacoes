/* LiDesigner — catálogo de livros. Usado pelo app e pelas funções da nuvem (livros e mcp).
   Pergunta para vários catálogos ao mesmo tempo e junta as respostas: se um cair, os outros respondem.
   Google Livros (só com a chave GOOGLE_BOOKS_KEY, na nuvem), Apple Livros, Open Library e BrasilAPI (CBL). */
export const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const clean = (s, n) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&#(x?)([0-9a-f]+);/gi, (m, h, c) => { const n = parseInt(c, h ? 16 : 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, n || 300);
const https = (u) => { u = String(u || '').replace(/^http:/, 'https:'); return /^https:\/\//.test(u) ? u : ''; };
const year = (d) => +(String(d || '').match(/\b(1[4-9]|20)\d{2}\b/) || [])[0] || null;
const pages = (n) => (n > 0 && n < 20000 ? Math.round(n) : null);

/** Confere o ISBN e devolve com 13 números; vazio se não for de livro. */
export function isbn13(v) {
  v = String(v || '').replace(/[^\dXx]/g, '').toUpperCase();
  const dv = (s) => (10 - [...s].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10) % 10;
  if (/^97[89]\d{10}$/.test(v)) return dv(v.slice(0, 12)) === +v[12] ? v : '';
  if (/^\d{9}[\dX]$/.test(v) && [...v].reduce((a, c, i) => a + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 === 0) { const b = '978' + v.slice(0, 9); return b + dv(b); }
  return '';
}

async function json(url, get, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 6000);
  try { const r = await get(url, { signal: c.signal }); if (!r.ok) throw new Error('http ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
const google = (j) => (j.items || []).map(({ id, volumeInfo: v = {} }) => ({
  title: clean(v.title), sub: clean(v.subtitle), authors: uniq((v.authors || []).map((a) => clean(a, 120))).slice(0, 6), publisher: clean(v.publisher, 120), year: year(v.publishedDate), pages: pages(v.pageCount),
  isbn: isbn13(((v.industryIdentifiers || []).find((x) => x.type === 'ISBN_13') || (v.industryIdentifiers || [])[0] || {}).identifier),
  cover: https((v.imageLinks || {}).thumbnail).replace('&edge=curl', ''), desc: clean(v.description, 1500), lang: v.language || '', src: 'google', ref: id }));
const apple = (j) => (j.results || []).filter((x) => x.trackName).map((x) => ({
  title: clean(x.trackName), sub: '', authors: String(x.artistName || '').split(/\s*[,&]\s*/).map((a) => clean(a, 120)).filter(Boolean).slice(0, 6), publisher: '', year: null, pages: null, isbn: '',
  cover: https(x.artworkUrl100).replace(/\/\d+x\d+bb/, '/400x600bb'), desc: clean(x.description, 1500), lang: '', src: 'apple', ref: String(x.trackId || '') }));
const open = (j) => (j.docs || []).map((x) => { const e = ((x.editions || {}).docs || [])[0] || {}, c = e.cover_i || x.cover_i; return {
  title: clean(e.title || x.title), sub: clean(e.subtitle), authors: uniq((x.author_name || []).map((a) => clean(a, 120))).slice(0, 6), publisher: '', year: year(x.first_publish_year), pages: pages(x.number_of_pages_median),
  isbn: isbn13((e.isbn || []).find((i) => isbn13(i))), cover: c > 0 ? 'https://covers.openlibrary.org/b/id/' + c + '-L.jpg' : '', desc: '', lang: (e.language || [])[0] || '', src: 'open', ref: x.key || '' }; });
const brasil = (x) => (x && x.title ? [{ title: clean(x.title), sub: clean(x.subtitle), authors: uniq((x.authors || []).map((a) => clean(a, 120))).slice(0, 6), publisher: clean(x.publisher, 120), year: year(x.year), pages: pages(x.page_count), isbn: isbn13(x.isbn), cover: https(x.cover_url), desc: clean(x.synopsis, 1500), lang: 'pt', src: 'brasil', ref: '' }] : []);

const uniq = (l) => l.filter((a, i) => l.findIndex((b) => norm(b) === norm(a)) === i);
const G = 'https://www.googleapis.com/books/v1/volumes?country=BR&printType=books&maxResults=20&key=';
const O = '&lang=pt&fields=key,title,author_name,cover_i,number_of_pages_median,first_publish_year,editions,editions.title,editions.subtitle,editions.cover_i,editions.isbn,editions.language';
const last = (b) => norm(b.authors[0]).split(' ').pop() || '';
const head = (t) => norm(String(t).split(/\s*[:(–—]\s*|\s-\s/)[0]) || norm(t);
/** Mesmo livro: título igual (sem o subtítulo) e mesmo sobrenome, ou um deles sem autor. */
export const same = (a, b) => (a.isbn && a.isbn === b.isbn) || (head(a.title) === head(b.title) && (last(a) === last(b) || !last(a) || !last(b) || b.authors.some((n) => norm(n).split(' ').pop() === last(a))));
const fill = (a, b) => { for (const k of ['sub', 'publisher', 'year', 'pages', 'isbn', 'cover', 'desc']) if (!a[k] && b[k]) a[k] = b[k]; if (!a.authors.length) a.authors = b.authors; return a; };
async function gather(jobs, each) {
  const got = [], r = await Promise.allSettled(each ? jobs.map((p) => p.then((l) => { got.push(...l); each(got); return l; })) : jobs), ok = r.filter((x) => x.status === 'fulfilled');
  return { all: ok.flatMap((x) => x.value), down: !ok.length };
}
/** Procura por nome, autor ou ISBN. Devolve { books, down }: down = nenhum catálogo respondeu. */
export async function search(q, { get, key, max, early } = {}) {
  get = get || ((u, o) => fetch(u, o)); q = String(q || '').trim().slice(0, 200); if (!q) return { books: [], down: false };
  const code = isbn13(q); if (code) return byIsbn(code, { get, key });
  const e = encodeURIComponent(q), jobs = [
    json('https://itunes.apple.com/search?country=BR&media=ebook&limit=25&term=' + e, get).then(apple),
    json('https://openlibrary.org/search.json?limit=20&q=' + e + O, get).then(open)];
  if (key) jobs.push(json(G + key + '&langRestrict=pt&q=' + e, get).then(google), json(G + key + '&q=' + e, get).then(google));
  const w = norm(q).split(' ').filter(Boolean), n = norm(q);
  const pts = (b) => { const t = norm(b.title), s = t + ' ' + norm(b.sub) + ' ' + norm(b.authors.join(' ')), hit = w.filter((x) => s.includes(x)).length / w.length;
    return hit * 10 + (t === n || head(b.title) === n ? 6 : t.startsWith(n) ? 3 : 0) + (b.lang === 'pt' || b.lang === 'pt-BR' || b.lang === 'por' ? 1.5 : 0) + (b.cover ? 1.5 : 0) + (b.src === 'google' ? 1 : 0) + (b.authors.length ? .5 : -2) + (b.authors.some((x) => norm(x) === n) ? 9 : 0) - (b.authors.some((x) => norm(x) === t) ? 4 : 0) - (/\b(resumo|guia de estudo|analise|summary|study guide|sparknotes|box)\b/.test(t) && !/\b(resumo|guia|analise|summary|box)\b/.test(n) ? 4 : 0); };
  const rank = (all) => { const out = [];
  all.filter((b) => b.title).map((b, i) => [pts(b) - i / 1000, b]).filter((x) => x[0] >= 6).sort((a, b) => b[0] - a[0]).forEach(([, b]) => { const o = out.find((x) => same(x, b)); if (o) fill(o, b); else out.push(Object.assign({}, b)); });
    return out.slice(0, max || 20); };
  // Mostra o que o primeiro catálogo trouxe, sem esperar o mais lento.
  const { all, down } = await gather(jobs, early && ((l) => { const r = rank(l); if (r.length) early(r); }));
  return { books: rank(all), down };
}
/** Um livro pelo código de barras. A CBL costuma ter os brasileiros, sem capa: a capa vem dos outros. */
export async function byIsbn(code, { get, key } = {}) {
  get = get || ((u, o) => fetch(u, o)); code = isbn13(code); if (!code) return { books: [], down: false };
  const jobs = [json('https://brasilapi.com.br/api/isbn/v1/' + code, async (u, o) => { const r = await get(u, o); return r.status === 404 ? new Response('{}') : r; }).then(brasil),
    json('https://openlibrary.org/search.json?limit=1&q=isbn:' + code + O, get).then(open)];
  if (key) jobs.push(json(G + key + '&q=isbn:' + code, get).then(google));
  const { all, down } = await gather(jobs); if (!all.length) return { books: [], down };
  const b = Object.assign(all.slice(1).reduce(fill, all[0]), { isbn: code });
  if (!b.cover || !b.desc) { const m = (await search(b.title + ' ' + (b.authors[0] || ''), { get, key, max: 5 })).books.find((x) => same(b, Object.assign({}, x, { isbn: '' }))); if (m) fill(b, m); }
  return { books: [b], down: false };
}

/* ---------- em alta ---------- */
/** Mais vendidos da Apple Livros no Brasil por categoria, com editora. Só em português e sem os de autopublicação muito baratos. */
const pt = (s) => (String(s).match(/(^|\s)(uma|não|você|são|com|dos|das|pelo|pela|seu|sua|mais|em|ao)(?=[\s,.;])/gi) || []).length >= 3;
const lab = (x) => (x && x.label) || '';
const chart = (j) => [].concat((j.feed || {}).entry || []).map((x) => { const a = lab(x['im:artist']), pub = clean(lab(x['im:publisher']), 120), im = [].concat(x['im:image'] || []).pop(); return {
  title: clean(lab(x['im:name'])), sub: clean(lab(x.subtitle)), authors: a.split(/\s*[,&]\s*/).map((n) => clean(n, 120)).filter(Boolean).slice(0, 6), publisher: pub, year: null, pages: null, isbn: '',
  cover: https(lab(im)).replace(/\/\d+x\d+bb\.\w+$/, '/400x600bb.jpg'), desc: clean(lab(x.summary), 900), src: 'apple',
  low: +(((x['im:price'] || {}).attributes || {}).amount || 0) < 3.5 || norm(pub) === norm(a) }; });
export async function tops(genre, { get } = {}) {
  get = get || ((u, o) => fetch(u, o));
  return chart(await json('https://itunes.apple.com/br/rss/toppaidebooks/limit=100/genre=' + (+genre || 38) + '/json', get, 12000)).filter((b) => b.title && b.cover && !b.low && pt(b.desc));
}
/** Livros de uma editora, em português, dos mais novos aos mais antigos (Open Library). */
export async function press(name, { get } = {}) {
  get = get || ((u, o) => fetch(u, o));
  const n = norm(name).replace(/^editora (?=\D)/, ''), j = await json('https://openlibrary.org/search.json?limit=40&sort=new&language=por&q=' + encodeURIComponent('publisher:"' + n + '"') + O, get, 12000);
  return open(j).filter((b) => b.title && b.cover).map((b) => Object.assign(b, { publisher: String(name).slice(0, 120) }));
}
/** Assuntos que não têm lista própria: junta buscas por palavra. */
export async function about(words, { get } = {}) {
  get = get || ((u, o) => fetch(u, o));
  const r = await Promise.allSettled(words.map((w) => json('https://itunes.apple.com/search?country=BR&media=ebook&limit=40&term=' + encodeURIComponent(w), get, 9000).then(apple)));
  if (r.every((x) => x.status !== 'fulfilled')) throw r[0].reason;
  const l = r.map((x) => (x.status === 'fulfilled' ? x.value.filter((b) => b.cover && pt(b.desc)) : [])), out = [];
  for (let i = 0; i < 40; i++) l.forEach((k) => { if (k[i] && !out.some((b) => same(b, k[i]))) out.push(Object.assign(k[i], { desc: k[i].desc.slice(0, 900) })); });
  return out;
}
/** Audiolivros da Apple Livros no Brasil, por nome ou autor. */
export async function audio(q, { get } = {}) {
  get = get || ((u, o) => fetch(u, o)); q = String(q || '').trim().slice(0, 200); if (!q || isbn13(q)) return [];
  const j = await json('https://itunes.apple.com/search?country=BR&media=audiobook&limit=15&term=' + encodeURIComponent(q), get, 7000);
  const w = norm(q).split(' ').filter(Boolean);
  return (j.results || []).filter((x) => x.collectionName).map((x) => ({
    title: clean(x.collectionName), sub: '', authors: String(x.artistName || '').split(/\s*[,&]\s*/).map((a) => clean(a, 120)).filter(Boolean).slice(0, 6), publisher: '', year: year(x.releaseDate), pages: null, isbn: '',
    cover: https(x.artworkUrl100).replace(/\/\d+x\d+bb/, '/400x600bb'), desc: clean(String(x.description || '').replace(/<[^>]+>/g, ' '), 1500), lang: '', src: 'apple-audio', ref: String(x.collectionId || ''), fmt: 'audio' }))
    .filter((b) => { const s = norm(b.title + ' ' + b.authors.join(' ')); return w.every((x) => s.includes(x)); });
}
