#!/usr/bin/env node
/** Verifier for src/render/diagrams/mermaidGraphs.js (erDiagram, mindmap, gitGraph). */
const noop = () => {};
if (typeof globalThis.document === 'undefined') {
    const mk = () => ({ style: {}, getContext: () => new Proxy({ measureText: () => ({ width: 0 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }) }, { get: (t, p) => (p in t ? t[p] : noop) }), width: 0, height: 0, toDataURL: () => '', addEventListener: noop });
    globalThis.document = { createElement: mk, createElementNS: mk, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, body: mk(), documentElement: mk() };
    if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
}
const { planMermaidGraph } = await import('../src/render/diagrams/mermaidGraphs.js');
const { INK_PROFILES } = await import('../src/core/config.js');

let failed = 0;
const ok = (c, msg) => { if (!c) { failed++; console.error('  [FAIL]', msg); } };

function mocks() {
    const m = { a: 1, d: 1, e: 0, f: 0 };
    const stack = [];
    const rec = { pts: [], bad: false, n: 0 };
    const tp = (x, y) => [x * m.a + m.e, y * m.d + m.f];
    const add = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) rec.pts.push(tp(x, y)); else rec.bad = true; rec.n++; };
    const base = {
        font: '', measureText: (t) => ({ width: String(t).length * 0.5 * 16, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 3 }),
        save: () => stack.push({ ...m }), restore: () => Object.assign(m, stack.pop() || {}),
        translate: (x, y) => { m.e += x * m.a; m.f += y * m.d; }, scale: (sx, sy) => { m.a *= sx; m.d *= sy; },
        moveTo: add, lineTo: add, quadraticCurveTo: (a, b, x, y) => add(x, y), bezierCurveTo: (a, b, c, d, x, y) => add(x, y),
        fillText: (t, x, y) => add(x, y), arc: (x, y) => add(x, y), getImageData: () => ({ data: new Uint8ClampedArray(4) })
    };
    const ctx = new Proxy(base, { get: (t, p) => (p in t ? t[p] : (typeof p === 'symbol' || p === 'then' ? undefined : noop)), set: (t, p, v) => { t[p] = v; return true; } });
    const P = (arr) => (arr || []).forEach((p) => (Array.isArray(p) ? add(p[0], p[1]) : add(p.x, p.y)));
    const rc = {
        line: (a, b, c, d) => { add(a, b); add(c, d); }, linearPath: P, curve: P, polygon: P,
        rectangle: (x, y, w, h) => { add(x, y); add(x + w, y + h); },
        circle: (x, y, d) => { add(x - d / 2, y - d / 2); add(x + d / 2, y + d / 2); },
        ellipse: (x, y, w, h) => { add(x - w / 2, y - h / 2); add(x + w / 2, y + h / 2); },
        arc: (x, y, w, h) => { add(x - w / 2, y - h / 2); add(x + w / 2, y + h / 2); }
    };
    return { ctx, rc, rec };
}

const ink = { ...INK_PROFILES.ballpoint_blue };
const roughOpts = { stroke: ink.color, strokeWidth: 1.6, roughness: 0.6, bowing: 0.5, seed: 1 };
const opts = { fontFamily: 'Caveat', inkKey: 'ballpoint_blue', diagRoughness: 0.6, singlePassStroke: true, handSeed: 4219, baseFontSize: 22 };

const ER = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : contains
  PRODUCT |o--o| SUPPLIER : "sourced from"
  PRODUCT }o--|{ CATEGORY : in
  CUSTOMER }|..|| ADDRESS : "lives at"
  EMPLOYEE o|--o{ EMPLOYEE : manages
  CUSTOMER {
    string name PK "full name"
    int id FK
    string email UK
  }
  ORDER {
    int id PK
    date placed
  }
  PRODUCT { }`;
const MM = `mindmap
  root((Machine Learning))
    Supervised
      Regression
        Linear $y=ax+b$
        Ridge
      Classification
        SVM
        Trees
    Unsupervised
      Clustering
      ::icon(fa fa-book)
      PCA
    id[Deep Learning]
      CNN
      RNN
      id2(Transformers)
    Evaluation))Metrics((
      :::urgent
      Loss
    Misc)cloud(
    Hex{{Hexagon}}`;
const GIT = `gitGraph
  commit id: "init"
  commit tag: "v0.1"
  branch develop order: 2
  checkout develop
  commit id: "feat-a"
  commit type: HIGHLIGHT
  branch feature/x
  commit
  commit type: REVERSE id: "oops"
  checkout develop
  merge feature/x id: "m1" tag: "merged"
  checkout main
  cherry-pick id: "feat-a"
  commit
  merge develop tag: "v1.0"
  commit`;
const cases = [
    ['er', ER, true], ['mindmap', MM, true], ['git', GIT, true],
    ['git TB', GIT.replace('gitGraph', 'gitGraph TB:'), true],
    ['er-malformed', 'erDiagram\n A ||--o{\n {{{ }}} \n B { string', true],
    ['mm-malformed', 'mindmap\n  ((((\n\t))))\n   x', true],
    ['git-malformed', 'gitGraph\n merge nothing\n checkout zz\n cherry-pick', true],
    ['er-empty', 'erDiagram', true], ['mm-empty', 'mindmap', true], ['git-empty', 'gitGraph', true],
    ['front', '---\ntitle: t\n---\n%% c\n%%{init: {}}%%\n\nmindmap\n  r\n    a', true],
    ['flow', 'flowchart TD\n A-->B', false], ['empty', '', false], ['pie', 'pie\n "a": 1', false]
];
let n = 0;
for (const W of [300, 680]) {
    for (const [name, src, expect] of cases) {
        const label = `${name}@${W}`;
        let plan;
        try { plan = planMermaidGraph(src, W, opts); } catch (e) { ok(false, `${label}: plan threw ${e.stack}`); continue; }
        if (!expect) { ok(plan === null, `${label}: expected null`); continue; }
        ok(plan && Number.isFinite(plan.height) && plan.height > 0, `${label}: finite height`);
        if (!plan) continue;
        const X = 40; const Y = 30;
        const { ctx, rc, rec } = mocks();
        try { plan.draw(ctx, rc, X, Y, { count: 1 }, opts, ink, roughOpts); } catch (e) { ok(false, `${label}: draw threw ${e.stack}`); continue; }
        try { plan.draw(ctx, null, X, Y, { count: 1 }, opts, ink, roughOpts); } catch (e) { ok(false, `${label}: draw (rc null) threw ${e.stack}`); }
        ok(!rec.bad, `${label}: no NaN`);
        ok(rec.pts.length > 0, `${label}: drew something`);
        const out = rec.pts.filter(([px, py]) => px < X - 2 || px > X + W + 2 || py < Y - 2 || py > Y + plan.height + 4);
        ok(out.length === 0, `${label}: ${out.length} coords outside box e.g. ${JSON.stringify(out[0])} (h=${plan.height.toFixed(0)})`);
        n++;
    }
}
if (failed) { console.error(`verify-mermaid-graphs FAILED (${failed})`); process.exit(1); }
console.log(`checked ${n} renders`);
console.log('verify-mermaid-graphs OK');
