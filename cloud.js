/* ============================================================================
   Calendário e Anotações — camada de nuvem (opcional)
   ----------------------------------------------------------------------------
   Sem config.js preenchido: o app funciona 100% local (localStorage).
   Com SUPABASE_URL + SUPABASE_ANON_KEY: login (e-mail/senha e Google),
   sincronização do estado por usuário (tabela settings, RLS) + espelho
   normalizado em bases/items/relations/whiteboards/inbox_items/review_sets,
   e link de leitura pública via tabela shares + share.html.
   Com GOOGLE_CLIENT_ID: Google Identity Services (OAuth no navegador),
   leitura/escrita de Google Agenda (com lembretes e recorrência) e
   Google Tarefas. Nenhum segredo aqui: só Client ID público e anon key.
   ============================================================================ */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {};
  var hasSupabase = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  var hasGoogle = !!CFG.GOOGLE_CLIENT_ID;
  var sb = null, user = null, googleToken = null, pushing = false, lastPush = 0, pushQueued = false, pushWaiters = [], pushTimer = null, pulling = null, googleSyncing = null;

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

  /* ---------------- Supabase: cliente, login, sincronização ---------------- */
  function initSupabase() {
    if (!hasSupabase) return Promise.resolve(null);
    if (sb) return Promise.resolve(sb);
    return loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2').then(function () {
      sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
      return sb.auth.getSession().then(function (r) {
        user = r.data && r.data.session ? r.data.session.user : null;
        sb.auth.onAuthStateChange(function (_e, session) {
          user = session ? session.user : null; renderCloudBtn();
          if (user) pullState();
        });
        renderCloudBtn();
        if (user) pullState();
        return sb;
      });
    });
  }

  function isGoogleRow(x) { return x && (x.source === 'google' || x.googleId); }
  /* Nunca deixar um pull do Supabase apagar eventos/tarefas recém-puxados do
     Google: une as linhas do Google locais que faltam no remoto (local vence
     em empate, pois pode ser a sincronização mais recente). */
  function mergeGoogleRows(remote, local) {
    var changed = false;
    ['calendars', 'taskLists', 'events', 'tasks'].forEach(function (k) {
      var rows = Array.isArray(remote[k]) ? remote[k].slice() : [];
      var byId = {};
      rows.forEach(function (r, i) { byId[String(r.id)] = i; if (r.googleId) byId['g:' + r.googleId] = i; });
      (local && local[k] || []).forEach(function (r) {
        if (!isGoogleRow(r) && k !== 'calendars' && k !== 'taskLists') return;
        if (k === 'calendars' || k === 'taskLists') { if (!r.googleId && r.source !== 'google') return; }
        var idx = byId[String(r.id)];
        if (idx === undefined && r.googleId) idx = byId['g:' + r.googleId];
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
      rows.forEach(function (r, i) { byId[String(r.id)] = i; });
      (source && source[k] || []).forEach(function (r) {
        var idx = byId[String(r.id)];
        if (idx === undefined) { byId[String(r.id)] = rows.length; rows.push(r); }
        else {
          var cur = rows[idx];
          var curT = cur.deletedAt || cur.updatedAt || '', newT = r.deletedAt || r.updatedAt || '';
          if (newT > curT) rows[idx] = r;
        }
      });
      target[k] = rows;
    });
    return target;
  }

  function pullState() {
    if (!sb || !user) return Promise.resolve();
    if (pulling) return pulling; /* onAuthStateChange + init disparam juntos */
    pulling = sb.from('settings').select('data,updated_at').eq('owner_id', user.id).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      var remote = r.data && r.data.data && r.data.data.appState;
      var local = state();
      var savedAt = (r.data && r.data.data && r.data.data.savedAt) || 0;
      var remoteNewer = !!(local && local._cloudUpdatedAt && savedAt > local._cloudUpdatedAt);
      if (remote && (!local || remoteNewer || (!local._cloudUpdatedAt && !hasContent(local)))) {
        var merged = local ? mergeGoogleRows(remote, local) : false;
        remote._cloudUpdatedAt = savedAt || Date.now();
        window.AppState.setState(remote, { source: 'cloud' });
        if (merged) return pushState(true); /* grava a união de volta */
        toast('Dados sincronizados da nuvem.');
      } else if (remote && local && !local._cloudUpdatedAt && hasContent(remote) && hasContent(local)) {
        /* primeiro login com dados locais e na nuvem: unir, nunca apagar */
        mergeUnion(local, remote);
        mergeGoogleRows(local, remote);
        window.AppState.setState(local, { source: 'cloud' });
        return pushState(true);
      } else if (local) {
        return pushState(true);
      }
    }).catch(function (e) { console.warn('pull', e); setStatus('Falha ao buscar dados da nuvem: ' + (e.message || e)); })
      .then(function () { pulling = null; }, function () { pulling = null; });
    return pulling;
  }

  function pushState(force) {
    if (!sb || !user) return Promise.resolve(false);
    var now = Date.now();
    if (pushing) { /* não descartar: enfileirar e gravar o estado mais novo */
      pushQueued = true;
      return new Promise(function (res) { pushWaiters.push(res); });
    }
    if (!force && now - lastPush < 4000) {
      if (!pushTimer) pushTimer = setTimeout(function () { pushTimer = null; pushState(true); }, 4000 - (now - lastPush));
      return Promise.resolve(false);
    }
    var S = state(); if (!S) return Promise.resolve(false);
    pushing = true; lastPush = now;
    S._cloudUpdatedAt = now;
    var payload = { owner_id: user.id, data: { appState: S, savedAt: now } };
    return sb.from('settings').upsert(payload, { onConflict: 'owner_id' }).then(function (r) {
      if (r.error) throw r.error;
      return mirrorTables(S);
    }).then(function () {
      /* carimba o timestamp no estado real (getState devolve cópia) */
      var cur = state();
      if (cur && (cur._cloudUpdatedAt || 0) < now) {
        cur._cloudUpdatedAt = now;
        window.AppState.setState(cur, { source: 'cloud', render: false });
      }
      setStatus('Sincronizado ' + new Date().toLocaleTimeString('pt-BR'));
      return true;
    }).catch(function (e) {
      console.warn('push', e); setStatus('Falha ao sincronizar com a nuvem: ' + (e.message || e));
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
  function mirrorTables(S) {
    var jobs = [];
    function up(table, rows, conflict) {
      if (!rows.length) return;
      jobs.push(sb.from(table).upsert(rows, conflict ? { onConflict: conflict } : undefined)
        .then(function (r) { if (r.error) console.warn(table, r.error.message); }));
    }
    up('bases', (S.bases || []).map(function (b, i) {
      return { id: uid('base:' + b.id), owner_id: user.id, name: b.name || 'Sem título', color: b.color || null,
        icon: b.icon || null, properties: b.properties || [], views: b.views || [], templates: b.templates || [],
        sort_order: i, deleted_at: b.deletedAt || null };
    }));
    up('items', (S.items || []).map(function (it, i) {
      return { id: uid('item:' + it.id), owner_id: user.id,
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
        return { id: uid('rel:' + r.from + '>' + r.to + ':' + r.kind), owner_id: user.id,
          from_item_id: uid('item:' + r.from), to_item_id: uid('item:' + r.to), kind: r.kind };
      }), 'owner_id,from_item_id,to_item_id,kind');
    up('whiteboards', (S.boards || []).map(function (b) {
      return { id: uid('board:' + b.id), owner_id: user.id, name: b.name || 'Quadro sem título',
        elements: b.elements || [], deleted_at: b.deletedAt || null };
    }));
    up('inbox_items', (S.inbox || []).map(function (x) {
      return { id: uid('inbox:' + x.id), owner_id: user.id, title: x.title || x.text || '',
        body: x.body || x.text || '', kind: x.kind || 'nota',
        status: x.deletedAt ? 'descartado' : (x.done || x.processedAt ? 'processado' : 'pendente'),
        payload: x, processed_at: x.processedAt || null };
    }));
    var sets = (S.reviews && S.reviews.sets) || [];
    up('review_sets', sets.map(function (s) {
      return { id: uid('rset:' + s.id), owner_id: user.id,
        item_id: s.itemId != null ? uid('item:' + s.itemId) : null, item_title: s.itemTitle || null,
        title: s.title || 'Revisão', source: s.source || null, status: s.status || 'pendente',
        due_date: s.dueDate || s.due || null, question_count: (s.questions || []).length };
    }));
    up('google_mirror', [].concat(
      (S.events || []).map(function (e) { return { id: uid('gev:' + e.id), owner_id: user.id, kind: 'event', external_id: String(e.googleId || e.id), data: e }; }),
      (S.tasks || []).map(function (t) { return { id: uid('gtask:' + t.id), owner_id: user.id, kind: 'task', external_id: String(t.googleId || t.id), data: t }; })
    ), 'owner_id,kind,external_id');
    return Promise.all(jobs);
  }

  var googleAutoTimer = null, googleHintAt = 0;
  function pendingGoogleRows(st) {
    st = st || state() || {};
    return (st.tasks || []).filter(function (t) { return !t.deletedAt && !isGoogleRow(t); }).length +
           (st.events || []).filter(function (e) { return !e.deletedAt && !isGoogleRow(e) && (e.startAt || e.date); }).length;
  }
  document.addEventListener('app-state-changed', function (e) {
    var src = e.detail && e.detail.source;
    if (src === 'cloud') return;
    if (sb && user) pushState(false);
    if (src === 'google' || !hasGoogle) return;
    if (!pendingGoogleRows(e.detail && e.detail.state)) return;
    if (googleToken) {
      clearTimeout(googleAutoTimer);
      googleAutoTimer = setTimeout(function () {
        googleSync().catch(function () { /* erro já mostrado em toast/status */ });
      }, 1200);
    } else if (Date.now() - googleHintAt > 60000) {
      googleHintAt = Date.now();
      toast('Salvo no app. Para subir ao Google Tarefas/Agenda, toque na nuvem e conecte o Google — sobe na sincronização.');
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
  function googleConnect(silent) {
    if (!hasGoogle) { var m = 'Google não configurado (falta o Client ID).'; toast(m); setStatus(m); return Promise.reject(new Error(m)); }
    return loadScript('https://accounts.google.com/gsi/client').then(function () {
      return new Promise(function (res, rej) {
        var client = google.accounts.oauth2.initTokenClient({
          client_id: CFG.GOOGLE_CLIENT_ID, scope: SCOPES,
          callback: function (r) {
            if (r.error) return rej(new Error('Google recusou a conexão: ' + (r.error_description || r.error)));
            if (!r.access_token) return rej(new Error('Google não devolveu o acesso. Tente conectar de novo.'));
            var granted = String(r.scope || '');
            if (granted && (granted.indexOf('auth/calendar') < 0 || granted.indexOf('auth/tasks') < 0))
              return rej(new Error('Faltou autorizar Agenda e/ou Tarefas na tela do Google. Conecte de novo e marque as duas permissões.'));
            googleToken = r.access_token; try { localStorage.setItem('ca-google-connected', '1'); } catch (e) {} res(googleToken);
          },
          error_callback: function (e) {
            rej(new Error('Conexão com o Google cancelada ou bloqueada' + (e && e.type ? ' (' + e.type + ')' : '') + '. Tente de novo.'));
          }
        });
        client.requestAccessToken({ prompt: (silent || googleToken) ? '' : 'consent' });
      });
    });
  }
  function gfetch(url, opts) {
    opts = opts || {}; opts.headers = Object.assign({ Authorization: 'Bearer ' + googleToken, 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch(url, opts).then(function (r) {
      if (r.status === 401) { googleToken = null; throw new Error('Sessão do Google expirou; conecte de novo.'); }
      if (!r.ok) return r.text().then(function (t) {
        var msg = t;
        try { var j = JSON.parse(t); msg = (j.error && (j.error.message || j.error.status)) || t; } catch (e) {}
        throw new Error('Google respondeu ' + r.status + ': ' + String(msg).slice(0, 220));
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
    if (rec) body.recurrence = Array.isArray(rec) ? rec
      : (typeof rec === 'string' && rec !== 'none' ? ['RRULE:FREQ=' + rec.toUpperCase()] : undefined);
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
  function googleSync(opts) {
    opts = opts || {};
    if (googleSyncing) return googleSyncing;
    setStatus('Sincronizando com o Google…');
    var failures = [];
    lastGoogleSyncAt = Date.now();
    var go = googleToken ? Promise.resolve() : googleConnect(!!opts.silent);
    googleSyncing = go.then(function () {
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
            syncJobs.push(gfetch(CAL + '/calendars/' + encodeURIComponent(ev.calendarId || 'primary') + '/events/' + encodeURIComponent(gid), { method: 'DELETE' })
              .catch(function (err) { if (!/404|410/.test(err.message)) failures.push('apagar evento no Google: ' + err.message); }));
          });
          Object.keys(deletedTaskIds).forEach(function (gid) {
            var tk = deletedTaskIds[gid];
            syncJobs.push(gfetch(TASKS + '/lists/' + encodeURIComponent(tk.listId || (gLists[0] || {}).id || '') + '/tasks/' + encodeURIComponent(gid), { method: 'DELETE' })
              .catch(function (err) { if (!/404|410/.test(err.message)) failures.push('apagar tarefa no Google: ' + err.message); }));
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
              syncJobs.push(gfetch(TASKS + '/lists/' + encodeURIComponent(gt.listId) + '/tasks/' + encodeURIComponent(gt.googleId),
                { method: 'PATCH', body: JSON.stringify({ title: gt.title || 'Sem título',
                  notes: [gt.notes || '', gt.time ? 'Hora: ' + gt.time : ''].filter(Boolean).join('\n'),
                  due: gt.due ? String(gt.due).slice(0, 10) + 'T00:00:00.000Z' : null,
                  status: gt.status === 'completed' ? 'completed' : 'needsAction' }) })
                .catch(function (err) { failures.push('atualizar tarefa “' + (gt.title || '') + '” no Google: ' + err.message); }));
            }
          });
          gEvents.forEach(function (ge) {
            var le = localByGoogleEvent[ge.googleId];
            if (le && le._googleHash && googleHash(le, 'event') !== le._googleHash) {
              ge.title = le.title; ge.startAt = le.startAt; ge.endAt = le.endAt; ge.allDay = !!le.allDay;
              ge.description = le.description || ''; ge.location = le.location || ''; ge.calendarId = le.calendarId || ge.calendarId;
              ge.reminders = le.reminders || ge.reminders;
              syncJobs.push(gfetch(CAL + '/calendars/' + encodeURIComponent(ge.calendarId) + '/events/' + encodeURIComponent(ge.googleId),
                { method: 'PATCH', body: JSON.stringify(eventToGoogle(ge)) })
                .catch(function (err) { failures.push('atualizar evento “' + (ge.title || '') + '” no Google: ' + err.message); }));
            }
          });
          var primary = (gCals.filter(function (c) { return c.primary; })[0] || gCals[0] || {}).id || 'primary';
          var calIds = {}; gCals.forEach(function (c) { calIds[c.id] = 1; });
          var listIds = {}; gLists.forEach(function (l) { listIds[l.id] = 1; });
          var sentLocalIds = {};
          var pushes = localEvents.filter(function (e) { return (e.startAt || e.date) && !e.deletedAt; }).map(function (e) {
            var oldEventId = e.id;
            var targetCal = calIds[e.calendarId] ? e.calendarId : primary;
            return gfetch(CAL + '/calendars/' + encodeURIComponent(targetCal) + '/events',
              { method: 'POST', body: JSON.stringify(eventToGoogle(e)) })
              .then(function (created) { sentLocalIds[oldEventId] = 1; e.googleId = created.id; e.source = 'google'; e.id = 'g-' + created.id; e.calendarId = targetCal; e._googleSentAt = Date.now(); })
              .catch(function (err) { failures.push('enviar evento “' + (e.title || '') + '”: ' + err.message); });
          }).concat(localTasks.filter(function (t) { return !t.deletedAt; }).map(function (t) {
            var listId = listIds[t.listId] ? t.listId : (gLists[0] || {}).id;
            if (!listId) { failures.push('enviar tarefa “' + (t.title || '') + '”: nenhuma lista no Google Tarefas'); return Promise.resolve(); }
            var due = t.due || t.date;
            var oldTaskId = t.id;
            return gfetch(TASKS + '/lists/' + encodeURIComponent(listId) + '/tasks',
              { method: 'POST', body: JSON.stringify({ title: t.title || 'Sem título', notes: [t.notes || t.description || '', t.time ? 'Hora: ' + t.time : ''].filter(Boolean).join('\n'),
                due: due ? String(due).slice(0, 10) + 'T00:00:00.000Z' : undefined,
                status: (t.status === 'completed' || t.done) ? 'completed' : 'needsAction' }) })
              .then(function (created) { sentLocalIds[oldTaskId] = 1; t.googleId = created.id; t.source = 'google'; t.id = 'gt-' + created.id; t.listId = listId; t._googleSentAt = Date.now(); })
              .catch(function (err) { failures.push('enviar tarefa “' + (t.title || '') + '”: ' + err.message); });
          }));
          return Promise.all(pushes.concat(syncJobs)).then(function () {
            var fresh = state() || S;
            var keepEvents = (fresh.events || []).filter(function (e) { return !isGoogleRow(e); });
            var keepTasks = (fresh.tasks || []).filter(function (t) { return !isGoogleRow(t); });
            /* locais que acabaram de subir já estão no Google; não duplicar */
            var sentIds = {};
            localEvents.concat(localTasks).forEach(function (x) { if (x.googleId) sentIds[x.googleId] = 1; });
            keepEvents = keepEvents.filter(function (e) { return !sentIds[e.googleId] && !sentLocalIds[e.id]; });
            keepTasks = keepTasks.filter(function (t) { return !sentIds[t.googleId] && !sentLocalIds[t.id]; });
            var sentEvents = localEvents.filter(function (e) { return e.googleId && !gEvents.some(function (g) { return g.googleId === e.googleId; }); });
            var sentTasks = localTasks.filter(function (t) { return t.googleId && !gTasks.some(function (g) { return g.googleId === t.googleId; }); });
            /* hora da tarefa é local (Google Tasks guarda só a data): preservar no sync */
            var localTaskExtras = {};
            (fresh.tasks || []).forEach(function (t) { if (t.googleId) localTaskExtras[t.googleId] = t; });
            gTasks.forEach(function (t) { var old = localTaskExtras[t.googleId];
              if (old) { if (old.time) t.time = old.time;
                if ((old.reminders || []).length) t.reminders = old.reminders;
                if ((old.tags || []).length) t.tags = old.tags;
                if (old.sourceItemId) t.sourceItemId = old.sourceItemId; } });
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
            window.AppState.setState(fresh, { source: 'google' });
            var totalEvents = gEvents.length + sentEvents.length;
            var totalTasks = gTasks.length + sentTasks.length;
            var msg = 'Google sincronizado: ' + totalEvents + (totalEvents === 1 ? ' evento' : ' eventos') +
              ' e ' + totalTasks + (totalTasks === 1 ? ' tarefa' : ' tarefas') +
              ' (' + gCals.length + (gCals.length === 1 ? ' calendário' : ' calendários') +
              ', ' + gLists.length + (gLists.length === 1 ? ' lista' : ' listas') + ').';
            if (!totalEvents && !totalTasks)
              msg = 'Google conectado, mas retornou 0 eventos e 0 tarefas. Confira se é a mesma conta do seu Google Agenda/Tarefas.';
            if (failures.length) msg += ' Avisos: ' + failures.join(' · ');
            var done = function () { toast(msg); setStatus(msg); return { events: totalEvents, tasks: totalTasks, failures: failures }; };
            if (sb && user) return pushState(true).then(done);
            return done();
          });
        });
      });
    }).catch(function (e) {
      var msg = 'Falha ao sincronizar com o Google: ' + (e.message || e);
      if (opts.auto) {
        if (Date.now() - googleWarnAt > 10 * 60000) {
          googleWarnAt = Date.now();
          toast('Não consegui atualizar do Google automaticamente. Toque na nuvem e reconecte o Google Agenda e Tarefas.');
        }
        setStatus(msg);
      } else { toast(msg); setStatus(msg); }
      throw e;
    }).then(function (r) { googleSyncing = null; return r; }, function (e) { googleSyncing = null; throw e; });
    return googleSyncing;
  }
  window.GoogleAPI = { connect: googleConnect, syncNow: googleSync, eventToGoogle: eventToGoogle };

  /* ---------------- Interface discreta: botão + painel ---------------- */
  var statusEl = null;
  function setStatus(t) { if (statusEl) statusEl.textContent = t; }
  var CLOUD_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.3 10 3.8 3.8 0 0 1 17.5 18z"/></svg>';
  function renderCloudBtn() {
    var b = document.getElementById('cloud-btn'); if (!b) return;
    b.innerHTML = CLOUD_SVG;
    b.classList.toggle('on', !!user);
    b.title = user ? 'Conta e sincronização: ' + (user.email || 'conectado') : (hasSupabase ? 'Entrar / Sincronizar' : 'Modo local: conta e sincronização');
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
    var html = '<div style="display:flex;justify-content:space-between;align-items:center"><strong>Conta e sincronização</strong>' +
      '<button id="cloud-close" style="background:none;border:0;font-size:18px;cursor:pointer;color:inherit">×</button></div>';
    if (!hasSupabase && !hasGoogle) {
      html += '<p>Você está no <strong>modo local</strong>: tudo fica salvo neste navegador.</p>' +
        '<p>Para sincronizar entre aparelhos e gerar links de leitura, configure o Supabase gratuito; ' +
        'para Google Agenda/Tarefas, crie o Client ID no Google Cloud. Passo a passo no <strong>README.md</strong> do repositório.</p>';
    } else {
      if (hasSupabase && !user) {
        html += '<p>Entre para sincronizar suas notas entre aparelhos.</p>' +
          '<input id="cloud-email" type="email" placeholder="E-mail" style="width:100%;box-sizing:border-box;padding:9px;margin:6px 0;border:1px solid var(--bd,#ccc);border-radius:7px;background:transparent;color:inherit">' +
          '<input id="cloud-pass" type="password" placeholder="Senha" style="width:100%;box-sizing:border-box;padding:9px;margin:6px 0;border:1px solid var(--bd,#ccc);border-radius:7px;background:transparent;color:inherit">' +
          '<div style="display:flex;gap:8px;margin-top:8px"><button id="cloud-login" style="flex:1;padding:9px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer">Entrar</button>' +
          '<button id="cloud-signup" style="flex:1;padding:9px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Criar conta</button></div>' +
          '<button id="cloud-google-login" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Entrar com Google</button>';
      }
      if (user) html += '<p>Conectado como <strong>' + esc(user.email || '') + '</strong>.</p>' +
        '<button id="cloud-sync" style="width:100%;padding:9px;border-radius:7px;border:0;background:var(--acc,#37352f);color:#fff;cursor:pointer">Sincronizar agora</button>' +
        '<button id="cloud-logout" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">Sair</button>';
      if (hasGoogle) html += '<button id="cloud-google" style="width:100%;padding:9px;margin-top:8px;border-radius:7px;border:1px solid var(--bd2,#d9d9d6);background:transparent;color:inherit;cursor:pointer">' +
        (googleToken ? 'Sincronizar Google Agenda e Tarefas' : 'Conectar Google Agenda e Tarefas') + '</button>' +
        '<p style="color:var(--mut,#777);font-size:12px">Eventos levam lembretes e recorrência para o Google Agenda. Tarefas do Google não têm lembrete próprio; os lembretes delas ficam no app.</p>';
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
      initSupabase().then(function () {
        return sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href.split('#')[0] } });
      }).catch(function (e) { setStatus(e.message); });
    };
    if (q('#cloud-sync')) q('#cloud-sync').onclick = function () { pullState().then(function () { return pushState(true); }); };
    if (q('#cloud-logout')) q('#cloud-logout').onclick = function () {
      sb.auth.signOut().then(function () { user = null; renderCloudBtn(); closePanel(); toast('Você saiu. Os dados locais continuam neste navegador.'); });
    };
    if (q('#cloud-google')) q('#cloud-google').onclick = function () {
      var btn = q('#cloud-google'); btn.disabled = true; btn.textContent = 'Sincronizando com o Google…';
      setStatus('Sincronizando com o Google…');
      googleSync().then(function () {
        btn.disabled = false; btn.textContent = 'Sincronizar Google Agenda e Tarefas';
        /* painel fica aberto mostrando as contagens; o toast também aparece */
      }).catch(function () {
        btn.disabled = false; btn.textContent = 'Conectar Google Agenda e Tarefas';
      });
    };
  }
  function closePanel() { var p = document.getElementById('cloud-panel'); if (p) p.remove(); statusEl = null; }

  function mount() {
    window.CloudAPI = { mountBtn: mountBtn, openPanel: openPanel };
    mountBtn();
    if (hasSupabase) initSupabase().catch(function (e) { console.warn(e); });
    if (hasGoogle) {
      var wasConnected = false;
      try { wasConnected = localStorage.getItem('ca-google-connected') === '1'; } catch (e) {}
      var autoSync = function (force) {
        if (googleSyncing) return;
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
