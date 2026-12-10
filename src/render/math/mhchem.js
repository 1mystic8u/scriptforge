/**
 * Minimal mhchem (\ce / \pu) converter.
 * Converts chemistry notation into a LaTeX string understood by parser.js.
 * Pure string processing; never throws.
 *
 * Supported: element symbols (upright), subscripts (H2O), leading coefficients (2H2O, 1/2O2),
 * charges (Fe^3+, SO4^2-, Na+, Cl-, ^{2+}), arrows (-> --> <- <-> <=> <=>> <<=>) with [above][below] labels,
 * "+" between species, states (s) (l) (g) (aq), standalone ^ (gas) and v (precipitate),
 * hydrates (CuSO4.5H2O, CuSO4*5H2O), isotopes (^{227}_{90}Th), inline $math$ and raw \commands.
 */

const STATES = /^\((s|l|g|aq|cr|aq\.)\)/;

const ARROWS = [
    ['<=>>', 'eqR'], ['<<=>', 'eqL'], ['<=>', 'eq'], ['<-->', 'both'], ['<->', 'both'],
    ['<--', 'left'], ['<-', 'left'], ['-->', 'right'], ['->', 'right'], ['=>', 'right']
];

function matchBalanced(str, i, open, close) {
    let depth = 0;
    for (let k = i; k < str.length; k++) {
        if (str[k] === '\\') { k++; continue; }
        if (str[k] === open) depth++;
        else if (str[k] === close) {
            depth--;
            if (depth === 0) return k;
        }
    }
    return -1;
}

function labelToLatex(label) {
    const t = label.trim();
    if (!t) return '';
    return ceToLatex(t);
}

function arrowLatex(kind, above, below) {
    const a = labelToLatex(above || '');
    const b = labelToLatex(below || '');
    const cmdMap = {
        right: 'xrightarrow', left: 'xleftarrow', both: 'xleftrightarrow',
        eq: 'xrightleftharpoons', eqR: 'xrightleftharpoons', eqL: 'xleftrightharpoons'
    };
    const cmd = cmdMap[kind] || 'xrightarrow';
    return `\\;\\${cmd}${b ? `[${b}]` : ''}{${a}}\\;`;
}

function isBoundary(ch) {
    return ch === undefined || ch === '' || /[\s)\]},;]/.test(ch);
}

/**
 * Convert an mhchem \ce{...} body into LaTeX.
 */
export function ceToLatex(input) {
    try {
        return convertCe(String(input ?? ''));
    } catch (_) {
        return `\\mathrm{${String(input ?? '').replace(/[\\{}^_$]/g, '')}}`;
    }
}

function convertCe(src) {
    const s = src.trim();
    let out = '';
    let i = 0;
    // prevKind: 'start' (species start / after operator), 'elem' (element/closing bracket), 'other'
    let prev = 'start';

    while (i < s.length) {
        const ch = s[i];
        const rest = s.slice(i);

        // whitespace
        if (/\s/.test(ch)) {
            while (i < s.length && /\s/.test(s[i])) i++;
            prev = 'start';
            continue;
        }

        // inline math
        if (ch === '$') {
            const close = s.indexOf('$', i + 1);
            const end = close === -1 ? s.length : close;
            out += `{${s.slice(i + 1, end)}}`;
            i = close === -1 ? s.length : close + 1;
            prev = 'other';
            continue;
        }

        // raw braces and commands pass through
        if (ch === '{') {
            const close = matchBalanced(s, i, '{', '}');
            const end = close === -1 ? s.length - 1 : close;
            out += s.slice(i, end + 1);
            i = end + 1;
            prev = 'other';
            continue;
        }
        if (ch === '\\') {
            let j = i + 1;
            if (/[a-zA-Z]/.test(s[j] || '')) { while (j < s.length && /[a-zA-Z]/.test(s[j])) j++; }
            else j = Math.min(s.length, j + 1);
            out += s.slice(i, j) + (/[a-zA-Z]/.test(s[j - 1]) ? ' ' : '');
            i = j;
            prev = 'other';
            continue;
        }

        // arrows
        let arrowHit = null;
        for (const [tok, kind] of ARROWS) {
            if (rest.startsWith(tok)) { arrowHit = [tok, kind]; break; }
        }
        if (arrowHit && !(arrowHit[0] === '->' && false)) {
            i += arrowHit[0].length;
            let above = '';
            let below = '';
            if (s[i] === '[') {
                const close = matchBalanced(s, i, '[', ']');
                if (close !== -1) { above = s.slice(i + 1, close); i = close + 1; }
                if (s[i] === '[') {
                    const close2 = matchBalanced(s, i, '[', ']');
                    if (close2 !== -1) { below = s.slice(i + 1, close2); i = close2 + 1; }
                }
            }
            out += arrowLatex(arrowHit[1], above, below);
            prev = 'start';
            continue;
        }

        // '=' and '#' bonds / equals
        if (ch === '=') { out += '{=}'; i++; prev = 'other'; continue; }
        if (ch === '#') { out += '\\equiv '; i++; prev = 'other'; continue; }

        // plus: operator (preceded by space/start) or charge (attached)
        if (ch === '+' || ch === '-') {
            const before = s[i - 1];
            const attached = i > 0 && !/\s/.test(before) && prev !== 'start';
            const after = s[i + 1];
            if (attached && (isBoundary(after) || after === '^' || after === '_')) {
                out += `^{${ch === '-' ? '-' : '+'}}`;
                i++;
                prev = 'other';
                continue;
            }
            if (ch === '+') {
                out += '\\,+\\,';
                i++;
                prev = 'start';
                continue;
            }
            // '-' bond between species
            out += '{-}';
            i++;
            prev = 'other';
            continue;
        }

        // states
        const st = rest.match(STATES);
        if (st && prev !== 'start') {
            out += `\\mathrm{${st[0]}}`;
            i += st[0].length;
            prev = 'other';
            continue;
        }

        // caret: charge / exponent, or gas-up arrow
        if (ch === '^') {
            const before = s[i - 1];
            const after = s[i + 1];
            if ((i === 0 || /\s/.test(before)) && isBoundary(after)) {
                out += '\\uparrow ';
                i++;
                prev = 'other';
                continue;
            }
            if (after === '{') {
                const close = matchBalanced(s, i + 1, '{', '}');
                const end = close === -1 ? s.length - 1 : close;
                out += `^${s.slice(i + 1, end + 1)}`;
                i = end + 1;
                prev = 'other';
                continue;
            }
            const m = s.slice(i + 1).match(/^(\d*[+-]*|\d+)/);
            const body = m ? m[0] : '';
            if (body) {
                out += `^{${body.replace(/-/g, '-')}}`;
                i += 1 + body.length;
            } else if (/[A-Za-z]/.test(after || '')) {
                out += `^{${after}}`;
                i += 2;
            } else {
                i++;
            }
            prev = 'other';
            continue;
        }
        if (ch === '_') {
            if (s[i + 1] === '{') {
                const close = matchBalanced(s, i + 1, '{', '}');
                const end = close === -1 ? s.length - 1 : close;
                out += `_${s.slice(i + 1, end + 1)}`;
                i = end + 1;
            } else {
                out += `_{${s[i + 1] || ''}}`;
                i += 2;
            }
            prev = 'other';
            continue;
        }

        // precipitate arrow: lone 'v'
        if (ch === 'v' && (i === 0 || /\s/.test(s[i - 1])) && isBoundary(s[i + 1]) && prev === 'start') {
            // 'v' alone after a species and whitespace
            if (out.length > 0) {
                out += '\\downarrow ';
                i++;
                prev = 'other';
                continue;
            }
        }

        // hydrate dot
        if ((ch === '.' || ch === '*') && prev !== 'start' && /[A-Z0-9\d(]/.test(s[i + 1] || '')) {
            out += '\\cdot ';
            i++;
            prev = 'start';
            continue;
        }

        // numbers
        if (/[0-9]/.test(ch)) {
            if (prev === 'elem') {
                const m = rest.match(/^\d+/);
                out += `_{${m[0]}}`;
                i += m[0].length;
                prev = 'elem';
            } else {
                const m = rest.match(/^\d+(?:[./]\d+)?/);
                out += `${m[0]}\\,`;
                i += m[0].length;
                prev = 'start';
            }
            continue;
        }

        // element symbols / words
        if (/[A-Z]/.test(ch)) {
            const m = rest.match(/^[A-Z][a-z]?/);
            out += `\\mathrm{${m[0]}}`;
            i += m[0].length;
            prev = 'elem';
            continue;
        }
        if (/[a-z]/.test(ch)) {
            const m = rest.match(/^[a-z]+/);
            out += `\\mathrm{${m[0]}}`;
            i += m[0].length;
            prev = 'elem';
            continue;
        }

        // brackets
        if (ch === '(' || ch === '[') {
            out += ch === '(' ? '(' : '[';
            i++;
            prev = 'other';
            continue;
        }
        if (ch === ')' || ch === ']') {
            out += ch;
            i++;
            prev = 'elem';
            continue;
        }

        // everything else (',', ';', '/', '~', ...) passes through as a literal
        if (ch === '%') out += '\\%';
        else if (ch === '&') out += '\\&';
        else if (ch === '_') out += '\\_';
        else out += ch;
        i++;
        prev = 'other';
    }
    return out;
}

/**
 * Convert an mhchem \pu{...} body (physical unit) into LaTeX.
 */
export function puToLatex(input) {
    try {
        const t = String(input ?? '').trim();
        const m = t.match(/^([+\-]?[\d.,]+(?:\s*[xX*]\s*10\s*\^\s*\{?[+\-]?\d+\}?)?)\s*(.*)$/);
        let numPart = '';
        let unitPart = t;
        if (m) { numPart = m[1]; unitPart = m[2]; }
        numPart = numPart.replace(/\s*[xX*]\s*10\s*\^\s*\{?([+\-]?\d+)\}?/, '\\times10^{$1}');
        const unit = unitPart
            .replace(/\/\//g, '/')
            .replace(/\^\s*\{?([+\-]?\d+)\}?/g, '^{$1}')
            .replace(/([A-Za-z])([+\-]?\d+)(?=\s|\/|$|\^|\.)/g, (all, a, n) => (/^[+\-]?\d+$/.test(n) ? `${a}^{${n}}` : all));
        const unitTex = unit
            .split(/(\^\{[^}]*\})/)
            .map(seg => (seg.startsWith('^{') ? seg : (seg ? `\\mathrm{${seg.replace(/\s+/g, '\\,')}}` : '')))
            .join('')
            .replace(/\\mathrm\{([^}]*)\\,\}/g, '\\mathrm{$1}');
        return `${numPart}${numPart && unitTex ? '\\,' : ''}${unitTex}`;
    } catch (_) {
        return `\\mathrm{${String(input ?? '')}}`;
    }
}

export default ceToLatex;
