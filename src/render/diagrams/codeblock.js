/**
 * ScriptForge hand-drawn code block (rich-note diagram type `code`).
 *
 *   [DIAGRAM: code | lang=yaml | src=<encodeURIComponent source>]
 *
 * Also exports a few small text helpers shared by mdtable.js and mermaid.js
 * (param decoding, inline `$math$` aware measuring / drawing).
 */

import { drawHandwrittenWord } from '../glyph.js';
import { parseLatexToAST } from '../math/parser.js';
import { measureMathAST } from '../math/measure.js';
import { drawLabelOrMath, rLine, rRect } from './primitives.js';

export const CHAR_W = 0.46;   // average handwriting advance as a fraction of font size
export const SPACE_W = 0.34;  // word gap as a fraction of font size

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

export function decodeParam(v) {
    if (v === undefined || v === null) return '';
    const s = String(v);
    try {
        return decodeURIComponent(s);
    } catch {
        return s;
    }
}

export function counterOf(c) {
    return c && typeof c === 'object' && Number.isFinite(c.count) ? c : { count: 1 };
}

export function baseFont(opts, fallback = 22) {
    const b = Number(opts && opts.baseFontSize);
    return Number.isFinite(b) && b > 4 ? b : fallback;
}

/** Splits `a $x^2$ b` into text / math segments. */
export function splitMath(str) {
    const s = String(str ?? '');
    const out = [];
    const re = /\$(?=\S)([^$\n]*?\S)\$/g;
    let last = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
        if (m.index > last) out.push({ math: false, s: s.slice(last, m.index) });
        out.push({ math: true, s: m[1] });
        last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ math: false, s: s.slice(last) });
    return out;
}

export function mathMetrics(latex, fs) {
    try {
        const m = measureMathAST(parseLatexToAST(latex), fs, fs * 1.65);
        const width = Number.isFinite(m.width) ? m.width : latex.length * fs * 0.5;
        const ascent = Number.isFinite(m.ascent) ? m.ascent : fs * 0.74;
        const descent = Number.isFinite(m.descent) ? m.descent : fs * 0.28;
        return { width: Math.max(4, width), ascent, descent };
    } catch {
        return { width: latex.length * fs * 0.5, ascent: fs * 0.74, descent: fs * 0.28 };
    }
}

// Measured handwriting advances (fraction of font size) for ASCII; see charAdv().
const ADV = {};
(function fill() {
    const put = (chars, v) => { for (const ch of chars) ADV[ch] = v; };
    put('abcdeghknopqrsuvxyz0123456789_#*', 0.46); put('fijlt', 0.31); put('rs', 0.37); put('cez?', 0.43); put('m', 0.78); put('w', 0.71);
    put('ABCDGKLNOQRUVXYZ', 0.69); put('EFPSTJ', 0.58); put('I', 0.34); put('HMW', 0.84); put('M', 0.86);
    put('.,:;!\'|/\\', 0.31); put('-()[]', 0.33); put('{}"', 0.45); put('+=<>~^', 0.56); put('&%@', 0.82);
})();
export function charAdv(ch) {
    const a = ADV[ch];
    if (a !== undefined) return a;
    const cp = ch.codePointAt(0);
    if (cp >= 0x2e80) return 0.96;
    if (cp < 0x250) return 0.44;
    return 0.85;
}

export function plainWidth(str, fs) {
    const s = String(str ?? '');
    let w = 0;
    for (const ch of s) w += (ch === " " ? SPACE_W : charAdv(ch) * 1.12) * fs;
    return w;
}

/** Width of a one-line label that may contain `$math$`. */
export function textWidth(str, fs) {
    let w = 0;
    for (const seg of splitMath(str)) {
        w += seg.math ? mathMetrics(seg.s, fs).width : plainWidth(seg.s, fs);
    }
    return w;
}

/** Draws a one-line label (plain words by hand, `$math$` via drawLabelOrMath). */
export function drawText(ctx, rc, str, x, baseY, fs, counter, opts) {
    const c = counterOf(counter);
    let cx = x;
    for (const seg of splitMath(str)) {
        if (seg.math) {
            const mm = mathMetrics(seg.s, fs);
            try {
                drawLabelOrMath(ctx, rc, `$${seg.s}$`, cx, baseY, fs, c, opts);
            } catch (err) {
                console.warn('[rich] math label failed', err && err.message);
            }
            cx += mm.width;
        } else {
            const parts = seg.s.split(/(\s+)/);
            for (const p of parts) {
                if (!p) continue;
                if (/^\s+$/.test(p)) {
                    cx += SPACE_W * fs * p.length;
                } else {
                    // Advance by the drawn width when the hand runs wider than the estimate.
                    const drawn = drawHandwrittenWord(ctx, p, cx, baseY, fs, c, opts);
                    cx += Math.max(plainWidth(p, fs), Number.isFinite(drawn) ? drawn : 0);
                }
            }
        }
    }
    return cx - x;
}

export function withInk(opts, ink, color) {
    return { ...(opts || {}), ink: { ...(ink || {}), color } };
}

export function strokeOpts(roughOpts, ink, counter, extra = {}) {
    const c = counterOf(counter);
    const ws = (ink && ink.widthScale) || 1;
    return {
        ...(roughOpts || {}),
        stroke: (roughOpts && roughOpts.stroke) || (ink && ink.color) || '#1b3b8c',
        strokeWidth: ((roughOpts && roughOpts.strokeWidth) || 1.6) * ws,
        seed: c.count++,
        ...extra
    };
}

/** Hand-drawn rounded rectangle: straight sides, sampled corner arcs (stays inside its box). */
export function drawRoundedBox(ctx, rc, x, y, w, h, r, o) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    const pts = [];
    const corner = (cx, cy, a0) => {
        for (let k = 0; k <= 4; k++) {
            const a = a0 + (k / 4) * (Math.PI / 2);
            pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
        }
    };
    corner(x + w - rad, y + rad, -Math.PI / 2);
    corner(x + w - rad, y + h - rad, 0);
    corner(x + rad, y + h - rad, Math.PI / 2);
    corner(x + rad, y + rad, Math.PI);
    pts.push(pts[0].slice());
    if (rc && typeof rc.linearPath === 'function') rc.linearPath(pts, o);
    else if (rc && typeof rc.curve === 'function') rc.curve(pts, o);
    else rRect(rc, ctx, x, y, w, h, o);
}

/** Run `fn` inside a uniform scale about (x, y) when k < 1. */
export function scaled(ctx, x, y, k, fn) {
    if (!(k < 0.999) || !ctx || typeof ctx.scale !== 'function') return fn();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    try {
        return fn(true);
    } finally {
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// tokenising for light syntax hints
// ---------------------------------------------------------------------------

const KW = {
    python: 'def class return if elif else for while import from as with try except finally raise lambda yield in not and or is None True False pass break continue async await',
    js: 'function const let var return if else for while import from export default class new this async await try catch finally throw typeof null true false undefined',
    bash: 'if then else elif fi for do done while case esac function echo export cd source in',
    sql: 'select from where group by order insert into values update set delete create table join left right inner on and or not null as limit',
    c: 'int float double char void return if else for while struct class public private static const include using namespace new delete true false',
    go: 'func package import return if else for range var const type struct interface go defer map chan',
    rust: 'fn let mut pub struct enum impl use mod match return if else for while loop true false self'
};
const LANG_ALIAS = {
    py: 'python', python3: 'python', javascript: 'js', ts: 'js', typescript: 'js', jsx: 'js', tsx: 'js', node: 'js',
    sh: 'bash', shell: 'bash', zsh: 'bash', java: 'c', cpp: 'c', 'c++': 'c', cs: 'c', csharp: 'c', rs: 'rust', golang: 'go',
    yml: 'yaml', postgres: 'sql', mysql: 'sql'
};

function langFamily(lang) {
    const l = String(lang || '').toLowerCase();
    return LANG_ALIAS[l] || l;
}

function commentMarker(fam) {
    if (fam === 'python' || fam === 'bash' || fam === 'yaml' || fam === 'toml' || fam === 'ini' || fam === 'ruby') return '#';
    if (fam === 'js' || fam === 'c' || fam === 'go' || fam === 'rust' || fam === 'json5' || fam === 'swift' || fam === 'kotlin') return '//';
    if (fam === 'sql' || fam === 'lua' || fam === 'haskell') return '--';
    if (fam === 'json') return '';
    return null; // unknown: line-leading # or // only
}

/** Returns a per-character kind array: 0 plain, 1 key/keyword, 2 string, 3 comment. */
export function classifyLine(line, fam) {
    const n = line.length;
    const kinds = new Array(n).fill(0);
    const marker = commentMarker(fam);
    const kwSet = KW[fam] ? new Set(KW[fam].split(' ')) : null;
    const lead = line.match(/^\s*/)[0].length;

    let commentAt = -1;
    let i = 0;
    while (i < n) {
        const ch = line[i];
        if (ch === '"' || ch === "'" || ch === '`') {
            let j = i + 1;
            while (j < n && line[j] !== ch) j += line[j] === '\\' ? 2 : 1;
            if (j < n) {
                // JSON / YAML quoted key followed by ':'
                const isKey = /^\s*:/.test(line.slice(j + 1)) && (fam === 'json' || fam === 'yaml');
                for (let k = i; k <= j; k++) kinds[k] = isKey ? 1 : 2;
                i = j + 1;
                continue;
            }
            i++;
            continue;
        }
        let isComment = false;
        if (marker) {
            isComment = line.startsWith(marker, i) && (i === 0 || /\s/.test(line[i - 1]) || marker !== '#');
        } else if (marker === null) {
            isComment = i === lead && (line.startsWith('#', i) || line.startsWith('//', i));
        }
        if (isComment) {
            commentAt = i;
            break;
        }
        i++;
    }
    if (commentAt >= 0) for (let k = commentAt; k < n; k++) kinds[k] = 3;

    if (fam === 'yaml' || fam === 'toml' || fam === 'ini') {
        const m = line.match(/^(\s*(?:-\s+)?)([A-Za-z_][\w.\-/ ]*?)(\s*[:=])(?=\s|$)/);
        if (m && kinds[m[1].length] === 0) {
            for (let k = m[1].length; k < m[1].length + m[2].length; k++) kinds[k] = 1;
        }
    }
    if (kwSet) {
        const re = /[A-Za-z_][A-Za-z0-9_]*/g;
        let m;
        while ((m = re.exec(line)) !== null) {
            const w = fam === 'sql' ? m[0].toLowerCase() : m[0];
            if (kwSet.has(w) && kinds[m.index] === 0) {
                for (let k = m.index; k < m.index + m[0].length; k++) kinds[k] = 1;
            }
        }
    }
    return kinds;
}

// ---------------------------------------------------------------------------
// layout
// ---------------------------------------------------------------------------

function layoutCode(params, width, opts) {
    const src = decodeParam(params && params.src).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\n+$/, '');
    const lang = decodeParam(params && params.lang).trim();
    const base = baseFont(opts);
    const fs = Math.max(11, Math.min(17, base * 0.76));
    const charW = fs * 0.54;
    const lh = fs * 1.34;
    const pad = 12;
    const showLn = /^(1|true|yes|on)$/i.test(String(params && (params.ln || params.lines || params.linenumbers) || ''));
    const raw = src.length ? src.split('\n') : [''];
    const gutter = showLn ? String(raw.length).length * charW + 12 : 0;
    const innerW = Math.max(charW * 6, width - 2 * pad - gutter - 4);
    const maxCols = Math.max(6, Math.floor(innerW / charW));
    const fam = langFamily(lang);

    const rows = [];
    raw.forEach((line, li) => {
        const kinds = classifyLine(line, fam);
        const indent = line.match(/^ */)[0].length;
        let start = 0;
        let first = true;
        if (line.length === 0) {
            rows.push({ text: '', kinds: [], indent: 0, num: li + 1, first: true });
            return;
        }
        while (start < line.length) {
            const lead = first ? 0 : Math.min(indent + 2, Math.floor(maxCols / 2));
            const room = Math.max(4, maxCols - lead);
            let end = Math.min(line.length, start + room);
            if (end < line.length) {
                const sp = line.lastIndexOf(' ', end);
                if (sp > start + Math.floor(room / 3)) end = sp + 1;
            }
            rows.push({
                text: ' '.repeat(lead) + line.slice(start, end).replace(/\s+$/, ''),
                kinds: new Array(lead).fill(0).concat(kinds.slice(start, end)),
                indent: lead, num: li + 1, first
            });
            start = end;
            first = false;
        }
    });

    const tagH = lang ? Math.round(fs * 0.95) : 4;
    const boxH = rows.length * lh + 2 * pad - 4;
    return { rows, lang, fam, fs, charW, lh, pad, gutter, showLn, tagH, boxH, height: tagH + boxH + 8 };
}

export function estimateCodeBlockHeight(params, width, opts = {}) {
    try {
        return layoutCode(params, width, opts).height;
    } catch {
        return 40;
    }
}

export function renderCodeBlock(ctx, rc, params, x, y, width, counter, opts, ink, roughOpts) {
    try {
        const L = layoutCode(params, width, opts || {});
        const c = counterOf(counter);
        const base = opts || {};
        const inkP = ink || {};
        const main = inkP.color || '#1b3b8c';
        const sec = inkP.secondary || main;
        const acc = inkP.accent || main;
        const top = y + L.tagH;

        drawRoundedBox(ctx, rc, x, top, width, L.boxH, 9,
            strokeOpts(roughOpts, inkP, c, { strokeWidth: 1.4 * (inkP.widthScale || 1) }));

        if (L.lang) {
            drawText(ctx, rc, L.lang, x + 14, y + L.tagH - 3, Math.max(11, L.fs * 0.82), c, withInk(base, inkP, sec));
        }

        if (L.showLn) {
            rLine(rc, ctx, x + L.pad + L.gutter - 6, top + 7, x + L.pad + L.gutter - 6, top + L.boxH - 7,
                strokeOpts(roughOpts, inkP, c, { stroke: sec, strokeWidth: 0.7, roughness: 0.4 }));
        }

        const colors = [main, main, acc, sec];
        const oPlain = withInk(base, inkP, main);
        const oKey = withInk(base, inkP, main);
        const oStr = withInk(base, inkP, acc);
        const oCom = withInk(base, inkP, sec);
        const optsFor = [oPlain, oKey, oStr, oCom];
        void colors;

        const left = x + L.pad + L.gutter;
        L.rows.forEach((row, ri) => {
            const baseline = top + L.pad - 2 + ri * L.lh + L.fs * 0.82;
            if (L.showLn && row.first) {
                drawText(ctx, rc, String(row.num), x + L.pad - 2, baseline, L.fs * 0.8, c, oCom);
            }
            const t = row.text;
            let i = 0;
            while (i < t.length) {
                if (t[i] === ' ') { i++; continue; }
                const kind = row.kinds[i] || 0;
                // a chunk = run of non-space chars of one kind
                let j = i;
                while (j < t.length && t[j] !== ' ' && (row.kinds[j] || 0) === kind) j++;
                const chunk = t.slice(i, j);
                const cx = left + i * L.charW;
                const c0 = c.count;
                drawHandwrittenWord(ctx, chunk, cx, baseline, L.fs, c, optsFor[kind]);
                if (kind === 1) { c.count = c0; drawHandwrittenWord(ctx, chunk, cx + 0.5, baseline, L.fs, c, optsFor[kind]); }
                i = j;
            }
        });
        return L.height;
    } catch (err) {
        console.warn('[codeblock] render failed', err && err.message);
        return estimateCodeBlockHeight(params, width, opts || {});
    }
}

export default renderCodeBlock;
