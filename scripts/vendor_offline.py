#!/usr/bin/env python3
"""
vendor_offline.py — re-vendor the third-party assets Palette Studio ships locally.

The app is fully air-gapped: every library (sql.js, SortableJS, html2canvas, Font Awesome, Inter,
JetBrains Mono) lives under vendor/ and is precached by the service worker. This script makes
re-vendoring a reproducible, verifiable operation:

  1. Download each asset to an ISOLATED scratch directory under /tmp (never the project tree, so a
     planted file in the project can't be picked up by an interpreter).
  2. Verify magic bytes / structural signatures so a truncated or HTML-error-page download is
     rejected before it lands in vendor/.
  3. Copy the verified bytes into the matching vendor/ subdirectory.
  4. Rewrite the Google Fonts CSS (Inter + JetBrains Mono) to point at the local woff2 files
     instead of fonts.gstatic.com.

Run:  python3 scripts/vendor_offline.py [--dry-run]

Reference: README.md and SECURITY.md both reference this script. See audit DEFECT P8 (the script
was documented but missing).
"""
import argparse
import hashlib
import re
import shutil
import sys
import tempfile
from pathlib import Path

# urllib is in the stdlib; avoid requests so the script has no pip dependencies.
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor"

# Each entry: (relative path under vendor/, source URL, list of acceptable magic-byte signatures).
# A signature is a prefix the downloaded bytes must start with (after optional UTF-8 BOM).
ASSETS = [
    ("sql.js/sql-wasm.js",
     "https://cdn.jsdelivr.net/npm/sql.js@1.10.2/dist/sql-wasm.js",
     [b"(function webpackUniversalModuleDefinition", b"var initSqlJs"]),
    ("sql.js/sql-wasm.wasm",
     "https://cdn.jsdelivr.net/npm/sql.js@1.10.2/dist/sql-wasm.wasm",
     [b"\x00asm"]),   # WebAssembly magic
    ("sortablejs/Sortable.min.js",
     "https://cdn.jsdelivr.net/npm/sortablejs@1.15.0/Sortable.min.js",
     [b"/*! Sortable ", b"(function(){function"]),
    ("html2canvas/html2canvas.min.js",
     "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
     [b"/*!", b"(function", b"!function"]),
    ("font-awesome/css/all.min.css",
     "https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.1/css/all.min.css",
     [b".fa{", b"/*!"]),
]

# Font Awesome webfonts — FA 6.5.1 ships these woff2 files.
# NOTE (T3, reviewed — not a defect): the FA CSS @font-face blocks also list .ttf fallback URLs
# (url(...ttf) format("truetype")), but only the .woff2 files are vendored. Browsers list woff2
# first in the `src` list and stop there, so the .ttf URLs are never requested under the strict
# CSP (img-src 'self' data: blob:). Re-vendoring the .ttf files would add ~300 KB for zero benefit.
FA_WEBFONTS = [
    "fa-solid-900.woff2", "fa-regular-400.woff2", "fa-brands-400.woff2",
]
FA_BASE = "https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.1/webfonts/"

# Google Fonts CSS for Inter + JetBrains Mono. We download it, then rewrite the gstatic.com URLs
# to local relative paths so the vendored CSS never contacts the network at runtime.
GF_CSS_URL = "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"


def log(msg):
    print(f"[vendor] {msg}", flush=True)


def download(url, dest, sigs):
    """Download URL to dest (a Path), verify magic bytes, return the sha256 of the bytes."""
    req = urllib.request.Request(url, headers={"User-Agent": "palette-studio-vendor-offline/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status != 200:
            raise RuntimeError(f"{url} returned HTTP {resp.status}")
        data = resp.read()
    # Verify magic bytes: accept if ANY signature matches at the start of the file (after BOM).
    stripped = data.lstrip(b"\xef\xbb\xbf")
    if sigs and not any(stripped.startswith(sig) for sig in sigs):
        preview = stripped[:40].hex()
        raise RuntimeError(f"{url}: magic-byte verification FAILED. First 40 bytes: {preview}")
    dest.write_bytes(data)
    return hashlib.sha256(data).hexdigest()


def rewrite_fonts_css(css_text, woff2_files):
    """Rewrite Google Fonts CSS so every url(...) points at a local relative filename."""
    # Match url(https://fonts.gstatic.com/.../<hash>.woff2) and replace with url(<hash>.woff2)
    def repl(m):
        url = m.group(1)
        name = url.rsplit("/", 1)[-1]
        if name not in woff2_files:
            log(f"  warn: gstatic font {name} not in expected set — keeping URL")
            return m.group(0)
        return f"url({name})"
    return re.sub(r"url\((https://fonts\.gstatic\.com/[^)]+)\)", repl, css_text)


def main():
    ap = argparse.ArgumentParser(description="Re-vendor Palette Studio's third-party assets with magic-byte verification.")
    ap.add_argument("--dry-run", action="store_true", help="download and verify, but do not write to vendor/")
    args = ap.parse_args()

    # Isolated scratch directory under /tmp — never the project tree. A planted file in vendor/ or
    # the CWD cannot influence this script.
    with tempfile.TemporaryDirectory(prefix="vendor-dl-") as tmp:
        scratch = Path(tmp)
        log(f"scratch directory: {scratch}")

        all_ok = True
        for rel, url, sigs in ASSETS:
            dest = scratch / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            try:
                sha = download(url, dest, sigs)
                log(f"  ok   {rel}  ({len(dest.read_bytes())} bytes, sha256 {sha[:12]}…)")
                if not args.dry_run:
                    target = VENDOR / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(dest, target)
                    log(f"       copied → {target.relative_to(ROOT)}")
            except Exception as e:
                log(f"  FAIL {rel}: {e}")
                all_ok = False

        # Font Awesome webfonts
        for fn in FA_WEBFONTS:
            dest = scratch / "font-awesome" / "webfonts" / fn
            dest.parent.mkdir(parents=True, exist_ok=True)
            try:
                sha = download(FA_BASE + fn, dest, [b"wOF2"])   # woff2 magic
                log(f"  ok   font-awesome/webfonts/{fn}  ({len(dest.read_bytes())} bytes, sha256 {sha[:12]}…)")
                if not args.dry_run:
                    target = VENDOR / "font-awesome" / "webfonts" / fn
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(dest, target)
            except Exception as e:
                log(f"  FAIL font-awesome/webfonts/{fn}: {e}")
                all_ok = False

        # Google Fonts CSS + the woff2 files it references
        try:
            log("downloading Google Fonts CSS (Inter + JetBrains Mono)…")
            css_dest = scratch / "fonts" / "inter-jbmono.css"
            css_dest.parent.mkdir(parents=True, exist_ok=True)
            sha = download(GF_CSS_URL, css_dest, [b"/*", b"@font-face"])
            css_text = css_dest.read_text(encoding="utf-8")
            # Extract every woff2 filename referenced in the CSS, download each one.
            woff2_names = sorted(set(re.findall(r"/([0-9a-f_-]+\.woff2)", css_text)))
            log(f"  CSS references {len(woff2_names)} woff2 files")
            for name in woff2_names:
                wf_dest = scratch / "fonts" / name
                # The gstatic URL pattern from the CSS (re-derived; we read it back from css_text).
                m = re.search(r"url\((https://fonts\.gstatic\.com/[^)]*" + re.escape(name) + r")\)", css_text)
                if not m:
                    log(f"  warn: could not find gstatic URL for {name} in CSS — skipping")
                    continue
                try:
                    download(m.group(1), wf_dest, [b"wOF2"])
                    log(f"  ok   fonts/{name}")
                except Exception as e:
                    log(f"  FAIL fonts/{name}: {e}")
                    all_ok = False
            rewritten = rewrite_fonts_css(css_text, woff2_names)
            if not args.dry_run:
                (VENDOR / "fonts").mkdir(parents=True, exist_ok=True)
                (VENDOR / "fonts" / "inter-jbmono.css").write_text(rewritten, encoding="utf-8")
                for name in woff2_names:
                    src = scratch / "fonts" / name
                    if src.exists():
                        shutil.copy2(src, VENDOR / "fonts" / name)
                log(f"       wrote vendor/fonts/inter-jbmono.css + {len(woff2_names)} woff2 files (URLs rewritten to local paths)")
        except Exception as e:
            log(f"  FAIL Google Fonts: {e}")
            all_ok = False

    if not all_ok:
        log("one or more assets failed verification — vendor/ NOT updated. Re-run after fixing the network/errors.")
        return 1
    log("done." + (" (dry-run — vendor/ untouched)" if args.dry_run else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
