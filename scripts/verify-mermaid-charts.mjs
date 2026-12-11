#!/usr/bin/env node
/** Verifier for src/render/diagrams/mermaidCharts.js (gantt, journey, timeline). */
const noop = () => {};
if (typeof globalThis.document === 'undefined') {
    const mk = () => ({ style: {}, getContext: () => new Proxy({ measureText: () => ({ width: 0 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }) }, { get: (t, p) => (p in t ? t[p] : noop) }), width: 0, height: 0, toDataURL: () => '', addEventListener: noop });
    globalThis.document = { createElement: mk, createElementNS: mk, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, body: mk(), documentElement: mk() };
    if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
}
const { planMermaidChart } = await import('../src/render/diagrams/mermaidCharts.js');
const { INK_PROFILES } = await import('../src/core/config.js');
let failed = 0;
let passed = 0;
const ok = (c, msg) => { if (c) passed++; else { failed++; console.error('  [FAIL]', msg); } };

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

const tasks15 = Array.from({ length: 15 }, (_, i) => `    Task number ${i + 1} with a longer name :${i % 5 === 0 ? 'crit, ' : i % 4 === 1 ? 'done, ' : i % 4 === 2 ? 'active, ' : ''}t${i + 1}, ${i === 0 ? '2024-01-01, 5d' : `after t${i}, ${3 + (i % 4)}d`}`);
const gantt15 = ['gantt', '  title Big plan $\\alpha$', '  dateFormat YYYY-MM-DD', '  axisFormat %b %d', ...tasks15.slice(0, 7).map((s, i) => (i === 0 ? '  section Phase A\n' : '') + s), '  section Phase B', ...tasks15.slice(7), '  Launch :milestone, m1, after t15, 0d'].join('\n');

const cases = {
    gantt15,
    ganttBasic: 'gantt\n title T\n dateFormat YYYY-MM-DD\n section S1\n A task :a1, 2024-01-01, 30d\n Another :after a1, 20d\n section S2\n Third :crit, active, 2024-02-10, 12d\n Done :done, 2024-01-05, 2024-01-20\n Mile :milestone, 2024-03-01, 0d',
    ganttNum: 'gantt\n dateFormat x\n A :0, 10\n B :a, 5, 20\n C :after a, 7',
    ganttFront: '---\ntitle: x\n---\n%% c\n%%{init: {}}%%\ngantt\n A :2024-01-01, 3d',
    journey: 'journey\n title My working day\n section Go to work\n Make tea: 5: Me\n Go upstairs: 3: Me\n Do work: 1: Me, Cat\n section Go home\n Go downstairs: 5: Me\n Sit down: 5: Me\n section Relax\n Watch TV with a very long task title: 4: Me, Cat, Dog\n Sleep: 2: Me\n More: 3: Me\n Even more: 4: Cat',
    timeline10: 'timeline\n title History\n section Early\n 2002 : LinkedIn\n 2004 : Facebook : Google\n 2005 : YouTube\n section Mid\n 2006 : Twitter\n 2007 : iPhone\n : Kindle\n 2008 : Dropbox\n 2009 : WhatsApp\n 2010 : Instagram : $E=mc^2$ pinterest\n 2011 : Snapchat',
    timeline4: 'timeline\n title Short\n Past : a : b\n Now : c\n Soon : d : e : f\n Later : g',
    malformed: 'gantt\n :::\n section\n x : , , ,\n y : crit\n z :after nope, 3q\n w :2024-13-45, 1d',
    malformedJ: 'journey\n Task: abc\n :\n section\n Foo: 9: A,,',
    malformedT: 'timeline\n : orphan\n section\n :\n a : b : : c',
    emptyG: 'gantt', emptyJ: 'journey\n title x', emptyT: 'timeline'
};
const nulls = ['flowchart TD\n A-->B', 'pie\n "a": 1', '', '   \n%% only comment', 'sequenceDiagram\n A->>B: hi', null, undefined];

for (const [name, src] of Object.entries(cases)) {
    for (const width of [300, 680]) {
        const label = `${name}@${width}`;
        let plan;
        try { plan = planMermaidChart(src, width, opts); } catch (e) { ok(false, `${label}: plan threw ${e && e.stack}`); continue; }
        ok(plan && Number.isFinite(plan.height) && plan.height > 0 && typeof plan.draw === 'function', `${label}: plan valid`);
        if (!plan) continue;
        for (const rcMode of ['rc', 'norc']) {
            const X = 40; const Y = 30;
            const { ctx, rc, rec } = makeMocks(X, X + width);
            try { plan.draw(ctx, rcMode === 'rc' ? rc : null, X, Y, { count: 1 }, opts, ink, roughOpts); } catch (e) { ok(false, `${label}/${rcMode}: draw threw ${e && e.stack}`); continue; }
            ok(!rec.bad, `${label}/${rcMode}: no NaN coords`);
            if (rcMode === 'rc') {
                const tol = 1.5;
                const out = rec.pts.filter(([px, py]) => px < X - tol || px > X + width + tol || py < Y - tol || py > Y + plan.height + tol);
                ok(out.length === 0, `${label}: ${out.length} rough coords outside e.g. ${JSON.stringify(out[0])} (x ${X}..${X + width}, y ${Y}..${Y + plan.height})`);
                const oc = rec.ctxPts.filter(([px, py]) => px < X - 6 || px > X + width + 8 || py < Y - 10 || py > Y + plan.height + 10);
                ok(oc.length / Math.max(1, rec.ctxPts.length) < 0.05, `${label}: ${oc.length}/${rec.ctxPts.length} glyph points outside e.g. ${JSON.stringify(oc[0])}`);
            }
        }
    }
}
for (const s of nulls) ok(planMermaidChart(s, 600, opts) === null, `null for ${JSON.stringify(s)}`);
ok(planMermaidChart('gantt\n A :2024-01-01, 3d', 600, null) !== null, 'null opts ok');

if (failed) { console.error(`verify-mermaid-charts FAILED (${failed} failed, ${passed} passed)`); process.exit(1); }
console.log('verify-mermaid-charts OK');
