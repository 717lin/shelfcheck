# PageWeave · 离线商品展示页编辑器

从现成的商品表挑几款，配图、改文案，导出一个可以直接打开的网页。适合做新品预览、展会选品单和小型作品集。**不需要账号、服务器或 npm 依赖。**

[![用内置静物插画制作的页面示意](docs/preview.svg)](examples/studio.html)

**[下载工具包 ZIP](https://github.com/717lin/shelfcheck/archive/refs/heads/main.zip)** → 解压 → 双击 **`pageweave/index.html`**。根目录的 `index.html` 是用于检查商品表的 [ShelfCheck](../README.md)。

## 先用一张表试一次

1. 在「首页」或「商品」点 **从 CSV 选品**，选择上一级 [examples/clean.csv](../examples/clean.csv)。三行记录会合并成两件商品。选 `¥` 再点「替换商品」，茶盏显示 **¥ 68.00 起**，茶盘显示 **¥ 119.00**。
2. 点商品名称，改介绍、调整顺序、上传自己的图片。内置编号卡不会假装是商品实拍。去「首页」修改品牌、文案、封面和联系方式，在「样式」切换配色或隐藏价格。
3. 切换「桌面」「手机」或「全页预览」，检查长标题、价格和图片裁切。预览可以跳到商品区，不会打开站外链接。
4. **保存草稿** 下载 JSON，之后点「打开草稿」继续改。**导出网页** 另存一个无需脚本的 HTML。把它复制到别的文件夹再双击，检查展示和链接是否符合预期。

没有 CSV 也能直接改内置示例。`examples/studio.json` 是可编辑的[草稿](examples/studio.json)，`examples/studio.html` 是相应的[成品](examples/studio.html)。导出的 HTML 不能反向当草稿导入。

## 数据如何进入展示页

- 使用 [ShelfCheck 的同一套识别和校验规则](../src/core.cjs)。CSV 最多 5 MiB、25,000 行记录；有错误就保留旧页面并提示第一处错误。提醒不拦截，请先核对。
- 可搜索并跨页选 1–6 件。按原表顺序替换**整个**商品列表，主页和配色不变，可以撤销。支持最多 40 步历史；多张大图会缩短可回退的步数。
- 仅读取所选商品的标题和展示价格，不将 SKU、供应商列、图片地址或整表塞进页面。相同标识的不同价格取最低价并加「起」，存在缺价的实际规格则不标价；仅追加图片的行不算规格。**选择货币只加符号，不换算汇率。**
- 商品链接仅接受完整 HTTPS 网址；联系链接也可填写简单的 `mailto:studio@example.com`。发布前自行检查网址与收件人。没有购物车、支付、库存同步或自动上线功能。

## 本机文件

用近期版本的 Safari、Chrome、Edge 或 Firefox 打开。所有编辑留在本地标签页，**关闭前要保存草稿**。草稿上限 16 MiB；PNG、JPEG 或 WebP 单张不超过 1.5 MiB，编辑器还会解码并检查不超过 2,400 万像素。原图直接内嵌，**不清除 EXIF 元数据**，分享前请先去掉定位、私人信息，确认拥有公开权利。

## 命令行与开发

用 Node.js 20+ 在 `pageweave/` 目录执行。只用标准库。输出文件必须是**新文件**。

```sh
node render.cjs examples/studio.json shop.html
node --test tests/model.test.cjs
node build.cjs --check
```

渲染器使用与浏览器相同的草稿验证和转义逻辑，但不会像浏览器那样完整解码位图。只在本机处理可信的图片和草稿。更新源码或上一级目录的 CSV 引擎后，运行 `node build.cjs` 重新生成单文件编辑器。

**English:** Select up to six products from a local CSV, edit the layout and save a portable JSON draft. Open `pageweave/index.html` directly; export a script-free page with embedded images. Neither the browser tool nor the CLI needs an account or third-party packages.

[MIT](../LICENSE) · 例子中的品牌和商品仅用于演示。
