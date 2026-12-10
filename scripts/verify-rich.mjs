import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeRichNote } from '../src/render/markdown/normalize.js';

const N = (s) => normalizeRichNote(s).text;
const dec = (s) => decodeURIComponent(s);
const FIX = process.env.RICH_FIXTURE || new URL('./qa/fixtures/rich-note.md', import.meta.url).pathname;

// frontmatter
{
    const r = normalizeRichNote('---\ntitle: "Hi: there"\ntags: [a, "b c"]\norder: 9\nlist:\n  - x\n  - y\ncolor: blue\n---\n# H\n');
    assert.deepEqual(r.meta, { title: 'Hi: there', tags: ['a', 'b c'], order: 9, list: ['x', 'y'], color: 'blue' });
    assert.equal(r.text.trim(), '# H');
    assert.equal(N('---\n\ntext\n'), '[HR]\n\ntext\n');
}

// fences
{
    const t = N('```mermaid\ngraph TD\n A-->B\n```\n```python\nx = "<b>&lt;"\n```\n```\nplain\n```\n```math\na\n b\n```\n~~~svg\n<svg>\n<g/></svg>\n~~~');
    const L = t.split('\n');
    assert.equal(L.length, 5);
    assert.equal(dec(L[0].match(/src=([^\]|]+)\]/)[1]), 'graph TD\n A-->B');
    assert.match(L[1], /^\[DIAGRAM: code \| lang=python \| src=/);
    assert.equal(dec(L[1].match(/src=([^\]]+)\]$/)[1]), 'x = "<b>&lt;"');
    assert.match(L[2], /lang=text/);
    assert.equal(L[3], '$$ a b $$');
    assert.equal(L[4], '[DIAGRAM: svg | <svg> <g/></svg>]');
    assert.ok(N('```js\nunterminated\nmore').includes('src=unterminated%0Amore'));
}

// math
assert.equal(N('\\[\n\\begin{a}\nx\n\\end{a}\n\\]'), '$$ \\begin{a} x \\end{a} $$');
assert.equal(N('\\[ x^2 \\]'), '$$ x^2 $$');
assert.equal(N('$$\na\n b\n$$'), '$$ a b $$');
assert.equal(N('$$a\nb$$ tail'), '$$ a b $$\ntail');
assert.equal(N('$$x$$'), '$$x$$');
assert.equal(N('see \\(a^2\\) and $x &lt; y$ &lt;'), 'see $a^2$ and $x < y$ <');
assert.equal(N('$a&times;b$ &times;'), '$a&times;b$ ×');

// hr
assert.equal(N('a\n\n---\n***\n_ _ _\n---PAGE---'), 'a\n\n[HR]\n[HR]\n[HR]\n---PAGE---');
assert.equal(N('<hr>\n<hr/>'), '[HR]\n[HR]');

// tables
{
    const t = N('| A | B \\| x | C |\n|:--|:-:|--:|\n| $a|b$ | **y** | 3 |\n| only |\n\nafter');
    const L = t.split('\n');
    assert.equal(L[1], '');
    const d = JSON.parse(dec(L[0].match(/data=(\S+)\]$/)[1]));
    assert.deepEqual(d.header, ['A', 'B | x', 'C']);
    assert.deepEqual(d.align, ['left', 'center', 'right']);
    assert.deepEqual(d.rows, [['$a|b$', '**y**', '3'], ['only', '', '']]);
    const t2 = N('A | B\n--- | ---\n1 | 2');
    assert.match(t2, /^\[DIAGRAM: mdtable \| data=/);
    const t3 = N('<table><tr><th>H1</th><th align="right">H2</th></tr>\n<tr><td>a&lt;</td><td>b</td></tr></table>');
    const d3 = JSON.parse(dec(t3.match(/data=(\S+)\]$/)[1]));
    assert.deepEqual(d3.header, ['H1', 'H2']);
    assert.deepEqual(d3.rows, [['a<', 'b']]);
}

// html
{
    const t = N('<div class="fig">\n<svg viewBox="0 0 1 1">\n<text>a &lt; b</text>\n</svg>\n<p class="fig-cap">Cap &amp; more</p>\n</div>\nafter');
    const L = t.split('\n');
    assert.equal(L.length, 2);
    assert.match(L[0], /^\[DIAGRAM: svg \| caption=Cap%20%26%20more \| <svg viewBox="0 0 1 1"> <text>a &lt; b<\/text> <\/svg>\]$/);
    assert.equal(L[1], 'after');
    const t2 = N('<figure><svg></svg><svg></svg><figcaption>one</figcaption></figure>');
    assert.equal(t2.split('\n').length, 2);
    assert.ok(!/caption=/.test(t2.split('\n')[0]));
    assert.equal(N('<div>\nHello <b>x</b><br>there &amp; &#65;&#x42;\n</div>'), 'Hello **x**\nthere & AB');
    assert.equal(N('<img src="a b.png" alt="Alt">'), '[DIAGRAM: image | src=a%20b.png | alt=Alt]');
    assert.equal(N('<details>\n<summary><b>Try</b> it</summary>\n\n$$\nx\n$$\n\n</details>'), '**▸ Try it**\n\n$$ x $$\n');
    assert.equal(N('a <i>b</i> <code>c</code> <del>d</del> <span>e</span> x&nbsp;y &hellip;&mdash;'), 'a *b* `c` ~~d~~ e x y …—');
    assert.equal(N('List<int> and a < b'), 'List<int> and a < b');
}

// lists
assert.equal(N('- a\n    - b\n        - c\n- d'), '- a\n  - b\n    - c\n- d');
assert.equal(N('1. a\n   - b\n\t- c'), '1. a\n  - b\n    - c');
assert.equal(N('- a\n  more text\n    and more\n- b'), '- a more text and more\n- b');
assert.equal(N('- [ ] t\n- [x] u'), '- [ ] t\n- [x] u');

// quotes
assert.equal(N('>text\n>> deep\n> [!NOTE] Title\n>\n> - i\n>   - j\n> $$\n> a\n> $$'), '> text\n> > deep\n> [!NOTE] Title\n>\n> - i\n>   - j\n> $$ a $$');

// untouched ScriptForge syntax
{
    const s = '[DIAGRAM: grid | a=b]\n[sketch: line 1\n- not a list\n$$ x\n]\n[PAGEBREAK]\n[PAGE: 2]\n# Head\nplain';
    assert.equal(N(s), s);
}

// idempotence + fixture
{
    const fx = fs.readFileSync(FIX, 'utf8');
    const t0 = performance.now();
    const r = normalizeRichNote(fx);
    const dt = performance.now() - t0;
    assert.ok(dt < 20, 'fixture too slow: ' + dt);
    assert.equal(N(r.text), r.text, 'idempotent');
    assert.equal(r.meta.order, 9);
    assert.deepEqual(r.meta.tags, ['deep-learning', 'week-9', 'autoencoders']);
    const L = r.text.split('\n');
    assert.ok(L.some((l) => /^\[DIAGRAM: svg \| caption=Squeeze/.test(l)));
    assert.equal(L.filter((l) => l.startsWith('[DIAGRAM: mdtable')).length, 3);
    assert.equal(L.filter((l) => l.startsWith('[DIAGRAM: mermaid')).length, 2);
    assert.equal(L.filter((l) => l.startsWith('[DIAGRAM: code')).length, 2);
    assert.ok(L.includes('> [!NOTE]') && L.includes('> [!TIP]'));
    assert.ok(L.includes('[HR]'));
    assert.ok(L.includes('**▸ Try it yourself: eigenvalues 6, 3, 1. How much variance does one component keep?**'));
    assert.ok(L.some((l) => /^\$\$ \\begin\{aligned\}/.test(l)));
    assert.ok(L.includes('TeX delimiters: $a^2+b^2=c^2$ and'));
    assert.ok(L.includes('  - nested bullet') && L.includes('  - 9.0 Week-9 map'));
    assert.ok(!/<\/?(div|svg|details|summary)/.test(r.text.replace(/\[DIAGRAM: svg[^\n]*/g, '')));
    assert.ok(!r.text.split('\n').some((l) => l.includes('\n')));
    console.log('fixture ms', dt.toFixed(2));
}

console.log('verify-rich OK');
