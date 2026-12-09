# Palette Studio — Change Log

## v1.0.0 (2026-12-07) — Production release: independent re-audit & regression hunt

This is the first production-ready release. The hardening pass (below) was
re-audited end-to-end: every one of the 52 defects it fixed was independently verified
against the source, and a fresh regression hunt swept the patched code for new bugs
introduced by the fixes. Eight new regressions were found and fixed before release.
The full suite — 47 unit tests + 61 real-browser tests (Chromium) — is green, with
six new regression tests guarding the fixes.

### Regressions found in the hardening-pass fixes and fixed for v1.0.0

1. **NEW-1 (High) — image→palette preview was blank.** `_renderModal` called `_dismiss()`
   (which revoked `this._url`) before re-tracking the new URL, so the preview `<img>` and
   the cached re-extract image loaded from a revoked blob URL. Rewritten to revoke only the
   *previous* URL selectively and tear down the old modal inline. (`js/image-palette.js`)
2. **NEW-2 (Low) — object-URL leak on early return.** The 25-MP cap and "not enough colors"
   early returns orphaned the blob URL. Each non-success exit now revokes it directly.
3. **NEW-3 / R1 (Medium) — persist-failure detector had an async/sync race.** `idbOk` was set
   inside an async callback but checked synchronously, so it was always false at check time
   and the "both stores failed" guard collapsed to "localStorage failed → warn". Moved the
   decision into the IDB promise's `.catch`. (`js/db.js`)
4. **NEW-4 (Low) — `db.close()` returned `undefined`.** `await this._closeDbHook()` was a
   no-op, so `deleteDatabase` could race the reload. `close()` now returns the promise.
5. **NEW-5 (Low-Medium) — storage-off-via-dialog erasure was fire-and-forget.** `_apply` did
   not `await wipeUserData`. Now async; the dialog-Save path awaits erasure like `revoke()`.
6. **NEW-6 (Low) — temperature label/filter disagreed at exactly ±0.25.** `buildResult`
   hardcoded `0.25` with strict `>` / `<` while `TEMP_RULES` used `>=` / `<=`. Unified on
   the exported `WARM_THRESHOLD` constant with matching strictness. (`js/smart-engine.js`)
7. **NEW-7 (Low-Medium) — persist-fail showed the wrong banner.** Wired to the multi-tab
   "Data changed in another tab" stale-banner. Added a dedicated `#persist-fail-banner`
   ("Storage is full or unavailable — Export your work") with an Export button. (`index.html`, `js/app.js`)
8. **NEW-8 (Low) — Privacy dialog missed `aria-labelledby`.** The one dynamic dialog not
   covered by the a11y pass. Added `id="privacy-title"` + `aria-labelledby`. (`js/consent.js`)

### Second-pass verification (re-audit of the NEW-1..NEW-8 fixes)

A second independent re-audit of the eight fixes above found three residual issues, all
fixed before the v1.0.0 cut. The full suite is now 49 unit + 61 browser tests, all green,
with three new regression tests guarding these fixes.

1. **NEW-1 (re-pick race) — the image-palette re-pick path still revoked the new URL.** The
   inline teardown called `this._modal.close?.()` on the old dialog, which queues a `close`
   event (a task). That event fires *after* `this._modal`/`this._url` are reassigned to the
   new values, so the stale listener tore down the NEW modal and revoked the NEW URL. Fixed:
   the teardown now uses `remove()` alone (no `close()`), which disconnects the old dialog
   without queueing the event. (`js/image-palette.js`)
2. **2ND-1 (Medium) — silent data loss on IDB quota-exceeded.** The NEW-3 `.catch` only
   caught `#idb()` rejection or a synchronous throw — `put()` returns before the transaction
   commits, so an async `QuotaExceededError` abort was never caught and `onPersistFailure`
   never fired. Fixed: the `.then` now returns a promise gated on `tx.oncomplete` /
   `tx.onerror` / `tx.onabort`, so every IDB failure mode reaches the `.catch`. (`js/db.js`)
3. **2ND-2 (Low) — stale privacy-mode badge on storage-OFF.** NEW-5's `await wipeUserData`
   gated `_dismissBanner`/`_reflectStatus`/`onConsentChange`, but the Save handler doesn't
   await `_apply`, so the badge stayed stale for up to 2 s. Fixed: `_dismissBanner` and
   `_reflectStatus` now run BEFORE the await (the in-memory state is already updated);
   `onConsentChange` stays after (so `db.persist()` can't race the delete). (`js/consent.js`)

### Third-pass verification (final broad sweep)

A third and final pass verified the second-pass fixes (all three confirmed correct, zero
third-order regressions) and ran a broad sweep of the whole codebase. The sweep found six
pre-existing issues missed by the prior passes — none introduced by the recent fixes, none
Critical/High. All six are fixed before the v1.0.0 cut, guarded by four new regression tests.

1. **FINAL-1 (Medium) — Privacy dialog showed stale toggles on re-open.** The dialog is kept in
   the DOM after close; the re-open branch called `showModal()` without re-syncing the checkbox
   states. A user who toggled a checkbox then cancelled saw their stale toggle (not the actual
   consent state) next time. Fixed: the re-open branch now re-syncs all three checkboxes + their
   On/Off badges from the live consent state. (`js/consent.js`)
2. **FINAL-2 (Medium) — suggest query persisted in ephemeral mode.** `ps-suggest` (the brand/mood
   query) was gated on `preferences`, not `storage`, so it survived tab close in ephemeral mode —
   contradicting the "cleared on close" badge. Fixed: `onTabClose` now wipes all user-data keys
   when `Consent.ephemeral` is true. (`js/consent.js`)
3. **FINAL-3 (Low) — stale image decode could overwrite the live image.** `_cacheImage.onload`
   set `this._img` unconditionally; a revoked object URL does not abort an in-flight load, so a
   second pick during the first's decode could let the stale `onload` overwrite the new image.
   Fixed: the `onload` now guards with `if (this._url === url)`. (`js/image-palette.js`)
4. **FINAL-4 (Medium) — revoke() could re-write deleted data during the wipe window.** `revoke()`
   did not reset the consent state before the wipe, so `Consent.allows('storage')` stayed true for
   ~2 s and an edit in that window re-wrote the just-deleted `ps-db` / re-opened an IDB behind the
   in-flight `deleteDatabase`. Fixed: `revoke()` now sets `storage:false` before the wipe, so the
   consent gate blocks writes during the window. (`js/consent.js`)
5. **FINAL-5 (Low) — `icon.svg` precached but unused.** Added an SVG favicon `<link>` to
   `index.html` so the precached asset is actually served (SVG favicons are smaller and scale).
   (`index.html`)
6. **FINAL-6 (Low) — manifest `id` was an absolute path.** `"id": "/"` is outside `scope` if the
   app is hosted at a sub-path. Fixed: `"id": "./"` (relative, matches `scope`). (`manifest.json`)

### Residual documentation closed

- **S2** — inline-script detection gap explicitly documented in `js/integrity.js` (gated on the
  S6 nonce-based CSP hardening, tracked for a later pass; `connect-src 'self'` is the backstop).
- **S3** — the inaccurate "runs before anything else" comment in `js/app.js` corrected; the
  module-order residual is now explicitly documented.
- **S7** — the html2canvas user-data-access concern explicitly marked "reviewed, not a defect"
  in `js/export-image.js`.
- **T2** — manifest `id`, `lang`, `dir`, `display_override` **added** (was deferred; trivial,
  closed for v1.0). (`manifest.json`)
- **T3** — the Font-Awesome `.ttf` fallback URLs (non-fetched under the strict CSP) documented
  as "reviewed, not a defect" in `scripts/vendor_offline.py`.

### Verification

- **53 / 53** unit tests pass (`node --test tests/*.test.mjs`) — 41 original + 12 regression
  tests (F1 tetradic, F9 random range, F11 temp thresholds, NEW-1 URL lifecycle + teardown,
  NEW-2 leak, NEW-6 warmth consistency, 2ND-1 IDB transaction await, 2ND-2 UI-before-await
  ordering, FINAL-1 dialog re-sync, FINAL-2 ephemeral wipe, FINAL-3 stale-decode guard,
  FINAL-4 revoke-before-wipe). Verified across three independent re-audit passes.
- **61 / 61** browser tests pass against real Chromium (5 offline, 11 consent, 38 suggest-ui,
  7 image-integrity).
- `dbtest.mjs` skips gracefully when the sql.js devDependency is not installed.
- JS syntax clean on all 19 modules + sw.js; JSON valid; Python parses.

### Outstanding (tracked for v1.1, none block v1.0)

- **S6** — CSP still allows `script-src 'unsafe-inline'` (nonce-based CSP is the highest-value
  hardening item; it also closes S2/S3).
- **S11** — the localStorage DB mirror (crash-safety net) is consent-gated and documented but
  not encrypted; defense-in-depth would encrypt it or move to OPFS.

---

## Source audit & hardening pass

This release is a deep source audit and hardening pass. Every file was read and
cross-checked; fixes were verified against the real SQLite engine (sql.js), the
24-test engine suite, and the 38-check real-browser UI suite. Nothing was trusted
to the test suite alone — the database layer had never been run against a real
engine before, and now has a dedicated 50-check smoke test.


## Critical (the app would crash or silently misbehave)

1. **60·30·10 button crashed** — `UI.apply603010()` called `ColorEngine.apply603010()`,
   which did not exist, so clicking the toolbar button threw `TypeError` and the palette
   was never reordered. Implemented the method in `color-engine.js`: it picks a calm
   dominant (low saturation, mid luminance), the most saturated accent, and the next most
   saturated secondary, then keeps the rest in order. Index-based and deterministic, so
   duplicate colors and ties are handled safely. (`js/color-engine.js`, `js/ui.js:367`)

2. **`ColorEngine.theme()` silently turned a bad brand color black** — a non-hex `primary`
   was fed straight into `hexToHsl`, which falls back to `#000000`. Now `primary` and
   `accent` are normalized first; an invalid value is dropped (treated as "not set")
   instead of becoming black. (`js/color-engine.js`)

## Data integrity (SQLite / import / merge — the untested layer)

3. **`mergeBackup` accepted untrusted data as-is** — unchecked types, unbounded sizes,
   and unvalidated `uuid` / date strings were stored verbatim. Rewritten so every field
   from an imported backup is validated and bounded before it touches SQLite:
   - **uuids** must match RFC-4122 v4, else a fresh one is generated (a malformed uuid can
     no longer collide with or shadow a real record);
   - **dates** must parse, else the current time is used — so a garbage `updated_at` can
     never win the recency comparison and overwrite newer local data;
   - **names** are bounded (project/palette 120, label 60, color name 40 chars);
   - **colors** are normalized to `#rrggbb`; **meta** is a bounded plain object (≤200 KB);
   - **record counts are capped** (5000 projects, 2000 palettes/project, 500 color names,
     500 labels) so a hostile or runaway file cannot hang the merge;
   - the whole merge still runs inside one transaction → all-or-nothing, atomic.
   (`js/db.js`)

4. **A corrupted IndexedDB blob bricked the app** — `new SQL.Database(saved)` was outside
   any try/catch, so an unreadable stored database threw during `init()` and showed the
   fatal banner with no recovery. Now wrapped: a corrupted blob is logged and the app
   starts fresh (the user can re-import a backup). (`js/db.js`)

5. **`duplicatePalette` was not atomic** — a color-name or label copy failing mid-way left
   a half-duplicated palette. Now wrapped in one transaction. (`js/db.js`)

6. **Unbounded writes elsewhere** — `createProject`, `createPalette`, `renamePalette`,
   `renameProject`, `updatePaletteMeta`, `createLabel`, `setColorName` now bound their
   string arguments and normalize colors/meta, so neither the UI nor an import can store
   runaway values. Palette color lists are capped at 64 entries. (`js/db.js`)

## Engine robustness (Smart Suggest)

7. **`analyzePalette` could emit NaN on a short palette** — it destructured exactly 5
   colors; a malformed/short palette produced undefined values and downstream NaN metrics.
   Now each role is normalized with a sensible default, so any input yields finite metrics.
   (`js/smart-engine.js`)

8. **`suggest` could return fewer results than requested** — the safety net only fired when
   *zero* palettes passed, so a pathological constraint set could return 1–2 results
   instead of the asked-for page. The net now tops the result list up to the requested
   `limit` with diverse, always-readable fallback palettes (deterministic, with a hard
   iteration cap). (`js/smart-engine.js`)

## UI / UX defects

9. **Workspace subtitle was patched with a fragile regex** — `saveColors` did
   `textContent.replace(/· \d+ colors/, …)`, which silently no-op'd if the format ever
   drifted or the palette name contained that substring. Replaced with a `#setSubtitle()`
   helper that rebuilds the line from live data; called from both `renderWorkspace` and
   `saveColors`. (`js/ui.js`)

10. **`#miniStrip` rendered raw stored colors into a `style` attribute** — a stray
    non-hex value could break the attribute. Now each color is normalized first.
    (`js/ui.js`)

11. **PNG export could crash on a tainted canvas** — `URL.createObjectURL(null)` throws.
    Added a null-blob guard and a try/catch around `html2canvas` with a user-facing
    message. (`js/export-image.js`)

12. **Gradient builder crashed on a malformed stored gradient** — `open()` called
    `g.stops.map(…)` without checking `stops` was a non-empty array; old/corrupt meta
    threw. Now a gradient is only restored when it is structurally valid (valid type,
    ≥2 stops, every stop a valid hex + finite position); otherwise it falls back to
    defaults. Positions are clamped 0–100. (`js/gradient.js`)

13. **Import had no size guard** — a huge file would hang the tab. Added a 50 MB cap and a
    clear "not a Palette Studio backup" error when the JSON lacks the app marker.
    (`js/app.js`)

## Accessibility / layout

14. **Muted text contrast sat right at the WCAG AA line** — light `--c-muted` was `#64748b`
    (4.55:1 on the background, a hair above the 4.5 threshold) and dark was `#94a3b8`.
    Bumped to `#475569` (light, AAA on bg+surface) and `#a3aec0` (dark, comfortably AA+
    on both bg and surface) so secondary text is solidly legible in both themes.
    (`css/app.css`)

15. **Analysis grid could overflow on very narrow phones** — `minmax(300px, 1fr)` forced a
    300 px column even when the viewport content was narrower. Changed to
    `minmax(min(100%, 260px), 1fr)` so it never overflows and still uses the full width.
    (`css/app.css`)

## Service worker

16. **Cache bumped to `palette-studio-v3-6`** — required because cached JS/CSS changed;
    without the bump, returning offline users would keep running the old, buggy files.
    Also added `icons/icon.svg` to the precache list. (`sw.js`)

## Second-pass audit (whole-file re-read)

Every source file was read completely a second time (the first pass had skimmed parts of
`color-engine.js`, the matching/solver core of `smart-engine.js`, all of `ui.js`'s render
methods, `index.html`'s modals, and `app.css`). Five more defects surfaced:

17. **Deleting the active project dumped the user on the empty "welcome" screen even when
    other projects existed.** `ui.js` set `projectId = null` and `renderWorkspace()` then
    showed the empty state regardless of remaining projects. Now it auto-selects the first
    remaining project (by position) and only falls through to the welcome screen when the
    list is truly empty. The same fall-back was added to `refresh()` (used after import/merge).
    (`js/ui.js`)

18. **`getColors()` returned raw stored colors without normalizing.** Every write path
    normalizes, so this was safe in practice — but a corrupt, legacy, or hand-edited database
    could feed a non-`#rrggbb` value into a `style` attribute, the native color picker, or a
    color-name lookup. Normalization now happens at this single chokepoint, hardening every
    consumer (`renderPalette`, `renderBalance`, `renderCvd`, `renderAnalysis`, `#namedColors`,
    `apply603010`, `harmonize`, the picker). (`js/ui.js`)

19. **Input `maxlength` did not match the database caps.** The custom-color-name input capped
    at 24 chars while the DB allows 40; the new-label input capped at 40 while the DB allows 60;
    the wizard brand-color input was unbounded. Aligned all three to their DB caps (40, 60, 120).
    (`index.html`, `js/ui.js`)

20. **Undo/redo fired while a modal dialog was open.** Pressing Ctrl+Z while focus sat on a
    button inside the Suggest / Gradient / Labels / Code / Wizard dialog undid the palette
    behind the modal — surprising and potentially destructive. The shortcut now no-ops while
    any `<dialog>` is open. (`js/ui.js`)

21. **Color-picker preview desynced on revert.** Dragging the native picker live-previews the
    swatch, but if the picker was then closed without a real change the swatch kept showing the
    dragged color until the next re-render. The preview is now reverted to the stored color in
    that case. (`js/ui.js`)

## Third-pass audit (three parallel lenses over the whole codebase)

Every source file was read a third time, then three independent read-only audits ran in parallel —
numerical/math edge cases, async/service-worker/event-lifecycle races, and keyboard/focus gaps.
None of the defects below are reachable by the existing test suite.

### Data integrity

22. **The last edit could be lost on a rapid tab close.** `#persistNow()` queued the IndexedDB
    write inside a `.then()` microtask; on an abrupt `pagehide` (especially Safari/mobile) that
    transaction can be aborted before it commits, so the just-made change never lands. A
    **synchronous localStorage mirror** (base64 of the SQLite blob + a timestamp) is now written
    on every persist. `#load()` reads both stores and prefers whichever timestamp is newer — since
    the localStorage write is synchronous it is always at least as fresh as IDB, so a survived
    close recovers the data; a normal co-written pair (equal timestamps) keeps IDB canonical.
    (`js/db.js`)

### Color math (silent corruption)

23. **An all-gray palette (or a gray brand/primary color) produced red-tinted neutrals.**
    `hexToHsl` returns `h = 0` for any achromatic color (it skips the hue math when `max === min`),
    and every consumer treated that `0` as a real red hue. Fixed in four places: `assignRoles`
    (no-neutral branch and text fallback now use saturation 0 / a cool-neutral fallback hue when
    the palette is achromatic), `theme` (an achromatic primary uses hue 220 instead of 0), and
    `harmonize` (a gray base is routed through `monochrome` so it can't emit meaningless red
    extras). Verified with a dedicated check that an all-gray palette yields neutral surfaces and
    that colored primaries are unaffected. (`js/color-engine.js`)

### Offline / PWA

24. **A new service worker activated but the page kept running the old code.** `sw.js` calls
    `skipWaiting()` + `clients.claim()`, so a new version takes over immediately — but `app.js`
    never listened for `controllerchange`, leaving the user on stale code for the whole session.
    A guarded `controllerchange → reload` listener is now wired (it fires only when a controller
    was already present, so the very first install does not trigger a pointless reload).
    (`js/app.js`)

25. **A same-origin 5xx was served instead of falling back to cache.** The network-first handler
    returned the response as long as `fetch` didn't throw, so a transient 500/502 reached the user
    even when a valid cached copy existed. A non-ok response now throws into the existing
    cache-fallback path. (`sw.js`)

26. **Re-importing the same file during a slow read was silently ignored.** `importInput.value`
    was reset only at the end of the async handler, so re-selecting the same file mid-read did not
    fire `change`. The input is now reset immediately after the file is captured. (`js/app.js`)

### Keyboard / focus / screen-reader

27. **The project list advertised `role="tree"` but had no arrow-key navigation**, and every
    `treeitem` plus its nested delete button was independently tabbable (roughly doubling the Tab
    order). The roles are now `list` / `listitem`, which matches the actual Tab + Enter behaviour.
    (`index.html`, `js/ui.js`)

28. **Focus stranded on `<body>` after creating a project from the welcome screen** (via Smart
    Suggest, the Design Wizard, a template, or New Project). The modal restored focus to its
    trigger inside `#empty-state`, which was then hidden by the workspace swap. `selectProject`
    now accepts a `focus` flag (passed by those entry points) that moves focus to the Add Color
    button after the workspace renders. (`js/ui.js`, `js/app.js`)

29. **Focus was lost when clicking the × / restore / replace-token buttons in the Suggest
    "understood" row** — `run()` rebuilt the region and destroyed the button that had focus.
    Those handlers now return focus to the query field. (`js/suggest-ui.js`)

30. **The search dropdown stayed open when the user Tabbed away.** Only an outside `mousedown` or
    Escape closed it. A `blur` handler now closes it (option rows `preventDefault` on mousedown, so
    clicking an option never blurs first). (`js/search.js`)

31. **Three `aria-live="polite"` regions were wiped and rebuilt on every keystroke**, re-announcing
    the full result cards and understood chips to screen-reader users each time. The two rebuilt
    regions (`#sg-results`, `#sg-understood`) are no longer live regions (their content stays in
    the accessibility tree and operable); `#sg-notes` remains the single concise status source.
    (`index.html`)

### Hardening

32. **`#saveMeta` could throw if invoked with no open palette** (e.g. a gradient action racing a
    palette deletion). Now a no-op guard. (`js/ui.js`)

33. **Service-worker cache bumped to `palette-studio-v3-7`** — required because JS/CSS/HTML
    changed; without the bump, returning offline users would keep running the old files.
    (`sw.js`)

## Fourth-pass audit (four parallel lenses: fidelity, input-validation, multi-tab, CSS/security)

Every file was read again, then four read-only audits ran in parallel. The headline finding was a
**critical multi-tab data-loss bug** inherent to any offline app that holds an in-memory copy of a
shared store. None of these are reachable by the prior test suite; all now have dedicated tests.

### Data integrity

34. **CRITICAL — a second tab silently deleted the first tab's work.** Each tab holds its own
    in-memory sql.js snapshot loaded at startup; the two tabs share IndexedDB + a localStorage
    mirror. When the stale tab made any edit, `#persistNow` exported that tab's *whole* in-memory
    DB (lacking the other tab's work) over both stores — permanently deleting it. Fixed with a
    `storage`-event listener plus a timestamp guard in `#persistNow`: if the shared mirror is
    newer than this tab last saw, the write is **refused** and a non-dismissable "Data changed in
    another tab — reload" banner is shown. A non-stale tab still writes normally. Verified by a
    dedicated multi-tab test. (`js/db.js`, `js/app.js`, `index.html`, `css/app.css`)

35. **The color picker reverted a just-edited custom name.** The picker's `onchange` read the name
    from a map captured at render time, which went stale after an inline name edit — so picking a
    new color migrated the *old* name and silently dropped the user's edit. It now reads the live
    input value. (`js/ui.js`)

36. **Undo of a picker change orphaned the migrated name.** The undo stack snapshotted only the
    color array, so restoring the old colors left the name stranded on a hex no longer in the
    palette. Undo/redo now snapshot **colors and names together** (`#snapshot` → `{colors, names}`)
    and `#restore` rewrites both via a new atomic `replaceColorNames`. (`js/ui.js`, `js/db.js`)

37. **`refresh()` after import didn't clear the undo stack**, so Ctrl+Z silently reverted the
    just-imported palette to its pre-import state. `refresh()` now clears undo and re-selects the
    current (or first) palette so merged changes actually show. (`js/ui.js`)

38. **Color-name and label-only edits never propagated via `mergeBackup`.** `setColorName`,
    `assignLabel`, and `unassignLabel` didn't bump `palettes.updated_at`, so the merge's
    `newer()` check saw no change and skipped the name/label replacement block. Each now bumps
    `updated_at` — but only when a row actually changed (via `getRowsModified()`), so a no-op
    touch isn't falsely marked newer. (`js/db.js`)

39. **`mergeBackup` could leave two projects sharing a `position`** when only a subset of
    projects were "newer" in the import, silently reordering the sidebar. Positions are now
    re-sequenced contiguously after every merge. (`js/db.js`)

40. **`#saveMeta` diverged from the DB past the 200 KB meta cap.** `updatePaletteMeta` stored the
    cleaned meta (which becomes `{}` over the cap) but the in-memory row kept the full object, so
    a reload silently lost the gradient/roles. `updatePaletteMeta` now returns the cleaned string
    and `#saveMeta` assigns it, keeping the two in lockstep. (`js/db.js`, `js/ui.js`)

41. **The 65th color was silently dropped on reload.** `addColor` had no limit; `updatePalette`
    sliced to 64 in the DB while the UI kept all 65. A `MAX_COLORS = 64` constant is now enforced
    at entry with a toast. (`js/ui.js`, `js/db.js`)

### Crash / hardening

42. **`gradientToCSS` crashed on a `null` stop element**, aborting the whole workspace render for
    any palette whose `meta.gradient` had a corrupt stop array (reachable via a crafted import,
    since `cleanMeta` bounds length but not structure). Stops are now filtered before mapping.
    (`js/gradient.js`)

43. **`selectPalette` accepted a stale or wrong-project palette id** (e.g. a search hit for a
    project that's no longer open). It now validates `project_id` before selecting. (`js/ui.js`)

### CSS / visual

44. **The palette-tabs row overflowed at narrow viewports** — `.tabs` had `overflow-x: auto` but
    no `flex: 1 / min-width: 0`, so 6+ palettes pushed the action buttons off-screen. (`css/app.css`)

45. **The workspace title didn't truncate**, so a long project name caused horizontal page scroll.
    The span is now `.truncate` with `min-width: 0; flex: 1 1 auto`. (`index.html`, `css/app.css`)

46. **A long label name clipped its own delete button** in the Labels modal. The name span
    truncates and the row shrinks correctly now. (`js/labels.js`, `css/app.css`)

47. **Six dead CSS rules** (`.search-overlay`, `.search-panel`, `.search-results`, …) left over
    from an earlier full-screen search design were removed. (`css/app.css`)

### Security

48. **No Content-Security-Policy.** A CSP meta tag was added that allows only the app's own
    origin plus the exact CDN hosts it uses (jsDelivr, cdnjs, Google Fonts) for scripts/styles/
    fonts/wasm, with `object-src 'none'` and `base-uri 'self'`. Every user string was already
    escaped (`esc()`) and every color normalized, so this closes the residual hardening gap. The
    browser test confirms no CSP violations. (`index.html`)

49. **Service-worker cache bumped to `palette-studio-v3-8`** for the JS/CSS/HTML changes above.
    (`sw.js`)

### GitHub publishing

50. **Repository metadata + docs.** Added `README.md` (features, clone & run, architecture, data &
    privacy, testing, PWA, accessibility, limitations, disclaimer, license), `LICENSE` (MIT),
    `DISCLAIMER.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `.gitignore`; polished `package.json`
    (v1.0.0, MIT license, repository/bugs/keywords, `engines`, `test:db` + `test:browser` scripts,
    `sql.js` devDependency); and made the real-DB test portable inside the repo (`tests/dbtest.mjs`
    resolves `sql.js` from the project's own `node_modules`).

## Fifth-pass audit: fully air-gapped vendoring

Prompted by the question "how do I use this as a totally offline tool?" The fourth pass still loaded
sql.js, SortableJS, html2canvas, Font Awesome, and Google Fonts from public CDNs on first load (the
service worker cached them *after* that). On a machine that has never been online, the first load
failed. Every one of those assets is now **vendored locally** under `vendor/`, so the app makes zero
network requests beyond its own static server — and this surfaced one more real CSP bug along the way.

51. **Vendored every CDN asset.** `vendor/sql.js/` (glue + wasm), `vendor/sortablejs/`,
    `vendor/html2canvas/`, `vendor/font-awesome/` (CSS + 3 webfonts), `vendor/fonts/` (Inter +
    JetBrains Mono — 13 woff2 files). A download script (`scripts/vendor_offline.py`) fetches each
    asset to an isolated `/tmp/vendor-dl/`, verifies magic bytes (wasm `\0asm`, woff2 `wOF2`, JS
    tokens) before copying, and rewrites the Google Fonts CSS to point at the local woff2 files.
    (`vendor/`)

52. **Rewired every reference to the local copies.** `index.html` links `vendor/...` for all
    stylesheets and scripts; `js/db.js` `locateFile` points at `vendor/sql.js/sql-wasm.wasm`;
    `sw.js` precaches the vendor tree in `LOCAL` and the cross-origin `REMOTE` CDN list + its
    opaque-response fetch block were deleted (the fetch handler is now same-origin only).

53. **CRITICAL — the CSP blocked sql.js' WebAssembly compile.** The fourth-pass CSP allowed
    `'unsafe-inline'` but not WebAssembly; sql.js compiles its wasm, which CSP rejects without
    `wasm-unsafe-eval`. The browser test missed this because it swaps in a FakeDB (so `initSqlJs` was
    never called) — and before vendoring, the test's route handler aborted the *CDN* sql.js request,
    masking it doubly. Fixed by adding `'wasm-unsafe-eval'` to `script-src`. This scopes the
    relaxation to WebAssembly only — it does **not** enable JS `eval`, so the XSS surface is
    unchanged (every user string is still escaped). The suggest-ui test now blocks
    `vendor/sql.js/` so it keeps using FakeDB, and a new `tests/browser/offline.test.py` boots the
    **real** app (no FakeDB) and proves the wasm compiles end-to-end. (`index.html`)

54. **New air-gapped proof test.** `tests/browser/offline.test.py` loads the real app from a local
    server and asserts: (a) it boots end-to-end (`db-status` = "SQLite ready", workspace visible —
    the vendored wasm compiled), (b) **zero requests leave the local server** (no jsDelivr / cdnjs /
    Google Fonts), and (c) no page/console errors. This is the test the prior suite structurally
    could not provide. (`tests/browser/offline.test.py`)

55. **Service-worker cache bumped to `palette-studio-v3-9`** for the vendored asset set + CSP.
    (`sw.js`)

## Sixth-pass audit: consent, privacy & compliance (GDPR / CCPA / ePrivacy)

Prompted by the request to add cookie/third-party consent (accept/reject/revoke), an anonymous mode
that clears all data on tab close, and full multi-region compliance. The app already had no server
and no tracking, so this pass layered an explicit, opt-in, granular, revocable consent system over
every storage point — and surfaced one more defect along the way (an ungated preference write).

56. **New `js/consent.js` — a GDPR/CCPA-style consent manager.** Three categories: Essential
    (locked on — the consent record + in-memory operation + vendored libs), Preferences (theme cookie,
    dismissed tips, last suggest query), Persistent storage (IndexedDB + mirror). All non-essential
    categories are **off by default** (opt-in, never opt-out). The record (`ps-consent`) stores the
    choice + timestamp; `essential` is forced true on load so a corrupt/edited record can't brick the
    app. Accept-all / Essential-only / granular / revoke flows; "Remember my choice" can be turned off
    so even the consent record is cleared on close (re-prompts next visit). (`js/consent.js`)

57. **Every storage point is now consent-gated.** `db.js` `#load` returns null (fresh in-memory) and
    `#persistNow` returns early when storage is off — so in ephemeral mode **nothing is ever written**,
    meaning there is nothing to wipe on tab close (the data simply dies with the tab; no unreliable
    async IDB delete on unload). `ui.js` gates the theme cookie + `ps-tips-dismissed`; `app.js` gates
    `ps-last-backup` and `navigator.storage.persist()` (must not request persistence in anonymous
    mode); `suggest-ui.js` gates `ps-suggest`. The consent record is the only ungated store (it IS
    the consent, legally necessary). (`js/db.js`, `js/ui.js`, `js/app.js`, `js/suggest-ui.js`)

58. **DEFECT — `suggest-ui.js` persisted the last query without consent.** Found during the storage
    audit: `#save()` wrote `ps-suggest` to localStorage unconditionally. Gated on
    `Consent.allows('preferences')` and added `ps-suggest` to the wipe list. (`js/suggest-ui.js`,
    `js/consent.js`)

59. **Anonymous/ephemeral mode + right to erasure.** Reject = ephemeral (data in memory only, cleared
    on close). Revoke (Privacy dialog → "Delete all data & withdraw consent", with a confirm) wipes
    every user-data localStorage key, the theme cookie, deletes the IndexedDB database, and clears the
    consent record, then reloads to re-prompt. Because revoke clears the consent record → ephemeral
    mode → `db.#load` never opens IDB, the IDB-delete/connection race is moot (no data leak). Turning
    storage off mid-session wipes saved data immediately. (`js/consent.js`, `js/app.js`)

60. **UI: consent banner + Privacy dialog + mode badge.** A non-blocking slide-in banner on first
    visit (Accept all / Essential only / Choices…). A native `<dialog>` settings panel with granular
    toggles + "Remember my choice" + Save + revoke. A sidebar footer Privacy button (always visible)
    reopens it. A `#privacy-mode` badge ("Anonymous · cleared on close" / "Saving to this browser")
    keeps the user aware of whether their work persists. `app.js` reacts to consent changes
    (`onConsentChange`): granting storage mid-session persists the current in-memory DB so the user
    keeps what they built. (`index.html`, `css/app.css`, `js/consent.js`, `js/app.js`)

61. **Compliance documentation.** Added `PRIVACY.md` (full notice: categories, legal bases, rights,
    retention, cookies, third parties), `SECURITY.md` (threat model + CSP + XSS/import hardening +
    reporting), and `COMPLIANCE.md` (regime-by-regime mapping: GDPR, ePrivacy, UK GDPR/PECR,
    CCPA/CPRA, other US state laws, LGPD, PIPEDA, AU/NZ/ZA/JP/SG, children). Updated `README.md`
    (Consent & privacy section + architecture tree + test list), `DISCLAIMER.md` (consent +
    "not legal advice"), `package.json` (v1.0.0, `test:consent` script, gdpr/ccpa/consent keywords).

62. **Two new consent test suites.** `tests/consent.test.mjs` (11 node:test checks: opt-in default,
    granular categories, record round-trip, essential-locked, wipe-on-withdraw, revoke clears the
    record, `onConsentChange` fires). `tests/browser/consent.test.py` (11 Playwright checks: banner
    shows on first visit, Essential-only = ephemeral **(project gone after reload)**, Accept-all =
    persistent **(project survives reload)**, Privacy dialog opens, revoke wipes + re-prompts). The
    ephemeral-vs-persistent persistence proof is the test the prior suite structurally could not
    provide. `dbtest.mjs` grants storage consent so the real persistence path is still exercised.

63. **Service-worker cache bumped to `palette-studio-v4-0`** and `js/consent.js` added to the
    precache list. (`sw.js`)

## Seventh-pass audit: image handling & public-hosting defense

Prompted by the concern that (a) anyone hosting the app publicly becomes a controller and could
tamper with it, and (b) image-based color picking needs the same storage/use/management discipline as
the rest of the app. The app had no image-input feature, so this pass adds one — fully local — plus a
runtime integrity self-check that detects a tampered public copy, and a HOSTING guide.

64. **New `js/image-palette.js` — image → palette, fully local.** `quantize()` is a pure 4-bit
    frequency-bucket algorithm with a min-distance distinctness filter (no near-duplicate shades);
    `extractFromImage()` draws the decoded image to a 240px-scaled offscreen canvas and samples
    pixels; `ImagePaletteManager` owns the hidden file input + a preview modal + the object-URL
    lifecycle. The image is **never uploaded** (CSP `connect-src 'self'` would block it) and **never
    stored** — the object URL is revoked when the modal closes; only the extracted hex colors leave the
    feature, and they become an ordinary palette stored per the user's storage consent (ephemeral if
    Essential-only). 20 MB size cap; palette meta records only `{ source: 'image' }` (no image data,
    not even a thumbnail). (`js/image-palette.js`, `js/ui.js` `applyImageColors`, `js/app.js`,
    `index.html`, `css/app.css`)

65. **DEFECT — the image change handler cleared the file before reading it.** Caught while wiring the
    test: `input.value = ''` ran *before* `e.target.files?.[0]`, discarding the file. Reordered to
    read the File reference first, then clear (mirrors the JSON-import handler). (`js/image-palette.js`)

66. **New `js/integrity.js` — runtime integrity self-check (public-hosting defense).** At boot it
    verifies three invariants of the unmodified app: a secure context (HTTPS/localhost), **no
    cross-origin** script/stylesheet/icon/manifest/font (everything is vendored same-origin), and the
    strict CSP `<meta>` with `default-src 'self'`. If any fails, a red `role="alert"` banner warns the
    user the copy may track them, dismissable only via an explicit "I understand the risk — continue"
    (not a casual click). Combined with the service-worker cache (which serves the official assets
    after install) this protects the common case of a hoster who injects a `<script src="https://…">`
    or strips the CSP. It is not bulletproof (a hoster who edits the JS can remove it), but it raises
    the bar and lets an attentive user detect tampering. (`js/integrity.js`, `js/app.js`, `css/app.css`)

67. **`HOSTING.md` — public-hosting guide.** Documents the core risk (the hoster controls the served
    bytes), the three defense layers (strict CSP, integrity self-check, SW cache), what a deployer
    MUST do (serve as-is over HTTPS, keep the CSP meta, no script injection, keep `vendor/` vendored,
    don't strip consent/integrity), what changes legally (the deployer becomes a controller; server
    access logs are their responsibility; a layered notice is required), recommended static-hosting
    patterns, an explicit "what NOT to do" list, and how to verify a deployment with the browser suite.
    (`HOSTING.md`)

68. **Doc updates for images + public hosting.** `PRIVACY.md` gains an "Images (color extraction)"
    section (decoded in-browser, never stored, object URL revoked, no thumbnails, 20 MB cap).
    `COMPLIANCE.md` gains a "Public hosting (the deployer becomes a controller)" section + the new
    test rows. `SECURITY.md` gains a "Runtime integrity self-check" subsection. `README.md` adds the
    image + integrity feature bullets, the two modules to the architecture tree, the `test:image`
    suite, and the HOSTING.md link. `DISCLAIMER.md` adds image-handling and public-hosting notes.

69. **Two new test suites.** `tests/image-palette.test.mjs` (6 node:test checks: distinct colors
    extracted, single-color collapses to one, transparent pixels ignored, near-duplicates collapse,
    count clamped, dominant color wins). `tests/browser/image-integrity.test.py` (7 Playwright checks:
    image→palette modal+swatches+apply+persist-across-reload, **no integrity banner on the official
    app**, and **banner appears + names the external script** when a cross-origin `<script>` is
    injected to simulate a tampered host). (`tests/image-palette.test.mjs`,
    `tests/browser/image-integrity.test.py`)

70. **Service-worker cache bumped to `palette-studio-v4-1`**; `js/integrity.js` and
    `js/image-palette.js` added to the precache list. (`sw.js`)

## Verification

| Check | Result |
| --- | --- |
| `node --check` on every JS module + `sw.js` | clean |
| Cross-reference audit (HTML ids ↔ JS lookups, `ColorEngine.*` ↔ defs, `this.db.*` ↔ `Database`, consent gates on every `localStorage.setItem`/`document.cookie`, image bytes never persisted) | no orphans, no ungated writes |
| `npm test` (engine + consent + image unit tests) | 41 / 41 pass |
| Real-browser UI test (Playwright + Chromium, incl. **CSP violation check**) | 38 / 38 pass |
| **Air-gapped proof** (real app, no FakeDB: boots from vendored wasm + **zero external requests**) | 5 / 5 pass |
| **Consent integration** (banner, ephemeral non-persistence, persistent survival, revoke re-prompts) | 11 / 11 pass |
| **Image + integrity** (image→palette flow; no banner on official copy; banner on tampered copy) | 7 / 7 pass |
| Real-sql.js Database test (70 checks: CRUD, cascade, atomic duplicate, hostile merge, 2 500-record perf, reopen, **localStorage fallback**, **multi-tab lost-update guard**, **name/label `updated_at` propagation**, **position re-sequence**) | 70 / 70 pass |
| Grayscale-palette regression check | 6 / 6 pass |

Performance measured against the real engine: inserting 2 500 palettes ≈ 350 ms,
listing them ≈ 20 ms, re-opening the exported database ≈ 1 ms — consistent with the
profile that motivated this audit.

Across all seven passes: **70 defects fixed** plus full air-gapped vendoring, a complete GDPR/CCPA
consent system with anonymous mode, a fully-local image→palette feature, and a runtime integrity
self-check for public hosting — each verified against the real SQLite engine, the engine suite, the
real browser, and (for every new persistence / multi-tab / offline / consent / image / integrity path)
a dedicated new test, never trusted to the pre-existing test definitions. The app runs on a machine
that has never been online, stores nothing without opt-in consent, processes images only in-browser,
and warns users if a public copy has been tampered with.
