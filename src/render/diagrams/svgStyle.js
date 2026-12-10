/**
 * SVG style helpers: tiny XML tokenizer, CSS parsing, colour resolution to the INK palette,
 * and 2x3 affine matrix helpers. Pure functions, no DOM, runs in Node and the browser.
 */

// ---------------------------------------------------------------------------
// Entities / XML
// ---------------------------------------------------------------------------

const NAMED_ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', times: '×', minus: '−', middot: '·', rarr: '→', larr: '←', deg: '°' };

export function decodeEntities(s) {
    return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        try {
            if (e[0] === '#') {
                const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
                return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
            }
        } catch { return m; }
        const v = NAMED_ENT[e.toLowerCase()];
        return v !== undefined ? v : m;
    });
}

function parseAttrs(src) {
    const attrs = {};
    const re = /([^\s=/"'<>]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let m;
    while ((m = re.exec(src))) {
        const v = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
        attrs[m[1].toLowerCase() === 'viewbox' ? 'viewBox' : m[1].toLowerCase() === 'preserveaspectratio' ? 'preserveAspectRatio' : m[1]] = decodeEntities(v);
    }
    return attrs;
}

/** Parses markup into { tag, attrs, children:[node|{text}] } (first root element). Never throws. */
export function parseXml(src) {
    const root = { tag: '#root', attrs: {}, children: [] };
    try {
        const stack = [root];
        const s = String(src || '');
        const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!(?:DOCTYPE|doctype)[^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
        let last = 0, m;
        const pushText = (t) => { if (t) stack[stack.length - 1].children.push({ text: t }); };
        while ((m = re.exec(s))) {
            if (m.index > last) pushText(decodeEntities(s.slice(last, m.index)));
            last = re.lastIndex;
            if (m[1] !== undefined) { pushText(m[1]); continue; }
            if (m[2] !== undefined) {
                const name = m[2].toLowerCase().replace(/^.*:/, '');
                for (let i = stack.length - 1; i > 0; i--) {
                    if (stack[i].tag === name) { stack.length = i; break; }
                }
                continue;
            }
            if (m[3] !== undefined) {
                const tag = m[3].toLowerCase().replace(/^.*:/, '');
                const node = { tag, attrs: parseAttrs(m[4] || ''), children: [] };
                stack[stack.length - 1].children.push(node);
                const raw = tag === 'style' || tag === 'script';
                if (!m[5]) {
                    if (raw) {
                        const end = s.toLowerCase().indexOf('</' + tag, last);
                        const stop = end === -1 ? s.length : end;
                        let body = s.slice(last, stop).replace(/<!\[CDATA\[|\]\]>/g, '');
                        node.children.push({ text: body });
                        const close = s.indexOf('>', stop);
                        last = re.lastIndex = close === -1 ? s.length : close + 1;
                    } else {
                        stack.push(node);
                    }
                }
            }
        }
        if (last < s.length) pushText(decodeEntities(s.slice(last)));
    } catch { /* fall through with what we have */ }
    const find = (n) => {
        for (const c of n.children) {
            if (c.tag === 'svg') return c;
            if (c.tag) { const r = find(c); if (r) return r; }
        }
        return null;
    };
    return find(root);
}

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

export function parseDecls(str) {
    const out = {};
    String(str || '').replace(/\/\*[\s\S]*?\*\//g, '').split(';').forEach((d) => {
        const i = d.indexOf(':');
        if (i < 1) return;
        const k = d.slice(0, i).trim().toLowerCase();
        const kk = k.startsWith('--') ? d.slice(0, i).trim() : k;
        const v = d.slice(i + 1).replace(/!important/i, '').trim();
        if (kk) out[kk] = v;
    });
    return out;
}

/** Parse `<style>` text into [{ sel:{tag,classes,id,any}, decls, order }]. Class/tag/id/* selectors only. */
export function parseStyleSheet(css) {
    const rules = [];
    const text = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m, order = 0;
    while ((m = re.exec(text))) {
        const selText = m[1].trim();
        if (selText.startsWith('@')) continue;
        const decls = parseDecls(m[2]);
        for (const one of selText.split(',')) {
            const s = one.trim();
            if (!s || /[\s>+~\[:]/.test(s.replace(/^:root$/, ''))) {
                if (s === ':root') rules.push({ sel: { root: true }, decls, order: order++ });
                continue;
            }
            const sel = { tag: null, classes: [], id: null, any: false };
            const parts = s.match(/(\*|[a-zA-Z][\w-]*|\.[\w-]+|#[\w-]+)/g) || [];
            for (const p of parts) {
                if (p === '*') sel.any = true;
                else if (p[0] === '.') sel.classes.push(p.slice(1));
                else if (p[0] === '#') sel.id = p.slice(1);
                else sel.tag = p.toLowerCase();
            }
            rules.push({ sel, decls, order: order++ });
        }
    }
    return rules;
}

export function ruleMatches(sel, node) {
    if (sel.root) return node.tag === 'svg';
    if (sel.tag && sel.tag !== node.tag) return false;
    if (sel.id && node.attrs.id !== sel.id) return false;
    if (sel.classes.length) {
        const cls = String(node.attrs.class || '').split(/\s+/);
        if (!sel.classes.every((c) => cls.includes(c))) return false;
    }
    return true;
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

const NAMED = {
    black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500',
    purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', silver: '#c0c0c0', brown: '#a52a2a', cyan: '#00ffff',
    magenta: '#ff00ff', lime: '#00ff00', navy: '#000080', teal: '#008080', maroon: '#800000', olive: '#808000', gold: '#ffd700',
    crimson: '#dc143c', coral: '#ff7f50', indigo: '#4b0082', violet: '#ee82ee', lightgray: '#d3d3d3', lightgrey: '#d3d3d3',
    darkgray: '#a9a9a9', darkgrey: '#a9a9a9', dimgray: '#696969', dimgrey: '#696969', lightblue: '#add8e6', lightgreen: '#90ee90',
    skyblue: '#87ceeb', royalblue: '#4169e1', steelblue: '#4682b4', tomato: '#ff6347', salmon: '#fa8072', khaki: '#f0e68c',
    whitesmoke: '#f5f5f5', gainsboro: '#dcdcdc', darkblue: '#00008b', darkgreen: '#006400', darkred: '#8b0000', forestgreen: '#228b22',
    firebrick: '#b22222', slategray: '#708090', slategrey: '#708090', beige: '#f5f5dc', ivory: '#fffff0'
};

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

/** -> {r,g,b,a} or null */
export function parseColor(str) {
    let s = String(str || '').trim().toLowerCase();
    if (!s) return null;
    if (NAMED[s]) s = NAMED[s];
    let m;
    if ((m = s.match(/^#([0-9a-f]{3,8})$/))) {
        let h = m[1];
        if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
        if (h.length !== 6 && h.length !== 8) return null;
        return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    if ((m = s.match(/^rgba?\(([^)]*)\)$/))) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        if (p.length < 3) return null;
        const ch = (v) => (v.endsWith('%') ? parseFloat(v) * 2.55 : parseFloat(v));
        const a = p[3] !== undefined ? (p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1;
        const out = { r: ch(p[0]), g: ch(p[1]), b: ch(p[2]), a: clamp01(a) };
        return [out.r, out.g, out.b].every(Number.isFinite) ? out : null;
    }
    if ((m = s.match(/^hsla?\(([^)]*)\)$/))) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        if (p.length < 3) return null;
        const h = (((parseFloat(p[0]) % 360) + 360) % 360) / 360, sat = parseFloat(p[1]) / 100, l = parseFloat(p[2]) / 100;
        const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, pp = 2 * l - q;
        const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
        return { r: f(h + 1 / 3) * 255, g: f(h) * 255, b: f(h - 1 / 3) * 255, a: p[3] !== undefined ? clamp01(parseFloat(p[3])) : 1 };
    }
    return null;
}

export function toCss(c, alpha = 1) {
    const a = clamp01((c.a === undefined ? 1 : c.a) * alpha);
    const r = Math.round(c.r), g = Math.round(c.g), b = Math.round(c.b);
    if (a >= 0.999) return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
    return `rgba(${r},${g},${b},${+a.toFixed(3)})`;
}

function lum(c) { return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255; }
function sat(c) { const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b); return mx === 0 ? 0 : (mx - mn) / mx; }

const GREEN_PEN = '#1f7a4d';
const YELLOW_PEN = '#9a6b00';

/** Known theme variables: pen colour factory + optional area tint. */
function themeVar(name, ink) {
    const n = name.replace(/^--/, '').toLowerCase();
    switch (n) {
        case 'fg': case 'text': case 'ink': case 'line-strong': case 'foreground': return { pen: ink.color };
        case 'fg-2': case 'muted': case 'line': case 'border': case 'fg-3': case 'text-2': case 'muted-2': return { pen: ink.secondary || ink.color };
        case 'accent': return { pen: ink.accent || ink.color };
        case 'blue-ink': return { pen: ink.color };
        case 'red-ink': return { pen: ink.accent || ink.color };
        case 'green-ink': return { pen: GREEN_PEN };
        case 'yellow-ink': return { pen: YELLOW_PEN };
        case 'blue': return { pen: ink.color, tint: '#3b82f6', ta: 0.16 };
        case 'red': return { pen: ink.accent || ink.color, tint: '#ef4444', ta: 0.16 };
        case 'green': return { pen: GREEN_PEN, tint: '#22c55e', ta: 0.16 };
        case 'yellow': return { pen: YELLOW_PEN, tint: '#facc15', ta: 0.24 };
        case 'surface': case 'bg': case 'background': case 'paper': return { pen: ink.secondary || ink.color, tint: ink.color, ta: 0.04, paper: true };
        case 'surface-2': case 'surface-3': return { pen: ink.secondary || ink.color, tint: ink.color, ta: 0.08, paper: true };
        default: return null;
    }
}

/**
 * Resolve a CSS colour string to the ink palette.
 * role: 'stroke' | 'fill' | 'text'. Returns null for none/transparent/unresolvable-invisible, otherwise
 * { css, kind:'ink'|'tint', pen, alpha } where css is the colour to draw with (alpha already applied),
 * pen is the solid pen colour (used for small solid fills).
 */
export function resolveColor(value, role, ink, ctx = {}) {
    let v = String(value ?? '').trim();
    if (!v) return undefined; // not specified
    let depth = 0;
    while (depth++ < 6) {
        const vm = v.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]*))?\)$/i);
        if (!vm) break;
        const tv = themeVar(vm[1], ink);
        if (tv) return finishTheme(tv, role);
        const custom = ctx.vars && ctx.vars[vm[1]];
        v = (custom !== undefined ? custom : (vm[2] || '')).trim();
        if (!v) return undefined;
    }
    const low = v.toLowerCase();
    if (low === 'none' || low === 'transparent') return null;
    if (low === 'currentcolor') return { css: ink.color, kind: 'ink', pen: ink.color, alpha: 1 };
    if (low === 'inherit') return undefined;
    const um = v.match(/^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)\s*(.*)$/i);
    if (um) {
        const g = ctx.gradients && ctx.gradients[um[1]];
        if (g) return resolveColor(g, role, ink, ctx);
        if (um[2]) return resolveColor(um[2], role, ink, ctx);
        return role === 'fill' ? { css: toCss(parseColor(ink.color) || { r: 0, g: 0, b: 0 }, 0.12), kind: 'tint', pen: ink.color, alpha: 0.12 } : null;
    }
    const c = parseColor(v);
    if (!c) return undefined;
    if (c.a === 0) return null;
    const l = lum(c), s = sat(c);
    const inkC = parseColor(ink.color) || { r: 0, g: 0, b: 40 };
    if (s < 0.18) {
        // greyscale: pure/near black -> main pen, light grey -> secondary pen / paper
        if (l > 0.93) return role === 'text' ? { css: ink.color, kind: 'ink', pen: ink.color, alpha: 1 } : null; // white: paper
        if (role === 'fill') {
            const pen = l < 0.35 ? ink.color : (ink.secondary || ink.color);
            return { css: toCss(parseColor(pen) || inkC, l < 0.35 ? 1 : 0.1 + (1 - l) * 0.2), kind: l < 0.35 ? 'ink' : 'tint', pen, alpha: l < 0.35 ? 1 : 0.14 };
        }
        const pen = l < 0.45 ? ink.color : (ink.secondary || ink.color);
        return { css: pen, kind: 'ink', pen, alpha: 1 };
    }
    // coloured
    if (role === 'fill') {
        const pen = toCss({ r: c.r * 0.7, g: c.g * 0.7, b: c.b * 0.7 });
        if (l < 0.45) return { css: toCss(c), kind: 'ink', pen, alpha: 1 };
        return { css: toCss(c, 0.2 * (c.a === undefined ? 1 : c.a)), kind: 'tint', pen, alpha: 0.2 };
    }
    const dark = l > 0.7 ? { r: c.r * 0.65, g: c.g * 0.65, b: c.b * 0.65, a: c.a } : c;
    return { css: toCss(dark), kind: 'ink', pen: toCss(dark), alpha: c.a === undefined ? 1 : c.a };
}

function finishTheme(tv, role) {
    if (role === 'fill' && tv.tint) {
        const c = parseColor(tv.tint);
        return { css: toCss(c, tv.ta), kind: 'tint', pen: tv.pen, alpha: tv.ta, paper: !!tv.paper };
    }
    return { css: tv.pen, kind: 'ink', pen: tv.pen, alpha: 1 };
}

// ---------------------------------------------------------------------------
// Affine matrices [a,b,c,d,e,f]
// ---------------------------------------------------------------------------

export const IDENTITY = [1, 0, 0, 1, 0, 0];

export function mmul(m, n) {
    return [
        m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
        m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
        m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
    ];
}

export function mapPoint(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }

export function matScale(m) { return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; }

export function isAxisAligned(m) { return Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6; }

export function parseTransform(str) {
    let m = IDENTITY.slice();
    const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
    let t;
    while ((t = re.exec(String(str || '')))) {
        const a = t[2].split(/[\s,]+/).filter(Boolean).map(Number);
        if (a.some((v) => !Number.isFinite(v))) continue;
        let n = null;
        switch (t[1].toLowerCase()) {
            case 'matrix': if (a.length === 6) n = a; break;
            case 'translate': n = [1, 0, 0, 1, a[0] || 0, a[1] || 0]; break;
            case 'scale': n = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]; break;
            case 'rotate': {
                const r = (a[0] || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
                n = [c, s, -s, c, 0, 0];
                if (a.length >= 3) n = mmul(mmul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
                break;
            }
            case 'skewx': n = [1, 0, Math.tan((a[0] || 0) * Math.PI / 180), 1, 0, 0]; break;
            case 'skewy': n = [1, Math.tan((a[0] || 0) * Math.PI / 180), 0, 1, 0, 0]; break;
            default: break;
        }
        if (n) m = mmul(m, n);
    }
    return m;
}

export function parseLength(v, dflt = 0) {
    if (v === undefined || v === null || v === '') return dflt;
    const m = String(v).trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|pt|em|rem|%)?$/i);
    if (!m) return dflt;
    let n = parseFloat(m[1]);
    const u = (m[2] || '').toLowerCase();
    if (u === 'pt') n *= 4 / 3; else if (u === 'em' || u === 'rem') n *= 16; else if (u === '%') return dflt;
    return Number.isFinite(n) ? n : dflt;
}
