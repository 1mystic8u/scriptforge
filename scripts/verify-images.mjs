import assert from 'node:assert/strict';
import { normalizeRichNote } from '../src/render/markdown/normalize.js';
import { getImage, getImageSize } from '../src/render/imageCache.js';
import { renderCustomImage, estimateImageHeight } from '../src/render/diagrams/customImage.js';

const N = (s) => normalizeRichNote(s).text;

assert.equal(N('<img src="a b.png" alt="Alt">'), '[DIAGRAM: image | src=a%20b.png | alt=Alt]');
assert.equal(N('<img src="x.png" alt="A" width="300" height="200px" title="T t">'),
    '[DIAGRAM: image | src=x.png | alt=A | width=300 | height=200 | title=T%20t]');
assert.equal(N('<img src="x.png" width="50%">'), '[DIAGRAM: image | src=x.png | alt=]');
assert.equal(N('![Mark](assets/brand/ruled-mark.svg)'), '[DIAGRAM: image | src=assets%2Fbrand%2Fruled-mark.svg | alt=Mark]');
assert.equal(N('![A b](<my pic.png> "The title")'), '[DIAGRAM: image | src=my%20pic.png | alt=A%20b | title=The%20title]');
assert.equal(N("![](x.png 'T')"), '[DIAGRAM: image | src=x.png | alt= | title=T]');
assert.equal(N('text ![a](b.png) inline'), 'text ![a](b.png) inline');
assert.equal(N('a\n\n![x](y.png)\nb'), 'a\n\n[DIAGRAM: image | src=y.png | alt=x]\nb');

// Node: no Image -> error state, graceful
assert.equal(getImage('foo.png').status, 'error');
assert.equal(getImageSize('foo.png'), null);

const calls = [];
const handler = { get: (t, k) => (k in t ? t[k] : (...a) => { calls.push(k); }), set: (t, k, v) => { t[k] = v; return true; } };
const ctx = new Proxy({}, handler);
const rc = { rectangle() {}, line() {}, curve() {} };
const params = { src: encodeURIComponent('https://example.com/a_b.png'), alt: 'My_alt text', title: '', width: '200' };
const est = estimateImageHeight(params, 600);
const used = renderCustomImage(ctx, rc, params, 10, 10, 600, { count: 1 }, {}, { color: '#000', widthScale: 1 }, {});
assert.equal(est, used);
assert.ok(est > 40);
assert.equal(renderCustomImage(null, null, params, 0, 0, 600, { count: 1 }, {}, {}, {}) > 0, true);
assert.ok(estimateImageHeight({}, 500) > 0);
assert.ok(Number.isFinite(estimateImageHeight(null, 0)));
renderCustomImage(ctx, null, params, 0, 0, 600, undefined, undefined, undefined, undefined);
console.log('verify-images OK');
