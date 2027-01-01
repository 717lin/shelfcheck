# ShelfCheck · 商品目录体检

**Validate product CSVs without uploading your catalog.** 支持浏览器离线检查和命令行批处理，两端使用同一套规则。适合独立站上架前排查重复 SKU、错价、图片格式和变体分组。

**[下载 ZIP](https://github.com/717lin/shelfcheck/archive/refs/heads/main.zip)** → 解压 → 双击 `index.html`。页面开箱即用，不用启服务器。把商品表拖进去，点「错误」或「提醒」，搜索 SKU，按原始行号回表修正。不会直接改写商品数据。

## 检查完了，直接做一页选品

同一份 ZIP 还包含 [**PageWeave · 商品展示页编辑器**](pageweave/)。不需要后端，不会抓取图片。

1. 双击 `pageweave/index.html`，点「从 CSV 选品」。
2. 打开 [examples/clean.csv](examples/clean.csv)，选择币种 ¥。两种茶盏规格合并为「月白茶盏 · ¥ 68.00 起」，另有「竹茶盘 · ¥ 119.00」。
3. 替换图片、选择配色、检查手机布局。保存 JSON 草稿继续改，或导出不依赖任何脚本的单文件网页。

[![独立站选品与预览示意](pageweave/docs/preview.svg)](pageweave/)

## 试一次有问题的上架清单

内置 [练习表](examples/products.csv) 包括 8 个商品、10 条记录、3 个错误和 3 个提醒。切换筛选，输入 `RC-02`，会看到第 5 行的货号和第 3 行重复。

| 原始行 | 例子 | 处理建议 |
| ---: | --- | --- |
| 5 | `rc-02` 和 `RC-02` 只差大小写 | 确认是否误用了同一个库存标识。 |
| 6 | `￥59` | 价格字段只留数字与小数点。 |
| 7 | `images/amber.jpg` | 改为完整的公开图片地址。 |
| 11 | 同一商品的另一张图，没有单独 SKU | 识别为图片续行，不重复要求价格或货号。 |

再导入 [无错误表](examples/clean.csv) 检查零问题状态。这是另一份演示数据，不是自动改写后的原表。

## 输入要求

第一行是表头，至少要有标题列。识别 UTF-8（含 BOM）、逗号、分号或制表符、双引号转义与单元格内换行。兼容部分 [Shopify 商品 CSV 表头](https://help.shopify.com/en/manual/products/import-export/using-csv) 和常用中文别名，不等同于平台完整导入校验。只检查文件中出现的列和与其相关的字段。

| 字段 | 可识别的常用列名 |
| --- | --- |
| 商品名 | Title、Product name、商品名称、商品标题 |
| 分组 | URL handle、Handle、Slug、商品标识 |
| 库存编码 | SKU、Variant SKU、货号、商品编码 |
| 价格 | Price、Variant Price、售价、Compare-at price、划线价 |
| 图片 | Product image URL、Image Src、图片地址、Image alt text、图片描述 |
| 规格 | Option1 value、规格值 |

- 相同标识合并为同一个商品，第一行需要标题，后续变体允许留空。未提供标识时每行单独检查。SKU 去掉首尾空白、按 NFKC 规范化、忽略大小写后判重。
- 价格按整数缩放后比较，不使用浮点近似；最多 14 位整数、4 位小数。零价允许，空价提醒。划线价不高于售价时请核实。
- 报告行号是原文件的物理起始行。只检查图片地址的格式，不联网判断图片是否存在。显示的问题值截取前 112 个字符，报告仍可能包含商品资料，分享前请核对。
- 上限 5 MiB、25,000 条记录、256 列、500,000 个单元格。统计涵盖全部问题，明细与导出最多保留 6,000 条，错误优先。大量问题建议分批检查。
- 导出的 CSV 是问题列表，**不是可重新上架的商品表**。为减少表格软件把内容解释为公式的风险，危险前缀会加单引号；原始文件不变。

## 命令行与检查流水线

需要 Node.js 20+，不需要 npm 依赖。

```sh
node cli.cjs examples/clean.csv
node cli.cjs examples/products.csv
node cli.cjs examples/products.csv --json > report.json
node cli.cjs examples/products.csv --csv > issues.csv
node cli.cjs examples/clean.csv --strict --delimiter comma
```

**返回码**：`0` 通过，`1` 存在错误（`--strict` 时提醒也会拦截），`2` 参数、编码或文件结构有问题。练习表应返回 1。输出重定向会覆盖同名报告，请勿使用源文件名。

## 本地开发

```sh
node --test tests/core.test.cjs pageweave/tests/model.test.cjs
node build.cjs --check
node pageweave/build.cjs --check
```

修改 [检查逻辑](src/core.cjs)、[界面](src/screen.html) 或示例后，运行 `node build.cjs` 重新生成单文件页面，共享的 CSV 引擎发生变更时还需运行 `node pageweave/build.cjs`。再运行上面的 `--check` 确认两份页面都与源码一致。

[MIT](LICENSE) · 示例商品及网址均为虚构。
