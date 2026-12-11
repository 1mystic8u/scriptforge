/**
 * Autosave + restore + reset-to-defaults.
 * Stored under localStorage 'scriptforge:v1': editor text, every control value,
 * active ink, style preset, zoom and accordion open states. Writes are debounced
 * (500ms) and every storage/JSON failure is swallowed (quota, private mode).
 */
import { state, setHandSeed } from '../core/state.js';
import { onChange } from '../core/bus.js';
import { DEFAULT_STYLE_PRESET } from '../data/style-presets.js';
import { setInk, applyStylePreset, setZoomLevel, scheduleRender } from './controls.js';
import { syncAllSliders } from './controlSync.js';
import { showToast } from './toast.js';

const STORAGE_KEY = 'scriptforge:v1';
const SAVE_DEBOUNCE_MS = 500;

let defaults = null;          // initial DOM control values captured at boot
let saveTimer = null;
let armed = false;            // only autosave after boot restore completes

/** Controls that are persisted/reset: selects, ranges and checkboxes with ids. */
function persistedControls() {
    return Array.from(document.querySelectorAll('select[id], input[type="range"][id], input[type="checkbox"][id]'))
        .filter((el) => el.id !== 'notesSelect');
}

function accordions() {
    return Array.from(document.querySelectorAll('details.sf-accordion[data-section]'));
}

/** Records the initial DOM values so resetAll can restore them. Call once, first thing at boot. */
export function captureDefaults() {
    defaults = { controls: {}, accordions: {} };
    for (const el of persistedControls()) {
        defaults.controls[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    for (const d of accordions()) defaults.accordions[d.dataset.section] = d.open;
}

function setStatus(text) {
    const el = document.getElementById('saveStatus');
    if (el) el.textContent = text;
}

function snapshot() {
    const controls = {};
    for (const el of persistedControls()) {
        controls[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    const acc = {};
    for (const d of accordions()) acc[d.dataset.section] = d.open;
    return {
        v: 2,
        text: document.getElementById('docInput')?.value ?? '',
        controls,
        ink: state.inkKey,
        stylePreset: state.stylePreset || DEFAULT_STYLE_PRESET,
        seed: state.handSeed,
        zoom: state.zoomLevel,
        accordions: acc
    };
}

function pad2(n) { return String(n).padStart(2, '0'); }

/** Writes the snapshot now (used by the debounce and on page hide). */
export function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()));
        const d = new Date();
        setStatus(`Saved · ${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
    } catch (err) {
        setStatus('Not saved');
        console.warn('[Ruled] autosave failed:', err && err.message);
    }
}

function queueSave() {
    if (!armed) return;
    setStatus('Saving…');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
}

/** Starts listening for changes. Call after restore so boot itself does not overwrite state. */
export function armAutosave() {
    if (armed) return;
    armed = true;
    onChange(queueSave);
    document.addEventListener('toggle', (e) => {
        if (e.target && e.target.matches && e.target.matches('details.sf-accordion[data-section]')) queueSave();
    }, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) saveNow(); });
    window.addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
}

function readSaved() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        return data && typeof data === 'object' && (data.v === 1 || data.v === 2) ? data : null;
    } catch {
        return null;
    }
}

/** Applies a saved snapshot to the DOM/state. Returns true if text was restored. */
function applySaved(data) {
    // v1 snapshots predate the Clean Print default and collapsed style panel:
    // keep the user's text, seed and zoom, but start them on the new look.
    if (data.v !== 2) data = { v: 2, text: data.text, seed: data.seed, zoom: data.zoom };
    applyStylePreset(typeof data.stylePreset === 'string' ? data.stylePreset : DEFAULT_STYLE_PRESET);
    const controls = data.controls && typeof data.controls === 'object' ? data.controls : {};
    for (const [id, value] of Object.entries(controls)) {
        const el = document.getElementById(id);
        if (!el || id === 'notesSelect') continue;
        if (el.type === 'checkbox') el.checked = Boolean(value);
        else if (el.tagName === 'SELECT') {
            if (Array.from(el.options).some((o) => o.value === String(value))) el.value = String(value);
        } else el.value = String(value);
    }
    if (typeof data.ink === 'string') setInk(data.ink);
    if (Number.isFinite(Number(data.seed)) && Number(data.seed) > 0) setHandSeed(Number(data.seed));
    if (Number.isFinite(Number(data.zoom))) setZoomLevel(Number(data.zoom));
    if (data.accordions && typeof data.accordions === 'object') {
        for (const d of accordions()) {
            if (typeof data.accordions[d.dataset.section] === 'boolean') d.open = data.accordions[d.dataset.section];
        }
    }
    syncAllSliders();
    const editor = document.getElementById('docInput');
    if (editor && typeof data.text === 'string' && data.text.trim()) {
        editor.value = data.text;
        return true;
    }
    return false;
}

/**
 * Boot-time restore. Returns 'saved' when a previous session was restored (text included)
 * or null when nothing usable was stored.
 */
export function restoreSaved() {
    const data = readSaved();
    if (!data) return null;
    try {
        const hadText = applySaved(data);
        return hadText ? 'saved' : null;
    } catch (err) {
        console.warn('[Ruled] restore failed:', err && err.message);
        return null;
    }
}

/** Restores every control to its boot-time default; keeps editor text. */
export function resetAll() {
    if (defaults) {
        for (const [id, value] of Object.entries(defaults.controls)) {
            const el = document.getElementById(id);
            if (!el) continue;
            if (el.type === 'checkbox') el.checked = Boolean(value);
            else el.value = String(value);
        }
        for (const d of accordions()) {
            if (typeof defaults.accordions[d.dataset.section] === 'boolean') d.open = defaults.accordions[d.dataset.section];
        }
    }
    setHandSeed(4219);
    setZoomLevel(1);
    applyStylePreset(DEFAULT_STYLE_PRESET);
    syncAllSliders();
    scheduleRender();
    showToast('All controls reset to defaults', 'info');
}

