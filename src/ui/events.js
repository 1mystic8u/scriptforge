/**
 * ScriptForge Delegated Event Router (`src/ui/events.js` - Wave 3)
 * Wires both `data-action`/`data-arg` attributes and legacy global window callbacks.
 */

import { toggleTheme } from './theme.js';
import {
    scheduleRender,
    scheduleTypingRender,
    ensureFontThenRender,
    flushRender,
    closeAllModals,
    showShortcuts,
    closeShortcuts,
    zoomFit,
    updateSlider,
    setInk,
    regenerateSeed,
    toggleVarianceInspector,
    loadPreset,
    applyStylePreset,
    resetStylePreset,
    insertSnippet,
    insertCustomImageTag,
    openInsertPalette,
    closeInsertPalette,
    renderInsertPalette,
    setInsertCategory,
    insertPaletteSnippet,
    openCanvasExpand,
    closeCanvasExpand,
    downloadSkill,
    toggleModal,
    setZoom,
    switchMobileTab,
    exportCurrentPage,
    exportPdfDocument
} from './controls.js';
import { handleImageDiagramUpload } from '../pipeline/vectorize.js';
import { processVlmDocument } from './vlm.js';
import { toggleMenu, closeMenus, handleMenuClick } from './menus.js';
import { copyMarkup, shareLink, downloadTxt } from './share.js';
import { resetAll } from './persist.js';
import { loadLocalFile, isNoteFile } from './notes.js';
import { showToast } from './toast.js';
import { syncRangeFill } from './controlSync.js';

/** True when the event target is a text-entry control (shortcuts then need Ctrl/Cmd). */
function isTypingTarget(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable) return true;
    if (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    if (t.tagName === 'INPUT') return !['range', 'checkbox', 'radio', 'button', 'file'].includes(t.type);
    return false;
}

/** Keyboard shortcuts. Ctrl/Cmd combos always work; bare keys only outside text fields. */
function handleShortcut(e) {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;

    if (key === 'Escape') {
        closeAllModals();
        closeMenus();
        return;
    }

    if (mod && !e.altKey) {
        const lower = key.length === 1 ? key.toLowerCase() : key;
        let handled = true;
        if (lower === 's') (e.shiftKey ? exportCurrentPage : exportPdfDocument)();
        else if (lower === 'k') openInsertPalette();
        else if (lower === 'e') openCanvasExpand();
        else if (key === 'Enter') regenerateSeed();
        else if (key === '=' || key === '+') setZoom(0.1);
        else if (key === '-' || key === '_') setZoom(-0.1);
        else if (key === '0') setZoom('reset');
        else handled = false;
        if (handled) e.preventDefault();
        return;
    }

    if (!mod && !e.altKey && key === '?' && !isTypingTarget(e.target)) {
        e.preventDefault();
        showShortcuts();
    }

    // Shift+T toggles light / dark (bare keys are ignored while typing).
    if (!mod && !e.altKey && e.shiftKey && key.toLowerCase() === 't' && !isTypingTarget(e.target)) {
        e.preventDefault();
        toggleTheme();
    }
}

/** Drag a .txt/.md file onto the editor to load it. */
function initDropZone() {
    const zone = document.getElementById('editorDropZone') || document.getElementById('docInput');
    if (!zone) return;
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    let depth = 0;
    zone.addEventListener('dragenter', (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth++;
        zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragover', (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    zone.addEventListener('dragleave', () => {
        depth = Math.max(0, depth - 1);
        if (depth === 0) zone.classList.remove('is-dragover');
    });
    zone.addEventListener('drop', async (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth = 0;
        zone.classList.remove('is-dragover');
        const file = e.dataTransfer.files && e.dataTransfer.files[0];
        if (!file) return;
        if (!isNoteFile(file)) {
            showToast('Only .txt or .md files can be dropped here', 'error');
            return;
        }
        await loadLocalFile(file);
    });
}

export function initEvents() {
    // Expose global helpers so inline onclick="..." attributes and data-action attributes both work
    if (typeof window !== 'undefined') {
        Object.assign(window, {
            scheduleRender,
            updateSlider,
            setInk,
            regenerateSeed,
            toggleVarianceInspector,
            loadPreset,
            applyStylePreset,
            resetStylePreset,
            insertSnippet,
            insertCustomImageTag,
            openInsertPalette,
            closeInsertPalette,
            insertPaletteSnippet,
            openCanvasExpand,
            closeCanvasExpand,
            downloadSkill,
            toggleModal,
            setZoom,
            switchMobileTab,
            exportCurrentPage,
            exportPdfDocument,
            flushRender,
            zoomFit,
            resetAll,
            handleImageDiagramUpload: (e) => handleImageDiagramUpload(e, scheduleRender),
            processVlmDocument: (e) => processVlmDocument(e, scheduleRender)
        });
    }

    const docInput = document.getElementById('docInput');
    if (docInput) {
        // Debounced: rendering is ~70ms, so wait for a typing pause.
        docInput.addEventListener('input', scheduleTypingRender);
    }

    // Delegated click handler for `[data-action]` elements
    document.addEventListener('click', (e) => {
        handleMenuClick(e);
        // Clicking a rendered page opens the expanded canvas viewer.
        const pageCanvas = e.target.closest('canvas.notebook-page-canvas');
        if (pageCanvas && !pageCanvas.closest('#canvasExpandModal')) {
            openCanvasExpand();
            return;
        }

        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const arg = btn.getAttribute('data-arg') || '';

        switch (action) {
            case 'preset':
            case 'loadPreset':
            case 'load-preset':
                loadPreset(arg);
                break;
            case 'stylePreset':
            case 'style-preset':
                applyStylePreset(arg);
                break;
            case 'stylePresetReset':
            case 'resetStylePreset':
                resetStylePreset();
                break;
            case 'snippet':
            case 'insertSnippet':
            case 'insert-snippet':
                insertSnippet(arg);
                break;
            case 'ink':
            case 'setInk':
                setInk(arg);
                break;
            case 'reseed':
            case 'regenerateSeed':
                regenerateSeed();
                break;
            case 'inspect':
            case 'toggleVarianceInspector':
            case 'toggle-inspector':
                toggleVarianceInspector();
                break;
            case 'modal':
            case 'toggleModal':
            case 'toggle-modal':
                toggleModal(arg || 'vlmModal');
                break;
            case 'exportPdf':
                exportPdfDocument();
                break;
            case 'exportPng':
            case 'exportCurrentPage':
            case 'export-page':
                exportCurrentPage();
                break;
            case 'insertCustomImage':
                insertCustomImageTag();
                break;
            case 'openInsertPalette':
                openInsertPalette();
                break;
            case 'closeInsertPalette':
                closeInsertPalette();
                break;
            case 'insertPaletteItem':
                insertPaletteSnippet(arg);
                break;
            case 'insertPaletteCategory':
                setInsertCategory(arg);
                break;
            case 'expandCanvas':
                openCanvasExpand();
                break;
            case 'closeExpandCanvas':
                closeCanvasExpand();
                break;
            case 'downloadSkill':
                downloadSkill();
                break;
            case 'zoom':
                setZoom(arg === 'reset' ? 'reset' : parseFloat(arg));
                break;
            case 'mobileTab':
                switchMobileTab(arg);
                break;
            case 'menu':
                toggleMenu(arg, btn);
                break;
            case 'copyMarkup':
                copyMarkup();
                break;
            case 'shareLink':
                shareLink();
                break;
            case 'downloadTxt':
                downloadTxt();
                break;
            case 'printPages':
                flushRender();
                window.print();
                break;
            case 'resetAll':
                resetAll();
                break;
            case 'toggleTheme':
                toggleTheme();
                break;
            case 'showShortcuts':
                showShortcuts();
                break;
            case 'closeShortcuts':
                closeShortcuts();
                break;
            case 'zoomFit':
                zoomFit();
                break;
            default:
                break;
        }
    });

    // Delegated range / select / checkbox input listener
    document.addEventListener('input', (e) => {
        const t = e.target;
        if (!t || t.id === 'docInput') return;
        if (t.type === 'range') {
            const suffix = t.id === 'slantAngle' ? '°' : '';
            updateSlider(t.id, suffix);
        } else if (t.tagName === 'SELECT' || t.type === 'checkbox') {
            if (t.id === 'fontArchetype') ensureFontThenRender(t.value);
            scheduleRender();
        }
    });

    // Insert palette search + modal dismissal
    const insertSearch = document.getElementById('insertPaletteSearch');
    if (insertSearch) {
        insertSearch.addEventListener('input', renderInsertPalette);
    }

    document.addEventListener('keydown', handleShortcut);
    initDropZone();
    syncRangeFill();

    const insertModal = document.getElementById('insertPaletteModal');
    if (insertModal) {
        insertModal.addEventListener('click', (e) => {
            if (e.target === insertModal) closeInsertPalette();
        });
    }
    const expandModal = document.getElementById('canvasExpandModal');
    if (expandModal) {
        expandModal.addEventListener('click', (e) => {
            if (e.target === expandModal) closeCanvasExpand();
        });
    }

    // File upload listeners
    const diagInput = document.getElementById('diagramUpload');
    if (diagInput) {
        diagInput.addEventListener('change', (e) => handleImageDiagramUpload(e, scheduleRender));
    }
    const vlmInput = document.getElementById('vlmImageInput');
    if (vlmInput) {
        vlmInput.addEventListener('change', (e) => processVlmDocument(e, scheduleRender));
    }
}

export default initEvents;
