/**
 * ScriptForge Application Entry Point (`src/main.js`)
 * Boot order: capture control defaults -> wire events -> restore state (share link >
 * autosave > starter preset) -> load fonts -> first render -> idle work (notes, SW).
 */

import { PRESETS } from './data/presets.js';
import { initEvents } from './ui/events.js';
import { initTheme } from './ui/theme.js';
import { applyStylePreset, loadPreset, enableRendering } from './ui/controls.js';
import { initNotes } from './ui/notes.js';
import { captureDefaults, restoreSaved, armAutosave } from './ui/persist.js';
import { readSharedDoc, clearShareHash } from './ui/share.js';
import { syncAllSliders } from './ui/controlSync.js';
import { loadArchetypeFonts } from './ui/fonts.js';
import { showToast } from './ui/toast.js';

/** Runs `fn` when the browser is idle (bounded by a timeout), with a setTimeout fallback. */
function whenIdle(fn, timeout = 1200) {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout });
    else setTimeout(fn, 200);
}

/** Registers the offline service worker on secure origins, never under automation. */
function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || navigator.webdriver) return;
    // Deployed (https) builds only: on a local dev server a cached shell would hide edits.
    if (location.protocol !== 'https:') return;
    const register = () => navigator.serviceWorker.register('./sw.js').catch((err) =>
        console.warn('[ScriptForge] service worker unavailable:', err.message));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
}

async function bootScriptForge() {
    console.info(
        '%c ScriptForge Studio %c offline notes • @shyler-web ',
        'background:#1e293b;color:#38bdf8;font-weight:700;padding:2px 5px;border-radius:4px 0 0 4px',
        'background:#0ea5e9;color:#f8fafc;padding:2px 5px;border-radius:0 4px 4px 0'
    );

    captureDefaults();
    initTheme();
    initEvents();

    const docInput = document.getElementById('docInput');
    let restoredMessage = null;

    // 1. Shared link wins over autosave.
    const shared = await readSharedDoc();
    if (shared !== null && docInput) {
        applyStylePreset();
        docInput.value = shared;
        clearShareHash();
        restoredMessage = 'Loaded shared document';
    } else if (location.hash.startsWith('#doc=')) {
        clearShareHash();
    }

    // 2. Otherwise restore the last session.
    if (!restoredMessage) {
        if (restoreSaved() === 'saved') restoredMessage = 'Restored your last session';
        else applyStylePreset();
    }

    // 3. Fall back to the starter preset when the editor is still empty.
    if (docInput && !docInput.value.trim()) {
        if (PRESETS.spatial_cheatsheet) loadPreset('spatial_cheatsheet');
        else docInput.value = PRESETS.ee_kmap;
    }

    syncAllSliders();

    // First render once the canvas fonts for the selected archetype (and Inter) are ready.
    const family = document.getElementById('fontArchetype')?.value || 'Caveat';
    await loadArchetypeFonts(family);
    enableRendering();
    armAutosave();
    if (restoredMessage) showToast(restoredMessage, 'info');

    whenIdle(() => {
        initNotes().catch((err) => console.warn('[ScriptForge] notes library unavailable:', err.message));
    });
    registerServiceWorker();
}

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bootScriptForge);
} else {
    bootScriptForge();
}
