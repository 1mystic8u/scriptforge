/**
 * ScriptForge hand-drawn markdown table (rich-note diagram type `mdtable`).
 *
 *   [DIAGRAM: mdtable | data=<enc JSON {"header":[..],"align":[..],"rows":[[..],..]}>]
 */

import { drawHandwrittenWord } from '../glyph.js';
import { drawLabelOrMath, rLine } from './primitives.js';
import {
    decodeParam, counterOf, baseFont, mathMetrics, plainWidth, SPACE_W, CHAR_W,
    strokeOpts, withInk, scaled
} from './codeblock.js';

// ---------------------------------------------------------------------------
// inline markdown -> styled tokens
// ---------------------------------------------------------------------------

function tokenizeInline(src) {
    const s = String(src ?? '').replace(/<br\s*\/?>/gi, '\n');
    const tokens = []; // {kind:'word'|'math'|'break', text, bold, strike, code}
    let bold = false;
    let strike = false;
    let code = false;
    let emOpen = false;
    let buf = '';
    const flush = () => {
        if (buf) tokens.push({ kind: 'word', text: buf, bold, strike, code });
        buf = '';
    };
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        const two = s.slice(i, i + 2);
        if (!code && (two === '**' || two === '__')) { flush(); bold = !bold; i++; continue; }
        if (!code && two === '~~') { flush(); strike = !strike; i++; continue; }
        if (ch === '`') { flush(); code = !code; continue; }
        if (!code && ch === '$') {
            const m = s.slice(i).match(/^\$(?=\S)([^$\n]*?\S)\$/);
            if (m) {
                flush();
                tokens.push({ kind: 'math', text: m[1], bold, strike, code: false });
                i += m[0].length - 1;
                continue;
            }
        }
        if (!code && ch === '*') {
            if (emOpen) { emOpen = false; continue; }
            const closeIdx = s.indexOf('*', i + 1);
            if (s[i + 1] !== ' ' && closeIdx > i + 1 && s[closeIdx + 1] !== '*') { emOpen = true; continue; }
        }
        if (ch === '\n') { flush(); tokens.push({ kind: 'break' }); continue; }
        if (/\s/.test(ch) && !code) { flush(); tokens.push({ kind: 'space' }); continue; }
        buf += ch;
    }
    flush();
    return tokens;
}

function tokenMetrics(tok, fs) {
    if (tok.kind === 'math') {
        const m = mathMetrics(tok.text, fs);
        return { w: m.width, asc: m.ascent, desc: m.descent };
    }
    if (tok.kind === 'word') {
        return { w: plainWidth(tok.text, fs) + (tok.bold ? 0.6 : 0), asc: fs * 0.82, desc: fs * 0.3 };
    }
    return { w: SPACE_W * fs, asc: fs * 0.82, desc: fs * 0.3 };
}

/** Greedy wrap of one cell. Returns lines: {items:[{tok,x,w}], w, asc, desc}. */
function wrapCell(tokens, fs, maxW) {
    const lines = [];
    let cur = { items: [], w: 0, asc: fs * 0.82, desc: fs * 0.3 };
    const push = () => { lines.push(cur); cur = { items: [], w: 0, asc: fs * 0.82, desc: fs * 0.3 }; };
    let pendingSpace = false;
    for (const tok of tokens) {
        if (tok.kind === 'break') { push(); pendingSpace = false; continue; }
        if (tok.kind === 'space') { pendingSpace = cur.items.length > 0; continue; }
        const m = tokenMetrics(tok, fs);
        const gap = pendingSpace ? SPACE_W * fs : 0;
        if (cur.items.length && cur.w + gap + m.w > maxW) {
            push();
            cur.items.push({ tok, x: 0, w: m.w });
            cur.w = m.w;
        } else {
            cur.items.push({ tok, x: cur.w + gap, w: m.w });
            cur.w += gap + m.w;
        }
        cur.asc = Math.max(cur.asc, m.asc + 1);
        cur.desc = Math.max(cur.desc, m.desc + 1);
        pendingSpace = false;
    }
    if (cur.items.length || !lines.length) push();
    return lines;
}

// ---------------------------------------------------------------------------
// layout
// ---------------------------------------------------------------------------

function parseData(params) {
    let data = {};
    try {
        data = JSON.parse(decodeParam(params && params.data) || '{}') || {};
    } catch {
        data = {};
    }
    const header = Array.isArray(data.header) ? data.header.map((c) => String(c ?? '')) : [];
    const rowsIn = Array.isArray(data.rows) ? data.rows : [];
    let cols = header.length;
    for (const r of rowsIn) if (Array.isArray(r)) cols = Math.max(cols, r.length);
    const rows = rowsIn.filter(Array.isArray).map((r) => {
        const out = r.map((c) => String(c ?? ''));
        while (out.length < cols) out.push('');
        return out;
    });
    while (header.length < cols) header.push('');
    const align = Array.isArray(data.align) ? data.align : [];
    return { header, rows, cols, align: Array.from({ length: cols }, (_, i) => align[i] || 'left') };
}

function layoutTable(params, width, opts) {
    const d = parseData(params);
    if (!d.cols) return { empty: true, height: 24, width };
    const base = baseFont(opts);
    const factor = d.cols <= 3 ? 1 : d.cols === 4 ? 0.92 : d.cols <= 6 ? 0.84 : 0.75;
    let fs = Math.max(10, base * 0.82 * factor);
    const padX = 9;
    const padY = 5;

    const allRows = [d.header, ...d.rows];
    const tokRows = allRows.map((r) => r.map((c) => tokenizeInline(c)));

    let built = null;
    for (let attempt = 0; attempt < 6; attempt++) {
        const nat = new Array(d.cols).fill(0);
        const min = new Array(d.cols).fill(0);
        tokRows.forEach((r, ri) => r.forEach((toks, ci) => {
            const f = ri === 0 ? fs * 1.04 : fs;
            let w = 0;
            let longest = 0;
            let pendingSpace = false;
            let lineW = 0;
            for (const t of toks) {
                if (t.kind === 'break') { nat[ci] = Math.max(nat[ci], lineW); lineW = 0; continue; }
                if (t.kind === 'space') { if (lineW > 0) pendingSpace = true; continue; }
                const m = tokenMetrics(t, f);
                lineW += (pendingSpace ? SPACE_W * f : 0) + m.w;
                pendingSpace = false;
                longest = Math.max(longest, m.w);
            }
            w = Math.max(lineW, 0);
            nat[ci] = Math.max(nat[ci], w) + 0;
            min[ci] = Math.max(min[ci], longest);
        }));
        const natW = nat.map((w) => w + 2 * padX);
        const minW = min.map((w) => Math.min(w, Infinity) + 2 * padX);
        const sumNat = natW.reduce((a, b) => a + b, 0);
        const sumMin = minW.reduce((a, b) => a + b, 0);
        if (sumMin > width + 0.5 && attempt < 5 && fs > 10) {
            fs *= 0.9;
            continue;
        }
        let colW;
        let k = 1;
        if (sumMin > width + 0.5) {
            // cannot fit even at the smallest font: lay out at minimum widths and scale down uniformly
            colW = minW.slice();
            k = width / sumMin;
        } else if (sumNat <= width) {
            const extra = width - sumNat;
            colW = natW.map((w) => w + extra * (w / sumNat));
        } else {
            const spare = width - sumMin;
            const want = natW.map((w, i) => Math.max(0, w - minW[i]));
            const wantSum = want.reduce((a, b) => a + b, 0) || 1;
            colW = minW.map((w, i) => w + spare * (want[i] / wantSum));
        }
        built = { colW, k, fs };
        break;
    }
    if (!built) built = { colW: new Array(d.cols).fill(width / d.cols), k: 1, fs };

    const tw = built.colW.reduce((a, b) => a + b, 0);
    const layoutW = built.k < 1 ? tw : width;
    const rowsL = tokRows.map((r, ri) => {
        const f = ri === 0 ? built.fs * 1.04 : built.fs;
        const cells = r.map((toks, ci) => wrapCell(toks, f, Math.max(8, built.colW[ci] - 2 * padX)));
        let asc = 0;
        let h = 0;
        cells.forEach((lines) => {
            let hh = 0;
            lines.forEach((ln) => { hh += ln.asc + ln.desc + 2; });
            h = Math.max(h, hh);
            asc = Math.max(asc, lines[0] ? lines[0].asc : 0);
        });
        return { cells, h: h + 2 * padY, fs: f };
    });
    const total = rowsL.reduce((a, r) => a + r.h, 0) + 6;
    return {
        empty: false, d, fs: built.fs, colW: built.colW, k: built.k, layoutW, rowsL, padX, padY,
        innerHeight: total, height: total * built.k + 6
    };
}

export function estimateMdTableHeight(params, width, opts = {}) {
    try {
        return layoutTable(params, width, opts).height;
    } catch {
        return 40;
    }
}

export function renderMdTable(ctx, rc, params, x, y, width, counter, opts, ink, roughOpts) {
    try {
        const L = layoutTable(params, width, opts || {});
        if (L.empty) return L.height;
        const c = counterOf(counter);
        const inkP = ink || {};
        const main = inkP.color || '#1b3b8c';
        const sec = inkP.secondary || main;
        const acc = inkP.accent || main;
        const oMain = withInk(opts, inkP, main);
        const oCode = withInk(opts, inkP, acc);

        scaled(ctx, x, y, L.k, () => {
            const X0 = L.k < 1 ? 0 : x;
            const Y0 = L.k < 1 ? 0 : y;
            const W = L.layoutW;
            const colX = [X0];
            L.colW.forEach((w) => colX.push(colX[colX.length - 1] + w));

            let cy = Y0 + 3;
            L.rowsL.forEach((row, ri) => {
                // cell contents
                row.cells.forEach((lines, ci) => {
                    const cellL = colX[ci] + L.padX;
                    const cellW = L.colW[ci] - 2 * L.padX;
                    let ly = cy + L.padY;
                    lines.forEach((ln) => {
                        const baseline = ly + ln.asc;
                        const al = L.d.align[ci];
                        const off = al === 'right' ? cellW - ln.w : al === 'center' ? (cellW - ln.w) / 2 : 0;
                        for (const it of ln.items) {
                            const tx = cellL + Math.max(0, off) + it.x;
                            const t = it.tok;
                            const o = t.code ? oCode : oMain;
                            if (t.kind === 'math') {
                                drawLabelOrMath(ctx, rc, `$${t.text}$`, tx, baseline, row.fs * 0.95 / 0.95, c, o);
                            } else {
                                const isHead = ri === 0;
                                const c0 = c.count;
                                drawHandwrittenWord(ctx, t.text, tx, baseline, row.fs, c, o);
                                if (t.bold || isHead) { c.count = c0; drawHandwrittenWord(ctx, t.text, tx + 0.6, baseline, row.fs, c, o); }
                            }
                            if (t.strike) {
                                rLine(rc, ctx, tx, baseline - row.fs * 0.28, tx + it.w, baseline - row.fs * 0.28,
                                    strokeOpts(roughOpts, inkP, c, { strokeWidth: 1.1, roughness: 0.5 }));
                            }
                        }
                        ly += ln.asc + ln.desc + 2;
                    });
                });
                cy += row.h;

                if (ri === 0) {
                    // header underline: double stroke
                    rLine(rc, ctx, X0, cy, X0 + W, cy, strokeOpts(roughOpts, inkP, c, { strokeWidth: 2.2 }));
                    rLine(rc, ctx, X0 + 2, cy + 3.2, X0 + W - 2, cy + 3.2,
                        strokeOpts(roughOpts, inkP, c, { strokeWidth: 1.1 }));
                    cy += 3;
                } else if (ri < L.rowsL.length - 1) {
                    rLine(rc, ctx, X0, cy, X0 + W, cy,
                        strokeOpts(roughOpts, inkP, c, { stroke: sec, strokeWidth: 0.8, roughness: 0.6 }));
                } else {
                    rLine(rc, ctx, X0, cy, X0 + W, cy,
                        strokeOpts(roughOpts, inkP, c, { strokeWidth: 1.3 }));
                }
            });

            // faint column rules
            for (let ci = 1; ci < L.colW.length; ci++) {
                rLine(rc, ctx, colX[ci], Y0 + 5, colX[ci], cy - 2,
                    strokeOpts(roughOpts, inkP, c, { stroke: sec, strokeWidth: 0.7, roughness: 0.5 }));
            }
        });
        return L.height;
    } catch (err) {
        console.warn('[mdtable] render failed', err && err.message);
        return estimateMdTableHeight(params, width, opts || {});
    }
}

void CHAR_W;
export default renderMdTable;
