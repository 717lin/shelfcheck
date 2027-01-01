'use strict';
const fs = require('node:fs');
const path = require('node:path');

const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const template = read('src/screen.html');
const core = read('src/core.cjs');
const data = JSON.stringify({
  demo: read('examples/products.csv'),
  clean: read('examples/clean.csv'),
}).replaceAll('<', '\\u003c');
if (
  /<\/script/i.test(core) ||
  !template.includes('/* CORE_MODULE */') ||
  !template.includes('/* DEMO_DATA */ null')
)
  throw new Error('Review the inline script markers.');
const bundle = template
  .replace('/* CORE_MODULE */', () => '\n' + core)
  .replace('/* DEMO_DATA */ null', () => data);
if (process.argv.includes('--check')) {
  if (bundle !== read('index.html')) {
    console.error('Rebuild with node build.cjs');
    process.exitCode = 1;
  } else console.log('OK: index.html matches the core, UI and sample files.');
} else {
  fs.writeFileSync(path.join(__dirname, 'index.html'), bundle);
  console.log('Built offline index.html (' + Buffer.byteLength(bundle) + ' bytes).');
}
