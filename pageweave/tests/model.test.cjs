'use strict';
const { test } = require('node:test');
const a = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const W = require('../src/model.cjs');
const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const draft = () => W.readDraft(read('examples/studio.json'));
const run = (...args) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pageweave-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return (name) => path.join(dir, name);
};
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
test('the offline editor is built from the checked-in sources', () => {
  const r = run('build.cjs', '--check');
  a.equal(r.status, 0, r.stderr);
  const ui = read('index.html');
  a.match(ui, /<iframe[^>]*sandbox="allow-same-origin"/);
  a.doesNotMatch(ui, /allow-scripts|<script[^>]+src=/i);
});
test('regenerating the sample produces the same complete HTML, without a network dependency', () => {
  const src = draft(),
    before = JSON.stringify(src),
    html = W.render(src);
  a.equal(html, read('examples/studio.html'));
  a.equal(JSON.stringify(src), before);
  a.equal(html.match(/<article>/g).length, 3);
  a.equal(html.match(/<svg /g).length, 4);
  a.match(html, /name="viewport"/);
  a.match(html, /@media\(max-width:520px\)/);
  a.match(html, /script-src 'none'; connect-src 'none'/);
  a.doesNotMatch(html, /<(?:script|iframe|form|link)\b|(?:src|href)="https?:/i);
  a.match(html, /href="#collection"/);
  a.match(html, /href="#top"/);
});
test('each theme has a separate fixed palette, with unique SVG IDs per page', () => {
  const src = draft(),
    pages = new Set();
  for (const [name, theme] of Object.entries(W.themes)) {
    src.theme = name;
    const html = W.render(src);
    a.ok(html.includes('--ink:' + theme.ink));
    const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
    a.equal(ids.length, new Set(ids).size);
    for (const [, ref] of html.matchAll(/url\(#([^)]+)\)/g)) a.ok(ids.includes(ref));
    pages.add(html);
  }
  a.equal(pages.size, 3);
});
test('one product, hidden prices and blank CTA stay meaningful', () => {
  const src = draft();
  src.showPrices = false;
  src.items = src.items.slice(0, 1);
  src.cta = '';
  const html = W.render(src);
  a.match(html, />01 ITEM</);
  a.doesNotMatch(html, /class="price"|¥ 168|class="cta"/);
  a.equal(src.items[0].price, '¥ 168');
});
test('JSON round-trip tolerates a UTF-8 BOM and projects only editable fields', () => {
  const src = draft(),
    other = draft();
  other.privateNotes = 'not part of this format';
  other.items[1].secretText = 'never render this';
  const clean = W.readDraft('\ufeff' + JSON.stringify(other));
  a.deepEqual(clean, src);
  a.doesNotMatch(W.render(clean), /never render this/);
});
test('escape text in titles, attributes and product descriptions', () => {
  const src = draft();
  src.brand = '</title><script>bad</script>';
  src.subtitle = '" <tag> & "';
  src.items[0].title = "O'Keefe <img>";
  src.items[0].image = png;
  const html = W.render(src);
  a.match(html, /&lt;\/title&gt;&lt;script&gt;/);
  a.match(html, /content="&quot; &lt;tag&gt; &amp; &quot;"/);
  a.match(html, /alt="O&#39;Keefe &lt;img&gt;"/);
  a.doesNotMatch(html, /<script>|<tag>/i);
});
test('only explicit HTTPS product links and simple contact addresses are accepted', () => {
  const src = draft();
  src.contact = 'mailto:studio+hello@example.com';
  src.items[0].url = 'https://example.com/茶?x=1&y=2';
  const html = W.render(src);
  a.match(html, /href="mailto:studio\+hello@example.com"/);
  a.match(html, /https:\/\/example.com\/%E8%8C%B6\?x=1&amp;y=2/);
  a.match(html, /rel="noopener noreferrer"/);
  for (const link of [
    '//example.com',
    'http://example.com',
    'https:///bad',
    'https://user:pass@example.com',
    'mailto:studio@example.com',
    'file:///here',
    'data:text/html,abc',
    'https://ex ample.com',
    'https://example.com/"',
    'javascript:void(0)',
  ]) {
    src.items[0].url = link;
    a.equal(W.cleanLink(link), '', link);
    a.throws(() => W.render(src), /商品 1 链接/);
  }
  a.equal(W.cleanLink('mailto:a@example.com?subject=x', true), '');
});
test('the preview exposes only internal buttons; external destinations exist only in the export', () => {
  const src = draft();
  src.contact = 'https://example.com/contact';
  src.items[1].url = 'https://example.com/item/2';
  const view = W.render(src, true);
  a.doesNotMatch(view, /<a\b|example\.com|<script\b/);
  a.match(view, /data-jump="collection"/);
  a.match(view, /data-jump="top"/);
  a.match(W.render(src), /https:\/\/example.com\/item\/2/);
});
test('unfinished text and URLs stay editable but cannot be published', () => {
  const src = draft();
  src.brand = '  ';
  src.items[0].url = 'not-a-link';
  const saved = W.readDraft(JSON.stringify(src));
  a.equal(saved.items[0].url, src.items[0].url);
  a.doesNotMatch(W.render(saved, true), /not-a-link/);
  a.throws(() => W.render(saved), /站点名/);
  saved.brand = 'A';
  a.throws(() => W.render(saved), /商品 1 链接/);
  saved.items[0].url = '';
  saved.items[0].title = '';
  a.throws(() => W.render(saved), /商品 1 名称/);
});
test('reject unsupported versions, enum values, invalid fields and product counts', () => {
  const s = draft();
  for (const v of [
    null,
    [],
    { ...s, version: 'v99' },
    { ...s, theme: 'constructor' },
    { ...s, theme: [] },
    { ...s, showPrices: 'yes' },
    { ...s, brand: 7 },
    { ...s, cta: 'x'.repeat(37) },
    { ...s, footer: 'x\u0000y' },
    { ...s, items: [] },
    { ...s, items: [null] },
    { ...s, items: Array(7).fill(s.items[0]) },
    { ...s, items: [{ ...s.items[0], art: '__proto__' }] },
  ]) {
    a.throws(() => W.validate(v));
  }
  s.items.push(...s.items);
  a.equal(W.render(s).match(/<article>/g).length, 6);
});
test('reject malformed or oversized JSON measuring UTF-8 bytes rather than code units', () => {
  a.throws(() => W.readDraft('{"unfinished":'), /有效的 JSON/);
  a.throws(() => W.readDraft('茶'.repeat(Math.ceil(W.MAX_JSON / 3))), /16 MiB/);
});
test('embedded images: permit a small PNG but reject remote, vector, malformed and oversized payloads', () => {
  a.equal(W.raster(png), png);
  for (const s of [
    'https://example.com/p.png',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'data:image/png;base64,AA!A',
    png.replace('png', 'jpeg'),
    png.slice(0, -1),
    'data:image/webp;base64,YWJjZGVmZ2hpamts',
    'data:image/png;base64,' + 'A'.repeat((4 * W.MAX_IMAGE) / 3 + 4),
  ]) {
    a.throws(() => W.raster(s));
  }
});
test('CLI writes a standalone page and never overwrites an existing file', (t) => {
  const file = tmp(t)('new page.html');
  const out = run('render.cjs', 'examples/studio.json', file);
  a.equal(out.status, 0, out.stderr);
  a.equal(fs.readFileSync(file, 'utf8'), read('examples/studio.html'));
  fs.writeFileSync(file, 'keep me');
  const again = run('render.cjs', 'examples/studio.json', file);
  a.equal(again.status, 1);
  a.match(again.stderr, /already exists/);
  a.equal(fs.readFileSync(file, 'utf8'), 'keep me');
});
test('CLI rejects bad UTF-8, unfinished drafts and invalid arguments without writing output', (t) => {
  const p = tmp(t),
    input = p('source.json'),
    out = p('store.html');
  a.equal(run('render.cjs').status, 2);
  a.equal(run('render.cjs', 'examples/studio.json', p('store.js')).status, 2);
  for (const x of [Buffer.from([0xc3, 0x28]), JSON.stringify({ ...draft(), headline: '' }), '{}']) {
    fs.writeFileSync(input, x);
    a.equal(run('render.cjs', input, out).status, 1);
    a.equal(fs.existsSync(out), false);
  }
});

const { catalog } = require('../../src/core.cjs');
test('go from a checked CSV to an editable, non-networked, two-product page', () => {
  const source = draft();
  const selection = catalog(read('../examples/clean.csv')).choices;
  const shop = W.fromCatalog(source, selection, '¥');
  a.equal(shop.items.length, 2);
  a.deepEqual(
    shop.items.map((p) => [p.title, p.price]),
    [
      ['月白茶盏', '¥ 68.00 起'],
      ['竹茶盘', '¥ 119.00'],
    ],
  );
  a.equal(shop.brand, source.brand);
  a.equal(shop.theme, source.theme);
  a.equal(source.items.length, 3);
  const html = W.render(W.readDraft(JSON.stringify(shop)));
  a.match(html, /月白茶盏/);
  a.match(html, /¥ 68.00 起/);
  a.match(html, /¥ 119.00/);
  a.match(html, />02<\/text>/);
  a.doesNotMatch(html, /undefined|NaN|TEA-01|example\.org|TR-01/);
});
test('respect the six-item cap and never truncate a selected name', () => {
  const choice = { title: 'very long '.repeat(9), price: '', line: 25 };
  a.throws(() => W.fromCatalog(draft(), [choice]), /第 25 行/);
  for (const list of [[], Array(7).fill(choice)])
    a.throws(() => W.fromCatalog(draft(), list), /1 到 6/);
  a.throws(() => W.fromCatalog(draft(), [choice], '&'), /货币/);
});
test('selection leaves unknown prices blank, even with a currency, and escapes names', () => {
  const csv = 'Title,Cost,Supplier\n"<b>静物\n二号</b>",152,NotForDisplay';
  const shop = W.fromCatalog(draft(), catalog(csv).choices, '$');
  a.equal(shop.items[0].title, '<b>静物 二号</b>');
  a.equal(shop.items[0].price, '');
  const html = W.render(shop);
  a.doesNotMatch(html, /NotForDisplay|<b>静物|class="price"/);
  a.match(html, /&lt;b&gt;静物 二号/);
});
test('choosing from a long catalog keeps exactly the requested data in the JSON', () => {
  const csv =
    'Title,SKU,Price\n' +
    Array.from({ length: 25000 }, (_, i) => 'Product ' + i + ',SKU-' + i + ',' + i).join('\n');
  const picks = catalog(csv).choices;
  const data = W.fromCatalog(draft(), [picks[0], picks[24999]]);
  a.deepEqual(
    data.items.map((v) => v.title),
    ['Product 0', 'Product 24999'],
  );
  a.deepEqual(
    data.items.map((v) => v.price),
    ['0', '24999'],
  );
  a.doesNotMatch(JSON.stringify(data), /SKU-|Product 12345/);
});
