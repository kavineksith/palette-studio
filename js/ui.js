import { ColorEngine } from './color-engine.js';
import { UndoManager } from './undo.js';
import { setupProjectDragDrop } from './dragdrop.js';
import { GradientManager, gradientToCSS } from './gradient.js';
import { LabelsManager } from './labels.js';
import { exportPaletteAsPNG } from './export-image.js';
import { Consent } from './consent.js';
import { MAX_COLORS } from './db.js';

import { THEMES, ROLE_LABELS } from './themes.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export class UI {
  constructor({ db }) {
    this.db = db;
    this.projectId = null;
    this.palette = null;
    this.format = 'hex';
    this.activeLabelId = null;
    this.textFilter = '';
    this.undo = new UndoManager();

    this.gradient = new GradientManager({
      getMeta: () => this.#meta(),
      getColors: () => this.getColors(),
      onSave: g => {
        const meta = this.#meta();
        g ? (meta.gradient = g) : delete meta.gradient;
        this.#saveMeta(meta);
        this.#renderGradient();
      }
    });
    this.labels = new LabelsManager({ db, onChange: () => { this.renderProjects(); this.renderLabelChips(); this.renderLabelFilter(); } });
    this.#bind();
    this.renderTemplates();
  }

  // ---------- helpers ----------
  #meta() { try { return JSON.parse(this.palette?.meta || '{}') || {}; } catch { return {}; } }
  #saveMeta(meta) {
    if (!this.palette) return;
    // updatePaletteMeta returns the cleaned JSON string (cleanMeta returns {} past the 200 KB cap);
    // assigning it here keeps the in-memory row and the DB from ever diverging.
    this.palette.meta = this.db.updatePaletteMeta(this.palette.id, meta);
  }
  getColors() {
    // Single chokepoint: every stored color is normalized here so a corrupt/legacy palette can
    // never feed a non-#rrggbb value into a style attribute, the picker, or a color-name lookup.
    try { return JSON.parse(this.palette?.colors || '[]').map(c => ColorEngine.normalizeHex(c)).filter(Boolean); }
    catch { return []; }
  }
  /** Workspace subtitle rebuilt from live data instead of string-patching the previous value. */
  #setSubtitle() {
    if (!this.palette) return;
    const n = this.getColors().length;
    const pc = this._paletteCount ?? this.db.listPalettes(this.projectId).length;
    $('workspace-subtitle').textContent = `${pc} palette${pc === 1 ? '' : 's'} · ${n} color${n === 1 ? '' : 's'} in “${this.palette.name}”`;
  }

  #bind() {
    document.querySelectorAll('.format-chip').forEach(b => b.addEventListener('click', () => this.setFormat(b.dataset.format)));
    $('btn-add-color').addEventListener('click', () => this.addColor());
    $('add-hex').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.addColor(e.target.value); } });
    $('btn-randomize').addEventListener('click', () => this.saveColors(ColorEngine.randomPalette()));
    $('btn-rule-603010').addEventListener('click', () => this.apply603010());
    document.querySelectorAll('[data-vp]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('[data-vp]').forEach(x => x.classList.toggle('active', x === b));
      $('demo-frame').style.maxWidth = b.dataset.vp;
    }));
    $('btn-fix-roles').addEventListener('click', () => this.fixRoles());
    $('btn-harmonize').addEventListener('click', () => this.harmonize());
    $('btn-export-code').addEventListener('click', () => this.openCodeExport());
    $('cvd-type').addEventListener('change', () => this.renderCvd());
    document.querySelectorAll('[data-code]').forEach(b => b.addEventListener('click', () => { this.codeFmt = b.dataset.code; this.renderCode(); }));
    $('btn-code-copy').addEventListener('click', () => this.copy($('code-output').textContent));
    $('btn-code-download').addEventListener('click', () => this.downloadCode());
    $('code-modal').querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => $('code-modal').close()));
    $('btn-new-project').addEventListener('click', () => this.newProject());
    $('btn-first-project').addEventListener('click', () => this.newProject());
    $('btn-rename-project').addEventListener('click', () => this.renameProject(this.projectId));
    $('theme-toggle').addEventListener('click', () => this.toggleTheme());
    $('menu-toggle').addEventListener('click', () => $('sidebar').classList.toggle('open'));
    $('btn-undo').addEventListener('click', () => this.doUndo());
    $('btn-redo').addEventListener('click', () => this.doRedo());
    $('btn-export-png').addEventListener('click', () => exportPaletteAsPNG($('palette-grid'), `${slug(this.palette?.name || 'palette')}.png`, m => this.toast(m)));
    $('btn-copy-gradient').addEventListener('click', () => { const c = gradientToCSS(this.#meta().gradient); if (c) this.copy(`background: ${c};`); });
    $('search-projects').addEventListener('input', e => { this.textFilter = e.target.value; this.renderProjects(); });
    $('btn-welcome-wizard').addEventListener('click', () => $('onboarding-modal').showModal());
    $('btn-welcome-import').addEventListener('click', () => $('import-file').click());
    $('btn-dismiss-tips').addEventListener('click', () => { try { if (Consent.allows('preferences')) localStorage.setItem('ps-tips-dismissed', '1'); } catch { /* ignore */ } $('tips').classList.add('hidden'); });
    $('btn-add-palette').addEventListener('click', () => this.addPalette());
    $('btn-rename-palette').addEventListener('click', () => this.renamePalette());
    $('btn-duplicate-palette').addEventListener('click', () => this.duplicatePalette());
    $('btn-delete-palette').addEventListener('click', () => this.deletePalette());

    document.addEventListener('keydown', e => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      // Never hijack undo/redo while a modal dialog (wizard, gradient, labels, suggest, code) is open —
      // the user is interacting with the dialog, not the palette behind it.
      const modalOpen = !!document.querySelector('dialog[open]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing && !modalOpen) {
        e.preventDefault(); e.shiftKey ? this.doRedo() : this.doUndo();
      }
    });
  }

  // ---------- projects ----------
  renderProjects() {
    const tree = $('project-tree');
    let projects = this.db.listProjects();
    const filtered = !!(this.textFilter || this.activeLabelId);
    if (this.textFilter) projects = projects.filter(p => p.name.toLowerCase().includes(this.textFilter.toLowerCase()));
    if (this.activeLabelId) { const ids = this.db.projectIdsByLabel(this.activeLabelId); projects = projects.filter(p => ids.has(p.id)); }

    tree.innerHTML = '';
    if (!projects.length) tree.innerHTML = `<p class="muted small p-3">${filtered ? 'No matching projects' : 'No projects yet'}</p>`;

    projects.forEach(p => {
      const item = document.createElement('div');
      item.className = 'project-item' + (p.id === this.projectId ? ' active' : '');
      item.dataset.projectId = p.id;
      item.setAttribute('role', 'listitem');
      item.tabIndex = 0;
      item.innerHTML = `
        <i class="fa-solid fa-grip-vertical drag-handle" aria-hidden="true"></i>
        <i class="fa-solid fa-folder" style="color:${esc(ColorEngine.normalizeHex(p.color) || '#6366f1')}" aria-hidden="true"></i>
        <span class="grow"><span class="truncate block">${esc(p.name)}</span>${this.#miniStrip(p.id)}</span>
        <button type="button" class="btn-icon-sm" data-act="delete" title="Delete project" aria-label="Delete ${esc(p.name)}"><i class="fa-solid fa-trash"></i></button>`;
      const open = () => { this.selectProject(p.id); $('sidebar').classList.remove('open'); };
      item.addEventListener('click', e => {
        if (e.target.closest('[data-act="delete"]')) {
          e.stopPropagation();
          if (confirm(`Delete "${p.name}" and all its palettes?`)) {
            this.db.deleteProject(p.id);
            if (this.projectId === p.id) {
              // Auto-select the first remaining project so the workspace stays usable;
              // only the truly-empty case falls through to the welcome screen.
              const remaining = this.db.listProjects();
              this.projectId = remaining.length ? remaining[0].id : null;
              this.palette = null;
            }
            this.renderProjects(); this.renderWorkspace();
          }
        } else if (!e.target.closest('.drag-handle')) open();
      });
      item.addEventListener('keydown', e => {
        // Activate on Enter AND Space (Space is the conventional key for button-like widgets).
        // Previously only Enter fired, so keyboard-only users who pressed Space got nothing.
        // See audit DEFECT T8.
        if ((e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') && e.target === item) {
          e.preventDefault(); open();
        }
      });
      tree.appendChild(item);
    });

    if (!this._sortable) this._sortable = setupProjectDragDrop(tree, ids => this.db.reorderProjects(ids));
    // Reordering a filtered subset would corrupt positions, so it is only enabled on the full list.
    this._sortable?.option('disabled', filtered);
  }

  #miniStrip(projectId) {
    let cols = [];
    try { cols = JSON.parse(this.db.listPalettes(projectId)[0]?.colors || '[]'); } catch { /* ignore */ }
    // Normalize defensively so a stray non-hex value can never break the style attribute.
    const s = cols.slice(0, 6).map(c => {
      const h = ColorEngine.normalizeHex(c); return h ? `<i style="background:${h}"></i>` : '';
    }).join('');
    return s ? `<span class="mini-strip">${s}</span>` : '';
  }

  renderTemplates() {
    const grid = $('template-grid');
    grid.innerHTML = '';
    THEMES.forEach(({ name, note, colors }) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'template';
      b.innerHTML = `<span class="template-strip">${colors.map(c => `<i style="background:${c}"></i>`).join('')}</span><span class="fw-500 small">${name}</span><span class="muted xs">${note}</span>`;
      b.onclick = () => {
        const p = this.db.createProject(`${name} project`, null, colors[2]);
        this.db.createPalette(p.id, `${name} palette`, colors);
        this.selectProject(p.id, null, { focus: true });
      };
      grid.appendChild(b);
    });
  }

  /** Used by the Smart Suggest dialog. Creates a project when none is open; 'replace' is undoable. */
  applySuggestion({ colors, name, mode, query }) {
    const meta = { smart: { query: String(query || '').slice(0, 200) } };
    const open = this.projectId && this.db.getProject(this.projectId);
    if (!open) {
      const p = this.db.createProject(String(name).slice(0, 60), null, colors[2]);
      this.db.createPalette(p.id, String(name).slice(0, 60), colors, meta);
      this.selectProject(p.id, null, { focus: true });
      this.toast('Created a project from your suggestion');
    } else if (mode === 'replace' && this.palette) {
      this.saveColors(colors);
      this.toast('Palette replaced — press Ctrl+Z to undo');
    } else {
      this.palette = this.db.createPalette(this.projectId, String(name).slice(0, 60), colors, meta);
      this.undo.clear(); this.renderProjects(); this.renderWorkspace();
      this.toast('Added as a new palette');
    }
  }

  applyImageColors({ colors, name }) {
    const meta = { source: 'image' };   // marks provenance; no image bytes are ever stored
    const open = this.projectId && this.db.getProject(this.projectId);
    if (!open) {
      const p = this.db.createProject(String(name).slice(0, 60), null, colors[Math.floor(colors.length / 2)]);
      this.db.createPalette(p.id, String(name).slice(0, 60), colors, meta);
      this.selectProject(p.id, null, { focus: true });
      this.toast(`Created "${name}" from your image`);
    } else if (this.palette) {
      this.palette = this.db.createPalette(this.projectId, String(name).slice(0, 60), colors, meta);
      this.undo.clear(); this.renderProjects(); this.renderWorkspace();
      this.toast(`Added "${name}" from your image`);
    }
  }

  hasOpenPalette() { return !!(this.projectId && this.palette && this.db.getProject(this.projectId)); }

  createProjectNamed(name) { this.selectProject(this.db.createProject(name).id); }

  selectProject(id, paletteId = null, { focus = false } = {}) {
    this.projectId = id;
    this.undo.clear();
    const palettes = this.db.listPalettes(id);
    this.palette = (paletteId && palettes.find(p => p.id === paletteId)) || palettes[0] || null;
    this.renderProjects();
    this.renderWorkspace();
    // Arriving from the welcome screen or a modal action would strand focus on <body> (the trigger
    // lived in #empty-state, which is now hidden). Move it into the workspace in those cases only.
    if (focus) $('btn-add-color')?.focus();
  }

  newProject() {
    const name = prompt('Project name', 'New Project')?.trim();
    if (!name) return;
    this.selectProject(this.db.createProject(name).id, null, { focus: true });
  }

  renameProject(id) {
    const p = this.db.getProject(id);
    const n = prompt('Rename project', p?.name || '')?.trim();
    if (!n) return;
    this.db.renameProject(id, n);
    this.renderProjects(); this.renderWorkspace();
  }

  /** Reload everything from the DB (after import / cloud merge). */
  refresh() {
    // Imported data may have overwritten the open palette (newer updated_at wins) — discard any stale
    // undo states so a post-import Ctrl+Z can't silently revert the just-imported colors.
    this.undo.clear();
    if (this.projectId && !this.db.getProject(this.projectId)) {
      // Active project vanished: fall back to the first remaining one rather than the empty state.
      const remaining = this.db.listProjects();
      this.projectId = remaining.length ? remaining[0].id : null;
      this.palette = null;
    }
    // Re-select the current palette (picking up merged colors/meta), or the project's first if it
    // vanished / was null — so an import that added palettes to the open project actually shows them.
    if (this.projectId) this.palette = (this.palette && this.db.getPalette(this.palette.id)) || this.db.listPalettes(this.projectId)[0] || null;
    else this.palette = null;
    this.renderProjects(); this.renderWorkspace(); this.renderLabelFilter();
  }

  // ---------- palettes ----------
  addPalette() {
    const name = prompt('Palette name', 'New Palette')?.trim();
    if (!name) return;
    this.palette = this.db.createPalette(this.projectId, name, ColorEngine.randomPalette());
    this.undo.clear(); this.renderWorkspace();
  }
  renamePalette() {
    const n = prompt('Rename palette', this.palette.name)?.trim();
    if (!n) return;
    this.db.renamePalette(this.palette.id, n); this.palette.name = n; this.renderWorkspace();
  }
  duplicatePalette() { this.palette = this.db.duplicatePalette(this.palette.id); this.undo.clear(); this.renderWorkspace(); }
  deletePalette() {
    if (!confirm(`Delete palette "${this.palette.name}"?`)) return;
    this.db.deletePalette(this.palette.id);
    this.palette = this.db.listPalettes(this.projectId)[0] || null;
    this.undo.clear(); this.renderWorkspace();
  }
  selectPalette(id) {
    const p = this.db.getPalette(id);
    // Reject a stale id (palette deleted in another tab, or a search hit from a different project)
    // rather than rendering a palette that doesn't belong to the open project.
    if (!p || p.project_id !== this.projectId) return;
    this.palette = p; this.undo.clear(); this.renderWorkspace();
  }

  // ---------- workspace ----------
  renderWorkspace() {
    const empty = $('empty-state'), ws = $('workspace');
    const proj = this.projectId ? this.db.getProject(this.projectId) : null;
    if (!proj) { empty.classList.remove('hidden'); ws.classList.add('hidden'); this.#updateUndoButtons(); return; }
    empty.classList.add('hidden'); ws.classList.remove('hidden');

    let palettes = this.db.listPalettes(proj.id);
    if (!this.palette || this.palette.project_id !== proj.id) this.palette = palettes[0] || null;
    if (!this.palette) {
      this.palette = this.db.createPalette(proj.id, 'Main Palette', THEMES[0].colors);
      palettes = this.db.listPalettes(proj.id);
    }
    $('workspace-title').textContent = proj.name;
    this._paletteCount = palettes.length;
    this.#setSubtitle();
    $('btn-delete-palette').disabled = palettes.length <= 1;

    const tabs = $('palette-tabs');
    tabs.innerHTML = '';
    palettes.forEach(p => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tab' + (p.id === this.palette.id ? ' active' : '');
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(p.id === this.palette.id));
      b.textContent = p.name;
      b.onclick = () => this.selectPalette(p.id);
      tabs.appendChild(b);
    });

    let showTips = true; try { showTips = !localStorage.getItem('ps-tips-dismissed'); } catch { /* ignore */ }
    $('tips').classList.toggle('hidden', !showTips);
    this.renderPalette(); this.renderBalance(); this.renderAnalysis(); this.renderCvd(); this.applyDemoColors();
    this.#renderGradient(); this.renderLabelChips(); this.renderLabelFilter(); this.#updateUndoButtons();
  }

  renderLabelChips() {
    if (!this.palette) return;
    this.labels.renderPaletteChips($('palette-label-chips'), this.palette.id, () => { this.renderLabelChips(); this.renderLabelFilter(); this.renderProjects(); });
  }
  renderLabelFilter() {
    this.labels.renderFilterBar($('label-filter-bar'), this.activeLabelId, id => { this.activeLabelId = id; this.renderProjects(); this.renderLabelFilter(); });
  }

  // Snapshot colors AND their custom names together, so undo of a picker change migrates the name
  // back to the restored hex instead of orphaning it on a color no longer in the palette.
  #snapshot() { return { colors: this.getColors(), names: this.db.listColorNames(this.palette.id) }; }
  saveColors(colors, recordUndo = true) {
    if (!this.palette) return;
    if (recordUndo) this.undo.push(this.#snapshot());
    this.db.updatePalette(this.palette.id, colors);
    this.palette.colors = JSON.stringify(colors);
    this.renderPalette(); this.renderBalance(); this.renderAnalysis(); this.renderCvd(); this.applyDemoColors(); this.#updateUndoButtons();
    this.#setSubtitle();
  }
  #restore(state) {
    if (!this.palette || !state) return;
    this.db.updatePalette(this.palette.id, state.colors);
    this.db.replaceColorNames(this.palette.id, state.names);
    this.palette.colors = JSON.stringify(state.colors);
    this.renderPalette(); this.renderBalance(); this.renderAnalysis(); this.renderCvd(); this.applyDemoColors(); this.#updateUndoButtons();
    this.#setSubtitle();
  }

  doUndo() { const prev = this.undo.undo(this.#snapshot()); if (prev) this.#restore(prev); }
  doRedo() { const next = this.undo.redo(this.#snapshot()); if (next) this.#restore(next); }
  #updateUndoButtons() { $('btn-undo').disabled = !this.undo.canUndo(); $('btn-redo').disabled = !this.undo.canRedo(); }

  formatColor(hex, fmt = this.format) {
    const all = ColorEngine.toAll(hex);
    switch (fmt) {
      case 'rgb': return all.rgb;
      case 'rgba': return all.rgba(1);
      case 'hsl': return all.hsl;
      case 'tailwind': return ColorEngine.tailwindName(hex);
      default: return all.hex;
    }
  }

  setFormat(fmt) {
    this.format = fmt;
    document.querySelectorAll('.format-chip').forEach(b => b.classList.toggle('active', b.dataset.format === fmt));
    this.renderPalette();
  }

  renderPalette() {
    const grid = $('palette-grid');
    const colors = this.getColors();
    $('palette-strip').innerHTML = colors.map(c => `<i style="background:${c}"></i>`).join('');
    const names = new Map(this.db.listColorNames(this.palette.id).map(r => [r.hex, r.name]));
    grid.innerHTML = '';
    if (!colors.length) grid.innerHTML = '<p class="muted small">This palette is empty — add a color above.</p>';

    colors.forEach((hex, i) => {
      const card = document.createElement('div');
      card.className = 'color-card';
      card.innerHTML = `
        <button type="button" class="color-swatch" style="background:${hex}" data-act="copy" title="Click to copy" aria-label="Copy ${hex}"></button>
        <div class="color-info">
          <div class="row between mb-1">
            <span class="color-hex">${esc(this.formatColor(hex))}</span>
            <button type="button" class="btn-icon-sm" data-act="copy" title="Copy" aria-label="Copy color"><i class="fa-solid fa-copy"></i></button>
          </div>
          <div class="muted xs mb-1">${esc(ColorEngine.nameColor(hex))} · ${esc(ColorEngine.tailwindName(hex))}</div>
          <input class="custom-name-input" data-act="name" placeholder="Custom name…" maxlength="40" aria-label="Custom name for ${hex}" />
          <div class="row gap-1 mt-2">
            <input type="color" class="picker" data-act="pick" aria-label="Edit color ${hex}" />
            <button type="button" class="btn-icon-sm" data-act="up" title="Move earlier" aria-label="Move earlier" ${i === 0 ? 'disabled' : ''}><i class="fa-solid fa-arrow-left"></i></button>
            <button type="button" class="btn-icon-sm" data-act="down" title="Move later" aria-label="Move later" ${i === colors.length - 1 ? 'disabled' : ''}><i class="fa-solid fa-arrow-right"></i></button>
            <button type="button" class="btn-icon-sm danger" data-act="remove" title="Remove" aria-label="Remove color"><i class="fa-solid fa-xmark"></i></button>
          </div>
        </div>`;
      const q = a => card.querySelector(`[data-act="${a}"]`);
      const nameInput = q('name'), picker = q('pick');
      nameInput.value = names.get(hex) || '';
      picker.value = hex;

      card.querySelectorAll('[data-act="copy"]').forEach(b => b.onclick = () => this.copy(this.formatColor(hex)));
      nameInput.onchange = e => this.db.setColorName(this.palette.id, hex, e.target.value.trim());
      // 'input' fires continuously while dragging inside the native picker: only preview, then commit on 'change'.
      picker.oninput = e => { card.querySelector('.color-swatch').style.background = e.target.value; };
      picker.onchange = e => {
        const next = ColorEngine.normalizeHex(e.target.value);
        if (!next || next === hex) {
          // Revert the live preview if the picker was opened then closed without a real change
          // (e.g. dragged and reverted), so the swatch never lags behind the stored color.
          card.querySelector('.color-swatch').style.background = hex;
          return;
        }
        const prevName = nameInput.value.trim();   // live value, not the render-time map (which goes stale after an inline name edit)
        this.db.setColorName(this.palette.id, hex, null);
        if (prevName) this.db.setColorName(this.palette.id, next, prevName);
        const copy = [...colors]; copy[i] = next; this.saveColors(copy);
      };
      q('up').onclick = () => { const c = [...colors]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; this.saveColors(c); };
      q('down').onclick = () => { const c = [...colors]; [c[i + 1], c[i]] = [c[i], c[i + 1]]; this.saveColors(c); };
      q('remove').onclick = () => { const c = [...colors]; c.splice(i, 1); this.saveColors(c); };
      grid.appendChild(card);
    });
  }

  addColor(value) {
    const colors = this.getColors();
    if (colors.length >= MAX_COLORS) { this.toast(`A palette holds at most ${MAX_COLORS} colors`); return; }
    let hex;
    if (value !== undefined && value.trim()) {
      hex = ColorEngine.normalizeHex(value);
      if (!hex) { this.toast('Enter a valid hex color, e.g. #6366f1'); return; }
      $('add-hex').value = '';
    } else hex = '#' + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, '0');   // [0, 0xffffff] — inclusive of pure white #ffffff (was * 0xffffff, excluded it)
    this.saveColors([...colors, hex]);
  }

  apply603010() {
    const colors = this.getColors();
    if (colors.length < 3) { this.toast('Add at least 3 colors to apply 60·30·10'); return; }
    this.saveColors(ColorEngine.apply603010(colors));
    this.toast('Reordered: dominant 60% · secondary 30% · accent 10%');
  }

  harmonize() {
    const colors = this.getColors();
    const roles = ColorEngine.assignRoles(colors);
    if (!roles) { this.toast('Add a base color first'); return; }
    const scheme = $('harmony-scheme').value;
    const dark = ColorEngine.luminance(roles.bg) < 0.3;
    this.saveColors(ColorEngine.harmonize(roles.primary, scheme, dark));
    this.toast(`Built a ${scheme} palette around your primary color`);
  }

  renderBalance() {
    const bar = $('balance-bar');
    const [a, b, c] = this.getColors();
    $('balance-section').classList.toggle('hidden', !c);
    if (!c) return;
    bar.innerHTML = [[a, 60], [b, 30], [c, 10]].map(([col, w]) =>
      `<div class="balance-seg" style="flex:${w};background:${col};color:${ColorEngine.readableOnAA(col)}"><span>${w}%</span></div>`).join('');
  }

  #namedColors() {
    const names = new Map(this.db.listColorNames(this.palette.id).map(r => [r.hex, r.name]));
    const used = new Set();
    return this.getColors().map((hex, i) => {
      let n = slug(names.get(hex) || '') || `color-${i + 1}`;
      while (used.has(n)) n += '-' + (i + 1);
      used.add(n);
      return [n, hex];
    });
  }

  openCodeExport() { this.codeFmt = this.codeFmt || 'css'; this.renderCode(); $('code-modal').showModal(); }

  #code() {
    const rows = this.#namedColors();
    const NL = '\n';
    switch (this.codeFmt) {
      case 'scss': return rows.map(([n, h]) => `$${n}: ${h};`).join(NL);
      case 'tailwind': return ['// tailwind.config.js', 'module.exports = {', '  theme: {', '    extend: {', '      colors: {',
        rows.map(([n, h]) => `        '${n}': '${h}'`).join(',' + NL), '      }', '    }', '  }', '};'].join(NL);
      case 'json': return JSON.stringify({ name: this.palette.name, colors: Object.fromEntries(rows) }, null, 2);
      default: return [':root {', ...rows.map(([n, h]) => `  --${n}: ${h};`), '}'].join(NL);
    }
  }

  renderCode() {
    document.querySelectorAll('[data-code]').forEach(b => b.classList.toggle('active', b.dataset.code === this.codeFmt));
    $('code-output').textContent = this.#code();
  }

  downloadCode() {
    const ext = { css: 'css', scss: 'scss', tailwind: 'js', json: 'json' }[this.codeFmt];
    const url = URL.createObjectURL(new Blob([$('code-output').textContent], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${slug(this.palette.name) || 'palette'}.${ext}` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  renderCvd() {
    const colors = this.getColors(), type = $('cvd-type').value;
    const strip = cs => cs.map(c => `<i style="background:${c}" title="${c}"></i>`).join('');
    const sim = colors.map(c => ColorEngine.simulate(c, type));
    $('cvd-original').innerHTML = strip(colors);
    $('cvd-sim').innerHTML = strip(sim);
    // Flag pairs that look alike once simulated although they differ in the original
    let clashes = 0;
    for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++)
      if (ColorEngine.distance(colors[i], colors[j]) > 60 && ColorEngine.distance(sim[i], sim[j]) < 25) clashes++;
    $('cvd-warn').textContent = clashes
      ? `${clashes} color pair${clashes === 1 ? '' : 's'} become hard to tell apart for this vision type — don't rely on color alone.`
      : 'All colors stay distinguishable for this vision type.';
  }

  toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    this.setTheme(next);
    // Only persist the theme preference if the user accepted the Preferences category.
    // Add Secure on HTTPS so the cookie is not transmitted in cleartext over an HTTP mirror or a
    // MitM downgrade. See audit DEFECT P2.
    if (Consent.allows('preferences')) {
      const secure = location.protocol === 'https:' || location.hostname === 'localhost';
      document.cookie = `theme=${next};path=/;max-age=31536000;SameSite=Lax${secure ? ';Secure' : ''}`;
    }
  }
  setTheme(t) {
    document.documentElement.dataset.theme = t;
    $('theme-toggle').innerHTML = `<i class="fa-solid fa-${t === 'dark' ? 'moon' : 'sun'}"></i>`;
  }

  renderAnalysis() {
    const panel = $('analysis-panel');
    const colors = this.getColors();
    if (!colors.length) { panel.innerHTML = '<p class="muted small">Add colors to analyze.</p>'; return; }
    panel.innerHTML = '';
    colors.forEach(bg => {
      const row = document.createElement('div');
      row.className = 'contrast-row';
      const cell = (label, fg) => {
        const r = ColorEngine.contrastRatio(bg, fg), w = ColorEngine.wcag(r);
        return `<div class="contrast-cell"><span class="xs muted">${label}</span><span class="small">${r.toFixed(2)}:1</span><span class="badge ${w.cls}">${w.level}</span></div>`;
      };
      row.innerHTML = `
        <div class="row gap-2"><span class="dot sq" style="background:${bg}"></span><span class="mono xs">${bg}</span></div>
        <div class="row gap-3">${cell('on white', '#ffffff')}${cell('on black', '#000000')}</div>`;
      panel.appendChild(row);
    });
  }

  /** Effective demo roles: automatic assignment, overridden by the user's picks (stored in palette meta). */
  #demoRoles() {
    const colors = this.getColors();
    const auto = ColorEngine.assignRoles(colors);
    if (!auto) return null;
    const ov = this.#meta().demoRoles || {};
    const roles = { ...auto };
    for (const k of Object.keys(ROLE_LABELS)) if (ov[k] && colors.includes(ov[k])) roles[k] = ov[k];
    return roles;
  }

  applyDemoColors() { this.renderDemoRoles(); this.#applyDemoVars(); this.#renderFixBanner(); }

  /** Offers to complete missing neutrals and/or put colors in role order so auto-detection is reliable. */
  #renderFixBanner() {
    const box = $('demo-fix'), colors = this.getColors();
    const roles = colors.length ? ColorEngine.assignRoles(colors) : null;
    const ordered = roles ? ColorEngine.orderByRoles(colors) : colors;
    // Hidden for the exact arrangement the user just fixed, even if an odd palette would re-sort differently.
    const needs = !!roles && ordered.join() !== colors.join() && colors.join() !== this._fixedKey;
    box.classList.toggle('hidden', !needs);
    if (!needs) return;
    const names = { bg: 'background', surface: 'surface', text: 'text' };
    $('demo-fix-msg').textContent = roles.derived.length
      ? `Your palette has no suitable ${roles.derived.map(k => names[k]).join(', ')} color, so the demo made ${roles.derived.length > 1 ? 'them' : 'it'} from your palette's hue.`
      : 'Colors are not in role order (background, surface, primary, accent, text), so roles are only guessed.';
  }

  fixRoles() {
    const next = ColorEngine.orderByRoles(this.getColors());
    this._fixedKey = next.join();
    this.saveColors(next);
    this.toast('Palette completed and arranged by role');
  }

  renderDemoRoles() {
    const wrap = $('demo-roles');
    const colors = this.getColors();
    const ov = this.#meta().demoRoles || {};
    wrap.innerHTML = '';
    if (!colors.length) return;
    for (const [key, label] of Object.entries(ROLE_LABELS)) {
      const box = document.createElement('label');
      box.className = 'role-pick';
      box.innerHTML = `<span class="dot sq" data-dot="${key}"></span><span class="role-text"><span class="xs muted">${label}</span><select class="input select-xs" data-role="${key}"></select></span>`;
      const sel = box.querySelector('select');
      sel.add(new Option('Auto', ''));
      colors.forEach(c => sel.add(new Option(c, c)));
      sel.value = colors.includes(ov[key]) ? ov[key] : '';
      sel.onchange = () => {
        const meta = this.#meta();
        meta.demoRoles = { ...(meta.demoRoles || {}) };
        sel.value ? (meta.demoRoles[key] = sel.value) : delete meta.demoRoles[key];
        if (!Object.keys(meta.demoRoles).length) delete meta.demoRoles;
        this.#saveMeta(meta);
        this.#applyDemoVars();
      };
      wrap.appendChild(box);
    }
  }

  #applyDemoVars() {
    const r = this.#demoRoles();
    const root = $('demo-preview');
    if (!r) return;
    // Use the AA-floor on-color so demo button text is legible even for mid-tone primaries — the
    // previous readableOn() could return a sub-4.5:1 color for vivid primaries, the exact case the
    // app exists for, and then the contrast-checks panel below would (correctly) flag it. T12.
    const on = c => ColorEngine.readableOnAA(c);
    const vars = {
      bg: r.bg, surface: r.surface, primary: r.primary, accent: r.accent, text: r.text,
      'on-primary': on(r.primary), 'on-accent': on(r.accent),
      muted: ColorEngine.mix(r.text, r.bg, 0.4), border: ColorEngine.mix(r.bg, r.text, 0.16)
    };
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(`--d-${k}`, v);
    document.querySelectorAll('[data-dot]').forEach(d => { d.style.background = r[d.dataset.dot]; });

    const checks = [
      ['Text on background', r.text, r.bg], ['Text on surface', r.text, r.surface],
      ['Primary button', on(r.primary), r.primary], ['Accent button', on(r.accent), r.accent],
      ['Primary on background', r.primary, r.bg], ['Muted text', vars.muted, r.bg]
    ];
    $('demo-checks').innerHTML = checks.map(([label, fg, bg]) => {
      const ratio = ColorEngine.contrastRatio(fg, bg), w = ColorEngine.wcag(ratio);
      return `<span class="check"><span class="xs muted">${label}</span><b class="xs">${ratio.toFixed(1)}:1</b><span class="badge ${w.cls}">${w.level}</span></span>`;
    }).join('');
  }

  #renderGradient() {
    const el = $('gradient-preview'), panel = $('gradient-panel');
    const css = gradientToCSS(this.#meta().gradient);
    panel.classList.toggle('hidden', !css);
    el.style.background = css || 'transparent';
  }

  async copy(text) {
    try { await navigator.clipboard.writeText(text); this.toast(`Copied: ${text.length > 40 ? text.slice(0, 40) + '…' : text}`); }
    catch { this.toast('Copy failed — your browser blocked clipboard access'); }
  }

  toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); }, 2200);
  }
}
