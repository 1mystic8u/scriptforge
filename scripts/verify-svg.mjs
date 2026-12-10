#!/usr/bin/env node
/**
 * SVG adapter verifier: `node scripts/verify-svg.mjs`
 * Extracts <svg> figures from a fixture (or built-in samples), renders them with a recording mock rc/ctx.
 * Optional: FIXTURE=/path/to/fixture.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const noop = () => {};
if (typeof globalThis.document === 'undefined') {
    const ctx2d = new Proxy({ font: '16px sans-serif', measureText: () => ({ width: 0 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(0, (w * h * 4) | 0)) }) }, {
        get(t, p) { if (typeof p === 'symbol' || p === 'then') return undefined; return p in t ? t[p] : noop; },
        set(t, p, v) { t[p] = v; return true; }
    });
    const mk = (tag) => (String(tag).toLowerCase() === 'canvas'
        ? { width: 0, height: 0, style: {}, getContext: () => ctx2d, toDataURL: () => '', addEventListener: noop }
        : { tagName: tag, style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, appendChild: noop, setAttribute: noop, getAttribute: () => null, addEventListener: noop });
    globalThis.document = { createElement: mk, createElementNS: (n, t) => mk(t), createTextNode: (t) => ({ textContent: t }), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, body: mk('body'), documentElement: mk('html') };
    if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
    if (typeof globalThis.navigator === 'undefined') globalThis.navigator = { userAgent: 'node' };
    if (typeof globalThis.requestAnimationFrame !== 'function') globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(path.resolve(__dirname, '../src/render/diagrams/svgAdapter.js'));
const { renderSvgDiagram, estimateSvgHeight, parseSvgPath } = mod;
const style = await import(path.resolve(__dirname, '../src/render/diagrams/svgStyle.js'));

let failed = 0;
const check = (c, m) => { if (c) console.log('  [PASS] ' + m); else { failed++; console.error('  [FAIL] ' + m); } };

const SAMPLES = [
    `<svg viewBox="0 0 200 100" width="200"><style>.b{fill:#3b82f6;stroke:#1d4ed8;stroke-width:2} text{font-size:14px}</style>
<defs><g id="dot"><circle r="3" fill="red"/></g></defs>
<!-- comment --><rect class="b" x="10" y="10" width="60" height="40" rx="6"/>
<g transform="translate(100,50) rotate(30) scale(1.2)"><ellipse rx="20" ry="10" fill="none" stroke="green" stroke-dasharray="4 2"/><use href="#dot" x="5" y="5"/></g>
<path d="M10 80 q20 -30 40 0 t40 0 a10 10 0 0 1 20 0 s10 10 20 0 h10 v-5 z" fill="none" stroke="black" marker-end="url(#a)"/>
<polyline points="0,0 10,10 20,0" stroke="#333" fill="none"/>
<text x="100" y="20" text-anchor="middle">a &lt; b &#8594; <tspan font-weight="bold" dx="2">x&#770; $\\rho$</tspan></text>
<text x="10" y="95"><![CDATA[CDATA text]]></text></svg>`,
    `<svg width="120" height="60"><line x1='0' y1='0' x2='120' y2='60' stroke='red'/><title>ignored</title><animate attributeName="x"/></svg>`,
    `<svg viewBox="0 0 10 10"></svg>`,
    `<svg viewBox="0 0 100 50"><path d="M0 0 L ??? bad"/><rect width="-5" height="2"/></svg>`
];

let fixture = process.env.FIXTURE || new URL('./qa/fixtures/rich-note.md', import.meta.url).pathname;
const figs = [];
if (fs.existsSync(fixture)) {
    const txt = fs.readFileSync(fixture, 'utf8');
    for (const m of txt.matchAll(/<div class="fig"[^>]*>\s*(<svg[\s\S]*?<\/svg>)\s*(?:<p class="fig-cap">([\s\S]*?)<\/p>)?\s*<\/div>/g)) {
        figs.push({ svg: m[1].replace(/\s*\n\s*/g, ' '), caption: m[2] ? encodeURIComponent(m[2].replace(/<[^>]+>/g, '')) : '' });
    }
    check(figs.length > 0, `extracted ${figs.length} fixture figure(s)`);
}
for (const s of SAMPLES) figs.push({ svg: s.replace(/\s*\n\s*/g, ' '), caption: encodeURIComponent('Caption with | pipes & stuff, long enough to wrap onto a second line when narrow') });

const W = 600;
for (let i = 0; i < figs.length; i++) {
    const f = figs[i];
    console.log(`figure ${i}`);
    const calls = { rect: 0, line: 0, polygon: 0, path: 0, circle: 0, ellipse: 0, linearPath: 0, curve: 0, bad: 0, out: 0 };
    const chk = (pts) => { for (const p of pts) { if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) calls.bad++; else if (p[0] < -5 || p[0] > W + 60) calls.out++; } };
    const rc = {
        rectangle: (x, y, w, h) => { calls.rect++; chk([[x, y], [x + w, y + h]]); },
        line: (a, b, c, d) => { calls.line++; chk([[a, b], [c, d]]); },
        polygon: (pts) => { calls.polygon++; chk(pts); },
        linearPath: (pts) => { calls.linearPath++; chk(pts); },
        curve: (pts) => { calls.curve++; chk(pts); },
        path: (d) => { calls.path++; if (/NaN|undefined|Infinity/.test(d)) calls.bad++; },
        circle: (x, y, d) => { calls.circle++; chk([[x, y]]); if (!(d >= 0)) calls.bad++; },
        ellipse: (x, y, w, h) => { calls.ellipse++; chk([[x, y]]); if (!(w >= 0 && h >= 0)) calls.bad++; }
    };
    const ink = { color: '#1b3b8c', secondary: '#2952b3', accent: '#b91c1c', alpha: 0.94, widthScale: 1 };
    const params = { rawSvg: f.svg, caption: f.caption };
    const est = estimateSvgHeight(params, W, {});
    let h, threw = false;
    try { h = renderSvgDiagram(document.createElement('canvas').getContext('2d'), rc, params, 20, 10, W, { count: 1 }, {}, ink, { roughness: 0.6, strokeWidth: 1.5 }); } catch (e) { threw = true; console.error(e); }
    check(!threw, 'no throw');
    check(Number.isFinite(h) && h > 10, `height finite (${h})`);
    check(h === est, `estimate matches render (${est} vs ${h})`);
    check(calls.bad === 0, 'all coordinates finite');
    check(calls.out === 0, 'coordinates within width');
    console.log('  calls', JSON.stringify(calls));
    if (i === 0 && fs.existsSync(fixture)) check(calls.rect >= 4 || calls.path >= 4, 'fixture figure draws boxes');
}

// parser unit checks
const sub = parseSvgPath('M0,0 L10,0 10,10 z m5 5 h5 v5 M1.5.5-2-3');
check(sub.length === 3 && sub[0].closed, 'path: implicit lineto, z, relative m after z');
const arcs = parseSvgPath('M0 0a5 5 0 1110 0');
check(arcs[0].pts.length > 4 && Math.abs(arcs[0].pts.at(-1)[0] - 10) < 1e-6, 'path: compact arc flags');
check(style.parseColor('rgb(10,20,30)').g === 20 && style.parseColor('#abc').r === 170, 'colour parsing');
const m = style.mmul(style.parseTransform('translate(10 20)'), style.parseTransform('scale(2)'));
check(m[0] === 2 && m[4] === 10 && style.mapPoint(m, 1, 1)[0] === 12, 'transform composition');
check(estimateSvgHeight({}, 500) === 42 && estimateSvgHeight({ rawSvg: 'garbage<svg' }, 500) > 0, 'estimate on junk is sane');

if (failed) { console.error(`verify-svg FAILED (${failed})`); process.exit(1); }
console.log('verify-svg OK');
