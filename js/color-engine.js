export const NAMED_COLORS = {
  black:'#000000', white:'#ffffff', red:'#ff0000', lime:'#00ff00', blue:'#0000ff',
  yellow:'#ffff00', cyan:'#00ffff', magenta:'#ff00ff', silver:'#c0c0c0', gray:'#808080',
  maroon:'#800000', olive:'#808000', green:'#008000', purple:'#800080', teal:'#008080',
  navy:'#000080', orange:'#ffa500', pink:'#ffc0cb', gold:'#ffd700', indigo:'#4b0082',
  coral:'#ff7f50', salmon:'#fa8072', tomato:'#ff6347', crimson:'#dc143c', violet:'#ee82ee',
  turquoise:'#40e0d0', skyblue:'#87ceeb', royalblue:'#4169e1', steelblue:'#4682b4',
  slateblue:'#6a5acd', lavender:'#e6e6fa', beige:'#f5f5dc', ivory:'#fffff0',
  khaki:'#f0e68c', tan:'#d2b48c', chocolate:'#d2691e', sienna:'#a0522d',
  midnightblue:'#191970', seagreen:'#2e8b57', forestgreen:'#228b22', limegreen:'#32cd32',
  aquamarine:'#7fffd4', honeydew:'#f0fff0', mintcream:'#f5fffa', azure:'#f0ffff'
};

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const TW = {
  slate:'f8fafc f1f5f9 e2e8f0 cbd5e1 94a3b8 64748b 475569 334155 1e293b 0f172a 020617',
  gray:'f9fafb f3f4f6 e5e7eb d1d5db 9ca3af 6b7280 4b5563 374151 1f2937 111827 030712',
  red:'fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a',
  orange:'fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407',
  amber:'fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03',
  yellow:'fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006',
  lime:'f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05',
  green:'f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16',
  emerald:'ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22',
  teal:'f0fdfa ccfbf1 99f6e4 5eead4 2dd4bf 14b8a6 0d9488 0f766e 115e59 134e4a 042f2e',
  cyan:'ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344',
  sky:'f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49',
  blue:'eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554',
  indigo:'eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b',
  violet:'f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065',
  purple:'faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764',
  fuchsia:'fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e',
  pink:'fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724',
  rose:'fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519'
};
const TAILWIND = Object.entries(TW).flatMap(([name, row]) =>
  row.split(' ').map((h, i) => ({ name: `${name}-${SHADES[i]}`, hex: '#' + h })));

export class ColorEngine {
  /** Returns a normalized '#rrggbb' string, or null when the input is not a valid hex color. */
  static normalizeHex(v) {
    if (typeof v !== 'string') return null;
    let h = v.trim().replace(/^#/, '').toLowerCase();
    if (/^[0-9a-f]{3}$/.test(h)) h = h.split('').map(c => c + c).join('');
    return /^[0-9a-f]{6}$/.test(h) ? '#' + h : null;
  }

  static hexToRgb(hex) {
    const n = parseInt((this.normalizeHex(hex) || '#000000').slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  static rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }

  static rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  static hexToHsl(hex) { const { r, g, b } = this.hexToRgb(hex); return this.rgbToHsl(r, g, b); }

  static hslToRgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360; s /= 100; l /= 100;
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return { r: hue2rgb(p, q, h + 1 / 3) * 255, g: hue2rgb(p, q, h) * 255, b: hue2rgb(p, q, h - 1 / 3) * 255 };
  }

  static hslToHex(h, s, l) { const { r, g, b } = this.hslToRgb(h, s, l); return this.rgbToHex(r, g, b); }

  static toAll(hex) {
    const nh = this.normalizeHex(hex) || '#000000';
    const { r, g, b } = this.hexToRgb(nh);
    const hsl = this.rgbToHsl(r, g, b);
    const H = Math.round(hsl.h), S = Math.round(hsl.s), L = Math.round(hsl.l);
    return {
      hex: nh,
      rgb: `rgb(${r}, ${g}, ${b})`,
      rgba: a => `rgba(${r}, ${g}, ${b}, ${a})`,
      hsl: `hsl(${H}, ${S}%, ${L}%)`,
      hsla: a => `hsla(${H}, ${S}%, ${L}%, ${a})`
    };
  }

  static luminance(hex) {
    const { r, g, b } = this.hexToRgb(hex);
    const [R, G, B] = [r, g, b].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
  }

  static contrastRatio(a, b) {
    const l1 = this.luminance(a), l2 = this.luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  /** Grade for normal text (AA ≥ 4.5, AAA ≥ 7) and large text (AA ≥ 3). */
  static wcag(ratio) {
    if (ratio >= 7) return { level: 'AAA', cls: 'badge-aaa' };
    if (ratio >= 4.5) return { level: 'AA', cls: 'badge-aa' };
    if (ratio >= 3) return { level: 'AA Large', cls: 'badge-large' };
    return { level: 'Fail', cls: 'badge-fail' };
  }

  /** Whichever of white / near-black reads better on the given background. Does NOT guarantee a
   *  4.5:1 floor — for mid-tone backgrounds both choices can be below AA. Callers that need a
   *  guaranteed-contrast on-color should use ensureContrast afterwards. */
  static readableOn(bg, light = '#ffffff', dark = '#0f172a') {
    return this.contrastRatio(bg, light) >= this.contrastRatio(bg, dark) ? light : dark;
  }
  /** Like readableOn, but nudges the chosen on-color until it reaches `min` contrast (default AA).
   *  Use for surfaces where the on-color text MUST be legible (demo buttons, balance-bar labels).
   *  See audit DEFECT T12. */
  static readableOnAA(bg, min = 4.5) {
    const base = this.readableOn(bg);
    if (this.contrastRatio(bg, base) >= min) return base;
    // Push light toward white / dark toward black until min is met or we run out of range.
    const { h, s } = this.hexToHsl(base);
    const targetL = base === '#ffffff' ? 100 : 0;
    let out = base;
    for (let i = 0; i < 60 && this.contrastRatio(bg, out) < min; i++) {
      const cur = this.hexToHsl(out).l;
      const nl = cur + (targetL - cur) * 0.3;
      out = this.hslToHex(h, Math.max(0, s - 2), nl);
    }
    return this.contrastRatio(bg, out) >= min ? out : base;
  }

  static distance(a, b) {
    const A = this.hexToRgb(a), B = this.hexToRgb(b);
    return Math.sqrt((A.r - B.r) ** 2 + (A.g - B.g) ** 2 + (A.b - B.b) ** 2);
  }

  static #nearest(hex, table) {
    let best = null, bestDist = Infinity;
    for (const [name, val] of table) {
      const d = this.distance(hex, val);
      if (d < bestDist) { bestDist = d; best = name; }
    }
    return { name: best, dist: bestDist };
  }

  /** CIE L*a*b* (D65) — used for perceptual color differences. */
  static toLab(hex) {
    const { r, g, b } = this.hexToRgb(hex);
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const [R, G, B] = [lin(r), lin(g), lin(b)];
    const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
    const Y = 0.2126729 * R + 0.7151522 * G + 0.0721750 * B;
    const Z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883;
    const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const [fx, fy, fz] = [f(X), f(Y), f(Z)];
    return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
  }

  /** CIE76 ΔE: ≈2 barely visible, ≈10 clearly different, ≥20 very different. */
  static deltaE(hexA, hexB) {
    const A = this.toLab(hexA), B = this.toLab(hexB);
    return Math.hypot(A.L - B.L, A.a - B.a, A.b - B.b);
  }

  /** Warmth of a hue in [-1 (cool) .. +1 (warm)], damped for low-saturation colors. */
  static warmth(hue, sat = 100) {
    return Math.cos(((hue - 30) * Math.PI) / 180) * Math.min(1, sat / 50);
  }

  /** Nearest standard (CSS) color name; 'custom' when nothing is reasonably close. */
  static nameColor(hex) {
    const { name, dist } = this.#nearest(hex, Object.entries(NAMED_COLORS));
    return dist < 60 ? name : 'custom';
  }

  /** Nearest Tailwind palette entry, e.g. 'indigo-500'. */
  static tailwindName(hex) {
    return this.#nearest(hex, TAILWIND.map(t => [t.name, t.hex])).name;
  }

  /** Mix two colors; t = share of b (0..1). */
  static mix(a, b, t) {
    const A = this.hexToRgb(a), B = this.hexToRgb(b);
    return this.rgbToHex(A.r + (B.r - A.r) * t, A.g + (B.g - A.g) * t, A.b + (B.b - A.b) * t);
  }

  /** Nudges lightness until `hex` reaches `min` contrast against `bg` (keeps hue & saturation). */
  static ensureContrast(hex, bg, min) {
    const { h, s } = this.hexToHsl(hex);
    let { l } = this.hexToHsl(hex);
    const step = this.luminance(bg) < 0.4 ? 2 : -2;
    let out = hex;
    for (let i = 0; i < 60 && this.contrastRatio(out, bg) < min; i++) {
      l = Math.max(0, Math.min(100, l + step));
      out = this.hslToHex(h, s, l);
    }
    return out;
  }

  /**
   * Builds a UI-ready palette with explicit roles: [background, surface, primary, accent, text].
   * Text/background ≥ 7:1, primary ≥ 4.5:1 and accent ≥ 3:1 against the background.
   * Options: hue | primary (exact hex kept), accent (hex) | accentHue | scheme, sat, dark.
   */
  static theme({ hue = 240, primary = null, accent = null, accentHue = null, scheme = 'complementary', sat = 65, dark = false,
                 l = null, accentL = null, tint = 0, primaryMin = 4.5, accentMin = 3 } = {}) {
    if (primary) { primary = this.normalizeHex(primary); if (primary) { const hs = this.hexToHsl(primary); if (hs.s < 8) hue = 220; else { hue = hs.h; sat = Math.max(35, hs.s); } } else primary = null; }
    if (accent) { const ac = this.normalizeHex(accent); accent = ac || null; }
    // tint 0 = subtle neutrals, 1 = tinted, 2 = strongly tinted (pastel-style surfaces). Columns: bgS, bgL, surfaceS, surfaceL
    const TINT = dark ? [[24, 8, 20, 14], [38, 9, 34, 15], [52, 10, 46, 17]] : [[32, 97, 26, 92], [50, 96, 45, 90], [70, 94, 60, 87]];
    const [bs, bl, ss, sl] = TINT[Math.max(0, Math.min(2, tint | 0))];
    const bg = this.hslToHex(hue, bs, bl);
    const surface = this.hslToHex(hue, ss, sl);
    const text = this.hslToHex(hue, dark ? 20 : 32, dark ? 94 : 10);
    const pr = primary || this.ensureContrast(this.hslToHex(hue, sat, l ?? (dark ? 68 : 40)), bg, primaryMin);
    const offset = { complementary: 180, split: 150, analogous: 35, triadic: 120, tetradic: 90, monochrome: 0 }[scheme] ?? 180;
    let ac = accent;
    if (!ac) {
      const ah = accentHue ?? hue + offset;
      const mono = scheme === 'monochrome' && accentHue == null;
      ac = this.hslToHex(ah, Math.max(55, Math.min(90, sat)), mono ? (dark ? 82 : 26) : (accentL ?? (dark ? 66 : 46)));
      ac = this.ensureContrast(ac, bg, accentMin);
    }
    return [bg, surface, pr, ac, text];
  }

  /**
   * Picks UI roles from any palette. Missing neutrals (background / surface / text) are derived from the
   * palette's own hue instead of misusing a vivid color; `derived` lists the roles that were synthesized.
   */
  static assignRoles(colors) {
    const cs = [...new Set(colors.map(c => this.normalizeHex(c)).filter(Boolean))];
    if (!cs.length) return null;
    const lum = c => this.luminance(c), sat = c => this.hexToHsl(c).s;
    const pick = (list, score) => list.reduce((best, c) => (best === null || score(c) > score(best) ? c : best), null);
    const derived = [];
    const neutralExtreme = c => sat(c) < 45 && (lum(c) > 0.55 || lum(c) < 0.15);
    // Near-white / near-black neutrals are surfaces or text, never primary or accent colors.
    const extremeNeutral = c => sat(c) < 45 && (lum(c) > 0.7 || lum(c) < 0.05);

    let bg, rest, text = null, surface = null;
    if (!cs.some(neutralExtreme)) {
      // No usable neutral in the palette: tint new ones with the first vivid color's hue.
      const vivid = cs.find(c => sat(c) > 45);              // null when the whole palette is achromatic
      const hue = vivid ? this.hexToHsl(vivid).h : 220;     // 220 = cool-neutral fallback (hexToHsl gives h=0 for grays, which would tint red)
      const dk = cs.reduce((n, c) => n + lum(c), 0) / cs.length > 0.55;
      const nt = v => vivid ? v : 0;                          // all-gray palette → truly neutral surfaces (sat 0)
      bg = this.hslToHex(hue, nt(dk ? 24 : 32), dk ? 8 : 97);
      surface = this.hslToHex(hue, nt(dk ? 20 : 26), dk ? 14 : 92);
      text = this.hslToHex(hue, nt(dk ? 20 : 32), dk ? 94 : 10);
      derived.push('bg', 'surface', 'text');
      rest = [...cs];
    } else {
      // Background must be a neutral extreme. Prefer the first color (conventional order), else the calmest one.
      const cands = cs.filter(neutralExtreme);
      bg = cands.includes(cs[0]) ? cs[0] : pick(cands, c => -sat(c) + lum(c) * 0.01);
      rest = cs.filter(c => c !== bg);
      const readable = rest.filter(c => this.contrastRatio(c, bg) >= 4.5);
      if (readable.length) text = pick(readable, c => this.contrastRatio(c, bg) - sat(c) / 100);
      else {
        const { h: bh, s: bs } = this.hexToHsl(bg), dk = lum(bg) < 0.4;
        text = this.hslToHex(bh, bs < 8 ? 0 : 25, dk ? 94 : 10);   // achromatic bg → neutral text (h=0 would tint red)
        if (this.contrastRatio(text, bg) < 4.5) text = this.readableOn(bg);   // mid-tone backgrounds
        derived.push('text');
      }
    }
    rest = rest.filter(c => c !== text && c !== bg);

    // Primary: first clearly visible, colorful color (keeps designed order); accent: most different hue among the rest.
    const colorful = rest.filter(c => !extremeNeutral(c));
    const base = colorful.length ? colorful : rest;
    const visible = base.filter(c => this.contrastRatio(c, bg) >= 3);
    const primary = visible.find(c => sat(c) > 15) || visible[0]
      || pick(base, c => this.contrastRatio(c, bg)) || this.ensureContrast('#6366f1', bg, 3);
    rest = rest.filter(c => c !== primary);

    const pHue = this.hexToHsl(primary).h;
    const hueGap = c => { const d = Math.abs(this.hexToHsl(c).h - pHue); return Math.min(d, 360 - d); };
    const pool = rest.filter(c => !extremeNeutral(c) && this.contrastRatio(c, bg) >= 3 && sat(c) > 25);
    const accent = pick(pool, c => hueGap(c) + sat(c) / 2)
      || pick(rest.filter(c => !extremeNeutral(c) && this.contrastRatio(c, bg) >= 3), c => this.contrastRatio(c, bg)) || primary;
    rest = rest.filter(c => c !== accent);

    if (!surface) {
      // A surface should be no more tinted than the background plus a small tolerance. The previous
      // Math.max(45, …) floor let a vivid color (sat up to 44) be mislabeled as a calm surface when
      // it happened to share the bg's luminance. See audit DEFECT F12.
      const surfSat = sat(bg) + 15;
      surface = pick(rest.filter(c => sat(c) < surfSat && Math.abs(lum(c) - lum(bg)) < 0.3), c => -Math.abs(lum(c) - lum(bg)));
      if (!surface) { surface = this.mix(bg, text, 0.07); derived.push('surface'); }
    }
    return { bg, surface, primary, accent, text, derived };
  }

  /**
   * Reorders (and completes) a palette into role order: background, surface, primary, accent, text, then extras.
   * Repeats until the order stops changing, so applying it twice never changes anything.
   */
  static orderByRoles(colors) {
    const once = list => {
      const r = this.assignRoles(list);
      if (!r) return [...list];
      const out = [];
      for (const c of [r.bg, r.surface, r.primary, r.accent, r.text]) if (!out.includes(c)) out.push(c);
      for (const c of list.map(x => this.normalizeHex(x)).filter(Boolean)) if (!out.includes(c)) out.push(c);
      return out;
    };
    let cur = once(colors);
    for (let i = 0; i < 4; i++) {
      const next = once(cur);
      if (next.join() === cur.join()) break;
      cur = next;
    }
    return cur;
  }

  /**
   * Reorders a palette into the 60·30·10 proportion rule:
   *   [dominant (60%), secondary (30%), accent (10%), …extras]
   * Dominant = calmest color (low saturation, mid luminance — a background-like neutral).
   * Accent   = most saturated color (the vivid "pop").
   * Secondary = next most saturated among the rest (the primary brand color).
   * Selection is index-based (handles duplicate colors) and deterministic; ties keep the
   * earlier original position. Palettes with fewer than 3 colors are returned unchanged.
   */
  static apply603010(colors) {
    const cs = colors.map(c => this.normalizeHex(c)).filter(Boolean);
    if (cs.length < 3) return [...cs];
    const sat = c => this.hexToHsl(c).s;
    const lum = c => this.luminance(c);
    const domScore = c => -sat(c) - Math.abs(lum(c) - 0.5);   // calm + mid-luminance → dominant
    const accScore = c => sat(c);                              // vivid → accent
    const idx = cs.map((_, i) => i);
    const pick = (pool, score) => pool.reduce((best, i) => (score(cs[i]) > score(cs[best]) ? i : best), pool[0]);
    const domI = pick(idx, domScore);
    const rest1 = idx.filter(i => i !== domI);
    const accI = pick(rest1, accScore);
    const rest2 = rest1.filter(i => i !== accI);
    const secI = pick(rest2, accScore);                        // second most vivid = secondary brand color
    const used = new Set([domI, secI, accI]);
    return [cs[domI], cs[secI], cs[accI], ...idx.filter(i => !used.has(i)).map(i => cs[i])];
  }

  /** Harmony around a base color, returned as a complete UI palette (base stays the primary). */
  static harmonize(baseHex, scheme = 'analogous', dark = false) {
    const base = this.normalizeHex(baseHex) || '#6366f1';
    const { h, s } = this.hexToHsl(base);
    // An achromatic base has no real hue (hexToHsl returns h=0, which would tint everything red);
    // treat it as monochrome so neutrals stay neutral and the accent isn't a meaningless red.
    if (s < 5) return this.theme({ primary: base, scheme: 'monochrome', dark });
    const t = this.theme({ primary: base, scheme, dark });
    // Tetradic = square harmony {0°, 90°, 180°, 270°}. theme() already emits primary (0°) and accent
    // (90°), so the extras must be 180° and 270° — NOT a second 90° (which duplicated the accent and
    // dropped the complementary hue entirely). See audit DEFECT F1.
    const extra = { triadic: [240], tetradic: [180, 270], split: [210] }[scheme] || [];
    const bgDark = dark ? 66 : 46;
    return [...t, ...extra.map(o => this.ensureContrast(this.hslToHex(h + o, Math.max(55, Math.min(90, s)), bgDark), t[0], 3))];
  }

  /** Simulates color-vision deficiency (Machado et al. 2009, full severity) on linear RGB. */
  static simulate(hex, type) {
    const { r, g, b } = this.hexToRgb(hex);
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const gam = v => { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); };
    const [R, G, B] = [lin(r), lin(g), lin(b)];
    if (type === 'achroma') { const y = 0.2126 * R + 0.7152 * G + 0.0722 * B; return this.rgbToHex(gam(y), gam(y), gam(y)); }
    const M = {
      protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
      deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
      tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]
    }[type];
    if (!M) return this.normalizeHex(hex);
    const o = M.map(row => row[0] * R + row[1] * G + row[2] * B);
    return this.rgbToHex(gam(o[0]), gam(o[1]), gam(o[2]));
  }

  /** A random but coherent palette: tinted neutrals + primary + accent + text. */
  static randomPalette() {
    const schemes = ['complementary', 'split', 'analogous', 'triadic'];
    return this.theme({ hue: Math.random() * 360, sat: 50 + Math.random() * 30, dark: Math.random() < 0.35, scheme: schemes[Math.floor(Math.random() * schemes.length)] });
  }
}
