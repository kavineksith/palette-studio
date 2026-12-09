# Privacy Notice

**Palette Studio** is an offline-first, local-only color palette designer. This notice explains
what the app stores on your device, why, and how you control it. It applies to the application you
run from your own browser; there is **no server, no service, and no operator collecting your data**.

> Last updated: 2026-12-06 · Version 1.0.0

## The short version

- Palette Studio runs **entirely on your device**. It does **not** send your palettes, projects,
  labels, preferences, or anything else to any server. There is no backend.
- On first launch it asks for your consent before storing anything beyond the consent choice itself.
  You can choose **Essential only** (anonymous mode — nothing persists, everything is cleared when
  you close the tab) or **Accept all** (palettes and preferences persist across sessions).
- You can change your choice, withdraw consent, or delete all data at any time from the **Privacy**
  button in the sidebar footer.
- The app uses **no analytics, no advertising, no tracking, and no third-party network calls**. The
  libraries it uses are bundled locally under `vendor/` and never contact the internet.

## Data we store (and only on your device)

All data lives in your browser's local storage for the origin you loaded the app from. Nothing is
transmitted.

| Category | What it is | Where | Default | Purpose |
| --- | --- | --- | --- | --- |
| Essential | Your consent choice + timestamp | `localStorage` key `ps-consent` | Always on | To remember and honor your choice (legally required) |
| Preferences | Theme (light/dark), dismissed tips, last Smart Suggest query/filters | `localStorage` (`ps-tips-dismissed`, `ps-suggest`) + a `theme` cookie | Off | Convenience — the app remembers your look |
| Persistent storage | Projects, palettes, colors, color names, labels | IndexedDB (`palette-studio` database) + a `localStorage` mirror (`ps-db`, `ps-db-ts`) for crash safety, and `ps-last-backup` (ISO timestamp of your most recent Export) | Off | So your work survives across sessions |

**Anonymous (Essential-only) mode:** if you do not accept Persistent storage, the app keeps your
work in memory only for the current tab. It is **never written to disk** — when you close the tab,
it is gone. The consent record is the only thing kept (so you are not re-asked every visit), unless
you also turn off "Remember my choice".

## Images (color extraction)

The **From image** feature lets you pick a palette from an image file. The image is handled with the
same local-only, consent-aware discipline as the rest of the app:

- **Decoded in your browser only.** The image is read with the browser's own decoder and drawn to an
  offscreen `<canvas>`; its pixels are quantized into colors. No `fetch`, `XHR`, `fetch`/beacon, or
  upload of any kind occurs (the CSP `connect-src 'self'` would block it even if a bug tried).
- **Never stored.** The image bytes are **not** written to IndexedDB, localStorage, or any cookie.
  The object URL created for the preview is revoked the moment the modal closes; only the extracted
  hex colors leave the feature, and those become an ordinary palette (stored per your Persistent
  storage consent — ephemeral if you chose Essential-only).
- **No thumbnails kept.** The palette records only `{ source: 'image' }` in its metadata to mark
  provenance — no image data, not even a downscaled copy.
- **20 MB size cap** rejects oversized files up front; the canvas is scaled to a 240px longest edge
  before sampling, so memory use stays small.

In short: the image is *used* transiently to derive colors and then discarded. It is never stored,
never transmitted, and never leaves your device.

## Legal basis

Because the app is local-only and no entity processes your data on a server, traditional "controller
/ processor" roles do not meaningfully apply. For transparency we nevertheless state the bases:

- **Consent** (GDPR Art. 6(1)(a), ePrivacy Art. 5(3), LGPD Art. 7, PIPEDA Principle 3): Preferences
  and Persistent storage are off by default and are enabled only when you actively accept them. You
  can withdraw consent at any time.
- **Necessary to honor your request** (GDPR Art. 6(1)(b)): the Essential category stores only your
  consent choice so the app can respect it.
- No other legal basis is relied upon. No legitimate-interest balancing is needed because there is
  no processing beyond what you explicitly enable on your own device.

## Your rights

The app provides the following controls directly in the UI (no request needed, no delay):

| Right | How |
| --- | --- |
| **Information** | This notice + the in-app Privacy dialog + `COMPLIANCE.md` |
| **Access / portability** | **Export** (sidebar) downloads a complete JSON backup of all projects, palettes, color names, and labels |
| **Rectification** | Edit any project, palette, color name, or label in-app |
| **Erasure ("right to be forgotten")** | Privacy dialog → **Delete all data & withdraw consent** wipes every user-data key, the IndexedDB database, the theme cookie, and the consent record |
| **Withdraw consent** | Privacy dialog → toggle any category off, or full revoke. Changes take effect immediately |
| **Object / restrict** | Switch to Essential-only at any time; the app then stops storing anything |

Because the data never leaves your device, there are no third-party recipients to contact and no
cross-border transfers to worry about. Clearing your browser's site data for the origin also removes
everything.

## Cookies and similar technologies

- **One preference cookie** (`theme`, `SameSite=Lax`, 1-year max-age) — set **only** if you accept
  the Preferences category. It remembers light/dark between visits.
- **localStorage** — the consent record (essential) +, if accepted, preferences and a crash-safety
  mirror of the database.
- **IndexedDB** — the SQLite database, only if you accept Persistent storage.
- **Service worker cache** — caches the app's own static files (HTML, JS, CSS, vendored libraries)
  so the app works offline. It contains **no user data** and is not cleared by the in-app revoke
  (doing so would break offline use); your browser's "clear site data" removes it.

No cookies or storage are set until you make a consent choice. The app does **not** use:
analytics cookies, advertising cookies, cross-site tracking cookies, fingerprinting, pixels, beacons,
or local/shared workers that communicate externally.

## Third parties

The app **does not load any resource from the network**. The following libraries are bundled locally
under `vendor/` and run entirely on your device:

| Library | License | Purpose |
| --- | --- | --- |
| sql.js (SQLite compiled to WASM) | MIT | The local database engine |
| SortableJS | MIT | Drag-to-reorder projects |
| html2canvas | MIT | PNG export of palettes |
| Font Awesome Free | OFL (icons font) / CC-BY 4.0 (icons) | UI icons |
| Inter, JetBrains Mono (fonts) | OFL | Typography |

None of these make any network request, collect any data, or communicate with any server. See
`DISCLAIMER.md` for the full third-party notice.

## Retention

- **Essential:** the consent record is kept until you revoke consent or clear browser data.
- **Preferences / Persistent storage:** kept until you withdraw consent, revoke, clear browser data,
  or switch to anonymous mode (which stops further storage).
- **Anonymous mode:** data is retained only in memory for the current tab and is cleared on close.

## Children

Palette Studio is a general-purpose design tool. It is not directed at children under 16 and does not
knowingly collect any data from anyone. Because it stores data only on the user's own device and only
with consent, no age-gate is required; if a minor uses it, no data leaves their device.

## International transfers

None. Data never leaves your device, so no cross-border transfer occurs.

## Changes to this notice

Material changes will be reflected in the version number and date above and in `CHANGES.md`. The
in-app Privacy dialog always reflects the current categories.

## Contact

Palette Studio is an open-source project with no data controller. For privacy questions or to report
an issue, open an issue on the project's GitHub repository.
