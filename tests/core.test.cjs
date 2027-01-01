'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { parse, audit, csv, MAX_BYTES } = require('../src/core.cjs');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, 'examples', f), 'utf8');

test('demo and corrected inputs reproduce exact totals', () => {
  const r = audit(read('products.csv'));
  assert.deepEqual([r.rows, r.products, r.errors, r.warnings, r.affectedRows], [10, 8, 3, 3, 5]);
  assert.deepEqual(
    r.issues.filter((i) => i.code === 'duplicate').map((i) => [i.line, i.relatedLine]),
    [[5, 3]],
  );
  assert.equal(audit(read('clean.csv')).issues.length, 0);
});
test('CSV quoting, escaped quotes, physical lines, BOM and CRLF', () => {
  const input = '\uFEFFTitle,SKU\r\n"Blue, ""green""\r\nline",a1\r\nNext,Ａ１\r\n';
  const p = parse(input);
  assert.equal(p.rows[1].cells[0], 'Blue, "green"\nline');
  assert.equal(p.rows[2].line, 4);
  const issue = audit(input).issues[0];
  assert.deepEqual([issue.code, issue.line, issue.relatedLine], ['duplicate', 4, 2]);
});
test('detect tab and semicolon, permit explicit separator', () => {
  assert.equal(audit('标题;货号\nA;A').separator, ';');
  assert.equal(audit('标题\t价格\nA\t0.0001').errors, 0);
  assert.equal(audit('Title;SKU\nA;a', ';').uniqueSkus, 1);
  assert.throws(() => parse('Title\nA', '|'));
});
test('group variant and image-only rows, but flag conflicting titles', () => {
  const input =
    'Handle,Title,Variant SKU,Variant Price,Image Src,Image Alt Text\np,T,x,20,,\np,,y,30,,\np,,,,https://example.org/p,Front';
  const r = audit(input);
  assert.equal(r.products, 1);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(
    audit(input + '\np,Q,z,10,,').issues.map((i) => i.code),
    ['conflict'],
  );
  assert.equal(audit('Handle,Title\np,\np,').errors, 1);
});
test('decimal comparisons are exact, no float rounding', () => {
  const r = audit(
    'Title,Price,Compare-at price\nA,99999999999999.9998,99999999999999.9999\nB,12,12.00\nC,-1,\nD,"1,200",\nE,0,0.01',
  );
  assert.equal(r.warnings, 1);
  assert.equal(r.errors, 2);
  assert.deepEqual(
    r.issues.map((i) => i.line),
    [4, 5, 3],
  );
});
test('bad URLs do not echo credentials or query strings', () => {
  const r = audit(
    'Title,Image URL,Alt\nA,https://user:secret@invalid.test/img?token=abc,label\nB,http://invalid.test/p?nick=hello,label',
  );
  assert.deepEqual(
    r.issues.map((i) => i.code),
    ['url', 'http'],
  );
  assert.doesNotMatch(JSON.stringify(r), /secret|token=|nick=/);
});
test('reports neutralize spreadsheet formula prefixes and quote commas', () => {
  const r = audit('Title,SKU\n"=SUM(1,2)",+abc\n@item,-foo');
  const output = csv(r.issues);
  assert.equal(r.warnings, 4);
  assert.ok(output.startsWith('\uFEFF'));
  for (const line of parse(output).rows.slice(1))
    for (const value of line.cells) assert.doesNotMatch(value, /^[=+\-@]/);
  assert.ok(output.includes("'=SUM(1,2)"));
});
test('reject malformed quotes, duplicate aliases, wrong row widths and oversize input', () => {
  for (const s of [
    'Title\n"open',
    'Title\n"end"x',
    'Title\nA"x',
    'SKU\nA',
    'Title,商品名\na,b',
    'Title\n',
    'Title\n\0',
    'x'.repeat(MAX_BYTES + 1),
  ]) {
    assert.throws(() => audit(s));
  }
  assert.equal(audit('Title,Price\nA,2,3').issues[0].code, 'columns');
});
test('CLI returns 0, 1 or 2 with structured output and optional strict mode', () => {
  const run = (...args) =>
    spawnSync(process.execPath, [path.join(root, 'cli.cjs'), ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(run('examples/clean.csv').status, 0);
  const bad = run('examples/products.csv', '--json');
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).errors, 3);
  assert.equal(run('absent.csv').status, 2);
  assert.equal(run('examples/clean.csv', '--csv', '--json').status, 2);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-'));
  try {
    const p = path.join(tmp, 'warnings.csv');
    fs.writeFileSync(p, 'Title,SKU\nA,');
    assert.equal(run(p).status, 0);
    assert.equal(run(p, '--strict').status, 1);
    fs.writeFileSync(p, Buffer.from([255]));
    assert.equal(run(p).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
test('detailed findings cap does not corrupt summary counts', () => {
  const r = audit('Title,SKU\n' + 'A,z\n'.repeat(6010));
  assert.equal(r.errors, 6009);
  assert.equal(r.omitted, 9);
  assert.equal(r.issues.length, 6000);
});

test('late errors are not crowded out by a large batch of warnings', () => {
  const r = audit('Title,SKU,Price\n' + 'Product,,0\n'.repeat(6100) + 'Bad,SKU-1,oops\n');
  assert.equal(r.errors, 1);
  assert.equal(r.warnings, 6100);
  assert.equal(r.issues[0].code, 'price');
  assert.equal(r.issues[0].line, 6102);
  assert.equal(r.omitted, 101);
});
test('round-trip: quotes, delimiters, newlines and Unicode in 250 records', () => {
  const items = Array.from({ length: 250 }, (_, k) => [
    'Item ' + k + ', "手作"\n第二行',
    'sku-' + k,
    '✨',
  ]);
  const raw = [['Title', 'SKU', 'Remarks'], ...items]
    .map((row) => row.map((v) => '"' + v.replaceAll('"', '""') + '"').join(','))
    .join('\r\n');
  assert.deepEqual(
    parse(raw)
      .rows.slice(1)
      .map((r) => r.cells),
    items,
  );
  assert.equal(audit(raw).errors, 0);
});

const { catalog } = require('../src/core.cjs');
test('catalog picks exactly two products, two variant prices and no private metadata', () => {
  const list = catalog(read('clean.csv'));
  assert.deepEqual(list, {
    choices: [
      { title: '月白茶盏', line: 2, price: '68.00 起', variants: 2 },
      { title: '竹茶盘', line: 4, price: '119.00', variants: 1 },
    ],
    warnings: 0,
  });
  assert.doesNotMatch(JSON.stringify(list), /example\.org|TEA-01|TR-01/);
  assert.equal('choices' in audit(read('clean.csv')), false);
});
test('catalog rejects broken CSV and identifies the first offending line', () => {
  assert.throws(() => catalog(read('products.csv')), /3 个错误.+第 5 行/);
  assert.throws(() => catalog('Title,Handle\nA,p\nB,p'), /第 3 行/);
  assert.throws(() => catalog('Title,Price\nA,-12'), /第 2 行/);
});
test('image continuation rows do not count as variants or invalidate a price', () => {
  const list = catalog(
    'Title,Handle,Price,Image Src,Alt\nCup,A,0.00,https://example.org/a.jpg,Cup\n,a,,https://example.org/b.jpg,Detail',
  );
  assert.deepEqual(list.choices, [{ title: 'Cup', line: 2, variants: 1, price: '0.00' }]);
});
test('catalog does not guess the price of an unpriced variant', () => {
  const list = catalog('Title;Handle;Price\nT;test;199.00\n;test;\nSingle;single;0.00\n;single;0');
  assert.equal(list.warnings, 1);
  assert.deepEqual(
    list.choices.map((p) => p.price),
    ['', '0.00'],
  );
});
test('catalog preserves exact minimum prices, including large decimals and currencies left unspecified', () => {
  const list = catalog(
    'Title\tHandle\tPrice\nTea\tCup\t99999999999999.9999\n\tcup\t99999999999999.9998\nTray\ttray\t119.5',
  );
  assert.deepEqual(
    list.choices.map((p) => p.price),
    ['99999999999999.9998 起', '119.5'],
  );
  assert.deepEqual(
    catalog('Title\nOne\nTwo').choices.map((p) => p.price),
    ['', ''],
  );
});
