// LiDesigner — sincronização Google Calendar/Tasks no servidor.
//
// Segurança:
// - O navegador entrega apenas um código OAuth de uso único (GIS popup).
// - Client secret, refresh token e access token nunca voltam ao navegador.
// - Tokens ficam criptografados com AES-GCM em tabela sem acesso do cliente.
// - A função valida o JWT do Supabase em toda ação do usuário; o cron usa
//   HMAC (preferido) ou um segredo próprio, nunca a service role na fila.
//
// O arquivo usa sintaxe JavaScript válida em TypeScript/Deno para também ser
// importável pelos testes locais em Node, sem dependências externas.

const CAL = "https://www.googleapis.com/calendar/v3";
const TASKS = "https://tasks.googleapis.com/tasks/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/tasks",
];

function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function sleepDefault(ms) { return new Promise((res) => setTimeout(res, ms)); }
function iso(ms) { return new Date(ms).toISOString(); }
function addDaysStr(ds, n) {
  const d = new Date(ds + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function normKey(v) {
  return String(v == null ? "" : v).trim().toLowerCase().replace(/\s+/g, " ");
}
function hashText(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return String(h);
}
function googleHash(x, kind) {
  // calendarId/listId fora do hash: cópia local pode guardar placeholder
  // ("cal-padrao") e o snapshot o id real do Google; incluir gerava
  // "edição local" eterna e update a cada rodada. Formatos normalizados
  // (segundos/fuso/status) pelo mesmo motivo.
  const parts = kind === "task"
    ? [x.title || "", x.notes || "", String(x.due || x.date || "").slice(0, 10),
       x.time || "", (x.status === "completed" || x.done) ? "completed" : "needsAction"]
    : [x.title || "", String(x.startAt || "").slice(0, 16),
       String(x.endAt || "").slice(0, 16), x.allDay ? "1" : "0",
       x.description || "", x.location || ""];
  return hashText(parts.join("|"));
}
function googleHashMatches(x, kind) {
  if (!x || !x._googleHash) return false;
  if (googleHash(x, kind) === x._googleHash) return true;
  // Aceita hash gravado pela fórmula antiga (com calendarId/listId) uma
  // vez, para não contar pendência fantasma após o deploy desta correção.
  const legacy = kind === "task"
    ? [x.title || "", x.notes || "", x.due || "", x.time || "", x.status || "", x.listId || ""]
    : [x.title || "", x.startAt || "", x.endAt || "", x.allDay ? "1" : "0",
       x.description || "", x.location || "", x.calendarId || ""];
  return hashText(legacy.join("|")) === x._googleHash;
}
// Hash canônico do estado p/ decidir se settings precisa gravar: ignora
// voláteis de sincronização e ordem de linhas com id.
const VOLATILE_STATE_KEYS = new Set(["_cloudUpdatedAt", "_googleSyncedAt",
  "_googleSync", "_googleSyncPausedUntil", "exportedAt", "_googleUpdatedAt",
  "_googleSentAt", "_googleUploadStartedAt", "_googleAttempts",
  "_googleLastError", "_googleNextAttemptAt", "_googleDeleteConfirmedAt"]);
function canonicalStateValue(v) {
  if (Array.isArray(v)) {
    const arr = v.map(canonicalStateValue);
    if (arr.length > 1 && arr.every((x) => x && typeof x === "object" &&
        !Array.isArray(x) && (x.id != null || x.googleId || x._clientMutationId))) {
      arr.sort((a, b) => {
        const ka = String(a.id != null ? a.id : (a.googleId || a._clientMutationId));
        const kb = String(b.id != null ? b.id : (b.googleId || b._clientMutationId));
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
    }
    return arr;
  }
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (VOLATILE_STATE_KEYS.has(k) || v[k] === undefined) continue;
      const cv = canonicalStateValue(v[k]);
      if (Array.isArray(cv) && !cv.length) continue;
      if (cv && typeof cv === "object" && !Object.keys(cv).length) continue;
      out[k] = cv;
    }
    return out;
  }
  return v;
}
function canonicalStateHash(state) {
  const str = JSON.stringify(canonicalStateValue(state || {}));
  let h1 = 0x811c9dc5, h2 = 5381;
  for (let i = 0; i < str.length; i++) {
    h1 = Math.imul(h1 ^ str.charCodeAt(i), 0x01000193) >>> 0;
    h2 = ((h2 << 5) + h2 + str.charCodeAt(i)) >>> 0;
  }
  return str.length + ":" + h1.toString(36) + ":" + h2.toString(36);
}
function isMirrorRow(x) {
  return !!(x && !x.googleId &&
    (x._mirror || /^(ev|task|gtask)-\d+$/.test(String(x.id)) || x.source === "google"));
}
function isEligibleCreate(x) {
  return !!(x && !x.googleId && !x.deletedAt && !isMirrorRow(x) &&
    x._origin === "local-create" && x._clientMutationId &&
    (x._googleUpload === "pending" || x._googleUpload === "sending"));
}
function isDeleteConfirmed(x) {
  return !!(x && x.deletedAt && x._googleDeleteConfirmedAt);
}
// Pendência gravada no estado (pendingDeletes/pendingCount de versões
// antigas) é stale: pendência real é só outbox não-done + desired atual.
// Limpa sempre que o estado passa pelo servidor, sem gerar escrita nova
// (_googleSync é volátil no hash canônico).
function stripStaleSyncMeta(state) {
  if (!state || typeof state !== "object") return state;
  for (const k of ["pendingDeletes", "pendingCount", "pendingItems", "pending"]) {
    delete state[k];
    if (state._googleSync) delete state._googleSync[k];
  }
  return state;
}
// Tombstone que ENTROU nesta rodada (seen) e já não está no outbox não-done:
// exclusão done ou item já gone no Google. Confirma em vez de gerar desired
// eterno. O que foi apagado enquanto a rodada corria não estava em `seen`:
// nunca foi pedido ao Google, fica pendente e sai na próxima. Antes era dado
// por apagado sem ter ido (apagar vários eventos seguidos só tirava o primeiro).
function reconcileFinalDeletes(state, pendingItems, now, seen) {
  let changed = false;
  for (const [key, kind] of [["tasks", "task"], ["events", "event"]]) {
    for (const row of state[key] || []) {
      if (!row.deletedAt || !row.googleId || isDeleteConfirmed(row)) continue;
      if (!seen || !seen.has(kind + ":" + row.googleId)) continue;
      const inOutbox = (pendingItems || []).some((i) => i.kind === kind &&
        ((i.localId && String(i.localId) === String(row.id)) ||
         (i.googleId && i.googleId === row.googleId) ||
         (i.operation === "delete" && i.title && row.title && i.title === row.title)));
      if (!inOutbox) {
        row._googleDeleteConfirmedAt = now || Date.now();
        row._googleUpload = "deleted";
        changed = true;
      }
    }
  }
  return changed;
}
function isHeldRow(x) {
  return !!(x && !x.googleId && !x.deletedAt && !isMirrorRow(x) && !isEligibleCreate(x));
}
function classifyError(err) {
  const code = Number(err && (err.code || err.status) || 0);
  const msg = String(err && err.message || err || "");
  if (err && err.insufficientScopes) return "insufficient_scopes";
  if (code === 401) return "token_expired";
  if (code === 410) return "sync_token_expired";
  if (code === 429 || (code === 403 && /rate|quota|limit/i.test(msg))) return "rate_limit";
  if (code === 408 || code >= 500) return "transient";
  if (!code && /fetch|network|offline|timeout|aborted|connection/i.test(msg)) return "transient";
  if (code === 404) return "not_found";
  if (code === 400 || code === 403 || code === 409 || code === 422) return "permanent";
  return code ? "permanent" : "transient";
}
function isTransient(err) {
  return ["transient", "rate_limit", "token_expired", "sync_token_expired"]
    .includes(classifyError(err));
}
const MAX_BACKOFF_MS = 60 * 60 * 1000; // teto de 1h p/ backoff e Retry-After
const HELD_RETRY_MS = 24 * 60 * 60 * 1000; // held volta a tentar em 1 dia
function backoffMs(attempt, retryAfterMs, base) {
  const exp = Math.min(MAX_BACKOFF_MS,
    (base || 30000) * Math.pow(2, Math.max(0, attempt - 1)));
  const jitter = Math.floor(Math.random() * Math.min(5000, exp * 0.15));
  // Retry-After absurdo (ex.: ano) nunca prende a fila: teto de 1h no total.
  const retryAfter = Math.min(MAX_BACKOFF_MS, Math.max(0, retryAfterMs || 0));
  return Math.min(MAX_BACKOFF_MS, Math.max(retryAfter, exp + jitter));
}
// Decide o next_attempt_at ao reenfileirar um item já existente com o mesmo
// payload. Backoff legítimo é respeitado (pending até 1h, held até 1 dia),
// mas um prazo absurdamente futuro (legado, ex.: +365 dias) é resetado para
// agora, senão nem o cron nem o "sincronizar agora" pegam o item. Sincronização
// manual (force) reativa held na hora; a trava anti-fantasma continua no
// processOutbox, que confere adoção exata/ambígua antes de qualquer POST.
function clampedNextAttemptAt(existing, nowMs, force) {
  const t = existing && existing.next_attempt_at
    ? Date.parse(existing.next_attempt_at) : NaN;
  if (!Number.isFinite(t)) return iso(nowMs);
  if (existing.status === "held") {
    if (force) return iso(nowMs);
    return t <= nowMs + HELD_RETRY_MS ? existing.next_attempt_at : iso(nowMs);
  }
  return t <= nowMs + MAX_BACKOFF_MS ? existing.next_attempt_at : iso(nowMs);
}
function safeErrorCode(err) { return classifyError(err); }
// Detalhe seguro p/ diagnóstico: tipo + status + reason + mensagem do Google,
// sem token, e-mail ou payload. Cabe em last_error_code (text).
function safeErrorDetail(err) {
  const kind = err && err.code === "held" ? "held" : classifyError(err);
  const status = Number(err && (err.googleStatus || err.code)) || 0;
  const reason = String(err && err.googleReason || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60);
  const msg = String(err && err.googleMessage || "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "[email]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/[\r\n\t]+/g, " ").trim().slice(0, 160);
  return [kind, status || "", reason, msg].filter(Boolean).join(":").slice(0, 260);
}
// Calendário gravável: owner/writer. Feriados/assinados são reader/freeBusyReader
// e POST neles volta 403 permanente — causa provável de evento comum retido.
function isWritableCalendar(c) {
  if (!c) return false;
  if (c.writable != null) return !!c.writable;
  return !c.accessRole || c.accessRole === "owner" || c.accessRole === "writer";
}
function writableCalendarId(calendars, wantedId) {
  const list = Array.isArray(calendars) ? calendars : [];
  const wanted = list.find((c) => c.id === wantedId);
  if (wanted && isWritableCalendar(wanted)) return wanted.id;
  const primary = list.find((c) => c.primary && isWritableCalendar(c));
  if (primary) return primary.id;
  const any = list.find((c) => isWritableCalendar(c));
  return any ? any.id : null;
}

function bytesToBase64(bytes) {
  let s = "";
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s);
}
function base64ToBytes(s) {
  const bin = atob(String(s || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function encryptionKey(env) {
  const raw = env.GOOGLE_TOKEN_ENCRYPTION_KEY || "";
  let bytes;
  try { bytes = base64ToBytes(raw); } catch (_) { bytes = new Uint8Array(); }
  if (bytes.length !== 32) {
    const e = new Error("server_not_configured");
    e.code = "server_not_configured";
    throw e;
  }
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptSecret(env, ownerId, plaintext) {
  const key = await encryptionKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(String(plaintext));
  const aad = new TextEncoder().encode(String(ownerId));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, data);
  return { ciphertext: bytesToBase64(new Uint8Array(cipher)), iv: bytesToBase64(iv) };
}
async function decryptSecret(env, ownerId, ciphertext, iv) {
  const key = await encryptionKey(env);
  const aad = new TextEncoder().encode(String(ownerId));
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(iv), additionalData: aad },
    key,
    base64ToBytes(ciphertext),
  );
  return new TextDecoder().decode(plain);
}
function decodeJwtPayload(jwt) {
  try {
    const part = String(jwt || "").split(".")[1] || "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - part.length % 4) % 4);
    return JSON.parse(new TextDecoder().decode(base64ToBytes(b64)));
  } catch (_) { return null; }
}
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i % Math.max(1, a.length)) || 0) ^
    (b.charCodeAt(i % Math.max(1, b.length)) || 0);
  return diff === 0 && a.length > 0;
}

function parseKeyMap(v) {
  if (!v) return null;
  try {
    const j = JSON.parse(v);
    return j && typeof j === "object" ? (j.default || Object.values(j)[0] || null) : null;
  } catch (_) { return v; }
}
function makeContext(deps) {
  deps = deps || {};
  const env = deps.env || (typeof Deno !== "undefined" ? Object.fromEntries(
    ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS",
     "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS", "GOOGLE_CLIENT_ID",
     "GOOGLE_CLIENT_SECRET", "GOOGLE_TOKEN_ENCRYPTION_KEY", "CRON_SECRET",
     "APP_ORIGINS", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"].map((k) => [k, Deno.env.get(k) || ""]),
  ) : {});
  return {
    env,
    fetch: deps.fetch || fetch,
    now: deps.now || (() => Date.now()),
    sleep: deps.sleep || sleepDefault,
    randomId: deps.randomId || (() => crypto.randomUUID()),
    lastGoogleAt: 0,
    googleMinIntervalMs: deps.googleMinIntervalMs != null ? deps.googleMinIntervalMs : 120,
    backoffBaseMs: deps.backoffBaseMs != null ? deps.backoffBaseMs : 30000,
    supabaseUrl: String(env.SUPABASE_URL || "").replace(/\/$/, ""),
    anonKey: env.SUPABASE_ANON_KEY || parseKeyMap(env.SUPABASE_PUBLISHABLE_KEYS) || "",
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || parseKeyMap(env.SUPABASE_SECRET_KEYS) || "",
  };
}
async function dbRequest(ctx, path, opts) {
  opts = opts || {};
  if (!ctx.supabaseUrl || !ctx.serviceKey) {
    const e = new Error("server_not_configured"); e.code = "server_not_configured"; throw e;
  }
  const headers = Object.assign({
    apikey: ctx.serviceKey,
    "Content-Type": "application/json",
    Prefer: opts.prefer || "return=representation",
  }, opts.headers || {});
  // Legacy service_role is a JWT and also works as Bearer. New secret keys
  // are sent only on apikey, as documented by Supabase.
  if (/^eyJ/.test(ctx.serviceKey)) headers.Authorization = "Bearer " + ctx.serviceKey;
  let res;
  try {
    res = await ctx.fetch(ctx.supabaseUrl + "/rest/v1/" + path, {
      method: opts.method || "GET",
      headers,
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
    });
  } catch (err) {
    err.code = err.code || 0;
    throw err;
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  if (!res.ok) {
    const e = new Error("database_error");
    e.code = res.status;
    e.dbCode = data && data.code;
    throw e;
  }
  return data;
}
function q(v) { return encodeURIComponent(String(v)); }
async function dbSelectOne(ctx, table, filters, select) {
  const qs = Object.entries(filters).map(([k, v]) => v == null ? k + "=is.null" : k + "=eq." + q(v)).join("&");
  const rows = await dbRequest(ctx, table + "?select=" + q(select || "*") + "&" + qs + "&limit=1");
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function dbUpsert(ctx, table, row, conflict) {
  const path = table + (conflict ? "?on_conflict=" + q(conflict) : "");
  const rows = await dbRequest(ctx, path, {
    method: "POST",
    body: row,
    prefer: "resolution=merge-duplicates,return=representation",
  });
  return Array.isArray(rows) ? rows[0] || null : rows;
}
async function dbPatch(ctx, table, filters, patch) {
  const qs = Object.entries(filters).map(([k, v]) => {
    if (v == null) return k + "=is.null";
    if (typeof v === "object") return k + "=" + v.op + "." + q(v.value);
    return k + "=eq." + q(v);
  }).join("&");
  const rows = await dbRequest(ctx, table + "?" + qs, { method: "PATCH", body: patch });
  return Array.isArray(rows) ? rows : [];
}
async function dbDelete(ctx, table, filters) {
  const qs = Object.entries(filters).map(([k, v]) => v == null ? k + "=is.null" : k + "=eq." + q(v)).join("&");
  return dbRequest(ctx, table + "?" + qs, { method: "DELETE", prefer: "return=minimal" });
}

async function googleFetch(ctx, accessToken, url, opts, refreshAccessToken) {
  opts = opts || {};
  const method = opts.method || "GET";
  let token = accessToken;
  let refreshed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = ctx.lastGoogleAt + ctx.googleMinIntervalMs - ctx.now();
    if (wait > 0) await ctx.sleep(wait);
    ctx.lastGoogleAt = ctx.now();
    let res;
    try {
      res = await ctx.fetch(url, {
        method,
        headers: Object.assign({
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        }, opts.headers || {}),
        body: opts.body == null ? undefined :
          (typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)),
      });
    } catch (err) {
      err.code = err.code || 0;
      // POST sem resposta é ambíguo: pode ter criado. A fila tenta depois,
      // após uma nova leitura/adoção, em vez de repetir e duplicar.
      if (method !== "POST" && attempt < 3) {
        await ctx.sleep(backoffMs(attempt + 1, 0, Math.min(ctx.backoffBaseMs, 2000)));
        continue;
      }
      throw err;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
    if (res.ok) return res.status === 204 ? null : data;
    const msg = data && data.error && (data.error.message || data.error.status) || text || "";
    const err = new Error("google_" + res.status + ": " + String(msg).slice(0, 220));
    err.code = res.status;
    err.googleStatus = res.status;
    err.googleMessage = String(msg).slice(0, 220);
    err.googleReason = data && data.error && Array.isArray(data.error.errors) &&
      data.error.errors[0] && data.error.errors[0].reason ||
      data && data.error && data.error.status || "";
    err.insufficientScopes = res.status === 403 &&
      /insufficient[^]*scope|scope[^]*insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i
        .test(String(msg) + " " + text);
    const ra = res.headers && res.headers.get && res.headers.get("Retry-After");
    if (ra) {
      // Segundos ou data HTTP; o teto de 1h é aplicado em backoffMs.
      const secs = parseInt(ra, 10);
      err.retryAfterMs = Number.isFinite(secs) && String(secs) === String(ra).trim()
        ? Math.max(0, secs) * 1000
        : Math.max(0, (Date.parse(ra) || 0) - ctx.now());
    }
    if (res.status === 401 && refreshAccessToken && !refreshed) {
      refreshed = true;
      token = await refreshAccessToken(true);
      continue;
    }
    const kind = classifyError(err);
    const retryable = kind === "rate_limit" ||
      (kind === "transient" && method !== "POST");
    if (retryable && attempt < 3) {
      await ctx.sleep(backoffMs(attempt + 1, err.retryAfterMs,
        Math.min(ctx.backoffBaseMs, 2000)));
      continue;
    }
    throw err;
  }
  throw new Error("google_retry_exhausted");
}
async function googleFetchAll(ctx, accessToken, url, refreshAccessToken) {
  const items = [];
  let pageToken = null;
  let nextSyncToken = null;
  for (let page = 0; page < 50; page++) {
    const sep = url.includes("?") ? "&" : "?";
    const data = await googleFetch(ctx, accessToken,
      url + (pageToken ? sep + "pageToken=" + q(pageToken) : ""), {}, refreshAccessToken);
    items.push(...((data && data.items) || []));
    pageToken = data && data.nextPageToken;
    nextSyncToken = data && data.nextSyncToken || nextSyncToken;
    if (!pageToken) break;
  }
  return { items, nextSyncToken };
}

function eventToGoogle(e) {
  const startAt = e.startAt || (e.date ? e.date + "T" + (e.startTime || e.time || "09:00") : null);
  const endAt = e.endAt || ((e.endDate || e.date)
    ? (e.endDate || e.date) + "T" + (e.endTime || e.startTime || e.time || "10:00") : null);
  const allDay = e.allDay != null ? !!e.allDay : !(e.startTime || e.time);
  const body = {
    summary: e.title || "Sem título",
    description: e.description || e.notes || "",
    location: e.location || undefined,
    colorId: /^[1-9]$|^1[01]$/.test(String(e.googleColorId || ""))
      ? String(e.googleColorId) : undefined,
    reminders: (() => {
      // Google aceita no máx. 5 overrides, minutes entre 0 e 40320 (4 semanas).
      const seen = new Set(); const overrides = [];
      for (const r of Array.isArray(e.reminders) ? e.reminders : []) {
        const o = { method: r && r.method === "email" ? "email" : "popup",
          minutes: Math.min(40320, Math.max(0, Math.round(+r.minutes || 0))) };
        const k = o.method + ":" + o.minutes;
        if (!seen.has(k) && overrides.length < 5) { seen.add(k); overrides.push(o); }
      }
      return overrides.length ? { useDefault: false, overrides } : { useDefault: true };
    })(),
  };
  if (allDay) {
    const sd = String(startAt || e.date || "").slice(0, 10);
    let ed = e.endDate && e.source === "google"
      ? String(e.endDate).slice(0, 10)
      : addDaysStr(String(endAt || sd).slice(0, 10), 1);
    if (ed <= sd) ed = addDaysStr(sd, 1);
    body.start = { date: sd };
    body.end = { date: ed };
  } else {
    const tz = e.timeZone || "America/Sao_Paulo";
    const norm = (v, fb) => {
      v = String(v || fb || "").trim().replace(" ", "T");
      const m = v.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?/);
      return m ? m[1] + (m[2] || ":00") : v;
    };
    const startNorm = norm(startAt);
    let endNorm = norm(endAt, startAt);
    // Fim igual/antes do início (ou ausente) vira +1h: faixa inválida é 400.
    if (!endNorm || endNorm <= startNorm) {
      const t = Date.parse(startNorm);
      endNorm = Number.isFinite(t) ? iso(t + 3600000).slice(0, 19) : startNorm;
    }
    body.start = { dateTime: startNorm, timeZone: tz };
    body.end = { dateTime: endNorm, timeZone: tz };
  }
  // Ocorrência expandida (recurringEventId) NÃO recebe a RRULE da série de
  // volta num PATCH: isso convertia a ocorrência em série nova e quebrava
  // duração/datas (Violão virando multi-dia). Editar ocorrência mexe só nela;
  // a regra só vai em evento-mestre/novo (sem recurringEventId).
  const rec = e.recurringEventId ? null : (e.googleRecurrence || e.recurrence);
  const rules = (Array.isArray(rec) ? rec : [rec]).map((r) => {
    if (!r || typeof r !== "string") return null;
    let v = r.trim();
    if (/^RRULE:/i.test(v)) v = "RRULE:" + v.slice(6);
    else if (/^FREQ=/i.test(v)) v = "RRULE:" + v;
    else {
      const map = { daily: "DAILY", diaria: "DAILY", "diária": "DAILY",
        weekly: "WEEKLY", semanal: "WEEKLY", monthly: "MONTHLY", mensal: "MONTHLY",
        yearly: "YEARLY", anual: "YEARLY" };
      const f = map[v.toLowerCase()];
      if (!f) return null;
      v = "RRULE:FREQ=" + f;
    }
    return /FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY|HOURLY|MINUTELY|SECONDLY)/i.test(v) ? v : null;
  }).filter(Boolean);
  if (rules.length) body.recurrence = rules;
  return body;
}
function taskToGoogle(t) {
  const due = t.due || t.date;
  return {
    title: t.title || "Sem título",
    notes: [t.notes || t.description || "", t.time ? "Hora: " + t.time : ""]
      .filter(Boolean).join("\n"),
    due: due ? String(due).slice(0, 10) + "T00:00:00.000Z" : null,
    status: (t.status === "completed" || t.done) ? "completed" : "needsAction",
  };
}
function mapGoogleEvent(e, cal) {
  const start = e.start || {}, end = e.end || {};
  const allDay = !!start.date;
  const startAt = allDay ? start.date + "T00:00" : String(start.dateTime || "").slice(0, 16);
  let endAt = end.date ? addDaysStr(end.date, -1) + "T00:00" :
    String(end.dateTime || "").slice(0, 16);
  if (!endAt || endAt < startAt) endAt = startAt;
  return {
    id: "g-" + e.id, googleId: e.id, calendarId: cal.id,
    title: e.summary || "Sem título", startAt, endAt, allDay,
    date: startAt.slice(0, 10), startTime: allDay ? null : startAt.slice(11, 16),
    endDate: end.date || endAt.slice(0, 10), endTime: allDay ? null : endAt.slice(11, 16),
    description: e.description || "", location: e.location || "",
    reminders: e.reminders && e.reminders.overrides
      ? e.reminders.overrides.map((o) => ({ method: o.method, minutes: o.minutes })) : [],
    recurrence: null, googleRecurrence: e.recurrence || null,
    recurringEventId: e.recurringEventId || null, googleColorId: e.colorId || null,
    _googleUpdatedAt: e.updated || null, source: "google", _googleUpload: "uploaded",
  };
}
function mapGoogleTask(t, list) {
  const done = t.status === "completed";
  return {
    id: "gt-" + t.id, googleId: t.id, listId: list.id, parentId: t.parent || null,
    title: t.title || "Sem título",
    notes: String(t.notes || "").replace(/\n?Hora: \d{2}:\d{2}\s*$/, ""),
    time: (String(t.notes || "").match(/Hora: (\d{2}:\d{2})/) || [])[1] || null,
    due: t.due ? String(t.due).slice(0, 10) : null,
    date: t.due ? String(t.due).slice(0, 10) : null,
    status: done ? "completed" : "needsAction",
    kanban: done ? "concluido" : "a_fazer", done,
    reminders: [], tags: [], _googleUpdatedAt: t.updated || null,
    source: "google", _googleUpload: "uploaded",
  };
}

function shortHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return s.length + ":" + h.toString(36); }
function uniqById(rows) { const seen = new Set(); return (rows || []).filter((r) => { const k = String(r && r.id); if (seen.has(k)) return false; seen.add(k); return true; }); }
async function pullGoogle(ctx, accessToken, refreshAccessToken, state, cursors) {
  const now = ctx.now();
  const failures = [];
  let news = 0; // novidades vindas do Google nesta leitura (leitura completa conta como novidade)
  const calList = await googleFetchAll(ctx, accessToken,
    CAL + "/users/me/calendarList?maxResults=250", refreshAccessToken);
  const taskLists = await googleFetchAll(ctx, accessToken,
    TASKS + "/users/@me/lists?maxResults=100", refreshAccessToken);
  // O Google pode devolver a mesma agenda assinada várias vezes: uma basta.
  const cals = uniqById(calList.items.filter((c) => !c.deleted));
  const lists = uniqById(taskLists.items);
  const gCals = cals.map((c) => ({
    id: c.id, googleId: c.id, name: c.summary || "Calendário",
    title: c.summary || "Calendário", color: c.backgroundColor || null,
    foregroundColor: c.foregroundColor || null,
    primary: !!c.primary, selected: c.selected !== false, source: "google",
    accessRole: c.accessRole || null,
    writable: c.accessRole === "owner" || c.accessRole === "writer",
  }));
  const gLists = lists.map((l) => ({
    id: l.id, googleId: l.id, title: l.title || "Tarefas",
    name: l.title || "Tarefas", source: "google",
  }));

  const deletedGoogleIds = { events: new Set(), tasks: new Set() };
  const existingEvents = (state.events || []).filter((e) => e.googleId && !e.deletedAt);
  const eventByGoogle = new Map(existingEvents.map((e) => [e.googleId, e]));
  const nextCalendarCursors = clone(cursors.calendar || {});
  let eventSnapshot = new Map(existingEvents.map((e) => [e.googleId, clone(e)]));

  for (const cal of cals) {
    const cursor = nextCalendarCursors[cal.id] || {};
    const windowFresh = cursor.windowEnd && Date.parse(cursor.windowEnd) > now + 60 * 864e5 &&
      cursor.fullSyncAt && now - cursor.fullSyncAt < 30 * 864e5 &&
      cursor.colorSchema === 1;
    let incremental = !!(cursor.syncToken && windowFresh);
    let result = null;
    const fullUrl = () => {
      const timeMin = iso(now - 30 * 864e5);
      const timeMax = iso(now + 370 * 864e5);
      return {
        url: CAL + "/calendars/" + q(cal.id) +
          "/events?singleEvents=true&showDeleted=true&maxResults=250" +
          "&timeMin=" + q(timeMin) + "&timeMax=" + q(timeMax),
        timeMin, timeMax,
      };
    };
    try {
      if (incremental) {
        try {
          result = await googleFetchAll(ctx, accessToken,
            CAL + "/calendars/" + q(cal.id) +
            "/events?singleEvents=true&showDeleted=true&maxResults=250&syncToken=" +
            q(cursor.syncToken), refreshAccessToken);
        } catch (err) {
          if (Number(err.code) !== 410) throw err;
          incremental = false; // token vencido: full sync seguro abaixo
        }
      }
      if (!incremental) {
        const f = fullUrl();
        result = await googleFetchAll(ctx, accessToken, f.url, refreshAccessToken);
        result.windowStart = f.timeMin;
        result.windowEnd = f.timeMax;
      }
    } catch (err) {
      // Não apaga o espelho conhecido por uma falha transitória.
      failures.push({ area: "calendar", id: cal.id, code: safeErrorCode(err) });
      continue;
    }
    news += incremental ? result.items.length : 1;
    if (!incremental) {
      for (const [gid, row] of Array.from(eventSnapshot.entries())) {
        if (row.calendarId === cal.id) eventSnapshot.delete(gid);
      }
    }
    for (const raw of result.items) {
      if (raw.status === "cancelled") {
        deletedGoogleIds.events.add(raw.id);
        eventSnapshot.delete(raw.id);
        continue;
      }
      const mapped = mapGoogleEvent(raw, cal);
      const startMs = Date.parse(mapped.startAt);
      if (Number.isFinite(startMs) &&
          (startMs < now - 45 * 864e5 || startMs > now + 400 * 864e5)) {
        eventSnapshot.delete(raw.id);
        continue;
      }
      const old = eventByGoogle.get(raw.id);
      if (old) preserveLocalExtras(mapped, old);
      eventSnapshot.set(raw.id, mapped);
    }
    nextCalendarCursors[cal.id] = {
      syncToken: result.nextSyncToken || cursor.syncToken || null,
      windowStart: result.windowStart || cursor.windowStart || null,
      windowEnd: result.windowEnd || cursor.windowEnd || null,
      fullSyncAt: incremental ? cursor.fullSyncAt : now,
      lastSyncAt: now, colorSchema: 1,
    };
  }
  // Calendário removido/descompartilhado: sai do espelho, sem tocar locais.
  const calIds = new Set(gCals.map((c) => c.id));
  for (const [gid, row] of Array.from(eventSnapshot.entries())) {
    if (row.calendarId && !calIds.has(row.calendarId)) eventSnapshot.delete(gid);
  }
  for (const id of Object.keys(nextCalendarCursors)) {
    if (!calIds.has(id)) delete nextCalendarCursors[id];
  }

  const existingTasks = (state.tasks || []).filter((t) => t.googleId && !t.deletedAt);
  const taskByGoogle = new Map(existingTasks.map((t) => [t.googleId, t]));
  let taskSnapshot = new Map(existingTasks.map((t) => [t.googleId, clone(t)]));
  const nextTaskCursors = clone(cursors.tasks || {});

  for (const list of lists) {
    const cursor = nextTaskCursors[list.id] || {};
    const incremental = !!(cursor.updatedMin && cursor.fullSyncAt &&
      now - cursor.fullSyncAt < 30 * 864e5);
    let result;
    try {
      let url = TASKS + "/lists/" + q(list.id) +
        "/tasks?showCompleted=true&showHidden=true&showDeleted=true&maxResults=100";
      if (incremental) url += "&updatedMin=" + q(cursor.updatedMin);
      result = await googleFetchAll(ctx, accessToken, url, refreshAccessToken);
    } catch (err) {
      failures.push({ area: "tasks", id: list.id, code: safeErrorCode(err) });
      continue;
    }
    // A leitura por data repete de propósito o último minuto já visto: só conta o que é mais novo.
    const seenUntil = cursor.updatedMin ? Date.parse(cursor.updatedMin) + 60000 : 0;
    news += incremental ? result.items.filter((r) => !r.updated || Date.parse(r.updated) > seenUntil).length : 1;
    if (!incremental) {
      for (const [gid, row] of Array.from(taskSnapshot.entries())) {
        if (row.listId === list.id) taskSnapshot.delete(gid);
      }
    }
    let maxUpdated = cursor.updatedMin ? Date.parse(cursor.updatedMin) : 0;
    for (const raw of result.items) {
      if (raw.updated) maxUpdated = Math.max(maxUpdated, Date.parse(raw.updated) || 0);
      if (raw.deleted) {
        deletedGoogleIds.tasks.add(raw.id);
        taskSnapshot.delete(raw.id);
        continue;
      }
      const mapped = mapGoogleTask(raw, list);
      const old = taskByGoogle.get(raw.id);
      if (old) preserveLocalExtras(mapped, old);
      taskSnapshot.set(raw.id, mapped);
    }
    nextTaskCursors[list.id] = {
      // Pequena sobreposição evita perder alteração no mesmo instante.
      updatedMin: iso(Math.max(0, (maxUpdated || now) - 60000)),
      fullSyncAt: incremental ? cursor.fullSyncAt : now,
      lastSyncAt: now,
    };
  }
  const listIds = new Set(gLists.map((l) => l.id));
  for (const [gid, row] of Array.from(taskSnapshot.entries())) {
    if (row.listId && !listIds.has(row.listId)) taskSnapshot.delete(gid);
  }
  for (const id of Object.keys(nextTaskCursors)) {
    if (!listIds.has(id)) delete nextTaskCursors[id];
  }

  return {
    calendars: gCals,
    taskLists: gLists,
    events: Array.from(eventSnapshot.values()),
    tasks: Array.from(taskSnapshot.values()),
    cursors: { calendar: nextCalendarCursors, tasks: nextTaskCursors },
    news, sig: shortHash(JSON.stringify([gCals, gLists])),
    // Excluídos explicitamente no Google (deleted/cancelled no pull):
    // confirma a tombstone local sem precisar de DELETE de novo.
    deletedGoogleIds: {
      events: Array.from(deletedGoogleIds.events),
      tasks: Array.from(deletedGoogleIds.tasks),
    },
    failures,
  };
}
function preserveLocalExtras(mapped, old) {
  if (!old) return mapped;
  // Preserva TODOS os campos locais que o snapshot do Google não conhece
  // (cor, status da base, sourceItemId, tags, campos do app...). Sem isso o
  // servidor apagava esses campos, o cliente reaplicava a cópia local no
  // merge e empurrava de volta — ciclo settings/revisão sem fim.
  for (const k of Object.keys(old)) {
    if (k === "googleColorId" || k === "googleColor") continue;
    if (mapped[k] === undefined || mapped[k] === null || mapped[k] === "" ||
        (Array.isArray(mapped[k]) && !mapped[k].length &&
         Array.isArray(old[k]) && old[k].length)) {
      if (old[k] !== undefined) mapped[k] = clone(old[k]);
    }
  }
  if (old._googleHash) mapped._googleHash = old._googleHash;
  return mapped;
}

function coalesceDesired(desired) {
  // Uma operação por item local: create+update do mesmo local_id/hash (cópia
  // pending + cópia já vinculada no estado) viram UMA só. Vence a operação
  // já vinculada ao Google (update/delete); create só entra se não houver
  // vínculo — era assim que "sei la2" ganhava create E update e duplicava.
  const byKey = new Map();
  const rank = { delete: 3, update: 2, create: 1 };
  for (const item of desired || []) {
    const key = item.kind + ":" + item.local_id;
    const cur = byKey.get(key);
    if (!cur) { byKey.set(key, item); continue; }
    if (cur.payload_hash === item.payload_hash) {
      if ((rank[item.operation] || 0) > (rank[cur.operation] || 0)) byKey.set(key, item);
      continue;
    }
    // Payloads diferentes do mesmo item: fica a intenção mais forte/recente
    // (delete > update > create); a outra é a mesma mutação desatualizada.
    if ((rank[item.operation] || 0) >= (rank[cur.operation] || 0)) byKey.set(key, item);
  }
  // Mesma mutação de criação em ids locais diferentes também coalesce.
  const byMutation = new Map();
  for (const item of byKey.values()) {
    if (item.operation === "create" && item.client_mutation_id) {
      if (byMutation.has(item.client_mutation_id)) continue;
      byMutation.set(item.client_mutation_id, item);
    }
  }
  const keepMutations = new Set(byMutation.values());
  return Array.from(byKey.values()).filter((i) =>
    i.operation !== "create" || !i.client_mutation_id || keepMutations.has(i));
}
// Tombstone cujo item o pull mostrou excluído no Google (apagado direto
// lá, ex.: Google Tasks) está confirmado: sai da pendência e da fila,
// sem ressuscitar. Ausência genérica no snapshot NÃO confirma (pull
// incremental semeia linhas vivas); só o deleted/cancelled explícito.
function confirmAbsentDeletes(state, pulled, now) {
  const gone = pulled && pulled.deletedGoogleIds || {};
  let changed = false;
  for (const [key, ids] of [["tasks", gone.tasks], ["events", gone.events]]) {
    const set = new Set(ids || []);
    if (!set.size) continue;
    for (const row of state[key] || []) {
      if (row.deletedAt && row.googleId && set.has(row.googleId) &&
          !row._googleDeleteConfirmedAt) {
        row._googleDeleteConfirmedAt = now || Date.now();
        row._googleUpload = "deleted";
        changed = true;
      }
    }
  }
  return changed;
}
function isAlreadyGone(err) {
  const code = Number(err && (err.code || err.status) || 0);
  if (code === 404 || code === 410) return true;
  const msg = String(err && (err.googleMessage || err.message) || "");
  return /not[ _-]?found|already deleted|resource has been deleted/i.test(msg);
}
function desiredOutbox(state) {
  const desired = [];
  for (const t of state.tasks || []) {
    if (t.deletedAt && t.googleId && !isDeleteConfirmed(t)) {
      desired.push({ kind: "task", operation: "delete", local_id: String(t.id),
        google_id: t.googleId, payload: clone(t), payload_hash: googleHash(t, "task") });
    } else if (isEligibleCreate(t)) {
      desired.push({ kind: "task", operation: "create", local_id: String(t.id),
        client_mutation_id: t._clientMutationId, payload: clone(t),
        payload_hash: googleHash(t, "task") });
    } else if (!t.deletedAt && t.googleId && t._googleHash && !googleHashMatches(t, "task")) {
      desired.push({ kind: "task", operation: "update", local_id: String(t.id),
        google_id: t.googleId, payload: clone(t), payload_hash: googleHash(t, "task") });
    }
  }
  for (const e of state.events || []) {
    if (e.deletedAt && e.googleId && !isDeleteConfirmed(e)) {
      desired.push({ kind: "event", operation: "delete", local_id: String(e.id),
        google_id: e.googleId, payload: clone(e), payload_hash: googleHash(e, "event") });
    } else if (isEligibleCreate(e) && (e.startAt || e.date)) {
      desired.push({ kind: "event", operation: "create", local_id: String(e.id),
        client_mutation_id: e._clientMutationId, payload: clone(e),
        payload_hash: googleHash(e, "event") });
    } else if (!e.deletedAt && e.googleId && e._googleHash && !googleHashMatches(e, "event")) {
      desired.push({ kind: "event", operation: "update", local_id: String(e.id),
        google_id: e.googleId, payload: clone(e), payload_hash: googleHash(e, "event") });
    }
  }
  return coalesceDesired(desired);
}
// Confirmações recentes da fila: o cliente usa para limpar a pendência local
// correspondente (local_id/mutação + hash + google_id) sem reenviar estado.
async function completedOutboxItems(ctx, ownerId) {
  const select = "google_outbox?select=kind,operation,local_id,client_mutation_id,google_id,payload_hash,completed_at,payload" +
    "&owner_id=eq." + q(ownerId) + "&status=eq.done&order=completed_at.desc";
  const rows = await dbRequest(ctx, select + "&limit=50");
  // Exclusões confirmadas antigas precisam continuar confirmando a
  // lixeira mesmo depois de 50 confirmações mais novas; sem isso a
  // tombstone voltava a contar como pendência para sempre.
  const deletes = await dbRequest(ctx,
    select + "&operation=eq.delete&limit=200").catch(() => []);
  const seen = new Set();
  const all = [].concat(Array.isArray(rows) ? rows : [],
    Array.isArray(deletes) ? deletes : []).filter((r) => {
      const k = [r.kind, r.operation, r.local_id, r.google_id, r.payload_hash].join(":");
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
  return all.map((r) => ({
    kind: r.kind, operation: r.operation, localId: r.local_id,
    clientMutationId: r.client_mutation_id || null,
    googleId: r.google_id || null, payloadHash: r.payload_hash,
    title: (r.payload && r.payload.title) || null,
    completedAt: r.completed_at ? Date.parse(r.completed_at) : null,
  }));
}
// Aplica confirmações done ao estado: linha local/mutação com o mesmo hash
// ganha vínculo e _googleHash, e cópia duplicada (pending + vinculada do
// mesmo item) colapsa numa só. Sem isso o estado continuava "pending" para
// sempre mesmo com o outbox done, e cada rodada reenfileirava/reempurrava.
function applyCompletedToState(state, completed) {
  if (!state || !completed || !completed.length) return state;
  for (const kind of ["task", "event"]) {
    const key = kind === "task" ? "tasks" : "events";
    const items = completed.filter((c) => c.kind === kind &&
      (c.googleId || c.operation === "delete"));
    if (!items.length) continue;
    const rows = Array.isArray(state[key]) ? state[key] : [];
    for (const row of rows) {
      const matches = items.filter((c) =>
        // Exclusão com os dois ids do Google só confirma o MESMO item. Nome
        // igual ou id local reaproveitado dava por apagado o que seguia lá.
        !(c.operation === "delete" && row.googleId && c.googleId &&
          row.googleId !== c.googleId) &&
        (String(row.id) === String(c.localId) ||
         (c.clientMutationId && row._clientMutationId === c.clientMutationId) ||
         (c.operation === "delete" && row.googleId && c.googleId &&
          row.googleId === c.googleId) ||
         (c.operation === "delete" && row.deletedAt && c.title &&
          row.title && c.title === row.title)) &&
        (c.operation === "delete" ||
         googleHash(row, kind) === c.payloadHash));
      // Linha na lixeira só é confirmada por delete done; create/update
      // done com o mesmo hash (conteúdo não mudou ao excluir) NÃO confirma
      // a exclusão — era a pendência eterna da última tarefa de teste.
      const hit = row.deletedAt
        ? matches.find((c) => c.operation === "delete")
        : (matches.find((c) => c.operation !== "delete") || matches[0]);
      if (!hit) continue;
      if (hit.operation === "delete") {
        // Exclusão confirmada: a linha fica na lixeira, mas NÃO é mais
        // pendência nem volta para a fila. Sem esta marca, deletedAt +
        // googleId contava como "aguardando envio" para sempre, mesmo
        // com o outbox done e o Google já sem o item.
        if (row.deletedAt && !row._googleDeleteConfirmedAt) {
          row._googleDeleteConfirmedAt = hit.completedAt || Date.now();
          row._googleUpload = "deleted";
          row._googleHash = hit.payloadHash;
        }
        continue;
      }
      if (!row.googleId) row.googleId = hit.googleId;
      if (row.googleId === hit.googleId) {
        row._googleUpload = "uploaded";
        row._googleHash = hit.payloadHash;
        row.source = row.source || "google";
      }
    }
    // Colapsa duplicadas do mesmo item já confirmado (mesmo local_id ou
    // mesma mutação+googleId): fica a vinculada, sai a cópia pending.
    const seen = new Map();
    state[key] = rows.filter((row) => {
      const dupKey = row.googleId && row._clientMutationId
        ? "m:" + row._clientMutationId + ":" + row.googleId
        : (row.googleId ? "g:" + row.googleId + ":" + String(row.id) : null);
      if (!dupKey) return true;
      if (seen.has(dupKey)) return false;
      seen.set(dupKey, row);
      return true;
    });
  }
  return state;
}
async function enqueueDesired(ctx, ownerId, desired, force) {
  const nowIso = iso(ctx.now());
  const failures = [];
  for (const item of coalesceDesired(desired)) {
    try {
    // Todas as linhas deste item: mesmo local_id, mesmo google_id (cópia
    // duplicada gt-<googleId> x id local) ou mesma mutação. Buscar só por
    // local_id perdia a linha delete já existente sob outro id local; o
    // POST batia no índice único (owner,kind,google_id,operation), lançava
    // 409 e abortava a rodada ANTES de processOutbox/completedItems —
    // pendência eterna mesmo com o item já apagado no Google.
    const ors = ["local_id.eq." + q(item.local_id)];
    if (item.google_id) ors.push("google_id.eq." + q(item.google_id));
    if (item.client_mutation_id) {
      ors.push("client_mutation_id.eq." + q(item.client_mutation_id));
    }
    const siblings = await dbRequest(ctx,
      "google_outbox?select=*&owner_id=eq." + q(ownerId) +
      "&kind=eq." + q(item.kind) + "&or=(" + ors.join(",") + ")" +
      "&order=created_at.asc&limit=50");
    const rows = (Array.isArray(siblings) ? siblings : []).filter((r) =>
      String(r.local_id) === String(item.local_id) ||
      (item.google_id && r.google_id === item.google_id) ||
      (item.client_mutation_id &&
        r.client_mutation_id === item.client_mutation_id));
    // Done com o mesmo hash só confirma a MESMA operação. Excluir sem
    // editar mantém o hash do create/update já done; pular o delete por
    // isso prendia a exclusão como pendência para sempre, mesmo com o
    // item já apagado direto no Google. Delete done do mesmo google_id
    // confirma em qualquer hash e sob qualquer id local.
    const alreadyDone = rows.some((r) => {
      if (r.status !== "done") return false;
      if (item.operation !== "delete") {
        return r.payload_hash === item.payload_hash;
      }
      return r.operation === "delete" &&
        (r.google_id && item.google_id ? r.google_id === item.google_id
          : String(r.local_id) === String(item.local_id));
    });
    if (alreadyDone) continue;
    let existing = null;
    if (item.operation === "create") {
      existing = rows.find((r) => r.operation === "create" &&
        r.client_mutation_id === item.client_mutation_id) ||
        rows.find((r) => r.payload_hash === item.payload_hash &&
          ["pending", "sending", "held"].includes(r.status)) || null;
    } else {
      // Linha da mesma operação+google_id vence mesmo sob outro local_id:
      // é ela que o índice único protege; reaproveitar/reativar, nunca POST.
      existing = rows.find((r) => r.operation === item.operation &&
        r.google_id === item.google_id) ||
        rows.find((r) => r.payload_hash === item.payload_hash &&
          ["pending", "sending", "held"].includes(r.status)) || null;
    }
    if (existing && existing.status === "sending") continue;
    // Held com mesmo payload NÃO é reenfileirado: reescrever como pending
    // a cada rodada gerava pendência eterna no painel e patch no outbox.
    // Só reativa em sync manual (force), quando vence o prazo, ou se o
    // payload mudou (edição real da usuária).
    if (existing && existing.status === "held" &&
        existing.payload_hash === item.payload_hash && !force &&
        Date.parse(existing.next_attempt_at || 0) > ctx.now()) continue;
    const row = Object.assign({}, item, {
      owner_id: ownerId,
      status: "pending",
      next_attempt_at: existing && existing.payload_hash === item.payload_hash
        ? clampedNextAttemptAt(existing, ctx.now(), force) : nowIso,
      updated_at: nowIso,
    });
    // Coalescer na linha existente mesmo se a operação mudou (create ainda
    // não enviado + edição = continua create com payload novo; update que
    // virou delete = delete). Nunca uma segunda linha do mesmo item/hash.
    if (existing) {
      await dbPatch(ctx, "google_outbox", { id: existing.id }, row);
    } else {
      try {
        await dbRequest(ctx, "google_outbox", { method: "POST", body: row });
      } catch (err) {
        // Corrida/índice único: a linha já existe (outro local_id ou outra
        // aba). Rebusca pela chave única e reativa; nunca aborta a rodada.
        if (!(Number(err.code) === 409 || err.dbCode === "23505")) throw err;
        const filters = item.operation === "create"
          ? { owner_id: ownerId, client_mutation_id: item.client_mutation_id,
              operation: "create" }
          : { owner_id: ownerId, kind: item.kind,
              google_id: item.google_id, operation: item.operation };
        const found = await dbSelectOne(ctx, "google_outbox", filters, "*");
        if (!found) throw err;
        if (found.status === "done" && item.operation === "delete") continue;
        if (found.status === "sending") continue;
        await dbPatch(ctx, "google_outbox", { id: found.id },
          Object.assign({}, row, {
            next_attempt_at: clampedNextAttemptAt(found, ctx.now(), force),
          }));
      }
    }
    } catch (err) {
      // Um item que falha ao enfileirar NÃO pode bloquear processOutbox nem
      // as confirmações dos demais (era a pendência eterna da última
      // exclusão). Registra e segue; a próxima rodada tenta de novo.
      failures.push({ area: "enqueue", kind: item.kind,
        operation: item.operation, code: safeErrorCode(err) });
    }
  }
  return failures;
}
function exactAdoptionCandidate(kind, row, snapshot, boundIds, calendars, lists) {
  const primary = (calendars.find((c) => c.primary) || calendars[0] || {}).id || "primary";
  const calIds = new Set(calendars.map((c) => c.id));
  const listIds = new Set(lists.map((l) => l.id));
  const free = snapshot.filter((g) => !boundIds.has(g.googleId));
  if (kind === "task") {
    const targetList = listIds.has(row.listId) ? row.listId : (lists[0] || {}).id;
    const due = (x) => String(x.due || x.date || "").slice(0, 10);
    const status = (x) => (x.status === "completed" || x.done) ? "completed" : "needsAction";
    const notes = (x) => normKey(String(x.notes || x.description || "")
      .replace(/\n?Hora: \d{2}:\d{2}\s*$/, ""));
    const exact = free.filter((g) =>
      normKey(g.title) === normKey(row.title) && due(g) === due(row) &&
      status(g) === status(row) && notes(g) === notes(row) &&
      (g.time || null) === (row.time || null));
    // Na lista alvo adota direto. Em outra lista, só adota se for a ÚNICA
    // idêntica livre (placeholder de lista local não pode duplicar a tarefa
    // que já existe no Google); várias idênticas = ambíguo, cai no parcial.
    return exact.find((g) => g.listId === targetList) ||
      (exact.length === 1 ? exact[0] : null);
  }
  const startAt = row.startAt || (row.date + "T" + (row.startTime || row.time || "00:00"));
  const endAt = row.endAt || startAt;
  const targetCal = writableCalendarId(calendars, row.calendarId) || primary;
  return free.find((g) => g.calendarId === targetCal &&
    normKey(g.title) === normKey(row.title) &&
    String(g.startAt || "").slice(0, 16) === String(startAt).slice(0, 16) &&
    String(g.endAt || "").slice(0, 16) === String(endAt).slice(0, 16) &&
    !!g.allDay === !!row.allDay &&
    normKey(g.description) === normKey(row.description || row.notes || "") &&
    normKey(g.location) === normKey(row.location || "")) || null;
}
function partialAdoptionCandidate(kind, row, snapshot, boundIds, calendars, lists) {
  const primary = (calendars.find((c) => c.primary) || calendars[0] || {}).id || "primary";
  const calIds = new Set(calendars.map((c) => c.id));
  const listIds = new Set(lists.map((l) => l.id));
  const free = snapshot.filter((g) => !boundIds.has(g.googleId));
  if (kind === "task") {
    const targetList = listIds.has(row.listId) ? row.listId : (lists[0] || {}).id;
    // Título+data idênticos em QUALQUER lista retém em vez de duplicar.
    return free.find((g) =>
      normKey(g.title) === normKey(row.title) &&
      String(g.due || "").slice(0, 10) === String(row.due || row.date || "").slice(0, 10));
  }
  const startAt = row.startAt || (row.date + "T" + (row.startTime || row.time || "00:00"));
  const targetCal = writableCalendarId(calendars, row.calendarId) || primary;
  return free.find((g) => g.calendarId === targetCal &&
    normKey(g.title) === normKey(row.title) &&
    String(g.startAt || "").slice(0, 16) === String(startAt).slice(0, 16));
}

async function processOutbox(ctx, ownerId, accessToken, refreshAccessToken, pulled, state) {
  const nowIso = iso(ctx.now());
  const dueRows = await dbRequest(ctx,
    "google_outbox?select=*&owner_id=eq." + q(ownerId) +
    "&status=eq.pending&next_attempt_at=lte." + q(nowIso) +
    "&order=created_at.asc&limit=20");
  const outcomes = [];
  const failures = [];
  const boundEventIds = new Set((state.events || []).filter((e) => e.googleId).map((e) => e.googleId));
  const boundTaskIds = new Set((state.tasks || []).filter((t) => t.googleId).map((t) => t.googleId));
  pulled.events.forEach((e) => boundEventIds.add(e.googleId));
  pulled.tasks.forEach((t) => boundTaskIds.add(t.googleId));
  // Criação já vinculada por outra cópia da mesma mutação não entra de novo.
  const boundByMutation = new Map();
  for (const row of [].concat(state.events || [], state.tasks || [])) {
    if (row.googleId && row._clientMutationId) boundByMutation.set(row._clientMutationId, row);
  }
  let stop = false;
  for (const job of Array.isArray(dueRows) ? dueRows : []) {
    if (stop) break;
    // Restaurado antes de a exclusão sair: esquece o pedido, não apaga.
    if (job.operation === "delete" && job.google_id) {
      const rows = (job.kind === "task" ? state.tasks : state.events) || [];
      const wanted = rows.some((r) => r.googleId === job.google_id &&
        r.deletedAt && !isDeleteConfirmed(r));
      const live = rows.some((r) => !r.deletedAt &&
        (r.googleId === job.google_id || r.recurringEventId === job.google_id));
      if (!wanted && live) {
        await dbDelete(ctx, "google_outbox", { id: job.id }).catch(() => {});
        continue;
      }
    }
    const claimed = await dbPatch(ctx, "google_outbox",
      { id: job.id, status: "pending" },
      { status: "sending", attempts: (job.attempts || 0) + 1,
        claimed_at: iso(ctx.now()), updated_at: iso(ctx.now()) });
    if (!claimed.length) continue;
    const row = job.payload || {};
    try {
      let googleId = job.google_id || row.googleId || null;
      if (job.operation === "create") {
        const bound = boundByMutation.get(job.client_mutation_id);
        if (bound && bound.googleId) {
          googleId = bound.googleId;
        } else {
          const snapshot = job.kind === "task" ? pulled.tasks : pulled.events;
          const boundIds = job.kind === "task" ? boundTaskIds : boundEventIds;
          // IDs já vinculados a outra linha não são candidatos, exceto quando
          // a própria linha local ainda não tem vínculo e o objeto livre no
          // snapshot é exatamente a criação cuja resposta se perdeu.
          const freeBound = new Set(boundIds);
          for (const g of snapshot) {
            const localBound = (job.kind === "task" ? state.tasks : state.events)
              .some((x) => x.googleId === g.googleId && !x.deletedAt);
            if (!localBound) freeBound.delete(g.googleId);
          }
          const exact = exactAdoptionCandidate(job.kind, row, snapshot, freeBound,
            pulled.calendars, pulled.taskLists);
          if (exact) {
            googleId = exact.googleId;
          } else if (partialAdoptionCandidate(job.kind, row, snapshot, freeBound,
              pulled.calendars, pulled.taskLists)) {
            const held = new Error("ambiguous_existing_google_item");
            held.code = "held";
            throw held;
          } else if (job.kind === "task") {
            const listIds = new Set(pulled.taskLists.map((l) => l.id));
            const listId = listIds.has(row.listId) ? row.listId : (pulled.taskLists[0] || {}).id;
            if (!listId) {
              const e = new Error("no_task_list"); e.code = "held"; throw e;
            }
            const created = await googleFetch(ctx, accessToken,
              TASKS + "/lists/" + q(listId) + "/tasks",
              { method: "POST", body: taskToGoogle(row) }, refreshAccessToken);
            googleId = created.id;
            row.listId = listId;
            pulled.tasks.push(preserveLocalExtras(mapGoogleTask(created,
              pulled.taskLists.find((l) => l.id === listId) || { id: listId }), row));
          } else {
            const calendarId = writableCalendarId(pulled.calendars, row.calendarId);
            if (!calendarId) {
              const e = new Error("no_writable_calendar"); e.code = "held";
              e.googleMessage = "no_writable_calendar"; throw e;
            }
            const created = await googleFetch(ctx, accessToken,
              CAL + "/calendars/" + q(calendarId) + "/events",
              { method: "POST", body: eventToGoogle(row) }, refreshAccessToken);
            googleId = created.id;
            row.calendarId = calendarId;
            pulled.events.push(preserveLocalExtras(mapGoogleEvent(created,
              pulled.calendars.find((c) => c.id === calendarId) || { id: calendarId }), row));
          }
        }
        if (job.kind === "task") boundTaskIds.add(googleId);
        else boundEventIds.add(googleId);
      } else if (job.operation === "update") {
        if (job.kind === "task") {
          const listIds = new Set(pulled.taskLists.map((l) => l.id));
          const listId = listIds.has(row.listId) ? row.listId
            : (pulled.taskLists[0] || {}).id;
          await googleFetch(ctx, accessToken,
            TASKS + "/lists/" + q(listId) + "/tasks/" + q(googleId),
            { method: "PATCH", body: taskToGoogle(row) }, refreshAccessToken);
          const snap = pulled.tasks.find((t) => t.googleId === googleId);
          if (snap) Object.assign(snap, clone(row), { googleId, source: "google" });
        } else {
          const calendarId = writableCalendarId(pulled.calendars, row.calendarId) ||
            row.calendarId || "primary";
          await googleFetch(ctx, accessToken,
            CAL + "/calendars/" + q(calendarId) + "/events/" + q(googleId),
            { method: "PATCH", body: eventToGoogle(row) }, refreshAccessToken);
          const snap = pulled.events.find((e) => e.googleId === googleId);
          if (snap) Object.assign(snap, clone(row), { googleId, source: "google" });
        }
      } else if (job.operation === "delete") {
        // 404 numa lista/calendário só prova ausência DEPOIS de tentar
        // todas as listas/calendários graváveis: listId/calendarId pode
        // ser placeholder local e o item morar em outra lista — 404 na
        // errada confirmava sem apagar (e o item sobrevivia no Google).
        // 404/410/not-found em todas = já apagado lá: confirma a
        // exclusão (done + _googleDeleteConfirmedAt), sem ressuscitar.
        const tryDelete = async (urls) => {
          let lastGone = null;
          for (const url of urls) {
            try {
              await googleFetch(ctx, accessToken, url,
                { method: "DELETE" }, refreshAccessToken);
              return;
            } catch (err) {
              if (!isAlreadyGone(err)) throw err;
              lastGone = err;
            }
          }
          if (!urls.length && lastGone) throw lastGone;
        };
        if (job.kind === "task") {
          const listIds = pulled.taskLists.map((l) => l.id);
          const ordered = listIds.includes(row.listId)
            ? [row.listId].concat(listIds.filter((id) => id !== row.listId))
            : listIds;
          if (!ordered.length) {
            const e = new Error("no_task_list"); e.code = "held"; throw e;
          }
          await tryDelete(ordered.map((listId) =>
            TASKS + "/lists/" + q(listId) + "/tasks/" + q(googleId)));
          pulled.tasks = pulled.tasks.filter((t) => t.googleId !== googleId);
        } else {
          const known = pulled.calendars.find((c) => c.id === row.calendarId);
          const writable = pulled.calendars.filter(isWritableCalendar)
            .map((c) => c.id);
          // Calendário conhecido e somente leitura: só ele (403 = held,
          // nunca confirma por 404 nos outros). Desconhecido/placeholder:
          // tenta os graváveis, começando pelo escolhido/primário.
          const first = writableCalendarId(pulled.calendars, row.calendarId);
          const ordered = known && !isWritableCalendar(known)
            ? [known.id]
            : (first ? [first].concat(writable.filter((id) => id !== first))
                     : writable);
          if (!ordered.length) {
            const e = new Error("no_writable_calendar"); e.code = "held";
            e.googleMessage = "no_writable_calendar"; throw e;
          }
          await tryDelete(ordered.map((calendarId) =>
            CAL + "/calendars/" + q(calendarId) + "/events/" + q(googleId)));
          // googleId pode ser a série inteira: as repetições saem junto.
          pulled.events = pulled.events.filter((e) =>
            e.googleId !== googleId && e.recurringEventId !== googleId);
        }
      }
      await dbPatch(ctx, "google_outbox", { id: job.id }, {
        status: "done", google_id: googleId, completed_at: iso(ctx.now()),
        last_error_code: null, updated_at: iso(ctx.now()),
      });
      outcomes.push({ job, ok: true, googleId, row });
    } catch (err) {
      const kind = err.code === "held" ? "held" : classifyError(err);
      const attempts = (job.attempts || 0) + 1;
      const transient = ["transient", "rate_limit", "token_expired"].includes(kind);
      const next = transient
        ? iso(ctx.now() + backoffMs(attempts, err.retryAfterMs, ctx.backoffBaseMs))
        : null;
      await dbPatch(ctx, "google_outbox", { id: job.id }, {
        status: transient ? "pending" : "held",
        // Held (ambíguo/permanente) volta a tentar em 1 dia — ou na hora,
        // numa sincronização manual — nunca daqui a um ano.
        next_attempt_at: next || iso(ctx.now() + HELD_RETRY_MS),
        last_error_code: safeErrorDetail(err),
        updated_at: iso(ctx.now()),
      }).catch(() => {});
      failures.push({ area: "outbox", kind: job.kind, operation: job.operation, code: kind });
      outcomes.push({ job, ok: false, code: kind, row });
      if (kind === "rate_limit" || kind === "insufficient_scopes" ||
          kind === "token_expired") stop = true;
      if (err.insufficientScopes) throw err;
    }
  }
  return { outcomes, failures };
}

function applyGoogleToState(state, pulled, outcomes, now) {
  const next = clone(state || {});
  next.events = Array.isArray(next.events) ? next.events : [];
  next.tasks = Array.isArray(next.tasks) ? next.tasks : [];
  const failedPatch = new Set();
  const failedDelete = new Set();
  const doneDelete = new Set();
  const createdByMutation = new Map();
  for (const outcome of outcomes || []) {
    const job = outcome.job;
    if (outcome.ok && job.operation === "create") {
      createdByMutation.set(job.client_mutation_id, outcome);
    }
    if (!outcome.ok && job.operation === "update") failedPatch.add(job.google_id);
    if (!outcome.ok && job.operation === "delete") failedDelete.add(job.google_id);
    if (outcome.ok && job.operation === "delete") doneDelete.add(job.google_id);
  }
  // Apagado direto no Google e visto no pull (deleted/cancelled):
  // confirma a tombstone igual a um DELETE nosso bem-sucedido.
  const pulledGone = pulled.deletedGoogleIds || {};
  for (const gid of [].concat(pulledGone.tasks || [], pulledGone.events || [])) {
    doneDelete.add(gid); failedDelete.delete(gid);
  }

  function mergeKind(kind, snapshot) {
    const rows = kind === "task" ? next.tasks : next.events;
    const snapshotById = new Map(snapshot.map((r) => [r.googleId, clone(r)]));
    const keep = [];
    const seenGoogle = new Set();
    for (const row of rows) {
      const created = row._clientMutationId && createdByMutation.get(row._clientMutationId);
      if (created && !row.googleId) {
        const snap = snapshotById.get(created.googleId);
        if (snap) {
          preserveLocalExtras(snap, row);
          snap._googleHash = googleHash(snap, kind);
          keep.push(snap);
          seenGoogle.add(created.googleId);
        } else {
          keep.push(Object.assign(clone(row), {
            id: (kind === "task" ? "gt-" : "g-") + created.googleId,
            googleId: created.googleId, source: "google",
            _googleUpload: "uploaded", _googleSentAt: now,
            _googleHash: googleHash(row, kind),
          }));
          seenGoogle.add(created.googleId);
        }
        continue;
      }
      if (!row.googleId) {
        keep.push(row); // local, espelho, importado e retido ficam intactos
        continue;
      }
      if (row.deletedAt) {
        if (doneDelete.has(row.googleId) && !row._googleDeleteConfirmedAt) {
          row._googleDeleteConfirmedAt = now;
          row._googleUpload = "deleted";
        }
        // Lixeira preservada: confirmada não é pendência; pendente não
        // ressuscita. Ausência genérica no snapshot não confirma nada;
        // quem confirma é o outbox done / completedItems / deleted
        // explícito do pull (item apagado direto no Google).
        keep.push(row);
        seenGoogle.add(row.googleId);
        continue;
      }
      if (doneDelete.has(row.googleId)) continue;
      const snap = snapshotById.get(row.googleId);
      const locallyEdited = row._googleHash && !googleHashMatches(row, kind);
      if (snap && (failedPatch.has(row.googleId) || locallyEdited)) {
        keep.push(row); // edição local ainda não confirmada vence nesta rodada
        seenGoogle.add(row.googleId);
        continue;
      }
      if (snap) {
        preserveLocalExtras(snap, row);
        snap._googleHash = googleHash(snap, kind);
        keep.push(snap);
        seenGoogle.add(row.googleId);
      }
      // Sem snapshot e sem edição local: apagado no Google, sai do espelho.
    }
    for (const snap of snapshot) {
      if (seenGoogle.has(snap.googleId) || doneDelete.has(snap.googleId)) continue;
      const copy = clone(snap);
      copy._googleHash = googleHash(copy, kind);
      keep.push(copy);
    }
    return keep;
  }

  next.events = mergeKind("event", pulled.events || []);
  next.tasks = mergeKind("task", pulled.tasks || []);
  const usedCals = new Set(next.events.map((e) => e.calendarId).filter(Boolean));
  const usedLists = new Set(next.tasks.map((t) => t.listId).filter(Boolean));
  const calIds = new Set((pulled.calendars || []).map((c) => c.id));
  const listIds = new Set((pulled.taskLists || []).map((l) => l.id));
  const oldCals = new Map((next.calendars || []).map((c) => [c.id, c]));
  const oldLists = new Map((next.taskLists || []).map((l) => [l.id, l]));
  next.calendars = (pulled.calendars || []).map((c) =>
    preserveLocalExtras(clone(c), oldCals.get(c.id))).concat(
    (next.calendars || []).filter((c) => !calIds.has(c.id) && usedCals.has(c.id)));
  next.taskLists = (pulled.taskLists || []).map((l) =>
    preserveLocalExtras(clone(l), oldLists.get(l.id))).concat(
    (next.taskLists || []).filter((l) => !listIds.has(l.id) && usedLists.has(l.id)));
  next.calendars = uniqById(next.calendars); next.taskLists = uniqById(next.taskLists);
  if (!next.calendars.length) next.calendars = [{ id: "cal-padrao", name: "Pessoal", color: "azul" }];
  if (!next.taskLists.length) next.taskLists = [{ id: "lista-padrao", title: "Tarefas" }];
  next._googleSync = {
    calendars: pulled.cursors.calendar,
    tasks: pulled.cursors.tasks,
    lastSyncAt: now,
    server: true,
  };
  next._googleSyncedAt = now;
  return next;
}

async function tokenRequest(ctx, params) {
  if (!ctx.env.GOOGLE_CLIENT_ID || !ctx.env.GOOGLE_CLIENT_SECRET) {
    const e = new Error("server_not_configured"); e.code = "server_not_configured"; throw e;
  }
  const body = new URLSearchParams(Object.assign({
    client_id: ctx.env.GOOGLE_CLIENT_ID,
    client_secret: ctx.env.GOOGLE_CLIENT_SECRET,
  }, params));
  const res = await ctx.fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error("google_token_" + res.status);
    e.code = res.status;
    e.oauthError = data && data.error;
    if (data && data.error === "invalid_grant") e.needsReconnect = true;
    throw e;
  }
  return data;
}
async function storeAccessToken(ctx, ownerId, accessToken, expiresIn) {
  if (!accessToken) return;
  const enc = await encryptSecret(ctx.env, ownerId, accessToken);
  await dbPatch(ctx, "google_credentials", { owner_id: ownerId }, {
    encrypted_access_token: enc.ciphertext,
    access_token_iv: enc.iv,
    access_token_expires_at: iso(ctx.now() + Math.max(60, +expiresIn || 3600) * 1000),
    last_refresh_at: iso(ctx.now()),
    updated_at: iso(ctx.now()),
  });
}
async function getAccessToken(ctx, ownerId, credential, forceRefresh) {
  if (!forceRefresh && credential.encrypted_access_token &&
      credential.access_token_expires_at &&
      Date.parse(credential.access_token_expires_at) > ctx.now() + 5 * 60000) {
    return decryptSecret(ctx.env, ownerId,
      credential.encrypted_access_token, credential.access_token_iv);
  }
  const refreshToken = await decryptSecret(ctx.env, ownerId,
    credential.encrypted_refresh_token, credential.refresh_token_iv);
  let data;
  try {
    data = await tokenRequest(ctx, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
  } catch (err) {
    if (err.needsReconnect) {
      await dbPatch(ctx, "google_credentials", { owner_id: ownerId }, {
        revoked_at: iso(ctx.now()), updated_at: iso(ctx.now()),
      }).catch(() => {});
    }
    throw err;
  }
  await storeAccessToken(ctx, ownerId, data.access_token, data.expires_in);
  return data.access_token;
}
async function ensureSyncState(ctx, ownerId) {
  let row = await dbSelectOne(ctx, "google_sync_state", { owner_id: ownerId }, "*");
  if (!row) {
    row = await dbUpsert(ctx, "google_sync_state", {
      owner_id: ownerId, calendar_cursors: {}, task_cursors: {},
    }, "owner_id");
  }
  return row || { owner_id: ownerId, calendar_cursors: {}, task_cursors: {} };
}
async function readSettings(ctx, ownerId) {
  const row = await dbSelectOne(ctx, "settings", { owner_id: ownerId },
    "owner_id,data,state_revision,updated_at");
  if (!row) return { appState: {}, revision: 0, savedAt: 0 };
  return {
    appState: row.data && row.data.appState || {},
    revision: Number(row.state_revision || 0),
    savedAt: row.data && row.data.savedAt || 0,
  };
}
async function writeSettingsConditional(ctx, ownerId, appState, revision) {
  const payload = { owner_id: ownerId, data: { appState, savedAt: ctx.now() } };
  if (!revision) {
    // Primeira linha: insert; se outro processo criou, o chamador relê.
    try {
      const rows = await dbRequest(ctx, "settings", { method: "POST", body: payload });
      return Array.isArray(rows) && rows.length > 0;
    } catch (err) {
      if (Number(err.code) === 409) return false;
      throw err;
    }
  }
  const rows = await dbPatch(ctx, "settings",
    { owner_id: ownerId, state_revision: revision }, payload);
  return rows.length > 0;
}

// Rodada automática sem novidade: se a conta está na mesma revisão da última
// sincronização completa, a fila está vazia e o Google não trouxe nada, não há
// o que fazer. Evita baixar o estado inteiro (mais de 1 MB) a cada 5 minutos.
async function quietRound(ctx, ownerId, credential, syncState) {
  const mark = syncState.task_cursors || {};
  if (mark._rev == null || !mark._sig || syncState.last_error_code) return null;
  const row = await dbSelectOne(ctx, "settings", { owner_id: ownerId }, "state_revision");
  if (!row || Number(row.state_revision) !== Number(mark._rev)) return null;
  // Pedido recusado de vez (held), sem ninguém querendo mais, não conta como trabalho.
  if ((await pendingOutboxItems(ctx, ownerId)).some((i) => i.status !== "held")) return null;
  let accessToken = await getAccessToken(ctx, ownerId, credential, false);
  const refresh = async () => (accessToken = await getAccessToken(ctx, ownerId, credential, true));
  const pulled = await pullGoogle(ctx, accessToken, refresh, {},
    { calendar: syncState.calendar_cursors || {}, tasks: mark });
  if (pulled.failures.length || pulled.news || pulled.sig !== mark._sig) return null;
  await dbPatch(ctx, "google_sync_state", { owner_id: ownerId }, {
    calendar_cursors: pulled.cursors.calendar,
    task_cursors: Object.assign({}, pulled.cursors.tasks,
      { _rev: mark._rev, _sig: mark._sig }, mark._rem ? { _rem: mark._rem } : {}),
    last_sync_at: iso(ctx.now()), last_success_at: iso(ctx.now()),
    consecutive_failures: 0, next_attempt_at: iso(ctx.now() + 5 * 60000),
    updated_at: iso(ctx.now()),
  });
  return { connected: true, ok: true, quiet: true };
}
async function syncOwner(ctx, ownerId, opts) {
  opts = opts || {};
  const credential = await dbSelectOne(ctx, "google_credentials",
    { owner_id: ownerId }, "*");
  if (!credential || credential.revoked_at) {
    return { connected: false, needsReconnect: true, skipped: true };
  }
  const syncState = await ensureSyncState(ctx, ownerId);
  const lockToken = ctx.randomId();
  const lockUntil = iso(ctx.now() + 2 * 60000);
  let locked;
  if (!syncState.lock_until || Date.parse(syncState.lock_until) <= ctx.now()) {
    locked = await dbPatch(ctx, "google_sync_state",
      { owner_id: ownerId, lock_until: syncState.lock_until || null },
      { lock_token: lockToken, lock_until: lockUntil, updated_at: iso(ctx.now()) });
  } else {
    locked = await dbPatch(ctx, "google_sync_state",
      { owner_id: ownerId, lock_until: { op: "lt", value: iso(ctx.now()) } },
      { lock_token: lockToken, lock_until: lockUntil, updated_at: iso(ctx.now()) });
  }
  if (!locked.length) return { connected: true, skipped: true, reason: "locked" };

  try {
    if (opts.cron) {
      const quiet = await quietRound(ctx, ownerId, credential, syncState).catch(() => null);
      if (quiet) return quiet;
    }
    const initial = await readSettings(ctx, ownerId);
    const state = stripStaleSyncMeta(initial.appState || {});
    if (!opts.force && state._googleSyncPausedUntil &&
        Number(state._googleSyncPausedUntil) > ctx.now()) {
      return { connected: true, skipped: true, reason: "importing",
        retryAt: Number(state._googleSyncPausedUntil) };
    }
    let accessToken = await getAccessToken(ctx, ownerId, credential, false);
    const refresh = async () => {
      accessToken = await getAccessToken(ctx, ownerId, credential, true);
      return accessToken;
    };
    const cursors = {
      calendar: syncState.calendar_cursors || {},
      tasks: syncState.task_cursors || {},
    };
    const pulled = await pullGoogle(ctx, accessToken, refresh, state, cursors);
    confirmAbsentDeletes(state, pulled, ctx.now());
    // Confirmações done ANTES de enfileirar: tombstone já confirmada não
    // volta para a fila nem gera POST conflitante.
    const completedBefore = await completedOutboxItems(ctx, ownerId)
      .catch(() => []);
    applyCompletedToState(state, completedBefore);
    const desiredNow = desiredOutbox(state);
    const seenDeletes = new Set(desiredNow.filter((d) => d.operation === "delete")
      .map((d) => d.kind + ":" + d.google_id));
    const enqueueFailures = await enqueueDesired(ctx, ownerId,
      desiredNow, !!opts.force);
    const processed = await processOutbox(ctx, ownerId, accessToken, refresh, pulled, state);
    const failures = pulled.failures.concat(enqueueFailures || [],
      processed.failures);
    const completedAfter = await completedOutboxItems(ctx, ownerId);
    const completedSeen = new Set();
    const completedItems = completedAfter.concat(completedBefore)
      .filter((c) => {
        const k = [c.kind, c.operation, c.localId, c.googleId,
          c.payloadHash].join(":");
        if (completedSeen.has(k)) return false;
        completedSeen.add(k); return true;
      });

    const rawPendingItems = await pendingOutboxItems(ctx, ownerId);
    let written = false;
    let finalState = null;
    let finalRevision = initial.revision;
    for (let attempt = 0; attempt < 4 && !written; attempt++) {
      const latest = attempt === 0 ? initial : await readSettings(ctx, ownerId);
      // Se uma importação começou durante a sincronização, não sobrescreve.
      if (latest.appState && latest.appState._importedAt &&
          latest.appState._importedAt !== state._importedAt &&
          Number(latest.appState._googleSyncPausedUntil || 0) > ctx.now()) {
        return { connected: true, skipped: true, reason: "importing",
          retryAt: Number(latest.appState._googleSyncPausedUntil) };
      }
      finalState = applyGoogleToState(latest.appState || {}, pulled,
        processed.outcomes, ctx.now());
      // Done de rodadas anteriores também confirma o estado (a linha local
      // pode ter ficado pending mesmo com a fila done).
      applyCompletedToState(finalState, completedItems);
      if (!enqueueFailures.length) {
        reconcileFinalDeletes(finalState, rawPendingItems, ctx.now(), seenDeletes);
      }
      stripStaleSyncMeta(finalState);
      // Sem mudança real de conteúdo NÃO grava settings: era o motor do
      // loop (revisão subia a cada rodada, cliente via estado "novo",
      // mesclava, empurrava, servidor reescrevia...). Cursores/timestamps
      // vivem em google_sync_state, não precisam de settings.
      if (canonicalStateHash(finalState) ===
          canonicalStateHash(latest.appState || {})) {
        finalState = stripStaleSyncMeta(clone(latest.appState || {}));
        applyCompletedToState(finalState, completedItems);
        if (!enqueueFailures.length) {
          reconcileFinalDeletes(finalState, rawPendingItems, ctx.now(), seenDeletes);
        }
        written = true;
        finalRevision = latest.revision;
        break;
      }
      written = await writeSettingsConditional(ctx, ownerId, finalState, latest.revision);
      finalRevision = latest.revision + (written ? 1 : 0);
      if (!written) await ctx.sleep(120 * (attempt + 1));
    }
    if (!written) {
      const e = new Error("settings_conflict"); e.code = 409; throw e;
    }

    // Pendência derivada só de outbox não-done que ainda é desired real
    // no estado final; órfão/stale não conta nem prende a UI.
    const desiredFinal = desiredOutbox(finalState);
    const pendingItems = rawPendingItems.filter((i) =>
      desiredFinal.some((d) => d.kind === i.kind &&
        ((i.localId && String(d.local_id) === String(i.localId)) ||
         (i.googleId && d.google_id === i.googleId) ||
         (d.operation === i.operation && d.payload &&
          d.payload.title && d.payload.title === i.title))));
    const activeItems = pendingItems.filter((i) => i.status !== "held");
    const pending = activeItems.length;
    const nextPending = activeItems
      .map((i) => i.nextAttemptAt).filter(Boolean)
      .sort((a, b) => a - b)[0];
    const hasFailures = failures.length > 0;
    const failuresCount = hasFailures
      ? Number(syncState.consecutive_failures || 0) + 1 : 0;
    // Teto de 1h também aqui: um pending órfão com prazo absurdo não pode
    // empurrar a próxima sincronização do cron para um futuro distante.
    // Apagado durante a rodada: a próxima sai já, sem esperar o intervalo.
    const lateDeletes = desiredFinal.some((d) => d.operation === "delete" &&
      !seenDeletes.has(d.kind + ":" + d.google_id));
    const nextAttempt = lateDeletes && !hasFailures ? ctx.now()
      : nextPending && nextPending > ctx.now()
      ? Math.min(nextPending, ctx.now() + MAX_BACKOFF_MS)
      : ctx.now() + (hasFailures
          ? backoffMs(failuresCount, 0, ctx.backoffBaseMs)
          : 5 * 60000);
    await dbPatch(ctx, "google_sync_state", { owner_id: ownerId }, {
      calendar_cursors: pulled.cursors.calendar,
      task_cursors: Object.assign({}, pulled.cursors.tasks,
        syncState.task_cursors && syncState.task_cursors._rem ? { _rem: syncState.task_cursors._rem } : {},
        // Só marca "está tudo em dia nesta revisão" quando não sobrou nada por fazer.
        !hasFailures && !desiredFinal.length &&
          !rawPendingItems.some((i) => i.status !== "held")
          ? { _rev: finalRevision, _sig: pulled.sig } : {}),
      last_sync_at: iso(ctx.now()),
      last_success_at: hasFailures ? syncState.last_success_at : iso(ctx.now()),
      last_error_code: hasFailures ? failures[0].code : null,
      last_error_at: hasFailures ? iso(ctx.now()) : syncState.last_error_at,
      consecutive_failures: failuresCount,
      next_attempt_at: iso(nextAttempt),
      updated_at: iso(ctx.now()),
    });
    return {
      connected: true,
      ok: !hasFailures,
      events: finalState.events.filter((e) => e.googleId && !e.deletedAt).length,
      tasks: finalState.tasks.filter((t) => t.googleId && !t.deletedAt).length,
      sent: processed.outcomes.filter((o) => o.ok && o.job.operation === "create").length,
      pending,
      pendingItems,
      completedItems,
      held: (finalState.events || []).filter(isHeldRow).length +
        (finalState.tasks || []).filter(isHeldRow).length,
      failures: failures.map((f) => f.code),
      lastSyncAt: ctx.now(),
      nextAttemptAt: nextAttempt,
      revision: finalRevision,
      appState: finalState,
    };
  } catch (err) {
    const code = err.needsReconnect ? "needs_reconnect" : safeErrorCode(err);
    const count = Number(syncState.consecutive_failures || 0) + 1;
    await dbPatch(ctx, "google_sync_state", { owner_id: ownerId }, {
      last_sync_at: iso(ctx.now()),
      last_error_code: code,
      last_error_at: iso(ctx.now()),
      consecutive_failures: count,
      next_attempt_at: iso(ctx.now() + backoffMs(count, err.retryAfterMs, ctx.backoffBaseMs)),
      updated_at: iso(ctx.now()),
    }).catch(() => {});
    err.syncCode = code;
    throw err;
  } finally {
    await dbPatch(ctx, "google_sync_state",
      { owner_id: ownerId, lock_token: lockToken },
      { lock_token: null, lock_until: null, updated_at: iso(ctx.now()) }).catch(() => {});
  }
}

async function connectGoogle(ctx, user, code) {
  if (!code) {
    const e = new Error("missing_code"); e.code = 400; throw e;
  }
  const data = await tokenRequest(ctx, {
    grant_type: "authorization_code",
    code,
    redirect_uri: "postmessage",
  });
  const scopes = String(data.scope || "");
  if (!REQUIRED_SCOPES.every((s) => scopes.includes(s))) {
    const e = new Error("insufficient_scopes");
    e.code = 403; e.insufficientScopes = true; throw e;
  }
  const claims = decodeJwtPayload(data.id_token) || {};
  if (claims.aud && claims.aud !== ctx.env.GOOGLE_CLIENT_ID) {
    const e = new Error("google_account_mismatch"); e.code = 403; throw e;
  }
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const googleIdentity = identities.find((i) => i && i.provider === "google");
  const identitySub = googleIdentity && googleIdentity.identity_data &&
    (googleIdentity.identity_data.sub || googleIdentity.identity_data.provider_id);
  if (claims.sub && identitySub && String(claims.sub) !== String(identitySub)) {
    const e = new Error("google_account_mismatch"); e.code = 403; throw e;
  }
  if (claims.email && user.email &&
      String(claims.email).toLowerCase() !== String(user.email).toLowerCase() &&
      !identitySub) {
    const e = new Error("google_account_mismatch"); e.code = 403; throw e;
  }
  const existing = await dbSelectOne(ctx, "google_credentials",
    { owner_id: user.id }, "*");
  const refreshToken = data.refresh_token ||
    (existing && !existing.revoked_at
      ? await decryptSecret(ctx.env, user.id,
          existing.encrypted_refresh_token, existing.refresh_token_iv)
      : null);
  if (!refreshToken) {
    const e = new Error("refresh_token_missing");
    e.code = "needs_consent"; e.needsReconnect = true; throw e;
  }
  const encRefresh = await encryptSecret(ctx.env, user.id, refreshToken);
  const encAccess = data.access_token
    ? await encryptSecret(ctx.env, user.id, data.access_token) : null;
  await dbUpsert(ctx, "google_credentials", {
    owner_id: user.id,
    google_sub: claims.sub || identitySub || null,
    google_email: claims.email || user.email || null,
    scopes,
    encrypted_refresh_token: encRefresh.ciphertext,
    refresh_token_iv: encRefresh.iv,
    encrypted_access_token: encAccess && encAccess.ciphertext,
    access_token_iv: encAccess && encAccess.iv,
    access_token_expires_at: iso(ctx.now() + Math.max(60, +data.expires_in || 3600) * 1000),
    connected_at: iso(ctx.now()),
    last_refresh_at: iso(ctx.now()),
    revoked_at: null,
    updated_at: iso(ctx.now()),
  }, "owner_id");
  await ensureSyncState(ctx, user.id);
  return syncOwner(ctx, user.id, { force: true });
}
async function pendingOutboxItems(ctx, ownerId) {
  const rows = await dbRequest(ctx,
    "google_outbox?select=kind,operation,status,last_error_code,next_attempt_at,payload,local_id,google_id" +
    "&owner_id=eq." + q(ownerId) +
    "&status=in.(pending,sending,held)&order=created_at.asc&limit=20");
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    kind: r.kind, operation: r.operation, status: r.status,
    title: (r.payload && r.payload.title) || "Sem título",
    localId: r.local_id || null, googleId: r.google_id || null,
    error: r.last_error_code || null,
    nextAttemptAt: r.next_attempt_at ? Date.parse(r.next_attempt_at) : null,
  }));
}
async function statusFor(ctx, ownerId) {
  const credential = await dbSelectOne(ctx, "google_credentials",
    { owner_id: ownerId }, "owner_id,google_email,scopes,connected_at,revoked_at");
  if (!credential || credential.revoked_at) {
    return { connected: false, needsReconnect: !!credential };
  }
  const state = await ensureSyncState(ctx, ownerId);
  const pendingItems = await pendingOutboxItems(ctx, ownerId);
  const pendingRows = pendingItems.filter((i) => i.status !== "held");
  const completedItems = await completedOutboxItems(ctx, ownerId);
  return {
    connected: true,
    completedItems,
    email: credential.google_email || null,
    lastSyncAt: state.last_sync_at ? Date.parse(state.last_sync_at) : null,
    lastSuccessAt: state.last_success_at ? Date.parse(state.last_success_at) : null,
    pending: pendingRows.length,
    pendingItems,
    nextAttemptAt: state.next_attempt_at ? Date.parse(state.next_attempt_at) : null,
    errorCode: state.last_error_code || null,
  };
}
// Lista de tarefas ou agenda nova, e novo nome de lista, pedidos no app. Usa a
// autorização guardada aqui: funciona no aplicativo do celular, sem janela.
// A próxima sincronização traz a lista para o estado salvo.
async function manageDest(ctx, ownerId, action, body) {
  const name = String(body.name || "").trim().slice(0, 80);
  const fail = (code, status) => { const e = new Error(code); e.syncCode = code; e.code = status; return e; };
  if (!name) throw fail("missing_name", 400);
  const kind = body.kind === "calendar" ? "calendar" : "list";
  const id = String(body.id || "");
  if (action === "rename_list" && !/^[\w-]{1,200}$/.test(id)) throw fail("missing_id", 400);
  const credential = await dbSelectOne(ctx, "google_credentials", { owner_id: ownerId }, "*");
  if (!credential || credential.revoked_at) {
    const e = fail("needs_consent", 409); e.needsReconnect = true; throw e;
  }
  const token = await getAccessToken(ctx, ownerId, credential, false);
  const refresh = () => getAccessToken(ctx, ownerId, credential, true);
  if (action === "rename_list") {
    const l = await googleFetch(ctx, token, TASKS + "/users/@me/lists/" + q(id),
      { method: "PATCH", body: { title: name } }, refresh);
    return { id: l.id, title: l.title || name };
  }
  const r = kind === "list"
    ? await googleFetch(ctx, token, TASKS + "/users/@me/lists",
      { method: "POST", body: { title: name } }, refresh)
    : await googleFetch(ctx, token, CAL + "/calendars",
      { method: "POST", body: { summary: name, timeZone: "America/Sao_Paulo" } }, refresh);
  return { id: r.id, title: r.title || r.summary || name };
}
async function disconnectGoogle(ctx, ownerId) {
  const credential = await dbSelectOne(ctx, "google_credentials",
    { owner_id: ownerId }, "*");
  if (credential) {
    try {
      const refreshToken = await decryptSecret(ctx.env, ownerId,
        credential.encrypted_refresh_token, credential.refresh_token_iv);
      await ctx.fetch(REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }).toString(),
      });
    } catch (_) { /* apagar localmente mesmo se o Google não responder */ }
  }
  await dbDelete(ctx, "google_outbox", { owner_id: ownerId });
  await dbDelete(ctx, "google_sync_state", { owner_id: ownerId });
  await dbDelete(ctx, "google_credentials", { owner_id: ownerId });
  return { connected: false };
}
// ---------------------------------------------------------------------------
// Notificações no navegador (Web Push) — mesmo cron de 5 em 5 minutos.
// Lê os lembretes configurados (method "popup") de tarefas, eventos e itens
// de base do estado salvo (settings.data.appState), respeitando quantidade/
// unidade (minutes) e o fuso America/Sao_Paulo para datas/horas sem fuso.
// Deduplicação em push_sent (1 envio por lembrete por aparelho); assinatura
// expirada (404/410 do serviço de push) é apagada. Sem as chaves VAPID nos
// secrets, esta parte simplesmente não roda (não quebra a sincronização).
// Chave privada VAPID: só no secret VAPID_PRIVATE_KEY. Pública: config.js
// do cliente e secret VAPID_PUBLIC_KEY aqui (para assinar o JWT).
// ---------------------------------------------------------------------------
const PUSH_TZ = "America/Sao_Paulo";
const PUSH_WINDOW_MS = 30 * 60000; // tolera cron atrasado sem reenviar (dedupe)

function b64urlToBytes(s) {
  const b64 = String(s || "").replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - String(s || "").length % 4) % 4);
  return base64ToBytes(b64);
}
function bytesToB64url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function concatBytes(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}
// Hora de parede num fuso -> instante UTC (ms). Sem biblioteca: chuta UTC,
// lê como o fuso enxerga esse instante e corrige pela diferença.
function zonedWallToUtcMs(y, mo, d, h, mi, s, timeZone) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(guess));
    const get = (t) => Number((parts.find((p) => p.type === t) || {}).value || 0);
    const seen = Date.UTC(get("year"), get("month") - 1, get("day"),
      get("hour") % 24, get("minute"), get("second"));
    return guess + (guess - seen);
  } catch (_) {
    return guess + 3 * 3600000; // America/Sao_Paulo é UTC-3 (sem horário de verão)
  }
}
// "2026-12-17" (usa hora padrão), "2026-12-17T20:00" (parede SP) ou ISO com fuso.
function parseWhenMs(value, defaultTime) {
  if (value == null || value === "") return null;
  const str = String(value).trim();
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const t = String(defaultTime || "09:00").match(/^(\d{1,2}):(\d{2})/) || [0, 9, 0];
    return zonedWallToUtcMs(+m[1], +m[2], +m[3], +t[1], +t[2], 0, PUSH_TZ);
  }
  m = str.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m) return zonedWallToUtcMs(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0), PUSH_TZ);
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? parsed : null;
}
function fmtWhenSp(ms, nowMs) {
  try {
    const day = new Intl.DateTimeFormat("pt-BR", {
      timeZone: PUSH_TZ, day: "2-digit", month: "2-digit",
    }).format(new Date(ms));
    const today = new Intl.DateTimeFormat("pt-BR", {
      timeZone: PUSH_TZ, day: "2-digit", month: "2-digit",
    }).format(new Date(nowMs));
    const time = new Intl.DateTimeFormat("pt-BR", {
      timeZone: PUSH_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(new Date(ms));
    return (day === today ? "hoje" : day) + " às " + time;
  } catch (_) { return iso(ms); }
}
function reminderLeadText(minutes) {
  if (minutes < 0) return "ainda não foi feita";
  const min = Math.max(0, Number(minutes) || 0);
  if (!min) return "agora";
  if (min % 10080 === 0) return "em " + (min / 10080) + (min === 10080 ? " semana" : " semanas");
  if (min % 1440 === 0) return "em " + (min / 1440) + (min === 1440 ? " dia" : " dias");
  if (min % 60 === 0) return "em " + (min / 60) + (min === 60 ? " hora" : " horas");
  return "em " + min + (min === 1 ? " minuto" : " minutos");
}
// Ocorrências de um evento (simples ou recorrente diária/semanal/mensal)
// cujo lembrete cai na janela [now-window, now].
function eventOccurrences(ev, nowMs, maxLeadMs) {
  const start = parseWhenMs(ev.startAt, ev.allDay ? "09:00" : null);
  if (start == null) return [];
  const rec = typeof ev.recurrence === "string" ? ev.recurrence
    : (ev.recurrence && ev.recurrence.freq) || null;
  const from = nowMs - PUSH_WINDOW_MS;
  const to = nowMs + maxLeadMs;
  if (!rec || rec === "none") return start >= from && start <= to ? [start] : [];
  const out = [];
  let cur = start, guard = 0;
  // Pula direto para perto da janela em recorrências antigas.
  const stepMs = rec === "daily" || rec === "diaria" ? 86400000
    : rec === "weekly" || rec === "semanal" ? 7 * 86400000 : null;
  if (stepMs && cur < from) cur += Math.floor((from - cur) / stepMs) * stepMs;
  while (cur <= to && guard++ < 500) {
    if (cur >= from) out.push(cur);
    if (rec === "daily" || rec === "diaria") cur += 86400000;
    else if (rec === "weekly" || rec === "semanal") cur += 7 * 86400000;
    else if (rec === "monthly" || rec === "mensal") {
      const d = new Date(cur);
      d.setUTCMonth(d.getUTCMonth() + 1);
      cur = d.getTime();
    } else break;
  }
  return out;
}
function itemDateValue(it) {
  const props = it && it.props && typeof it.props === "object" ? it.props : {};
  const keys = Object.keys(props);
  const ranked = keys
    .filter((k) => /entrega|prazo|vencimento|data|in[ií]cio/i.test(k))
    .sort((a, b) => {
      const rank = (k) => /entrega|prazo|vencimento/i.test(k) ? 0 : /data/i.test(k) ? 1 : 2;
      return rank(a) - rank(b);
    });
  for (const k of ranked) {
    const v = props[k];
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v;
  }
  return null;
}
// Aviso forte: depois da hora, repete a cada 30 min (8h às 22h, até 7 dias) enquanto não for feita.
function strongRems(reminders, start, nowMs) { const list = (Array.isArray(reminders) ? reminders : []).filter(Boolean); const strong = [15, 10, 5, 0].every((m) => list.some((r) => Number(r.minutes) === m && (r.method || "popup") === "popup")); const n = Math.floor((nowMs - start) / 1800000), h = new Date(nowMs - 3 * 3600000).getUTCHours(); return { strong, list: strong && n >= 1 && n <= 336 && h >= 8 && h < 22 ? list.concat({ method: "popup", minutes: -30 * n }) : list }; }
// Lembretes vencendo agora: [{dedupeKey,title,body,url,tag,fireAt,startAt}]
function dueReminders(appState, nowMs) {
  const st = appState || {};
  const out = [];
  const pushFor = (kind, id, title, startMs, reminders, url) => {
    for (const r of Array.isArray(reminders) ? reminders : []) {
      if (!r || (r.method && r.method !== "popup")) continue; // e-mail fica no Google
      const minutes = Math.max(-10080, Math.min(40320, Number(r.minutes) || 0));
      const fireAt = startMs - minutes * 60000;
      if (fireAt > nowMs || fireAt < nowMs - PUSH_WINDOW_MS) continue;
      out.push({
        dedupeKey: [kind, String(id), iso(startMs), minutes].join(":"),
        title: String(title || "Lembrete").slice(0, 120),
        body: (kind === "task" ? "Tarefa · " : kind === "event" ? "Evento · " : "") +
          fmtWhenSp(startMs, nowMs) + " · " + reminderLeadText(minutes),
        url,
        tag: "lidesigner-" + kind + "-" + String(id),
        fireAt,
        startAt: startMs,
      });
    }
  };
  for (const t of Array.isArray(st.tasks) ? st.tasks : []) {
    if (!t || t.deletedAt || t.status === "completed" || t.kanban === "concluido") continue;
    const start = parseWhenMs(t.due, t.time || "09:00");
    if (start != null) { const s = strongRems(t.reminders, start, nowMs); pushFor("task", t.id, t.title, start, s.list,
      "./?view=tarefas&task=" + encodeURIComponent(String(t.id)) + (s.strong ? "&forte=1" : "")); }
  }
  for (const ev of Array.isArray(st.events) ? st.events : []) {
    if (!ev || ev.deletedAt) continue;
    const leads = (Array.isArray(ev.reminders) ? ev.reminders : [])
      .map((r) => Math.max(0, Number(r && r.minutes) || 0));
    if (!leads.length) continue;
    const maxLeadMs = Math.max.apply(null, leads) * 60000;
    for (const start of eventOccurrences(ev, nowMs, maxLeadMs)) {
      pushFor("event", ev.id, ev.title, start, ev.reminders,
        "./?view=calendario&event=" + encodeURIComponent(String(ev.id)));
    }
  }
  for (const it of Array.isArray(st.items) ? st.items : []) {
    if (!it || it.deletedAt || !(Array.isArray(it.reminders) && it.reminders.length)) continue;
    const status = String((it.props && it.props.status) || "").toLowerCase();
    if (status === "concluído" || status === "concluido" || status === "arquivado") continue;
    const start = parseWhenMs(itemDateValue(it), "09:00");
    if (start != null) pushFor("item", it.id, it.title, start, it.reminders,
      "./?page=" + encodeURIComponent(String(it.id)));
  }
  return out;
}
async function vapidJwt(ctx, endpoint) {
  const pub = b64urlToBytes(ctx.env.VAPID_PUBLIC_KEY || "");
  const priv = b64urlToBytes(ctx.env.VAPID_PRIVATE_KEY || "");
  if (pub.length !== 65 || priv.length !== 32) {
    const e = new Error("push_not_configured"); e.code = "push_not_configured"; throw e;
  }
  const key = await crypto.subtle.importKey("jwk", {
    kty: "EC", crv: "P-256",
    x: bytesToB64url(pub.slice(1, 33)),
    y: bytesToB64url(pub.slice(33, 65)),
    d: bytesToB64url(priv),
  }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const aud = new URL(endpoint).origin;
  const subject = ctx.env.VAPID_SUBJECT ||
    String(ctx.env.APP_ORIGINS || "https://lsnlidiane.github.io").split(",")[0].trim();
  const header = bytesToB64url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToB64url(new TextEncoder().encode(JSON.stringify({
    aud, exp: Math.floor(ctx.now() / 1000) + 12 * 3600, sub: subject,
  })));
  const unsigned = header + "." + payload;
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return unsigned + "." + bytesToB64url(new Uint8Array(sig));
}
async function hkdf(ikm, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}
// Criptografia do payload Web Push (RFC 8291, aes128gcm), sem dependências.
async function encryptPushPayload(subscription, plaintext) {
  const uaPublic = b64urlToBytes(subscription.p256dh);
  const authSecret = b64urlToBytes(subscription.auth);
  const serverKeys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const serverPublic = new Uint8Array(
    await crypto.subtle.exportKey("raw", serverKeys.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic,
    { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey }, serverKeys.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyInfo = concatBytes([
    new TextEncoder().encode("WebPush: info\0"), uaPublic, serverPublic,
  ]);
  const ikm = await hkdf(shared, authSecret, keyInfo, 32);
  const cek = await hkdf(ikm, salt,
    new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt,
    new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = concatBytes([plaintext, new Uint8Array([2])]); // delimitador final
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, padded));
  const header = new Uint8Array(16 + 4 + 1 + serverPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096); // record size
  header[20] = serverPublic.length;
  header.set(serverPublic, 21);
  return concatBytes([header, cipher]);
}
async function sendWebPush(ctx, subscription, payload) {
  const body = await encryptPushPayload(subscription,
    new TextEncoder().encode(JSON.stringify(payload)));
  const jwt = await vapidJwt(ctx, subscription.endpoint);
  const res = await ctx.fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: "vapid t=" + jwt + ", k=" + ctx.env.VAPID_PUBLIC_KEY,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: payload.urgency || "normal",
    },
    body,
  });
  return res.status;
}
// Só as linhas que podem avisar até `until`. Mesmo resultado de dueReminders no estado inteiro.
function reminderRows(st, now, until) {
  const lead = (r) => Math.max(0, ...(Array.isArray(r.reminders) ? r.reminders : []).map((x) => Math.min(40320, Number(x && x.minutes) || 0))) * 60000;
  const has = (r) => r && !r.deletedAt && Array.isArray(r.reminders) && r.reminders.length;
  const near = (r, start) => start != null && start - lead(r) <= until && start >= now - 8 * 864e5;
  const pick = (r, ks) => { const o = {}; for (const k of ks) if (r[k] != null) o[k] = r[k]; return o; };
  return {
    tasks: (st.tasks || []).filter((t) => has(t) && t.status !== "completed" && t.kanban !== "concluido" && near(t, parseWhenMs(t.due, t.time || "09:00")))
      .map((t) => pick(t, ["id", "title", "due", "time", "reminders"])),
    events: (st.events || []).filter((e) => has(e) && ((e.recurrence && e.recurrence !== "none") || near(e, parseWhenMs(e.startAt, e.allDay ? "09:00" : null))))
      .map((e) => pick(e, ["id", "title", "startAt", "allDay", "recurrence", "reminders"])),
    items: (st.items || []).filter((i) => has(i) && near(i, parseWhenMs(itemDateValue(i), "09:00")))
      .map((i) => pick(i, ["id", "title", "props", "reminders"])),
  };
}
// Os lembretes das próximas 12 h ficam guardados junto do estado da sincronização,
// presos à revisão da conta: mudou qualquer coisa, refaz.
async function reminderState(ctx, ownerId) {
  const now = ctx.now();
  const [row, sync] = await Promise.all([
    dbSelectOne(ctx, "settings", { owner_id: ownerId }, "state_revision"),
    dbSelectOne(ctx, "google_sync_state", { owner_id: ownerId }, "task_cursors,updated_at")]);
  const rem = sync && sync.task_cursors && sync.task_cursors._rem;
  if (row && rem && rem.rev === Number(row.state_revision) && now < rem.until && now >= rem.from) return rem.st;
  const full = await readSettings(ctx, ownerId);
  if (!sync) return full.appState;
  const until = now + 12 * 36e5, st = reminderRows(full.appState || {}, now, until);
  const task_cursors = Object.assign({}, sync.task_cursors || {}, { _rem: { rev: full.revision, from: now, until, st } });
  // Se uma sincronização gravou no meio, não passa por cima: fica para a próxima.
  await dbPatch(ctx, "google_sync_state", { owner_id: ownerId, updated_at: sync.updated_at }, { task_cursors }).catch(() => {});
  return full.appState;
}
async function runPushCron(ctx) {
  if (!ctx.env.VAPID_PUBLIC_KEY || !ctx.env.VAPID_PRIVATE_KEY) {
    return { skipped: true, reason: "push_not_configured" };
  }
  let subs;
  try {
    subs = await dbRequest(ctx,
      "push_subscriptions?select=id,owner_id,endpoint,p256dh,auth&limit=200");
  } catch (err) {
    // Schema ainda não rodado: não quebra a sincronização Google.
    return { skipped: true, reason: "push_table_missing", code: err.code || null };
  }
  if (!Array.isArray(subs) || !subs.length) return { processed: 0, sent: 0 };
  const byOwner = new Map();
  for (const s of subs) {
    if (!byOwner.has(s.owner_id)) byOwner.set(s.owner_id, []);
    byOwner.get(s.owner_id).push(s);
  }
  let sent = 0, removed = 0, failed = 0;
  for (const [ownerId, ownerSubs] of byOwner) {
    const due = dueReminders(await reminderState(ctx, ownerId), ctx.now());
    if (!due.length) continue;
    const already = await dbRequest(ctx,
      "push_sent?select=dedupe_key,endpoint&owner_id=eq." + q(ownerId) +
      "&sent_at=gt." + q(iso(ctx.now() - 2 * 86400000)) + "&limit=500")
      .catch(() => []);
    const sentKeys = new Set((Array.isArray(already) ? already : [])
      .map((r) => r.dedupe_key + "|" + r.endpoint));
    for (const reminder of due) {
      for (const sub of ownerSubs) {
        const key = reminder.dedupeKey + "|" + sub.endpoint;
        if (sentKeys.has(key)) continue;
        try {
          const status = await sendWebPush(ctx, sub, {
            title: reminder.title,
            body: reminder.body,
            url: reminder.url,
            tag: reminder.tag,
            timestamp: reminder.fireAt,
            urgency: reminder.startAt - ctx.now() <= 10 * 60000 ? "high" : "normal",
          });
          if (status === 404 || status === 410) {
            await dbDelete(ctx, "push_subscriptions", { id: sub.id }).catch(() => {});
            removed++;
            continue;
          }
          if (status >= 200 && status < 300) {
            await dbRequest(ctx, "push_sent", {
              method: "POST",
              body: { owner_id: ownerId, dedupe_key: reminder.dedupeKey, endpoint: sub.endpoint },
              prefer: "resolution=ignore-duplicates,return=minimal",
            }).catch(() => {});
            sentKeys.add(key);
            sent++;
          } else {
            failed++;
          }
        } catch (_) {
          failed++; // tenta de novo no próximo cron, dentro da janela
        }
      }
    }
  }
  // Limpeza ocasional da deduplicação antiga.
  await dbRequest(ctx,
    "push_sent?sent_at=lt." + q(iso(ctx.now() - 30 * 86400000)),
    { method: "DELETE", prefer: "return=minimal" }).catch(() => {});
  return { processed: byOwner.size, sent, removed, failed };
}

async function runCron(ctx) {
  const credentials = await dbRequest(ctx,
    "google_credentials?select=owner_id&revoked_at=is.null&limit=50");
  const results = [];
  for (const credential of Array.isArray(credentials) ? credentials : []) {
    if (results.length >= 20) break;
    const state = await ensureSyncState(ctx, credential.owner_id);
    const due = !state.next_attempt_at ||
      Date.parse(state.next_attempt_at) <= ctx.now() ||
      !state.last_success_at ||
      Date.parse(state.last_success_at) < ctx.now() - 5 * 60000;
    if (!due) continue;
    try {
      const r = await syncOwner(ctx, credential.owner_id, { cron: true });
      results.push({ ownerId: credential.owner_id, ok: !!r.ok, skipped: !!r.skipped, quiet: !!r.quiet });
    } catch (err) {
      results.push({ ownerId: credential.owner_id, ok: false, code: err.syncCode || safeErrorCode(err) });
    }
  }
  let push = null;
  try { push = await runPushCron(ctx); }
  catch (err) { push = { ok: false, code: safeErrorCode(err) }; }
  return { ok: true, processed: results.length, results, push };
}

function corsHeaders(ctx, req) {
  const origin = req.headers.get("origin") || "";
  const allowed = String(ctx.env.APP_ORIGINS ||
    "https://lsnlidiane.github.io,http://localhost:8000,http://127.0.0.1:8000")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0] || "";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-cron-secret, x-cron-timestamp, x-cron-signature",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    Vary: "Origin",
  };
}
function jsonResponse(ctx, req, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(ctx, req),
  });
}
async function authenticateUser(ctx, req) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || !ctx.supabaseUrl) return null;
  const res = await ctx.fetch(ctx.supabaseUrl + "/auth/v1/user", {
    headers: {
      apikey: ctx.anonKey || ctx.serviceKey,
      Authorization: "Bearer " + token,
    },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user && user.id ? user : null;
}
async function verifyCron(ctx, req, rawBody) {
  const secret = ctx.env.CRON_SECRET || "";
  if (!secret) return false;
  const direct = req.headers.get("x-cron-secret") || "";
  if (direct && timingSafeEqual(direct, secret)) return true;
  const timestamp = req.headers.get("x-cron-timestamp") || "";
  const signature = req.headers.get("x-cron-signature") || "";
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(ctx.now() / 1000 - ts) > 300) return false;
  const expected = await hmacHex(secret, timestamp + "." + rawBody);
  return timingSafeEqual(signature.toLowerCase(), expected);
}

export function createHandler(deps) {
  const ctx = makeContext(deps);
  return async function handler(req) {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(ctx, req) });
    }
    if (req.method !== "POST") {
      return jsonResponse(ctx, req, 405, { ok: false, code: "method_not_allowed" });
    }
    const rawBody = await req.text();
    let body = {};
    try { body = rawBody ? JSON.parse(rawBody) : {}; } catch (_) {
      return jsonResponse(ctx, req, 400, { ok: false, code: "invalid_json" });
    }
    try {
      if (body.action === "cron") {
        if (!(await verifyCron(ctx, req, rawBody))) {
          return jsonResponse(ctx, req, 401, { ok: false, code: "unauthorized" });
        }
        return jsonResponse(ctx, req, 200, await runCron(ctx));
      }
      const user = await authenticateUser(ctx, req);
      if (!user) return jsonResponse(ctx, req, 401, { ok: false, code: "unauthorized" });
      let result;
      if (body.action === "status") result = await statusFor(ctx, user.id);
      else if (body.action === "connect") result = await connectGoogle(ctx, user, body.code);
      else if (body.action === "sync") {
        result = await syncOwner(ctx, user.id, { force: !!body.force });
        // O aparelho já tem esta revisão: não devolve o estado inteiro de novo.
        if (result && result.appState && body.rev != null && Number(body.rev) === Number(result.revision)) delete result.appState;
      }
      else if (body.action === "create_dest" || body.action === "rename_list") result = await manageDest(ctx, user.id, body.action, body);
      else if (body.action === "disconnect") result = await disconnectGoogle(ctx, user.id);
      else return jsonResponse(ctx, req, 400, { ok: false, code: "unknown_action" });
      return jsonResponse(ctx, req, 200, Object.assign({ ok: true }, result));
    } catch (err) {
      const code = err.syncCode || err.code || safeErrorCode(err);
      const status = code === "server_not_configured" ? 503 :
        err.needsReconnect || code === "needs_consent" ? 409 :
        Number(err.code) >= 400 && Number(err.code) < 500 ? Number(err.code) : 502;
      // Nunca devolve mensagem técnica, token ou detalhe do Google ao cliente.
      return jsonResponse(ctx, req, status, {
        ok: false,
        code: String(code),
        needsReconnect: !!(err.needsReconnect || err.insufficientScopes),
        transient: isTransient(err),
      });
    }
  };
}

export const __test = {
  backoffMs,
  clampedNextAttemptAt,
  MAX_BACKOFF_MS,
  HELD_RETRY_MS,
  classifyError,
  safeErrorDetail,
  eventToGoogle,
  writableCalendarId,
  isEligibleCreate,
  isMirrorRow,
  desiredOutbox,
  applyGoogleToState,
  canonicalStateHash,
  googleHash,
  googleHashMatches,
  enqueueDesired,
  coalesceDesired,
  completedOutboxItems,
  applyCompletedToState,
  confirmAbsentDeletes,
  stripStaleSyncMeta,
  reconcileFinalDeletes,
  isAlreadyGone,
  exactAdoptionCandidate,
  partialAdoptionCandidate,
  processOutbox,
  statusFor,
  syncOwner,
  makeContext,
  encryptSecret,
  decryptSecret,
  hmacHex,
  dueReminders,
  reminderRows,
  reminderState,
  runCron,
  parseWhenMs,
  encryptPushPayload,
  vapidJwt,
  runPushCron,
};

if (typeof Deno !== "undefined" && Deno.serve) {
  Deno.serve(createHandler());
}
