import { ColorEngine } from './color-engine.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class LabelsManager {
  constructor({ db, onChange }) { this.db = db; this.onChange = onChange; this.#bind(); }

  #bind() {
    const modal = document.getElementById('labels-modal');
    document.getElementById('btn-labels')?.addEventListener('click', () => this.open());
    modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => modal.close()));
    const create = () => {
      const input = document.getElementById('new-label-name');
      const name = input.value.trim();
      const color = ColorEngine.normalizeHex(document.getElementById('new-label-color').value) || '#6366f1';
      if (!name) return;
      if (this.db.listLabels().some(l => l.name.toLowerCase() === name.toLowerCase())) { alert('That label already exists.'); return; }
      this.db.createLabel(name, color);
      input.value = '';
      this.renderList(); this.onChange();
    };
    document.getElementById('btn-create-label').addEventListener('click', create);
    document.getElementById('new-label-name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); create(); } });
  }

  open() { this.renderList(); document.getElementById('labels-modal').showModal(); }

  renderList() {
    const list = document.getElementById('labels-list');
    const labels = this.db.listLabels();
    list.innerHTML = labels.length ? '' : '<p class="muted small">No labels yet.</p>';
    labels.forEach(l => {
      const row = document.createElement('div');
      row.className = 'label-row';
      row.innerHTML = `
        <div class="row gap-2"><span class="dot" style="background:${esc(l.color)}"></span><span class="truncate">${esc(l.name)}</span></div>
        <button type="button" class="btn-icon-sm danger" title="Delete label" aria-label="Delete label ${esc(l.name)}"><i class="fa-solid fa-trash"></i></button>`;
      row.querySelector('button').onclick = () => {
        if (!confirm(`Delete label "${l.name}"?`)) return;
        this.db.deleteLabel(l.id); this.renderList(); this.onChange();
      };
      list.appendChild(row);
    });
  }

  #chip(l, active) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'label-chip' + (active ? ' active' : '');
    chip.style.setProperty('--c', ColorEngine.normalizeHex(l.color) || '#94a3b8');
    chip.setAttribute('aria-pressed', String(active));
    chip.innerHTML = `<i class="fa-solid fa-tag"></i> ${esc(l.name)}`;
    return chip;
  }

  renderFilterBar(container, activeLabelId, onClick) {
    container.innerHTML = '';
    this.db.listLabels().forEach(l => {
      const chip = this.#chip(l, l.id === activeLabelId);
      chip.onclick = () => onClick(l.id === activeLabelId ? null : l.id);
      container.appendChild(chip);
    });
  }

  renderPaletteChips(container, paletteId, onToggle) {
    const assigned = new Set(this.db.labelsForPalette(paletteId).map(l => l.id));
    container.innerHTML = '';
    this.db.listLabels().forEach(l => {
      const chip = this.#chip(l, assigned.has(l.id));
      chip.onclick = () => {
        assigned.has(l.id) ? this.db.unassignLabel(paletteId, l.id) : this.db.assignLabel(paletteId, l.id);
        onToggle();
      };
      container.appendChild(chip);
    });
  }
}
