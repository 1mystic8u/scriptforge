/**
 * Image Tracer UI (`#vlmModal`): drop / pick / paste an image, trace it locally (worker with a main-thread
 * fallback), preview the pen strokes, tweak the controls and insert an encoded
 * `[DIAGRAM: custom_image | trace=...]` line into the note (it persists with the note text).
 * Nothing is uploaded; no network access.
 */
import { loadImageFile, runTrace } from '../pipeline/vectorize.js';
import { makeTraceTag, MAX_TRACE_CHARS } from '../pipeline/traceCodec.js';
import { insertAtCursor } from './controls.js';
import { showToast } from './toast.js';

const $ = (id) => document.getElementById(id);
const ui = { ready: false, img: null, name: '', result: null, job: null, timer: 0, busy: false, schedule: null };

function settings() {
    const v = (id, d) => { const n = Number($(id)?.value); return Number.isFinite(n) ? n : d; };
    return {
        mode: $('vlmMode')?.value || 'auto',
        detail: v('vlmDetail', 50) / 100,
        smooth: v('vlmSmooth', 50) / 100,
        minLength: v('vlmMinLen', 10),
        invert: !!$('vlmInvert')?.checked,
        fill: !!$('vlmFill')?.checked,
        maxSide: 720,
        maxPoints: 2200
    };
}

function setBusy(on, text) {
    ui.busy = on;
    $('vlmProgress')?.classList.toggle('hidden', !on);
    if (on && text && $('vlmProgressText')) $('vlmProgressText').textContent = text;
}

function paintRange(el) {
    if (!el) return;
    const min = Number(el.min) || 0, max = Number(el.max) || 100;
    el.style.setProperty('--p', `${((Number(el.value) - min) / (max - min)) * 100}%`);
}

/** Catmull-Rom spline through points as cubic segments. */
function strokePath(ctx, pts, closed) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) { ctx.lineTo(pts[1][0], pts[1][1]); return; }
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        ctx.bezierCurveTo(
            p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
            p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
            p2[0], p2[1]
        );
    }
    if (closed) ctx.closePath();
}

function drawPreview() {
    const cv = $('vlmPreview');
    const wrap = cv?.parentElement;
    if (!cv) return;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    const r = ui.result;
    if (!r || !r.strokes.length) { wrap?.classList.remove('has-trace'); return; }
    wrap?.classList.add('has-trace');
    const pad = 14;
    const s = Math.min((cv.width - pad * 2) / r.width, (cv.height - pad * 2) / r.height);
    const ox = (cv.width - r.width * s) / 2, oy = (cv.height - r.height * s) / 2;
    g.fillStyle = '#fbfaf5';
    g.fillRect(0, 0, cv.width, cv.height);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#1b3b8c';
    for (const st of r.strokes) {
        g.lineWidth = st.fill ? 0.9 : 1.6;
        g.globalAlpha = st.fill ? 0.75 : 0.95;
        g.beginPath();
        strokePath(g, st.pts.map((p) => [ox + p[0] * s, oy + p[1] * s]), st.closed);
        g.stroke();
    }
    g.globalAlpha = 1;
}

function updateStats() {
    const el = $('vlmStats');
    const ins = $('vlmInsert');
    const r = ui.result;
    if (!el) return;
    if (!ui.img) { el.textContent = ''; if (ins) ins.disabled = true; return; }
    if (!r) return;
    if (!r.strokes.length) {
        el.textContent = r.stats && r.stats.blank
            ? 'No marks found: the page looks blank. Try Invert, a different mode, or a higher detail.'
            : 'No clear strokes found. Try Line art or Photo mode, more detail, or a shorter minimum stroke length.';
        if (ins) ins.disabled = true;
        return;
    }
    const code = makeTraceTag(r, '');
    const kb = (code.length / 1024).toFixed(1);
    el.textContent = `${r.stats.strokes} strokes, ${r.stats.points} points (${r.mode === 'photo' ? 'photo edges' : 'line art'}), ${kb} KB in note, ${r.stats.ms} ms`;
    if (ins) ins.disabled = code.length > MAX_TRACE_CHARS;
    if (code.length > MAX_TRACE_CHARS) el.textContent += '. Too large: lower the detail.';
}

function retrace(delay = 120) {
    if (!ui.img) return;
    clearTimeout(ui.timer);
    ui.timer = setTimeout(() => {
        if (ui.job) ui.job.cancel();
        setBusy(true, 'Tracing...');
        const job = runTrace(ui.img, settings(), (label) => { if (ui.job === job) setBusy(true, `${label}...`); });
        ui.job = job;
        job.promise.then((res) => {
            if (ui.job !== job || !res) return;
            ui.job = null;
            setBusy(false);
            ui.result = res;
            drawPreview();
            updateStats();
        }).catch((err) => {
            if (ui.job === job) ui.job = null;
            setBusy(false);
            showToast(`Trace failed: ${err && err.message ? err.message : err}`, 'error');
        });
    }, delay);
}

async function loadFile(file) {
    if (!file) return;
    try {
        setBusy(true, 'Reading image...');
        ui.img = await loadImageFile(file);
        ui.name = file.name || 'image';
        ui.result = null;
        retrace(0);
    } catch (err) {
        setBusy(false);
        ui.img = null;
        showToast(err && err.message ? err.message : 'Could not read that image.', 'error', 4200);
        updateStats();
    }
}

function insertTrace() {
    const r = ui.result;
    if (!r || !r.strokes.length) return;
    const base = String(ui.name || '').replace(/\.[a-z0-9]+$/i, '');
    const tag = makeTraceTag(r, base ? `Traced: ${base}` : 'Traced figure');
    if (!tag || tag.length > MAX_TRACE_CHARS) { showToast('Trace is too large to insert. Lower the detail.', 'error'); return; }
    insertAtCursor(`\n${tag}\n`);
    $('docInput')?.dispatchEvent(new Event('input', { bubbles: true }));
    if (typeof ui.schedule === 'function') ui.schedule();
    $('vlmModal')?.classList.add('hidden');
    showToast(`Inserted ${r.stats.strokes} strokes`, 'ok');
}

function resetModal() {
    if (ui.job) { ui.job.cancel(); ui.job = null; }
    clearTimeout(ui.timer);
    ui.img = null; ui.result = null; ui.name = '';
    setBusy(false);
    drawPreview();
    updateStats();
}

function initTracerUi() {
    if (ui.ready || typeof document === 'undefined') return;
    const modal = $('vlmModal');
    if (!modal) return;
    ui.ready = true;

    for (const id of ['vlmDetail', 'vlmSmooth', 'vlmMinLen']) {
        const el = $(id);
        if (!el) continue;
        paintRange(el);
        el.addEventListener('input', () => {
            paintRange(el);
            const out = $(`${id}Val`);
            if (out) out.textContent = el.value;
            retrace();
        });
    }
    for (const id of ['vlmMode', 'vlmInvert', 'vlmFill']) $(id)?.addEventListener('change', () => retrace(0));
    $('vlmInsert')?.addEventListener('click', insertTrace);

    const drop = $('vlmDrop');
    if (drop) {
        ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-dragover'); }));
        ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-dragover'); }));
        drop.addEventListener('drop', (e) => {
            const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (f) loadFile(f); else showToast('Drop an image file.', 'error');
        });
    }
    // Paste works while the tracer is open (and not typing in a text field).
    document.addEventListener('paste', (e) => {
        if (modal.classList.contains('hidden')) return;
        const items = (e.clipboardData && e.clipboardData.items) || [];
        for (const it of items) {
            if (it.kind === 'file' && /^image\//.test(it.type)) {
                e.preventDefault();
                loadFile(it.getAsFile());
                return;
            }
        }
    });
    // Reset and focus whenever the modal opens.
    let wasHidden = modal.classList.contains('hidden');
    new MutationObserver(() => {
        const hidden = modal.classList.contains('hidden');
        if (hidden !== wasHidden) {
            wasHidden = hidden;
            // Focus on open is handled by src/ui/modalFocus.js (first visible control).
            if (hidden) resetModal();
        }
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    updateStats();
}

/** `#vlmImageInput` change handler (wired in events.js). */
export async function processVlmDocument(event, scheduleRenderCallback) {
    initTracerUi();
    if (typeof scheduleRenderCallback === 'function') ui.schedule = scheduleRenderCallback;
    const input = event && event.target;
    const file = input && input.files && input.files[0];
    if (!file) return;
    await loadFile(file);
    try { input.value = ''; } catch { /* ignore */ }
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initTracerUi, { once: true });
    else initTracerUi();
}

export default processVlmDocument;
