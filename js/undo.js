export class UndoManager {
  constructor(max = 50) { this.undoStack = []; this.redoStack = []; this.max = max; }
  push(state) {
    // Wrap serialize/parse in try/catch — a non-serializable snapshot (hostile import, future meta
    // change) would otherwise throw inside push, propagate up through saveColors, and break the
    // palette edit handler with no recovery. See audit DEFECT R6.
    try {
      this.undoStack.push(JSON.stringify(state));
      if (this.undoStack.length > this.max) this.undoStack.shift();
      this.redoStack = [];
    } catch (e) { console.warn('Undo push skipped (non-serializable state)', e); }
  }
  undo(current) {
    if (!this.undoStack.length) return null;
    try {
      this.redoStack.push(JSON.stringify(current));
      return JSON.parse(this.undoStack.pop());
    } catch (e) { console.warn('Undo stack corrupt — clearing', e); this.clear(); return null; }
  }
  redo(current) {
    if (!this.redoStack.length) return null;
    try {
      this.undoStack.push(JSON.stringify(current));
      return JSON.parse(this.redoStack.pop());
    } catch (e) { console.warn('Redo stack corrupt — clearing', e); this.clear(); return null; }
  }
  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
  clear() { this.undoStack = []; this.redoStack = []; }
}
