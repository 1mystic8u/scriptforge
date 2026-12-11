/**
 * ScriptForge Application Entry Point (`src/main.js`)
 * Boot order: capture control defaults -> wire events -> restore state (share link >
 * autosave > starter preset) -> load fonts -> first render -> idle work (notes, SW).
 */

import { PRESETS, DEFAULT_PRESET } from './data/presets.js';
import { initEvents } from './ui/events.js';
import { initTheme } from './ui/theme.js';
import { initPanels } from './ui/panels.js';
import { initModalFocus } from './ui/modalFocus.js';
import { applyStylePreset, loadPreset, enableRendering, scheduleRender } from './ui/controls.js';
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
        console.warn('[Ruled] service worker unavailable:', err.message));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
}

async function bootScriptForge() {
    console.info(
        '%c Ruled Studio %c offline handwritten notes • thanks to ScriptForge for the inspiration ',
        'background:#121212;color:#f2f0ea;font-weight:800;padding:2px 6px;border-radius:6px 0 0 6px',
        'background:#DC8D74;color:#121212;padding:2px 6px;border-radius:0 6px 6px 0'
    );

    captureDefaults();
    initTheme();
    initPanels();
    initModalFocus();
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
        const starter = PRESETS[DEFAULT_PRESET] ? DEFAULT_PRESET : Object.keys(PRESETS)[0];
        if (starter) loadPreset(starter);
    }

    syncAllSliders();

    // First render once the canvas fonts for the selected archetype (and Inter) are ready.
    const family = document.getElementById('fontArchetype')?.value || 'Caveat';
    await loadArchetypeFonts(family);
    window.addEventListener('scriptforge:image-loaded', () => scheduleRender());
    enableRendering();
    armAutosave();
    if (restoredMessage) showToast(restoredMessage, 'info');

    whenIdle(() => {
        initNotes().catch((err) => console.warn('[Ruled] notes library unavailable:', err.message));
    });
    registerServiceWorker();
}

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bootScriptForge);
} else {
    bootScriptForge();
}
