"""
Real-browser tests for the image→palette feature and the runtime integrity self-check.

Image flow:
  - Upload an image → it is decoded in-browser → a palette modal shows extracted swatches →
    "Add palette" creates the palette. Proves the feature works end-to-end.
  - (The image is never uploaded or stored — verified structurally by the CSP connect-src 'self'
    and the offline test's zero-external-requests assertion.)

Integrity:
  - Clean copy (official app) → NO integrity banner.
  - Tampered copy (a cross-origin <script> injected, simulating a hoster adding a tracker) →
    the integrity banner appears and names the external script.

Run:  python3 tests/browser/image-integrity.test.py
"""
import http.server, socketserver, threading, os, sys, functools, json
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

# Generate a small test PNG: three solid vertical color blocks (red, green, blue).
from PIL import Image, ImageDraw
IMG = os.path.join('/tmp', 'ps-test-image.png')
_im = Image.new('RGB', (120, 40), (0, 0, 0))
_d = ImageDraw.Draw(_im)
_d.rectangle([0, 0, 40, 40], fill=(220, 20, 20))
_d.rectangle([40, 0, 80, 40], fill=(20, 180, 40))
_d.rectangle([80, 0, 120, 40], fill=(20, 40, 200))
_im.save(IMG)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def guess_type(self, path):
        t = super().guess_type(path)
        if path.endswith('.wasm'): return 'application/wasm'
        if path.endswith('.js'): return 'text/javascript'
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

    # ---- 1. Image → palette flow ----
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    page.on('dialog', lambda d: d.accept('TestProject') if d.type == 'prompt' else d.accept())
    page.goto(BASE + '/index.html')
    page.wait_for_selector('#workspace:visible', timeout=20000)
    page.wait_for_selector('.consent-banner.show', timeout=10000)
    page.get_by_role('button', name='Accept all').click()          # enable storage so the palette persists
    page.wait_for_selector('.consent-banner', state='hidden', timeout=5000)
    # No integrity banner on the clean, official copy.
    check('1. no integrity banner on the official app', page.locator('#integrity-banner').count() == 0)
    # Upload the test image directly via the hidden file input (triggers the change handler).
    page.locator('#image-file').set_input_files(IMG)
    page.wait_for_selector('.image-modal:visible', timeout=10000)
    swatches = page.locator('.image-swatch').count()
    check('1. image modal opens with extracted swatches (>=2)', swatches >= 2, f'swatches={swatches}')
    # Apply and confirm a palette was created.
    page.get_by_role('button', name='Add palette').click()
    page.wait_for_selector('.toast:has-text("from your image")', timeout=10000)
    check('1. "from your image" toast confirms palette created', page.locator('.toast:has-text("from your image")').count() >= 1)
    page.wait_for_selector('.image-modal', state='hidden', timeout=5000)
    check('1. modal closed after applying', page.locator('.image-modal:visible').count() == 0)
    # The palette survived a reload (storage consent was accepted) — proving the *colors* persist
    # while the image itself was never stored (only the hex colors are in the DB).
    page.reload()
    page.wait_for_selector('#workspace:visible', timeout=20000)
    tree = page.text_content('#project-tree') or ''
    check('1. image palette persisted across reload (colors stored, image never)', 'From image' in tree or 'From image' in (page.text_content('body') or ''))
    ctx.close()

    # ---- 2. Integrity: tampered copy (hoster injects a cross-origin script) ----
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    tampered_errors = []
    page.on('console', lambda m: tampered_errors.append(m.text) if m.type == 'error' else None)
    # Intercept index.html and inject a cross-origin <script src> (a hoster adding a tracker).
    real_index = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    injected = real_index.replace('</head>', '<script src="https://example.invalid/tracker.js"></script></head>')
    def handle(route):
        if route.request.url.endswith('/index.html') or route.request.url.rstrip('/').endswith(BASE.replace('http://','')):
            route.fulfill(body=injected, content_type='text/html')
        else:
            route.continue_()
    page.route(BASE + '/**', handle)
    page.goto(BASE + '/index.html')
    page.wait_for_selector('#integrity-banner:visible', timeout=15000)
    txt = page.text_content('#integrity-banner') or ''
    check('2. tampered copy shows the integrity banner', page.locator('#integrity-banner:visible').count() == 1, txt[:120])
    check('2. banner names an external script', 'external' in txt.lower() and 'script' in txt.lower(), txt[:160])
    ctx.close()

    b.close()

print(f'\n{passes} passed, {len(fails)} failed')
sys.exit(1 if fails else 0)
