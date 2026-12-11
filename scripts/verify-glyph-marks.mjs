/**
 * Verifies combining-mark / grapheme handling in src/render/glyph.js.
 * Run: node scripts/verify-glyph-marks.mjs
 * The baseline comparison against the pre-change implementation is optional: it runs only when
 * GLYPH_ORIG points at a copy of the old module (with absolute imports).
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal DOM-less environment: glyph.js falls back to direct strokes when there is no document.
function makeCtx(log) {
    const rec = (name) => (...args) => { log.push([name, ...args]); };
    const target = { font: '', fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
    return new Proxy(target, {
        get(t, p) {
            if (p in t) return t[p];
            if (typeof p === 'symbol' || p === 'then') return undefined;
            return rec(p);
        },
        set(t, p, v) { t[p] = v; return true; }
    });
}

const mod = await import(pathToFileURL(path.join(root, 'src/render/glyph.js')).href);
const FS = 40;
const BASE_Y = 200;
const opts = { handSeed: 777, fontFamily: 'Caveat', baselineDrift: 0 };

function run(m, word, o = opts) {
    // reset the module-level anti-repeat state so runs are comparable
    m.drawHandwrittenWord(makeCtx([]), '\u00b7q', 0, 0, FS, { count: 1 }, o);
    const log = [];
    const counter = { count: 1 };
    const adv = m.drawHandwrittenWord(makeCtx(log), word, 10, BASE_Y, FS, counter, o);
    return { log, adv, count: counter.count };
}
const pointsOf = (log) => {
    const pts = [];
    for (const c of log) {
        if (['moveTo', 'lineTo'].includes(c[0])) pts.push([c[1], c[2]]);
        else if (c[0] === 'quadraticCurveTo') pts.push([c[1], c[2]], [c[3], c[4]]);
        else if (c[0] === 'bezierCurveTo') pts.push([c[1], c[2]], [c[3], c[4]], [c[5], c[6]]);
        else if (c[0] === 'arc') pts.push([c[1], c[2]]);
    }
    return pts;
};
const strokeCalls = (log) => log.filter((c) => ['stroke', 'fill', 'fillText'].includes(c[0])).length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. Zero-width marks, one counter increment per cluster
const x = run(mod, 'x');
for (const w of ['x̂', 'x̄', 'ẋ', 'x⃗', 'x̃', 'x̌']) {
    const r = run(mod, w);
    assert.equal(r.adv, x.adv, `advance of ${JSON.stringify(w)}`);
    assert.equal(r.count, x.count, `counter of ${JSON.stringify(w)}`);
    assert.ok(strokeCalls(r.log) > strokeCalls(x.log), `extra strokes for ${JSON.stringify(w)}`);
    const extra = pointsOf(r.log).filter((p) => p[1] < BASE_Y - 0.42 * FS);
    assert.ok(extra.length > 0, `mark above x-height for ${JSON.stringify(w)}`);
}
// tall base raises mark
const lo = pointsOf(run(mod, 'x̂').log).map((p) => p[1]).reduce((a, b) => Math.min(a, b), 1e9);
const hi = pointsOf(run(mod, 'X̂').log).map((p) => p[1]).reduce((a, b) => Math.min(a, b), 1e9);
assert.ok(hi < lo - 5, 'capital raises the mark');
// below marks sit below baseline
const below = pointsOf(run(mod, 'ç').log).filter((p) => p[1] > BASE_Y);
assert.ok(below.length > 0, 'cedilla below baseline');
// stacked marks go higher than a single one
const one = pointsOf(run(mod, 'â').log).map((p) => p[1]).reduce((a, b) => Math.min(a, b), 1e9);
const two = pointsOf(run(mod, 'ấ').log).map((p) => p[1]).reduce((a, b) => Math.min(a, b), 1e9);
assert.ok(two < one, 'stacked marks rise');
// generic fallback mark never throws and draws text
assert.ok(run(mod, 'a͠ͅ').log.length > 0);

// 2. Precomposed == decomposed
for (const [pre, dec] of [['é', 'é'], ['ñ', 'ñ'], ['ü', 'ü'], ['Å', 'Å'], ['ç', 'ç']]) {
    const a = run(mod, `a${pre}b`), b = run(mod, `a${dec}b`);
    assert.ok(same(a.log, b.log), `precomposed equals decomposed: ${dec}`);
    assert.equal(a.count, b.count);
}
// non-ASCII bases untouched by NFD: marks still drawn for rho + hat
const rho = run(mod, 'ρ̂');
assert.equal(rho.adv, run(mod, 'ρ').adv);

// 3. Astral characters count once
const astral = run(mod, '\u{1F600}');
assert.equal(astral.count, 2, 'astral counts once');
assert.equal(run(mod, 'a\u{1D465}b').count, 4);

// 4. Never throws on odd input
for (const w of ['́', '́́', 'a‍', '', ' ', 'î', 'j̇']) run(mod, w);

// 5. inspect mode keeps working
const insp = run(mod, 'x̂y', { ...opts, inspectVariance: true });
assert.ok(insp.log.length > 0, 'inspect option accepted (inspector boxes need the DOM sprite path)');

// 6. Plain ASCII identical to the original implementation
const origPath = process.env.GLYPH_ORIG || '/tmp/claude-0/s/494572676105/scratchpad/rich/glyph_orig.mjs';
if (fs.existsSync(origPath)) {
    const orig = await import(pathToFileURL(origPath).href);
    for (const w of ['hello', 'Handwriting', 'a', 'tft', 'ee ll oo ss', 'x=y+2', 'the quick brown fox 0123', 'i', 'jig', 'ρ', '→']) {
        // reset the anti-repeat state in both modules identically by rendering a neutral char first
        orig.drawHandwrittenWord(makeCtx([]), 'q', 0, 0, FS, { count: 1 }, opts);
        mod.drawHandwrittenWord(makeCtx([]), 'q', 0, 0, FS, { count: 1 }, opts);
        const a = run(orig, w), b = run(mod, w);
        assert.ok(same(a.log, b.log), `baseline draw calls identical for ${w}`);
        assert.equal(a.adv, b.adv);
        assert.equal(a.count, b.count);
    }
} else {
    console.log('(baseline module not found, skipping baseline comparison)');
}

console.log('verify-glyph-marks OK');
