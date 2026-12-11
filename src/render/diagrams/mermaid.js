/**
 * ScriptForge offline Mermaid subset (rich-note diagram type `mermaid`).
 *
 *   [DIAGRAM: mermaid | src=<encodeURIComponent source>]
 *
 * No library: a small parser + layered layout per diagram kind, drawn with the
 * same hand-drawn primitives as the rest of the diagram engine.
 * Supported: flowchart/graph, sequenceDiagram, stateDiagram(-v2), classDiagram, pie.
 * Anything else (or anything that fails to parse) falls back to a code block.
 */

import { drawHandwrittenWord } from '../glyph.js';
import { rLine, rRect, rPolygon, rCircle, rEllipse, rCurve, rArc } from './primitives.js';
import {
    renderCodeBlock, estimateCodeBlockHeight, decodeParam, counterOf, baseFont,
    textWidth, drawText, drawRoundedBox, withInk, strokeOpts, scaled, mathMetrics, splitMath
} from './codeblock.js';
import { planMermaidChart } from './mermaidCharts.js';
import { planMermaidGraph } from './mermaidGraphs.js';

// Extra diagram kinds live in their own modules; each returns null for kinds it does not own.
const EXTRA_PLANNERS = [planMermaidChart, planMermaidGraph];

const MAX_NODES = 160;

// ---------------------------------------------------------------------------
// text helpers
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

// ---------------------------------------------------------------------------
// source preprocessing + dispatch
// ---------------------------------------------------------------------------

function preprocess(src) {
    let text = String(src ?? '').replace(/\r\n?/g, '\n');
    text = text.replace(/^\s*---\n[\s\S]*?\n---\s*\n/, '');           // frontmatter
    text = text.replace(/%%\{[\s\S]*?\}%%/g, '');                      // directives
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

function detect(lines) {
    if (!lines.length) return null;
    const first = lines[0].trim();
    let m = first.match(/^(?:flowchart|graph)(?:-elk)?\b\s*(TD|TB|BT|LR|RL)?\s*;?\s*$/i);
    if (m) return { kind: 'flow', dir: (m[1] || 'TD').toUpperCase().replace('TB', 'TD') };
    if (/^sequenceDiagram\b/i.test(first)) return { kind: 'seq' };
    if (/^stateDiagram(?:-v2)?\b/i.test(first)) return { kind: 'state' };
    if (/^classDiagram(?:-v2)?\b/i.test(first)) return { kind: 'class' };
    if (/^pie\b/i.test(first)) return { kind: 'pie' };
    return null;
}

// ---------------------------------------------------------------------------
// graph model (flowchart / state / class)
// ---------------------------------------------------------------------------

function newGraph(kind, dir) {
    return { kind, dir, nodes: new Map(), edges: [], groups: new Map(), groupStack: [] };
}

function gNode(M, id, patch) {
    let n = M.nodes.get(id);
    if (!n) {
        n = { id, label: id, shape: 'rect', group: null, members: null, custom: false };
        M.nodes.set(id, n);
        if (M.groupStack.length) n.group = M.groupStack[M.groupStack.length - 1];
    } else if (n.group === null && M.groupStack.length) {
        n.group = M.groupStack[M.groupStack.length - 1];
    }
    if (patch) Object.assign(n, patch);
    return n;
}

function splitStatements(line) {
    const out = [];
    let cur = '';
    let q = false;
    for (const ch of line) {
        if (ch === '"') q = !q;
        if (ch === ';' && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim()).filter(Boolean);
}

const SHAPE_OPEN = [
    ['(((', [')))'], 'circle2'], ['((', ['))'], 'circle'], ['([', ['])'], 'stadium'], ['[[', [']]'], 'sub'],
    ['[(', [')]'], 'db'], ['{{', ['}}'], 'hex'], ['[/', ['/]', '\\]'], 'para'], ['[\\', ['\\]', '/]'], 'para'],
    ['[', [']'], 'rect'], ['(', [')'], 'round'], ['{', ['}'], 'diamond'], ['>', [']'], 'flag']
];

function parseNodeRef(s, i) {
    const idm = s.slice(i).match(/^[A-Za-z0-9_\u0080-￿][\w\u0080-￿.]*/);
    if (!idm) return null;
    const id = idm[0];
    let j = i + id.length;
    let label = null;
    let shape = null;
    const rest = s.slice(j);
    for (const [open, closers, shp] of SHAPE_OPEN) {
        if (!rest.startsWith(open)) continue;
        let k = j + open.length;
        while (s[k] === ' ') k++;
        let text;
        let end = -1;
        if (s[k] === '"') {
            const q = s.indexOf('"', k + 1);
            if (q < 0) continue;
            text = s.slice(k + 1, q);
            let p = q + 1;
            while (s[p] === ' ') p++;
            for (const cl of closers) if (s.startsWith(cl, p)) { end = p + cl.length; break; }
            if (end < 0) continue;
        } else {
            let best = -1;
            let bestCl = '';
            for (const cl of closers) {
                const p = s.indexOf(cl, k);
                if (p >= 0 && (best < 0 || p < best)) { best = p; bestCl = cl; }
            }
            if (best < 0) continue;
            text = s.slice(k, best);
            end = best + bestCl.length;
        }
        label = cleanLabel(text);
        shape = shp;
        j = end;
        break;
    }
    const cls = s.slice(j).match(/^:::[\w-]+/);
    if (cls) j += cls[0].length;
    return { id, label, shape, end: j };
}

function parseEdgeOp(s, i) {
    const rest = s.slice(i);
    const typeOf = (body) => (body[0] === '=' ? 'thick' : body.includes('.') ? 'dotted' : 'solid');
    let m = rest.match(/^(--|==|-\.)(?=\s)\s*(.+?)\s+(-{2,}[>xo]?|={2,}>?|\.+-[>]?)(?=\s|$)/);
    if (m) {
        const tail = m[3][m[3].length - 1];
        return {
            end: i + m[0].length, style: typeOf(m[1]), label: cleanLabel(m[2]),
            m1: null, m2: tail === '>' ? 'arrow' : tail === 'x' ? 'cross' : tail === 'o' ? 'circle' : null
        };
    }
    m = rest.match(/^(<)?(-{2,}|={2,}|-\.+-)(>|[xo](?=\s|$|\|))?/);
    if (!m) return null;
    let end = i + m[0].length;
    let label = '';
    let p = end;
    while (s[p] === ' ') p++;
    if (s[p] === '|') {
        const q = s.indexOf('|', p + 1);
        if (q > 0) { label = cleanLabel(s.slice(p + 1, q)); end = q + 1; }
    }
    const t = m[3];
    return {
        end, style: typeOf(m[2]), label,
        m1: m[1] ? 'arrow' : null,
        m2: t === '>' ? 'arrow' : t === 'x' ? 'cross' : t === 'o' ? 'circle' : null
    };
}

function parseFlowChain(M, s) {
    let i = 0;
    let prev = null;
    let edge = null;
    const ws = () => { while (s[i] === ' ' || s[i] === '\t') i++; };
    for (let guard = 0; guard < 400; guard++) {
        ws();
        const grp = [];
        for (;;) {
            const r = parseNodeRef(s, i);
            if (!r) return false;
            const patch = {};
            if (r.label !== null) { patch.label = r.label; patch.shape = r.shape; patch.custom = true; }
            const n = gNode(M, r.id, null);
            if (r.label !== null) Object.assign(n, patch);
            grp.push(r.id);
            i = r.end;
            ws();
            if (s[i] === '&') { i++; ws(); continue; }
            break;
        }
        if (prev && edge) {
            for (const a of prev) for (const b of grp) {
                M.edges.push({ a, b, label: edge.label || '', style: edge.style, m1: edge.m1, m2: edge.m2 });
            }
        }
        prev = grp;
        ws();
        if (i >= s.length) return true;
        edge = parseEdgeOp(s, i);
        if (!edge) return false;
        i = edge.end;
    }
    return true;
}

const IGNORED = /^(classDef|class|style|linkStyle|click|accTitle|accDescr|callback|href|direction)\b/i;

function parseFlow(lines, dir) {
    const M = newGraph('flow', dir);
    for (const line of lines.slice(1)) {
        for (const st of splitStatements(line)) {
            let m = st.match(/^subgraph\b\s*(.*)$/i);
            if (m) {
                const rest = m[1].trim();
                let id = rest;
                let title = rest;
                const mm = rest.match(/^([\w\u0080-￿.-]+)\s*\[(.*)\]\s*$/);
                if (mm) { id = mm[1]; title = cleanLabel(mm[2]); } else title = cleanLabel(rest);
                if (!id) id = `sg${M.groups.size + 1}`;
                if (M.groups.has(id)) id = `${id}_${M.groups.size}`;
                M.groups.set(id, { id, title: title || id, parent: M.groupStack[M.groupStack.length - 1] || null });
                M.groupStack.push(id);
                continue;
            }
            if (/^end$/i.test(st)) { M.groupStack.pop(); continue; }
            if (IGNORED.test(st)) continue;
            parseFlowChain(M, st);
        }
    }
    return M;
}

function parseState(lines) {
    let dir = 'TD';
    const M = newGraph('state', dir);
    const scopeStack = [''];
    const scopeOf = () => scopeStack[scopeStack.length - 1];
    let skipNote = false;
    const ref = (tok, asSource) => {
        if (tok === '[*]') {
            const id = `${asSource ? '__start' : '__end'}_${scopeOf()}`;
            gNode(M, id, { shape: asSource ? 'start' : 'end', label: '' });
            return id;
        }
        gNode(M, tok, { shape: M.nodes.get(tok) ? M.nodes.get(tok).shape : 'round' });
        return tok;
    };
    for (const line of lines.slice(1)) {
        const st = line.trim();
        if (skipNote) { if (/^end\s+note$/i.test(st)) skipNote = false; continue; }
        let m;
        if ((m = st.match(/^direction\s+(TB|TD|BT|LR|RL)/i))) { dir = m[1].toUpperCase().replace('TB', 'TD'); M.dir = dir; continue; }
        if (/^note\b/i.test(st)) { if (!/:/.test(st)) skipNote = true; continue; }
        if (st === '}') {
            M.groupStack.pop(); scopeStack.pop();
            continue;
        }
        if (st === '--') continue;
        if ((m = st.match(/^state\s+"([^"]*)"\s+as\s+([\w.-]+)\s*(\{)?$/i))) {
            gNode(M, m[2], { label: cleanLabel(m[1]), shape: 'round' });
            if (m[3]) {
                M.groups.set(m[2], { id: m[2], title: cleanLabel(m[1]), parent: M.groupStack[M.groupStack.length - 1] || null });
                M.groupStack.push(m[2]); scopeStack.push(m[2]);
            }
            continue;
        }
        if ((m = st.match(/^state\s+([\w.-]+)\s*<<\s*(fork|join|choice)\s*>>$/i))) {
            gNode(M, m[1], { shape: m[2].toLowerCase() === 'choice' ? 'diamond' : 'bar', label: m[2].toLowerCase() === 'choice' ? '' : '' });
            continue;
        }
        if ((m = st.match(/^state\s+([\w.-]+)\s*\{$/i))) {
            M.groups.set(m[1], { id: m[1], title: m[1], parent: M.groupStack[M.groupStack.length - 1] || null });
            M.groupStack.push(m[1]); scopeStack.push(m[1]);
            continue;
        }
        if ((m = st.match(/^state\s+([\w.-]+)\s*$/i))) { gNode(M, m[1], { shape: 'round' }); continue; }
        if ((m = st.match(/^(\[\*\]|[\w.-]+)\s*-->\s*(\[\*\]|[\w.-]+)\s*(?::\s*(.*))?$/))) {
            const a = ref(m[1], true);
            const b = ref(m[2], false);
            M.edges.push({ a, b, label: cleanLabel(m[3] || ''), style: 'solid', m1: null, m2: 'arrow' });
            continue;
        }
        if ((m = st.match(/^([\w.-]+)\s*:\s*(.*)$/))) {
            const n = gNode(M, m[1], { shape: 'round' });
            const d = cleanLabel(m[2]);
            n.label = n.label === n.id ? d : `${n.label}\n${d}`;
            continue;
        }
    }
    // composite states: edges that point at a group id are re-routed to a member
    for (const [gid] of M.groups) {
        const n = M.nodes.get(gid);
        if (!n) continue;
        const members = [...M.nodes.values()].filter((x) => x.group === gid);
        if (!members.length) continue;
        const startN = members.find((x) => x.shape === 'start') || members[0];
        const endN = members.find((x) => x.shape === 'end') || members[members.length - 1];
        for (const e of M.edges) {
            if (e.b === gid) e.b = startN.id;
            if (e.a === gid) e.a = endN.id;
        }
        M.nodes.delete(gid);
    }
    return M;
}

const CLASS_OPS = {
    '<|--': { m1: 'tri', m2: null, style: 'solid' }, '--|>': { m1: null, m2: 'tri', style: 'solid' },
    '<|..': { m1: 'tri', m2: null, style: 'dotted' }, '..|>': { m1: null, m2: 'tri', style: 'dotted' },
    '*--': { m1: 'diamond', m2: null, style: 'solid' }, '--*': { m1: null, m2: 'diamond', style: 'solid' },
    'o--': { m1: 'odiamond', m2: null, style: 'solid' }, '--o': { m1: null, m2: 'odiamond', style: 'solid' },
    '-->': { m1: null, m2: 'arrow', style: 'solid' }, '<--': { m1: 'arrow', m2: null, style: 'solid' },
    '..>': { m1: null, m2: 'arrow', style: 'dotted' }, '<..': { m1: 'arrow', m2: null, style: 'dotted' },
    '--': { m1: null, m2: null, style: 'solid' }, '..': { m1: null, m2: null, style: 'dotted' }
};

function parseClass(lines) {
    const M = newGraph('class', 'TD');
    let cur = null;
    const cls = (id) => {
        const n = gNode(M, id, null);
        n.shape = 'class';
        if (!n.members) n.members = [];
        return n;
    };
    const relRe = /^([A-Za-z_][\w.]*)\s*(?:"([^"]*)"\s*)?(<\|--|<\|\.\.|--\|>|\.\.\|>|\*--|--\*|o--|--o|-->|<--|\.\.>|<\.\.|--|\.\.)\s*(?:"([^"]*)"\s*)?([A-Za-z_][\w.]*)\s*(?::\s*(.*))?$/;
    for (const line of lines.slice(1)) {
        const st = line.trim();
        let m;
        if (cur) {
            if (st === '}') { cur = null; continue; }
            cur.members.push(cleanLabel(st));
            continue;
        }
        if ((m = st.match(/^class\s+([A-Za-z_][\w.]*)(?:\s*~[^~]*~)?(?:\s*\["([^"]*)"\])?\s*(\{)?\s*$/))) {
            const n = cls(m[1]);
            if (m[2]) n.label = cleanLabel(m[2]);
            if (m[3]) cur = n;
            continue;
        }
        if (/^(direction)\b/i.test(st)) {
            const d = st.match(/(TB|TD|BT|LR|RL)/i);
            if (d) M.dir = d[1].toUpperCase().replace('TB', 'TD');
            continue;
        }
        if ((m = st.match(relRe))) {
            const op = CLASS_OPS[m[3]];
            cls(m[1]); cls(m[5]);
            const lab = [m[2], cleanLabel(m[6] || ''), m[4]].filter(Boolean).join(' ');
            M.edges.push({ a: m[1], b: m[5], label: lab, style: op.style, m1: op.m1, m2: op.m2 });
            continue;
        }
        if ((m = st.match(/^([A-Za-z_][\w.]*)\s*:\s*(.+)$/))) {
            cls(m[1]).members.push(cleanLabel(m[2]));
            continue;
        }
    }
    return M;
}

// ---------------------------------------------------------------------------
// graph layout (layered)
// ---------------------------------------------------------------------------

function sizeNode(n, fs, lh) {
    const maxW = Math.max(110, fs * 11);
    if (n.shape === 'class') {
        const attrs = n.members.filter((x) => !x.includes('('));
        const meths = n.members.filter((x) => x.includes('('));
        const mfs = fs * 0.9;
        const title = wrapLabel(n.label, fs, maxW * 1.6);
        const w = Math.max(linesWidth(title, fs) * 1.04, linesWidth(n.members, mfs)) + 24;
        const mlh = mfs * 1.3;
        const hHead = title.length * lh + 10;
        const hA = attrs.length ? attrs.length * mlh + 8 : 6;
        const hM = meths.length ? meths.length * mlh + 8 : 0;
        n.lines = title; n.attrs = attrs; n.meths = meths; n.mfs = mfs; n.mlh = mlh;
        n.hHead = hHead; n.hA = hA; n.hM = hM;
        n.w = Math.max(70, w);
        n.h = hHead + hA + hM;
        return;
    }
    if (n.shape === 'start') { n.lines = []; n.w = n.h = 16; return; }
    if (n.shape === 'end') { n.lines = []; n.w = n.h = 22; return; }
    if (n.shape === 'bar') { n.lines = []; n.w = 56; n.h = 8; return; }
    const lines = wrapLabel(n.label, fs, maxW);
    n.lines = lines;
    const tw = Math.max(linesWidth(lines, fs), n.label ? 8 : 0);
    const th = lines.length * lh;
    switch (n.shape) {
        case 'circle': case 'circle2': {
            const d = Math.max(tw * 1.18 + 16, th + 22, 40);
            n.w = n.h = d + (n.shape === 'circle2' ? 8 : 0);
            break;
        }
        case 'diamond':
            if (!n.label) { n.w = n.h = 26; break; }
            n.w = Math.max(64, tw * 1.55 + 26); n.h = Math.max(48, th * 1.75 + 20);
            break;
        case 'hex': n.w = Math.max(60, tw + 44); n.h = Math.max(38, th + 18); break;
        case 'para': n.w = Math.max(60, tw + 46); n.h = Math.max(36, th + 16); break;
        case 'flag': n.w = Math.max(60, tw + 40); n.h = Math.max(36, th + 16); break;
        case 'db': n.w = Math.max(56, tw + 28); n.h = Math.max(48, th + 30); break;
        case 'sub': n.w = Math.max(60, tw + 44); n.h = Math.max(36, th + 16); break;
        case 'stadium': n.w = Math.max(60, tw + 36); n.h = Math.max(36, th + 16); break;
        default: n.w = Math.max(50, tw + 28); n.h = Math.max(36, th + 16);
    }
}

function resolvePositions(desired, seps) {
    const n = desired.length;
    if (!n) return [];
    const off = [0];
    for (let i = 0; i < n - 1; i++) off.push(off[i] + seps[i]);
    const blocks = [];
    for (let i = 0; i < n; i++) {
        blocks.push({ sum: desired[i] - off[i], n: 1 });
        while (blocks.length > 1) {
            const a = blocks[blocks.length - 2];
            const b = blocks[blocks.length - 1];
            if (a.sum / a.n > b.sum / b.n) { a.sum += b.sum; a.n += b.n; blocks.pop(); } else break;
        }
    }
    const out = [];
    let i = 0;
    for (const b of blocks) {
        const v = b.sum / b.n;
        for (let k = 0; k < b.n; k++, i++) out.push(v + off[i]);
    }
    return out;
}

function topGroup(M, gid) {
    let g = gid;
    let guard = 0;
    while (g && M.groups.get(g) && M.groups.get(g).parent && guard++ < 20) g = M.groups.get(g).parent;
    return g;
}

function layoutGraph(M, dirIn, fsScale, base) {
    const dir = dirIn;
    const horizontal = dir === 'LR' || dir === 'RL';
    const fs = Math.max(9, base * 0.8 * fsScale);
    const lh = fs * 1.28;
    const nodes = [...M.nodes.values()];
    for (const n of nodes) sizeNode(n, fs, lh);
    const edgeFs = fs * 0.88;
    const hasGroups = M.groups.size > 0;

    // --- cycle breaking + ranks
    const out = new Map(nodes.map((n) => [n.id, []]));
    for (const e of M.edges) if (e.a !== e.b && out.has(e.a) && out.has(e.b)) out.get(e.a).push(e);
    const color = new Map();
    const visit = (id) => {
        color.set(id, 1);
        for (const e of out.get(id)) {
            const c = color.get(e.b) || 0;
            if (c === 1) e.rev = true;
            else if (c === 0) visit(e.b);
        }
        color.set(id, 2);
    };
    for (const n of nodes) if (!color.get(n.id)) visit(n.id);
    const eff = [];
    for (const e of M.edges) {
        if (e.a === e.b || !out.has(e.a) || !out.has(e.b)) continue;
        eff.push({ e, u: e.rev ? e.b : e.a, v: e.rev ? e.a : e.b });
    }
    const indeg = new Map(nodes.map((n) => [n.id, 0]));
    const succ = new Map(nodes.map((n) => [n.id, []]));
    for (const x of eff) { indeg.set(x.v, indeg.get(x.v) + 1); succ.get(x.u).push(x.v); }
    const rank = new Map(nodes.map((n) => [n.id, 0]));
    const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
    const topo = [];
    const deg2 = new Map(indeg);
    while (queue.length) {
        const u = queue.shift();
        topo.push(u);
        for (const v of succ.get(u)) {
            rank.set(v, Math.max(rank.get(v), rank.get(u) + 1));
            deg2.set(v, deg2.get(v) - 1);
            if (deg2.get(v) === 0) queue.push(v);
        }
    }
    for (let i = topo.length - 1; i >= 0; i--) {
        const id = topo[i];
        if (indeg.get(id) === 0 && succ.get(id).length) {
            rank.set(id, Math.min(...succ.get(id).map((v) => rank.get(v))) - 1);
        }
    }
    const minRank = Math.min(...nodes.map((n) => rank.get(n.id)), 0);
    if (minRank !== 0) for (const n of nodes) rank.set(n.id, rank.get(n.id) - minRank);
    const R = Math.max(0, ...nodes.map((n) => rank.get(n.id))) + 1;

    // --- items (nodes + virtual nodes) per layer
    const items = [];
    const layers = Array.from({ length: R }, () => []);
    const itemOf = new Map();
    const bgap = (28 + (M.edges.some((e) => e.label) ? 10 : 0) + (hasGroups ? 12 : 0)) * Math.max(0.7, fsScale);
    for (const n of nodes) {
        const it = {
            id: n.id, node: n, dummy: false, layer: rank.get(n.id), up: [], down: [],
            rext: horizontal ? n.w : n.h, bext: horizontal ? n.h : n.w,
            grp: topGroup(M, n.group) || ''
        };
        items.push(it); itemOf.set(n.id, it); layers[it.layer].push(it);
    }
    const gapAfter = new Array(R).fill(0);
    const baseGap = (horizontal ? 54 : 48) * Math.max(0.7, fsScale) + (hasGroups ? 18 : 0);
    gapAfter.fill(baseGap);
    for (const x of eff) {
        const { e, u, v } = x;
        const ru = rank.get(u);
        const rv = rank.get(v);
        const span = rv - ru;
        const lblW = e.label ? Math.max(...e.label.split('\n').map((l) => textWidth(l, edgeFs))) : 0;
        const lblH = e.label ? e.label.split('\n').length * lh * 0.9 : 0;
        e.lw = lblW; e.lh = lblH;
        const chain = [itemOf.get(u)];
        for (let r = ru + 1; r < rv; r++) {
            const carry = e.label && r === ru + Math.floor(span / 2);
            const it = {
                id: null, node: null, dummy: true, layer: r, up: [], down: [], grp: '',
                rext: carry ? (horizontal ? lblW + 6 : lblH + 4) : 2,
                bext: carry ? (horizontal ? lblH + 6 : lblW + 8) : 2, carry: carry ? e : null
            };
            items.push(it); layers[r].push(it); chain.push(it);
        }
        chain.push(itemOf.get(v));
        x.chain = chain;
        for (let i = 0; i < chain.length - 1; i++) { chain[i].down.push(chain[i + 1]); chain[i + 1].up.push(chain[i]); }
        if (e.label && span === 1) {
            gapAfter[ru] = Math.max(gapAfter[ru], horizontal ? lblW + 30 : lblH + 28);
        }
    }

    // --- ordering (barycentre sweeps)
    const posIn = (layer) => { layer.forEach((it, i) => { it.idx = i; }); };
    layers.forEach(posIn);
    const cluster = (layer) => {
        if (!hasGroups) return;
        const sum = new Map();
        layer.forEach((it, i) => {
            if (!it.grp) return;
            const s = sum.get(it.grp) || { t: 0, n: 0 };
            s.t += i; s.n++; sum.set(it.grp, s);
        });
        if (sum.size < 1) return;
        const key = (it, i) => (it.grp ? sum.get(it.grp).t / sum.get(it.grp).n : i);
        const keyed = layer.map((it, i) => ({ it, k: key(it, i), i }));
        keyed.sort((p, q) => (p.k - q.k) || (p.i - q.i));
        keyed.forEach((p, i) => { layer[i] = p.it; });
        posIn(layer);
    };
    const crossings = () => {
        let c = 0;
        for (let r = 0; r < R - 1; r++) {
            const es = [];
            for (const it of layers[r]) for (const d of it.down) es.push([it.idx, d.idx]);
            for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) {
                if ((es[a][0] - es[b][0]) * (es[a][1] - es[b][1]) < 0) c++;
            }
        }
        return c;
    };
    const sweep = (r, nb) => {
        const layer = layers[r];
        const bary = layer.map((it) => {
            const ns = it[nb];
            if (!ns.length) return it.idx;
            return ns.reduce((s, q) => s + q.idx, 0) / ns.length;
        });
        const order = layer.map((it, i) => ({ it, b: bary[i], i }));
        order.sort((p, q) => (p.b - q.b) || (p.i - q.i));
        order.forEach((p, i) => { layer[i] = p.it; });
        posIn(layer);
        cluster(layer);
    };
    layers.forEach(cluster);
    let bestC = crossings();
    let best = layers.map((l) => l.slice());
    if (items.length <= 120) {
        for (let it = 0; it < 8 && bestC > 0; it++) {
            for (let r = 1; r < R; r++) sweep(r, 'up');
            for (let r = R - 2; r >= 0; r--) sweep(r, 'down');
            const c = crossings();
            if (c < bestC) { bestC = c; best = layers.map((l) => l.slice()); }
        }
        best.forEach((l, r) => { layers[r] = l; posIn(l); });
    }

    // --- breadth coordinates
    const sepsOf = (layer) => layer.slice(0, -1).map((it, i) => {
        const nx = layer[i + 1];
        const g = it.dummy || nx.dummy ? bgap * 0.45 : bgap;
        return (it.bext + nx.bext) / 2 + g;
    });
    for (const layer of layers) {
        let p = 0;
        const s = sepsOf(layer);
        layer.forEach((it, i) => { it.pos = p; p += s[i] || 0; });
    }
    const apply = (layer, desired) => {
        const res = resolvePositions(desired, sepsOf(layer));
        layer.forEach((it, i) => { it.pos = res[i]; });
    };
    const meanOf = (it, nb) => {
        const ns = it[nb];
        return ns.length ? ns.reduce((s, q) => s + q.pos, 0) / ns.length : it.pos;
    };
    for (let k = 0; k < 8; k++) {
        for (let r = 1; r < R; r++) apply(layers[r], layers[r].map((it) => meanOf(it, 'up')));
        for (let r = R - 2; r >= 0; r--) apply(layers[r], layers[r].map((it) => meanOf(it, 'down')));
    }
    for (let r = 1; r < R; r++) apply(layers[r], layers[r].map((it) => (it.up.length && it.down.length ? (meanOf(it, 'up') + meanOf(it, 'down')) / 2 : meanOf(it, it.up.length ? 'up' : 'down'))));

    // --- rank coordinates
    const thick = layers.map((l) => Math.max(0, ...l.map((it) => it.rext)));
    const rc0 = [];
    let acc = 0;
    for (let r = 0; r < R; r++) {
        acc += thick[r] / 2;
        rc0.push(acc);
        acc += thick[r] / 2 + gapAfter[r];
    }
    const rTotal = rc0.length ? rc0[R - 1] + thick[R - 1] / 2 : 0;
    for (const it of items) {
        const rpos = rc0[it.layer];
        const rr = (dir === 'BT' || dir === 'RL') ? rTotal - rpos : rpos;
        if (horizontal) { it.x = rr; it.y = it.pos; } else { it.x = it.pos; it.y = rr; }
    }

    // --- groups
    const groups = [];
    const gPad = 14 * Math.max(0.75, fsScale);
    const titleH = lh + 2;
    const gBox = new Map();
    const boxOf = (gid) => {
        if (gBox.has(gid)) return gBox.get(gid);
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        for (const n of nodes) {
            if (!n.group) continue;
            let g = n.group;
            let inside = false;
            for (let d = 0; g && d < 20; d++) { if (g === gid) { inside = true; break; } g = M.groups.get(g) && M.groups.get(g).parent; }
            if (!inside) continue;
            const it = itemOf.get(n.id);
            x0 = Math.min(x0, it.x - n.w / 2); x1 = Math.max(x1, it.x + n.w / 2);
            y0 = Math.min(y0, it.y - n.h / 2); y1 = Math.max(y1, it.y + n.h / 2);
        }
        const depth = (() => { let d = 0; let g = M.groups.get(gid); while (g && g.parent && d < 20) { d++; g = M.groups.get(g.parent); } return d; })();
        const box = Number.isFinite(x0) ? { x0, y0, x1, y1, empty: false } : { empty: true };
        // nested groups: pad children first
        const kids = [...M.groups.values()].filter((g) => g.parent === gid).map((g) => boxOf(g.id)).filter((b) => !b.empty);
        for (const kb of kids) {
            box.empty = false;
            box.x0 = Math.min(box.x0 ?? Infinity, kb.x0 - gPad); box.x1 = Math.max(box.x1 ?? -Infinity, kb.x1 + gPad);
            box.y0 = Math.min(box.y0 ?? Infinity, kb.y0 - gPad - titleH); box.y1 = Math.max(box.y1 ?? -Infinity, kb.y1 + gPad);
        }
        void depth;
        gBox.set(gid, box);
        return box;
    };
    for (const g of M.groups.values()) {
        const b = boxOf(g.id);
        if (b.empty) continue;
        groups.push({ g, x0: b.x0 - gPad, y0: b.y0 - gPad - titleH, x1: b.x1 + gPad, y1: b.y1 + gPad });
    }
    // make sure the title fits
    for (const gr of groups) {
        const tw = textWidth(gr.g.title, edgeFs) + 24;
        if (gr.x1 - gr.x0 < tw) gr.x1 = gr.x0 + tw;
    }

    // --- edge routes
    const clip = (n, cx, cy, tx, ty) => {
        const dx = tx - cx;
        const dy = ty - cy;
        if (!dx && !dy) return { x: cx, y: cy };
        const hw = n.w / 2;
        const hh = n.h / 2;
        let t;
        switch (n.shape) {
            case 'circle': case 'circle2': case 'start': case 'end':
                t = hw / Math.hypot(dx, dy); break;
            case 'diamond': t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh); break;
            case 'stadium': case 'round': case 'rect': case 'sub': case 'class': case 'hex': case 'para': case 'flag': case 'db': case 'bar':
            default:
                t = Math.min(hw / (Math.abs(dx) || 1e-6), hh / (Math.abs(dy) || 1e-6));
        }
        return { x: cx + dx * t, y: cy + dy * t };
    };
    const routes = [];
    const crossVals = nodes.map((n) => (horizontal ? itemOf.get(n.id).y : itemOf.get(n.id).x));
    const midCross = crossVals.length ? (Math.min(...crossVals) + Math.max(...crossVals)) / 2 : 0;
    const pairCount = new Map();
    const pairIdx = new Map();
    for (const e of M.edges) {
        const k = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`;
        pairCount.set(k, (pairCount.get(k) || 0) + 1);
    }
    const loops = [];
    for (const e of M.edges) {
        if (!out.has(e.a) || !out.has(e.b)) continue;
        if (e.a === e.b) { loops.push(e); continue; }
        const x = eff.find((q) => q.e === e);
        if (!x) continue;
        const key = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`;
        const total = pairCount.get(key);
        const idx = pairIdx.get(key) || 0;
        pairIdx.set(key, idx + 1);
        // A label carried by a dummy item sits beside the edge, not under it:
        // the edge hugs the inner side of the label box, the text goes outside.
        let pts = x.chain.map((it) => {
            if (it.carry !== e) return { x: it.x, y: it.y };
            if (horizontal) {
                const up = it.y < midCross;
                it.lab = { x: it.x, y: up ? it.y - 3 : it.y + 3 };
                return { x: it.x, y: up ? it.y + e.lh / 2 + 2 : it.y - e.lh / 2 - 2 };
            }
            const left = it.x < midCross;
            it.lab = { x: left ? it.x - 3 : it.x + 3, y: it.y };
            return { x: left ? it.x + e.lw / 2 + 3 : it.x - e.lw / 2 - 3, y: it.y };
        });
        if (pts.length === 2 && total > 1) {
            const mx = (pts[0].x + pts[1].x) / 2;
            const my = (pts[0].y + pts[1].y) / 2;
            const dx = pts[1].x - pts[0].x;
            const dy = pts[1].y - pts[0].y;
            const len = Math.hypot(dx, dy) || 1;
            const o = (idx - (total - 1) / 2) * 22;
            pts = [pts[0], { x: mx - (dy / len) * o, y: my + (dx / len) * o }, pts[1]];
        }
        const nu = x.chain[0].node;
        const nv = x.chain[x.chain.length - 1].node;
        pts[0] = clip(nu, pts[0].x, pts[0].y, pts[1].x, pts[1].y);
        const L = pts.length;
        pts[L - 1] = clip(nv, pts[L - 1].x, pts[L - 1].y, pts[L - 2].x, pts[L - 2].y);
        let label = null;
        if (e.label) {
            const carrier = x.chain.find((it) => it.carry === e);
            if (carrier) label = { x: (carrier.lab || carrier).x, y: (carrier.lab || carrier).y, mode: 'center' };
            else {
                const a = pts[Math.floor((L - 1) / 2)];
                const b = pts[Math.floor((L - 1) / 2) + 1];
                label = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, mode: horizontal ? 'above' : 'right' };
            }
        }
        // draw in the declared direction (a -> b)
        if (e.rev) pts.reverse();
        routes.push({ e, pts, label });
    }

    // --- edge labels: slide each free label along its edge (and to either side)
    // to the spot that overlaps the fewest nodes, labels and edge strokes.
    const labelBox = (lb, w, h) => {
        if (lb.mode === 'center') return [lb.x - w / 2, lb.y - h / 2, lb.x + w / 2, lb.y + h / 2];
        if (lb.mode === 'right') return [lb.x + 4, lb.y - h / 2, lb.x + 8 + w, lb.y + h / 2];
        if (lb.mode === 'left') return [lb.x - 8 - w, lb.y - h / 2, lb.x - 4, lb.y + h / 2];
        if (lb.mode === 'below') return [lb.x - w / 2, lb.y + 4, lb.x + w / 2, lb.y + h + 8];
        return [lb.x - w / 2, lb.y - h - 6, lb.x + w / 2, lb.y];
    };
    const boxHit = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const segHit = (bx, p, q) => {
        // length of segment p-q inside box bx (sampled)
        let n = 0;
        const k = Math.max(12, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 4));
        for (let i = 0; i <= k; i++) {
            const x = p.x + (q.x - p.x) * i / k; const y = p.y + (q.y - p.y) * i / k;
            if (x > bx[0] && x < bx[2] && y > bx[1] && y < bx[3]) n++;
        }
        return n;
    };
    const pointAt = (pts, t) => {
        const seg = [];
        let tot = 0;
        for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); seg.push(d); tot += d; }
        let want = tot * t;
        for (let i = 0; i < seg.length; i++) {
            if (want <= seg[i] || i === seg.length - 1) { const f = seg[i] ? Math.min(1, want / seg[i]) : 0; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f }; }
            want -= seg[i];
        }
        return pts[0];
    };
    const placed = [];
    const nodeBoxes = nodes.map((n) => { const it = itemOf.get(n.id); return [it.x - n.w / 2 - 3, it.y - n.h / 2 - 3, it.x + n.w / 2 + 3, it.y + n.h / 2 + 3]; });
    for (const r of routes) if (r.label && r.label.mode === 'center') placed.push(labelBox(r.label, r.e.lw, r.e.lh));
    const free = routes.filter((r) => r.label && r.label.mode !== 'center');
    free.sort((a, b) => a.label.y - b.label.y || a.label.x - b.label.x);
    const modes = horizontal ? ['above', 'below'] : ['right', 'left'];
    const fracs = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.12, 0.88];
    for (const r of free) {
        let best = null;
        fracs.forEach((t, ti) => modes.forEach((mode, mi) => {
            const pt = pointAt(r.pts, t);
            const lb = { x: pt.x, y: pt.y, mode };
            const bx = labelBox(lb, r.e.lw, r.e.lh);
            let cost = ti * 0.5 + mi * 0.8;
            for (const b of placed) cost += boxHit(bx, b) * 4;
            for (const b of nodeBoxes) cost += boxHit(bx, b) * 2;
            for (const o of routes) for (let i = 0; i < o.pts.length - 1; i++) cost += segHit(bx, o.pts[i], o.pts[i + 1]) * 6;
            if (!best || cost < best.cost) best = { cost, lb, bx };
        }));
        r.label = best.lb;
        placed.push(best.bx);
    }

    // --- bounds + shift
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    const grow = (ax, ay, bx, by) => { x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by); };
    for (const n of nodes) { const it = itemOf.get(n.id); grow(it.x - n.w / 2, it.y - n.h / 2, it.x + n.w / 2, it.y + n.h / 2); }
    for (const gr of groups) grow(gr.x0, gr.y0, gr.x1, gr.y1);
    for (const r of routes) {
        for (const p of r.pts) grow(p.x, p.y, p.x, p.y);
        if (r.label) {
            const w = r.e.lw; const h = r.e.lh;
            const bx = labelBox(r.label, w, h);
            grow(bx[0], bx[1], bx[2], bx[3]);
        }
    }
    for (const e of loops) {
        const it = itemOf.get(e.a);
        if (e.label && e.lw === undefined) e.lw = textWidth(e.label, edgeFs);
        if (horizontal) {
            // Left-to-right: the loop sits on top of the node, clear of the outgoing edge label.
            const top = it.y - it.node.h / 2;
            const lw = e.label ? e.lw : 0;
            grow(it.x - Math.max(14, lw / 2), top - 26 - (e.label ? lh : 0), it.x + Math.max(14, lw / 2), top);
        } else {
            grow(it.x + it.node.w / 2, it.y - 14, it.x + it.node.w / 2 + 28 + (e.label ? e.lw : 0), it.y + 14);
        }
    }
    if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 10; y1 = 10; }
    const pad = 4;
    const sx = -x0 + pad;
    const sy = -y0 + pad;
    const shift = (p) => { p.x += sx; p.y += sy; };
    for (const it of items) shift(it);
    for (const gr of groups) { gr.x0 += sx; gr.x1 += sx; gr.y0 += sy; gr.y1 += sy; }
    for (const r of routes) { r.pts.forEach(shift); if (r.label) shift(r.label); }
    return {
        fs, lh, edgeFs, dir, horizontal, nodes, itemOf, groups, routes, loops,
        width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad
    };
}

function prepareGraph(M, width, base) {
    const dirs = [M.dir];
    if (M.dir === 'LR' || M.dir === 'RL') dirs.push('TD');
    const scales = [1, 0.9, 0.8, 0.7, 0.6];
    let fallback = null;
    for (const d of dirs) {
        for (const s of scales) {
            if (d !== M.dir && s < 0.8) continue;
            if (d === M.dir && M.dir !== 'TD' && M.dir !== 'BT' && s < 0.75) continue;
            const L = layoutGraph(M, d, s, base);
            if (L.width <= width + 0.5) { L.k = 1; return L; }
            if (!fallback || L.width < fallback.width) fallback = L;
        }
    }
    fallback.k = width / fallback.width;
    return fallback;
}

// ---------------------------------------------------------------------------
// graph drawing
// ---------------------------------------------------------------------------

function drawMarker(ctx, rc, kind, px, py, ang, so, c, ink) {
    if (!kind) return;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pt = (back, side) => [px - ca * back - sa * side, py - sa * back + ca * side];
    const so2 = { ...so, roughness: (so.roughness ?? 0.6) * 0.4 };
    const seg = (a, b) => rLine(rc, ctx, a[0], a[1], b[0], b[1], { ...so2, seed: c.count++ });
    switch (kind) {
        case 'arrow': { const t = [px, py]; seg(pt(9.5, 4.6), t); seg(pt(9.5, -4.6), t); break; }
        case 'cross': { const m = pt(5, 0); seg([m[0] - 4, m[1] - 4], [m[0] + 4, m[1] + 4]); seg([m[0] - 4, m[1] + 4], [m[0] + 4, m[1] - 4]); break; }
        case 'circle': { const m = pt(4.5, 0); rCircle(rc, ctx, m[0], m[1], 4, { ...so2, seed: c.count++ }); break; }
        case 'tri': rPolygon(rc, ctx, [[px, py], pt(12, 6), pt(12, -6)], { ...so2, seed: c.count++ }); break;
        case 'diamond': rPolygon(rc, ctx, [[px, py], pt(8, 5), pt(16, 0), pt(8, -5)], { ...so2, fill: ink.color, fillStyle: 'solid', seed: c.count++ }); break;
        case 'odiamond': rPolygon(rc, ctx, [[px, py], pt(8, 5), pt(16, 0), pt(8, -5)], { ...so2, seed: c.count++ }); break;
        default: break;
    }
}

function drawNode(ctx, rc, n, cx, cy, L, c, ink, so, oMain, oSec) {
    const w = n.w;
    const h = n.h;
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;
    const S = (extra) => ({ ...so, seed: c.count++, ...extra });
    const lines = (arr, fs, lhh, midY) => {
        const first = midY - ((arr.length - 1) * lhh) / 2 + fs * 0.32;
        arr.forEach((ln, i) => {
            const tw = textWidth(ln, fs);
            drawText(ctx, rc, ln, cx - tw / 2, first + i * lhh, fs, c, oMain);
        });
    };
    switch (n.shape) {
        case 'start': rCircle(rc, ctx, cx, cy, 7, S({ fill: ink.color, fillStyle: 'solid' })); return;
        case 'end':
            rCircle(rc, ctx, cx, cy, 10, S());
            rCircle(rc, ctx, cx, cy, 5.5, S({ fill: ink.color, fillStyle: 'solid' }));
            return;
        case 'bar': rRect(rc, ctx, x0, y0, w, h, S({ fill: ink.color, fillStyle: 'solid' })); return;
        case 'round': rcRounded(rc, ctx, x0, y0, w, h, 10, S()); break;
        case 'stadium': rcRounded(rc, ctx, x0, y0, w, h, h / 2, S()); break;
        case 'sub':
            rRect(rc, ctx, x0, y0, w, h, S());
            rLine(rc, ctx, x0 + 8, y0, x0 + 8, y0 + h, S({ strokeWidth: (so.strokeWidth || 1.6) * 0.8 }));
            rLine(rc, ctx, x0 + w - 8, y0, x0 + w - 8, y0 + h, S({ strokeWidth: (so.strokeWidth || 1.6) * 0.8 }));
            break;
        case 'db': {
            const ry = 7;
            rEllipse(rc, ctx, cx, y0 + ry, w, ry * 2, S());
            rLine(rc, ctx, x0, y0 + ry, x0, y0 + h - ry, S());
            rLine(rc, ctx, x0 + w, y0 + ry, x0 + w, y0 + h - ry, S());
            rArc(rc, ctx, cx, y0 + h - ry, w, ry * 2, 0, Math.PI, false, S());
            break;
        }
        case 'circle': rCircle(rc, ctx, cx, cy, w / 2, S()); break;
        case 'circle2': rCircle(rc, ctx, cx, cy, w / 2, S()); rCircle(rc, ctx, cx, cy, w / 2 - 4, S()); break;
        case 'diamond': rPolygon(rc, ctx, [[cx, y0], [x0 + w, cy], [cx, y0 + h], [x0, cy]], S()); break;
        case 'hex': { const o = Math.min(16, w * 0.2); rPolygon(rc, ctx, [[x0 + o, y0], [x0 + w - o, y0], [x0 + w, cy], [x0 + w - o, y0 + h], [x0 + o, y0 + h], [x0, cy]], S()); break; }
        case 'para': { const o = 10; rPolygon(rc, ctx, [[x0 + o, y0], [x0 + w, y0], [x0 + w - o, y0 + h], [x0, y0 + h]], S()); break; }
        case 'flag': rPolygon(rc, ctx, [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0 + 12, cy]], S()); break;
        case 'class': {
            rRect(rc, ctx, x0, y0, w, h, S());
            rLine(rc, ctx, x0, y0 + n.hHead, x0 + w, y0 + n.hHead, S({ strokeWidth: (so.strokeWidth || 1.6) * 0.8 }));
            if (n.hM) rLine(rc, ctx, x0, y0 + n.hHead + n.hA, x0 + w, y0 + n.hHead + n.hA, S({ strokeWidth: (so.strokeWidth || 1.6) * 0.8 }));
            const first = y0 + (n.hHead - (n.lines.length - 1) * L.lh) / 2 + L.fs * 0.3 - 1;
            n.lines.forEach((ln, i) => {
                const tw = textWidth(ln, L.fs);
                const c0 = c.count;
                drawText(ctx, rc, ln, cx - tw / 2, first + i * L.lh, L.fs, c, oMain);
                c.count = c0;
                drawText(ctx, rc, ln, cx - tw / 2 + 0.6, first + i * L.lh, L.fs, c, oMain);
            });
            let yy = y0 + n.hHead + 4 + n.mfs * 0.95;
            for (const m of n.attrs) { drawText(ctx, rc, m, x0 + 9, yy, n.mfs, c, oMain); yy += n.mlh; }
            yy = y0 + n.hHead + n.hA + 4 + n.mfs * 0.95;
            for (const m of n.meths) { drawText(ctx, rc, m, x0 + 9, yy, n.mfs, c, oMain); yy += n.mlh; }
            return;
        }
        default: rRect(rc, ctx, x0, y0, w, h, S());
    }
    void oSec;
    if (n.lines && n.lines.length) lines(n.lines, L.fs, L.lh, cy + (n.shape === 'db' ? 4 : 0));
}

function rcRounded(rc, ctx, x, y, w, h, r, o) {
    drawRoundedBox(ctx, rc, x, y, w, h, r, o);
}

function drawGraph(ctx, rc, L, ox, oy, c, ink, roughOpts, opts) {
    const main = ink.color || '#1b3b8c';
    const sec = ink.secondary || main;
    const acc = ink.accent || main;
    const oMain = withInk(opts, ink, main);
    const oSec = withInk(opts, ink, sec);
    const baseW = ((roughOpts && roughOpts.strokeWidth) || 1.6) * (ink.widthScale || 1);
    const so = { ...(roughOpts || {}), stroke: (roughOpts && roughOpts.stroke) || main, strokeWidth: baseW };
    void acc;

    for (const gr of L.groups) {
        const o = { ...so, strokeWidth: baseW * 0.8, stroke: sec, dash: [6, 5], seed: c.count++ };
        rcRounded(rc, ctx, ox + gr.x0, oy + gr.y0, gr.x1 - gr.x0, gr.y1 - gr.y0, 10, o);
        drawText(ctx, rc, gr.g.title, ox + gr.x0 + 10, oy + gr.y0 + L.edgeFs * 1.0 + 3, L.edgeFs, c, oSec);
    }

    for (const r of L.routes) {
        const e = r.e;
        const eo = {
            ...so,
            strokeWidth: baseW * (e.style === 'thick' ? 1.9 : 1),
            ...(e.style === 'dotted' ? { dash: [3, 5] } : {}),
            seed: c.count++
        };
        const P = r.pts.map((p) => [ox + p.x, oy + p.y]);
        if (P.length === 2) rLine(rc, ctx, P[0][0], P[0][1], P[1][0], P[1][1], eo);
        else rCurve(rc, ctx, P, eo);
        const n = P.length;
        const so2 = { ...so, strokeWidth: baseW * 0.9 };
        if (e.m2) drawMarker(ctx, rc, e.m2, P[n - 1][0], P[n - 1][1], Math.atan2(P[n - 1][1] - P[n - 2][1], P[n - 1][0] - P[n - 2][0]), so2, c, ink);
        if (e.m1) drawMarker(ctx, rc, e.m1, P[0][0], P[0][1], Math.atan2(P[0][1] - P[1][1], P[0][0] - P[1][0]), so2, c, ink);
        if (r.label && e.label) {
            const lines = e.label.split('\n');
            const lhh = L.edgeFs * 1.15;
            lines.forEach((ln, i) => {
                const tw = textWidth(ln, L.edgeFs);
                let tx;
                let ty;
                if (r.label.mode === 'center') { tx = ox + r.label.x - tw / 2; ty = oy + r.label.y - ((lines.length - 1) * lhh) / 2 + L.edgeFs * 0.3 + i * lhh; }
                else if (r.label.mode === 'right') { tx = ox + r.label.x + 6; ty = oy + r.label.y - ((lines.length - 1) * lhh) / 2 + L.edgeFs * 0.3 + i * lhh; }
                else if (r.label.mode === 'left') { tx = ox + r.label.x - 6 - tw; ty = oy + r.label.y - ((lines.length - 1) * lhh) / 2 + L.edgeFs * 0.3 + i * lhh; }
                else if (r.label.mode === 'below') { tx = ox + r.label.x - tw / 2; ty = oy + r.label.y + 6 + L.edgeFs * 0.8 + i * lhh; }
                else { tx = ox + r.label.x - tw / 2; ty = oy + r.label.y - 6 - (lines.length - 1 - i) * lhh; }
                drawText(ctx, rc, ln, tx, ty, L.edgeFs, c, oSec);
            });
        }
    }

    for (const e of L.loops) {
        const it = L.itemOf.get(e.a);
        if (L.horizontal) {
            const tx = ox + it.x;
            const ty = oy + it.y - it.node.h / 2;
            rCurve(rc, ctx, [[tx - 8, ty], [tx - 12, ty - 22], [tx + 12, ty - 22], [tx + 8, ty]], { ...so, seed: c.count++ });
            drawMarker(ctx, rc, e.m2, tx + 8, ty, Math.atan2(22, -4), so, c, ink);
            if (e.label) drawText(ctx, rc, e.label, tx - e.lw / 2, ty - 28, L.edgeFs, c, oSec);
            continue;
        }
        const nx = ox + it.x + it.node.w / 2;
        const ny = oy + it.y;
        const lp = [[nx, ny - 8], [nx + 22, ny - 12], [nx + 22, ny + 12], [nx, ny + 8]];
        rCurve(rc, ctx, lp, { ...so, seed: c.count++ });
        drawMarker(ctx, rc, e.m2, nx, ny + 8, Math.atan2(-4, -22), so, c, ink);
        if (e.label) drawText(ctx, rc, e.label, nx + 26, ny + L.edgeFs * 0.3, L.edgeFs, c, oSec);
    }

    for (const n of L.nodes) {
        const it = L.itemOf.get(n.id);
        drawNode(ctx, rc, n, ox + it.x, oy + it.y, L, c, ink, so, oMain, oSec);
    }
}

// ---------------------------------------------------------------------------
// sequence diagram
// ---------------------------------------------------------------------------

const SEQ_ARROWS = [
    ['<<-->>', { dash: true, head: 'arrow', both: true }], ['<<->>', { dash: false, head: 'arrow', both: true }],
    ['-->>', { dash: true, head: 'arrow' }], ['->>', { dash: false, head: 'arrow' }],
    ['--x', { dash: true, head: 'cross' }], ['-x', { dash: false, head: 'cross' }],
    ['--)', { dash: true, head: 'async' }], ['-)', { dash: false, head: 'async' }],
    ['-->', { dash: true, head: 'none' }], ['->', { dash: false, head: 'none' }]
];

function parseSeq(lines) {
    const M = { kind: 'seq', parts: [], items: [], auto: false };
    const find = (id) => M.parts.find((p) => p.id === id);
    const ensure = (id, label, actor) => {
        let p = find(id);
        if (!p) { p = { id, label: label || id, actor: !!actor }; M.parts.push(p); } else if (label) { p.label = label; if (actor) p.actor = true; }
        return p;
    };
    for (const line of lines.slice(1)) {
        const st = line.trim();
        let m;
        if ((m = st.match(/^(participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i))) {
            ensure(m[2], m[3] ? cleanLabel(m[3]) : null, m[1].toLowerCase() === 'actor');
            continue;
        }
        if (/^autonumber\b/i.test(st)) { M.auto = true; continue; }
        if ((m = st.match(/^(activate|deactivate)\s+(\S+)/i))) {
            ensure(m[2]);
            M.items.push({ t: m[1].toLowerCase() === 'activate' ? 'act' : 'deact', id: m[2] });
            continue;
        }
        if ((m = st.match(/^note\s+(right of|left of|over)\s+([^:]+?)\s*:\s*(.*)$/i))) {
            const ids = m[2].split(',').map((s) => s.trim()).filter(Boolean);
            ids.forEach((id) => ensure(id));
            M.items.push({ t: 'note', pos: m[1].toLowerCase().split(' ')[0], ids, text: cleanLabel(m[3]) });
            continue;
        }
        if ((m = st.match(/^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/i))) {
            M.items.push({ t: 'open', kind: m[1].toLowerCase(), label: cleanLabel(m[2]) });
            continue;
        }
        if ((m = st.match(/^(else|and|option)\b\s*(.*)$/i))) {
            M.items.push({ t: 'else', kind: m[1].toLowerCase(), label: cleanLabel(m[2]) });
            continue;
        }
        if (/^end$/i.test(st)) { M.items.push({ t: 'close' }); continue; }
        if (/^(title|link|links|box|create|destroy|properties|details)\b/i.test(st)) continue;
        let done = false;
        for (const [tok, info] of SEQ_ARROWS) {
            const i = st.indexOf(tok);
            if (i <= 0) continue;
            const a = st.slice(0, i).trim();
            let rest = st.slice(i + tok.length);
            if (!/^[\w.\- ]+$/.test(a)) continue;
            let sign = '';
            if (rest[0] === '+' || rest[0] === '-') { sign = rest[0]; rest = rest.slice(1); }
            const ci = rest.indexOf(':');
            const b = (ci >= 0 ? rest.slice(0, ci) : rest).trim();
            const text = ci >= 0 ? cleanLabel(rest.slice(ci + 1)) : '';
            if (!b || !/^[\w.\- ]+$/.test(b)) continue;
            ensure(a); ensure(b);
            M.items.push({ t: 'msg', a, b, text, ...info, sign });
            done = true;
            break;
        }
        void done;
    }
    return M;
}

function trySeq(M, width, fs) {
    const lh = fs * 1.25;
    const parts = M.parts;
    const n = parts.length;
    const idx = new Map(parts.map((p, i) => [p.id, i]));
    const pl = parts.map((p) => wrapLabel(p.label, fs, 160));
    const bw = pl.map((l) => Math.max(58, linesWidth(l, fs) + 22));
    const hh = Math.max(...pl.map((l) => l.length)) * lh + 12;
    const msgLines = (t) => wrapLabel(t, fs * 0.92, 260);
    const gaps = new Array(Math.max(0, n - 1)).fill(0);
    for (let i = 0; i < n - 1; i++) gaps[i] = (bw[i] + bw[i + 1]) / 2 + 14;
    const ensureSpan = (lo, hi, need) => {
        if (hi <= lo) return;
        const per = need / (hi - lo);
        for (let g = lo; g < hi; g++) gaps[g] = Math.max(gaps[g], per);
    };
    const noteGeom = new Map();
    let num = 0;
    for (const it of M.items) {
        if (it.t === 'msg') {
            it.lines = msgLines((M.auto ? `${++num}. ` : '') + it.text);
            const lw = linesWidth(it.lines, fs * 0.92);
            const a = idx.get(it.a); const b = idx.get(it.b);
            if (a === b) { if (a < n - 1) gaps[a] = Math.max(gaps[a], 40 + lw + 10); } else ensureSpan(Math.min(a, b), Math.max(a, b), lw + 34);
        } else if (it.t === 'note') {
            it.lines = wrapLabel(it.text, fs * 0.92, 220);
            const nw = linesWidth(it.lines, fs * 0.92) + 20;
            noteGeom.set(it, nw);
            const ii = it.ids.map((id) => idx.get(id));
            if (it.pos === 'over') {
                if (ii.length > 1) ensureSpan(Math.min(...ii), Math.max(...ii), nw);
            } else if (it.pos === 'right') { if (ii[0] < n - 1) gaps[ii[0]] = Math.max(gaps[ii[0]], nw + 26); }
            else if (ii[0] > 0) gaps[ii[0] - 1] = Math.max(gaps[ii[0] - 1], nw + 26);
        }
    }
    const cx = [0];
    for (let i = 0; i < n - 1; i++) cx.push(cx[i] + gaps[i]);

    // vertical pass
    let y = hh + 14;
    const msgs = [];
    const notes = [];
    const frames = [];
    const frameStack = [];
    const acts = [];
    const actStack = new Map();
    const touch = (i) => { for (const f of frameStack) { f.lo = Math.min(f.lo, i); f.hi = Math.max(f.hi, i); } };
    const startAct = (id) => { const s = actStack.get(id) || []; s.push(y); actStack.set(id, s); };
    const endAct = (id, yy) => {
        const s = actStack.get(id);
        if (s && s.length) { const y0 = s.pop(); acts.push({ i: idx.get(id), y0, y1: yy, depth: s.length }); }
    };
    for (const it of M.items) {
        if (it.t === 'msg') {
            const a = idx.get(it.a); const b = idx.get(it.b);
            touch(a); touch(b);
            const labelH = it.text ? it.lines.length * lh * 0.92 : 0;
            const ly = y + labelH + 8;
            const self = a === b;
            msgs.push({ it, a, b, y: ly, self, labelTop: y });
            if (it.sign === '+') { y = ly; startAct(it.b); }
            if (it.sign === '-') endAct(it.a, ly);
            y = ly + (self ? 26 : 12);
        } else if (it.t === 'note') {
            const ii = it.ids.map((id) => idx.get(id));
            ii.forEach(touch);
            const nw = noteGeom.get(it);
            const nh = it.lines.length * lh * 0.92 + 10;
            let x0;
            let w = nw;
            if (it.pos === 'over') {
                const lo = Math.min(...ii); const hi = Math.max(...ii);
                const span = cx[hi] - cx[lo];
                w = Math.max(nw, span + 20);
                x0 = (cx[lo] + cx[hi]) / 2 - w / 2;
            } else if (it.pos === 'right') x0 = cx[ii[0]] + 12;
            else x0 = cx[ii[0]] - 12 - nw;
            notes.push({ it, x0, w, y0: y + 4, h: nh });
            y += nh + 12;
        } else if (it.t === 'open') {
            const f = { kind: it.kind, label: it.label, y0: y + 4, lo: Infinity, hi: -Infinity, depth: frameStack.length, divs: [] };
            frameStack.push(f);
            y += lh + 12;
        } else if (it.t === 'else') {
            const f = frameStack[frameStack.length - 1];
            if (f) { f.divs.push({ y: y + 2, label: it.label, kind: it.kind }); y += lh + 8; }
        } else if (it.t === 'close') {
            const f = frameStack.pop();
            if (f) { f.y1 = y + 2; frames.push(f); y += 12; }
        } else if (it.t === 'act') { startAct(it.id); } else if (it.t === 'deact') { endAct(it.id, y); }
    }
    while (frameStack.length) { const f = frameStack.pop(); f.y1 = y + 2; frames.push(f); }
    for (const [id] of actStack) { let guard = 0; while ((actStack.get(id) || []).length && guard++ < 50) endAct(id, y); }
    const bottom = y + 10;

    // horizontal extents
    let x0 = Infinity; let x1 = -Infinity;
    const grow = (a, b) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); };
    parts.forEach((p, i) => grow(cx[i] - bw[i] / 2, cx[i] + bw[i] / 2));
    notes.forEach((nt) => grow(nt.x0, nt.x0 + nt.w));
    for (const m of msgs) {
        if (m.self) grow(cx[m.a], cx[m.a] + 40 + (m.it.text ? linesWidth(m.it.lines, fs * 0.92) : 0));
    }
    for (const f of frames) {
        const lo = Number.isFinite(f.lo) ? f.lo : 0;
        const hi = Number.isFinite(f.hi) ? f.hi : n - 1;
        const pad = 22 + (3 - Math.min(3, f.depth)) * 5;
        f.x0 = cx[lo] - pad; f.x1 = cx[hi] + pad;
        const tw = linesWidth([`[${f.label}]`], fs * 0.9) + textWidth(f.kind, fs * 0.9) + 30;
        if (f.x1 - f.x0 < tw) f.x1 = f.x0 + tw;
        grow(f.x0, f.x1);
    }
    for (const m of msgs) if (!m.self && m.it.text) { /* labels sit between lifelines */ }
    if (!Number.isFinite(x0)) { x0 = 0; x1 = 10; }
    const pad = 4;
    const off = -x0 + pad;
    notes.forEach((nt) => { nt.x0 += off; });
    frames.forEach((f) => { f.x0 += off; f.x1 += off; });
    return {
        fs, lh, parts, pl, bw, hh, cx: cx.map((v) => v + off), msgs, notes, frames, acts, bottom,
        shiftX: off, width: x1 - x0 + 2 * pad, height: bottom + 6
    };
}

function layoutSeq(M, width, base) {
    let last = null;
    for (const s of [1, 0.9, 0.8, 0.7, 0.6]) {
        const L = trySeq(M, width, Math.max(9, base * 0.8 * s));
        if (L.width <= width + 0.5) { L.k = 1; return L; }
        last = L;
    }
    last.k = width / last.width;
    return last;
}

function drawSeq(ctx, rc, L, ox, oy, c, ink, roughOpts, opts) {
    const main = ink.color || '#1b3b8c';
    const sec = ink.secondary || main;
    const oMain = withInk(opts, ink, main);
    const oSec = withInk(opts, ink, sec);
    const baseW = ((roughOpts && roughOpts.strokeWidth) || 1.6) * (ink.widthScale || 1);
    const so = { ...(roughOpts || {}), stroke: (roughOpts && roughOpts.stroke) || main, strokeWidth: baseW };
    const S = (extra) => ({ ...so, seed: c.count++, ...extra });
    const fs = L.fs;

    // frames first (behind)
    for (const f of L.frames) {
        const x0 = ox + f.x0; const y0 = oy + f.y0; const w = f.x1 - f.x0; const h = f.y1 - f.y0;
        rRect(rc, ctx, x0, y0, w, h, S({ stroke: sec, strokeWidth: baseW * 0.8 }));
        const tag = f.kind;
        const tw = textWidth(tag, fs * 0.9) + 12;
        rLine(rc, ctx, x0, y0 + L.lh * 0.95, x0 + tw, y0 + L.lh * 0.95, S({ strokeWidth: baseW * 0.8, roughness: 0.4 }));
        rLine(rc, ctx, x0 + tw, y0, x0 + tw, y0 + L.lh * 0.95, S({ strokeWidth: baseW * 0.8, roughness: 0.4 }));
        drawText(ctx, rc, tag, x0 + 6, y0 + fs * 0.9, fs * 0.9, c, oMain);
        if (f.label) drawText(ctx, rc, `[${f.label}]`, x0 + tw + 8, y0 + fs * 0.9, fs * 0.9, c, oSec);
        for (const d of f.divs) {
            rLine(rc, ctx, x0, oy + d.y, x0 + w, oy + d.y, S({ strokeWidth: baseW * 0.7, dash: [6, 5], stroke: sec }));
            if (d.label) drawText(ctx, rc, `[${d.label}]`, x0 + 10, oy + d.y + fs * 0.95, fs * 0.9, c, oSec);
        }
    }

    // lifelines + headers
    L.parts.forEach((p, i) => {
        const x = ox + L.cx[i];
        rLine(rc, ctx, x, oy + L.hh, x, oy + L.bottom, S({ stroke: sec, strokeWidth: baseW * 0.7, dash: [5, 5], roughness: 0.4 }));
        rcRounded(rc, ctx, x - L.bw[i] / 2, oy, L.bw[i], L.hh, p.actor ? L.hh / 2 : 7, S());
        const lines = L.pl[i];
        const first = oy + L.hh / 2 - ((lines.length - 1) * L.lh) / 2 + fs * 0.32;
        lines.forEach((ln, k) => {
            const tw = textWidth(ln, fs);
            drawText(ctx, rc, ln, x - tw / 2, first + k * L.lh, fs, c, oMain);
        });
    });

    for (const a of L.acts) {
        const x = ox + L.cx[a.i] + a.depth * 4 - 4;
        rRect(rc, ctx, x, oy + a.y0, 8, Math.max(6, a.y1 - a.y0), S({ strokeWidth: baseW * 0.8, fill: ink.color, fillStyle: 'hachure' }));
    }

    for (const nt of L.notes) {
        const x0 = ox + nt.x0; const y0 = oy + nt.y0;
        const o = nt.w; const fold = 7;
        rPolygon(rc, ctx, [[x0, y0], [x0 + o - fold, y0], [x0 + o, y0 + fold], [x0 + o, y0 + nt.h], [x0, y0 + nt.h]], S({ stroke: sec, strokeWidth: baseW * 0.85 }));
        nt.it.lines.forEach((ln, k) => {
            drawText(ctx, rc, ln, x0 + 8, y0 + 5 + fs * 0.92 * 0.95 + k * L.lh * 0.92, fs * 0.92, c, oMain);
        });
    }

    for (const m of L.msgs) {
        const it = m.it;
        const xa = ox + L.cx[m.a];
        const xb = ox + L.cx[m.b];
        const y = oy + m.y;
        const lo = { ...so, ...(it.dash ? { dash: [7, 5] } : {}), seed: c.count++ };
        if (m.self) {
            const P = [[xa, y], [xa + 36, y], [xa + 36, y + 16], [xa + 1, y + 16]];
            rCurve(rc, ctx, P, lo);
            drawMarker(ctx, rc, it.head === 'none' ? null : it.head === 'async' ? 'arrow' : it.head, P[3][0], P[3][1], Math.PI, so, c, ink);
            it.lines.forEach((ln, k) => drawText(ctx, rc, ln, xa + 42, y - 4 + 10 + k * L.lh * 0.92, fs * 0.92, c, oMain));
            continue;
        }
        const dirv = xb > xa ? 1 : -1;
        const ex = xb - dirv * 1;
        rLine(rc, ctx, xa, y, ex, y, lo);
        const ang = dirv > 0 ? 0 : Math.PI;
        if (it.head === 'arrow') drawMarker(ctx, rc, 'arrow', ex, y, ang, so, c, ink);
        else if (it.head === 'cross') drawMarker(ctx, rc, 'cross', ex, y, ang, so, c, ink);
        else if (it.head === 'async') {
            const ca = Math.cos(ang);
            rLine(rc, ctx, ex - ca * 9, y - 5, ex, y, S({ roughness: 0.3 }));
        }
        if (it.both) drawMarker(ctx, rc, 'arrow', xa, y, ang + Math.PI, so, c, ink);
        if (it.text) {
            const lines = it.lines;
            lines.forEach((ln, k) => {
                const tw = textWidth(ln, fs * 0.92);
                const tx = (xa + xb) / 2 - tw / 2;
                drawText(ctx, rc, ln, tx, y - 6 - (lines.length - 1 - k) * L.lh * 0.92, fs * 0.92, c, oMain);
            });
        }
    }
}

// ---------------------------------------------------------------------------
// pie
// ---------------------------------------------------------------------------

function parsePie(lines) {
    const M = { kind: 'pie', title: '', showData: false, slices: [] };
    const h = lines[0].trim().match(/^pie\b\s*(showData)?\s*(?:title\s+(.*))?$/i);
    if (h) { M.showData = !!h[1]; M.title = cleanLabel(h[2] || ''); }
    for (const line of lines.slice(1)) {
        const st = line.trim();
        let m;
        if ((m = st.match(/^title\s+(.*)$/i))) { M.title = cleanLabel(m[1]); continue; }
        if (/^showData$/i.test(st)) { M.showData = true; continue; }
        if ((m = st.match(/^"([^"]*)"\s*:\s*(-?[\d.]+)\s*$/)) || (m = st.match(/^([^:"]+?)\s*:\s*(-?[\d.]+)\s*$/))) {
            const v = parseFloat(m[2]);
            if (Number.isFinite(v) && v > 0) M.slices.push({ label: cleanLabel(m[1]), value: v });
        }
    }
    return M;
}

function layoutPie(M, width, base) {
    const fs = Math.max(10, base * 0.8);
    const lh = fs * 1.35;
    const total = M.slices.reduce((s, x) => s + x.value, 0) || 1;
    const items = M.slices.map((s) => {
        const pct = (s.value / total) * 100;
        const ps = Math.abs(pct - Math.round(pct)) < 0.05 ? String(Math.round(pct)) : pct.toFixed(1);
        const text = `${s.label} - ${ps}%${M.showData ? ` (${s.value})` : ''}`;
        return { ...s, pct, text, w: textWidth(text, fs) };
    });
    const legW0 = Math.max(0, ...items.map((i) => i.w)) + 30;
    if (legW0 > width - 40) {
        items.forEach((it) => { it.lines = wrapLabel(it.text, fs, width - 70); it.w = linesWidth(it.lines, fs); });
    }
    items.forEach((it) => { if (!it.lines) it.lines = [it.text]; });
    const legW = Math.max(0, ...items.map((i) => i.w)) + 30;
    const titleH = M.title ? lh + 8 : 0;
    let r = Math.min(105, (width - legW - 36) / 2);
    let side = true;
    if (r < 55) { side = false; r = Math.max(30, Math.min(105, width / 2 - 16)); }
    const legH = items.reduce((a, it) => a + it.lines.length, 0) * lh;
    const height = side
        ? titleH + Math.max(2 * r + 12, legH + 8) + 6
        : titleH + 2 * r + 14 + legH + 6;
    return { fs, lh, items, legW, titleH, r, side, height, width };
}

function drawPie(ctx, rc, L, M, ox, oy, c, ink, roughOpts, opts) {
    const main = ink.color || '#1b3b8c';
    const sec = ink.secondary || main;
    const acc = ink.accent || main;
    const oMain = withInk(opts, ink, main);
    const baseW = ((roughOpts && roughOpts.strokeWidth) || 1.6) * (ink.widthScale || 1);
    const so = { ...(roughOpts || {}), stroke: (roughOpts && roughOpts.stroke) || main, strokeWidth: baseW };
    const palette = [main, acc, '#2f855a', '#b7791f', '#6b46c1', '#2b6cb0', '#c05621', '#97266d', sec, '#4a5568'];
    let y = oy;
    if (M.title) {
        const tw = textWidth(M.title, L.fs * 1.1);
        drawText(ctx, rc, M.title, ox + (L.width - tw) / 2, y + L.fs * 1.0, L.fs * 1.1, c, oMain);
        y += L.titleH;
    }
    const r = L.r;
    const totalLegW = L.legW;
    const blockW = L.side ? 2 * r + 36 + totalLegW : 2 * r;
    const left = ox + Math.max(0, (L.width - blockW) / 2);
    const cx = left + r;
    const cy = y + r + 6;
    let a0 = -Math.PI / 2;
    L.items.forEach((it, i) => {
        const a1 = a0 + (it.pct / 100) * Math.PI * 2;
        const col = palette[i % palette.length];
        const o = { ...so, fill: col, fillStyle: 'hachure', hachureGap: 5, fillWeight: 1, seed: c.count++ };
        if (L.items.length === 1) {
            if (rc && rc.circle) rc.circle(cx, cy, 2 * r, o); else rCircle(rc, ctx, cx, cy, r, o);
        } else if (rc && typeof rc.arc === 'function') rc.arc(cx, cy, 2 * r, 2 * r, a0, a1, true, o);
        else rArc(rc, ctx, cx, cy, 2 * r, 2 * r, a0, a1, true, o);
        a0 = a1;
    });
    let lx;
    let ly;
    if (L.side) { lx = cx + r + 36; ly = y + 6 + L.lh * 0.8; } else { lx = left; ly = cy + r + 14 + L.lh * 0.8; }
    L.items.forEach((it, i) => {
        const col = palette[i % palette.length];
        rRect(rc, ctx, lx, ly - L.fs * 0.75, 12, 12, { ...so, fill: col, fillStyle: 'solid', strokeWidth: baseW * 0.6, seed: c.count++ });
        it.lines.forEach((ln, k) => drawText(ctx, rc, ln, lx + 20, ly + k * L.lh, L.fs, c, oMain));
        ly += L.lh * it.lines.length;
    });
}

// ---------------------------------------------------------------------------
// entry points
// ---------------------------------------------------------------------------

function buildModel(params) {
    const src = decodeParam(params && params.src);
    const lines = preprocess(src);
    const kind = detect(lines);
    if (!kind) return null;
    let M;
    if (kind.kind === 'flow') M = parseFlow(lines, kind.dir);
    else if (kind.kind === 'state') M = parseState(lines);
    else if (kind.kind === 'class') M = parseClass(lines);
    else if (kind.kind === 'seq') M = parseSeq(lines);
    else if (kind.kind === 'pie') M = parsePie(lines);
    if (!M) return null;
    if (M.nodes) {
        if (!M.nodes.size || M.nodes.size > MAX_NODES) return null;
    } else if (kind.kind === 'seq' && !M.parts.length) return null;
    else if (kind.kind === 'pie' && !M.slices.length) return null;
    return M;
}

function fallbackParams(params) {
    return { lang: 'mermaid', src: encodeURIComponent(decodeParam(params && params.src)) };
}

function plan(params, width, opts) {
    const src = decodeParam(params && params.src);
    for (const planner of EXTRA_PLANNERS) {
        const extra = planner(src, width, opts);
        if (extra && Number.isFinite(extra.height)) return { extra, height: extra.height };
    }
    const M = buildModel(params);
    if (!M) return null;
    const base = baseFont(opts);
    if (M.kind === 'seq') { const L = layoutSeq(M, width, base); return { M, L, height: L.height * L.k + 4 }; }
    if (M.kind === 'pie') { const L = layoutPie(M, width, base); return { M, L, height: L.height + 4 }; }
    const L = prepareGraph(M, width, base);
    return { M, L, height: L.height * L.k + 6 };
}

export function estimateMermaidHeight(params, width, opts = {}) {
    try {
        const p = plan(params, width, opts);
        if (!p || !Number.isFinite(p.height)) return estimateCodeBlockHeight(fallbackParams(params), width, opts);
        return p.height;
    } catch (err) {
        return estimateCodeBlockHeight(fallbackParams(params), width, opts);
    }
}

export function renderMermaid(ctx, rc, params, x, y, width, counter, opts, ink, roughOpts) {
    let p = null;
    try {
        p = plan(params, width, opts || {});
    } catch (err) {
        console.warn('[mermaid] layout failed, using code block', err && err.message);
        p = null;
    }
    if (!p || !Number.isFinite(p.height)) {
        return renderCodeBlock(ctx, rc, fallbackParams(params), x, y, width, counter, opts, ink, roughOpts);
    }
    if (p.extra) {
        try {
            p.extra.draw(ctx, rc, x, y, counter, opts || {}, ink || {}, roughOpts || {});
        } catch (err) {
            console.warn('[mermaid] extra diagram failed', err && err.message);
        }
        return p.height;
    }
    try {
        const c = counterOf(counter);
        const inkP = ink || {};
        const o = opts || {};
        const { M, L } = p;
        if (M.kind === 'pie') {
            drawPie(ctx, rc, L, M, x, y, c, inkP, roughOpts, o);
        } else if (M.kind === 'seq') {
            scaled(ctx, x, y, L.k, (isScaled) => {
                const extra = isScaled ? 0 : Math.max(0, (width - L.width) / 2);
                drawSeq(ctx, rc, L, isScaled ? 0 : x + extra, isScaled ? 0 : y, c, inkP, roughOpts, o);
            });
        } else {
            scaled(ctx, x, y, L.k, (isScaled) => {
                // centre graphs narrower than the column
                const extra = isScaled ? 0 : Math.max(0, (width - L.width) / 2);
                drawGraph(ctx, rc, L, isScaled ? 0 : x + extra, isScaled ? 0 : y, c, inkP, roughOpts, o);
            });
        }
        return p.height;
    } catch (err) {
        console.warn('[mermaid] draw failed', err && err.message);
        return p.height;
    }
}

void drawHandwrittenWord; void mathMetrics; void splitMath; void strokeOpts;
export default renderMermaid;
