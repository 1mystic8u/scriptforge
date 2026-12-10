/**
 * Toast notifications. Appends `.sf-toast[data-tone]` into `#toastRegion`
 * (an aria-live region); falls back to the console if the region is missing.
 * Text is set via textContent only.
 */
const MAX_TOASTS = 4;

export function showToast(message, tone = 'ok', ms = 2400) {
    try {
        const region = typeof document !== 'undefined' ? document.getElementById('toastRegion') : null;
        if (!region) {
            (tone === 'error' ? console.warn : console.info)(`[ScriptForge] ${message}`);
            return null;
        }
        const toast = document.createElement('div');
        toast.className = 'sf-toast';
        toast.dataset.tone = tone;
        toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
        toast.textContent = String(message);
        region.appendChild(toast);

        // Keep the stack short.
        const all = region.querySelectorAll('.sf-toast');
        for (let i = 0; i < all.length - MAX_TOASTS; i++) all[i].remove();

        const dismiss = () => {
            if (!toast.isConnected) return;
            toast.classList.add('is-leaving');
            let removed = false;
            const done = () => { if (!removed) { removed = true; toast.remove(); } };
            toast.addEventListener('animationend', done, { once: true });
            toast.addEventListener('transitionend', done, { once: true });
            setTimeout(done, 400);
        };
        setTimeout(dismiss, Math.max(600, ms));
        return toast;
    } catch (err) {
        console.warn('[ScriptForge] toast failed:', err);
        return null;
    }
}

export default showToast;
