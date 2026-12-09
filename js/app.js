import { Database } from './db.js';
import { UI } from './ui.js';
import { setupOnboarding } from './onboarding.js';
import { setupEffects } from './effects.js';
import { SearchManager } from './search.js';
import { SuggestManager } from './suggest-ui.js';
import { Consent } from './consent.js';
import { ImagePaletteManager } from './image-palette.js';
import { showIntegrityBannerIfTampered } from './integrity.js';

const $ = id => document.getElementById(id);

function fatal(err) {
  console.error(err);
  const box = $('fatal');
  box.classList.remove('hidden');
  box.querySelector('[data-msg]').textContent = err?.message || String(err);
}

async function main() {
  // Public-hosting defense: verify this is the unmodified, self-contained, no-tracking app. This runs
  // as the first statement of main() (the ES module entry), so the banner shows even if a later step
  // throws. NOTE: the deferred vendor classic-scripts (sql.js, SortableJS, html2canvas) and the inline
  // theme bootstrap DO execute before this module — the integrity check cannot precede them without a
  // restructuring (move it to an inline pre-bootstrap). The banner still warns the user; the common
  // case of a hoster injecting a <script src> is still caught by the DOM scan + the strict CSP check.
  // See audit DEFECT S3 (documented residual).
  showIntegrityBannerIfTampered();
  Consent.init();                              // load the consent record BEFORE db.init — db.js reads it
  const db = await new Database().init();
  // Multi-tab guard: if another tab persisted since we loaded, our in-memory DB is stale and writes
  // are refused (db.js) — surface a non-dismissable banner so the user reloads instead of clobbering.
  db.onStale = () => $('stale-banner').classList.remove('hidden');
  // Right-to-erasure fix: when Consent revokes/withdraws storage, it must close the open IDB handle
  // BEFORE deleteDatabase or the delete stalls on `onblocked`. See audit DEFECTS P3/S10.
  Consent.setCloseDbHook(() => db.close());
  // Silent data-loss guard: if BOTH IndexedDB and the localStorage mirror fail to persist, surface a
  // DEDICATED "storage full" banner (NOT the multi-tab stale-banner, which carries the wrong message)
  // so the user can Export before closing the tab. See audit DEFECTS R1, NEW-7.
  db.onPersistFailure = () => $('persist-fail-banner').classList.remove('hidden');
  const updateDbStatus = () => {
    $('db-status').textContent = Consent.ephemeral
      ? 'SQLite ready · anonymous (cleared on close)'
      : 'SQLite ready · offline';
  };
  updateDbStatus();
  // React to consent changes made from the banner or the Privacy dialog:
  //   storage granted  → persist the current in-memory DB so the user keeps what they built
  //   storage withdrawn → Consent already wiped saved data; just refresh the status label
  Consent.onConsentChange = (now, prev) => {
    if (now.storage && !prev.storage) { db.persist(); updateDbStatus(); }
    else if (!now.storage && prev.storage) { updateDbStatus(); }
  };
  Consent.maybeShowBanner();
  $('btn-privacy')?.addEventListener('click', () => Consent.openSettings());
  // Tab close: if "Remember my choice" is off, drop the consent record so we re-prompt next visit.
  addEventListener('pagehide', () => Consent.onTabClose());

  const showBackupStatus = () => {
    let t = null; try { t = localStorage.getItem('ps-last-backup'); } catch { /* ignore */ }
    const days = t ? Math.floor((Date.now() - new Date(t)) / 864e5) : null;
    $('backup-status').textContent = t ? (days === 0 ? 'Backed up today' : `Backed up ${days}d ago`) : 'No backup yet — use Export';
  };
  // Ask the browser not to evict our data — but only when the user actually opted into persistent
  // storage. In ephemeral mode the data is meant to be cleared on close, so we must NOT request
  // persistence (that would defeat the anonymous guarantee).
  if (Consent.allows('storage')) navigator.storage?.persist?.().catch(() => {});
  const ui = new UI({ db });
  showBackupStatus();
  ui.setTheme(document.documentElement.dataset.theme || 'dark');
  ui.renderProjects();

  setupOnboarding(db, id => ui.selectProject(id, null, { focus: true }));
  setupEffects();
  new SuggestManager({ onUse: p => ui.applySuggestion(p), hasWorkspace: () => ui.hasOpenPalette(), toast: m => ui.toast(m) });
  // Image → palette: the image is decoded in-browser and never uploaded or stored; only the extracted
  // hex colors become a palette (stored per the user's storage consent, like any other palette).
  new ImagePaletteManager({ onApply: p => ui.applyImageColors(p), toast: m => ui.toast(m) }).wire();
  new SearchManager({ db, onSelectProject: id => ui.selectProject(id), onSelectPalette: (pid, palId) => ui.selectProject(pid, palId), onCreateProject: n => ui.createProjectNamed(n) });

  // Export
  const doExport = () => {
    const blob = new Blob([JSON.stringify(db.exportAll(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `palette-studio-${new Date().toISOString().slice(0, 10)}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    try { if (Consent.allows('storage')) localStorage.setItem('ps-last-backup', new Date().toISOString()); } catch { /* ignore */ }
    showBackupStatus();
    ui.toast('Exported backup JSON');
  };
  $('btn-export').addEventListener('click', doExport);
  // The persist-fail banner's Export button reuses the same path so a user warned about a failed
  // save can immediately rescue their work. See audit NEW-7.
  $('persist-fail-export')?.addEventListener('click', doExport);

  // Import (merge by uuid — never duplicates or deletes)
  const importInput = $('import-file');
  const MAX_IMPORT_BYTES = 50 * 1024 * 1024;   // 50 MB cap defends against a runaway/huge file
  $('btn-import').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    // Reset immediately so the SAME file can be re-picked while a slow read is still in flight.
    importInput.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { ui.toast('Import failed: file is too large (max 50 MB)'); return; }
    try {
      const text = await file.text();
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new Error('Not a valid JSON backup file'); }
      if (!parsed || parsed.app !== 'palette-studio') throw new Error('This does not look like a Palette Studio backup');
      const stats = db.mergeBackup(parsed);
      ui.refresh();
      ui.toast(`Import complete: ${stats.projects} project(s), ${stats.palettes} palette(s) added/updated`);
    } catch (err) { ui.toast('Import failed: ' + (err?.message || err)); }
  });

  // Initial selection / PWA shortcut
  const first = db.listProjects()[0];
  if (first) ui.selectProject(first.id); else ui.renderWorkspace();
  if (new URLSearchParams(location.search).get('action') === 'new') { history.replaceState(null, '', location.pathname); ui.newProject(); }

}

main().catch(fatal);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  // On a real update (controller was already set), reload once so the newly-activated SW's code runs.
  // First install has no prior controller, so we skip the reload and avoid a pointless first-load refresh.
  const hadController = !!navigator.serviceWorker.controller;
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.warn));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
}
