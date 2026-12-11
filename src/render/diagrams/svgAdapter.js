/**
 * ScriptForge SVG Adapter
 * Converts authored `<svg>...</svg>` figures into hand-sketched Rough.js pen strokes and handwritten labels.
 * No DOM required: a small tolerant XML tokenizer + style cascade live in svgStyle.js.
 *
 * API
 *   renderSvgDiagram(ctx, rc, params, x, y, width, counter, opts, ink, roughOpts) -> usedHeight
 *   estimateSvgHeight(params, width, opts) -> same height without drawing
 *   flattenSvgPathD(d) -> array of polylines (kept for backwards compatibility)
 *   parseSvgPath(d) -> [{ pts, closed }]
 */

import { drawLabelOrMath } from './primitives.js';
import { parseLatexToAST } from '../math/parser.js';
import { measureMathAST } from '../math/measure.js';
import {
    parseXml, parseDecls, parseStyleSheet, ruleMatches, resolveColor, parseColor, toCss,
    parseTransform, mmul, mapPoint, matScale, isAxisAligned, parseLength, IDENTITY
} from './svgStyle.js';

const MAX_SCALE = 1.25;
const SMALL_AREA = 150;
const CHAR_W = 0.44;
const MIN_FONT = 12.5;
const MAX_FONT = 28;

// ---------------------------------------------------------------------------
// Path parsing
// ---------------------------------------------------------------------------

function arcPoints(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2) {
    const out = [];
    if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) { out.push([x2, y2]); return out; }
    rx = Math.abs(rx); ry = Math.abs(ry);
    const phi = (phiDeg % 360) * Math.PI / 180, cp = Math.cos(phi), sp = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = den === 0 ? 0 : Math.sqrt(Math.max(0, num / den));
    if (fa === fs) co = -co;
    const cxp = co * (rx * y1p) / ry, cyp = co * -(ry * x1p) / rx;
    const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => {
        const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        return a;
    };
    const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dth > 0) dth -= 2 * Math.PI;
    else if (fs && dth < 0) dth += 2 * Math.PI;
    const n = Math.max(4, Math.ceil(Math.abs(dth) / (Math.PI / 10)));
    for (let i = 1; i <= n; i++) {
        const t = th1 + dth * i / n;
        const px = rx * Math.cos(t), py = ry * Math.sin(t);
        out.push([cp * px - sp * py + cx, sp * px + cp * py + cy]);
    }
    out[out.length - 1] = [x2, y2];
    return out;
}

/** Parses path data (all commands, relative forms, implicit repeats, compact arc flags) -> [{pts, closed}]. */
export function parseSvgPath(d) {
    const s = String(d || '');
    const subs = [];
    let pts = null, closed = false;
    let cx = 0, cy = 0, sx = 0, sy = 0, pcx = 0, pcy = 0, prevCmd = '';
    let i = 0;
    const numRe = /[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/y;
    const skip = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
    const num = () => { skip(); numRe.lastIndex = i; const m = numRe.exec(s); if (!m) return NaN; i = numRe.lastIndex; return parseFloat(m[0]); };
    const flag = () => { skip(); const c = s[i]; if (c === '0' || c === '1') { i++; return +c; } return NaN; };
    const hasNum = () => { skip(); numRe.lastIndex = i; return numRe.test(s) || false; };
    const begin = (x, y) => { if (pts && pts.length) subs.push({ pts, closed }); pts = [[x, y]]; closed = false; };
    let cmd = '';
    let guard = 0;
    while (i < s.length && guard++ < 200000) {
        skip();
        if (i >= s.length) break;
        const ch = s[i];
        if (/[a-zA-Z]/.test(ch)) { cmd = ch; i++; if (cmd === 'z' || cmd === 'Z') { /* handled below */ } }
        else if (!cmd || cmd === 'z' || cmd === 'Z') { i++; continue; }
        const rel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        if (C === 'Z') {
            if (pts) { closed = true; subs.push({ pts, closed }); pts = null; }
            cx = sx; cy = sy; prevCmd = 'Z'; continue;
        }
        const need = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C];
        if (!need) { cmd = ''; i++; continue; }
        const a = [];
        for (let k = 0; k < need; k++) {
            const v = (C === 'A' && (k === 3 || k === 4)) ? flag() : num();
            if (!Number.isFinite(v)) { a.length = 0; break; }
            a.push(v);
        }
        if (a.length !== need) { cmd = ''; continue; }
        if (!pts && C !== 'M') begin(cx, cy);
        switch (C) {
            case 'M': {
                cx = rel ? cx + a[0] : a[0]; cy = rel ? cy + a[1] : a[1];
                sx = cx; sy = cy; begin(cx, cy);
                cmd = rel ? 'l' : 'L';
                break;
            }
            case 'L': cx = rel ? cx + a[0] : a[0]; cy = rel ? cy + a[1] : a[1]; pts.push([cx, cy]); break;
            case 'H': cx = rel ? cx + a[0] : a[0]; pts.push([cx, cy]); break;
            case 'V': cy = rel ? cy + a[0] : a[0]; pts.push([cx, cy]); break;
            case 'C': case 'S': {
                let x1, y1, x2, y2, ex, ey;
                const o = rel ? [cx, cy] : [0, 0];
                if (C === 'C') { x1 = a[0] + o[0]; y1 = a[1] + o[1]; x2 = a[2] + o[0]; y2 = a[3] + o[1]; ex = a[4] + o[0]; ey = a[5] + o[1]; }
                else {
                    const refl = (prevCmd === 'C' || prevCmd === 'S');
                    x1 = refl ? 2 * cx - pcx : cx; y1 = refl ? 2 * cy - pcy : cy;
                    x2 = a[0] + o[0]; y2 = a[1] + o[1]; ex = a[2] + o[0]; ey = a[3] + o[1];
                }
                for (let t = 1; t <= 12; t++) {
                    const u = t / 12, m = 1 - u;
                    pts.push([m * m * m * cx + 3 * m * m * u * x1 + 3 * m * u * u * x2 + u * u * u * ex,
                        m * m * m * cy + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * ey]);
                }
                pcx = x2; pcy = y2; cx = ex; cy = ey;
                break;
            }
            case 'Q': case 'T': {
                let x1, y1, ex, ey;
                const o = rel ? [cx, cy] : [0, 0];
                if (C === 'Q') { x1 = a[0] + o[0]; y1 = a[1] + o[1]; ex = a[2] + o[0]; ey = a[3] + o[1]; }
                else {
                    const refl = (prevCmd === 'Q' || prevCmd === 'T');
                    x1 = refl ? 2 * cx - pcx : cx; y1 = refl ? 2 * cy - pcy : cy;
                    ex = a[0] + o[0]; ey = a[1] + o[1];
                }
                for (let t = 1; t <= 10; t++) {
                    const u = t / 10, m = 1 - u;
                    pts.push([m * m * cx + 2 * m * u * x1 + u * u * ex, m * m * cy + 2 * m * u * y1 + u * u * ey]);
                }
                pcx = x1; pcy = y1; cx = ex; cy = ey;
                break;
            }
            case 'A': {
                const ex = rel ? cx + a[5] : a[5], ey = rel ? cy + a[6] : a[6];
                for (const p of arcPoints(cx, cy, a[0], a[1], a[2], a[3], a[4], ex, ey)) pts.push(p);
                cx = ex; cy = ey;
                break;
            }
            default: break;
        }
        prevCmd = C;
        void hasNum;
    }
    if (pts && pts.length) subs.push({ pts, closed });
    return subs.filter((p) => p.pts.length >= 1);
}

export function flattenSvgPathD(dStr) {
    if (!dStr || typeof dStr !== 'string') return [];
    return parseSvgPath(dStr).filter((p) => p.pts.length >= 2).map((p) => (p.closed ? [...p.pts, p.pts[0]] : p.pts));
}

// ---------------------------------------------------------------------------
// Layout / caption
// ---------------------------------------------------------------------------

function decodeCaption(c) {
    let s = String(c ?? '');
    if (!s) return '';
    try { s = decodeURIComponent(s); } catch { /* keep raw */ }
    return s.replace(/\s+/g, ' ').trim();
}

// Width of one caption token: $math$ is measured as typeset, words by glyph count.
function tokenWidth(tok, fs) {
    const m = /^([^$]*)\$([^$]+)\$([^$]*)$/.exec(tok);
    if (m) {
        let mw = m[2].length * fs * CHAR_W;
        try { mw = measureMathAST(parseLatexToAST(m[2]), fs * 0.95).width || mw; } catch { /* keep estimate */ }
        return mw + (m[1].length + m[3].length) * fs * CHAR_W;
    }
    return tok.length * fs * CHAR_W;
}

// Wrap a caption into lines without ever splitting a $...$ span.
function wrapWords(text, maxW, fs) {
    const tokens = text.match(/[^\s$]*\$[^$]+\$[^\s$]*|[^\s$]+|\$/g) || [];
    const space = fs * 0.30;
    const lines = [];
    let cur = [];
    let curW = 0;
    for (const t of tokens) {
        const w = tokenWidth(t, fs);
        if (cur.length && curW + space + w > maxW) { lines.push({ text: cur.join(' '), w: curW }); cur = [t]; curW = w; }
        else { curW += (cur.length ? space : 0) + w; cur.push(t); }
    }
    if (cur.length) lines.push({ text: cur.join(' '), w: curW });
    return lines;
}

function viewBoxOf(svg) {
    const a = svg.attrs;
    if (a.viewBox) {
        const p = a.viewBox.trim().split(/[\s,]+/).map(Number);
        if (p.length === 4 && p.every(Number.isFinite) && p[2] > 0 && p[3] > 0) return { x: p[0], y: p[1], w: p[2], h: p[3] };
    }
    const w = parseLength(a.width, 0), h = parseLength(a.height, 0);
    return { x: 0, y: 0, w: w > 0 ? w : 300, h: h > 0 ? h : (w > 0 ? w * 0.5 : 150) };
}

const TOP_PAD = 4, BOT_PAD = 6, CAP_GAP = 6;

function computeLayout(params, width, opts) {
    const raw = String((params && (params.rawSvg || params.svg)) || '');
    const svg = raw.includes('<svg') || /<svg/i.test(raw) ? parseXml(raw) : null;
    const vb = svg ? viewBoxOf(svg) : { x: 0, y: 0, w: 300, h: 80 };
    let avail = Math.max(40, Number(width) || 400);
    const pw = parseFloat(params && params.width);
    const maxW = Number.isFinite(pw) && pw > 0 ? Math.min(avail, pw) : avail;
    const scale = Math.max(0.05, Math.min(maxW / vb.w, MAX_SCALE));
    const drawW = vb.w * scale, drawH = vb.h * scale;
    const caption = decodeCaption(params && params.caption);
    const capFs = Math.round(((opts && opts.baseFontSize) || 22) * 0.8 * 10) / 10;
    const capLines = caption ? wrapWords(caption, avail * 0.92, capFs) : [];
    const capLineH = capFs * 1.25;
    const capH = capLines.length ? CAP_GAP + capLines.length * capLineH : 0;
    const total = Math.ceil(TOP_PAD + drawH + BOT_PAD + capH);
    return { svg, vb, scale, drawW, drawH, avail, caption, capFs, capLines, capLineH, capH, total };
}

export function estimateSvgHeight(params, width, opts) {
    try {
        const raw = String((params && (params.rawSvg || params.svg)) || '');
        if (!/<svg/i.test(raw)) return 42;
        const L = computeLayout(params || {}, width, opts);
        return L.svg ? L.total : 42;
    } catch {
        return 60;
    }
}

// ---------------------------------------------------------------------------
// Style cascade
// ---------------------------------------------------------------------------

const INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity', 'font-weight',
    'text-anchor', 'font-family', 'dominant-baseline', 'marker-end', 'marker-start', 'visibility', 'color'];
const PRES = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight',
    'text-anchor', 'dominant-baseline', 'font-family', 'marker-end', 'marker-start', 'display', 'visibility', 'color'];

function specificity(sel) { return (sel.id ? 100 : 0) + sel.classes.length * 10 + (sel.tag ? 1 : 0); }

function computeStyle(node, parent, rules) {
    const st = { fs: parent ? parent.fs : 16 };
    if (parent) for (const k of INHERITED) if (parent[k] !== undefined) st[k] = parent[k];
    const layer = {};
    for (const k of PRES) if (node.attrs[k] !== undefined) layer[k] = String(node.attrs[k]).trim();
    const matched = rules.filter((r) => ruleMatches(r.sel, node) && !r.sel.root).sort((a, b) => specificity(a.sel) - specificity(b.sel) || a.order - b.order);
    for (const r of matched) Object.assign(layer, r.decls);
    if (node.attrs.style) Object.assign(layer, parseDecls(node.attrs.style));
    for (const k of Object.keys(layer)) {
        const v = layer[k];
        if (k === 'font-size') {
            const m = String(v).match(/^([\d.]+)(px|pt|em|rem|%)?$/i);
            if (m) {
                let n = parseFloat(m[1]); const u = (m[2] || 'px').toLowerCase();
                if (u === 'pt') n *= 4 / 3; else if (u === 'em') n *= st.fs; else if (u === 'rem') n *= 16; else if (u === '%') n = st.fs * n / 100;
                if (Number.isFinite(n) && n > 0) st.fs = n;
            }
        } else if (k === 'opacity') {
            st.opacity = parseFloat(v);
        } else if (k === 'display') {
            st.display = v;
        } else if (!k.startsWith('--') && v !== 'inherit') {
            st[k] = v;
        }
    }
    if (st.color && st.fill && /^currentcolor$/i.test(st.fill)) st.fill = st.color;
    if (st.color && st.stroke && /^currentcolor$/i.test(st.stroke)) st.stroke = st.color;
    return st;
}

function collectDefs(root) {
    const ids = {}, gradients = {}, vars = {}, rules = [];
    const walk = (n) => {
        if (n.tag === 'style') {
            const css = n.children.map((c) => c.text || '').join('');
            for (const r of parseStyleSheet(css)) {
                if (r.sel.root || r.sel.any || (!r.sel.tag && !r.sel.classes.length && !r.sel.id)) {
                    for (const k of Object.keys(r.decls)) if (k.startsWith('--')) vars[k] = r.decls[k];
                }
                rules.push(r);
            }
        }
        if (n.attrs && n.attrs.id) ids[n.attrs.id] = n;
        if (n.attrs && n.attrs.style) { const d = parseDecls(n.attrs.style); for (const k of Object.keys(d)) if (k.startsWith('--')) vars[k] = d[k]; }
        for (const c of n.children || []) if (c.tag) walk(c);
    };
    walk(root);
    for (const id of Object.keys(ids)) {
        const n = ids[id];
        if (n.tag === 'lineargradient' || n.tag === 'radialgradient') {
            let g = n;
            if (!g.children.some((c) => c.tag === 'stop')) {
                const ref = (n.attrs.href || n.attrs['xlink:href'] || '').replace(/^#/, '');
                if (ids[ref]) g = ids[ref];
            }
            const stop = g.children.find((c) => c.tag === 'stop');
            if (stop) {
                const d = parseDecls(stop.attrs.style);
                const col = d['stop-color'] || stop.attrs['stop-color'];
                if (col) gradients[id] = col;
            }
        }
    }
    return { ids, gradients, vars, rules };
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

const SKIP = new Set(['animate', 'animatemotion', 'animatetransform', 'set', 'title', 'desc', 'metadata', 'filter', 'clippath', 'mask',
    'foreignobject', 'lineargradient', 'radialgradient', 'script', 'style', 'defs', 'marker', 'pattern', 'symbol', 'stop']);

function areaOf(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a) / 2;
}

function num(v, d = 0) { const n = parseFloat(v); return Number.isFinite(n) ? n : d; }

function finitePts(pts) { return pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])); }

function estWidth(text, fs, bold) { return text.length * fs * CHAR_W * (bold ? 1.06 : 1); }

function isBold(w) { const s = String(w || '').toLowerCase(); return s === 'bold' || s === 'bolder' || (parseInt(s, 10) >= 600); }

export function renderSvgDiagram(ctx, rc, params, startX, startY, availWidth, charCounterRef, opts, ink, roughOpts) {
    let L = null;
    try {
        params = params || {};
        opts = opts || {};
        ink = ink || { color: '#1b3b8c', secondary: '#2952b3', accent: '#b91c1c', alpha: 0.94, widthScale: 1 };
        roughOpts = roughOpts || {};
        charCounterRef = charCounterRef || { count: 1 };
        const raw = String(params.rawSvg || params.svg || '').trim();
        if (!/<svg/i.test(raw)) {
            drawLabelOrMath(ctx, rc, '[Empty SVG Block]', startX + 20, startY + 28, 18, charCounterRef, opts);
            return 42;
        }
        L = computeLayout(params, availWidth, opts);
        if (!L.svg) return 42;
        const defs = collectDefs(L.svg);
        const colorCtx = { vars: defs.vars, gradients: defs.gradients };
        const s = L.scale;
        const offX = startX + (L.avail - L.drawW) / 2 - L.vb.x * s;
        const offY = startY + TOP_PAD - L.vb.y * s;
        const root = [s, 0, 0, s, offX, offY];
        const bounds = { minX: startX - 2, maxX: startX + L.avail + 2 };
        let seedN = 0;
        const nextSeed = () => (charCounterRef.count = (charCounterRef.count || 1) + 1) + (seedN++);

        const base = (o) => ({ ...roughOpts, seed: nextSeed(), ...o });

        const paint = (st, op, pts, closed, area, kind, M, geom) => {
            const fillRaw = st.fill === undefined ? 'black' : st.fill;
            const strokeRaw = st.stroke === undefined ? 'none' : st.stroke;
            const fillC = resolveColor(fillRaw, 'fill', ink, colorCtx) || null;
            const strokeC = resolveColor(strokeRaw, 'stroke', ink, colorCtx) || null;
            if (!fillC && !strokeC) return null;
            const sc = matScale(M);
            const swUser = parseLength(st['stroke-width'], 1);
            const sw = Math.max(1, Math.min(3, swUser * sc * 0.9));
            const small = area < SMALL_AREA;
            const o = base({ strokeWidth: sw });
            if (small) o.roughness = Math.min(roughOpts.roughness ?? 0.75, 0.5);
            const so = (parseFloat(st['stroke-opacity']) || (st['stroke-opacity'] === undefined ? 1 : 0)) * op;
            const fo = (parseFloat(st['fill-opacity']) || (st['fill-opacity'] === undefined ? 1 : 0)) * op;
            const withA = (css, a) => { const c = parseColor(css); return c ? toCss(c, a) : css; };
            o.stroke = strokeC ? withA(strokeC.css, so) : 'none';
            if (fillC && closed !== 'never') {
                if (small) {
                    o.fill = withA(strokeC ? strokeC.pen : fillC.pen, fo);
                    o.fillStyle = 'solid';
                } else {
                    const c = parseColor(fillC.css);
                    o.fill = withA(fillC.kind === 'ink' ? toCss(c, 0.22) : fillC.css, fo);
                    o.fillStyle = 'solid';
                }
            }
            const dash = String(st['stroke-dasharray'] || '').trim();
            if (dash && dash !== 'none' && strokeC) {
                const arr = dash.split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0).map((n) => Math.max(1.5, n * sc));
                if (arr.length && arr.some((n) => n > 0)) o.strokeLineDash = arr.length % 2 ? arr.concat(arr) : arr;
            }
            o.fillWeight = Math.max(0.8, sw * 0.7);
            o.hachureGap = 6;
            return { o, hasFill: !!o.fill, hasStroke: !!strokeC, strokeC };
        };

        const drawPoly = (st, op, M, pts, closed, forceFillOpen) => {
            pts = finitePts(pts);
            if (pts.length < 2) return;
            const area = areaOf(pts);
            const r = paint(st, op, pts, closed ? 'closed' : (forceFillOpen ? 'open' : 'never'), closed || forceFillOpen ? area : 1e9, null, M);
            if (!r) return;
            const { o } = r;
            if (closed) {
                if (pts.length === 2) rc.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], o);
                else rc.polygon(pts, o);
            } else if (o.fill) {
                rc.polygon(pts, { ...o, stroke: 'none', seed: nextSeed() });
                if (r.hasStroke) rc.linearPath(pts, { ...o, fill: undefined, seed: nextSeed() });
            } else if (pts.length === 2) {
                rc.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], o);
            } else {
                rc.linearPath(pts, o);
            }
            return r;
        };

        const arrowAt = (st, op, M, pts, atEnd) => {
            const n = pts.length;
            if (n < 2) return;
            let tip = atEnd ? pts[n - 1] : pts[0], prev = null;
            for (let k = 1; k < n && !prev; k++) {
                const p = atEnd ? pts[n - 1 - k] : pts[k];
                if (Math.hypot(p[0] - tip[0], p[1] - tip[1]) > 0.5) prev = p;
            }
            if (!prev) return;
            const strokeC = resolveColor(st.stroke === undefined ? 'black' : st.stroke, 'stroke', ink, colorCtx);
            const pen = strokeC ? strokeC.pen : ink.color;
            const sw = Math.max(1, parseLength(st['stroke-width'], 1) * matScale(M));
            const len = Math.max(6, Math.min(14, sw * 4.5));
            const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
            const hw = len * 0.4;
            const bx = tip[0] - Math.cos(ang) * len, by = tip[1] - Math.sin(ang) * len;
            const poly = [tip, [bx + Math.sin(ang) * hw, by - Math.cos(ang) * hw], [bx - Math.sin(ang) * hw, by + Math.cos(ang) * hw]];
            const c = parseColor(pen);
            const css = c ? toCss(c, op) : pen;
            rc.polygon(poly, base({ stroke: css, fill: css, fillStyle: 'solid', strokeWidth: 1, roughness: 0.4 }));
        };

        const markers = (st, op, M, pts) => {
            const me = st['marker-end'], ms = st['marker-start'];
            if (me && me !== 'none') arrowAt(st, op, M, pts, true);
            if (ms && ms !== 'none') arrowAt(st, op, M, pts, false);
        };

        const drawText = (node, st, op, M) => {
            const runs = [];
            const gather = (n, nst) => {
                for (const c of n.children) {
                    if (c.text !== undefined) {
                        const t = c.text.replace(/\s+/g, ' ');
                        if (t.trim() || t === ' ') runs.push({ text: t, st: nst, x: c._x, y: c._y, dx: c._dx, dy: c._dy });
                    } else if (c.tag === 'tspan' || c.tag === 'a') {
                        const cst = computeStyle(c, nst, defs.rules);
                        if (cst.display === 'none') continue;
                        const first = runs.length;
                        gather(c, cst);
                        const lst = (v) => (v === undefined ? undefined : num(String(v).split(/[\s,]+/)[0], undefined));
                        if (runs.length > first) {
                            const r0 = runs[first];
                            if (c.attrs.x !== undefined) r0.x = lst(c.attrs.x);
                            if (c.attrs.y !== undefined) r0.y = lst(c.attrs.y);
                            if (c.attrs.dx !== undefined) r0.dx = (r0.dx || 0) + (lst(c.attrs.dx) || 0);
                            if (c.attrs.dy !== undefined) r0.dy = (r0.dy || 0) + (lst(c.attrs.dy) || 0);
                        }
                    }
                }
            };
            gather(node, st);
            if (!runs.length) return;
            const first = (v) => (v === undefined ? undefined : num(String(v).split(/[\s,]+/)[0], undefined));
            let penX = first(node.attrs.x) ?? 0, penY = first(node.attrs.y) ?? 0;
            penX += first(node.attrs.dx) || 0; penY += first(node.attrs.dy) || 0;
            // chunk by explicit x
            const chunks = [];
            let cur = null;
            for (const r of runs) {
                if (!cur || r.x !== undefined) { cur = []; chunks.push(cur); }
                cur.push(r);
            }
            const sc = matScale(M);
            for (const ch of chunks) {
                ch[0].text = ch[0].text.replace(/^\s+/, '');
                ch[ch.length - 1].text = ch[ch.length - 1].text.replace(/\s+$/, '');
                const fsOf = (r) => Math.max(MIN_FONT, Math.min(MAX_FONT, r.st.fs * sc * (isBold(r.st['font-weight']) ? 1.06 : 1)));
                const widths = ch.map((r) => estWidth(r.text, fsOf(r), isBold(r.st['font-weight'])));
                const total = widths.reduce((a, b) => a + b, 0);
                if (ch[0].x !== undefined) penX = ch[0].x;
                if (ch[0].y !== undefined) penY = ch[0].y;
                penX += ch[0].dx || 0; penY += ch[0].dy || 0;
                const [px0, py0] = mapPoint(M, penX, penY);
                const anchor = String(ch[0].st['text-anchor'] || 'start').toLowerCase();
                let x = anchor === 'middle' ? px0 - total / 2 : anchor === 'end' ? px0 - total : px0;
                let y = py0;
                for (let k = 0; k < ch.length; k++) {
                    const r = ch[k];
                    if (k > 0) { x += (r.dx || 0) * sc; y += (r.dy || 0) * sc; }
                    const fs = fsOf(r);
                    const bold = isBold(r.st['font-weight']);
                    const db = String(r.st['dominant-baseline'] || '').toLowerCase();
                    let yy = y;
                    if (db === 'middle' || db === 'central') yy += fs * 0.3; else if (db === 'hanging' || db === 'text-before-edge') yy += fs * 0.75;
                    const col = resolveColor(r.st.fill === undefined ? 'black' : r.st.fill, 'text', ink, colorCtx);
                    if (col === null) { x += widths[k]; continue; }
                    const pen = col ? col.pen : ink.color;
                    const to = { ...opts, ink: { ...ink, color: pen, widthScale: (ink.widthScale || 1) * (bold ? 1.25 : 1), alpha: Math.min(1, (ink.alpha ?? 1) * (op || 1)) } };
                    if (r.text.trim() && x > bounds.minX - 400 && Number.isFinite(x) && Number.isFinite(yy)) {
                        drawLabelOrMath(ctx, rc, r.text.trim(), x + (r.text.startsWith(' ') ? fs * 0.3 : 0), yy, fs, charCounterRef, to);
                    }
                    x += widths[k];
                }
                // advance pen in user units (start anchor semantics)
                penX += total / sc;
                const last = ch[ch.length - 1];
                if (last.y !== undefined) penY = last.y;
            }
        };

        const rrectD = (x, y, w, h, rx, ry) =>
            `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}` +
            `H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`;

        const walk = (node, M, pst, op, depth) => {
            if (depth > 40 || !node.tag) return;
            const tag = node.tag;
            if (SKIP.has(tag) && !(tag === 'symbol' && node._viaUse)) return;
            // A shape that only exists as a moving token (animateMotion child) has no static position.
            if ((node.children || []).some((c) => c.tag && String(c.tag).toLowerCase() === 'animatemotion')) return;
            const st = computeStyle(node, pst, defs.rules);
            if (st.display === 'none') return;
            const myOp = op * (Number.isFinite(st.opacity) ? Math.max(0, Math.min(1, st.opacity)) : 1);
            let m = M;
            if (node.attrs.transform) m = mmul(M, parseTransform(node.attrs.transform));
            const vis = st.visibility !== 'hidden' && st.visibility !== 'collapse';
            const A = node.attrs;
            switch (tag) {
                case 'svg': case 'g': case 'a': case 'symbol': case 'switch': {
                    if (tag === 'svg' && depth > 0) {
                        m = mmul(m, [1, 0, 0, 1, num(A.x), num(A.y)]);
                    }
                    for (const c of node.children) if (c.tag) walk(c, m, st, myOp, depth + 1);
                    return;
                }
                case 'use': {
                    const ref = String(A.href || A['xlink:href'] || '').replace(/^#/, '');
                    const target = defs.ids[ref];
                    if (!target || target === node) return;
                    const mm = mmul(m, [1, 0, 0, 1, num(A.x), num(A.y)]);
                    const clone = Object.create(target);
                    clone._viaUse = true;
                    walk(clone, mm, st, myOp, depth + 1);
                    return;
                }
                default: break;
            }
            if (!vis) return;
            switch (tag) {
                case 'line': {
                    const p1 = mapPoint(m, num(A.x1), num(A.y1)), p2 = mapPoint(m, num(A.x2), num(A.y2));
                    const pts = [p1, p2];
                    const st2 = { ...st, fill: 'none' };
                    drawPoly(st2, myOp, m, pts, false, false);
                    markers(st2, myOp, m, pts);
                    break;
                }
                case 'rect': {
                    const x = num(A.x), y = num(A.y), w = num(A.width), h = num(A.height);
                    if (!(w > 0 && h > 0)) break;
                    let rx = A.rx !== undefined ? parseLength(A.rx, 0) : undefined, ry = A.ry !== undefined ? parseLength(A.ry, 0) : undefined;
                    if (rx === undefined && ry !== undefined) rx = ry;
                    if (ry === undefined && rx !== undefined) ry = rx;
                    rx = Math.min(rx || 0, w / 2); ry = Math.min(ry || 0, h / 2);
                    const sc = matScale(m);
                    const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => mapPoint(m, a, b));
                    if (rx > 0 && ry > 0 && isAxisAligned(m)) {
                        const area = w * h * sc * sc;
                        const r = paint(st, myOp, corners, 'closed', area, null, m);
                        if (r) {
                            const P = mapPoint(m, x, y);
                            rc.path(rrectD(P[0], P[1], w * m[0], h * m[3], rx * Math.abs(m[0]), ry * Math.abs(m[3])), r.o);
                        }
                    } else if (isAxisAligned(m) && m[0] > 0 && m[3] > 0) {
                        const r = paint(st, myOp, corners, 'closed', w * h * sc * sc, null, m);
                        if (r) rc.rectangle(corners[0][0], corners[0][1], w * m[0], h * m[3], r.o);
                    } else if (rx > 0 && ry > 0) {
                        const pts = [];
                        const arc = (cx, cy, a0) => { for (let k = 0; k <= 4; k++) { const a = a0 + (Math.PI / 2) * k / 4; pts.push(mapPoint(m, cx + rx * Math.cos(a), cy + ry * Math.sin(a))); } };
                        arc(x + w - rx, y + ry, -Math.PI / 2); arc(x + w - rx, y + h - ry, 0); arc(x + rx, y + h - ry, Math.PI / 2); arc(x + rx, y + ry, Math.PI);
                        drawPoly(st, myOp, m, pts, true);
                    } else {
                        drawPoly(st, myOp, m, corners, true);
                    }
                    break;
                }
                case 'circle': case 'ellipse': {
                    const cx = num(A.cx), cy = num(A.cy);
                    let rx = tag === 'circle' ? num(A.r) : num(A.rx), ry = tag === 'circle' ? rx : num(A.ry);
                    if (!(rx > 0 && ry > 0)) break;
                    const c = mapPoint(m, cx, cy);
                    if (isAxisAligned(m)) {
                        const w = rx * 2 * Math.abs(m[0]), h = ry * 2 * Math.abs(m[3]);
                        const r = paint(st, myOp, [], 'closed', Math.PI * w * h / 4, null, m);
                        if (r) { if (Math.abs(w - h) < 1e-6) rc.circle(c[0], c[1], w, r.o); else rc.ellipse(c[0], c[1], w, h, r.o); }
                    } else {
                        const pts = [];
                        for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; pts.push(mapPoint(m, cx + rx * Math.cos(a), cy + ry * Math.sin(a))); }
                        drawPoly(st, myOp, m, pts, true);
                    }
                    break;
                }
                case 'polyline': case 'polygon': {
                    const c = String(A.points || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
                    const pts = [];
                    for (let k = 0; k + 1 < c.length; k += 2) pts.push(mapPoint(m, c[k], c[k + 1]));
                    if (pts.length < 2) break;
                    if (tag === 'polygon') drawPoly(st, myOp, m, pts, true);
                    else { drawPoly(st, myOp, m, pts, false, st.fill !== undefined && !/^none$/i.test(st.fill)); markers(st, myOp, m, pts); }
                    break;
                }
                case 'path': {
                    const subs = parseSvgPath(A.d);
                    const hasFill = !(st.fill !== undefined && /^none$/i.test(st.fill));
                    for (const sp of subs) {
                        const pts = sp.pts.map(([a, b]) => mapPoint(m, a, b));
                        if (pts.length === 1) continue;
                        drawPoly(st, myOp, m, pts, sp.closed, hasFill && st.fill !== undefined);
                        if (!sp.closed) markers(st, myOp, m, pts);
                        else if (st['marker-end'] && st['marker-end'] !== 'none') markers(st, myOp, m, pts.concat([pts[0]]));
                    }
                    break;
                }
                case 'text': drawText(node, st, myOp, m); break;
                default: {
                    for (const c of node.children) if (c.tag) walk(c, m, st, myOp, depth + 1);
                }
            }
        };

        const rootStyleParent = { fs: 16 };
        walk(L.svg, root, rootStyleParent, 1, 0);

        // caption
        if (L.capLines.length) {
            const capInk = { ...ink, color: ink.secondary || ink.color };
            const co = { ...opts, ink: capInk };
            let y = startY + TOP_PAD + L.drawH + BOT_PAD + CAP_GAP + L.capFs * 0.9;
            for (const line of L.capLines) {
                const x = startX + Math.max(0, (L.avail - line.w) / 2);
                drawLabelOrMath(ctx, rc, line.text, x, y, L.capFs, charCounterRef, co);
                y += L.capLineH;
            }
        }
        return L.total;
    } catch (err) {
        try { console.warn('[svgAdapter] render failed:', err && err.message ? err.message : err); } catch { /* ignore */ }
        return L ? L.total : estimateSvgHeight(params, availWidth, opts);
    }
}

export default renderSvgDiagram;
