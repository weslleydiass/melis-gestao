/* Service worker do Melis Gestão: guarda o app no aparelho para funcionar sem internet. */
const CACHE = 'melis-gestao-v1.6.0';
const ARQUIVOS = [
  './',
  'index.html',
  'manifest.json',
  'css/app.css',
  'js/app.js',
  'js/proposta.js',
  'js/pecas.js',
  'js/armarios.js',
  'js/ia.js',
  'icons/logo-melis.png',
  'fonts/pdf/DejaVuSans.ttf',
  'fonts/pdf/DejaVuSans-Bold.ttf',
  'fonts/pdf/DejaVuSerif.ttf',
  'js/anthropic-sdk.min.js',
  'js/jspdf.umd.min.js',
  'fonts/manrope-latin-wght-normal.woff2',
  'fonts/manrope-latin-ext-wght-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-192.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Primeiro o que está guardado (rápido e offline); atualiza em segundo plano quando há internet.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const chave = req.mode === 'navigate' ? 'index.html' : req;
      const guardado = await cache.match(chave, { ignoreSearch: true });
      const rede = fetch(req).then((resp) => {
        if (resp && resp.ok && resp.type === 'basic') cache.put(chave, resp.clone());
        return resp;
      }).catch(() => null);
      if (guardado) { e.waitUntil(rede); return guardado; }
      return (await rede) || cache.match('index.html');
    })
  );
});
