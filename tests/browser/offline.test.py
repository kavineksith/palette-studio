"""
Air-gapped / fully-offline proof for Palette Studio.

Loads the REAL app (no FakeDB) from a local server and asserts:
  1. It boots end-to-end — the vendored sql.js + wasm compile and the workspace renders
     (this is the path the suggest-ui test deliberately skips by swapping in FakeDB).
  2. NOT A SINGLE request leaves the local server — no jsDelivr, cdnjs, or Google Fonts hit.
     That is the "totally offline from first load" guarantee: every asset is vendored under ./vendor.
  3. No page errors (the CSP's wasm-unsafe-eval lets sql.js compile WebAssembly).

Run:  python3 tests/browser/offline.test.py   (needs: pip install playwright && playwright install chromium)
"""
import http.server, socketserver, threading, os, sys, functools, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def guess_type(self, path):
        # Correct MIME for the wasm/js/css/font files so the browser accepts them.
        t = super().guess_type(path)
        if path.endswith('.wasm'): return 'application/wasm'
        if path.endswith('.js'):   return 'text/javascript'
        if path.endswith('.css'):  return 'text/css'
        if path.endswith('.woff2'): return 'font/woff2'
        return t

handler = functools.partial(Quiet, directory=ROOT)
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', 0), handler)
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{PORT}'

fails, passes = [], 0
def check(name, cond, extra=''):
    global passes
    if cond: passes += 1; print('  ok  ', name)
    else: fails.append(name); print('  FAIL', name, extra)

with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()

    requests = []
    page.on('request', lambda r: requests.append(r.url))
    errors = []
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.error: {m.text}') if m.type == 'error' else None)

    page.goto(BASE + '/index.html')
    # Wait for the real app to finish booting, using selector engines only (the page CSP blocks JS
    # eval — which is the point — so wait_for_function/evaluate would be rejected; :has-text and
    # visibility waits use Playwright's selector/text engines, not eval).
    page.wait_for_selector('#db-status:has-text("SQLite ready")', timeout=20000)
    page.locator('#workspace').wait_for(state='visible', timeout=20000)

    # 1. The real SQLite layer booted from the vendored wasm (no FakeDB here).
    check('real app booted (db-status = SQLite ready)',
          'SQLite ready' in (page.text_content('#db-status') or ''))
    # 2. The workspace rendered (a seed project exists → not the empty state).
    check('workspace rendered (not hidden)', page.locator('#workspace').is_visible())
    # 3. No request left the local server → fully air-gapped.
    external = sorted({u for u in requests if not u.startswith(BASE)})
    check(f'zero external requests ({len(requests)} total, all local)', not external,
          f'external: {[urllib.parse.urlparse(u).netloc for u in external[:5]]}')
    # Spot-check that the vendored assets were actually fetched (not silently skipped).
    fetched_vendored = [u for u in requests if '/vendor/' in u]
    check('vendored assets were served locally', len(fetched_vendored) >= 4,
          f'{len(fetched_vendored)} vendor requests')
    # 4. No page errors — the CSP lets sql.js compile wasm (wasm-unsafe-eval).
    check('no page/console errors (wasm compiled under CSP)', not errors,
          errors[0] if errors else '')

    b.close()

print(f'\n{passes} passed, {len(fails)} failed')
sys.exit(1 if fails else 0)
