/**
 * Shared focus management for every `.sf-modal` dialog.
 *
 * Watches the `hidden` class on each modal. When a dialog opens, focus moves to its
 * first visible control (or `[data-autofocus]`) unless the dialog already focused
 * something inside itself; Tab / Shift+Tab cycle within the topmost open dialog;
 * when it closes, focus returns to the element that was focused before it opened.
 */

const FOCUSABLE = [
    'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])', 'textarea:not([disabled])', 'summary',
    '[tabindex]:not([tabindex="-1"])'
].join(',');

const openStack = [];
const returnTo = new WeakMap();

function isVisible(el) {
    if (!el || el.closest('.hidden') || el.classList.contains('sr-only')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
}

function focusables(modal) {
    return Array.from(modal.querySelectorAll(FOCUSABLE)).filter(isVisible);
}

function isOpen(modal) {
    return !modal.classList.contains('hidden');
}

function onOpen(modal) {
    if (!openStack.includes(modal)) openStack.push(modal);
    const active = document.activeElement;
    if (active && !modal.contains(active)) returnTo.set(modal, active);
    // Let the dialog's own script focus something first (e.g. a search field).
    requestAnimationFrame(() => {
        if (!isOpen(modal)) return;
        const current = document.activeElement;
        if (current && modal.contains(current) && isVisible(current)) return;
        const target = modal.querySelector('[data-autofocus]') || focusables(modal)[0];
        if (target && isVisible(target)) target.focus({ preventScroll: true });
        else {
            modal.setAttribute('tabindex', '-1');
            modal.focus({ preventScroll: true });
        }
    });
}

function onClose(modal) {
    const idx = openStack.indexOf(modal);
    if (idx !== -1) openStack.splice(idx, 1);
    const back = returnTo.get(modal);
    returnTo.delete(modal);
    const active = document.activeElement;
    const focusLost = !active || active === document.body || modal.contains(active);
    if (back && focusLost && document.contains(back) && isVisible(back)) {
        restoreFocus(back);
    }
}

/** Hand focus back without leaving the trigger's tooltip stuck open. */
function restoreFocus(el) {
    if (el.hasAttribute('data-tip')) {
        el.classList.add('sf-tip-off');
        const clear = () => {
            el.classList.remove('sf-tip-off');
            el.removeEventListener('pointerleave', clear);
            el.removeEventListener('blur', clear);
            el.removeEventListener('keydown', clear);
        };
        el.addEventListener('pointerleave', clear);
        el.addEventListener('blur', clear);
        el.addEventListener('keydown', clear);
    }
    try {
        el.focus({ preventScroll: true, focusVisible: false });
    } catch {
        el.focus({ preventScroll: true });
    }
}

function trapTab(event) {
    if (event.key !== 'Tab' || !openStack.length) return;
    const modal = openStack[openStack.length - 1];
    if (!isOpen(modal)) return;
    const items = focusables(modal);
    if (!items.length) {
        event.preventDefault();
        return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!modal.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
    }
}

export function initModalFocus() {
    const modals = document.querySelectorAll('.sf-modal');
    if (!modals.length || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver((records) => {
        for (const rec of records) {
            const modal = rec.target;
            const wasHidden = String(rec.oldValue || '').split(/\s+/).includes('hidden');
            const open = isOpen(modal);
            if (open && wasHidden) onOpen(modal);
            else if (!open && !wasHidden) onClose(modal);
        }
    });
    modals.forEach((modal) => {
        observer.observe(modal, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
        if (isOpen(modal)) onOpen(modal);
    });
    document.addEventListener('keydown', trapTab, true);
}

export default initModalFocus;
