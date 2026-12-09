"""
Real-browser integration test of the consent / privacy system (GDPR / CCPA style).

Proves the user-facing guarantees:
  1. First visit shows the consent banner (nothing decided yet).
  2. "Reject all" → ephemeral/anonymous mode (badge + db-status reflect it), banner dismissed.
  3. "Accept all" → persistent mode (badge + db-status reflect it), banner dismissed.
  4. Ephemeral means data is NOT saved: a project created in ephemeral mode is gone after reload.
  5. Persistent means data IS saved: a project created after accepting survives a reload.
  6. The Privacy button reopens the granular dialog anytime.
  7. Revoke wipes everything (incl. the consent record) and re-prompts on the next load.

Each scenario runs in a fresh browser context so localStorage/cookies start clean.
Run:  python3 tests/browser/consent.test.py
"""
import http.server, socketserver, threading, os, sys, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def guess_type(self, path):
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

def fresh_page(browser):
    """A new context + page with localStorage/cookies clean, plus prompt/confirm auto-handling."""
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    # Auto-accept prompt() with 'TestProject' and confirm() with accept.
    page.on('dialog', lambda d: d.accept('TestProject') if d.type == 'prompt' else d.accept())
    return page, ctx

def boot_and_wait_banner(page):
    page.goto(BASE + '/index.html')
    page.wait_for_selector('#workspace:visible', timeout=20000)      # app booted (db init done)
    page.wait_for_selector('.consent-banner.show', timeout=10000)    # banner shown (undecided)

with sync_playwright() as pw:
    b = pw.chromium.launch()

    # ---- Scenario 1: first visit shows the banner; Reject all = ephemeral ----
    page, ctx = fresh_page(b)
    boot_and_wait_banner(page)
    check('1. banner shown on first visit', page.locator('.consent-banner.show').is_visible())
    page.get_by_role('button', name='Reject all').click()
    page.wait_for_selector('.consent-banner', state='hidden', timeout=5000)
    badge = page.text_content('#privacy-mode')
    check('1. reject-all → badge = anonymous', 'Anonymous' in badge, badge)
    check('1. reject-all → db-status = anonymous', 'anonymous' in (page.text_content('#db-status') or ''), page.text_content('#db-status'))
    ctx.close()

    # ---- Scenario 2: ephemeral does NOT persist (project gone after reload) ----
    page, ctx = fresh_page(b)
    boot_and_wait_banner(page)
    page.get_by_role('button', name='Reject all').click()
    page.wait_for_selector('.consent-banner', state='hidden', timeout=5000)
    page.locator('#btn-new-project').click()                          # prompt → 'TestProject'
    tree = page.text_content('#project-tree') or ''
    check('2. project appears after creating it', 'TestProject' in tree, tree[:120])
    page.reload()
    page.wait_for_selector('#workspace:visible', timeout=20000)
    tree2 = page.text_content('#project-tree') or ''
    check('2. ephemeral: project is GONE after reload', 'TestProject' not in tree2, tree2[:120])
    # And no banner re-shows (the essential-only choice was remembered).
    check('2. no re-prompt after reload (choice remembered)', page.locator('.consent-banner.show').count() == 0)
    ctx.close()

    # ---- Scenario 3: persistent DOES save (project survives reload) ----
    page, ctx = fresh_page(b)
    boot_and_wait_banner(page)
    page.get_by_role('button', name='Accept all').click()
    page.wait_for_selector('.consent-banner', state='hidden', timeout=5000)
    badge = page.text_content('#privacy-mode')
    check('3. accept-all → badge = persistent', 'Saving to this browser' in badge, badge)
    page.locator('#btn-new-project').click()                          # prompt → 'TestProject'
    tree = page.text_content('#project-tree') or ''
    check('3. project appears after creating it', 'TestProject' in tree, tree[:120])
    page.reload()
    page.wait_for_selector('#workspace:visible', timeout=20000)
    tree2 = page.text_content('#project-tree') or ''
    check('3. persistent: project SURVIVES reload', 'TestProject' in tree2, tree2[:120])
    ctx.close()

    # ---- Scenario 4: Privacy button reopens the dialog; revoke wipes + re-prompts ----
    page, ctx = fresh_page(b)
    boot_and_wait_banner(page)
    page.get_by_role('button', name='Accept all').click()
    page.wait_for_selector('.consent-banner', state='hidden', timeout=5000)
    page.locator('#btn-privacy').click()
    page.wait_for_selector('.consent-dialog:visible', timeout=5000)
    check('4. Privacy button opens the dialog', page.locator('.consent-dialog:visible').count() == 1)
    # Revoke: triggers a confirm() (auto-accepted) → wipeUserData + reload → banner re-shows.
    page.get_by_role('button', name='Delete all data & withdraw consent').click()
    page.wait_for_selector('.consent-banner.show', timeout=10000)     # after reload, re-prompted
    check('4. revoke wipes the consent record and re-prompts', page.locator('.consent-banner.show').is_visible())
    ctx.close()

    b.close()

print(f'\n{passes} passed, {len(fails)} failed')
sys.exit(1 if fails else 0)
