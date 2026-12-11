/**
 * Image cache for `[DIAGRAM: image | src=...]` blocks.
 *
 *   getImage(src)     -> { status: 'loading' | 'ready' | 'error', img, w, h, tainted }
 *   getImageSize(src) -> { w, h } | null   (null until ready)
 *
 * When an image settles (ready or error) ONE debounced `scriptforge:image-loaded`
 * CustomEvent is dispatched on `window`; src/main.js listens and schedules a render.
 * No imports from ui/* so there is no circular dependency. Node-safe: without a
 * global `Image` every request resolves to status 'error'.
 */

export const IMAGE_LOADED_EVENT = 'scriptforge:image-loaded';

const cache = new Map();
let notifyTimer = null;

function notifyLater() {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    if (notifyTimer) return;
    notifyTimer = setTimeout(() => {
        notifyTimer = null;
        try {
            const Ev = typeof CustomEvent === 'function' ? CustomEvent : null;
            window.dispatchEvent(Ev ? new Ev(IMAGE_LOADED_EVENT) : new Event(IMAGE_LOADED_EVENT));
        } catch (err) {
            console.warn('[ScriptForge] image notify failed:', err);
        }
    }, 60);
}

function resolveUrl(src) {
    try {
        if (typeof document !== 'undefined' && document.baseURI) return new URL(src, document.baseURI).href;
    } catch { /* fall through */ }
    return src;
}

/** True when drawing this image would taint a canvas (cross-origin without CORS). */
function detectTaint(img) {
    try {
        if (typeof document === 'undefined') return false;
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        const cx = c.getContext('2d');
        if (!cx) return false;
        cx.drawImage(img, 0, 0, 1, 1);
        cx.getImageData(0, 0, 1, 1);
        return false;
    } catch {
        return true;
    }
}

export function getImage(src) {
    const key = String(src ?? '').trim();
    let entry = cache.get(key);
    if (entry) return entry;
    entry = { status: 'error', img: null, w: 0, h: 0, tainted: false, src: key };
    cache.set(key, entry);
    if (!key || typeof Image === 'undefined') return entry;

    try {
        const url = resolveUrl(key);
        const img = new Image();
        if (/^https?:/i.test(url) && !/^data:/i.test(key)) img.crossOrigin = 'anonymous';
        entry.status = 'loading';
        entry.img = img;
        img.onload = () => {
            entry.w = img.naturalWidth || img.width || 400;
            entry.h = img.naturalHeight || img.height || 225;
            entry.tainted = detectTaint(img);
            entry.status = 'ready';
            notifyLater();
        };
        img.onerror = () => {
            entry.status = 'error';
            entry.img = null;
            notifyLater();
        };
        img.src = url;
    } catch (err) {
        console.warn('[ScriptForge] image load failed:', err);
        entry.status = 'error';
        entry.img = null;
    }
    return entry;
}

export function getImageSize(src) {
    const e = getImage(src);
    return e.status === 'ready' ? { w: e.w, h: e.h } : null;
}

/** Test helper. */
export function clearImageCache() {
    cache.clear();
}
