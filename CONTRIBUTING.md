# Contributing to Palette Studio

Thanks for your interest in improving Palette Studio! This is a small, focused project, so the
barrier to contributing is low — but because it is a **color and accessibility tool**, a few
rules matter more than usual.

## Before you start

- Open an issue first for anything beyond a typo or obvious bug fix. Color math, WCAG thresholds,
  and the persistence layer are subtle; a quick design discussion saves rework.
- Palette Studio is **offline-first and dependency-light**. Do not introduce a build step
  (Webpack/Vite/Rollup), a framework, or a runtime dependency that isn't already in use. New
  behavior should be plain ES modules that run directly in the browser.

## Getting set up

```bash
git clone https://github.com/your-username/palette-studio.git
cd palette-studio
npm install          # installs the sql.js devDependency used by the real-DB test
npm start            # serves on http://localhost:3000 (service workers need http(s), not file://)
```

Then open http://localhost:3000 in a Chromium-based browser.

## Running the tests

Every change must keep all three suites green:

```bash
npm test             # engine unit tests (color math, smart engine) — node:test
npm run test:db      # real-sql.js persistence tests (CRUD, merge, multi-tab guard, data-loss fallback)
npm run test:browser # real-browser UI test (Playwright + Chromium) — needs: pip install playwright && playwright install chromium
```

If your change touches color math or the persistence layer, **add a test that would fail without
your fix**. The existing tests are deliberately narrow; hidden bugs live in the cases they don't
cover.

## What to watch out for

- **Color values** must always be normalized (`ColorEngine.normalizeHex`) before they reach a
  `style` attribute, the picker, or the DB. Never interpolate a raw color string into `innerHTML`.
- **User text** (project/palette/color/label names, search/suggest queries) must go through `esc()`
  before any `innerHTML`. There is a Content-Security-Policy on the page — don't weaken it.
- **Persistence**: any mutation goes through `db.run()` / `#transaction()` so it persists and the
  localStorage mirror stays in sync. Never write to the sql.js DB directly from UI code.
- **Accessibility**: interactive elements are real `<button>`s; keyboard paths must work; live
  regions are reserved for genuinely changing status, not rebuilt-on-every-keystroke content.

## Submitting

1. Fork → feature branch (`git checkout -b fix/my-change`).
2. `npm test && npm run test:db && npm run test:browser` all green.
3. Commit with a clear message; keep the diff focused.
4. Open a pull request referencing the issue, and describe **how you tested it**, not just what
   you changed.

## Code of conduct

By participating you agree to uphold the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md).
Be kind, be patient, assume good intent.
