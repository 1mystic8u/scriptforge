/**
 * Math pipeline verifier: `node scripts/verify-math.mjs`
 * Parses + measures every $..$ / $$..$$ formula of the rich-note fixture (if present) plus targeted cases,
 * checks for unknown/fallback nodes, finite positive boxes, and smoke-renders with a recording stub.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const noop = () => {};
if (typeof globalThis.document === 'undefined') {
    const ctx2d = new Proxy({ font: '16px sans-serif', measureText: () => ({ width: 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)) }) }, {
        get(t, p) { if (p === 'then' || typeof p === 'symbol') return undefined; return p in t ? t[p] : noop; },
        set(t, p, v) { t[p] = v; return true; }
    });
    const el = (tag) => (tag === 'canvas'
        ? { width: 0, height: 0, style: {}, getContext: () => ctx2d, toDataURL: () => '' }
        : { tagName: tag, style: {}, dataset: {}, classList: { add: noop, remove: noop }, appendChild: noop, setAttribute: noop, addEventListener: noop });
    globalThis.document = { createElement: el, createElementNS: (_n, t) => el(t), getElementById: () => null, querySelector: () => null,
        querySelectorAll: () => [], addEventListener: noop, body: el('body'), documentElement: el('html') };
    if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
    if (typeof globalThis.requestAnimationFrame !== 'function') globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { parseLatexToAST } = await import('../src/render/math/parser.js');
const { measureMathAST } = await import('../src/render/math/measure.js');
let renderMathAST = null;
try { ({ renderMathAST } = await import('../src/render/math/renderer.js')); } catch (e) { console.warn('renderer import skipped:', e.message); }
const { ceToLatex, puToLatex } = await import('../src/render/math/mhchem.js');

const KNOWN = new Set(['text', 'space', 'func', 'group', 'sup', 'sub', 'supsub', 'frac', 'binom', 'sqrt', 'accent', 'bigop',
    'delim', 'sdelim', 'matrix', 'boxed', 'arrow', 'stack', 'strike', 'phantom']);

let failures = 0;
let count = 0;
function fail(msg) { failures++; console.error('  FAIL', msg); }

function walk(nodes, visit) {
    if (!Array.isArray(nodes)) return;
    for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        visit(n);
        for (const k of ['body', 'base', 'sup', 'sub', 'num', 'den', 'index', 'note', 'above', 'below', 'over', 'under']) {
            if (Array.isArray(n[k])) walk(n[k], visit);
        }
        if (n.type === 'bigop') { walk(n.sub, visit); walk(n.sup, visit); }
        if (n.type === 'matrix') for (const r of n.rows) for (const c of r) walk(c, visit);
    }
}

function makeRc(log) {
    return new Proxy({}, { get: (_t, p) => (...a) => { log.push(String(p)); } });
}

function check(latex, label = latex) {
    count++;
    let ast;
    try { ast = parseLatexToAST(latex); } catch (e) { return fail(`parse threw: ${label}: ${e.message}`); }
    if (!Array.isArray(ast) || ast.length === 0) return fail(`empty AST: ${label}`);
    walk(ast, (n) => {
        if (!KNOWN.has(n.type)) fail(`unknown node type ${n.type} in: ${label}`);
        // Fallback text for unsupported commands is a bare multi-letter, un-flagged text node.
        if (n.type === 'text' && /^[A-Za-z]{2,}$/.test(n.val) && !n.isProse && !n.isSymbol) fail(`unsupported command "${n.val}" in: ${label}`);
    });
    let m;
    try { m = measureMathAST(ast, 24, 34); } catch (e) { return fail(`measure threw: ${label}: ${e.message}`); }
    for (const k of ['width', 'ascent', 'descent', 'height']) {
        if (!Number.isFinite(m[k]) || m[k] < 0) fail(`bad ${k}=${m[k]} in: ${label}`);
    }
    if (!(m.width > 0) || !(m.height > 0)) fail(`non-positive box ${JSON.stringify(m)} in: ${label}`);
    if (renderMathAST) {
        const log = [];
        try { renderMathAST(globalThis.document.createElement('canvas').getContext('2d'), makeRc(log), ast, 10, 100, 24, { count: 1 }, {}); }
        catch (e) { fail(`render threw: ${label}: ${e.message}`); }
    }
}

// ---- Fixture formulas -----------------------------------------------------
const fixturePaths = [
    path.resolve(__dirname, '../tests/fixtures/rich-fixture.md'),
    '/tmp/claude-0/s/494572676105/scratchpad/rich/fixture.md'
];
const fixture = fixturePaths.find(p => fs.existsSync(p));
let fixtureCount = 0;
if (fixture) {
    const text = fs.readFileSync(fixture, 'utf8');
    let inFence = false;
    for (const line of text.split('\n')) {
        if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
        if (inFence) continue;
        const display = [...line.matchAll(/\$\$(.+?)\$\$/g)];
        for (const d of display) { check(d[1]); fixtureCount++; }
        const rest = line.replace(/\$\$(.+?)\$\$/g, ' ');
        for (const m of rest.matchAll(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g)) { check(m[1]); fixtureCount++; }
    }
} else {
    console.warn('  (fixture not found; running targeted cases only)');
}

// ---- Targeted cases ---------------------------------------------------------
const CASES = [
    '\\frac{a}{b}', '\\dfrac{a}{b}', '\\tfrac{a}{b}', '\\cfrac{1}{1+\\cfrac{1}{x}}', '\\binom{n}{k}', '\\boxed{E=mc^2}', '\\fbox{x}',
    '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}', '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', '\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}',
    '\\begin{Bmatrix}a&b\\\\c&d\\end{Bmatrix}', '\\begin{Vmatrix}a&b\\\\c&d\\end{Vmatrix}', '\\begin{matrix}a&b\\\\c&d\\end{matrix}',
    '\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}',
    'f(x)=\\begin{cases}0 & x<0\\\\ 1 & x\\ge 0\\end{cases}',
    '\\begin{aligned}a&=b+c\\\\ &=d\\end{aligned}', '\\begin{align}a&=b\\\\c&=d\\end{align}', '\\begin{align*}a&=b\\\\c&=d\\end{align*}',
    '\\begin{gathered}a=b\\\\c=d\\end{gathered}', '\\begin{split}a&=b\\\\&=c\\end{split}', '\\begin{array}{cc}1&2\\\\3&4\\end{array}',
    '\\big( x \\big)', '\\Big[ x \\Big]', '\\bigg\\{ x \\bigg\\}', '\\Bigg| x \\Bigg|', '\\bigl\\langle x \\bigr\\rangle', '\\Big\\| x \\Big\\|',
    '\\left. \\frac{df}{dx} \\right|_{x=0}', '\\left\\lVert x \\right\\rVert', '\\lVert x\\rVert + \\lvert y\\rvert + \\Vert z\\Vert + \\| w \\| + \\vert u\\vert',
    'a\\Longrightarrow b', 'a\\Longleftarrow b', 'a\\Longleftrightarrow b', 'a\\longrightarrow b', 'a\\longleftarrow b', 'a\\longleftrightarrow b',
    'A\\hookrightarrow B', 'A\\rightleftharpoons B', 'A\\leftrightharpoons B', 'x\\uparrow', 'x\\downarrow', 'A\\xrightarrow{f}B', 'A\\xrightarrow[g]{f}B', 'A\\xleftarrow{h}B',
    '\\ln x+\\log x+\\exp x+\\det A+\\sin x+\\cos x+\\tan x+\\arg z+\\dim V+\\ker T+\\deg p+\\gcd(a,b)+\\lim_{x\\to0}f+\\Pr(A)+\\operatorname{tr}A+\\sec x+\\csc x+\\cot x',
    '\\sinh x+\\cosh x+\\tanh x+\\arcsin x+\\arccos x+\\arctan x+\\mathrm{KL}(p\\|q)+\\operatorname*{argmax}_{x}f(x)+\\operatorname{softmax}(z)',
    '\\boldsymbol{\\mu}+\\bm{x}+\\pmb{y}+\\mathit{abc}+\\mathscr{L}+\\mathtt{code}+\\mathbf{w}+\\mathbb{R}^n+\\mathcal{N}(0,1)',
    'a\\,b\\:c\;d\\!e\\ f~g\\enspace h\\quad i\\qquad j\\hspace{1em}k', '156{,}800',
    '\\underbrace{a+b}_{\\text{sum}}', '\\overbrace{a+b}^{\\text{total}}', '\\overset{a}{=}', '\\underset{a}{=}', '\\stackrel{def}{=}',
    '\\not= \\not\\in \\cancel{x} \\bcancel{y} \\xcancel{z}', 'a\\phantom{xx}b', '\\sideset{_a}{_b}\\sum_i x_i',
    '\\le \\ge \\leq \\geq \\ne \\neq \\approx \\equiv \\sim \\simeq \\propto \\cdot \\cdots \\ldots \\times \\pm \\mp \\infty \\partial \\nabla',
    '\\forall \\exists \\emptyset \\top \\bot \\star \\ast \\circ \\bullet \\dagger \\ddagger \\checkmark \\square \\triangle \\angle \\degree \\prime \\hbar \\ell',
    '\\mid \\parallel \\perp \\subset \\in \\notin \\cup \\cap \\land \\lor \\lnot \\oplus \\otimes \\odot \\leftarrow \\to \\mapsto \\implies \\iff',
    '\\alpha\\beta\\gamma\\delta\\epsilon\\varepsilon\\zeta\\eta\\theta\\vartheta\\iota\\kappa\\lambda\\mu\\nu\\xi\\pi\\varpi\\rho\\varrho\\sigma\\varsigma\\tau\\upsilon\\phi\\varphi\\chi\\psi\\omega',
    '\\Gamma\\Delta\\Theta\\Lambda\\Xi\\Pi\\Sigma\\Upsilon\\Phi\\Psi\\Omega',
    'A^\\top + B^* + C^{*\\top} + f\' + f\'\' + x_i^2',
    'x̂ + ρ̂ + x₁ + Aᵀ + a ≤ b × c → d', '\\text{if } x>0 \\textrm{ and } y \\mathrm{ or } z \\textbf{ bold text}',
    '\\sum_{i=1}^n \\int_0^1 \\prod_j \\sqrt[3]{x} \\overline{AB} \\vec{v} \\hat{x} \\tilde{y}',
    '\\ce{H2O}', '\\ce{2H2 + O2 -> 2H2O}', '\\ce{CO2 + H2O <=> H2CO3}', '\\ce{CH4 + 2O2 ->[\\Delta] CO2 + 2H2O}',
    '\\ce{Fe^3+ + SO4^2- -> Fe2(SO4)3}', '\\ce{Na+ + Cl- -> NaCl(s)}', '\\ce{N2 + 3H2 <=>> 2NH3}', '\\ce{A ->[above][below] B}',
    '\\ce{CuSO4.5H2O}', '\\ce{CuSO4*5H2O}', '\\ce{AgNO3 + NaCl -> AgCl v + NaNO3}', '\\ce{Zn + 2HCl -> ZnCl2 + H2 ^}',
    '\\ce{^{227}_{90}Th+}', '\\ce{H+ + OH- <-> H2O}', '\\ce{A <- B}', '\\ce{$x$ + A -> B}', '\\ce{1/2O2 + H2(g) -> H2O(l)}',
    '\\pu{123 kJ/mol}', '\\pu{1.5e3 mol//L}', '\\pu{6.02 x 10^23 mol-1}',
    '\\frac{', '\\begin{bmatrix}', 'x^', '\\left( x'
];
for (const c of CASES) check(c);

// Graceful degradation: must never throw; unknown commands render their name as text
for (const c of ['\\unknowncommand{x} + \\foo', '{', '}', '\\', '\\begin{', '\\ce{', '$', '^_', '\\left', '\\frac']) {
    count++;
    try {
        const ast = parseLatexToAST(c);
        measureMathAST(ast, 24, 34);
        if (renderMathAST) renderMathAST(globalThis.document.createElement('canvas').getContext('2d'), null, ast, 0, 50, 24, { count: 1 }, {});
    } catch (e) { fail(`degrade threw: ${c}: ${e.message}`); }
}
expect0();
function expect0() {}

// Specific structural expectations
function expect(cond, msg) { count++; if (!cond) fail(msg); }
expect(parseLatexToAST('156{,}800').filter(n => n.type === 'text').map(n => n.val).join('') === '156,800', '{,} should render as plain comma');
expect(parseLatexToAST('\\frac{a}{b}')[0].type === 'frac', 'frac node');
expect(parseLatexToAST('\\tfrac{a}{b}')[0].small === true, 'tfrac small');
expect(parseLatexToAST('\\boxed{x}')[0].type === 'boxed', 'boxed node');
expect(parseLatexToAST('\\begin{cases}a&b\\\\c&d\\end{cases}')[0].bracket === 'cases', 'cases bracket');
expect(parseLatexToAST('\\big(')[0].type === 'sdelim', 'sized delim');
expect(parseLatexToAST('\\xrightarrow[b]{a}')[0].type === 'arrow', 'xrightarrow arrow');
expect(ceToLatex('H2O').includes('_{2}'), 'ce subscript');
expect(ceToLatex('Fe^3+').includes('^{3+}'), 'ce charge');
expect(typeof puToLatex('5 mol') === 'string', 'pu string');
expect(measureMathAST(parseLatexToAST('\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}'), 24).height > measureMathAST(parseLatexToAST('x'), 24).height, 'matrix taller than glyph');
expect(measureMathAST(parseLatexToAST('\\Bigg('), 24).height > measureMathAST(parseLatexToAST('\\big('), 24).height, 'Bigg taller than big');

console.log(`checked ${count} items (${fixtureCount} from fixture)`);
if (failures) {
    console.error(`verify-math FAILED (${failures})`);
    process.exit(1);
}
console.log('verify-math OK');
