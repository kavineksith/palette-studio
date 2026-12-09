import { ColorEngine } from './color-engine.js';

import { THEMES, PRESET_MAP } from './themes.js';

const INDUSTRY_HUE = { Technology: 236, Finance: 215, Healthcare: 178, Education: 205, 'E-commerce': 8, 'Food & Beverage': 22, 'Creative / Agency': 318, 'Real Estate': 160 };
const MOODS = {
  'Modern & Minimal': { sat: 62, scheme: 'split', dark: false },
  'Bold & Energetic': { sat: 85, scheme: 'complementary', dark: true },
  'Warm & Friendly': { sat: 72, scheme: 'analogous', dark: false },
  'Elegant & Luxurious': { sat: 40, scheme: 'split', dark: true },
  'Natural & Calm': { sat: 45, scheme: 'complementary', dark: false }
};

/** [background, surface, primary, accent, text] — curated preset when one exists, otherwise generated with enforced contrast. */
function generate(industry, mood) {
  const preset = THEMES.find(t => t.name === PRESET_MAP[`${industry}::${mood}`]);
  if (preset) return [...preset.colors];
  const m = MOODS[mood] || MOODS['Modern & Minimal'];
  return ColorEngine.theme({ hue: INDUSTRY_HUE[industry] ?? 240, ...m });
}

export function setupOnboarding(db, onGenerate) {
  const modal = document.getElementById('onboarding-modal');
  const form = document.getElementById('wizard-form');
  document.getElementById('btn-onboarding')?.addEventListener('click', () => modal.showModal());
  modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => modal.close()));

  form.addEventListener('submit', e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const dark = (MOODS[data.mood] || {}).dark;
    let colors = generate(data.industry, data.mood);

    const brand = (data.brand || '').split(/[,\s]+/).map(c => ColorEngine.normalizeHex(c)).filter(Boolean);
    if (brand.length) {
      // Brand colors are kept exactly: first = primary, second (if given) = accent; neutrals + text are derived around them.
      const m = MOODS[data.mood] || MOODS['Modern & Minimal'];
      colors = ColorEngine.theme({ primary: brand[0], accent: brand[1] || null, scheme: m.scheme, dark });
      colors.push(...brand.slice(2, 5));
    }

    // Accessibility priority: strengthen text contrast on the background to the chosen WCAG level.
    const target = { AA: 4.5, AAA: 7 }[data.a11y];
    if (target) colors[4] = ColorEngine.ensureContrast(colors[4], colors[0], target);

    const project = db.createProject(`${data.industry} — ${data.mood}`, null, colors[2] || colors[0]);
    db.createPalette(project.id, 'Generated Palette', colors, { wizard: data });
    form.reset();
    modal.close();
    onGenerate(project.id);
  });
}
