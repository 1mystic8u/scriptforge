/**
 * ScriptForge Universal 2D Math AST Parser
 * Converts a LaTeX subset into a recursive 2D Box Abstract Syntax Tree.
 *
 * Node types:
 *  - text {val, isProse?, isSymbol?, upright?, fontStyle?} / sym / space {factor} / func {val}
 *  - supsub {base, sup, sub} (+ legacy standalone sup / sub)
 *  - frac {num, den, display?, small?} & binom {num, den}
 *  - sqrt {index, body}
 *  - accent {kind, body, note} (overline, underline, vec, lvec, hat, tilde, dot, ddot, check, acute, grave, breve, ring, over/underbrace)
 *  - bigop {op, symbol, limitsMode, sub, sup}
 *  - delim {left, right, body}                 (\left ... \right)
 *  - sdelim {delim, scale}                     (\big.. sized delimiters, \langle, \lVert, ...)
 *  - matrix {env, bracket, mode, colAlign, small, rows}
 *  - boxed {body}                              (\boxed, \fbox)
 *  - arrow {dir, double, hook, tail, above, below, labeled}   (long & extensible arrows, harpoons)
 *  - stack {base, over, under}                 (\overset, \underset, \stackrel)
 *  - strike {kind, body}                       (\cancel, \bcancel, \xcancel, \not)
 *  - phantom {body, mode}
 *  - group {body}
 * Unknown commands degrade to a text node holding the command name; parsing never throws.
 */

import { ceToLatex, puToLatex } from './mhchem.js';

export const GREEK_MAP = {
    // Lowercase Greek
    '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ',
    '\\epsilon': 'ϵ', '\\varepsilon': 'ε', '\\zeta': 'ζ', '\\eta': 'η',
    '\\theta': 'θ', '\\vartheta': 'ϑ', '\\iota': 'ι', '\\kappa': 'κ', '\\varkappa': 'ϰ',
    '\\lambda': 'λ', '\\mu': 'μ', '\\nu': 'ν', '\\xi': 'ξ', '\\omicron': 'ο',
    '\\pi': 'π', '\\varpi': 'ϖ', '\\rho': 'ρ', '\\varrho': 'ϱ',
    '\\sigma': 'σ', '\\varsigma': 'ς', '\\tau': 'τ', '\\upsilon': 'υ',
    '\\phi': 'ϕ', '\\varphi': 'φ', '\\chi': 'χ', '\\psi': 'ψ', '\\omega': 'ω', '\\digamma': 'ϝ',
    // Uppercase Greek
    '\\Gamma': 'Γ', '\\Delta': 'Δ', '\\Theta': 'Θ', '\\Lambda': 'Λ',
    '\\Xi': 'Ξ', '\\Pi': 'Π', '\\Sigma': 'Σ', '\\Upsilon': 'Υ',
    '\\Phi': 'Φ', '\\Psi': 'Ψ', '\\Omega': 'Ω',
    '\\Alpha': 'Α', '\\Beta': 'Β', '\\Epsilon': 'Ε', '\\Zeta': 'Ζ', '\\Eta': 'Η',
    '\\Iota': 'Ι', '\\Kappa': 'Κ', '\\Mu': 'Μ', '\\Nu': 'Ν', '\\Omicron': 'Ο',
    '\\Rho': 'Ρ', '\\Tau': 'Τ', '\\Chi': 'Χ',
    '\\varGamma': 'Γ', '\\varDelta': 'Δ', '\\varTheta': 'Θ', '\\varLambda': 'Λ',
    '\\varXi': 'Ξ', '\\varPi': 'Π', '\\varSigma': 'Σ', '\\varUpsilon': 'Υ',
    '\\varPhi': 'Φ', '\\varPsi': 'Ψ', '\\varOmega': 'Ω',
    // Calculus, Logic, Set Theory & Relations
    '\\infty': '∞', '\\partial': '∂', '\\nabla': '∇', '\\aleph': 'ℵ',
    '\\hbar': 'ℏ', '\\ell': 'ℓ', '\\wp': '℘', '\\Re': 'ℜ', '\\Im': 'ℑ',
    '\\imath': 'ı', '\\jmath': 'ȷ',
    '\\forall': '∀', '\\exists': '∃', '\\nexists': '∄',
    '\\emptyset': '∅', '\\varnothing': '∅',
    '\\in': '∈', '\\notin': '∉', '\\ni': '∋',
    '\\subset': '⊂', '\\subseteq': '⊆', '\\supset': '⊃', '\\supseteq': '⊇',
    '\\subsetneq': '⊊', '\\supsetneq': '⊋', '\\nsubseteq': '⊈', '\\nsupseteq': '⊉',
    '\\sqsubset': '⊏', '\\sqsupset': '⊐', '\\sqsubseteq': '⊑', '\\sqsupseteq': '⊒',
    '\\cup': '∪', '\\cap': '∩', '\\setminus': '∖', '\\uplus': '⊎', '\\sqcup': '⊔', '\\sqcap': '⊓',
    '\\wedge': '∧', '\\land': '∧', '\\vee': '∨', '\\lor': '∨',
    '\\neg': '¬', '\\lnot': '¬', '\\top': '⊤', '\\bot': '⊥',
    '\\vdash': '⊢', '\\dashv': '⊣', '\\models': '⊨', '\\therefore': '∴', '\\because': '∵',
    // Binary Operators
    '\\pm': '±', '\\mp': '∓', '\\times': '×', '\\div': '÷',
    '\\cdot': '·', '\\cdotp': '·', '\\ast': '∗', '\\star': '⋆', '\\circ': '∘', '\\bullet': '•',
    '\\oplus': '⊕', '\\ominus': '⊖', '\\otimes': '⊗', '\\oslash': '⊘', '\\odot': '⊙',
    '\\dagger': '†', '\\ddagger': '‡', '\\dag': '†', '\\ddag': '‡', '\\diamond': '⋄', '\\amalg': '⨿',
    '\\checkmark': '✓', '\\square': '□', '\\Box': '□', '\\blacksquare': '■',
    '\\triangle': '△', '\\vartriangle': '△', '\\triangledown': '▽', '\\angle': '∠', '\\measuredangle': '∡',
    '\\bigstar': '★', '\\lozenge': '◊', '\\S': '§', '\\P': '¶', '\\copyright': '©',
    '\\textdegree': '°', '\\textbackslash': '\\',
    // Relations
    '\\leq': '≤', '\\le': '≤', '\\geq': '≥', '\\ge': '≥', '\\leqslant': '≤', '\\geqslant': '≥',
    '\\neq': '≠', '\\ne': '≠', '\\approx': '≈', '\\equiv': '≡', '\\approxeq': '≊',
    '\\cong': '≅', '\\ncong': '≇', '\\sim': '∼', '\\simeq': '≃', '\\propto': '∝', '\\asymp': '≍',
    '\\ll': '≪', '\\gg': '≫', '\\prec': '≺', '\\succ': '≻', '\\preceq': '⪯', '\\succeq': '⪰',
    '\\nleq': '≰', '\\ngeq': '≱', '\\lesssim': '≲', '\\gtrsim': '≳', '\\doteq': '≐', '\\triangleq': '≜',
    '\\coloneqq': '≔', '\\colon': ':', '\\nsim': '≁', '\\nless': '≮', '\\ngtr': '≯',
    '\\perp': '⊥', '\\parallel': '∥', '\\mid': '|', '\\nmid': '∤', '\\nparallel': '∦',
    // Arrows (short ones are plain glyphs; long ones become arrow nodes)
    '\\rightarrow': '→', '\\to': '→', '\\leftarrow': '←', '\\gets': '←',
    '\\leftrightarrow': '↔', '\\Rightarrow': '⇒', '\\implies': '⇒',
    '\\Leftarrow': '⇐', '\\Leftrightarrow': '⇔', '\\iff': '⇔',
    '\\mapsto': '↦', '\\nrightarrow': '↛', '\\nleftarrow': '↚',
    '\\uparrow': '↑', '\\downarrow': '↓', '\\updownarrow': '↕',
    '\\Uparrow': '⇑', '\\Downarrow': '⇓', '\\Updownarrow': '⇕',
    '\\nearrow': '↗', '\\searrow': '↘', '\\swarrow': '↙', '\\nwarrow': '↖',
    '\\rightharpoonup': '⇀', '\\rightharpoondown': '⇁', '\\leftharpoonup': '↼', '\\leftharpoondown': '↽',
    '\\twoheadrightarrow': '↠', '\\twoheadleftarrow': '↞', '\\leadsto': '⇝',
    // Dots & Delimiters
    '\\dots': '…', '\\ldots': '…', '\\cdots': '⋯', '\\vdots': '⋮', '\\ddots': '⋱',
    '\\dotsb': '⋯', '\\dotsc': '…', '\\dotsm': '⋯', '\\dotsi': '⋯', '\\mathellipsis': '…', '\\ldotp': '.',
    '\\langle': '⟨', '\\rangle': '⟩', '\\lceil': '⌈', '\\rceil': '⌉',
    '\\lfloor': '⌊', '\\rfloor': '⌋', '\\|': '‖', '\\backslash': '\\',
    '\\lVert': '‖', '\\rVert': '‖', '\\Vert': '‖', '\\lvert': '|', '\\rvert': '|', '\\vert': '|',
    '\\lbrace': '{', '\\rbrace': '}', '\\lbrack': '[', '\\rbrack': ']',
    '\\prime': '′', '\\degree': '°', '\\circ': '∘',
    '\\lq': '‘', '\\rq': '’', '\\textquoteleft': '‘', '\\textquoteright': '’'
};

export const NAMED_FUNCTIONS = new Set([
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
    'arcsin', 'arccos', 'arctan', 'arccot', 'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch',
    'log', 'ln', 'lg', 'exp', 'det', 'dim', 'ker', 'hom',
    'arg', 'deg', 'gcd', 'lcm', 'Pr', 'mod', 'bmod', 'tr', 'trace', 'rank', 'sgn', 'sign', 'diag',
    'Re', 'Im', 'span', 'var', 'cov', 'softmax', 'sigmoid', 'relu', 'KL'
]);
// \Re and \Im are symbols in LaTeX; keep them as symbols (GREEK_MAP is consulted first).

export const BIG_OPERATORS = {
    '\\int':     { op: 'int',    symbol: '∫', limitsDefault: 'side' },
    '\\iint':    { op: 'iint',   symbol: '∬', limitsDefault: 'side' },
    '\\iiint':   { op: 'iiint',  symbol: '∭', limitsDefault: 'side' },
    '\\oint':    { op: 'oint',   symbol: '∮', limitsDefault: 'side' },
    '\\sum':     { op: 'sum',    symbol: '∑', limitsDefault: 'abovebelow' },
    '\\prod':    { op: 'prod',   symbol: '∏', limitsDefault: 'abovebelow' },
    '\\coprod':  { op: 'coprod', symbol: '∐', limitsDefault: 'abovebelow' },
    '\\bigcup':  { op: 'bigcup', symbol: '⋃', limitsDefault: 'abovebelow' },
    '\\bigcap':  { op: 'bigcap', symbol: '⋂', limitsDefault: 'abovebelow' },
    '\\bigoplus':{ op: 'bigoplus',symbol:'⨁', limitsDefault: 'abovebelow' },
    '\\bigotimes':{ op: 'bigotimes',symbol:'⨂', limitsDefault: 'abovebelow' },
    '\\bigodot': { op: 'bigodot', symbol: '⨀', limitsDefault: 'abovebelow' },
    '\\bigvee':  { op: 'bigvee', symbol: '⋁', limitsDefault: 'abovebelow' },
    '\\bigwedge':{ op: 'bigwedge',symbol:'⋀', limitsDefault: 'abovebelow' },
    '\\bigsqcup':{ op: 'bigsqcup',symbol:'⨆', limitsDefault: 'abovebelow' },
    '\\biguplus':{ op: 'biguplus',symbol:'⨄', limitsDefault: 'abovebelow' },
    '\\lim':     { op: 'lim',    symbol: 'lim', limitsDefault: 'abovebelow' },
    '\\limsup':  { op: 'lim',    symbol: 'lim sup', limitsDefault: 'abovebelow' },
    '\\liminf':  { op: 'lim',    symbol: 'lim inf', limitsDefault: 'abovebelow' },
    '\\max':     { op: 'lim',    symbol: 'max', limitsDefault: 'abovebelow' },
    '\\min':     { op: 'lim',    symbol: 'min', limitsDefault: 'abovebelow' },
    '\\sup':     { op: 'lim',    symbol: 'sup', limitsDefault: 'abovebelow' },
    '\\inf':     { op: 'lim',    symbol: 'inf', limitsDefault: 'abovebelow' },
    '\\argmax':  { op: 'lim',    symbol: 'argmax', limitsDefault: 'abovebelow' },
    '\\argmin':  { op: 'lim',    symbol: 'argmin', limitsDefault: 'abovebelow' },
    '\\varlimsup':{ op: 'lim',   symbol: 'lim sup', limitsDefault: 'abovebelow' },
    '\\varliminf':{ op: 'lim',   symbol: 'lim inf', limitsDefault: 'abovebelow' }
};

export const ACCENT_COMMANDS = {
    '\\overline': 'overline',
    '\\bar': 'bar',
    '\\underline': 'underline',
    '\\vec': 'vec',
    '\\overrightarrow': 'vec',
    '\\overleftarrow': 'lvec',
    '\\hat': 'hat',
    '\\widehat': 'widehat',
    '\\tilde': 'tilde',
    '\\widetilde': 'widetilde',
    '\\dot': 'dot',
    '\\ddot': 'ddot',
    '\\check': 'check',
    '\\acute': 'acute',
    '\\grave': 'grave',
    '\\breve': 'breve',
    '\\mathring': 'ring',
    '\\overbrace': 'overbrace',
    '\\underbrace': 'underbrace'
};

export const TEXT_WRAP_COMMANDS = new Set([
    '\\text', '\\textrm', '\\textbf', '\\textit', '\\texttt', '\\textsf', '\\textnormal',
    '\\mathrm', '\\mathbf', '\\mathbb', '\\mathcal', '\\mathscr', '\\mathfrak',
    '\\mathsf', '\\mathit', '\\mathtt', '\\operatorname', '\\mbox', '\\hbox',
    '\\boldsymbol', '\\bm', '\\pmb', '\\mathnormal'
]);

export const SPACE_COMMANDS = {
    '\\,': 0.18,
    '\\:': 0.24,
    '\\>': 0.24,
    '\\;': 0.30,
    '\\!': -0.10,
    '\\quad': 0.85,
    '\\qquad': 1.60,
    '\\ ': 0.28,
    '\\enspace': 0.50,
    '\\thinspace': 0.17,
    '\\negthinspace': -0.10,
    '\\medspace': 0.22,
    '\\thickspace': 0.28,
    '\\space': 0.28
};

// Text-like font commands (content kept verbatim, spaces preserved)
const PROSE_CMDS = {
    text: 'text', textrm: 'textrm', textbf: 'mathbf', textit: 'mathit', texttt: 'mathtt',
    textsf: 'mathsf', textnormal: 'text', mbox: 'text', hbox: 'text'
};
// Math font commands: style tag applied to parsed content
const FONT_CMDS = {
    mathrm: 'mathrm', mathbf: 'mathbf', boldsymbol: 'mathbf', bm: 'mathbf', pmb: 'mathbf',
    mathbb: 'mathbb', mathcal: 'mathcal', mathscr: 'mathcal', mathfrak: 'mathfrak',
    mathsf: 'mathsf', mathit: 'mathit', mathtt: 'mathtt', mathnormal: 'mathit'
};
const UPRIGHT_FONTS = new Set(['mathrm', 'mathsf', 'mathtt']);

// Commands whose single braced argument is just parsed in place
const PASSTHROUGH_CMDS = new Set(['mathbin', 'mathrel', 'mathop', 'mathord', 'mathopen', 'mathclose', 'mathpunct', 'textcolor_body', 'displaystyle_body']);
// Commands that consume N braced args and produce nothing
const SKIP_ARGS = { label: 1, tag: 1, vspace: 1, kern: 1, mkern: 1, mskip: 1, hskip: 1, color: 1, pagecolor: 1, ref: 1, eqref: 1, cite: 1 };
const SKIP_NOARG = new Set([
    'displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'noindent', 'limits', 'nolimits', 'nonumber', 'notag',
    'hline', 'toprule', 'midrule', 'bottomrule', 'strut', 'mathstrut', 'protect', 'relax', 'allowbreak', 'nobreak',
    'big_', 'rm', 'bf', 'it', 'sf', 'tt', 'normalfont', 'boldmath', 'tiny', 'small', 'footnotesize', 'large', 'Large', 'normalsize'
]);

const SPACE_WORDS = new Set(['quad', 'qquad', 'enspace', 'thinspace', 'negthinspace', 'medspace', 'thickspace', 'space']);

// Arrow commands -> arrow node descriptors
const ARROW_CMDS = {
    longrightarrow: { dir: 'right' },
    longleftarrow: { dir: 'left' },
    longleftrightarrow: { dir: 'both' },
    Longrightarrow: { dir: 'right', double: true },
    Longleftarrow: { dir: 'left', double: true },
    Longleftrightarrow: { dir: 'both', double: true },
    longmapsto: { dir: 'right', tail: true },
    hookrightarrow: { dir: 'right', hook: true },
    hookleftarrow: { dir: 'left', hook: true },
    rightleftharpoons: { dir: 'harpoons' },
    leftrightharpoons: { dir: 'harpoons', flip: true },
    longrightleftharpoons: { dir: 'harpoons' },
    xrightarrow: { dir: 'right', labeled: true },
    xleftarrow: { dir: 'left', labeled: true },
    xleftrightarrow: { dir: 'both', labeled: true },
    xRightarrow: { dir: 'right', double: true, labeled: true },
    xLeftarrow: { dir: 'left', double: true, labeled: true },
    xLeftrightarrow: { dir: 'both', double: true, labeled: true },
    xlongequal: { dir: 'none', double: true, labeled: true },
    xhookrightarrow: { dir: 'right', hook: true, labeled: true },
    xhookleftarrow: { dir: 'left', hook: true, labeled: true },
    xmapsto: { dir: 'right', tail: true, labeled: true },
    xrightleftharpoons: { dir: 'harpoons', labeled: true },
    xleftrightharpoons: { dir: 'harpoons', flip: true, labeled: true }
};

const SDELIM_CMDS = {
    langle: '⟨', rangle: '⟩', lVert: '‖', rVert: '‖', Vert: '‖',
    lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋'
};

const SIZE_SCALE = { big: 1.25, Big: 1.75, bigg: 2.25, Bigg: 2.75 };

// Unicode helpers
const SUB_CHARS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j' };
const SUP_CHARS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ⁱ': 'i', 'ᵀ': 'T', 'ᵗ': 't', 'ˣ': 'x', 'ʸ': 'y', 'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᵏ': 'k', 'ᵐ': 'm', 'ᵖ': 'p', 'ˢ': 's', '′': "'" };
const COMBINING_KINDS = {
    '̀': 'grave', '́': 'acute', '̂': 'hat', '̃': 'tilde', '̄': 'bar', '̅': 'overline',
    '̆': 'breve', '̇': 'dot', '̈': 'ddot', '̊': 'ring', '̌': 'check', '⃗': 'vec', '̸': 'slash'
};

/**
 * Extracts a balanced `{ ... }` group or a single LaTeX token starting at `startIdx`.
 */
export function extractBracedGroup(str, startIdx) {
    let i = startIdx;
    while (i < str.length && (str[i] === ' ' || str[i] === '\n' || str[i] === '\t')) i++;
    if (i >= str.length) return { content: '', nextIdx: str.length };

    if (str[i] === '{') {
        let depth = 0;
        const openPos = i;
        for (; i < str.length; i++) {
            if (str[i] === '\\') {
                i++; // skip escaped brace
                continue;
            }
            if (str[i] === '{') depth++;
            else if (str[i] === '}') {
                depth--;
                if (depth === 0) {
                    return { content: str.slice(openPos + 1, i), nextIdx: i + 1 };
                }
            }
        }
        return { content: str.slice(openPos + 1), nextIdx: str.length };
    }

    // Single backslash command token (e.g. \alpha, \pi)
    if (str[i] === '\\') {
        let j = i + 1;
        if (j < str.length && /[a-zA-Z]/.test(str[j])) {
            while (j < str.length && /[a-zA-Z]/.test(str[j])) j++;
        } else if (j < str.length) {
            j++;
        }
        return { content: str.slice(i, j), nextIdx: j };
    }

    // Single code point (surrogate-pair safe)
    const cp = str.codePointAt(i);
    const len = cp > 0xFFFF ? 2 : 1;
    return { content: str.slice(i, i + len), nextIdx: i + len };
}

/**
 * Extracts an optional `[ ... ]` group (used in \sqrt[n]{x}).
 */
export function extractOptionalBracketGroup(str, startIdx) {
    let i = startIdx;
    while (i < str.length && str[i] === ' ') i++;
    if (i >= str.length || str[i] !== '[') {
        return { content: null, nextIdx: startIdx };
    }
    let depth = 0;
    let brace = 0;
    const openPos = i;
    for (; i < str.length; i++) {
        if (str[i] === '\\') { i++; continue; }
        if (str[i] === '{') brace++;
        else if (str[i] === '}') brace = Math.max(0, brace - 1);
        else if (brace === 0 && str[i] === '[') depth++;
        else if (brace === 0 && str[i] === ']') {
            depth--;
            if (depth === 0) {
                return { content: str.slice(openPos + 1, i), nextIdx: i + 1 };
            }
        }
    }
    return { content: str.slice(openPos + 1), nextIdx: str.length };
}

/**
 * Reads a delimiter token after \left, \right, \middle or \big-family commands.
 */
function extractDelimiterToken(str, startIdx) {
    let i = startIdx;
    while (i < str.length && str[i] === ' ') i++;
    if (i >= str.length) return { delim: '.', nextIdx: str.length };

    if (str.startsWith('\\{', i) || str.startsWith('\\}', i) || str.startsWith('\\|', i)) {
        const raw = str.slice(i, i + 2);
        const map = { '\\{': '{', '\\}': '}', '\\|': '‖' };
        return { delim: map[raw] || '|', nextIdx: i + 2 };
    }
    if (str[i] === '\\') {
        let j = i + 1;
        while (j < str.length && /[a-zA-Z]/.test(str[j])) j++;
        if (j === i + 1) j = Math.min(str.length, i + 2); // \. \/ etc.
        const cmd = str.slice(i, j);
        if (cmd === '\\.') return { delim: '.', nextIdx: j };
        const mapped = GREEK_MAP[cmd] || '|';
        return { delim: mapped, nextIdx: j };
    }
    return { delim: str[i], nextIdx: i + 1 };
}

/**
 * Splits a top-level string by a delimiter (`\\\\` or `&`) while respecting nested `{...}` and `\begin...\end`.
 */
function splitTopLevel(str, sep) {
    const results = [];
    let cur = '';
    let braceDepth = 0;
    let envDepth = 0;
    let i = 0;

    while (i < str.length) {
        if (str.startsWith('\\begin{', i)) {
            envDepth++;
        } else if (str.startsWith('\\end{', i)) {
            envDepth = Math.max(0, envDepth - 1);
        }

        // Escaped characters (\{ \} \& \\ ...) never open/close groups, except the row separator itself
        if (str[i] === '\\' && i + 1 < str.length) {
            if (braceDepth === 0 && envDepth === 0 && str.startsWith(sep, i)) {
                results.push(cur);
                cur = '';
                i += sep.length;
                continue;
            }
            cur += str[i] + str[i + 1];
            i += 2;
            continue;
        }

        if (str[i] === '{') {
            braceDepth++;
        } else if (str[i] === '}') {
            braceDepth = Math.max(0, braceDepth - 1);
        }

        if (braceDepth === 0 && envDepth === 0 && str.startsWith(sep, i)) {
            results.push(cur);
            cur = '';
            i += sep.length;
            continue;
        }
        cur += str[i];
        i++;
    }
    results.push(cur);
    return results;
}

const ENV_BRACKETS = {
    bmatrix: 'square', Bmatrix: 'brace', pmatrix: 'paren', vmatrix: 'pipe', Vmatrix: 'doublepipe',
    matrix: 'none', smallmatrix: 'none', cases: 'cases', rcases: 'rcases', dcases: 'cases',
    aligned: 'none', align: 'none', 'align*': 'none', alignat: 'none', 'alignat*': 'none', split: 'none',
    gathered: 'none', gather: 'none', 'gather*': 'none', eqnarray: 'none', 'eqnarray*': 'none', flalign: 'none',
    array: 'none', substack: 'none', subarray: 'none', multline: 'none', 'multline*': 'none'
};
const ALIGN_ENVS = new Set(['aligned', 'align', 'align*', 'alignat', 'alignat*', 'split', 'eqnarray', 'eqnarray*', 'flalign']);

function parseLength(str) {
    const m = String(str).match(/(-?\d*\.?\d+)\s*(em|ex|pt|px|cm|mm|in|mu|bp)?/);
    if (!m) return 0.5;
    const v = parseFloat(m[1]);
    const unit = m[2] || 'pt';
    let f = v;
    if (unit === 'ex') f = v * 0.5;
    else if (unit === 'pt' || unit === 'bp') f = v / 10;
    else if (unit === 'px') f = v / 22;
    else if (unit === 'cm') f = v * 2.8;
    else if (unit === 'mm') f = v * 0.28;
    else if (unit === 'in') f = v * 7.2;
    else if (unit === 'mu') f = v / 18;
    return Math.max(-0.15, Math.min(8, f));
}

function tagStyle(nodes, style) {
    for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        if (!n.fontStyle) n.fontStyle = style;
        if (UPRIGHT_FONTS.has(style) && n.type === 'text') n.upright = true;
        if (n.type === 'supsub' && Array.isArray(n.base)) tagStyle(n.base, style);
        if (n.type === 'group' && Array.isArray(n.body)) tagStyle(n.body, style);
    }
    return nodes;
}

function attachScripts(nodes, sup, sub) {
    const prev = nodes.length > 0 ? nodes[nodes.length - 1] : null;
    if (prev && prev.type === 'supsub' && ((sup && !prev.sup) || (sub && !prev.sub)) && !((sup && prev.sup) || (sub && prev.sub))) {
        if (sup) prev.sup = sup;
        if (sub) prev.sub = sub;
        return;
    }
    if (prev && prev.type !== 'space' && prev.type !== 'supsub') {
        const baseNode = nodes.pop();
        nodes.push({ type: 'supsub', base: [baseNode], sup, sub });
    } else {
        if (sup) nodes.push({ type: 'sup', body: sup });
        if (sub) nodes.push({ type: 'sub', body: sub });
    }
}

function isLetter(c) {
    return !!c && /[a-zA-Z]/.test(c);
}

const MAX_DEPTH = 40;

/**
 * Main entry point: parses any LaTeX string into an array of 2D AST Box nodes.
 * Never throws.
 */
export function parseLatexToAST(latex) {
    if (!latex || typeof latex !== 'string') return [];
    try {
        return parseSeq(latex, 0);
    } catch (err) {
        try { console.warn('[math] parse failed:', err && err.message); } catch (_) { /* ignore */ }
        return [{ type: 'text', val: String(latex), isProse: true }];
    }
}

function sub(str, depth) {
    return parseSeq(str, depth + 1);
}

function parseEnvironment(s, i, depth, nodes) {
    const envStart = i + 7;
    const envClose = s.indexOf('}', envStart);
    if (envClose === -1) return -1;
    const envName = s.slice(envStart, envClose).trim();
    const endTag = `\\end{${envName}}`;
    let bodyStart = envClose + 1;

    let colAlign = '';
    if ((envName === 'array' || envName === 'subarray') && s[bodyStart] === '{') {
        const alignGrp = extractBracedGroup(s, bodyStart);
        colAlign = alignGrp.content;
        bodyStart = alignGrp.nextIdx;
    } else if (/^alignat\*?$/.test(envName) && s[bodyStart] === '{') {
        bodyStart = extractBracedGroup(s, bodyStart).nextIdx;
    }

    let d = 1;
    let scanIdx = bodyStart;
    let endPos = -1;
    const beginTag = `\\begin{${envName}}`;
    while (scanIdx < s.length) {
        if (s.startsWith(beginTag, scanIdx)) {
            d++;
            scanIdx += beginTag.length;
        } else if (s.startsWith(endTag, scanIdx)) {
            d--;
            if (d === 0) { endPos = scanIdx; break; }
            scanIdx += endTag.length;
        } else {
            scanIdx++;
        }
    }

    const body = endPos !== -1 ? s.slice(bodyStart, endPos) : s.slice(bodyStart);
    const nextI = endPos !== -1 ? endPos + endTag.length : s.length;

    if (/^(equation|displaymath|math|document|center|flushleft|flushright)\*?$/.test(envName)) {
        nodes.push(...sub(body, depth));
        return nextI;
    }

    const cleaned = body
        .replace(/\\(hline|nonumber|notag|toprule|midrule|bottomrule)(?![a-zA-Z])/g, '')
        .replace(/\\(label|tag)\s*\{[^}]*\}/g, '');
    const rawRows = splitTopLevel(cleaned, '\\\\')
        .map(r => r.trim().replace(/^\[\s*-?[\d.]+\s*(pt|em|ex|mm|cm)\s*\]/, '').trim())
        .filter(r => r.length > 0);

    const rows = rawRows.map(rowStr =>
        splitTopLevel(rowStr, '&').map(cell => sub(cell.trim(), depth)));

    let mode = 'center';
    if (ALIGN_ENVS.has(envName)) mode = 'align';
    else if (envName === 'cases' || envName === 'rcases' || envName === 'dcases') mode = 'left';
    else if (envName === 'array' || envName === 'subarray') mode = 'array';

    nodes.push({
        type: 'matrix',
        env: envName,
        bracket: ENV_BRACKETS[envName] || 'none',
        mode,
        small: envName === 'smallmatrix' || envName === 'substack' || envName === 'subarray',
        colAlign,
        rows: rows.length > 0 ? rows : [[[]]]
    });
    return nextI;
}

function parseSeq(src, depth) {
    const s = String(src).trim();
    const nodes = [];
    if (depth > MAX_DEPTH) {
        if (s) nodes.push({ type: 'text', val: s, isProse: true });
        return nodes;
    }
    let i = 0;

    while (i < s.length) {
        const ch = s[i];

        // 1. Whitespace -> single space token
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
            nodes.push({ type: 'space', factor: 0.20 });
            while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\n' || s[i] === '\r')) i++;
            continue;
        }

        // Non-breaking space
        if (ch === '~') {
            nodes.push({ type: 'space', factor: 0.28 });
            i++;
            continue;
        }

        // Stray alignment char outside of an environment
        if (ch === '&') {
            nodes.push({ type: 'space', factor: 0.3 });
            i++;
            continue;
        }

        // Braced group
        if (ch === '{') {
            const grp = extractBracedGroup(s, i);
            i = grp.nextIdx;
            const chooseIdx = grp.content.indexOf('\\choose');
            const overMatch = grp.content.match(/\\over(?![a-zA-Z])/);
            if (chooseIdx !== -1) {
                nodes.push({
                    type: 'binom',
                    num: sub(grp.content.slice(0, chooseIdx), depth),
                    den: sub(grp.content.slice(chooseIdx + 7), depth)
                });
            } else if (overMatch) {
                nodes.push({
                    type: 'frac',
                    display: false,
                    num: sub(grp.content.slice(0, overMatch.index), depth),
                    den: sub(grp.content.slice(overMatch.index + overMatch[0].length), depth)
                });
            } else {
                const inner = sub(grp.content, depth);
                if (inner.length === 1) nodes.push(inner[0]);
                else if (inner.length > 1) nodes.push({ type: 'group', body: inner });
                else nodes.push({ type: 'group', body: [] });
            }
            continue;
        }

        // Stray closing brace
        if (ch === '}') { i++; continue; }

        // Superscripts, subscripts, primes
        if (ch === '^' || ch === '_' || ch === '\'') {
            let sup = null;
            let sb = null;
            while (i < s.length) {
                if (s[i] === '^') {
                    const g = extractBracedGroup(s, i + 1);
                    sup = sup ? [...sup, ...sub(g.content, depth)] : sub(g.content, depth);
                    i = g.nextIdx;
                } else if (s[i] === '_') {
                    const g = extractBracedGroup(s, i + 1);
                    sb = sub(g.content, depth);
                    i = g.nextIdx;
                } else if (s[i] === '\'') {
                    let count = 0;
                    while (s[i] === '\'') { count++; i++; }
                    const primeAst = [{ type: 'text', val: count === 2 ? '″' : (count === 3 ? '‴' : '′'.repeat(count > 3 ? count : 1)) }];
                    sup = sup ? [...sup, ...primeAst] : primeAst;
                } else {
                    break;
                }
            }
            attachScripts(nodes, sup, sb);
            continue;
        }

        // Backslash commands
        if (ch === '\\') {
            i = parseBackslash(s, i, nodes, depth);
            continue;
        }

        // Unicode scripts: x₁ ᵀ ...
        if (SUB_CHARS[ch] !== undefined || SUP_CHARS[ch] !== undefined) {
            const table = SUB_CHARS[ch] !== undefined ? SUB_CHARS : SUP_CHARS;
            let run = '';
            while (i < s.length && table[s[i]] !== undefined) { run += table[s[i]]; i++; }
            const body = sub(run, depth);
            if (table === SUB_CHARS) attachScripts(nodes, null, body);
            else attachScripts(nodes, body, null);
            continue;
        }

        // Regular character (code-point safe) with optional combining marks
        const cp = s.codePointAt(i);
        const clen = cp > 0xFFFF ? 2 : 1;
        const glyph = s.slice(i, i + clen);
        i += clen;
        let node = { type: 'text', val: glyph };
        while (i < s.length && (COMBINING_KINDS[s[i]] !== undefined || /[̀-ͯ⃐-⃿]/.test(s[i]))) {
            const kind = COMBINING_KINDS[s[i]];
            i++;
            if (kind === 'slash') node = { type: 'strike', kind: 'slash', body: [node] };
            else if (kind) node = { type: 'accent', kind, body: [node], note: null };
        }
        nodes.push(node);
    }

    return nodes;
}

/**
 * Handles every construct that starts with a backslash. Returns the new index.
 */
function parseBackslash(s, i, nodes, depth) {
    // --- Non-letter escapes --------------------------------------------------
    if (i + 1 >= s.length) return i + 1;
    if (!isLetter(s[i + 1])) {
        const esc = s[i + 1];
        const two = '\\' + esc;
        if (SPACE_COMMANDS[two] !== undefined) {
            nodes.push({ type: 'space', factor: SPACE_COMMANDS[two] });
        } else if (esc === '\\') {
            nodes.push({ type: 'space', factor: 0.6 });
        } else if (esc === '|') {
            nodes.push({ type: 'sdelim', delim: '‖', scale: 1 });
        } else if ('{}%$&#_'.includes(esc)) {
            nodes.push({ type: 'text', val: esc });
        } else if (esc === '/' || esc === '-' || esc === '\'' || esc === '"' || esc === '`' || esc === '^' || esc === '~' || esc === '=' || esc === '.') {
            // accent/discretionary macros we do not model: ignore
        }
        return i + 2;
    }

    let j = i + 1;
    while (j < s.length && isLetter(s[j])) j++;
    const name = s.slice(i + 1, j);
    const cmd = '\\' + name;

    // --- Spacing words -------------------------------------------------------
    if (SPACE_WORDS.has(name)) {
        nodes.push({ type: 'space', factor: SPACE_COMMANDS[cmd] });
        return j;
    }
    if (name === 'hspace' || name === 'hskip' || name === 'mkern' || name === 'kern' || name === 'mskip') {
        let k = j;
        if (s[k] === '*') k++;
        if (name === 'hspace') {
            const g = extractBracedGroup(s, k);
            nodes.push({ type: 'space', factor: parseLength(g.content) });
            return g.nextIdx;
        }
        // \kern 3pt style: bare length
        const m = s.slice(k).match(/^\s*\{?(-?\d*\.?\d+\s*(?:em|ex|pt|px|cm|mm|mu|in)?)\}?/);
        if (m) {
            nodes.push({ type: 'space', factor: parseLength(m[1]) });
            return k + m[0].length;
        }
        return k;
    }
    if (name === 'hfill' || name === 'hfil') {
        nodes.push({ type: 'space', factor: 0.5 });
        return j;
    }
    if (name === 'vspace') {
        if (s[j] === '*') j++;
        return extractBracedGroup(s, j).nextIdx;
    }

    // --- Environments ----------------------------------------------------------
    if (name === 'begin' && s[j] === '{') {
        const next = parseEnvironment(s, i, depth, nodes);
        if (next !== -1) return next;
        return j;
    }
    if (name === 'end' && s[j] === '{') {
        const close = s.indexOf('}', j);
        return close === -1 ? s.length : close + 1;
    }

    // --- \left ... \right ---------------------------------------------------------
    if (name === 'left') {
        const leftD = extractDelimiterToken(s, j);
        let scanIdx = leftD.nextIdx;
        let d = 1;
        let rightPos = -1;
        let rightD = { delim: '.', nextIdx: s.length };

        while (scanIdx < s.length) {
            if (s.startsWith('\\left', scanIdx) && !isLetter(s[scanIdx + 5])) {
                d++;
                scanIdx += 5;
            } else if (s.startsWith('\\right', scanIdx) && !isLetter(s[scanIdx + 6])) {
                d--;
                if (d === 0) {
                    rightPos = scanIdx;
                    rightD = extractDelimiterToken(s, scanIdx + 6);
                    break;
                }
                scanIdx += 6;
            } else {
                scanIdx++;
            }
        }

        const innerContent = rightPos !== -1 ? s.slice(leftD.nextIdx, rightPos) : s.slice(leftD.nextIdx);
        const cleanedInner = innerContent.replace(/\\middle\s*(\\[a-zA-Z]+|\\.|\S)/g, ' $1 ');
        nodes.push({
            type: 'delim',
            left: leftD.delim,
            right: rightD.delim,
            body: sub(cleanedInner, depth)
        });
        return rightPos !== -1 ? rightD.nextIdx : s.length;
    }
    if (name === 'right' || name === 'middle') {
        const d = extractDelimiterToken(s, j);
        if (d.delim !== '.') nodes.push({ type: 'text', val: d.delim });
        return d.nextIdx;
    }

    // --- Sized delimiters ------------------------------------------------------------
    const sizeMatch = name.match(/^(big|Big|bigg|Bigg)([lrm]?)$/);
    if (sizeMatch) {
        const d = extractDelimiterToken(s, j);
        if (d.delim !== '.') nodes.push({ type: 'sdelim', delim: d.delim, scale: SIZE_SCALE[sizeMatch[1]] });
        else nodes.push({ type: 'space', factor: 0.05 });
        return d.nextIdx;
    }
    if (SDELIM_CMDS[name]) {
        nodes.push({ type: 'sdelim', delim: SDELIM_CMDS[name], scale: 1 });
        return j;
    }

    // --- Fractions / binomials ----------------------------------------------------------
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac' || name === 'cfrac') {
        const num = extractBracedGroup(s, j);
        const den = extractBracedGroup(s, num.nextIdx);
        nodes.push({
            type: 'frac',
            display: name === 'dfrac' || name === 'cfrac',
            small: name === 'tfrac',
            num: sub(num.content, depth),
            den: sub(den.content, depth)
        });
        return den.nextIdx;
    }
    if (name === 'binom' || name === 'dbinom' || name === 'tbinom') {
        const top = extractBracedGroup(s, j);
        const bot = extractBracedGroup(s, top.nextIdx);
        nodes.push({ type: 'binom', num: sub(top.content, depth), den: sub(bot.content, depth) });
        return bot.nextIdx;
    }

    // --- Radicals ----------------------------------------------------------------------------
    if (name === 'sqrt') {
        const optRoot = extractOptionalBracketGroup(s, j);
        const rad = extractBracedGroup(s, optRoot.nextIdx);
        nodes.push({
            type: 'sqrt',
            index: optRoot.content ? sub(optRoot.content, depth) : null,
            body: sub(rad.content, depth)
        });
        return rad.nextIdx;
    }

    // --- Box / strike / phantom / stacks --------------------------------------------------------
    if (name === 'boxed' || name === 'fbox' || name === 'framebox') {
        const g = extractBracedGroup(s, j);
        nodes.push({ type: 'boxed', body: name === 'boxed' ? sub(g.content, depth) : sub(g.content, depth) });
        return g.nextIdx;
    }
    if (name === 'cancel' || name === 'bcancel' || name === 'xcancel' || name === 'sout' || name === 'st') {
        const g = extractBracedGroup(s, j);
        const kind = name === 'bcancel' ? 'bcancel' : (name === 'xcancel' ? 'xcancel' : (name === 'sout' || name === 'st' ? 'strike' : 'cancel'));
        nodes.push({ type: 'strike', kind, body: sub(g.content, depth) });
        return g.nextIdx;
    }
    if (name === 'not') {
        const g = extractBracedGroup(s, j);
        nodes.push({ type: 'strike', kind: 'slash', body: sub(g.content, depth) });
        return g.nextIdx;
    }
    if (name === 'phantom' || name === 'hphantom' || name === 'vphantom') {
        const g = extractBracedGroup(s, j);
        nodes.push({ type: 'phantom', mode: name === 'hphantom' ? 'h' : (name === 'vphantom' ? 'v' : 'both'), body: sub(g.content, depth) });
        return g.nextIdx;
    }
    if (name === 'overset' || name === 'underset' || name === 'stackrel' || name === 'overunderset') {
        const a = extractBracedGroup(s, j);
        const b = extractBracedGroup(s, a.nextIdx);
        const node = { type: 'stack', base: sub(b.content, depth), over: null, under: null };
        if (name === 'underset') node.under = sub(a.content, depth);
        else node.over = sub(a.content, depth);
        nodes.push(node);
        return b.nextIdx;
    }
    if (name === 'sideset') {
        const a = extractBracedGroup(s, j);
        const b = extractBracedGroup(s, a.nextIdx);
        return b.nextIdx; // the operator that follows renders normally
    }
    if (name === 'substack') {
        const g = extractBracedGroup(s, j);
        const rows = splitTopLevel(g.content, '\\\\').map(r => r.trim()).filter(Boolean).map(r => [sub(r, depth)]);
        nodes.push({ type: 'matrix', env: 'substack', bracket: 'none', mode: 'center', small: true, colAlign: '', rows: rows.length ? rows : [[[]]] });
        return g.nextIdx;
    }

    // --- Arrows --------------------------------------------------------------------------------------
    if (ARROW_CMDS[name]) {
        const spec = ARROW_CMDS[name];
        let k = j;
        let below = null;
        let above = null;
        if (spec.labeled) {
            const opt = extractOptionalBracketGroup(s, k);
            if (opt.content !== null) { below = sub(opt.content, depth); k = opt.nextIdx; }
            const g = extractBracedGroup(s, k);
            above = g.content.trim() ? sub(g.content, depth) : null;
            k = g.nextIdx;
        }
        nodes.push({
            type: 'arrow',
            dir: spec.dir,
            double: !!spec.double,
            hook: !!spec.hook,
            tail: !!spec.tail,
            flip: !!spec.flip,
            labeled: !!spec.labeled,
            above,
            below
        });
        return k;
    }

    // --- Accents & braces ---------------------------------------------------------------------------------
    if (ACCENT_COMMANDS[cmd]) {
        const kind = ACCENT_COMMANDS[cmd];
        const grp = extractBracedGroup(s, j);
        let k = grp.nextIdx;
        let note = null;
        let p = k;
        while (p < s.length && s[p] === ' ') p++;
        if ((kind === 'underbrace' && s[p] === '_') || (kind === 'overbrace' && s[p] === '^')) {
            const noteGrp = extractBracedGroup(s, p + 1);
            note = sub(noteGrp.content, depth);
            k = noteGrp.nextIdx;
        }
        nodes.push({ type: 'accent', kind, body: sub(grp.content, depth), note });
        return k;
    }

    // --- \operatorname*, \argmax-like, big operators --------------------------------------------------------
    if (name === 'operatorname' && s[j] === '*') {
        const g = extractBracedGroup(s, j + 1);
        let k = g.nextIdx;
        let subN = null;
        let supN = null;
        while (k < s.length) {
            while (k < s.length && s[k] === ' ') k++;
            if (s[k] === '_') { const q = extractBracedGroup(s, k + 1); subN = sub(q.content, depth); k = q.nextIdx; }
            else if (s[k] === '^') { const q = extractBracedGroup(s, k + 1); supN = sub(q.content, depth); k = q.nextIdx; }
            else break;
        }
        nodes.push({ type: 'bigop', op: 'lim', symbol: g.content.replace(/\\[a-zA-Z]+|[{}]/g, '').trim() || 'op', limitsMode: 'abovebelow', sub: subN, sup: supN });
        return k;
    }

    if (BIG_OPERATORS[cmd]) {
        const spec = BIG_OPERATORS[cmd];
        let k = j;
        let subN = null;
        let supN = null;
        let mode = spec.limitsDefault;
        while (k < s.length) {
            while (k < s.length && s[k] === ' ') k++;
            if (s.startsWith('\\limits', k) && !isLetter(s[k + 7])) { mode = 'abovebelow'; k += 7; continue; }
            if (s.startsWith('\\nolimits', k) && !isLetter(s[k + 9])) { mode = 'side'; k += 9; continue; }
            if (s[k] === '_') {
                const g = extractBracedGroup(s, k + 1);
                subN = sub(g.content, depth);
                k = g.nextIdx;
            } else if (s[k] === '^') {
                const g = extractBracedGroup(s, k + 1);
                supN = sub(g.content, depth);
                k = g.nextIdx;
            } else {
                break;
            }
        }
        nodes.push({ type: 'bigop', op: spec.op, symbol: spec.symbol, limitsMode: mode, sub: subN, sup: supN });
        return k;
    }

    // --- Text / font wrappers ------------------------------------------------------------------------------------
    if (PROSE_CMDS[name]) {
        if (s[j] === '*') j++;
        const grp = extractBracedGroup(s, j);
        const style = PROSE_CMDS[name];
        const content = grp.content;
        if (content.includes('$')) {
            // text with embedded $math$
            const parts = content.split('$');
            parts.forEach((part, idx) => {
                if (!part) return;
                if (idx % 2 === 0) nodes.push({ type: 'text', val: part, isProse: true, fontStyle: style, upright: true });
                else nodes.push(...sub(part, depth));
            });
        } else if (content.includes('\\')) {
            // text containing macros such as \% or \&; keep literal text, decode simple escapes
            const decoded = content.replace(/\\([{}%$&#_])/g, '$1').replace(/\\(,|;|:|!| )/g, ' ').replace(/\\[a-zA-Z]+\s*/g, '');
            nodes.push({ type: 'text', val: decoded, isProse: true, fontStyle: style, upright: true });
        } else {
            nodes.push({ type: 'text', val: content.replace(/[{}]/g, ''), isProse: true, fontStyle: style, upright: true });
        }
        return grp.nextIdx;
    }
    if (name === 'operatorname') {
        const grp = extractBracedGroup(s, j);
        if (/^[a-zA-Z0-9 .\-]*$/.test(grp.content)) {
            nodes.push({ type: 'func', val: grp.content.trim() });
        } else {
            nodes.push(...tagStyle(sub(grp.content, depth), 'mathrm'));
        }
        return grp.nextIdx;
    }
    if (FONT_CMDS[name]) {
        const style = FONT_CMDS[name];
        const grp = extractBracedGroup(s, j);
        if (UPRIGHT_FONTS.has(style) && /^[^\\{}^_$]*$/.test(grp.content)) {
            nodes.push({ type: 'text', val: grp.content, isProse: true, fontStyle: style, upright: true });
        } else {
            nodes.push(...tagStyle(sub(grp.content, depth), style));
        }
        return grp.nextIdx;
    }
    if (PASSTHROUGH_CMDS.has(name)) {
        const grp = extractBracedGroup(s, j);
        nodes.push(...sub(grp.content, depth));
        return grp.nextIdx;
    }
    if (name === 'textcolor' || name === 'colorbox' || name === 'fcolorbox') {
        const a = extractBracedGroup(s, j);
        const b = extractBracedGroup(s, a.nextIdx);
        nodes.push(...sub(b.content, depth));
        return b.nextIdx;
    }

    // --- Chemistry ----------------------------------------------------------------------------------------------------------
    if (name === 'ce' || name === 'pu') {
        if (s[j] === '[') { const o = extractOptionalBracketGroup(s, j); j = o.nextIdx; }
        const g = extractBracedGroup(s, j);
        let latex = '';
        try { latex = name === 'ce' ? ceToLatex(g.content) : puToLatex(g.content); } catch (_) { latex = `\\text{${g.content}}`; }
        nodes.push(...sub(latex, depth));
        return g.nextIdx;
    }

    // --- Modular arithmetic ----------------------------------------------------------------------------------------------
    if (name === 'pmod') {
        const g = extractBracedGroup(s, j);
        nodes.push({ type: 'space', factor: 0.5 }, { type: 'text', val: '(' }, { type: 'func', val: 'mod' }, { type: 'space', factor: 0.2 }, ...sub(g.content, depth), { type: 'text', val: ')' });
        return g.nextIdx;
    }

    // --- Symbols, functions -----------------------------------------------------------------------------------------------------
    if (GREEK_MAP[cmd]) {
        nodes.push({ type: 'text', val: GREEK_MAP[cmd], isSymbol: true });
        return j;
    }
    if (NAMED_FUNCTIONS.has(name)) {
        nodes.push({ type: 'func', val: name === 'bmod' ? 'mod' : name });
        return j;
    }

    // --- Things that are silently ignored ----------------------------------------------------------------------------------------------
    if (SKIP_NOARG.has(name)) return j;
    if (SKIP_ARGS[name]) {
        let k = j;
        for (let a = 0; a < SKIP_ARGS[name]; a++) k = extractBracedGroup(s, k).nextIdx;
        return k;
    }
    if (name === 'choose' || name === 'over' || name === 'atop') {
        nodes.push({ type: 'text', val: '/' });
        return j;
    }

    // --- Graceful fallback: show the command name -------------------------------------------------------------------------------------------
    nodes.push({ type: 'text', val: name });
    return j;
}

export default parseLatexToAST;
