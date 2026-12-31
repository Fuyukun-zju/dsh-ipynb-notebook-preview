# dsh-ipynb-notebook-preview

> 兼容性：`engines.dsh` 支持 DSH 0.2.2-rc.5（0.2.x）与 DSH 0.4.0-rc.1（0.4.x）。0.4 起客户端运行 React 19；本插件只使用 `require('react')` 的 `createElement` / `Fragment` / `useMemo`（React 19 仍保留），文档预览继续使用 `ctx.documentPreviews.register`（`title` 为函数）与 `sidebar.right.tab.document` 键控插槽，和 0.4.0-rc.1 的 `ui-sidebar-documentpreview` 契约一致。

DeepSeek Harness 的 Jupyter Notebook（`.ipynb`）只读预览插件。

原理：DSH 的右侧文档预览提供 `ctx.documentPreviews.register(...)` 扩展点。本插件为 `ipynb` 后缀注册一个 `text-pages` 渲染器，并在 `sidebar.right.tab.document` 插槽提供渲染组件；不修改 DSH 本体，不调用任何模型，不发网络请求，不执行代码。

## 安装

```sh
dsh plugin add dsh-ipynb-notebook-preview
```

或在 DSH「插件 → 添加插件」中填入包名 `dsh-ipynb-notebook-preview`（或本地目录路径）。安装后在聊天中点击 `.ipynb` 文件引用，右侧文档预览会用 Notebook 渲染器打开。

## 功能

- Markdown 单元格：标题、段落、列表（含缩进）、引用、代码块、行内代码、粗体/斜体、链接、表格、分隔线、图片；数学公式（`$...$` 行内、`$$...$$` 与 `\[...\]` 行间）用内置 KaTeX 渲染（KaTeX 仅用于生成 `.katex` 标记，复用 DSH 页面自带的 KaTeX 样式与字体，不加载外部资源）。
- Markdown 中的安全 HTML：支持块级和内联 HTML 子集（`p`、`div`、`span`、`table/thead/tbody/tr/th/td`、`strong/em`、`br`、`a`、`img`、`details` 等），可按白名单保留 `align`、`width/height`、`colspan/rowspan` 以及常见排版/表格内联样式；`width="82%"` 这类图片宽度按 CSS 宽度生效。脚本、事件处理器、`iframe`、表单、内联 SVG 和危险样式会被丢弃。
- 本地图片：HTML `<img>` 和 Markdown `![alt](路径)` 都支持相对路径、绝对路径及 `data:image/...`；相对路径相对于 Notebook 文件所在目录解析，通过 DSH 鉴权文件路由 `/api/file` 加载。为保持无外部网络请求，HTTP(S) 远程图片不加载，只显示替代文本。
- 代码单元格：显示 `In [n]:` 执行序号与代码块。
- 输出：
  - `stream`（stdout / stderr）；
  - `execute_result` / `display_data`：文本、JSON、Markdown、安全 `text/html`（复用同一白名单，过滤脚本/事件/危险样式，pandas DataFrame 等表格可显示；清理后无可见内容时回退纯文本或提示）、PNG / JPEG / SVG 图片（base64 内嵌显示，不加载外部资源）；
  - `error`：清理 ANSI 颜色码后的报错/traceback；
  - 长输出默认折叠为「展开完整输出」。
- 顶部显示单元格统计、语言/内核、只读标记。
- 工具栏渲染器下拉可在 Notebook 与纯文本之间切换。

## 构建

源码在 `src/client.js` 和 `src/html.js`，构建脚本 `scripts/build.mjs` 把 `src/html.js` 以及 `vendor/katex.min.js`（KaTeX 0.16.22，MIT，许可证见 `vendor/KATEX-LICENSE.txt`）内嵌进 `lib/client.js`：

```sh
node scripts/build.mjs
```

运行测试（需要 Node 20+ 与已安装的 `jsdom` devDependency）：

```sh
npm test
```

`test/fixtures/html-demo.ipynb` 及其 `images/compile_execute_flow.svg` 可用于右侧预览的手工复核。

`package.json` 的 `files` 只包含运行时文件（`lib/`、`locale/`、`icon.svg`、`cordis.patch.yml`、`README.md`），`src/`、`scripts/`、`vendor/` 随源码仓库保存。

## 已知限制

- 只读预览，不执行代码，不刷新输出；修改 `.ipynb` 后需重新打开预览或点刷新。
- `text/html` 输出按安全白名单渲染，脚本、内联样式表与外部资源不会执行或加载；plotly/widgets 等依赖脚本的输出会退化为纯文本或提示。数学公式支持 KaTeX 语法；`\href` 等需要 trust 的命令不执行，非法 LaTeX 以红色报错形式原样显示。公式渲染依赖 DSH 页面自带的 KaTeX 样式（与聊天数学公式同一套）。
- 不解析 embedded attachment 图片；其引用会显示替代文本或占位提示。
- 不加载 HTTP(S) 远程图片；HTML 输出中的远程图片同样不加载。
- 仅在 DSH 内置右侧文档预览中生效；`dsh-file-explorer-kit` 的「文件」页签有自己的内联文本预览，不受此插件影响。
- 非常大的 Notebook 需等待文本分页读完才会渲染（期间显示加载提示）。
