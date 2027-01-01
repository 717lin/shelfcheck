'use strict';
// Same pure module for the offline UI and the CLI. No fetches or persistence.
const ShelfCheck = (() => {
  const MAX_BYTES = 5 * 1024 * 1024;
  const aliases = {
    title: [
      'Title',
      'Product title',
      'Product name',
      '商品名',
      '商品名称',
      '标题',
      '商品标题',
      '产品名称',
    ],
    handle: ['URL handle', 'Handle', 'Slug', '商品链接标识', '网址标识', '商品标识'],
    sku: ['SKU', 'Variant SKU', '商品编码', '货号', '款号'],
    price: ['Price', 'Variant Price', '售价', '价格', '商品价格'],
    compare: ['Compare-at price', 'Compare at price', 'Variant Compare At Price', '原价', '划线价'],
    image: ['Product image URL', 'Image Src', 'Image URL', '主图链接', '图片链接', '图片地址'],
    alt: ['Image alt text', 'Image Alt', 'Alt', '图片描述', '替代文本', '图片替代文本'],
    option: ['Option1 value', 'Option1 Value', '规格值', '规格'],
  };
  const norm = (x) => x.normalize('NFKC').trim().toLowerCase();
  const headerKey = (x) => norm(x).replace(/[\s_-]+/g, ' ');
  const headerMap = new Map(
    Object.entries(aliases).flatMap(([name, keys]) => keys.map((k) => [headerKey(k), name])),
  );
  const names = {
    title: '标题',
    handle: '商品标识',
    sku: 'SKU',
    price: '售价',
    compare: '划线价',
    image: '图片地址',
    alt: '图片描述',
    option: '规格',
  };
  const help = {
    columns: '字段数量与表头不同。检查本行的分隔符及引号，含逗号的值必须用双引号包围。',
    title: '首条商品记录没有标题。填入名称，或给变体提供已出现过的商品标识。',
    handle: '商品标识为空，无法可靠地把变体归到同一个商品。',
    slug: '标识里混有空格、斜杠或网址参数。请确认这里填的是路径片段。',
    conflict: '相同标识出现了不同的商品标题。确认是同款变体还是重用了标识。',
    duplicate: 'SKU 在另一条记录中出现。核实是否为不同规格误用了同一个编码。',
    missing_sku: '商品行缺少 SKU。若需要同步库存，请指定唯一的商品编码。',
    missing_price: '没有填写售价。请确认是否真要留空，不要让默认价格意外生效。',
    price: '请填写非负数值，使用小数点，不含币种、空格或千位分隔符。',
    compare: '划线价没有高于实际售价。请检查是否将两列填反，或移除无效的划线价。',
    url: '需要完整的 HTTP 或 HTTPS 图片网址，且不应包含登录信息。这里只查格式，不访问图片。',
    http: '图片链接仍使用 HTTP。确认源站支持 HTTPS 后再替换。',
    image: '这个商品的所有行都缺少图片链接。确认是否需要补主图。',
    alt: '图片缺少替代文本。用简短的语句说明主体、颜色和款式。',
    formula: '该字段可能被表格软件当成公式。确认内容，并将对应列设置为纯文本。',
  };
  function guess(text) {
    const count = new Map([
      [',', 0],
      ['\t', 0],
      [';', 0],
    ]);
    let quote = false,
      has = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quote && text[i + 1] === '"') {
          i++;
          continue;
        }
        quote = !quote;
      } else if (!quote && count.has(c)) count.set(c, count.get(c) + 1);
      else if (!quote && (c === '\r' || c === '\n')) {
        if (has) break;
      }
      if (!/\s/.test(c)) has = true;
    }
    return [...count].sort((a, b) => b[1] - a[1])[0][0];
  }
  function parse(input, split = 'auto') {
    if (typeof input !== 'string' || new TextEncoder().encode(input).byteLength > MAX_BYTES)
      throw Error('文件上限为 5 MiB。');
    if (input.includes('\0')) throw Error('检测到二进制内容。请另存为 UTF-8 CSV。');
    const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const sep = split === 'auto' ? guess(text) : split;
    if (![',', ';', '\t'].includes(sep)) throw Error('请选择逗号、分号或制表符。');
    const rows = [];
    let row = [],
      field = '',
      line = 1,
      start = 1,
      quoted = false,
      closed = false,
      cells = 0;
    function pushField() {
      if (row.length >= 256 || ++cells > 500000)
        throw Error('文件超过 256 列或 500,000 个单元格，请先拆分。');
      row.push(field);
      field = '';
      closed = false;
    }
    function pushRow() {
      pushField();
      if (row.length !== 1 || row[0].trim() !== '') rows.push({ line: start, cells: row });
      if (rows.length > 25001) throw Error('最多检查 25,000 条商品记录。');
      row = [];
      start = line + 1;
    }
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            quoted = false;
            closed = true;
          }
        } else {
          field += ch;
          if (ch === '\n') line++;
        }
      } else if (ch === sep) pushField();
      else if (ch === '\n') {
        pushRow();
        line++;
      } else if (closed) throw Error('第 ' + line + ' 行：右引号后有多余字符。');
      else if (ch === '"') {
        if (field) throw Error('第 ' + line + ' 行：双引号需要放在字段开头。');
        quoted = true;
      } else field += ch;
      if (field.length > 65536) throw Error('第 ' + line + ' 行的单元格超过 65,536 个字符单元。');
    }
    if (quoted) throw Error('第 ' + start + ' 行开始的引号没有闭合。');
    if (row.length || field || closed) pushRow();
    if (rows.length < 2) throw Error('需要表头和至少一条商品记录。');
    return { rows, separator: sep };
  }
  function amount(s) {
    if (!/^\d{1,14}(?:\.\d{1,4})?$/.test(s)) return null;
    const [int, decimal = ''] = s.split('.');
    return BigInt(int + decimal.padEnd(4, '0'));
  }
  const dangerous = (s) => /^[\u0000-\u0020]*[=+\-@\t\r]/.test(s);
  const short = (v) => Array.from(v).slice(0, 112).join('');
  function analyze(input, split, collect) {
    const { rows, separator } = parse(input, split);
    const [header, ...records] = rows;
    const cols = Object.create(null);
    header.cells.forEach((word, i) => {
      const k = headerMap.get(headerKey(word));
      if (!k) return;
      if (k in cols) throw Error('发现两列对应「' + names[k] + '」，请保留一列后再检查。');
      cols[k] = i;
    });
    if (!('title' in cols)) throw Error('找不到商品标题列。请使用 Title、商品名称或标题。');
    const problems = { error: [], warning: [] },
      skus = new Map(),
      groups = new Map(),
      badRows = new Set();
    let err = 0,
      warn = 0;
    function add(row, level, code, column, value = '', relatedLine = null) {
      if (column === 'image' && value)
        value = value.replace(/^(https?:\/\/)[^/]*@/i, '$1[redacted]@').split(/[?#]/)[0];
      if (level === 'error') err++;
      else warn++;
      badRows.add(row.line);
      if (problems[level].length >= 6000) return;
      problems[level].push({
        line: row.line,
        level,
        code,
        field: column ? names[column] : '整行',
        item: short(row.item),
        value: short(value),
        relatedLine,
        message: help[code],
      });
    }
    for (const row of records) {
      const value = (k) => (row.cells[cols[k]] || '').trim();
      const t = value('title'),
        h = value('handle'),
        sku = value('sku'),
        img = value('image');
      row.item = sku || t || h || '未命名';
      if (row.cells.length !== header.cells.length) {
        add(row, 'error', 'columns', '', row.cells.length + ' / ' + header.cells.length);
        continue;
      }
      const key = h ? 'id:' + norm(h) : 'line:' + row.line;
      let group = groups.get(key);
      if (!group) {
        group = {
          first: row,
          title: t,
          hasImage: false,
          variants: 0,
          unpriced: false,
          min: null,
          max: null,
          display: '',
        };
        groups.set(key, group);
        if (!t) add(row, 'error', 'title', 'title');
      } else if (t && group.title && norm(t) !== norm(group.title)) {
        add(row, 'error', 'conflict', 'title', t, group.first.line);
      }
      group.hasImage ||= Boolean(img);
      if ('handle' in cols && !h) add(row, 'warning', 'handle', 'handle');
      if (h && /[\s/?#\\]/.test(h)) add(row, 'warning', 'slug', 'handle', h);
      const imageOnly = img && !t && !sku && !value('price') && !value('option') && group.first !== row;
      for (const k of ['sku', 'title', 'handle', 'alt']) {
        if (dangerous(value(k))) add(row, 'warning', 'formula', k, value(k));
      }
      if (sku) {
        const id = norm(sku);
        if (skus.has(id)) add(row, 'error', 'duplicate', 'sku', sku, skus.get(id));
        else skus.set(id, row.line);
      } else if (!imageOnly && 'sku' in cols) add(row, 'warning', 'missing_sku', 'sku');
      const raw = value('price'),
        was = value('compare');
      const actual = amount(raw),
        before = amount(was);
      if (collect && !imageOnly) {
        group.variants++;
        if (actual === null) group.unpriced = true;
        else {
          if (group.min === null || actual < group.min) {
            group.min = actual;
            group.display = raw;
          }
          if (group.max === null || actual > group.max) group.max = actual;
        }
      }
      if (!raw && 'price' in cols && !imageOnly) add(row, 'warning', 'missing_price', 'price');
      if (raw && actual === null) add(row, 'error', 'price', 'price', raw);
      if (was && before === null) add(row, 'error', 'price', 'compare', was);
      if (before !== null && actual !== null && before <= actual)
        add(row, 'warning', 'compare', 'compare', was);
      if (img) {
        try {
          if (!/^https?:\/\/[^/\s]+/i.test(img) || /\s/.test(img)) throw Error();
          const url = new URL(img);
          if (!url.hostname || url.username || url.password) throw Error();
          if (url.protocol === 'http:') add(row, 'warning', 'http', 'image', img);
        } catch {
          add(row, 'error', 'url', 'image', img);
        }
        if (!value('alt')) add(row, 'warning', 'alt', 'alt');
      }
    }
    if ('image' in cols)
      for (const g of groups.values()) if (!g.hasImage) add(g.first, 'warning', 'image', 'image');
    // Keep actionable errors ahead of earlier warnings when a file is large.
    const issues = problems.error.concat(problems.warning).slice(0, 6000);
    issues.sort((a, b) => (a.level === b.level ? a.line - b.line : a.level === 'error' ? -1 : 1));
    // Selection mode is intentionally separate from the report: never export SKU,
    // supplier columns, original image URLs or other metadata into a web page.
    if (collect) {
      if (err) {
        const first = issues[0];
        throw Error(
          'CSV 有 ' +
            err +
            ' 个错误，请先用 ShelfCheck 修正。第 ' +
            first.line +
            ' 行：' +
            first.message,
        );
      }
      const choices = Array.from(groups.values(), (g) => ({
        title: g.title,
        line: g.first.line,
        variants: g.variants,
        price: g.unpriced || g.min === null ? '' : g.display + (g.min !== g.max ? ' 起' : ''),
      }));
      return { choices, warnings: warn };
    }
    return {
      version: 1,
      rows: records.length,
      products: groups.size,
      uniqueSkus: skus.size,
      affectedRows: badRows.size,
      errors: err,
      warnings: warn,
      columns: Object.keys(cols).map((k) => names[k]),
      separator: separator === '\t' ? 'TAB' : separator,
      omitted: err + warn - issues.length,
      issues,
    };
  }
  const audit = (input, split = 'auto') => analyze(input, split, false);
  const catalog = (input, split = 'auto') => analyze(input, split, true);
  function csv(issues) {
    const escape = (s) => {
      const t = String(s ?? '').replace(/[\r\n]+/g, ' ');
      return '"' + (dangerous(t) ? "'" : '') + t.replace(/"/g, '""') + '"';
    };
    const rows = [
      ['原始行', '严重程度', '检查项', '商品或SKU', '字段', '问题值', '关联行', '修正建议'],
      ...issues.map((i) => [
        i.line,
        i.level,
        i.code,
        i.item,
        i.field,
        i.value,
        i.relatedLine,
        i.message,
      ]),
    ];
    return '\uFEFF' + rows.map((r) => r.map(escape).join(',')).join('\r\n') + '\r\n';
  }
  return { audit, catalog, parse, csv, MAX_BYTES };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ShelfCheck;
