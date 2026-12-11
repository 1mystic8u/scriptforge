/**
 * `[DIAGRAM: image | src=<enc> | alt=<enc> | title=<enc> | width=N | height=N]`
 * draws a (cached) bitmap in a hand-drawn "taped photo" frame. Without `src` it keeps the
 * legacy behaviour of tracing uploaded contours from `state.customContours`.
 */
import * as stateMod from '../../core/state.js';
import { drawLabelOrMath, wrapCellText } from './primitives.js';
import { getImage } from '../imageCache.js';
import { decodeTrace } from '../../pipeline/traceCodec.js';

const PAD = 10;
const MAX_IMG_H = 420;
const CAP_FONT = 18;
const CAP_LINE = 22;
const PH_H = 96;

function dec(v) {
    const s = String(v ?? '');
    try { return decodeURIComponent(s); } catch { return s; }
}

/** Handwriting renderer treats _ ^ \ $ as math; plain captions should not. */
function plain(s) {
    return String(s ?? '').replace(/[\\^_$]/g, ' ').replace(/\s+/g, ' ').trim();
}

function num(v) {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function hostOf(src) {
    if (/^data:/i.test(src)) return 'inline data';
    try {
        const base = typeof document !== 'undefined' && document.baseURI ? document.baseURI : undefined;
        const u = new URL(src, base);
        return u.host || u.pathname.split('/').pop() || '';
    } catch {
        return '';
    }
}

/** Single source of truth for geometry: used by both estimate and render. */
function layout(params, width) {
    const src = dec(params.src).trim();
    const alt = plain(dec(params.alt));
    const title = plain(dec(params.title));
    const caption = title || alt;
    const entry = getImage(src);
    const inner = Math.max(60, width - PAD * 2 - 6);
    const capLines = caption ? wrapCellText(caption, inner, CAP_FONT).slice(0, 2) : [];
    const capH = capLines.length ? capLines.length * CAP_LINE + 6 : 0;
    const L = { src, alt, caption, capLines, capH, entry, mode: 'ready' };

    if (entry.status === 'ready' && !entry.tainted && entry.w > 0 && entry.h > 0) {
        let w = num(params.width) || entry.w;
        let h = num(params.height) || 0;
        w = Math.min(w, inner);
        if (!h) h = w * entry.h / entry.w;
        else if (!num(params.width)) w = Math.min(inner, h * entry.w / entry.h);
        if (h > MAX_IMG_H) { w *= MAX_IMG_H / h; h = MAX_IMG_H; }
        L.imgW = w;
        L.imgH = h;
        L.boxW = w + PAD * 2;
        L.height = h + PAD * 2 + capH + 10;
    } else {
        L.mode = entry.status === 'loading' ? 'loading' : (entry.status === 'ready' ? 'blocked' : 'error');
        L.boxW = Math.min(width - 6, 460);
        L.height = PH_H + capH + 10;
    }
    return L;
}

export function estimateImageHeight(params, width) {
    try {
        if (!params || !params.src) return 54;
        return Math.ceil(layout(params, width).height);
    } catch {
        return 54;
    }
}

function frameOpts(roughOpts, opts, counter, extra = {}) {
    return {
        ...roughOpts,
        roughness: Math.max(0.6, (opts.diagRoughness ?? 0.55) * 1.1),
        bowing: opts.diagBowing ?? 0.6,
        seed: counter.count++,
        fill: undefined,
        ...extra
    };
}

function drawCaption(ctx, rc, L, x, y, counter, opts) {
    let cy = y + CAP_LINE - 4;
    for (const line of L.capLines) {
        drawLabelOrMath(ctx, rc, line, x, cy, CAP_FONT, counter, opts);
        cy += CAP_LINE;
    }
}

function drawPlaceholder(ctx, rc, L, x, y, counter, opts, ink, roughOpts) {
    const w = L.boxW;
    const h = PH_H;
    const dashed = L.mode === 'loading';
    rc.rectangle(x + 3, y + 3, w, h, frameOpts(roughOpts, opts, counter, {
        stroke: ink.color,
        strokeWidth: 1.4 * (ink.widthScale || 1),
        ...(dashed ? { strokeLineDash: [7, 6] } : {})
    }));
    const ix = x + 24;
    const iy = y + 3 + h / 2 - 16;
    if (L.mode !== 'loading') {
        rc.rectangle(ix, iy, 32, 32, frameOpts(roughOpts, opts, counter, { stroke: ink.accent || ink.color, strokeWidth: 1.3 }));
        rc.line(ix + 4, iy + 4, ix + 28, iy + 28, frameOpts(roughOpts, opts, counter, { stroke: ink.accent || ink.color, strokeWidth: 1.3 }));
        rc.line(ix + 28, iy + 4, ix + 4, iy + 28, frameOpts(roughOpts, opts, counter, { stroke: ink.accent || ink.color, strokeWidth: 1.3 }));
    }
    const tx = x + 72;
    const main = L.mode === 'loading' ? 'loading image...' :
        L.mode === 'blocked' ? 'image blocked by CORS' : 'image not found';
    drawLabelOrMath(ctx, rc, main, tx, y + 3 + h / 2 - 6, 19, counter, opts);
    const host = plain(hostOf(L.src));
    const note = L.alt ? (host ? `${L.alt} - ${host}` : L.alt) : host;
    if (note) {
        const clipped = note.length > 60 ? note.slice(0, 57) + '...' : note;
        drawLabelOrMath(ctx, rc, clipped, tx, y + 3 + h / 2 + 18, 14, counter, opts);
    }
    if (L.capLines.length && L.alt) {
        // alt already shown inside the frame; no extra caption for placeholders
    }
}

function drawTape(ctx, cx, cy, angle) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#e8d48a';
    ctx.fillRect(-16, -6, 32, 12);
    ctx.restore();
}


// ---- encoded trace (`[DIAGRAM: custom_image | trace=<code> | label=...]`) --------------------------
const TRACE_CACHE = new Map();
function getTrace(code) {
    const key = String(code || '');
    if (TRACE_CACHE.has(key)) return TRACE_CACHE.get(key);
    const t = decodeTrace(key);
    if (TRACE_CACHE.size > 12) TRACE_CACHE.delete(TRACE_CACHE.keys().next().value);
    TRACE_CACHE.set(key, t);
    return t;
}
const TRACE_MAX_H = 380;
function traceGeom(t, availWidth, params) {
    const maxW = Math.max(80, availWidth - 30);
    const want = num(params && (params.width || params.w));
    let s = Math.min(maxW / t.width, 1.15);
    if (want) s = Math.min(s, want / t.width);
    if (t.height * s > TRACE_MAX_H) s = TRACE_MAX_H / t.height;
    const w = t.width * s, h = t.height * s;
    const cap = plain(dec(params && params.label));
    return { s, w, h, cap, height: h + 16 + (cap ? 30 : 0) };
}
export function estimateTraceHeight(params, availWidth) {
    const t = getTrace(params && params.trace);
    if (!t) return 54;
    return traceGeom(t, availWidth || 640, params).height;
}
function renderTrace(ctx, rc, t, params, startX, startY, availWidth, counter, opts, ink, roughOpts) {
    const g = traceGeom(t, availWidth, params);
    const ox = startX + 15 + Math.max(0, (availWidth - 30 - g.w) / 2), oy = startY + 8;
    const wScale = ink.widthScale || 1;
    const rough = (opts.diagRoughness ?? 0.55) * 0.35;
    const bow = (opts.diagBowing ?? 0.6) * 0.4;
    for (const st of t.strokes) {
        const pts = st.pts.map((p) => [ox + p[0] * g.s, oy + p[1] * g.s]);
        if (pts.length < 2) continue;
        const o = {
            ...roughOpts,
            strokeWidth: (st.fill ? 0.9 : 1.4) * wScale,
            roughness: st.fill ? rough * 1.4 : rough,
            bowing: bow,
            disableMultiStroke: true,
            seed: counter.count++
        };
        if (rc) {
            if (pts.length === 2) rc.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], o);
            else rc.curve(pts, { ...o, curveFitting: 0.95, curveTightness: 0 });
        } else {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.stroke();
        }
    }
    if (g.cap) drawLabelOrMath(ctx, rc, g.cap, startX + 24, oy + g.h + 20, 17, counter, opts);
    return g.height;
}

export function renderCustomImage(ctx, rc, params, startX, startY, availWidth, charCounterRef, opts, ink, roughOpts) {
    params = params || {};
    opts = opts || {};
    ink = ink || { color: '#1b3b8c', widthScale: 1 };
    roughOpts = roughOpts || {};
    const counter = charCounterRef || { count: 1 };

    if (params.src) {
        try {
            const L = layout(params, availWidth);
            const x = startX;
            const y = startY;
            if (L.mode === 'ready') {
                const ix = x + PAD + 3;
                const iy = y + PAD;
                ctx.save();
                try {
                    ctx.globalCompositeOperation = 'multiply';
                    ctx.globalAlpha = 0.92;
                    ctx.drawImage(L.entry.img, ix, iy, L.imgW, L.imgH);
                } catch (err) {
                    console.warn('[ScriptForge] drawImage failed:', err);
                }
                ctx.restore();
                if (rc) {
                    rc.rectangle(ix - 5, iy - 5, L.imgW + 10, L.imgH + 10, frameOpts(roughOpts, opts, counter, {
                        stroke: ink.color,
                        strokeWidth: 1.5 * (ink.widthScale || 1)
                    }));
                }
                drawTape(ctx, ix - 2, iy - 3, -0.6);
                drawTape(ctx, ix + L.imgW + 2, iy - 3, 0.6);
                drawCaption(ctx, rc, L, ix, iy + L.imgH + 8, counter, opts);
            } else if (rc) {
                drawPlaceholder(ctx, rc, L, x, y, counter, opts, ink, roughOpts);
                if (L.capLines.length && !L.alt) drawCaption(ctx, rc, L, x + 6, y + PH_H + 8, counter, opts);
            }
            return L.height;
        } catch (err) {
            console.warn('[ScriptForge] image render failed:', err);
            return 54;
        }
    }

    if (params.trace) {
        try {
            const t = getTrace(params.trace);
            if (t) return renderTrace(ctx, rc, t, params, startX, startY, availWidth, counter, opts, ink, roughOpts);
            drawLabelOrMath(ctx, rc, '[Trace data is damaged - re-run Image Tracer]', startX + 24, startY + 32, 18, counter, opts);
            return 54;
        } catch (err) {
            console.warn('[ScriptForge] trace render failed:', err);
            return 54;
        }
    }

    const stateObj = stateMod.state || stateMod.default || stateMod;
    const contours = (stateObj && (stateObj.customContours || stateObj.customDiagramContours)) ||
                     (typeof window !== 'undefined' ? window.customDiagramContours : null);

    if (!Array.isArray(contours) || contours.length === 0) {
        drawLabelOrMath(ctx, rc, '[Upload a diagram image to trace 1px centerlines]', startX + 24, startY + 32, 18, charCounterRef, opts);
        return 54;
    }

    const boxH = 185;
    const scale = 0.90;
    for (const poly of contours) {
        if (Array.isArray(poly) && poly.length >= 2) {
            const transformed = poly.map(([px, py]) => [startX + 30 + px * scale, startY + 8 + py * scale]);
            rc.curve(transformed, {
                ...roughOpts,
                strokeWidth: 1.45 * (ink.widthScale || 1.0),
                roughness: (opts.diagRoughness ?? 0.55) * 0.42,
                bowing: (opts.diagBowing ?? 0.60) * 0.48,
                seed: counter.count++
            });
        }
    }

    const caption = params.label || 'Fig: 1px Centerline Skeletonized Diagram';
    drawLabelOrMath(ctx, rc, caption, startX + 42, startY + boxH + 4, 18, charCounterRef, opts);
    return boxH + 24;
}

export const drawCustomImage = renderCustomImage;
export default renderCustomImage;
