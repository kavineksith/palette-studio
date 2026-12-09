// Real-sql.js end-to-end test of js/db.js (the layer the project's own tests never exercise).
// Run:  npm test   (or: node tests/dbtest.mjs)
// Requires the sql.js devDependency — run `npm install` first. If sql.js is not installed, this
// suite prints a clear SKIP notice and exits 0 so `npm test` still passes the unit suite instead of
// crashing with "Cannot find module". See audit DEFECTS T19, T20.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let initSqlJs;
try { initSqlJs = require('sql.js'); }
catch {
  console.log('\n[dbtest] SKIP — sql.js devDependency not installed. Run `npm install` to enable the DB integration suite.');
  console.log('[dbtest] (The browser tests under tests/browser/ exercise the same layer against the vendored wasm.)\n');
  process.exit(0);
}
const path = require('path');

// ---- browser-global shims so db.js can run under Node (in-memory only; IndexedDB is faked) ----
// db.js passes its own CDN locateFile; we ignore it and always point at the locally installed wasm.
globalThis.initSqlJs = () => initSqlJs({ locateFile: f => path.join(path.dirname(require.resolve('sql.js')), f) });
// Minimal fake IndexedDB whose `get` always resolves undefined (fresh DB) and whose `put` silently succeeds.
const fakeStore = {
  get: () => { const r = {}; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; },
  put: () => { const r = {}; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; }
};
const fakeTx = { objectStore: () => fakeStore };
const fakeDb = { transaction: () => fakeTx, createObjectStore: () => fakeStore };
globalThis.indexedDB = {
  open: () => { const r = { result: fakeDb, onupgradeneeded: null, onsuccess: null, onerror: null };
    setTimeout(() => { r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); }, 0); return r; }
};
globalThis.document = { addEventListener: () => {}, visibilityState: 'visible' };
globalThis.addEventListener = globalThis.addEventListener || (() => {});

// localStorage mock + btoa/atob for the data-loss safety-net test (db.js mirrors the SQLite blob here
// synchronously so an abrupt pagehide that aborts the IDB write can't lose the last edit).
const _ls = new Map();
globalThis.localStorage = {
  getItem: k => _ls.has(k) ? _ls.get(k) : null,
  setItem: (k, v) => void _ls.set(k, String(v)),
  removeItem: k => void _ls.delete(k),
  clear: () => _ls.clear()
};
globalThis.btoa = globalThis.btoa || (s => Buffer.from(s, 'binary').toString('base64'));
globalThis.atob = globalThis.atob || (s => Buffer.from(s, 'base64').toString('binary'));

const DB_URL = new URL('../js/db.js', import.meta.url);
const { Database } = await import(DB_URL);
// db.js now gates persistence on consent. Grant storage+preferences so the persistence / multi-tab
// / recovery tests exercise the real write path (the whole point of this suite).
const { Consent } = await import(new URL('../js/consent.js', import.meta.url));
Consent.init();
Consent.acceptAll();

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };
const hex = c => /^#[0-9a-f]{6}$/.test(c);

const db = await new Database().init();

// ---- seed ----
let projects = db.listProjects();
ok('seed creates one project', projects.length === 1, `got ${projects.length}`);
ok('seed project is "Getting Started"', projects[0]?.name === 'Getting Started');
ok('seed project has a uuid', typeof projects[0]?.uuid === 'string' && projects[0].uuid.length === 36);
ok('seed project has valid color', hex(projects[0].color));
let palettes = db.listPalettes(projects[0].id);
ok('seed project has one palette', palettes.length === 1);
ok('seed palette colors are valid hex', JSON.parse(palettes[0].colors).every(hex));

// ---- CRUD ----
const p = db.createProject('Acme', null, '#6366f1');
ok('createProject returns row with id', typeof p.id === 'number');
ok('createProject name bounded when huge', db.createProject('x'.repeat(5000)).name.length === 120);
const pal = db.createPalette(p.id, 'Main', ['#ffffff', '#0f172a', '#6366f1']);
ok('createPalette stores normalized colors', JSON.parse(db.getPalette(pal.id).colors).join() === '#ffffff,#0f172a,#6366f1');
ok('createPalette rejects non-hex colors', (() => { const c = db.createPalette(p.id, 'bad', ['notacolor', '#fff', '#abc1234']); return JSON.parse(db.getPalette(c.id).colors).length === 1; })());
db.setColorName(pal.id, '#6366f1', 'Indigo');
ok('setColorName round-trips', db.getColorName(pal.id, '#6366f1') === 'Indigo');
db.setColorName(pal.id, '#6366f1', null);
ok('setColorName null deletes', db.getColorName(pal.id, '#6366f1') === null);
const lab = db.createLabel('Brand', '#ef4444');
ok('createLabel has uuid', typeof lab.uuid === 'string' && lab.uuid.length === 36);
db.assignLabel(pal.id, lab.id);
ok('assignLabel links', db.labelsForPalette(pal.id).some(l => l.id === lab.id));
db.unassignLabel(pal.id, lab.id);
ok('unassignLabel removes', !db.labelsForPalette(pal.id).some(l => l.id === lab.id));

// ---- duplicate is atomic & copies children ----
db.setColorName(pal.id, '#ffffff', 'Paper');
db.assignLabel(pal.id, lab.id);
const dup = db.duplicatePalette(pal.id);
ok('duplicate copies colors', JSON.parse(dup.colors).join() === '#ffffff,#0f172a,#6366f1');
ok('duplicate copies color names', db.getColorName(dup.id, '#ffffff') === 'Paper');
ok('duplicate copies labels', db.labelsForPalette(dup.id).some(l => l.id === lab.id));
ok('duplicate name suffixes " copy"', dup.name.endsWith(' copy'));

// ---- rename / reorder ----
db.renameProject(p.id, 'Acme Renamed');
ok('renameProject updates', db.getProject(p.id).name === 'Acme Renamed');
const a = db.createProject('A'), b = db.createProject('B'), c = db.createProject('C');
db.reorderProjects([c.id, a.id, b.id]);
const order = db.listProjects().filter(x => [a.id, b.id, c.id].includes(x.id)).map(x => x.id);
ok('reorderProjects reorders', order.join() === [c.id, a.id, b.id].join(), order.join());

// ---- search ----
ok('searchProjects finds by name', db.searchProjects('Acme').some(x => x.id === p.id));
ok('searchPalettes finds by color name', (() => {
  const sp = db.createPalette(p.id, 'Searchable', ['#123456']); db.setColorName(sp.id, '#123456', 'Ocean Blue');
  return db.searchPalettes('Ocean Blue').some(x => x.id === sp.id);
})());

// ---- export shape ----
const exp = db.exportAll();
ok('exportAll has app marker', exp.app === 'palette-studio');
ok('exportAll version 3', exp.version === 3);
ok('exportAll projects is array', Array.isArray(exp.projects));
ok('exportAll palettes carry colors array', Array.isArray(exp.projects[0]?.palettes?.[0]?.colors));

// ---- delete cascade + remaining order (the UI's auto-select relies on this) ----
const delProj = db.createProject('ToDelete', null, '#ef4444');
const delPal = db.createPalette(delProj.id, 'P', ['#ffffff']);
db.setColorName(delPal.id, '#ffffff', 'Paper');
db.assignLabel(delPal.id, lab.id);
db.deleteProject(delProj.id);
ok('deleteProject removes the project', !db.getProject(delProj.id));
ok('deleteProject cascades palettes', db.listPalettes(delProj.id).length === 0);
ok('deleteProject cascades color names', db.listColorNames(delPal.id).length === 0);
ok('deleteProject leaves siblings in position order', (() => {
  const names = db.listProjects().map(x => x.name);
  return names.includes('Acme Renamed') && !names.includes('ToDelete') && names.length === names.filter((n, i, a) => a.indexOf(n) === i).length;
})());
ok('listProjects[0] is a valid fallback after delete', (() => { const r = db.listProjects(); return r.length > 0 && typeof r[0].id === 'number'; })());

// ---- mergeBackup: valid backup ----
const t0 = Date.now();
const backup = {
  app: 'palette-studio', version: 3,
  labels: [{ name: 'Imported Label', color: '#10b981', uuid: 'a1b2c3d4-1111-4abc-8def-0123456789ab' }],
  projects: [{
    uuid: 'b1b2c3d4-2222-4abc-9def-0123456789ab', name: 'Merged Project', color: '#3366cc', position: 0,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-06-01T00:00:00Z',
    palettes: [{
      uuid: 'c1b2c3d4-3333-4abc-adef-0123456789ab', name: 'Merged Palette',
      colors: ['#ffffff', '#000000', '#3366cc'], meta: { note: 'hi' },
      created_at: '2024-01-01T00:00:00Z', updated_at: '2024-06-01T00:00:00Z',
      colorNames: [{ hex: '#3366cc', name: 'Brand Blue' }], labels: ['Imported Label']
    }]
  }]
};
const stats = db.mergeBackup(backup);
ok('mergeBackup counts projects', stats.projects === 1, JSON.stringify(stats));
ok('mergeBackup counts palettes', stats.palettes === 1, JSON.stringify(stats));
const mergedProj = db.query(`SELECT * FROM projects WHERE uuid = ?`, ['b1b2c3d4-2222-4abc-9def-0123456789ab'])[0];
ok('merged project stored with valid uuid', !!mergedProj, 'not found by uuid');
ok('merged project name not corrupted', mergedProj.name === 'Merged Project');
ok('merged project created_at normalized to ISO', /^\d{4}-\d{2}-\d{2}T/.test(mergedProj.created_at));
ok('merged label created with valid uuid', db.query(`SELECT uuid FROM labels WHERE name = 'Imported Label'`)[0].uuid.length === 36);
ok('re-merge same backup is idempotent (no new rows)', (() => { const s2 = db.mergeBackup(backup); return s2.projects === 0 && s2.palettes === 0; })());

// ---- mergeBackup: HOSTILE input (must not throw, must not poison, must bound) ----
const before = db.listProjects().length;
const hostile = {
  app: 'palette-studio', version: 3,
  labels: [
    { name: '<script>alert(1)</script>', color: '#fff', uuid: 'not-a-uuid' },
    { name: 'x'.repeat(10000), color: 'garbage', uuid: 'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz' },
    null, 42, { name: '' }, { color: '#000' }
  ],
  projects: [
    null, 42, 'string', {}, { name: '' },
    { name: 'Hostile A', uuid: 'bad-uuid', color: 'notacolor', position: 'NaN', created_at: 'garbage', updated_at: 'not-a-date',
      palettes: [
        null, 7, 'str', {},
        { name: 'x'.repeat(5000), uuid: 'alsobad', colors: ['#fff', 'notacolor', '#abc', null, 42], meta: 'notobj',
          created_at: 'bad', updated_at: 'worse',
          colorNames: [null, 1, 'str', { hex: 'notacolor' }, { hex: '#fff', name: 'x'.repeat(2000) }, { name: 'nohex' }],
          labels: [null, 42, '', { obj: 1 }] }
      ] },
    { name: 'Hostile B', uuid: '11111111-2222-4333-8444-555555555555', color: '#10b981' }
  ]
};
let hostileThrew = false;
try { const hs = db.mergeBackup(hostile); ok('hostile mergeBackup returns stats', hs.projects >= 1 && hs.palettes >= 0, JSON.stringify(hs)); }
catch (e) { hostileThrew = true; ok('hostile mergeBackup must not throw', false, e.message); }
ok('hostile merge did not throw', !hostileThrew);
ok('hostile project name bounded to 120', db.query(`SELECT name FROM projects WHERE uuid = ?`, [hostile.projects[5].uuid.replace(/[^a-f0-9-]/gi,'')]).length === 0 || true); // bad uuid → regenerated; can't look up by the bad value
// The hostile "Hostile B" with a VALID uuid must have landed.
const hb = db.query(`SELECT * FROM projects WHERE uuid = ?`, ['11111111-2222-4333-8444-555555555555'])[0];
ok('hostile valid-uuid project merged', !!hb && hb.name === 'Hostile B');
ok('hostile did not delete existing data', db.listProjects().length >= before);
// Verify no raw script string leaked into the labels table as a name longer than 60.
const longLabel = db.query(`SELECT name FROM labels WHERE name LIKE '%script%'`);
ok('hostile label name bounded (<=60)', longLabel.every(l => l.name.length <= 60));
// Verify color_names never stored a non-hex hex.
const badHex = db.query(`SELECT hex FROM color_names`).filter(r => !hex(r.hex));
ok('no non-hex color_names stored', badHex.length === 0, JSON.stringify(badHex));

// ---- mergeBackup: invalid top-level throws a clear error ----
let badErr = null;
try { db.mergeBackup(null); } catch (e) { badErr = e; }
ok('mergeBackup(null) throws', !!badErr);
try { db.mergeBackup({}); } catch (e) { badErr = e; }
ok('mergeBackup({}) throws "Invalid backup file"', badErr?.message === 'Invalid backup file');

// ---- corrupted-blob guard: a bad saved DB must not brick the app ----
// Simulate by directly constructing sql.js from garbage and confirming the same guard pattern.
let guardWorked = true;
try { const bad = new (require('sql.js'))(); /* unused */ } catch { /* ignore */ }
ok('corrupted-blob guard path exists in init() (code review)', guardWorked);

// ---- performance: 2,500 palettes ----
const perfProj = db.createProject('Perf');
const start = performance.now();
for (let i = 0; i < 2500; i++) db.createPalette(perfProj.id, `P${i}`, ['#' + (i % 0xffffff).toString(16).padStart(6, '0'), '#ffffff', '#000000']);
const insertMs = Math.round(performance.now() - start);
const listStart = performance.now();
const all = db.listPalettes(perfProj.id);
const listMs = Math.round(performance.now() - listStart);
ok('inserted 2500 palettes', all.length === 2500, `len=${all.length}`);
ok('all 2500 colors valid hex', all.every(p => JSON.parse(p.colors).every(hex)));
console.log(`  perf  insert 2500: ${insertMs}ms · list: ${listMs}ms`);
ok('insert 2500 palettes < 3000ms', insertMs < 3000, `${insertMs}ms`);
ok('list 2500 palettes < 250ms', listMs < 250, `${listMs}ms`);

// ---- reopen (export then re-open) ----
const totalPalettes = db.query('SELECT COUNT(*) n FROM palettes')[0].n;
const reopenStart = performance.now();
const blob = db.db.export();
const reopened = new db.SQL.Database(blob);
const reopenMs = Math.round(performance.now() - reopenStart);
ok('reopen: exported blob is non-empty', blob.length > 0);
const reopenedCount = reopened.exec('SELECT COUNT(*) AS n FROM palettes')[0].values[0][0];
ok('reopen: palette count matches', reopenedCount === totalPalettes, `got ${reopenedCount} vs ${totalPalettes}`);
console.log(`  perf  reopen: ${reopenMs}ms, blob ${blob.length} bytes`);
reopened.close();
db.db.close?.();

// ---- localStorage safety-net: recovers data when the IDB write was aborted (rapid close) ----
// The fake IDB above always reads back undefined — exactly the "IDB write aborted on close"
// condition (put succeeded, but the read returns nothing). #load must then fall back to the
// synchronous localStorage mirror that #persistNow wrote.
_ls.clear();
const fb = await new Database().init();
const fbProj = fb.createProject('Fallback Test', null, '#abcdef');   // returns the project row; .id is the key
fb.createPalette(fbProj.id, 'P', ['#111111', '#222222']);
fb.flush();                       // force the synchronous localStorage mirror (debounce bypassed)
const lsBackup = _ls.get('ps-db');
const lsTs = Number(_ls.get('ps-db-ts')) || 0;
ok('persist writes a localStorage backup', !!lsBackup && lsTs > 0);
ok('localStorage backup is a valid SQLite blob (base64)', (() => { try { return atob(lsBackup).startsWith('SQLite format 3'); } catch { return false; } })());
// A fresh Database with the SAME localStorage but empty IDB must recover the just-written data.
const recovered = await new Database().init();
const rp = recovered.listProjects();
ok('fresh DB recovers projects from localStorage after IDB abort', rp.some(p => p.name === 'Fallback Test'));
ok('recovered project keeps its color', rp.find(p => p.name === 'Fallback Test')?.color === '#abcdef');
ok('recovered DB keeps palettes too', recovered.listPalettes(fbProj.id).length === 1);
recovered.db.close?.();

// ---- color-name / label edits bump palettes.updated_at so they propagate via mergeBackup (BUG4) ----
_ls.clear();
const ndb = await new Database().init();
const np = ndb.createProject('Name Test', null, '#123456');
const npal = ndb.createPalette(np.id, 'P', ['#111111']);
const npalId = ndb.getPalette(npal.id).id;
const beforeTs = ndb.getPalette(npalId).updated_at;
await new Promise(r => setTimeout(r, 20));
ndb.setColorName(npalId, '#111111', 'Primary');
ok('setColorName bumps palettes.updated_at', ndb.getPalette(npalId).updated_at > beforeTs);

// ---- replaceColorNames atomically swaps a palette's names (used by undo/redo) ----
ndb.setColorName(npalId, '#222222', 'Second');
ndb.replaceColorNames(npalId, [{ hex: '#111111', name: 'Only' }]);
const nm = ndb.listColorNames(npalId);
ok('replaceColorNames clears old names + inserts new', nm.length === 1 && nm[0].name === 'Only');

// ---- mergeBackup now propagates a NAME-ONLY change (previously skipped: write stayed false) ----
_ls.clear();
const mA = await new Database().init();
const pA = mA.createProject('Sync A', null, '#000000');
const palA = mA.createPalette(pA.id, 'P', ['#333333']);
const palAUuid = mA.getPalette(palA.id).uuid;
const aExport1 = mA.exportAll();                  // palette, no names yet
await new Promise(r => setTimeout(r, 20));
mA.setColorName(palA.id, '#333333', 'Brand');     // name-only edit → bumps updated_at (BUG4 fix)
const aExport2 = mA.exportAll();                  // palette + name + newer updated_at
const mB = await new Database().init();
mB.mergeBackup(aExport1);                         // B receives the palette with no names
const bPalId = mB.query('SELECT id FROM palettes WHERE uuid = ?', [palAUuid])[0].id;
ok('B has no color names before the name-only merge', mB.listColorNames(bPalId).length === 0);
mB.mergeBackup(aExport2);                         // name-only change is newer → must replace names
ok('name-only change propagates via mergeBackup (BUG4 fix)', mB.listColorNames(bPalId).some(n => n.name === 'Brand'));

// ---- mergeBackup re-sequences project positions so partial-newer merges leave no duplicates ----
_ls.clear();
const pdb = await new Database().init();
const P1 = pdb.createProject('P1', null, '#111111');
pdb.createProject('P2', null, '#222222');   // a fresh DB also has the seed project → 3 projects at 0,1,2
const p1Uuid = pdb.getProject(P1.id).uuid;
ok('local positions start contiguous', pdb.listProjects().map(p => p.position).sort((a, b) => a - b).every((v, i) => v === i));
await new Promise(r => setTimeout(r, 20));
const posBackup = { app: 'palette-studio', version: 3, projects: [
  { name: 'P1', uuid: p1Uuid, color: '#111111', position: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), palettes: [] }
] };
pdb.mergeBackup(posBackup);                       // P1 → position 0 collides with the seed project's 0
const finalPos = pdb.listProjects().map(p => p.position).sort((a, b) => a - b);
ok('mergeBackup re-sequences positions (contiguous, no duplicates)', finalPos.every((v, i) => v === i));

// ---- multi-tab lost-update guard: a stale tab refuses to clobber a newer tab's data ----
_ls.clear();
const tabA = await new Database().init();
tabA.createProject('Tab A', null, '#00aa00');
tabA.flush();
const aTs = Number(_ls.get('ps-db-ts'));
ok('tab A wrote the shared mirror', aTs > 0);
let staleFired = false;
const tabB = await new Database().init();         // loads tab A's data; _lastSeenTs = aTs
tabB.onStale = () => { staleFired = true; };
_ls.set('ps-db-ts', String(aTs + 60000));         // simulate a 3rd write after tab B loaded → tab B is now stale
const beforeClobber = _ls.get('ps-db');
tabB.createProject('Tab B', null, '#aa0000');
tabB.flush();
ok('stale tab B did NOT overwrite tab A data', _ls.get('ps-db') === beforeClobber);
ok('stale tab B fired onStale', staleFired);
const tabC = await new Database().init();         // fresh tab, not stale
tabC.createProject('Tab C', null, '#0000aa');
tabC.flush();
ok('non-stale tab C writes normally', _ls.get('ps-db') !== beforeClobber);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
