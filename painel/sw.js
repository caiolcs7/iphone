// Service worker do painel: deixa abrir como aplicativo e carregar rápido.
// Telas e código: busca na rede primeiro (mudança publicada aparece na hora) e usa a cópia guardada só sem internet.
// Fontes, ícones e bibliotecas: usa a cópia guardada, porque não mudam.
// Dados da loja (Supabase) e o assistente (/api) nunca passam por aqui.
const VERSAO = 'painel-v1';
const CASCA = ['/', '/css/tokens.css', '/css/base.css', '/css/painel.css', '/js/painel.js', '/js/regras.js', '/js/voz.js', '/js/audio.js',
  '/vendor/supabase-2.120.1.js', '/manifest.webmanifest', '/icones/icone-192.png', '/icones/favicon-32.png'];
const FIXOS = /^\/(fontes|icones|vendor)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (FIXOS.test(url.pathname)) {
    e.respondWith(caches.match(req).then((guardado) => guardado || fetch(req).then((r) => { if (r.ok) caches.open(VERSAO).then((c) => c.put(req, r.clone())); return r; })));
    return;
  }
  e.respondWith(fetch(req).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(req.mode === 'navigate' ? '/' : req, copia)); }
    return r;
  }).catch(() => caches.match(req.mode === 'navigate' ? '/' : req).then((g) => g || caches.match('/'))));
});
