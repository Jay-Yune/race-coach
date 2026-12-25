// 온라인이면 항상 최신 파일을, 오프라인이면 저장된 파일을 보여줍니다.
const CACHE = 'coach-v6';
const FILES = ['./', 'style.css', 'predict.js', 'engine.js', 'bridge.js', 'analysis.js', 'capture.js', 'ocr.js', 'home.js', 'plan.js', 'backup.js', 'privacy.html', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('coach-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 글자 인식 파일은 크고 바뀌지 않으므로 저장본을 먼저 사용
  if (e.request.url.includes('/ocr-lib/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); } return r; })));
    return;
  }
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
