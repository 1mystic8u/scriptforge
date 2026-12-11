/**
 * ScriptForge offline Mermaid chart kinds: gantt, journey, timeline.
 *
 *   planMermaidChart(src, width, opts) -> null | { height, draw(ctx, rc, x, y, counter, opts, ink, roughOpts) }
 *
 * Returns null when the first meaningful line is not one of those kinds.
 * `height` equals the height draw() uses. Never throws: on a failed parse the
 * plan still returns a small, valid block.
 */

import { rLine, rRect, rPolygon, rCircle, rCurve } from './primitives.js';
import { counterOf, baseFont, textWidth, drawText, drawRoundedBox, withInk } from './codeblock.js';

const MAX_ITEMS = 200;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

function preprocess(src) {
    let text = String(src ?? '').replace(/\r\n?/g, '\n');
    text = text.replace(/^\s*---\n[\s\S]*?\n---\s*\n/, '');
    text = text.replace(/%%\{[\s\S]*?\}%%/g, '');
    const lines = [];
    for (const raw of text.split('\n')) {
        let l = raw;
        const ci = l.indexOf('%%');
        if (ci >= 0) l = l.slice(0, ci);
        l = l.replace(/\s+$/, '');
        if (l.trim()) lines.push(l.trim());
    }
    return lines;
}

function cleanText(s) {
    let t = String(s ?? '').trim();
    if (t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"') t = t.slice(1, -1);
    t = t.replace(/<br\s*\/?>/gi, ' ').replace(/<\/?(?:b|i|u|strong|em|span|small|p|div|code)[^>]*>/gi, '');
    t = t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    return t.replace(/\s+/g, ' ').trim();
}

/** Word-wrap to maxW; over-long words are broken so every line fits. */
function wrap(text, fs, maxW) {
    const out = [];
    const words = String(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    let cur = '';
    const push = () => { if (cur) out.push(cur); cur = ''; };
    for (let w of words) {
        while (textWidth(w, fs) > maxW && w.length > 1 && !w.includes('$')) {
            let n = w.length - 1;
            while (n > 1 && textWidth(w.slice(0, n), fs) > maxW) n--;
            push();
            out.push(w.slice(0, n));
            w = w.slice(n);
        }
        const test = cur ? `${cur} ${w}` : w;
        if (cur && textWidth(test, fs) > maxW) { push(); cur = w; } else cur = test;
    }
    push();
    return out.length ? out : [''];
}

function clampLines(lines, n) {
    if (lines.length <= n) return lines;
    const r = lines.slice(0, n);
    r[n - 1] = `${r[n - 1].replace(/\s+$/, '')}...`;
    return r;
}

function linesW(lines, fs) {
    let w = 0;
    for (const l of lines) w = Math.max(w, textWidth(l, fs));
    return w;
}

function styleOf(ink, roughOpts, opts) {
    const main = (ink && ink.color) || '#1b3b8c';
    const sec = (ink && ink.secondary) || main;
    const acc = (ink && ink.accent) || main;
    const baseW = ((roughOpts && roughOpts.strokeWidth) || 1.6) * ((ink && ink.widthScale) || 1);
    const so = { ...(roughOpts || {}), stroke: (roughOpts && roughOpts.stroke) || main, strokeWidth: baseW };
    const palette = [main, acc, '#2f855a', '#b7791f', '#6b46c1', '#2b6cb0', '#c05621', '#97266d'];
    return { main, sec, acc, baseW, so, palette };
}

function alpha(ctx, a, fn) {
    if (!ctx || typeof ctx.save !== 'function') return fn();
    ctx.save();
    ctx.globalAlpha = a;
    try { return fn(); } finally { ctx.restore(); }
}

function tint(ctx, x, y, w, h, color, a) {
    if (!ctx || typeof ctx.fillRect !== 'function' || !(w > 0) || !(h > 0)) return;
    alpha(ctx, a, () => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); });
}

/** Centered / bold text drawing on top of drawText. */
function makeTexter(ctx, rc, c, opts, ink) {
    return (str, x, by, fs, color, o = {}) => {
        const oo = withInk(opts, ink, color);
        let tx = x;
        const w = textWidth(str, fs);
        if (o.align === 'center') tx = x - w / 2;
        else if (o.align === 'right') tx = x - w;
        if (o.clampMin !== undefined) tx = Math.max(o.clampMin, tx);
        if (o.clampMax !== undefined) tx = Math.min(o.clampMax - w, tx);
        try {
            const before = c.count;
            drawText(ctx, rc, str, tx, by, fs, c, oo);
            if (o.bold) {
                const after = c.count;
                c.count = before;
                drawText(ctx, rc, str, tx + 0.7, by, fs, c, oo);
                c.count = after;
            }
        } catch (err) {
            console.warn('[charts] text failed', err && err.message);
        }
        return w;
    };
}

// ---------------------------------------------------------------------------
// detection
// ---------------------------------------------------------------------------

function detect(lines) {
    if (!lines.length) return null;
    const m = lines[0].match(/^(gantt|journey|timeline)\b/i);
    return m ? m[1].toLowerCase() : null;
}

// ---------------------------------------------------------------------------
// GANTT
// ---------------------------------------------------------------------------

const DAY = 86400000;

function parseDate(tok, order) {
    const s = String(tok).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
    let y; let mo; let d; let hh = 0; let mm = 0;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; hh = +(m[4] || 0); mm = +(m[5] || 0); }
    else {
        m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T](\d{1,2}):(\d{2}))?$/);
        if (!m) {
            m = s.match(/^(\d{1,2}):(\d{2})$/);
            if (m) return { t: (+m[1] * 60 + +m[2]) / 1440, kind: 'time' };
            return null;
        }
        if (order === 'mdy') { mo = +m[1]; d = +m[2]; } else { d = +m[1]; mo = +m[2]; }
        y = +m[3]; hh = +(m[4] || 0); mm = +(m[5] || 0);
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const t = Date.UTC(y, mo - 1, d, hh, mm) / DAY;
    return Number.isFinite(t) ? { t, kind: 'date' } : null;
}

function parseDuration(tok) {
    const m = String(tok).trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|M|y)$/);
    if (!m) return null;
    const n = parseFloat(m[1]);
    const mult = { ms: 1 / 86400000, s: 1 / 86400, m: 1 / 1440, h: 1 / 24, d: 1, w: 7, M: 30, y: 365 }[m[2]];
    return n * mult;
}

function parseGantt(lines) {
    const M = { title: '', rows: [], mode: 'date', order: 'dmy' };
    let dateFormat = 'YYYY-MM-DD';
    const sections = [];
    let curSection = null;
    const byId = new Map();
    const raw = [];
    for (const line of lines.slice(1)) {
        let m;
        if ((m = line.match(/^title\s+(.*)$/i))) { M.title = cleanText(m[1]); continue; }
        if ((m = line.match(/^dateFormat\s+(.*)$/i))) { dateFormat = m[1].trim(); continue; }
        if (/^(axisFormat|tickInterval|excludes|includes|todayMarker|weekday|weekend|topAxis|inclusiveEndDates|accTitle|accDescr|click|vert)\b/i.test(line)) continue;
        if ((m = line.match(/^section\s*(.*)$/i))) {
            curSection = { name: cleanText(m[1]) };
            sections.push(curSection);
            raw.push({ section: curSection });
            continue;
        }
        const ci = line.indexOf(':');
        if (ci < 0 || raw.length > MAX_ITEMS) continue;
        raw.push({ task: true, label: cleanText(line.slice(0, ci)), meta: line.slice(ci + 1).split(',').map((s) => s.trim()).filter((s) => s.length), section: curSection });
    }
    if (/^DD|^D\//.test(dateFormat)) M.order = 'dmy';
    else if (/^MM/.test(dateFormat)) M.order = 'mdy';
    const numericFmt = /^(x|X)$/.test(dateFormat);

    const toTime = (tok) => {
        const d = parseDate(tok, M.order);
        if (d && !numericFmt) return d.t;
        if (/^-?\d+(?:\.\d+)?$/.test(tok)) return parseFloat(tok);
        return d ? d.t : null;
    };
    const anyDate = raw.some((r) => r.task && r.meta.some((t) => { const d = parseDate(t, M.order); return d && d.kind === 'date'; }));
    M.mode = anyDate && !numericFmt ? 'date' : 'num';

    let prevEnd = null;
    let cur = null;
    for (const r of raw) {
        if (!r.task) { M.rows.push({ section: r.section.name }); continue; }
        const tags = { crit: false, done: false, active: false, milestone: false };
        const meta = r.meta.slice();
        while (meta.length && Object.prototype.hasOwnProperty.call(tags, meta[0].toLowerCase())) tags[meta.shift().toLowerCase()] = true;
        let id = null; let startTok = null; let endTok = null;
        if (meta.length >= 3) { id = meta[0]; startTok = meta[1]; endTok = meta[2]; }
        else if (meta.length === 2) { startTok = meta[0]; endTok = meta[1]; }
        else if (meta.length === 1) { endTok = meta[0]; }
        // two tokens where the first is an id and the second a duration/end
        if (meta.length === 2 && toTime(meta[0]) === null && !/^(after|until)\b/i.test(meta[0]) && parseDuration(meta[0]) === null) {
            id = meta[0]; startTok = null; endTok = meta[1];
        }
        let start = null;
        if (startTok) {
            const am = startTok.match(/^after\s+(.+)$/i);
            if (am) {
                let mx = null;
                for (const dep of am[1].split(/\s+/)) {
                    const o = byId.get(dep);
                    if (o && (mx === null || o.end > mx)) mx = o.end;
                }
                start = mx;
            } else start = toTime(startTok);
        }
        if (start === null) start = prevEnd !== null ? prevEnd : (M.mode === 'date' ? Date.UTC(2024, 0, 1) / DAY : 0);
        let end = null;
        if (endTok) {
            const um = endTok.match(/^until\s+(.+)$/i);
            if (um) { const o = byId.get(um[1].trim()); if (o) end = o.start; }
            else {
                const dur = parseDuration(endTok);
                if (dur !== null) end = start + dur;
                else {
                    const t = toTime(endTok);
                    if (t !== null) end = t;
                }
            }
        }
        if (tags.milestone) end = start;
        else if (end === null || !(end >= start)) end = start + (M.mode === 'date' ? 1 : 1);
        cur = { label: r.label || '(task)', start, end, ...tags, id };
        if (id) byId.set(id, cur);
        prevEnd = end;
        M.rows.push(cur);
    }
    M.tasks = M.rows.filter((r) => r.label !== undefined);
    return M;
}

function niceStep(span, count, mode) {
    const raw = span / count;
    if (mode === 'date') {
        const steps = [1 / 24, 0.25, 0.5, 1, 2, 3, 7, 14, 30, 61, 91, 183, 365, 730, 1825, 3650];
        for (const s of steps) if (s >= raw) return s;
        return steps[steps.length - 1];
    }
    const p = 10 ** Math.floor(Math.log10(raw || 1));
    for (const f of [1, 2, 2.5, 5, 10]) if (f * p >= raw) return f * p;
    return 10 * p;
}

function fmtTick(t, mode, step, span) {
    if (mode === 'date') {
        const d = new Date(Math.round(t * DAY));
        if (!Number.isFinite(d.getTime())) return '';
        if (span < 2) {
            const hh = String(d.getUTCHours()).padStart(2, '0');
            const mi = String(d.getUTCMinutes()).padStart(2, '0');
            return `${hh}:${mi}`;
        }
        if (step >= 365) return String(d.getUTCFullYear());
        if (step >= 28 && span > 200) return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
        return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}`;
    }
    const r = Math.round(t * 100) / 100;
    return String(r);
}

function planGantt(lines, width, base) {
    const M = parseGantt(lines);
    if (!M.tasks.length) return emptyPlan(lines, width, base, 'gantt');
    let fs = base * 0.78 * Math.max(0.75, Math.min(1, width / 520));
    const minFs = base * 0.45;
    let L = null;
    for (;;) {
        L = ganttLayout(M, width, fs);
        if (L.ok || fs <= minFs) break;
        fs = Math.max(minFs, fs * 0.9);
    }
    return { height: L.height, draw: (ctx, rc, x, y, counter, opts, ink, roughOpts) => drawGantt(ctx, rc, x, y, counter, opts, ink, roughOpts, M, L) };
}

function ganttLayout(M, width, fs) {
    const lh = fs * 1.25;
    const pad = 6;
    let maxLab = 0;
    for (const r of M.rows) maxLab = Math.max(maxLab, textWidth(r.section !== undefined ? r.section : r.label, fs));
    const labelW = Math.max(width * 0.2, Math.min(width * (width < 400 ? 0.4 : 0.34), maxLab + 12));
    const chartX = labelW + 8;
    const chartW = Math.max(40, width - chartX - 14);
    const rows = [];
    let yy = 0;
    const titleH = M.title ? lh * 1.5 : 0;
    yy += titleH;
    const axisH = lh + 12;
    const axisY = yy + lh;
    yy += axisH;
    const lineMax = 2;
    for (const r of M.rows) {
        if (r.section !== undefined) {
            const lines = clampLines(wrap(r.section || ' ', fs, labelW - 4), lineMax);
            const h = lines.length * lh + 6;
            rows.push({ r, lines, y: yy, h, sec: true });
            yy += h;
        } else {
            const lines = clampLines(wrap(r.label, fs, labelW - 4), lineMax);
            const h = Math.max(lines.length * lh + 6, lh + 10);
            rows.push({ r, lines, y: yy, h });
            yy += h;
        }
    }
    let t0 = Infinity; let t1 = -Infinity;
    for (const t of M.tasks) { t0 = Math.min(t0, t.start); t1 = Math.max(t1, t.end); }
    if (!Number.isFinite(t0) || !Number.isFinite(t1)) { t0 = 0; t1 = 1; }
    if (t1 - t0 < 1e-9) t1 = t0 + 1;
    const padT = (t1 - t0) * 0.02;
    t0 -= padT; t1 += padT;
    const span = t1 - t0;
    const tickCount = Math.max(2, Math.min(8, Math.floor(chartW / (fs * 4.2))));
    const step = niceStep(span, tickCount, M.mode);
    const ticks = [];
    const startTick = Math.ceil(t0 / step) * step;
    for (let t = startTick; t <= t1 + 1e-9 && ticks.length < 14; t += step) ticks.push(t);
    const tickLabels = ticks.map((t) => fmtTick(t, M.mode, step, span));
    // labels must not collide: thin them if needed
    let keep = 1;
    const need = Math.max(...tickLabels.map((s) => textWidth(s, fs * 0.9)), 10) + 3;
    const spacing = (step / span) * chartW;
    while (spacing * keep < need && keep < 16) keep++;
    const total = yy + 4;
    const ok = labelW + 8 + 40 <= width && maxLab <= (labelW - 4) * lineMax;
    return { fs, lh, pad, labelW, chartX, chartW, rows, titleH, axisY, axisH, t0, t1, span, ticks, tickLabels, keep, height: total, ok: true && ok !== undefined };
}

function drawGantt(ctx, rc, x, y, counter, opts, ink, roughOpts, M, L) {
    try {
        const c = counterOf(counter);
        const S = styleOf(ink, roughOpts, opts);
        const T = makeTexter(ctx, rc, c, opts, ink);
        const fs = L.fs;
        if (M.title) T(M.title, x + (L.chartX + L.chartW) / 2 + 0, y + fs * 1.1, fs * 1.15, S.main, { align: 'center', clampMin: x, clampMax: x + L.chartX + L.chartW });
        const X = (t) => x + L.chartX + ((t - L.t0) / L.span) * L.chartW;
        const top = y + L.axisY + 4;
        const bottom = y + L.height - 4;
        // axis line + ticks + labels
        rLine(rc, ctx, x + L.chartX, top, x + L.chartX + L.chartW, top, { ...S.so, stroke: S.main, strokeWidth: S.baseW, seed: c.count++ });
        L.ticks.forEach((t, i) => {
            const tx = X(t);
            rLine(rc, ctx, tx, top - 4, tx, top + 4, { ...S.so, stroke: S.main, strokeWidth: S.baseW * 0.8, seed: c.count++ });
            if (bottom > top + 10) {
                alpha(ctx, 0.5, () => rLine(rc, ctx, tx, top + 6, tx, bottom, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.5, dash: [3, 6], seed: c.count++ }));
            }
            if (i % L.keep === 0) T(L.tickLabels[i], tx, top - 8, fs * 0.9, S.sec, { align: 'center', clampMin: x, clampMax: x + L.chartX + L.chartW + 4 });
        });
        // rows
        let secIdx = -1;
        L.rows.forEach((row) => {
            const ry = y + row.y;
            if (row.sec) {
                secIdx++;
                const col = S.palette[secIdx % S.palette.length];
                tint(ctx, x, ry, L.chartX + L.chartW, row.h, col, 0.08);
                rLine(rc, ctx, x, ry, x + L.chartX + L.chartW, ry, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.5, seed: c.count++ });
                row.lines.forEach((ln, k) => T(ln, x + 2, ry + L.lh * (k + 0.85) + 2, fs, S.main, { bold: true }));
                return;
            }
            row.lines.forEach((ln, k) => T(ln, x + 6, ry + L.lh * (k + 0.85) + 3, fs, S.main));
            const t = row.r;
            const cy = ry + row.h / 2;
            const bh = Math.min(row.h - 8, L.lh + 2);
            const col = t.crit ? S.acc : S.main;
            const bo = { ...S.so, stroke: col, seed: c.count++ };
            if (t.milestone) {
                const mx = X(t.start);
                const r = Math.min(bh / 2 + 2, 11);
                alpha(ctx, 0.3, () => rPolygon(rc, ctx, [[mx, cy - r], [mx + r, cy], [mx, cy + r], [mx - r, cy]], { ...bo, fill: col, fillStyle: 'solid' }));
                rPolygon(rc, ctx, [[mx, cy - r], [mx + r, cy], [mx, cy + r], [mx - r, cy]], { ...bo, seed: c.count++ });
            } else {
                const bx = Math.max(x + L.chartX, X(t.start));
                const bw = Math.max(5, Math.min(X(t.end), x + L.chartX + L.chartW) - bx);
                const by = cy - bh / 2;
                if (t.done) {
                    const fo = { ...bo, fill: col, fillStyle: 'hachure', hachureGap: 5, fillWeight: 1 };
                    rRect(rc, ctx, bx, by, bw, bh, fo);
                } else if (t.active) {
                    alpha(ctx, 0.28, () => rRect(rc, ctx, bx, by, bw, bh, { ...bo, fill: col, fillStyle: 'solid' }));
                    rRect(rc, ctx, bx, by, bw, bh, { ...bo, seed: c.count++ });
                } else {
                    tint(ctx, bx, by, bw, bh, col, t.crit ? 0.2 : 0.12);
                    rRect(rc, ctx, bx, by, bw, bh, bo);
                }
                if (t.crit && !t.done) rLine(rc, ctx, bx + 2, by + bh - 2, bx + bw - 2, by + 2, { ...S.so, stroke: S.acc, strokeWidth: S.baseW * 0.6, seed: c.count++ });
            }
            if (row.h > 0) {
                alpha(ctx, 0.25, () => rLine(rc, ctx, x, ry + row.h, x + L.chartX + L.chartW, ry + row.h, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.4, seed: c.count++ }));
            }
        });
        // label column divider
        rLine(rc, ctx, x + L.chartX - 4, top, x + L.chartX - 4, bottom, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.5, seed: c.count++ });
    } catch (err) {
        console.warn('[charts] gantt draw failed', err && err.message);
    }
}

// ---------------------------------------------------------------------------
// JOURNEY
// ---------------------------------------------------------------------------

function parseJourney(lines) {
    const M = { title: '', sections: [], tasks: [], actors: [] };
    let cur = null;
    for (const line of lines.slice(1)) {
        let m;
        if ((m = line.match(/^title\s+(.*)$/i))) { M.title = cleanText(m[1]); continue; }
        if ((m = line.match(/^section\s*(.*)$/i))) { cur = { name: cleanText(m[1]), start: M.tasks.length, count: 0 }; M.sections.push(cur); continue; }
        const parts = line.split(':');
        if (parts.length < 2 || M.tasks.length > MAX_ITEMS) continue;
        const name = cleanText(parts[0]);
        const score = Math.max(1, Math.min(5, Math.round(parseFloat(parts[1]) || 3)));
        const actors = (parts.slice(2).join(':') || '').split(',').map(cleanText).filter(Boolean);
        for (const a of actors) if (!M.actors.includes(a)) M.actors.push(a);
        if (!cur) { cur = { name: '', start: 0, count: 0 }; M.sections.push(cur); }
        cur.count++;
        M.tasks.push({ name: name || '(task)', score, actors, sec: M.sections.indexOf(cur) });
    }
    return M;
}

function planJourney(lines, width, base) {
    const M = parseJourney(lines);
    if (!M.tasks.length) return emptyPlan(lines, width, base, 'journey');
    let fs = base * 0.76;
    const L = journeyLayout(M, width, fs);
    return { height: L.height, draw: (ctx, rc, x, y, counter, opts, ink, roughOpts) => drawJourney(ctx, rc, x, y, counter, opts, ink, roughOpts, M, L) };
}

function journeyLayout(M, width, fs) {
    const lh = fs * 1.25;
    const sfs = fs * 0.8;
    const slh = sfs * 1.2;
    const colMin = 74;
    const perRow = Math.max(1, Math.min(M.tasks.length, Math.floor(width / colMin)));
    const colW = Math.min(132, width / perRow);
    const gridW = colW * perRow;
    const gx0 = Math.max(0, (width - gridW) / 2);
    const R = Math.min(13, colW * 0.17 + 4);
    const stepY = R * 2 + 6;
    const plotH = stepY * 4 + R * 2;
    const titleH = M.title ? lh * 1.5 : 0;
    const rows = [];
    let yy = titleH;
    for (let s = 0; s < M.tasks.length; s += perRow) {
        const items = M.tasks.slice(s, s + perRow);
        const secH = lh + 6;
        let labH = 0;
        let actH = 0;
        const prepared = items.map((t) => {
            const nl = clampLines(wrap(t.name, fs, colW - 8), 4);
            const al = t.actors.length ? clampLines(wrap(t.actors.join(', '), sfs, colW - 8), 3) : [];
            labH = Math.max(labH, nl.length * lh);
            actH = Math.max(actH, al.length * slh);
            return { t, nl, al };
        });
        const h = secH + plotH + 8 + labH + (actH ? actH + 4 : 0) + 8;
        rows.push({ y: yy, h, secH, items: prepared, start: s, labH });
        yy += h;
    }
    // legend
    const legend = [];
    let legH = 0;
    if (M.actors.length) {
        let lx = 0; let ly = 0;
        for (let i = 0; i < M.actors.length; i++) {
            const w = textWidth(M.actors[i], sfs) + 26;
            if (lx > 0 && lx + w > width) { lx = 0; ly += slh + 6; }
            legend.push({ i, x: lx, y: ly, w });
            lx += w + 6;
        }
        legH = ly + slh + 6 + 6;
    }
    const legendY = yy + 4;
    const height = yy + (legH ? legH + 4 : 0) + 4;
    return { fs, sfs, lh, slh, perRow, colW, gx0, R, stepY, plotH, titleH, rows, legend, legendY, legH, height, width };
}

function drawFace(rc, ctx, cx, cy, r, score, S, col, c) {
    const o = { ...S.so, stroke: col, seed: c.count++ };
    alpha(ctx, 0.22, () => rCircle(rc, ctx, cx, cy, r, { ...o, fill: col, fillStyle: 'solid' }));
    rCircle(rc, ctx, cx, cy, r, { ...o, seed: c.count++ });
    const ex = r * 0.36; const ey = cy - r * 0.2;
    rCircle(rc, ctx, cx - ex, ey, 0.9, { ...o, fill: col, fillStyle: 'solid', strokeWidth: S.baseW * 0.8, seed: c.count++ });
    rCircle(rc, ctx, cx + ex, ey, 0.9, { ...o, fill: col, fillStyle: 'solid', strokeWidth: S.baseW * 0.8, seed: c.count++ });
    const mw = r * 0.5; const my = cy + r * 0.38;
    const mo = { ...S.so, stroke: col, strokeWidth: S.baseW * 0.8, seed: c.count++ };
    if (score >= 4) {
        const d = score === 5 ? r * 0.34 : r * 0.22;
        rCurve(rc, ctx, [[cx - mw, my - d], [cx, my + d * 0.8], [cx + mw, my - d]], mo);
    } else if (score === 3) {
        rLine(rc, ctx, cx - mw * 0.8, my, cx + mw * 0.8, my, mo);
    } else {
        const d = score === 1 ? r * 0.36 : r * 0.22;
        rCurve(rc, ctx, [[cx - mw, my + d * 0.8], [cx, my - d * 0.7], [cx + mw, my + d * 0.8]], mo);
    }
}

function drawJourney(ctx, rc, x, y, counter, opts, ink, roughOpts, M, L) {
    try {
        const c = counterOf(counter);
        const S = styleOf(ink, roughOpts, opts);
        const T = makeTexter(ctx, rc, c, opts, ink);
        const { fs, sfs } = L;
        if (M.title) T(M.title, x + L.width / 2, y + fs * 1.15, fs * 1.15, S.main, { align: 'center', clampMin: x, clampMax: x + L.width });
        const actCol = (a) => S.palette[(M.actors.indexOf(a) + 2) % S.palette.length];
        const scoreCol = (s) => (s >= 4 ? '#2f855a' : s === 3 ? S.main : S.acc);
        for (const row of L.rows) {
            const ry = y + row.y;
            const n = row.items.length;
            // section bands
            let k = 0;
            while (k < n) {
                const sec = row.items[k].t.sec;
                let e = k;
                while (e + 1 < n && row.items[e + 1].t.sec === sec) e++;
                const bx = x + L.gx0 + k * L.colW + 2;
                const bw = (e - k + 1) * L.colW - 4;
                const col = S.palette[sec % S.palette.length];
                tint(ctx, bx, ry, bw, L.lh + 2, col, 0.16);
                rRect(rc, ctx, bx, ry, bw, L.lh + 2, { ...S.so, stroke: col, strokeWidth: S.baseW * 0.7, seed: c.count++ });
                const nm = (M.sections[sec] && M.sections[sec].name) || '';
                const ntext = textWidth(nm, fs * 0.9) > bw - 6 ? clampLines(wrap(nm, fs * 0.9, bw - 6), 1)[0] : nm;
                T(ntext, bx + bw / 2, ry + L.lh * 0.85, fs * 0.9, S.main, { align: 'center', bold: true, clampMin: bx + 2, clampMax: bx + bw - 2 });
                k = e + 1;
            }
            const gy0 = ry + row.secH + L.R + 2; // score 5 centre
            const gx1 = x + L.gx0 + n * L.colW;
            // dashed score grid
            for (let s = 1; s <= 5; s++) {
                const gy = gy0 + (5 - s) * L.stepY;
                alpha(ctx, 0.55, () => rLine(rc, ctx, x + L.gx0 + 2, gy, gx1 - 2, gy, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.45, dash: [4, 6], seed: c.count++ }));
            }
            const pts = row.items.map((it, i) => [x + L.gx0 + (i + 0.5) * L.colW, gy0 + (5 - it.t.score) * L.stepY]);
            for (let i = 0; i + 1 < pts.length; i++) {
                const [ax, ay] = pts[i]; const [bx, by] = pts[i + 1];
                const dx = bx - ax; const dy = by - ay; const d = Math.hypot(dx, dy) || 1;
                const e = L.R + 1;
                if (d > 2 * e + 2) rLine(rc, ctx, ax + (dx / d) * e, ay + (dy / d) * e, bx - (dx / d) * e, by - (dy / d) * e, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.9, seed: c.count++ });
            }
            row.items.forEach((it, i) => {
                const [px, py] = pts[i];
                drawFace(rc, ctx, px, py, L.R, it.t.score, S, scoreCol(it.t.score), c);
                let ty = gy0 + 4 * L.stepY + L.R + 8;
                const cxm = px;
                it.nl.forEach((ln, j) => T(ln, cxm, ty + L.lh * (j + 0.8), fs, S.main, { align: 'center', clampMin: x + L.gx0 + i * L.colW + 2, clampMax: x + L.gx0 + (i + 1) * L.colW - 2 }));
                ty += row.labH + 4;
                if (it.al.length) {
                    // one colour per actor is shown in the legend; the list uses the first actor's colour
                    it.al.forEach((ln, j) => T(ln, cxm, ty + L.slh * (j + 0.8), sfs, actCol(it.t.actors[0]), { align: 'center', clampMin: x + L.gx0 + i * L.colW + 2, clampMax: x + L.gx0 + (i + 1) * L.colW - 2 }));
                }
            });
        }
        // legend
        if (L.legend.length) {
            const ly0 = y + L.legendY;
            rLine(rc, ctx, x, ly0, x + L.width, ly0, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.4, seed: c.count++ });
            for (const e of L.legend) {
                const col = actCol(M.actors[e.i]);
                const cy = ly0 + 8 + e.y + L.slh * 0.45;
                rCircle(rc, ctx, x + e.x + 6, cy, 4.5, { ...S.so, stroke: col, fill: col, fillStyle: 'solid', strokeWidth: S.baseW * 0.6, seed: c.count++ });
                T(M.actors[e.i], x + e.x + 16, cy + L.slh * 0.35, sfs, col);
            }
        }
    } catch (err) {
        console.warn('[charts] journey draw failed', err && err.message);
    }
}

// ---------------------------------------------------------------------------
// TIMELINE
// ---------------------------------------------------------------------------

function parseTimeline(lines) {
    const M = { title: '', sections: [], periods: [] };
    let sec = null;
    let last = null;
    for (const line of lines.slice(1)) {
        let m;
        if ((m = line.match(/^title\s+(.*)$/i))) { M.title = cleanText(m[1]); continue; }
        if ((m = line.match(/^section\s*(.*)$/i))) { sec = { name: cleanText(m[1]), start: M.periods.length }; M.sections.push(sec); continue; }
        if (M.periods.length > MAX_ITEMS) break;
        if (line[0] === ':') {
            if (last) for (const e of line.slice(1).split(':')) { const t = cleanText(e); if (t) last.events.push(t); }
            continue;
        }
        const parts = line.split(':');
        const label = cleanText(parts[0]);
        if (!label && parts.length < 2) continue;
        last = { label: label || ' ', events: parts.slice(1).map(cleanText).filter(Boolean), sec: sec ? M.sections.indexOf(sec) : -1 };
        M.periods.push(last);
    }
    return M;
}

function planTimeline(lines, width, base) {
    const M = parseTimeline(lines);
    if (!M.periods.length) return emptyPlan(lines, width, base, 'timeline');
    const fs = base * 0.76;
    const colMin = 84;
    const horizontal = M.periods.length * colMin <= width + 1;
    const L = horizontal ? tlHorizontal(M, width, fs) : tlVertical(M, width, fs);
    return { height: L.height, draw: (ctx, rc, x, y, counter, opts, ink, roughOpts) => drawTimeline(ctx, rc, x, y, counter, opts, ink, roughOpts, M, L) };
}

function tlHorizontal(M, width, fs) {
    const lh = fs * 1.25;
    const n = M.periods.length;
    const colW = Math.min(150, width / n);
    const gx0 = (width - colW * n) / 2;
    const titleH = M.title ? lh * 1.5 : 0;
    let yy = titleH;
    const hasSec = M.sections.length > 0;
    const secY = yy;
    if (hasSec) yy += lh + 10;
    const periods = M.periods.map((p) => ({ p, pl: clampLines(wrap(p.label, fs, colW - 8), 3) }));
    const pH = Math.max(...periods.map((q) => q.pl.length)) * lh;
    const perY = yy;
    yy += pH + 6;
    const axisY = yy + 4;
    yy += 18;
    let maxEv = 0;
    for (const q of periods) {
        let h = 0;
        q.boxes = q.p.events.map((e) => {
            const ls = wrap(e, fs * 0.92, colW - 20);
            const bh = ls.length * lh * 0.92 + 8;
            const b = { ls, h: bh, y: h };
            h += bh + 6;
            return b;
        });
        maxEv = Math.max(maxEv, h);
    }
    const evY = yy;
    yy += maxEv;
    return { horizontal: true, fs, lh, n, colW, gx0, titleH, hasSec, secY, perY, pH, axisY, evY, periods, height: yy + 6, width };
}

function tlVertical(M, width, fs) {
    const lh = fs * 1.25;
    const ax = 10;
    const left = ax + 16;
    const avail = Math.max(60, width - left - 2);
    const titleH = M.title ? lh * 1.5 : 0;
    let yy = titleH;
    const items = [];
    let curSec = -2;
    for (const p of M.periods) {
        if (p.sec !== curSec) {
            curSec = p.sec;
            if (curSec >= 0) {
                const nm = clampLines(wrap(M.sections[curSec].name || ' ', fs, width - 16), 2);
                const h = nm.length * lh + 6;
                items.push({ type: 'sec', y: yy, h, lines: nm, sec: curSec });
                yy += h + 4;
            }
        }
        const pl = clampLines(wrap(p.label, fs * 1.05, avail), 3);
        const phh = pl.length * lh * 1.05 + 2;
        const it = { type: 'per', y: yy, pl, phh, boxes: [], p };
        let by = yy + phh + 2;
        for (const e of p.events) {
            const ls = wrap(e, fs * 0.92, avail - 16);
            const bw = Math.min(avail, linesW(ls, fs * 0.92) + 14);
            const bh = ls.length * lh * 0.92 + 8;
            it.boxes.push({ ls, bw, bh, y: by });
            by += bh + 5;
        }
        it.h = by - yy + 6;
        items.push(it);
        yy += it.h;
    }
    return { horizontal: false, fs, lh, ax, left, avail, titleH, items, height: yy + 4, width };
}

function drawTimeline(ctx, rc, x, y, counter, opts, ink, roughOpts, M, L) {
    try {
        const c = counterOf(counter);
        const S = styleOf(ink, roughOpts, opts);
        const T = makeTexter(ctx, rc, c, opts, ink);
        const fs = L.fs;
        if (M.title) T(M.title, x + L.width / 2, y + fs * 1.15, fs * 1.15, S.main, { align: 'center', clampMin: x, clampMax: x + L.width });
        const secCol = (i) => (i < 0 ? S.main : S.palette[i % S.palette.length]);
        const lineO = (col, wmul = 1) => ({ ...S.so, stroke: col, strokeWidth: S.baseW * wmul, seed: c.count++ });
        const box = (bx, by, bw, bh, col) => {
            tint(ctx, bx, by, bw, bh, col, 0.12);
            drawRoundedBox(ctx, rc, bx, by, bw, bh, 5, lineO(col, 0.8));
        };
        if (L.horizontal) {
            const ax0 = x + 2; const ax1 = x + L.width - 2;
            if (M.sections.length) {
                M.sections.forEach((s, si) => {
                    const cnt = M.periods.filter((p) => p.sec === si).length;
                    if (!cnt) return;
                    const first = M.periods.findIndex((p) => p.sec === si);
                    const bx = x + L.gx0 + first * L.colW + 3;
                    const bw = cnt * L.colW - 6;
                    const by = y + L.secY;
                    const col = secCol(si);
                    tint(ctx, bx, by, bw, L.lh + 4, col, 0.16);
                    rLine(rc, ctx, bx, by + L.lh + 4, bx + bw, by + L.lh + 4, lineO(col, 0.9));
                    rLine(rc, ctx, bx, by + L.lh - 2, bx, by + L.lh + 4, lineO(col, 0.9));
                    rLine(rc, ctx, bx + bw, by + L.lh - 2, bx + bw, by + L.lh + 4, lineO(col, 0.9));
                    const nm = textWidth(s.name, fs * 0.92) > bw - 4 ? clampLines(wrap(s.name, fs * 0.92, bw - 4), 1)[0] : s.name;
                    T(nm, bx + bw / 2, by + L.lh * 0.85, fs * 0.92, S.main, { align: 'center', bold: true, clampMin: bx + 1, clampMax: bx + bw - 1 });
                });
            }
            const ay = y + L.axisY;
            rLine(rc, ctx, ax0, ay, ax1, ay, lineO(S.main, 1.1));
            rLine(rc, ctx, ax1 - 7, ay - 4, ax1, ay, lineO(S.main, 1.1));
            rLine(rc, ctx, ax1 - 7, ay + 4, ax1, ay, lineO(S.main, 1.1));
            L.periods.forEach((q, i) => {
                const cx = x + L.gx0 + (i + 0.5) * L.colW;
                const col = secCol(q.p.sec);
                q.pl.forEach((ln, k) => T(ln, cx, y + L.perY + L.lh * (k + 0.85), fs, S.main, { align: 'center', bold: true, clampMin: x + L.gx0 + i * L.colW + 1, clampMax: x + L.gx0 + (i + 1) * L.colW - 1 }));
                rCircle(rc, ctx, cx, ay, 5.5, { ...lineO(col, 0.9), fill: col, fillStyle: 'solid' });
                const bx = x + L.gx0 + i * L.colW + 8;
                const bw = L.colW - 16;
                if (q.boxes.length) {
                    const last = q.boxes[q.boxes.length - 1];
                    alpha(ctx, 0.6, () => rLine(rc, ctx, cx, ay + 6, cx, y + L.evY + last.y + last.h, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.45, dash: [3, 5], seed: c.count++ }));
                }
                q.boxes.forEach((b) => {
                    const by = y + L.evY + b.y;
                    box(bx, by, bw, b.h, col);
                    b.ls.forEach((ln, k) => T(ln, cx, by + 4 + L.lh * 0.92 * (k + 0.8), fs * 0.92, S.main, { align: 'center', clampMin: bx + 2, clampMax: bx + bw - 2 }));
                });
            });
        } else {
            const axx = x + L.ax;
            const endY = y + L.height - 6;
            rLine(rc, ctx, axx, y + L.titleH, axx, endY, lineO(S.main, 1.1));
            rLine(rc, ctx, axx - 4, endY - 7, axx, endY, lineO(S.main, 1.1));
            rLine(rc, ctx, axx + 4, endY - 7, axx, endY, lineO(S.main, 1.1));
            for (const it of L.items) {
                const iy = y + it.y;
                if (it.type === 'sec') {
                    const col = secCol(it.sec);
                    tint(ctx, x + 2, iy, L.width - 4, it.h, col, 0.16);
                    rLine(rc, ctx, x + 2, iy + it.h, x + L.width - 2, iy + it.h, lineO(col, 0.9));
                    it.lines.forEach((ln, k) => T(ln, x + 10, iy + L.lh * (k + 0.85) + 2, fs, S.main, { bold: true, clampMax: x + L.width - 2 }));
                    continue;
                }
                const col = secCol(it.p.sec);
                rCircle(rc, ctx, axx, iy + L.lh * 0.55, 5.5, { ...lineO(col, 0.9), fill: col, fillStyle: 'solid' });
                it.pl.forEach((ln, k) => T(ln, x + L.left, iy + L.lh * 1.05 * (k + 0.85), fs * 1.05, S.main, { bold: true, clampMax: x + L.width }));
                it.boxes.forEach((b) => {
                    const by = y + b.y;
                    rLine(rc, ctx, axx + 3, by + b.bh / 2, x + L.left + 8, by + b.bh / 2, { ...S.so, stroke: S.sec, strokeWidth: S.baseW * 0.45, seed: c.count++ });
                    box(x + L.left + 8, by, b.bw - 8 > 20 ? b.bw - 8 : b.bw, b.bh, col);
                    b.ls.forEach((ln, k) => T(ln, x + L.left + 14, by + 4 + L.lh * 0.92 * (k + 0.8), fs * 0.92, S.main, { clampMax: x + L.width - 2 }));
                });
            }
        }
    } catch (err) {
        console.warn('[charts] timeline draw failed', err && err.message);
    }
}

// ---------------------------------------------------------------------------
// fallback + entry
// ---------------------------------------------------------------------------

function emptyPlan(lines, width, base, kind) {
    const fs = base * 0.78;
    const h = fs * 1.25 * 2 + 8;
    return {
        height: h,
        draw: (ctx, rc, x, y, counter, opts, ink, roughOpts) => {
            try {
                const c = counterOf(counter);
                const S = styleOf(ink, roughOpts, opts);
                const T = makeTexter(ctx, rc, c, opts, ink);
                rRect(rc, ctx, x + 1, y + 1, Math.max(10, width - 2), h - 2, { ...S.so, stroke: S.sec, dash: [5, 5], seed: c.count++ });
                T(`(empty ${kind} diagram)`, x + width / 2, y + h / 2 + fs * 0.3, fs, S.sec, { align: 'center', clampMin: x + 2, clampMax: x + width - 2 });
            } catch (err) {
                console.warn('[charts] empty draw failed', err && err.message);
            }
        }
    };
}

export function planMermaidChart(src, width, opts) {
    try {
        const lines = preprocess(src);
        const kind = detect(lines);
        if (!kind) return null;
        const w = Number.isFinite(width) && width > 40 ? width : 300;
        const base = baseFont(opts);
        let plan = null;
        try {
            if (kind === 'gantt') plan = planGantt(lines, w, base);
            else if (kind === 'journey') plan = planJourney(lines, w, base);
            else plan = planTimeline(lines, w, base);
        } catch (err) {
            console.warn(`[charts] ${kind} plan failed`, err && err.message);
            plan = emptyPlan(lines, w, base, kind);
        }
        if (!plan || !Number.isFinite(plan.height) || plan.height <= 0) plan = emptyPlan(lines, w, base, kind);
        return plan;
    } catch (err) {
        console.warn('[charts] plan failed', err && err.message);
        return null;
    }
}
