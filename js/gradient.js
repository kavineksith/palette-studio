import { ColorEngine } from './color-engine.js';

export function gradientToCSS(g) {
  if (!g || !Array.isArray(g.stops) || !g.stops.length) return '';
  const stops = [...g.stops]
    .filter(s => s && typeof s === 'object')   // a corrupt import may store null stop elements — guard the render path
    .map(s => ({ color: ColorEngine.normalizeHex(s.color) || '#000000', pos: Math.max(0, Math.min(100, Number(s.pos) || 0)) }))
    .sort((a, b) => a.pos - b.pos)
    .map(s => `${s.color} ${s.pos}%`).join(', ');
  if (!stops) return '';   // every stop was null/invalid → render no gradient instead of crashing
  return g.type === 'radial' ? `radial-gradient(circle, ${stops})` : `linear-gradient(${Number(g.angle) || 0}deg, ${stops})`;
}

export class GradientManager {
  /** @param getMeta () => palette meta object   @param onSave (gradientObject | null) => void */
  constructor({ getMeta, onSave, getColors }) {
    this.getMeta = getMeta; this.onSave = onSave; this.getColors = getColors;
    this.stops = []; this.type = 'linear'; this.angle = 135;
    this.#bind();
  }

  get current() { return { type: this.type, angle: this.angle, stops: this.stops.map(s => ({ ...s })) }; }

  #bind() {
    const modal = document.getElementById('gradient-modal');
    document.getElementById('btn-gradient')?.addEventListener('click', () => this.open());
    modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => modal.close()));
    document.getElementById('gradient-type').addEventListener('change', e => {
      this.type = e.target.value;
      document.getElementById('angle-wrap').classList.toggle('hidden', this.type === 'radial');
      this.#preview();
    });
    document.getElementById('gradient-angle').addEventListener('input', e => {
      this.angle = Number(e.target.value);
      document.getElementById('angle-val').textContent = `${this.angle}°`;
      this.#preview();
    });
    document.getElementById('btn-add-stop').addEventListener('click', () => {
      this.stops.push({ color: '#ffffff', pos: 50 }); this.#renderStops(); this.#preview();
    });
    document.getElementById('btn-stops-from-palette').addEventListener('click', () => {
      const cols = (this.getColors?.() || []).slice(0, 8);
      if (cols.length < 2) return;
      this.stops = cols.map((c, i) => ({ color: c, pos: Math.round(i * 100 / (cols.length - 1)) }));
      this.#renderStops(); this.#preview();
    });
    document.getElementById('btn-clear-gradient').addEventListener('click', () => { this.onSave(null); modal.close(); });
    document.getElementById('gradient-form').addEventListener('submit', e => {
      e.preventDefault();
      if (this.stops.length < 2) { alert('A gradient needs at least two stops.'); return; }
      this.onSave(this.current); modal.close();
    });
  }

  open() {
    const g = (this.getMeta() || {}).gradient;
    // Only restore a gradient that is structurally valid; anything else (old/corrupt meta) falls back to defaults.
    const valid = g && (g.type === 'linear' || g.type === 'radial')
      && Array.isArray(g.stops) && g.stops.length >= 2
      && g.stops.every(s => s && ColorEngine.normalizeHex(s.color) && Number.isFinite(Number(s.pos)));
    if (valid) {
      this.type = g.type; this.angle = Number.isFinite(Number(g.angle)) ? Number(g.angle) : 135;
      this.stops = g.stops.map(s => ({ color: ColorEngine.normalizeHex(s.color), pos: Math.max(0, Math.min(100, Number(s.pos))) }));
    } else {
      const c = this.getColors?.() || [];
      this.type = 'linear'; this.angle = 135;
      this.stops = [{ color: c[0] || '#6366f1', pos: 0 }, { color: c[c.length - 1] || '#ec4899', pos: 100 }];
    }
    document.getElementById('gradient-type').value = this.type;
    document.getElementById('gradient-angle').value = this.angle;
    document.getElementById('angle-val').textContent = `${this.angle}°`;
    document.getElementById('angle-wrap').classList.toggle('hidden', this.type === 'radial');
    this.#renderStops(); this.#preview();
    document.getElementById('gradient-modal').showModal();
  }

  #renderStops() {
    const wrap = document.getElementById('gradient-stops');
    wrap.innerHTML = '';
    this.stops.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'stop-row';
      row.innerHTML = `
        <input type="color" aria-label="Stop color" />
        <input type="range" min="0" max="100" aria-label="Stop position" />
        <span class="stop-pos"></span>
        <button type="button" class="btn-icon-sm" title="Remove stop" aria-label="Remove stop"><i class="fa-solid fa-xmark"></i></button>`;
      const color = row.querySelector('input[type=color]'), range = row.querySelector('input[type=range]'), pos = row.querySelector('.stop-pos');
      color.value = s.color; range.value = s.pos; pos.textContent = `${s.pos}%`;
      color.oninput = e => { s.color = e.target.value; this.#preview(); };
      range.oninput = e => { s.pos = Number(e.target.value); pos.textContent = `${s.pos}%`; this.#preview(); };
      row.querySelector('button').onclick = () => { this.stops.splice(i, 1); this.#renderStops(); this.#preview(); };
      wrap.appendChild(row);
    });
  }

  #preview() {
    document.getElementById('gradient-modal-preview').style.background = gradientToCSS(this.current);
  }
}
