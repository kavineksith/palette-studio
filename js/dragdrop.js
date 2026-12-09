/** Drag-and-drop reordering of the project list. SortableJS is vendored locally under
 *  vendor/sortablejs/Sortable.min.js (loaded as a classic-script global by index.html) — the app is
 *  fully air-gapped and never fetches it from a CDN. See audit DEFECT P6 (stale comment). */
export function setupProjectDragDrop(treeEl, onReorder) {
  if (typeof Sortable === 'undefined') { console.warn('SortableJS not loaded — drag & drop disabled'); return null; }
  return new Sortable(treeEl, {
    animation: 150,
    handle: '.drag-handle',
    ghostClass: 'sortable-ghost',
    onEnd: () => {
      const ids = [...treeEl.querySelectorAll('[data-project-id]')].map(el => Number(el.dataset.projectId));
      onReorder(ids);
    }
  });
}
