/**
 * Hand-drawn Mermaid graph kinds that need their own layout: erDiagram, mindmap, gitGraph.
 *
 *   planMermaidGraph(src, width, opts) -> null | { height, draw(ctx, rc, x, y, counter, opts, ink, roughOpts) }
 *
 * Returns null when the first meaningful line is not one of the kinds above.
 * Layouts are computed in natural units, shrunk (font first, then a uniform
 * scale) so everything stays inside [x, x + width]. Never throws.
 */

import { rLine, rRect, rPolygon, rCircle, rEllipse, rCurve } from './primitives.js';
import {
    decodeParam, counterOf, baseFont, textWidth, drawText, drawRoundedBox, withInk, scaled
} from './codeblock.js';

const MAX_ENTITIES = 60;
const MAX_MM_NODES = 200;
const MAX_COMMITS = 300;

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

function cleanLabel(s) {
    let t = String(s ?? '').trim();
    if (t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"') t = t.slice(1, -1);
    if (t.length >= 2 && t[0] === '`' && t[t.length - 1] === '`') t = t.slice(1, -1);
    t = t.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(?:b|i|u|strong|em|span|small|p|div|code)[^>]*>/gi, '');
    t = t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
        .replace(/&#35;/g, '#').replace(/&amp;/g, '&');
    return t.split('\n').map((l) => l.trim()).join('\n').trim();
}

function unquote(s) {
    const t = String(s ?? '').trim();
    return t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"' ? t.slice(1, -1) : t;
}

function wrapLabel(text, fs, maxW) {
    const out = [];
    for (const para of String(text).split('\n')) {
        const words = para.split(/\s+/).filter(Boolean);
        if (!words.length) { out.push(''); continue; }
        let cur = '';
        for (const w of words) {
            const test = cur ? `${cur} ${w}` : w;
            if (cur && textWidth(test, fs) > maxW) { out.push(cur); cur = w; } else cur = test;
        }
        if (cur) out.push(cur);
    }
    return out.length ? out : [''];
}

function linesWidth(lines, fs) {
    let w = 0;
    for (const l of lines) w = Math.max(w, textWidth(l, fs));
    return w;
}

/** Like mermaid.js preprocess but keeps indentation (needed by mindmap). */
function preprocess(src) {
    let text = String(src ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
    text = `${text}\n`;
    text = text.replace(/^\s*---\n[\s\S]*?\n---\s*\n/, '');
    text = text.replace(/%%\{[\s\S]*?\}%%/g, '');
    const lines = [];
    for (const raw of text.split('\n')) {
        let l = raw;
        const ci = l.indexOf('%%');
        if (ci >= 0) l = l.slice(0, ci);
        l = l.replace(/\s+$/, '');
        if (l.trim()) lines.push(l);
    }
    return lines;
}

function detectKind(lines) {
    if (!lines.length) return null;
    const first = lines[0].trim();
    if (/^erDiagram\b/i.test(first)) return 'er';
    if (/^mindmap\b/i.test(first)) return 'mindmap';
    if (/^gitGraph\b/i.test(first)) return 'git';
    return null;
}

function inkEnv(ink, roughOpts, opts, c) {
    const i = ink || {};
    const main = i.color || '#1b3b8c';
    const sec = i.secondary || main;
    const acc = i.accent || main;
    const baseW = ((roughOpts && roughOpts.strokeWidth) || 1.6) * (i.widthScale || 1);
    const so = { ...(roughOpts || {}), stroke: (roughOpts && roughOpts.stroke) || main, strokeWidth: baseW };
    const o = opts || {};
    const cache = new Map();
    const textOpts = (col) => {
        if (!cache.has(col)) cache.set(col, withInk(o, i, col));
        return cache.get(col);
    };
    return {
        c, main, sec, acc, baseW, so, ink: i,
        S: (extra) => ({ ...so, seed: c.count++, ...extra }),
        pal: [main, acc, sec],
        /** draw text; align 'l' | 'c' | 'r' relative to x. baseY is the baseline. */
        T(ctx, rc, str, x, baseY, fs, col, align) {
            let sx = x;
            if (align === 'c' || align === 'r') {
                const tw = textWidth(str, fs);
                sx = align === 'c' ? x - tw / 2 : x - tw;
            }
            drawText(ctx, rc, str, sx, baseY, fs, c, textOpts(col || main));
        },
        /** bold = drawn twice with a small shift */
        TB(ctx, rc, str, x, baseY, fs, col, align) {
            const c0 = c.count;
            this.T(ctx, rc, str, x, baseY, fs, col, align);
            c.count = c0;
            this.T(ctx, rc, str, x + 0.6, baseY, fs, col, align);
        }
    };
}

function bezier(p0, p1, p2, p3, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        out.push([
            u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
            u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
        ]);
    }
    return out;
}

/** Wraps a natural-size layout (W x H) into a plan that fits `width`. */
function makePlan(W, H, width, drawAt) {
    const k = W > width && W > 0 ? width / W : 1;
    const height = H * k + 4;
    return {
        height,
        draw(ctx, rc, x, y, counter, opts, ink, roughOpts) {
            try {
                const c = counterOf(counter);
                const env = inkEnv(ink, roughOpts, opts, c);
                scaled(ctx, x, y, k, (isScaled) => {
                    const avail = isScaled ? width / k : width;
                    const ox = (isScaled ? 0 : x) + Math.max(0, (avail - W) / 2);
                    const oy = isScaled ? 0 : y;
                    drawAt(ctx, rc, ox, oy, env);
                });
            } catch (err) {
                console.warn('[mermaid-graphs] draw failed', err && err.message);
            }
        }
    };
}

// ---------------------------------------------------------------------------
// erDiagram
// ---------------------------------------------------------------------------

const ER_ATTR = /^(\S+)\s+(\S+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s+"([^"]*)")?\s*$/i;
const ER_REL = /^("[^"]+"|[A-Za-z0-9_.\-]+)\s+([|}{o]{2})\s*(--|\.\.|-\.|\.-)\s*([|}{o]{2})\s+("[^"]+"|[A-Za-z0-9_.\-]+)\s*(?::\s*(.*))?$/;
const ER_ENT = /^("[^"]+"|[A-Za-z0-9_.\-]+)(?:\s*\[\s*"?([^\]"]*)"?\s*\])?\s*\{\s*(.*)$/;

function erCard(tok) {
    const many = /[{}]/.test(tok);
    const zero = /o/.test(tok);
    if (many) return zero ? 'zeroMany' : 'oneMany';
    return zero ? 'zeroOne' : 'one';
}

function parseER(lines) {
    const ents = new Map();
    const rels = [];
    let dirHint = null;
    const ent = (raw) => {
        const name = unquote(raw);
        if (!ents.has(name) && ents.size < MAX_ENTITIES) ents.set(name, { name, label: name, attrs: [] });
        return ents.get(name) || null;
    };
    let cur = null;
    for (let i = 1; i < lines.length; i++) {
        const t = lines[i].trim();
        if (cur) {
            if (t.startsWith('}')) { cur = null; continue; }
            const m = t.match(ER_ATTR);
            if (m && cur.attrs.length < 60) {
                cur.attrs.push({
                    type: m[1], name: m[2], keys: m[3] ? m[3].toUpperCase().split(/\s*,\s*/) : [], comment: m[4] || ''
                });
            }
            continue;
        }
        let m = t.match(/^direction\s+(TB|TD|BT|LR|RL)\b/i);
        if (m) { dirHint = /LR|RL/i.test(m[1]) ? 'LR' : 'TD'; continue; }
        if (/^(title|accTitle|accDescr|classDef|style|class)\b/i.test(t)) continue;
        m = t.match(ER_REL);
        if (m) {
            const a = ent(m[1]);
            const b = ent(m[5]);
            if (a && b) {
                rels.push({
                    a: a.name, b: b.name, ca: erCard(m[2]), cb: erCard(m[4]),
                    dashed: m[3] !== '--', label: cleanLabel(m[6] || '')
                });
            }
            continue;
        }
        m = t.match(ER_ENT);
        if (m) {
            const e = ent(m[1]);
            if (e && m[2]) e.label = cleanLabel(m[2]);
            const rest = (m[3] || '').trim();
            if (e && !rest.endsWith('}')) cur = e;
            continue;
        }
        if (/^("[^"]+"|[A-Za-z0-9_.\-]+)$/.test(t)) ent(t);
    }
    return { ents, rels, dirHint };
}

function erLayers(M) {
    const names = [...M.ents.keys()];
    const adj = new Map(names.map((n) => [n, new Set()]));
    for (const r of M.rels) {
        if (r.a !== r.b) { adj.get(r.a).add(r.b); adj.get(r.b).add(r.a); }
    }
    const layer = new Map();
    const starts = names.slice().sort((a, b) => adj.get(b).size - adj.get(a).size);
    for (const s of starts) {
        if (layer.has(s)) continue;
        layer.set(s, 0);
        const q = [s];
        while (q.length) {
            const n = q.shift();
            for (const m of adj.get(n)) {
                if (!layer.has(m)) { layer.set(m, layer.get(n) + 1); q.push(m); }
            }
        }
    }
    const nl = Math.max(0, ...layer.values()) + 1;
    const layers = Array.from({ length: nl }, () => []);
    for (const n of names) layers[layer.get(n)].push(n);
    const idx = new Map();
    const reindex = () => layers.forEach((ly) => ly.forEach((n, i) => idx.set(n, i)));
    reindex();
    const bary = (n, other) => {
        const ps = [...adj.get(n)].filter((m) => layer.get(m) === other).map((m) => idx.get(m));
        return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : idx.get(n);
    };
    for (let pass = 0; pass < 3; pass++) {
        for (let l = 1; l < nl; l++) { layers[l].sort((a, b) => bary(a, l - 1) - bary(b, l - 1)); reindex(); }
        for (let l = nl - 2; l >= 0; l--) { layers[l].sort((a, b) => bary(a, l + 1) - bary(b, l + 1)); reindex(); }
    }
    return layers;
}

function sizeEntity(e, fs) {
    const rowH = fs * 1.35;
    const headH = fs * 1.75;
    const padX = fs * 0.5;
    const cols = [0, 0, 0, 0];
    for (const a of e.attrs) {
        cols[0] = Math.max(cols[0], textWidth(a.type, fs * 0.92));
        cols[1] = Math.max(cols[1], textWidth(a.name, fs * 0.92));
        cols[2] = Math.max(cols[2], textWidth(a.keys.join(','), fs * 0.8));
        cols[3] = Math.max(cols[3], a.comment ? textWidth(a.comment, fs * 0.78) : 0);
    }
    const used = cols.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
    let inner = 0;
    const colX = [0, 0, 0, 0];
    let cx = padX;
    for (const i of used) { colX[i] = cx; cx += cols[i] + padX * 2; inner = cx - padX; }
    const hw = textWidth(e.label, fs * 1.1) + padX * 3;
    const w = Math.max(hw, inner + padX, fs * 4);
    const h = headH + (e.attrs.length ? e.attrs.length * rowH + 4 : 6);
    return { w, h, rowH, headH, cols, colX, used, pad: 0 };
}

function erPlace(layers, sz, mode, gapMain, gapCross) {
    const pos = new Map();
    let W = 0;
    let H = 0;
    if (mode === 'LR') {
        const colH = layers.map((ly) => ly.reduce((a, n) => a + sz.get(n).h, 0) + gapCross * Math.max(0, ly.length - 1));
        H = Math.max(0, ...colH);
        let x = 0;
        layers.forEach((ly, li) => {
            const cw = Math.max(0, ...ly.map((n) => sz.get(n).w + sz.get(n).pad));
            let y = (H - colH[li]) / 2;
            for (const n of ly) {
                const s = sz.get(n);
                pos.set(n, { x: x + (cw - s.w) / 2, y, w: s.w, h: s.h });
                y += s.h + gapCross;
            }
            x += cw + gapMain;
        });
        W = x - gapMain;
    } else {
        const rowW = layers.map((ly) => ly.reduce((a, n) => a + sz.get(n).w + sz.get(n).pad, 0) + gapCross * Math.max(0, ly.length - 1));
        W = Math.max(0, ...rowW);
        let y = 0;
        layers.forEach((ly, li) => {
            const rh = Math.max(0, ...ly.map((n) => sz.get(n).h));
            let x = (W - rowW[li]) / 2;
            for (const n of ly) {
                const s = sz.get(n);
                pos.set(n, { x, y: y + (rh - s.h) / 2, w: s.w, h: s.h });
                x += s.w + s.pad + gapCross;
            }
            y += rh + gapMain;
        });
        H = y - gapMain;
    }
    return { pos, W, H };
}

function erLayout(M, layers, width, base) {
    let best = null;
    for (const sc of [1, 0.85, 0.7, 0.6]) {
        const fs = base * 0.78 * sc;
        const sz = new Map();
        for (const [n, e] of M.ents) sz.set(n, sizeEntity(e, fs));
        for (const r of M.rels) {
            if (r.a === r.b && sz.has(r.a)) sz.get(r.a).pad = Math.max(sz.get(r.a).pad, 38 + (r.label ? textWidth(r.label, fs * 0.9) : 0));
        }
        const labelW = Math.max(0, ...M.rels.map((r) => (r.label ? textWidth(r.label, fs * 0.9) : 0)));
        const margin = 8;
        const cand = [];
        for (const mode of ['LR', 'TD']) {
            const lr = erPlace(layers, sz, mode, mode === 'LR' ? Math.max(70, labelW + 40) : fs * 3.4 + 10, mode === 'LR' ? fs * 1.8 : Math.max(40, fs * 1.8));
            const W = lr.W + margin * 2;
            const H = lr.H + margin * 2;
            cand.push({ mode, W, H, lr, fs, sz, margin, k: Math.min(1, width / W) });
        }
        const lrC = cand[0];
        const tdC = cand[1];
        const preferTD = M.dirHint === 'TD';
        let pick;
        if (preferTD) pick = lrC.k > tdC.k + 0.05 ? lrC : tdC;
        else pick = tdC.k > lrC.k + 0.05 ? tdC : lrC;
        if (!best || pick.k > best.k) best = pick;
        if (pick.k >= 0.999) { best = pick; break; }
    }
    return best;
}

function clipRect(r, cx, cy, dx, dy) {
    // distance along unit (dx,dy) from (cx,cy) to the boundary of a rect centred there
    const tx = Math.abs(dx) > 1e-9 ? (r.w / 2) / Math.abs(dx) : Infinity;
    const ty = Math.abs(dy) > 1e-9 ? (r.h / 2) / Math.abs(dy) : Infinity;
    return Math.min(tx, ty);
}

/** Draws a crow's-foot end symbol at P; d is the unit vector pointing away from the entity. Returns trim length. */
function erEnd(ctx, rc, env, P, d, kind, fs) {
    const n = [-d[1], d[0]];
    const at = (t, s) => [P[0] + d[0] * t + n[0] * s, P[1] + d[1] * t + n[1] * s];
    const w = fs * 0.42;
    const seg = (a, b) => rLine(rc, ctx, a[0], a[1], b[0], b[1], env.S({ roughness: (env.so.roughness ?? 0.6) * 0.4 }));
    const bar = (t) => seg(at(t, -w), at(t, w));
    const foot = () => { const apex = at(12, 0); seg(apex, at(0, w * 1.05)); seg(apex, at(0, -w * 1.05)); };
    const ring = (t) => rCircle(rc, ctx, at(t, 0)[0], at(t, 0)[1], 4.2, env.S({ roughness: (env.so.roughness ?? 0.6) * 0.4 }));
    switch (kind) {
        case 'one': bar(7); bar(12); return 0;
        case 'zeroOne': bar(7); ring(15); seg(P, at(10.8, 0)); return 19.2;
        case 'oneMany': foot(); bar(15.5); return 0;
        case 'zeroMany': foot(); ring(17.5); seg(at(12, 0), at(13.3, 0)); return 21.7;
        default: return 0;
    }
}

function drawER(ctx, rc, L, M, ox, oy, env) {
    const { fs, sz, margin, lr } = L;
    const { so, baseW, main, sec, acc, S } = env;
    const R = (nm) => { const p = lr.pos.get(nm); return { x: ox + margin + p.x, y: oy + margin + p.y, w: p.w, h: p.h }; };
    const thin = { strokeWidth: baseW * 0.5, stroke: sec };

    // relationships first, so entity boxes sit on top
    const groups = new Map();
    M.rels.forEach((r) => {
        const key = [r.a, r.b].sort().join('\u0000');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    for (const list of groups.values()) {
        list.forEach((r, gi) => {
            const A = R(r.a);
            const B = R(r.b);
            const lfs = fs * 0.9;
            if (r.a === r.b) {
                const y0 = A.y + A.h * (0.28 + gi * 0.0);
                const y1 = A.y + A.h * 0.72;
                const x0 = A.x + A.w;
                const pts = [[x0 + 8, y0], [x0 + 28, y0 - 4], [x0 + 28, y1 + 4], [x0 + 8, y1]];
                rCurve(rc, ctx, pts, S(r.dashed ? { dash: [4, 5] } : {}));
                erEnd(ctx, rc, env, [x0, y0], [1, 0], r.ca, fs);
                erEnd(ctx, rc, env, [x0, y1], [1, 0], r.cb, fs);
                rLine(rc, ctx, x0 + 8, y0, x0 + 8 + 0.01, y0, S());
                if (r.label) env.T(ctx, rc, r.label, x0 + 32, (y0 + y1) / 2 + lfs * 0.3, lfs, sec, 'l');
                return;
            }
            let ac = [A.x + A.w / 2, A.y + A.h / 2];
            let bc = [B.x + B.w / 2, B.y + B.h / 2];
            let dx = bc[0] - ac[0];
            let dy = bc[1] - ac[1];
            const len0 = Math.hypot(dx, dy) || 1;
            const off = (gi - (list.length - 1) / 2) * 18 * (r.a < r.b ? 1 : -1);
            ac = [ac[0] - (dy / len0) * off, ac[1] + (dx / len0) * off];
            bc = [bc[0] - (dy / len0) * off, bc[1] + (dx / len0) * off];
            dx = bc[0] - ac[0];
            dy = bc[1] - ac[1];
            const len = Math.hypot(dx, dy) || 1;
            const u = [dx / len, dy / len];
            const tA = clipRect(A, ac[0], ac[1], u[0], u[1]);
            const tB = clipRect(B, bc[0], bc[1], u[0], u[1]);
            const Pa = [ac[0] + u[0] * tA, ac[1] + u[1] * tA];
            const Pb = [bc[0] - u[0] * tB, bc[1] - u[1] * tB];
            const segLen = Math.hypot(Pb[0] - Pa[0], Pb[1] - Pa[1]);
            const trimA = erEnd(ctx, rc, env, Pa, u, r.ca, fs);
            const trimB = erEnd(ctx, rc, env, Pb, [-u[0], -u[1]], r.cb, fs);
            const lo = segLen > trimA + trimB + 6 ? trimA : 0;
            const hi = segLen > trimA + trimB + 6 ? trimB : 0;
            const s0 = [Pa[0] + u[0] * lo, Pa[1] + u[1] * lo];
            const s1 = [Pb[0] - u[0] * hi, Pb[1] - u[1] * hi];
            rLine(rc, ctx, s0[0], s0[1], s1[0], s1[1], S(r.dashed ? { dash: [5, 5] } : {}));
            if (r.label) {
                const mx = (Pa[0] + Pb[0]) / 2;
                const my = (Pa[1] + Pb[1]) / 2;
                let nx = -u[1];
                let ny = u[0];
                if (ny > 0 || (Math.abs(ny) < 1e-6 && nx < 0)) { nx = -nx; ny = -ny; }
                const tw = textWidth(r.label, lfs);
                const offd = lfs * 0.62 + 3;
                let tx = mx + nx * (offd + Math.abs(nx) * tw / 2) - tw / 2;
                const ty = my + ny * offd + lfs * 0.3;
                tx = Math.max(ox + 2, Math.min(tx, ox + L.W - tw - 2));
                env.T(ctx, rc, r.label, tx, ty, lfs, sec, 'l');
            }
        });
    }

    // entities
    for (const [name, e] of M.ents) {
        const p = R(name);
        const s = sz.get(name);
        rRect(rc, ctx, p.x, p.y, p.w, p.h, S());
        env.TB(ctx, rc, e.label, p.x + p.w / 2, p.y + s.headH * 0.5 + fs * 1.1 * 0.32, fs * 1.1, main, 'c');
        rLine(rc, ctx, p.x, p.y + s.headH, p.x + p.w, p.y + s.headH, S());
        if (!e.attrs.length) continue;
        // hand-ruled mini table
        const first = s.used[0];
        s.used.forEach((ci) => {
            if (ci === first) return;
            const vx = p.x + s.colX[ci] - fs * 0.5;
            rLine(rc, ctx, vx, p.y + s.headH, vx, p.y + p.h - 1, S(thin));
        });
        e.attrs.forEach((a, ri) => {
            const top = p.y + s.headH + 2 + ri * s.rowH;
            if (ri > 0) rLine(rc, ctx, p.x + 2, top, p.x + p.w - 2, top, S({ ...thin, dash: [2, 4] }));
            const by = top + s.rowH * 0.5 + fs * 0.92 * 0.32;
            env.T(ctx, rc, a.type, p.x + s.colX[0], by, fs * 0.92, sec, 'l');
            env.T(ctx, rc, a.name, p.x + s.colX[1], by, fs * 0.92, main, 'l');
            if (a.keys.length) env.T(ctx, rc, a.keys.join(','), p.x + s.colX[2], by, fs * 0.8, acc, 'l');
            if (a.comment) env.T(ctx, rc, a.comment, p.x + s.colX[3], by, fs * 0.78, sec, 'l');
        });
    }
    void so;
}

function planER(lines, width, base) {
    const M = parseER(lines);
    if (!M.ents.size) return planNote('erDiagram', width, base);
    const layers = erLayers(M);
    const L = erLayout(M, layers, width, base);
    return makePlan(L.W, L.H, width, (ctx, rc, ox, oy, env) => drawER(ctx, rc, L, M, ox, oy, env));
}

/** Tiny placeholder for a recognised but empty diagram. */
function planNote(title, width, base) {
    const fs = base * 0.8;
    const W = Math.min(width, textWidth(`${title} (empty)`, fs) + 24);
    const H = fs * 2;
    return makePlan(W, H, width, (ctx, rc, ox, oy, env) => {
        env.T(ctx, rc, `${title} (empty)`, ox + W / 2, oy + H / 2 + fs * 0.3, fs, env.sec, 'c');
    });
}

// ---------------------------------------------------------------------------
// mindmap
// ---------------------------------------------------------------------------

const MM_SHAPES = {
    '((': ['circle', '))'], '))': ['bang', '(('], '{{': ['hex', '}}'], '[': ['square', ']'], '(': ['round', ')'], ')': ['cloud', '(']
};

function parseMmNode(t) {
    const m = t.match(/^([^\s()\[\]{}"]*)(\(\(|\)\)|\{\{|\[|\(|\))([\s\S]*)$/);
    if (m) {
        const [shape, closer] = MM_SHAPES[m[2]];
        let text = m[3].trim();
        if (text.endsWith(closer)) text = text.slice(0, text.length - closer.length);
        text = cleanLabel(text);
        if (text) return { text, shape };
    }
    return { text: cleanLabel(t) || t, shape: 'plain' };
}

function parseMindmap(lines) {
    let root = null;
    let stack = [];
    let count = 0;
    for (let i = 1; i < lines.length; i++) {
        const raw = lines[i];
        const t = raw.trim();
        if (!t || /^::icon\(/i.test(t) || /^:::/.test(t)) continue;
        if (count >= MAX_MM_NODES) break;
        const indent = raw.match(/^ */)[0].length;
        const n = { ...parseMmNode(t), indent, children: [], parent: null, depth: 0 };
        count++;
        if (!root) { root = n; stack = [n]; continue; }
        while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
        const parent = stack.length ? stack[stack.length - 1] : root;
        n.parent = parent;
        parent.children.push(n);
        stack.push(n);
    }
    return root;
}

function mmAssignDepth(n, d) {
    n.depth = d;
    n.children.forEach((c) => mmAssignDepth(c, d + 1));
}

function mmLeaves(n) {
    if (!n.children.length) return 1;
    if (n._lv) return n._lv;
    n._lv = n.children.reduce((a, c) => a + mmLeaves(c), 0);
    return n._lv;
}

function mmSize(n, fs, maxTW) {
    const f = n.depth === 0 ? fs * 1.2 : n.depth === 1 ? fs * 1.05 : fs;
    n.fs = f;
    n.lh = f * 1.2;
    n.lines = wrapLabel(n.text, f, maxTW);
    const tw = linesWidth(n.lines, f);
    const th = n.lines.length * n.lh;
    let w = tw + 16;
    let h = th + 12;
    switch (n.shape) {
        case 'circle': { const d = Math.max(w, h) + 4; w = d; h = d; break; }
        case 'hex': w += 22; h += 4; break;
        case 'bang': w += 30; h += 20; break;
        case 'cloud': w += 26; h += 16; break;
        case 'plain': w = tw + 10; h = th + 8; if (n.depth === 0) { w = tw + 32; h = th + 18; } break;
        default: break;
    }
    n.w = w;
    n.h = h;
    n.children.forEach((c) => mmSize(c, fs, maxTW));
}

function mmSideLayout(kids, sign, fs) {
    // per-depth column widths (depth 1 = first level under the root)
    const maxw = [];
    const walk = (n) => { maxw[n.depth] = Math.max(maxw[n.depth] || 0, n.w); n.children.forEach(walk); };
    kids.forEach(walk);
    const xs = [];
    const depths = maxw.length;
    let acc = 0;
    for (let d = 1; d < depths; d++) {
        acc += d === 1 ? fs * 2.3 : fs * 1.5;
        xs[d] = acc;
        acc += maxw[d] || 0;
    }
    const ext = acc;
    const vgap = Math.max(8, fs * 0.5);
    const sh = (n) => {
        const own = n.h + vgap;
        const kidsSum = n.children.reduce((a, c) => a + sh(c), 0);
        n._sh = Math.max(own, kidsSum);
        n._ks = kidsSum;
        return n._sh;
    };
    const total = kids.reduce((a, c) => a + sh(c), 0);
    const place = (n, top) => {
        n.sign = sign;
        n.inner = xs[n.depth];
        if (n.children.length) {
            let t = top + (n._sh - n._ks) / 2;
            for (const c of n.children) { place(c, t); t += c._sh; }
            const f = n.children[0];
            const l = n.children[n.children.length - 1];
            n.ly = (f.ly + l.ly) / 2;
        } else n.ly = top + n._sh / 2;
    };
    let t = 0;
    for (const k of kids) { place(k, t); t += k._sh; }
    return { total, ext };
}

function mmCollect(n, out) {
    out.push(n);
    n.children.forEach((c) => mmCollect(c, out));
}

function mmLayout(root, width, base) {
    const configs = [['two', 1], ['two', 0.85], ['one', 0.85], ['one', 0.7], ['one', 0.6]];
    let last = null;
    for (const [mode, sc] of configs) {
        const fs = base * 0.8 * sc;
        const maxTW = Math.max(70, Math.min(150, width * 0.17)) * (sc < 1 ? 0.95 : 1);
        mmAssignDepth(root, 0);
        const all = [];
        mmCollect(root, all);
        all.forEach((n) => { delete n._lv; });
        mmSize(root, fs, maxTW);
        const kids = root.children;
        let right = kids.slice();
        let left = [];
        if (mode === 'two' && kids.length > 1) {
            const tot = kids.reduce((a, k) => a + mmLeaves(k), 0);
            let accl = 0;
            let cut = 0;
            for (let i = 0; i < kids.length; i++) {
                if (accl >= tot / 2) break;
                accl += mmLeaves(kids[i]);
                cut = i + 1;
            }
            if (cut >= kids.length) cut = kids.length - 1;
            right = kids.slice(0, cut);
            left = kids.slice(cut).reverse(); // clockwise: left side climbs back up
        }
        kids.forEach((k, i) => { k.colorIdx = i; const setc = (n) => { n.colorIdx = i; n.children.forEach(setc); }; setc(k); });
        const R = mmSideLayout(right, 1, fs);
        const Lf = mmSideLayout(left, -1, fs);
        const margin = 8;
        const H = Math.max(R.total, Lf.total, root.h) + margin * 2;
        const W = margin * 2 + (left.length ? Lf.ext : 0) + root.w + R.ext;
        const rootCx = margin + (left.length ? Lf.ext : 0) + root.w / 2;
        const cy = H / 2;
        root.cx = rootCx;
        root.cy = cy;
        const place = (n, side, tot) => {
            const top = margin + (H - margin * 2 - tot) / 2;
            n.cy = top + n.ly;
            n.cx = side.sign > 0 ? rootCx + root.w / 2 + n.inner + n.w / 2 : rootCx - root.w / 2 - n.inner - n.w / 2;
            n.children.forEach((c) => place(c, side, tot));
        };
        right.forEach((k) => place(k, { sign: 1 }, R.total));
        left.forEach((k) => place(k, { sign: -1 }, Lf.total));
        last = { root, W, H, fs, mode };
        if (W <= width) break;
    }
    return last;
}

function drawMmShape(ctx, rc, env, n, col) {
    const { S } = env;
    const x0 = n.cx - n.w / 2;
    const y0 = n.cy - n.h / 2;
    const o = (extra) => S({ stroke: col, ...extra });
    switch (n.shape) {
        case 'square': rRect(rc, ctx, x0, y0, n.w, n.h, o()); break;
        case 'round': drawRoundedBox(ctx, rc, x0, y0, n.w, n.h, 10, o()); break;
        case 'circle': rCircle(rc, ctx, n.cx, n.cy, n.w / 2, o()); break;
        case 'hex': {
            const k = Math.min(14, n.w * 0.2);
            rPolygon(rc, ctx, [[x0 + k, y0], [x0 + n.w - k, y0], [x0 + n.w, n.cy], [x0 + n.w - k, y0 + n.h], [x0 + k, y0 + n.h], [x0, n.cy]], o());
            break;
        }
        case 'bang': {
            const pts = [];
            const N = 20;
            for (let i = 0; i < N; i++) {
                const a = (i / N) * Math.PI * 2;
                const rr = i % 2 === 0 ? 1 : 0.8;
                pts.push([n.cx + Math.cos(a) * (n.w / 2) * rr, n.cy + Math.sin(a) * (n.h / 2) * rr]);
            }
            rPolygon(rc, ctx, pts, o());
            break;
        }
        case 'cloud': {
            const pts = [];
            const N = 56;
            for (let i = 0; i <= N; i++) {
                const a = (i / N) * Math.PI * 2;
                const rr = 0.9 + 0.1 * Math.abs(Math.sin(a * 4.5));
                pts.push([n.cx + Math.cos(a) * (n.w / 2) * rr, n.cy + Math.sin(a) * (n.h / 2) * rr]);
            }
            rCurve(rc, ctx, pts, o());
            break;
        }
        default:
            if (n.depth === 0) rEllipse(rc, ctx, n.cx, n.cy, n.w, n.h, o());
            else rLine(rc, ctx, x0, y0 + n.h - 2, x0 + n.w, y0 + n.h - 2, o({ strokeWidth: env.baseW * (n.depth === 1 ? 1.4 : 1) }));
    }
}

function drawMindmap(ctx, rc, L, ox, oy, env) {
    const root = L.root;
    const all = [];
    mmCollect(root, all);
    const colOf = (n) => (n.depth === 0 ? env.main : env.pal[n.colorIdx % 3]);
    const X = (v) => ox + v;
    const Y = (v) => oy + v;
    // branches
    for (const n of all) {
        if (!n.parent) continue;
        const p = n.parent;
        const sign = n.sign;
        const col = colOf(n);
        const P0 = [X(p.cx + sign * p.w / 2), Y(p.cy)];
        const P3 = [X(n.cx - sign * n.w / 2), Y(n.cy)];
        const dx = Math.abs(P3[0] - P0[0]);
        const pts = bezier(P0, [P0[0] + sign * dx * 0.5, P0[1]], [P3[0] - sign * dx * 0.5, P3[1]], P3, 12);
        const w0 = Math.max(1, 7.5 - (n.depth - 1) * 2.2);
        const w1 = w0 * 0.4;
        if (w0 < 2.2) {
            rCurve(rc, ctx, pts, env.S({ stroke: col, strokeWidth: env.baseW * 0.9 }));
            continue;
        }
        const up = [];
        const dn = [];
        pts.forEach((q, i) => {
            const t = i / (pts.length - 1);
            const a = pts[Math.max(0, i - 1)];
            const b = pts[Math.min(pts.length - 1, i + 1)];
            const tx = b[0] - a[0];
            const ty = b[1] - a[1];
            const tl = Math.hypot(tx, ty) || 1;
            const hw = (w0 + (w1 - w0) * t) / 2;
            up.push([q[0] - (ty / tl) * hw, q[1] + (tx / tl) * hw]);
            dn.push([q[0] + (ty / tl) * hw, q[1] - (tx / tl) * hw]);
        });
        rPolygon(rc, ctx, up.concat(dn.reverse()), env.S({
            stroke: col, fill: col, fillStyle: 'solid', strokeWidth: env.baseW * 0.5, roughness: (env.so.roughness ?? 0.6) * 0.4
        }));
    }
    // nodes
    for (const n of all) {
        const col = colOf(n);
        const nn = { ...n, cx: X(n.cx), cy: Y(n.cy) };
        drawMmShape(ctx, rc, env, nn, col);
        if (n.depth === 0 && n.shape !== 'plain') {
            // double outline for the root
            drawMmShape(ctx, rc, env, { ...nn, w: nn.w + 7, h: nn.h + 7 }, col);
        }
        const first = nn.cy - ((n.lines.length - 1) * n.lh) / 2 + n.fs * 0.3 - (n.shape === 'plain' && n.depth > 0 ? 1 : 0);
        n.lines.forEach((ln, i) => {
            if (n.depth === 0) env.TB(ctx, rc, ln, nn.cx, first + i * n.lh, n.fs, col, 'c');
            else env.T(ctx, rc, ln, nn.cx, first + i * n.lh, n.fs, col, 'c');
        });
    }
}

function planMindmap(lines, width, base) {
    const root = parseMindmap(lines);
    if (!root) return planNote('mindmap', width, base);
    const L = mmLayout(root, width, base);
    if (!L) return planNote('mindmap', width, base);
    return makePlan(L.W, L.H, width, (ctx, rc, ox, oy, env) => drawMindmap(ctx, rc, L, ox, oy, env));
}

// ---------------------------------------------------------------------------
// gitGraph
// ---------------------------------------------------------------------------

function gitAttrs(rest) {
    const out = {};
    const re = /(\w[\w-]*)\s*:\s*("([^"]*)"|[^\s"]+)/g;
    let m;
    while ((m = re.exec(rest)) !== null) out[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : m[2];
    return out;
}

function parseGit(lines) {
    const hm = lines[0].trim().match(/^gitGraph\b\s*(LR|TB|BT)?\s*:?\s*$/i);
    const G = { dir: hm && hm[1] ? hm[1].toUpperCase() : null, commits: [], branches: [] };
    const mkBranch = (name, order) => {
        const b = { name, order, idx: G.branches.length, head: null };
        G.branches.push(b);
        return b;
    };
    const byName = (n) => G.branches.find((b) => b.name === n);
    mkBranch('main', null);
    let cur = G.branches[0];
    const add = (c) => {
        if (G.commits.length >= MAX_COMMITS) return null;
        c.i = G.commits.length;
        c.branch = cur;
        G.commits.push(c);
        cur.head = c.i;
        return c;
    };
    const typeOf = (s) => {
        const t = String(s || '').toUpperCase();
        return t === 'HIGHLIGHT' || t === 'REVERSE' ? t : 'NORMAL';
    };
    for (let i = 1; i < lines.length; i++) {
        const t = lines[i].trim();
        let m;
        if ((m = t.match(/^commit\b(.*)$/i))) {
            const a = gitAttrs(m[1]);
            add({
                id: a.id || '', tag: a.tag || '', type: typeOf(a.type), parents: cur.head === null ? [] : [cur.head]
            });
        } else if ((m = t.match(/^branch\s+("[^"]+"|\S+)(.*)$/i))) {
            const name = unquote(m[1]);
            if (byName(name)) continue;
            const a = gitAttrs(m[2]);
            const ord = a.order !== undefined && Number.isFinite(parseFloat(a.order)) ? parseFloat(a.order) : null;
            const b = mkBranch(name, ord);
            b.head = cur.head;
            b.from = cur.head;
            cur = b;
        } else if ((m = t.match(/^(?:checkout|switch)\s+("[^"]+"|\S+)/i))) {
            const b = byName(unquote(m[1]));
            if (b) cur = b;
        } else if ((m = t.match(/^merge\s+("[^"]+"|\S+)(.*)$/i))) {
            const other = byName(unquote(m[1]));
            if (!other || other === cur) continue;
            const a = gitAttrs(m[2]);
            const parents = [];
            if (cur.head !== null) parents.push(cur.head);
            if (other.head !== null && other.head !== cur.head) parents.push(other.head);
            add({ id: a.id || '', tag: a.tag || '', type: 'MERGE', parents });
        } else if ((m = t.match(/^cherry-?pick\b(.*)$/i))) {
            const a = gitAttrs(m[1]);
            const src = G.commits.find((c) => c.id && c.id === a.id);
            add({
                id: '', tag: a.tag || `cherry-pick:${a.id || ''}`, type: 'CHERRY',
                parents: cur.head === null ? [] : [cur.head], cherryFrom: src ? src.i : null
            });
        }
    }
    return G;
}

function gitLayout(G, orient, sc, base) {
    const fs = base * 0.75 * sc;
    const sfs = fs * 0.85;
    const r = Math.max(5, fs * 0.4);
    const lanes = G.branches.slice().sort((a, b) => ((a.order ?? a.idx) - (b.order ?? b.idx)) || (a.idx - b.idx));
    lanes.forEach((b, j) => { b.lane = j; });
    const nc = G.commits.length;
    const tagH = sfs * 1.35 + 4;
    const idH = sfs * 1.05;
    const hasTag = G.commits.some((c) => c.tag);
    const hasId = G.commits.some((c) => c.id);
    const tagW = G.commits.map((c) => (c.tag ? textWidth(c.tag, sfs) + 12 : 0));
    const idW = G.commits.map((c) => (c.id ? textWidth(c.id, sfs) + 4 : 0));
    const lblW = lanes.map((b) => textWidth(b.name, fs) + 16);
    const pos = [];
    let W;
    let H;
    const margin = 6;
    const laneXY = [];
    if (orient === 'H') {
        const maxLbl = Math.max(0, ...lblW);
        const x0 = margin + maxLbl + 16;
        const minStep = r * 5.2;
        const lastOn = new Map();
        let prevX = x0 - minStep;
        let right = x0;
        G.commits.forEach((c, i) => {
            const lw = Math.max(tagW[i], idW[i], r * 2);
            let x = Math.max(prevX + minStep, x0 + lw / 2 - r);
            const pj = lastOn.get(c.branch.lane);
            if (pj !== undefined) {
                const plw = Math.max(tagW[pj], idW[pj], r * 2);
                x = Math.max(x, pos[pj].x + (plw + lw) / 2 + 6);
            }
            pos.push({ x });
            lastOn.set(c.branch.lane, i);
            prevX = x;
            right = Math.max(right, x + lw / 2);
        });
        const laneGap = 2 * r + 10 + (hasTag ? tagH : 0) + (hasId ? idH : 0);
        const top = margin + (hasTag ? tagH : 0) + r + 2;
        lanes.forEach((b, j) => { laneXY[j] = top + j * laneGap; });
        pos.forEach((p, i) => { p.y = laneXY[G.commits[i].branch.lane]; });
        W = right + margin + 6;
        H = laneXY[lanes.length - 1] + r + (hasId ? idH + 4 : 4) + margin;
        return { orient, fs, sfs, r, lanes, pos, laneXY, W, H, lblW, x0, tagW, idW };
    }
    // vertical: lanes are columns
    const left = lanes.map((b) => Math.max(0, ...G.commits.filter((c) => c.branch === b).map((c) => idW[c.i])));
    const rightW = lanes.map((b) => Math.max(0, ...G.commits.filter((c) => c.branch === b).map((c) => tagW[c.i])));
    let cum = margin;
    lanes.forEach((b, j) => {
        const l = Math.max(left[j] + r + 6, lblW[j] / 2 + 2);
        const rr = Math.max(rightW[j] + r + 6, lblW[j] / 2 + 2);
        laneXY[j] = cum + l;
        cum += l + rr + 8;
    });
    const labelH = fs * 1.7;
    const y0 = margin + labelH + 18;
    const stepV = Math.max(r * 4.6, fs * 1.6);
    G.commits.forEach((c, i) => pos.push({ x: laneXY[c.branch.lane], y: y0 + i * stepV }));
    W = cum - 8 + margin;
    H = y0 + Math.max(0, nc - 1) * stepV + r + margin + 4;
    return { orient, fs, sfs, r, lanes, pos, laneXY, W, H, lblW, labelH, y0, tagW, idW };
}

function gitPick(G, width, base) {
    const cfg = G.dir === 'TB' || G.dir === 'BT'
        ? [['V', 1], ['V', 0.85], ['V', 0.7], ['V', 0.6]]
        : [['H', 1], ['H', 0.8], ['V', 1], ['V', 0.8], ['V', 0.6]];
    let best = null;
    for (const [o, sc] of cfg) {
        const L = gitLayout(G, o, sc, base);
        L.k = Math.min(1, width / L.W);
        if (L.k >= 0.999) return L;
        if (!best || L.k > best.k + 0.02) best = L;
    }
    return best;
}

function drawGit(ctx, rc, G, L, ox, oy, env) {
    const { r, fs, sfs, lanes, pos, laneXY } = L;
    const { S, baseW, sec } = env;
    const horiz = L.orient === 'H';
    const colOf = (b) => env.pal[b.lane % 3];
    const P = (i) => (horiz ? [ox + pos[i].x, oy + pos[i].y] : [ox + pos[i].x, oy + pos[i].y]);
    const lanePt = (j, t) => (horiz ? [ox + t, oy + laneXY[j]] : [ox + laneXY[j], oy + t]);

    // lane guides + branch labels
    lanes.forEach((b, j) => {
        const col = colOf(b);
        const lw = L.lblW[j];
        if (horiz) {
            const a = lanePt(j, L.x0 - 8);
            rLine(rc, ctx, a[0], a[1], ox + L.W - 6, a[1], S({ stroke: col, strokeWidth: baseW * 0.4, dash: [2, 7] }));
            const bx = ox + 6;
            const by = oy + laneXY[j] - fs * 0.8;
            drawRoundedBox(ctx, rc, bx, by, lw, fs * 1.6, 8, S({ stroke: col }));
            env.T(ctx, rc, b.name, bx + lw / 2, by + fs * 0.8 + fs * 0.3, fs, col, 'c');
        } else {
            const a = lanePt(j, L.y0 - 8);
            rLine(rc, ctx, a[0], a[1], a[0], oy + L.H - 4, S({ stroke: col, strokeWidth: baseW * 0.4, dash: [2, 7] }));
            const bx = ox + laneXY[j] - lw / 2;
            const by = oy + 6;
            drawRoundedBox(ctx, rc, bx, by, lw, L.labelH, 8, S({ stroke: col }));
            env.T(ctx, rc, b.name, bx + lw / 2, by + L.labelH / 2 + fs * 0.3, fs, col, 'c');
        }
    });

    // connectors
    const link = (a, b, col, extra) => {
        if (!a || !b) return;
        if (Math.abs(a[0] - b[0]) < 0.5 || Math.abs(a[1] - b[1]) < 0.5) {
            rLine(rc, ctx, a[0], a[1], b[0], b[1], S({ stroke: col, ...extra }));
            return;
        }
        const pts = horiz
            ? bezier(a, [(a[0] + b[0]) / 2, a[1]], [(a[0] + b[0]) / 2, b[1]], b, 10)
            : bezier(a, [a[0], (a[1] + b[1]) / 2], [b[0], (a[1] + b[1]) / 2], b, 10);
        rCurve(rc, ctx, pts, S({ stroke: col, ...extra }));
    };
    // branches with no commit of their own yet still show their fork
    G.commits.forEach((c) => {
        c.parents.forEach((pi, k) => {
            const pc = G.commits[pi];
            if (!pc) return;
            const col = k === 0 ? colOf(c.branch) : colOf(pc.branch);
            link(P(pi), P(c.i), col, { strokeWidth: baseW * 1.15 });
        });
        if (c.cherryFrom !== null && c.cherryFrom !== undefined) {
            link(P(c.cherryFrom), P(c.i), env.acc, { dash: [4, 5], strokeWidth: baseW * 0.8 });
        }
    });

    // commits
    G.commits.forEach((c) => {
        const [x, y] = P(c.i);
        const col = colOf(c.branch);
        const fill = { fill: col, fillStyle: 'solid' };
        switch (c.type) {
            case 'HIGHLIGHT':
                rRect(rc, ctx, x - r, y - r, 2 * r, 2 * r, S({ stroke: col, ...fill }));
                break;
            case 'REVERSE': {
                rCircle(rc, ctx, x, y, r, S({ stroke: col }));
                const q = r * 0.55;
                rLine(rc, ctx, x - q, y - q, x + q, y + q, S({ stroke: col }));
                rLine(rc, ctx, x - q, y + q, x + q, y - q, S({ stroke: col }));
                break;
            }
            case 'MERGE':
                rCircle(rc, ctx, x, y, r, S({ stroke: col }));
                rCircle(rc, ctx, x, y, r * 0.5, S({ stroke: col, ...fill }));
                break;
            case 'CHERRY':
                rCircle(rc, ctx, x, y, r, S({ stroke: col }));
                rCircle(rc, ctx, x - r * 0.3, y + r * 0.2, 1.6, S({ stroke: col, ...fill, strokeWidth: baseW * 0.5 }));
                rCircle(rc, ctx, x + r * 0.3, y + r * 0.2, 1.6, S({ stroke: col, ...fill, strokeWidth: baseW * 0.5 }));
                break;
            default:
                rCircle(rc, ctx, x, y, r * 2 * 0.92, S({ stroke: col, ...fill }));
        }
        if (c.tag) {
            const tw = L.tagW[c.i];
            const th = sfs * 1.35;
            if (horiz) {
                const bx = x - tw / 2;
                const by = y - r - 4 - th;
                rPolygon(rc, ctx, [[bx, by], [bx + tw, by], [bx + tw, by + th], [bx, by + th]], S({ stroke: col, strokeWidth: baseW * 0.75 }));
                env.T(ctx, rc, c.tag, x, by + th / 2 + sfs * 0.3, sfs, col, 'c');
            } else {
                const bx = x + r + 5;
                const by = y - th / 2;
                rPolygon(rc, ctx, [[bx, by], [bx + tw, by], [bx + tw, by + th], [bx, by + th]], S({ stroke: col, strokeWidth: baseW * 0.75 }));
                env.T(ctx, rc, c.tag, bx + tw / 2, y + sfs * 0.3, sfs, col, 'c');
            }
        }
        if (c.id) {
            if (horiz) env.T(ctx, rc, c.id, x, y + r + 3 + sfs * 0.85, sfs, sec, 'c');
            else env.T(ctx, rc, c.id, x - r - 5, y + sfs * 0.3, sfs, sec, 'r');
        }
    });
}

function planGit(lines, width, base) {
    const G = parseGit(lines);
    const L = gitPick(G, width, base);
    return makePlan(L.W, L.H, width, (ctx, rc, ox, oy, env) => drawGit(ctx, rc, G, L, ox, oy, env));
}

// ---------------------------------------------------------------------------
// entry point
// ---------------------------------------------------------------------------

export function planMermaidGraph(src, width, opts) {
    let lines;
    let kind;
    try {
        lines = preprocess(decodeParam(src));
        kind = detectKind(lines);
    } catch (err) {
        return null;
    }
    if (!kind) return null;
    const w = Number.isFinite(width) && width > 40 ? width : 300;
    const base = baseFont(opts || {});
    try {
        let p;
        if (kind === 'er') p = planER(lines, w, base);
        else if (kind === 'mindmap') p = planMindmap(lines, w, base);
        else p = planGit(lines, w, base);
        if (!p || !Number.isFinite(p.height)) throw new Error('bad layout');
        return p;
    } catch (err) {
        console.warn('[mermaid-graphs] layout failed', err && err.message);
        try {
            return planNote(kind, w, base);
        } catch (e2) {
            return { height: 24, draw() {} };
        }
    }
}

export default planMermaidGraph;
