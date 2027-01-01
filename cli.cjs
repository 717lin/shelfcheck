#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { audit, csv, MAX_BYTES } = require('./src/core.cjs');
function run(args) {
  const usage =
    'Usage: node cli.cjs products.csv [--strict] [--json | --csv] [--delimiter auto|comma|tab|semicolon]';
  if (args.includes('--help')) {
    console.log(usage);
    return 0;
  }
  let path = '',
    strict = false,
    mode = 'text',
    delimiter = 'auto';
  const separators = new Map([
    ['auto', 'auto'],
    ['comma', ','],
    ['tab', '\t'],
    ['semicolon', ';'],
  ]);
  for (let n = 0; n < args.length; n++) {
    const x = args[n];
    if (x === '--strict') strict = true;
    else if ((x === '--json' || x === '--csv') && mode === 'text') mode = x.slice(2);
    else if (x === '--delimiter' && separators.has(args[n + 1])) delimiter = separators.get(args[++n]);
    else if (!x.startsWith('-') && !path) path = x;
    else {
      console.error(usage);
      return 2;
    }
  }
  if (!path) {
    console.error(usage);
    return 2;
  }
  let raw;
  try {
    const stat = fs.statSync(path);
    if (!stat.isFile() || stat.size > MAX_BYTES) {
      console.error('Expected a CSV file up to 5 MiB.');
      return 2;
    }
    raw = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(path));
  } catch {
    console.error('Cannot read this file as UTF-8.');
    return 2;
  }
  let report;
  try {
    report = audit(raw, delimiter);
  } catch (err) {
    console.error(err.message);
    return 2;
  }
  if (mode === 'json') console.log(JSON.stringify(report, null, 2));
  else if (mode === 'csv') process.stdout.write(csv(report.issues));
  else {
    console.log(
      'ShelfCheck | rows: ' +
        report.rows +
        ' | products: ' +
        report.products +
        ' | errors: ' +
        report.errors +
        ' | warnings: ' +
        report.warnings,
    );
    for (const issue of report.issues.slice(0, 50)) {
      console.log(
        [
          issue.level,
          'line ' + issue.line,
          issue.field,
          issue.code,
          issue.relatedLine ? 'see line ' + issue.relatedLine : '',
          issue.message,
        ]
          .filter(Boolean)
          .join(' | '),
      );
    }
    if (report.errors + report.warnings > 50)
      console.log('Showing 50 findings. Use --json or split the file for more.');
  }
  if (report.omitted) console.error('Only the first 6,000 findings are included in exports.');
  return report.errors || (strict && report.warnings) ? 1 : 0;
}
process.exitCode = run(process.argv.slice(2));
