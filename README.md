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

- Markdown 单元格：标题、段落、列表（含缩进）、引用、代码块、行内代码、粗体/斜体、链接、表格、分隔线；数学公式（`$...$` 行内、`$$...$$` 与 `\[...\]` 行间）用内置 KaTeX 渲染（KaTeX 仅用于生成 `.katex` 标记，复用 DSH 页面自带的 KaTeX 样式与字体，不加载外部资源）。
- 代码语法高亮：代码单元格和 Markdown 中带语言标记的代码块复用 DSH 的 `code.viewer`（CodeMirror 6）渲染，与 `.py` 预览一致的语法高亮、行号、文件内查找与复制；支持 Python、R、JavaScript/TypeScript、Shell、SQL、JSON/YAML、C/C++、Java、Go、Rust 等常见语言。文档工具栏的自动换行设置会同步应用到代码查看器。`code.viewer` 不可用或加载失败时回退为纯文本 `pre`。
- 代码单元格：显示 `In [n]:` 执行序号与代码块。
- 输出：
  - `stream`（stdout / stderr）；
  - `execute_result` / `display_data`：文本、JSON、Markdown、PNG / JPEG / SVG 图片（base64 内嵌显示，不加载外部资源）；
  - `error`：清理 ANSI 颜色码后的报错/traceback；
  - 长输出默认折叠为「展开完整输出」。
- 顶部显示单元格统计、语言/内核、只读标记。
- 工具栏渲染器下拉可在 Notebook 与纯文本之间切换。

## 构建

源码在 `src/client.js`，构建脚本 `scripts/build.mjs` 把 `vendor/katex.min.js`（KaTeX 0.16.22，MIT，许可证见 `vendor/KATEX-LICENSE.txt`）内嵌进 `lib/client.js`：

```sh
node scripts/build.mjs
```

`package.json` 的 `files` 只包含运行时文件（`lib/`、`locale/`、`icon.svg`、`cordis.patch.yml`、`README.md`），`src/`、`scripts/`、`vendor/` 随源码仓库保存。

## 已知限制

- 只读预览，不执行代码，不刷新输出；修改 `.ipynb` 后需重新打开预览或点刷新。
- 不渲染 `text/html` 输出（如 pandas `Styler`、plotly、widgets），只做去标签的纯文本回退或提示。数学公式支持 KaTeX 语法；`\href` 等需要 trust 的命令不执行，非法 LaTeX 以红色报错形式原样显示。公式渲染依赖 DSH 页面自带的 KaTeX 样式（与聊天数学公式同一套）。
- 不解析 embedded attachment 图片；图片引用只显示替代文本。
- 代码语法高亮依赖宿主提供的 `code.viewer`（CodeMirror 6）工厂；在未提供该工厂或查看器加载失败的环境中，代码单元格与 Markdown 代码块会回退为纯文本显示。
- 仅在 DSH 内置右侧文档预览中生效；`dsh-file-explorer-kit` 的「文件」页签有自己的内联文本预览，不受此插件影响。
- 非常大的 Notebook 需等待文本分页读完才会渲染（期间显示加载提示）。
