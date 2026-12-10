/**
 * Light / dark theme.
 * The inline script in index.html sets html[data-theme] before first paint
 * (saved choice, else system preference). This module keeps the toggle button,
 * <meta name="theme-color"> and localStorage in step, and follows the system
 * preference live until the user picks a theme explicitly.
 */
const KEY = 'scriptforge:theme';
const META_COLOR = { dark: '#111111', light: '#f4f3ef' };

function readSaved() {
    try {
        const t = localStorage.getItem(KEY);
        return t === 'light' || t === 'dark' ? t : null;
    } catch {
        return null;
    }
}

export function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function syncChrome(theme) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', META_COLOR[theme]);
    const btn = document.getElementById('themeToggle');
    if (btn) {
        const next = theme === 'light' ? 'dark' : 'light';
        btn.setAttribute('aria-pressed', String(theme === 'light'));
        btn.setAttribute('aria-label', `Switch to ${next} theme`);
    }
}

export function setTheme(theme, { persist = true, animate = true } = {}) {
    const root = document.documentElement;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animate && !reduce) {
        root.classList.add('sf-theme-switching');
        setTimeout(() => root.classList.remove('sf-theme-switching'), 320);
    }
    root.setAttribute('data-theme', theme);
    syncChrome(theme);
    if (persist) {
        try { localStorage.setItem(KEY, theme); } catch { /* storage unavailable */ }
    }
    return theme;
}

export function toggleTheme() {
    return setTheme(currentTheme() === 'light' ? 'dark' : 'light');
}

export function initTheme() {
    if (!document.documentElement.hasAttribute('data-theme')) {
        setTheme(readSaved() || 'dark', { persist: false, animate: false });
    } else {
        syncChrome(currentTheme());
    }
    const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)');
    if (mq && mq.addEventListener) {
        mq.addEventListener('change', (e) => {
            if (!readSaved()) setTheme(e.matches ? 'light' : 'dark', { persist: false });
        });
    }
}
