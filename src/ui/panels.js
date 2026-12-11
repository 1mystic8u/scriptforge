/**
 * Resizable, collapsible studio panels (desktop, >= 1024px).
 *
 * Inserts two `.sf-splitter` handles between the three panels inside `.sf-main`
 * and drives the grid columns through CSS custom properties:
 *   --col-editor / --col-controls  (px widths of the side panels)
 * The canvas panel takes the remaining space.
 *
 * Interaction
 *   drag            resize (pointer events, rAF-throttled)
 *   drag past min   collapse that panel; click the handle to restore it
 *   double-click    reset to the default widths
 *   arrow keys      resize by 16px (Shift: 64px); Enter toggles collapse
 *   toggle buttons  [data-panel-toggle] in the panel headers; Ctrl/Cmd+Alt+[ / ] too
 * Widths and collapsed state persist in localStorage.
 */

const KEY = 'scriptforge:panels:v2';
const DESKTOP = '(min-width: 1024px)';
const MIN = { editor: 280, controls: 260 };
// Default side widths: the canvas gets everything else.
const DEFAULT = { editor: 330, controls: 290 };
const MIN_CANVAS = 360;
const COLLAPSE_SLOP = 80; // drag this far below the minimum to collapse
const STEP = 16;

const state = {
    editor: { width: 0, collapsed: false, last: 0 },
    controls: { width: 0, collapsed: false, last: 0 },
};

let main = null;
let splitters = [];

function defaults() {
    return { editor: DEFAULT.editor, controls: DEFAULT.controls };
}

function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
        if (!saved) return false;
        for (const side of ['editor', 'controls']) {
            const s = saved[side];
            if (s && typeof s.width === 'number') {
                state[side].width = s.width;
                state[side].last = s.last || s.width;
                state[side].collapsed = !!s.collapsed;
            }
        }
        return true;
    } catch {
        return false;
    }
}

function save() {
    try {
        localStorage.setItem(KEY, JSON.stringify(state));
    } catch { /* storage unavailable */ }
}

/** Largest width a side may take while leaving the canvas its minimum. */
function maxFor(side) {
    const other = side === 'editor' ? 'controls' : 'editor';
    const otherW = state[other].collapsed ? 0 : state[other].width;
    const handles = splitters.reduce((sum, s) => sum + s.offsetWidth, 0);
    return Math.max(MIN[side], main.clientWidth - otherW - handles - MIN_CANVAS);
}

function apply() {
    if (!main) return;
    for (const side of ['editor', 'controls']) {
        const s = state[side];
        const w = s.collapsed ? 0 : Math.min(Math.max(s.width, MIN[side]), maxFor(side));
        if (!s.collapsed) s.width = w;
        main.style.setProperty(`--col-${side}`, `${w}px`);
        const panel = document.getElementById(side === 'editor' ? 'panelEditor' : 'panelControls');
        if (panel) panel.classList.toggle('is-collapsed', s.collapsed);
    }
    for (const btn of document.querySelectorAll('[data-panel-toggle]')) {
        const collapsed = state[btn.dataset.panelToggle].collapsed;
        const expander = btn.dataset.panelToggleKind === 'open';
        btn.hidden = expander ? !collapsed : collapsed;
        btn.setAttribute('aria-expanded', String(!collapsed));
    }
    for (const el of splitters) {
        const s = state[el.dataset.side];
        el.classList.toggle('is-collapsed', s.collapsed);
        el.setAttribute('aria-valuenow', String(s.collapsed ? 0 : Math.round(s.width)));
        el.setAttribute('aria-valuemax', String(Math.round(maxFor(el.dataset.side))));
        el.title = s.collapsed ? 'Click to show panel' : 'Drag to resize · double-click to reset';
    }
}

function setCollapsed(side, collapsed) {
    const s = state[side];
    if (collapsed && !s.collapsed) s.last = s.width;
    if (!collapsed && s.collapsed) s.width = Math.max(MIN[side], s.last || defaults()[side]);
    s.collapsed = collapsed;
    apply();
    save();
}

function reset() {
    const d = defaults();
    for (const side of ['editor', 'controls']) {
        state[side].width = d[side];
        state[side].last = d[side];
        state[side].collapsed = false;
    }
    apply();
    save();
}

function makeSplitter(side) {
    const el = document.createElement('div');
    el.className = 'sf-splitter';
    el.dataset.side = side;
    el.tabIndex = 0;
    el.setAttribute('role', 'separator');
    el.setAttribute('aria-orientation', 'vertical');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-label', side === 'editor' ? 'Resize markup panel' : 'Resize style panel');
    el.setAttribute('aria-controls', side === 'editor' ? 'panelEditor' : 'panelControls');
    const grip = document.createElement('span');
    grip.className = 'sf-splitter-grip';
    grip.setAttribute('aria-hidden', 'true');
    el.appendChild(grip);

    let startX = 0;
    let startW = 0;
    let dragging = false;
    let moved = false;
    let frame = 0;
    let pendingX = 0;

    const update = () => {
        frame = 0;
        const dx = pendingX - startX;
        // The editor grows to the right; the controls panel grows to the left.
        const raw = side === 'editor' ? startW + dx : startW - dx;
        const s = state[side];
        if (raw < MIN[side] - COLLAPSE_SLOP) {
            if (!s.collapsed) { s.last = startW || s.last; s.collapsed = true; }
        } else {
            s.collapsed = false;
            s.width = Math.min(Math.max(raw, MIN[side]), maxFor(side));
        }
        apply();
    };

    el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        moved = false;
        startX = e.clientX;
        const s = state[side];
        startW = s.collapsed ? 0 : s.width;
        el.setPointerCapture(e.pointerId);
        el.classList.add('is-dragging');
        document.documentElement.classList.add('sf-resizing');
        e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        if (Math.abs(e.clientX - startX) > 3) moved = true;
        pendingX = e.clientX;
        if (!frame) frame = requestAnimationFrame(update);
    });
    const end = (e) => {
        if (!dragging) return;
        dragging = false;
        if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
        el.classList.remove('is-dragging');
        document.documentElement.classList.remove('sf-resizing');
        // A click (no drag) on a collapsed handle restores the panel.
        if (!moved && state[side].collapsed) setCollapsed(side, false);
        else save();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('dblclick', reset);
    el.addEventListener('keydown', (e) => {
        const s = state[side];
        const step = e.shiftKey ? STEP * 4 : STEP;
        let delta = 0;
        if (e.key === 'ArrowLeft') delta = side === 'editor' ? -step : step;
        else if (e.key === 'ArrowRight') delta = side === 'editor' ? step : -step;
        else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCollapsed(side, !s.collapsed);
            return;
        } else if (e.key === 'Home') { e.preventDefault(); reset(); return; }
        else return;
        e.preventDefault();
        if (s.collapsed) { setCollapsed(side, false); return; }
        s.width = Math.min(Math.max(s.width + delta, MIN[side]), maxFor(side));
        apply();
        save();
    });
    return el;
}

function mount() {
    if (main.classList.contains('has-splitters')) return;
    const editor = document.getElementById('panelEditor');
    const preview = document.getElementById('panelPreview');
    const controls = document.getElementById('panelControls');
    if (!editor || !preview || !controls) return;
    const a = makeSplitter('editor');
    const b = makeSplitter('controls');
    editor.after(a);
    preview.after(b);
    splitters = [a, b];
    main.classList.add('has-splitters');
    if (!load() || !state.editor.width || !state.controls.width) {
        const d = defaults();
        state.editor.width = state.editor.width || d.editor;
        state.controls.width = state.controls.width || d.controls;
    }
    apply();
}

function unmount() {
    for (const el of splitters) el.remove();
    splitters = [];
    main.classList.remove('has-splitters');
    main.style.removeProperty('--col-editor');
    main.style.removeProperty('--col-controls');
    for (const id of ['panelEditor', 'panelControls']) {
        const panel = document.getElementById(id);
        if (panel) panel.classList.remove('is-collapsed');
    }
}

/** Public: restore the default layout (used by "Reset layout"). */
export function resetPanels() {
    if (main && main.classList.contains('has-splitters')) reset();
}

function toggle(side, focusAfter) {
    if (!main || !main.classList.contains('has-splitters')) return;
    setCollapsed(side, !state[side].collapsed);
    if (!focusAfter) return;
    // Keep keyboard focus on a visible counterpart of the button that was used.
    const next = document.querySelector(`[data-panel-toggle="${side}"]:not([hidden])`);
    if (next) next.focus({ preventScroll: true });
}

function bindToggles() {
    for (const btn of document.querySelectorAll('[data-panel-toggle]')) {
        btn.addEventListener('click', () => toggle(btn.dataset.panelToggle, btn.matches(':focus-visible')));
    }
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || !e.altKey || e.shiftKey) return;
        const side = e.code === 'BracketLeft' ? 'editor' : e.code === 'BracketRight' ? 'controls' : '';
        if (!side || !main || !main.classList.contains('has-splitters')) return;
        e.preventDefault();
        toggle(side, false);
    });
}

export function initPanels() {
    main = document.querySelector('.sf-main');
    if (!main || !window.matchMedia) return;
    bindToggles();
    const mq = window.matchMedia(DESKTOP);
    const sync = () => (mq.matches ? mount() : unmount());
    sync();
    if (mq.addEventListener) mq.addEventListener('change', sync);
    let t = 0;
    window.addEventListener('resize', () => {
        clearTimeout(t);
        t = setTimeout(() => { if (splitters.length) apply(); }, 120);
    });
}
