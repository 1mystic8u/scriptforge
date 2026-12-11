/**
 * Rich-note normaliser: turns markdown / HTML notes into the ScriptForge line language.
 * Pure string processing (no DOM, no Node APIs). Idempotent.
 *
 * Output line forms: headings, blank lines, `$$ x $$`, `[DIAGRAM: ...]`, `[HR]`,
 * `> quote`, `> [!NOTE] title`, indented list items, `**▸ summary**`, plain text.
 */

const enc = (s) => encodeURIComponent(String(s ?? ''));

const NAMED = {
    lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', times: '×', divide: '÷',
    rarr: '→', larr: '←', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', lArr: '⇐', hArr: '⇔',
    le: '≤', ge: '≥', ne: '≠', asymp: '≈', plusmn: '±', minus: '−', middot: '·', hellip: '…',
    mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
    copy: '©', reg: '®', trade: '™', deg: '°', micro: 'µ', para: '¶', sect: '§', bull: '•',
    check: '✓', cross: '✗', infin: '∞', sum: '∑', prod: '∏', radic: '√', part: '∂', nabla: '∇',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ',
    pi: 'π', sigma: 'σ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', euro: '€',
    pound: '£', yen: '¥', cent: '¢', ensp: ' ', emsp: ' ', thinsp: ' ', zwj: '', shy: ''
};

function decodeEntities(s) {
    if (!s || s.indexOf('&') === -1) return s;
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, body) => {
        if (body[0] === '#') {
            const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
            if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m;
            try { return String.fromCodePoint(code); } catch (e) { return m; }
        }
        return Object.prototype.hasOwnProperty.call(NAMED, body) ? NAMED[body] : m;
    });
}

function decodeMathEntities(s) {
    if (!s || s.indexOf('&') === -1) return s;
    return s.replace(/&(lt|gt|amp);/g, (m, n) => (n === 'lt' ? '<' : n === 'gt' ? '>' : '&'));
}

/* ------------------------------------------------------------------ */
/* Frontmatter                                                         */
/* ------------------------------------------------------------------ */

function yamlScalar(v) {
    v = v.trim();
    if (v === '') return '';
    if ((v[0] === '"' && v[v.length - 1] === '"' && v.length >= 2) || (v[0] === "'" && v[v.length - 1] === "'" && v.length >= 2)) {
        const inner = v.slice(1, -1);
        return v[0] === '"' ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\') : inner.replace(/''/g, "'");
    }
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (v === 'null' || v === '~') return null;
    return v.replace(/\s+#.*$/, '');
}

function splitFlowList(inner) {
    const items = [];
    let cur = '';
    let quote = '';
    for (let i = 0; i < inner.length; i++) {
        const c = inner[i];
        if (quote) {
            cur += c;
            if (c === quote) quote = '';
        } else if (c === '"' || c === "'") {
            quote = c;
            cur += c;
        } else if (c === ',') {
            items.push(cur);
            cur = '';
        } else cur += c;
    }
    if (cur.trim() !== '') items.push(cur);
    return items.map(yamlScalar).filter((x) => x !== '');
}

function parseYamlish(raw) {
    const meta = {};
    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim() || /^\s*#/.test(line)) continue;
        const m = line.match(/^([A-Za-z0-9_][\w .-]*?)\s*:(?:\s+(.*)|\s*)$/);
        if (!m) continue;
        const key = m[1].trim().toLowerCase();
        let val = (m[2] || '').trim();
        if (val === '' || val === '|' || val === '>' || val === '|-' || val === '>-') {
            const block = [];
            let j = i + 1;
            while (j < lines.length && (/^\s+\S/.test(lines[j]) || lines[j].trim() === '' || /^-\s/.test(lines[j]))) {
                if (lines[j].trim() === '' && !(j + 1 < lines.length && /^(\s+|-\s)/.test(lines[j + 1]))) break;
                block.push(lines[j]);
                j++;
            }
            if (val === '' && block.length && block.every((b) => !b.trim() || /^\s*-(\s|$)/.test(b))) {
                meta[key] = block.filter((b) => b.trim()).map((b) => yamlScalar(b.replace(/^\s*-\s*/, '')));
                i = j - 1;
                continue;
            }
            if (val !== '') {
                const parts = block.map((b) => b.trim());
                meta[key] = val[0] === '|' ? parts.join('\n') : parts.join(' ');
                i = j - 1;
                continue;
            }
            meta[key] = '';
            continue;
        }
        if (val[0] === '[' && val[val.length - 1] === ']') meta[key] = splitFlowList(val.slice(1, -1));
        else meta[key] = yamlScalar(val);
    }
    if (meta.tags !== undefined && !Array.isArray(meta.tags)) {
        meta.tags = String(meta.tags).split(',').map((t) => t.trim()).filter(Boolean);
    }
    return meta;
}

function stripFrontmatter(text) {
    const m = text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
    if (!m) return { meta: {}, body: text };
    const rawLines = m[1].split(/\r?\n/);
    const ok = rawLines.every((l) => !l.trim() || /^\s/.test(l) || /^#/.test(l) || /^-\s/.test(l) || /^[A-Za-z0-9_][\w .-]*:(\s|$)/.test(l));
    if (!ok) return { meta: {}, body: text };
    return { meta: parseYamlish(m[1]), body: text.slice(m[0].length) };
}

/* ------------------------------------------------------------------ */
/* Inline handling                                                     */
/* ------------------------------------------------------------------ */

const STRIP_INLINE = new Set(['a', 'span', 'u', 'mark', 'sub', 'sup', 'small', 'kbd', 'abbr', 'font', 'big', 'cite', 'q', 'var', 'samp', 'time', 'label', 'ins', 'tt', 'p', 'div', 'center', 'wbr', 'figcaption', 'figure', 'li', 'ul', 'ol', 'font']);
const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s[^<>]*)?)(\/?)>/g;

function getAttr(tag, name) {
    const re = new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
    const m = tag.match(re);
    return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function textSegment(s, stripAll) {
    if (s.indexOf('<') !== -1) {
        s = s.replace(TAG_RE, (all, close, name0, attrs) => {
            const name = name0.toLowerCase();
            if (name === 'b' || name === 'strong') return '**';
            if (name === 'i' || name === 'em') return '*';
            if (name === 'code') return '`';
            if (name === 'del' || name === 's' || name === 'strike') return '~~';
            if (name === 'br') return close ? '' : '\n';
            if (name === 'img') return close ? '' : getAttr(all, 'alt');
            if (STRIP_INLINE.has(name)) return '';
            return stripAll ? '' : all;
        });
    }
    return decodeEntities(s);
}

function inline(s, stripAll) {
    if (s.indexOf('<') === -1 && s.indexOf('&') === -1 && s.indexOf('$') === -1 && s.indexOf('\\(') === -1) return s;
    let out = '';
    let buf = '';
    const flush = () => { if (buf) { out += textSegment(buf, stripAll); buf = ''; } };
    const n = s.length;
    let i = 0;
    while (i < n) {
        const c = s[i];
        if (c === '\\') {
            if (s[i + 1] === '(') {
                const j = s.indexOf('\\)', i + 2);
                if (j !== -1) {
                    flush();
                    const inner = decodeMathEntities(s.slice(i + 2, j).trim());
                    out += inner ? '$' + inner + '$' : '';
                    i = j + 2;
                    continue;
                }
            }
            buf += c + (s[i + 1] ?? '');
            i += 2;
            continue;
        }
        if (c === '`') {
            let k = i;
            while (s[k] === '`') k++;
            const run = s.slice(i, k);
            const j = s.indexOf(run, k);
            if (j !== -1) {
                flush();
                out += s.slice(i, j + run.length);
                i = j + run.length;
                continue;
            }
            buf += run;
            i = k;
            continue;
        }
        if (c === '$') {
            if (s[i + 1] === '$') {
                const j = s.indexOf('$$', i + 2);
                if (j !== -1) {
                    flush();
                    out += decodeMathEntities(s.slice(i, j + 2));
                    i = j + 2;
                    continue;
                }
                buf += '$$';
                i += 2;
                continue;
            }
            if (i + 1 < n && !/\s/.test(s[i + 1])) {
                let j = i + 1;
                let found = -1;
                while (j < n) {
                    if (s[j] === '\\') { j += 2; continue; }
                    if (s[j] === '$') { found = j; break; }
                    j++;
                }
                if (found > i + 1 && !/\s/.test(s[found - 1]) && !/\d/.test(s[found + 1] || '')) {
                    flush();
                    out += decodeMathEntities(s.slice(i, found + 1));
                    i = found + 1;
                    continue;
                }
            }
            buf += c;
            i++;
            continue;
        }
        buf += c;
        i++;
    }
    flush();
    return out;
}

const inlineOne = (s, stripAll) => inline(s, stripAll).replace(/\s*\n\s*/g, ' ');

/* ------------------------------------------------------------------ */
/* HTML helpers                                                        */
/* ------------------------------------------------------------------ */

function findClose(html, name, start) {
    const re = new RegExp('<(/?)' + name + '(?=[\\s>/])[^>]*>', 'gi');
    re.lastIndex = start;
    let depth = 1;
    let m;
    while ((m = re.exec(html))) {
        if (m[1]) {
            depth--;
            if (depth === 0) return { innerEnd: m.index, end: m.index + m[0].length };
        } else if (!/\/\s*>$/.test(m[0])) depth++;
    }
    return null;
}

function imgLine(tag) {
    const src = getAttr(tag, 'src');
    const alt = getAttr(tag, 'alt');
    let extra = '';
    for (const k of ['width', 'height', 'title']) {
        const v = getAttr(tag, k).trim();
        if (!v) continue;
        if (k === 'title') extra += ` | title=${enc(v)}`;
        else if (/^\d+(\.\d+)?(px)?$/i.test(v)) extra += ` | ${k}=${parseFloat(v)}`;
    }
    return `[DIAGRAM: image | src=${enc(src)} | alt=${enc(alt)}${extra}]`;
}

const MD_IMG_RE = /^\s*!\[([^\]]*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"([^"]*)"|'([^']*)'))?\s*\)\s*$/;

function mdImageLine(line) {
    const m = line.match(MD_IMG_RE);
    if (!m) return null;
    let src = m[2];
    if (src[0] === '<') src = src.slice(1, -1);
    const title = m[3] ?? m[4] ?? '';
    return `[DIAGRAM: image | src=${enc(decodeEntities(src))} | alt=${enc(decodeEntities(m[1]))}${title ? ` | title=${enc(decodeEntities(title))}` : ''}]`;
}

function htmlToLines(html) {
    const h = html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
        .replace(/<hr\b[^>]*>/gi, '\n[HR]\n')
        .replace(/<img\b[^>]*>/gi, (m) => '\n' + imgLine(m) + '\n')
        .replace(/<br\b[^>]*>/gi, '\n')
        .replace(/<\/?(?:div|p|figure|figcaption|section|article|aside|header|footer|nav|main|ul|ol|blockquote|pre|table|thead|tbody|tfoot|tr|dl|dt|dd|center|details|summary)\b[^>]*>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '\n- ')
        .replace(/<\/li\s*>/gi, '\n')
        .replace(/<h([1-6])\b[^>]*>/gi, (m, n) => '\n' + '#'.repeat(Number(n)) + ' ')
        .replace(/<\/h[1-6]\s*>/gi, '\n');
    const res = [];
    for (const part of h.split('\n')) {
        const t = part.replace(/\s+/g, ' ').trim();
        if (!t) continue;
        if (t === '[HR]' || t.startsWith('[DIAGRAM:')) res.push(t);
        else {
            const r = inline(t, true).split('\n').map((x) => x.trim()).filter(Boolean);
            for (const x of r) res.push(x);
        }
    }
    return res;
}

function htmlTableToDiagram(html) {
    const rows = [];
    const aligns = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi;
    let rm;
    let headerFromTh = false;
    while ((rm = rowRe.exec(html))) {
        const cells = [];
        const cellRe = /<(t[hd])\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi;
        let cm;
        let hasTh = false;
        while ((cm = cellRe.exec(rm[1]))) {
            if (cm[1].toLowerCase() === 'th') hasTh = true;
            if (rows.length === 0) {
                const al = (getAttr(cm[0], 'align') || (cm[2].match(/text-align\s*:\s*(left|center|right)/i) || [])[1] || '').toLowerCase();
                aligns.push(al === 'left' || al === 'center' || al === 'right' ? al : null);
            }
            const body = htmlToLines(cm[3]).join(' ');
            cells.push(body);
        }
        if (rows.length === 0 && hasTh) headerFromTh = true;
        if (cells.length) rows.push(cells);
    }
    if (!rows.length) return null;
    const header = rows[0];
    const body = rows.slice(1);
    void headerFromTh;
    const width = header.length;
    const norm = (r) => { const c = r.slice(0, width); while (c.length < width) c.push(''); return c; };
    const al = header.map((_, i) => aligns[i] ?? null);
    return mdtableLine({ header, align: al, rows: body.map(norm) });
}

function mdtableLine(data) {
    return `[DIAGRAM: mdtable | data=${enc(JSON.stringify(data))}]`;
}

function svgLine(svg, caption) {
    const one = svg.replace(/\s*[\r\n]+\s*/g, ' ').trim();
    return `[DIAGRAM: svg | ${caption ? 'caption=' + enc(caption) + ' | ' : ''}${one}]`;
}

const CAPTION_CLASS_RE = /(?:^|\s)(?:fig-?cap(?:tion)?|caption)(?:\s|$)/i;

function findCaptions(html) {
    const caps = [];
    const re = /<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
    let m;
    while ((m = re.exec(html))) {
        const name = m[1].toLowerCase();
        if (name === 'svg') continue;
        const cls = getAttr(m[0], 'class');
        if (name !== 'figcaption' && !(cls && CAPTION_CLASS_RE.test(cls))) continue;
        if (/\/\s*>$/.test(m[0])) continue;
        const close = findClose(html, name, m.index + m[0].length);
        if (!close) continue;
        const text = htmlToLines(html.slice(m.index + m[0].length, close.innerEnd)).join(' ');
        caps.push({ start: m.index, end: close.end, text });
        re.lastIndex = close.end;
    }
    return caps;
}

function htmlBlockToLines(html) {
    const out = [];
    const items = [];
    const re = /<(svg|table)(?=[\s>/])[^>]*>/gi;
    let m;
    let pos = 0;
    while ((m = re.exec(html))) {
        if (m.index < pos) continue;
        const name = m[1].toLowerCase();
        const close = findClose(html, name, m.index + m[0].length);
        const end = close ? close.end : html.length;
        items.push({ kind: name, start: m.index, end });
        pos = end;
        re.lastIndex = end;
    }
    const svgs = items.filter((it) => it.kind === 'svg');
    let caps = [];
    if (svgs.length) {
        caps = findCaptions(html).filter((c) => !items.some((it) => c.start >= it.start && c.end <= it.end));
        for (const c of caps) {
            let best = null;
            for (const s of svgs) {
                if (s.end <= c.start) best = s;
            }
            if (!best) best = svgs.find((s) => s.start >= c.end) || null;
            c.owner = best;
            if (best && !best.caption) best.caption = c.text;
        }
    }
    const used = caps.filter((c) => c.owner);
    let cursor = 0;
    const textBetween = (a, b) => {
        let seg = '';
        let p = a;
        for (const c of used) {
            if (c.start >= a && c.end <= b) {
                seg += html.slice(p, c.start);
                p = c.end;
            }
        }
        seg += html.slice(p, b);
        return seg;
    };
    for (const it of items) {
        for (const l of htmlToLines(textBetween(cursor, it.start))) out.push(l);
        const chunk = html.slice(it.start, it.end);
        if (it.kind === 'svg') out.push(svgLine(chunk, it.caption || ''));
        else {
            const t = htmlTableToDiagram(chunk);
            if (t) out.push(t);
        }
        cursor = it.end;
    }
    for (const l of htmlToLines(textBetween(cursor, html.length))) out.push(l);
    return out;
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

function splitRow(line) {
    let s = line.trim();
    if (s[0] === '|') s = s.slice(1);
    if (s.length && s[s.length - 1] === '|' && s[s.length - 2] !== '\\') s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    let inMath = false;
    let inCode = false;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '\\' && i + 1 < s.length) {
            if (s[i + 1] === '|' && !inMath && !inCode) { cur += '|'; i++; continue; }
            cur += c + s[i + 1];
            i++;
            continue;
        }
        if (c === '`') inCode = !inCode;
        else if (c === '$' && !inCode) inMath = !inMath;
        if (c === '|' && !inMath && !inCode) {
            cells.push(cur.trim());
            cur = '';
        } else cur += c;
    }
    cells.push(cur.trim());
    return cells;
}

const DELIM_RE = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/;

function isTableStart(lines, i) {
    const h = lines[i];
    const d = lines[i + 1];
    if (d === undefined || h.indexOf('|') === -1) return false;
    const dt = d.trim();
    if (!DELIM_RE.test(dt) || (dt.indexOf('|') === -1 && h.trim().indexOf('|') === -1)) return false;
    return splitRow(h).length === splitRow(dt).length;
}

/* ------------------------------------------------------------------ */
/* Block normaliser                                                    */
/* ------------------------------------------------------------------ */

const BLOCK_TAGS = 'div|figure|svg|table|p|center|section|article|aside|header|footer|nav|main|ul|ol|blockquote|pre|h[1-6]|img|dl|form|picture|figcaption|video|iframe';
const BLOCK_START_RE = new RegExp('^<(' + BLOCK_TAGS + ')(?=[\\s>/])', 'i');
const VOID_TAGS = new Set(['img', 'hr', 'br', 'input', 'meta', 'link']);
const FENCE_RE = /^(\s*)(`{3,}|~{3,})\s*([^\n]*)$/;
const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

function expandTabs(ws) {
    return ws.replace(/\t/g, '    ');
}

function collectHtml(lines, i, name) {
    if (VOID_TAGS.has(name)) return i;
    const openRe = new RegExp('<' + name + '(?=[\\s>/])[^>]*>', 'gi');
    const closeRe = new RegExp('</' + name + '\\s*>', 'gi');
    let depth = 0;
    for (let j = i; j < lines.length; j++) {
        const opens = (lines[j].match(openRe) || []).filter((o) => !/\/\s*>$/.test(o)).length;
        const closes = (lines[j].match(closeRe) || []).length;
        depth += opens - closes;
        if (depth <= 0) return j;
    }
    let j = i;
    while (j + 1 < lines.length && lines[j + 1].trim() !== '') j++;
    return j;
}

function dedent(lines, indent) {
    return lines.map((l) => {
        let k = 0;
        while (k < indent && (l[k] === ' ' || l[k] === '\t')) k++;
        return l.slice(k);
    });
}

function fenceToLine(lang, body) {
    const lg = lang.toLowerCase();
    if (lg === 'mermaid') return `[DIAGRAM: mermaid | src=${enc(body)}]`;
    if (lg === 'math' || lg === 'latex' || lg === 'tex') {
        const c = decodeMathEntities(body.split('\n').map((x) => x.trim()).filter(Boolean).join(' '));
        return `$$ ${c} $$`;
    }
    if (lg === 'svg') return svgLine(body, '');
    return `[DIAGRAM: code | lang=${enc(lg || 'text')} | src=${enc(body)}]`;
}

function normalizeBlock(lines) {
    const out = [];
    let stack = [];
    let lastItem = -1;
    let blankSeen = false;

    const pushPlain = (text, indentWs) => {
        // text may contain \n from <br>
        const parts = text.split('\n');
        for (const p of parts) out.push(p.trimEnd());
        void indentWs;
    };

    for (let i = 0; i < lines.length;) {
        const raw = lines[i];
        const line = raw.replace(/\s+$/, '');
        const t = line.trim();

        if (t === '') {
            out.push('');
            lastItem = -1;
            blankSeen = true;
            i++;
            continue;
        }

        // [sketch: ...] blocks are passed through untouched
        if (/^\s*\[sketch:/i.test(line)) {
            if (line.endsWith(']')) {
                out.push(line);
                i++;
            } else {
                let close = -1;
                for (let j = i + 1; j < lines.length; j++) {
                    if (lines[j].replace(/\s+$/, '').endsWith(']')) { close = j; break; }
                }
                if (close === -1) {
                    out.push(line);
                    i++;
                } else {
                    for (let j = i; j <= close; j++) out.push(lines[j].replace(/\s+$/, ''));
                    i = close + 1;
                }
            }
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // fenced code
        const fm = line.match(FENCE_RE);
        if (fm && !(fm[2][0] === '`' && fm[3].indexOf('`') !== -1)) {
            const indent = expandTabs(fm[1]).length;
            const ch = fm[2][0];
            const len = fm[2].length;
            const lang = (fm[3].trim().split(/[\s{]/)[0] || '').replace(/^\./, '');
            const body = [];
            let j = i + 1;
            const closeRe = new RegExp('^\\s*' + (ch === '`' ? '`' : '~') + '{' + len + ',}\\s*$');
            while (j < lines.length && !closeRe.test(lines[j])) { body.push(lines[j]); j++; }
            out.push(fenceToLine(lang, dedent(body, indent).join('\n').replace(/\s+$/, '')));
            i = j < lines.length ? j + 1 : j;
            lastItem = -1; blankSeen = false;
            continue;
        }

        // Markdown image on its own line
        const mdImg = mdImageLine(line);
        if (mdImg) {
            out.push(mdImg);
            i++;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // existing ScriptForge syntax
        if (/^\s*\[DIAGRAM:/i.test(line) || /^\s*(--+PAGE--+|\[\s*PAGE\s*BREAK\s*\]|\[PAGE:.*\]|\[HR\])\s*$/i.test(line)) {
            out.push(t);
            i++;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // blockquote / callout
        if (/^ {0,3}>/.test(line)) {
            const inner = [];
            let j = i;
            while (j < lines.length && /^ {0,3}>/.test(lines[j])) {
                inner.push(lines[j].replace(/^ {0,3}>[ ]?/, ''));
                j++;
            }
            for (const l of normalizeBlock(inner)) {
                if (/^\[DIAGRAM:/.test(l) || l === '[HR]') out.push(l);
                else out.push(l === '' ? '>' : '> ' + l);
            }
            i = j;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // html details / summary / hr / br
        if (/^<\/?details\b[^>]*>$/i.test(t)) { i++; lastItem = -1; continue; }
        if (/^<summary\b/i.test(t)) {
            let j = i;
            let buf = lines[j];
            while (!/<\/summary\s*>/i.test(buf) && j + 1 < lines.length) { j++; buf += ' ' + lines[j]; }
            const body = buf.replace(/^\s*<summary\b[^>]*>/i, '').replace(/<\/summary\s*>[\s\S]*$/i, '');
            const txt = inlineOne(body, true).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
            out.push(`**▸ ${txt}**`);
            i = j + 1;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }
        if (/^<hr\b[^>]*\/?>$/i.test(t)) { out.push('[HR]'); i++; lastItem = -1; stack = []; continue; }
        if (/^<br\s*\/?>$/i.test(t)) { out.push(''); i++; lastItem = -1; continue; }
        const hm = t.match(BLOCK_START_RE);
        if (hm) {
            const name = hm[1].toLowerCase();
            const end = collectHtml(lines, i, name);
            const html = lines.slice(i, end + 1).join('\n');
            for (const l of htmlBlockToLines(html)) out.push(l);
            i = end + 1;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // display math: $$ ... $$ spanning lines
        if (t.startsWith('$$')) {
            const rest = t.slice(2);
            if (rest.indexOf('$$') !== -1) {
                out.push(inline(t, false));
                i++;
                lastItem = -1; blankSeen = false;
                continue;
            }
            const chunks = [];
            if (rest.trim()) chunks.push(rest.trim());
            let close = -1;
            let after = '';
            for (let j = i + 1; j < lines.length; j++) {
                const k = lines[j].indexOf('$$');
                if (k !== -1) {
                    const before = lines[j].slice(0, k).trim();
                    if (before) chunks.push(before);
                    after = lines[j].slice(k + 2).trim();
                    close = j;
                    break;
                }
                if (lines[j].trim()) chunks.push(lines[j].trim());
            }
            if (close !== -1) {
                out.push(`$$ ${decodeMathEntities(chunks.join(' '))} $$`);
                if (after) pushPlain(inline(after, false));
                i = close + 1;
                lastItem = -1; blankSeen = false;
                continue;
            }
        }
        if (t.startsWith('\\[')) {
            const rest = t.slice(2);
            const k0 = rest.indexOf('\\]');
            if (k0 !== -1) {
                out.push(`$$ ${decodeMathEntities(rest.slice(0, k0).trim())} $$`);
                const after = rest.slice(k0 + 2).trim();
                if (after) pushPlain(inline(after, false));
                i++;
                lastItem = -1; blankSeen = false;
                continue;
            }
            const chunks = [];
            if (rest.trim()) chunks.push(rest.trim());
            let close = -1;
            let after = '';
            for (let j = i + 1; j < lines.length; j++) {
                const k = lines[j].indexOf('\\]');
                if (k !== -1) {
                    const before = lines[j].slice(0, k).trim();
                    if (before) chunks.push(before);
                    after = lines[j].slice(k + 2).trim();
                    close = j;
                    break;
                }
                if (lines[j].trim()) chunks.push(lines[j].trim());
            }
            if (close !== -1) {
                out.push(`$$ ${decodeMathEntities(chunks.join(' '))} $$`);
                if (after) pushPlain(inline(after, false));
                i = close + 1;
                lastItem = -1; blankSeen = false;
                continue;
            }
        }

        // GFM table
        if (isTableStart(lines, i)) {
            const header = splitRow(lines[i]).map((c) => inlineOne(c, false));
            const align = splitRow(lines[i + 1]).map((c) => {
                const l = c.startsWith(':');
                const r = c.endsWith(':');
                return l && r ? 'center' : r ? 'right' : l ? 'left' : null;
            });
            const rows = [];
            let j = i + 2;
            while (j < lines.length && lines[j].trim() !== '' && lines[j].indexOf('|') !== -1) {
                const cells = splitRow(lines[j]).map((c) => inlineOne(c, false));
                const c2 = cells.slice(0, header.length);
                while (c2.length < header.length) c2.push('');
                rows.push(c2);
                j++;
            }
            out.push(mdtableLine({ header, align, rows }));
            i = j;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // horizontal rule
        if (HR_RE.test(line)) {
            out.push('[HR]');
            i++;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // heading
        if (/^ {0,3}#{1,6}(\s|$)/.test(line)) {
            pushPlain(inlineOne(t, false));
            i++;
            lastItem = -1; stack = []; blankSeen = false;
            continue;
        }

        // list item
        const lm = line.match(LIST_RE);
        if (lm) {
            const w = expandTabs(lm[1]).length;
            if (blankSeen && w === 0 && false) stack = [];
            while (stack.length && stack[stack.length - 1] > w) stack.pop();
            if (!stack.length || stack[stack.length - 1] < w) stack.push(w);
            const level = stack.length - 1;
            const parts = inline(lm[3], false).split('\n');
            out.push('  '.repeat(level) + lm[2] + ' ' + parts[0].trimEnd());
            lastItem = out.length - 1;
            for (let k = 1; k < parts.length; k++) {
                if (parts[k].trim()) out.push('  '.repeat(level) + '  ' + parts[k].trim());
            }
            blankSeen = false;
            i++;
            continue;
        }

        // lazy continuation of the previous list item
        const indentW = expandTabs(line.match(/^\s*/)[0]).length;
        if (lastItem >= 0 && indentW > 0) {
            const parts = inline(t, false).split('\n');
            out[lastItem] = (out[lastItem] + ' ' + parts[0].trim()).trimEnd();
            for (let k = 1; k < parts.length; k++) if (parts[k].trim()) out.push(parts[k].trim());
            i++;
            continue;
        }

        // plain text
        pushPlain(inline(t, false));
        if (indentW === 0) stack = [];
        lastItem = -1;
        blankSeen = false;
        i++;
    }
    return out;
}

export function normalizeRichNote(text) {
    const src = String(text ?? '').replace(/\r\n?/g, '\n');
    const { meta, body } = stripFrontmatter(src);
    const out = normalizeBlock(body.split('\n'));
    return { text: out.join('\n'), meta };
}

export default normalizeRichNote;
