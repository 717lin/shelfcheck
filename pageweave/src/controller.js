'use strict';
const EXAMPLE = /* PRESET_DATA */ null;
const $ = (id) => document.getElementById(id);
const surface = $('fields');
let model = Weave.validate(EXAMPLE),
  section = 'page',
  current = 0,
  phone = window.innerWidth < 700,
  dirty = false;
let pending,
  renderTimer,
  toastTimer,
  fieldKey = '',
  lastEdit = 0,
  sequence = 0,
  imageTarget = null;
const undo = [],
  redo = [];
const item = () => model.items[current];
const copy = (d) => ({ ...d, items: d.items.map((p) => ({ ...p })) });
const entry = () => ({ model: copy(model), current });
function updateButtons() {
  $('undo').disabled = undo.length === 0;
  $('redo').disabled = redo.length === 0;
  $('status').textContent = dirty
    ? '尚未保存草稿'
    : model.brand === EXAMPLE.brand && !undo.length
      ? '示例草稿'
      : '草稿已载入或导出';
  $('status').classList.toggle('dirty', dirty);
}
function inform(text) {
  clearTimeout(toastTimer);
  $('message').textContent = text;
  toastTimer = setTimeout(() => ($('message').textContent = ''), 3500);
}
function alertUser(text) {
  $('issue').textContent = text;
  $('issue').hidden = !text;
  if (text) {
    if (document.body.classList.contains('focus')) toggleFull();
    inform(text);
  }
}
function capHistory(stack) {
  // Snapshots share immutable image strings. Limit the distinct image payload
  // in each stack so replacing many large cover photos won't grow indefinitely.
  if (stack.length > 40) stack.splice(0, stack.length - 40);
  const seen = new Set();
  let weight = 0;
  for (let i = stack.length - 1; i >= 0; i--) {
    const d = stack[i].model;
    for (const img of [d.image, ...d.items.map((p) => p.image)]) {
      if (img && !seen.has(img)) {
        weight += img.length;
        seen.add(img);
      }
    }
    if (weight > 21 * 1024 * 1024) {
      stack.splice(0, i + 1);
      return;
    }
  }
}
function checkpoint(key = '') {
  const now = Date.now();
  if (!key || key !== fieldKey || now - lastEdit > 900) {
    undo.push(entry());
    capHistory(undo);
  }
  redo.length = 0;
  fieldKey = key;
  lastEdit = now;
}
function changed(rebuild = true) {
  sequence++;
  dirty = true;
  alertUser('');
  updateButtons();
  if (rebuild) buildForm();
  clearTimeout(renderTimer);
  renderTimer = setTimeout(preview, rebuild ? 0 : 120);
}
function mutate(fn) {
  checkpoint();
  fn();
  changed();
}
function restore(from, to) {
  if (!from.length) return;
  to.push(entry());
  capHistory(to);
  const snapshot = from.pop();
  model = snapshot.model;
  current = snapshot.current;
  fieldKey = '';
  changed();
}
function ask(title, description, go) {
  pending = go;
  $('ask').textContent = title;
  $('details').textContent = description;
  $('confirm').showModal();
}
$('cancel').onclick = () => {
  pending = null;
  $('confirm').close();
};
$('confirm').oncancel = () => {
  pending = null;
};
$('yes').onclick = () => {
  const fn = pending;
  pending = null;
  $('confirm').close();
  if (fn) fn();
};
function make(parent, type, cl = '', text = '') {
  const el = document.createElement(type);
  el.className = cl;
  el.textContent = text;
  parent.append(el);
  return el;
}
function btn(parent, label, fn, cls = '') {
  const el = make(parent, 'button', cls, label);
  el.type = 'button';
  el.onclick = fn;
  return el;
}
function textField(target, k, name, multi = false, example = '') {
  const group = make(surface, 'label', 'field'),
    head = make(group, 'span', 'meter');
  make(head, 'span', '', name);
  const count = make(head, 'small', '', target[k].length + ' / ' + Weave.limits[k]);
  const input = make(group, multi ? 'textarea' : 'input', k);
  input.value = target[k];
  input.setAttribute('aria-label', name);
  input.maxLength = Weave.limits[k];
  input.placeholder = example;
  input.autocomplete = 'off';
  if (multi) input.rows = 2;
  const editKey = section + ':' + current + ':' + k;
  input.oninput = () => {
    checkpoint(editKey);
    target[k] = input.value;
    count.textContent = input.value.length + ' / ' + input.maxLength;
    if (k === 'title') {
      const label = surface.querySelector('.item-list button[aria-pressed="true"] span');
      if (label) label.textContent = input.value || '待命名商品';
    }
    changed(false);
  };
  input.onblur = () => {
    fieldKey = '';
  };
  return input;
}
function photo(target, isCover) {
  const row = make(surface, 'div', 'image-control');
  const caption = make(row, 'div', 'upload');
  make(caption, 'h3', '', isCover ? '封面图' : '商品图');
  make(caption, 'small', '', target.image ? '已嵌入本地图片' : '内置矢量插图');
  const controls = make(row, 'div', 'actions');
  if (target.image) btn(controls, '移除', () => mutate(() => (target.image = '')), 'plain tiny');
  btn(
    controls,
    target.image ? '更换图片' : '选本地图片',
    () => {
      imageTarget = { target, sequence };
      $('photo').click();
    },
    'tiny',
  );
  make(surface, 'p', 'hint', '支持 JPG、PNG、WebP，单张不超过 1.5 MiB。');
}
async function checkPhoto(url) {
  if (!url) return;
  const pic = new Image();
  pic.src = url;
  try {
    await pic.decode();
  } catch {
    throw Error('不能解码图片，请换用普通的 JPG、PNG 或 WebP。');
  }
  if (!pic.naturalWidth || !pic.naturalHeight || pic.naturalWidth * pic.naturalHeight > 24000000)
    throw Error('请将图片缩小到 2,400 万像素以内。');
}
function loadFile(f) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('读取图片失败。'));
    reader.readAsDataURL(f);
  });
}
$('photo').onchange = async (e) => {
  const photo = e.target.files[0],
    request = imageTarget;
  e.target.value = '';
  imageTarget = null;
  if (!photo || !request) return;
  try {
    if (!['image/jpeg', 'image/webp', 'image/png'].includes(photo.type) || photo.size > Weave.MAX_IMAGE)
      throw Error('请用不超过 1.5 MiB 的 JPG、PNG 或 WebP。');
    const url = Weave.raster(await loadFile(photo));
    await checkPhoto(url);
    if (request.sequence !== sequence) {
      inform('草稿已变化，请重新选择图片。');
      return;
    }
    mutate(() => (request.target.image = url));
    inform('图片已嵌入草稿');
  } catch (err) {
    alertUser(err.message);
  }
};
// Move only the preview, not the editor or the surrounding browser window.
function frameFocus(doc) {
  const scroller = doc?.scrollingElement;
  if (!scroller) return;
  if (section === 'page') scroller.scrollTop = 0;
  if (section === 'items') {
    const card = doc.querySelectorAll('article')[current];
    if (card) scroller.scrollTop += card.getBoundingClientRect().top - 20;
  }
}
function buildForm() {
  const pos = surface.scrollTop;
  surface.replaceChildren();
  for (const b of document.querySelectorAll('[data-tab]'))
    b.setAttribute('aria-pressed', String(b.dataset.tab === section));
  if (section === 'page') {
    const intro = make(surface, 'div', 'row');
    make(intro, 'h2', '', '网站内容');
    btn(intro, '从 CSV 选品', () => $('catalog').click(), 'tiny');
    textField(model, 'brand', '站点名');
    textField(model, 'label', '眉题', false, '选填');
    textField(model, 'headline', '主标题', true);
    textField(model, 'subtitle', '简介', true, '选填');
    textField(model, 'cta', '按钮文字', false, '留空则隐藏');
    photo(model, true);
    make(surface, 'hr');
    make(surface, 'h2', '', '导航与页脚');
    textField(model, 'section', '栏目标题');
    textField(model, 'contact', '联系链接', false, 'https://… 或 mailto:…');
    textField(model, 'footer', '页脚', true, '选填');
  } else if (section === 'items') {
    const row = make(surface, 'div', 'row');
    make(row, 'h2', '', '商品列表 · ' + model.items.length + ' / 6');
    const add = btn(
      row,
      '＋ 新增商品',
      () =>
        mutate(() => {
          current = model.items.length;
          model.items.push({
            title: '新品 ' + (current + 1),
            price: '',
            note: '',
            url: '',
            image: '',
            art: 'vase',
          });
        }),
      'tiny',
    );
    add.disabled = model.items.length >= 6;
    const importRow = make(surface, 'div', 'importRow');
    btn(importRow, '从 CSV 选品', () => $('catalog').click(), 'tiny');
    make(importRow, 'small', '', '本地检查 · 最多选 6 件');
    const list = make(surface, 'div', 'item-list');
    model.items.forEach((it, i) => {
      const pick = btn(list, '', () => {
        fieldKey = '';
        current = i;
        buildForm();
        frameFocus($('canvas').contentDocument);
      });
      make(pick, 'b', '', String(i + 1).padStart(2, '0'));
      make(pick, 'span', '', it.title || '待命名商品');
      pick.setAttribute('aria-pressed', String(current === i));
    });
    const order = make(surface, 'div', 'row'),
      left = make(order, 'div', 'actions');
    function move(step) {
      mutate(() => {
        const to = current + step;
        [model.items[current], model.items[to]] = [model.items[to], model.items[current]];
        current = to;
      });
    }
    btn(left, '上移', () => move(-1), 'tiny').disabled = current === 0;
    btn(left, '下移', () => move(1), 'tiny').disabled = current === model.items.length - 1;
    btn(
      order,
      '移除商品',
      () =>
        ask('移除当前商品？', '仅从本地草稿中移除，可点击撤销找回。', () =>
          mutate(() => {
            model.items.splice(current, 1);
            current = Math.min(current, model.items.length - 1);
          }),
        ),
      'tiny delete',
    ).disabled = model.items.length <= 1;
    const p = item();
    textField(p, 'title', '商品名称');
    textField(p, 'price', '展示价格', false, '例如 ¥ 128');
    textField(p, 'note', '商品介绍', true);
    textField(p, 'url', '商品链接', false, 'https://…  留空不显示');
    if (!p.image) {
      const wrap = make(surface, 'label', 'field');
      make(wrap, 'span', 'meter', '内置插图');
      const selector = make(wrap, 'select');
      for (const [id, name] of Object.entries(Weave.kinds)) selector.add(new Option(name, id));
      selector.value = p.art;
      selector.onchange = () => mutate(() => (p.art = selector.value));
    }
    photo(p, false);
  } else {
    make(surface, 'h2', '', '页面配色');
    make(surface, 'p', 'hint', '更改背景、按钮与插画的配色，不会修改你的照片。');
    const palette = make(surface, 'div', 'swatches');
    for (const [name, c] of Object.entries(Weave.themes)) {
      const b = btn(palette, c.label, () => {
        if (model.theme !== name) mutate(() => (model.theme = name));
      });
      b.setAttribute('aria-pressed', String(model.theme === name));
      const sample = make(b, 'span', 'preview');
      for (const value of [c.paper, c.soft, c.light, c.accent])
        make(sample, 'i').style.background = value;
    }
    const label = make(surface, 'label', 'check');
    const check = make(label, 'input');
    check.type = 'checkbox';
    check.checked = model.showPrices;
    check.onchange = () => mutate(() => (model.showPrices = check.checked));
    make(label, 'span', '', '显示商品价格');
    make(surface, 'hr');
    make(surface, 'h3', '', '发布前检查');
    make(
      surface,
      'p',
      'hint',
      '本工具只生成静态展示页。请把示例替换为自己的内容，确认图片可以公开，并移除照片中的隐私信息。',
    );
    make(
      surface,
      'p',
      'hint',
      '保存草稿会下载 JSON，方便下次继续编辑。导出网页会得到一份无需脚本即可打开的 HTML，外部链接在导出后生效。',
    );
  }
  surface.scrollTop = pos;
}
// Retain source rows only while the selection dialog is open. The page itself
// never receives raw CSV cells, SKU, image URLs, supplier names or other columns.
let choices = [],
  picked = new Set(),
  page = 0,
  onlyPicked = false;
const pageSize = 12;
const updateChoiceCount = () => {
  $('pickSummary').textContent = '已选 ' + picked.size + ' / 6';
  $('applyPicks').disabled = !picked.size;
};
function selectionError(reason = '') {
  $('pickError').hidden = !reason;
  $('pickError').textContent = reason;
}
function showChoices() {
  const needle = $('pickSearch').value.normalize('NFKC').trim().toLowerCase();
  const list = choices.filter(
    (p) => (!onlyPicked || picked.has(p)) && p.title.normalize('NFKC').toLowerCase().includes(needle),
  );
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  page = Math.max(0, Math.min(page, pages - 1));
  $('pickSelected').setAttribute('aria-pressed', String(onlyPicked));
  $('pageLabel').textContent = page + 1 + ' / ' + pages + ' · ' + list.length + ' 件';
  $('pickPrev').disabled = page === 0;
  $('pickNext').disabled = page + 1 >= pages;
  const box = $('options');
  box.replaceChildren();
  if (!list.length) make(box, 'p', '', onlyPicked ? '没有匹配的已选商品。' : '未找到匹配商品。');
  for (const p of list.slice(page * pageSize, (page + 1) * pageSize)) {
    const label = make(box, 'label');
    const check = make(label, 'input');
    check.type = 'checkbox';
    check.checked = picked.has(p);
    const name = make(label, 'span', '', p.title.slice(0, 80) + (p.title.length > 80 ? '…' : ''));
    const price = p.price ? ($('currency').value + ' ' + p.price).trim() : '不标价';
    make(name, 'small', '', '第 ' + p.line + ' 行 · ' + p.variants + ' 个规格 · ' + price);
    check.onchange = () => {
      selectionError();
      if (check.checked && picked.size === 6) {
        check.checked = false;
        selectionError('最多选 6 件，请先取消其他商品。');
      } else if (check.checked) picked.add(p);
      else picked.delete(p);
      if (onlyPicked) showChoices();
      else updateChoiceCount();
    };
  }
  box.scrollTop = 0;
  updateChoiceCount();
}
$('catalog').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const ticket = sequence;
  try {
    if (file.size > ShelfCheck.MAX_BYTES) throw Error('文件上限为 5 MiB。');
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    const parsed = ShelfCheck.catalog(raw);
    if (ticket !== sequence) {
      inform('草稿已变化，请重新选表。');
      return;
    }
    choices = parsed.choices;
    picked = new Set(choices.length <= 6 ? choices : []);
    onlyPicked = false;
    page = 0;
    $('pickSearch').value = '';
    $('currency').value = '';
    $('pickHint').textContent =
      '识别到 ' +
      choices.length +
      ' 件商品，' +
      parsed.warnings +
      ' 条提醒。' +
      (parsed.warnings ? '如有疑问请用 ShelfCheck 核对原表。' : '') +
      (choices.length <= 6 ? '默认已全选。' : '可搜索、跨页勾选。');
    alertUser('');
    selectionError();
    showChoices();
    $('pick').showModal();
  } catch (err) {
    alertUser('无法选品：' + (err instanceof TypeError ? '请使用 UTF-8 编码的 CSV。' : err.message));
  }
};
$('pickSearch').oninput = () => {
  page = 0;
  showChoices();
};
$('currency').onchange = showChoices;
$('pickSelected').onclick = () => {
  onlyPicked = !onlyPicked;
  page = 0;
  $('pickSearch').value = '';
  showChoices();
};
$('pickPrev').onclick = () => {
  page--;
  showChoices();
};
$('pickNext').onclick = () => {
  page++;
  showChoices();
};
$('pickCancel').onclick = () => $('pick').close();
$('pick').onclose = () => {
  choices = [];
  picked.clear();
  $('options').replaceChildren();
  $('pickSearch').value = '';
};
$('applyPicks').onclick = () => {
  try {
    const next = Weave.fromCatalog(
      model,
      choices.filter((p) => picked.has(p)),
      $('currency').value,
    );
    $('pick').close();
    mutate(() => {
      model = next;
      section = 'items';
      current = 0;
      surface.scrollTop = 0;
    });
    inform('已选入 ' + next.items.length + ' 件商品。请替换插图，核对售价和币种。');
  } catch (err) {
    selectionError(err.message);
  }
};
function fit() {
  const a = $('stage').getBoundingClientRect();
  if (!a.width || !a.height) return;
  const compact = window.innerWidth <= 800;
  const border = phone ? 10 : 2;
  const logical = phone ? 390 : 1120;
  const space = a.width - (compact ? 24 : 46) - border;
  const scale = Math.max(0.15, Math.min(1, space / logical));
  const h = Math.min(
    phone ? 844 * scale : Infinity,
    Math.max(120, a.height - (compact ? 21 : 42) - border),
  );
  const v = $('viewport'),
    f = $('canvas');
  v.classList.toggle('phone', phone);
  v.style.width = Math.floor(logical * scale + border) + 'px';
  v.style.height = Math.floor(h + border) + 'px';
  f.style.width = logical + 'px';
  f.style.height = Math.ceil(h / scale) + 'px';
  f.style.transform = 'scale(' + scale + ')';
  $('desk').setAttribute('aria-pressed', String(!phone));
  $('phone').setAttribute('aria-pressed', String(phone));
}
function preview() {
  try {
    const markup = Weave.render(model, true);
    // Inline sandboxed markup also works when opening the editor via file://.
    const frame = $('canvas');
    const previous = frame.contentDocument?.scrollingElement?.scrollTop || 0;
    // Scripts in the frame stay disabled. Only the parent handles preview actions.
    frame.onload = () => {
      const doc = frame.contentDocument;
      if (!doc?.scrollingElement) return;
      doc.scrollingElement.scrollTop = previous;
      if (section === 'items') frameFocus(doc);
      doc.addEventListener('click', (e) => {
        const target = e.target.closest('button[data-jump]')?.dataset.jump;
        if (target === 'top') doc.scrollingElement.scrollTop = 0;
        if (target === 'collection')
          doc.scrollingElement.scrollTop += doc
            .getElementById('collection')
            .getBoundingClientRect().top;
      });
      doc.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.body.classList.contains('focus')) toggleFull();
      });
    };
    frame.srcdoc = markup;
    fit();
  } catch (err) {
    alertUser(err.message);
  }
}
function toggleFull() {
  const mode = document.body.classList.toggle('focus');
  $('expand').textContent = mode ? '返回编辑' : '全页预览';
  fit();
}
function saveFile(name, payload, type) {
  const href = URL.createObjectURL(new Blob([payload], { type }));
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}
$('open').onclick = () => $('draft').click();
$('draft').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const ticket = sequence;
  try {
    if (file.size > Weave.MAX_JSON) throw Error('草稿最大 16 MiB。');
    const data = Weave.readDraft(
      new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
    );
    for (const str of [data.image, ...data.items.map((p) => p.image)]) await checkPhoto(str);
    if (ticket !== sequence) {
      inform('编辑内容已变化，请重新打开草稿。');
      return;
    }
    const apply = () => {
      checkpoint();
      model = data;
      current = 0;
      section = 'page';
      surface.scrollTop = 0;
      frameFocus($('canvas').contentDocument);
      changed();
      dirty = false;
      updateButtons();
      inform('已载入草稿');
    };
    if (dirty) ask('用导入的草稿替换当前内容？', '建议先保存目前编辑的版本。替换后也可以撤销。', apply);
    else apply();
  } catch (err) {
    alertUser('无法打开草稿：' + err.message);
  }
};
$('save').onclick = () => {
  try {
    const json = JSON.stringify(Weave.validate(model, { draft: true }), null, 2) + '\n';
    if (new Blob([json]).size > Weave.MAX_JSON) throw Error('草稿大于 16 MiB，请减少图片。');
    saveFile('pageweave.json', json, 'application/json;charset=utf-8');
    fieldKey = '';
    dirty = false;
    updateButtons();
    inform('已请求下载 JSON，请保留文件以便再次编辑。');
  } catch (err) {
    alertUser(err.message);
  }
};
$('export').onclick = () => {
  try {
    const html = Weave.render(model);
    saveFile('index.html', html, 'text/html;charset=utf-8');
    alertUser('');
    inform('已请求下载网页 · 草稿需另外保存');
  } catch (err) {
    alertUser(err.message);
  }
};
$('reset').onclick = () =>
  ask('恢复示例内容？', '当前草稿将替换为示例商品和插画。操作可撤销。', () => {
    mutate(() => {
      section = 'page';
      current = 0;
      model = Weave.validate(EXAMPLE);
      surface.scrollTop = 0;
      frameFocus($('canvas').contentDocument);
    });
  });
$('undo').onclick = () => restore(undo, redo);
$('redo').onclick = () => restore(redo, undo);
$('expand').onclick = toggleFull;
$('desk').onclick = () => {
  phone = false;
  fit();
};
$('phone').onclick = () => {
  phone = true;
  fit();
};
for (const b of document.querySelectorAll('[data-tab]'))
  b.onclick = () => {
    section = b.dataset.tab;
    fieldKey = '';
    buildForm();
    surface.scrollTop = 0;
    frameFocus($('canvas').contentDocument);
  };
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('focus') && !$('confirm').open)
    toggleFull();
});
new ResizeObserver(fit).observe($('stage'));
window.addEventListener('resize', fit);
buildForm();
updateButtons();
preview();
