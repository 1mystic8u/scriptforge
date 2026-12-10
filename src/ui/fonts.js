/**
 * Targeted font loading for the canvas renderer. Canvas text never triggers
 * `document.fonts.ready`, so we explicitly load the faces an archetype draws with
 * (see ALLOGRAPH_ARCHETYPES) plus the UI face, bounded by a timeout.
 */
import { ALLOGRAPH_ARCHETYPES } from '../core/config.js';

const FONT_TIMEOUT_MS = 1500;
const loaded = new Set();

function specsFor(family) {
    const arch = ALLOGRAPH_ARCHETYPES[family];
    const specs = new Set();
    if (arch) {
        arch.variants.forEach((name, i) => specs.add(`${arch.variantWeights[i] || '400'} 27px "${name}"`));
    } else {
        specs.add(`27px "${family}"`);
    }
    return [...specs];
}

export function isArchetypeLoaded(family) {
    return loaded.has(family);
}

/** Resolves when the archetype fonts (and Inter) are loaded, or after the timeout. */
export function loadArchetypeFonts(family = 'Caveat') {
    if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') {
        return Promise.resolve();
    }
    const jobs = [...specsFor(family), '400 14px "Inter"'].map((spec) =>
        document.fonts.load(spec).catch(() => [])
    );
    const all = Promise.all(jobs).then(() => { loaded.add(family); });
    const timeout = new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS));
    return Promise.race([all, timeout]);
}
