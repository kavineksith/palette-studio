# Palette Studio

> A professional, **offline-first** color palette designer that runs entirely in your browser.
> SQLite-backed, WCAG-aware, keyboard-friendly, and installable as a PWA — with **no build step**.

Palette Studio is for designers and developers who want to assemble, evaluate, and export color
systems without a server, an account, or a cloud. Everything you create lives in your browser;
nothing is uploaded anywhere.

---

## Table of contents

- [Features](#features)
- [Quick start](#quick-start)
- [Using Palette Studio](#using-palette-studio)
- [Architecture](#architecture)
- [Data, privacy & offline](#data-privacy--offline)
- [Testing](#testing)
- [Install as a PWA](#install-as-a-pwa)
- [Accessibility](#accessibility)
- [Limitations](#limitations)
- [Disclaimer](#disclaimer)
- [License](#license)
- [Contributing](#contributing)

---

## Features

**Palette management**
- Projects → palettes → colors hierarchy, with drag-to-reorder projects and palettes.
- Up to 64 colors per palette; per-color custom names that migrate correctly when a color is edited.
- Full undo/redo that restores **colors and their names together** (not just the hex values).
- Custom labels/tags to organize palettes; filter the sidebar by label.
- Export the whole workspace to a JSON backup; merge a backup back in (uuid-keyed, never duplicates or deletes).

**Color engineering**
- Live contrast checking against WCAG 2.1: text ≥ 7:1, primary ≥ 4.5:1, accent ≥ 3:1 on the background.
- Auto role assignment (`background / surface / primary / accent / text`) from any set of colors.
- Harmony generators: complementary, split-complementary, analogous, triadic, tetradic, monochrome.
- `60·30·10` rule application and balance visualization.
- Color-vision-deficiency simulation (protanopia, deuteranopia, tritanopia).
- Format conversion across HEX, RGB, RGBA, HSL, and the nearest Tailwind token.
- A natural-language **Smart Suggest** engine ("calm fintech app, trust me") that maps mood + industry to palettes.

**UX & resilience**
- **Fully air-gapped from the first load** — every library (sql.js + wasm, SortableJS, html2canvas, Font Awesome, Google Fonts) is vendored locally under `vendor/`; no CDN request is ever made, so the app runs on a machine that has never touched the internet.
- **GDPR/CCPA-style consent with anonymous mode** — nothing is stored until you choose. "Essential only" keeps everything in memory and clears it when you close the tab; granular categories (preferences / persistent storage) are opt-in, revocable anytime from the sidebar Privacy button. See [Consent & privacy](#consent--privacy).
- **Image → palette, fully local** — pick a palette from an image; the image is decoded in your browser, never uploaded or stored, and discarded after extracting the colors.
- **Runtime integrity self-check** — if hosted publicly and a hoster injects a tracker or strips the CSP, the app warns the user on load. See [HOSTING.md](HOSTING.md).
- Light/dark themes; persists before first paint (no flash).
- Responsive from a 375px phone to a wide desktop.
- A design wizard: pick industry + mood + WCAG level → generated, contrast-checked starter palette.
- Gradient builder (linear/radial, multi-stop) saved per palette.
- PNG export of a palette via html2canvas.

---

## Quick start

Palette Studio is a static site — there is no build step. You only need a static server because
**service workers and ES modules require `http(s)`, not `file://`**.

```bash
# 1. Clone
git clone https://github.com/your-username/palette-studio.git
cd palette-studio

# 2. (Optional) install the devDependency used by the real-DB test
npm install

# 3. Serve locally
npm start          # → http://localhost:3000
```

Then open **http://localhost:3000** in a Chromium-based browser (Chrome, Edge, Brave, Arc).
Every library is vendored locally under `vendor/` (see [Air-gapped mode](#air-gapped-mode)), so the
first load makes **zero network requests beyond the local server** — it runs on a machine with no
internet, and the service worker then caches it for subsequent offline use.

> Replace `your-username` with your GitHub username or organization after you fork/clone.

### One-file alternative

If you just want to look around without `npm`, any static server works:

```bash
python3 -m http.server 3000
# or:  npx serve .
```

---

## Using Palette Studio

1. **Create a project** from the sidebar (folder icon), or use a **starter theme** on the welcome
   screen, or run the **Design Wizard** / **Smart Suggest** for a generated starting point.
2. **Add colors** with the hex input or the random button; edit any color with its native picker.
3. **Name colors** in the "Custom name…" field — names travel with their color across edits and undo.
4. **Check the analysis panel**: contrast ratios, balance, and CVD simulation update live.
5. **Apply 60·30·10** or a **harmony** to refine the palette; build a **gradient** from the current colors.
6. **Export** a JSON backup (button in the header) regularly — your data is local only.
7. **Install** the app (browser menu → Install) for a standalone, offline desktop/mobile experience.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` | Focus the global search |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` | Redo |
| `Enter` (on a project) | Open it |
| `Esc` | Close any dialog / the search dropdown |

---

## Architecture

```
palette-studio/
├── index.html              # Single page, links manifest + CSP + vendored libs + app.js module
├── manifest.json           # PWA manifest (installable, shortcuts)
├── sw.js                   # Service worker: precache (incl. vendor/) + network-first same-origin
├── vendor/                 # Vendored libraries (sql.js+wasm, Sortable, html2canvas, Font Awesome, Google Fonts) — air-gapped
├── css/app.css             # All styles (responsive, light/dark via CSS variables)
├── icons/                  # 192/512/maskable PNGs + source SVG
├── js/
│   ├── app.js              # Bootstrap: init DB, wire UI, export/import, service worker
│   ├── db.js               # SQLite (sql.js) persistence: CRUD, mergeBackup, multi-tab guard (consent-gated)
│   ├── consent.js          # GDPR/CCPA consent: granular categories, accept/reject/revoke, ephemeral mode, banner + dialog
│   ├── integrity.js        # Runtime self-check: secure context + no cross-origin resources + strict CSP (public-hosting defense)
│   ├── image-palette.js    # Image → palette: in-browser canvas quantization, never uploaded/stored, object URL revoked
│   ├── color-engine.js     # Color math: roles, contrast, harmony, CVD, theme generation
│   ├── smart-engine.js     # Natural-language suggest: tokenize → profile → score → palettes
│   ├── semantic-data.js    # Curated hue/scheme/mood lexicon for the suggest engine
│   ├── ui.js               # Workspace rendering, palette editing, undo, formats
│   ├── suggest-ui.js       # Smart Suggest dialog
│   ├── search.js           # Inline global search (projects + palettes)
│   ├── onboarding.js       # Design wizard (industry × mood × WCAG)
│   ├── gradient.js         # Gradient builder modal
│   ├── labels.js           # Label CRUD + chips + filter bar
│   ├── themes.js           # Curated starter themes + role labels + preset map
│   ├── undo.js             # Undo/redo stacks (JSON snapshots, capped at 50)
│   ├── dragdrop.js         # SortableJS project reordering
│   ├── effects.js          # Demo preview toggles
│   └── export-image.js     # PNG export via html2canvas
├── tests/
│   ├── *.test.mjs          # Engine unit tests (node:test)
│   ├── dbtest.mjs          # Real-sql.js persistence tests (70 checks)
│   └── browser/            # Playwright browser test + fake-db mock
└── package.json
```

**No framework, no bundler, no transpile.** Every JS file is a native ES module served as-is.

---

## Data, privacy & offline

- **Local-only by design.** All data lives in IndexedDB (via sql.js) plus a synchronous localStorage
  mirror. There is no server, no account, no telemetry — and no CDN either: every library is vendored
  under `vendor/`, so there is **no network traffic at all** beyond the local static server.
- **Crash-safe persistence.** On every change the SQLite database is exported and written to
  IndexedDB **and** mirrored to localStorage. If a tab is closed abruptly (aborting the IDB
  transaction), `#load` recovers from the localStorage mirror — your last edit is not lost.
- **Multi-tab safe.** If two tabs are open and one goes stale, the stale tab refuses to save and
  shows a "Data changed in another tab — reload" banner instead of silently clobbering the newer
  tab's work.
- **Import is always a merge.** Backups are matched by uuid; existing records are updated only when
  the incoming `updated_at` is newer. Nothing is ever duplicated or deleted by an import.
- **Backups are your responsibility.** Use Export periodically. Browser storage can be cleared.

See [DISCLAIMER.md](DISCLAIMER.md) for the full data and fitness-for-purpose statements.

---

## Testing

Six complementary suites — none of them alone is sufficient, so all of them must stay green.

```bash
npm test             # 41 engine + consent + image tests — color math, smart engine, consent logic,
                     #   image quantization (node:test, no deps)
npm run test:db      # 70 real-sql.js checks — CRUD, cascade, merge, hostile input, perf,
                     #   data-loss fallback, multi-tab guard, name/label propagation
npm run test:browser # 38 Playwright checks — real Chromium UI, suggest flow, undo, keyboard, overflow
npm run test:offline # 5 checks — boots the REAL app (no FakeDB) and asserts zero external requests
                     #   (every asset served from ./vendor) + wasm compiles under the CSP
npm run test:consent # 11 checks — banner, Essential-only ephemeral (data gone after reload),
                     #   Accept-all persistent (data survives), Privacy dialog, revoke re-prompts
npm run test:image   # 7 checks — image→palette flow (modal, swatches, apply, persist) + integrity
                     #   self-check (no banner on the official app; banner on a tampered copy)
```

The browser test requires Playwright:

```bash
pip install playwright
playwright install chromium
```

---

## Install as a PWA

In a Chromium browser, open the install prompt (the icon in the address bar, or menu → "Install
Palette Studio"). It installs as a standalone app with its own icon and an offline-first
"New Project" shortcut. Requires `http(s)` — it will not install from `file://`.

---

## Accessibility

- Real `<button>` elements for every interactive control (no `div`-as-button).
- Keyboard-operable project list (`role="list"`), dialogs (`<dialog>` with focus handling), and
  the inline search combobox (arrow/Enter/Esc + `aria-expanded`).
- Focus is moved into the workspace when arriving from the welcome screen so it never strands on
  `<body>`.
- A single polite live region for status; rebuilt galleries are not announced on every keystroke.
- Visible focus outlines are preserved everywhere.
- Contrast is checked to WCAG 2.1 AA/AAA thresholds during palette generation.

---

## Consent & privacy

Palette Studio is local-only and sends nothing anywhere, but it still asks before storing anything on
your device. On first launch a consent banner appears with three categories:

| Category | What it stores | Default |
| --- | --- | --- |
| **Essential** (locked on) | Your consent choice + timestamp, so the app can honor it | Always on |
| **Preferences** | Theme (light/dark), dismissed tips, last Smart Suggest query | Off |
| **Persistent storage** | Projects, palettes, color names, labels (IndexedDB + mirror) | Off |

**Accept all** enables Preferences + Persistent storage (normal mode). **Essential only** runs the
app in **anonymous/ephemeral mode**: your work lives in memory for the current tab only and is
cleared when you close it — nothing is written to disk. The sidebar footer shows the current mode
("Anonymous · cleared on close" or "Saving to this browser").

You can change your mind at any time from the **Privacy** button in the sidebar footer: toggle
categories, or **Delete all data & withdraw consent** (wipes every user-data key, the IndexedDB
database, the theme cookie, and the consent record, then re-prompts). "Remember my choice" can be
turned off so even the consent record is cleared on close and you are re-asked next visit.

Your rights (access, rectification, erasure, portability, withdrawal) are all satisfied in-app —
Export gives you a complete JSON backup; revoke deletes everything. Full details in
[`PRIVACY.md`](PRIVACY.md), the security posture in [`SECURITY.md`](SECURITY.md), the
regime-by-regime mapping (GDPR, ePrivacy, CCPA/CPRA, LGPD, PIPEDA, UK GDPR, and more) in
[`COMPLIANCE.md`](COMPLIANCE.md), and the public-hosting guide (what changes when someone else hosts
the app, and the runtime integrity self-check that protects users) in [`HOSTING.md`](HOSTING.md).

---

## Limitations

- **Best in Chromium browsers.** Firefox/Safari run it, but PNG export (html2canvas) and some PWA
  niceties are most reliable on Chromium.
- **One safe tab.** Multi-tab editing is guarded (see above) but not merged — a stale tab must reload.
- **64 colors per palette.** A hard cap enforced at entry and on every write.
- **`wasm-unsafe-eval` in the CSP.** Required so sql.js can compile its WebAssembly. It does **not**
  enable JS `eval` — only WebAssembly — so the XSS surface is unchanged (every user string is escaped).

---

## Air-gapped mode

Palette Studio ships **fully air-gapped**. The `vendor/` directory contains local copies of every
library the app used to fetch from CDNs:

| Asset | Location |
| --- | --- |
| sql.js (glue + wasm) | `vendor/sql.js/` |
| SortableJS | `vendor/sortablejs/` |
| html2canvas | `vendor/html2canvas/` |
| Font Awesome (CSS + 3 webfonts) | `vendor/font-awesome/` |
| Google Fonts (Inter + JetBrains Mono, 13 woff2) | `vendor/fonts/` |

`index.html` links only these local paths; the service worker precaches them; the CSP allows only
`'self'` (plus `wasm-unsafe-eval` for the sql.js wasm). The `tests/browser/offline.test.py` proof
boots the real app and asserts **zero requests leave the local server** — so the app runs on a
machine that has never been online.

### Re-vendoring (if you upgrade a library)

```bash
python3 /home/z/my-project/scripts/vendor_offline.py   # downloads + verifies + rewrites the fonts CSS
```

It downloads each asset to an isolated `/tmp/vendor-dl/` dir, verifies magic bytes (wasm `\0asm`,
woff2 `wOF2`, JS tokens), then copies verified files into `vendor/` and rewrites the Google Fonts
CSS to point at local woff2 files.

---

## Disclaimer

Palette Studio is a design aid, not legal, compliance, or medical advice. WCAG contrast "passes"
are strong signals calculated from the sRGB colors you enter, not a legal guarantee of conformance.
The color-vision-deficiency simulation is an approximation for design empathy. Verify critical work
independently. See [DISCLAIMER.md](DISCLAIMER.md) for the full statement.

---

## License

[MIT](LICENSE) © Palette Studio contributors.

---

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the test commands,
and the rules that matter most in a color/accessibility tool (normalize every color, escape every
user string, route every mutation through the persistence layer). By participating you agree to
the [Code of Conduct](CODE_OF_CONDUCT.md).

A detailed change log of every fix across the audit passes is in [CHANGES.md](CHANGES.md).
