/**
 * Keeps derived control visuals in sync with control values:
 *  - range fill (`--p` CSS var, percentage of value within min..max)
 *  - `val_<id>` readout labels
 *  - active/pressed state helper shared by buttons
 */

const SLIDER_SUFFIX = { slantAngle: '°' };

export function sliderSuffix(id) {
    return SLIDER_SUFFIX[id] || '';
}

/** Sets `--p` on one range input, or on every range when called with no argument. */
export function syncRangeFill(el) {
    const ranges = el ? [el] : Array.from(document.querySelectorAll('input[type="range"]'));
    for (const r of ranges) {
        const min = parseFloat(r.min);
        const max = parseFloat(r.max);
        const lo = Number.isFinite(min) ? min : 0;
        const hi = Number.isFinite(max) ? max : 100;
        const v = parseFloat(r.value);
        const pct = hi > lo && Number.isFinite(v) ? Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100)) : 0;
        r.style.setProperty('--p', `${pct.toFixed(2)}%`);
    }
}

/** Refreshes the `val_<id>` readout for a range input. */
export function syncSliderLabel(id) {
    const el = document.getElementById(id);
    const label = document.getElementById('val_' + id);
    if (el && label) label.textContent = el.value + sliderSuffix(id);
}

/** Refreshes every slider label and fill (after programmatic value changes). */
export function syncAllSliders() {
    document.querySelectorAll('input[type="range"]').forEach((r) => {
        if (r.id) syncSliderLabel(r.id);
    });
    syncRangeFill();
}

/** Toggles the design-system active state alongside aria-pressed. */
export function setActiveState(el, active) {
    if (!el) return;
    el.classList.toggle('is-active', Boolean(active));
    el.setAttribute('aria-pressed', active ? 'true' : 'false');
}
