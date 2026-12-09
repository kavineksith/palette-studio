import { ColorEngine } from './color-engine.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hl = (text, q) => {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return esc(text);
  return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
};

/** Header search with inline auto-suggest (projects, palettes, and "create project"). */
export class SearchManager {
  constructor({ db, onSelectProject, onSelectPalette, onCreateProject }) {
    Object.assign(this, { db, onSelectProject, onSelectPalette, onCreateProject });
    this.input = document.getElementById('global-search');
    this.box = document.getElementById('search-suggest');
    this.items = []; this.active = -1;
    this.#bind();
  }

  #bind() {
    const i = this.input;
    i.addEventListener('focus', () => this.#render());
    // Closing on blur stops the listbox lingering open (with stale aria-expanded) when the user
    // Tabs away. Option rows preventDefault on mousedown, so a click on an option never blurs first.
    i.addEventListener('blur', () => this.#close());
    i.addEventListener('input', () => this.#render());
    i.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); this.#open() ; this.#move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this.#move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); const it = this.items[Math.max(this.active, 0)]; if (it) this.#choose(it); }
      else if (e.key === 'Escape') { this.#close(); i.blur(); }
    });
    document.addEventListener('mousedown', e => { if (!e.target.closest('.header-search')) this.#close(); });
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); i.focus(); i.select(); }
    });
  }

  #open() { this.box.classList.remove('hidden'); this.input.setAttribute('aria-expanded', 'true'); }
  #close() { this.box.classList.add('hidden'); this.input.setAttribute('aria-expanded', 'false'); this.active = -1; }

  #build(q) {
    const ql = q.toLowerCase();
    let projects = this.db.listProjects();
    if (q) {
      projects = projects.filter(p => p.name.toLowerCase().includes(ql))
        .sort((a, b) => (b.name.toLowerCase().startsWith(ql)) - (a.name.toLowerCase().startsWith(ql)));
    }
    const items = projects.slice(0, 6).map(p => ({ kind: 'project', p }));
    if (q) this.db.searchPalettes(q).slice(0, 5).forEach(p => items.push({ kind: 'palette', p }));
    if (q && !projects.some(p => p.name.toLowerCase() === ql)) items.push({ kind: 'create', name: q });
    return items;
  }

  #render() {
    const q = this.input.value.trim();
    this.items = this.#build(q); this.active = this.items.length ? 0 : -1;
    this.box.innerHTML = '';
    if (!q && this.items.length) this.box.insertAdjacentHTML('beforeend', '<div class="suggest-head">Your projects</div>');
    this.items.forEach((it, idx) => {
      const row = document.createElement('div');
      row.className = 'suggest-item'; row.id = `sg-${idx}`; row.setAttribute('role', 'option');
      if (it.kind === 'project') {
        const n = this.db.listPalettes(it.p.id).length;
        row.innerHTML = `<i class="fa-solid fa-folder" style="color:${ColorEngine.normalizeHex(it.p.color) || '#6366f1'}"></i>
          <div class="grow"><div class="fw-500 truncate">${hl(it.p.name, q)}</div><div class="muted xs">Project · ${n} palette${n === 1 ? '' : 's'}</div></div>`;
      } else if (it.kind === 'palette') {
        let cols = []; try { cols = JSON.parse(it.p.colors); } catch { /* ignore */ }
        const sw = cols.map(c => ColorEngine.normalizeHex(c)).filter(Boolean).slice(0, 5).map(c => `<span class="swatch-mini" style="background:${c}"></span>`).join('');
        row.innerHTML = `<div class="swatches">${sw}</div>
          <div class="grow"><div class="fw-500 truncate">${hl(it.p.name, q)}</div><div class="muted xs">Palette in ${esc(it.p.project_name)}</div></div>`;
      } else {
        row.innerHTML = `<i class="fa-solid fa-plus suggest-plus"></i><div class="grow"><div class="fw-500 truncate">Create project “${esc(it.name)}”</div><div class="muted xs">Press Enter</div></div>`;
      }
      row.addEventListener('mousedown', e => { e.preventDefault(); this.#choose(it); });
      row.addEventListener('mousemove', () => this.#setActive(idx));
      this.box.appendChild(row);
    });
    if (!this.items.length) this.box.innerHTML = '<div class="suggest-empty muted small">No projects yet — type a name to create one.</div>';
    this.#open(); this.#setActive(this.active);
  }

  #setActive(i) {
    this.active = i;
    this.box.querySelectorAll('.suggest-item').forEach((el, idx) => el.classList.toggle('active', idx === i));
    const el = this.box.querySelector('.suggest-item.active');
    if (el) { this.input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
  }
  #move(d) { if (this.items.length) this.#setActive((this.active + d + this.items.length) % this.items.length); }

  #choose(it) {
    if (it.kind === 'project') this.onSelectProject(it.p.id);
    else if (it.kind === 'palette') this.onSelectPalette(it.p.project_id, it.p.id);
    else this.onCreateProject(it.name);
    this.input.value = ''; this.#close(); this.input.blur();
  }
}
