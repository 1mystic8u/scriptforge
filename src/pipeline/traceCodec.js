/**
 * Compact, URL/diagram-safe text encoding of traced strokes so a trace survives reloads inside the note:
 *   [DIAGRAM: custom_image | trace=<code> | label=...]
 *
 * Code = "1" + width(varint) + height(varint) + strokes. Alphabet A-Z a-z 0-9 - _ (6 bits: bit5 = continue).
 * Each stroke: header varint (n<<2 | fill<<1 | closed), first point as zig-zag delta from the previous stroke end,
 * then zig-zag deltas. Strokes are concatenated; the header makes the stream self-delimiting.
 * Safe for the `|`, `=` and `]` delimiters used by the diagram parser. Never throws.
 */
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const REV = (() => { const m = {}; for (let i = 0; i < ALPHA.length; i++) m[ALPHA[i]] = i; return m; })();

function putVar(out, v) {
    v = Math.max(0, Math.floor(v));
    do {
        let d = v & 31;
        v = Math.floor(v / 32);
        if (v > 0) d |= 32;
        out.push(ALPHA[d]);
    } while (v > 0);
}
const zz = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const unzz = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

export const MAX_TRACE_CHARS = 60000;

export function encodeTrace(trace) {
    try {
        const out = ['1'];
        putVar(out, trace.width);
        putVar(out, trace.height);
        let px = 0, py = 0;
        for (const s of trace.strokes || []) {
            const pts = s.pts;
            if (!pts || pts.length < 2) continue;
            putVar(out, (pts.length << 2) | (s.fill ? 2 : 0) | (s.closed ? 1 : 0));
            for (const p of pts) {
                const x = Math.round(p[0]), y = Math.round(p[1]);
                putVar(out, zz(x - px));
                putVar(out, zz(y - py));
                px = x; py = y;
            }
        }
        return out.join('');
    } catch {
        return '';
    }
}

/** Returns { width, height, strokes } or null for malformed input. */
export function decodeTrace(code) {
    try {
        const s = String(code || '').trim();
        if (!s || s[0] !== '1') return null;
        let i = 1;
        const getVar = () => {
            let v = 0, mul = 1, guard = 0;
            for (;;) {
                if (i >= s.length || guard++ > 8) throw new Error('eof');
                const d = REV[s[i++]];
                if (d === undefined) throw new Error('bad char');
                v += (d & 31) * mul;
                mul *= 32;
                if (!(d & 32)) return v;
            }
        };
        const width = getVar(), height = getVar();
        if (!(width > 0 && height > 0 && width < 20000 && height < 20000)) return null;
        const strokes = [];
        let px = 0, py = 0;
        while (i < s.length) {
            const head = getVar();
            const n = head >> 2;
            if (n < 2 || n > 100000) return null;
            const pts = [];
            for (let k = 0; k < n; k++) {
                px += unzz(getVar());
                py += unzz(getVar());
                pts.push([px, py]);
            }
            strokes.push({ pts, closed: !!(head & 1), fill: !!(head & 2) });
        }
        return { width, height, strokes };
    } catch {
        return null;
    }
}

/** Build the one-line diagram tag. Label is stripped of delimiters. */
export function makeTraceTag(trace, label) {
    const code = encodeTrace(trace);
    if (!code) return '';
    const lab = String(label || '').replace(/[|\]\[\r\n=]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return `[DIAGRAM: custom_image | trace=${code}${lab ? ` | label=${lab}` : ''}]`;
}
