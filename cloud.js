/* ============================================================================
   LiDesigner — camada de nuvem (opcional)
   ----------------------------------------------------------------------------
   Sem config.js preenchido: o app funciona 100% local (localStorage).
   Com SUPABASE_URL + SUPABASE_ANON_KEY: login (e-mail/senha e Google),
   sincronização do estado por usuário (tabela settings, RLS) + espelho
   normalizado em bases/items/relations/whiteboards/inbox_items/review_sets,
   e link de leitura pública via tabela shares + share.html.
   LOGIN ÚNICO COM GOOGLE: "Entrar com Google" (Supabase OAuth) pede numa
   só autorização a conta do app + Google Calendar + Google Tasks; o
   provider_token da sessão é usado nas APIs. O GIS (Google Identity
   Services) fica só como renovação silenciosa interna do access token
   quando ele expira — sem segundo botão no uso normal. Nenhum segredo
   aqui: só Client ID público e anon key.
   ============================================================================ */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {};
  var hasSupabase = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  var hasGoogle = !!CFG.GOOGLE_CLIENT_ID;
  var sb = null, user = null, activeOwnerId = null, googleToken = null, googleTokenSource = null, googleNeedsReconnect = false, googleScopeBlocked = false, googleScopeWarned = false, rejectedProviderToken = null, validatingProviderToken = null, googleSyncQueued = false, gisPromise = null, googleTokenExpiresAt = 0, googleRenewTimer = null, userIsGoogle = false, pushing = false, lastPush = 0, pushQueued = false, pushWaiters = [], pushTimer = null, pulling = null, pullingOwnerId = null, googleSyncing = null;

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = res; s.onerror = function () { rej(new Error('Falha ao carregar ' + src)); };
      document.head.appendChild(s);
    });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) { if (typeof window.toast === 'function') window.toast(msg); else console.log(msg); }
  function state() { return window.AppState && window.AppState.getState(); }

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
    if (typeof googleAutoTimer !== 'undefined' && googleAutoTimer) clearTimeout(googleAutoTimer);
  }
  function isCurrentOwner(ownerId) {
    return (ownerId ? String(ownerId) : null) === activeOwnerId &&
      (!window.AppState || !window.AppState.getOwner || window.AppState.getOwner() === activeOwnerId);
  }
  function applyAuthSession(session, event) {
    var nextUser = session ? session.user : null;
    var nextId = nextUser ? String(nextUser.id) : null;
    var changed = nextId !== activeOwnerId;
    if (changed) {
      clearGoogleSession();
      pushQueued = false; pushWaiters = [];
      if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
      activeOwnerId = nextId;
      if (window.AppState && window.AppState.setOwner) window.AppState.setOwner(nextId);
    }
    user = nextUser;
    userIsGoogle = isGoogleIdentity(nextUser);
    renderCloudBtn();
    if (user) {
      var hasProviderToken = adoptProviderToken(session);
      pullState();
      /* Login único: se a sessão não trouxe token com Agenda/Tarefas,
         renova em silêncio (GIS) e, se nunca autorizou os escopos,
         refaz o login com Google uma vez — sem botão separado. */
      if (hasGoogle && !googleToken && !hasProviderToken && userIsGoogle) autoConnectGoogleAfterLogin();
      else if (hasGoogle && !googleToken && !hasProviderToken && !googleScopeBlocked && googleWasConnected())
        setTimeout(function () { if (user) googleSync({ silent: true, auto: true }).catch(function () {}); }, 800);
    } else {
      setSyncIndicator('pending', 'Sem conta · modo local neste navegador');
    }
    return changed;
  }

  /* ---------------- Supabase: cliente, login, sincronização ---------------- */
  function initSupabase() {
    if (!hasSupabase) return Promise.resolve(null);
    if (sb) return Promise.resolve(sb);
    return loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2').then(function () {
      sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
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
    try {
      localStorage.setItem(googleSingleLoginOkKey(), '1');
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
      googleConnect(true).then(function () { return googleSync({ silent: true, auto: true }); })
        .catch(function () {
          googleNeedsReconnect = true;
          setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
        });
    }, delay);
  }
  /* Sessão antiga (login sem escopos de Agenda/Tarefas): refaz o MESMO
     login com Google uma única vez, já pedindo tudo. Guarda anti-loop:
     se já autorizou com escopos antes, ou já tentou nesta sessão, não
     redireciona de novo — fica só a reserva discreta no painel. */
  function maybeAutoGoogleReauth() {
    if (!hasSupabase || !hasGoogle || !user || !userIsGoogle || googleToken) return false;
    if (googleSingleLoginOk()) return false;
    var key = 'ca-google-single-login-reauth:' + (activeOwnerId || 'guest');
    try {
      if (sessionStorage.getItem(key) === '1') return false;
      sessionStorage.setItem(key, '1');
    } catch (e) { return false; }
    toast('Sua conta Google já entra com Agenda e Tarefas. Só confirmar uma vez na tela do Google…');
    setSyncIndicator('syncing', 'Conectando sua conta Google à Agenda e Tarefas…');
    var ownerId = activeOwnerId;
    Promise.resolve().then(function () { return pushState(true); }).catch(function () {})
      .then(function () { if (isCurrentOwner(ownerId) && !googleToken) return signInWithGoogle(true); })
      .catch(function () { warnGoogleScopeOnce(); });
    return true;
  }
  /* Aviso de escopo UMA vez por episódio: nada de toast repetido a cada
     modificação/foco. O estado fica no indicador da nuvem + painel. */
  function warnGoogleScopeOnce() {
    if (googleScopeWarned) return;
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
      googleConnect(true).then(function () { return googleSync({ silent: true, auto: true }); })
        .catch(function () {
          /* silencioso não deu (ex.: sessão antiga sem escopos ou
             navegador bloqueando): refaz o login com Google uma vez,
             já com Agenda+Tarefas, em vez de pedir segundo botão */
          if (maybeAutoGoogleReauth()) return;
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
      return sb.auth.signInWithOAuth(googleOAuthOptions(reauth));
    }).then(function (r) {
      if (r && r.error) throw r.error;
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
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request)
      return navigator.locks.request(name, fn);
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
        /* vínculo Google local vence cópia remota antiga ainda pending */
        if (idx !== undefined && r.googleId && !rows[idx].googleId) { rows[idx] = r; changed = true; return; }
        if (idx === undefined) { rows.push(r); changed = true; }
        else if (JSON.stringify(rows[idx]) !== JSON.stringify(r) &&
                 ((local._googleSyncedAt || 0) >= (remote._googleSyncedAt || 0) || !rows[idx].startAt && !rows[idx].due)) {
          rows[idx] = r; changed = true;
        }
      });
      remote[k] = rows;
    });
    if (local && local._googleSyncedAt && local._googleSyncedAt > (remote._googleSyncedAt || 0)) {
      remote._googleSyncedAt = local._googleSyncedAt; changed = true;
    }
    return changed;
  }

  function hasContent(S) {
    return !!(S && ((S.items || []).length || (S.events || []).length || (S.tasks || []).length ||
      (S.boards || []).length || (S.inbox || []).length));
  }
  /* Primeiro login com dados dos dois lados: unir por id em vez de apagar um lado */
  function mergeUnion(target, source) {
    ['bases', 'items', 'relations', 'boards', 'inbox', 'calendars', 'taskLists', 'events', 'tasks'].forEach(function (k) {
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
      target[k] = rows;
    });
    return target;
  }

  function pullState() {
    if (!sb || !user) return Promise.resolve();
    var ownerId = String(user.id);
    if (pulling && pullingOwnerId === ownerId) return pulling; /* onAuthStateChange + init disparam juntos */
    pullingOwnerId = ownerId;
    pulling = sb.from('settings').select('data,updated_at').eq('owner_id', ownerId).maybeSingle().then(function (r) {
      if (!isCurrentOwner(ownerId)) return; /* trocou de conta: descarta */
      if (r.error) throw r.error;
      var remote = r.data && r.data.data && r.data.data.appState;
      var local = state();
      var savedAt = (r.data && r.data.data && r.data.data.savedAt) || 0;
      var remoteNewer = !!(local && local._cloudUpdatedAt && savedAt > local._cloudUpdatedAt);
      if (remote && (!local || remoteNewer || (!local._cloudUpdatedAt && !hasContent(local)))) {
        var merged = local ? mergeGoogleRows(remote, local) : false;
        remote._cloudUpdatedAt = savedAt || Date.now();
        window.AppState.setState(remote, { source: 'cloud', ownerId: ownerId });
        if (merged) return pushState(true); /* grava a união de volta */
        toast('Dados sincronizados da nuvem.');
      } else if (remote && local && !local._cloudUpdatedAt && hasContent(remote) && hasContent(local)) {
        /* primeiro login com dados locais e na nuvem: unir, nunca apagar */
        mergeUnion(local, remote);
        mergeGoogleRows(local, remote);
        window.AppState.setState(local, { source: 'cloud', ownerId: ownerId });
        return pushState(true);
      } else if (local) {
        return pushState(true);
      }
    }).catch(function (e) { if (isCurrentOwner(ownerId)) { console.warn('pull', e); setStatus('Falha ao buscar dados da nuvem: ' + (e.message || e)); } })
      .then(function () { if (pullingOwnerId === ownerId) { pulling = null; pullingOwnerId = null; } },
            function () { if (pullingOwnerId === ownerId) { pulling = null; pullingOwnerId = null; } });
    return pulling;
  }

  function pushState(force) {
    if (!sb || !user) return Promise.resolve(false);
    var ownerId = String(user.id);
    if (!isCurrentOwner(ownerId)) return Promise.resolve(false);
    var now = Date.now();
    if (pushing) { /* não descartar: enfileirar e gravar o estado mais novo */
      pushQueued = true;
      return new Promise(function (res) { pushWaiters.push(res); });
    }
    if (!force && now - lastPush < 1500) {
      if (!pushTimer) pushTimer = setTimeout(function () { pushTimer = null; pushState(true); }, 1500 - (now - lastPush));
      return Promise.resolve(false);
    }
    var S = state(); if (!S) return Promise.resolve(false);
    pushing = true; lastPush = now;
    S._cloudUpdatedAt = now;
    var payload = { owner_id: ownerId, data: { appState: S, savedAt: now } };
    return sb.from('settings').upsert(payload, { onConflict: 'owner_id' }).then(function (r) {
      if (r.error) throw r.error;
      if (!isCurrentOwner(ownerId)) return false;
      return mirrorTables(S, ownerId);
    }).then(function () {
      if (!isCurrentOwner(ownerId)) return false;
      /* carimba o timestamp no estado real (getState devolve cópia) */
      var cur = state();
      if (cur && (cur._cloudUpdatedAt || 0) < now) {
        cur._cloudUpdatedAt = now;
        window.AppState.setState(cur, { source: 'cloud', render: false, ownerId: ownerId });
      }
      setStatus('Sincronizado ' + new Date().toLocaleTimeString('pt-BR'));
      if (!pendingGoogleRows()) setSyncIndicator('ok', 'Sincronizado');
      return true;
    }).catch(function (e) {
      console.warn('push', e); setStatus('Falha ao sincronizar com a nuvem: ' + (e.message || e));
      setSyncIndicator('error', 'Erro ao sincronizar com a nuvem');
      return false;
    }).then(function (ok) {
      pushing = false;
      if (pushQueued) {
        pushQueued = false;
        var waiters = pushWaiters; pushWaiters = [];
        return pushState(true).then(function (ok2) { waiters.forEach(function (w) { w(ok2); }); return ok2; });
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
      jobs.push(sb.from(table).upsert(rows, conflict ? { onConflict: conflict } : undefined)
        .then(function (r) { if (r.error) console.warn(table, r.error.message); }));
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
    up('google_mirror', [].concat(
      (S.events || []).map(function (e) { return { id: uid('gev:' + e.id), owner_id: ownerId, kind: 'event', external_id: String(e.googleId || e.id), data: e }; }),
      (S.tasks || []).map(function (t) { return { id: uid('gtask:' + t.id), owner_id: ownerId, kind: 'task', external_id: String(t.googleId || t.id), data: t }; })
    ), 'owner_id,kind,external_id');
    return Promise.all(jobs);
  }

  var googleAutoTimer = null, googleHintAt = 0;
  function pendingGoogleRows(st) {
    st = st || state() || {};
    var n = 0;
    (st.tasks || []).forEach(function (t) {
      if (t.deletedAt) { if (t.googleId) n++; }
      else if (isEligibleGoogleUpload(t)) n++;
      else if (t.googleId && t._googleHash && googleHash(t, 'task') !== t._googleHash) n++;
    });
    (st.events || []).forEach(function (e) {
      if (e.deletedAt) { if (e.googleId) n++; }
      else if (isEligibleGoogleUpload(e)) { if (e.startAt || e.date) n++; }
      else if (e.googleId && e._googleHash && googleHash(e, 'event') !== e._googleHash) n++;
    });
    return n;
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
    if (sb && user) { setSyncIndicator('syncing', 'Sincronizando…'); pushState(false); }
    else if (src === 'local') setSyncIndicator('pending', 'Salvo neste aparelho');
    if (src === 'google' || src === 'owner-switch' || !hasGoogle) return;
    if (hasSupabase && !user) return; /* modo local separado: Google só dentro da conta */
    var pending = pendingGoogleRows(e.detail && e.detail.state);
    if (!pending) return;
    if (googleToken) {
      if (googleSyncing) { googleSyncQueued = true; return; }
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ auto: true }).catch(function () { /* erro já mostrado em toast/status */ });
      }, 1200);
    } else if (googleScopeBlocked) {
      setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
      maybeAutoGoogleReauth();
    } else {
      /* sem token na mão: renova em silêncio e envia sozinho */
      setSyncIndicator('pending', pending + (pending === 1 ? ' pendência para o Google' : ' pendências para o Google'));
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync({ silent: true, auto: true }).catch(function () {});
      }, 1200);
    }
  });

  /* ---------------- Compartilhar página só-visualização ---------------- */
  function snapshotOf(it) {
    return {
      title: it.title || 'Sem título', icon: it.icon || null, cover: it.cover || null, color: it.color || null,
      properties: Object.keys(it.props || {}).filter(function (k) { return it.props[k] !== '' && it.props[k] != null; })
        .map(function (k) { return { name: k, value: String(it.props[k]) }; }),
      blocks: (it.blocks || []).map(function (b) {
        return { type: b.type, text: b.text || '', checked: !!b.checked, color: b.color || null, bgColor: b.bgColor || null,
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
  function loadGis() {
    if (!gisPromise) gisPromise = loadScript('https://accounts.google.com/gsi/client')
      .catch(function (e) { gisPromise = null; throw e; });
    return gisPromise;
  }
  function googleConnect(silent) {
    if (!hasGoogle) { var m = 'Google não configurado (falta o Client ID).'; toast(m); setStatus(m); return Promise.reject(new Error(m)); }
    return loadGis().then(function () {
      return new Promise(function (res, rej) {
        var client = google.accounts.oauth2.initTokenClient({
          client_id: CFG.GOOGLE_CLIENT_ID, scope: SCOPES,
          callback: function (r) {
            if (r.error) return rej(new Error('Google recusou a conexão: ' + (r.error_description || r.error)));
            if (!r.access_token) return rej(new Error('Google não devolveu o acesso. Tente conectar de novo.'));
            var granted = String(r.scope || '');
            if (granted && (granted.indexOf('auth/calendar') < 0 || granted.indexOf('auth/tasks') < 0))
              return rej(new Error('Faltou autorizar Agenda e/ou Tarefas na tela do Google. Conecte de novo e marque as duas permissões.'));
            googleToken = r.access_token; googleTokenSource = 'gis'; googleNeedsReconnect = false; googleScopeBlocked = false; googleScopeWarned = false; markGoogleSingleLoginOk(); scheduleGoogleRenewal(r.expires_in); setSyncIndicator('ok', 'Google Agenda e Tarefas conectados pela sua conta Google'); res(googleToken);
          },
          error_callback: function (e) {
            rej(new Error('Conexão com o Google cancelada ou bloqueada' + (e && e.type ? ' (' + e.type + ')' : '') + '. Tente de novo.'));
          }
        });
        client.requestAccessToken({ prompt: (silent || googleToken) ? '' : 'consent', hint: (user && user.email) || undefined });
      });
    });
  }
  function gfetch(url, opts) {
    var usedToken = googleToken;
    opts = opts || {}; opts.headers = Object.assign({ Authorization: 'Bearer ' + usedToken, 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch(url, opts).then(function (r) {
      if (r.status === 401) { if (googleToken === usedToken) { googleToken = null; googleTokenSource = null; } googleNeedsReconnect = true;
        var e401 = new Error('Sessão do Google expirou; renovando em silêncio…'); e401.code = 401; throw e401; }
      if (!r.ok) return r.text().then(function (t) {
        var msg = t;
        try { var j = JSON.parse(t); msg = (j.error && (j.error.message || j.error.status)) || t; } catch (e) {}
        var err = new Error('Google respondeu ' + r.status + ': ' + String(msg).slice(0, 220));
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
  /* segue nextPageToken (antes parava em 250 eventos / 100 tarefas) */
  function gfetchAll(url, sep) {
    var items = [], page = 0;
    function next(token) {
      var u = url + (token ? sep + 'pageToken=' + encodeURIComponent(token) : '');
      return gfetch(u).then(function (d) {
        items = items.concat((d && d.items) || []);
        if (d && d.nextPageToken && ++page < 20) return next(d.nextPageToken);
        return items;
      });
    }
    return next(null);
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
      reminders: (e.reminders && e.reminders.length)
        ? { useDefault: false, overrides: e.reminders.map(function (r) { return { method: r.method === 'email' ? 'email' : 'popup', minutes: Math.max(0, +r.minutes || 0) }; }) }
        : { useDefault: true } };
    if (allDay) {
      var sd = String(startAt || e.date || '').slice(0, 10);
      /* fim do Google é exclusivo: endDate antigo já é exclusivo; endAt do app é inclusivo */
      var ed = e.endDate && e.source === 'google' ? String(e.endDate).slice(0, 10)
        : addDaysStr(String(endAt || sd).slice(0, 10), 1);
      if (ed <= sd) ed = addDaysStr(sd, 1);
      body.start = { date: sd }; body.end = { date: ed };
    } else {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      var norm = function (v, fb) { v = String(v || fb || ''); return v.length === 16 ? v + ':00' : v; };
      body.start = { dateTime: norm(startAt), timeZone: tz };
      body.end = { dateTime: norm(endAt, startAt), timeZone: tz };
    }
    var rec = e.googleRecurrence || e.recurrence;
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
      recurringEventId: e.recurringEventId || null, source: 'google' };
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
    var parts = kind === 'task'
      ? [x.title || '', x.notes || '', x.due || '', x.time || '', x.status || '', x.listId || '']
      : [x.title || '', x.startAt || '', x.endAt || '', x.allDay ? '1' : '0', x.description || '', x.location || '', x.calendarId || ''];
    var h = 0, str = parts.join('|');
    for (var i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return String(h);
  }
  var lastGoogleSyncAt = 0, googleWarnAt = 0;
  function googleSyncOnce(opts) {
    opts = opts || {};
    if (hasSupabase && !user) {
      toast('Entre com sua conta primeiro: o Google Agenda e Tarefas fica dentro da sua conta, separado do modo local.');
      return Promise.reject(new Error('sem conta'));
    }
    var syncOwnerId = activeOwnerId;
    if (googleScopeBlocked && !opts.fromSave && !opts.manual) {
      /* automático pausado até reconectar (Supabase continua); sem toast */
      setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
      setStatus('Falta confirmar sua conta Google uma vez para incluir Agenda e Tarefas.');
      var blockedErr = new Error('Google sem autorização para Agenda/Tarefas; entre com Google de novo pela nuvem.');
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
      var timeMin = new Date(Date.now() - 30 * 864e5).toISOString();
      var timeMax = new Date(Date.now() + 370 * 864e5).toISOString();
      return Promise.all([
        gfetchAll(CAL + '/users/me/calendarList?maxResults=250', '&'),
        gfetchAll(TASKS + '/users/@me/lists?maxResults=100', '&')
      ]).then(function (r) {
        /* todos os calendários existentes (antes: só os marcados no Google) */
        var cals = (r[0] || []).filter(function (c) { return !c.deleted; });
        var lists = r[1] || [];
        var gCals = cals.map(function (c) {
          return { id: c.id, googleId: c.id, name: c.summary || 'Calendário', title: c.summary || 'Calendário',
            color: c.backgroundColor || null, primary: !!c.primary, selected: c.selected !== false, source: 'google' };
        });
        var gLists = lists.map(function (l) { return { id: l.id, googleId: l.id, title: l.title || 'Tarefas', name: l.title || 'Tarefas', source: 'google' }; });
        var evJobs = cals.map(function (c) {
          return gfetchAll(CAL + '/calendars/' + encodeURIComponent(c.id) +
              '/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=' + encodeURIComponent(timeMin) +
              '&timeMax=' + encodeURIComponent(timeMax), '&')
            .then(function (items) {
              return items.filter(function (e) { return e.status !== 'cancelled'; })
                .map(function (e) { return mapGoogleEvent(e, c); });
            })
            .catch(function (err) { failures.push('calendário “' + (c.summary || c.id) + '”: ' + err.message); return []; });
        });
        var taskJobs = lists.map(function (l) {
          return gfetchAll(TASKS + '/lists/' + encodeURIComponent(l.id) + '/tasks?showCompleted=true&showHidden=true&maxResults=100', '&')
            .then(function (items) { return items.map(function (t) { return mapGoogleTask(t, l); }); })
            .catch(function (err) { failures.push('lista “' + (l.title || l.id) + '”: ' + err.message); return []; });
        });
        return Promise.all(evJobs.concat(taskJobs)).then(function (all) {
          var gEvents = [].concat.apply([], all.slice(0, evJobs.length));
          var gTasks = [].concat.apply([], all.slice(evJobs.length));
          if (!cals.length && !lists.length)
            throw new Error('O Google não retornou nenhum calendário nem lista de tarefas para esta conta.');
          /* estado fresco no fim: um pull durante a busca não é sobrescrito */
          var S = state(); if (!S) throw new Error('App sem estado para sincronizar.');
          var localEvents = (S.events || []).filter(function (e) { return !isGoogleRow(e); });
          var localTasks = (S.tasks || []).filter(function (t) { return !isGoogleRow(t); });
          /* apagado no app (lixeira) apaga no Google e não ressuscita;
             editado no app (hash mudou desde o último sync) sobe via PATCH */
          var deletedEventIds = {}, deletedTaskIds = {};
          (S.events || []).forEach(function (e) { if (e.deletedAt && e.googleId) deletedEventIds[e.googleId] = e; });
          (S.tasks || []).forEach(function (t) { if (t.deletedAt && t.googleId) deletedTaskIds[t.googleId] = t; });
          gEvents = gEvents.filter(function (e) { return !deletedEventIds[e.googleId]; });
          gTasks = gTasks.filter(function (t) { return !deletedTaskIds[t.googleId]; });
          var syncJobs = [];
          Object.keys(deletedEventIds).forEach(function (gid) {
            var ev = deletedEventIds[gid];
            syncJobs.push(function () { return gfetch(CAL + '/calendars/' + encodeURIComponent(ev.calendarId || 'primary') + '/events/' + encodeURIComponent(gid), { method: 'DELETE' })
              .catch(function (err) { if (!/404|410/.test(err.message)) failures.push('apagar evento no Google: ' + err.message); }); });;
          });
          Object.keys(deletedTaskIds).forEach(function (gid) {
            var tk = deletedTaskIds[gid];
            syncJobs.push(function () { return gfetch(TASKS + '/lists/' + encodeURIComponent(tk.listId || (gLists[0] || {}).id || '') + '/tasks/' + encodeURIComponent(gid), { method: 'DELETE' })
              .catch(function (err) { if (!/404|410/.test(err.message)) failures.push('apagar tarefa no Google: ' + err.message); }); });;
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
                .catch(function (err) { failures.push('atualizar tarefa “' + (gt.title || '') + '” no Google: ' + err.message); }); });;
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
                .catch(function (err) { failures.push('atualizar evento “' + (ge.title || '') + '” no Google: ' + err.message); }); });;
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
          var primary = (gCals.filter(function (c) { return c.primary; })[0] || gCals[0] || {}).id || 'primary';
          var calIds = {}; gCals.forEach(function (c) { calIds[c.id] = 1; });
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
                e.calendarId = targetCal; e._googleUpload = 'uploaded'; e._googleSentAt = Date.now();
                /* vínculo persistido já, antes de qualquer outro passo */
                persistGoogleRowPatch('event', oldEventId, mutationId,
                  { googleId: created.id, source: 'google', calendarId: targetCal,
                    _googleUpload: 'uploaded', _googleSentAt: e._googleSentAt }, syncOwnerId);
                if (sb && user) pushState(true).catch(function () {});
              })
              .catch(function (err) {
                e._googleUpload = 'pending';
                persistGoogleRowPatch('event', oldEventId, mutationId, { _googleUpload: 'pending' }, syncOwnerId);
                err._label = 'enviar evento “' + (e.title || '') + '”'; throw err;
              });
          }; }).concat(localTasks.filter(function (t) { return eligibleOnce(t); }).map(function (t) { return function () {
            var listId = listIds[t.listId] ? t.listId : (gLists[0] || {}).id;
            if (!listId) { failures.push('enviar tarefa “' + (t.title || '') + '”: nenhuma lista no Google Tarefas'); return Promise.resolve(); }
            var due = t.due || t.date;
            var oldTaskId = t.id, mutationId = t._clientMutationId;
            t._googleUpload = 'sending'; t._googleUploadStartedAt = Date.now();
            persistGoogleRowPatch('task', oldTaskId, mutationId,
              { _googleUpload: 'sending', _googleUploadStartedAt: t._googleUploadStartedAt }, syncOwnerId);
            return gfetch(TASKS + '/lists/' + encodeURIComponent(listId) + '/tasks',
              { method: 'POST', body: JSON.stringify({ title: t.title || 'Sem título', notes: [t.notes || t.description || '', t.time ? 'Hora: ' + t.time : ''].filter(Boolean).join('\n'),
                due: due ? String(due).slice(0, 10) + 'T00:00:00.000Z' : undefined,
                status: (t.status === 'completed' || t.done) ? 'completed' : 'needsAction' }) })
              .then(function (created) {
                sentCount++; sentLocalIds[oldTaskId] = 1;
                t.googleId = created.id; t.source = 'google'; t.id = 'gt-' + created.id;
                t.listId = listId; t._googleUpload = 'uploaded'; t._googleSentAt = Date.now();
                persistGoogleRowPatch('task', oldTaskId, mutationId,
                  { googleId: created.id, source: 'google', listId: listId,
                    _googleUpload: 'uploaded', _googleSentAt: t._googleSentAt }, syncOwnerId);
                if (sb && user) pushState(true).catch(function () {});
              })
              .catch(function (err) {
                t._googleUpload = 'pending';
                persistGoogleRowPatch('task', oldTaskId, mutationId, { _googleUpload: 'pending' }, syncOwnerId);
                err._label = 'enviar tarefa “' + (t.title || '') + '”'; throw err;
              });
          }; }));
          /* Fila de envio: sequencial, com throttle, limite por sincronização
             e backoff exponencial em rate limit (403/429) — nunca rajada. */
          var SEND_LIMIT = 20;
          var sendDelay = CFG.GOOGLE_SEND_DELAY_MS != null ? CFG.GOOGLE_SEND_DELAY_MS : 350;
          var backoffBase = CFG.GOOGLE_BACKOFF_MS != null ? CFG.GOOGLE_BACKOFF_MS : 2000;
          var sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
          var rateLimited = false, sentJobs = 0;
          function runSendQueue(jobs) {
            var queue = jobs.slice(0, SEND_LIMIT);
            if (jobs.length > SEND_LIMIT) {
              failures.push((jobs.length - SEND_LIMIT) + ' envio(s) aguardando a próxima sincronização (limite por vez).');
              setTimeout(function () { if (googleToken) googleSync({ auto: true }).catch(function () {}); }, 15000);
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
                    failures.push((err && err._label ? err._label + ': ' : 'enviar item: ') + (err && err.message || err));
                    if (err && err.rateLimit) {
                      rateLimited = true;
                      failures.push('Google limitou os envios (rate limit); pausado e retomando automaticamente em 1 minuto, sem duplicar.');
                      setTimeout(function () { if (googleToken) googleSync({ auto: true }).catch(function () {}); }, 60000);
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
                if (old.sourceItemId) t.sourceItemId = old.sourceItemId; } });
            gEvents.forEach(function (e) { var old = adoptedExtras[e.googleId];
              if (old) { if (old._origin) e._origin = old._origin;
                if (old._clientMutationId) e._clientMutationId = old._clientMutationId;
                if ((old.reminders || []).length) e.reminders = old.reminders;
                if (old.sourceItemId) e.sourceItemId = old.sourceItemId; }
              e._googleUpload = 'uploaded'; });
            gTasks.forEach(function (t) { t._googleUpload = 'uploaded'; });
            keepEvents.concat(keepTasks).forEach(function (x) {
              if (ambiguousLocalIds[x.id]) x._googleUpload = 'held-ambiguous';
            });
            gEvents.concat(sentEvents).forEach(function (e) { e._googleHash = googleHash(e, 'event'); });
            gTasks.concat(sentTasks).forEach(function (t) { t._googleHash = googleHash(t, 'task'); });
            /* recém-enviado que o Google ainda não devolveu no fetch: manter (não duplicar nem sumir) */
            var gEventIds = {}, gTaskIds = {};
            gEvents.forEach(function (e) { gEventIds[e.googleId] = 1; });
            gTasks.forEach(function (t) { gTaskIds[t.googleId] = 1; });
            var recentEvents = (fresh.events || []).filter(function (e) {
              return e.googleId && !e.deletedAt && !gEventIds[e.googleId] && e._googleSentAt && Date.now() - e._googleSentAt < 10 * 60000; });
            var recentTasks = (fresh.tasks || []).filter(function (t) {
              return t.googleId && !t.deletedAt && !gTaskIds[t.googleId] && t._googleSentAt && Date.now() - t._googleSentAt < 10 * 60000; });
            fresh.events = gEvents.concat(sentEvents, recentEvents, keepEvents);
            fresh.tasks = gTasks.concat(sentTasks, recentTasks, keepTasks);
            var usedCals = {}, usedLists = {};
            fresh.events.forEach(function (e) { if (e.calendarId) usedCals[e.calendarId] = 1; });
            fresh.tasks.forEach(function (t) { if (t.listId) usedLists[t.listId] = 1; });
            fresh.calendars = gCals.concat((fresh.calendars || []).filter(function (c) {
              return !calIds[c.id] && usedCals[c.id];
            }));
            fresh.taskLists = gLists.concat((fresh.taskLists || []).filter(function (l) {
              return !listIds[l.id] && usedLists[l.id];
            }));
            if (!fresh.calendars.length) fresh.calendars = [{ id: 'cal-padrao', name: 'Pessoal', color: 'azul' }];
            if (!fresh.taskLists.length) fresh.taskLists = [{ id: 'lista-padrao', title: 'Tarefas' }];
            fresh.settings = fresh.settings || {};
            fresh.settings.calendarShow = Object.assign({}, fresh.settings.calendarShow, { events: true, tasks: true });
            fresh._googleSyncedAt = Date.now();
            if (!isCurrentOwner(syncOwnerId)) return { events: 0, tasks: 0, sent: 0, failures: [] };
            window.AppState.setState(fresh, { source: 'google', ownerId: syncOwnerId });
            var totalEvents = gEvents.length + sentEvents.length + recentEvents.length;
            var totalTasks = gTasks.length + sentTasks.length + recentTasks.length;
            var msg = 'Google sincronizado: ' + totalEvents + (totalEvents === 1 ? ' evento' : ' eventos') +
              ' e ' + totalTasks + (totalTasks === 1 ? ' tarefa' : ' tarefas') +
              ' (' + gCals.length + (gCals.length === 1 ? ' calendário' : ' calendários') +
              ', ' + gLists.length + (gLists.length === 1 ? ' lista' : ' listas') + ').';
            if (!totalEvents && !totalTasks)
              msg = failures.length ? 'Google conectado, mas o envio falhou.'
                : 'Google conectado, mas retornou 0 eventos e 0 tarefas. Confira se é a mesma conta do seu Google Agenda/Tarefas.';
            if (sentCount) msg += ' ' + sentCount + (sentCount === 1 ? ' item enviado' : ' itens enviados') + ' ao Google agora.';
            var heldCount = heldGoogleRows(fresh);
            if (heldCount) msg += ' ' + heldCount + (heldCount === 1 ? ' item sem origem confirmada foi retido' : ' itens sem origem confirmada foram retidos') +
              ' e não foi enviado ao Google (abra e salve no app se quiser enviar).';
            failures = failures.filter(function (f) { return !/insufficient/i.test(String(f)); });
            if (googleScopeBlocked) msg += ' Falta confirmar sua conta Google uma vez: nuvem → Entrar com Google de novo (pendências salvas).';
            if (failures.length) msg += ' ' + failures.length + (failures.length === 1 ? ' aviso: ' : ' avisos: ') +
              failures[0] + (failures.length > 1 ? ' (+' + (failures.length - 1) + ' outros — veja as pendências no painel da nuvem)' : '');
            var done = function () { toast(msg); setStatus(msg);
              setSyncIndicator((failures.length || googleScopeBlocked) ? 'pending' : 'ok',
                failures.length ? 'Google: ' + pendingGoogleRows() + ' pendência(s) de envio' : 'Sincronizado com o Google');
              return { events: totalEvents, tasks: totalTasks, sent: sentCount, held: heldCount, failures: failures }; };
            if (sb && user) return pushState(true).then(done);
            return done();
          });
        });
      });
    }).catch(function (e) {
      if (e && e.code === 401 && !opts._retried) throw e; /* wrapper reconecta e tenta de novo */
      if (e && e.insufficientScopes) {
        /* token já descartado e aviso único já dado: sem toast repetido */
        setStatus('Falta confirmar sua conta Google uma vez para incluir Agenda e Tarefas.');
        setSyncIndicator('pending', 'Google Agenda e Tarefas pausados — entre com Google de novo pela nuvem');
        throw e;
      }
      var msg = 'Falha ao sincronizar com o Google: ' + (e.message || e) +
        (pendingGoogleRows() ? ' Suas pendências continuam salvas no app e sobem sozinhas ao entrar com Google de novo (nuvem).' : '');
      if (opts.auto && !opts.fromSave) {
        if (Date.now() - googleWarnAt > 10 * 60000) {
          googleWarnAt = Date.now();
          toast('Não consegui atualizar do Google automaticamente. Toque na nuvem e entre com Google de novo.');
        }
        setStatus(msg);
      } else { toast(msg); setStatus(msg); }
      setSyncIndicator('error', 'Erro ao sincronizar com o Google — toque na nuvem');
      throw e;
    });
  }
  function googleSync(opts) {
    opts = opts || {};
    if (googleSyncing) { googleSyncQueued = true; return googleSyncing; }
    var run = withGoogleSyncLock(activeOwnerId, function () {
      return googleSyncOnce(opts).catch(function (e) {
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
        if (googleToken && !googleScopeBlocked && pendingGoogleRows())
          setTimeout(function () { googleSync({ auto: true }).catch(function () {}); }, 300);
      }
      return r;
    }, function (e) { googleSyncing = null; googleSyncQueued = false; throw e; });
    return googleSyncing;
  }
  function googleStatusText() {
    var pending = pendingGoogleRows();
    var base = googleToken ? 'Google Agenda e Tarefas: conectados automaticamente pela sua conta Google. Sincroniza sozinho a cada modificação.'
      : googleScopeBlocked ? 'Google Agenda e Tarefas: falta confirmar sua conta Google uma vez para incluir os dois.'
      : googleNeedsReconnect ? 'Google Agenda e Tarefas: sessão do Google expirada — entre com Google de novo para continuar.'
      : googleWasConnected() ? 'Google Agenda e Tarefas: renovando a conexão em silêncio…'
      : userIsGoogle ? 'Google Agenda e Tarefas: conectando automaticamente pela sua conta Google…'
      : 'Google Agenda e Tarefas: entram junto ao entrar com Google.';
    var held = heldGoogleRows();
    return base + (pending ? ' ' + pending + (pending === 1 ? ' pendência aguardando envio.' : ' pendências aguardando envio.')
      : ' Nenhuma pendência de envio.') +
      (held ? ' ' + held + (held === 1 ? ' item sem origem confirmada retido' : ' itens sem origem confirmada retidos') +
        ' (não será enviado ao Google; abra e salve no app para enviar).' : '');
  }
  window.GoogleAPI = { connect: googleConnect, syncNow: googleSync, eventToGoogle: eventToGoogle, pendingCount: pendingGoogleRows, heldCount: heldGoogleRows, statusText: googleStatusText, signInWithGoogle: signInWithGoogle, oauthOptions: googleOAuthOptions };

  /* ---------------- Interface discreta: botão + painel ---------------- */
  var statusEl = null;
  var syncIndicator = { state: 'ok', text: 'Sincronizado' };
  function setSyncIndicator(state, text) {
    syncIndicator = { state: state, text: text || syncIndicator.text };
    renderCloudBtn();
  }
  function setStatus(t) { if (statusEl) statusEl.textContent = t; }
  var CLOUD_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.3 10 3.8 3.8 0 0 1 17.5 18z"/></svg>';
  function renderCloudBtn() {
    var b = document.getElementById('cloud-btn'); if (!b) return;
    var colors = { ok: '#448361', syncing: '#cb912f', pending: '#d9730d', error: '#d44c47' };
    b.innerHTML = CLOUD_SVG + '<span aria-hidden="true" style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-left:2px;vertical-align:top;background:' +
      (colors[syncIndicator.state] || colors.ok) + '"></span>';
    b.classList.toggle('on', !!user);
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
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(15,15,15,.42);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;animation:cloudFade .17s ease both'; if(!document.getElementById('cloud-anim')){var st=document.createElement('style');st.id='cloud-anim';st.textContent='@keyframes cloudFade{from{opacity:0}to{opacity:1}}@keyframes cloudIn{from{opacity:0;transform:translateY(10px) scale(.99)}to{opacity:1;transform:none}}@media(max-width:640px){#cloud-panel{align-items:flex-end!important;padding:0!important}#cloud-panel>div{max-width:none!important;border-radius:16px 16px 0 0!important;padding:20px max(24px,env(safe-area-inset-right)) calc(22px + env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left))!important}}@media(prefers-reduced-motion:reduce){#cloud-panel,#cloud-panel>div{animation-duration:.01ms!important}}';document.head.appendChild(st)}
    var card = document.createElement('div');
    card.style.cssText = 'background:var(--bg,#fff);color:var(--tx,#37352f);border:1px solid var(--bd,#e9e9e7);border-radius:10px;box-shadow:0 16px 44px rgba(15,15,15,.18);max-width:400px;width:100%;padding:22px;font:14px/1.55 "Helvetica Neue",Helvetica,Arial,sans-serif;animation:cloudIn .21s cubic-bezier(.22,.61,.36,1) both';
    var html = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:14px"><span aria-hidden="true" style="width:27px;height:27px;border-radius:6px;background:var(--acc,#1a1a1a);color:var(--onacc,#fff);display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;letter-spacing:-.04em;line-height:1">Li</span><span style="font-size:17px;font-weight:700;letter-spacing:-.025em;line-height:1">LiDesigner</span></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center"><strong>Conta e sincronização</strong>' +
      '<button id="cloud-close" style="background:none;border:0;font-size:18px;cursor:pointer;color:inherit">×</button></div>';
    if (!hasSupabase && !hasGoogle) {
      html += '<p>Você está no <strong>modo local</strong>: tudo fica salvo neste navegador.</p>' +
        '<p>Para sincronizar entre aparelhos e gerar links de leitura, configure o Supabase gratuito; ' +
        'para Google Agenda/Tarefas, crie o Client ID no Google Cloud. Passo a passo no <strong>README.md</strong> do repositório.</p>';
    } else {
      if (hasSupabase && !user) {
        html += '<p>Você está <strong>sem conta</strong>, no modo local deste navegador — separado das contas. Entre para ver só os seus dados e sincronizar entre aparelhos.</p>' +
          '<button id="cloud-google-login" style="width:100%;padding:11px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer;font-weight:600">Entrar com Google</button>' +
          '<p style="color:var(--mut,#777);font-size:12px;margin:6px 0 0">Uma conta só: já inclui Google Agenda e Tarefas, sem conectar de novo depois.</p>' +
          '<p style="color:var(--mut,#777);font-size:12px;margin:14px 0 0">Ou com e-mail e senha:</p>' +
          '<input id="cloud-email" type="email" placeholder="E-mail" style="width:100%;box-sizing:border-box;padding:9px;margin:6px 0;border:1px solid var(--bd,#ccc);border-radius:7px;background:transparent;color:inherit">' +
          '<input id="cloud-pass" type="password" placeholder="Senha" style="width:100%;box-sizing:border-box;padding:9px;margin:6px 0;border:1px solid var(--bd,#ccc);border-radius:7px;background:transparent;color:inherit">' +
          '<div style="display:flex;gap:8px;margin-top:8px"><button id="cloud-login" style="flex:1;padding:9px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Entrar</button>' +
          '<button id="cloud-signup" style="flex:1;padding:9px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Criar conta</button></div>';
      }
      if (user) html += '<p>Conectado como <strong>' + esc(user.email || '') + '</strong>.</p>' +
        '<button id="cloud-sync" style="width:100%;padding:9px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer">Sincronizar agora</button>' +
        '<button id="cloud-logout" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Sair / trocar de conta</button>';
      if (hasGoogle && (user || !hasSupabase)) {
        html += '<p id="cloud-google-status" style="font-size:13px;margin:14px 0 0">' + esc(googleStatusText()) + '</p>';
        /* Sem botão separado de Agenda no uso normal: o login com Google
           já conecta tudo e sincroniza sozinho. Reserva discreta só se o
           Google revogar/exigir nova confirmação. */
        var googleReserve = !googleToken && (googleScopeBlocked || googleNeedsReconnect || !userIsGoogle);
        if (googleReserve) html += '<button id="cloud-google" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">' +
          (userIsGoogle ? 'Entrar com Google de novo' : 'Autorizar Agenda e Tarefas') + '</button>';
        html += '<p style="color:var(--mut,#777);font-size:12px">Eventos levam lembretes e recorrência para o Google Agenda. Tarefas do Google não têm lembrete próprio; os lembretes delas ficam no app.</p>';
      }
      html += '<p id="cloud-status" role="status" aria-live="polite" style="color:var(--tx,#37352f);font-size:13px;font-weight:600;margin-top:12px"></p>';
    }
    card.innerHTML = html; wrap.appendChild(card); document.body.appendChild(wrap);
    statusEl = card.querySelector('#cloud-status');
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closePanel(); });
    card.querySelector('#cloud-close').onclick = closePanel;
    var q = function (id) { return card.querySelector(id); };
    if (q('#cloud-login')) q('#cloud-login').onclick = function () {
      initSupabase().then(function () {
        return sb.auth.signInWithPassword({ email: q('#cloud-email').value, password: q('#cloud-pass').value });
      }).then(function (r) { if (r.error) throw r.error; toast('Bem-vinda!'); closePanel(); })
        .catch(function (e) { setStatus(e.message); });
    };
    if (q('#cloud-signup')) q('#cloud-signup').onclick = function () {
      initSupabase().then(function () {
        return sb.auth.signUp({ email: q('#cloud-email').value, password: q('#cloud-pass').value });
      }).then(function (r) { if (r.error) throw r.error; setStatus('Conta criada. Se pedir confirmação, confira seu e-mail.'); })
        .catch(function (e) { setStatus(e.message); });
    };
    if (q('#cloud-google-login')) q('#cloud-google-login').onclick = function () {
      setStatus('Abrindo o Google… uma autorização só, já com Agenda e Tarefas.');
      signInWithGoogle(false).catch(function (e) { setStatus(e.message); });
    };
    if (q('#cloud-sync')) q('#cloud-sync').onclick = function () {
      pullState().then(function () { return pushState(true); })
        .then(function () { if (hasGoogle && user) return googleSync({ silent: true, auto: true }).catch(function () {}); });
    };
    if (q('#cloud-logout')) q('#cloud-logout').onclick = function () {
      sb.auth.signOut().then(function () {
        applyAuthSession(null, 'SIGNED_OUT');
        toast('Você saiu. A tela foi limpa — entre com a sua conta para ver os seus dados.');
        openPanel(); /* já mostra o login para trocar de conta */
      });
    };
    if (q('#cloud-google')) q('#cloud-google').onclick = function () {
      /* Reserva de erro: para conta Google, é o mesmo login de novo
         (já com Agenda+Tarefas), nunca um "conectar agenda" separado. */
      if (userIsGoogle) {
        setStatus('Abrindo o Google… só confirmar sua conta, já com Agenda e Tarefas.');
        signInWithGoogle(true).catch(function (e) { setStatus(e.message); });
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
    window.CloudAPI = { mountBtn: mountBtn, openPanel: openPanel, googleOAuthOptions: googleOAuthOptions, signInWithGoogle: signInWithGoogle };
    mountBtn();
    if (hasSupabase) initSupabase().catch(function (e) { console.warn(e); });
    if (hasGoogle) {
      loadGis().catch(function () {}); /* popup de consentimento dentro do gesto do clique */
      var wasConnected = false;
      try { wasConnected = googleWasConnected(); } catch (e) {}
      var autoSync = function (force) {
        if (googleSyncing || googleScopeBlocked) return;
        if (hasSupabase && !user) return;
        if (!force && Date.now() - lastGoogleSyncAt < 60000) return;
        if (!googleToken && !wasConnected && !CFG.GOOGLE_AUTO_SYNC) return;
        googleSync({ silent: true, auto: true }).catch(function () {});
      };
      if (wasConnected || CFG.GOOGLE_AUTO_SYNC) setTimeout(function () { autoSync(true); }, 800);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') autoSync(false);
      });
      window.addEventListener('focus', function () { autoSync(false); });
      setInterval(function () {
        if (document.visibilityState !== 'hidden') autoSync(false);
      }, 5 * 60000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
