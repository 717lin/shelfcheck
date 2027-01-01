#!/usr/bin/env node
'use strict';
const path = require('node:path'),
  fs = require('node:fs');
const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
const data = JSON.stringify(JSON.parse(read('examples/studio.json'))).replaceAll('<', '\\u003c');
const base = read('src/editor.html'),
  core = read('src/model.cjs'),
  catalog = read('../src/core.cjs');
const app = read('src/controller.js').replace('/* PRESET_DATA */ null', () => data);
if (
  !base.includes('/* CATALOG_MODULE */') ||
  !base.includes('/* MODEL_MODULE */') ||
  !base.includes('/* APP_MODULE */') ||
  !app.includes(data) ||
  /<\/script/i.test(catalog + core + app)
)
  throw Error('Check editor markers or inline scripts');
const html = base
  .replace('/* CATALOG_MODULE */', () => '\n' + catalog)
  .replace('/* MODEL_MODULE */', () => '\n' + core)
  .replace('/* APP_MODULE */', () => '\n' + app);
if (process.argv.includes('--check')) {
  if (read('index.html') !== html) {
    console.error('Run node build.cjs to rebuild.');
    process.exitCode = 1;
  } else console.log('OK: standalone editor matches the source files.');
} else {
  fs.writeFileSync(path.join(__dirname, 'index.html'), html);
  console.log('Offline editor: ' + Buffer.byteLength(html) + ' bytes');
}
