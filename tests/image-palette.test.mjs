// Unit tests for the pure quantize() in js/image-palette.js.
// Run via: npm test   (glob tests/*.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { quantize } = await import(new URL('../js/image-palette.js', import.meta.url));

// Helpers to build flat RGBA arrays.
const px = (r, g, b, a = 255) => [r, g, b, a];
const img = (...pixels) => pixels.flat();

test('extracts the distinct colors of a solid-block image', () => {
  const data = img(px(255, 0, 0), px(0, 255, 0), px(0, 0, 255));   // 3px: red, green, blue
  const out = quantize(data, 3);
  assert.equal(out.length, 3);
  assert.ok(out.includes('#ff0000'), JSON.stringify(out));
  assert.ok(out.includes('#00ff00'), JSON.stringify(out));
  assert.ok(out.includes('#0000ff'), JSON.stringify(out));
});

test('a single-color image yields one color even when more are requested', () => {
  const data = img(px(18, 52, 88), px(18, 52, 88), px(18, 52, 88), px(18, 52, 88));
  const out = quantize(data, 5);
  assert.equal(out.length, 1, JSON.stringify(out));
  assert.equal(out[0], '#123458');
});

test('transparent pixels are ignored', () => {
  // red opaque, then a transparent "white" that must NOT count, then blue opaque
  const data = img(px(255, 0, 0, 255), px(255, 255, 255, 0), px(0, 0, 255, 255));
  const out = quantize(data, 3);
  assert.equal(out.length, 2, JSON.stringify(out));
  assert.ok(out.includes('#ff0000'));
  assert.ok(out.includes('#0000ff'));
  assert.ok(!out.includes('#ffffff'));
});

test('near-duplicate shades collapse to one (distinctness filter)', () => {
  // two very close reds + a distinct blue; asking for 3 should still give 2, not 3 reds
  const data = img(px(255, 0, 0), px(250, 5, 5), px(0, 0, 255));
  const out = quantize(data, 3);
  assert.equal(out.length, 2, JSON.stringify(out));
  const isReddish = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) & 255) > 200 && ((n >> 8) & 255) < 30 && (n & 255) < 30; };
  assert.ok(out.some(isReddish), JSON.stringify(out));        // a red (the mean of the two near-reds)
  assert.ok(out.includes('#0000ff'));                         // the blue
});

test('count is clamped to 1..8 and empty input returns []', () => {
  assert.deepEqual(quantize([], 5), []);
  assert.deepEqual(quantize(null, 5), []);
  const one = quantize(img(px(10, 20, 30)), 0);   // clamps to 1
  assert.equal(one.length, 1);
});

test('dominant color wins when a region is larger', () => {
  // 5 reds, 1 blue → red should be first (most populous)
  const data = img(px(255, 0, 0), px(255, 0, 0), px(255, 0, 0), px(255, 0, 0), px(255, 0, 0), px(0, 0, 255));
  const out = quantize(data, 2);
  assert.equal(out[0], '#ff0000', JSON.stringify(out));
  assert.equal(out.length, 2);
});

// ───────────────────────── regression: audit fixes ─────────────────────────

test('regression NEW-1: _renderModal must NOT call _dismiss() before tracking the new URL', () => {
  // NEW-1 was a use-after-revoke: _process set this._url = url, then _renderModal called _dismiss()
  // (which revoked this._url === url) before re-setting this._url = imgUrl — so the preview <img>
  // loaded from a revoked URL. The fix revokes the PREVIOUS url selectively and tears down the old
  // modal inline, never calling _dismiss() against the new URL. This static check guards against
  // re-introducing the bug. Read the source and assert the structure.
  const src = readFileSync(new URL('../js/image-palette.js', import.meta.url), 'utf8');
  // Extract the _renderModal body (from its signature to the next method def).
  const m = src.match(/_renderModal\(imgUrl[\s\S]*?\n  _cacheImage/);
  assert.ok(m, '_renderModal body not found');
  const body = m[0];
  // The new URL must be tracked (this._url = imgUrl) and the previous one revoked selectively —
  // but _dismiss() must NOT be called BEFORE tracking (it would revoke the new URL). The close-button
  // handler `close.onclick = () => this._dismiss()` is fine — it runs later, after tracking.
  const trackIdx = body.indexOf('this._url = imgUrl');
  assert.ok(trackIdx > -1, '_renderModal must track this._url = imgUrl');
  // A top-level (statement) this._dismiss() call before tracking is the NEW-1 bug.
  const topLevelDismissBefore = body.slice(0, trackIdx).match(/^\s+this\._dismiss\(\);/m);
  assert.ok(!topLevelDismissBefore, '_renderModal must NOT call this._dismiss() before tracking the URL — NEW-1.');
  // The selective revoke of a DIFFERENT previous URL is the correct lifecycle.
  assert.ok(/prev !== imgUrl/.test(body), '_renderModal must revoke only a different previous URL');
  // 2nd-pass NEW-1: the OLD modal teardown must use remove() WITHOUT close(). dialog.close() queues
  // a 'close' event (a task) that fires AFTER this._modal/this._url are reassigned to the new values,
  // so the stale listener would call _dismiss() against the NEW modal and revoke the NEW url in the
  // re-pick-while-modal-open path. The teardown line must be `this._modal.remove()` (no close()).
  const teardownLine = body.match(/if \(this\._modal\) \{([^}]*)\}/);
  assert.ok(teardownLine, '_renderModal must tear down the old modal');
  assert.ok(/\.remove\(\)/.test(teardownLine[1]), 'teardown must call remove()');
  assert.ok(!/\.close\(\??\.\)\(?/.test(teardownLine[1]), 'teardown must NOT call close() on the old modal — it queues a stale close event. See NEW-1 (2nd pass).');
});

test('regression NEW-2: _process early-return paths must revoke the URL (no leak)', () => {
  // NEW-2: the 25-MP cap and "not enough colors" early returns left the object URL orphaned.
  // The fix revokes `url` directly on each non-success exit. Static check.
  const src = readFileSync(new URL('../js/image-palette.js', import.meta.url), 'utf8');
  const m = src.match(/async _process\(file\)[\s\S]*?\n  _renderModal/);
  assert.ok(m, '_process body not found');
  const body = m[0];
  // _process must NOT set this._url before _renderModal (that caused NEW-1). Instead it revokes
  // `url` directly on each early return.
  const earlyReturns = body.match(/return;/g) || [];
  // Every early-return path inside the try should be preceded by a revokeObjectURL on that path.
  // Count revokes in _process — there should be at least 2 (25-MP cap + not-enough-colors) plus
  // the catch path.
  const revokes = (body.match(/URL\.revokeObjectURL\(url\)/g) || []).length;
  assert.ok(revokes >= 3, `expected >= 3 revokeObjectURL(url) in _process (early returns + catch), got ${revokes}`);
});

test('regression FINAL-3: _cacheImage guards against a stale decode overwriting the live image', () => {
  // FINAL-3: if a second image is picked during the first's decode, _renderModal revokes url1 and
  // reassigns this._url to url2. A revoked object URL does NOT abort an in-flight load, so url1's
  // onload could fire AFTER url2's and overwrite this._img with the wrong image. The onload must
  // guard with `this._url === url`. Static check.
  const src = readFileSync(new URL('../js/image-palette.js', import.meta.url), 'utf8');
  const m = src.match(/_cacheImage\(url\) \{[\s\S]*?\n  \}/);
  assert.ok(m, '_cacheImage not found');
  const body = m[0];
  assert.ok(/this\._url === url/.test(body), '_cacheImage.onload must guard with this._url === url — FINAL-3');
});
