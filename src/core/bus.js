/**
 * Tiny pub/sub used to decouple "something changed" signals (autosave) from the
 * modules that cause them, avoiding circular imports between ui modules.
 */
const listeners = new Set();

export function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function emitChange(reason = '') {
    for (const fn of listeners) {
        try { fn(reason); } catch (err) { console.warn('[ScriptForge] change listener failed:', err); }
    }
}
