/* =========================================================
   sw.js — VIBE.KB Studio Offline-Ready PWA Service Worker
   Network-First with Cache Fallback for local static shell
   ========================================================= */

const CACHE_NAME = 'vibekb-studio-v34';
const SHELL_ASSETS = [
  './',
  './index.html',
  './style.css',
  './interaction.css',
  './workbench.css',
  './manifest.json',
  './assets/favicon.svg',
  './assets/hero-art.svg',
  './data/knowledge.json',
  './js/app.js',
  './js/markdown.js',
  './js/graph.js',
  './js/sandbox.js',
  './js/toolbox.js',
  './js/soundscape.js',
  './js/tasks.js',
  './js/diagram.js',
  './js/skill-builder.js',
  './js/flashcards.js',
  './js/canvas.js',
  './js/terminal.js',
  './js/motion.js',
  './js/shortcuts.js',
  './js/ui-state.js',
  './js/ui-polish.js',
  './js/workbench-model.js',
  './js/workbench.js',
  './js/search.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
