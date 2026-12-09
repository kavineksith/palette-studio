/**
 * PNG export of a palette via the vendored html2canvas. The library is bundled under
 * vendor/html2canvas/ and precached by sw.js — there is no "fetch once while online" path, so the
 * old error message that told users to go online was stale and false. See audit DEFECTS P7, R7.
 *
 * NOT A DEFECT (S7, reviewed): html2canvas rasterizes the palette grid DOM — which includes the
 * user's own palette names — into a local PNG download. This is the user's own data, rendered to a
 * file they explicitly requested, never transmitted anywhere (connect-src 'self' blocks any fetch).
 * The "user-data access" concern was reviewed and dismissed; no mitigation needed.
 *
 * @param {HTMLElement} element  the palette grid to rasterize
 * @param {string} filename       download filename
 * @param {(msg:string)=>void} [toast]  non-blocking error reporter (defaults to console + alert
 *                                      only as a last-resort fallback for headless callers)
 */
export async function exportPaletteAsPNG(element, filename = 'palette.png', toast) {
  const report = msg => { if (typeof toast === 'function') toast(msg); else { console.warn('PNG export:', msg); alert(msg); } };
  if (typeof html2canvas === 'undefined') {
    report('PNG export is unavailable — the vendored html2canvas library is missing or was blocked. Try reloading; if it persists, the install is broken.');
    return;
  }
  if (!element) { console.warn('exportPaletteAsPNG: no target element'); return; }
  let canvas;
  try {
    // useCORS removed (no <img> in the target is ever cross-origin under the CSP), allowTaint:false
    // for intent clarity. See audit DEFECT P11.
    canvas = await html2canvas(element, {
      backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim() || '#0f172a',
      scale: 2, allowTaint: false, logging: false
    });
  } catch (e) { console.error('PNG export failed', e); report('PNG export failed: ' + (e?.message || e)); return; }
  canvas.toBlob(blob => {
    if (!blob) { report('PNG export failed: the canvas could not be converted (possibly a cross-origin image).'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
