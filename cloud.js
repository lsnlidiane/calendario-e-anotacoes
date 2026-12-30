/* ============================================================================
   LiDesigner — camada de nuvem (opcional)
   ----------------------------------------------------------------------------
   Sem config.js preenchido: o app funciona 100% local (localStorage).
   Com SUPABASE_URL + SUPABASE_ANON_KEY: login (e-mail/senha e Google),
   sincronização do estado por usuário (tabela settings, RLS) + espelho
   normalizado em bases/items/relations/whiteboards/inbox_items/review_sets,
   e link de leitura pública via tabela shares + share.html.
   LOGIN ÚNICO COM GOOGLE: "Entrar com Google" (Supabase OAuth) pede numa
   só autorização a conta do app + Google Calendar + Google Tasks.
   SINCRONIZAÇÃO NO SERVIDOR: depois de ativar uma vez, o navegador entrega
   só um código OAuth de uso único à Edge Function google-sync; refresh
   token e client secret ficam só no servidor. Sem a função publicada, o
   navegador usa o caminho silencioso/incremental como reserva.
   Erro transitório nunca vira toast: log interno + bolinha discreta + fila
   com retry/backoff. Aviso visível só quando ela precisa reconectar, 1x.
   Nenhum segredo aqui: só Client ID público e anon/publishable key.
   ============================================================================ */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {};
  var hasSupabase = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  var hasGoogle = !!CFG.GOOGLE_CLIENT_ID;
  var sb = null, user = null, activeOwnerId = null, googleToken = null, googleTokenSource = null, googleNeedsReconnect = false, googleScopeBlocked = false, googleScopeWarned = false, rejectedProviderToken = null, validatingProviderToken = null, googleSyncQueued = false, gisPromise = null, googleTokenExpiresAt = 0, googleRenewTimer = null, userIsGoogle = false, pushing = false, lastPush = 0, pushQueued = false, pushWaiters = [], pushTimer = null, pushRetryTimer = null, pushRetryAttempt = 0, pendingSeq = 0, pulling = null, pullingOwnerId = null, googleSyncing = null, lastLocalChangeAt = 0, confirmedHashByOwner = {}, pulledOwners = {}, emptyPushVerified = {};
  var lastCloudError = null, lastKnownRevision = null, lastPushBytes = 0, lastPushAt = 0, mirrorInFlight = false, mirrorQueued = null;
  var googleRequestChain = Promise.resolve(), lastGoogleRequestAt = 0, googleRetryTimer = null;
  var serverSync = { checked: false, available: false, connected: false, pending: 0,
    lastSyncAt: null, nextAttemptAt: null, needsReconnect: false, checking: null };

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = res; s.onerror = function () { rej(new Error('Falha ao carregar ' + src)); };
      document.head.appendChild(s);
    });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) { if (typeof window.toast === 'function') window.toast(msg); else console.log(msg); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function syncLog() {
    try { console.debug.apply(console, ['[LiDesigner sync]'].concat([].slice.call(arguments))); } catch (e) {}
  }
  function classifySyncError(err) {
    if (err && typeof err.code === 'string' &&
        ['transient', 'rate_limit', 'token_expired', 'sync_token_expired',
         'insufficient_scopes', 'not_found', 'permanent', 'timeout'].indexOf(err.code) >= 0)
      return err.code;
    var code = Number(err && (err.code || err.status) || 0);
    var msg = String(err && err.message || err || '');
    if (err && err.insufficientScopes) return 'insufficient_scopes';
    if (code === 401) return 'token_expired';
    if (code === 410) return 'sync_token_expired';
    if (code === 429 || (code === 403 && /rate|quota|limit/i.test(msg))) return 'rate_limit';
    if (code === 408 || code >= 500) return 'transient';
    if (!code && /fetch|network|offline|timeout|aborted|connection|load failed/i.test(msg)) return 'transient';
    if (code === 404) return 'not_found';
    return code ? 'permanent' : 'transient';
  }
  function isTransientSyncError(err) {
    return ['transient', 'rate_limit', 'token_expired', 'sync_token_expired']
      .indexOf(classifySyncError(err)) >= 0;
  }
  function syncBackoffMs(attempt, retryAfterMs, base) {
    var exp = Math.min(60 * 60000, (base || 30000) * Math.pow(2, Math.max(0, attempt - 1)));
    return Math.max(retryAfterMs || 0, exp + Math.floor(Math.random() * Math.min(5000, exp * 0.15)));
  }
  function sleepMs(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function state() { return window.AppState && window.AppState.getState(); }

  /* Diagnóstico discreto: o motivo real fica no painel da nuvem (nunca
     toast técnico), para não ficar só "aguardando conexão" sem explicação. */
  function describeCloudError(err) {
    var code = err && (err.code || err.status) || '';
    var msg = String(err && err.message || err || 'erro desconhecido')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [oculto]')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[e-mail oculto]')
      .slice(0, 180);
    return (code ? String(code) + ': ' : '') + msg;
  }
  function recordCloudError(context, err) {
    lastCloudError = { context: context, message: describeCloudError(err),
      kind: classifySyncError(err), at: Date.now(), attempt: pushRetryAttempt };
    syncLog(context, lastCloudError.message);
    if (typeof setStatus === 'function') setStatus(cloudDiagnosticsText());
    return lastCloudError;
  }
  function cloudDiagnosticsText() {
    var parts = [];
    if (hasPendingLocal(activeOwnerId)) parts.push('Salvando… suas alterações estão guardadas neste aparelho e tentam de novo sozinhas.');
    else if (lastPushAt) parts.push('Sincronizado ' + new Date(lastPushAt).toLocaleTimeString('pt-BR') + '.');
    if (lastCloudError) parts.push('Último erro (' + lastCloudError.context + '): ' + lastCloudError.message);
    if (lastKnownRevision != null) parts.push('Revisão do servidor: ' + lastKnownRevision + '.');
    if (lastPushBytes) parts.push('Estado enviado: ' + Math.max(1, Math.round(lastPushBytes / 1024)) + ' KB.');
    return parts.join(' ');
  }
  function isRevisionConflict(err) {
    var code = String(err && (err.code || err.status) || '');
    var msg = String(err && err.message || err || '');
    return code === '409' || code === '23505' ||
      /state_revision|revision|conflict|duplicate key/i.test(msg);
  }
  /* Timeout de verdade: sem isso, uma requisição pendurada segurava o
     lock `pushing` para sempre e nenhuma tentativa nova acontecia. */
  function queryWithTimeout(builder, ms, label) {
    var ctrl = null, timer = null;
    try {
      if (typeof AbortController !== 'undefined' && builder && builder.abortSignal) {
        ctrl = new AbortController();
        builder = builder.abortSignal(ctrl.signal);
      }
    } catch (e) { ctrl = null; }
    return Promise.race([
      Promise.resolve(builder),
      new Promise(function (_res, rej) {
        timer = setTimeout(function () {
          if (ctrl) { try { ctrl.abort(); } catch (e) {} }
          var err = new Error('timeout ao ' + label + ' (' + Math.round(ms / 1000) + 's)');
          err.code = 'timeout';
          rej(err);
        }, ms);
      })
    ]).then(function (v) { clearTimeout(timer); return v; },
            function (e) { clearTimeout(timer); throw e; });
  }
  function safePush(force) {
    return Promise.resolve().then(function () { return pushState(force); })
      .catch(function (e) {
        recordCloudError('salvar', e);
        setSyncIndicator('pending', 'Salvando… aguardando conexão');
        if (activeOwnerId) schedulePushRetry(activeOwnerId);
        return false;
      });
  }

  /* ---- Hash de conteúdo estável (anti-loop de reenvio) ----
     Só mudança REAL marca sujo/pendente. Timestamps de sincronização
     (_cloudUpdatedAt, _googleSyncedAt, cursores _googleSync, pausa de
     importação) e campos derivados da normalização NÃO contam: pull,
     merge e resposta do servidor com o mesmo conteúdo geram o mesmo
     hash do estado já confirmado e não disparam push novo. */
  var VOLATILE_KEYS = { _cloudUpdatedAt: 1, _googleSyncedAt: 1, _googleSync: 1,
    _googleSyncPausedUntil: 1, exportedAt: 1, _googleUpdatedAt: 1,
    _googleSentAt: 1, _googleUploadStartedAt: 1, _googleAttempts: 1,
    _googleLastError: 1, _googleNextAttemptAt: 1,
    _googleDeleteConfirmedAt: 1, _googleUpload: 1 };
  function canonicalValue(v) {
    if (Array.isArray(v)) {
      var arr = v.map(canonicalValue);
      /* ordem de linhas com id não é conteúdo: merge pode reordenar */
      if (arr.length > 1 && arr.every(function (x) {
        return x && typeof x === 'object' && !Array.isArray(x) &&
          (x.id != null || x.googleId || x._clientMutationId);
      })) arr.sort(function (a, b) {
        var ka = String(a.id != null ? a.id : (a.googleId || a._clientMutationId));
        var kb = String(b.id != null ? b.id : (b.googleId || b._clientMutationId));
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
      return arr;
    }
    if (v && typeof v === 'object') {
      var out = {};
      Object.keys(v).sort().forEach(function (k) {
        if (VOLATILE_KEYS[k] || v[k] === undefined) return;
        var cv = canonicalValue(v[k]);
        /* vazio = ausente: merge/normalize preencher [] não é mudança
           real nem pode reempurrar estado (revisão subindo à toa) */
        if (Array.isArray(cv) && !cv.length) return;
        if (cv && typeof cv === 'object' && !Object.keys(cv).length) return;
        out[k] = cv;
      });
      return out;
    }
    return v;
  }
  function canonicalState(snapshot) {
    var st = clone(snapshot || {});
    /* normalizar os dois lados: campo derivado (title=name, kanban/done,
       source/_googleUpload de linha Google, defaults de settings) não
       pode virar "mudança" a cada merge */
    try {
      if (window.AppState && window.AppState.normalizeState)
        st = window.AppState.normalizeState(st);
    } catch (e) {}
    return canonicalValue(st);
  }
  /* O mesmo conteúdo é conferido várias vezes por gravação: guarda as últimas
     respostas para não refazer a conta inteira (travava a digitação). */
  var hashMemo = [];
  function stateHash(snapshot) {
    var raw = JSON.stringify(snapshot || {});
    for (var m = 0; m < hashMemo.length; m++) if (hashMemo[m][0] === raw) return hashMemo[m][1];
    var out = computeStateHash(snapshot);
    hashMemo.unshift([raw, out]); if (hashMemo.length > 4) hashMemo.pop();
    return out;
  }
  function computeStateHash(snapshot) {
    var str = JSON.stringify(canonicalState(snapshot));
    var h1 = 0x811c9dc5, h2 = 5381;
    for (var i = 0; i < str.length; i++) {
      h1 = Math.imul(h1 ^ str.charCodeAt(i), 0x01000193) >>> 0;
      h2 = ((h2 << 5) + h2 + str.charCodeAt(i)) >>> 0;
    }
    return str.length + ':' + h1.toString(36) + ':' + h2.toString(36);
  }
  function confirmedKey(ownerId) { return 'ca-confirmed-hash:user-' + ownerId; }
  function getConfirmedHash(ownerId) {
    if (!ownerId) return null;
    if (confirmedHashByOwner[ownerId]) return confirmedHashByOwner[ownerId];
    try {
      var h = localStorage.getItem(confirmedKey(ownerId));
      if (h) confirmedHashByOwner[ownerId] = h;
      return h || null;
    } catch (e) { return null; }
  }
  function setConfirmedHash(ownerId, hash) {
    if (!ownerId || !hash) return;
    confirmedHashByOwner[ownerId] = hash;
    try { localStorage.setItem(confirmedKey(ownerId), hash); } catch (e) {}
  }
  function clearConfirmedHash(ownerId) {
    if (!ownerId) return;
    delete confirmedHashByOwner[ownerId];
    try { localStorage.removeItem(confirmedKey(ownerId)); } catch (e) {}
  }

  /* ---- Fila local durável (anti-perda de dados) ----
     Toda alteração local é gravada SINCRONAMENTE em localStorage, por conta,
     antes de qualquer sincronização. O registro só é limpo depois que o
     Supabase confirma a gravação em settings daquela mesma sequência.
     Pull/resposta do servidor NUNCA substitui o estado apagando pendentes:
     o pendente é reaplicado (merge) sobre o remoto e reenviado. */
  function pendingKey(ownerId) { return 'ca-pending-state:' + (ownerId ? 'user-' + ownerId : 'guest'); }
  function readPending(ownerId) {
    try {
      var raw = localStorage.getItem(pendingKey(ownerId));
      if (!raw) return null;
      var rec = JSON.parse(raw);
      if (!rec || !rec.state || String(rec.ownerId || '') !== String(ownerId || '')) return null;
      return rec;
    } catch (e) { return null; }
  }
  function writePending(ownerId, snapshot) {
    if (!ownerId || !snapshot) return null;
    var hash = stateHash(snapshot);
    /* Conteúdo igual ao já confirmado pelo servidor: nada pendente.
       Era aqui que pull/merge/resposta do servidor viravam "pendência"
       nova a cada rodada, mesmo sem a usuária mexer em nada. */
    if (hash === getConfirmedHash(ownerId)) {
      try { localStorage.removeItem(pendingKey(ownerId)); } catch (e) {}
      return null;
    }
    var existing = readPending(ownerId);
    /* Mesmo conteúdo já na fila: mantém a sequência (não gera seq nova
       infinitamente a cada render/merge/save repetido). */
    if (existing && (existing.hash || stateHash(existing.state)) === hash) return existing;
    pendingSeq = Math.max(pendingSeq + 1, Date.now());
    var rec = { ownerId: String(ownerId), seq: pendingSeq, savedAt: Date.now(), hash: hash, state: clone(snapshot) };
    try { (window.LDguarda || localStorage.setItem.bind(localStorage))(pendingKey(ownerId), JSON.stringify(rec)); } catch (e) { syncLog('fila local não gravou', classifySyncError(e)); }
    return rec;
  }
  function clearPendingIf(ownerId, seq) {
    var rec = readPending(ownerId);
    if (rec && seq != null && rec.seq !== seq) return false; /* mudança mais nova ainda pendente */
    try { localStorage.removeItem(pendingKey(ownerId)); } catch (e) {}
    return true;
  }
  function hasPendingLocal(ownerId) { return !!readPending(ownerId == null ? activeOwnerId : ownerId); }
  function uniqById(rows) { var seen = {}; return (rows || []).filter(function (r) { var k = 'k' + (r && r.id); if (seen[k]) return false; seen[k] = 1; return true; }); }
  function rowKey(r) { return r && r.id != null ? String(r.id) : null; }
  function isDeleteConfirmed(r) {
    return !!(r && r.deletedAt && r._googleDeleteConfirmedAt);
  }
  /* Metadados de pendência gravados no estado (pendingDeletes/pendingCount
     de versões antigas) são STALE por definição: pendência de verdade é
     só outbox não-done no servidor + linha local desejada não confirmada.
     Nunca deixar esses campos contarem na UI nem dispararem reenvio. */
  function stripStaleSyncMeta(st) {
    if (!st || typeof st !== 'object') return false;
    var changed = false;
    ['pendingDeletes', 'pendingCount', 'pendingItems', 'pending'].forEach(function (k) {
      if (st[k] !== undefined) { delete st[k]; changed = true; }
      if (st._googleSync && st._googleSync[k] !== undefined) {
        delete st._googleSync[k]; changed = true;
      }
    });
    return changed;
  }
  function rowMatchesServerRow(row, serverRows) {
    return (serverRows || []).some(function (r) {
      return String(r.id) === String(row.id) ||
        (row.googleId && r.googleId === row.googleId) ||
        (row._clientMutationId && r._clientMutationId === row._clientMutationId);
    });
  }
  /* Resposta do servidor com outbox zerado (pending=0): tombstone local
     ausente do appState já foi confirmada/removida no servidor — limpa em
     vez de ressuscitar pela fila durável e reempurrar (revisão subindo).
     Tombstone presente mas sem item no outbox: exclusão done/gone, marca
     confirmada. Só roda com appState do servidor (ele já viu o estado
     empurrado antes do sync), nunca por status isolado. */
  function reconcileServerDeletes(st, result) {
    if (!st || !result || !result.appState) return false;
    var pendingItems = Array.isArray(result.pendingItems) ? result.pendingItems : null;
    if (result.failures && result.failures.length) return stripStaleSyncMeta(st);
    if (Number(result.pending || 0) > 0 && !(pendingItems && pendingItems.length)) return false;
    var changed = stripStaleSyncMeta(st);
    [['tasks', 'tarefa'], ['events', 'evento']].forEach(function (pair) {
      var key = pair[0];
      if (!Array.isArray(st[key])) return;
      var serverRows = result.appState[key] || [];
      var before = st[key].length;
      st[key] = st[key].filter(function (row) {
        if (!row.deletedAt || !row.googleId || isDeleteConfirmed(row)) return true;
        var inOutbox = (pendingItems || []).some(function (i) {
          return (i.kind === (key === 'tasks' ? 'task' : 'event')) &&
            ((i.localId && String(i.localId) === String(row.id)) ||
             (i.googleId && i.googleId === row.googleId) ||
             (i.operation === 'delete' && i.title && row.title && i.title === row.title));
        });
        if (inOutbox) return true;
        /* Apagado há pouco: o servidor pode ainda não ter visto. Fica pendente. */
        if (!rowMatchesServerRow(row, serverRows)) return Date.now() - Date.parse(row.deletedAt) < 15 * 60000;
        /* Só vale como apagado no Google se o servidor confirmou ESTA linha. Não estar na
           fila não prova nada: pode ter sido apagada enquanto a sincronização corria. */
        var sv = serverRows.filter(function (r) { return r.googleId === row.googleId && isDeleteConfirmed(r); })[0];
        if (!sv) return true;
        row._googleDeleteConfirmedAt = sv._googleDeleteConfirmedAt;
        row._googleUpload = 'deleted';
        changed = true;
        return true;
      });
      if (st[key].length !== before) changed = true;
    });
    return changed;
  }
  function isPendingLikeRow(r) {
    /* Linha já vinculada ao Google só é pendente com edição REAL
       (hash do conteúdo divergente) ou exclusão. Antes qualquer linha
       bound era reaplicada sobre o remoto no merge por diferença
       cosmética de JSON, gerando push -> servidor reescreve -> ciclo. */
    if (!r) return false;
    if (isEligibleGoogleUpload(r) || isHeldGoogleRow(r)) return true;
    if (r.deletedAt && r.googleId) return !isDeleteConfirmed(r);
    if (r.googleId && r._googleHash)
      return !googleHashMatches(r, r.startAt || r.date && r.calendarId ? 'event' : 'task') &&
        !googleHashMatches(r, 'event') && !googleHashMatches(r, 'task');
    return r._origin === 'local-create' && !r.googleId;
  }
  /* Reaplica o estado local pendente sobre o remoto sem apagar nada:
     linhas que faltam no remoto entram; linhas divergentes locais vencem
     (exceto vínculo Google remoto mais novo que cópia pending antiga). */
  /* Acessos rápidos NUNCA somem em merge: união por id dos dois lados,
     respeitando tombstones (deletedIds/removed). Era a causa de "salvei
     e sumiu": pull/resposta do servidor com settings antigo sobrescrevia
     settings inteiro quando a fila ainda não tinha o acesso novo
     (save agrupa o aviso em 250ms) e o setState gravava por cima da
     cópia local. */
  function mergeQuickLinksInto(targetState, sourceState) {
    var s = sourceState && sourceState.settings && sourceState.settings.quickLinks;
    if (!targetState || !s || !Array.isArray(s.added)) return false;
    targetState.settings = targetState.settings || {};
    var t = targetState.settings.quickLinks || { added: [], order: null, removed: [] };
    var deleted = {};
    (t.deletedIds || []).concat(s.deletedIds || []).forEach(function (id) { deleted[String(id)] = 1; });
    var removed = {};
    (t.removed || []).concat(s.removed || []).forEach(function (id) { removed[String(id)] = 1; });
    var byId = {}, orderIds = [];
    (t.added || []).concat(s.added || []).forEach(function (q) {
      if (!q || q.id == null || deleted[String(q.id)]) return;
      if (!byId[String(q.id)]) orderIds.push(String(q.id));
      byId[String(q.id)] = clone(q);
    });
    var added = orderIds.map(function (id) { return byId[id]; });
    var pref = (Array.isArray(s.order) && s.order.length) ? s.order : t.order;
    var order = null;
    if (Array.isArray(pref) && pref.length) {
      order = pref.map(String).filter(function (id) { return byId[id]; });
      orderIds.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    }
    var next = { added: added, order: order,
      removed: Object.keys(removed), deletedIds: Object.keys(deleted) };
    if (JSON.stringify(t) === JSON.stringify(next)) return false;
    targetState.settings.quickLinks = next;
    return true;
  }
  function liveCount(rows){return (rows||[]).filter(function(r){return r&&!r.deletedAt}).length}
  /* Tombstones de exclusão da usuária: união dos dois lados, nunca
     ressuscita página/base apagada em pull/merge antigo. */
  function mergeTombstonesInto(target, source) {
    if (!target || !source || !source.settings || !source.settings.tombstones) return false;
    target.settings = target.settings || {};
    var t = target.settings.tombstones = target.settings.tombstones || {items:{},bases:{}};
    t.items = t.items || {}; t.bases = t.bases || {};
    var changed = false, s = source.settings.tombstones;
    ['items','bases'].forEach(function (k) {
      Object.keys(s[k] || {}).forEach(function (id) {
        if (!t[k][id] || String(s[k][id]) > String(t[k][id])) { t[k][id] = s[k][id]; changed = true; }
      });
    });
    return changed;
  }
  function applyTombstones(st) {
    var t = st && st.settings && st.settings.tombstones; if (!t) return false;
    var changed = false;
    (st.items || []).forEach(function (it) {
      var ts = (t.items || {})[String(it.id)];
      if (ts && !it.deletedAt && String(it.updatedAt || '') <= String(ts)) { it.deletedAt = ts; it.updatedAt = ts; changed = true; }
      /* restaurado depois: limpa tombstone */
      if (ts && !it.deletedAt && String(it.updatedAt || '') > String(ts)) { delete t.items[String(it.id)]; changed = true; }
    });
    if (Array.isArray(st.bases) && t.bases && Object.keys(t.bases).length) {
      var before = st.bases.length;
      st.bases = st.bases.filter(function (b) { return !t.bases[String(b.id)]; });
      if (st.bases.length !== before) changed = true;
    }
    return changed;
  }
  function isRichState(st){return !!(st&&(liveCount(st.items)>0||liveCount(st.boards)>0||liveCount(st.inbox)>0||liveCount(st.books)>0||liveCount(st.shows)>0||liveCount(st.places)>0||((st.reviews&&st.reviews.sets)||[]).length>0))}
  function isNearEmptyState(st){return !isRichState(st)}
  function protectRichState(merged,rich,weak){
    if(!isRichState(rich)||!isNearEmptyState(weak))return merged;
    var out=clone(rich);mergeGoogleRows(out,weak);mergeQuickLinksInto(out,weak);return out;
  }
  /* _ia = hora em que o conector do Claude mexeu na linha (função mcp). */
  function iaNewer(cur, r) { return !!(cur && cur._ia && String(cur._ia) > String(r && r.updatedAt || '')); }
  /* Hora da última mudança da linha (edição ou exclusão). */
  function rowTime(r) { var u = String(r && r.updatedAt || ''), d = String(r && r.deletedAt || ''); return u > d ? u : d; }
  /* Base comum: como estava cada ajuste (e as revisões) na última versão confirmada
     pelo servidor. Diz quem mudou de verdade: ajuste que este aparelho não tocou
     fica com o valor do servidor, em vez de devolver o antigo por cima. */
  var BASE_ROWS = ['bases', 'items', 'relations', 'boards', 'inbox', 'books', 'shows', 'pets', 'shop', 'shopLists', 'food', 'diario', 'places'];
  /* Estas são apagadas de vez (sem lixeira): a base comum diz que sumiu de propósito. */
  var HARD_DELETE = { relations: 1, shop: 1, shopLists: 1, pets: 1, food: 1, diario: 1 };
  function baseKey(ownerId) { return 'ca-base-ajustes:user-' + ownerId; }
  function smallHash(v) { var t = JSON.stringify(canonicalValue(v === undefined ? null : v)) || '', h = 5381; for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0; return t.length + ':' + h.toString(36); }
  function setBaseline(ownerId, st) {
    if (!ownerId || !st) return;
    var out = { s: {}, r: smallHash(st.reviews), k: {} };
    BASE_ROWS.forEach(function (k) { var m = out.k[k] = {}; (st[k] || []).forEach(function (r) { if (rowKey(r)) m[rowKey(r)] = rowTime(r); }); });
    Object.keys(st.settings || {}).forEach(function (k) { out.s[k] = smallHash(st.settings[k]); });
    try { localStorage.setItem(baseKey(ownerId), JSON.stringify(out)); } catch (e) {}
  }
  function getBaseline(ownerId) { try { var b = JSON.parse(localStorage.getItem(baseKey(ownerId)) || 'null'); return b && b.s ? b : null; } catch (e) { return null; } }
  function mergeSettings3(remote, mine, base) {
    var out = clone(remote.settings || {}), my = mine.settings || {}, changed = false, keys = {};
    Object.keys(out).concat(Object.keys(my)).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (k === 'tombstones' || k === 'quickLinks' || k === 'updatedAt') return; /* têm união própria */
      var h = smallHash(my[k]), was = base.s[k] === undefined ? smallHash(undefined) : base.s[k];
      if (h === was || h === smallHash(out[k])) return;
      if (my[k] === undefined) delete out[k]; else out[k] = clone(my[k]);
      changed = true;
    });
    if (String(my.updatedAt || '') > String(out.updatedAt || '')) { out.updatedAt = my.updatedAt; changed = true; }
    if (changed) remote.settings = out;
    return changed;
  }
  /* sameDevice: os dois lados são deste aparelho e "remote" é o mais novo; empate fica com ele. */
  function mergePendingInto(remote, pendingState, fullSnapshot, sameDevice) {
    if (!remote || !pendingState) return false;
    /* Estado vazio/seed nunca sobrescreve conta com dados (login novo,
       pull antigo ou fila velha). Só acessos/Google são unidos. */
    if (fullSnapshot && isNearEmptyState(pendingState) && isRichState(remote)) {
      var ch0 = mergeQuickLinksInto(remote, pendingState);
      if (mergeTombstonesInto(remote, pendingState)) ch0 = true;
      if (applyTombstones(remote)) ch0 = true;
      return ch0;
    }
    var changed = false, known = !sameDevice && (getBaseline(activeOwnerId) || {}).k || {};
    ['bases','items','relations','boards','inbox','books','shows','pets','shop','shopLists','food','diario','places','calendars','taskLists','events','tasks'].forEach(function (k) {
      var rows = Array.isArray(remote[k]) ? remote[k].slice() : [];
      var byId = {}, byGoogle = {}, byMutation = {};
      rows.forEach(function (r, i) {
        if (rowKey(r)) byId[rowKey(r)] = i;
        if (r.googleId) byGoogle[r.googleId] = i;
        if (r._clientMutationId) byMutation[r._clientMutationId] = i;
      });
      (pendingState[k] || []).forEach(function (r) {
        var idx = rowKey(r) != null ? byId[rowKey(r)] : undefined;
        if (idx === undefined && r.googleId) idx = byGoogle[r.googleId];
        if (idx === undefined && r._clientMutationId) idx = byMutation[r._clientMutationId];
        if (idx === undefined) {
          /* Tombstone ausente no remoto já foi confirmada/removida no
             servidor: ressuscitar da fila antiga recriava a pendência e
             reempurrava o estado a cada rodada (revisão subindo). */
          if (r.deletedAt) return; /* tombstone ausente no remoto: já sumiu lá, não ressuscita da fila */
          /* O servidor já teve esta linha e ela saiu de lá, sem edição nova aqui: foi apagada em outro aparelho. */
          var had = known[k] && known[k][rowKey(r)];
          if (had !== undefined && had === rowTime(r)) return;
          var google = k === 'events' || k === 'tasks';
          if (fullSnapshot ? !isMirrorRow(r) : (google || !known[k]) && isPendingLikeRow(r)) { rows.push(clone(r)); changed = true; }
          return;
        }
        var cur = rows[idx];
        if (JSON.stringify(cur) === JSON.stringify(r)) return;
        /* Mudada pelo Claude depois da última edição daqui: a de lá vence. */
        if (iaNewer(cur, r)) return;
        /* Confirmada no remoto vence cópia antiga não confirmada da fila. */
        if (isDeleteConfirmed(cur) && !isDeleteConfirmed(r)) return;
        /* Lixeira mais nova vence cópia viva antiga da fila (dedupe/exclusão
           não ressuscita quando a nuvem/fila reaplica estado anterior). */
        if (cur.deletedAt && !r.deletedAt &&
            (!r.updatedAt || String(r.updatedAt) <= String(cur.deletedAt > (cur.updatedAt||'') ? cur.deletedAt : cur.updatedAt))) return;
        if (cur.mergedInto && !r.deletedAt) return;
        /* A linha mais nova vence SEMPRE, mesmo na fila deste aparelho: a fila leva a
           conta inteira, e linha que ninguém tocou aqui devolvia a versão antiga
           (cliente recém-preenchido voltava a ficar sem título). */
        if (!(r.googleId && !cur.googleId)) {
          var tc = rowTime(cur), tr = rowTime(r);
          if (tc > tr || ((sameDevice || !fullSnapshot) && tc === tr)) return;
        }
        if (cur.googleId && !r.googleId && isEligibleGoogleUpload(r)) return; /* já subiu: bound vence */
        if (!fullSnapshot && !isPendingLikeRow(r) && !(r.updatedAt && (!cur.updatedAt || r.updatedAt > cur.updatedAt))) return;
        rows[idx] = clone(r); changed = true;
      });
      /* Apagada aqui de vez e intocada no servidor desde então: continua apagada. */
      if (fullSnapshot && HARD_DELETE[k] && known[k] && Array.isArray(pendingState[k])) {
        var mine = {}; pendingState[k].forEach(function (r) { mine[rowKey(r)] = 1; });
        var kept = rows.filter(function (r) { var id = rowKey(r); return mine[id] || known[k][id] === undefined || known[k][id] !== rowTime(r); });
        if (kept.length !== rows.length) { rows = kept; changed = true; }
      }
      remote[k] = k === 'calendars' || k === 'taskLists' ? uniqById(rows) : rows;
    });
    if (fullSnapshot) {
      var remoteSettingsBefore = clone(remote.settings || {});
      var pendingSettingsAt = String((pendingState.settings && pendingState.settings.updatedAt) || '');
      var remoteSettingsAt = String((remote.settings && remote.settings.updatedAt) || '');
      var base = sameDevice ? null : getBaseline(activeOwnerId);
      if (base) { if (mergeSettings3(remote, pendingState, base)) changed = true; }
      else if (pendingState.settings && (sameDevice ? pendingSettingsAt > remoteSettingsAt : pendingSettingsAt >= remoteSettingsAt) &&
          JSON.stringify(remote.settings) !== JSON.stringify(pendingState.settings)) {
        remote.settings = clone(pendingState.settings); changed = true;
        mergeTombstonesInto(remote, { settings: remoteSettingsBefore });
      }
      if (mergeQuickLinksInto(remote, pendingState)) changed = true;
      if (mergeQuickLinksInto(remote, { settings: remoteSettingsBefore })) changed = true;
      if (!sameDevice && pendingState.reviews && (!base || smallHash(pendingState.reviews) !== base.r) &&
          JSON.stringify(remote.reviews) !== JSON.stringify(pendingState.reviews)) {
        remote.reviews = clone(pendingState.reviews); changed = true;
      }
    } else if (mergeQuickLinksInto(remote, pendingState)) changed = true;
    if (mergeTombstonesInto(remote, pendingState)) changed = true;
    if (applyTombstones(remote)) changed = true;
    return changed;
  }
  function schedulePushRetry(ownerId) {
    if (pushRetryTimer) return;
    var delays = [2000, 5000, 10000, 30000, 60000];
    var delay = delays[Math.min(pushRetryAttempt, delays.length - 1)];
    pushRetryAttempt++;
    pushRetryTimer = setTimeout(function () {
      pushRetryTimer = null;
      if (!isCurrentOwner(ownerId) || !sb || !user) return;
      if (!hasPendingLocal(ownerId)) { pushRetryAttempt = 0; return; }
      safePush(true).then(function (ok) {
        if (ok && !hasPendingLocal(ownerId)) pushRetryAttempt = 0;
        else if (hasPendingLocal(ownerId)) schedulePushRetry(ownerId);
      });
    }, delay);
  }

  /* UUID determinístico a partir de texto (para espelhar ids locais) */
  function detUuid(text) {
    var h1 = 0x811c9dc5, h2 = 0x01000193, out = '', i, x;
    for (i = 0; i < text.length; i++) { h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0; h2 = Math.imul(h2 ^ (text.charCodeAt(i) + i), 0x85ebca6b) >>> 0; }
    var seed = [h1, h2, Math.imul(h1 ^ h2, 0x27d4eb2f) >>> 0, Math.imul(h1 + h2, 0x165667b1) >>> 0];
    for (i = 0; i < 16; i++) { x = (seed[i >> 2] >> ((i % 4) * 8)) & 255; out += (x + 256).toString(16).slice(1); }
    return out.slice(0, 8) + '-' + out.slice(8, 12) + '-4' + out.slice(13, 16) + '-a' + out.slice(17, 20) + '-' + out.slice(20, 32);
  }
  function uid(localId) { return detUuid((user ? user.id : 'local') + ':' + String(localId)); }
  function isUuid(v) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '')); }

  /* ---------------- Isolamento por conta ----------------
     O estado local é separado por dono (ver AppState.setOwner no index).
     Trocar de conta ou sair limpa a tela na hora e descarta token/flags do
     Google da conta anterior; respostas atrasadas de pull/push/Google de
     outra conta são ignoradas pelos guardas de ownerId. */
  function googleFlagKey() { return 'ca-google-connected:' + (activeOwnerId || 'guest'); }
  function markGoogleConnected() { try { localStorage.setItem(googleFlagKey(), '1'); } catch (e) {} }
  function clearGoogleSession() {
    googleToken = null; googleTokenSource = null; googleNeedsReconnect = false;
    googleTokenExpiresAt = 0;
    if (googleRenewTimer) { clearTimeout(googleRenewTimer); googleRenewTimer = null; }
    googleScopeBlocked = false; googleScopeWarned = false;
    rejectedProviderToken = null; validatingProviderToken = null; googleSyncQueued = false;
    serverSync = { checked: false, available: false, connected: false, pending: 0,
      lastSyncAt: null, nextAttemptAt: null, needsReconnect: false, checking: null };
    if (googleRetryTimer) { clearTimeout(googleRetryTimer); googleRetryTimer = null; }
    if (typeof googleAutoTimer !== 'undefined' && googleAutoTimer) clearTimeout(googleAutoTimer);
  }
  function isCurrentOwner(ownerId) {
    return (ownerId ? String(ownerId) : null) === activeOwnerId &&
      (!window.AppState || !window.AppState.getOwner || window.AppState.getOwner() === activeOwnerId);
  }
  function storedOwner() {
    try {
      var s = JSON.parse(localStorage.getItem('sb-' + new URL(CFG.SUPABASE_URL).hostname.split('.')[0] + '-auth-token') || 'null');
      return s && s.refresh_token && s.user && s.user.id ? String(s.user.id) : null;
    } catch (e) { return null; }
  }
  function serverFlag(v) {
    var k = 'ca-google-server:' + (activeOwnerId || 'guest');
    try { if (v === undefined) return localStorage.getItem(k) === '1'; if (v) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch (e) {}
    return !!v;
  }
  var sessionTimer = null, sessionTry = 0;
  function recheckSession() {
    if (user || !activeOwnerId) return;
    if (sessionTimer) { clearTimeout(sessionTimer); sessionTimer = null; }
    initSupabase().then(function () {
      if (!sb || user) return;
      return sb.auth.getSession().then(function (r) { if (!user) applyAuthSession(r.data && r.data.session, 'RETRY'); });
    }).catch(function () { retrySession(); });
  }
  function retrySession() {
    if (sessionTimer) return;
    sessionTimer = setTimeout(function () { sessionTimer = null; recheckSession(); }, Math.min(60000, 3000 * Math.pow(2, sessionTry++)));
  }
  window.addEventListener('online', recheckSession);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') recheckSession(); });
  /* Pede ao navegador para não apagar os dados do app quando faltar espaço. */
  function keepStorage() {
    try { if (navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(function () {}); } catch (e) {}
  }
  function applyAuthSession(session, event) {
    var nextUser = session ? session.user : null;
    var nextId = nextUser ? String(nextUser.id) : null;
    /* Sem resposta da internet a sessão volta vazia, mas continua guardada:
       isso não é sair da conta. Mantém tudo na tela e tenta de novo. */
    if (!nextUser && event !== 'SIGNED_OUT' && activeOwnerId && storedOwner() === activeOwnerId) {
      user = null; setSyncIndicator('pending', 'Reconectando à sua conta…'); retrySession();
      return false;
    }
    sessionTry = 0; if (sessionTimer) { clearTimeout(sessionTimer); sessionTimer = null; }
    var arrived = !!nextUser && !user;
    var changed = nextId !== activeOwnerId;
    if (changed) {
      clearGoogleSession();
      pushQueued = false; pushWaiters = [];
      if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
      if (pushRetryTimer) { clearTimeout(pushRetryTimer); pushRetryTimer = null; }
      pushRetryAttempt = 0;
      activeOwnerId = nextId; pulledOwners = {}; emptyPushVerified = {}; rtStop();
      if (window.AppState && window.AppState.setOwner) window.AppState.setOwner(nextId);
    }
    user = nextUser;
    userIsGoogle = isGoogleIdentity(nextUser);
    refreshPushState().then(function () { renderPushUi(); syncPushSubscriptionOwner(); });
    renderCloudBtn();
    if (arrived) { keepStorage(); setTimeout(function () { window.dispatchEvent(new CustomEvent('cloud-ready')); }, 0); }
    if (user) {
      var ownerAtLogin = activeOwnerId;
      pullState();
      /* Servidor primeiro: se a Edge Function já está conectada, ela cuida
         de tudo e o navegador não chama o Google. Só sem função/conexão é
         que o caminho silencioso do navegador entra como reserva. */
      checkServerSync().then(function (status) {
        if (!isCurrentOwner(ownerAtLogin)) return;
        if (status && status.connected) {
          /* Pendência já done foi confirmada pelo status: sem pendência
             real, abrir o app não dispara sync nem push. */
          serverFlag(true);
          if (pendingGoogleRows() > 0)
            googleSync({ silent: true, auto: true }).catch(function () {});
          return;
        }
        /* Já funciona pelo servidor e só não respondeu agora: não abre
           janela do Google por causa disso. */
        if (status && status.available) serverFlag(false);
        else if (serverFlag()) return;
        var hasProviderToken = adoptProviderToken(session);
        if (hasGoogle && !googleToken && !hasProviderToken && userIsGoogle) autoConnectGoogleAfterLogin();
        else if (hasGoogle && !googleToken && !hasProviderToken && !googleScopeBlocked && googleWasConnected())
          setTimeout(function () { if (user) googleSync({ silent: true, auto: true }).catch(function () {}); }, 800);
        else if (hasGoogle && googleToken)
          setTimeout(function () { if (user) googleSync({ silent: true, auto: true }).catch(function () {}); }, 800);
      }).catch(function () {});
    } else {
      setSyncIndicator('pending', 'Sem conta · modo local neste navegador');
    }
    return changed;
  }

  /* ---------------- Supabase: cliente, login, sincronização ---------------- */
  function initSupabase() {
    if (!hasSupabase) return Promise.resolve(null);
    if (sb) return Promise.resolve(sb);
    return loadScript('supabase.js?v=' + SW_VERSION).then(function () {
      sb = window.LiApp ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { flowType: 'pkce' } })
        : window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
      return sb.auth.getSession().then(function (r) {
        sb.auth.onAuthStateChange(function (_e, session) { applyAuthSession(session, _e); });
        applyAuthSession(r.data && r.data.session, 'INITIAL_SESSION');
        return sb;
      });
    });
  }

  /* Login com Google já autoriza Agenda+Tarefas: o token do provedor da
     sessão Supabase é usado direto nas APIs, sem segunda autorização.
     Rota escolhida: Supabase signInWithOAuth com scopes calendar/tasks.
     (GIS sozinho não devolve ID token para signInWithIdToken — o token
     client só entrega access token; juntar One Tap + token client seriam
     duas autorizações. O GIS aqui só renova o access token em silêncio
     depois que o consentimento já foi dado no login.) */
  function isGoogleIdentity(u) {
    if (!u) return false;
    var md = u.app_metadata || {};
    if (md.provider === 'google') return true;
    if (Array.isArray(md.providers) && md.providers.indexOf('google') >= 0) return true;
    return Array.isArray(u.identities) && u.identities.some(function (i) { return i && i.provider === 'google'; });
  }
  function googleSingleLoginOkKey() { return 'ca-google-single-login-ok:' + (activeOwnerId || 'guest'); }
  function googleSingleLoginOk() { try { return localStorage.getItem(googleSingleLoginOkKey()) === '1'; } catch (e) { return false; } }
  function markGoogleSingleLoginOk() {
    markGoogleConnected();
    googleScopeWarned = false;
    try {
      localStorage.setItem(googleSingleLoginOkKey(), '1');
      localStorage.removeItem('ca-google-reconnect-warned:' + (activeOwnerId || 'guest'));
      sessionStorage.removeItem('ca-google-single-login-reauth:' + (activeOwnerId || 'guest'));
    } catch (e) {}
  }
  /* Access token do Google dura ~1h e o Supabase não o renova (o
     provider_refresh_token exigiria o client secret para trocar, que nunca
     fica no navegador). Renovação silenciosa via GIS com prompt vazio:
     consentimento já dado = sem tela nova, sempre que o Google permitir. */
  function scheduleGoogleRenewal(expiresInSec) {
    if (googleRenewTimer) { clearTimeout(googleRenewTimer); googleRenewTimer = null; }
    var secs = +expiresInSec;
    googleTokenExpiresAt = secs > 0 ? Date.now() + secs * 1000 : 0;
    if (!googleTokenExpiresAt) return;
    var delay = Math.max(30000, googleTokenExpiresAt - Date.now() - 5 * 60000);
    googleRenewTimer = setTimeout(function () {
      googleRenewTimer = null;
      if (!user || !googleToken) return;
      googleConnect(true).then(function () {
        return googleSync({ silent: true, auto: true }).catch(function () {});
      }).catch(function (err) {
        if (isTransientSyncError(err)) {
          setSyncIndicator('pending', 'Sincronização aguardando conexão');
          return;
        }
        googleNeedsReconnect = true;
        setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
      });
    }, delay);
  }
  /* Aviso de escopo UMA vez por episódio: nada de toast repetido a cada
     modificação/foco. O estado fica no indicador da nuvem + painel. */
  function warnGoogleScopeOnce() {
    var key = 'ca-google-reconnect-warned:' + (activeOwnerId || 'guest');
    try {
      if (localStorage.getItem(key) === '1') { googleScopeWarned = true; return; }
      localStorage.setItem(key, '1');
    } catch (e) {
      if (googleScopeWarned) return;
    }
    googleScopeWarned = true;
    toast('Falta só confirmar sua conta Google uma vez para incluir Agenda e Tarefas: toque na nuvem → Entrar com Google de novo. Suas pendências estão salvas no app.');
  }
  function markGoogleScopeBlocked(usedToken) {
    if (usedToken && googleToken && usedToken !== googleToken) return; /* resposta atrasada de token já trocado */
    if (googleToken && googleTokenSource === 'provider') rejectedProviderToken = googleToken;
    else if (usedToken && googleTokenSource === 'provider') rejectedProviderToken = usedToken;
    googleToken = null; googleTokenSource = null;
    googleScopeBlocked = true; googleNeedsReconnect = true; googleSyncQueued = false;
    if (typeof googleAutoTimer !== 'undefined' && googleAutoTimer) clearTimeout(googleAutoTimer);
    setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
    setStatus('Falta confirmar sua conta Google uma vez para incluir Agenda e Tarefas.');
    warnGoogleScopeOnce();
  }
  function adoptProviderToken(session) {
    if (!session || !session.user || String(session.user.id) !== activeOwnerId || !session.provider_token) return false;
    var token = session.provider_token, ownerId = String(session.user.id);
    if (token === googleToken || token === validatingProviderToken) return true;
    /* Token GIS já válido nunca é sobrescrito pelo provider_token antigo da
       sessão Supabase (era isso que reintroduzia o 403 em loop). */
    if (googleToken && googleTokenSource === 'gis') return true;
    if (token === rejectedProviderToken) {
      googleScopeBlocked = true; googleNeedsReconnect = true;
      setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
      return true; /* já sabemos que não serve: não tentar de novo */
    }
    validatingProviderToken = token;
    /* Confere os escopos antes de usar nas APIs: sessão antiga (só login)
       não tem calendar/tasks e gerava 403 a cada sincronização. */
    fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (info) {
        if (validatingProviderToken === token) validatingProviderToken = null;
        if (!isCurrentOwner(ownerId)) return;
        if (googleToken && googleTokenSource === 'gis') return;
        var scope = info && info.scope ? String(info.scope) : '';
        if (scope && (scope.indexOf('auth/calendar') < 0 || scope.indexOf('auth/tasks') < 0)) {
          rejectedProviderToken = token;
          googleScopeBlocked = true; googleNeedsReconnect = true;
          setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
          /* cai para o GIS automaticamente (silencioso, 1x por sessão);
             se o navegador exigir gesto, o aviso único + painel resolvem */
          autoConnectGoogleAfterLogin();
          return;
        }
        googleToken = token; googleTokenSource = 'provider';
        googleNeedsReconnect = false; googleScopeBlocked = false; googleScopeWarned = false;
        markGoogleSingleLoginOk();
        scheduleGoogleRenewal(info && info.expires_in);
        setSyncIndicator('ok', 'Google Agenda e Tarefas conectados');
        if (hasGoogle) setTimeout(function () { googleSync({ silent: true, auto: true }).catch(function () {}); }, 600);
      })
      .catch(function () {
        /* tokeninfo inacessível: adota provisoriamente; o 403 reativo abaixo
           descarta o token e pausa o automático se faltar escopo */
        if (validatingProviderToken === token) validatingProviderToken = null;
        if (!isCurrentOwner(ownerId) || (googleToken && googleTokenSource === 'gis')) return;
        googleToken = token; googleTokenSource = 'provider'; googleNeedsReconnect = false;
        markGoogleConnected();
        if (hasGoogle) setTimeout(function () { googleSync({ silent: true, auto: true }).catch(function () {}); }, 600);
      });
    return true;
  }
  function autoConnectGoogleAfterLogin() {
    var tried = false;
    try { tried = sessionStorage.getItem('ca-google-autoconnect:' + (activeOwnerId || 'guest')) === '1'; } catch (e) {}
    if (tried) return;
    try { sessionStorage.setItem('ca-google-autoconnect:' + (activeOwnerId || 'guest'), '1'); } catch (e) {}
    setTimeout(function () {
      googleConnect(true).then(function () {
        /* Conectou: falha de sincronização daqui em diante é transitória e
           silenciosa (fila tenta de novo), nunca aviso de reconectar. */
        return googleSync({ silent: true, auto: true }).catch(function () {});
      }).catch(function (err) {
        if (isTransientSyncError(err)) {
          syncLog('renovação adiada', classifySyncError(err));
          setSyncIndicator('pending', 'Sincronização aguardando conexão');
          return;
        }
        /* silencioso não deu: só avisa. O app nunca abre a tela do Google
           sozinho; a usuária confirma pela nuvem quando quiser. */
        googleNeedsReconnect = true;
        setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
        warnGoogleScopeOnce();
      });
    }, 600);
  }
  function googleOAuthOptions(reauth) {
    /* Uma autorização só: conta do app + Agenda + Tarefas. prompt=consent
       só na reautorização (sessão antiga sem escopos); no login normal o
       Google não pede consentimento de novo se já foi dado. */
    var qp = { access_type: 'offline' };
    if (reauth) qp.prompt = 'consent';
    return { provider: 'google', options: {
      redirectTo: location.href.split('#')[0],
      scopes: 'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks', /* openid/email/profile o Supabase já pede */
      queryParams: qp } };
  }
  function signInWithGoogle(reauth) {
    return initSupabase().then(function () {
      if (!sb) throw new Error('Supabase não configurado');
      var o = googleOAuthOptions(reauth);
      /* aplicativo instalado: o Google só aceita login pelo navegador; entrar.html devolve para o app */
      if (window.LiNativo) { o.options.redirectTo = location.origin + '/entrar.html'; o.options.skipBrowserRedirect = true; }
      return sb.auth.signInWithOAuth(o);
    }).then(function (r) {
      if (r && r.error) throw r.error;
      if (window.LiNativo && r && r.data && r.data.url) window.LiNativo.open(r.data.url);
      return r; /* navegador redireciona para o Google e volta já conectado */
    });
  }
  function isGoogleRow(x) { return x && (x.source === 'google' || x.googleId); }
  /* Espelho/migração: veio do Google (ids ev-N/task-N da importação, ou
     source google sem googleId). Nunca reenviar via POST — no máximo adotar
     o googleId quando casar com o que desceu do Google. */
  function isMirrorRow(x) {
    return !!(x && !x.googleId && (x._mirror || /^(ev|task|gtask)-\d+$/.test(String(x.id)) || x.source === 'google'));
  }
  /* GARANTIA ANTI-FANTASMA: POST só para item criado explicitamente pela
     usuária neste app (_origin='local-create'), com id de mutação estável e
     estado pending/sending. Espelho, migração, seed, importação, item de
     base e qualquer linha antiga/sem origem NUNCA viram POST. Na dúvida,
     a linha fica retida e visível no painel, em vez de criar fantasma. */
  function isEligibleGoogleUpload(x) {
    return !!(x && !x.googleId && !x.deletedAt && !isMirrorRow(x) &&
      x._origin === 'local-create' && x._clientMutationId &&
      (x._googleUpload === 'pending' || x._googleUpload === 'sending'));
  }
  function isHeldGoogleRow(x) {
    return !!(x && !x.googleId && !x.deletedAt && !isMirrorRow(x) && !isEligibleGoogleUpload(x));
  }
  function heldGoogleRows(st) {
    st = st || state() || {};
    return (st.tasks || []).filter(isHeldGoogleRow).length +
           (st.events || []).filter(isHeldGoogleRow).length;
  }
  /* Grava claim/vínculo no estado real imediatamente (localStorage via
     AppState), sem esperar o fim do sync: se a aba fechar ou um pull antigo
     voltar, a linha já está marcada e não é reenviada. */
  function persistGoogleRowPatch(kind, localId, mutationId, patch, ownerId) {
    var cur = state(); if (!cur || !isCurrentOwner(ownerId)) return false;
    var rows = cur[kind === 'task' ? 'tasks' : 'events'] || [], found = false;
    rows.forEach(function (r) {
      if (String(r.id) === String(localId) || (mutationId && r._clientMutationId === mutationId)) {
        Object.assign(r, patch); found = true;
      }
    });
    if (found && window.AppState) window.AppState.setState(cur, { source: 'google', render: false, ownerId: ownerId });
    return found;
  }
  /* Lock entre abas/janelas: Web Locks quando disponível; senão lease em
     localStorage com expiração. Syncs paralelos serializam, nunca POSTam
     a mesma mutação ao mesmo tempo. */
  var googleTabId = 'tab-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  function withGoogleSyncLock(ownerId, fn) {
    var name = 'calendario-google-sync:' + (ownerId || 'guest');
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) {
      /* Sem timeout, uma aba travada segurava o lock e a sincronização
         ficava "pausada" para sempre nesta aba. */
      if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
        return navigator.locks.request(name, { signal: AbortSignal.timeout(20000) }, fn)
          .catch(function (e) {
            if (e && (e.name === 'AbortError' || e.name === 'TimeoutError'))
              return { events: 0, tasks: 0, sent: 0, failures: [], skipped: true, reason: 'lock_timeout' };
            throw e;
          });
      }
      return navigator.locks.request(name, fn);
    }
    var key = name + ':lease', started = Date.now();
    function acquire() {
      try {
        var raw = localStorage.getItem(key), lease = raw ? JSON.parse(raw) : null;
        if (!lease || lease.expires < Date.now() || lease.tab === googleTabId) {
          localStorage.setItem(key, JSON.stringify({ tab: googleTabId, expires: Date.now() + 30000 }));
          var check = JSON.parse(localStorage.getItem(key) || '{}');
          if (check.tab === googleTabId) return Promise.resolve(true);
        }
      } catch (e) { return Promise.resolve(true); }
      if (Date.now() - started > 30000) return Promise.resolve(false);
      return new Promise(function (res) { setTimeout(res, 100); }).then(acquire);
    }
    return acquire().then(function (got) {
      if (!got) return { events: 0, tasks: 0, sent: 0, failures: [], skipped: true };
      var renew = setInterval(function () {
        try { localStorage.setItem(key, JSON.stringify({ tab: googleTabId, expires: Date.now() + 30000 })); } catch (e) {}
      }, 10000);
      function release() {
        clearInterval(renew);
        try { var l = JSON.parse(localStorage.getItem(key) || '{}'); if (l.tab === googleTabId) localStorage.removeItem(key); } catch (e) {}
      }
      return Promise.resolve().then(fn).then(function (r) { release(); return r; },
        function (e) { release(); throw e; });
    });
  }
  /* Nunca deixar um pull do Supabase apagar eventos/tarefas recém-puxados do
     Google: une as linhas do Google locais que faltam no remoto (local vence
     em empate, pois pode ser a sincronização mais recente). */
  function mergeGoogleRows(remote, local) {
    var changed = false;
    ['calendars', 'taskLists', 'events', 'tasks'].forEach(function (k) {
      var rows = Array.isArray(remote[k]) ? remote[k].slice() : [];
      var byId = {};
      rows.forEach(function (r, i) { byId[String(r.id)] = i; if (r.googleId) byId['g:' + r.googleId] = i;
        if (r._clientMutationId) byId['m:' + r._clientMutationId] = i; });
      (local && local[k] || []).forEach(function (r) {
        if (!isGoogleRow(r) && k !== 'calendars' && k !== 'taskLists') return;
        if (k === 'calendars' || k === 'taskLists') { if (!r.googleId && r.source !== 'google') return; }
        var idx = byId[String(r.id)];
        if (idx === undefined && r.googleId) idx = byId['g:' + r.googleId];
        if (idx === undefined && r._clientMutationId) idx = byId['m:' + r._clientMutationId];
        if (idx !== undefined && iaNewer(rows[idx], r)) return;
        /* vínculo Google local vence cópia remota antiga ainda pending */
        if (idx !== undefined && r.googleId && !rows[idx].googleId) { rows[idx] = r; changed = true; return; }
        if (idx !== undefined && rowTime(rows[idx]) > rowTime(r)) return; /* a mais nova vence */
        if (idx === undefined) { rows.push(r); changed = true; }
        else if (JSON.stringify(canonicalValue(rows[idx])) !== JSON.stringify(canonicalValue(r)) &&
                 (isPendingLikeRow(r) || !rows[idx].startAt && !rows[idx].due)) {
          /* Só edição real local vence o remoto; diferença cosmética
             (campo derivado/volátil) não vira push de novo. */
          rows[idx] = r; changed = true;
        }
      });
      remote[k] = k === 'calendars' || k === 'taskLists' ? uniqById(rows) : rows;
    });
    if (local && local._googleSyncedAt && local._googleSyncedAt > (remote._googleSyncedAt || 0)) {
      remote._googleSyncedAt = local._googleSyncedAt; changed = true;
    }
    return changed;
  }

  function hasContent(S) {
    return !!(S && ((S.items || []).length || (S.events || []).length || (S.tasks || []).length ||
      (S.boards || []).length || (S.inbox || []).length || (S.books || []).length || (S.shows || []).length || (S.places || []).length));
  }
  /* Primeiro login com dados dos dois lados: unir por id em vez de apagar um lado */
  function mergeUnion(target, source) {
    ['bases', 'items', 'relations', 'boards', 'inbox', 'books', 'shows', 'pets', 'shop', 'shopLists', 'food', 'diario', 'places', 'calendars', 'taskLists', 'events', 'tasks'].forEach(function (k) {
      var rows = Array.isArray(target[k]) ? target[k].slice() : [];
      var byId = {};
      function indexRow(r, i) { byId[String(r.id)] = i; if (r.googleId) byId['g:' + r.googleId] = i;
        if (r._clientMutationId) byId['m:' + r._clientMutationId] = i; }
      rows.forEach(indexRow);
      (source && source[k] || []).forEach(function (r) {
        var idx = byId[String(r.id)];
        if (idx === undefined && r.googleId) idx = byId['g:' + r.googleId];
        if (idx === undefined && r._clientMutationId) idx = byId['m:' + r._clientMutationId];
        if (idx === undefined) { indexRow(r, rows.length); rows.push(r); }
        else {
          var cur = rows[idx];
          if (cur.googleId && !r.googleId) return; /* bound vence pending antigo */
          if (r.googleId && !cur.googleId) { rows[idx] = r; indexRow(r, idx); return; }
          var curT = cur.deletedAt || cur.updatedAt || '', newT = r.deletedAt || r.updatedAt || '';
          if (newT > curT) { rows[idx] = r; indexRow(r, idx); }
        }
      });
      target[k] = k === 'calendars' || k === 'taskLists' ? uniqById(rows) : rows;
    });
    mergeTombstonesInto(target, source); applyTombstones(target);
    return target;
  }

  /* Tempo real: cada aparelho avisa pelo canal da conta que salvou (só o número da revisão,
     nunca o conteúdo), e os outros aparelhos abertos buscam a novidade na hora. Se o canal
     cair, a conferência a cada 45 s continua valendo. */
  var rtChan = null, rtOwner = null, rtOk = false, rtTimer = null, rtDev = Math.random().toString(36).slice(2, 10);
  function rtStop() { if (rtChan && sb && sb.removeChannel) { try { sb.removeChannel(rtChan); } catch (e) {} } rtChan = null; rtOwner = null; rtOk = false; }
  function rtStart() {
    if (!sb || !user || !sb.channel) return;
    var o = String(user.id);
    if (rtChan && rtOwner === o) return;
    rtStop(); rtOwner = o;
    try {
      rtChan = sb.channel('ld-sync-' + o, { config: { broadcast: { self: false } } });
      rtChan.on('broadcast', { event: 'rev' }, function (m) {
        var p = (m && m.payload) || {};
        if (p.dev === rtDev || !isCurrentOwner(o) || !pulledOwners[o]) return;
        if (p.rev != null && p.rev === lastKnownRevision) return;
        rtPull(o);
      }).subscribe(function (st) { rtOk = st === 'SUBSCRIBED'; if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { var c = rtChan; setTimeout(function () { if (rtChan === c) { rtStop(); rtStart(); } }, 15000); } });
    } catch (e) { rtChan = null; rtOwner = null; }
  }
  function rtPull(o) { clearTimeout(rtTimer); rtTimer = setTimeout(function () { if (!isCurrentOwner(o)) return; if (pushing || pulling) { rtPull(o); return; } pullState(true); }, 350); }
  function rtSend() { if (rtChan && rtOk && lastKnownRevision != null) { try { var x = rtChan.send({ type: 'broadcast', event: 'rev', payload: { rev: lastKnownRevision, dev: rtDev } }); if (x && x.catch) x.catch(function () {}); } catch (e) {} } }

  /* Revisão do servidor cujo conteúdo este aparelho já tem (junto do hash daquele conteúdo). */
  function revKey(ownerId) { return 'ca-rev:user-' + ownerId; }
  function setRevMark(ownerId) { try { localStorage.setItem(revKey(ownerId), lastKnownRevision + '|' + getConfirmedHash(ownerId)); } catch (e) {} }
  function sameAsServer(ownerId, rev) {
    if (rev == null) return false;
    if (pulledOwners[ownerId]) return rev === lastKnownRevision;
    /* Primeira conferida ao abrir: só vale se o que está guardado aqui é mesmo o conteúdo daquela revisão. */
    var h = getConfirmedHash(ownerId), local = state(), mark = null;
    try { mark = localStorage.getItem(revKey(ownerId)); } catch (e) {}
    return !!(h && mark === rev + '|' + h && local && !isNearEmptyState(local) &&
      (readPending(ownerId) || stateHash(local) === h));
  }
  /* Antes de baixar tudo, pergunta só o número da revisão. direto = já se sabe que mudou. */
  function pullState(direto) {
    if (!sb || !user) return Promise.resolve();
    var ownerId = String(user.id);
    if (pulling && pullingOwnerId === ownerId) return pulling;
    pullingOwnerId = ownerId;
    var full = function () { return queryWithTimeout(sb.from('settings').select('data,updated_at,state_revision').eq('owner_id', ownerId).maybeSingle(), 20000, 'ler o servidor'); };
    pulling = (direto === true ? full() : queryWithTimeout(sb.from('settings').select('state_revision').eq('owner_id', ownerId).maybeSingle(), 15000, 'conferir revisão').then(function (q) {
      if (!isCurrentOwner(ownerId) || q.error || !q.data || !sameAsServer(ownerId, q.data.state_revision)) return full();
      lastKnownRevision = q.data.state_revision; pulledOwners[ownerId] = true; rtStart();
      return null;
    })).then(function (r) {
      if (!isCurrentOwner(ownerId)) return;
      if (!r) {
        if (hasPendingLocal(ownerId)) return pushState(true);
        if (!pendingGoogleRows()) setSyncIndicator('ok', 'Sincronizado');
        return;
      }
      if (r.error) throw r.error;
      if (r.data && r.data.state_revision != null) lastKnownRevision = r.data.state_revision;
      var remote = r.data && r.data.data && r.data.data.appState;
      var local = state();
      var pending = readPending(ownerId);
      var savedAt = (r.data && r.data.data && r.data.data.savedAt) || 0;
      if (remote) {
        /* NUNCA substituir apagando pendente: remoto é a base, fila local
           durável (ou linhas pending do estado atual) é reaplicada por cima. */
        var merged = clone(remote);
        stripStaleSyncMeta(merged); stripStaleSyncMeta(remote);
        if (isNearEmptyState(remote) && isRichState(local)) {
          merged = protectRichState(merged, local, remote);
          if (pending && isRichState(pending.state)) mergePendingInto(merged, pending.state, true);
        } else {
        mergeGoogleRows(merged, local);
        if (pending) { mergePendingInto(merged, pending.state, true); if (local) mergePendingInto(merged, local, true); }
        /* Fila não gravou (aparelho sem espaço), mas há edição de verdade aqui: vale como pendente. */
        else if (local) mergePendingInto(merged, local, !!getConfirmedHash(ownerId) && stateHash(local) !== getConfirmedHash(ownerId));
        if (local) mergeQuickLinksInto(merged, local);
        }
        merged._cloudUpdatedAt = savedAt || merged._cloudUpdatedAt || 0;
        /* Pull sem alteração real NÃO chama push: o remoto vira o hash
           confirmado e só diferença de conteúdo do merge reenvia (1x). */
        setConfirmedHash(ownerId, stateHash(remote)); setBaseline(ownerId, remote); setRevMark(ownerId); pulledOwners[ownerId]=true; rtStart();
        window.AppState.setState(merged, { source: 'cloud', ownerId: ownerId });
        var mergedNow = state() || merged;
        if (stateHash(mergedNow) !== getConfirmedHash(ownerId)) {
          writePending(ownerId, mergedNow);
          setSyncIndicator('syncing', 'Salvando…');
          return pushState(true);
        }
        if (pending) { try { localStorage.removeItem(pendingKey(ownerId)); } catch (e) {} }
        syncLog('dados da nuvem atualizados');
        if (!pendingGoogleRows()) setSyncIndicator('ok', 'Sincronizado');
      } else if (local) {
        pulledOwners[ownerId]=true;
        clearConfirmedHash(ownerId); /* servidor vazio: primeiro envio */
        if (!pending) writePending(ownerId, local);
        return pushState(true);
      }
    }).catch(function (e) {
      if (isCurrentOwner(ownerId)) {
        recordCloudError('ler o servidor', e);
        setStatus(cloudDiagnosticsText());
        setSyncIndicator('pending', 'Salvando… aguardando conexão');
        if (hasPendingLocal(ownerId)) schedulePushRetry(ownerId);
      }
    }).then(function () { if (pullingOwnerId === ownerId) { pulling = null; pullingOwnerId = null; } },
            function () { if (pullingOwnerId === ownerId) { pulling = null; pullingOwnerId = null; } });
    return pulling;
  }

  /* Pergunta só o número da revisão; baixa tudo apenas se mudou por fora. */
  var lastRemoteLook = 0;
  function lookRemote() {
    if (!sb || !user || pulling || pushing || document.visibilityState === 'hidden' || Date.now() - lastRemoteLook < 8000) return Promise.resolve();
    var ownerId = String(user.id);
    if (!pulledOwners[ownerId]) return Promise.resolve();
    lastRemoteLook = Date.now();
    return queryWithTimeout(sb.from('settings').select('state_revision').eq('owner_id', ownerId).maybeSingle(), 15000, 'conferir novidades').then(function (r) {
      if (!isCurrentOwner(ownerId) || pushing || !r || r.error || !r.data) return;
      if (r.data.state_revision !== lastKnownRevision) return pullState(true);
    }).catch(function () {});
  }

  /* Botão Atualizar: envia o que falta, relê a nuvem e só responde "ok"
     se a leitura chegou. Google e versão nova vão junto, sem travar. */
  function refreshAll() {
    function limit(p, ms) { return Promise.race([p, new Promise(function (r) { setTimeout(function () { r('demorou'); }, ms); })]); }
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(function (reg) { if (reg && reg.update) return reg.update(); }).catch(function () {});
    if (!activeOwnerId) return Promise.resolve({ ok: false, guest: true });
    return limit(initSupabase().then(function () {
      if (!sb || !user) { recheckSession(); return { ok: false, erro: true }; }
      var ownerId = String(user.id);
      return safePush(true).then(function () {
        return queryWithTimeout(sb.from('settings').select('state_revision').eq('owner_id', ownerId).maybeSingle(), 15000, 'conferir servidor');
      }).then(function (r) {
        if (!r || r.error) return { ok: false, erro: true };
        return pullState(!!(r.data && !sameAsServer(ownerId, r.data.state_revision))).then(function () {
          var google = serverSync.connected || googleToken || googleWasConnected() ? googleSync({ silent: true, force: true }).catch(function () {}) : null;
          var fin = window.Fin && window.Fin.sync ? Promise.resolve(window.Fin.sync()).catch(function () {}) : null;
          return limit(Promise.all([google, fin]), 12000);
        }).then(function () { return { ok: isCurrentOwner(ownerId) && !hasPendingLocal(ownerId) }; });
      });
    }), 40000).then(function (r) { return r === 'demorou' ? { ok: false } : r; });
  }

  function pushState(force) {
    if (!sb || !user) return Promise.resolve(false);
    var ownerId = String(user.id);
    if (!isCurrentOwner(ownerId)) return Promise.resolve(false);
    /* Nunca empurrar seed/local antes do primeiro pull desta conta:
       era a janela que apagava a conta ao abrir em navegador novo. */
    if (!pulledOwners[ownerId]) {
      if (pulling && pullingOwnerId === ownerId)
        return pulling.then(function(){return pulledOwners[ownerId]?pushState(force):false});
      return pullState().then(function(){return pulledOwners[ownerId]?pushState(force):false});
    }
    var now = Date.now();
    /* Dedupe ANTES de enviar: fila antiga duplicada nunca sobe de novo. */
    try { if (window.LiDesignerBasesDedupe) window.LiDesignerBasesDedupe.migrate(); } catch (e) {}
    if (pushing) {
      pushQueued = true;
      return new Promise(function (res) { pushWaiters.push(res); });
    }
    if (!force && now - lastPush < 1500) {
      if (!pushTimer) pushTimer = setTimeout(function () { pushTimer = null; safePush(true); }, 1500 - (now - lastPush));
      setSyncIndicator('syncing', 'Salvando…');
      return Promise.resolve(false);
    }
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    /* Grava a fila durável ANTES da rede, a partir do estado mais novo
       (pendente gravado ou estado atual, o que for mais recente). */
    var pending = readPending(ownerId);
    var cur0 = state();
    if (pending && cur0 && stateHash(pending.state) !== stateHash(cur0)) {
      /* Estado atual pode ter mudança ainda fora da fila (ex.: acesso
         rápido salvo no debounce). Enviar só o snapshot pendente velho
         confirmava o velho e a mudança nova sumia no pull seguinte.
         Mescla os dois e enfileira o resultado. */
      var mergedCur = clone(cur0);
      mergePendingInto(mergedCur, pending.state, true, true);
      mergeQuickLinksInto(mergedCur, cur0);
      if (stateHash(mergedCur) !== getConfirmedHash(ownerId))
        pending = writePending(ownerId, mergedCur);
    }
    if (pending && (pending.hash || stateHash(pending.state)) === getConfirmedHash(ownerId)) {
      try { localStorage.removeItem(pendingKey(ownerId)); } catch (e) {}
      pending = null;
    }
    if (!pending && cur0) {
      /* Sem pendência e conteúdo igual ao confirmado: NÃO inventar
         pendência nem reenviar (era o ciclo: safePush criava pending,
         revisão subia, resposta marcava sujo de novo...). */
      if (getConfirmedHash(ownerId) && stateHash(cur0) === getConfirmedHash(ownerId)) {
        if (!pendingGoogleRows()) setSyncIndicator('ok', 'Sincronizado');
        return Promise.resolve(true);
      }
      pending = writePending(ownerId, cur0);
      if (!pending) return Promise.resolve(true);
    }
    var S = pending ? clone(pending.state) : cur0;
    if (!S) return Promise.resolve(false);
    if (isNearEmptyState(S) && getConfirmedHash(ownerId) && !emptyPushVerified[ownerId]) {
      return queryWithTimeout(sb.from('settings').select('data,state_revision').eq('owner_id', ownerId).maybeSingle(),20000,'conferir servidor antes de estado vazio').then(function(r){
        var remote=r&&r.data&&r.data.data&&r.data.data.appState;
        if (isRichState(remote)) {
          var merged=protectRichState(clone(remote),remote,S);
          setConfirmedHash(ownerId,stateHash(remote));setBaseline(ownerId,remote);
          window.AppState.setState(merged,{source:'cloud',ownerId:ownerId});
          var nowState=state()||merged;
          if(stateHash(nowState)!==getConfirmedHash(ownerId))writePending(ownerId,nowState);
          return pushState(true);
        }
        emptyPushVerified[ownerId]=true;return pushState(force);
      });
    }
    var seq = pending ? pending.seq : null;
    pushing = true; lastPush = now;
    setSyncIndicator('syncing', 'Salvando…');
    function attemptPush(snapshot, snapSeq, retried) {
      var sentAt = Date.now();
      snapshot._cloudUpdatedAt = sentAt;
      var payload = { owner_id: ownerId, data: { appState: snapshot, savedAt: sentAt } };
      try { lastPushBytes = JSON.stringify(payload).length; } catch (e) {}
      /* Só grava se ninguém (Claude, Google, outro aparelho) salvou depois
         da nossa última leitura; senão cai no conflito, que junta os dois. */
      var checked = lastKnownRevision != null;
      var query = checked
        ? sb.from('settings').update(payload).eq('owner_id', ownerId).eq('state_revision', lastKnownRevision)
        : sb.from('settings').upsert(payload, { onConflict: 'owner_id' });
      if (query.select) query = query.select('state_revision,updated_at');
      if (query.maybeSingle) query = query.maybeSingle();
      return queryWithTimeout(query, 25000, 'salvar no servidor').then(function (r) {
        if (r && r.error) throw r.error;
        if (checked && r && !r.data) throw new Error('state_revision conflict');
        if (r && r.data && r.data.state_revision != null) lastKnownRevision = r.data.state_revision;
        /* Confirmação do servidor: só agora a fila daquela sequência limpa.
           Mudança feita durante o envio tem seq maior e continua pendente. */
        setConfirmedHash(ownerId, stateHash(snapshot)); setBaseline(ownerId, snapshot); setRevMark(ownerId);
        clearPendingIf(ownerId, snapSeq);
        pushRetryAttempt = 0;
        lastCloudError = null;
        lastPushAt = Date.now();
        /* Espelho normalizado é secundário: nunca segura a confirmação
           nem o lock de salvamento (1021 eventos iam num upsert só). */
        scheduleMirror(snapshot, ownerId);
        rtSend();
        return sentAt;
      }).catch(function (e) {
        if (!retried && isRevisionConflict(e) && isCurrentOwner(ownerId)) {
          /* Conflito de revisão: relê o remoto, reaplica o pendente por
             cima (sem apagar nada) e tenta uma vez com o estado mesclado. */
          recordCloudError('conflito de revisão, mesclando', e);
          return queryWithTimeout(
            sb.from('settings').select('data,state_revision').eq('owner_id', ownerId).maybeSingle(),
            20000, 'reler o servidor').then(function (r) {
            if (r && r.error) throw r.error;
            if (r && r.data && r.data.state_revision != null) lastKnownRevision = r.data.state_revision;
            if (r && !r.data) lastKnownRevision = null; /* linha ainda não existe: volta a criar */
            var remote = r && r.data && r.data.data && r.data.data.appState;
            var merged = remote ? clone(remote) : clone(snapshot);
            if (remote) mergePendingInto(merged, snapshot, true);
            var newer = readPending(ownerId);
            if (newer && newer.seq !== snapSeq) mergePendingInto(merged, newer.state, true);
            if (remote) {
              /* A tela recebe o resultado junto; sem isso o próximo salvamento
                 devolveria a versão antiga por cima. */
              var live = state();
              if (live) mergePendingInto(merged, live, true);
              setConfirmedHash(ownerId, stateHash(remote)); setBaseline(ownerId, remote);
              window.AppState.setState(merged, { source: 'cloud', ownerId: ownerId });
              merged = clone(state() || merged);
            }
            var rec = writePending(ownerId, merged);
            if (!rec) return Date.now(); /* merge = já confirmado */
            return attemptPush(merged, rec.seq, true);
          });
        }
        throw e;
      });
    }
    return attemptPush(S, seq, false).then(function (sentAt) {
      if (!isCurrentOwner(ownerId)) return false;
      var cur = state();
      if (cur && (cur._cloudUpdatedAt || 0) < sentAt && !hasPendingLocal(ownerId)) {
        cur._cloudUpdatedAt = sentAt;
        window.AppState.setState(cur, { source: 'cloud', render: false, ownerId: ownerId });
      }
      if (hasPendingLocal(ownerId)) {
        setSyncIndicator('syncing', 'Salvando…');
        schedulePushRetry(ownerId);
      } else {
        setStatus(cloudDiagnosticsText());
        if (!pendingGoogleRows()) setSyncIndicator('ok', 'Sincronizado');
        else setSyncIndicator('pending', 'Salvando no Google…');
      }
      return true;
    }).catch(function (e) {
      recordCloudError('salvar', e);
      setStatus(cloudDiagnosticsText());
      setSyncIndicator('pending', 'Salvando… aguardando conexão');
      schedulePushRetry(ownerId); /* retry automático curto, sem foco/manual */
      return false;
    }).then(function (ok) {
      pushing = false;
      if (pushQueued) {
        pushQueued = false;
        var waiters = pushWaiters; pushWaiters = [];
        return safePush(true).then(function (ok2) { waiters.forEach(function (w) { w(ok2); }); return ok2; });
      }
      return ok;
    });
  }

  /* Espelho normalizado nas tabelas do schema (best-effort, RLS por dono) */
  function mirrorTables(S, ownerId) {
    ownerId = ownerId || (user && String(user.id));
    function uid(localId) { return detUuid(ownerId + ':' + String(localId)); }
    var jobs = [];
    function up(table, rows, conflict) {
      if (!rows.length) return;
      /* Em lotes: google_mirror com 1000+ eventos num upsert só estourava
         tempo/tamanho e travava o salvamento junto. */
      var chain = Promise.resolve();
      for (var i = 0; i < rows.length; i += 200) {
        (function (chunk) {
          chain = chain.then(function () {
            return queryWithTimeout(
              sb.from(table).upsert(chunk, conflict ? { onConflict: conflict } : undefined),
              20000, 'espelhar ' + table).then(function (r) {
              if (r && r.error) syncLog('espelho adiado', table, describeCloudError(r.error));
            }).catch(function (e) { syncLog('espelho adiado', table, describeCloudError(e)); });
          });
        })(rows.slice(i, i + 200));
      }
      jobs.push(chain);
    }
    up('bases', (S.bases || []).map(function (b, i) {
      return { id: uid('base:' + b.id), owner_id: ownerId, name: b.name || 'Sem título', color: b.color || null,
        icon: b.icon || null, properties: b.properties || [], views: b.views || [], templates: b.templates || [],
        sort_order: i, deleted_at: b.deletedAt || null };
    }));
    up('items', (S.items || []).map(function (it, i) {
      return { id: uid('item:' + it.id), owner_id: ownerId,
        base_id: it.baseId != null ? uid('base:' + it.baseId) : null,
        parent_id: it.parentId != null ? uid('item:' + it.parentId) : null,
        title: it.title || '', body: it.body || '', blocks: it.blocks || [], icon: it.icon || null,
        cover: it.cover || null, color: it.color || null,
        status: (it.props && it.props.status) || it.status || null,
        item_date: it.date || null, tags: it.tags || [], props: it.props || {},
        pinned: !!it.pinned, sort_order: i, deleted_at: it.deletedAt || null };
    }));
    up('relations', (S.relations || []).map(function (r) {
        return { from: r.fromItemId != null ? r.fromItemId : r.fromId, to: r.toItemId != null ? r.toItemId : r.toId, kind: r.kind || 'link' };
      }).filter(function (r) { return r.from != null && r.to != null && String(r.from) !== String(r.to); })
      .map(function (r) {
        return { id: uid('rel:' + r.from + '>' + r.to + ':' + r.kind), owner_id: ownerId,
          from_item_id: uid('item:' + r.from), to_item_id: uid('item:' + r.to), kind: r.kind };
      }), 'owner_id,from_item_id,to_item_id,kind');
    up('whiteboards', (S.boards || []).map(function (b) {
      return { id: uid('board:' + b.id), owner_id: ownerId, name: b.name || 'Quadro sem título',
        elements: b.elements || [], deleted_at: b.deletedAt || null };
    }));
    up('inbox_items', (S.inbox || []).map(function (x) {
      return { id: uid('inbox:' + x.id), owner_id: ownerId, title: x.title || x.text || '',
        body: x.body || x.text || '', kind: x.kind || 'nota',
        status: x.deletedAt ? 'descartado' : (x.done || x.processedAt ? 'processado' : 'pendente'),
        payload: x, processed_at: x.processedAt || null };
    }));
    var sets = (S.reviews && S.reviews.sets) || [];
    up('review_sets', sets.map(function (s) {
      return { id: uid('rset:' + s.id), owner_id: ownerId,
        item_id: s.itemId != null ? uid('item:' + s.itemId) : null, item_title: s.itemTitle || null,
        title: s.title || 'Revisão', source: s.source || null, status: s.status || 'pendente',
        due_date: s.dueDate || s.due || null, question_count: (s.questions || []).length };
    }));
    /* A cópia da agenda em google_mirror saiu: ninguém lia, eram 1000+ linhas a cada
       salvamento e centenas de erros 409 por dia. A agenda vive em settings e no Google. */
    return Promise.all(jobs);
  }
  function scheduleMirror(S, ownerId) {
    if (mirrorInFlight) { mirrorQueued = { S: S, ownerId: ownerId }; return; }
    mirrorInFlight = true;
    Promise.resolve().then(function () { return mirrorTables(S, ownerId); })
      .catch(function (e) { syncLog('espelho adiado', describeCloudError(e)); })
      .then(function () {
        mirrorInFlight = false;
        if (mirrorQueued) {
          var nextMirror = mirrorQueued; mirrorQueued = null;
          if (isCurrentOwner(nextMirror.ownerId)) scheduleMirror(nextMirror.S, nextMirror.ownerId);
        }
      });
  }

  var googleAutoTimer = null, googleHintAt = 0;
  function pendingGoogleRows(st) {
    st = st || state() || {};
    var n = 0;
    (st.tasks || []).forEach(function (t) {
      if (t.deletedAt) { if (t.googleId && !isDeleteConfirmed(t)) n++; }
      else if (isEligibleGoogleUpload(t)) n++;
      else if (t.googleId && t._googleHash && !googleHashMatches(t, 'task')) n++;
    });
    (st.events || []).forEach(function (e) {
      if (e.deletedAt) { if (e.googleId && !isDeleteConfirmed(e)) n++; }
      else if (isEligibleGoogleUpload(e)) { if (e.startAt || e.date) n++; }
      else if (e.googleId && e._googleHash && !googleHashMatches(e, 'event')) n++;
    });
    return n;
  }
  /* Confirmações done do servidor (status/sync): limpa a pendência local
     correspondente por local_id/mutação + hash, vinculando o google_id.
     Sem isso a linha ficava pending para sempre com o outbox done, e cada
     abertura/edição reenviava estado e disparava sync à toa. */
  function applyCompletedToState(st, items) {
    if (!st || !items || !items.length) return false;
    var changed = false;
    ['task', 'event'].forEach(function (kind) {
      var key = kind === 'task' ? 'tasks' : 'events';
      var hits = items.filter(function (c) { return c && c.kind === kind &&
        (c.googleId || c.operation === 'delete'); });
      if (!hits.length || !Array.isArray(st[key])) return;
      st[key].forEach(function (row) {
        var matches = hits.filter(function (c) {
          /* mesmo nome não basta: com os dois ids do Google, só o mesmo item */
          if (c.operation === 'delete' && row.googleId && c.googleId && row.googleId !== c.googleId) return false;
          return (String(row.id) === String(c.localId) ||
            (c.clientMutationId && row._clientMutationId === c.clientMutationId) ||
            (c.operation === 'delete' && row.googleId && c.googleId &&
             row.googleId === c.googleId) ||
            (c.operation === 'delete' && row.deletedAt && c.title &&
             row.title && c.title === row.title)) &&
            (c.operation === 'delete' ||
             googleHash(row, kind) === c.payloadHash);
        });
        /* Lixeira só confirma com delete done: create/update done com o
           mesmo hash (excluir sem editar) não confirma a exclusão. */
        var hit = row.deletedAt
          ? matches.filter(function (c) { return c.operation === 'delete'; })[0]
          : (matches.filter(function (c) { return c.operation !== 'delete'; })[0] || matches[0]);
        if (!hit) return;
        if (hit.operation === 'delete') {
          /* Exclusão confirmada: fica na lixeira, mas deixa de ser
             pendência. Sem a marca, deletedAt + googleId contava como
             "aguardando envio" para sempre com o outbox já done. */
          if (row.deletedAt && !row._googleDeleteConfirmedAt) {
            row._googleDeleteConfirmedAt = hit.completedAt || Date.now();
            row._googleUpload = 'deleted'; row._googleHash = hit.payloadHash;
            changed = true;
          }
          return;
        }
        if (!row.googleId) { row.googleId = hit.googleId; changed = true; }
        if (row.googleId === hit.googleId &&
            (row._googleUpload !== 'uploaded' || row._googleHash !== hit.payloadHash)) {
          row._googleUpload = 'uploaded'; row._googleHash = hit.payloadHash;
          row.source = row.source || 'google'; changed = true;
        }
      });
      var seen = {};
      var before = st[key].length;
      st[key] = st[key].filter(function (row) {
        var dupKey = row.googleId && row._clientMutationId
          ? 'm:' + row._clientMutationId + ':' + row.googleId
          : (row.googleId ? 'g:' + row.googleId + ':' + String(row.id) : null);
        if (!dupKey) return true;
        if (seen[dupKey]) return false;
        seen[dupKey] = 1; return true;
      });
      if (st[key].length !== before) changed = true;
    });
    return changed;
  }
  function confirmCompletedLocally(items, ownerId) {
    if (!items || !items.length || !ownerId || !isCurrentOwner(ownerId)) return false;
    var cur = state(); if (!cur) return false;
    var beforeHash = stateHash(cur);
    var confirmed = getConfirmedHash(ownerId);
    var next = clone(cur);
    var stripped = stripStaleSyncMeta(next);
    if (!applyCompletedToState(next, items) && !stripped) return false;
    /* Fila durável também é confirmada, para o merge não ressuscitar a
       cópia pending antiga por cima do vínculo. */
    var pendingRec = readPending(ownerId);
    var pendingChanged = false;
    if (pendingRec) {
      var pNext = clone(pendingRec.state);
      if (applyCompletedToState(pNext, items)) {
        pendingChanged = true;
        pendingRec.state = pNext; pendingRec.hash = stateHash(pNext);
        try { localStorage.setItem(pendingKey(ownerId), JSON.stringify(pendingRec)); } catch (e) {}
      }
    }
    if (window.AppState && window.AppState.setState)
      window.AppState.setState(next, { source: 'cloud', ownerId: ownerId });
    var after = state() || next;
    /* Só confirmação, sem edição real junto: avança o hash confirmado e
       limpa a fila — NÃO reenvia estado (0 push). Com edição real junto,
       a fila continua e o push leva só essa edição, uma vez. */
    /* Diff só de confirmação/meta stale (hash canônico ignora os dois):
       avança o confirmado e limpa a fila com 0 push, mesmo se o hash
       anterior já divergia por causa da tombstone stale. */
    if (!confirmed || beforeHash === confirmed ||
        stateHash(cur) === stateHash(after)) {
      setConfirmedHash(ownerId, stateHash(after));
      var rec = readPending(ownerId);
      if (rec && (rec.hash === beforeHash || rec.hash === stateHash(after) ||
          (pendingChanged && !pendingGoogleRows(rec.state) &&
           stateHash(rec.state) === stateHash(after))))
        try { localStorage.removeItem(pendingKey(ownerId)); } catch (e) {}
    }
    if (!pendingGoogleRows() && !hasPendingLocal(ownerId))
      setSyncIndicator('ok', 'Sincronizado');
    renderCloudBtn();
    return true;
  }
  function googleWasConnected() {
    try { return localStorage.getItem(googleFlagKey()) === '1'; } catch (e) { return false; }
  }
  /* O app dispara 'app-state-changed' na window; escutar no document nunca
     recebia nada (evento na window não desce para o document) — era a causa
     de criar no app e não subir para o Google nem para o Supabase. */
  window.addEventListener('app-state-changed', function (e) {
    var src = e.detail && e.detail.source;
    if (src === 'cloud') return;
    if (e.detail && e.detail.ownerId !== undefined &&
        (e.detail.ownerId ? String(e.detail.ownerId) : null) !== activeOwnerId) return;
    /* Fila durável primeiro, rede depois: se fechar/recarregar agora,
       a alteração continua gravada neste aparelho para esta conta.
       Conteúdo igual ao confirmado (render/merge/save repetido) não
       marca sujo, não mostra Salvando e não dispara push. */
    var changedState0 = e.detail && e.detail.state;
    var realChange = !activeOwnerId || !changedState0 ||
      stateHash(changedState0) !== getConfirmedHash(activeOwnerId);
    if (realChange) lastLocalChangeAt = Date.now();
    if (activeOwnerId && changedState0) writePending(activeOwnerId, changedState0);
    if (sb && user) {
      if (realChange || hasPendingLocal(activeOwnerId)) {
        setSyncIndicator('syncing', 'Salvando…'); safePush(false);
      }
    }
    else if (src === 'local') setSyncIndicator('pending', 'Salvo neste aparelho');
    if (src === 'google' || src === 'owner-switch' || !hasGoogle) return;
    if (hasSupabase && !user) return; /* modo local separado: Google só dentro da conta */
    var changedState = e.detail && e.detail.state;
    var pausedUntil = Number(changedState && changedState._googleSyncPausedUntil || 0);
    if (src === 'import' || pausedUntil > Date.now()) {
      /* Importação em andamento: nada sincroniza por cima; retoma sozinho. */
      setSyncIndicator('pending', 'Importando suas anotações…');
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, Math.max(1500, pausedUntil - Date.now() + 500));
      return;
    }
    var pending = pendingGoogleRows(changedState);
    /* Sem pendência Google, edição de nota/página não chama o servidor
       Google (ele reescrevia o estado e a revisão subia à toa). */
    if (!pending) return;
    if (serverSync.connected) {
      if (googleSyncing) { googleSyncQueued = true; return; }
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, 1200);
    } else if (googleToken) {
      if (googleSyncing) { googleSyncQueued = true; return; }
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ auto: true }).catch(function () {});
      }, 1200);
    } else if (googleScopeBlocked) {
      setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
    } else {
      /* sem token na mão: renova em silêncio e envia sozinho */
      setSyncIndicator('pending', pending + (pending === 1 ? ' pendência para o Google' : ' pendências para o Google'));
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, 1200);
    }
  });

  /* ---------------- Sincronização Google no servidor ----------------
     A Edge Function google-sync guarda o refresh token criptografado e
     sincroniza mesmo com o app fechado (cron). O navegador só entrega um
     código OAuth de uso único na ativação e depois pede "sync". */
  function serverSyncEnabled() { return CFG.GOOGLE_SERVER_SYNC !== false; }
  function invokeGoogleSyncFunction(action, extra) {
    if (!serverSyncEnabled() || !sb || !user) return Promise.reject(new Error('server_unavailable'));
    return sb.auth.getSession().then(function (r) {
      var session = r.data && r.data.session;
      if (!session || !session.access_token) throw new Error('server_unavailable');
      return fetch(String(CFG.SUPABASE_URL).replace(/\/$/, '') + '/functions/v1/google-sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: CFG.SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + session.access_token
        },
        body: JSON.stringify(Object.assign({ action: action }, extra || {}))
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var e = new Error(data && data.code || ('server_' + res.status));
          e.code = res.status; e.serverCode = data && data.code;
          e.needsReconnect = !!(data && data.needsReconnect);
          throw e;
        }
        return data;
      });
    });
  }
  function checkServerSync(force) {
    if (!serverSyncEnabled() || !sb || !user) {
      serverSync.checked = true; serverSync.available = false;
      return Promise.resolve(serverSync);
    }
    if (serverSync.checking) return serverSync.checking;
    if (serverSync.checked && !force) return Promise.resolve(serverSync);
    var ownerId = activeOwnerId;
    serverSync.checking = invokeGoogleSyncFunction('status').then(function (r) {
      if (!isCurrentOwner(ownerId)) return serverSync;
      serverSync.checked = true; serverSync.available = true;
      serverSync.connected = !!r.connected;
      serverSync.pendingItems = r.pendingItems || [];
      serverSync.pending = serverSync.pendingItems.length
        ? serverSync.pendingItems.filter(function (i) { return i.status !== 'held'; }).length
        : (r.pending || 0);
      serverSync.completedItems = r.completedItems || [];
      confirmCompletedLocally(serverSync.completedItems, ownerId);
      serverSync.lastSyncAt = r.lastSyncAt || null;
      serverSync.nextAttemptAt = r.nextAttemptAt || null;
      serverSync.needsReconnect = !!r.needsReconnect;
      if (serverSync.connected) markGoogleSingleLoginOk();
      return serverSync;
    }).catch(function (e) {
      if (!isCurrentOwner(ownerId)) return serverSync;
      syncLog('servidor de sincronização indisponível nesta sessão', e.serverCode || classifySyncError(e));
      serverSync.checked = true; serverSync.available = false; serverSync.connected = false;
      return serverSync;
    }).then(function (r) { serverSync.checking = null; return r; });
    return serverSync.checking;
  }
  function mergeServerState(localAtStart, localNow, remote) {
    if (!remote) return null;
    var merged = clone(remote);
    ['bases', 'items', 'relations', 'whiteboards', 'reviewSets', 'inbox', 'books', 'shows', 'pets', 'shop', 'shopLists', 'food', 'diario', 'places', 'trash',
     'settings', 'quickLinks', 'themes'].forEach(function (key) {
      if (JSON.stringify(canonicalValue(localAtStart && localAtStart[key])) !==
          JSON.stringify(canonicalValue(localNow && localNow[key]))) merged[key] = clone(localNow[key]);
    });
    mergeQuickLinksInto(merged, localNow);
    mergeQuickLinksInto(merged, remote);
    ['events', 'tasks'].forEach(function (kind) {
      var remoteRows = merged[kind] || [];
      var byId = {}, byGoogle = {}, byMutation = {};
      remoteRows.forEach(function (r) {
        byId[String(r.id)] = r;
        if (r.googleId) byGoogle[r.googleId] = r;
        if (r._clientMutationId) byMutation[r._clientMutationId] = r;
      });
      (localNow && localNow[kind] || []).forEach(function (row) {
        var match = byId[String(row.id)] ||
          (row.googleId && byGoogle[row.googleId]) ||
          (row._clientMutationId && byMutation[row._clientMutationId]);
        var startMatch = (localAtStart && localAtStart[kind] || []).filter(function (r) {
          return String(r.id) === String(row.id);
        })[0];
        var changedDuring = JSON.stringify(canonicalValue(startMatch || null)) !==
          JSON.stringify(canonicalValue(row));
        if (!match) {
          if (changedDuring || isEligibleGoogleUpload(row) || isHeldGoogleRow(row) ||
              row._origin === 'import' || row._origin === 'local-create') remoteRows.push(clone(row));
        } else if ((row.deletedAt && !match.deletedAt) ||
            (changedDuring && (row.deletedAt || !row.googleId ||
            (row._googleHash && googleHash(row, kind === 'tasks' ? 'task' : 'event') !== row._googleHash)))) {
          remoteRows[remoteRows.indexOf(match)] = clone(row);
        }
      });
      merged[kind] = remoteRows;
    });
    return merged;
  }
  /* Exclusões feitas durante a sincronização: pede outra rodada logo em seguida (até 3 por item). */
  var lateTries = {}, lateTimer = null;
  function retryLateDeletes(ownerId) {
    var st = state(), late = false;
    if (!st || !serverSync.connected || lateTimer) return;
    [['tasks', 'task'], ['events', 'event']].forEach(function (p) {
      (st[p[0]] || []).forEach(function (r) {
        if (!r.deletedAt || !r.googleId || isDeleteConfirmed(r)) return;
        if ((serverSync.pendingItems || []).some(function (i) { return i.googleId === r.googleId; })) return;
        lateTries[r.googleId] = (lateTries[r.googleId] || 0) + 1;
        if (lateTries[r.googleId] <= 3) late = true;
      });
    });
    if (late) lateTimer = setTimeout(function () { lateTimer = null;
      if (isCurrentOwner(ownerId)) safePush(true).catch(function () {}).then(function () { return googleSync({ silent: true, auto: true }); }).catch(function () {}); }, 2500);
  }
  function applyServerResult(result, localAtStart) {
    var ownerId = activeOwnerId;
    serverSync.available = true;
    serverSync.connected = result.connected !== false;
    serverSync.pendingItems = Array.isArray(result.pendingItems)
      ? result.pendingItems : (serverSync.pendingItems || []);
    /* Pendência derivada só do outbox não-done devolvido; pendingCount
       stale no estado não conta. */
    serverSync.pending = serverSync.pendingItems.filter(function (i) {
      return i.status !== 'held';
    }).length;
    serverSync.completedItems = result.completedItems || serverSync.completedItems || [];
    serverSync.lastSyncAt = result.lastSyncAt || Date.now();
    serverSync.nextAttemptAt = result.nextAttemptAt || null;
    serverSync.needsReconnect = !!result.needsReconnect;
    if (result.appState && window.AppState && window.AppState.setState &&
        isCurrentOwner(ownerId)) {
      var localNow = state();
      if (!(localNow && localNow._importedAt &&
          localNow._importedAt !== (localAtStart && localAtStart._importedAt) &&
          Number(localNow._googleSyncPausedUntil || 0) > Date.now())) {
        var merged = (isNearEmptyState(result.appState)&&isRichState(localNow)) ? protectRichState(clone(localNow),localNow,result.appState) : mergeServerState(localAtStart, localNow, result.appState);
        if (merged) {
          var pendingRec = readPending(ownerId);
          if (pendingRec) mergePendingInto(merged, pendingRec.state, true);
          else mergePendingInto(merged, localNow, false);
          mergeQuickLinksInto(merged, localNow);
          /* Confirmações done limpam a pendência local no merge também. */
          applyCompletedToState(merged, serverSync.completedItems);
          reconcileServerDeletes(merged, result);
          stripStaleSyncMeta(merged);
          var confirmedBase = clone(result.appState);
          applyCompletedToState(confirmedBase, serverSync.completedItems);
          reconcileServerDeletes(confirmedBase, result);
          stripStaleSyncMeta(confirmedBase);
          /* Resposta do servidor é o confirmado. Só reenvia se sobrou
             diferença real (edição feita durante a sincronização) —
             diferença só de confirmação NÃO reenvia estado. */
          setConfirmedHash(ownerId, stateHash(confirmedBase)); setBaseline(ownerId, confirmedBase);
          if (result.revision != null && lastKnownRevision != null && Number(result.revision) >= Number(lastKnownRevision)) { lastKnownRevision = Number(result.revision); setRevMark(ownerId); }
          window.AppState.setState(merged, { source: 'cloud', ownerId: ownerId });
          var mergedNow = state() || merged;
          if (stateHash(mergedNow) !== getConfirmedHash(ownerId)) {
            writePending(ownerId, mergedNow);
            setSyncIndicator('syncing', 'Salvando…');
            setTimeout(function () { safePush(true); }, 300);
          } else if (pendingRec) {
            try { localStorage.removeItem(pendingKey(ownerId)); } catch (e) {}
          }
        }
      }
    }
    if (!result.appState) confirmCompletedLocally(serverSync.completedItems, ownerId);
    retryLateDeletes(ownerId);
    if (serverSync.connected) markGoogleSingleLoginOk();
    if (hasPendingLocal(ownerId)) setSyncIndicator('syncing', 'Salvando…');
    else setSyncIndicator(serverSync.pending ? 'pending' : 'ok',
      serverSync.pending ? 'Sincronizando no servidor…' : 'Sincronizado');
    renderCloudBtn();
    return result;
  }
  function serverGoogleSync(opts) {
    var localAtStart = clone(state() || {});
    return safePush(true).then(function (pushed) {
      if (!pushed && hasPendingLocal(activeOwnerId)) {
        /* Não chamar o servidor com estado velho: ele devolveria o remoto
           sem o item novo. A fila local tenta de novo sozinha. */
        schedulePushRetry(activeOwnerId);
        var e = new Error('local_pending'); e.code = 'transient'; e.quiet = true; throw e;
      }
      return invokeGoogleSyncFunction('sync', { force: !!(opts && opts.force), rev: activeOwnerId && pulledOwners[activeOwnerId] ? lastKnownRevision : null });
    }).then(function (result) {
      lastGoogleSyncAt = Date.now();
      return applyServerResult(result, localAtStart);
    }).catch(function (e) {
      if (e && (e.code === 404 || e.code === 501)) {
        serverSync.available = false; serverSync.connected = false; serverSync.checked = true;
      }
      throw e;
    });
  }
  function connectServerGoogleSync() {
    if (!user) return Promise.reject(new Error('login_required'));
    if (window.LiNativo) { window.LiNativo.open(location.origin + '/'); return Promise.reject(new Error('no_navegador')); }
    return loadGis().then(function () {
      return new Promise(function (resolve, reject) {
        var client = google.accounts.oauth2.initCodeClient({
          client_id: CFG.GOOGLE_CLIENT_ID,
          scope: 'openid email profile ' + GOOGLE_SCOPES,
          ux_mode: 'popup',
          callback: function (resp) {
            if (!resp || !resp.code) { reject(new Error('oauth_cancelled')); return; }
            var localAtStart = clone(state() || {});
            safePush(true).then(function () {
              return invokeGoogleSyncFunction('connect', { code: resp.code });
            }).then(function (result) {
              applyServerResult(result, localAtStart);
              resolve(result);
            }).catch(reject);
          },
          error_callback: function () { reject(new Error('oauth_cancelled')); }
        });
        client.requestCode();
      });
    });
  }
  function disconnectServerGoogleSync() {
    return invokeGoogleSyncFunction('disconnect').then(function () {
      serverSync.connected = false; serverSync.pending = 0;
      renderCloudBtn();
    });
  }

  /* ---------------- Compartilhar página só-visualização ---------------- */
  function artOf(ic, fb) { var o = iconOf(ic, fb); return { d: ICON_PATHS[o.n], c: o.c ? PASTEL[o.c][0] : '', b: o.b ? PASTEL[o.b][1] : '' }; }
  function propName(it, k) { var p = (typeof propsOf === 'function' ? propsOf(it) : []).find(function (x) { return x.key === k; }); return (p && p.name) || k; }
  function snapshotOf(it) {
    return {
      title: it.title || 'Sem título', icon: null, art: it.icon ? artOf(it.icon) : null, cover: it.cover || null, color: it.color || null,
      properties: Object.keys(it.props || {}).filter(function (k) { return it.props[k] !== '' && it.props[k] != null; })
        .map(function (k) { return { name: propName(it, k), value: String(it.props[k]) }; }),
      blocks: (it.blocks || []).map(function (b) {
        return { type: b.type, text: b.text || '', cr: b.cr || undefined, cc: b.cr ? b.cc : undefined, checked: !!b.checked, color: b.color || null, bgColor: b.bgColor || null, art: b.type === 'callout' ? artOf(b.emoji, 'light') : undefined,
          children: (b.children || []).map(function (c) { return { type: c.type, text: c.text || '', checked: !!c.checked }; }) };
      }),
      updatedAt: new Date().toISOString()
    };
  }
  window.ShareAPI = {
    createShareLink: function (item, opts) {
      opts = opts || {};
      return initSupabase().then(function () {
        if (!sb) throw new Error('Supabase não configurado');
        if (!user) throw new Error('Faça login para gerar o link');
        var token = Array.from(crypto.getRandomValues(new Uint8Array(24)))
          .map(function (b) { return 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 62]; }).join('');
        var row = { owner_id: user.id, token: token, snapshot: snapshotOf(item),
          item_id: uid('item:' + item.id), revoked: false,
          expires_at: opts.expiresDays ? new Date(Date.now() + opts.expiresDays * 864e5).toISOString() : null };
        /* garante a linha do item (FK de shares) antes de inserir o link */
        return sb.from('items').upsert({ id: row.item_id, owner_id: user.id, title: item.title || '',
          blocks: item.blocks || [], props: item.props || {}, tags: item.tags || [] }).then(function () {
          return sb.from('shares').insert(row);
        }).then(function (r) {
          if (r.error) throw r.error;
          var base = location.href.replace(/[^/]*$/, '');
          return { url: base + 'share.html?t=' + token, token: token };
        });
      });
    },
    revokeShareLink: function (token) {
      return initSupabase().then(function () {
        if (!sb || !user) throw new Error('Sem login');
        return sb.from('shares').update({ revoked: true }).eq('token', token).eq('owner_id', user.id);
      });
    }
  };

  /* ---------------- Google Agenda / Tarefas (GIS OAuth) ---------------- */
  var SCOPES = 'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks';
  var GOOGLE_SCOPES = SCOPES;
  function loadGis() {
    if (window.LiNativo) { var eg = new Error('gis_no_app'); eg.code = 'transient'; eg.quiet = true; return Promise.reject(eg); }
    if (!gisPromise) gisPromise = loadScript('https://accounts.google.com/gsi/client')
      .catch(function (e) { gisPromise = null; throw e; });
    return gisPromise;
  }
  function googleConnect(silent) {
    if (!hasGoogle) { var e0 = new Error('google_not_configured'); e0.code = 'permanent'; return Promise.reject(e0); }
    return loadGis().then(function () {
      return new Promise(function (res, rej) {
        var client = google.accounts.oauth2.initTokenClient({
          client_id: CFG.GOOGLE_CLIENT_ID, scope: SCOPES,
          callback: function (r) {
            if (r.error) { var er = new Error('oauth_' + r.error); er.code = 'permanent'; return rej(er); }
            if (!r.access_token) { var ea = new Error('oauth_no_token'); ea.code = 'transient'; return rej(ea); }
            var granted = String(r.scope || '');
            if (granted && (granted.indexOf('auth/calendar') < 0 || granted.indexOf('auth/tasks') < 0))
              { var es = new Error('insufficient_scopes'); es.insufficientScopes = true; return rej(es); }
            googleToken = r.access_token; googleTokenSource = 'gis'; googleNeedsReconnect = false; googleScopeBlocked = false; googleScopeWarned = false; markGoogleSingleLoginOk(); scheduleGoogleRenewal(r.expires_in); setSyncIndicator('ok', 'Google Agenda e Tarefas conectados pela sua conta Google'); res(googleToken);
          },
          error_callback: function (e) {
            var ec = new Error('oauth_cancelled'); ec.code = 'permanent'; rej(ec);
          }
        });
        client.requestAccessToken({ prompt: (silent || googleToken) ? '' : 'consent', hint: (user && user.email) || undefined });
      });
    });
  }
  function googleRequestOnce(url, opts) {
    var usedToken = googleToken;
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'Bearer ' + usedToken, 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch(url, opts).then(function (r) {
      if (r.status === 401) {
        if (googleToken === usedToken) { googleToken = null; googleTokenSource = null; }
        googleNeedsReconnect = true;
        var e401 = new Error('token_expired'); e401.code = 401; throw e401;
      }
      if (!r.ok) return r.text().then(function (t) {
        var msg = t;
        try { var j = JSON.parse(t); msg = (j.error && (j.error.message || j.error.status)) || t; } catch (e) {}
        var err = new Error('google_' + r.status);
        err.code = r.status;
        err.rateLimit = r.status === 429 || (r.status === 403 && /rate|quota|limit/i.test(String(msg)) && !/insufficient/i.test(String(msg) + t));
        err.insufficientScopes = r.status === 403 &&
          /insufficient[^]*scope|scope[^]*insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(String(msg) + ' ' + t);
        if (err.insufficientScopes) markGoogleScopeBlocked(usedToken);
        var ra = r.headers && r.headers.get && r.headers.get('Retry-After');
        if (ra) err.retryAfterMs = (parseInt(ra, 10) || 0) * 1000;
        throw err;
      });
      return r.status === 204 ? null : r.json();
    });
  }
  /* Fila única e espaçada: nenhuma rajada paralela contra o Google. */
  function gfetch(url, opts, attempt) {
    attempt = attempt || 1;
    var run = function () {
      /* Retry dentro do mesmo lugar da fila (nunca enfileirar atrás de si). */
      function tryOnce(n) {
        var wait = Math.max(0, lastGoogleRequestAt + 180 - Date.now());
        return sleepMs(wait).then(function () {
          lastGoogleRequestAt = Date.now();
          return googleRequestOnce(url, opts);
        }).catch(function (err) {
          var kind = classifySyncError(err);
          var method = String(opts && opts.method || 'GET').toUpperCase();
          /* POST sem resposta pode ter criado: não repete já; a próxima
             leitura adota por igualdade exata antes de qualquer novo POST. */
          var ambiguousPost = method === 'POST' && !err.code;
          if (!ambiguousPost && n < 3 &&
              (kind === 'transient' || kind === 'rate_limit')) {
            syncLog('tentando de novo em silêncio', kind, n);
            return sleepMs(syncBackoffMs(n, err.retryAfterMs, 1500))
              .then(function () { return tryOnce(n + 1); });
          }
          throw err;
        });
      }
      return tryOnce(attempt);
    };
    var result = googleRequestChain.then(run, run);
    googleRequestChain = result.then(function () {}, function () {});
    return result;
  }
  /* Segue nextPageToken e devolve também nextSyncToken (incremental). */
  function gfetchAllMeta(url, sep) {
    var items = [], page = 0, syncToken = null;
    function next(token) {
      var u = url + (token ? sep + 'pageToken=' + encodeURIComponent(token) : '');
      return gfetch(u).then(function (d) {
        items = items.concat((d && d.items) || []);
        if (d && d.nextSyncToken) syncToken = d.nextSyncToken;
        if (d && d.nextPageToken && ++page < 50) return next(d.nextPageToken);
        return { items: items, nextSyncToken: syncToken };
      });
    }
    return next(null);
  }
  function gfetchAll(url, sep) {
    return gfetchAllMeta(url, sep).then(function (r) { return r.items; });
  }
  var CAL = 'https://www.googleapis.com/calendar/v3', TASKS = 'https://tasks.googleapis.com/tasks/v1';

  function addDaysStr(ds, n) {
    var d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  /* Aceita o formato do app (startAt/endAt/allDay) e o antigo (date/startTime) */
  function eventToGoogle(e) {
    var startAt = e.startAt || (e.date ? e.date + 'T' + (e.startTime || e.time || '09:00') : null);
    var endAt = e.endAt || ((e.endDate || e.date) ? (e.endDate || e.date) + 'T' + (e.endTime || e.startTime || e.time || '10:00') : null);
    var allDay = e.allDay != null ? !!e.allDay : !(e.startTime || e.time);
    var body = { summary: e.title || 'Sem título', description: e.description || e.notes || '',
      location: e.location || undefined,
      colorId: /^[1-9]$|^1[01]$/.test(String(e.googleColorId || '')) ? String(e.googleColorId) : undefined,
      reminders: (function () { /* Google: máx. 5 overrides, minutes 0..40320 */
        var seen = {}, overrides = [];
        (Array.isArray(e.reminders) ? e.reminders : []).forEach(function (r) {
          var o = { method: r && r.method === 'email' ? 'email' : 'popup',
            minutes: Math.min(40320, Math.max(0, Math.round(+r.minutes || 0))) };
          var k = o.method + ':' + o.minutes;
          if (!seen[k] && overrides.length < 5) { seen[k] = 1; overrides.push(o); }
        });
        return overrides.length ? { useDefault: false, overrides: overrides } : { useDefault: true };
      })() };
    if (allDay) {
      var sd = String(startAt || e.date || '').slice(0, 10);
      /* fim do Google é exclusivo: endDate antigo já é exclusivo; endAt do app é inclusivo */
      var ed = e.endDate && e.source === 'google' ? String(e.endDate).slice(0, 10)
        : addDaysStr(String(endAt || sd).slice(0, 10), 1);
      if (ed <= sd) ed = addDaysStr(sd, 1);
      body.start = { date: sd }; body.end = { date: ed };
    } else {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      var norm = function (v, fb) { v = String(v || fb || '').trim().replace(' ', 'T');
        var m = v.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?/);
        return m ? m[1] + (m[2] || ':00') : v; };
      var startNorm = norm(startAt), endNorm = norm(endAt, startAt);
      if (!endNorm || endNorm <= startNorm) { /* fim ausente/igual: +1h, nunca 400 */
        var t = Date.parse(startNorm);
        endNorm = isFinite(t) ? new Date(t + 3600000).toISOString().slice(0, 19) : startNorm;
      }
      body.start = { dateTime: startNorm, timeZone: tz };
      body.end = { dateTime: endNorm, timeZone: tz };
    }
    /* Ocorrência de série (recurringEventId) não recebe a RRULE de volta:
       convertia a ocorrência em série e quebrava duração/datas. */
    var rec = e.recurringEventId ? null : (e.googleRecurrence || e.recurrence);
    var rules = (Array.isArray(rec) ? rec : [rec]).map(function (r) {
      if (!r || typeof r !== 'string') return null;
      var v = r.trim();
      if (/^RRULE:/i.test(v)) v = 'RRULE:' + v.slice(6);
      else if (/^FREQ=/i.test(v)) v = 'RRULE:' + v;
      else {
        var map = { daily: 'DAILY', diaria: 'DAILY', 'diária': 'DAILY', weekly: 'WEEKLY', semanal: 'WEEKLY',
          monthly: 'MONTHLY', mensal: 'MONTHLY', yearly: 'YEARLY', anual: 'YEARLY' };
        var f = map[v.toLowerCase()];
        if (!f) return null; /* none/nenhuma/desconhecida: omite, nunca 400 */
        v = 'RRULE:FREQ=' + f;
      }
      return /FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY|HOURLY|MINUTELY|SECONDLY)/i.test(v) ? v : null;
    }).filter(Boolean);
    if (rules.length) body.recurrence = rules;
    return body;
  }

  function mapGoogleEvent(e, cal) {
    var start = e.start || {}, end = e.end || {};
    var allDay = !!start.date;
    var startAt = allDay ? start.date + 'T00:00' : String(start.dateTime || '').slice(0, 16);
    var endAt = end.date ? addDaysStr(end.date, -1) + 'T00:00' : String(end.dateTime || '').slice(0, 16);
    if (!endAt || endAt < startAt) endAt = startAt;
    return { id: 'g-' + e.id, googleId: e.id, calendarId: cal.id, title: e.summary || 'Sem título',
      startAt: startAt, endAt: endAt, allDay: allDay,
      date: startAt.slice(0, 10), startTime: allDay ? null : startAt.slice(11, 16),
      endDate: end.date || endAt.slice(0, 10), endTime: allDay ? null : endAt.slice(11, 16),
      description: e.description || '', location: e.location || '',
      reminders: e.reminders && e.reminders.overrides
        ? e.reminders.overrides.map(function (o) { return { method: o.method, minutes: o.minutes }; }) : [],
      /* singleEvents=true já expande recorrências; guardar a regra à parte */
      recurrence: null, googleRecurrence: e.recurrence || null,
      recurringEventId: e.recurringEventId || null, googleColorId: e.colorId || null, source: 'google' };
  }
  function mapGoogleTask(t, list) {
    var done = t.status === 'completed';
    return { id: 'gt-' + t.id, googleId: t.id, listId: list.id, parentId: t.parent || null,
      title: t.title || 'Sem título', notes: String(t.notes || '').replace(/\n?Hora: \d{2}:\d{2}\s*$/, ''), time: (String(t.notes || '').match(/Hora: (\d{2}:\d{2})/) || [])[1] || null,
      due: t.due ? String(t.due).slice(0, 10) : null,
      date: t.due ? String(t.due).slice(0, 10) : null,
      status: done ? 'completed' : 'needsAction', kanban: done ? 'concluido' : 'a_fazer',
      done: done, reminders: [], tags: [], source: 'google' };
  }

  function googleHash(x, kind) {
    /* Sem calendarId/listId e com formatos normalizados: placeholder local
       vs id real do Google gerava pendência/update eterno. */
    var parts = kind === 'task'
      ? [x.title || '', x.notes || '', String(x.due || x.date || '').slice(0, 10), x.time || '',
         (x.status === 'completed' || x.done) ? 'completed' : 'needsAction']
      : [x.title || '', String(x.startAt || '').slice(0, 16), String(x.endAt || '').slice(0, 16),
         x.allDay ? '1' : '0', x.description || '', x.location || ''];
    var h = 0, str = parts.join('|');
    for (var i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return String(h);
  }
  function googleHashMatches(x, kind) {
    if (!x || !x._googleHash) return false;
    if (googleHash(x, kind) === x._googleHash) return true;
    var legacy = kind === 'task'
      ? [x.title || '', x.notes || '', x.due || '', x.time || '', x.status || '', x.listId || '']
      : [x.title || '', x.startAt || '', x.endAt || '', x.allDay ? '1' : '0', x.description || '', x.location || '', x.calendarId || ''];
    var h = 0, str = legacy.join('|');
    for (var i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return String(h) === x._googleHash;
  }
  var lastGoogleSyncAt = 0, googleWarnAt = 0;
  function googleSyncOnce(opts) {
    opts = opts || {};
    if (hasSupabase && !user) {
      var noAccount = new Error('login_required'); noAccount.quiet = true;
      return Promise.reject(noAccount);
    }
    var stateAtStart = state();
    if (!opts.force && stateAtStart && Number(stateAtStart._googleSyncPausedUntil || 0) > Date.now()) {
      setSyncIndicator('pending', 'Importando suas anotações…');
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, Math.max(1500, Number(stateAtStart._googleSyncPausedUntil) - Date.now() + 500));
      return Promise.resolve({ skipped: true, reason: 'importing', failures: [] });
    }
    var syncOwnerId = activeOwnerId;
    if (googleScopeBlocked && !opts.fromSave && !opts.manual) {
      /* automático pausado até reconectar (Supabase continua); sem toast */
      setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
      setStatus('Falta confirmar sua conta Google uma vez para incluir Agenda e Tarefas.');
      var blockedErr = new Error('insufficient_scopes');
      blockedErr.insufficientScopes = true; blockedErr.quiet = true;
      return Promise.reject(blockedErr);
    }
    setStatus('Sincronizando com o Google…'); setSyncIndicator('syncing', 'Sincronizando com o Google…');
    var failures = [], sentCount = 0;
    lastGoogleSyncAt = Date.now();
    /* fromSave = clique em "Criar no Google Tasks/Agenda": se não há token,
       abre o consentimento na hora (gesto do usuário), sem depender de flag. */
    var go = googleToken ? Promise.resolve() : googleConnect(!opts.fromSave && !!opts.silent);
    return go.then(function () {
      var nowMs = Date.now();
      var timeMin = new Date(nowMs - 30 * 864e5).toISOString();
      var timeMax = new Date(nowMs + 370 * 864e5).toISOString();
      var startState = state() || {};
      var cursors = clone(startState._googleSync || {});
      cursors.calendars = cursors.calendars || {};
      cursors.tasks = cursors.tasks || {};
      return gfetchAll(CAL + '/users/me/calendarList?maxResults=250', '&')
        .then(function (calItems) {
          return gfetchAll(TASKS + '/users/@me/lists?maxResults=100', '&')
            .then(function (listItems) { return [calItems, listItems]; });
        })
      .then(function (r) {
        /* o Google pode devolver a mesma agenda assinada várias vezes: uma basta */
        var cals = uniqById((r[0] || []).filter(function (c) { return !c.deleted; }));
        var lists = uniqById(r[1]);
        var gCals = cals.map(function (c) {
          return { id: c.id, googleId: c.id, name: c.summary || 'Calendário', title: c.summary || 'Calendário',
            color: c.backgroundColor || null, foregroundColor: c.foregroundColor || null, primary: !!c.primary, selected: c.selected !== false, source: 'google',
            accessRole: c.accessRole || null, writable: c.accessRole === 'owner' || c.accessRole === 'writer' };
        });
        var gLists = lists.map(function (l) { return { id: l.id, googleId: l.id, title: l.title || 'Tarefas', name: l.title || 'Tarefas', source: 'google' }; });
        var calIdsNow = {}; cals.forEach(function (c) { calIdsNow[c.id] = 1; });
        var listIdsNow = {}; lists.forEach(function (l) { listIdsNow[l.id] = 1; });
        Object.keys(cursors.calendars).forEach(function (id) { if (!calIdsNow[id]) delete cursors.calendars[id]; });
        Object.keys(cursors.tasks).forEach(function (id) { if (!listIdsNow[id]) delete cursors.tasks[id]; });

        function retainedEvents(calId) {
          return (startState.events || []).filter(function (e) {
            return e.googleId && !e.deletedAt && e.calendarId === calId;
          }).map(clone);
        }
        function retainedTasks(listId) {
          return (startState.tasks || []).filter(function (t) {
            return t.googleId && !t.deletedAt && t.listId === listId;
          }).map(clone);
        }
        function readCalendar(c) {
          var cursor = cursors.calendars[c.id] || {};
          var freshWindow = cursor.syncToken && cursor.windowEnd > nowMs + 60 * 864e5 &&
            cursor.fullSyncAt > nowMs - 30 * 864e5 && cursor.colorSchema === 1;
          function full() {
            return gfetchAllMeta(CAL + '/calendars/' + encodeURIComponent(c.id) +
              '/events?singleEvents=true&showDeleted=true&maxResults=250&timeMin=' +
              encodeURIComponent(timeMin) + '&timeMax=' + encodeURIComponent(timeMax), '&')
              .then(function (res) {
                cursors.calendars[c.id] = { syncToken: res.nextSyncToken || null,
                  windowStart: nowMs - 30 * 864e5, windowEnd: nowMs + 370 * 864e5,
                  fullSyncAt: nowMs, lastSyncAt: nowMs, colorSchema: 1 };
                return res.items.filter(function (e) { return e.status !== 'cancelled'; })
                  .map(function (e) { return mapGoogleEvent(e, c); });
              });
          }
          if (!freshWindow) return full();
          return gfetchAllMeta(CAL + '/calendars/' + encodeURIComponent(c.id) +
              '/events?singleEvents=true&showDeleted=true&maxResults=250&syncToken=' +
              encodeURIComponent(cursor.syncToken), '&')
            .then(function (res) {
              var byId = {};
              retainedEvents(c.id).forEach(function (e) { byId[e.googleId] = e; });
              res.items.forEach(function (raw) {
                if (raw.status === 'cancelled') delete byId[raw.id];
                else byId[raw.id] = mapGoogleEvent(raw, c);
              });
              cursor.syncToken = res.nextSyncToken || cursor.syncToken;
              cursor.lastSyncAt = nowMs;
              cursors.calendars[c.id] = cursor;
              return Object.keys(byId).map(function (id) { return byId[id]; })
                .filter(function (e) {
                  var t = Date.parse(e.startAt || e.date || '');
                  return !isFinite(t) || (t >= nowMs - 45 * 864e5 && t <= nowMs + 400 * 864e5);
                });
            })
            .catch(function (err) {
              if (Number(err.code) === 410) return full();
              throw err;
            });
        }
        function readTaskList(l) {
          var cursor = cursors.tasks[l.id] || {};
          var incremental = cursor.updatedMin && cursor.fullSyncAt > nowMs - 30 * 864e5;
          var url = TASKS + '/lists/' + encodeURIComponent(l.id) +
            '/tasks?showCompleted=true&showHidden=true&showDeleted=true&maxResults=100' +
            (incremental ? '&updatedMin=' + encodeURIComponent(cursor.updatedMin) : '');
          return gfetchAll(url, '&').then(function (items) {
            var byId = {};
            if (incremental) retainedTasks(l.id).forEach(function (t) { byId[t.googleId] = t; });
            var maxUpdated = cursor.updatedMin ? Date.parse(cursor.updatedMin) : 0;
            items.forEach(function (raw) {
              if (raw.updated) maxUpdated = Math.max(maxUpdated, Date.parse(raw.updated) || 0);
              if (raw.deleted) delete byId[raw.id];
              else byId[raw.id] = mapGoogleTask(raw, l);
            });
            cursors.tasks[l.id] = {
              updatedMin: maxUpdated ? new Date(maxUpdated - 60000).toISOString() : cursor.updatedMin || null,
              fullSyncAt: incremental ? cursor.fullSyncAt : nowMs,
              lastSyncAt: nowMs
            };
            return Object.keys(byId).map(function (id) { return byId[id]; });
          });
        }
        var gEvents = [], gTasks = [];
        var chain = Promise.resolve();
        cals.forEach(function (c) {
          chain = chain.then(function () {
            return readCalendar(c).then(function (items) { gEvents = gEvents.concat(items); })
              .catch(function (err) {
                failures.push(classifySyncError(err));
                syncLog('calendário mantido do espelho', classifySyncError(err));
                gEvents = gEvents.concat(retainedEvents(c.id));
              });
          });
        });
        lists.forEach(function (l) {
          chain = chain.then(function () {
            return readTaskList(l).then(function (items) { gTasks = gTasks.concat(items); })
              .catch(function (err) {
                failures.push(classifySyncError(err));
                syncLog('lista mantida do espelho', classifySyncError(err));
                gTasks = gTasks.concat(retainedTasks(l.id));
              });
          });
        });
        return chain.then(function () {
          var all = [gEvents, gTasks];

          gEvents = all[0]; gTasks = all[1];
          if (!cals.length && !lists.length) {
            var emptyErr = new Error('google_empty'); emptyErr.code = 'permanent'; throw emptyErr;
          }
          /* estado fresco no fim: um pull durante a busca não é sobrescrito */
          var S = state(); if (!S) throw new Error('App sem estado para sincronizar.');
          var localEvents = (S.events || []).filter(function (e) { return !isGoogleRow(e); });
          var localTasks = (S.tasks || []).filter(function (t) { return !isGoogleRow(t); });
          /* apagado no app (lixeira) apaga no Google e não ressuscita;
             editado no app (hash mudou desde o último sync) sobe via PATCH */
          var deletedEventIds = {}, deletedTaskIds = {};
          (S.events || []).forEach(function (e) { if (e.deletedAt && e.googleId && !isDeleteConfirmed(e)) deletedEventIds[e.googleId] = e; });
          (S.tasks || []).forEach(function (t) { if (t.deletedAt && t.googleId && !isDeleteConfirmed(t)) deletedTaskIds[t.googleId] = t; });
          gEvents = gEvents.filter(function (e) { return !deletedEventIds[e.googleId]; });
          gTasks = gTasks.filter(function (t) { return !deletedTaskIds[t.googleId]; });
          var syncJobs = [];
          var failedPatchIds = {}, failedDeleteIds = {}, doneDeleteIds = {};
          function noteQueueFailure(row, kind, err) {
            var attempts = Number(row._googleAttempts || 0) + 1;
            row._googleAttempts = attempts;
            row._googleLastError = classifySyncError(err);
            row._googleNextAttemptAt = Date.now() + syncBackoffMs(attempts, err && err.retryAfterMs, 30000);
            persistGoogleRowPatch(kind, row.id, row._clientMutationId,
              { _googleAttempts: attempts, _googleLastError: row._googleLastError,
                _googleNextAttemptAt: row._googleNextAttemptAt }, syncOwnerId);
            failures.push(row._googleLastError);
          }
          function noteQueueSuccess(row, kind) {
            row._googleAttempts = 0; row._googleLastError = null; row._googleNextAttemptAt = null;
            persistGoogleRowPatch(kind, row.id, row._clientMutationId,
              { _googleAttempts: 0, _googleLastError: null, _googleNextAttemptAt: null }, syncOwnerId);
          }
          function isAlreadyGone(err) {
            return err && (err.code === 404 || err.code === 410 ||
              /not[ _-]?found|already deleted/i.test(String(err.message || '')));
          }
          /* 404 numa lista/calendário só confirma ausência depois de
             tentar todas: o id local pode ser placeholder e o item morar
             em outra lista. 404/410 em todas = já apagado direto no
             Google: confirma a exclusão, sem ressuscitar. */
          function deleteAcross(urls) {
            var chain = Promise.resolve(), gone = false;
            urls.forEach(function (url) {
              chain = chain.then(function () {
                if (gone) return;
                return gfetch(url, { method: 'DELETE' })
                  .then(function () { gone = true; })
                  .catch(function (err) { if (!isAlreadyGone(err)) throw err; });
              });
            });
            return chain.then(function () { gone = true; });
          }
          Object.keys(deletedEventIds).forEach(function (gid) {
            var ev = deletedEventIds[gid];
            var knownCal = gCals.filter(function (c) { return c.id === ev.calendarId; })[0];
            var writableIds = gCals.filter(function (c) {
              return c.writable !== false && (!c.accessRole || c.accessRole === 'owner' || c.accessRole === 'writer');
            }).map(function (c) { return c.id; });
            var calOrder = knownCal && writableIds.indexOf(knownCal.id) < 0
              ? [knownCal.id]
              : (writableIds.indexOf(ev.calendarId) >= 0
                  ? [ev.calendarId].concat(writableIds.filter(function (id) { return id !== ev.calendarId; }))
                  : writableIds);
            if (!calOrder.length) calOrder = [ev.calendarId || 'primary'];
            syncJobs.push(function () {
              return deleteAcross(calOrder.map(function (cid) {
                return CAL + '/calendars/' + encodeURIComponent(cid) + '/events/' + encodeURIComponent(gid);
              })).then(function () { doneDeleteIds[gid] = 1; noteQueueSuccess(ev, 'event'); })
              .catch(function (err) { failedDeleteIds[gid] = 1; noteQueueFailure(ev, 'event', err); });
            });
          });
          Object.keys(deletedTaskIds).forEach(function (gid) {
            var tk = deletedTaskIds[gid];
            var listOrder = gLists.map(function (l) { return l.id; });
            if (listOrder.indexOf(tk.listId) >= 0)
              listOrder = [tk.listId].concat(listOrder.filter(function (id) { return id !== tk.listId; }));
            if (!listOrder.length) listOrder = [tk.listId || ''];
            syncJobs.push(function () {
              return deleteAcross(listOrder.map(function (lid) {
                return TASKS + '/lists/' + encodeURIComponent(lid) + '/tasks/' + encodeURIComponent(gid);
              })).then(function () { doneDeleteIds[gid] = 1; noteQueueSuccess(tk, 'task'); })
              .catch(function (err) { failedDeleteIds[gid] = 1; noteQueueFailure(tk, 'task', err); });
            });
          });
          var localByGoogleTask = {}, localByGoogleEvent = {};
          (S.tasks || []).forEach(function (t) { if (t.googleId && !t.deletedAt) localByGoogleTask[t.googleId] = t; });
          (S.events || []).forEach(function (e) { if (e.googleId && !e.deletedAt) localByGoogleEvent[e.googleId] = e; });
          gTasks.forEach(function (gt) {
            var lt = localByGoogleTask[gt.googleId];
            if (lt && lt._googleHash && googleHash(lt, 'task') !== lt._googleHash) {
              /* edição local vence e sobe */
              gt.title = lt.title; gt.notes = lt.notes || ''; gt.due = lt.due || null; gt.time = lt.time || null;
              gt.status = lt.status; gt.kanban = lt.kanban; gt.listId = lt.listId || gt.listId;
              syncJobs.push(function () { return gfetch(TASKS + '/lists/' + encodeURIComponent(gt.listId) + '/tasks/' + encodeURIComponent(gt.googleId),
                { method: 'PATCH', body: JSON.stringify({ title: gt.title || 'Sem título',
                  notes: [gt.notes || '', gt.time ? 'Hora: ' + gt.time : ''].filter(Boolean).join('\n'),
                  due: gt.due ? String(gt.due).slice(0, 10) + 'T00:00:00.000Z' : null,
                  status: gt.status === 'completed' ? 'completed' : 'needsAction' }) })
                .then(function () { noteQueueSuccess(lt, 'task'); })
                .catch(function (err) { failedPatchIds[gt.googleId] = 1; noteQueueFailure(lt, 'task', err); }); });
            }
          });
          gEvents.forEach(function (ge) {
            var le = localByGoogleEvent[ge.googleId];
            if (le && le._googleHash && googleHash(le, 'event') !== le._googleHash) {
              ge.title = le.title; ge.startAt = le.startAt; ge.endAt = le.endAt; ge.allDay = !!le.allDay;
              ge.description = le.description || ''; ge.location = le.location || ''; ge.calendarId = le.calendarId || ge.calendarId;
              ge.reminders = le.reminders || ge.reminders;
              syncJobs.push(function () { return gfetch(CAL + '/calendars/' + encodeURIComponent(ge.calendarId) + '/events/' + encodeURIComponent(ge.googleId),
                { method: 'PATCH', body: JSON.stringify(eventToGoogle(ge)) })
                .then(function () { noteQueueSuccess(le, 'event'); })
                .catch(function (err) { failedPatchIds[ge.googleId] = 1; noteQueueFailure(le, 'event', err); }); });
            }
          });
          /* Deduplicação/adoção antes de qualquer POST.
             - Linha bound (googleId) não é candidata para outra linha, salvo
               mesma mutação (cópia pending antiga da mesma criação).
             - Elegível só adota match exato livre (lista/calendário + título
               + due/início+fim + status + notas/descrição). Match parcial ou
               ambíguo => retido, sem POST e sem PATCH.
             - Espelho/desconhecido/importado só pode adotar; nunca POST/PATCH. */
          var adoptedLocalIds = {}, ambiguousLocalIds = {}, adoptedExtras = {};
          var boundTaskGoogleIds = {}, boundEventGoogleIds = {};
          var boundByMutation = {};
          (S.tasks || []).forEach(function (t) { if (t.googleId) { boundTaskGoogleIds[t.googleId] = 1;
            if (t._clientMutationId) boundByMutation[t._clientMutationId] = t; } });
          (S.events || []).forEach(function (e) { if (e.googleId) { boundEventGoogleIds[e.googleId] = 1;
            if (e._clientMutationId) boundByMutation[e._clientMutationId] = e; } });
          function normKey(v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' '); }
          function taskStatusKey(t) { return (t.status === 'completed' || t.done) ? 'completed' : 'needsAction'; }
          function taskDueKey(t) { return String(t.due || t.date || '').slice(0, 10); }
          function taskNotesKey(t) { return normKey(String(t.notes || t.description || '').replace(/\n?Hora: \d{2}:\d{2}\s*$/, '')); }
          var writableCals = gCals.filter(function (c) { return c.writable !== false && (!c.accessRole || c.accessRole === 'owner' || c.accessRole === 'writer'); });
          var primary = (writableCals.filter(function (c) { return c.primary; })[0] || writableCals[0] || {}).id || 'primary';
          var calIds = {}; writableCals.forEach(function (c) { calIds[c.id] = 1; });
          var listIds = {}; gLists.forEach(function (l) { listIds[l.id] = 1; });
          function adoptLocal(kind, row, cand) {
            adoptedLocalIds[row.id] = 1;
            row.googleId = cand.googleId; row.source = 'google'; row._googleUpload = 'uploaded';
            if (kind === 'task') row.listId = cand.listId; else row.calendarId = cand.calendarId;
            adoptedExtras[cand.googleId] = row;
            persistGoogleRowPatch(kind, row.id, row._clientMutationId,
              { googleId: cand.googleId, source: 'google', _googleUpload: 'uploaded',
                listId: cand.listId, calendarId: cand.calendarId }, syncOwnerId);
          }
          localEvents.forEach(function (e) {
            if (e.deletedAt || !(e.startAt || e.date)) return;
            var bound = e._clientMutationId && boundByMutation[e._clientMutationId];
            if (bound && bound.googleId) { adoptLocal('event', e, bound); return; }
            var startAt = e.startAt || (e.date + 'T' + (e.startTime || e.time || '00:00'));
            var endAt = e.endAt || startAt;
            var targetCal = calIds[e.calendarId] ? e.calendarId : primary;
            var free = gEvents.filter(function (g) { return !boundEventGoogleIds[g.googleId]; });
            var exact = free.filter(function (g) {
              return g.calendarId === targetCal && normKey(g.title) === normKey(e.title) &&
                String(g.startAt || '').slice(0, 16) === String(startAt).slice(0, 16) &&
                String(g.endAt || '').slice(0, 16) === String(endAt).slice(0, 16) &&
                !!g.allDay === !!e.allDay && normKey(g.description) === normKey(e.description || e.notes || '') &&
                normKey(g.location) === normKey(e.location || '');
            });
            if (exact.length) { adoptLocal('event', e, exact[0]); boundEventGoogleIds[exact[0].googleId] = 1; return; }
            if (isEligibleGoogleUpload(e)) {
              var partial = free.filter(function (g) {
                return g.calendarId === targetCal && normKey(g.title) === normKey(e.title) &&
                  String(g.startAt || '').slice(0, 16) === String(startAt).slice(0, 16);
              });
              if (partial.length) ambiguousLocalIds[e.id] = 1;
              return;
            }
            /* espelho/desconhecido: adoção conservadora, sem escrever no Google */
            var sameTitleStart = free.filter(function (g) {
              return normKey(g.title) === normKey(e.title) &&
                String(g.startAt || '').slice(0, 16) === String(startAt).slice(0, 16);
            });
            var sameTitleDay = free.filter(function (g) {
              return normKey(g.title) === normKey(e.title) &&
                String(g.startAt || '').slice(0, 10) === String(startAt).slice(0, 10);
            });
            var cand = sameTitleStart[0] || (sameTitleDay.length === 1 ? sameTitleDay[0] : null);
            if (cand) { adoptLocal('event', e, cand); boundEventGoogleIds[cand.googleId] = 1; }
          });
          localTasks.forEach(function (t) {
            if (t.deletedAt) return;
            var bound = t._clientMutationId && boundByMutation[t._clientMutationId];
            if (bound && bound.googleId) { adoptLocal('task', t, bound); return; }
            var targetList = listIds[t.listId] ? t.listId : (gLists[0] || {}).id;
            var free = gTasks.filter(function (g) { return !boundTaskGoogleIds[g.googleId]; });
            var exact = free.filter(function (g) {
              return g.listId === targetList && normKey(g.title) === normKey(t.title) &&
                taskDueKey(g) === taskDueKey(t) && taskStatusKey(g) === taskStatusKey(t) &&
                taskNotesKey(g) === taskNotesKey(t) && (g.time || null) === (t.time || null);
            });
            if (exact.length) { adoptLocal('task', t, exact[0]); boundTaskGoogleIds[exact[0].googleId] = 1; return; }
            if (isEligibleGoogleUpload(t)) {
              var partial = free.filter(function (g) {
                return g.listId === targetList && normKey(g.title) === normKey(t.title) &&
                  taskDueKey(g) === taskDueKey(t) && taskStatusKey(g) === taskStatusKey(t);
              });
              if (partial.length) ambiguousLocalIds[t.id] = 1;
              return;
            }
            var sameTitleDue = free.filter(function (g) {
              return normKey(g.title) === normKey(t.title) && taskDueKey(g) === taskDueKey(t);
            });
            var sameTitle = free.filter(function (g) { return normKey(g.title) === normKey(t.title); });
            var cand = sameTitleDue[0] || (sameTitle.length === 1 ? sameTitle[0] : null);
            if (cand) { adoptLocal('task', t, cand); boundTaskGoogleIds[cand.googleId] = 1; }
          });
          var sentLocalIds = {}, seenMutations = {};
          function eligibleOnce(x) {
            if (!isEligibleGoogleUpload(x) || ambiguousLocalIds[x.id]) return false;
            if (Number(x._googleNextAttemptAt || 0) > Date.now()) return false;
            if (seenMutations[x._clientMutationId]) return false;
            seenMutations[x._clientMutationId] = 1; return true;
          }
          var pushJobs = localEvents.filter(function (e) { return eligibleOnce(e) && (e.startAt || e.date); }).map(function (e) { return function () {
            var oldEventId = e.id, mutationId = e._clientMutationId;
            var targetCal = calIds[e.calendarId] ? e.calendarId : primary;
            e._googleUpload = 'sending'; e._googleUploadStartedAt = Date.now();
            persistGoogleRowPatch('event', oldEventId, mutationId,
              { _googleUpload: 'sending', _googleUploadStartedAt: e._googleUploadStartedAt }, syncOwnerId);
            return gfetch(CAL + '/calendars/' + encodeURIComponent(targetCal) + '/events',
              { method: 'POST', body: JSON.stringify(eventToGoogle(e)) })
              .then(function (created) {
                sentCount++; sentLocalIds[oldEventId] = 1;
                e.googleId = created.id; e.source = 'google'; e.id = 'g-' + created.id;
                e.calendarId = targetCal; e._googleUpload = 'uploaded'; e._googleSentAt = Date.now(); e._googleAttempts = 0; e._googleLastError = null; e._googleNextAttemptAt = null;
                /* vínculo persistido já, antes de qualquer outro passo */
                persistGoogleRowPatch('event', oldEventId, mutationId,
                  { googleId: created.id, source: 'google', calendarId: targetCal,
                    _googleUpload: 'uploaded', _googleSentAt: e._googleSentAt }, syncOwnerId);
                if (sb && user) safePush(true);
              })
              .catch(function (err) {
                e._googleUpload = 'pending';
                noteQueueFailure(e, 'event', err);
                persistGoogleRowPatch('event', oldEventId, mutationId, { _googleUpload: 'pending' }, syncOwnerId);
                throw err;
              });
          }; }).concat(localTasks.filter(function (t) { return eligibleOnce(t); }).map(function (t) { return function () {
            var listId = listIds[t.listId] ? t.listId : (gLists[0] || {}).id;
            if (!listId) { failures.push('held'); return Promise.resolve(); }
            var due = t.due || t.date;
            var oldTaskId = t.id, mutationId = t._clientMutationId;
            t._googleUpload = 'sending'; t._googleUploadStartedAt = Date.now();
            persistGoogleRowPatch('task', oldTaskId, mutationId,
              { _googleUpload: 'sending', _googleUploadStartedAt: t._googleUploadStartedAt }, syncOwnerId);
            /* subtarefa: vai para baixo da tarefa de cima no Google (lá só existe um nível, então usa a mais alta) */
            var pg = googleParentOf(t, listId);
            return gfetch(TASKS + '/lists/' + encodeURIComponent(listId) + '/tasks' + (pg ? '?parent=' + encodeURIComponent(pg) : ''),
              { method: 'POST', body: JSON.stringify({ title: t.title || 'Sem título', notes: [t.notes || t.description || '', t.time ? 'Hora: ' + t.time : ''].filter(Boolean).join('\n'),
                due: due ? String(due).slice(0, 10) + 'T00:00:00.000Z' : undefined,
                status: (t.status === 'completed' || t.done) ? 'completed' : 'needsAction' }) })
              .then(function (created) {
                sentCount++; sentLocalIds[oldTaskId] = 1;
                t.googleId = created.id; t.source = 'google'; t.id = 'gt-' + created.id;
                t.listId = listId; t._googleUpload = 'uploaded'; t._googleSentAt = Date.now(); t._googleAttempts = 0; t._googleLastError = null; t._googleNextAttemptAt = null;
                persistGoogleRowPatch('task', oldTaskId, mutationId,
                  { googleId: created.id, source: 'google', listId: listId,
                    _googleUpload: 'uploaded', _googleSentAt: t._googleSentAt }, syncOwnerId);
                if (sb && user) safePush(true);
              })
              .catch(function (err) {
                t._googleUpload = 'pending';
                noteQueueFailure(t, 'task', err);
                persistGoogleRowPatch('task', oldTaskId, mutationId, { _googleUpload: 'pending' }, syncOwnerId);
                throw err;
              });
          }; }));
          /* Fila de envio: sequencial, com throttle, limite por sincronização
             e backoff exponencial em rate limit (403/429) — nunca rajada. */
          var SEND_LIMIT = 20;
          var sendDelay = CFG.GOOGLE_SEND_DELAY_MS != null ? CFG.GOOGLE_SEND_DELAY_MS : 350;
          var backoffBase = CFG.GOOGLE_BACKOFF_MS != null ? CFG.GOOGLE_BACKOFF_MS : 2000;
          var sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
          var rateLimited = false, sentJobs = 0;
          function googleParentOf(t, listId) {
            var all = (typeof S !== 'undefined' && S.tasks) || [], seen = 0, cur = t, top = null;
            var up = function (x) { return x.parentId == null && !x.parentM ? null : all.find(function (y) { return !y.deletedAt && (String(y.id) === String(x.parentId) || (y.googleId && (String(y.googleId) === String(x.parentId) || 'gt-' + y.googleId === String(x.parentId))) || (x.parentM && y._clientMutationId === x.parentM)); }) || null; };
            while (seen++ < 8) { var u = up(cur); if (!u) break; top = u; cur = u; }
            return top && top.googleId && (!top.listId || top.listId === listId) ? top.googleId : null;
          }
          function runSendQueue(jobs) {
            var queue = jobs.slice(0, SEND_LIMIT);
            if (jobs.length > SEND_LIMIT) {
              syncLog('fila continua na próxima rodada', jobs.length - SEND_LIMIT);
              setTimeout(function () { googleSync({ silent: true, auto: true }).catch(function () {}); }, 15000);
            }
            var chain = Promise.resolve();
            queue.forEach(function (job) {
              chain = chain.then(function () {
                if (rateLimited) return; /* pausa a rajada; resto fica pendente */
                var attempt = 0;
                function tryJob() {
                  return job().then(function () { sentJobs++; return sleep(sendDelay); }, function (err) {
                    if (err && err.rateLimit && attempt < 3) {
                      attempt++;
                      return sleep(Math.max(err.retryAfterMs || 0, backoffBase * Math.pow(2, attempt - 1))).then(tryJob);
                    }
                    syncLog('envio adiado', classifySyncError(err));
                    if (err && err.rateLimit) {
                      rateLimited = true;
                      setTimeout(function () { googleSync({ silent: true, auto: true }).catch(function () {}); },
                        Math.max(err.retryAfterMs || 0, 60000));
                    }
                    /* erro comum já registrado em failures pelo job; segue a fila */
                  });
                }
                return tryJob();
              });
            });
            return chain;
          }
          /* syncJobs (PATCH/DELETE) também sequencial, sem rajada */
          var syncChain = Promise.resolve();
          syncJobs.forEach(function (job) { syncChain = syncChain.then(function () { return job(); }); });
          return runSendQueue(pushJobs).then(function () { return syncChain; }).then(function () {
            var fresh = state() || S;
            if (fresh._importedAt && fresh._importedAt !== S._importedAt &&
                Number(fresh._googleSyncPausedUntil || 0) > Date.now()) {
              syncLog('snapshot antigo descartado: importação em andamento');
              return { skipped: true, reason: 'importing', failures: failures };
            }
            var keepEvents = (fresh.events || []).filter(function (e) { return !isGoogleRow(e); });
            var keepTasks = (fresh.tasks || []).filter(function (t) { return !isGoogleRow(t); });
            /* locais que acabaram de subir já estão no Google; não duplicar */
            var sentIds = {};
            localEvents.concat(localTasks).forEach(function (x) { if (x.googleId) sentIds[x.googleId] = 1; });
            keepEvents = keepEvents.filter(function (e) { return !sentIds[e.googleId] && !sentLocalIds[e.id] && !adoptedLocalIds[e.id]; });
            keepTasks = keepTasks.filter(function (t) { return !sentIds[t.googleId] && !sentLocalIds[t.id] && !adoptedLocalIds[t.id]; });
            var sentEvents = localEvents.filter(function (e) { return e.googleId && !gEvents.some(function (g) { return g.googleId === e.googleId; }); });
            var sentTasks = localTasks.filter(function (t) { return t.googleId && !gTasks.some(function (g) { return g.googleId === t.googleId; }); });
            /* hora da tarefa é local (Google Tasks guarda só a data): preservar no sync */
            var localTaskExtras = {};
            (fresh.tasks || []).forEach(function (t) { if (t.googleId) localTaskExtras[t.googleId] = t; });
            gTasks.forEach(function (t) { var old = localTaskExtras[t.googleId] || adoptedExtras[t.googleId];
              if (old) { if (old.time) t.time = old.time;
                if (old._origin) t._origin = old._origin;
                if (old._clientMutationId) t._clientMutationId = old._clientMutationId;
                t._googleUpload = 'uploaded';
                if ((old.reminders || []).length) t.reminders = old.reminders;
                if ((old.tags || []).length) t.tags = old.tags;
                /* status criado no app e evento da tarefa: o Google não conhece */
                ['stage', 'evId', 'evM', 'evG', 'evDay'].forEach(function (k) { if (old[k]) t[k] = old[k]; });
                if (old.sourceItemId) t.sourceItemId = old.sourceItemId; if (old.shopList) t.shopList = old.shopList; } });
            gEvents.forEach(function (e) { var old = adoptedExtras[e.googleId];
              if (old) { if (old._origin) e._origin = old._origin;
                if (old._clientMutationId) e._clientMutationId = old._clientMutationId;
                if ((old.reminders || []).length) e.reminders = old.reminders;
                if (old.sourceItemId) e.sourceItemId = old.sourceItemId; if (old.shopList) e.shopList = old.shopList; }
              e._googleUpload = 'uploaded'; });
            gTasks.forEach(function (t) { t._googleUpload = 'uploaded'; });
            keepEvents.concat(keepTasks).forEach(function (x) {
              if (ambiguousLocalIds[x.id]) x._googleUpload = 'held-ambiguous';
            });
            gEvents = gEvents.map(function (e) {
              var local = localByGoogleEvent[e.googleId];
              return failedPatchIds[e.googleId] && local ? clone(local) : e;
            });
            gTasks = gTasks.map(function (t) {
              var local = localByGoogleTask[t.googleId];
              return failedPatchIds[t.googleId] && local ? clone(local) : t;
            });
            gEvents.concat(sentEvents).forEach(function (e) {
              if (!failedPatchIds[e.googleId]) e._googleHash = googleHash(e, 'event');
            });
            gTasks.concat(sentTasks).forEach(function (t) {
              if (!failedPatchIds[t.googleId]) t._googleHash = googleHash(t, 'task');
            });
            /* recém-enviado que o Google ainda não devolveu no fetch: manter (não duplicar nem sumir) */
            var gEventIds = {}, gTaskIds = {};
            gEvents.forEach(function (e) { gEventIds[e.googleId] = 1; });
            gTasks.forEach(function (t) { gTaskIds[t.googleId] = 1; });
            var recentEvents = (fresh.events || []).filter(function (e) {
              return e.googleId && !e.deletedAt && !gEventIds[e.googleId] && e._googleSentAt && Date.now() - e._googleSentAt < 10 * 60000; });
            var recentTasks = (fresh.tasks || []).filter(function (t) {
              return t.googleId && !t.deletedAt && !gTaskIds[t.googleId] && t._googleSentAt && Date.now() - t._googleSentAt < 10 * 60000; });
            var failedDeletedEvents = Object.keys(deletedEventIds)
              .filter(function (gid) { return failedDeleteIds[gid] && !doneDeleteIds[gid]; })
              .map(function (gid) { return clone(deletedEventIds[gid]); });
            var failedDeletedTasks = Object.keys(deletedTaskIds)
              .filter(function (gid) { return failedDeleteIds[gid] && !doneDeleteIds[gid]; })
              .map(function (gid) { return clone(deletedTaskIds[gid]); });
            /* Exclusão confirmada fica na lixeira marcada, não some nem
               volta a contar como pendência nas próximas rodadas. */
            var doneDeletedEvents = Object.keys(deletedEventIds)
              .filter(function (gid) { return doneDeleteIds[gid]; })
              .map(function (gid) { var r = clone(deletedEventIds[gid]);
                r._googleDeleteConfirmedAt = Date.now(); r._googleUpload = 'deleted'; return r; });
            var doneDeletedTasks = Object.keys(deletedTaskIds)
              .filter(function (gid) { return doneDeleteIds[gid]; })
              .map(function (gid) { var r = clone(deletedTaskIds[gid]);
                r._googleDeleteConfirmedAt = Date.now(); r._googleUpload = 'deleted'; return r; });
            var confirmedDeletedEvents = (fresh.events || [])
              .filter(function (e) { return isDeleteConfirmed(e); });
            var confirmedDeletedTasks = (fresh.tasks || [])
              .filter(function (t) { return isDeleteConfirmed(t); });
            fresh.events = gEvents.concat(sentEvents, recentEvents, keepEvents,
              failedDeletedEvents, doneDeletedEvents, confirmedDeletedEvents)
              .filter(function (e, i, arr) {
                return arr.findIndex(function (x) { return String(x.id) === String(e.id); }) === i &&
                  (e.deletedAt || !doneDeleteIds[e.googleId]); });
            fresh.tasks = gTasks.concat(sentTasks, recentTasks, keepTasks,
              failedDeletedTasks, doneDeletedTasks, confirmedDeletedTasks)
              .filter(function (t, i, arr) {
                return arr.findIndex(function (x) { return String(x.id) === String(t.id); }) === i &&
                  (t.deletedAt || !doneDeleteIds[t.googleId]); });
            var usedCals = {}, usedLists = {};
            fresh.events.forEach(function (e) { if (e.calendarId) usedCals[e.calendarId] = 1; });
            fresh.tasks.forEach(function (t) { if (t.listId) usedLists[t.listId] = 1; });
            fresh.calendars = gCals.concat((fresh.calendars || []).filter(function (c) {
              return !calIds[c.id] && usedCals[c.id];
            }));
            fresh.taskLists = gLists.concat((fresh.taskLists || []).filter(function (l) {
              return !listIds[l.id] && usedLists[l.id];
            }));
            fresh.calendars = uniqById(fresh.calendars); fresh.taskLists = uniqById(fresh.taskLists);
            if (!fresh.calendars.length) fresh.calendars = [{ id: 'cal-padrao', name: 'Pessoal', color: 'azul' }];
            if (!fresh.taskLists.length) fresh.taskLists = [{ id: 'lista-padrao', title: 'Tarefas' }];
            fresh.settings = fresh.settings || {};
            fresh.settings.calendarShow = Object.assign({}, fresh.settings.calendarShow, { events: true, tasks: true });
            fresh._googleSyncedAt = Date.now();
            cursors.lastSyncAt = Date.now(); cursors.server = false;
            fresh._googleSync = cursors;
            var nextRetryAt = 0;
            fresh.events.concat(fresh.tasks).forEach(function (x) {
              var at = Number(x._googleNextAttemptAt || 0);
              if (at > Date.now() && (!nextRetryAt || at < nextRetryAt)) nextRetryAt = at;
            });
            if (nextRetryAt) {
              if (googleRetryTimer) clearTimeout(googleRetryTimer);
              googleRetryTimer = setTimeout(function () {
                googleSync({ silent: true, auto: true }).catch(function () {});
              }, Math.min(60 * 60000, Math.max(5000, nextRetryAt - Date.now())));
            }
            if (!isCurrentOwner(syncOwnerId)) return { events: 0, tasks: 0, sent: 0, failures: [] };
            window.AppState.setState(fresh, { source: 'google', ownerId: syncOwnerId });
            var totalEvents = gEvents.length + sentEvents.length + recentEvents.length;
            var totalTasks = gTasks.length + sentTasks.length + recentTasks.length;
            var heldCount = heldGoogleRows(fresh);
            var pendingCount = pendingGoogleRows(fresh);
            var done = function () {
              syncLog('sincronizado', totalEvents, totalTasks, 'enviados', sentCount,
                'pendentes', pendingCount, 'retidos', heldCount, 'falhas', failures);
              setStatus(googleScopeBlocked
                ? 'Falta confirmar sua conta Google uma vez para incluir Agenda e Tarefas.'
                : pendingCount ? 'Algumas pendências sincronizam sozinhas em instantes.'
                : 'Google Agenda e Tarefas sincronizados.');
              setSyncIndicator((pendingCount || googleScopeBlocked) ? 'pending' : 'ok',
                pendingCount ? 'Sincronização aguardando para tentar de novo' : 'Sincronizado com o Google');
              return { events: totalEvents, tasks: totalTasks, sent: sentCount,
                held: heldCount, pending: pendingCount, failures: failures };
            };
            if (sb && user) return pushState(true).then(done);
            return done();
          });
        });
      });
    }).catch(function (e) {
      if (e && e.code === 401 && !opts._retried) throw e; /* wrapper renova e tenta de novo */
      if (e && e.insufficientScopes) {
        setStatus('Falta confirmar sua conta Google uma vez para incluir Agenda e Tarefas.');
        setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
        throw e;
      }
      /* Transitório ou não: nada de erro técnico na tela. A fila tenta de
         novo sozinha; o painel mostra só o estado em linguagem simples. */
      syncLog('sincronização adiada', classifySyncError(e));
      setStatus('Sincronização pausada por instantes; tentando de novo sozinho.');
      setSyncIndicator('pending', 'Sincronização aguardando conexão');
      if (googleRetryTimer) clearTimeout(googleRetryTimer);
      googleRetryTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, syncBackoffMs(1, e && e.retryAfterMs, 30000));
      throw e;
    });
  }
  function googleSync(opts) {
    opts = opts || {};
    var currentState = state();
    if (!opts.force && currentState &&
        Number(currentState._googleSyncPausedUntil || 0) > Date.now()) {
      setSyncIndicator('pending', 'Importando suas anotações…');
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, Math.max(1500, Number(currentState._googleSyncPausedUntil) - Date.now() + 500));
      return Promise.resolve({ skipped: true, reason: 'importing', failures: [] });
    }
    if (googleSyncing) { googleSyncQueued = true; return googleSyncing; }
    var run = withGoogleSyncLock(activeOwnerId, function () {
      var attempt = function () {
        if (serverSync.connected) {
          if (opts.auto && !opts.force && !pendingGoogleRows())
            return Promise.resolve({ skipped: true, reason: 'no_pending', failures: [] });
          return serverGoogleSync(opts);
        }
        return checkServerSync().then(function (status) {
          if (status && status.connected) {
            if (opts.auto && !opts.force && !pendingGoogleRows())
              return { skipped: true, reason: 'no_pending', failures: [] };
            return serverGoogleSync(opts);
          }
          return googleSyncOnce(opts);
        });
      };
      return attempt().catch(function (e) {
        if (serverSync.connected) {
          /* Servidor conectado: falha transitória só agenda nova tentativa;
             nunca cai para POST duplicado no navegador. */
          syncLog('sync no servidor adiado', e.serverCode || classifySyncError(e));
          setStatus(e.needsReconnect
            ? 'Falta confirmar sua conta Google uma vez para retomar a sincronização automática.'
            : 'Sincronização automática pausada por instantes; tentando de novo sozinho.');
          setSyncIndicator('pending', 'Sincronização aguardando para tentar de novo');
          if (e.needsReconnect) warnGoogleScopeOnce();
          if (googleRetryTimer) clearTimeout(googleRetryTimer);
          googleRetryTimer = setTimeout(function () {
            googleSync({ silent: true, auto: true }).catch(function () {});
          }, syncBackoffMs(1, e.retryAfterMs, 30000));
          throw e;
        }
        if (e && e.insufficientScopes && (opts.fromSave || opts.manual) && !opts._scopeRetried) {
          /* gesto da usuária: abre o consentimento GIS com escopos UMA vez
             e drena as pendências; se o popup for bloqueado, fica o aviso
             único + reserva discreta no painel, sem loop */
          return googleConnect(false).then(function () {
            return googleSyncOnce(Object.assign({}, opts, { _scopeRetried: true, silent: false }));
          });
        }
        if (e && e.code === 401 && !opts._retried) {
          /* token expirou: reconecta em silêncio e repete uma vez; se o
             navegador exigir interação, o erro final pede reconexão visível */
          return googleConnect(true).then(function () {
            return googleSyncOnce(Object.assign({}, opts, { _retried: true, silent: true }));
          });
        }
        throw e;
      });
    });
    googleSyncing = run.then(function (r) {
      googleSyncing = null;
      if (googleSyncQueued) {
        googleSyncQueued = false;
        /* Só repete se a usuária mexeu DURANTE este sync; pendência
           antiga/retida não pode gerar ciclo de reenvio sozinha. */
        if ((serverSync.connected || googleToken) && !googleScopeBlocked &&
            pendingGoogleRows() && lastLocalChangeAt > lastGoogleSyncAt)
          setTimeout(function () { googleSync({ auto: true }).catch(function () {}); }, 300);
      }
      return r;
    }, function (e) { googleSyncing = null; googleSyncQueued = false; throw e; });
    return googleSyncing;
  }
  function pendingGoogleList(st) {
    st = st || state() || {};
    var out = [];
    (st.tasks || []).forEach(function (t) {
      if (t.deletedAt && t.googleId && !isDeleteConfirmed(t)) out.push({ kind: 'tarefa', title: t.title || 'Sem título', status: 'excluir' });
      else if (isEligibleGoogleUpload(t)) out.push({ kind: 'tarefa', title: t.title || 'Sem título', status: 'aguardando envio', error: t._googleLastError || null });
      else if (t.googleId && t._googleHash && !googleHashMatches(t, 'task')) out.push({ kind: 'tarefa', title: t.title || 'Sem título', status: 'edição aguardando envio' });
      else if (isHeldGoogleRow(t)) out.push({ kind: 'tarefa', title: t.title || 'Sem título', status: 'retida (sem origem confirmada)' });
    });
    (st.events || []).forEach(function (e) {
      if (e.deletedAt && e.googleId && !isDeleteConfirmed(e)) out.push({ kind: 'evento', title: e.title || 'Sem título', status: 'excluir' });
      else if (isEligibleGoogleUpload(e)) out.push({ kind: 'evento', title: e.title || 'Sem título', status: 'aguardando envio', error: e._googleLastError || null });
      else if (e.googleId && e._googleHash && !googleHashMatches(e, 'event')) out.push({ kind: 'evento', title: e.title || 'Sem título', status: 'edição aguardando envio' });
      else if (isHeldGoogleRow(e)) out.push({ kind: 'evento', title: e.title || 'Sem título', status: 'retido (sem origem confirmada)' });
    });
    (serverSync.pendingItems || []).forEach(function (i) {
      var kind = i.kind === 'task' ? 'tarefa' : 'evento';
      var confirmedGone = ((i.kind === 'task' ? st.tasks : st.events) || [])
        .some(function (r) { return isDeleteConfirmed(r) && i.title && r.title === i.title; });
      if (confirmedGone) return;
      var same = out.filter(function (o) { return o.kind === kind && o.title === i.title; })[0];
      if (same) { if (i.error && !same.error) same.error = i.error; }
      else out.push({ kind: kind, title: i.title, status: i.status === 'held' ? 'retido no servidor' : 'aguardando envio no servidor', error: i.error || null });
    });
    return out;
  }
  function googleStatusText() {
    var pending = pendingGoogleRows();
    var base = serverSync.connected ? 'Google Agenda e Tarefas: sincronização automática no servidor ativa. Sincroniza sozinho a cada modificação, ao abrir e mesmo com o app fechado.'
      : serverSync.available ? 'Google Agenda e Tarefas: falta ativar a sincronização automática no servidor uma vez.'
      : googleToken ? 'Google Agenda e Tarefas: conectados automaticamente pela sua conta Google. Sincroniza sozinho a cada modificação.'
      : googleScopeBlocked ? 'Google Agenda e Tarefas: falta confirmar sua conta Google uma vez para incluir os dois.'
      : googleNeedsReconnect ? 'Google Agenda e Tarefas: sessão do Google expirada — entre com Google de novo para continuar.'
      : googleWasConnected() ? 'Google Agenda e Tarefas: renovando a conexão em silêncio…'
      : userIsGoogle ? 'Google Agenda e Tarefas: conectando automaticamente pela sua conta Google…'
      : 'Google Agenda e Tarefas: entram junto ao entrar com Google.';
    var held = heldGoogleRows();
    var list = pendingGoogleList();
    var detail = list.length ? ' Pendências: ' + list.slice(0, 8).map(function (i) {
      return i.kind + ' “' + i.title + '” (' + i.status + (i.error ? ': ' + i.error : '') + ')';
    }).join('; ') + (list.length > 8 ? '; e mais ' + (list.length - 8) : '') + '.' : '';
    return base + (pending ? ' ' + pending + (pending === 1 ? ' pendência aguardando envio.' : ' pendências aguardando envio.')
      : ' Nenhuma pendência de envio.') + detail +
      (held ? ' Itens retidos não são enviados ao Google; abra e salve no app para enviar.' : '');
  }
  window.GoogleAPI = { connect: googleConnect, syncNow: googleSync, serverStatus: function () { return clone(serverSync); }, connectServer: connectServerGoogleSync, disconnectServer: disconnectServerGoogleSync, eventToGoogle: eventToGoogle, pendingCount: pendingGoogleRows, pendingList: pendingGoogleList, heldCount: heldGoogleRows, statusText: googleStatusText, signInWithGoogle: signInWithGoogle, oauthOptions: googleOAuthOptions };

  /* ---------------- Notificações no navegador (Web Push) ----------------
     Assinatura por aparelho, salva na conta (push_subscriptions, RLS).
     O envio é do servidor (cron da Edge Function); aqui só ativamos,
     desativamos e testamos. Sem suporte/permissão: mensagem simples. */
  var notifState = { supported: false, permission: 'default', subscribed: false, busy: false, checked: false };
  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }
  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  var SW_VERSION = '20261230-lugares'; /* subir junto com sw.js a cada publicação */
  var swHadController = !!('serviceWorker' in navigator && navigator.serviceWorker.controller);
  var swReloadGuard = false;
  function reloadOnceForNewSw() {
    if (swReloadGuard || !swHadController || swIsMine()) return; /* 1ª instalação não recarrega */
    var last = 0;
    try { last = +(sessionStorage.getItem('lidesigner-sw-reloaded-at') || 0); } catch (e) {}
    if (Date.now() - last < 30000) return; /* sem loop; nova publicação depois recarrega de novo */
    swReloadGuard = true;
    try { sessionStorage.setItem('lidesigner-sw-reloaded-at', String(Date.now())); } catch (e) {}
    window.location.reload();
  }
  /* A página já aberta é da versão nova: não precisa recarregar. */
  function swIsMine() { var c = navigator.serviceWorker.controller; return !!c && c.scriptURL.indexOf('v=' + SW_VERSION) > 0; }
  if ('serviceWorker' in navigator && navigator.serviceWorker.addEventListener) {
    navigator.serviceWorker.addEventListener('controllerchange', reloadOnceForNewSw);
  }
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return navigator.serviceWorker.register('sw.js?v=' + SW_VERSION, { updateViaCache: 'none' })
      .then(function (reg) {
        if (reg) {
          if (reg.waiting) reg.waiting.postMessage({ type: 'lidesigner-skip-waiting' });
          reg.addEventListener('updatefound', function () {
            var nw = reg.installing;
            if (nw) nw.addEventListener('statechange', function () {
              if (nw.state === 'installed' && navigator.serviceWorker.controller)
                nw.postMessage({ type: 'lidesigner-skip-waiting' });
            });
          });
          if (reg.update) reg.update().catch(function () {});
        }
        return reg;
      }).catch(function () { return null; });
  }
  /* Ao voltar para a aba, confere se saiu versão nova. */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && reg.update) return reg.update();
      }).catch(function () {});
    }
  });
  function pushStatusText() {
    if (!pushSupported()) return 'Este navegador não suporta notificações do app.';
    if (!CFG.VAPID_PUBLIC_KEY) return 'Notificações ainda não configuradas neste app.';
    if (!user) return 'Entre na sua conta para ativar as notificações neste aparelho.';
    if (notifState.permission === 'denied')
      return 'Notificações bloqueadas neste navegador. Libere nas configurações do site para ativar.';
    if (notifState.subscribed) return 'Notificações ativadas neste aparelho.';
    return 'Notificações desativadas neste aparelho.';
  }
  function refreshPushState() {
    notifState.supported = pushSupported();
    notifState.permission = notifState.supported ? Notification.permission : 'denied';
    if (!notifState.supported) { notifState.checked = true; return Promise.resolve(notifState); }
    return registerServiceWorker().then(function (reg) {
      if (!reg || !reg.pushManager) { notifState.subscribed = false; notifState.checked = true; return notifState; }
      return reg.pushManager.getSubscription().then(function (sub) {
        notifState.subscribed = !!sub;
        notifState.checked = true;
        return notifState;
      });
    }).catch(function () { notifState.checked = true; return notifState; });
  }
  function savePushSubscription(sub) {
    var json = sub.toJSON();
    return initSupabase().then(function () {
      return sb.from('push_subscriptions').upsert({
        owner_id: user.id,
        endpoint: json.endpoint,
        p256dh: json.keys && json.keys.p256dh,
        auth: json.keys && json.keys.auth,
        user_agent: navigator.userAgent.slice(0, 300),
        last_seen_at: new Date().toISOString()
      }, { onConflict: 'owner_id,endpoint' });
    }).then(function (r) { if (r.error) throw r.error; }).then(function () {
      /* cadastros feitos no endereço antigo (github.io): sem isto o aviso chegaria em dobro */
      if (location.hostname !== 'app.lidesigner.com.br') return;
      return sb.from('push_subscriptions').delete().eq('owner_id', user.id).neq('endpoint', json.endpoint)
        .lt('last_seen_at', '2026-12-26T00:28:00Z').then(function () {}, function () {});
    });
  }
  function enablePush() {
    if (notifState.busy) return Promise.resolve(false);
    if (!pushSupported()) { toast('Este navegador não suporta notificações do app.'); return Promise.resolve(false); }
    if (!CFG.VAPID_PUBLIC_KEY) { toast('Notificações ainda não configuradas neste app.'); return Promise.resolve(false); }
    if (!user) { toast('Entre na sua conta para ativar as notificações.'); openPanel(); return Promise.resolve(false); }
    notifState.busy = true;
    return Notification.requestPermission().then(function (permission) {
      notifState.permission = permission;
      if (permission !== 'granted') {
        toast('Notificações não ativadas. Você pode liberar depois nas configurações do site.');
        return false;
      }
      return registerServiceWorker().then(function (reg) {
        if (!reg) throw new Error('sw');
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(CFG.VAPID_PUBLIC_KEY)
        });
      }).then(function (sub) {
        return savePushSubscription(sub).then(function () {
          notifState.subscribed = true;
          toast('Notificações ativadas neste aparelho.');
          return true;
        });
      });
    }).catch(function () {
      toast('Não consegui ativar as notificações agora. Tente de novo em instantes.');
      return false;
    }).then(function (ok) {
      notifState.busy = false;
      renderPushUi();
      return ok;
    });
  }
  function disablePush() {
    if (notifState.busy) return Promise.resolve(false);
    notifState.busy = true;
    return registerServiceWorker().then(function (reg) {
      return reg && reg.pushManager ? reg.pushManager.getSubscription() : null;
    }).then(function (sub) {
      if (!sub) { notifState.subscribed = false; return true; }
      var endpoint = sub.endpoint;
      var removeRow = user && sb
        ? sb.from('push_subscriptions').delete().eq('owner_id', user.id).eq('endpoint', endpoint)
        : Promise.resolve({});
      return Promise.resolve(removeRow).catch(function () {}).then(function () {
        return sub.unsubscribe();
      }).then(function () {
        notifState.subscribed = false;
        toast('Notificações desativadas neste aparelho.');
        return true;
      });
    }).catch(function () {
      toast('Não consegui desativar agora. Tente de novo em instantes.');
      return false;
    }).then(function (ok) {
      notifState.busy = false;
      renderPushUi();
      return ok;
    });
  }
  function testPush() {
    if (!pushSupported()) { toast('Este navegador não suporta notificações do app.'); return Promise.resolve(false); }
    var show = function () {
      return registerServiceWorker().then(function (reg) {
        var opts = {
          body: 'Funcionou! Os lembretes das suas tarefas e eventos chegam assim.',
          icon: 'icon.svg', badge: 'icon.svg',
          tag: 'lidesigner-teste', renotify: true, requireInteraction: true,
          vibrate: [600, 200, 600, 200, 600, 200, 1000], data: { url: './' }
        };
        if (reg && reg.showNotification) return reg.showNotification('LiDesigner', opts);
        new Notification('LiDesigner', opts);
      });
    };
    if (Notification.permission === 'granted') return show().then(function () { return true; });
    if (Notification.permission === 'denied') {
      toast('Notificações bloqueadas neste navegador. Libere nas configurações do site.');
      return Promise.resolve(false);
    }
    return Notification.requestPermission().then(function (permission) {
      notifState.permission = permission;
      if (permission !== 'granted') { toast('Notificações não ativadas.'); renderPushUi(); return false; }
      return show().then(function () { renderPushUi(); return true; });
    });
  }
  function pushUiHtml() {
    if (window.LiNativo) {
      var i = window.LiNativo.info || {}, bt = 'width:100%;padding:11px;margin-top:8px;border-radius:7px;cursor:pointer;';
      return '<p id="push-status" style="font-size:13px;margin:14px 0 0">' + (i.ok ? 'As ligações estão prontas neste celular.' : 'Falta liberar: ' + esc(i.f || 'permissões') + '.') + '</p>' +
        (i.ok ? '' : '<button data-push-action="perms" style="' + bt + 'border:0;background:var(--acc,#37352f);color:#fff">Liberar permissões</button>') +
        (i.v < 3 ? '<button data-push-action="atualizar" style="' + bt + 'border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit">Atualizar o aplicativo</button><p style="color:var(--mut,#777);font-size:12px">A versão nova também liga na hora dos eventos.</p>' : '') +
        '<button data-push-action="ligar" style="' + bt + 'border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit">Testar ligação</button>' +
        '<p style="color:var(--mut,#777);font-size:12px">Depois de tocar em testar, bloqueie a tela: a ligação chega em 10 segundos.</p>';
    }
    var canToggle = pushSupported() && !!CFG.VAPID_PUBLIC_KEY && !!user &&
      notifState.permission !== 'denied';
    var btn = '';
    if (canToggle) {
      btn = notifState.subscribed
        ? '<button id="push-disable" data-push-action="disable" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Desativar notificações neste aparelho</button>'
        : '<button id="push-enable" data-push-action="enable" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer">Ativar notificações neste aparelho</button>';
    }
    return '<p id="push-status" style="font-size:13px;margin:14px 0 0">' + esc(pushStatusText()) + '</p>' + btn +
      (pushSupported()
        ? '<button id="push-test" data-push-action="test" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Testar notificação</button>'
        : '') +
      '<p style="color:var(--mut,#777);font-size:12px">Chegam os lembretes que você coloca nas tarefas e eventos, mesmo com o app fechado.</p>';
  }
  function renderPushUi() {
    var panel = document.getElementById('push-panel-slot');
    if (panel) panel.innerHTML = pushUiHtml();
    var settings = document.getElementById('push-settings-slot');
    if (settings) settings.innerHTML = pushUiHtml();
    bindPushButtons(document);
  }
  function bindPushButtons(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('[data-push-action]').forEach(function (btn) {
      if (btn._pushBound) return;
      btn._pushBound = true;
      btn.onclick = function () {
        var action = btn.getAttribute('data-push-action');
        btn.disabled = true;
        var done = function () { btn.disabled = false; };
        if (action === 'atualizar') { window.LiNativo.open(location.origin + '/baixar/'); done(); }
        else if (action === 'perms') { window.LiNativo.perms(); done(); }
        else if (action === 'ligar') { window.LiNativo.test(); toast('Bloqueie a tela. A ligação chega em 10 segundos.'); done(); }
        else if (action === 'enable') enablePush().then(done, done);
        else if (action === 'disable') disablePush().then(done, done);
        else if (action === 'test') testPush().then(done, done);
      };
    });
  }
  /* Aparelho compartilhado: a assinatura é do navegador, mas a linha no
     banco é da conta. Ao entrar, garante a linha na conta atual (sem
     apagar a de outra conta, que o RLS nem deixa ver). */
  function syncPushSubscriptionOwner() {
    if (!user || !pushSupported() || Notification.permission !== 'granted') return;
    registerServiceWorker().then(function (reg) {
      return reg && reg.pushManager ? reg.pushManager.getSubscription() : null;
    }).then(function (sub) {
      if (sub && user) return savePushSubscription(sub);
    }).catch(function () {});
  }
  window.PushAPI = {
    ready: function () { if (window.LiNativo) return !!(window.LiNativo.info || {}).ok; return !!notifState.subscribed && notifState.permission === 'granted'; },
    enable: function () { if (window.LiNativo) { window.LiNativo.perms(); return Promise.resolve(true); } return enablePush(); }, disable: disablePush, test: testPush,
    refresh: function () { return refreshPushState().then(function () { renderPushUi(); }); },
    renderSettings: function () { renderPushUi(); },
    statusText: pushStatusText
  };
  if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
    navigator.serviceWorker.addEventListener('message', function (event) {
      if (event.data && event.data.type === 'lidesigner-push-subscription-change' && user) {
        refreshPushState().then(function () {
          return registerServiceWorker();
        }).then(function (reg) {
          return reg && reg.pushManager ? reg.pushManager.getSubscription() : null;
        }).then(function (sub) {
          if (sub && user) return savePushSubscription(sub);
        }).catch(function () {});
      }
    });
  }

  /* ---------------- Interface discreta: botão + painel ---------------- */
  var statusEl = null;
  var syncIndicator = { state: 'ok', text: 'Sincronizado' };
  function setSyncIndicator(state, text) {
    syncIndicator = { state: state, text: text || syncIndicator.text };
    renderCloudBtn();
  }
  function setStatus(t) { if (statusEl) statusEl.textContent = t; }
  var CLOUD_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.3 10 3.8 3.8 0 0 1 17.5 18z"/></svg>';
  var cloudBtnTimer = null;
  window.addEventListener('online', function () { renderCloudBtn(); });
  window.addEventListener('offline', function () { renderCloudBtn(); });
  function renderCloudBtn() {
    var b = document.getElementById('cloud-btn'); if (!b) return;
    /* "Salvo" só aparece quando o servidor confirmou a última mudança. */
    var waiting = false;
    try { waiting = !!activeOwnerId && localStorage.getItem(pendingKey(activeOwnerId)) !== null; } catch (e) {}
    var st = !activeOwnerId ? 'Entrar' : navigator.onLine === false ? 'Sem internet' : !user ? 'Conectando' : waiting ? 'Salvando' : 'Salvo';
    if (syncIndicator.state === 'error') st = 'Atenção';
    var h = (st === 'Salvo' ? CLOUD_SVG.replace('</svg>', '<path d="m9.2 13.2 2 2 3.6-3.9"/></svg>') : CLOUD_SVG) + '<span class="cst">' + st + '</span>';
    if (b._h !== h) { b._h = h; b.innerHTML = h; }
    b.classList.toggle('busy', st === 'Salvando' || st === 'Conectando');
    b.classList.toggle('bad', st === 'Atenção');
    b.classList.toggle('on', st === 'Salvo');
    clearTimeout(cloudBtnTimer); if (st === 'Salvando') cloudBtnTimer = setTimeout(renderCloudBtn, 1500);
    b.title = syncIndicator.text + (user ? ' · ' + (user.email || 'conectado') : '');
    b.setAttribute('aria-label', b.title);
  }
  function mountBtn() {
    var slot = document.getElementById('cloud-slot'); if (!slot) return;
    var b = document.getElementById('cloud-btn');
    if (!b) {
      b = document.createElement('button'); b.id = 'cloud-btn'; b.type = 'button';
      b.onclick = openPanel;
    }
    if (b.parentNode !== slot) slot.appendChild(b);
    renderCloudBtn();
  }
  function openPanel() {
    closePanel();
    var wrap = document.createElement('div'); wrap.id = 'cloud-panel';
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(15,15,15,.42);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;animation:cloudFade .17s ease both'; if(!document.getElementById('cloud-anim')){var st=document.createElement('style');st.id='cloud-anim';st.textContent='@keyframes cloudFade{from{opacity:0}to{opacity:1}}@keyframes cloudIn{from{opacity:0;transform:translateY(10px) scale(.99)}to{opacity:1;transform:none}}@media(max-width:640px){#cloud-panel{align-items:flex-end!important;padding:0!important}#cloud-panel>div{max-width:none!important;width:100%!important;max-height:94dvh;overflow:auto;border-radius:16px 16px 0 0!important;padding:20px max(20px,env(safe-area-inset-right)) calc(22px + env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))!important}#cloud-panel button{min-height:46px}#cloud-panel input{min-height:46px;font-size:16px}#cloud-close{min-width:44px;min-height:44px}}@media(prefers-reduced-motion:reduce){#cloud-panel,#cloud-panel>div{animation-duration:.01ms!important}}';document.head.appendChild(st)}
    var card = document.createElement('div');
    card.style.cssText = 'background:var(--bg,#fff);color:var(--tx,#37352f);border:1px solid var(--bd,#e9e9e7);border-radius:10px;box-shadow:0 16px 44px rgba(15,15,15,.18);max-width:400px;width:100%;padding:22px;font:14px/1.55 "Helvetica Neue",Helvetica,Arial,sans-serif;animation:cloudIn .21s cubic-bezier(.22,.61,.36,1) both';
    var html = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:14px"><span aria-hidden="true" style="width:21px;height:28px;display:inline-block;color:currentColor"><svg viewBox="575 444 782 1043" aria-hidden="true" style="height:100%;width:auto;display:block"><path fill="#A6A9AD" d="M632 444H1075L1357 726V1258H804V616Z"/><path fill="currentColor" d="M575 502L747 674V1315H1279L1107 1487H575Z"/></svg></span><span role="img" aria-label="LiDesigner" style="display:inline-block;width:104px;height:24px;background:currentColor;-webkit-mask:url(brand/nome.svg) left center/contain no-repeat;mask:url(brand/nome.svg) left center/contain no-repeat"></span></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center"><strong>Conta e sincronização</strong>' +
      '<button id="cloud-close" style="background:none;border:0;font-size:18px;cursor:pointer;color:inherit">×</button></div>';
    if (!hasSupabase && !hasGoogle) {
      html += '<p>Você está no <strong>modo local</strong>: tudo fica salvo neste navegador.</p>' +
        '<p>Para sincronizar entre aparelhos e gerar links de leitura, configure o Supabase gratuito; ' +
        'para Google Agenda/Tarefas, crie o Client ID no Google Cloud. Passo a passo no <strong>README.md</strong> do repositório.</p>';
    } else {
      if (hasSupabase && !user) {
        html += activeOwnerId ? '<p><strong>Reconectando à sua conta…</strong> Pode continuar usando: o que você fizer fica guardado neste aparelho e sobe sozinho quando a internet voltar.</p>' +
          '<button id="cloud-google-login" style="width:100%;padding:9px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Entrar com Google de novo</button>' : '<p>Você está <strong>sem conta</strong>, no modo local deste navegador — separado das contas. Entre para ver só os seus dados e sincronizar entre aparelhos.</p>' +
          '<button id="cloud-google-login" style="width:100%;padding:11px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer;font-weight:600">Entrar com Google</button>' +
          '<p style="color:var(--mut,#777);font-size:12px;margin:6px 0 0">Uma conta só: já inclui Google Agenda e Tarefas, sem conectar de novo depois.</p>' +
          '';
      }
      if (user) html += '<p>Conectado como <strong>' + esc(user.email || '') + '</strong>.</p>' +
        '<button id="cloud-sync" style="width:100%;padding:9px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer">Sincronizar agora</button>' +
        '<button id="cloud-logout" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Sair / trocar de conta</button>';
      if (hasGoogle && (user || !hasSupabase)) {
        html += '<p id="cloud-google-status" style="font-size:13px;margin:14px 0 0">' + esc(googleStatusText()) + '</p>';
        /* Sem botão separado de Agenda no uso normal: o login com Google
           já conecta tudo e sincroniza sozinho. Reserva discreta só se o
           Google revogar/exigir nova confirmação. */
        if (serverSync.available && !serverSync.connected) {
          html += '<button id="cloud-server-connect" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer">Ativar sincronização automática</button>' +
            '<p style="color:var(--mut,#777);font-size:12px;margin:6px 0 0">Uma confirmação só. Depois o servidor sincroniza sozinho, sem ficar pedindo login.</p>';
        } else if (serverSync.connected) {
          html += '<button id="cloud-server-disconnect" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Desativar sincronização no servidor</button>';
        }
        var googleReserve = !serverSync.connected && !googleToken && (googleScopeBlocked || googleNeedsReconnect || !userIsGoogle);
        if (googleReserve) html += '<button id="cloud-google" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">' +
          (userIsGoogle ? 'Entrar com Google de novo' : 'Autorizar Agenda e Tarefas') + '</button>';
        html += '<p style="color:var(--mut,#777);font-size:12px">Eventos levam lembretes e recorrência para o Google Agenda. Tarefas do Google não têm lembrete próprio; os lembretes delas ficam no app.</p>';
      }
      html += '<div id="push-panel-slot"></div>';
      html += '<p id="cloud-status" role="status" aria-live="polite" style="color:var(--tx,#37352f);font-size:13px;font-weight:600;margin-top:12px"></p>';
    }
    card.innerHTML = html; wrap.appendChild(card); document.body.appendChild(wrap);
    statusEl = card.querySelector('#cloud-status');
    if (statusEl && (lastCloudError || hasPendingLocal(activeOwnerId) || lastPushAt)) statusEl.textContent = cloudDiagnosticsText();
    renderPushUi();
    refreshPushState().then(renderPushUi);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closePanel(); });
    card.querySelector('#cloud-close').onclick = closePanel;
    var q = function (id) { return card.querySelector(id); };
    if (q('#cloud-google-login')) q('#cloud-google-login').onclick = function () {
      setStatus('Abrindo o Google… uma autorização só, já com Agenda e Tarefas.');
      signInWithGoogle(false).catch(function () { setStatus('Não consegui abrir o Google agora.'); });
    };
    if (q('#cloud-sync')) q('#cloud-sync').onclick = function () {
      setStatus('Sincronizando…');
      pullState().then(function () { return safePush(true); })
        .then(function () { setStatus(cloudDiagnosticsText()); if (hasGoogle && user) return googleSync({ silent: true, auto: true }).catch(function () {}); });
    };
    if (q('#cloud-logout')) q('#cloud-logout').onclick = function () {
      sb.auth.signOut().then(function () {
        applyAuthSession(null, 'SIGNED_OUT');
        toast('Você saiu. A tela foi limpa — entre com a sua conta para ver os seus dados.');
        openPanel(); /* já mostra o login para trocar de conta */
      });
    };
    if (q('#cloud-server-connect')) q('#cloud-server-connect').onclick = function () {
      var btn = q('#cloud-server-connect');
      btn.disabled = true; btn.textContent = 'Abrindo o Google…';
      setStatus('Só confirmar Agenda e Tarefas uma vez.');
      connectServerGoogleSync().then(function () {
        setStatus('Sincronização automática ativada.');
        openPanel();
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = 'Ativar sincronização automática';
        setStatus(e && e.needsReconnect
          ? 'Falta confirmar Agenda e Tarefas na tela do Google.'
          : 'Não foi agora; suas pendências continuam salvas e nada foi duplicado.');
      });
    };
    if (q('#cloud-server-disconnect')) q('#cloud-server-disconnect').onclick = function () {
      disconnectServerGoogleSync().then(function () { openPanel(); }).catch(function () {
        setStatus('Não foi agora; tente de novo em instantes.');
      });
    };
    if (q('#cloud-google')) q('#cloud-google').onclick = function () {
      /* Reserva de erro: para conta Google, é o mesmo login de novo
         (já com Agenda+Tarefas), nunca um "conectar agenda" separado. */
      if (userIsGoogle) {
        setStatus('Abrindo o Google… só confirmar sua conta, já com Agenda e Tarefas.');
        signInWithGoogle(true).catch(function () { setStatus('Não consegui abrir o Google agora.'); });
        return;
      }
      var btn = q('#cloud-google'); btn.disabled = true; btn.textContent = 'Sincronizando com o Google…';
      setStatus('Sincronizando com o Google…');
      googleSync({ manual: true }).then(function () {
        btn.disabled = false; btn.textContent = 'Autorizar Agenda e Tarefas';
        var gs = q('#cloud-google-status'); if (gs) gs.textContent = googleStatusText();
      }).catch(function () {
        btn.disabled = false; btn.textContent = 'Autorizar Agenda e Tarefas';
        var gs = q('#cloud-google-status'); if (gs) gs.textContent = googleStatusText();
      });
    };
  }
  function closePanel() { var p = document.getElementById('cloud-panel'); if (p) p.remove(); statusEl = null; }

  function mount() {
    activeOwnerId = (window.AppState && window.AppState.getOwner && window.AppState.getOwner()) || null;
    /* A sincronização pode estar só no servidor, sem conexão neste aparelho: pede uma na hora do clique
       (com a permissão já dada, a janela do Google abre e fecha sozinha). 401 = venceu: pede outra e repete uma vez. */
    function gclick(url, opts) {
      var ask = function () { return googleConnect(!!(serverSync.connected || googleWasConnected())); };
      /* quem sincroniza é o servidor: a conexão pedida aqui serve só para este clique e não fica renovando */
      var drop = function () { if (asked && serverSync.connected) { googleToken = null; googleTokenSource = null; if (googleRenewTimer) { clearTimeout(googleRenewTimer); googleRenewTimer = null; } } };
      var asked = !googleToken, call = function () { return gfetch(url, Object.assign({}, opts)); };
      return (asked ? ask() : Promise.resolve()).then(call)
        .catch(function (e) { if (e && e.code === 401) { asked = true; return ask().then(call); } throw e; })
        .then(function (r) { drop(); return r; }, function (e) { drop(); throw e; });
    }
    /* primeiro o servidor (serve no celular e não abre janela). Só cai para a conexão deste aparelho quando é certo que o
       servidor não fez nada: função ainda sem este pedido (unknown_action) ou sem autorização. Falha incerta não repete, para não duplicar */
    function viaServer(action, extra, local) {
      return checkServerSync().then(function (s) {
        if (!s.connected) return local();
        return invokeGoogleSyncFunction(action, extra).catch(function (e) {
          if (e.message === 'server_unavailable' || e.serverCode === 'unknown_action' || e.serverCode === 'needs_consent') return local();
          throw e;
        });
      });
    }
    function renameGoogleList(id, name) { return viaServer('rename_list', { id: id, name: name }, function () { return renameHere(id, name); }); }
    function renameHere(id, name) { return gclick(TASKS + '/users/@me/lists/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ title: name }) }); }
    /* lista de tarefas ou agenda nova, criada direto no Google */
    function createGoogle(kind, name) {
      if (!user || !hasGoogle) { var e = new Error('sem_google'); e.code = 'sem_google'; return Promise.reject(e); }
      return viaServer('create_dest', { kind: kind === 'list' ? 'list' : 'calendar', name: name }, function () { return createHere(kind, name); }).then(function (r) {
        return r.source ? r : kind === 'list' ? { id: r.id, googleId: r.id, title: r.title, name: r.title, source: 'google' }
          : { id: r.id, googleId: r.id, name: r.title, title: r.title, color: null, primary: false, selected: true, source: 'google', accessRole: 'owner', writable: true };
      });
    }
    function createHere(kind, name) {
      return kind === 'list'
        ? gclick(TASKS + '/users/@me/lists', { method: 'POST', body: JSON.stringify({ title: name }) }).then(function (l) { return { id: l.id, googleId: l.id, title: l.title || name, name: l.title || name, source: 'google' }; })
        : gclick(CAL + '/calendars', { method: 'POST', body: JSON.stringify({ summary: name, timeZone: 'America/Sao_Paulo' }) }).then(function (c) { return { id: c.id, googleId: c.id, name: c.summary || name, title: c.summary || name, color: null, primary: false, selected: true, source: 'google', accessRole: 'owner', writable: true }; });
    }
    window.CloudAPI = { createGoogle: createGoogle, renameGoogleList: renameGoogleList, client: function () { return sb && user ? { sb: sb, user: user } : null; }, mountBtn: mountBtn, refreshAll: refreshAll, openPanel: openPanel, googleOAuthOptions: googleOAuthOptions, signInWithGoogle: signInWithGoogle,
      diagnostics: function () { return { lastError: lastCloudError, revision: lastKnownRevision,
        pushBytes: lastPushBytes, lastPushAt: lastPushAt, pendingLocal: hasPendingLocal(activeOwnerId),
        confirmedHash: getConfirmedHash(activeOwnerId),
        stateHash: state() ? stateHash(state()) : null,
        indicator: syncIndicator }; },
      _test: { stateHash: stateHash, writePending: writePending, readPending: readPending,
        getConfirmedHash: getConfirmedHash, setConfirmedHash: setConfirmedHash,
        pushState: pushState, pullState: pullState, applyServerResult: applyServerResult,
        applyCompletedToState: applyCompletedToState,
        confirmCompletedLocally: confirmCompletedLocally,
        pendingGoogleRows: pendingGoogleRows, pendingGoogleList: pendingGoogleList,
        mergePendingInto: mergePendingInto, mergeTombstonesInto: mergeTombstonesInto, applyTombstones: applyTombstones, isRichState:isRichState, isNearEmptyState:isNearEmptyState, protectRichState:protectRichState, reconcileServerDeletes: reconcileServerDeletes,
        stripStaleSyncMeta: stripStaleSyncMeta,
        isDeleteConfirmed: isDeleteConfirmed, googleHash: googleHash } };
    registerServiceWorker();
    refreshPushState();
    document.addEventListener('visibilitychange', lookRemote);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && user && pulledOwners[String(user.id)]) rtStart(); });
    window.addEventListener('focus', lookRemote);
    setInterval(lookRemote, 45000);
    mountBtn();
    if (activeOwnerId) setSyncIndicator('syncing', 'Conectando à sua conta…');
    if (hasSupabase) initSupabase().catch(function (e) { syncLog('supabase adiado', classifySyncError(e)); if (activeOwnerId) { setSyncIndicator('pending', 'Reconectando à sua conta…'); retrySession(); } });
    if (hasGoogle) {
      loadGis().catch(function () {}); /* popup de consentimento dentro do gesto do clique */
      var wasConnected = false;
      try { wasConnected = googleWasConnected(); } catch (e) {}
      var autoSync = function (force) {
        if (googleSyncing || (googleScopeBlocked && !serverSync.connected)) return;
        if (hasSupabase && !user) return;
        if (!force && Date.now() - lastGoogleSyncAt < 60000) return;
        if (!serverSync.connected && !googleToken && !wasConnected && !CFG.GOOGLE_AUTO_SYNC) return;
        googleSync({ silent: true, auto: true }).catch(function () {});
      };
      if (wasConnected || CFG.GOOGLE_AUTO_SYNC) setTimeout(function () { autoSync(true); }, 800);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
          if (user && hasPendingLocal(activeOwnerId)) safePush(true);
          autoSync(false);
        }
      });
      window.addEventListener('focus', function () {
        if (user && hasPendingLocal(activeOwnerId)) safePush(true);
        autoSync(false);
      });
      window.addEventListener('online', function () {
        if (user && hasPendingLocal(activeOwnerId)) safePush(true);
        autoSync(true);
      });
      setInterval(function () {
        if (document.visibilityState !== 'hidden') autoSync(false);
      }, 5 * 60000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
