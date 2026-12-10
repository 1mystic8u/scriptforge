/**
 * Dropdown menus: `.sf-menu[data-menu]` containers toggled via
 * `<button data-action="menu" data-arg="name">`. Closes on outside click, Esc
 * and after an item inside the open menu is activated.
 */

function allMenus() {
    return Array.from(document.querySelectorAll('[data-menu]'));
}

function triggerFor(menu) {
    return menu.querySelector('[data-action="menu"]');
}

export function closeMenus(except = null) {
    for (const menu of allMenus()) {
        if (menu === except) continue;
        menu.classList.remove('is-open');
        triggerFor(menu)?.setAttribute('aria-expanded', 'false');
    }
}

export function anyMenuOpen() {
    return allMenus().some((m) => m.classList.contains('is-open'));
}

/** Toggles a menu: the one named by `arg`, else the closest ancestor `[data-menu]` of `trigger`. */
export function toggleMenu(arg, trigger) {
    let menu = null;
    if (arg) menu = document.querySelector(`[data-menu="${CSS.escape(arg)}"]`);
    if (!menu && trigger) menu = trigger.closest('[data-menu]');
    if (!menu) return;
    const willOpen = !menu.classList.contains('is-open');
    closeMenus(menu);
    menu.classList.toggle('is-open', willOpen);
    (triggerFor(menu) || trigger)?.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
}

/**
 * Called from the delegated click handler for every click. Closes menus on
 * outside clicks and after an item (non-trigger action/label) inside is used.
 */
export function handleMenuClick(e) {
    if (!anyMenuOpen()) return;
    const insideMenu = e.target.closest('[data-menu]');
    if (!insideMenu) { closeMenus(); return; }
    const isTrigger = e.target.closest('[data-action="menu"]');
    if (!isTrigger && e.target.closest('.sf-menu-list')) {
        // Defer so the item's own handler (and file inputs inside labels) still run.
        setTimeout(() => closeMenus(), 0);
    }
}
