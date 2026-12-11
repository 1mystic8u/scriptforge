/**
 * ScriptForge UI Controls & Action Handlers (`src/ui/controls.js` - Wave 3)
 * Handles presets, snippets, sliders, ink switching, zoom, mobile tabs, and PDF/PNG exports.
 */

import { state, setHandSeed, setInkKey, toggleInspectVariance } from '../core/state.js';
import { PRESETS } from '../data/presets.js';
import { STYLE_PRESETS, DEFAULT_STYLE_PRESET } from '../data/style-presets.js';
import { SNIPPETS, SNIPPET_CATEGORIES } from './snippets.js';
import { renderFullPage, applyWrapperTransform } from '../render/page.js';
import { exportMultiPagePdf, exportCurrentPagePng } from '../render/pdfExport.js';
import { emitChange } from '../core/bus.js';
import { showToast } from './toast.js';
import { syncRangeFill, syncSliderLabel, sliderSuffix, setActiveState } from './controlSync.js';
import { loadArchetypeFonts, isArchetypeLoaded } from './fonts.js';

let renderFrameId = null;
let typingTimer = null;
let renderEnabled = false;
let activeInsertCategory = 'All';

const TYPING_DEBOUNCE_MS = 140;

/** Opens the render gate once boot (fonts) is done; renders immediately. */
export function enableRendering() {
    renderEnabled = true;
    flushRender();
}

/** rAF-coalesced render request. No-op until the boot gate opens. */
export function scheduleRender() {
    emitChange('render');
    if (!renderEnabled) return;
    if (renderFrameId) cancelAnimationFrame(renderFrameId);
    renderFrameId = requestAnimationFrame(() => {
        renderFrameId = null;
        renderFullPage();
    });
}

/** Typing path: wait for a short pause, then fall into the rAF-coalesced path. */
export function scheduleTypingRender() {
    emitChange('text');
    if (typingTimer) clearTimeout(typingTimer);
    typingTimer = setTimeout(() => {
        typingTimer = null;
        scheduleRender();
    }, TYPING_DEBOUNCE_MS);
}

/** Cancels any pending render/debounce and renders synchronously with the latest text. */
export function flushRender() {
    if (typingTimer) { clearTimeout(typingTimer); typingTimer = null; }
    if (renderFrameId) { cancelAnimationFrame(renderFrameId); renderFrameId = null; }
    if (!renderEnabled) return;
    renderFullPage();
}

/** After a font change, load its faces; re-render once if they were not ready. */
export function ensureFontThenRender(family) {
    if (!family || isArchetypeLoaded(family)) return;
    loadArchetypeFonts(family).then(() => scheduleRender());
}

export function updateSlider(id, suffix = '') {
    const el = document.getElementById(id);
    const valEl = document.getElementById('val_' + id);
    if (el && valEl) {
        valEl.textContent = el.value + suffix;
    }
    syncRangeFill(el);
    // pageTilt feeds the spine/lighting pass drawn on the canvas, so it re-renders like any slider.
    scheduleRender();
}

export function setInk(inkKey) {
    setInkKey(inkKey);
    document.querySelectorAll('.ink-btn').forEach(btn => {
        btn.classList.remove('ring-2', 'ring-indigo-400');
        setActiveState(btn, false);
    });
    const activeBtn = document.getElementById('ink_' + inkKey);
    if (activeBtn) {
        activeBtn.classList.add('ring-2', 'ring-indigo-400');
        setActiveState(activeBtn, true);
    }
    scheduleRender();
}

export function regenerateSeed() {
    setHandSeed();
    scheduleRender();
}

export function toggleVarianceInspector() {
    const active = toggleInspectVariance();
    const btn = document.getElementById('inspectBtn');
    const legend = document.getElementById('inspectorLegend');
    if (btn) {
        btn.classList.toggle('bg-emerald-900/60', active);
        btn.classList.toggle('border-emerald-500', active);
        btn.classList.toggle('text-emerald-200', active);
        setActiveState(btn, active);
    }
    if (legend) {
        legend.classList.toggle('hidden', !active);
    }
    scheduleRender();
}

export function loadPreset(key) {
    const editor = document.getElementById('docInput');
    if (editor && PRESETS[key]) {
        editor.value = PRESETS[key];
        const pageMatch = editor.value.match(/^@page\b[^\n]*\bsize=([a-zA-Z0-9-]+)/m);
        const pageSelect = document.getElementById('pagePreset');
        if (pageMatch && pageSelect) pageSelect.value = pageMatch[1].toLowerCase();
        flushRender();
    }
}

/**
 * Applies a curated starting style. Every value remains editable afterwards;
 * the preset only moves the existing controls.
 */
export function applyStylePreset(key = DEFAULT_STYLE_PRESET) {
    const preset = STYLE_PRESETS[key];
    if (!preset) return null;

    const font = document.getElementById('fontArchetype');
    if (font) font.value = preset.font;

    const paper = document.getElementById('paperStyle');
    if (paper) paper.value = preset.paper;

    for (const [id, value] of Object.entries(preset.values || {})) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.value = String(value);
        const label = document.getElementById('val_' + id);
        if (label) label.textContent = String(el.value) + sliderSuffix(id);
    }
    syncRangeFill();

    for (const [id, checked] of Object.entries(preset.checks || {})) {
        const el = document.getElementById(id);
        if (el) el.checked = Boolean(checked);
    }

    setInk(preset.ink);

    document.querySelectorAll('[data-action="stylePreset"]').forEach(btn => {
        const active = btn.getAttribute('data-arg') === key;
        btn.dataset.active = active ? 'true' : 'false';
        btn.classList.toggle('ring-2', active);
        btn.classList.toggle('ring-indigo-400', active);
        btn.classList.toggle('border-indigo-500', active);
        btn.classList.toggle('border-slate-700', !active);
        btn.classList.toggle('text-white', active);
        btn.classList.toggle('text-slate-200', !active);
        setActiveState(btn, active);
    });
    state.stylePreset = key;
    if (font) ensureFontThenRender(preset.font);

    const hint = document.getElementById('stylePresetHint');
    if (hint) hint.textContent = preset.description;

    scheduleRender();
    return key;
}

export function resetStylePreset() {
    return applyStylePreset(DEFAULT_STYLE_PRESET);
}

export function insertAtCursor(insertStr) {
    const editor = document.getElementById('docInput');
    if (!editor || !insertStr) return;
    const start = editor.selectionStart ?? editor.value.length;
    const end = editor.selectionEnd ?? start;
    const text = editor.value;
    editor.value = text.slice(0, start) + insertStr + text.slice(end);
    editor.selectionStart = editor.selectionEnd = start + insertStr.length;
    editor.focus();
    flushRender();
}

export function insertSnippet(type) {
    const snippets = {
        math_frac: `\n$$ f(x) = \\int_{0}^{\\pi} \\frac{\\sin(x) + \\sqrt{x^2 + 1}}{2\\alpha} dx $$\n`,
        math_matrix: `\n$$ A = \\begin{bmatrix} \\lambda_1 & -\\omega \\\\ \\omega & \\lambda_2 \\end{bmatrix}, \\quad g(x) = \\begin{cases} x^2 & x \\geq 0 \\\\ -x & x < 0 \\end{cases} $$\n`,
        diag_bitfield: `\n[DIAGRAM: bitfield | bits=32 | fields=Opcode:6,R1:4,R2:4,R3:4,Unused:14]\n`,
        diag_grid: `\n[DIAGRAM: grid | cols=Cycle,1,2,3,4,5,6 | rows=I1~IF~ID~EX~MEM~WB~;I2~~IF~ID~EX~MEM~WB]\n`,
        diag_kmap: `\n[DIAGRAM: kmap | vars=A,B,C,D | ones=0,2,5,7,8,10,13,15]\n`,
        diag_circuit: `\n[DIAGRAM: schematic | type=flipflop | ff=SR | target=T]\n`,
        diag_dfa: `\n[DIAGRAM: dfa | states=q0,q1,q2 | accept=q2 | edges=q0->q1:0,q1->q2:1,q0->q0:1,q1->q1:0,q2->q1:0]\n`,
        diag_tree: `\n[DIAGRAM: tree | edges=50->30,50->70,30->20,30->40,70->60,70->80]\n`,
        diag_plot: `\n[DIAGRAM: canvas2d | fn=4*x^3 | domain=0,1 | shade=0.33,0.67 | xlabel=x | ylabel=f(x) | label=f(x)=4x^3]\n`,
        diag_svg: `\n[DIAGRAM: svg | <svg viewBox="0 0 320 95"><rect x="15" y="20" width="80" height="48" stroke="#1b3b8c" fill="none"/><text x="32" y="50">Source</text><line x1="95" y1="44" x2="175" y2="44" stroke="#1b3b8c"/><circle cx="215" cy="44" r="32" stroke="#b91c1c" fill="none"/><text x="196" y="49">Sink</text></svg>]\n`,
        strike: ` ~~mistake~~ `,
        pagebreak: `\n---PAGE---\n`
    };
    insertAtCursor(snippets[type] || '');
}

/** Opens the Image Tracer; a traced figure is inserted as a self-contained `[DIAGRAM: custom_image | trace=…]`. */
export function insertCustomImageTag() {
    const modal = document.getElementById('vlmModal');
    if (modal) {
        modal.classList.remove('hidden');
        return;
    }
    const editor = document.getElementById('docInput');
    if (editor && !editor.value.includes('[DIAGRAM: custom_image]')) {
        editor.value += '\n\n[DIAGRAM: custom_image]\n';
    }
    flushRender();
}

// ---------------------------------------------------------------------------
// Insert Diagram / Block palette
// ---------------------------------------------------------------------------
export function openInsertPalette() {
    const modal = document.getElementById('insertPaletteModal');
    if (!modal) return;
    activeInsertCategory = 'All';
    const search = document.getElementById('insertPaletteSearch');
    if (search) search.value = '';
    renderInsertPalette();
    modal.classList.remove('hidden');
    modal.classList.add('open');
    if (search) setTimeout(() => search.focus(), 40);
}

export function closeInsertPalette() {
    const modal = document.getElementById('insertPaletteModal');
    if (modal) {
        modal.classList.remove('open');
        modal.classList.add('hidden');
    }
}

export function setInsertCategory(category) {
    activeInsertCategory = category || 'All';
    renderInsertPalette();
}

export function renderInsertPalette() {
    const grid = document.getElementById('insertPaletteGrid');
    const catBar = document.getElementById('insertPaletteCategories');
    if (!grid) return;

    if (catBar) {
        catBar.replaceChildren();
        for (const cat of SNIPPET_CATEGORIES) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = `insert-category-chip${cat === activeInsertCategory ? ' active' : ''}`;
            chip.setAttribute('data-action', 'insertPaletteCategory');
            chip.setAttribute('data-arg', cat);
            chip.textContent = cat;
            catBar.appendChild(chip);
        }
    }

    const query = (document.getElementById('insertPaletteSearch')?.value || '').trim().toLowerCase();
    const items = SNIPPETS.filter((item) => {
        if (activeInsertCategory !== 'All' && item.category !== activeInsertCategory) return false;
        if (!query) return true;
        return `${item.title} ${item.desc} ${item.category} ${item.id}`.toLowerCase().includes(query);
    });

    grid.replaceChildren();
    if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'insert-palette-empty';
        empty.textContent = 'No presets match that search.';
        grid.appendChild(empty);
        return;
    }

    for (const item of items) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'insert-palette-card';
        card.setAttribute('data-action', 'insertPaletteItem');
        card.setAttribute('data-arg', item.id);

        const title = document.createElement('span');
        title.className = 'insert-palette-title';
        title.textContent = item.title;

        const meta = document.createElement('span');
        meta.className = 'insert-palette-cat';
        meta.textContent = item.category;

        const desc = document.createElement('span');
        desc.className = 'insert-palette-desc';
        desc.textContent = item.desc;

        card.append(title, meta, desc);
        grid.appendChild(card);
    }
}

export function insertPaletteSnippet(id) {
    const item = SNIPPETS.find((entry) => entry.id === id);
    if (!item) return;

    // Page presets must live at the very top of the document.
    if (item.snippet.trim().startsWith('@page')) {
        const editor = document.getElementById('docInput');
        if (editor) {
            const prefix = item.snippet.trim();
            editor.value = `${prefix}\n\n${editor.value}`;
            editor.selectionStart = editor.selectionEnd = prefix.length + 2;
            editor.focus();
            flushRender();
        }
        closeInsertPalette();
        return;
    }

    insertAtCursor(item.snippet);
    closeInsertPalette();
}

// ---------------------------------------------------------------------------
// Expanded canvas viewer
// ---------------------------------------------------------------------------
export function openCanvasExpand() {
    const modal = document.getElementById('canvasExpandModal');
    const stack = document.getElementById('expandedCanvasStack');
    if (!modal || !stack) return;

    const canvases = Array.from(document.querySelectorAll('canvas.notebook-page-canvas:not(.hidden)'))
        .filter((cv) => !cv.closest('#canvasExpandModal'));
    if (canvases.length === 0) return;

    stack.replaceChildren();
    const maxW = 1800;
    canvases.forEach((cv, idx) => {
        const scale = Math.min(1, maxW / Math.max(1, cv.width));
        const clone = document.createElement('canvas');
        clone.width = Math.max(1, Math.round(cv.width * scale));
        clone.height = Math.max(1, Math.round(cv.height * scale));
        clone.className = 'expanded-page-canvas';
        clone.getContext('2d').drawImage(cv, 0, 0, clone.width, clone.height);

        const wrap = document.createElement('div');
        wrap.className = 'expanded-page';
        const label = document.createElement('div');
        label.className = 'expanded-page-label';
        label.textContent = `Page ${idx + 1} of ${canvases.length}`;
        wrap.append(label, clone);
        stack.appendChild(wrap);
    });

    const count = document.getElementById('expandedPageCount');
    if (count) count.textContent = `${canvases.length} page${canvases.length === 1 ? '' : 's'}`;

    modal.classList.remove('hidden');
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
}

export async function downloadSkill() {
    try {
        const response = await fetch(`skills/scriptforge-notes/SKILL.md?t=${Date.now()}`, {
            cache: 'no-store'
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();
        const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'scriptforge-notes-SKILL.md';
        document.body.appendChild(link);
        link.click();
        if (typeof link.remove === 'function') link.remove();
        else document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (err) {
        console.error('[Ruled] skill download failed:', err);
        showToast('Could not download the skill file. Make sure the studio server is running.', 'error', 4000);
    }
}

export function closeCanvasExpand() {
    const modal = document.getElementById('canvasExpandModal');
    const stack = document.getElementById('expandedCanvasStack');
    if (modal) {
        modal.classList.remove('open');
        modal.classList.add('hidden');
    }
    if (stack) stack.replaceChildren();
    document.body.style.overflow = '';
}

export function toggleModal(id) {
    const el = document.getElementById(id || 'vlmModal');
    if (el) el.classList.toggle('hidden');
}

/** Closes every open modal overlay (`.sf-modal`, plus the legacy ids). */
export function closeAllModals() {
    closeInsertPalette();
    closeCanvasExpand();
    document.querySelectorAll('.sf-modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
    ['vlmModal', 'shortcutsModal'].forEach((id) => document.getElementById(id)?.classList.add('hidden'));
}

export function showShortcuts() {
    document.getElementById('shortcutsModal')?.classList.remove('hidden');
}

export function closeShortcuts() {
    document.getElementById('shortcutsModal')?.classList.add('hidden');
}

const ZOOM_MIN = 0.65;
const ZOOM_MAX = 1.45;

/** Sets an absolute zoom level (clamped). Pure CSS transform: no canvas re-render. */
export function setZoomLevel(level) {
    state.zoomLevel = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(Number(level).toFixed(2))));
    applyWrapperTransform();
    const pct = `${Math.round(state.zoomLevel * 100)}%`;
    const zoomLbl = document.getElementById('zoomLabel');
    if (zoomLbl) zoomLbl.textContent = pct;
    const statusZoom = document.getElementById('statusZoom');
    if (statusZoom) statusZoom.textContent = pct;
    emitChange('zoom');
    return state.zoomLevel;
}

export function setZoom(delta) {
    if (delta === 'reset') return setZoomLevel(1.0);
    return setZoomLevel(state.zoomLevel + Number(delta));
}

/** Fits the page width to the preview panel width. */
export function zoomFit() {
    const panel = document.getElementById('panelPreview') || document.getElementById('pagesContainer')?.parentElement;
    const canvas = document.querySelector('canvas.notebook-page-canvas:not(.hidden)');
    if (!panel || !canvas || !canvas.offsetWidth) return state.zoomLevel;
    const cs = getComputedStyle(panel);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const avail = panel.clientWidth - pad - 8;
    if (avail <= 0) return state.zoomLevel;
    return setZoomLevel(avail / canvas.offsetWidth);
}

export function switchMobileTab(tabName) {
    state.mobileTab = tabName;
    const panels = {
        editor: document.getElementById('panelEditor'),
        preview: document.getElementById('panelPreview'),
        controls: document.getElementById('panelControls')
    };
    Object.entries(panels).forEach(([k, el]) => {
        if (!el) return;
        if (k === tabName) {
            el.classList.remove('mobile-hidden');
        } else {
            el.classList.add('mobile-hidden');
        }
    });
    document.querySelectorAll('[data-action="mobileTab"]').forEach(btn => {
        const active = btn.getAttribute('data-arg') === tabName;
        // Tailwind's `border` utility inherits `currentColor`, so an inactive tab
        // must keep an explicit `border-transparent` instead of losing its colour.
        btn.classList.toggle('text-indigo-400', active);
        btn.classList.toggle('text-slate-300', !active);
        btn.classList.toggle('border-indigo-500', active);
        btn.classList.toggle('border-transparent', !active);
        setActiveState(btn, active);
    });
}

export function exportCurrentPage() {
    flushRender();
    exportCurrentPagePng();
    showToast('PNG exported');
}

export function exportPdfDocument() {
    flushRender();
    exportMultiPagePdf();
    showToast('PDF exported');
}
