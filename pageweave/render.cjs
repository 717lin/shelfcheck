#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const weave = require('./src/model.cjs');
const [source, target, ...other] = process.argv.slice(2);
if (!source || !target || other.length || !/\.html?$/i.test(target)) {
  console.error('Usage: node render.cjs draft.json output.html (new file only)');
  process.exitCode = 2;
} else {
  try {
    if (!fs.statSync(source).isFile() || fs.statSync(source).size > weave.MAX_JSON)
      throw Error('Expected a JSON file up to 16 MiB.');
    const draft = weave.readDraft(
      new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(source)),
    );
    const html = weave.render(draft);
    fs.writeFileSync(target, html, { flag: 'wx', encoding: 'utf8' });
    console.log('Exported ' + draft.items.length + ' products · ' + Buffer.byteLength(html) + ' bytes');
  } catch (err) {
    console.error(
      err.code === 'EEXIST'
        ? 'Choose a new output path: file already exists.'
        : err.code
          ? 'Cannot read input or write output.'
          : err.message,
    );
    process.exitCode = 1;
  }
}
