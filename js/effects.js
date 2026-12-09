export function setupEffects() {
  const preview = document.getElementById('demo-preview');
  if (!preview) return;
  const bind = (id, cls) => document.getElementById(id)?.addEventListener('change', e => preview.classList.toggle(cls, e.target.checked));
  bind('fx-blur', 'fx-blur'); bind('fx-neon', 'fx-neon'); bind('fx-flash', 'fx-flash');
  document.getElementById('fx-opacity')?.addEventListener('input', e => {
    preview.style.opacity = String(e.target.value / 100);
  });
}
