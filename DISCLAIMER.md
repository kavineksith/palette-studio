# Disclaimer

Palette Studio is provided "as is", for design and educational use, without warranty of any kind
— express or implied — as stated in the [MIT License](LICENSE).

## What this tool is, and is not

- **It is a design aid.** Palette Studio helps you explore, assemble, and evaluate color palettes
  against common contrast and harmony rules. It is a creative and productivity tool, not a
  certification authority.
- **It is not legal or compliance advice.** The contrast checks (WCAG 2.1 AA / AAA ratios) are
  calculated from the sRGB colors you enter. Real-world conformance depends on context the tool
  cannot see: final rendered sizes, surrounding content, browser color management, non-text
  contrast, and the specific accessibility standard your jurisdiction or product mandates. A
  "pass" here is a strong signal, not a legal guarantee of conformance. For binding compliance
  work, verify with the official tools and, where required, a qualified accessibility specialist.
- **It is not medical advice.** The color-vision-deficiency simulation approximates how palettes
  may appear to viewers with protanopia, deuteranopia, and tritanopia. It is an approximation for
  design empathy, not a clinical model of any individual's vision.

## Data and privacy

- **All data stays in your browser — and only with your consent.** Projects, palettes, labels, and
  settings are stored locally in IndexedDB (with a localStorage safety mirror) via an in-memory
  SQLite database (sql.js). Nothing is uploaded to any server. There is no account, no telemetry,
  and no backend. On first launch the app asks for consent before storing anything beyond the consent
  choice itself; "Essential only" keeps everything in memory and clears it on tab close. See
  [PRIVACY.md](PRIVACY.md) and [COMPLIANCE.md](COMPLIANCE.md) for the full notice and the
  regime-by-regime mapping (GDPR, ePrivacy, CCPA/CPRA, LGPD, PIPEDA, UK GDPR, and more).
- **Compliance descriptions are not legal advice.** `COMPLIANCE.md` describes how the app's technical
  controls map to statutory requirements; it is not a substitute for your own legal assessment,
  especially if you deploy or adapt the app within an organisation.
- **Images are processed locally and discarded.** The "From image" feature decodes an image in your
  browser to extract colors; the image is never uploaded or stored — only the extracted hex colors
  become a palette (per your storage consent). See [`PRIVACY.md`](PRIVACY.md).
- **Public hosting changes who is responsible.** If you host the app on a public URL, you generally
  become a data controller (your server's access logs are your responsibility), and you must not
  modify the app to add tracking or strip the consent/CSP/integrity controls. The runtime integrity
  self-check warns users of a tampered copy. See [`HOSTING.md`](HOSTING.md).
- **Backups are your responsibility.** Use **Export** to save a JSON backup periodically. Browser
  storage can be cleared by the browser, the OS, or by hand — or wiped instantly via the Privacy
  dialog's "Delete all data & withdraw consent". A lost local database cannot be
  recovered.
- **One tab at a time is the safe mode.** The app guards against the classic multi-tab "lost
  update" (a stale tab clobbering a newer tab's work) by refusing to save from a tab that detects
  newer data from another tab and prompting a reload. If you see the "Data changed in another tab"
  banner, reload before continuing.

## Third-party resources

The app ships **fully air-gapped**: local copies of sql.js, SortableJS, html2canvas, Font Awesome,
and Google Fonts (Inter + JetBrains Mono) are bundled under `vendor/` — the app makes no request to
any CDN and runs on a machine with no internet. These remain the upstream projects' own assets under
their respective licenses (sql.js / SortableJS / html2canvas are MIT; Font Awesome Free is OFL/CC-BY
for icons; Inter and JetBrains Mono are OFL). Palette Studio vendors them for offline use only and
does not claim authorship.

## Fitness for a particular purpose

The authors and contributors are not liable for any design, business, accessibility, or legal
outcome resulting from the use of this software. Verify critical work independently.
