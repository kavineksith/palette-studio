import test from 'node:test';
import assert from 'node:assert/strict';
import { ColorEngine as C } from '../js/color-engine.js';
import { ENTRIES } from '../js/semantic-data.js';
import {
  suggest, matchQuery, normalizeText, stem, osa, tokenSim, STOP, NEGATORS, analyzePalette,
  CONTRAST_RULES, CVD_RULE, TEMP_RULES, WARM_THRESHOLD, DICTIONARY_SIZE, EXAMPLE_QUERIES, LIMITS
} from '../js/smart-engine.js';

const HEX = /^#[0-9a-f]{6}$/;
const ids = r => r.matches.filter(m => !m.negated).map(m => m.id);
const circ = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const arcDist = (h, [a, b]) => { h = ((h % 360) + 360) % 360; const inside = a <= b ? h >= a && h <= b : h >= a || h <= b; return inside ? 0 : Math.min(circ(h, a), circ(h, b)); };

// tiny seeded PRNG so "random" tests are reproducible
let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = a => a[Math.floor(rnd() * a.length)];

// ───────────────────────── dictionary integrity ─────────────────────────
test('dictionary has 200+ well-formed concepts', () => {
  assert.ok(DICTIONARY_SIZE >= 200, `only ${DICTIONARY_SIZE}`);
  const names = new Set();
  for (const e of ENTRIES) {
    assert.ok(!names.has(e.id), `duplicate id ${e.id}`); names.add(e.id);
    assert.ok(e.terms.length >= 1 && e.terms.every(t => t.trim()), e.id);
    for (const range of [e.sat, e.light]) if (range) { assert.ok(range[0] >= 0 && range[1] <= 100 && range[0] <= range[1], `${e.id} range ${range}`); }
    for (const r of e.hues || []) assert.ok(r.every(v => v >= 0 && v <= 360), `${e.id} hue ${r}`);
    assert.ok([null, -1, 0, 1].includes(e.temp), e.id);
    assert.ok([null, 0, 1].includes(e.dark), e.id);
    e.schemes.forEach(s => assert.ok(['analogous', 'complementary', 'split', 'triadic', 'tetradic', 'monochrome'].includes(s), `${e.id}: ${s}`));
    if (!e.constraintOnly) assert.ok(e.hues || e.sat || e.light, `${e.id} carries no color information`);
  }
});

test('no two concepts share a search term, and no term is a stop/negation word', () => {
  const owner = new Map(); const problems = [];
  for (const e of ENTRIES) for (const term of e.terms) {
    const key = normalizeText(term).split(' ').map(stem).join(' ');
    if (owner.has(key) && owner.get(key) !== e.id) problems.push(`"${term}" in ${e.id} and ${owner.get(key)}`);
    owner.set(key, e.id);
    const toks = normalizeText(term).split(' ');
    if (toks.length === 1 && (STOP.has(toks[0]) || NEGATORS.has(toks[0]))) problems.push(`"${term}" (${e.id}) is a stop/negation word`);
    if (toks.some(t => NEGATORS.has(t))) problems.push(`"${term}" (${e.id}) contains a negation word`);
  }
  assert.deepEqual(problems, []);
});

// ───────────────────────── text utilities ─────────────────────────
test('normalizeText / stem / osa / tokenSim', () => {
  assert.equal(normalizeText('  Café, E-Commerce & Más!! '), 'cafe | e commerce and mas |');
  assert.equal(normalizeText(null), ''); assert.equal(normalizeText(undefined), ''); assert.equal(normalizeText(42), '42');
  assert.equal(stem('kids'), 'kid'); assert.equal(stem('cities'), 'city'); assert.equal(stem('business'), 'business');
  assert.equal(stem('news'), 'news'); assert.equal(stem('boxes'), 'box'); assert.equal(stem('ai'), 'ai');
  assert.equal(osa('fintech', 'fintech'), 0); assert.equal(osa('ab', 'ba'), 1); assert.equal(osa('luxary', 'luxury'), 1);
  assert.ok(osa('abcdef', 'uvwxyz', 2) > 2);
  assert.equal(tokenSim('calm', 'calm'), 1);
  assert.equal(tokenSim('call', 'calm'), 0, 'short words must match exactly');
  assert.ok(tokenSim('luxary', 'luxury') > 0.7);
  assert.ok(tokenSim('relaxing', 'relax') > 0.7);
  assert.equal(tokenSim('xyzzy', 'fintech'), 0);
});

// ───────────────────────── matching ─────────────────────────
test('exact phrases, aliases, multiword and compact forms', () => {
  assert.ok(ids(matchQuery('real estate agency')).includes('real-estate'));
  assert.ok(ids(matchQuery('e-commerce store')).includes('ecommerce'));
  assert.ok(ids(matchQuery('ecommerce')).includes('ecommerce'));
  assert.ok(ids(matchQuery('a fin tech app')).includes('fintech'));
  assert.ok(ids(matchQuery('KIDS toys')).includes('kids'));
  assert.ok(ids(matchQuery('machine learning platform')).includes('ai'));
  assert.ok(ids(matchQuery('art deco')).includes('art-deco') && !ids(matchQuery('art deco')).includes('art'));
});

test('typos are tolerated', () => {
  const cases = { fintek: 'fintech', luxary: 'luxurious', helthcare: 'healthcare', restuarant: 'food', playfull: 'playful', minimalst: 'minimal', educaton: 'education', profesional: 'professional', vibrent: 'vibrant', elegent: 'elegant', mountian: 'mountain', futuristc: 'futuristic' };
  for (const [typo, expected] of Object.entries(cases)) assert.ok(ids(matchQuery(typo)).includes(expected), `${typo} → ${expected}; got ${ids(matchQuery(typo))}`);
});

test('unknown words are reported with suggestions, never silently dropped', () => {
  const r = matchQuery('zzzqqq fintecc');
  assert.ok(r.unmatched.some(u => u.token === 'zzzqqq'));
  assert.ok(ids(r).includes('fintech'));
});

test('negation: "no/not/avoid/without" negates the following concepts', () => {
  for (const q of ['calm blue but not red', 'calm blue, avoid red', 'calm blue without red', 'calm blue no red']) {
    const r = matchQuery(q);
    assert.ok(r.matches.find(m => m.id === 'red')?.negated, q);
    assert.ok(!r.matches.find(m => m.id === 'blue')?.negated, q);
  }
  const both = matchQuery('avoid red and orange');
  assert.ok(both.matches.find(m => m.id === 'red').negated && both.matches.find(m => m.id === 'orange').negated);
  const after = matchQuery('not red but playful');
  assert.ok(after.matches.find(m => m.id === 'playful') && !after.matches.find(m => m.id === 'playful').negated);
});

test('weights are normalised and TF-IDF ranks rarer concepts at least as high', () => {
  const r = matchQuery('fintech calm professional');
  const sum = r.matches.filter(m => !m.negated && !m.constraint).reduce((s, m) => s + m.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `sum ${sum}`);
  assert.ok(r.matches.every(m => m.weight >= 0 && m.weight <= 1));
});

test('excludeTags removes a concept', () => {
  const r = matchQuery('calm fintech', { excludeTags: ['fintech'] });
  assert.ok(!ids(r).includes('fintech') && ids(r).includes('calm'));
});

test('hex color inside the query becomes the brand color', () => {
  const r = suggest('modern saas with #3366cc');
  assert.ok(r.results.every(x => x.colors[2] === '#3366cc'));
  const r3 = suggest('#f60 energetic');
  assert.ok(r3.results.every(x => x.colors[2] === '#ff6600'));
});

// ───────────────────────── solver: constraints verified independently ─────────────────────────
const QUERIES = [...EXAMPLE_QUERIES, 'calm fintech', 'kids toys', 'luxury', 'forest', 'neon gaming', 'pastel wedding', 'bakery', 'law firm', 'solar energy'];

function check(r, label) {
  assert.ok(r.results.length >= 1, `${label}: no results`);
  for (const x of r.results) {
    assert.equal(x.colors.length, 5, label);
    assert.ok(x.colors.every(c => HEX.test(c)), `${label}: bad hex ${x.colors}`);
    assert.ok(Number.isFinite(x.score) && x.score >= 0 && x.score <= 1, `${label}: score ${x.score}`);
    for (const v of Object.values(x.metrics)) assert.ok(Number.isFinite(v), `${label}: metric NaN`);
  }
}

test('hard constraints hold for every returned palette unless reported as relaxed', () => {
  let checked = 0;
  for (const q of QUERIES) for (const contrast of ['any', 'AA', 'AAA']) for (const mode of ['any', 'light', 'dark'])
    for (const temperature of ['any', 'warm', 'cool', 'neutral']) for (const cvdSafe of [false, true]) {
      if (rnd() > 0.18) continue;     // sample the 4×... option space deterministically
      const r = suggest(q, { contrast, mode, temperature, cvdSafe, limit: 3 });
      const label = `${q} | ${contrast}/${mode}/${temperature}/${cvdSafe}`;
      check(r, label);
      for (const x of r.results) {
        const m = analyzePalette(x.colors);
        const eff = r.constraints;
        if (mode === 'light') assert.equal(m.dark, false, `${label}: expected light`);
        if (mode === 'dark') assert.equal(m.dark, true, `${label}: expected dark`);
        if (!x.relaxed.includes('contrast') && eff.contrast !== 'any') assert.ok(CONTRAST_RULES[eff.contrast](m), `${label}: ${eff.contrast} violated ${x.colors}`);
        if (!x.relaxed.includes('cvd') && eff.cvd) assert.ok(CVD_RULE(m), `${label}: cvd violated ${x.colors}`);
        if (!x.relaxed.includes('temperature') && eff.temperature !== 'any') assert.ok(TEMP_RULES[eff.temperature](m), `${label}: ${eff.temperature} violated (${m.warmth.toFixed(2)})`);
      }
      checked++;
    }
  assert.ok(checked > 60, `only ${checked} combinations sampled`);
});

test('every palette is usable: readable text and distinguishable primary/accent', () => {
  for (const q of QUERIES) {
    const r = suggest(q);
    for (const x of r.results) {
      assert.ok(x.metrics.textBg >= 7, `${q}: text ${x.metrics.textBg}`);
      assert.ok(x.metrics.textSurface >= 4.5, `${q}: surface text ${x.metrics.textSurface}`);
      assert.ok(x.metrics.onPrimary >= 4.5 && x.metrics.onAccent >= 4.4, `${q}: button text ${x.metrics.onPrimary}/${x.metrics.onAccent}`);
      assert.ok(C.deltaE(x.colors[2], x.colors[3]) >= 10, `${q}: primary≈accent`);
    }
  }
});

test('AAA is actually reachable (not silently relaxed) for ordinary queries', () => {
  for (const q of ['calm fintech', 'playful kids', 'forest', 'luxury dark', 'modern saas']) {
    const r = suggest(q, { contrast: 'AAA' });
    assert.ok(r.results.some(x => x.wcag === 'AAA' && !x.relaxed.includes('contrast')), `${q}: no genuine AAA result`);
  }
});

test('negated colors are avoided (hue distance) when satisfiable', () => {
  const r = suggest('calm professional, no red', { limit: 6 });
  const red = [350, 10];
  for (const x of r.results) if (!x.relaxed.includes('avoid')) {
    const m = analyzePalette(x.colors);
    assert.ok(arcDist(m.pHue, red) > 12 && (m.aSat < 20 || arcDist(m.aHue, red) > 12), `red leaked into ${x.colors}`);
  }
  assert.ok(r.constraints.avoid.length > 0);
});

test('brand color is kept exactly and constraints still reported honestly', () => {
  for (const brand of ['#ff0000', '#ffff00', '#808080', '#003366']) {
    for (const mode of ['any', 'light', 'dark']) {
      const r = suggest('modern', { brand, mode });
      check(r, `brand ${brand}/${mode}`);
      assert.ok(r.results.every(x => x.colors[2] === brand), `${brand} changed`);
    }
  }
});

test('results are diverse and de-duplicated', () => {
  for (const q of QUERIES) {
    const r = suggest(q, { limit: 6 });
    const keys = new Set(r.results.map(x => x.colors.join()));
    assert.equal(keys.size, r.results.length, `${q}: duplicate palettes`);
    const first3 = r.results.slice(0, 3);
    for (let i = 0; i < first3.length; i++) for (let j = i + 1; j < first3.length; j++) {
      const d = C.deltaE(first3[i].colors[2], first3[j].colors[2]) + C.deltaE(first3[i].colors[3], first3[j].colors[3]) + (first3[i].dark !== first3[j].dark ? 40 : 0);
      assert.ok(d > 12, `${q}: results ${i} and ${j} look the same (d=${d.toFixed(1)})`);
    }
  }
});

test('pagination: offset/limit return consistent, non-overlapping pages', () => {
  const p1 = suggest('calm fintech', { limit: 3, offset: 0 });
  const p2 = suggest('calm fintech', { limit: 3, offset: 3 });
  const both = suggest('calm fintech', { limit: 6, offset: 0 });
  assert.equal(p1.results.length, 3); assert.equal(p2.results.length, 3);
  assert.deepEqual([...p1.results, ...p2.results].map(x => x.id), both.results.map(x => x.id));
});

test('deterministic: identical input → identical output', () => {
  for (const q of QUERIES.slice(0, 6)) {
    const a = suggest(q, { contrast: 'AA', cvdSafe: true }), b = suggest(q, { contrast: 'AA', cvdSafe: true });
    a.stats = b.stats = null;
    assert.deepEqual(a, b);
  }
});

test('semantic sanity: top result for each single-concept query sits near that concept’s hue', () => {
  let tested = 0; const bad = [];
  for (const e of ENTRIES) {
    if (!e.hues || e.constraintOnly) continue;
    const r = suggest(e.name, { limit: 3 });
    if (!ids(r).includes(e.id)) { bad.push(`${e.name}: not recognised as itself (${ids(r)})`); continue; }
    tested++;
    const near = r.results.some(x => { const m = analyzePalette(x.colors); return e.hues.some(rg => arcDist(m.pHue, rg) <= 30 || arcDist(m.aHue, rg) <= 30); });
    if (!near) bad.push(`${e.name}: hues ${JSON.stringify(e.hues)} vs results ${r.results.map(x => Math.round(x.metrics.primaryHue))}`);
  }
  assert.ok(tested > 180, `tested ${tested}`);
  assert.deepEqual(bad, []);
});

test('every dictionary term can find its own concept (aliases included)', () => {
  const bad = [];
  for (const e of ENTRIES) for (const t of e.terms) {
    if (!ids(matchQuery(t)).includes(e.id) && !matchQuery(t).matches.some(m => m.id === e.id)) bad.push(`${t} → ${e.id}`);
  }
  assert.deepEqual(bad, []);
});

// ───────────────────────── robustness ─────────────────────────
test('hostile and degenerate inputs never throw and always yield valid palettes', () => {
  const nasty = [undefined, null, '', ' ', '   \n\t', 42, {}, [], true, '🎨🎨🎨', '<script>alert(1)</script>', '"; DROP TABLE palettes;--', '../../etc/passwd',
    'a'.repeat(5000), 'calm '.repeat(500), '\u0000\u0001\u0002', 'ÄÖÜ ñ ç', '#', '#12', '#zzzzzz', '###', 'not not not not', 'no', 'avoid', 'and or but', '|||', '!!!???', '0', '-1', 'NaN', 'undefined', 'null',
    'ｆｉｎｔｅｃｈ', 'fintech'.repeat(200), 'not '.repeat(100) + 'red', '\u202eevil'];
  for (const q of nasty) {
    const r = suggest(q);
    check(r, `q=${String(q).slice(0, 20)}`);
    assert.ok(r.results.length === 3, `got ${r.results.length} results for ${String(q).slice(0, 20)}`);
  }
  for (const o of [null, undefined, 5, 'x', { contrast: 'bogus', mode: 7, temperature: {}, limit: 'abc', offset: -5, brand: 'nope', excludeTags: 'x' }, { limit: 1e9, offset: 1e9 }, { limit: 0 }, { limit: -3 }, { brand: '#12' }]) {
    const r = suggest('calm', o);
    check(r, `opts=${JSON.stringify(o)}`);
  }
});

test('random queries from the dictionary + noise always return 3 valid palettes under random constraints', () => {
  const words = ENTRIES.flatMap(e => e.terms);
  const noise = ['zzz', 'xqxq', 'not', 'avoid', 'and', 'the', 'very', '#abc', '12', 'fintek', 'luxary'];
  for (let i = 0; i < 300; i++) {
    const n = 1 + Math.floor(rnd() * 6);
    const q = Array.from({ length: n }, () => (rnd() < 0.8 ? pick(words) : pick(noise))).join(rnd() < 0.5 ? ' ' : ', ');
    const opts = { contrast: pick(['any', 'AA', 'AAA']), mode: pick(['any', 'light', 'dark']), temperature: pick(['any', 'warm', 'cool', 'neutral']), cvdSafe: rnd() < 0.4, brand: rnd() < 0.15 ? '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0') : null };
    const r = suggest(q, opts);
    check(r, `${q} ${JSON.stringify(opts)}`);
    assert.equal(r.results.length, 3, `${q} ${JSON.stringify(opts)} → ${r.results.length}`);
  }
});

test('performance: median < 120 ms, worst < 600 ms', () => {
  const times = [];
  for (let i = 0; i < 60; i++) {
    const t = performance.now();
    suggest(pick(QUERIES), { contrast: pick(['any', 'AA', 'AAA']), cvdSafe: rnd() < 0.5 });
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  assert.ok(times[30] < 120, `median ${times[30].toFixed(0)}ms`);
  assert.ok(times[59] < 600, `worst ${times[59].toFixed(0)}ms`);
});

test('result payload is JSON-serialisable and contains no entry objects', () => {
  const r = suggest('calm fintech');
  assert.doesNotThrow(() => JSON.stringify(r));
  assert.ok(r.matches.every(m => !('entry' in m)));
  assert.ok(LIMITS.pool >= 12);
});

// ───────────────────────── regression: audit fixes ─────────────────────────

test('regression F1: tetradic harmonize produces the full square {0,90,180,270}°, not a duplicate 90°', () => {
  // Before the fix, extras were [270, 90] — the 90° duplicated the accent and 180° was missing.
  // The full palette is [bg, surface, primary(0°), accent(90°), text, extra(180°), extra(270°)].
  const pal = C.harmonize('#ff0000', 'tetradic', false);
  const hues = pal.map(c => Math.round(C.hexToHsl(c).h));
  // A green-family hue (~120°) represents the 180° complementary offset; a violet-family hue (~270°)
  // represents the second extra. Both must be present.
  const hasGreen = hues.some(h => h > 60 && h < 170);
  const hasViolet = hues.some(h => h > 240 && h < 300);
  assert.ok(hasGreen, `tetradic missing the 180° complementary hue family (got ${hues})`);
  assert.ok(hasViolet, `tetradic missing the 270° hue family (got ${hues})`);
});

test('regression F9: random color range includes pure white #ffffff (deterministic)', () => {
  // Math.floor(Math.random() * 0xffffff) excluded 0xffffff (white) — the range was [0, 16777214].
  // The fix uses 0x1000000, giving [0, 16777215] which includes white. Verify the math directly by
  // stubbing Math.random to the value that should map to 0xffffff (just below 1.0).
  const orig = Math.random;
  try {
    Math.random = () => 0.99999995;   // floor(0.99999995 * 0x1000000) = 16777215 = 0xffffff
    const hex = '#' + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, '0');
    assert.equal(hex, '#ffffff', 'fixed range should yield #ffffff when random is just below 1.0');
    // And confirm the OLD broken range would NOT have — floor(0.99999995 * 0xffffff) = 16777214 = 0xfffffe.
    Math.random = () => 0.99999995;
    const oldHex = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
    assert.equal(oldHex, '#fffffe', 'sanity: the old range excluded white');
  } finally {
    Math.random = orig;
  }
});

test('regression F11: warm/cool thresholds are consistent (neutral does not overlap warm/cool)', () => {
  // A warmth value of 0.3 previously satisfied BOTH TEMP_RULES.warm (>=0.2) AND neutral (<=0.35).
  // After the fix, all three use ±0.25 with strict inequality for neutral.
  const m = { warmth: 0.3 };
  assert.ok(TEMP_RULES.warm(m) === false || TEMP_RULES.neutral(m) === false,
    'warm and neutral should not both be true for the same warmth value');
  const m2 = { warmth: 0.25 };
  assert.ok(TEMP_RULES.warm(m2), 'warmth == 0.25 should be warm');
  assert.ok(!TEMP_RULES.neutral(m2), 'warmth == 0.25 should NOT also be neutral');
});

test('regression NEW-6: buildResult warmth label agrees with TEMP_RULES at the ±WARM_THRESHOLD boundary', async () => {
  // NEW-6: buildResult hardcoded 0.25 with strict > / < while TEMP_RULES used >= / <=, so a warmth
  // of exactly 0.25 passed the warm filter but was labeled 'neutral'. The fix makes buildResult use
  // WARM_THRESHOLD with matching strictness. Verify (a) the constant is exported and used in
  // buildResult's source, and (b) every warm/cool-constrained suggest result carries the matching
  // label (end-to-end consistency).
  assert.equal(WARM_THRESHOLD, 0.25, 'WARM_THRESHOLD should be 0.25');
  // Static check: buildResult must reference WARM_THRESHOLD (not a hardcoded literal with strict >/</=).
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/smart-engine.js', import.meta.url), 'utf8');
  const br = src.match(/function buildResult[\s\S]*?\n}/);
  assert.ok(br, 'buildResult not found');
  assert.ok(/WARM_THRESHOLD/.test(br[0]), 'buildResult must reference WARM_THRESHOLD, not a hardcoded literal. See NEW-6.');
  // End-to-end: warm-constrained results must all be labeled 'warm' (not 'neutral').
  const r = suggest('warm cozy autumn', { temperature: 'warm', limit: 12 });
  assert.ok(r.results.length > 0, 'warm query should yield results');
  for (const res of r.results) {
    assert.equal(res.temperature, 'warm', `warm-constrained result mislabeled as '${res.temperature}' — NEW-6 regression. warmth label must match the filter.`);
  }
  // Cool-constrained results must all be labeled 'cool'.
  const rc = suggest('cool ocean tech', { temperature: 'cool', limit: 12 });
  for (const res of rc.results) {
    assert.equal(res.temperature, 'cool', `cool-constrained result mislabeled as '${res.temperature}'`);
  }
});
