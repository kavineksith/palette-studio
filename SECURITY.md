# Security Policy

**Palette Studio** is a client-only, offline-first web application. It has no server, no backend,
no API, and no network endpoints of its own. This document describes its security posture and how to
report a vulnerability.

> Last updated: 2026-12-06 · Version 1.0.0

## Threat model (and why it is narrow by design)

Because the app runs entirely in your browser and never transmits your data, the traditional
server-side threats (SQL injection over the wire, auth bypass, credential theft, server data
breach, traffic interception) **do not apply**: there is no server and nothing is transmitted.

The threats that *do* matter for a local app are:

1. **Stored DOM injection / XSS** — a user (or an imported backup) injecting markup that runs as
   the app. This is the primary risk and is defended against as described below.
2. **Malicious backup files** — importing a hostile JSON file that crashes or poisons the database.
3. **Service-worker / supply-chain drift** — the app loading code from a CDN that could be tampered.
4. **WebAssembly abuse** — sql.js compiles WASM; the CSP must allow it without enabling JS `eval`.
5. **Accidental data loss** — abrupt tab close, quota eviction, multi-tab clobbering.

## Defenses

### Content Security Policy

A strict CSP is set via a `<meta>` tag in `index.html`:

```
default-src 'self';
script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval';
style-src 'self' 'unsafe-inline';
font-src 'self' data:;
img-src 'self' data: blob:;
connect-src 'self';
manifest-src 'self'; worker-src 'self';
object-src 'none'; base-uri 'self'
```

- **No CDN hosts.** Every asset is vendored under `vendor/` (see Air-gapped mode in the README).
  `connect-src 'self'` means the app cannot phone home even if a future bug tried to.
- `'unsafe-inline'` for script is required only for the tiny first-paint theme bootstrap; all
  application logic is in external same-origin modules.
- `'wasm-unsafe-eval'` scopes a relaxation to **WebAssembly only** so sql.js can compile its
  database engine. It does **not** enable JavaScript `eval`, so the XSS surface is unchanged. No
  other `eval`/`Function()` use exists in the codebase.
- `object-src 'none'`, `base-uri 'self'` block plugins and base hijacking.

### XSS / HTML injection

- Every user-supplied string (project/palette/label/color name, search query, suggest input) is
  inserted via `textContent` or `esc()` (a `<`, `>`, `&`, `"`, `'` escaper), never via `innerHTML`
  with raw user text. The consent UI builds DOM with `createElement` and uses `innerHTML` only for
  static icon markup.
- The search `LIKE` patterns escape `\ % _` so a query can't alter SQL syntax.
- Imported backups are treated as fully untrusted (see below).

### Untrusted-import hardening (`db.js` `mergeBackup`)

Every field from an imported JSON backup is validated and bounded **before** it touches SQLite:

- UUIDs must be RFC-4122 v4, else a fresh one is generated.
- Dates must parse, else the current time is used (so a bad date can never win a "newer wins" merge).
- Names are length-capped (project/palette 120, label 60, color name 40).
- Colors are normalized to `#rrggbb`; meta is a bounded plain object (≤ 200 KB JSON).
- Record counts are capped (5 000 projects, 2 000 palettes/project, 500 labels, 200 label refs) so a
  hostile/huge file cannot hang the merge.
- The whole merge runs in one transaction (all-or-nothing).
- A 50 MB import size cap rejects runaway files up front.

### Data-loss safety

- The SQLite database is mirrored synchronously to `localStorage` on every change, so an abrupt
  `pagehide` that aborts the IndexedDB transaction cannot lose the last edit; `#load` recovers from
  the mirror only when its timestamp is strictly newer than IndexedDB's.
- A multi-tab lost-update guard refuses to overwrite if another tab persisted since this tab loaded,
  surfacing a non-dismissable "reload" banner instead of silently clobbering.
- All colors are capped at 64 per palette at entry and on every write.

### Consent & privacy

See `PRIVACY.md` and `COMPLIANCE.md`. In short: storage is opt-in, granular, revocable, and the
"Essential only" mode writes nothing to disk, so there is no data to lose or steal in that mode.

### No telemetry, no third-party code at runtime

The app makes **zero** network requests beyond the local static server (verified by
`tests/browser/offline.test.py`). There is nothing to intercept, nothing to exfiltrate to.

### Runtime integrity self-check (public-hosting defense)

When the app is hosted publicly, the hoster controls the served bytes and could inject a tracker or
strip the CSP. `js/integrity.js` runs at boot and verifies three invariants of the unmodified app:
(1) a **secure context** (HTTPS/localhost — required for the SW and CSP enforcement); (2) **no
cross-origin** script, stylesheet, icon, manifest, or font (everything is vendored same-origin); and
(3) the **strict CSP `<meta>`** is present with `default-src 'self'`. If any invariant fails, a red,
non-silenceable banner (dismissable only via an explicit "I understand the risk — continue") warns
the user the copy may track them. Combined with the service-worker cache (which serves the official
assets after install) this protects the common case of a hoster who injects a script tag. It is not
bulletproof — a hoster who edits the JS can remove the check too — but it raises the bar and lets an
attentive user detect tampering. Verified by `tests/browser/image-integrity.test.py` (clean copy → no
banner; injected cross-origin script → banner names it).

## Reporting a vulnerability

Please open a private security advisory on the project's GitHub repository (Security tab →
"Report a vulnerability"), or an issue tagged `security`. Include:

- A clear description and proof of concept.
- The affected file(s) / line(s) if possible.
- Your assessment of impact.

We aim to acknowledge within 72 hours and to ship a fix or mitigation in the next release. Please
do not publicly disclose until a fix is available.

## Scope

In scope: the application source in this repository (`js/`, `index.html`, `sw.js`, `css/`,
`vendor/` contents as bundled). Out of scope: the upstream third-party libraries themselves (report
to their maintainers), and any modification you make locally.

## Hardening checklist for self-hosters

- Serve over HTTPS (or `localhost`) so the service worker registers and the CSP is enforced.
- Do not host behind a reverse proxy that injects scripts.
- If you re-vendor a library, run `scripts/vendor_offline.py` (it verifies magic bytes) and re-run
  the test suite, especially `tests/browser/offline.test.py`.
