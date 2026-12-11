/** Module Worker: runs the pure tracer off the main thread. Messages: {id, img:{data,width,height}, options}. */
import { traceImage } from './tracer.js';

self.onmessage = (e) => {
    const { id, img, options } = e.data || {};
    try {
        const res = traceImage(img, options, (label, f) => self.postMessage({ id, type: 'progress', label, f }));
        self.postMessage({ id, type: 'done', result: res });
    } catch (err) {
        self.postMessage({ id, type: 'error', message: String((err && err.message) || err) });
    }
};
