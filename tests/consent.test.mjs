// Unit tests for js/consent.js — the GDPR/CCPA consent layer.
// Run via: npm test   (glob tests/*.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// ---- browser-global shims so consent.js can run under Node ----
function freshLocalStorage() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: k => void m.delete(k),
    _map: m,
  };
}
globalThis.document = { cookie: '', getElementById: () => null };
globalThis.indexedDB = { deleteDatabase: () => ({ onerror: null, onblocked: null }) };

const { ConsentManager } = await import(new URL('../js/consent.js', import.meta.url));

function setup() {
  const ls = freshLocalStorage();
  globalThis.localStorage = ls;
  return { ls, c: new ConsentManager() };
}

test('fresh state is undecided, ephemeral, essential-only by default', () => {
  const { c } = setup();
  c.init();
  assert.equal(c.decided, false);
  assert.equal(c.ephemeral, true);
  assert.equal(c.allows('essential'), true);
  assert.equal(c.allows('preferences'), false);
  assert.equal(c.allows('storage'), false);
});

test('acceptAll marks decided, enables preferences+storage, persists the record', () => {
  const { c, ls } = setup();
  c.init();
  c.acceptAll();
  assert.equal(c.decided, true);
  assert.equal(c.ephemeral, false);
  assert.equal(c.allows('preferences'), true);
  assert.equal(c.allows('storage'), true);
  const raw = ls._map.get('ps-consent');
  assert.ok(raw, 'consent record written to localStorage');
  const rec = JSON.parse(raw);
  assert.equal(rec.categories.storage, true);
  assert.equal(rec.categories.essential, true);   // essential always true in the record too
  assert.ok(rec.ts > 0);
});

test('rejectAll = essential only, ephemeral, but still decided (no re-prompt)', () => {
  const { c } = setup();
  c.init();
  c.rejectAll();
  assert.equal(c.decided, true);
  assert.equal(c.ephemeral, true);
  assert.equal(c.allows('preferences'), false);
  assert.equal(c.allows('storage'), false);
});

test('setCategories is granular', () => {
  const { c } = setup();
  c.init();
  c.setCategories({ storage: true });            // preferences stays off
  assert.equal(c.allows('storage'), true);
  assert.equal(c.allows('preferences'), false);
});

test('record round-trips across instances (a new tab restores the choice)', () => {
  const { c, ls } = setup();
  c.init();
  c.acceptAll();
  // Simulate a new tab: same localStorage, fresh instance.
  const c2 = new ConsentManager();
  c2.init();
  assert.equal(c2.decided, true);
  assert.equal(c2.allows('storage'), true);
  assert.equal(c2.allows('preferences'), true);
});

test('a corrupt record (essential=false) cannot disable essential', () => {
  const { ls } = setup();
  ls._map.set('ps-consent', JSON.stringify({ v: 1, ts: 1, categories: { essential: false, preferences: true, storage: true }, remember: true }));
  const c = new ConsentManager();
  c.init();
  assert.equal(c.allows('essential'), true, 'essential is locked on regardless of the stored record');
});

test('turning storage OFF wipes previously-saved user data (right to erasure)', () => {
  const { c, ls } = setup();
  c.init();
  c.acceptAll();                                  // storage on
  ls._map.set('ps-db', 'AAAA');                   // pretend saved palette data
  ls._map.set('ps-db-ts', '123');
  ls._map.set('ps-last-backup', '2026-01-01');
  c.setCategories({ storage: false });            // withdraw storage → wipe
  assert.equal(ls._map.has('ps-db'), false, 'ps-db wiped');
  assert.equal(ls._map.has('ps-db-ts'), false, 'ps-db-ts wiped');
  assert.equal(ls._map.has('ps-last-backup'), false, 'ps-last-backup wiped');
  assert.equal(ls._map.has('ps-consent'), true, 'consent record kept (so we do not re-prompt)');
});

test('wipeUserData(keepConsent=false) clears the consent record too (full revoke)', () => {
  const { c, ls } = setup();
  c.init();
  c.acceptAll();
  ls._map.set('ps-db', 'AAAA');
  c.wipeUserData({ keepConsent: false });
  assert.equal(ls._map.has('ps-db'), false);
  assert.equal(ls._map.has('ps-consent'), false, 'consent record removed on full revoke');
});

test('onTabClose with remember=false drops the consent record (re-prompt next visit)', () => {
  const { c, ls } = setup();
  c.init();
  c.acceptAll();
  c.setCategories({}, { remember: false });
  assert.equal(c.remember, false);
  c.onTabClose();
  assert.equal(ls._map.has('ps-consent'), false, 'record cleared on tab close when remember is off');
});

test('onTabClose with remember=true keeps the consent record', () => {
  const { c, ls } = setup();
  c.init();
  c.acceptAll();
  c.onTabClose();
  assert.equal(ls._map.has('ps-consent'), true);
});

test('onConsentChange fires with (now, prev) and reflects the transition', () => {
  const { c } = setup();
  c.init();
  let fired = null;
  c.onConsentChange = (now, prev) => { fired = { now, prev }; };
  c.acceptAll();
  assert.ok(fired, 'callback fired');
  assert.equal(fired.prev.storage, false);
  assert.equal(fired.now.storage, true);
});

// ───────────────────────── regression: audit fixes ─────────────────────────

test('regression 2ND-1: #persistNow must await the IDB transaction outcome (oncomplete/onerror/onabort)', () => {
  // 2ND-1: the NEW-3 fix moved onPersistFailure into the IDB .catch, but the .then only called put()
  // and returned without awaiting tx.oncomplete — so a QuotaExceededError during the async commit
  // was not caught (put() returns synchronously; the abort fires later) and the user got silent data
  // loss. The fix wraps the transaction in a promise gated on oncomplete/onerror/onabort. Static check.
  const src = readFileSync(new URL('../js/db.js', import.meta.url), 'utf8');
  const m = src.match(/#persistNow\(\) \{[\s\S]*?\n  \}/);
  assert.ok(m, '#persistNow not found');
  const body = m[0];
  assert.ok(/tx\.oncomplete/.test(body), '#persistNow must await tx.oncomplete — 2ND-1');
  assert.ok(/tx\.onerror/.test(body), '#persistNow must handle tx.onerror — 2ND-1');
  assert.ok(/tx\.onabort/.test(body), '#persistNow must handle tx.onabort — 2ND-1');
  // The .then must RETURN the promise (so the .catch sees the abort), not just attach handlers.
  assert.ok(/return new Promise/.test(body), '#persistNow .then must return the transaction promise — 2ND-1');
});

test('regression 2ND-2: _apply must reflect UI state BEFORE the wipe await (no stale badge window)', () => {
  // 2ND-2: NEW-5 made _apply async with `await wipeUserData` before _dismissBanner/_reflectStatus,
  // but the Save handler doesn't await _apply — so the privacy-mode badge stayed stale for up to 2s
  // on a storage-OFF transition. The fix moves _dismissBanner/_reflectStatus BEFORE the await (the
  // in-memory state is already updated), keeping only onConsentChange gated on the wipe. Static check.
  const src = readFileSync(new URL('../js/consent.js', import.meta.url), 'utf8');
  const m = src.match(/async _apply\(cats[\s\S]*?\n  \}/);
  assert.ok(m, '_apply not found');
  const body = m[0];
  const dismissIdx = body.indexOf('this._dismissBanner()');
  const reflectIdx = body.indexOf('this._reflectStatus()');
  const awaitIdx = body.indexOf('await this.wipeUserData');
  assert.ok(dismissIdx > -1 && reflectIdx > -1 && awaitIdx > -1, '_apply must have all three calls');
  assert.ok(dismissIdx < awaitIdx, '_dismissBanner must run BEFORE the wipe await — 2ND-2');
  assert.ok(reflectIdx < awaitIdx, '_reflectStatus must run BEFORE the wipe await — 2ND-2');
  // onConsentChange stays AFTER the await (so db.persist can't race the delete).
  const changeIdx = body.indexOf('this.onConsentChange?.(');
  assert.ok(changeIdx > awaitIdx, 'onConsentChange must stay AFTER the wipe await (NEW-5 intent)');
});

// ───────────────────────── regression: final-pass findings ─────────────────────────

test('regression FINAL-1: _renderDialog re-syncs checkbox states on re-open', () => {
  // FINAL-1: the Privacy dialog is kept in the DOM after close. On re-open, the `if (this._dialog)`
  // branch must re-sync the checkbox + badge states with the live consent state — otherwise a user
  // who toggles a checkbox then cancels sees their stale toggle on re-open. The re-sync uses a
  // template literal `querySelector([data-cat="${cat}"])` and calls sync(...) per category. Static check.
  const src = readFileSync(new URL('../js/consent.js', import.meta.url), 'utf8');
  const m = src.match(/_renderDialog\(\) \{[\s\S]*?\n    const dlg/);
  assert.ok(m, '_renderDialog not found');
  const reopen = m[0].match(/if \(this\._dialog\) \{([\s\S]*?)\n    \}/);
  assert.ok(reopen, 're-open branch not found');
  const body = reopen[1];
  // The sync() helper uses a template literal, so we check for the three sync() calls + the
  // .checked assignment rather than literal data-cat="storage".
  assert.ok(/sync\(['"]preferences['"]/.test(body), 're-open must sync preferences — FINAL-1');
  assert.ok(/sync\(['"]storage['"]/.test(body), 're-open must sync storage — FINAL-1');
  assert.ok(/sync\(['"]remember['"]/.test(body), 're-open must sync remember — FINAL-1');
  assert.ok(/\.checked\s*=\s*val/.test(body), 'sync must set .checked = val — FINAL-1');
  assert.ok(/data-cat="\$\{cat\}"/.test(body), 'sync must query by data-cat — FINAL-1');
});

test('regression FINAL-2: onTabClose wipes user-data keys in ephemeral mode (cleared on close)', () => {
  // FINAL-2: ps-suggest (the brand/mood query) is gated on 'preferences' in suggest-ui.js, so it
  // would persist across sessions in ephemeral+preferences mode, contradicting the "cleared on
  // close" badge. onTabClose must wipe all USER_DATA_KEYS when ephemeral. Functional test.
  const { c, ls } = setup();
  c.init();
  c.setCategories({ preferences: true });   // storage stays off → ephemeral
  assert.equal(c.ephemeral, true);
  ls._map.set('ps-suggest', 'brand:warm,mood:cozy');
  ls._map.set('ps-db', 'AAAA');
  c.onTabClose();
  assert.equal(ls._map.has('ps-suggest'), false, 'ps-suggest wiped on tab close in ephemeral mode');
  assert.equal(ls._map.has('ps-db'), false, 'ps-db wiped on tab close in ephemeral mode');
});

test('regression FINAL-4: revoke() resets consent state BEFORE the wipe', () => {
  // FINAL-4: revoke() must set consent state to storage:false BEFORE the wipe, so the consent gate
  // (db.#persistNow's `if (!Consent.allows('storage')) return`) blocks writes during the ~2s wipe
  // window. Without this, an edit in the window re-writes the just-deleted data. Static check
  // (avoids the 2s wipe timeout + location.reload).
  const src = readFileSync(new URL('../js/consent.js', import.meta.url), 'utf8');
  const m = src.match(/async revoke\(\) \{[\s\S]*?\n  \}/);
  assert.ok(m, 'revoke not found');
  const body = m[0];
  const resetIdx = body.indexOf('this._state.categories = { essential: true, preferences: false, storage: false }');
  const wipeIdx = body.indexOf('await this.wipeUserData');
  assert.ok(resetIdx > -1, 'revoke must reset consent state — FINAL-4');
  assert.ok(wipeIdx > -1, 'revoke must call wipeUserData');
  assert.ok(resetIdx < wipeIdx, 'revoke must reset state BEFORE the wipe — FINAL-4');
});
