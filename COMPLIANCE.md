# Compliance

This document maps Palette Studio's technical controls to the major data-protection regimes, and
explains how the app satisfies each. Because Palette Studio is a **local-only** application with
**no server, no controller processing your data, and no network transmission**, most obligations are
satisfied structurally — and the consent system provides the user-facing controls on top.

> Last updated: 2026-12-06 · Version 1.0.0

## How the app works (the structural facts that drive compliance)

1. **No server.** The app is a set of static files served from a local or self-hosted static server.
   There is no backend, no database server, no API.
2. **No transmission.** The app makes zero network requests beyond the local static server
   (verified by `tests/browser/offline.test.py`). Your data never leaves your device.
3. **No third parties at runtime.** Libraries (sql.js, SortableJS, html2canvas, Font Awesome,
   Inter/JetBrains Mono) are vendored under `vendor/` and run locally.
4. **Opt-in storage.** Nothing is stored beyond the consent record until you actively choose
   "Accept all" or enable a category. Default = Essential-only (anonymous, nothing persists).
5. **Granular, revocable.** You can toggle Preferences and Persistent storage independently and
   withdraw consent at any time; revoking wipes all user data immediately.

## Regime-by-regime mapping

### EU + EEA — GDPR (Regulation 2016/679) & ePrivacy Directive 2002/58/EC

| Requirement | How Palette Studio satisfies it |
| --- | --- |
| Lawful basis for processing (Art. 6) | Consent (Art. 6(1)(a)) for Preferences + Persistent storage; the consent record is necessary to honor the request (Art. 6(1)(b)). No other processing occurs. |
| Consent is freely given, specific, informed, unambiguous (Art. 7; ePrivacy Art. 5(3)) | A banner on first visit names each category and its purpose; categories are **off by default**; acceptance is a clear affirmative act (button). `PRIVACY.md` is the information. |
| Right to withdraw consent (Art. 7(3)) | The Privacy dialog lets you toggle any category off or fully revoke. Withdrawal is as easy as giving consent. |
| Right of access (Art. 15) | In-app: view all data. **Export** produces a complete JSON dump. |
| Right to rectification (Art. 16) | Edit any project, palette, color name, or label in-app. |
| Right to erasure (Art. 17) | Privacy dialog → "Delete all data & withdraw consent" wipes localStorage, IndexedDB, the cookie, and the consent record. |
| Right to data portability (Art. 20) | **Export** downloads a structured, machine-readable JSON backup. |
| Right to object (Art. 21) | Switch to Essential-only; no further storage occurs. |
| Transparency (Arts. 12–14) | This notice + `PRIVACY.md` + the in-app dialog. |
| Records of consent (Art. 7(1)) | The `ps-consent` record stores the choice + timestamp on the user's own device. |
| Cookies require consent (ePrivacy Art. 5(3)) | The single `theme` cookie is set **only** if the Preferences category is accepted. No other cookies. No tracking cookies. |
| No cross-border transfer (Chapter V) | Data never leaves the device, so no transfer occurs. |
| DPIA (Art. 35) | Not required: no high-risk processing, no large-scale/sensitive/automated-decision processing. |

### United Kingdom — UK GDPR & Data Protection Act 2018, PECR

The UK GDPR mirrors the EU GDPR. The Privacy and Electronic Communications Regulations (PECR) mirror
ePrivacy on cookies. The same controls above apply. The app has no UK establishment and processes no
data on a server, so there is no UK data controller to register.

### California — CCPA / CPRA

| Requirement | How Palette Studio satisfies it |
| --- | --- |
| "Sale" or "sharing" of personal information | **None.** The app never discloses data to anyone; there is nothing to sell or share, and no "Do Not Sell/Share" signal is needed. |
| Right to know / access | In-app view + JSON export. |
| Right to delete | Privacy dialog → "Delete all data & withdraw consent". |
| Right to correct | Edit in-app. |
| Right to opt-out of sale/sharing / targeted advertising | N/A — no sale, no sharing, no advertising. |
| Right to limit use of sensitive PI | The app collects no sensitive personal information. |
| Notice at collection | `PRIVACY.md` + the consent banner. |
| "Sensitive personal information" | None collected. The app holds color palettes the user creates. |

### Other U.S. state laws (Virginia VCDPA, Colorado CPA, Connecticut CTDPA, Utah UCPA, etc.)

These largely track the CCPA/CPRA rights (access, delete, correct, opt-out of sale/targeted ads,
universal opt-out mechanism). The app satisfies them for the same reasons: no sale, no sharing, no
targeted advertising, no sensitive data, and full in-app access/delete/correct/export.

### Brazil — LGPD (Lei Geral de Proteção de Dados)

| Requirement | How Palette Studio satisfies it |
| --- | --- |
| Legal basis (Art. 7) | Consent (Art. 7, I) for Preferences + Persistent storage. |
| Data subject rights (Arts. 18) | Access, rectification, deletion, portability — all provided in-app/Export. |
| ANPD reporting of breaches | N/A — no data leaves the device; no incident can affect anyone other than the single user on their own machine. |
| DPO / controller | No controller processes data; the user runs it locally. |

### Canada — PIPEDA

PIPEDA Principle 3 (consent), Principle 4 (limiting collection), Principle 5 (limiting use),
Principle 9 (retention), and individual access (Principle 9) are satisfied: collection is limited to
what the user explicitly enables, consent is opt-in and withdrawable, retention ends on revoke, and
access/correction/challenge is provided in-app.

### Other regimes

- **Australia / APPs**, **New Zealand / Privacy Act**, **South Africa / POPIA**, **Japan / APPI**,
  **Singapore / PDPA**: all require lawful, consented, limited, secure handling with access/correction
  rights. A local-only app that stores nothing without opt-in consent and provides in-app
  access/delete/export satisfies these.
- **Children's data** (e.g., COPPA, UK Age Appropriate Design Code): the app is not directed at
  children, collects no data from them, and stores nothing without explicit opt-in consent. No
  age-gate is required.

## User-awareness & control summary

The consent system exposes, in plain language:

- **What** is stored (the three categories + their contents).
- **Where** (on this device only — IndexedDB/localStorage/a cookie).
- **Why** (the purpose of each category).
- **How to say no** (Essential only → anonymous, cleared on close).
- **How to change your mind** (Privacy button → toggle / revoke, anytime).

The sidebar footer shows the current mode ("Anonymous · cleared on close" or "Saving to this
browser") so the user is always aware of whether their work persists.

## Public hosting (the deployer becomes a controller)

The analysis above assumes the user runs the app locally or self-hosts on `localhost`. If **someone
else hosts Palette Studio on a public URL**, the picture changes: the hoster controls the served
bytes and the web server's access logs, so they generally become a **data controller** for their
users. See [`HOSTING.md`](HOSTING.md) for the full guide. In summary:

- **Client-side storage is unchanged.** The consent system still governs IndexedDB/localStorage/cookies
  in each user's own browser — opt-in, granular, revocable, ephemeral-by-default. Nothing about the
  app's client-side behavior changes when hosted publicly.
- **Server-side logs are the hoster's responsibility.** The app makes zero network requests, but the
  hoster's web server logs every request (URL, time, IP, user-agent). Those logs are personal data the
  *hoster* processes under GDPR/CCPA/etc., with their own retention and disclosure duties — the app
  does not touch them.
- **A layered notice is required.** The hoster must add their own privacy notice (identity, contact,
  log retention, any processing they add) on top of this app's `PRIVACY.md`.
- **The hoster must not modify the app** to add analytics, CDNs, or to strip the consent/CSP/integrity
  controls. The runtime integrity self-check (`js/integrity.js`) warns users if a public copy has been
  tampered with (a cross-origin resource injected or the strict CSP removed), so a modified deployment
  is detectable by users.
- **The deployer, not the app authors, is the controller** for their deployment. The app's compliance
  controls cover client-side storage; server-side processing is outside the app's scope.

## Verification

| Test | What it proves |
| --- | --- |
| `tests/consent.test.mjs` (11 checks) | Consent logic: opt-in default, granular categories, round-trip, essential-locked, wipe-on-withdraw, revoke clears the record. |
| `tests/browser/consent.test.py` (11 checks) | Real browser: banner shows, Essential-only = ephemeral (project gone after reload), Accept all = persistent (project survives reload), Privacy dialog, revoke re-prompts. |
| `tests/image-palette.test.mjs` (6 checks) | Image quantization: distinct colors extracted, near-duplicates collapse, transparent pixels ignored, count clamped. |
| `tests/browser/image-integrity.test.py` (7 checks) | Image→palette flow works; **no integrity banner on the official copy**; a tampered copy (cross-origin script injected) **does** trigger the banner. |
| `tests/browser/offline.test.py` | Zero network requests — data and images never leave the device. |
| `tests/dbtest.mjs` | Crash-safe persistence, multi-tab guard, hostile-import rejection (with consent granted). |

Run them all: `npm test`, `npm run test:db`, `npm run test:browser`, `npm run test:offline`,
`npm run test:consent`, `npm run test:image`.

## Limitations of this document

This is a technical compliance description, not legal advice. If you deploy Palette Studio inside an
organisation or adapt it, you remain responsible for your own compliance assessment. The app's
controls are the controls; your context may add obligations (e.g., an employer deploying it for
staff becomes a controller and should layer its own notice).
