/**
 * Image Tracer core: pure, DOM-free functions (runs in Node, a module Worker, or the main thread).
 *
 *   RGBA pixels -> downscale -> luma -> auto-levels -> background flatten -> denoise
 *     -> line art: Sauvola threshold -> speck removal -> (optional fill cores) -> Zhang-Suen thinning
 *     -> photo   : Gaussian -> Sobel -> non-max suppression -> hysteresis
 *     -> graph walk (endpoints / junctions / loops) -> spur prune -> smooth -> RDP -> point budget
 *     -> nearest-neighbour pen ordering
 *
 * Output coordinates are integers in the working grid (`width` x `height`).
 */

/* ------------------------------------------------------------------ geometry */

/** Ramer-Douglas-Peucker polyline simplification (iterative, no recursion limits). */
export function simplifyPolylineRDP(pts, epsilon = 1.6) {
    if (!Array.isArray(pts) || pts.length <= 2) return pts;
    const n = pts.length;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
        const [a, b] = stack.pop();
        if (b <= a + 1) continue;
        const x1 = pts[a][0], y1 = pts[a][1];
        const dx = pts[b][0] - x1, dy = pts[b][1] - y1;
        const lenSq = dx * dx + dy * dy;
        let maxD = -1, idx = -1;
        for (let i = a + 1; i < b; i++) {
            const px = pts[i][0], py = pts[i][1];
            let d;
            if (lenSq === 0) d = Math.hypot(px - x1, py - y1);
            else {
                const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
                d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
            }
            if (d > maxD) { maxD = d; idx = i; }
        }
        if (maxD > epsilon && idx > 0) {
            keep[idx] = 1;
            stack.push([a, idx], [idx, b]);
        }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
    return out;
}

/** Zhang-Suen thinning on a 0/1 Uint8Array (in place). Border pixels are cleared first. */
export function zhangSuenThinning(bin, W, H, maxIterations = 80) {
    for (let x = 0; x < W; x++) { bin[x] = 0; bin[(H - 1) * W + x] = 0; }
    for (let y = 0; y < H; y++) { bin[y * W] = 0; bin[y * W + W - 1] = 0; }
    const toClear = new Int32Array(W * H);
    for (let iter = 0; iter < maxIterations; iter++) {
        let changed = false;
        for (let step = 0; step < 2; step++) {
            let cnt = 0;
            for (let y = 1; y < H - 1; y++) {
                const row = y * W;
                for (let x = 1; x < W - 1; x++) {
                    const i = row + x;
                    if (!bin[i]) continue;
                    const p2 = bin[i - W], p3 = bin[i - W + 1], p4 = bin[i + 1], p5 = bin[i + W + 1];
                    const p6 = bin[i + W], p7 = bin[i + W - 1], p8 = bin[i - 1], p9 = bin[i - W - 1];
                    const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
                    if (B < 2 || B > 6) continue;
                    const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) +
                              (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
                    if (A !== 1) continue;
                    const m1 = step === 0 ? p2 * p4 * p6 : p2 * p4 * p8;
                    const m2 = step === 0 ? p4 * p6 * p8 : p2 * p6 * p8;
                    if (m1 === 0 && m2 === 0) toClear[cnt++] = i;
                }
            }
            if (cnt) {
                changed = true;
                for (let k = 0; k < cnt; k++) bin[toClear[k]] = 0;
            }
        }
        if (!changed) break;
    }
    return bin;
}

/* -------------------------------------------------------------- image helpers */

/** Box-average downscale of RGBA to fit `maxSide`. Composites alpha over white. Returns Uint8 luma. */
export function toLumaDownscaled(img, maxSide = 760) {
    const sw = Math.max(1, img.width | 0), sh = Math.max(1, img.height | 0);
    const src = img.data;
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
    const luma = new Float32Array(w * h);
    const sumW = new Float32Array(w * h);
    const fx = w / sw, fy = h / sh;
    for (let y = 0; y < sh; y++) {
        const dy = Math.min(h - 1, (y * fy) | 0);
        for (let x = 0; x < sw; x++) {
            const dx = Math.min(w - 1, (x * fx) | 0);
            const i = (y * sw + x) * 4;
            const a = (src[i + 3] === undefined ? 255 : src[i + 3]) / 255;
            const l = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
            const v = l * a + 255 * (1 - a);
            luma[dy * w + dx] += v;
            sumW[dy * w + dx] += 1;
        }
    }
    for (let i = 0; i < luma.length; i++) luma[i] = sumW[i] ? luma[i] / sumW[i] : 255;
    return { luma, w, h };
}

/** Stretch the 1st..99th percentile to 0..255. */
export function autoLevels(luma) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < luma.length; i++) hist[Math.max(0, Math.min(255, luma[i] | 0))]++;
    const n = luma.length;
    let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.01) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.01) { hi = v; break; } }
    if (hi - lo < 70) return luma; // flat image: do not amplify noise
    const k = 255 / (hi - lo);
    for (let i = 0; i < luma.length; i++) luma[i] = Math.max(0, Math.min(255, (luma[i] - lo) * k));
    return luma;
}

function boxBlurH(src, dst, w, h, r) {
    const win = 2 * r + 1;
    for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[row + Math.min(w - 1, Math.max(0, k))];
        for (let x = 0; x < w; x++) {
            dst[row + x] = sum / win;
            sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
        }
    }
}
function boxBlurV(src, dst, w, h, r) {
    const win = 2 * r + 1;
    for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[Math.min(h - 1, Math.max(0, k)) * w + x];
        for (let y = 0; y < h; y++) {
            dst[y * w + x] = sum / win;
            sum += src[Math.min(h - 1, y + r + 1) * w + x] - src[Math.max(0, y - r) * w + x];
        }
    }
}

/** Separable box blur, `passes` times (3 passes approximates a Gaussian). */
export function boxBlur(src, w, h, r, passes = 1) {
    if (r < 1) return Float32Array.from(src);
    let a = Float32Array.from(src);
    let b = new Float32Array(a.length);
    for (let p = 0; p < passes; p++) {
        boxBlurH(a, b, w, h, r);
        boxBlurV(b, a, w, h, r);
    }
    return a;
}

function maxFilter(src, w, h, r) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let m = 0;
            const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
            for (let k = a; k <= b; k++) { const v = src[y * w + k]; if (v > m) m = v; }
            tmp[y * w + x] = m;
        }
    }
    for (let y = 0; y < h; y++) {
        const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
        for (let x = 0; x < w; x++) {
            let m = 0;
            for (let k = a; k <= b; k++) { const v = tmp[k * w + x]; if (v > m) m = v; }
            out[y * w + x] = m;
        }
    }
    return out;
}

/** Divide by a smooth estimate of the paper colour: removes shadows / uneven lighting. */
export function flattenBackground(luma, w, h) {
    const side = Math.max(w, h);
    const r1 = Math.max(3, Math.min(14, Math.round(side / 55)));
    const rb = Math.max(8, Math.round(side / 14));
    const bg = boxBlur(maxFilter(luma, w, h, r1), w, h, rb, 2);
    for (let i = 0; i < luma.length; i++) {
        const b = Math.max(40, bg[i]);
        luma[i] = Math.max(0, Math.min(255, (luma[i] / b) * 255));
    }
    return luma;
}

function median3(src, w, h) {
    const out = Float32Array.from(src);
    const v = new Float32Array(9);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            let n = 0;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v[n++] = src[(y + dy) * w + x + dx];
            // partial insertion sort to the median
            for (let i = 1; i < 9; i++) { const t = v[i]; let j = i - 1; while (j >= 0 && v[j] > t) { v[j + 1] = v[j]; j--; } v[j + 1] = t; }
            out[y * w + x] = v[4];
        }
    }
    return out;
}

export function otsu(luma) {
    const hist = new Float64Array(256);
    for (let i = 0; i < luma.length; i++) hist[Math.max(0, Math.min(255, luma[i] | 0))]++;
    const total = luma.length;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let wB = 0, sumB = 0, best = 0, thr = 128;
    for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (!wB) continue;
        const wF = total - wB;
        if (!wF) break;
        sumB += t * hist[t];
        const mB = sumB / wB, mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > best) { best = between; thr = t; }
    }
    return thr;
}

/** Mode guess from a normalised luma image. Returns { mode, midFrac, edgeDensity }. */
export function detectMode(luma, w, h) {
    let mid = 0, dark = 0;
    for (let i = 0; i < luma.length; i++) {
        const v = luma[i];
        if (v > 55 && v < 195) mid++;
        if (v < 140) dark++;
    }
    const n = luma.length || 1;
    const midFrac = mid / n;
    let edges = 0;
    for (let y = 1; y < h; y += 2) {
        for (let x = 1; x < w; x += 2) {
            const i = y * w + x;
            if (Math.abs(luma[i] - luma[i - 1]) + Math.abs(luma[i] - luma[i - w]) > 60) edges++;
        }
    }
    const edgeDensity = edges / (n / 4);
    const darkFrac = dark / n;
    const mode = midFrac < 0.14 && darkFrac < 0.4 ? 'line' : 'photo';
    return { mode, midFrac, edgeDensity, darkFrac };
}

/* --------------------------------------------------------------- binarisers */

/** Sauvola adaptive threshold with integral images. Returns 0/1 (1 = ink). */
export function sauvola(luma, w, h, win, k, otsuT) {
    const W1 = w + 1;
    const I = new Float64Array(W1 * (h + 1)), I2 = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) {
        let s = 0, s2 = 0;
        for (let x = 0; x < w; x++) {
            const v = luma[y * w + x];
            s += v; s2 += v * v;
            I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + s;
            I2[(y + 1) * W1 + x + 1] = I2[y * W1 + x + 1] + s2;
        }
    }
    const r = win >> 1;
    const out = new Uint8Array(w * h);
    const gate = Math.min(235, otsuT + 12);
    for (let y = 0; y < h; y++) {
        const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
        for (let x = 0; x < w; x++) {
            const v = luma[y * w + x];
            if (v >= gate) continue;
            if (v < otsuT * 0.55) { out[y * w + x] = 1; continue; }
            const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
            const area = (x1 - x0 + 1) * (y1 - y0 + 1);
            const sum = I[(y1 + 1) * W1 + x1 + 1] - I[y0 * W1 + x1 + 1] - I[(y1 + 1) * W1 + x0] + I[y0 * W1 + x0];
            const sum2 = I2[(y1 + 1) * W1 + x1 + 1] - I2[y0 * W1 + x1 + 1] - I2[(y1 + 1) * W1 + x0] + I2[y0 * W1 + x0];
            const mean = sum / area;
            const std = Math.sqrt(Math.max(0, sum2 / area - mean * mean));
            const t = mean * (1 + k * (std / 128 - 1));
            if (v < t) out[y * w + x] = 1;
        }
    }
    return out;
}

/** Remove 8-connected components smaller than `minArea`. Returns kept pixel count. */
export function removeSmallComponents(bin, w, h, minArea) {
    const n = w * h;
    const seen = new Uint8Array(n);
    const stack = new Int32Array(n);
    let kept = 0;
    const comp = [];
    for (let s = 0; s < n; s++) {
        if (!bin[s] || seen[s]) continue;
        let sp = 0, cnt = 0;
        stack[sp++] = s; seen[s] = 1;
        comp.length = 0;
        while (sp) {
            const p = stack[--sp];
            cnt++;
            if (cnt <= minArea) comp.push(p);
            const x = p % w, y = (p / w) | 0;
            for (let dy = -1; dy <= 1; dy++) {
                const ny = y + dy;
                if (ny < 0 || ny >= h) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx;
                    if (nx < 0 || nx >= w || (!dx && !dy)) continue;
                    const q = ny * w + nx;
                    if (bin[q] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
                }
            }
        }
        if (cnt < minArea) {
            // comp holds every pixel (cnt <= minArea)
            for (let i = 0; i < comp.length; i++) bin[comp[i]] = 0;
        } else kept += cnt;
    }
    return kept;
}

function erode(bin, w, h, r) {
    const out = new Uint8Array(bin.length);
    for (let y = r; y < h - r; y++) {
        for (let x = r; x < w - r; x++) {
            let ok = 1;
            for (let dy = -r; dy <= r && ok; dy++) for (let dx = -r; dx <= r; dx++) if (!bin[(y + dy) * w + x + dx]) { ok = 0; break; }
            out[y * w + x] = ok;
        }
    }
    return out;
}
function dilate(bin, w, h, r) {
    const out = new Uint8Array(bin.length);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (!bin[y * w + x]) continue;
            for (let dy = -r; dy <= r; dy++) {
                const ny = y + dy; if (ny < 0 || ny >= h) continue;
                for (let dx = -r; dx <= r; dx++) { const nx = x + dx; if (nx >= 0 && nx < w) out[ny * w + nx] = 1; }
            }
        }
    }
    return out;
}

/** Canny-style edges: Gaussian, Sobel, non-max suppression, hysteresis. Returns 0/1. */
export function cannyEdges(luma, w, h, detail) {
    const g = boxBlur(luma, w, h, 1, 2);
    const mag = new Float32Array(w * h), dir = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const gx = -g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1] + g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1];
            const gy = -g[i - w - 1] - 2 * g[i - w] - g[i - w + 1] + g[i + w - 1] + 2 * g[i + w] + g[i + w + 1];
            mag[i] = Math.hypot(gx, gy);
            let a = Math.atan2(gy, gx) * 180 / Math.PI;
            if (a < 0) a += 180;
            dir[i] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
        }
    }
    const nms = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x, m = mag[i];
            if (!m) continue;
            let a, b;
            switch (dir[i]) {
                case 0: a = mag[i - 1]; b = mag[i + 1]; break;
                case 1: a = mag[i - w + 1]; b = mag[i + w - 1]; break;
                case 2: a = mag[i - w]; b = mag[i + w]; break;
                default: a = mag[i - w - 1]; b = mag[i + w + 1];
            }
            if (m >= a && m >= b) nms[i] = m;
        }
    }
    // percentile thresholds over non-zero NMS magnitudes
    const vals = [];
    for (let i = 0; i < nms.length; i += 1) if (nms[i] > 0) vals.push(nms[i]);
    if (!vals.length) return new Uint8Array(w * h);
    vals.sort((p, q) => p - q);
    const pick = (f) => vals[Math.min(vals.length - 1, Math.floor(vals.length * f))];
    const hi = Math.max(24, pick(0.9 - 0.25 * detail));
    const lo = Math.max(10, hi * 0.4);
    const out = new Uint8Array(w * h);
    const stack = [];
    for (let i = 0; i < nms.length; i++) if (nms[i] >= hi) { out[i] = 1; stack.push(i); }
    while (stack.length) {
        const p = stack.pop();
        const x = p % w, y = (p / w) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
            const q = ny * w + nx;
            if (!out[q] && nms[q] >= lo) { out[q] = 1; stack.push(q); }
        }
    }
    return out;
}

/* ------------------------------------------------------------ skeleton graph */

const NB = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** Walk a 1px skeleton into polylines: endpoints/junction-to-junction edges plus closed loops. */
export function traceSkeleton(bin, w, h, opts = {}) {
    const spur = opts.spurLen ?? 0;
    const type = new Uint8Array(w * h); // 0 none, 1 pixel, 2 node
    const deg = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            if (!bin[i]) continue;
            type[i] = 1;
            let B = 0, groups = 0, prev = bin[i + (NB[7][1] * w + NB[7][0])];
            for (let k = 0; k < 8; k++) {
                const v = bin[i + NB[k][1] * w + NB[k][0]];
                B += v;
                if (v && !prev) groups++;
                prev = v;
            }
            deg[i] = B;
            if (B <= 1 || groups >= 3) type[i] = 2;
        }
    }
    const visited = new Uint8Array(w * h);
    const out = [];
    const nbrs = (i, list) => {
        list.length = 0;
        const x = i % w, y = (i / w) | 0;
        // 4-neighbours first (cleaner staircases)
        for (let k = 0; k < 8; k++) {
            const j = (k % 2 === 0) ? k : -1;
            if (j < 0) continue;
            const q = (y + NB[k][1]) * w + x + NB[k][0];
            if (type[q]) list.push(q);
        }
        for (let k = 1; k < 8; k += 2) {
            const q = (y + NB[k][1]) * w + x + NB[k][0];
            if (type[q]) list.push(q);
        }
        return list;
    };
    const tmp = [];
    const walk = (start, first) => {
        const pts = [[start % w, (start / w) | 0]];
        let prev = start, cur = first;
        let guard = 0;
        while (guard++ < w * h) {
            pts.push([cur % w, (cur / w) | 0]);
            if (type[cur] === 2) return { pts, endNode: cur };
            visited[cur] = 1;
            nbrs(cur, tmp);
            let next = -1;
            for (const q of tmp) {
                if (q === prev) continue;
                if (type[q] === 2 && q !== start) { next = q; break; }
                if (!visited[q] && type[q] === 1) { if (next < 0) next = q; }
            }
            if (next < 0) {
                // closing a loop back onto the start node?
                for (const q of tmp) if (q === start && prev !== start && pts.length > 3) { pts.push([start % w, (start / w) | 0]); return { pts, endNode: start }; }
                return { pts, endNode: -1 };
            }
            prev = cur; cur = next;
        }
        return { pts, endNode: -1 };
    };
    // edges from nodes
    const nodeList = [];
    for (let i = 0; i < type.length; i++) if (type[i] === 2) nodeList.push(i);
    const edgeSeen = new Set();
    const list = [];
    for (const nd of nodeList) {
        nbrs(nd, list);
        for (const q of list.slice()) {
            if (type[q] === 2) continue; // adjacent nodes: ignore, junction cluster
            if (visited[q]) continue;
            const r = walk(nd, q);
            const key = Math.min(nd, r.endNode) + ':' + Math.max(nd, r.endNode) + ':' + r.pts.length;
            if (r.endNode >= 0 && edgeSeen.has(key) && r.endNode !== nd) continue;
            edgeSeen.add(key);
            const isSpur = spur > 0 && r.pts.length < spur &&
                ((deg[nd] <= 1 && r.endNode >= 0 && deg[r.endNode] > 2) || (r.endNode >= 0 && deg[r.endNode] <= 1 && deg[nd] > 2));
            if (isSpur) continue;
            out.push({ pts: r.pts, closed: r.endNode === nd });
        }
    }
    // closed loops without nodes
    for (let i = 0; i < type.length; i++) {
        if (type[i] !== 1 || visited[i]) continue;
        visited[i] = 1;
        nbrs(i, list);
        const first = list.find((q) => !visited[q]);
        if (first === undefined) continue;
        const pts = [[i % w, (i / w) | 0]];
        let prev = i, cur = first, guard = 0;
        while (guard++ < w * h) {
            pts.push([cur % w, (cur / w) | 0]);
            visited[cur] = 1;
            nbrs(cur, tmp);
            let next = -1;
            for (const q of tmp) if (q !== prev && !visited[q]) { next = q; break; }
            if (next < 0) break;
            prev = cur; cur = next;
        }
        // is the last pixel adjacent to the start? then it is a loop
        const last = pts[pts.length - 1];
        const closed = pts.length > 8 && Math.abs(last[0] - pts[0][0]) <= 1 && Math.abs(last[1] - pts[0][1]) <= 1;
        if (closed) pts.push(pts[0].slice());
        out.push({ pts, closed });
    }
    return out;
}

function polyLength(pts) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
}

/** Moving-average smoothing that keeps endpoints (and wraps closed loops). */
function smoothPoints(pts, closed, radius) {
    if (radius < 1 || pts.length < 5) return pts;
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) { out.push(pts[i]); continue; }
        let sx = 0, sy = 0, c = 0;
        for (let k = -radius; k <= radius; k++) {
            let j = i + k;
            if (closed) { j = ((j % (n - 1)) + (n - 1)) % (n - 1); }
            else if (j < 0 || j >= n) continue;
            sx += pts[j][0]; sy += pts[j][1]; c++;
        }
        out.push([sx / c, sy / c]);
    }
    if (closed) out[n - 1] = out[0];
    return out;
}

/**
 * Split a polyline where it turns sharply (corners of boxes, letters) so the later spline does not
 * round or overshoot them. Closed loops with no corner stay closed.
 */
function splitAtCorners(pts, closed, k) {
    const n = pts.length;
    if (n < 2 * k + 3) return [{ pts, closed }];
    const cut = [];
    const ang = (i) => {
        const a = pts[Math.max(0, i - k)], b = pts[i], c = pts[Math.min(n - 1, i + k)];
        const v1x = b[0] - a[0], v1y = b[1] - a[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 < k * 0.7 || l2 < k * 0.7) return 0;
        return Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)))) * 180 / Math.PI;
    };
    for (let i = k; i < n - k; i++) {
        const a = ang(i);
        if (a < 50) continue;
        let best = true;
        for (let j = Math.max(k, i - k); j <= Math.min(n - k - 1, i + k); j++) if (j !== i && ang(j) > a) { best = false; break; }
        if (best && (!cut.length || i - cut[cut.length - 1] > k)) cut.push(i);
    }
    if (!cut.length) return [{ pts, closed }];
    const out = [];
    let start = 0;
    for (const c of cut) { out.push({ pts: pts.slice(start, c + 1), closed: false }); start = c; }
    out.push({ pts: pts.slice(start), closed: false });
    if (closed && out.length > 1) { // join the tail with the head: they share the start corner
        const tail = out.pop();
        out[0] = { pts: tail.pts.concat(out[0].pts.slice(1)), closed: false };
    }
    return out.filter((p) => p.pts.length >= 2);
}

/** After simplification, cut at sharp vertices so spline rendering keeps true corners. */
function splitSharpVertices(pts, closed) {
    const n = pts.length;
    if (n < 3) return [{ pts, closed }];
    const out = [];
    let start = 0;
    for (let i = 1; i < n - 1; i++) {
        const a = pts[i - 1], b = pts[i], c = pts[i + 1];
        const v1x = b[0] - a[0], v1y = b[1] - a[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (!l1 || !l2) continue;
        const cos = (v1x * v2x + v1y * v2y) / (l1 * l2);
        if (cos < 0.5) { out.push({ pts: pts.slice(start, i + 1), closed: false }); start = i; } // > 60 degree turn
    }
    if (!out.length) return [{ pts, closed }];
    out.push({ pts: pts.slice(start), closed: false });
    return out;
}

function countPoints(strokes) { let n = 0; for (const s of strokes) n += s.pts.length; return n; }

/** Greedy nearest-neighbour ordering; strokes may be reversed. Starts top-left. */
export function orderStrokes(strokes) {
    const rest = strokes.slice();
    const out = [];
    let cx = 0, cy = 0;
    const cap = 1500;
    if (rest.length > cap) { // too many for O(n^2): coarse sort by top then left
        rest.sort((a, b) => a.pts[0][1] - b.pts[0][1] || a.pts[0][0] - b.pts[0][0]);
        return rest;
    }
    while (rest.length) {
        let bi = 0, bd = Infinity, brev = false;
        for (let i = 0; i < rest.length; i++) {
            const p = rest[i].pts, a = p[0], b = p[p.length - 1];
            const d1 = (a[0] - cx) ** 2 + (a[1] - cy) ** 2;
            const d2 = rest[i].closed ? Infinity : (b[0] - cx) ** 2 + (b[1] - cy) ** 2;
            if (d1 < bd) { bd = d1; bi = i; brev = false; }
            if (d2 < bd) { bd = d2; bi = i; brev = true; }
        }
        const s = rest.splice(bi, 1)[0];
        if (brev) s.pts = s.pts.slice().reverse();
        out.push(s);
        const e = s.pts[s.pts.length - 1];
        cx = e[0]; cy = e[1];
    }
    return out;
}

/* -------------------------------------------------------------- fill hachure */

/** 45-degree hatch segments clipped to a 0/1 mask. */
function hatchSegments(mask, w, h, spacing) {
    const segs = [];
    // lines x + y = c
    for (let c = 0; c < w + h; c += spacing) {
        let start = null, last = null;
        for (let x = Math.max(0, c - h + 1); x <= Math.min(w - 1, c); x++) {
            const y = c - x;
            if (y < 0 || y >= h) continue;
            if (mask[y * w + x]) { if (!start) start = [x, y]; last = [x, y]; }
            else if (start) {
                if (Math.hypot(last[0] - start[0], last[1] - start[1]) >= 3) segs.push([start, last]);
                start = null;
            }
        }
        if (start && Math.hypot(last[0] - start[0], last[1] - start[1]) >= 3) segs.push([start, last]);
    }
    return segs;
}

/* --------------------------------------------------------------------- main */

export const DEFAULT_OPTIONS = {
    mode: 'auto',      // 'auto' | 'line' | 'photo'
    detail: 0.5,       // 0..1
    smooth: 0.5,       // 0..1
    minLength: 10,     // working-grid px (stroke length below this is dropped)
    invert: false,
    fill: false,
    maxSide: 720,
    maxPoints: 2200
};

function clamp01(v, d) { v = Number(v); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d; }

/**
 * Trace an RGBA image. `img` = { data, width, height }. Never throws: returns an empty result on failure.
 * `onProgress(label, fraction)` is optional.
 */
export function traceImage(img, options = {}, onProgress) {
    const o = { ...DEFAULT_OPTIONS, ...(options || {}) };
    const t0 = Date.now();
    const empty = (w = 1, h = 1, extra = {}) => ({
        width: w, height: h, strokes: [], mode: 'line', stats: { strokes: 0, points: 0, ms: Date.now() - t0, ...extra }
    });
    const prog = (label, f) => { try { if (onProgress) onProgress(label, f); } catch { /* ignore */ } };
    try {
        if (!img || !img.data || !(img.width > 0) || !(img.height > 0)) return empty();
        const detail = clamp01(o.detail, 0.5), smooth = clamp01(o.smooth, 0.5);
        prog('Scaling', 0.04);
        let { luma, w, h } = toLumaDownscaled(img, Math.max(64, Math.min(1400, o.maxSide | 0 || 720)));
        if (w < 8 || h < 8) return empty(w, h);
        const sideScale = Math.max(w, h) / 720; // thresholds are tuned at 720px
        if (o.invert) for (let i = 0; i < luma.length; i++) luma[i] = 255 - luma[i];
        prog('Levels', 0.1);

        let mode = o.mode;
        if (mode !== 'line' && mode !== 'photo') {
            let probe = luma;
            probe = Float32Array.from(luma);
            if (Math.max(w, h) >= 48) flattenBackground(probe, w, h);
            autoLevels(probe);
            mode = detectMode(probe, w, h).mode;
        }

        let bin;
        let fillSegs = [];
        if (mode === 'line') {
            prog('Flattening background', 0.2);
            flattenBackground(luma, w, h);
            autoLevels(luma);
            prog('Denoising', 0.3);
            luma = median3(luma, w, h);
            const t = otsu(luma);
            // too little contrast overall (blank page): nothing to trace
            let minV = 255;
            for (let i = 0; i < luma.length; i += 7) if (luma[i] < minV) minV = luma[i];
            if (minV > 175) return empty(w, h, { blank: true });
            prog('Thresholding', 0.4);
            const win = (Math.max(15, Math.round(Math.max(w, h) / 28)) | 1);
            bin = sauvola(luma, w, h, win, 0.34 - 0.2 * detail, t);
            const minArea = Math.max(3, Math.round((3 + (1 - detail) * 6) * sideScale));
            removeSmallComponents(bin, w, h, minArea);

            if (o.fill) {
                prog('Finding filled regions', 0.5);
                const R = Math.max(3, Math.round(4 * sideScale));
                const core = erode(bin, w, h, R);
                const F = dilate(core, w, h, R);
                for (let i = 0; i < F.length; i++) F[i] = F[i] && bin[i] ? 1 : 0;
                removeSmallComponents(F, w, h, Math.round(R * R * 6));
                let any = 0;
                for (let i = 0; i < F.length; i++) if (F[i]) { any = 1; break; }
                if (any) {
                    const inner = erode(F, w, h, 1);
                    const border = new Uint8Array(F.length);
                    for (let i = 0; i < F.length; i++) border[i] = F[i] && !inner[i] ? 1 : 0;
                    fillSegs = hatchSegments(inner, w, h, Math.max(4, Math.round(5 * sideScale)));
                    const Fd = dilate(F, w, h, 1);
                    for (let i = 0; i < bin.length; i++) bin[i] = bin[i] && !Fd[i] ? 1 : 0;
                    removeSmallComponents(bin, w, h, 4);
                    for (let i = 0; i < bin.length; i++) if (border[i]) bin[i] = 1;
                }
            }
            prog('Thinning strokes', 0.6);
            zhangSuenThinning(bin, w, h, 90);
        } else {
            prog('Denoising', 0.3);
            prog('Finding edges', 0.5);
            autoLevels(luma);
            bin = cannyEdges(luma, w, h, detail);
            removeSmallComponents(bin, w, h, Math.max(4, Math.round((5 + (1 - detail) * 6) * sideScale)));
            zhangSuenThinning(bin, w, h, 4);
        }

        prog('Tracing paths', 0.72);
        const minLen = Math.max(2, (Number(o.minLength) || 10) * sideScale);
        let raw = traceSkeleton(bin, w, h, { spurLen: Math.max(3, Math.round(minLen * 0.35)) });
        raw = raw.filter((s) => polyLength(s.pts) >= minLen);

        prog('Smoothing', 0.85);
        const sRadius = Math.round(smooth * 4);
        const prepared = [];
        for (const s of raw) {
            for (const piece of splitAtCorners(s.pts, s.closed, Math.max(5, Math.round(6 * sideScale)))) {
                if (polyLength(piece.pts) >= Math.min(minLen, 6)) prepared.push({ closed: piece.closed, pts: smoothPoints(piece.pts, piece.closed, sRadius) });
            }
        }
        const baseEps = (0.7 + (1 - detail) * 1.4 + smooth * 0.5) * Math.max(0.7, sideScale);
        const maxPoints = Math.max(60, o.maxPoints | 0 || 2200);
        const fillBudgetSegs = fillSegs.length;
        let eps = baseEps, strokes;
        const simplifyAll = (e) => {
            const res = [];
            for (const s of prepared) {
                const pts = simplifyPolylineRDP(s.pts, e).map((p) => [Math.round(p[0]), Math.round(p[1])]);
                if (pts.length < 2) continue;
                for (const piece of splitSharpVertices(pts, s.closed)) res.push(piece);
            }
            return res;
        };
        strokes = simplifyAll(eps);
        let guard = 0;
        while (countPoints(strokes) + fillBudgetSegs * 2 > maxPoints && guard++ < 14) {
            eps *= 1.35;
            strokes = simplifyAll(eps);
        }
        // still over: keep the longest strokes
        if (countPoints(strokes) + fillBudgetSegs * 2 > maxPoints) {
            strokes.sort((a, b) => polyLength(b.pts) - polyLength(a.pts));
            const kept = [];
            let used = fillBudgetSegs * 2;
            for (const s of strokes) { if (used + s.pts.length > maxPoints) continue; kept.push(s); used += s.pts.length; }
            strokes = kept;
        }
        if (fillSegs.length > Math.max(0, (maxPoints - countPoints(strokes)) / 2)) {
            const keepN = Math.max(0, Math.floor((maxPoints - countPoints(strokes)) / 2));
            const step = fillSegs.length / Math.max(1, keepN);
            fillSegs = keepN ? Array.from({ length: keepN }, (_, i) => fillSegs[Math.floor(i * step)]) : [];
        }
        for (const s of strokes) {
            const a = s.pts[0], b = s.pts[s.pts.length - 1];
            if (s.pts.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 2) { s.pts[s.pts.length - 1] = a.slice(); s.closed = true; }
        }
        prog('Ordering', 0.95);
        strokes = orderStrokes(strokes);
        const fills = fillSegs.map(([a, b]) => ({ pts: [a, b], closed: false, fill: true }));
        const all = strokes.concat(fills);
        const points = countPoints(all);
        prog('Done', 1);
        return { width: w, height: h, strokes: all, mode, stats: { strokes: all.length, points, ms: Date.now() - t0 } };
    } catch (err) {
        if (typeof console !== 'undefined') console.warn('[ScriptForge] trace failed:', err);
        return empty(1, 1, { error: String((err && err.message) || err) });
    }
}
