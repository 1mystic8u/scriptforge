// Pure-pipeline checks for the Image Tracer (no DOM). Run: node scripts/verify-tracer.mjs
import { traceImage, simplifyPolylineRDP, detectMode } from '../src/pipeline/tracer.js';
import { encodeTrace, decodeTrace, makeTraceTag } from '../src/pipeline/traceCodec.js';

let failures = 0;
const ok = (c, m) => { if (!c) { failures++; console.error('FAIL: ' + m); } else console.log('  ok: ' + m); };

function canvas(w, h, bg = 255) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = bg; data[i * 4 + 3] = 255; }
    return { data, width: w, height: h };
}
function disc(img, cx, cy, r, v) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) { const i = (y * img.width + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; }
    }
}
function line(img, x0, y0, x1, y1, th = 3, v = 20) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let k = 0; k <= n; k++) disc(img, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, th / 2, v);
}
function circle(img, cx, cy, r, th = 3, v = 20) {
    const n = Math.ceil(2 * Math.PI * r * 2);
    for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n; disc(img, cx + r * Math.cos(a), cy + r * Math.sin(a), th / 2, v); }
}
let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;

// 1. line art: circle + line + "text" zigzags
const art = canvas(600, 400);
circle(art, 150, 200, 90);
line(art, 300, 60, 560, 340, 4);
for (let k = 0; k < 6; k++) { // letter-like zigzags
    const x = 320 + k * 40;
    line(art, x, 330, x + 12, 290, 3); line(art, x + 12, 290, x + 24, 330, 3);
}
let t = Date.now();
const r1 = traceImage(art, { mode: 'line' });
console.log(`line art: ${r1.stats.strokes} strokes, ${r1.stats.points} pts, ${Date.now() - t} ms, mode=${r1.mode}`);
ok(r1.stats.strokes >= 3 && r1.stats.strokes <= 30, 'line art stroke count is sensible');
const scale = r1.width / 600;
const circ = r1.strokes.find((s) => {
    const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs);
    return w > 150 * scale && w < 210 * scale && Math.max(...ys) - Math.min(...ys) > 150 * scale;
});
ok(!!circ, 'circle traces as one path spanning the circle');
ok(circ && circ.closed, 'circle path is closed');
ok(r1.strokes.every((s) => s.pts.length <= 400), 'no absurdly long point lists');
ok(r1.strokes.every((s) => s.pts.every((p) => p[0] >= 0 && p[1] >= 0 && p[0] <= r1.width && p[1] <= r1.height)), 'points inside the grid');
ok(detectMode(new Float32Array(100).fill(250), 10, 10).mode === 'line', 'detectMode: flat page is line');
ok(traceImage(art, {}).mode === 'line', 'auto mode picks line art for drawings');

// rectangle keeps its corners: a few straight strokes, not one rounded blob
const rect = canvas(600, 400);
line(rect, 100, 100, 400, 100, 4); line(rect, 400, 100, 400, 300, 4); line(rect, 400, 300, 100, 300, 4); line(rect, 100, 300, 100, 100, 4);
const rr = traceImage(rect, { mode: 'line' });
ok(rr.stats.strokes >= 3 && rr.stats.strokes <= 5 && rr.stats.points <= 24, `rectangle -> ${rr.stats.strokes} straight strokes, ${rr.stats.points} pts`);

// 2. specks dropped
const speck = canvas(600, 400);
circle(speck, 300, 200, 80);
for (let k = 0; k < 120; k++) disc(speck, rnd() * 580 + 10, rnd() * 380 + 10, 1, 40);
const r2 = traceImage(speck, { mode: 'line' });
ok(r2.stats.strokes <= 4, `noise specks dropped (${r2.stats.strokes} strokes)`);

// 3. noisy gradient-lit photo of paper
const paper = canvas(600, 400);
for (let y = 0; y < 400; y++) for (let x = 0; x < 600; x++) {
    const light = 0.55 + 0.45 * (x / 600) * (0.6 + 0.4 * (1 - y / 400));
    const i = (y * 600 + x) * 4;
    const v = Math.max(0, Math.min(255, 235 * light + gauss() * 6));
    paper.data[i] = paper.data[i + 1] = paper.data[i + 2] = v;
}
const blank = traceImage(paper, {});
ok(blank.stats.strokes === 0, `gradient paper alone yields no strokes (${blank.stats.strokes})`);
// draw the circle with lighting applied
const lit = canvas(600, 400);
circle(lit, 300, 200, 90, 4, 0);
for (let y = 0; y < 400; y++) for (let x = 0; x < 600; x++) {
    const light = 0.55 + 0.45 * (x / 600) * (0.6 + 0.4 * (1 - y / 400));
    const i = (y * 600 + x) * 4;
    const v = Math.max(0, Math.min(255, (lit.data[i] < 128 ? 40 : 235) * light + gauss() * 6));
    lit.data[i] = lit.data[i + 1] = lit.data[i + 2] = v;
}
const r3 = traceImage(lit, {});
console.log(`lit photo: ${r3.stats.strokes} strokes, mode=${r3.mode}`);
ok(r3.stats.strokes >= 1 && r3.stats.strokes <= 6, 'uneven lighting + noise: circle still found, no background strokes');
ok(r3.strokes.some((s) => s.closed || s.pts.length > 8), 'lit circle is a long path');

// 4. photo mode on a smooth gradient with a soft disc
const photo = canvas(500, 400);
for (let y = 0; y < 400; y++) for (let x = 0; x < 500; x++) {
    const d = Math.hypot(x - 250, y - 200);
    const v = 60 + x * 0.2 + (d < 110 ? 90 * (1 - d / 220) : 0) + gauss() * 3;
    const i = (y * 500 + x) * 4; photo.data[i] = photo.data[i + 1] = photo.data[i + 2] = Math.max(0, Math.min(255, v));
}
const r4 = traceImage(photo, { mode: 'photo' });
ok(r4.stats.strokes >= 1, `photo edge mode finds edges (${r4.stats.strokes})`);
ok(r4.stats.points <= 2200, 'photo mode within default point budget');

// 5. budget
const busy = canvas(700, 500);
for (let k = 0; k < 160; k++) circle(busy, 60 + rnd() * 580, 60 + rnd() * 380, 8 + rnd() * 30, 2);
const r5 = traceImage(busy, { mode: 'line', maxPoints: 600 });
ok(r5.stats.points <= 600, `point budget respected (${r5.stats.points} <= 600)`);

// 6. edge cases
const e0 = traceImage(canvas(300, 200), {});
ok(e0.stats.strokes === 0, 'empty white image -> no strokes');
const e1 = traceImage(canvas(1, 1), {});
ok(e1.stats.strokes === 0 && e1.width >= 1, '1x1 image does not throw');
ok(traceImage(null, {}).stats.strokes === 0, 'null image is safe');
ok(traceImage({ data: new Uint8ClampedArray(3), width: 10, height: 10 }, {}).stats.strokes >= 0, 'short buffer is safe');
const big = canvas(3000, 2000);
circle(big, 1500, 1000, 600, 14);
t = Date.now();
const r6 = traceImage(big, { mode: 'line' });
const ms = Date.now() - t;
console.log(`huge 3000x2000: ${r6.stats.strokes} strokes, ${ms} ms, grid ${r6.width}x${r6.height}`);
ok(r6.width <= 720 && r6.stats.strokes >= 1, 'huge image is downscaled and traced');
ok(ms < 15000, 'huge image runtime reasonable');

// 7. fill
const blob = canvas(500, 300);
disc(blob, 150, 150, 70, 10);
line(blob, 260, 40, 460, 260, 3);
const r7 = traceImage(blob, { mode: 'line', fill: true });
ok(r7.strokes.some((s) => s.fill), 'fill option emits hachure strokes for dark areas');
const r7b = traceImage(blob, { mode: 'line', fill: false });
ok(!r7b.strokes.some((s) => s.fill), 'no hachure when fill is off');

// 8. invert
const inv = canvas(400, 300, 20);
circle(inv, 200, 150, 80, 4, 240);
ok(traceImage(inv, { mode: 'line', invert: true }).stats.strokes >= 1, 'invert traces light-on-dark');

// 9. codec round trip
const enc = encodeTrace(r1);
const dec = decodeTrace(enc);
ok(dec && dec.strokes.length === r1.strokes.length, 'codec round-trips stroke count');
ok(dec && dec.strokes.every((s, i) => s.pts.length === r1.strokes[i].pts.length && s.pts.every((p, j) => p[0] === r1.strokes[i].pts[j][0] && p[1] === r1.strokes[i].pts[j][1])), 'codec round-trips exact points');
ok(/^[A-Za-z0-9_-]+$/.test(enc), 'encoded trace is delimiter-safe');
ok(makeTraceTag(r1, 'a | b ] c').startsWith('[DIAGRAM: custom_image | trace='), 'tag format');
ok(!/\|[^|]*\|[^|]*\|/.test(makeTraceTag(r1, 'a | b ] c')), 'label cannot add extra delimiters');
ok(decodeTrace('garbage!') === null && decodeTrace('') === null && decodeTrace('1AA') === null, 'bad codes decode to null');
console.log(`  encoded size: ${enc.length} chars for ${r1.stats.points} pts`);
ok(simplifyPolylineRDP([[0, 0], [5, 0.2], [10, 0]], 1).length === 2, 'RDP collapses near-straight lines');

if (failures) { console.error(`verify-tracer: ${failures} failure(s)`); process.exit(1); }
console.log('verify-tracer OK');
