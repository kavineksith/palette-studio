const CACHE = 'palette-studio-v1-0-0';   // v1.0.0 release — full re-verify pass (NEW-1..NEW-8 fixed)
const LOCAL = [
  './', './index.html', './manifest.json', './css/app.css',
  './js/app.js', './js/db.js', './js/consent.js', './js/integrity.js', './js/image-palette.js', './js/ui.js', './js/color-engine.js', './js/themes.js', './js/smart-engine.js', './js/semantic-data.js', './js/suggest-ui.js',
  './js/onboarding.js', './js/effects.js', './js/undo.js', './js/dragdrop.js',
  './js/gradient.js', './js/labels.js', './js/search.js', './js/export-image.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/icon.svg',
  // Vendored copies of the former CDN assets. Precached at install time so the very first load is
  // already fully offline — no jsDelivr / cdnjs / Google Fonts request is ever made.
  './vendor/sql.js/sql-wasm.js', './vendor/sql.js/sql-wasm.wasm',
  './vendor/sortablejs/Sortable.min.js', './vendor/html2canvas/html2canvas.min.js',
  './vendor/font-awesome/css/all.min.css',
  './vendor/font-awesome/webfonts/fa-solid-900.woff2', './vendor/font-awesome/webfonts/fa-regular-400.woff2', './vendor/font-awesome/webfonts/fa-brands-400.woff2',
  './vendor/fonts/inter-jbmono.css',
  // Inter + JetBrains Mono woff2 files referenced by inter-jbmono.css. Previously NOT precached — a
  // true cold install (Add-to-Home-Screen with no prior online visit) 404'd them and fell back to the
  // generic system-ui stack, silently degrading typography. See audit DEFECT T1.
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa0ZL7SUc.woff2',
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2',
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1pL7SUc.woff2',
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa25L7SUc.woff2',
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2JL7SUc.woff2',
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2ZL7SUc.woff2',
  './vendor/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2pL7SUc.woff2',
  './vendor/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPx3cwhsk.woff2',
  './vendor/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPx7cwhsk.woff2',
  './vendor/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxDcwg.woff2',
  './vendor/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxPcwhsk.woff2',
  './vendor/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxTcwhsk.woff2',
  './vendor/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPx_cwhsk.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Non-atomic precache: cache.addAll rejects atomically if any single URL 404s, which would fail
    // the SW install and leave the app with no precache (offline broken) until the next navigation
    // retries. Loop with individual cache.put + try/catch so one bad URL degrades gracefully.
    // See audit DEFECT T4.
    await Promise.all(LOCAL.map(async url => {
      try { const res = await fetch(url, { cache: 'reload' }); if (res.ok) await c.put(new Request(url), res.clone()); }
      catch (err) { console.warn('SW precache miss:', url, err?.message); }
    }));
    // No remote/CDN precache: every asset is vendored under ./vendor and same-origin.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;        // leave blob:/data: URLs to the browser
  if (url.origin !== self.location.origin) return;    // every asset is vendored same-origin — nothing cross-origin is fetched

  e.respondWith((async () => {
    // Wrap caches.open in the try/catch — in private-browsing / "never remember" mode the Cache API
    // may be undefined or reject, and previously the rejected promise propagated to respondWith and
    // broke EVERY same-origin GET (including index.html on reload) with a generic network error.
    // See audit DEFECT R3.
    let cache;
    try { cache = await caches.open(CACHE); }
    catch { return fetch(req).catch(() => Response.error()); }
    try {                                              // network-first: local file edits show up immediately
      const res = await fetch(req);
      if (!res.ok) throw new Error(`bad status ${res.status}`);   // 5xx/4xx → fall back to cache
      // Validate the content-type matches the URL extension before caching, so a misconfigured
      // catch-all SPA route returning HTML for a .js URL can't poison the cache. See audit S16.
      const ext = url.pathname.split('.').pop().toLowerCase();
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const typeOk = ({ js: /javascript|ecmascript/, mjs: /javascript|ecmascript/, css: /css/, woff2: /font|woff/, wasm: /wasm/, png: /png/, svg: /svg/, json: /json/ })[ext];
      if (!typeOk || typeOk.test(ct)) cache.put(req, res.clone());
      return res;
    } catch {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      // For a missing JS/CSS asset, return a small inline message instead of an opaque Response.error()
      // so the user sees "asset missing — reload" rather than a silent blank page. See audit R4.
      if (/\.m?js$/.test(url.pathname))
        return new Response('document.getElementById("fatal")?.classList.remove("hidden");document.getElementById("fatal")?.querySelector("[data-msg]")&&(document.querySelector("#fatal [data-msg]").textContent="A cached asset is missing — reload to retry.");',
          { status: 504, headers: { 'Content-Type': 'text/javascript' } });
      return Response.error();
    }
  })());
});
