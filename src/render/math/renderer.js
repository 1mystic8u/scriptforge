/**
 * ScriptForge Recursive 2D Math Stroke Renderer (Wave 1)
 * Draws any 2D Math Box AST onto the notebook canvas using Allographic glyphs
 * and single-pass Rough.js procedural mathematical strokes.
 */

import { drawAllographicChar } from '../glyph.js';
import { measureMathAST, layoutMatrix, arrowMetrics } from './measure.js';
import { INK_PROFILES } from '../../core/config.js';
import * as stateMod from '../../core/state.js';

function resolveInkProfile(opts) {
    if (opts && opts.ink && opts.ink.color) return opts.ink;
    const stateObj = stateMod.state || stateMod.default || stateMod;
    const key = (opts && opts.inkKey) || (stateObj && stateObj.inkKey) || (stateObj && stateObj.currentInkKey) || 'ballpoint_blue';
    return INK_PROFILES[key] || INK_PROFILES.ballpoint_blue || {
        color: '#1b3b8c',
        secondary: '#2952b3',
        accent: '#b91c1c',
        alpha: 0.94,
        widthScale: 1.0
    };
}

const NOOP = () => {};
const NOOP_RC = {
    line: NOOP, linearPath: NOOP, curve: NOOP, circle: NOOP, ellipse: NOOP, rectangle: NOOP, path: NOOP, arc: NOOP, polygon: NOOP
};

const BOLD_STYLES = new Set(['mathbf', 'textbf', 'boldsymbol', 'bm', 'pmb']);
const SYMBOL_BIGOPS = new Set(['bigcup', 'bigcap', 'bigoplus', 'bigotimes', 'bigodot', 'bigvee', 'bigwedge', 'bigsqcup', 'biguplus']);

/**
 * Draws a stretchy vertical delimiter `(`, `)`, `[`, `]`, `{`, `}`, `|`, `‖`, `⟨`, `⟩`
 */
function drawStretchyDelimiter(rc, delim, x, topY, botY, mathRoughBase, seed) {
    if (!delim || delim === '.') return 2;
    const h = Math.max(16, botY - topY);
    const midY = (topY + botY) / 2;
    const w = 8;

    const style = { ...mathRoughBase, seed };

    switch (delim) {
        case '[':
        case '⌈':
        case '⌊': {
            const pts = [];
            if (delim !== '⌊') pts.push([x + w, topY]);
            pts.push([x + 2, topY], [x + 2, botY]);
            if (delim !== '⌈') pts.push([x + w, botY]);
            rc.linearPath(pts, style);
            return w + 3;
        }
        case ']':
        case '⌉':
        case '⌋': {
            const pts = [];
            if (delim !== '⌋') pts.push([x + 1, topY]);
            pts.push([x + w - 1, topY], [x + w - 1, botY]);
            if (delim !== '⌈') pts.push([x + 1, botY]);
            rc.linearPath(pts, style);
            return w + 3;
        }
        case '(': {
            rc.curve([
                [x + w, topY],
                [x + 1.5, topY + h * 0.25],
                [x + 1.5, botY - h * 0.25],
                [x + w, botY]
            ], style);
            return w + 3;
        }
        case ')': {
            rc.curve([
                [x + 1, topY],
                [x + w - 0.5, topY + h * 0.25],
                [x + w - 0.5, botY - h * 0.25],
                [x + 1, botY]
            ], style);
            return w + 3;
        }
        case '{': {
            rc.curve([
                [x + w + 1, topY],
                [x + 4, topY + 3],
                [x + 4, midY - 4],
                [x + 0.5, midY],
                [x + 4, midY + 4],
                [x + 4, botY - 3],
                [x + w + 1, botY]
            ], style);
            return w + 4;
        }
        case '}': {
            rc.curve([
                [x + 1, topY],
                [x + w - 2, topY + 3],
                [x + w - 2, midY - 4],
                [x + w + 1.5, midY],
                [x + w - 2, midY + 4],
                [x + w - 2, botY - 3],
                [x + 1, botY]
            ], style);
            return w + 4;
        }
        case '|': {
            rc.line(x + 4, topY, x + 4, botY, style);
            return 9;
        }
        case '‖': {
            rc.line(x + 2.5, topY, x + 2.5, botY, style);
            rc.line(x + 6.5, topY, x + 6.5, botY, { ...style, seed: seed + 1 });
            return 11;
        }
        case '⟨': {
            rc.linearPath([[x + w, topY], [x + 1.5, midY], [x + w, botY]], style);
            return w + 3;
        }
        case '⟩': {
            rc.linearPath([[x + 1.5, topY], [x + w, midY], [x + 1.5, botY]], style);
            return w + 3;
        }
        default: {
            rc.line(x + 4, topY, x + 4, botY, style);
            return 9;
        }
    }
}

/**
 * Draws a horizontal curly overbrace or underbrace across `[x, x + w]`
 */
function drawHorizontalBrace(rc, x, y, w, pointUp, mathRoughBase, seed) {
    const midX = x + w / 2;
    const dir = pointUp ? -1 : 1;
    rc.curve([
        [x, y - dir * 3],
        [x + 4, y],
        [midX - 5, y],
        [midX, y + dir * 5],
        [midX + 5, y],
        [x + w - 4, y],
        [x + w, y - dir * 3]
    ], { ...mathRoughBase, seed });
}

/**
 * Renders an array of 2D Math AST nodes starting at `(x, y)` baseline.
 * Returns the ending `curX` coordinate.
 */
export function renderMathAST(ctx, rc, nodes, x, y, fontSize, charCounterRef, opts = {}) {
    if (!Array.isArray(nodes) || nodes.length === 0) return x;
    if (!rc) rc = NOOP_RC;
    if (!opts) opts = {};

    let curX = x;
    const fs = (typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 4) ? fontSize : 24;
    const counter = charCounterRef || { count: 1 };
    const ink = resolveInkProfile(opts);

    const roughness = typeof opts.diagRoughness === 'number' ? opts.diagRoughness : 0.55;
    const bowing = typeof opts.diagBowing === 'number' ? opts.diagBowing : 0.60;
    const singlePass = opts.singlePassStroke !== undefined ? opts.singlePassStroke : true;

    const mathRoughBase = {
        stroke: ink.color,
        strokeWidth: 1.55 * (ink.widthScale || 1.0),
        roughness: roughness * 0.52,
        bowing: bowing * 0.55,
        disableMultiStroke: singlePass
    };

    for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;

        try {
        switch (n.type) {
            case 'space': {
                const factor = typeof n.factor === 'number' ? n.factor : 0.22;
                curX += Math.max(-fs * 0.15, fs * factor);
                break;
            }

            case 'text':
            case 'func': {
                const str = String(n.val ?? '');
                const isRelOp = n.type === 'text' && /^[=+\-±∓×÷·⊕⊗→←↔⇒⇔≤≥≠≈≡∈⊂⊆∪∩]$/.test(str);
                if (isRelOp) curX += fs * 0.14;

                // Upright slant adjustment for named functions (sin, cos, log, lim)
                const upright = n.type === 'func' || n.upright;
                const localOpts = upright
                    ? { ...opts, slantAngle: (opts.slantAngle || 0) * 0.25 }
                    : opts;
                const bold = BOLD_STYLES.has(n.fontStyle);

                for (const glyph of Array.from(str)) {
                    const cIdx = counter.count++;
                    if (bold) drawAllographicChar(ctx, glyph, curX + 0.9, y, fs, cIdx, localOpts);
                    curX += drawAllographicChar(ctx, glyph, curX, y, fs, cIdx, localOpts);
                }

                if (isRelOp) curX += fs * 0.14;
                if (n.type === 'func') curX += fs * 0.16;
                break;
            }

            case 'group': {
                curX = renderMathAST(ctx, rc, n.body, curX, y, fs, counter, opts);
                break;
            }

            case 'sup': {
                curX = renderMathAST(ctx, rc, n.body, curX + 1, y - fs * 0.44, fs * 0.68, counter, opts) + 1;
                break;
            }

            case 'sub': {
                curX = renderMathAST(ctx, rc, n.body, curX + 1, y + fs * 0.30, fs * 0.68, counter, opts) + 1;
                break;
            }

            case 'supsub': {
                const baseStartX = curX;
                const baseEndX = renderMathAST(ctx, rc, n.base, baseStartX, y, fs, counter, opts);
                const mBase = measureMathAST(n.base, fs);
                const scriptX = baseEndX + 1;
                let maxEndX = baseEndX;

                if (n.sup) {
                    const supY = y - Math.max(fs * 0.42, mBase.ascent * 0.55);
                    const endSup = renderMathAST(ctx, rc, n.sup, scriptX, supY, fs * 0.66, counter, opts);
                    maxEndX = Math.max(maxEndX, endSup);
                }
                if (n.sub) {
                    const subY = y + Math.max(fs * 0.28, mBase.descent * 0.65 + 4);
                    const endSub = renderMathAST(ctx, rc, n.sub, scriptX, subY, fs * 0.66, counter, opts);
                    maxEndX = Math.max(maxEndX, endSub);
                }
                curX = maxEndX + 2;
                break;
            }

            case 'accent': {
                const mBody = measureMathAST(n.body, fs);
                const startX = curX;
                const endX = renderMathAST(ctx, rc, n.body, startX, y, fs, counter, opts);
                const w = Math.max(10, endX - startX);
                const topY = y - mBody.ascent - 2;
                const botY = y + mBody.descent + 4;
                const midX = startX + w / 2;
                const seed = counter.count++;

                if (n.kind === 'overline' || n.kind === 'bar') {
                    rc.line(startX - 1, topY, endX + 1, topY, { ...mathRoughBase, seed });
                } else if (n.kind === 'underline') {
                    rc.line(startX - 1, botY, endX + 1, botY, { ...mathRoughBase, seed });
                } else if (n.kind === 'vec') {
                    rc.line(startX, topY, endX + 2, topY, { ...mathRoughBase, seed });
                    rc.linearPath([
                        [endX - 4, topY - 3.5],
                        [endX + 2, topY],
                        [endX - 4, topY + 3.5]
                    ], { ...mathRoughBase, seed: counter.count++ });
                } else if (n.kind === 'hat' || n.kind === 'widehat') {
                    const span = n.kind === 'widehat' ? Math.min(w * 0.48, 22) : Math.min(w * 0.42, 9);
                    rc.linearPath([
                        [midX - span, topY + 3],
                        [midX, topY - 3],
                        [midX + span, topY + 3]
                    ], { ...mathRoughBase, seed });
                } else if (n.kind === 'tilde' || n.kind === 'widetilde') {
                    const span = Math.min(w * 0.45, 14);
                    rc.curve([
                        [midX - span, topY + 2],
                        [midX - span * 0.35, topY - 3],
                        [midX + span * 0.35, topY + 3],
                        [midX + span, topY - 2]
                    ], { ...mathRoughBase, seed });
                } else if (n.kind === 'check') {
                    const span = Math.min(w * 0.42, 9);
                    rc.linearPath([[midX - span, topY - 2], [midX, topY + 3], [midX + span, topY - 2]], { ...mathRoughBase, seed });
                } else if (n.kind === 'acute') {
                    rc.line(midX - 2, topY + 2, midX + 3, topY - 3, { ...mathRoughBase, seed });
                } else if (n.kind === 'grave') {
                    rc.line(midX + 2, topY + 2, midX - 3, topY - 3, { ...mathRoughBase, seed });
                } else if (n.kind === 'breve') {
                    const span = Math.min(w * 0.4, 8);
                    rc.curve([[midX - span, topY - 2], [midX - span * 0.4, topY + 3], [midX + span * 0.4, topY + 3], [midX + span, topY - 2]], { ...mathRoughBase, seed });
                } else if (n.kind === 'ring') {
                    rc.circle(midX, topY, 5, { ...mathRoughBase, seed });
                } else if (n.kind === 'lvec') {
                    rc.line(startX - 2, topY, endX, topY, { ...mathRoughBase, seed });
                    rc.linearPath([[startX + 4, topY - 3.5], [startX - 2, topY], [startX + 4, topY + 3.5]], { ...mathRoughBase, seed: counter.count++ });
                } else if (n.kind === 'dot') {
                    rc.circle(midX, topY, 2.5, { ...mathRoughBase, fill: ink.color, fillStyle: 'solid', seed });
                } else if (n.kind === 'ddot') {
                    rc.circle(midX - 3.5, topY, 2.5, { ...mathRoughBase, fill: ink.color, fillStyle: 'solid', seed });
                    rc.circle(midX + 3.5, topY, 2.5, { ...mathRoughBase, fill: ink.color, fillStyle: 'solid', seed: counter.count++ });
                } else if (n.kind === 'underbrace') {
                    drawHorizontalBrace(rc, startX, botY + 2, w, false, mathRoughBase, seed);
                    if (n.note) {
                        const mNote = measureMathAST(n.note, fs * 0.65);
                        renderMathAST(ctx, rc, n.note, midX - mNote.width / 2, botY + 18, fs * 0.65, counter, opts);
                    }
                } else if (n.kind === 'overbrace') {
                    drawHorizontalBrace(rc, startX, topY - 2, w, true, mathRoughBase, seed);
                    if (n.note) {
                        const mNote = measureMathAST(n.note, fs * 0.65);
                        renderMathAST(ctx, rc, n.note, midX - mNote.width / 2, topY - 11, fs * 0.65, counter, opts);
                    }
                }
                curX = endX + 3;
                break;
            }

            case 'frac':
            case 'binom': {
                const childScale = n.small ? 0.70 : (n.display ? 0.90 : 0.82);
                const childFs = fs * childScale;
                const mNum = measureMathAST(n.num, childFs);
                const mDen = measureMathAST(n.den, childFs);
                const innerW = Math.max(mNum.width, mDen.width) + 10;
                const axisY = y - fs * 0.25;

                if (n.type === 'binom') {
                    const topY = axisY - mNum.height - 4;
                    const botY = axisY + mDen.height + 6;
                    const leftW = drawStretchyDelimiter(rc, '(', curX, topY, botY, mathRoughBase, counter.count++);
                    const contentX = curX + leftW;
                    renderMathAST(ctx, rc, n.num, contentX + (innerW - mNum.width) / 2, axisY - mNum.descent - 4, childFs, counter, opts);
                    renderMathAST(ctx, rc, n.den, contentX + (innerW - mDen.width) / 2, axisY + mDen.ascent + 5, childFs, counter, opts);
                    const rightW = drawStretchyDelimiter(rc, ')', contentX + innerW, topY, botY, mathRoughBase, counter.count++);
                    curX = contentX + innerW + rightW + 4;
                } else {
                    const numX = curX + (innerW - mNum.width) / 2;
                    renderMathAST(ctx, rc, n.num, numX, axisY - mNum.descent - 5, childFs, counter, opts);

                    rc.line(curX + 1, axisY, curX + innerW - 1, axisY, {
                        ...mathRoughBase,
                        strokeWidth: 1.65 * (ink.widthScale || 1.0),
                        seed: counter.count++
                    });

                    const denX = curX + (innerW - mDen.width) / 2;
                    renderMathAST(ctx, rc, n.den, denX, axisY + mDen.ascent + 6, childFs, counter, opts);
                    curX += innerW + 6;
                }
                break;
            }

            case 'sqrt': {
                const mBody = measureMathAST(n.body, fs * 0.92);
                const mIdx = n.index ? measureMathAST(n.index, fs * 0.56) : { width: 0, height: 0 };
                const hookW = Math.max(14, mIdx.width + 8);
                const topY = y - mBody.ascent - 4;
                const botY = y + mBody.descent * 0.55;

                if (n.index) {
                    renderMathAST(ctx, rc, n.index, curX + 1, y - fs * 0.42, fs * 0.56, counter, opts);
                }

                rc.linearPath([
                    [curX + hookW - 12, y - fs * 0.24],
                    [curX + hookW - 8, y - fs * 0.32],
                    [curX + hookW - 4, botY],
                    [curX + hookW, topY],
                    [curX + hookW + mBody.width + 6, topY],
                    [curX + hookW + mBody.width + 6, topY + 4]
                ], {
                    ...mathRoughBase,
                    seed: counter.count++
                });

                renderMathAST(ctx, rc, n.body, curX + hookW + 2, y, fs * 0.92, counter, opts);
                curX += hookW + mBody.width + 10;
                break;
            }

            case 'bigop': {
                const mSub = n.sub ? measureMathAST(n.sub, fs * 0.62) : { width: 0, height: 0, ascent: 0, descent: 0 };
                const mSup = n.sup ? measureMathAST(n.sup, fs * 0.62) : { width: 0, height: 0, ascent: 0, descent: 0 };
                const topY = y - fs * 0.88;
                const botY = y + fs * 0.38;
                const midY = (topY + botY) / 2;

                if (n.op === 'int' || n.op === 'oint' || n.op === 'iint' || n.op === 'iiint') {
                    const count = n.op === 'iiint' ? 3 : (n.op === 'iint' ? 2 : 1);
                    const opW = fs * (0.72 + (count - 1) * 0.30);

                    for (let k = 0; k < count; k++) {
                        const ox = curX + k * (fs * 0.28);
                        rc.curve([
                            [ox + fs * 0.58, topY + 4],
                            [ox + fs * 0.42, topY - 4],
                            [ox + fs * 0.30, midY],
                            [ox + fs * 0.20, botY + 4],
                            [ox + fs * 0.05, botY - 2]
                        ], {
                            ...mathRoughBase,
                            strokeWidth: 1.80 * (ink.widthScale || 1.0),
                            seed: counter.count++
                        });
                    }

                    if (n.op === 'oint') {
                        rc.ellipse(curX + fs * 0.31, midY, fs * 0.38, fs * 0.32, {
                            ...mathRoughBase,
                            seed: counter.count++
                        });
                    }

                    let limitAdv = opW;
                    if (n.sup) {
                        const supEnd = renderMathAST(ctx, rc, n.sup, curX + opW * 0.82, topY + 4, fs * 0.62, counter, opts);
                        limitAdv = Math.max(limitAdv, supEnd - curX);
                    }
                    if (n.sub) {
                        const subEnd = renderMathAST(ctx, rc, n.sub, curX + opW * 0.65, botY + 8, fs * 0.62, counter, opts);
                        limitAdv = Math.max(limitAdv, subEnd - curX);
                    }
                    curX += limitAdv + 6;
                } else if (n.op === 'sum' || n.op === 'prod' || n.op === 'coprod' || SYMBOL_BIGOPS.has(n.op)) {
                    const opW = fs * 0.92;
                    const blockW = Math.max(opW, mSub.width, mSup.width);
                    const symX = curX + (blockW - opW) / 2;

                    if (n.op === 'sum') {
                        rc.linearPath([
                            [symX + opW * 0.85, topY + 3],
                            [symX + opW * 0.85, topY],
                            [symX + opW * 0.15, topY],
                            [symX + opW * 0.55, midY],
                            [symX + opW * 0.15, botY],
                            [symX + opW * 0.85, botY],
                            [symX + opW * 0.85, botY - 3]
                        ], { ...mathRoughBase, strokeWidth: 1.72 * (ink.widthScale || 1.0), seed: counter.count++ });
                    } else if (n.op === 'prod' || n.op === 'coprod') {
                        const barY = n.op === 'coprod' ? botY : topY;
                        rc.line(symX + opW * 0.10, barY, symX + opW * 0.90, barY, { ...mathRoughBase, strokeWidth: 1.75, seed: counter.count++ });
                        rc.line(symX + opW * 0.28, topY, symX + opW * 0.28, botY, { ...mathRoughBase, strokeWidth: 1.70, seed: counter.count++ });
                        rc.line(symX + opW * 0.72, topY, symX + opW * 0.72, botY, { ...mathRoughBase, strokeWidth: 1.70, seed: counter.count++ });
                    } else {
                        // Set union/intersection/oplus big operator
                        renderMathAST(ctx, rc, [{ type: 'text', val: n.symbol }], symX + opW * 0.18, y + fs * 0.08, fs * 1.25, counter, opts);
                    }

                    if (n.sup) {
                        renderMathAST(ctx, rc, n.sup, curX + (blockW - mSup.width) / 2, topY - mSup.descent - 4, fs * 0.62, counter, opts);
                    }
                    if (n.sub) {
                        renderMathAST(ctx, rc, n.sub, curX + (blockW - mSub.width) / 2, botY + mSub.ascent + 4, fs * 0.62, counter, opts);
                    }
                    curX += blockW + 8;
                } else {
                    // \lim, \max, \min, \sup, \inf with centered subscript underneath
                    const labelStr = String(n.symbol || 'lim');
                    const opW = labelStr.length * fs * 0.46;
                    const blockW = Math.max(opW, mSub.width);
                    const lblX = curX + (blockW - opW) / 2;
                    renderMathAST(ctx, rc, [{ type: 'func', val: labelStr }], lblX, y, fs, counter, opts);

                    if (n.sub) {
                        renderMathAST(ctx, rc, n.sub, curX + (blockW - mSub.width) / 2, y + mSub.ascent + 5, fs * 0.62, counter, opts);
                    }
                    curX += blockW + 7;
                }
                break;
            }

            case 'delim': {
                const mBody = measureMathAST(n.body, fs);
                const axisY = y - fs * 0.25;
                const halfSpan = Math.max(mBody.ascent - fs * 0.25, mBody.descent + fs * 0.25, fs * 0.55);
                const topY = axisY - halfSpan - 2;
                const botY = axisY + halfSpan + 2;

                const leftAdv = drawStretchyDelimiter(rc, n.left, curX, topY, botY, mathRoughBase, counter.count++);
                curX += leftAdv;
                curX = renderMathAST(ctx, rc, n.body, curX, y, fs, counter, opts);
                const rightAdv = drawStretchyDelimiter(rc, n.right, curX + 1, topY, botY, mathRoughBase, counter.count++);
                curX += rightAdv + 3;
                break;
            }

            case 'matrix': {
                const lay = layoutMatrix(n, fs);
                const { rows, rowCount, colCount, cellFs, colWidths, rowMetrics, colAligns, colGaps, totalH } = lay;
                const axisY = y - fs * 0.25;
                const topMatrixY = axisY - totalH / 2;
                const botMatrixY = topMatrixY + totalH;

                const bracketLeftMap = {
                    square: '[', paren: '(', pipe: '|', doublepipe: '‖', brace: '{', cases: '{', none: '.', rcases: '.'
                };
                const bracketRightMap = {
                    square: ']', paren: ')', pipe: '|', doublepipe: '‖', brace: '}', cases: '.', none: '.', rcases: '}'
                };
                const leftDelim = bracketLeftMap[n.bracket] || '.';
                const rightDelim = bracketRightMap[n.bracket] || '.';

                if (leftDelim !== '.') {
                    curX += drawStretchyDelimiter(rc, leftDelim, curX, topMatrixY, botMatrixY, mathRoughBase, counter.count++) + 3;
                }

                let cellX = curX + 2;
                for (let c = 0; c < colCount; c++) {
                    let curRowTop = topMatrixY;
                    for (let r = 0; r < rowCount; r++) {
                        const rm = rowMetrics[r];
                        const cellAst = rows[r] && rows[r][c] ? rows[r][c] : [];
                        const mCell = measureMathAST(cellAst, cellFs);
                        const al = colAligns[c];
                        let cx = cellX + (colWidths[c] - mCell.width) / 2;
                        if (al === 'l') cx = cellX;
                        else if (al === 'r') cx = cellX + colWidths[c] - mCell.width;
                        const cy = curRowTop + rm.ascent + (n.small ? 2 : 3);
                        renderMathAST(ctx, rc, cellAst, cx, cy, cellFs, counter, opts);
                        curRowTop += rm.height;
                    }
                    cellX += colWidths[c] + (c < colCount - 1 ? colGaps[c] : 4);
                }

                curX = cellX;
                if (rightDelim !== '.') {
                    curX += drawStretchyDelimiter(rc, rightDelim, curX, topMatrixY, botMatrixY, mathRoughBase, counter.count++);
                }
                curX += 5;
                break;
            }

            case 'boxed': {
                const m = measureMathAST(n.body, fs);
                const boxX = curX + 1;
                const boxW = m.width + 10;
                const topY = y - m.ascent - 4;
                const botY = y + m.descent + 4;
                rc.rectangle(boxX, topY, boxW, botY - topY, { ...mathRoughBase, seed: counter.count++ });
                renderMathAST(ctx, rc, n.body, boxX + 5, y, fs, counter, opts);
                curX += m.width + 12;
                break;
            }

            case 'sdelim': {
                const scale = typeof n.scale === 'number' ? n.scale : 1;
                const h = fs * scale;
                const axisY = y - fs * 0.25;
                const topY = axisY - h / 2 - 1;
                const botY = axisY + h / 2 + 1;
                const adv = drawStretchyDelimiter(rc, n.delim, curX, topY, botY, mathRoughBase, counter.count++);
                curX += Math.max(adv, n.delim === '‖' ? 11 : 9) ;
                break;
            }

            case 'arrow': {
                const g = arrowMetrics(n, fs);
                const axisY = y - fs * 0.25;
                const x0 = curX + 5;
                const x1 = x0 + g.len;
                const st = { ...mathRoughBase, strokeWidth: 1.65 * (ink.widthScale || 1.0) };
                const head = (tipX, tipY, dirSign, half) => {
                    const hx = 5.5 * dirSign;
                    const pts = half === 'up'
                        ? [[tipX - hx, tipY - 4.5], [tipX, tipY]]
                        : (half === 'down' ? [[tipX - hx, tipY + 4.5], [tipX, tipY]] : [[tipX - hx, tipY - 4.5], [tipX, tipY], [tipX - hx, tipY + 4.5]]);
                    rc.linearPath(pts, { ...st, seed: counter.count++ });
                };
                if (n.dir === 'harpoons') {
                    const gap = 3.2;
                    const upY = axisY - gap;
                    const dnY = axisY + gap;
                    rc.line(x0, upY, x1, upY, { ...st, seed: counter.count++ });
                    rc.line(x0, dnY, x1, dnY, { ...st, seed: counter.count++ });
                    if (n.flip) {
                        head(x0, upY, -1, 'up');
                        head(x1, dnY, 1, 'down');
                    } else {
                        head(x1, upY, 1, 'up');
                        head(x0, dnY, -1, 'down');
                    }
                } else if (n.double) {
                    const gap = 2.6;
                    rc.line(x0 + (n.dir === 'right' || n.dir === 'both' ? 0 : 2), axisY - gap, x1 - (n.dir === 'left' || n.dir === 'both' ? 0 : 2), axisY - gap, { ...st, seed: counter.count++ });
                    rc.line(x0 + (n.dir === 'right' || n.dir === 'both' ? 0 : 2), axisY + gap, x1 - (n.dir === 'left' || n.dir === 'both' ? 0 : 2), axisY + gap, { ...st, seed: counter.count++ });
                    if (n.dir === 'right' || n.dir === 'both') head(x1, axisY, 1);
                    if (n.dir === 'left' || n.dir === 'both') head(x0, axisY, -1);
                } else {
                    rc.line(x0, axisY, x1, axisY, { ...st, seed: counter.count++ });
                    if (n.dir === 'right' || n.dir === 'both') head(x1, axisY, 1);
                    if (n.dir === 'left' || n.dir === 'both') head(x0, axisY, -1);
                    if (n.hook) {
                        const hookX = n.dir === 'left' ? x1 : x0;
                        const sgn = n.dir === 'left' ? 1 : -1;
                        rc.curve([[hookX, axisY], [hookX + sgn * 4, axisY], [hookX + sgn * 4, axisY - 4.5], [hookX, axisY - 4.5]], { ...st, seed: counter.count++ });
                    }
                    if (n.tail) {
                        rc.line(x0, axisY - 4, x0, axisY + 4, { ...st, seed: counter.count++ });
                    }
                }
                if (n.above) {
                    const lx = x0 + (g.len - g.mAbove.width) / 2;
                    renderMathAST(ctx, rc, n.above, lx, axisY - 6 - g.mAbove.descent - (n.dir === 'harpoons' ? 3 : 0), g.labelFs, counter, opts);
                }
                if (n.below) {
                    const lx = x0 + (g.len - g.mBelow.width) / 2;
                    renderMathAST(ctx, rc, n.below, lx, axisY + 7 + g.mBelow.ascent + (n.dir === 'harpoons' ? 3 : 0), g.labelFs, counter, opts);
                }
                curX += g.w;
                break;
            }

            case 'stack': {
                const mBase = measureMathAST(n.base, fs);
                const mOver = n.over ? measureMathAST(n.over, fs * 0.62) : null;
                const mUnder = n.under ? measureMathAST(n.under, fs * 0.62) : null;
                const w = Math.max(mBase.width, mOver ? mOver.width : 0, mUnder ? mUnder.width : 0);
                renderMathAST(ctx, rc, n.base, curX + (w - mBase.width) / 2, y, fs, counter, opts);
                if (mOver) renderMathAST(ctx, rc, n.over, curX + (w - mOver.width) / 2, y - mBase.ascent - 3 - mOver.descent, fs * 0.62, counter, opts);
                if (mUnder) renderMathAST(ctx, rc, n.under, curX + (w - mUnder.width) / 2, y + mBase.descent + 3 + mUnder.ascent, fs * 0.62, counter, opts);
                curX += w + 3;
                break;
            }

            case 'strike': {
                const m = measureMathAST(n.body, fs);
                const startX = curX;
                const endX = renderMathAST(ctx, rc, n.body, startX, y, fs, counter, opts);
                const w = Math.max(6, endX - startX);
                const topY = y - m.ascent + 2;
                const botY = y + m.descent - 2;
                const midY = y - fs * 0.25;
                const st = { ...mathRoughBase, strokeWidth: 1.4 * (ink.widthScale || 1.0) };
                if (n.kind === 'slash') {
                    const cx = startX + Math.min(w, fs * 0.5) / 2;
                    rc.line(cx - 4, midY + fs * 0.42, cx + 5, midY - fs * 0.42, { ...st, seed: counter.count++ });
                } else if (n.kind === 'strike') {
                    rc.line(startX - 1, midY, endX + 1, midY, { ...st, seed: counter.count++ });
                } else {
                    if (n.kind !== 'bcancel') rc.line(startX, botY, endX, topY, { ...st, seed: counter.count++ });
                    if (n.kind === 'bcancel' || n.kind === 'xcancel') rc.line(startX, topY, endX, botY, { ...st, seed: counter.count++ });
                }
                curX = endX + 2;
                break;
            }

            case 'phantom': {
                const m = measureMathAST(n.body, fs);
                if (n.mode !== 'v') curX += m.width;
                break;
            }

            default:
                if (typeof n.val === 'string' && n.val) {
                    curX = renderMathAST(ctx, rc, [{ type: 'text', val: n.val }], curX, y, fs, counter, opts);
                }
                break;
        }
        } catch (err) {
            try { console.warn('[math] render failed for node', n && n.type, err && err.message); } catch (_) { /* ignore */ }
            try { curX += measureMathAST([n], fs).width; } catch (_) { curX += fs * 0.5; }
        }
    }

    return curX;
}

export default renderMathAST;
