/**
 * Per-canvas cache for rough.js canvas wrappers. `rough.canvas()` allocates a
 * generator each call; the wrapper is stateless between draws (seeds are passed
 * per call) so one instance per canvas is safe and pixel-identical.
 */
const cache = new WeakMap();

export function getRoughCanvas(canvas) {
    if (!canvas || typeof window === 'undefined' || !window.rough || typeof window.rough.canvas !== 'function') {
        return null;
    }
    let rc = cache.get(canvas);
    if (!rc) {
        rc = window.rough.canvas(canvas);
        cache.set(canvas, rc);
    }
    return rc;
}
