/* LiDesigner — service worker (PWA + Web Push).
   REGRA DE PUBLICAÇÃO: a cada publicação, suba VERSION aqui, o ?v= do
   cloud.js/config.js no index.html e o ?v= do registro do SW (index.html
   e cloud.js). Sem isso o navegador não percebe que há versão nova e a
   usuária abre a versão antiga na primeira carga.
   Estratégia: network-first de verdade (cache: 'no-store') para HTML/JS —
   o GitHub Pages manda max-age no cache HTTP, então fetch comum devolvia
   a versão velha. O cache do SW é só reserva offline. */
'use strict';

var VERSION = '20270101-listalimpa';
var CACHE = 'lidesigner-shell-' + VERSION;
var SHELL = ['./', './index.html', './brand/marca.svg', './brand/nome.svg', './icon.svg', './app.css', './core.js', './ui.js', './editor.js', './views.js', './anexos.js', './liga.js', './fin.js', './cofre.js', './news.js', './email.js', './compras.js', './juntas.js', './estudos.js', './metas.js', './dia.js', './nota.js', './frutas.js', './tamanho.js', './alimentacao.js', './alimentos.js', './gratidao.js', './indicar.js', './lugares.js', './caveat.woff2', './drive.js', './livros.js', './filmes.js', './mapa.js', './gatinha.js', './foco.js', './tempo.js', './catalogo.js', './nativo.js', './cloud.js', './supabase.js', './config.js', './manifest.webmanifest', './icon.svg', './ronronado.mp3', './gato-comer.mp3', './gato-comer2.mp3', './gato-beber.mp3', './gato-brincar.mp3', './gato-brincar2.mp3'];

function freshFetch(req) {
  /* no-store: ignora o cache HTTP (max-age do GitHub Pages) e busca novo. */
  try { return fetch(req, { cache: 'no-store' }); }
  catch (e) { return fetch(req); }
}

/* Internet lenta: depois do limite, abre a cópia guardada no aparelho. */
function timed(p, ms) {
  return new Promise(function (ok, no) { setTimeout(function () { no(new Error('lento')); }, ms); p.then(ok, no); });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (path) {
        var code = /\.(js|css)$/.test(path); /* com a versão, a rede do GitHub não devolve cópia velha */
        return freshFetch(new Request(code ? path + '?v=' + VERSION : path, { cache: 'no-store' }))
          .then(function (res) { if (res && res.ok) return cache.put(path, res); })
          .catch(function () {});
      }));
    }).catch(function () {})
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k); /* limpa caches antigos */
      }));
    }).then(function () { return self.clients.claim(); })
      .then(function () {
        return self.clients.matchAll({ type: 'window' }).then(function (clients) {
          clients.forEach(function (client) {
            client.postMessage({ type: 'lidesigner-sw-activated', version: VERSION });
          });
        });
      })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'lidesigner-skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; /* Supabase/Google: direto */
  if (/\/baixar\//.test(url.pathname)) return; /* arquivo do aplicativo: sempre da rede, nunca guardado */
  var isAppCode = req.mode === 'navigate' ||
    /\.(?:html|js|css|webmanifest|mp3)$/.test(url.pathname) ||
    url.pathname.endsWith('/');
  /* Arquivo com a versão atual no endereço não muda: abre do aparelho, na hora. */
  if (url.searchParams.get('v') === VERSION) {
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match('./' + url.pathname.split('/').pop()).then(function (hit) {
          return hit || freshFetch(req).then(function (res) {
            if (res && res.ok) cache.put('./' + url.pathname.split('/').pop(), res.clone()).catch(function () {});
            return res;
          });
        });
      })
    );
    return;
  }
  event.respondWith(
    (req.mode === 'navigate' ? timed(freshFetch(req), 3500) : freshFetch(req)).then(function (res) {
      if (res && res.ok && isAppCode) {
        var copy = res.clone();
        var key = req.mode === 'navigate' && !/(share|privacidade|entrar|autorizar)\.html$/.test(url.pathname) ? './index.html' : url.pathname.split('/').pop();
        caches.open(CACHE).then(function (cache) { cache.put(key, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      /* Offline: reserva do cache, ignorando ?v= para achar o shell. */
      if (req.mode === 'navigate') return caches.match(/(share|privacidade|entrar|autorizar)\.html$/.test(url.pathname) ? req : './index.html', { ignoreSearch: true })
        .then(function (hit) { return hit || fetch(req); });
      return caches.match(req, { ignoreSearch: true });
    })
  );
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    try { data = { title: 'LiDesigner', body: event.data.text() }; } catch (e2) {}
  }
  var task = (/^lidesigner-task-(.+)$/.exec(data.tag || '') || [])[1] || null;
  var title = (task ? '⏰ ' : '') + (data.title || 'LiDesigner');
  var options = {
    body: data.body || '',
    icon: 'icon.svg',
    badge: 'icon.svg',
    tag: data.tag || 'lidesigner-lembrete',
    renotify: !!data.tag,
    requireInteraction: true,
    vibrate: [600, 200, 600, 200, 600, 200, 1000],
    actions: task ? [{ action: 'feito', title: 'Feito' }, { action: 'adiar', title: 'Adiar 1 hora' }] : [],
    timestamp: data.timestamp || Date.now(),
    data: { url: data.url || './', fixa: !!task && /[?&]forte=1/.test(data.url || '') }
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    /* app aberto na tela: aviso em tela cheia, com som */
    task ? self.clients.matchAll({ type: 'window' }).then(function (l) {
      var c = l.filter(function (x) { return x.visibilityState === 'visible'; })[0];
      if (c) c.postMessage({ type: 'lidesigner-alarm', id: task, body: data.body || '' });
    }) : null
  ]));
});

/* aviso forte: arrastar não some com ele; só Feito, Adiar ou concluir a tarefa no app */
self.addEventListener('notificationclose', function (event) {
  var n = event.notification;
  if (!n.data || !n.data.fixa) return;
  event.waitUntil(self.registration.showNotification(n.title, { body: n.body, icon: 'icon.svg', badge: 'icon.svg', tag: n.tag,
    silent: true, requireInteraction: true, timestamp: n.timestamp,
    actions: [{ action: 'feito', title: 'Feito' }, { action: 'adiar', title: 'Adiar 1 hora' }], data: n.data }));
});

self.addEventListener('notificationclick', function (event) {
  if (event.action || !(event.notification.data && event.notification.data.fixa)) event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || './';
  var u = new URL(target, self.registration.scope);
  if (event.action) u.searchParams.set('acao', event.action);
  var targetUrl = u.href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        var client = clients[i];
        if (client.url.indexOf(self.registration.scope) === 0 && 'focus' in client) {
          if ('navigate' in client) {
            return client.navigate(targetUrl).then(function (c) { return (c || client).focus(); })
              .catch(function () { return client.focus(); });
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

/* Assinatura rotacionada pelo navegador: avisa as janelas abertas para
   o app regravar a assinatura nova na conta. */
self.addEventListener('pushsubscriptionchange', function (event) {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      clients.forEach(function (client) {
        client.postMessage({ type: 'lidesigner-push-subscription-change' });
      });
    })
  );
});
