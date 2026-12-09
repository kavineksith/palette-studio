/**
 * Curated starter themes. Every palette uses the same role order:
 *   [background, surface, primary, accent, text]
 * and is contrast-checked: text ≥ 7:1 on background, primary ≥ 4.5:1, accent ≥ 3:1 (against the background).
 * Harmony: tinted neutrals share the primary hue; the accent comes from a split-complementary /
 * complementary hue so it pops without competing (60% background+surface · 30% primary · 10% accent).
 */
export const THEMES = [
  { name: 'Indigo Studio', note: 'Light · split-complementary', colors: ['#f6f6fb', '#e8e8f4', '#4f46e5', '#c2570c', '#14122b'] },
  { name: 'Midnight',      note: 'Dark · split-complementary',  colors: ['#111019', '#1f1d2b', '#8570eb', '#e9be67', '#eeedf3'] },
  { name: 'Ocean',         note: 'Light · complementary',       colors: ['#f5f9fa', '#e5edf0', '#117a9c', '#d34617', '#111e22'] },
  { name: 'Forest',        note: 'Light · earthy contrast',     colors: ['#f5faf7', '#e5f0e9', '#2d8049', '#ab5f2e', '#112217'] },
  { name: 'Sunset',        note: 'Dark · analogous warm',       colors: ['#191210', '#2b201d', '#f38868', '#f2c65f', '#f3eeed'] },
  { name: 'Rose',          note: 'Light · complementary',       colors: ['#faf5f6', '#f0e5e8', '#a52746', '#2998ae', '#221115'] },
  { name: 'Slate',         note: 'Light · neutral + one accent', colors: ['#f5f7fa', '#e5eaf0', '#50627c', '#358bb6', '#111822'] }
];

export const ROLE_LABELS = { bg: 'Background', surface: 'Surface', primary: 'Primary', accent: 'Accent', text: 'Text' };

/** Wizard presets: "Industry::Mood" → theme name. Anything else is generated (see onboarding.js). */
export const PRESET_MAP = {
  'Technology::Modern & Minimal': 'Indigo Studio',
  'Technology::Bold & Energetic': 'Midnight',
  'Healthcare::Natural & Calm': 'Ocean',
  'Real Estate::Natural & Calm': 'Forest',
  'Creative / Agency::Bold & Energetic': 'Sunset',
  'Finance::Elegant & Luxurious': 'Slate',
  'Education::Warm & Friendly': 'Rose'
};
