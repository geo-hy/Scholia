'use strict';
// Keeps the pages for papers on the device, so that they open without a network. build.sh fills in the version and the files.
// The files of one version stay together: a newer version is fetched whole, and takes over when page.js says that no paper is open.
const NAME = 'scholia-@VERSION@', FILES = [/*FILES*/];
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(n => n.startsWith('scholia-') && n !== NAME).map(n => caches.delete(n))))));
addEventListener('message', e => {
  // Another window may have a paper open, so the change waits until only one is left.
  if (e.data === 'go') e.waitUntil(clients.matchAll({ type: 'window' }).then(all => { if (all.length < 2) return skipWaiting(); }));
});
const KEPT = new Set(FILES.map(f => new URL(f, location.href).pathname));
addEventListener('fetch', e => {
  const q = e.request, at = new URL(q.url);
  if (q.method !== 'GET' || at.origin !== location.origin) return;
  const kept = path => caches.open(NAME).then(c => c.match(path));
  if (KEPT.has(at.pathname)) return e.respondWith(kept(at.pathname).then(r => r || fetch(q)));
  // The address of a shared paper is that of the first page. Without a network it opens the papers.
  if (q.mode === 'navigate' && at.pathname === '/') e.respondWith(fetch(q).catch(() => kept('/write').then(r => r || Response.error())));
});
