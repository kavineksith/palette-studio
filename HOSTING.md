# Hosting guide — running Palette Studio on a public URL

Palette Studio is designed to run **locally** (open `index.html` or self-host on `localhost`). It also
works fine hosted on a public URL, but **a public deployment changes the legal and trust picture**:
the hoster controls the bytes the user's browser receives. This guide explains what changes, what the
deployer must do, and what users should check.

> Pair with [`PRIVACY.md`](PRIVACY.md), [`SECURITY.md`](SECURITY.md), and
> [`COMPLIANCE.md`](COMPLIANCE.md). Last updated: 2026-12-06 · Version 1.0.0.

## The core risk: the hoster controls the served code

When a user loads Palette Studio from `https://example.com/palette-studio/`, they trust `example.com`
not to have modified the app. A naive or malicious hoster could:

1. **Strip the consent system** so storage happens without asking.
2. **Remove or relax the CSP** and inject a CDN/analytics/advertising script.
3. **Add a network call** that exfiltrates palettes or images.

The app defends against this in three layers:

| Defense | How | Limit |
| --- | --- | --- |
| **Strict CSP (meta tag)** | `default-src 'self'; connect-src 'self'` blocks any external request even if a script tries. A hoster who removes the CSP meta defeats only this layer. | A hoster can serve a relaxed CSP via HTTP header instead. |
| **Runtime integrity self-check** (`js/integrity.js`) | At boot the app verifies: secure context, **no cross-origin script/style/icon/font**, and the strict CSP meta is present. If tampered, a red banner warns the user and can only be dismissed with "I understand the risk — continue". | A hoster who edits `js/integrity.js` out (or rewrites it) defeats it — but then a user reading the source notices. |
| **Service worker cache** | Once installed, the SW serves the cached official assets on subsequent loads, ignoring hoster changes to the live files until the SW is updated. | The very first load (before install) and a forced SW update still come from the hoster. |

**For users:** if you loaded Palette Studio from a public URL and did **not** see the integrity
warning banner, the copy is the unmodified, self-contained app (no external resources, strict CSP,
secure context). If you **did** see the red banner, treat the site as untrusted — download the
official release and run it locally instead.

## What a deployer MUST do to host safely

If you host Palette Studio publicly, follow these to remain faithful to the app's privacy posture and
to keep the integrity check silent:

1. **Serve the repository as-is.** Do not add analytics, advertising, telemetry, error-reporting
   (Sentry etc.), CDN script tags, or `<script>`/`<link>` to any external origin. Every resource must
   remain same-origin under `vendor/` and the app's own directories.
2. **Serve over HTTPS** (or `localhost`). A secure context is required for the service worker to
   register and for the CSP to be enforced; without it the integrity check warns.
3. **Keep the CSP `<meta>` tag** in `index.html` intact. Do not duplicate it with a *relaxed* HTTP
   header. You may add an equivalent-or-stricter header, but never one that adds external hosts.
   Note: `frame-ancestors` is **ignored** by browsers when delivered via a `<meta>` tag (per the CSP
   spec it must be an HTTP response header). To prevent clickjacking of the hosted app, set this
   header on your server:
   ```
   Content-Security-Policy: frame-ancestors 'self'
   X-Frame-Options: SAMEORIGIN        # legacy fallback for older browsers
   ```
   See audit DEFECT S5 — this is the one CSP defense the app cannot ship in its HTML.
4. **Do not inject scripts** via the server (no reverse-proxy script injection, no "free hosting"
   ad banners). Such injection trips the integrity check and betrays users' trust.
5. **Do not modify the consent system.** The opt-in default, granular categories, revoke, and
   ephemeral mode are the core of the privacy guarantee.
6. **Keep `vendor/` vendored.** Do not swap a vendored library back to a CDN to "save space" — that
   breaks the air-gapped guarantee and trips the integrity check.

## What changes legally when you host publicly

Hosting on a public URL generally makes **you (the deployer) a data controller** for the users of your
deployment, even though the app stores data only in each user's own browser. You control the served
code, so you are responsible for:

- **Providing a layered privacy notice.** Keep the in-app [`PRIVACY.md`](PRIVACY.md) link; add your
  own notice covering your deployment (who you are, how to contact you, any logs your server keeps —
  e.g. access logs, which may contain IP addresses and are your responsibility, not the app's).
- **Server-side logs.** The app makes zero network requests, but your **web server** logs every
  request (URL, time, IP, user-agent). Under GDPR/CCPA those logs are personal data you process.
  Set a retention period, minimize what you log, and disclose it in your notice.
- **Your jurisdiction's obligations.** If you are in the EU, you may need to register processing
  activities; if you serve EU/UK users, the ePrivacy/GDPR rules apply to your deployment. If you
  serve California users, CCPA/CPRA applies. See [`COMPLIANCE.md`](COMPLIANCE.md) for the mapping.
- **The deployer, not the app authors, is the controller.** The app's consent system governs
  *client-side* storage; your server-side processing (logs, any analytics you wrongly add) is
  outside the app's scope and entirely your responsibility.

## Recommended deployment patterns

- **Static hosting only.** Any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, S3 +
  CloudFront, nginx serving a directory) works. No server runtime is needed or wanted.
- **Subresource Integrity (optional, for CDNs you don't control).** The app vendors everything, so
  SRI is not required; if you ever serve the app's own JS from a different path, add `integrity=`
  attributes so a compromised file is rejected.
- **Pin to a release.** Deploy a specific version (e.g. `v1.0.0`) rather than `main`, so users get a
  reviewed snapshot. Tag the version in your notice.
- **Set long-cache headers** for `vendor/` and `js/` (they're content-addressed by filename) and
  `no-cache` for `index.html` so updates roll out promptly.

## What NOT to do

- ❌ Add Google Analytics, Plausible, Fathom, or any tracker — even "privacy-friendly" ones — without
  disclosing and consent-gating them (and note: adding them trips the integrity check).
- ❌ Replace the vendored fonts/icons with Google Fonts / cdnjs links.
- ❌ Wrap the app in an `<iframe>` on a page that injects scripts.
- ❌ Strip `js/consent.js` or `js/integrity.js` to "simplify".
- ❌ Host over plain HTTP on a public domain (service worker won't register; integrity check warns).

## Verifying your own deployment

Run the browser suite against your deployment URL (adjust the `BASE` in each script):

```bash
python3 tests/browser/offline.test.py        # zero external requests + wasm compiles under CSP
python3 tests/browser/consent.test.py        # banner, ephemeral, persistent, revoke
python3 tests/browser/image-integrity.test.py # image flow + NO integrity banner on your clean copy
```

If `image-integrity.test.py` reports an integrity banner on your clean deployment, something in your
hosting pipeline injected a cross-origin resource or stripped the CSP — fix it before going live.
