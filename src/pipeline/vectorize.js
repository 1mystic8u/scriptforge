/**
 * Image Tracer glue (browser side). Pure algorithms live in ./tracer.js; the text encoding in ./traceCodec.js.
 * - loadImageFile / readClipboardImage: File/Blob -> RGBA (everything stays local, no network)
 * - runTrace: module Worker with a synchronous fallback, progress callback, cancellation by id
 * - handleImageDiagramUpload: legacy `#diagramUpload` entry point (traces and inserts an encoded diagram)
 */
import * as stateMod from '../core/state.js';
import { traceImage, simplifyPolylineRDP, zhangSuenThinning } from './tracer.js';
import { makeTraceTag } from './traceCodec.js';

export { simplifyPolylineRDP, zhangSuenThinning };

const MAX_FILE_BYTES = 40 * 1024 * 1024;
const MAX_PIXELS = 60e6;

/** Decode an image File/Blob into RGBA at <= maxSide on the long edge. Rejects with an Error. */
export async function loadImageFile(file, maxSide = 900) {
    if (!file) throw new Error('No image selected.');
    if (file.size > MAX_FILE_BYTES) throw new Error('Image is too large (limit 40 MB).');
    if (file.type && !/^image\//i.test(file.type)) throw new Error('That file is not an image.');
    let bitmap = null;
    let imgEl = null;
    let url = '';
    let w, h;
    try {
        if (typeof createImageBitmap === 'function') {
            bitmap = await createImageBitmap(file);
            w = bitmap.width; h = bitmap.height;
        } else {
            url = URL.createObjectURL(file);
            imgEl = await new Promise((res, rej) => {
                const im = new Image();
                im.onload = () => res(im);
                im.onerror = () => rej(new Error('Could not decode this image.'));
                im.src = url;
            });
            w = imgEl.naturalWidth; h = imgEl.naturalHeight;
        }
    } catch (e) {
        if (url) URL.revokeObjectURL(url);
        throw new Error('Could not decode this image (unsupported or corrupt).');
    }
    try {
        if (!(w > 0 && h > 0) || w * h > MAX_PIXELS) throw new Error('Image dimensions are not supported.');
        const s = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, cw, ch);
        g.imageSmoothingQuality = 'high';
        g.drawImage(bitmap || imgEl, 0, 0, cw, ch);
        const id = g.getImageData(0, 0, cw, ch);
        return { data: id.data, width: cw, height: ch, name: file.name || 'image' };
    } finally {
        if (bitmap && bitmap.close) bitmap.close();
        if (url) URL.revokeObjectURL(url);
    }
}

let worker = null;
let workerBroken = typeof Worker === 'undefined';
let seq = 0;
const pending = new Map();

function ensureWorker() {
    if (workerBroken) return null;
    if (worker) return worker;
    try {
        worker = new Worker(new URL('./traceWorker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => {
            const m = e.data || {};
            const p = pending.get(m.id);
            if (!p) return;
            if (m.type === 'progress') { if (p.onProgress) p.onProgress(m.label, m.f); return; }
            pending.delete(m.id);
            if (m.type === 'done') p.resolve(m.result); else p.reject(new Error(m.message || 'Trace failed'));
        };
        worker.onerror = () => {
            workerBroken = true;
            try { worker.terminate(); } catch { /* ignore */ }
            worker = null;
            // re-run anything in flight synchronously
            for (const [id, p] of pending) { pending.delete(id); p.fallback(); }
        };
    } catch {
        workerBroken = true;
        worker = null;
    }
    return worker;
}

/**
 * Trace `img` ({data,width,height}). Returns { promise, cancel }. Newer calls supersede cancelled ones
 * (a cancelled promise resolves with null).
 */
export function runTrace(img, options, onProgress) {
    const id = ++seq;
    let cancelled = false;
    const promise = new Promise((resolve, reject) => {
        const finish = (r) => resolve(cancelled ? null : r);
        const sync = () => {
            setTimeout(() => {
                if (cancelled) return resolve(null);
                try { finish(traceImage(img, options, onProgress)); } catch (e) { reject(e); }
            }, 20);
        };
        const w = ensureWorker();
        if (!w) return sync();
        pending.set(id, { resolve: finish, reject, onProgress: (l, f) => { if (!cancelled && onProgress) onProgress(l, f); }, fallback: sync });
        try {
            // copy: the main thread keeps its pixels for re-tracing with other settings
            w.postMessage({ id, img: { data: img.data.slice ? img.data.slice() : img.data, width: img.width, height: img.height }, options });
        } catch {
            pending.delete(id);
            sync();
        }
    });
    return { promise, cancel: () => { cancelled = true; pending.delete(id); } };
}

/** Legacy entry for `#diagramUpload`: trace with defaults and insert an encoded, reload-safe diagram line. */
export async function handleImageDiagramUpload(event, onCompleteCallback) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById('uploadedDiagramStatus');
    const nameEl = document.getElementById('uploadedDiagramName');
    try {
        const img = await loadImageFile(file);
        const result = await runTrace(img, {}).promise;
        const strokes = result ? result.strokes.filter((s) => !s.fill) : [];
        const contours = strokes.map((s) => s.pts);
        const stateObj = stateMod.state || stateMod.default || stateMod;
        if (stateObj) { stateObj.customContours = contours; stateObj.customDiagramContours = contours; }
        if (statusEl) statusEl.classList.remove('hidden');
        if (nameEl) nameEl.textContent = contours.length
            ? `Traced ${contours.length} strokes from "${file.name}"`
            : 'No clear strokes found. Try a higher-contrast drawing.';
        const editor = document.getElementById('docInput');
        if (editor && result && result.strokes.length) {
            const tag = makeTraceTag(result, `Traced: ${file.name}`);
            if (tag) {
                editor.value += `\n\n${tag}\n`;
                editor.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }
        if (typeof onCompleteCallback === 'function') onCompleteCallback(contours, file);
    } catch (err) {
        if (nameEl) nameEl.textContent = String(err.message || err);
        console.warn('[ScriptForge] trace upload failed:', err);
    }
}

export const vectorizeImage = handleImageDiagramUpload;
export default handleImageDiagramUpload;
