'use strict';
const Weave = (() => {
  const themes = {
    moss: {
      label: '苔绿',
      ink: '#233f32',
      paper: '#faf8f2',
      soft: '#eeeae0',
      accent: '#395944',
      glaze: '#657c69',
      light: '#b2bf9c',
      warm: '#c37547',
    },
    clay: {
      label: '陶土',
      ink: '#592f26',
      paper: '#fcf5ea',
      soft: '#f3e3d2',
      accent: '#9a4b35',
      glaze: '#b96449',
      light: '#e1a582',
      warm: '#c69253',
    },
    tide: {
      label: '墨蓝',
      ink: '#1a3646',
      paper: '#f6f7f5',
      soft: '#e6ecee',
      accent: '#254c61',
      glaze: '#466b84',
      light: '#aec8ca',
      warm: '#c58546',
    },
  };
  const kinds = { vase: '陶瓶', lamp: '台灯', tray: '托盘', card: '编号卡' };
  const limits = {
    brand: 32,
    label: 56,
    headline: 90,
    subtitle: 240,
    section: 45,
    cta: 36,
    contact: 320,
    footer: 180,
    title: 60,
    price: 32,
    note: 180,
    url: 640,
  };
  const MAX_IMAGE = 1572864;
  const MAX_JSON = 16 * 1024 * 1024;
  const esc = (x) =>
    String(x).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
  const cleanLink = (input, contact = false) => {
    if (typeof input !== 'string' || !input.trim()) return '';
    const s = input.trim();
    if (/[\s\\<>"\x00-\x1f\x7f]/.test(s)) return '';
    if (contact && /^mailto:[A-Z0-9_+.-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(s)) return s;
    if (!/^https:\/\/[^/]/i.test(s)) return '';
    try {
      const u = new URL(s);
      return u.hostname && !u.username && !u.password && u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  };
  function raster(s) {
    if (s === '') return '';
    if (typeof s !== 'string' || s.length > Math.ceil(MAX_IMAGE / 3) * 4 + 50)
      throw Error('单张图片不能超过 1.5 MiB。');
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);
    if (!m || m[2].length % 4 !== 0) throw Error('图片必须是内嵌的 PNG、JPEG 或 WebP。');
    const bytes = (m[2].length * 3) / 4 - (m[2].endsWith('==') ? 2 : m[2].endsWith('=') ? 1 : 0);
    if (bytes > MAX_IMAGE || bytes < 12) throw Error('图片大小不正确。');
    const first = atob(m[2].slice(0, 16));
    const ok =
      m[1] === 'png'
        ? first.startsWith('\x89PNG\r\n\x1a\n')
        : m[1] === 'jpeg'
          ? first.startsWith('\xff\xd8\xff')
          : first.startsWith('RIFF') && first.slice(8) === 'WEBP';
    if (!ok) throw Error('图片格式与文件内容不匹配。');
    return s;
  }
  function validate(source, { draft = false } = {}) {
    if (!source || typeof source !== 'object' || source.version !== 'pageweave/v1')
      throw Error('请选择 PageWeave v1 的 JSON 草稿。');
    if (typeof source.theme !== 'string' || !has(themes, source.theme)) throw Error('配色不存在。');
    if (typeof source.showPrices !== 'boolean') throw Error('价格显示设置不正确。');
    if (!Array.isArray(source.items) || source.items.length < 1 || source.items.length > 6)
      throw Error('请保留 1 到 6 件商品。');
    function field(o, k, name, required = false) {
      const t = o[k];
      if (typeof t !== 'string' || t.length > limits[k] || /[\0-\x08\x0b\x0c\x0e-\x1f]/.test(t))
        throw Error(name + ' 格式不正确或超过 ' + limits[k] + ' 字符。');
      if (required && !draft && !t.trim()) throw Error('请填写' + name + '。');
      return t;
    }
    function link(o, key, name) {
      const input = field(o, key, name);
      if (!draft && input.trim() && !cleanLink(input, key === 'contact'))
        throw Error(
          name + '需要使用完整的 HTTPS 网址' + (key === 'contact' ? '或 mailto: 邮箱' : '') + '。',
        );
      return input;
    }
    return {
      version: source.version,
      theme: source.theme,
      showPrices: source.showPrices,
      brand: field(source, 'brand', '站点名', true),
      label: field(source, 'label', '眉题'),
      headline: field(source, 'headline', '主标题', true),
      subtitle: field(source, 'subtitle', '简介'),
      cta: field(source, 'cta', '按钮文字'),
      section: field(source, 'section', '栏目标题', true),
      contact: link(source, 'contact', '联系链接'),
      footer: field(source, 'footer', '页脚'),
      image: raster(source.image),
      items: source.items.map((item, i) => {
        const label = '商品 ' + (i + 1);
        if (!item || typeof item !== 'object' || typeof item.art !== 'string' || !has(kinds, item.art))
          throw Error(label + ' 的插图不存在。');
        return {
          title: field(item, 'title', label + ' 名称', true),
          price: field(item, 'price', label + ' 价格'),
          note: field(item, 'note', label + ' 介绍'),
          url: link(item, 'url', label + ' 链接'),
          image: raster(item.image),
          art: item.art,
        };
      }),
    };
  }
  function readDraft(text) {
    if (typeof text !== 'string' || new TextEncoder().encode(text).byteLength > MAX_JSON)
      throw Error('草稿最大 16 MiB。');
    let obj;
    try {
      obj = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw Error('草稿不是有效的 JSON。');
    }
    return validate(obj, { draft: true });
  }
  // Original vector placeholders. Every fill and gradient is from the fixed theme table.
  function artwork(kind, theme, uid) {
    const { glaze, light, warm, ink } = theme;
    const vase = `<g><ellipse cx="202" cy="285" rx="91" ry="10" fill="#5f463223"/>
   <path d="M166 56 Q169 49 174 49 H228 Q235 50 235 56 L231 109 C231 141 288 149 288 207 Q287 255 248 279 Q201 296 154 279 Q115 254 115 207 C115 146 171 144 171 108Z" fill="url(#${uid}g)"/>
   <ellipse cx="201" cy="55" rx="34.5" ry="7" fill="${light}"/><ellipse cx="201" cy="55" rx="28" ry="4.5" fill="${ink}"/>
   <path d="M176 67 Q204 73 227 67M122 187 Q201 201 281 187M119 198 Q201 213 284 198" stroke="#fff" stroke-opacity=".25" fill="none" stroke-width="2"/>
   <path d="M135 229 Q128 185 161 164" stroke="#fff" opacity=".16" stroke-linecap="round" stroke-width="11" fill="none"/></g>`;
    const lamp = `<g><ellipse cx="203" cy="279" rx="82" ry="10" fill="#48302026"/><ellipse cx="200" cy="269" rx="66" ry="13" fill="#6b412e"/><ellipse cx="200" cy="264" rx="66" ry="12" fill="${warm}"/>
   <path d="M192 140h16v120h-16z" fill="${ink}"/><path d="M195 140h4v118h-4z" fill="#fff5"/>
   <path d="M149 55h102l51 103H98Z" fill="url(#${uid}l)"/>
   ${Array.from({ length: 17 }, (_, i) => `<path d="M${149 + i * 6.375} 55L${98 + i * 12.75} 158" stroke="#774523" stroke-width="1.4" opacity=".28"/>`).join('')}
   <ellipse cx="200" cy="158" rx="102" ry="8" fill="#ffdea0"/><path d="M255 163v35" stroke="#88613f" stroke-width="2"/><circle cx="255" cy="201" r="4" fill="#83502a"/></g>`;
    const tray = `<g transform="rotate(-12 200 180)"><ellipse cx="196" cy="217" rx="145" ry="56" fill="#4e2c1d1f"/>
   <ellipse cx="200" cy="196" rx="142" ry="65" fill="#805439"/><ellipse cx="200" cy="180" rx="142" ry="66" fill="#c3895c"/><ellipse cx="200" cy="183" rx="126" ry="53" fill="#754831"/><ellipse cx="200" cy="187" rx="123" ry="48" fill="url(#${uid}l)"/>
   <g stroke="#80543955" fill="none" stroke-width="2"><path d="M112 162q85 38 178 23M87 177q113 50 225 13M141 150q65 25 126 20M123 211q36 14 92 14"/></g>
   <ellipse cx="199" cy="189" rx="39" ry="13" fill="#59442844"/><path d="M164 141q2 50 16 51h39q14 0 18-51" fill="url(#${uid}g)"/>
   <ellipse cx="200" cy="141" rx="36.5" ry="12" fill="${light}"/><ellipse cx="200" cy="141" rx="30" ry="8" fill="${ink}"/></g>`;
    const scene = `<rect width="600" height="440" fill="#d8c9b5"/><path d="M0 0h504L163 440H0Z" fill="#eadcc9"/><path d="M80 0h24L0 184v-40zM321 0h21L127 329H102z" fill="#b1a18c55"/>
   <path d="M0 321l600-26v145H0Z" fill="#b1987d"/><path d="M0 321l600-26v42L0 401Z" fill="#c9b69e"/><ellipse cx="288" cy="367" rx="226" ry="17" fill="#684e3b40"/>
   <g stroke="#504f30" fill="none" stroke-width="3.4" stroke-linecap="round"><path d="M245 168Q238 99 355 29M243 159Q253 105 174 48M262 113Q308 80 374 95"/></g>
   <g fill="#536044"><path d="M320 54Q332 5 390 19Q335 61 320 54M305 68Q276 25 313 12Q325 42 305 68M201 75Q149 83 131 34Q184 36 201 75M287 102Q330 140 371 123Q328 91 287 102M223 103Q245 43 211 27Q205 68 223 103M356 93Q413 61 441 86Q402 112 356 93"/></g>
   <g transform="translate(19 64) scale(1.12)">${vase}</g><g transform="translate(257 185) scale(.86)">${tray}</g>`;
    const number = String(Number(uid.slice(1)) + 1).padStart(2, '0');
    const card = `<circle cx="325" cy="58" r="157" fill="${light}" opacity=".44"/><path d="M0 232L400 131V320H0z" fill="${glaze}" opacity=".32"/><path d="M40 43H98" stroke="${ink}" stroke-width="2"/><text x="34" y="193" font-family="Georgia,serif" font-size="115" fill="${ink}">${number}</text>`;
    const hero = kind === 'hero';
    const view = hero ? '0 0 600 440' : '0 0 400 320';
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${hero ? '陶器与枝叶静物' : kinds[kind]}插画" viewBox="${view}" preserveAspectRatio="xMidYMid slice">
   <defs>
   <linearGradient id="${uid}g"><stop stop-color="${glaze}"/><stop offset=".28" stop-color="${light}"/><stop offset=".68" stop-color="${glaze}"/><stop offset="1" stop-color="${ink}"/></linearGradient>
   <linearGradient id="${uid}l"><stop stop-color="#d19b64"/><stop offset=".3" stop-color="#f6d399"/><stop offset="1" stop-color="${warm}"/></linearGradient>
   </defs>${hero ? scene : `<rect width="400" height="320" fill="${theme.soft}"/><path d="M0 0H300L73 320H0Z" fill="#fff" opacity=".24"/>${{ vase, lamp, tray, card }[kind]}`}</svg>`;
  }
  const style = `*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
 img,svg{display:block;width:100%;height:100%;object-fit:cover}button{border:0;background:none;padding:0;font:inherit;cursor:pointer}button,a{color:inherit;text-decoration:none}button:focus-visible,a:focus-visible{outline:3px solid currentColor;outline-offset:5px}button:hover,a:hover{text-decoration:underline;text-underline-offset:4px}h1,h2,h3,p{margin:0}
 header,footer,main{width:min(1120px,90%);margin:auto}header,footer,.title,.meta,nav{display:flex;justify-content:space-between;align-items:center;gap:15px}
 header{min-height:78px;padding-block:14px}nav{gap:26px;font-size:14px;flex-shrink:0}.logo,h1,h2,h3{font-family:Georgia,"Songti SC","Noto Serif CJK SC",serif}.logo{font-size:24px;font-weight:600;letter-spacing:2px}
 .hero{display:grid;grid-template-columns:47% 53%;background:var(--soft);overflow:hidden;border-radius:4px}.copy{padding:clamp(32px,5vw,80px);align-self:center}
 .eyebrow{text-transform:uppercase;letter-spacing:.19em;font:600 12px/1.5 ui-monospace,monospace;margin-bottom:26px}
 h1{white-space:pre-line;font-size:clamp(34px,4vw,58px);line-height:1.23;font-weight:560;letter-spacing:-.03em}.intro{margin-top:22px;white-space:pre-wrap;line-height:1.85;max-width:34em;opacity:.88}
 .cta{display:inline-flex;align-items:center;gap:23px;border-radius:3px;padding:13px 20px;margin-top:26px;color:white;background:var(--accent);font-size:14px}
 .art{position:relative;aspect-ratio:5/4;background:var(--soft);overflow:hidden;border-radius:3px}.cover{position:relative;min-height:335px}.cover>img,.cover>svg{position:absolute;inset:0}
 .title{padding:45px 0 22px;align-items:baseline}h2{font-size:30px;font-weight:550}.edition{font:500 12px ui-monospace,monospace;letter-spacing:.15em}
 .items{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:32px 23px}.items:has(>:nth-child(2):last-child),.items:has(>:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}
 .meta{margin:15px 0 5px;align-items:baseline}h3{font-size:21px;font-weight:550}.price{font-variant-numeric:tabular-nums;font-size:16px;max-width:50%}.note{font-size:14px;opacity:.83;white-space:pre-wrap}
 .more{display:inline-block;margin-top:10px;padding-bottom:2px;border-bottom:1px solid currentColor;font-size:13px}footer{margin-top:60px;padding:25px 0 36px;border-top:1px solid #8080804d;font-size:14px}footer a,footer button{flex:none}nav>*{min-width:0}.cta{max-width:100%;text-align:left}.cta span{flex:none}
 body{overflow-wrap:anywhere}.copy,article,nav,.logo{min-width:0}nav{max-width:45%}
 @media(max-width:770px){header{min-height:64px}.logo{font-size:20px}nav{gap:14px;font-size:13px}.hero{display:flex;flex-direction:column}.cover{aspect-ratio:1.38;min-height:0;order:-1}.copy{padding:28px;width:100%}h1{font-size:clamp(32px,7vw,46px)}.eyebrow{margin-bottom:13px}.intro{margin-top:14px;font-size:15px}.cta{margin-top:18px}.title{padding:30px 0 16px}h2{font-size:25px}.items,.items:has(>:nth-child(2):last-child),.items:has(>:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 15px}h3{font-size:18px}.price{font-size:14px}footer{margin-top:35px}}
 @media(max-width:520px){.items,.items:has(>:nth-child(2):last-child),.items:has(>:nth-child(4):last-child){grid-template-columns:1fr}.art{aspect-ratio:1.35}header,footer,main{width:91%}.copy{padding:24px}.note{font-size:14px}.edition{letter-spacing:0}}
 `;
  function render(source, preview = false) {
    const d = validate(source, { draft: preview });
    const theme = themes[d.theme];
    const rasterOrArt = (url, alt, kind, uid) =>
      url ? `<img src="${url}" alt="${esc(alt)}">` : artwork(kind, theme, uid);
    // A srcdoc document inherits the editor's base URL. Don't navigate that URL.
    // The parent handles the two known jumps; only exported pages contain real links.
    function jump(id, label, cls = '') {
      const attr = cls ? ' class="' + cls + '"' : '';
      return preview
        ? `<button type="button"${attr} data-jump="${id}">${label}</button>`
        : `<a${attr} href="#${id}">${label}</a>`;
    }
    function link(url, label, detail = true) {
      if (!url) return '';
      const cls = detail ? ' class="more"' : '';
      const name = detail ? label + ' ↗' : label;
      return preview
        ? `<span${cls} title="外部链接在导出后生效">${name}</span>`
        : `<a${cls} href="${esc(url)}" rel="noopener noreferrer">${name}</a>`;
    }
    const contact = cleanLink(d.contact, true);
    const items = d.items
      .map(
        (p, i) => `<article><div class="art">${rasterOrArt(p.image, p.title, p.art, 'a' + i)}</div>
   <div class="meta"><h3>${esc(p.title || '待命名商品')}</h3>${d.showPrices && p.price ? `<span class="price">${esc(p.price)}</span>` : ''}</div>
   <p class="note">${esc(p.note)}</p>${link(cleanLink(p.url), '查看详情')}</article>`,
      )
      .join('\n');
    return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="description" content="${esc(d.subtitle)}">
<title>${esc(d.brand)} · ${esc(d.headline.replace(/\s+/g, ' '))}</title>
<style>:root{--ink:${theme.ink};--paper:${theme.paper};--soft:${theme.soft};--accent:${theme.accent}}${style}</style></head>
<body id="top"><header><div class="logo">${esc(d.brand || '站点名称')}</div><nav>${jump('collection', esc(d.section || '选物'))}${link(contact, '联系', false)}</nav></header>
<main><section class="hero"><div class="copy">${d.label ? `<p class="eyebrow">${esc(d.label)}</p>` : ''}<h1>${esc(d.headline || '主标题')}</h1>
${d.subtitle ? `<p class="intro">${esc(d.subtitle)}</p>` : ''}
${d.cta ? jump('collection', esc(d.cta) + ' <span aria-hidden="true">↓</span>', 'cta') : ''}</div><div class="cover">${rasterOrArt(d.image, d.headline, 'hero', 'cover')}</div></section>
<section id="collection"><div class="title"><h2>${esc(d.section || '选物')}</h2><span class="edition">${String(d.items.length).padStart(2, '0')} ${d.items.length === 1 ? 'ITEM' : 'ITEMS'}</span></div>
<div class="items">${items}</div></section></main>
<footer><span>${esc(d.footer)}</span>${jump('top', '回到顶部 ↑')}</footer></body></html>\n`;
  }
  // Import only the chosen public display fields. Avoid silent truncation of product names.
  function fromCatalog(source, selected, currency = '') {
    if (!Array.isArray(selected) || !selected.length || selected.length > 6)
      throw Error('请选择 1 到 6 个商品。');
    if (!['', '¥', '$', '€', '£'].includes(currency)) throw Error('请选择货币符号。');
    const items = selected.map(({ title, price, line }) => {
      const name = title.trim().replace(/[\t\n\r]+/g, ' ');
      if (!name || name.length > limits.title)
        throw Error('第 ' + line + ' 行商品名需要 1 到 ' + limits.title + ' 个字符，请先在原表调整。');
      return {
        title: name,
        price: price && currency ? currency + ' ' + price : price,
        note: '',
        url: '',
        image: '',
        art: 'card',
      };
    });
    return validate({ ...source, items }, { draft: true });
  }
  return {
    fromCatalog,
    validate,
    readDraft,
    render,
    raster,
    cleanLink,
    themes,
    limits,
    kinds,
    MAX_JSON,
    MAX_IMAGE,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Weave;
