/**
 * ConsentManager — GDPR / ePrivacy / CCPA-style consent for a fully-local app.
 *
 * Palette Studio has no server, no analytics, no advertising and sends nothing anywhere. The only
 * thing that could be called "processing" is what it stores on the user's own device. This module
 * gates every one of those storage points on explicit, opt-in, granular, revocable consent.
 *
 * Categories (off by default — consent must be opt-in, never opt-out):
 *   essential     — locked on. The consent record itself + in-memory operation + the vendored
 *                   libraries. Cannot be disabled (the app would not run).
 *   preferences   — theme (light/dark) cookie + "dismiss tips" flag. Off until accepted.
 *   storage       — persistent palette/project/label data across sessions (IndexedDB + mirror).
 *                   Off until accepted. While off, db.js never writes anything, so there is nothing
 *                   to wipe on tab close — the data simply dies with the tab (anonymous/ephemeral).
 *
 * Guarantees:
 *   - First visit shows a banner; nothing is stored except the consent record once a choice is made.
 *   - Reject / "Essential only" → ephemeral mode: palettes live in memory for the session only.
 *   - Revoke (Privacy dialog) → all user data + the consent record are wiped and the page reloads to
 *     re-prompt. Revoke is always one click away from the sidebar footer.
 *   - "Remember my choice" can be turned off: then even the consent record is cleared on tab close,
 *     so the app re-prompts on the next visit (maximally privacy-protective).
 *   - Data portability: Export (JSON) works regardless of consent. Right to erasure: Revoke.
 */
const KEY = 'ps-consent';
const USER_DATA_KEYS = ['ps-db', 'ps-db-ts', 'ps-last-backup', 'ps-tips-dismissed', 'ps-suggest'];
const DEFAULT_CATS = { essential: true, preferences: false, storage: false };

export class ConsentManager {
  constructor() {
    this._state = { v: 1, ts: 0, categories: { ...DEFAULT_CATS }, remember: true };
    this.onConsentChange = null;          // (now, prev) => void  — set by app.js to react (e.g. persist)
    this._banner = null;
    this._dialog = null;
    // Hook wired by app.js: () => db.close(). Called before indexedDB.deleteDatabase so the open
    // connection does not block the delete. See audit DEFECTS P3/S10.
    this._closeDbHook = null;
  }

  /** Wire a callback that closes any open IndexedDB handle, run before erasure. Set by app.js. */
  setCloseDbHook(fn) { this._closeDbHook = fn; }

  /** Load the consent record from localStorage. Called once at startup, before db.init(). */
  init() {
    this._load();
    this._reflectStatus();   // set the privacy-mode badge immediately (avoids a flash of the default)
    return this;
  }

  _load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && p.v === 1 && p.categories) {
        // essential is ALWAYS true — never trust a stored false (a corrupt/edited record can't disable the app).
        this._state = {
          v: 1, ts: Number(p.ts) || 0,
          categories: { essential: true, preferences: !!p.categories.preferences, storage: !!p.categories.storage },
          remember: p.remember !== false,
        };
      }
    } catch { /* corrupt record — treat as undecided */ }
  }

  _save() {
    this._state.ts = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(this._state)); } catch { /* storage blocked */ }
  }

  /** Has the user made a choice yet? (If not, show the banner.) */
  get decided() { return this._state.ts > 0; }
  /** Is a category allowed? essential is always true. */
  allows(cat) { return cat === 'essential' ? true : !!this._state.categories[cat]; }
  get categories() { return { ...this._state.categories }; }
  get remember() { return this._state.remember; }
  /** Ephemeral = no persistent storage; palettes live in memory only and die with the tab. */
  get ephemeral() { return !this.allows('storage'); }
  get decidedAt() { return this._state.ts; }

  async _apply(cats, { remember } = {}) {
    const prev = this.categories;
    const next = { essential: true, preferences: !!cats.preferences, storage: !!cats.storage };
    this._state.categories = next;
    if (remember !== undefined) this._state.remember = remember;
    this._save();
    // Reflect the new consent state in the UI chrome (banner dismiss, privacy-mode badge) BEFORE the
    // await: the in-memory state is already updated, so the badge should snap immediately. The
    // previous version gated these on the wipe's completion, leaving the badge stale for up to 2s on
    // a storage-OFF transition (the Save handler does not await _apply). See audit 2ND-2.
    this._dismissBanner();
    this._reflectStatus();
    // Turning storage OFF must wipe any previously-saved user data immediately (right to erasure).
    // Await the wipe so the IDB handle is closed and the deleteDatabase completes before we fire
    // onConsentChange — the previous version called wipeUserData without await, making erasure
    // fire-and-forget on this path (the dialog-Save path, unlike revoke() which did await).
    // onConsentChange is kept AFTER the await so app.js's db.persist() (on storage-ON) can't race
    // the delete. See audit NEW-5.
    if (prev.storage && !next.storage) await this.wipeUserData({ keepConsent: true });
    this.onConsentChange?.(next, prev);
  }

  acceptAll() { this._apply({ preferences: true, storage: true }); }
  rejectAll() { this._apply({ preferences: false, storage: false }); }
  setCategories(cats, opts) { this._apply({ ...this.categories, ...cats }, opts); }

  /** Full withdrawal: wipe ALL user data AND the consent record, then reload to re-prompt. */
  async revoke() {
    // Reset the consent state BEFORE the wipe so the consent gate (db.#persistNow's
    // `if (!Consent.allows('storage')) return`) blocks writes during the ~2s wipe window. Without
    // this, storage stays `true` during the wipe, so an edit in that window re-writes the
    // just-deleted ps-db / re-opens an IDB handle behind the in-flight deleteDatabase —
    // contradicting the "Delete ALL data" button label. See audit FINAL-4.
    this._state.categories = { essential: true, preferences: false, storage: false };
    await this.wipeUserData({ keepConsent: false });
    location.reload();
  }

  /**
   * Wipe every user-data trace from this device. Async — awaits IndexedDB deletion completion.
   *   - localStorage user-data keys (synchronous → always reliable, even on tab close)
   *   - the theme cookie
   *   - the IndexedDB database — the open connection held by db.js is closed first (via the
   *     _closeDbHook wired by app.js) so deleteDatabase does not stall on `onblocked`; the delete
   *     is awaited (with a 2s safety timeout) so a subsequent reload does not race it. Previously
   *     the delete was fire-and-forget and silently blocked, leaving user data on disk after
   *     "Delete all data". See audit DEFECTS P3/S10.
   * The consent record is kept unless keepConsent=false (full revoke).
   * The service-worker cache (app HTML/JS/vendor) is intentionally NOT wiped — it is app code, not
   * user data, and wiping it would break offline use.
   */
  async wipeUserData({ keepConsent = true } = {}) {
    try { USER_DATA_KEYS.forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
    if (!keepConsent) try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    // Add Secure when on HTTPS so the cookie clear matches the set-time attributes; without it the
    // browser may keep a Secure-only theme cookie. See audit DEFECT P2.
    try {
      const secure = location.protocol === 'https:' || location.hostname === 'localhost';
      document.cookie = `theme=;path=/;max-age=0;SameSite=Lax${secure ? ';Secure' : ''}`;
    } catch { /* ignore */ }
    try { await this._closeDbHook?.(); } catch { /* db may already be closed */ }
    try {
      await new Promise(resolve => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        const req = indexedDB.deleteDatabase('palette-studio');
        req.onsuccess = finish;
        req.onerror = finish;
        req.onblocked = finish;     // no longer a silent no-op — resolves so we don't hang the reload
        setTimeout(finish, 2000);   // safety: never block the reload longer than 2s
      });
    } catch { /* IndexedDB unavailable — localStorage wipe above already covered the data */ }
  }

  /** Called on pagehide: if "remember" is off, drop the consent record too so we re-prompt next visit. */
  onTabClose() {
    if (this._state.remember === false) {
      try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    }
    // In ephemeral mode (storage OFF) the sidebar badge promises "Anonymous · cleared on close".
    // Wipe all user-data keys now so nothing survives the tab. Without this, ps-suggest — the last
    // brand/mood query, gated on 'preferences' not 'storage' in suggest-ui.js — would persist across
    // sessions in ephemeral+preferences mode, contradicting the badge. See audit FINAL-2.
    if (this.ephemeral) {
      for (const k of USER_DATA_KEYS) {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
      }
    }
  }

  // ───────────────────────── UI ─────────────────────────

  /** Show the consent banner on first visit (or if the record was cleared). Non-blocking. */
  maybeShowBanner() {
    this._reflectStatus();
    if (this.decided) return;
    if (this._banner) return;
    this._renderBanner();
  }

  /** Re-open the granular settings dialog (from the sidebar Privacy button, anytime). */
  openSettings() { this._renderDialog(); }

  _reflectStatus() {
    const badge = typeof document !== 'undefined' && document.getElementById && document.getElementById('privacy-mode');
    if (badge) {
      badge.textContent = this.ephemeral ? 'Anonymous · cleared on close' : 'Saving to this browser';
      badge.dataset.mode = this.ephemeral ? 'ephemeral' : 'persistent';
    }
  }

  _renderBanner() {
    const el = document.createElement('div');
    el.className = 'consent-banner';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Privacy choices');
    const inner = document.createElement('div');
    inner.className = 'consent-inner';
    const text = document.createElement('div');
    text.className = 'consent-text';
    const h = document.createElement('strong'); h.textContent = 'Your privacy choices';
    const p = document.createElement('p');
    p.textContent = 'Palette Studio runs entirely on your device — no server, no analytics, no tracking. ' +
      'May it remember your palettes and preferences across sessions in this browser? ' +
      'Choose Essential-only to keep everything anonymous and clear it when you close this tab.';
    text.append(h, p);
    const btns = document.createElement('div');
    btns.className = 'consent-btns';
    // Equal prominence for Accept and Reject (EDPB Guidelines 03/2020 — refusing consent must be as
    // easy as giving it). Both are filled buttons; Reject uses a neutral secondary style. Label is
    // "Reject all" to match the rejectAll() method and remove the soft "Essential only" framing.
    // See audit DEFECT P1.
    const accept = this._btn('Accept all', 'btn-primary', () => this.acceptAll());
    const reject = this._btn('Reject all', 'btn-secondary', () => this.rejectAll());
    const choices = this._btn('Choices…', 'btn-link', () => this._renderDialog());
    btns.append(accept, reject, choices);
    inner.append(text, btns);
    el.append(inner);
    document.body.append(el);
    this._banner = el;
    // Slide in.
    requestAnimationFrame(() => el.classList.add('show'));
    accept.focus();
  }

  _dismissBanner() {
    if (!this._banner) return;
    const el = this._banner;
    this._banner = null;
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }

  _renderDialog() {
    if (this._dialog) {
      // Re-sync checkbox + badge states with the live consent state. Without this, a user who
      // toggles a checkbox then cancels (or presses the X) would see their stale toggle — not the
      // actual consent state — the next time the dialog is opened, and could be misled about whether
      // storage is on. See audit FINAL-1.
      const cats = this.categories;
      const sync = (cat, val) => {
        const cb = this._dialog.querySelector(`[data-cat="${cat}"]`);
        if (!cb) return;
        cb.checked = val;
        const tag = cb.parentElement?.querySelector('.badge');
        if (tag) tag.textContent = val ? 'On' : 'Off';
      };
      sync('preferences', cats.preferences);
      sync('storage', cats.storage);
      sync('remember', this.remember);
      this._dialog.showModal?.();
      return;
    }
    const dlg = document.createElement('dialog');
    dlg.className = 'modal consent-dialog';
    dlg.setAttribute('aria-labelledby', 'privacy-title');
    const card = document.createElement('div');
    card.className = 'modal-card';
    const head = document.createElement('div');
    head.className = 'modal-header';
    const h3 = document.createElement('h3'); h3.id = 'privacy-title'; h3.textContent = 'Privacy & data choices';
    const close = this._iconBtn('xmark', 'Close', () => dlg.close());
    head.append(h3, close);
    const body = document.createElement('div');
    body.className = 'modal-body stack';

    const intro = document.createElement('p');
    intro.className = 'muted small';
    intro.textContent = 'Palette Studio is a local-only app. It stores data on your device only and never ' +
      'sends anything anywhere. Pick what it may store. You can change this anytime.';
    body.append(intro);

    const cats = this.categories;
    body.append(
      this._row('Essential', 'Required for the app to run. Stores only your consent choice. Vendored libraries (sql.js, SortableJS, html2canvas, Font Awesome, Inter & JetBrains Mono fonts) run locally.', true, true),
      this._toggleRow('preferences', 'Preferences', 'Remember your theme (light/dark) and dismissed tips. Uses a small cookie + local setting.', cats.preferences),
      this._toggleRow('storage', 'Persistent storage', 'Save your palettes, projects and labels across sessions. Without this, everything is cleared when you close the tab.', cats.storage),
    );

    const remember = this._toggleRow('remember', 'Remember my choice next visit', 'If off, even your consent choice is cleared on close and you will be asked again next visit.', this.remember);
    body.append(remember);

    const disclosure = document.createElement('p');
    disclosure.className = 'muted xs';
    disclosure.textContent = 'No cookies or storage are set until you choose. Third-party libraries are bundled ' +
      'locally under vendor/ and never contact the network. See PRIVACY.md for the full notice.';
    body.append(disclosure);

    const foot = document.createElement('div');
    foot.className = 'modal-footer';
    const save = document.createElement('button');
    save.type = 'button'; save.className = 'btn-primary'; save.textContent = 'Save choices';
    const revoke = document.createElement('button');
    revoke.type = 'button'; revoke.className = 'btn-ghost danger';
    revoke.innerHTML = '<i class="fa-solid fa-trash"></i> Delete all data & withdraw consent';
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'btn-ghost'; cancel.textContent = 'Cancel';
    cancel.onclick = () => dlg.close();
    foot.append(cancel, revoke, save);
    dlg.append(card); card.append(head, body, foot);
    document.body.append(dlg);
    this._dialog = dlg;

    save.onclick = () => {
      const prefs = body.querySelector('[data-cat="preferences"]')?.checked ?? false;
      const stor = body.querySelector('[data-cat="storage"]')?.checked ?? false;
      const rem = body.querySelector('[data-cat="remember"]')?.checked ?? true;
      this._apply({ preferences: prefs, storage: stor }, { remember: rem });
      dlg.close();
    };
    revoke.onclick = () => {
      // Confirm before destroying data — this is irreversible from the app's view.
      if (confirm('Delete ALL palettes, projects, labels and preferences from this browser, and withdraw consent? This cannot be undone.')) {
        dlg.close();
        this.revoke();
      }
    };
    dlg.addEventListener('close', () => { /* keep dialog in DOM for re-open; just hide */ });
    dlg.showModal?.();
  }

  _row(title, desc, on, locked) {
    const wrap = document.createElement('label');
    wrap.className = 'consent-row' + (locked ? ' locked' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = on; if (locked) cb.disabled = true;
    cb.dataset.cat = title.toLowerCase().split(' ')[0];
    const t = document.createElement('div');
    const st = document.createElement('strong'); st.textContent = title;
    const d = document.createElement('span'); d.className = 'muted small'; d.textContent = desc;
    t.append(st, d);
    const tag = document.createElement('span'); tag.className = 'badge'; tag.textContent = locked ? 'Always on' : 'Off';
    wrap.append(cb, t, tag);
    // keep the On/Off tag in sync for non-locked toggles
    if (!locked) cb.addEventListener('change', () => { tag.textContent = cb.checked ? 'On' : 'Off'; });
    return wrap;
  }

  _toggleRow(cat, title, desc, on) {
    const wrap = this._row(title, desc, on, false);
    const cb = wrap.querySelector('input'); cb.dataset.cat = cat;
    const tag = wrap.querySelector('.badge');
    cb.addEventListener('change', () => { tag.textContent = cb.checked ? 'On' : 'Off'; });
    return wrap;
  }

  _btn(label, cls, onclick) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = onclick;
    return b;
  }

  _iconBtn(icon, label, onclick) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-icon'; b.setAttribute('aria-label', label); b.onclick = onclick;
    b.innerHTML = `<i class="fa-solid fa-${icon}"></i>`;
    return b;
  }
}

export const Consent = new ConsentManager();
export default Consent;
