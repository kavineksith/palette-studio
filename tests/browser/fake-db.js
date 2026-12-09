/** In-memory stand-in for js/db.js (same method names) so the UI can be tested in a browser without sql.js/CDN access. */
export class FakeDB {
  constructor() { this.p = []; this.pal = []; this.lab = []; this.pl = []; this.cn = []; this.id = 1; }
  #id() { return this.id++; }
  listProjects() { return [...this.p].sort((a, b) => a.position - b.position || a.id - b.id); }
  getProject(id) { return this.p.find(x => x.id === id); }
  createProject(name, parentId = null, color = '#6366f1') { const r = { id: this.#id(), name, parent_id: parentId, color, position: this.p.length, uuid: 'u' + this.id, created_at: '', updated_at: '' }; this.p.push(r); return r; }
  renameProject(id, n) { this.getProject(id).name = n; }
  deleteProject(id) { this.p = this.p.filter(x => x.id !== id); this.pal = this.pal.filter(x => x.project_id !== id); }
  reorderProjects(ids) { ids.forEach((id, i) => { this.getProject(id).position = i; }); }
  listPalettes(pid) { return this.pal.filter(x => x.project_id === pid); }
  getPalette(id) { return this.pal.find(x => x.id === id); }
  createPalette(pid, name, colors = [], meta = {}) { const r = { id: this.#id(), project_id: pid, name, colors: JSON.stringify(colors), meta: JSON.stringify(meta), uuid: 'p' + this.id }; this.pal.push(r); return r; }
  updatePalette(id, colors) { this.getPalette(id).colors = JSON.stringify(colors); }
  renamePalette(id, n) { this.getPalette(id).name = n; }
  updatePaletteMeta(id, m) { this.getPalette(id).meta = JSON.stringify(m); }
  duplicatePalette(id) { const s = this.getPalette(id); return this.createPalette(s.project_id, s.name + ' copy', JSON.parse(s.colors), JSON.parse(s.meta)); }
  deletePalette(id) { this.pal = this.pal.filter(x => x.id !== id); }
  getColorName(id, hex) { return this.cn.find(x => x.palette_id === id && x.hex === hex)?.name || null; }
  setColorName(id, hex, name) { this.cn = this.cn.filter(x => !(x.palette_id === id && x.hex === hex)); if (name) this.cn.push({ palette_id: id, hex, name }); }
  listColorNames(id) { return this.cn.filter(x => x.palette_id === id); }
  replaceColorNames(id, names) { this.cn = this.cn.filter(x => x.palette_id !== id); (names || []).forEach(n => { if (n && n.hex && n.name) this.cn.push({ palette_id: id, hex: n.hex, name: n.name }); }); }
  listLabels() { return this.lab; }
  createLabel(name, color) { const r = { id: this.#id(), name, color }; this.lab.push(r); return r; }
  deleteLabel(id) { this.lab = this.lab.filter(x => x.id !== id); this.pl = this.pl.filter(x => x.label_id !== id); }
  labelsForPalette(id) { return this.pl.filter(x => x.palette_id === id).map(x => this.lab.find(l => l.id === x.label_id)).filter(Boolean); }
  assignLabel(pid, lid) { this.pl.push({ palette_id: pid, label_id: lid }); }
  unassignLabel(pid, lid) { this.pl = this.pl.filter(x => !(x.palette_id === pid && x.label_id === lid)); }
  projectIdsByLabel() { return new Set(); }
  searchProjects(q) { return this.p.filter(x => x.name.toLowerCase().includes(q.toLowerCase())); }
  searchPalettes() { return []; }
  exportAll() { return { projects: [] }; }
  mergeBackup() { return { projects: 0, palettes: 0 }; }
}
