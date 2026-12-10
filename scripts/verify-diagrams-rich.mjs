#!/usr/bin/env node
/**
 * Verifier for the rich diagram renderers: mdtable, code block, mermaid.
 * Run: node scripts/verify-diagrams-rich.mjs
 * Uses a recording mock ctx / rough canvas; checks no throw, finite heights,
 * estimate ~ used height, and that every rough coordinate stays inside the column.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const noop = () => {};
if (typeof globalThis.document === 'undefined') {
    const mk = () => ({ style: {}, getContext: () => new Proxy({ measureText: () => ({ width: 0 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }) }, { get: (t, p) => (p in t ? t[p] : noop) }), width: 0, height: 0, toDataURL: () => '', addEventListener: noop });
    globalThis.document = { createElement: mk, createElementNS: mk, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, body: mk(), documentElement: mk() };
    if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const warn = console.warn;
let warnings = 0;
console.warn = (...a) => { warnings++; warn(...a); };

const { renderMdTable, estimateMdTableHeight } = await import('../src/render/diagrams/mdtable.js');
const { renderCodeBlock, estimateCodeBlockHeight } = await import('../src/render/diagrams/codeblock.js');
const { renderMermaid, estimateMermaidHeight } = await import('../src/render/diagrams/mermaid.js');
const { INK_PROFILES } = await import('../src/core/config.js');

let failed = 0;
let passed = 0;
const ok = (c, msg) => { if (c) passed++; else { failed++; console.error('  [FAIL]', msg); } };

// ---------------------------------------------------------------------------
function makeMocks(x0, x1) {
    const m = { a: 1, d: 1, e: 0, f: 0 };
    const stack = [];
    const rec = { pts: [], ctxPts: [], calls: 0 };
    const tp = (x, y) => [x * m.a + m.e, y * m.d + m.f];
    const addR = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) rec.pts.push(tp(x, y)); else rec.bad = true; };
    const addC = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) rec.ctxPts.push(tp(x, y)); else rec.bad = true; };
    const base = {
        font: '', measureText: (t) => ({ width: String(t).length * 0.5 * 16, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 3 }),
        save: () => stack.push({ ...m }), restore: () => Object.assign(m, stack.pop() || {}),
        translate: (x, y) => { m.e += x * m.a; m.f += y * m.d; }, scale: (sx, sy) => { m.a *= sx; m.d *= sy; },
        moveTo: addC, lineTo: addC, quadraticCurveTo: (a, b, x, y) => addC(x, y), bezierCurveTo: (a, b, c, d, x, y) => addC(x, y),
        fillText: (t, x, y) => addC(x, y), arc: (x, y) => addC(x, y), getImageData: () => ({ data: new Uint8ClampedArray(4) })
    };
    const ctx = new Proxy(base, { get: (t, p) => (p in t ? t[p] : (typeof p === 'symbol' || p === 'then' ? undefined : (() => { rec.calls++; }))), set: (t, p, v) => { t[p] = v; return true; } });
    const P = (arr) => (arr || []).forEach((p) => (Array.isArray(p) ? addR(p[0], p[1]) : addR(p.x, p.y)));
    const rc = {
        line: (a, b, c, d) => { addR(a, b); addR(c, d); },
        linearPath: P, curve: P, polygon: P,
        rectangle: (x, y, w, h) => { addR(x, y); addR(x + w, y + h); },
        circle: (x, y, d) => { addR(x - d / 2, y - d / 2); addR(x + d / 2, y + d / 2); },
        ellipse: (x, y, w, h) => { addR(x - w / 2, y - h / 2); addR(x + w / 2, y + h / 2); },
        arc: (x, y, w, h) => { addR(x - w / 2, y - h / 2); addR(x + w / 2, y + h / 2); }
    };
    return { ctx, rc, rec };
}

const ink = { ...INK_PROFILES.ballpoint_blue };
const roughOpts = { stroke: ink.color, strokeWidth: 1.6, roughness: 0.6, bowing: 0.5, seed: 1 };
const opts = { fontFamily: 'Caveat', inkKey: 'ballpoint_blue', diagRoughness: 0.6, singlePassStroke: true, handSeed: 4219, baseFontSize: 22 };

function runCase(name, render, estimate, params, width = 680, { tolerance = 0.15, strictCoords = true } = {}) {
    const X = 40; const Y = 30;
    const { ctx, rc, rec } = makeMocks(X, X + width);
    let used;
    try {
        used = render(ctx, rc, params, X, Y, width, { count: 1 }, opts, ink, roughOpts);
    } catch (e) {
        ok(false, `${name}: render threw ${e && e.stack}`); return;
    }
    let est;
    try { est = estimate(params, width, opts); } catch (e) { ok(false, `${name}: estimate threw ${e}`); return; }
    ok(Number.isFinite(used) && used > 0, `${name}: finite used height (${used})`);
    ok(Number.isFinite(est) && est > 0, `${name}: finite estimate (${est})`);
    ok(!rec.bad, `${name}: no NaN coordinates`);
    ok(Math.abs(est - used) <= Math.max(6, tolerance * used), `${name}: estimate ${est.toFixed(1)} vs used ${used.toFixed(1)}`);
    const tol = 1.5;
    const outside = rec.pts.filter(([px, py]) => px < X - tol || px > X + width + tol || py < Y - tol || py > Y + used + 4);
    if (strictCoords) ok(outside.length === 0, `${name}: ${outside.length} rough coords outside box e.g. ${JSON.stringify(outside[0])} (box x ${X}..${X + width}, y ${Y}..${Y + used})`);
    const outC = rec.ctxPts.filter(([px, py]) => px < X - 10 || px > X + width + 14 || py < Y - 14 || py > Y + used + 14);
    ok(outC.length / Math.max(1, rec.ctxPts.length) < 0.10, `${name}: ${outC.length}/${rec.ctxPts.length} glyph points outside e.g. ${JSON.stringify(outC[0])}`);
    return { used, est, rec };
}

const enc = encodeURIComponent;
const table = (header, rows, align) => ({ data: enc(JSON.stringify({ header, align: align || header.map(() => null), rows })) });
const code = (lang, src) => ({ lang: enc(lang), src: enc(src) });
const mer = (src) => ({ src: enc(src) });

// ---- fixture
const fixture = fs.readFileSync(new URL('./qa/fixtures/rich-note.md', import.meta.url).pathname, 'utf8');
const lines = fixture.split('\n');
const tables = [];
for (let i = 0; i < lines.length; i++) {
    if (/^\|/.test(lines[i]) && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] || '')) {
        const cells = (l) => l.replace(/^\||\|\s*$/g, '').split('|').map((s) => s.trim());
        const header = cells(lines[i]);
        const align = cells(lines[i + 1]).map((s) => (/^:-+:$/.test(s) ? 'center' : /-:$/.test(s) ? 'right' : 'left'));
        const rows = [];
        let j = i + 2;
        while (j < lines.length && /^\|/.test(lines[j])) rows.push(cells(lines[j++]));
        tables.push({ header, align, rows });
        i = j;
    }
}
const fences = [];
for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^```(\w*)/);
    if (m) {
        const body = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
        fences.push({ lang: m[1], src: body.join('\n') });
    }
}
ok(tables.length >= 3, `fixture tables found (${tables.length})`);
ok(fences.filter((f) => f.lang === 'mermaid').length >= 2, 'fixture mermaid fences found');

console.log('mdtable');
tables.forEach((t, i) => runCase(`fixture table ${i}`, renderMdTable, estimateMdTableHeight, table(t.header, t.rows, t.align)));
runCase('table narrow 300px', renderMdTable, estimateMdTableHeight, table(tables[0].header, tables[0].rows, tables[0].align), 300);
runCase('table many columns', renderMdTable, estimateMdTableHeight, table(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], [['1', '2', '3', '4', '5', '6', '7', '**bold** x', '$x^2$'], ['✓', '✗', '`code`', '~~gone~~', '', '', '', '']], ['left', 'center', 'right']));
runCase('table empty', renderMdTable, estimateMdTableHeight, { data: enc('{}') });
runCase('table malformed', renderMdTable, estimateMdTableHeight, { data: '%E0%A4%A{' });
runCase('table no params', renderMdTable, estimateMdTableHeight, {});
runCase('table huge cell', renderMdTable, estimateMdTableHeight, table(['x', 'y'], [['$\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}$', 'supercalifragilisticexpialidocious_and_more_and_more_and_more_and_more']]), 320);

console.log('codeblock');
fences.filter((f) => f.lang !== 'mermaid').forEach((f, i) => runCase(`fixture code ${f.lang}`, renderCodeBlock, estimateCodeBlockHeight, code(f.lang, f.src)));
runCase('code empty', renderCodeBlock, estimateCodeBlockHeight, code('', ''));
runCase('code long line', renderCodeBlock, estimateCodeBlockHeight, code('js', `// ${'very long comment '.repeat(20)}\nconst s = "${'x'.repeat(200)}"; return 1;`), 400);
runCase('code unicode + tabs', renderCodeBlock, estimateCodeBlockHeight, code('python', 'def f():\n\treturn "héllo ✓ 日本語"  # done'));
runCase('code line numbers', renderCodeBlock, estimateCodeBlockHeight, { ...code('yaml', 'a: 1\nb:\n  - x # c\n'), ln: '1' });
runCase('code bad encoding', renderCodeBlock, estimateCodeBlockHeight, { lang: 'x', src: '100%' });

console.log('mermaid');
fences.filter((f) => f.lang === 'mermaid').forEach((f, i) => runCase(`fixture mermaid ${i}`, renderMermaid, estimateMermaidHeight, mer(f.src)));
const big = ['flowchart TD'];
for (let i = 0; i < 30; i++) { big.push(`  N${i}[Node ${i}] --> N${(i * 7 + 3) % 30}`); big.push(`  N${i} -->|e${i}| N${(i + 1) % 30}`); }
const M = [
    ['30-node graph', big.join('\n')],
    ['all shapes', `graph LR\n A[rect] --> B(round) --> C([stadium]) --> D[[sub]]\n D --> E[(db)] --> F((circle)) --> G{dia}\n G -->|yes| H{{hex}}\n G -- no --> I>flag]\n I --- J[/para/]\n J -.-> K\n K ==> L\n L --o M\n M --x N\n N <--> A`],
    ['subgraphs + chains + &', `flowchart TB\n subgraph one [First group]\n  a1 & a2 --> a3\n end\n subgraph two\n  b1 --> b2\n end\n a3 --> b1\n a3 -->|"quoted text"| b2\n classDef x fill:#fff\n style a1 fill:#f9f\n click a1 callback\n %% comment\n b2 --> a1`],
    ['br + math labels', `flowchart LR\n A["Line one<br>line two"] --> B[$x^2 + y^2$]\n B --> C[snake_case_name]\n C --> A`],
    ['long LR chain', `graph LR\n${Array.from({ length: 14 }, (_, i) => `  S${i}[Step number ${i}] --> S${i + 1}[Step number ${i + 1}]`).join('\n')}`],
    ['self loop + cycles', `flowchart TD\n A --> A\n A --> B\n B --> C\n C --> A\n B <--> C`],
    ['BT and RL', `flowchart BT\n A --> B --> C`],
    ['state', `stateDiagram-v2\n [*] --> Idle\n Idle --> Running : start\n Running --> Idle : stop\n Running --> [*]\n state Running {\n  [*] --> Inner\n  Inner --> [*]\n }\n state "Long name" as L\n L --> Idle\n note right of Idle : hi`],
    ['class', `classDiagram\n class Animal {\n  +String name\n  +eat() void\n }\n class Dog\n Animal <|-- Dog\n Animal *-- Leg : has\n Dog o-- Toy\n Dog --> Owner\n Dog ..> Food : eats\n Dog : +bark()`],
    ['sequence full', `sequenceDiagram\n autonumber\n actor U as User\n participant S as Server\n U->>+S: request $x$\n S-->>-U: response\n U-)S: async\n U-xS: lost\n S->>S: think\n Note right of S: remembers\n Note over U,S: both\n loop every minute\n  U->>S: ping\n  alt ok\n   S-->>U: pong\n  else fail\n   S--xU: nope\n  end\n end\n opt maybe\n  U->>X: new\n end\n activate S\n deactivate S`],
    ['pie', `pie showData title Pets\n "Dogs" : 386\n "Cats" : 85.5\n "Rats" : 15`],
    ['pie narrow', `pie\n "A very long label for narrow layout" : 3\n "B" : 2`, 260],
    ['unknown kind', `gantt\n title x\n section a\n t1 :a1, 2024-01-01, 3d`],
    ['empty', ''],
    ['garbage', `flowchart TD\n --> -->\n [[[ ]]]\n A --`],
    ['flowchart no nodes', `flowchart TD`],
    ['unicode', `flowchart LR\n A[日本語 ✓] --> B[Ünïcödé ✗]`],
    ['seq only participants', `sequenceDiagram\n participant A\n participant B`]
];
for (const [name, src, w] of M) runCase(`mermaid ${name}`, renderMermaid, estimateMermaidHeight, mer(src), w || 680);
runCase('mermaid narrow flow 240px', renderMermaid, estimateMermaidHeight, mer(M[1][1]), 240);
runCase('mermaid narrow seq 240px', renderMermaid, estimateMermaidHeight, mer(M[9][1]), 240);
runCase('mermaid no params', renderMermaid, estimateMermaidHeight, {});
runCase('mermaid bad encoding', renderMermaid, estimateMermaidHeight, { src: '100%' });

// null rc never throws
{
    const { ctx } = makeMocks(0, 100);
    let threw = false;
    try {
        renderMdTable(ctx, null, table(['a'], [['b']]), 0, 0, 300, { count: 1 }, opts, ink, roughOpts);
        renderCodeBlock(ctx, null, code('js', 'a=1'), 0, 0, 300, { count: 1 }, opts, ink, roughOpts);
        renderMermaid(ctx, null, mer('flowchart TD\n A-->B'), 0, 0, 300, { count: 1 }, opts, ink, roughOpts);
    } catch { threw = true; }
    ok(!threw, 'null rc does not throw');
}

console.warn = warn;
if (failed) { console.error(`\n${failed} failed, ${passed} passed (${warnings} warnings)`); process.exit(1); }
console.log(`\n${passed} checks passed (${warnings} warnings)`);
console.log('verify-diagrams-rich OK');
