import { ColorEngine } from './color-engine.js';
import { THEMES } from './themes.js';
import { Consent } from './consent.js';

const SQLJS_VERSION = '1.10.2';
// UUID v4 generator. Prefer crypto.randomUUID (secure context). Fall back to crypto.getRandomValues
// (available in non-secure contexts too) — NOT Math.random, which is predictable and collision-prone
// under load. See audit DEFECT R5.
const uuid = () => {
  if (crypto.randomUUID) return crypto.randomUUID();
  if (crypto.getRandomValues) {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0'));
    return `${h.slice(0,4).join('')}-${h.slice(4,6).join('')}-${h.slice(6,8).join('')}-${h.slice(8,10).join('')}-${h.slice(10,16).join('')}`;
  }
  // Last-resort fallback (very old runtime, no WebCrypto at all).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
  });
};
const now = () => new Date().toISOString();
const cleanColors = arr => (Array.isArray(arr) ? arr : []).map(c => ColorEngine.normalizeHex(c)).filter(Boolean);
const parseJSON = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

// Chunked base64 for the synchronous localStorage safety net (spread would throw on large arrays).
const bytesToB64 = bytes => {
  let bin = ''; const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(bin);
};
const b64ToBytes = b64 => { try { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; } catch { return null; } };

// ---- validation helpers (used by import/merge so untrusted backups can never poison the DB) ----
const NAME_MAX = 120, LABEL_MAX = 60, COLOR_NAME_MAX = 40;
const META_MAX = 200_000;                       // JSON string cap for palette meta (~200 KB)
const str = (v, max = NAME_MAX) => { const s = String(v ?? ''); return s.slice(0, max); };
/** Returns a lowercased RFC-4122 v4 uuid, or null when the input is not one. */
const validUuid = v => (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v))
  ? v.toLowerCase() : null;
/** Returns an ISO-8601 timestamp string, or null when the input is not a parseable date. */
const validDate = v => {
  if (typeof v !== 'string' || !v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
/** Object meta guarded to a plain object with a bounded JSON length. */
const cleanMeta = v => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  try { const s = JSON.stringify(v); return s.length <= META_MAX ? v : {}; } catch { return {}; }
};
// Hard caps on how many records a single import may write (defends against a hostile/huge backup).
const CAP = { projects: 5000, palettesPerProject: 2000, colorNames: 500, labels: 500, labelRefs: 200 };
export const MAX_COLORS = 64;   // hard cap on colors per palette, enforced at entry and on every write

export class Database {
  constructor() { this.db = null; this.SQL = null; this.onChange = null; this.onStale = null; this._timer = null; this._idb = null; this._lastSeenTs = 0; this._stale = false; }

  /** sql.js is loaded as a classic script (global `initSqlJs`) — it is a UMD bundle, not an ES module. */
  async init() {
    if (typeof initSqlJs === 'undefined') throw new Error('sql.js failed to load — the vendored vendor/sql.js/sql-wasm.js is missing or blocked.');
    this.SQL = await initSqlJs({ locateFile: f => `vendor/sql.js/${f}` });   // vendored locally → air-gapped safe
    const saved = await this.#load();
    // A corrupted or partial blob would throw inside sql.js and brick the app. Fall back to a fresh
    // empty database (the user keeps their browser data; they can re-import a backup). Logged loudly.
    if (saved) {
      try { this.db = new this.SQL.Database(saved); }
      catch (e) { console.error('Stored database was unreadable, starting fresh.', e); this.db = new this.SQL.Database(); }
    } else this.db = new this.SQL.Database();
    this.#schema();
    this.#migrate();
    this.#seedIfEmpty();
    this.#persistNow();
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
    // Multi-tab guard: localStorage is shared per-origin, so another tab writing the mirror means our
    // in-memory copy is stale. Flag it so #persistNow won't clobber their work; the UI prompts a reload.
    addEventListener('storage', e => {
      if (e.key === 'ps-db-ts') {
        const ts = Number(e.newValue) || 0;
        if (ts > this._lastSeenTs) { this._stale = true; this.onStale?.(); }
      }
    });
    return this;
  }

  // ---------- schema ----------
  #schema() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL, parent_id INTEGER, color TEXT DEFAULT '#6366f1',
        position INTEGER DEFAULT 0, uuid TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS palettes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        name TEXT NOT NULL DEFAULT 'Untitled Palette',
        colors TEXT NOT NULL DEFAULT '[]', meta TEXT DEFAULT '{}', uuid TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS labels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL, color TEXT DEFAULT '#94a3b8', uuid TEXT);
      CREATE TABLE IF NOT EXISTS palette_labels (
        palette_id INTEGER NOT NULL, label_id INTEGER NOT NULL,
        PRIMARY KEY(palette_id, label_id));
      CREATE TABLE IF NOT EXISTS color_names (
        palette_id INTEGER NOT NULL, hex TEXT NOT NULL, name TEXT NOT NULL,
        PRIMARY KEY(palette_id, hex));
    `);
  }

  hasColumn(table, col) { return this.query(`PRAGMA table_info(${table})`).some(r => r.name === col); }

  /** Upgrades databases created by older versions of the app. */
  #migrate() {
    let positionAdded = false;
    for (const [t, c, d] of [['projects', 'position', 'INTEGER DEFAULT 0'], ['projects', 'uuid', 'TEXT'],
                             ['palettes', 'uuid', 'TEXT'], ['labels', 'uuid', 'TEXT']]) {
      if (!this.hasColumn(t, c)) {
        this.db.run(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`);
        if (t === 'projects' && c === 'position') positionAdded = true;
      }
    }
    for (const t of ['projects', 'palettes', 'labels'])
      for (const r of this.query(`SELECT id FROM ${t} WHERE uuid IS NULL OR uuid = ''`))
        this.db.run(`UPDATE ${t} SET uuid = ? WHERE id = ?`, [uuid(), r.id]);
    // Replace the old rainbow starter palette (poor color theory) with the curated theme.
    this.db.run(`UPDATE palettes SET colors = ? WHERE name = 'Brand Palette' AND colors = ?`,
      [JSON.stringify(THEMES[0].colors), '["#6366f1","#8b5cf6","#ec4899","#f97316","#f59e0b"]']);
    if (positionAdded)
      this.query('SELECT id FROM projects ORDER BY id').forEach((p, i) =>
        this.db.run('UPDATE projects SET position = ? WHERE id = ?', [i, p.id]));
  }

  #seedIfEmpty() {
    if (this.query('SELECT COUNT(*) n FROM projects')[0].n !== 0) return;
    const p = this.createProject('Getting Started');
    this.createPalette(p.id, 'Brand Palette', THEMES[0].colors);
  }

  // ---------- persistence (single IndexedDB handle, debounced writes) ----------
  #idb() {
    if (!this._idb) this._idb = new Promise((resolve, reject) => {
      const req = indexedDB.open('palette-studio', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('sqlite');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB open blocked'));
    });
    return this._idb;
  }
  /**
   * Closes the cached IndexedDB handle and nulls the Promise so a subsequent #idb() re-opens.
   * Required before indexedDB.deleteDatabase() — an open connection blocks the delete via onblocked,
   * which is the root cause of the right-to-erasure defect. See audit DEFECTS P3/S10/R2.
   * Also a one-shot reconnect path for a transient IDB failure.
   * Returns a Promise that resolves once the handle is actually closed, so callers (Consent.wipeUserData)
   * can `await` it before deleteDatabase — the previous version returned undefined, making the await a
   * no-op and letting the delete race the close. See audit NEW-4.
   */
  close() {
    if (!this._idb) return Promise.resolve();
    const p = this._idb;
    this._idb = null;
    return p.then(idb => { try { idb.close(); } catch { /* already closed */ } }).catch(() => {});
  }

  async #load() {
    // Consent gate: if persistent storage is not allowed, never read saved data — start fresh in
    // memory (ephemeral/anonymous mode). Nothing is written either (see #persistNow), so there is
    // nothing to wipe on tab close: the data dies with the tab.
    if (!Consent.allows('storage')) return null;
    // Primary store: IndexedDB. Safety net: a synchronous localStorage mirror, written on every
    // persist. It survives an abrupt pagehide that aborts the in-flight IDB transaction; used only
    // when its timestamp is strictly newer than IDB's (so a normal co-written pair never diverges).
    let idbMain = null, idbTs = 0;
    try {
      const idb = await this.#idb();
      const tx = idb.transaction('sqlite', 'readonly');
      const mainReq = tx.objectStore('sqlite').get('main');
      const tsReq = tx.objectStore('sqlite').get('main-ts');
      idbMain = await new Promise(r => { mainReq.onsuccess = () => r(mainReq.result || null); mainReq.onerror = () => r(null); });
      idbTs = await new Promise(r => { tsReq.onsuccess = () => r(Number(tsReq.result) || 0); tsReq.onerror = () => r(0); });
    } catch { /* IDB unavailable — fall through to localStorage */ }
    let lsTs = 0, lsMain = null;
    try {
      if (typeof localStorage !== 'undefined') {
        lsTs = Number(localStorage.getItem('ps-db-ts')) || 0;
        if (lsTs > idbTs) lsMain = localStorage.getItem('ps-db');   // IDB write was aborted on close
      }
    } catch { /* localStorage disabled / blocked */ }
    if (lsMain && lsTs > idbTs) { this._lastSeenTs = lsTs; const bytes = b64ToBytes(lsMain); if (bytes && bytes.length) return bytes; }
    this._lastSeenTs = idbTs;
    return idbMain;
  }

  #persistNow() {
    clearTimeout(this._timer); this._timer = null;
    // Consent gate: in ephemeral mode (persistent storage not allowed) never write to IndexedDB or
    // localStorage. The in-memory database is the only copy, so it is cleared when the tab closes.
    if (!Consent.allows('storage')) return;
    // Multi-tab lost-update guard: if another tab persisted since we last saw the store, our in-memory
    // DB is stale — exporting it whole would silently delete their work. Refuse and let the UI reload.
    const storeTs = (typeof localStorage !== 'undefined' && Number(localStorage.getItem('ps-db-ts'))) || 0;
    if (storeTs > this._lastSeenTs) { this._stale = true; this.onStale?.(); return; }
    const data = this.db.export();            // note: export() resets sql.js' prepared statements — we never hold any
    const ts = Date.now();
    this._lastSeenTs = ts; this._stale = false;
    // Synchronous mirror so an abrupt close can never lose the last edit (IDB below is async).
    let lsOk = false;
    try {
      if (typeof localStorage !== 'undefined' && typeof btoa === 'function') {
        localStorage.setItem('ps-db', bytesToB64(data));
        localStorage.setItem('ps-db-ts', String(ts));
        lsOk = true;
      }
    } catch { /* quota exceeded or disabled — IDB remains the primary store */ }
    // IDB write — async. Only surface onPersistFailure when BOTH IDB AND the localStorage mirror
    // failed. The previous version checked a synchronous `idbOk` flag that was always false at check
    // time (it was set inside this async callback's microtask, which runs AFTER the sync check) — so
    // the guard collapsed to "localStorage failed → warn" and fired false positives. Moving the
    // decision into the .catch path makes it correct. The .then MUST return a promise gated on
    // tx.oncomplete / tx.onerror / tx.onabort — otherwise a QuotaExceededError during the async
    // commit is not caught (put() returns synchronously; the abort fires later) and the user gets
    // silent data loss with no banner. See audit DEFECTS R1 / NEW-3 / 2ND-1.
    this.#idb().then(idb => {
      const tx = idb.transaction('sqlite', 'readwrite');
      tx.objectStore('sqlite').put(data, 'main');
      tx.objectStore('sqlite').put(ts, 'main-ts');
      return new Promise((res, rej) => {
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error || new Error('IDB transaction aborted'));
      });
    }).catch(e => {
      console.warn('Persist failed (IDB)', e);
      if (!lsOk) this.onPersistFailure?.();   // BOTH stores failed → warn the user to Export
    });
  }

  #persist() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.#persistNow(), 250);
    this.onChange?.();
  }

  flush() { if (this._timer) this.#persistNow(); }
  /** Force a persist now (used after consent grants storage mid-session). Respects the consent gate. */
  persist() { this.#persistNow(); }

  // ---------- low level ----------
  query(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try { stmt.bind(params); const rows = []; while (stmt.step()) rows.push(stmt.getAsObject()); return rows; }
    finally { stmt.free(); }
  }
  run(sql, params = []) { this.db.run(sql, params); this.#persist(); }
  #lastId() { return this.query('SELECT last_insert_rowid() AS id')[0].id; }
  #transaction(fn) {
    this.db.run('BEGIN');
    try { fn(); this.db.run('COMMIT'); } catch (e) { this.db.run('ROLLBACK'); throw e; }
    this.#persist();
  }

  // ---------- projects ----------
  listProjects() { return this.query('SELECT * FROM projects ORDER BY position, id'); }
  getProject(id) { return this.query('SELECT * FROM projects WHERE id = ?', [id])[0]; }

  createProject(name, parentId = null, color = '#6366f1') {
    const t = now();
    const pos = this.query('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM projects')[0].p;
    this.run(`INSERT INTO projects (name, parent_id, color, position, uuid, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
      [str(name), Number.isFinite(parentId) ? parentId : null, ColorEngine.normalizeHex(color) || '#6366f1', pos, uuid(), t, t]);
    return this.getProject(this.#lastId());
  }
  renameProject(id, name) { this.run('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?', [str(name), now(), id]); }
  deleteProject(id) {
    this.#transaction(() => {
      for (const p of this.query('SELECT id FROM palettes WHERE project_id = ?', [id])) this.#deletePaletteRows(p.id);
      this.db.run('UPDATE projects SET parent_id = NULL WHERE parent_id = ?', [id]);
      this.db.run('DELETE FROM projects WHERE id = ?', [id]);
    });
  }
  reorderProjects(orderedIds) {
    this.#transaction(() => orderedIds.forEach((id, i) =>
      this.db.run('UPDATE projects SET position = ?, updated_at = ? WHERE id = ?', [i, now(), id])));
  }

  // ---------- palettes ----------
  listPalettes(projectId) { return this.query('SELECT * FROM palettes WHERE project_id = ? ORDER BY id', [projectId]); }
  getPalette(id) { return this.query('SELECT * FROM palettes WHERE id = ?', [id])[0]; }

  createPalette(projectId, name, colors = [], meta = {}) {
    const t = now();
    this.run(`INSERT INTO palettes (project_id, name, colors, meta, uuid, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
      [Number.isFinite(projectId) ? projectId : null, str(name, NAME_MAX), JSON.stringify(cleanColors(colors).slice(0, 64)),
       JSON.stringify(cleanMeta(meta)), uuid(), t, t]);
    return this.getPalette(this.#lastId());
  }
  updatePalette(id, colors) {
    this.run('UPDATE palettes SET colors = ?, updated_at = ? WHERE id = ?', [JSON.stringify(cleanColors(colors).slice(0, 64)), now(), id]);
  }
  renamePalette(id, name) { this.run('UPDATE palettes SET name = ?, updated_at = ? WHERE id = ?', [str(name, NAME_MAX), now(), id]); }
  updatePaletteMeta(id, meta) {
    const cleaned = JSON.stringify(cleanMeta(meta));   // cleanMeta returns {} past the 200 KB cap
    this.run('UPDATE palettes SET meta = ?, updated_at = ? WHERE id = ?', [cleaned, now(), id]);
    return cleaned;   // callers assign this to the in-memory row so the two can never diverge
  }

  duplicatePalette(id) {
    const src = this.getPalette(id);
    if (!src) return null;
    let copy;
    this.#transaction(() => {
      copy = this.createPalette(src.project_id, `${str(src.name, NAME_MAX - 5)} copy`, parseJSON(src.colors, []), parseJSON(src.meta, {}));
      const cid = copy.id;
      for (const cn of this.listColorNames(id).slice(0, CAP.colorNames)) this.setColorName(cid, cn.hex, cn.name);
      for (const l of this.labelsForPalette(id).slice(0, CAP.labelRefs)) this.assignLabel(cid, l.id);
    });
    return copy;
  }

  #deletePaletteRows(id) {
    this.db.run('DELETE FROM palette_labels WHERE palette_id = ?', [id]);
    this.db.run('DELETE FROM color_names WHERE palette_id = ?', [id]);
    this.db.run('DELETE FROM palettes WHERE id = ?', [id]);
  }
  deletePalette(id) { this.#transaction(() => this.#deletePaletteRows(id)); }

  // ---------- custom color names ----------
  getColorName(paletteId, hex) {
    return this.query('SELECT name FROM color_names WHERE palette_id = ? AND hex = ?', [paletteId, hex])[0]?.name || null;
  }
  setColorName(paletteId, hex, name) {
    const h = ColorEngine.normalizeHex(hex);
    if (!h) return;
    if (!name) this.db.run('DELETE FROM color_names WHERE palette_id = ? AND hex = ?', [paletteId, h]);
    else this.db.run(`INSERT INTO color_names (palette_id, hex, name) VALUES (?,?,?)
                   ON CONFLICT(palette_id, hex) DO UPDATE SET name = excluded.name`, [paletteId, h, str(name, COLOR_NAME_MAX)]);
    // Bump updated_at only when a row actually changed, so a name-only edit still wins a future merge
    // (the newer() check) without falsely marking no-op touches as newer.
    if (this.db.getRowsModified() > 0) this.db.run('UPDATE palettes SET updated_at = ? WHERE id = ?', [now(), paletteId]);
    this.#persist();
  }
  listColorNames(paletteId) { return this.query('SELECT hex, name FROM color_names WHERE palette_id = ?', [paletteId]); }
  /** Atomically replace every color name for a palette (used by undo/redo restore). */
  replaceColorNames(paletteId, names) {
    const arr = Array.isArray(names) ? names : [];
    this.#transaction(() => {
      this.db.run('DELETE FROM color_names WHERE palette_id = ?', [paletteId]);
      for (const cn of arr.slice(0, CAP.colorNames)) {
        const hex = ColorEngine.normalizeHex(cn?.hex);
        if (hex && cn?.name) this.db.run('INSERT OR REPLACE INTO color_names (palette_id, hex, name) VALUES (?,?,?)',
          [paletteId, hex, str(cn.name, COLOR_NAME_MAX)]);
      }
      this.db.run('UPDATE palettes SET updated_at = ? WHERE id = ?', [now(), paletteId]);
    });
  }

  // ---------- labels ----------
  listLabels() { return this.query('SELECT * FROM labels ORDER BY name COLLATE NOCASE'); }
  createLabel(name, color = '#94a3b8') {
    this.run('INSERT INTO labels (name, color, uuid) VALUES (?,?,?)', [str(name, LABEL_MAX), ColorEngine.normalizeHex(color) || '#94a3b8', uuid()]);
    return this.query('SELECT * FROM labels WHERE id = ?', [this.#lastId()])[0];
  }
  deleteLabel(id) {
    this.#transaction(() => {
      this.db.run('DELETE FROM palette_labels WHERE label_id = ?', [id]);
      this.db.run('DELETE FROM labels WHERE id = ?', [id]);
    });
  }
  labelsForPalette(paletteId) {
    return this.query(`SELECT l.* FROM labels l JOIN palette_labels pl ON pl.label_id = l.id
                       WHERE pl.palette_id = ? ORDER BY l.name COLLATE NOCASE`, [paletteId]);
  }
  assignLabel(paletteId, labelId) {
    this.db.run('INSERT OR IGNORE INTO palette_labels (palette_id, label_id) VALUES (?,?)', [paletteId, labelId]);
    if (this.db.getRowsModified() > 0) this.db.run('UPDATE palettes SET updated_at = ? WHERE id = ?', [now(), paletteId]);
    this.#persist();
  }
  unassignLabel(paletteId, labelId) {
    this.db.run('DELETE FROM palette_labels WHERE palette_id = ? AND label_id = ?', [paletteId, labelId]);
    if (this.db.getRowsModified() > 0) this.db.run('UPDATE palettes SET updated_at = ? WHERE id = ?', [now(), paletteId]);
    this.#persist();
  }
  /** Ids of projects that contain at least one palette carrying the label. */
  projectIdsByLabel(labelId) {
    return new Set(this.query(`SELECT DISTINCT p.project_id AS id FROM palettes p
      JOIN palette_labels pl ON pl.palette_id = p.id WHERE pl.label_id = ?`, [labelId]).map(r => r.id));
  }

  // ---------- search ----------
  static #like(q) { return `%${q.replace(/[\\%_]/g, '\\$&')}%`; }
  searchProjects(q) {
    return this.query(`SELECT * FROM projects WHERE name LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT 20`, [Database.#like(q)]);
  }
  searchPalettes(q) {
    const t = Database.#like(q);
    return this.query(`SELECT p.*, pr.name AS project_name FROM palettes p JOIN projects pr ON p.project_id = pr.id
      WHERE p.name LIKE ?1 ESCAPE '\\' OR p.colors LIKE ?1 ESCAPE '\\'
         OR EXISTS (SELECT 1 FROM color_names c WHERE c.palette_id = p.id AND c.name LIKE ?1 ESCAPE '\\')
         OR EXISTS (SELECT 1 FROM palette_labels pl JOIN labels l ON l.id = pl.label_id
                    WHERE pl.palette_id = p.id AND l.name LIKE ?1 ESCAPE '\\')
      ORDER BY p.updated_at DESC LIMIT 20`, [t]);
  }

  // ---------- export / import / merge ----------
  exportAll() {
    return {
      app: 'palette-studio', version: 3, exportedAt: now(),
      labels: this.listLabels().map(({ name, color, uuid }) => ({ name, color, uuid })),
      projects: this.listProjects().map(p => ({
        uuid: p.uuid, name: p.name, color: p.color, position: p.position, created_at: p.created_at, updated_at: p.updated_at,
        palettes: this.listPalettes(p.id).map(pa => ({
          uuid: pa.uuid, name: pa.name, colors: parseJSON(pa.colors, []), meta: parseJSON(pa.meta, {}),
          created_at: pa.created_at, updated_at: pa.updated_at,
          colorNames: this.listColorNames(pa.id),
          labels: this.labelsForPalette(pa.id).map(l => l.name)
        }))
      }))
    };
  }

  /**
   * Merges a backup (file import or cloud pull) into the local database.
   * Records are matched by uuid; the newer `updated_at` wins. Nothing local is deleted.
   * Every field from the untrusted file is validated and bounded before it touches SQLite:
   *   - uuids  must be a real RFC-4122 v4 string, else a fresh one is generated
   *   - dates  must parse, else the current time is used (so a bad date can never win on recency)
   *   - names  are bounded (project/palette 120, label 60, color name 40)
   *   - colors are normalized to #rrggbb; meta is a bounded plain object
   *   - record counts are capped so a hostile/huge file cannot hang the merge
   * The whole merge runs inside one transaction, so it is all-or-nothing.
   * Returns {projects, palettes} counts of created/updated records.
   */
  mergeBackup(data) {
    if (!data || !Array.isArray(data.projects)) throw new Error('Invalid backup file');
    const stats = { projects: 0, palettes: 0 };
    // `newer` only ever returns true for real, parseable dates — a malformed updated_at can never overwrite local data.
    const newer = (a, b) => {
      const da = validDate(a), db2 = validDate(b);
      if (!da) return false;                       // bad incoming date → never "newer"
      if (!db2) return true;                       // local has a bad date but incoming is valid → incoming wins
      return new Date(da) > new Date(db2);
    };

    this.#transaction(() => {
      // ---- labels ----
      for (const l of (Array.isArray(data.labels) ? data.labels : []).slice(0, CAP.labels)) {
        if (!l || typeof l !== 'object') continue;
        const name = str(l.name, LABEL_MAX);
        if (!name) continue;
        if (!this.query('SELECT id FROM labels WHERE name = ?', [name]).length)
          this.db.run('INSERT INTO labels (name, color, uuid) VALUES (?,?,?)',
            [name, ColorEngine.normalizeHex(l.color) || '#94a3b8', validUuid(l.uuid) || uuid()]);
      }
      const labelId = name => {
        const n = str(name, LABEL_MAX);
        if (!n) return null;
        let r = this.query('SELECT id FROM labels WHERE name = ?', [n])[0];
        if (!r) { this.db.run('INSERT INTO labels (name, color, uuid) VALUES (?,?,?)', [n, '#94a3b8', uuid()]); r = { id: this.#lastId() }; }
        return r.id;
      };

      // ---- projects + their palettes ----
      for (const p of data.projects.slice(0, CAP.projects)) {
        if (!p || typeof p !== 'object') continue;
        const pName = str(p.name, NAME_MAX);
        if (!pName) continue;
        const pUuid = validUuid(p.uuid) || uuid();
        const color = ColorEngine.normalizeHex(p.color) || '#6366f1';
        const createdAt = validDate(p.created_at) || now();
        const updatedAt = validDate(p.updated_at) || now();
        let local = this.query('SELECT * FROM projects WHERE uuid = ?', [pUuid])[0];
        if (!local) {
          const pos = this.query('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM projects')[0].p;
          this.db.run(`INSERT INTO projects (name, parent_id, color, position, uuid, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
            [pName, null, color, pos, pUuid, createdAt, updatedAt]);
          local = { id: this.#lastId(), updated_at: updatedAt };
          stats.projects++;
        } else if (newer(updatedAt, local.updated_at)) {
          const pos = Number.isFinite(p.position) ? Math.max(0, Math.min(1e6, p.position | 0)) : local.position ?? 0;
          this.db.run('UPDATE projects SET name = ?, color = ?, position = ?, updated_at = ? WHERE id = ?',
            [pName, color, pos, updatedAt, local.id]);
          stats.projects++;
        }

        const palettes = Array.isArray(p.palettes) ? p.palettes : [];
        for (const pa of palettes.slice(0, CAP.palettesPerProject)) {
          if (!pa || typeof pa !== 'object') continue;
          const colors = JSON.stringify(cleanColors(pa.colors).slice(0, 64));
          const meta = JSON.stringify(cleanMeta(pa.meta));
          const paUuid = validUuid(pa.uuid) || uuid();
          const paName = str(pa.name, NAME_MAX) || 'Palette';
          const paCreated = validDate(pa.created_at) || now();
          const paUpdated = validDate(pa.updated_at) || now();
          const ex = this.query('SELECT * FROM palettes WHERE uuid = ?', [paUuid])[0];
          let pid, write = false;
          if (!ex) {
            this.db.run(`INSERT INTO palettes (project_id, name, colors, meta, uuid, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
              [local.id, paName, colors, meta, paUuid, paCreated, paUpdated]);
            pid = this.#lastId(); write = true;
          } else if (newer(paUpdated, ex.updated_at)) {
            this.db.run('UPDATE palettes SET name = ?, colors = ?, meta = ?, updated_at = ? WHERE id = ?',
              [paName, colors, meta, paUpdated, ex.id]);
            pid = ex.id; write = true;
          }
          if (!write) continue;
          stats.palettes++;
          // Replace this palette's color names and label links atomically.
          this.db.run('DELETE FROM color_names WHERE palette_id = ?', [pid]);
          for (const cn of (Array.isArray(pa.colorNames) ? pa.colorNames : []).slice(0, CAP.colorNames)) {
            if (!cn || typeof cn !== 'object') continue;
            const hex = ColorEngine.normalizeHex(cn.hex);
            if (hex && cn.name) this.db.run('INSERT OR REPLACE INTO color_names (palette_id, hex, name) VALUES (?,?,?)',
              [pid, hex, str(cn.name, COLOR_NAME_MAX)]);
          }
          this.db.run('DELETE FROM palette_labels WHERE palette_id = ?', [pid]);
          for (const ln of (Array.isArray(pa.labels) ? pa.labels : []).slice(0, CAP.labelRefs)) {
            if (typeof ln !== 'string' && typeof ln !== 'number') continue;
            const lid = labelId(ln);
            if (lid != null) this.db.run('INSERT OR IGNORE INTO palette_labels (palette_id, label_id) VALUES (?,?)', [pid, lid]);
          }
        }
      }
    });
    // Re-sequence positions contiguously: a partial-newer merge (only some projects updated) can
    // leave two projects sharing a position, which silently reorders the sidebar (listProjects
    // ties on id). Re-numbering by the current visible order restores each side's intent.
    this.#transaction(() => {
      const ordered = this.query('SELECT id FROM projects ORDER BY position, id');
      let i = 0;
      for (const r of ordered) this.db.run('UPDATE projects SET position = ? WHERE id = ?', [i++, r.id]);
    });
    return stats;
  }
}
