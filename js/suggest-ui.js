import { suggest, EXAMPLE_QUERIES } from './smart-engine.js';
import { ColorEngine as C } from './color-engine.js';
import { Consent } from './consent.js';

const $ = id => document.getElementById(id);
const STORE = 'ps-suggest';
const PAGE = 3, POOL = 12;
const ROLES = ['Background', 'Surface', 'Primary', 'Accent', 'Text'];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Dialog UI around the offline suggestion engine. Everything user-visible is built with textContent (no HTML injection). */
export class SuggestManager {
  /**
   * @param onUse        ({colors, name, mode:'new'|'replace', query}) => void
   * @param hasWorkspace () => boolean   true when a project/palette is open (enables “Replace current”)
   */
  constructor({ onUse, hasWorkspace, toast }) {
    this.onUse = onUse; this.hasWorkspace = hasWorkspace; this.toast = toast || (() => {});
    this.excluded = new Map();          // concept id → name the user chose to ignore
    this.offset = 0; this.timer = null;
    this.#bind();
    this.#renderExamples();
  }

  // ---------- setup ----------
  #bind() {
    ['btn-suggest', 'btn-welcome-suggest'].forEach(id => $(id)?.addEventListener('click', () => this.open()));
    const modal = $('suggest-modal');
    modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => modal.close()));
    modal.addEventListener('close', () => clearTimeout(this.timer));
    $('sg-query').addEventListener('input', () => { clearTimeout(this.timer); this.timer = setTimeout(() => { this.excluded.clear(); this.run(); }, 180); });
    for (const id of ['sg-contrast', 'sg-mode', 'sg-temp', 'sg-cvd']) $(id).addEventListener('change', () => this.run());
    $('sg-brand').addEventListener('input', () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), 250); });
    $('sg-brand-pick').addEventListener('input', e => { $('sg-brand').value = e.target.value; this.run(); });
    $('sg-brand-clear').addEventListener('click', () => { $('sg-brand').value = ''; this.run(); });
    $('sg-more').addEventListener('click', () => { this.offset = this.atEnd ? 0 : this.offset + PAGE; this.run(false); });
    $('sg-reset').addEventListener('click', () => this.reset());
  }

  #renderExamples() {
    const box = $('sg-examples');
    box.textContent = '';
    EXAMPLE_QUERIES.forEach(q => {
      const b = el('button', 'sg-chip', q);
      b.type = 'button';
      b.addEventListener('click', () => { $('sg-query').value = q; this.excluded.clear(); this.run(); $('sg-query').focus(); });
      box.appendChild(b);
    });
  }

  // ---------- state ----------
  #load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!s || typeof s !== 'object') return;
      if (typeof s.query === 'string') $('sg-query').value = s.query.slice(0, 500);
      for (const [id, key, allowed] of [['sg-contrast', 'contrast', ['any', 'AA', 'AAA']], ['sg-mode', 'mode', ['any', 'light', 'dark']], ['sg-temp', 'temp', ['any', 'warm', 'cool', 'neutral']]])
        if (allowed.includes(s[key])) $(id).value = s[key];
      $('sg-cvd').checked = !!s.cvd;
      $('sg-brand').value = C.normalizeHex(s.brand) || '';
    } catch { /* ignore corrupt storage */ }
  }

  #save() {
    try {
      if (!Consent.allows('preferences')) return;   // don't persist the suggest query unless consented
      localStorage.setItem(STORE, JSON.stringify({
        query: $('sg-query').value.slice(0, 500), contrast: $('sg-contrast').value, mode: $('sg-mode').value,
        temp: $('sg-temp').value, cvd: $('sg-cvd').checked, brand: C.normalizeHex($('sg-brand').value) || ''
      }));
    } catch { /* storage may be unavailable */ }
  }

  reset() {
    $('sg-query').value = ''; $('sg-contrast').value = 'any'; $('sg-mode').value = 'any'; $('sg-temp').value = 'any';
    $('sg-cvd').checked = false; $('sg-brand').value = ''; this.excluded.clear(); this.run();
    $('sg-query').focus();
  }

  open() {
    this.#load();
    this.excluded.clear(); this.offset = 0;
    $('suggest-modal').showModal();
    this.run();
    $('sg-query').focus();
  }

  // ---------- running ----------
  run(resetOffset = true) {
    if (resetOffset) this.offset = 0;
    const brandRaw = $('sg-brand').value.trim();
    const brand = C.normalizeHex(brandRaw);
    $('sg-brand').setAttribute('aria-invalid', String(!!brandRaw && !brand));
    if (brand) $('sg-brand-pick').value = brand;
    $('sg-brand-pick').classList.toggle('unset', !brand);   // dimmed until a brand color is actually set

    const query = $('sg-query').value;
    const opts = {
      contrast: $('sg-contrast').value, mode: $('sg-mode').value, temperature: $('sg-temp').value, cvdSafe: $('sg-cvd').checked,
      brand, limit: PAGE, offset: this.offset, excludeTags: [...this.excluded.keys()]
    };
    let res = suggest(query, opts);
    if (!res.results.length && this.offset > 0) { this.offset = 0; res = suggest(query, { ...opts, offset: 0 }); }
    this.last = res;
    // "atEnd" is true when the page is short or we have paged through the whole ranked pool.
    // The engine caps its candidate pool at LIMITS.pool (12), so POOL is the right bound here —
    // res.total alone is not, because the engine only computes `offset+limit` candidates per call.
    this.atEnd = res.results.length < PAGE || this.offset + PAGE >= POOL;
    this.#save();
    this.#renderUnderstood(res);
    this.#renderNotes(res);
    this.#renderResults(res, query);
    $('sg-more').textContent = this.atEnd ? 'Back to first ideas' : 'More ideas';
    $('sg-page').textContent = res.results.length ? `Ideas ${this.offset + 1}–${this.offset + res.results.length}` : '';
  }

  // ---------- rendering ----------
  #renderUnderstood(res) {
    const box = $('sg-understood');
    box.textContent = '';
    res.matches.forEach(m => {
      const chip = el('span', 'sg-tag' + (m.negated ? ' neg' : m.constraint ? ' rule' : ''));
      chip.append(el('span', '', (m.negated ? 'not ' : '') + m.name));
      if (m.weight) chip.append(el('small', '', `${Math.round(m.weight * 100)}%`));
      const x = el('button', 'sg-x', '×');
      x.type = 'button'; x.title = `Ignore “${m.name}”`; x.setAttribute('aria-label', `Ignore ${m.name}`);
      x.addEventListener('click', () => { this.excluded.set(m.id, m.name); this.run(); $('sg-query')?.focus(); });
      chip.append(x);
      box.appendChild(chip);
    });
    this.excluded.forEach((name, id) => {
      const chip = el('span', 'sg-tag ignored');
      chip.append(el('span', '', name));
      const b = el('button', 'sg-x', '↺');
      b.type = 'button'; b.title = `Use “${name}” again`; b.setAttribute('aria-label', `Use ${name} again`);
      b.addEventListener('click', () => { this.excluded.delete(id); this.run(); $('sg-query')?.focus(); });
      chip.append(b);
      box.appendChild(chip);
    });
    res.unmatched.slice(0, 4).forEach(u => {
      const row = el('span', 'sg-unknown');
      row.append(el('span', '', `“${u.token}” not recognised`));
      u.suggestions.forEach(s => {
        const b = el('button', 'sg-chip small', s);
        b.type = 'button'; b.title = `Replace “${u.token}” with “${s}”`;
        b.addEventListener('click', () => {
          const q = $('sg-query');
          q.value = q.value.replace(new RegExp(u.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), s);
          this.run(); q.focus();
        });
        row.append(b);
      });
      box.appendChild(row);
    });
  }

  #renderNotes(res) {
    const box = $('sg-notes');
    box.textContent = '';
    res.notes.forEach(n => box.appendChild(el('div', 'sg-note', n)));
  }

  #renderResults(res, query) {
    const box = $('sg-results');
    box.textContent = '';
    res.results.forEach(r => box.appendChild(this.#card(r, query)));
    if (!res.results.length) box.appendChild(el('p', 'muted small', 'No suggestions.'));
  }

  #card(r, query) {
    const [bg, surface, primary, accent, text] = r.colors;
    const card = el('article', 'sg-card');
    card.setAttribute('aria-label', r.name);

    const pv = el('div', 'sg-preview');
    pv.setAttribute('aria-hidden', 'true');
    const vars = { bg, surface, primary, accent, text, 'on-primary': C.readableOnAA(primary), 'on-accent': C.readableOnAA(accent), muted: C.mix(text, bg, 0.4), border: C.mix(bg, text, 0.16) };
    for (const [k, v] of Object.entries(vars)) pv.style.setProperty(`--p-${k}`, v);
    const bar = el('div', 'sg-pv-bar'); bar.append(el('i', 'sg-pv-dot'), el('b', '', 'Brand'), el('span', 'sg-pv-link', 'Docs'));
    const body = el('div', 'sg-pv-body');
    const actions = el('div', 'sg-pv-row'); actions.append(el('span', 'sg-pv-btn', 'Get started'), el('span', 'sg-pv-badge', 'New'));
    body.append(el('strong', '', 'Your headline'), el('small', '', 'Supporting text sits calmly here.'), actions);
    const tile = el('div', 'sg-pv-tile', 'Card');
    pv.append(bar, body, tile);

    const info = el('div', 'sg-info');
    const head = el('div', 'row between gap-2');
    head.append(el('h4', 'sg-title', r.name), el('span', 'sg-score', r.scoreKind === 'match' ? `${r.match}% match` : `Quality ${r.match}`));

    const strip = el('div', 'sg-strip');
    r.colors.forEach((c, i) => {
      const b = el('button', 'sg-sw');
      b.type = 'button'; b.style.background = c;
      b.title = `${ROLES[i]} ${c} — click to copy`; b.setAttribute('aria-label', `Copy ${ROLES[i]} ${c}`);
      b.append(el('span', '', c.toUpperCase().slice(1)));
      b.style.color = C.readableOnAA(c);
      b.addEventListener('click', () => this.#copy(c));
      strip.appendChild(b);
    });

    const badges = el('div', 'sg-badges');
    const add = (t, cls = '') => badges.appendChild(el('span', 'sg-badge ' + cls, t));
    add(r.wcag === 'basic' ? 'Readable' : `WCAG ${r.wcag}`, r.wcag === 'AAA' ? 'good' : r.wcag === 'AA' ? 'ok' : '');
    add(r.cvdSafe ? 'Color-blind safe' : 'Check color-blind', r.cvdSafe ? 'ok' : 'warn');
    add(r.dark ? 'Dark' : 'Light'); add(r.temperature[0].toUpperCase() + r.temperature.slice(1));
    r.relaxed.forEach(x => add(`relaxed: ${x}`, 'warn'));

    const why = el('details', 'sg-why');
    why.append(el('summary', '', 'Why this palette'));
    const ul = el('ul'); r.why.forEach(w => ul.appendChild(el('li', '', w))); why.append(ul);

    const actionsBar = el('div', 'sg-actions');
    const mk = (label, icon, cls, fn, disabled = false, title = '') => {
      const b = el('button', cls); b.type = 'button'; b.disabled = disabled; if (title) b.title = title;
      const i = el('i', `fa-solid fa-${icon}`); b.append(i, document.createTextNode(' ' + label));
      b.addEventListener('click', fn); return b;
    };
    const has = this.hasWorkspace();
    actionsBar.append(
      mk(has ? 'Add as new palette' : 'Create project', 'plus', 'btn-primary', () => this.#use(r, 'new', query)),
      mk('Replace current', 'right-left', 'btn-ghost', () => this.#use(r, 'replace', query), !has, has ? 'Replaces the colors of the open palette (undo with Ctrl+Z)' : 'Open a project first'),
      mk('Copy', 'copy', 'btn-ghost', () => this.#copy(r.colors.join(', ')))
    );

    info.append(head, strip, badges, why, actionsBar);
    card.append(pv, info);
    return card;
  }

  #use(r, mode, query) {
    $('suggest-modal').close();
    this.onUse({ colors: r.colors, name: r.name, mode, query });
  }

  async #copy(text) {
    try { await navigator.clipboard.writeText(text); this.toast(`Copied ${text.length > 40 ? text.slice(0, 40) + '…' : text}`); }
    catch { this.toast('Copy failed — your browser blocked clipboard access'); }
  }
}
