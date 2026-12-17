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
  var sb = null, user = null, googleToken = null, pushing = false, lastPush = 0;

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

  function pullState() {
    if (!sb || !user) return Promise.resolve();
    return sb.from('settings').select('data,updated_at').eq('owner_id', user.id).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      var remote = r.data && r.data.data && r.data.data.appState;
      var local = state();
      if (remote && (!local || !local._cloudUpdatedAt || (r.data.data.savedAt || 0) > local._cloudUpdatedAt)) {
        remote._cloudUpdatedAt = r.data.data.savedAt || Date.now();
        window.AppState.setState(remote, { source: 'cloud' });
        toast('Dados sincronizados da nuvem.');
      } else if (local) {
        return pushState(true);
      }
    }).catch(function (e) { console.warn('pull', e); });
  }

  function pushState(force) {
    if (!sb || !user || pushing) return Promise.resolve();
    var now = Date.now();
    if (!force && now - lastPush < 4000) return Promise.resolve();
    var S = state(); if (!S) return Promise.resolve();
    pushing = true; lastPush = now;
    S._cloudUpdatedAt = now;
    var payload = { owner_id: user.id, data: { appState: S, savedAt: now } };
    return sb.from('settings').upsert(payload, { onConflict: 'owner_id' }).then(function (r) {
      if (r.error) throw r.error;
      return mirrorTables(S);
    }).then(function () { pushing = false; setStatus('Sincronizado ' + new Date().toLocaleTimeString('pt-BR')); })
      .catch(function (e) { pushing = false; console.warn('push', e); setStatus('Falha ao sincronizar (ver console)'); });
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
    up('relations', (S.relations || []).filter(function (r) { return r.fromId != null && r.toId != null && String(r.fromId) !== String(r.toId); })
      .map(function (r) {
        return { id: uid('rel:' + r.fromId + '>' + r.toId + ':' + (r.kind || 'link')), owner_id: user.id,
          from_item_id: uid('item:' + r.fromId), to_item_id: uid('item:' + r.toId), kind: r.kind || 'link' };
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

  document.addEventListener('app-state-changed', function (e) {
    if (e.detail && e.detail.source === 'cloud') return;
    if (sb && user) pushState(false);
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
  function googleConnect() {
    if (!hasGoogle) { toast('Preencha GOOGLE_CLIENT_ID no config.js (ver README).'); return Promise.reject(new Error('sem client id')); }
    return loadScript('https://accounts.google.com/gsi/client').then(function () {
      return new Promise(function (res, rej) {
        var client = google.accounts.oauth2.initTokenClient({
          client_id: CFG.GOOGLE_CLIENT_ID, scope: SCOPES,
          callback: function (r) {
            if (r.error) return rej(new Error(r.error));
            googleToken = r.access_token; toast('Google conectado.'); res(googleToken);
          }
        });
        client.requestAccessToken({ prompt: googleToken ? '' : 'consent' });
      });
    });
  }
  function gfetch(url, opts) {
    opts = opts || {}; opts.headers = Object.assign({ Authorization: 'Bearer ' + googleToken, 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch(url, opts).then(function (r) {
      if (r.status === 401) { googleToken = null; throw new Error('Sessão do Google expirou; conecte de novo.'); }
      if (!r.ok) return r.text().then(function (t) { throw new Error('Google ' + r.status + ': ' + t.slice(0, 200)); });
      return r.status === 204 ? null : r.json();
    });
  }
  var CAL = 'https://www.googleapis.com/calendar/v3', TASKS = 'https://tasks.googleapis.com/tasks/v1';

  function eventToGoogle(e) {
    var allDay = !e.startTime && !e.time;
    var body = { summary: e.title || 'Sem título', description: e.description || e.notes || '',
      location: e.location || undefined,
      reminders: (e.reminders && e.reminders.length)
        ? { useDefault: false, overrides: e.reminders.map(function (r) { return { method: r.method === 'email' ? 'email' : 'popup', minutes: Math.max(0, +r.minutes || 0) }; }) }
        : { useDefault: true } };
    if (allDay) { body.start = { date: e.date }; body.end = { date: e.endDate || e.date }; }
    else {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      body.start = { dateTime: e.date + 'T' + (e.startTime || e.time || '09:00') + ':00', timeZone: tz };
      body.end = { dateTime: (e.endDate || e.date) + 'T' + (e.endTime || e.startTime || e.time || '10:00') + ':00', timeZone: tz };
    }
    if (e.recurrence) body.recurrence = Array.isArray(e.recurrence) ? e.recurrence : ['RRULE:FREQ=' + String(e.recurrence).toUpperCase()];
    return body;
  }

  function googleSync() {
    var go = googleToken ? Promise.resolve() : googleConnect();
    return go.then(function () {
      var S = state(); if (!S) throw new Error('sem estado');
      var timeMin = new Date(Date.now() - 30 * 864e5).toISOString();
      return Promise.all([
        gfetch(CAL + '/users/me/calendarList'),
        gfetch(TASKS + '/users/@me/lists')
      ]).then(function (r) {
        var cals = (r[0].items || []).filter(function (c) { return c.selected !== false; });
        S.calendars = cals.map(function (c) { return { id: c.id, name: c.summary, color: c.backgroundColor || null, primary: !!c.primary }; });
        S.taskLists = (r[1].items || []).map(function (l) { return { id: l.id, name: l.title }; });
        var evJobs = cals.map(function (c) {
          return gfetch(CAL + '/calendars/' + encodeURIComponent(c.id) + '/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=' + encodeURIComponent(timeMin))
            .then(function (d) { return (d.items || []).map(function (e) { return { e: e, cal: c }; }); })
            .catch(function () { return []; });
        });
        var taskJobs = S.taskLists.map(function (l) {
          return gfetch(TASKS + '/lists/' + encodeURIComponent(l.id) + '/tasks?showCompleted=true&maxResults=100')
            .then(function (d) { return (d.items || []).map(function (t) { return { t: t, list: l }; }); })
            .catch(function () { return []; });
        });
        return Promise.all(evJobs.concat(taskJobs)).then(function (all) {
          var flat = [].concat.apply([], all);
          var gEvents = flat.filter(function (x) { return x.e; }).map(function (x) {
            var e = x.e, start = e.start || {}, end = e.end || {};
            return { id: 'g-' + e.id, googleId: e.id, calendarId: x.cal.id, title: e.summary || 'Sem título',
              date: (start.date || start.dateTime || '').slice(0, 10),
              startTime: start.dateTime ? start.dateTime.slice(11, 16) : null,
              endDate: (end.date || end.dateTime || '').slice(0, 10) || null,
              endTime: end.dateTime ? end.dateTime.slice(11, 16) : null,
              description: e.description || '', location: e.location || '',
              reminders: e.reminders && e.reminders.overrides
                ? e.reminders.overrides.map(function (o) { return { method: o.method, minutes: o.minutes }; }) : [],
              recurrence: e.recurrence || null, source: 'google' };
          });
          var gTasks = flat.filter(function (x) { return x.t; }).map(function (x) {
            var t = x.t;
            return { id: 'gt-' + t.id, googleId: t.id, listId: x.list.id, title: t.title || 'Sem título',
              notes: t.notes || '', date: t.due ? t.due.slice(0, 10) : null,
              done: t.status === 'completed', status: t.status === 'completed' ? 'concluido' : 'a_fazer', source: 'google' };
          });
          var localEvents = (S.events || []).filter(function (e) { return e.source !== 'google' && !e.googleId; });
          var localTasks = (S.tasks || []).filter(function (t) { return t.source !== 'google' && !t.googleId; });
          /* envia locais novos para o Google (eventos com lembretes/recorrência) */
          var primary = (S.calendars.find(function (c) { return c.primary; }) || S.calendars[0] || {}).id || 'primary';
          var pushes = localEvents.filter(function (e) { return e.date && !e.deletedAt; }).map(function (e) {
            return gfetch(CAL + '/calendars/' + encodeURIComponent(e.calendarId || primary) + '/events',
              { method: 'POST', body: JSON.stringify(eventToGoogle(e)) })
              .then(function (created) { e.googleId = created.id; e.source = 'google'; e.id = 'g-' + created.id; })
              .catch(function (err) { console.warn('criar evento', err); });
          }).concat(localTasks.filter(function (t) { return !t.deletedAt; }).map(function (t) {
            var listId = t.listId || (S.taskLists[0] || {}).id; if (!listId) return Promise.resolve();
            return gfetch(TASKS + '/lists/' + encodeURIComponent(listId) + '/tasks',
              { method: 'POST', body: JSON.stringify({ title: t.title, notes: t.notes || t.description || '',
                due: t.date ? t.date + 'T00:00:00.000Z' : undefined, status: t.done ? 'completed' : 'needsAction' }) })
              .then(function (created) { t.googleId = created.id; t.source = 'google'; t.id = 'gt-' + created.id; })
              .catch(function (err) { console.warn('criar tarefa', err); });
          }));
          return Promise.all(pushes).then(function () {
            S.events = gEvents.concat(localEvents.filter(function (e) { return !e.googleId; }));
            S.tasks = gTasks.concat(localTasks.filter(function (t) { return !t.googleId; }));
            window.AppState.setState(S, { source: 'google' });
            if (sb && user) pushState(true);
            toast('Google Agenda e Tarefas sincronizados.');
          });
        });
      });
    }).catch(function (e) { toast(e.message || 'Falha na sincronização com o Google.'); throw e; });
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
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(15,15,15,.42);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;animation:cloudFade .17s ease both'; if(!document.getElementById('cloud-anim')){var st=document.createElement('style');st.id='cloud-anim';st.textContent='@keyframes cloudFade{from{opacity:0}to{opacity:1}}@keyframes cloudIn{from{opacity:0;transform:translateY(10px) scale(.99)}to{opacity:1;transform:none}}@media(max-width:640px){#cloud-panel{align-items:flex-end!important;padding:0!important}#cloud-panel>div{max-width:none!important;border-radius:16px 16px 0 0!important;padding:20px 20px calc(22px + env(safe-area-inset-bottom))!important}}@media(prefers-reduced-motion:reduce){#cloud-panel,#cloud-panel>div{animation-duration:.01ms!important}}';document.head.appendChild(st)}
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
      html += '<p id="cloud-status" style="color:var(--mut,#777);font-size:12px"></p>';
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
    if (q('#cloud-google')) q('#cloud-google').onclick = function () { googleSync().then(closePanel).catch(function () {}); };
  }
  function closePanel() { var p = document.getElementById('cloud-panel'); if (p) p.remove(); statusEl = null; }

  function mount() {
    window.CloudAPI = { mountBtn: mountBtn, openPanel: openPanel };
    mountBtn();
    if (hasSupabase) initSupabase().catch(function (e) { console.warn(e); });
    if (hasGoogle && CFG.GOOGLE_AUTO_SYNC) googleSync().catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
