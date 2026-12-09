/**
 * Smart Suggest — a deterministic, offline, dependency-free palette recommender.
 *
 *  1. Semantic dictionary (semantic-data.js): ~220 moods / industries / styles → hue, saturation, lightness, temperature…
 *  2. Fuzzy matching: tokenizer + light stemmer, exact phrases, typo tolerance (Damerau-Levenshtein), prefix matching,
 *     TF-IDF-style weighting, negation ("not red", "avoid neon").
 *  3. Rule solver: candidate palettes from harmony schemes → hard constraints (WCAG AA/AAA, color-blind safety,
 *     temperature, light/dark, avoided hues) with a relaxation ladder → ranked with a diversity-aware top-N.
 *
 * Same input always gives the same output (no randomness).
 */
import { ColorEngine as C } from './color-engine.js';
import { ENTRIES, KIND_WEIGHT } from './semantic-data.js';

export const LIMITS = { query: 500, tokens: 48, pool: 12 };

export const STOP = new Set(`a an the and or for of to in on at by with my our your their is are be been that this these those it its i we you they
want need needs like looking look make making something anything please some very really quite kind sort type app apps website websites site page
brand logo palette palettes color colors colour colours colored coloured theme themes design designs designed ui ux feel feeling feels vibe vibes
would could should can will just more most also too so as from into about around using use used new get got has have had do does is
t s d ll re ve m`.split(/\s+/));
export const NEGATORS = new Set(['no', 'not', 'non', 'without', 'avoid', 'never', 'except', 'exclude', 'excluding', 'minus', 'less', 'hate', 'dont', 'don', 'nothing']);
const SCOPE_END = new Set(['|', 'but', 'yet', 'while', 'then', 'also', 'plus']);
const GENERIC = new Set(['life', 'high', 'old', 'deep', 'soft', 'small', 'level', 'mode', 'wave', 'waves', 'design', 'studio', 'hot', 'sauce', 'house', 'club', 'day', 'night', 'free', 'good', 'best', 'great', 'big']);
const NO_STEM = new Set(['news', 'bus', 'gas', 'plus', 'lens', 'always', 'canvas', 'atlas', 'chaos', 'bias', 'diabetes', 'series']);

// ───────────────────────────── text utilities ─────────────────────────────
export function normalizeText(input) {
  return String(input ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[,;.!?:\n\r]+/g, ' | ')
    .replace(/[^a-z0-9|]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** Conservative plural stemmer (kids→kid, cities→city, business stays business). */
export function stem(w) {
  if (w.length <= 3 || NO_STEM.has(w)) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/** Optimal-string-alignment (Damerau-Levenshtein) distance; returns max+1 when it exceeds `max`. */
export function osa(a, b, max = 3) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    prev2 = prev; prev = cur;
  }
  return prev[lb];
}

/** Similarity 0..1 between a query word and a dictionary word (exact, prefix, or typo). */
export function tokenSim(t, k) {
  if (t === k) return 1;
  const lt = t.length, lk = k.length, mn = Math.min(lt, lk), mx = Math.max(lt, lk);
  if (mn < 4) return 0;                                              // very short words must match exactly
  if (k.startsWith(t) || t.startsWith(k)) return 0.72 + 0.2 * (mn / mx);
  if (mx <= 4) return 0;
  if (t[0] !== k[0] && mx < 8) return 0;
  const d = osa(t, k, 2);
  if (d > 2) return 0;
  const sim = 1 - d / mx;
  return sim >= (mx >= 7 ? 0.7 : 0.78) ? sim * 0.97 : 0;
}

// ───────────────────────────── index ─────────────────────────────
const IDX = (() => {
  const phrase = new Map(), tokenMap = new Map(), df = new Map();
  const add = (m, k, v) => { const a = m.get(k); a ? a.push(v) : m.set(k, [v]); };
  ENTRIES.forEach((e, ei) => {
    const seen = new Set();
    for (const term of e.terms) {
      const toks = normalizeText(term).split(' ').filter(t => t && t !== '|').map(stem);
      if (!toks.length) continue;
      add(phrase, toks.join(' '), ei);
      if (toks.length > 1) add(phrase, toks.join(''), ei);
      toks.forEach(tok => { seen.add(tok); add(tokenMap, tok, { ei, partial: toks.length > 1 }); });
    }
    seen.forEach(tok => df.set(tok, (df.get(tok) || 0) + 1));
  });
  const maxIdf = Math.log(1 + ENTRIES.length);
  return { phrase, tokenMap, df, maxIdf, tokens: [...tokenMap.keys()] };
})();

const idfNorm = stems => {
  const v = stems.map(s => Math.log(1 + ENTRIES.length / (IDX.df.get(s) || 1)) / IDX.maxIdf);
  return v.reduce((a, b) => a + b, 0) / (v.length || 1);
};

// ───────────────────────────── matching ─────────────────────────────
function tokenize(query) {
  const hex = /#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/i.exec(String(query ?? ''));
  const text = String(query ?? '').slice(0, LIMITS.query).replace(/#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi, ' ');
  const tokens = normalizeText(text).split(' ').filter(Boolean).slice(0, LIMITS.tokens);
  return { tokens, hex: hex ? C.normalizeHex('#' + hex[1]) : null };
}

function negationScope(tokens) {
  const scope = new Array(tokens.length).fill(false);
  let left = 0;
  tokens.forEach((t, i) => {
    if (SCOPE_END.has(t)) { left = 0; return; }
    if (NEGATORS.has(t)) { left = 5; return; }
    if (left > 0) { scope[i] = true; left--; }
  });
  return scope;
}

/** Finds dictionary concepts in a token list. Returns raw hits: {ei, sim, start, via, partial}. */
function findHits(tokens) {
  const st = tokens.map(stem);
  const used = tokens.map(() => false);
  const hits = [];
  for (const n of [3, 2, 1]) {
    for (let i = 0; i + n <= tokens.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      const slice = st.slice(i, i + n);
      const list = IDX.phrase.get(slice.join(' ')) || (n > 1 ? IDX.phrase.get(slice.join('')) : undefined);
      if (!list) continue;
      for (const ei of new Set(list)) hits.push({ ei, sim: 1, start: i, via: tokens.slice(i, i + n).join(' '), stems: slice });
      for (let k = i; k < i + n; k++) used[k] = true;
    }
  }
  const unmatched = [];
  tokens.forEach((tok, i) => {
    if (used[i] || STOP.has(tok) || NEGATORS.has(tok) || SCOPE_END.has(tok) || tok.length < 3 || /^\d+$/.test(tok)) return;
    const found = fuzzy(st[i], 0.55);
    const good = found.filter(f => f.sim >= 0.65);
    if (good.length) good.slice(0, 2).forEach(f => hits.push({ ei: f.ei, sim: f.sim, start: i, via: tok, stems: [f.matchedStem] }));
    else unmatched.push({ token: tok, suggestions: [...new Set(found.map(f => ENTRIES[f.ei].name))].slice(0, 3) });
  });
  return { hits, unmatched };
}

/** Best dictionary entries for one (stemmed) word. Partial multiword hits need a near-exact token match. */
function fuzzy(word, min) {
  const best = new Map();
  const exactSingle = new Set((IDX.tokenMap.get(word) || []).filter(r => !r.partial).map(r => r.ei));
  for (const k of IDX.tokens) {
    const sim = tokenSim(word, k);
    if (sim < min) continue;
    for (const r of IDX.tokenMap.get(k)) {
      let s = sim;
      if (r.partial) {
        if (sim < 0.9 || GENERIC.has(k) || exactSingle.size) continue;
        s = sim * 0.6;
      }
      if (s < min) continue;
      const cur = best.get(r.ei);
      if (!cur || s > cur.sim) best.set(r.ei, { ei: r.ei, sim: s, matchedStem: k });
    }
  }
  return [...best.values()].sort((a, b) => b.sim - a.sim || a.ei - b.ei);
}

/** Query → weighted concept list (positive and negated) + unrecognized words. */
export function matchQuery(query, { excludeTags = [] } = {}) {
  const { tokens, hex } = tokenize(query);
  const scope = negationScope(tokens);
  const { hits, unmatched } = findHits(tokens);
  const excluded = new Set(excludeTags);
  const agg = new Map();
  for (const h of hits) {
    const e = ENTRIES[h.ei];
    if (excluded.has(e.id)) continue;
    const neg = scope[h.start];
    const score = h.sim * (KIND_WEIGHT[e.kind] || 1) * (0.6 + 0.4 * idfNorm(h.stems));
    const key = h.ei + (neg ? ':n' : ':p');
    const cur = agg.get(key) || { ei: h.ei, neg, raw: 0, count: 0, via: new Set(), sim: 0 };
    cur.raw += score; cur.count++; cur.via.add(h.via); cur.sim = Math.max(cur.sim, h.sim);
    agg.set(key, cur);
  }
  // an entry that is both positive and negated counts as negated only
  const negIds = new Set([...agg.values()].filter(a => a.neg).map(a => a.ei));
  const list = [...agg.values()].filter(a => a.neg || !negIds.has(a.ei)).map(a => ({
    ...a, raw: a.raw * (1 + 0.25 * Math.min(2, a.count - 1))
  }));
  const posTotal = list.filter(a => !a.neg && !ENTRIES[a.ei].constraintOnly).reduce((s, a) => s + a.raw, 0);
  const matches = list.map(a => {
    const e = ENTRIES[a.ei];
    return {
      id: e.id, name: e.name, kind: e.kind, negated: a.neg, constraint: e.constraintOnly,
      weight: a.neg || e.constraintOnly ? 0 : (posTotal ? a.raw / posTotal : 0),
      via: [...a.via].join(', '), sim: +a.sim.toFixed(2), entry: e
    };
  }).sort((x, y) => y.weight - x.weight || Number(x.negated) - Number(y.negated) || x.id.localeCompare(y.id));
  return { tokens, hex, matches, unmatched };
}

// ───────────────────────────── geometry helpers ─────────────────────────────
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = v => clamp(v, 0, 1);
const circ = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const arcLen = ([a, b]) => (a <= b ? b - a : 360 - a + b);
const arcDist = (h, [a, b]) => {
  h = ((h % 360) + 360) % 360;
  const inside = a <= b ? h >= a && h <= b : h >= a || h <= b;
  return inside ? 0 : Math.min(circ(h, a), circ(h, b));
};
const arcMid = r => (r[0] + arcLen(r) / 2) % 360;
const hueFitRanges = (ranges, h) => Math.max(0, 1 - Math.min(...ranges.map(r => arcDist(h, r))) / 40);
const rangeFit = (v, [lo, hi], tol = 18) => (v >= lo && v <= hi ? 1 : Math.max(0, 1 - (v < lo ? lo - v : v - hi) / tol));
const isTintEntry = e => !!e.light && e.light[0] >= 65;

const HUE_NAMES = [[345, 'Red'], [15, 'Orange'], [40, 'Amber'], [65, 'Lime'], [95, 'Green'], [150, 'Teal'], [185, 'Cyan'], [205, 'Blue'], [250, 'Indigo'], [270, 'Violet'], [300, 'Magenta']];
export function hueName(h) {
  h = ((h % 360) + 360) % 360;
  if (h >= 345 || h < 15) return 'Red';
  let name = 'Orange';
  for (const [start, n] of HUE_NAMES.slice(1)) if (h >= start) name = n;
  return name;
}
const SCHEME_LABEL = { analogous: 'Analogous', complementary: 'Complementary', split: 'Split-complementary', triadic: 'Triadic', tetradic: 'Tetradic', monochrome: 'Monochrome', blend: 'Blended' };
const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());

// ───────────────────────────── profile ─────────────────────────────
function buildProfile(matches) {
  const pos = matches.filter(m => !m.negated && !m.constraint && m.weight > 0);
  const P = { pos, hue: [], sat: [], light: [], tint: [], temp: [], schemes: new Map(), dark: { dark: 0, light: 0 }, hueW: 0, satW: 0, lightW: 0, tintW: 0, tempW: 0 };
  for (const m of pos) {
    const e = m.entry, w = m.weight;
    if (e.hues) { P.hue.push({ ranges: e.hues, w, e }); P.hueW += w; }
    if (isTintEntry(e)) { const t = e.sat[1] >= 55 ? 2 : e.sat[1] >= 35 ? 1 : 0; P.tint.push({ t, w }); P.tintW += w; }
    else {
      if (e.sat) { P.sat.push({ r: e.sat, w }); P.satW += w; }
      if (e.light) { P.light.push({ r: e.light, w }); P.lightW += w; }
    }
    if (e.temp !== null) { P.temp.push({ v: e.temp, w }); P.tempW += w; }
    e.schemes.forEach((s, i) => P.schemes.set(s, (P.schemes.get(s) || 0) + w * (i === 0 ? 1 : 0.6)));
    if (e.dark === 1) P.dark.dark += w; else if (e.dark === 0) P.dark.light += w;
  }
  P.tempTarget = P.tempW ? P.temp.reduce((s, t) => s + t.v * t.w, 0) / P.tempW : 0;
  P.tintTarget = P.tintW ? Math.round(P.tint.reduce((s, t) => s + t.t * t.w, 0) / P.tintW) : null;
  const mid = (list, wsum, dflt) => (wsum ? list.reduce((s, x) => s + ((x.r[0] + x.r[1]) / 2) * x.w, 0) / wsum : dflt);
  P.satTarget = mid(P.sat, P.satW, 62);
  P.lightTarget = mid(P.light, P.lightW, 42);
  return P;
}

function effectiveConstraints(opts, matches) {
  const implied = [];
  let contrast = opts.contrast, cvd = opts.cvdSafe;
  const rank = { any: 0, AA: 1, AAA: 2 };
  for (const m of matches) {
    if (m.negated) continue;
    for (const f of m.entry.flags) {
      if (f === 'cvd' && !cvd) { cvd = true; implied.push({ flag: 'Color-blind safe', from: m.name }); }
      const lvl = f === 'aaa' ? 'AAA' : f === 'aa' ? 'AA' : null;
      if (lvl && rank[lvl] > rank[contrast]) { contrast = lvl; implied.push({ flag: `WCAG ${lvl}`, from: m.name }); }
    }
  }
  const avoid = [];
  for (const m of matches) if (m.negated && m.entry.hues && (m.kind === 'color' || m.entry.hues.reduce((s, r) => s + arcLen(r), 0) <= 90)) avoid.push(...m.entry.hues);
  return { contrast, cvd, temperature: opts.temperature, mode: opts.mode, brand: opts.brand, avoid, implied };
}

// ───────────────────────────── candidates ─────────────────────────────
const DEFAULT_HUES = [215, 25, 150, 280, 345, 185, 45, 320, 100, 240, 10, 170];
const DEFAULT_SCHEMES = ['split', 'complementary', 'analogous', 'triadic', 'monochrome'];

function pickHues(P, brand) {
  if (brand) return [Math.round(C.hexToHsl(brand).h)];
  const weights = new Map();
  for (const { ranges, w } of P.hue) {
    for (const r of ranges) {
      const arc = arcLen(r), n = Math.max(1, Math.round(arc / 10)), step = arc / n;
      for (let k = 0; k <= n; k++) {
        const h = Math.round((r[0] + k * step) % 360);
        weights.set(h, (weights.get(h) || 0) + w / (n + 1));
      }
    }
  }
  const sorted = [...weights.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const chosen = [];
  for (const [h] of sorted) { if (chosen.every(c => circ(c, h) >= 9)) chosen.push(h); if (chosen.length >= 18) break; }
  return chosen.length ? chosen : DEFAULT_HUES;
}

function pickSchemes(P) {
  const ranked = [...P.schemes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(x => x[0]);
  const out = ranked.slice(0, 3);
  for (const s of DEFAULT_SCHEMES) if (out.length < 4 && !out.includes(s)) out.push(s);
  return out;
}

/** Nudges lightness (nearest first) until button text on `color` reaches 4.5:1 and the color keeps `minBg` against the background. */
function ensureLabel(color, bg, minBg) {
  const ok = c => C.contrastRatio(c, C.readableOn(c)) >= 4.5 && C.contrastRatio(c, bg) >= minBg;
  if (ok(color)) return color;
  const { h, s, l } = C.hexToHsl(color);
  for (let d = 1; d <= 45; d++) for (const dir of [-1, 1]) {
    const c = C.hslToHex(h, s, clamp(l + dir * d, 0, 100));
    if (ok(c)) return c;
  }
  return color;
}

function* candidates(P, cons) {
  const hues = pickHues(P, cons.brand);
  const schemes = pickSchemes(P);
  const darks = cons.mode === 'light' ? [false] : cons.mode === 'dark' ? [true] : [false, true];
  const s0 = clamp(P.satTarget, 12, 100), l0 = clamp(P.lightTarget, 20, 62);
  const tints = P.tintTarget !== null ? [P.tintTarget, ...(P.tintTarget > 0 ? [0] : [1])] : [0, 1];
  const aaa = cons.contrast === 'AAA';
  const pMin = cons.contrast === 'any' && P.lightTarget >= 48 ? 3.2 : 4.5;   // vivid concepts may use a brighter primary when no WCAG level is requested
  const secondary = P.hue.length > 1 ? [...P.hue].sort((a, b) => b.w - a.w).slice(0, 3).map(h => arcMid(h.ranges[0])) : [];
  const seen = new Set();
  const emit = function* (args, meta) {
    const colors = C.theme({ ...args, primary: cons.brand || null });
    colors[3] = ensureLabel(colors[3], colors[0], args.accentMin);
    if (!cons.brand) colors[2] = ensureLabel(colors[2], colors[0], args.primaryMin);   // a brand color is never altered
    const key = colors.join();
    if (seen.has(key)) return;
    seen.add(key);
    yield { colors, ...meta };
  };
  for (const dark of darks) {
    const sl = [[s0, dark ? l0 + 26 : l0], [s0 - 12, dark ? l0 + 31 : l0 + 5], [s0 + 12, dark ? l0 + 21 : l0 - 5]];
    if (aaa) sl.push(dark ? [s0, 76] : [s0, 26], dark ? [s0, 82] : [s0, 32]);
    for (const hue of hues) for (const scheme of schemes) for (const tint of tints) for (const [s, l] of sl) {
      const sat = clamp(s, 10, 100), pL = clamp(l, 18, dark ? 86 : 62);
      yield* emit({ hue, scheme, dark, sat, l: pL, tint, accentL: aaa ? pL : null, primaryMin: aaa ? 7 : pMin, accentMin: aaa ? 4.5 : 3 }, { dark, scheme, tint });
    }
  }
  // blends: accent taken from a secondary concept's hue
  for (const dark of darks) for (const hue of hues.slice(0, 12)) for (const m of secondary) {
    if (circ(hue, m) < 45) continue;
    const pL = dark ? clamp(l0 + 26, 18, 86) : l0;
    for (const tint of tints) yield* emit({ hue, accentHue: m, scheme: 'complementary', dark, sat: s0, l: pL, tint, accentL: aaa ? pL : null, primaryMin: aaa ? 7 : pMin, accentMin: aaa ? 4.5 : 3 }, { dark, scheme: 'blend', tint });
  }
}

// ───────────────────────────── analysis ─────────────────────────────
export function analyzePalette(colors) {
  // Tolerant of short/missing roles: every slot is normalized with a sensible default so a
  // malformed palette never yields NaN metrics or crashes downstream checks.
  const norm = (c, d) => C.normalizeHex(c) || d;
  const bg = norm(colors[0], '#ffffff');
  const su = norm(colors[1], bg);
  const pr = norm(colors[2], '#6366f1');
  const ac = norm(colors[3], '#f97316');
  const tx = norm(colors[4], C.readableOn(bg));
  const cr = C.contrastRatio.bind(C);
  const onP = C.readableOn(pr), onA = C.readableOn(ac);
  const pH = C.hexToHsl(pr), aH = C.hexToHsl(ac);
  const cvd = {};
  for (const t of ['protan', 'deutan', 'tritan']) {
    const [sp, sa, sb] = [C.simulate(pr, t), C.simulate(ac, t), C.simulate(bg, t)];
    cvd[t] = { pa: C.deltaE(sp, sa), ab: C.deltaE(sa, sb) };
  }
  const warmth = 0.6 * C.warmth(pH.h, pH.s) + 0.4 * C.warmth(aH.h, aH.s);
  return {
    textBg: cr(tx, bg), textSurface: cr(tx, su), onPrimary: cr(pr, onP), onAccent: cr(ac, onA),
    primaryBg: cr(pr, bg), accentBg: cr(ac, bg),
    pHue: pH.h, pSat: pH.s, pL: pH.l, aHue: aH.h, aSat: aH.s,
    deltaPA: C.deltaE(pr, ac), cvd,
    cvdMinPA: Math.min(cvd.protan.pa, cvd.deutan.pa, cvd.tritan.pa),
    cvdMinAB: Math.min(cvd.protan.ab, cvd.deutan.ab, cvd.tritan.ab),
    warmth, dark: C.luminance(bg) < 0.3
  };
}

export const CONTRAST_RULES = {
  AA: m => m.textBg >= 4.5 && m.textSurface >= 4.5 && m.onPrimary >= 4.5 && m.onAccent >= 4.5 && m.primaryBg >= 4.5 && m.accentBg >= 3,
  AAA: m => m.textBg >= 7 && m.textSurface >= 7 && m.onPrimary >= 7 && m.onAccent >= 7 && m.primaryBg >= 7 && m.accentBg >= 4.5
};
/** Baseline every suggestion must meet, regardless of the user's options (never relaxed). */
export const BASE_RULE = (m, brandFixed = false) => m.textBg >= 7 && m.textSurface >= 4.5 && (brandFixed || m.onPrimary >= 4.5) && m.onAccent >= 4.5 && m.deltaPA >= 10;
export const CVD_RULE = m => m.cvdMinPA >= 18 && m.cvdMinAB >= 15;
// Single consistent warm/cool threshold. Was three disagreeing sets: TEMP_RULES (±0.2 warm, ≤0.35
// neutral — overlapping), buildResult labels (±0.25), and notes wording (±0.2). Pick one boundary
// so the bands never overlap. See audit DEFECTS F11, NEW-6. Exported so tests can pin the boundary.
export const WARM_THRESHOLD = 0.25;
export const TEMP_RULES = { warm: m => m.warmth >= WARM_THRESHOLD, cool: m => m.warmth <= -WARM_THRESHOLD, neutral: m => Math.abs(m.warmth) < WARM_THRESHOLD };

function violations(m, cons) {
  const v = [];
  if (cons.contrast !== 'any' && !CONTRAST_RULES[cons.contrast](m)) v.push('contrast');
  if (cons.cvd && !CVD_RULE(m)) v.push('cvd');
  if (cons.temperature !== 'any' && !TEMP_RULES[cons.temperature](m)) v.push('temperature');
  if (cons.avoid.length && [m.pHue, m.aHue].some((h, i) => (i === 0 ? m.pSat : m.aSat) >= 20 && cons.avoid.some(r => arcDist(h, r) <= 12))) v.push('avoid');
  return v;
}

// ───────────────────────────── scoring ─────────────────────────────
const W = { hue: 0.32, sat: 0.12, light: 0.10, temp: 0.10, scheme: 0.07, dark: 0.08, tint: 0.08, quality: 0.16, prior: 0.10 };

function fitEntry(e, m, lEq) {
  const parts = [];
  if (e.hues) parts.push(Math.max(hueFitRanges(e.hues, m.pHue), 0.85 * hueFitRanges(e.hues, m.aHue)));
  if (!isTintEntry(e)) { if (e.sat) parts.push(rangeFit(m.pSat, e.sat)); if (e.light) parts.push(rangeFit(lEq, e.light)); }
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
}

function score(cand, m, P, negatives) {
  const lEq = cand.dark ? m.pL - 26 : m.pL;
  const parts = {};
  if (P.hueW > 0) parts.hue = P.hue.reduce((s, x) => s + x.w * Math.max(hueFitRanges(x.ranges, m.pHue), 0.85 * hueFitRanges(x.ranges, m.aHue)), 0) / P.hueW;
  if (P.satW > 0) parts.sat = P.sat.reduce((s, x) => s + x.w * rangeFit(m.pSat, x.r), 0) / P.satW;
  if (P.lightW > 0) parts.light = P.light.reduce((s, x) => s + x.w * rangeFit(lEq, x.r), 0) / P.lightW;
  if (P.tempW >= 0.15) parts.temp = 1 - Math.min(1, Math.abs(m.warmth - P.tempTarget) / 1.2);
  const sv = P.schemes.get(cand.scheme);
  if (P.schemes.size) { const max = Math.max(...P.schemes.values()); parts.scheme = cand.scheme === 'blend' ? 0.6 : (sv || 0) / max; }
  const dv = P.dark.dark + P.dark.light;
  if (dv >= 0.15) parts.dark = (cand.dark ? P.dark.dark : P.dark.light) / dv;
  if (P.tintTarget !== null && P.tintW >= 0.15) parts.tint = 1 - Math.min(1, Math.abs(cand.tint - P.tintTarget) / 2);
  const contrastQ = 0.5 * Math.min(1, m.textBg / 7) + 0.25 * Math.min(1, m.onPrimary / 4.5) + 0.25 * Math.min(1, m.onAccent / 4.5);
  const harmonyQ = clamp01((m.deltaPA - 10) / 30);
  const cvdQ = clamp01(m.cvdMinPA / 30);
  parts.quality = 0.45 * contrastQ + 0.30 * harmonyQ + 0.25 * cvdQ;
  if (!P.pos.length) {   // nothing to match → prefer familiar hues, slightly favour light UIs
    const rank = DEFAULT_HUES.findIndex(h => circ(h, m.pHue) <= 15);
    parts.prior = (rank < 0 ? 0.3 : 1 - rank / DEFAULT_HUES.length) * (cand.dark ? 0.9 : 1);
  }

  let num = 0, den = 0;
  for (const [k, v] of Object.entries(parts)) { num += W[k] * v; den += W[k]; }
  let s = den ? num / den : 0;
  let penalty = 0;
  for (const n of negatives) penalty += 0.3 * fitEntry(n.entry, m, lEq);
  s = clamp01(s - Math.min(0.5, penalty));
  return { score: s, parts };
}

// ───────────────────────────── selection ─────────────────────────────
function distance(a, b) {
  return C.deltaE(a.colors[2], b.colors[2]) + 0.5 * C.deltaE(a.colors[3], b.colors[3]) + (a.dark !== b.dark ? 40 : 0) + (a.scheme !== b.scheme ? 8 : 0);
}

/** Greedy maximal-marginal-relevance: high score, but not a near-duplicate of something already chosen. */
function selectDiverse(pool, chosen, count, modeBonus = false) {
  const out = [];
  const rest = [...pool];
  while (out.length < count && rest.length) {
    let bestI = 0, bestV = -Infinity;
    rest.forEach((c, i) => {
      const all = [...chosen, ...out];
      const minD = all.length ? Math.min(...all.map(o => distance(c, o))) : Infinity;
      const newMode = all.length && modeBonus && all.every(o => o.dark !== c.dark) ? 0.05 : 0;
      const v = c.score - 0.4 * Math.max(0, 1 - minD / 50) + newMode;
      if (v > bestV + 1e-9) { bestV = v; bestI = i; }
    });
    out.push(rest.splice(bestI, 1)[0]);
  }
  return out;
}

const LADDER = [[], ['temperature'], ['temperature', 'cvd'], ['temperature', 'cvd', 'avoid'], ['temperature', 'cvd', 'avoid', 'contrast'], ['temperature', 'cvd', 'avoid', 'contrast', 'contrast2']];
function relax(cons, names) {
  const c = { ...cons };
  if (names.includes('temperature')) c.temperature = 'any';
  if (names.includes('cvd')) c.cvd = false;
  if (names.includes('avoid')) c.avoid = [];
  if (names.includes('contrast')) c.contrast = c.contrast === 'AAA' ? 'AA' : 'any';
  if (names.includes('contrast2')) c.contrast = 'any';
  return c;
}

// ───────────────────────────── public API ─────────────────────────────
function normalizeOptions(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  return {
    contrast: pick(o.contrast, ['any', 'AA', 'AAA'], 'any'),
    mode: pick(o.mode, ['any', 'light', 'dark'], 'any'),
    temperature: pick(o.temperature, ['any', 'warm', 'cool', 'neutral'], 'any'),
    cvdSafe: !!o.cvdSafe,
    brand: C.normalizeHex(o.brand) || null,
    limit: clamp(Math.trunc(Number(o.limit)) || 3, 1, LIMITS.pool),
    offset: clamp(Math.trunc(Number(o.offset)) || 0, 0, LIMITS.pool - 1),
    excludeTags: Array.isArray(o.excludeTags) ? o.excludeTags.filter(x => typeof x === 'string').slice(0, 50) : []
  };
}

/**
 * suggest("calm fintech for seniors, not red", { contrast:'AA', cvdSafe:true, temperature:'cool', mode:'light', brand:'#336699', limit:3, offset:0 })
 * → { matches, unmatched, constraints, relaxed, results:[{ colors:[bg,surface,primary,accent,text], score, … }], total, notes, stats }
 */
export function suggest(query, options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const opts = normalizeOptions(options);
  const parsed = matchQuery(query, { excludeTags: opts.excludeTags });
  const brandFromOptions = !!opts.brand;
  if (!opts.brand && parsed.hex) opts.brand = parsed.hex;
  const P = buildProfile(parsed.matches);
  const cons = effectiveConstraints(opts, parsed.matches);
  const negatives = parsed.matches.filter(m => m.negated && !m.constraint);

  // generate + analyse + score every candidate once
  const all = [];
  for (const cand of candidates(P, cons)) {
    const m = analyzePalette(cand.colors);
    if (!BASE_RULE(m, !!cons.brand)) continue;   // unreadable text or indistinguishable primary/accent: never suggest
    const s = score(cand, m, P, negatives);
    all.push({ ...cand, metrics: m, score: s.score, parts: s.parts, key: cand.colors.join() });
  }
  all.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1));

  const need = Math.min(LIMITS.pool, opts.offset + opts.limit);
  const chosen = [];
  const usedKeys = new Set();
  let level = 0;
  for (; level < LADDER.length && chosen.length < need; level++) {
    const c2 = relax(cons, LADDER[level]);
    if (level > 0 && JSON.stringify(c2) === JSON.stringify(relax(cons, LADDER[level - 1]))) continue;   // nothing new to relax
    const passing = all.filter(c => !usedKeys.has(c.key) && violations(c.metrics, c2).length === 0).slice(0, 160);
    if (!passing.length) continue;
    const picked = selectDiverse(passing, chosen, need - chosen.length, cons.mode === 'any');
    picked.forEach(p => { p.relaxed = LADDER[level].filter(n => n !== 'contrast2'); usedKeys.add(p.key); });
    chosen.push(...picked);
  }
  // Safety net: if fewer than `need` palettes passed every relaxed rule, top up with diverse,
  // always-readable fallback palettes so the caller never gets fewer results than they asked for.
  // (In practice the candidate pool above is large; this only fires for pathological constraint sets.)
  if (chosen.length < need) {
    const baseHues = [230, 150, 25, 280, 345, 185, 100, 320];
    const brandHue = cons.brand ? C.hexToHsl(cons.brand).h : null;
    let k = 0;
    while (chosen.length < need) {
      const hue = brandHue ?? baseHues[k % baseHues.length];
      const dark = k === 0 ? opts.mode === 'dark' : (k % 2 === 1);
      const colors = C.theme({ hue, dark, primary: cons.brand });
      const key = colors.join();
      if (!usedKeys.has(key) && !chosen.some(c => c.key === key)) {
        const m = analyzePalette(colors);
        chosen.push({ colors, dark, scheme: 'complementary', tint: 0, key, metrics: m,
          score: BASE_RULE(m, !!cons.brand) ? 0.5 : 0.3, parts: {}, relaxed: ['all'] });
        usedKeys.add(key);
      }
      k++;
      if (k > baseHues.length * 3) break;   // hard safety valve against an infinite loop
    }
  }

  const page = chosen.slice(opts.offset, opts.offset + opts.limit);
  const topTag = parsed.matches.find(m => !m.negated && !m.constraint);
  const results = page.map(c => buildResult(c, parsed, P, cons, topTag));
  const relaxedAll = [...new Set(page.flatMap(c => c.relaxed || []))];

  const notes = [];
  if (!P.pos.length) notes.push(parsed.tokens.length ? 'No known keywords were found, so these are balanced, accessible palettes.' : 'Describe your brand or mood to get tailored suggestions.');
  if (relaxedAll.length) notes.push(`Not enough palettes met every rule, so these were relaxed: ${relaxedAll.join(', ')}.`);
  cons.implied.forEach(i => notes.push(`“${i.from}” turned on: ${i.flag}.`));
  if (cons.brand && results.length && results[0].metrics.onPrimary < 4.5)
    notes.push(`Button text on your brand color reaches only ${results[0].metrics.onPrimary}:1 (WCAG wants 4.5:1). Consider a slightly lighter or darker brand shade.`);
  if (parsed.hex && !brandFromOptions) notes.push(`Using ${parsed.hex} from your text as the primary brand color.`);

  return {
    query: String(query ?? '').slice(0, LIMITS.query),
    matches: parsed.matches.map(({ entry, ...m }) => m),
    unmatched: parsed.unmatched,
    constraints: { contrast: cons.contrast, cvd: cons.cvd, temperature: cons.temperature, mode: cons.mode, brand: cons.brand, avoid: cons.avoid, implied: cons.implied },
    relaxed: relaxedAll,
    results, total: chosen.length, notes,
    stats: { candidates: all.length, ms: Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10 }
  };
}

function buildResult(c, parsed, P, cons, topTag) {   // P.pos empty → score reflects quality only
  const m = c.metrics;
  // Use the shared WARM_THRESHOLD constant with the SAME strictness as TEMP_RULES (>= / <=) so the
  // label and the filter never disagree at exactly ±0.25. The previous version hardcoded 0.25 with
  // strict > / <, so a warmth of exactly 0.25 passed the 'warm' filter but displayed 'neutral'.
  // See audit NEW-6.
  const warmth = m.warmth >= WARM_THRESHOLD ? 'warm' : m.warmth <= -WARM_THRESHOLD ? 'cool' : 'neutral';
  const label = SCHEME_LABEL[c.scheme] || c.scheme;
  const name = topTag ? `${titleCase(topTag.name)} · ${label}` : `${hueName(m.pHue)} · ${label}`;
  const why = [];
  const tags = P.pos.slice(0, 3).map(t => `${titleCase(t.name)} ${Math.round(t.weight * 100)}%`);
  if (tags.length) why.push(`Matches ${tags.join(', ')}`);
  why.push(`${hueName(m.pHue)} primary (${Math.round(m.pHue)}°), ${label.toLowerCase()} accent, ${warmth} overall`);
  why.push(`Text ${m.textBg.toFixed(1)}:1 · button text ${Math.min(m.onPrimary, m.onAccent).toFixed(1)}:1`);
  why.push(m.cvdMinPA >= 18 && m.cvdMinAB >= 15 ? 'Primary and accent stay distinguishable for color-blind users' : 'Primary and accent may be hard to tell apart for some color-blind users');
  const level = CONTRAST_RULES.AAA(m) ? 'AAA' : CONTRAST_RULES.AA(m) ? 'AA' : 'basic';
  return {
    id: c.key.replace(/#/g, '').replace(/,/g, '-'),
    name, colors: c.colors, score: +c.score.toFixed(3), match: Math.round(c.score * 100),
    scoreKind: P.pos.length ? 'match' : 'quality', scheme: c.scheme, dark: c.dark, tint: c.tint, temperature: warmth, wcag: level, cvdSafe: CVD_RULE(m),
    relaxed: c.relaxed || [], why,
    metrics: {
      textBg: +m.textBg.toFixed(2), textSurface: +m.textSurface.toFixed(2), onPrimary: +m.onPrimary.toFixed(2), onAccent: +m.onAccent.toFixed(2),
      primaryBg: +m.primaryBg.toFixed(2), accentBg: +m.accentBg.toFixed(2), cvdMinPA: +m.cvdMinPA.toFixed(1), warmth: +m.warmth.toFixed(2), primaryHue: Math.round(m.pHue)
    },
    breakdown: Object.fromEntries(Object.entries(c.parts).map(([k, v]) => [k, +v.toFixed(3)]))
  };
}

export const DICTIONARY_SIZE = ENTRIES.length;
export const EXAMPLE_QUERIES = [
  'calm fintech for seniors',
  'playful kids education app',
  'luxury hotel, dark and elegant',
  'organic coffee shop, warm and cozy',
  'cybersecurity startup, not too bright',
  'modern healthcare, accessible',
  'bold fitness brand, no blue',
  'minimal japanese tea house'
];
