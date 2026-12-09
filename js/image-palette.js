/**
 * Image → palette extraction. Entirely local: the image is decoded with the browser's own decoder,
 * drawn to an offscreen canvas, and its pixels quantized into a palette. The image bytes are NEVER
 * uploaded (no fetch/XHR/beacon) and NEVER persisted — the object URL is revoked the moment the
 * preview modal closes. Only the extracted hex colors leave this module, and they are stored only
 * per the user's Persistent-storage consent (see db.js / consent.js), exactly like any other palette.
 *
 * Pure part (`quantize`) is unit-tested in tests/image-palette.test.mjs.
 */

/** Downsample bit depth + frequency-bucket quantization with a min-distance distinctness filter. */
export function quantize(pixels, count = 5) {
  if (!(pixels && pixels.length >= 4)) return [];
  count = Math.max(1, Math.min(8, count | 0));
  // Bucket key = 4 bits per channel (12-bit color). Track sum + count per bucket for an accurate mean.
  const buckets = new Map();
  const n = pixels.length;
  // Step over the RGBA array; skip fully-transparent pixels (they aren't visual colors).
  for (let i = 0; i < n; i += 4) {
    const a = pixels[i + 3];
    if (a < 128) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key);
    if (cur) { cur[0] += r; cur[1] += g; cur[2] += b; cur[3]++; }
    else buckets.set(key, [r, g, b, 1]);
  }
  if (!buckets.size) return [];
  // Rank buckets by population (dominant colors first).
  const ranked = [...buckets.values()].sort((x, y) => y[3] - x[3]);
  // Pick distinct colors: skip any too close (Euclidean RGB) to one already chosen, so we don't
  // return five near-identical shades of the same region.
  const out = [];
  const MIN_DIST = 48;   // ~0.19 in normalized RGB — far enough apart to read as different colors
  for (const [sr, sg, sb, c] of ranked) {
    if (out.length >= count) break;
    const r = sr / c, g = sg / c, b = sb / c;
    const close = out.some(p => {
      const dr = p[0] - r, dg = p[1] - g, db = p[2] - b;
      return Math.sqrt(dr * dr + dg * dg + db * db) < MIN_DIST;
    });
    if (!close) out.push([r, g, b]);
  }
  // If distinctness filtered too aggressively, top up with the remaining most-popular buckets.
  // Use the SAME Euclidean distinctness check (relaxed to MIN_DIST/2) — the previous exact float
  // equality (`p[0] === r && …`) only skipped the identical bucket, so it could re-add colors that
  // MIN_DIST had explicitly rejected as too close, producing near-duplicate swatches. See audit F13.
  for (const [sr, sg, sb, c] of ranked) {
    if (out.length >= count) break;
    const r = sr / c, g = sg / c, b = sb / c;
    if (!out.some(p => Math.hypot(p[0] - r, p[1] - g, p[2] - b) < MIN_DIST / 2)) out.push([r, g, b]);
  }
  return out.slice(0, count).map(([r, g, b]) =>
    '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
}

/** Draw an already-loaded <img> to a small canvas and return its RGBA pixels (scaled to limit work). */
export function extractFromImage(img, count = 5) {
  const MAX = 240;   // longest edge — enough resolution for color sampling, cheap to process
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height, 1));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  let data;
  try { data = ctx.getImageData(0, 0, w, h).data; }
  catch (e) {   // SecurityError on a tainted canvas (e.g. SVG with external <image href>) — surface a typed error
    const err = new Error(e?.name === 'SecurityError'
      ? 'This image type is not supported for color extraction (it may contain external references).'
      : 'Could not read the image pixels.');
    err.cause = e;
    throw err;
  }
  return quantize(data, count);
}

/**
 * Owns the "From image" UX: a hidden file input, a preview modal, and the object-URL lifecycle.
 * The image is decoded, quantized, previewed, and discarded — never stored, never sent anywhere.
 */
export class ImagePaletteManager {
  constructor({ onApply, toast }) {
    this.onApply = onApply;         // ({colors, name}) => void  — apply the extracted palette
    this.toast = toast || (() => {});
    this._url = null;
    this._modal = null;
  }

  wire(buttonId = 'btn-from-image', inputId = 'image-file') {
    const btn = document.getElementById(buttonId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;
    btn.addEventListener('click', () => input.click());
    // Reset immediately so the SAME file can be re-picked while a slow decode is still in flight.
    input.addEventListener('change', async e => {
      const file = e.target.files?.[0];
      // Reset immediately so the SAME file can be re-picked while a slow decode is still in flight.
      // (Read the File reference first — clearing input.value empties the FileList.)
      input.value = '';
      if (!file) return;
      // Reject SVG explicitly: a rasterized SVG can carry external <image href>/CSS url() references
      // (privacy) and taints the canvas. The MIME check trusts file.type (extension-derived), so also
      // check the filename. See audit DEFECT S9.
      if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) { this.toast('SVG images are not supported — please choose a PNG, JPG, WebP or GIF.'); return; }
      if (!/^image\//.test(file.type)) { this.toast('Please choose an image file'); return; }
      if (file.size > 20 * 1024 * 1024) { this.toast('Image is too large (max 20 MB)'); return; }
      await this._process(file);
    });
  }

  async _process(file) {
    const url = URL.createObjectURL(file);
    // Do NOT set this._url here — _renderModal takes ownership of the URL on success and tracks it
    // itself. Early-return / catch paths revoke `url` directly. The previous version set this._url
    // before _renderModal, which caused _renderModal's _dismiss() to revoke the very URL the preview
    // was about to load from (blank preview + dead count dropdown). See audit NEW-1, NEW-2.
    const img = new Image();
    img.decoding = 'async';
    const loaded = new Promise((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not decode image')); });
    img.src = url;
    try {
      await loaded;
      // Decompression-bomb guard: a tiny PNG can decode to a giant bitmap and freeze the tab. The 20 MB
      // byte cap above does not bound decoded dimensions. Reject before drawImage/getImageData. See
      // audit DEFECT S8. Revoke `url` on every non-success exit so it is never orphaned (NEW-2).
      const px = (img.naturalWidth || img.width) * (img.naturalHeight || img.height);
      if (px > 25_000_000) { this.toast('Image dimensions are too large (max 25 megapixels).'); URL.revokeObjectURL(url); return; }
      const count = this._modal ? +this._modal.querySelector('[data-count]')?.value || 5 : 5;
      const colors = extractFromImage(img, count);
      if (colors.length < 2) { this.toast('Could not find enough colors in that image'); URL.revokeObjectURL(url); return; }
      // _renderModal takes ownership of `url` (sets this._url = url, revokes any previous one). Do NOT
      // revoke it here.
      this._renderModal(url, colors, file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'From image');
    } catch (err) {
      this.toast(err?.message?.includes('not supported') ? err.message : 'Could not read that image');
      URL.revokeObjectURL(url);
    }
  }

  _renderModal(imgUrl, colors, name) {
    // Revoke the PREVIOUS url (if any) — NOT the new one we're about to display. The previous F3 fix
    // called _dismiss() first, but _process had already set this._url = imgUrl, so _dismiss revoked
    // the NEW url and broke the preview <img> + the cached re-extract image. We now revoke selectively
    // (only a different previous URL) and tear down the old modal inline. See audit NEW-1.
    const prev = this._url;
    if (prev && prev !== imgUrl) URL.revokeObjectURL(prev);
    // Tear down the OLD modal with remove() only — do NOT call close(). dialog.close() queues a
    // 'close' event (a task, not a microtask) that fires AFTER this._modal / this._url have been
    // reassigned to the new values below; the stale listener (dlg.addEventListener('close', …)
    // wired at the end of this method) would then call _dismiss() against the NEW modal and revoke
    // the NEW url — a variant of NEW-1 in the re-pick-while-modal-open path. remove() alone
    // disconnects the old dialog without firing the event. See audit NEW-1 (2nd-pass).
    if (this._modal) { this._modal.remove(); this._modal = null; }
    this._img = null;
    this._url = imgUrl;
    const dlg = document.createElement('dialog');
    dlg.className = 'modal image-modal';
    dlg.setAttribute('aria-label', 'Palette from image');
    const card = document.createElement('div');
    card.className = 'modal-card';
    const head = document.createElement('div');
    head.className = 'modal-header';
    const h3 = document.createElement('h3'); h3.textContent = 'Palette from image';
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'btn-icon'; close.setAttribute('aria-label', 'Close');
    close.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    close.onclick = () => this._dismiss();
    head.append(h3, close);

    const body = document.createElement('div');
    body.className = 'modal-body stack';
    const preview = document.createElement('img');
    preview.src = imgUrl; preview.alt = 'Your uploaded image, shown for preview only'; preview.className = 'image-preview';
    const note = document.createElement('p');
    note.className = 'muted small';
    note.textContent = 'Processed entirely in your browser — the image is never uploaded or stored. Only the colors below are kept (per your storage choice).';
    const row = document.createElement('div');
    row.className = 'row gap-2 aic';
    const lab = document.createElement('label'); lab.className = 'muted small'; lab.textContent = 'Colors';
    const sel = document.createElement('select');
    sel.dataset.count = '';
    [3, 4, 5, 6, 7, 8].forEach(c => { const o = document.createElement('option'); o.value = c; o.textContent = c; if (c === colors.length || (c === 5 && !sel.value)) o.selected = true; sel.append(o); });
    sel.onchange = () => { /* re-extract with new count from the cached decoded image */ this._reextract(+sel.value); };
    row.append(lab, sel);
    const swatches = document.createElement('div');
    swatches.className = 'image-swatches';
    this._renderSwatches(swatches, colors);
    const nameRow = document.createElement('div');
    nameRow.className = 'row gap-2 aic';
    const nl = document.createElement('label'); nl.className = 'muted small'; nl.htmlFor = 'img-pal-name'; nl.textContent = 'Name';
    const ni = document.createElement('input');
    ni.id = 'img-pal-name'; ni.type = 'text'; ni.value = name; ni.maxLength = 60; ni.className = 'input';
    nameRow.append(nl, ni);
    body.append(preview, note, row, swatches, nameRow);

    const foot = document.createElement('div');
    foot.className = 'modal-footer';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'btn-ghost'; cancel.textContent = 'Cancel';
    cancel.onclick = () => this._dismiss();
    const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'btn-primary'; apply.textContent = 'Add palette';
    apply.onclick = () => {
      const nm = (ni.value || 'From image').trim().slice(0, 60);
      this.onApply({ colors: this._lastColors || colors, name: nm });
      this._dismiss();
      this.toast(`Created "${nm}" from your image`);
    };
    foot.append(cancel, apply);

    dlg.append(card); card.append(head, body, foot);
    document.body.append(dlg);
    this._modal = dlg; this._lastColors = colors; this._img = null;
    // Keep the decoded image around so a count change can re-extract without re-reading the file.
    this._cacheImage(imgUrl);
    dlg.addEventListener('close', () => this._dismiss());
    dlg.showModal?.();
  }

  _cacheImage(url) {
    const img = new Image();
    img.src = url;
    // Guard against a stale decode overwriting the live image. If a second image is picked during
    // this one's load, _renderModal revokes `url` and reassigns this._url to the new url — but a
    // revoked object URL does NOT abort an in-flight image load, so this onload could fire AFTER the
    // new image's onload and overwrite this._img with the wrong (stale) image, breaking _reextract.
    // Only commit if this._url still points at the url we started loading. See audit FINAL-3.
    img.onload = () => { if (this._url === url) this._img = img; };
  }

  _reextract(count) {
    if (!this._img) return;
    const colors = extractFromImage(this._img, count);
    this._lastColors = colors;
    const sw = this._modal?.querySelector('.image-swatches');
    if (sw) this._renderSwatches(sw, colors);
  }

  _renderSwatches(el, colors) {
    el.innerHTML = '';
    colors.forEach(hex => {
      const s = document.createElement('div');
      s.className = 'image-swatch';
      s.style.background = hex;
      s.title = hex;
      const t = document.createElement('span'); t.textContent = hex;
      s.append(t);
      el.append(s);
    });
  }

  _dismiss() {
    if (this._modal) { this._modal.close?.(); this._modal.remove(); this._modal = null; }
    if (this._url) { URL.revokeObjectURL(this._url); this._url = null; this._img = null; }
  }
}
