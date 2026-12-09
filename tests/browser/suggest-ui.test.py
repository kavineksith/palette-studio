"""
Real-browser test of the Smart Suggest dialog (Playwright + Chromium).
Run:  python3 tests/browser/suggest-ui.test.py            (needs: pip install playwright && playwright install chromium)
CDN libraries are blocked; the app's SQLite layer is replaced by tests/browser/fake-db.js.
"""
import http.server, socketserver, threading, os, sys, json, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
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
    page = b.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.error: {m.text}') if m.type == 'error' and 'ERR_' not in m.text and 'Failed to load resource' not in m.text and 'sql.js' not in m.text else None)
    def _route(r):
        u = r.request.url
        if not u.startswith(BASE): return r.abort()        # block all external hosts (air-gapped)
        if '/vendor/sql.js/' in u: return r.abort()        # block sql.js so app.js can't boot the real DB; FakeDB replaces it
        return r.continue_()
    page.route('**/*', _route)
    page.goto(BASE + '/index.html')
    page.wait_for_load_state('domcontentloaded')
    page.evaluate("document.getElementById('fatal')?.remove()")      # real app.js can't start without sql.js; we boot the UI ourselves
    page.evaluate("""async () => {
      const { UI } = await import('/js/ui.js');
      const { SuggestManager } = await import('/js/suggest-ui.js');
      const { FakeDB } = await import('/tests/browser/fake-db.js');
      const db = new FakeDB(); const ui = new UI({ db });
      window.__ui = ui; window.__db = db; window.__used = [];
      new SuggestManager({ onUse: p => { window.__used.push(p); ui.applySuggestion(p); }, hasWorkspace: () => ui.hasOpenPalette(), toast: m => ui.toast(m) });
      ui.renderProjects(); ui.renderWorkspace();
    }""")

    print('welcome screen → open dialog')
    check('welcome screen shows Smart suggest card', page.locator('#btn-welcome-suggest').is_visible())
    page.click('#btn-welcome-suggest')
    check('dialog opens', page.locator('#suggest-modal').evaluate('d => d.open'))
    page.wait_for_selector('.sg-card')
    check('empty query still shows 3 ideas', page.locator('.sg-card').count() == 3)
    check('empty query note shown', 'Describe your brand' in page.locator('#sg-notes').inner_text())
    check('example chips rendered', page.locator('#sg-examples .sg-chip').count() >= 6)

    print('typing + understanding')
    page.fill('#sg-query', 'calm fintech for seniors'); page.wait_for_timeout(450)
    tags = page.locator('#sg-understood .sg-tag').all_inner_texts()
    check('understood chips include fintech, calm, mature', all(any(t in x.lower() for x in tags) for t in ['fintech', 'calm', 'mature']), str(tags))
    check('3 cards for the query', page.locator('.sg-card').count() == 3)
    check('score label says "match"', 'match' in page.locator('.sg-score').first.inner_text())
    page.fill('#sg-query', 'luxary fintek'); page.wait_for_timeout(450)
    tags = ' '.join(page.locator('#sg-understood .sg-tag').all_inner_texts()).lower()
    check('typos understood (luxary→luxurious, fintek→fintech)', 'luxurious' in tags and 'fintech' in tags, tags)
    page.fill('#sg-query', 'zzzqqq calm'); page.wait_for_timeout(450)
    check('unknown word reported', 'zzzqqq' in page.locator('#sg-understood').inner_text())
    page.fill('#sg-query', 'calm blue, no red'); page.wait_for_timeout(450)
    check('negated chip styled', page.locator('#sg-understood .sg-tag.neg').count() == 1 and 'not red' in page.locator('#sg-understood .sg-tag.neg').inner_text())

    print('ignore / restore a concept')
    before = page.locator('#sg-understood .sg-tag').count()
    page.locator('#sg-understood .sg-tag:not(.neg) .sg-x').first.click()
    check('ignored chip appears', page.locator('#sg-understood .sg-tag.ignored').count() == 1)
    page.locator('#sg-understood .sg-tag.ignored .sg-x').click()
    check('restore works', page.locator('#sg-understood .sg-tag.ignored').count() == 0 and page.locator('#sg-understood .sg-tag').count() == before)

    print('constraints')
    page.fill('#sg-query', 'modern saas'); page.wait_for_timeout(450)
    page.select_option('#sg-contrast', 'AAA'); page.check('#sg-cvd'); page.select_option('#sg-mode', 'dark')
    page.wait_for_timeout(200)
    badges = page.locator('.sg-badges').all_inner_texts()
    check('every card is dark', all('Dark' in b for b in badges), str(badges))
    check('cards report WCAG AAA (or say relaxed)', all(('WCAG AAA' in b) or ('relaxed' in b) for b in badges), str(badges))
    check('cards color-blind safe (or relaxed)', all(('Color-blind safe' in b) or ('relaxed' in b) for b in badges), str(badges))
    page.select_option('#sg-contrast', 'any'); page.uncheck('#sg-cvd'); page.select_option('#sg-mode', 'any')

    print('brand color')
    page.fill('#sg-brand', '#3366cc'); page.wait_for_timeout(450)
    prim = page.locator('.sg-card').evaluate_all("els => els.map(e => getComputedStyle(e.querySelectorAll('.sg-sw')[2]).backgroundColor)")
    check('primary swatch is the brand color in all cards', all(p == 'rgb(51, 102, 204)' for p in prim), str(prim))
    page.fill('#sg-brand', 'nonsense'); page.wait_for_timeout(450)
    check('invalid brand flagged, no crash', page.locator('#sg-brand').get_attribute('aria-invalid') == 'true' and page.locator('.sg-card').count() == 3)
    page.click('#sg-brand-clear'); page.wait_for_timeout(300)

    print('more ideas + determinism')
    page.fill('#sg-query', 'organic coffee shop'); page.wait_for_timeout(450)
    first = page.locator('.sg-card .sg-title').all_inner_texts()
    sw1 = page.locator('.sg-card').first.locator('.sg-sw').all_inner_texts()
    page.click('#sg-more'); page.wait_for_timeout(200)
    check('page indicator moves', page.locator('#sg-page').inner_text() == 'Ideas 4–6', page.locator('#sg-page').inner_text())
    sw2 = page.locator('.sg-card').first.locator('.sg-sw').all_inner_texts()
    check('next page shows different palettes', sw1 != sw2)
    page.fill('#sg-query', ''); page.fill('#sg-query', 'organic coffee shop'); page.wait_for_timeout(450)
    check('same query → same first palette (deterministic)', page.locator('.sg-card').first.locator('.sg-sw').all_inner_texts() == sw1)

    print('XSS / injection')
    page.fill('#sg-query', '<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>'); page.wait_for_timeout(450)
    check('no script executed', page.evaluate('window.__xss === undefined'))
    check('still shows 3 ideas', page.locator('.sg-card').count() == 3)
    check('query not rendered as HTML', page.locator('#suggest-modal img').count() == 0)

    print('apply: create project (none open)')
    page.fill('#sg-query', 'playful kids education'); page.wait_for_timeout(450)
    check('Replace is disabled when nothing is open', page.locator('.sg-card').first.locator('button:has-text("Replace")').is_disabled())
    chosen = page.locator('.sg-card').first.locator('.sg-sw').all_inner_texts()
    page.locator('.sg-card').first.locator('button:has-text("Create project")').click()
    page.wait_for_timeout(300)
    check('dialog closed after use', not page.locator('#suggest-modal').evaluate('d => d.open'))
    check('workspace visible', page.locator('#workspace').is_visible())
    cols = page.evaluate('window.__ui.getColors()')
    check('palette equals the chosen suggestion', [c.upper().lstrip('#') for c in cols] == chosen, f'{cols} vs {chosen}')
    check('project listed in sidebar', page.locator('#project-tree .project-item').count() == 1)

    print('apply: add / replace / undo')
    page.click('#btn-suggest'); page.wait_for_selector('.sg-card')
    check('query restored from localStorage', page.input_value('#sg-query') == 'playful kids education')
    page.locator('.sg-card').nth(1).locator('button:has-text("Add as new palette")').click(); page.wait_for_timeout(300)
    check('palette tab added', page.locator('#palette-tabs .tab').count() == 2)
    meta = page.evaluate("JSON.parse(window.__db.getPalette(window.__ui.palette.id).meta)")
    check('new palette remembers the query that produced it', meta.get('smart', {}).get('query') == 'playful kids education', str(meta))
    check('new palette is named after the suggestion', ' · ' in page.evaluate('window.__ui.palette.name'), page.evaluate('window.__ui.palette.name'))
    before = page.evaluate('window.__ui.getColors()')
    page.click('#btn-suggest'); page.wait_for_selector('.sg-card')
    page.locator('.sg-card').nth(2).locator('button:has-text("Replace current")').click(); page.wait_for_timeout(300)
    after = page.evaluate('window.__ui.getColors()')
    check('replace changed the colors', before != after)
    page.keyboard.press('Control+z'); page.wait_for_timeout(200)
    check('Ctrl+Z restores previous colors', page.evaluate('window.__ui.getColors()') == before)

    print('keyboard + layout')
    page.click('#btn-suggest'); page.wait_for_selector('.sg-card')
    page.keyboard.press('Escape')
    check('Escape closes the dialog', not page.locator('#suggest-modal').evaluate('d => d.open'))
    page.click('#btn-suggest'); page.wait_for_selector('.sg-card')
    page.fill('#sg-query', 'luxury hotel, dark and elegant'); page.wait_for_timeout(450)
    page.screenshot(path='/tmp/suggest-desktop.png')
    page.set_viewport_size({'width': 390, 'height': 800}); page.wait_for_timeout(200)
    overflow = page.evaluate("() => { const b = document.querySelector('#suggest-modal .modal-body'); return b.scrollWidth - b.clientWidth }")
    check('no horizontal overflow on a phone', overflow <= 1, f'overflow {overflow}px')
    page.screenshot(path='/tmp/suggest-mobile.png')

    real = [e for e in errors if 'Failed to fetch dynamically imported' not in e]
    check('no console/page errors', not real, '\n      '.join(real))
    b.close()

print(f'\n{passes} passed, {len(fails)} failed')
sys.exit(1 if fails else 0)
