/**
 * Share links, clipboard and file helpers.
 * Markup is deflate-raw compressed + base64url encoded into `#doc=`; browsers
 * without CompressionStream fall back to `#doc=raw:<encodeURIComponent(text)>`.
 */
import { showToast } from './toast.js';

const HASH_KEY = '#doc=';
const RAW_PREFIX = 'raw:';
const MAX_URL_CHARS = 60000;

function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

async function pipeThrough(bytes, stream) {
    const out = new Blob([bytes]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Encodes markup into the payload that follows `#doc=`. */
export async function encodeDoc(text) {
    if (typeof CompressionStream === 'function') {
        try {
            const packed = await pipeThrough(new TextEncoder().encode(text), new CompressionStream('deflate-raw'));
            return bytesToBase64Url(packed);
        } catch { /* fall through to plain encoding */ }
    }
    return RAW_PREFIX + encodeURIComponent(text);
}

/** Decodes a `#doc=` payload back to markup (throws on malformed input). */
export async function decodeDoc(payload) {
    if (payload.startsWith(RAW_PREFIX)) return decodeURIComponent(payload.slice(RAW_PREFIX.length));
    if (typeof DecompressionStream !== 'function') throw new Error('DecompressionStream unsupported');
    const bytes = await pipeThrough(base64UrlToBytes(payload), new DecompressionStream('deflate-raw'));
    return new TextDecoder().decode(bytes);
}

/** Returns the shared document in the current URL hash, or null. */
export async function readSharedDoc() {
    const hash = typeof location !== 'undefined' ? location.hash : '';
    if (!hash.startsWith(HASH_KEY)) return null;
    try {
        return await decodeDoc(hash.slice(HASH_KEY.length));
    } catch (err) {
        console.warn('[ScriptForge] shared link could not be decoded:', err.message);
        showToast('That share link could not be read', 'error');
        return null;
    }
}

export function clearShareHash() {
    try {
        history.replaceState(null, '', location.pathname + location.search);
    } catch { /* ignore */ }
}

/** Copies text via the async clipboard API, falling back to a hidden textarea. */
export async function copyText(text) {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch { /* try the fallback */ }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    } catch {
        return false;
    }
}

function editorText() {
    return document.getElementById('docInput')?.value ?? '';
}

export async function copyMarkup() {
    const ok = await copyText(editorText());
    showToast(ok ? 'Markup copied to clipboard' : 'Could not copy markup', ok ? 'ok' : 'error');
}

export async function shareLink() {
    const payload = await encodeDoc(editorText());
    const url = `${location.origin}${location.pathname}${HASH_KEY}${payload}`;
    const ok = await copyText(url);
    if (!ok) showToast('Could not copy the share link', 'error');
    else if (url.length > MAX_URL_CHARS) showToast('Share link copied, but it is very long and may not open everywhere', 'info', 4200);
    else showToast('Share link copied');
    return url;
}

export function downloadTxt() {
    const blob = new Blob([editorText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'scriptforge-notes.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast('Notes downloaded');
}
