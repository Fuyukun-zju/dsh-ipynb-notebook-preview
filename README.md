# dsh-ipynb-notebook-preview

> 兼容性：`engines.dsh` 支持 DSH 0.2.2-rc.5（0.2.x）与 DSH 0.4.0-rc.1（0.4.x）。0.4 起客户端运行 React 19；本插件使用 `require('react')` 的 `createElement` / `Fragment` / `useMemo` / `useState` / `useEffect` / `useRef`（React 19 仍保留），文档预览继续使用 `ctx.documentPreviews.register`（`title` 为函数）与 `sidebar.right.tab.document` 键控插槽，和 0.4.0-rc.1 的 `ui-sidebar-documentpreview` 契约一致。

DeepSeek Harness 的 Jupyter Notebook（`.ipynb`）预览与执行插件。

原理：DSH 的右侧文档预览提供 `ctx.documentPreviews.register(...)` 扩展点。本插件为 `ipynb` 后缀注册一个 `text-pages` 渲染器，在 `sidebar.right.tab.document` 插槽提供渲染组件，并通过宿主插件的 `ctx.connection.fetch.register` 注册鉴权执行路由（`/api/ipynb-preview/*`）。不修改 DSH 本体，不调用任何模型，不新增 agent 工具；Notebook 代码只在用户显式点击运行时执行。

## 安装

```sh
dsh plugin add dsh-ipynb-notebook-preview
```

或在 DSH「插件 → 添加插件」中填入包名 `dsh-ipynb-notebook-preview`（或本地目录路径）。安装后在聊天中点击 `.ipynb` 文件引用，右侧文档预览会用 Notebook 渲染器打开。

## 功能

- Markdown 单元格：标题、段落、列表（含缩进）、引用、代码块、行内代码、粗体/斜体、链接、表格、分隔线；数学公式（`$...$` 行内、`$$...$$` 与 `\[...\]` 行间）用内置 KaTeX 渲染（KaTeX 仅用于生成 `.katex` 标记，复用 DSH 页面自带的 KaTeX 样式与字体，不加载外部资源）。
- 执行 Python 代码单元格：
  - 工具栏提供环境选择、刷新环境、添加自定义解释器、运行全部、中断、重启内核和“写回输出”开关；
  - 每个代码单元格旁提供运行按钮；首次运行前弹出确认提示，说明代码将在本机以当前用户权限执行；
  - 常驻 Python 执行器保持跨单元格变量与导入状态，支持 stdout/stderr 流式更新、最后表达式结果、异常 traceback、`display()` 与 PNG/JPEG/SVG/HTML/JSON/文本富输出；
  - 环境中安装有 IPython 时自动使用 IPython 模式（支持 magic、富显示、`%matplotlib` 等）；未安装 IPython 时使用内置纯 Python 执行器，并提供 `IPython.display` 常用接口的最小兼容层；
  - 检测到 matplotlib 时自动捕获 `plt.show()` 与单元格结束时未关闭的 figure 并作为 PNG 输出；
  - 支持中断当前执行；重启内核会清空命名空间与执行计数。
- 环境发现与选择：
  - 自动发现系统 Python（PATH / `py` launcher）、当前激活的 venv/conda 环境、工作区及上层目录的 `.venv/venv/env`、conda 环境（`conda/mamba/micromamba env list --json` 与常见安装目录）、`~/.virtualenvs`、`~/.local/share/virtualenvs`、`~/.pyenv/versions` 以及常见 Jupyter kernelspec；
  - 每个环境探测 Python 版本、`sys.prefix` 及 IPython / matplotlib / jupyter_client 可用性；
  - 可添加自定义解释器绝对路径；选择按 Notebook 绝对路径保存在浏览器 localStorage，写回开关与首次确认状态同样保存在浏览器本地。
- 写回结果：执行结束（含报错）后，默认只更新目标代码单元格的 `outputs` 与 `execution_count`，保留其他单元格内容并尽量沿用原有缩进/换行风格（单行紧凑 JSON 保持单行），使用带版本守卫的原子写入；若目标单元格源码或输出在执行期间被外部修改则不覆盖并提示。可在工具栏关闭“写回输出”，此时仅在当前预览显示结果。
- 输出渲染：
  - `stream`（stdout / stderr）；
  - `execute_result` / `display_data`：文本、JSON、Markdown、PNG / JPEG / SVG 图片（base64 内嵌显示，不加载外部资源）；
  - `error`：清理 ANSI 颜色码后的报错/traceback；
  - 长输出默认折叠为「展开完整输出」。
- 顶部显示单元格统计、语言/内核、只读标记；工具栏渲染器下拉可在 Notebook 与纯文本之间切换。

## 安全与边界

- 执行只由用户在预览界面显式点击发起（首次需确认）；不提供 agent 工具或其他自动执行入口。
- 宿主路由由 DSH Connection 鉴权，仅接受 owner 请求；每次执行都校验 `sessionId` 对应的会话工作区根，Notebook 必须位于该本地工作区内，且只会执行磁盘上该 Notebook 的代码单元格源码，客户端不能提交任意代码。
- 执行进程直接以所选 Python 解释器启动，不经过 DSH 的文件/命令沙箱隔离，等价于用户在本机运行 Python 脚本；请只执行可信 Notebook。
- 子进程环境不继承名称含 `KEY`、`PASSWORD`、`SECRET`、`TOKEN` 的变量以及 `DSH_*` 变量；需要凭证时请在自身环境中配置。
- 插件自身的预览与执行路由不访问外部网络；Notebook 代码是否联网由代码本身决定。
- 代码单元格中的 `input()` 交互输入不受支持；不支持 Jupyter widgets、comm、调试器、后台线程输出与完整 Jupyter ZMQ 内核协议。
- 仅支持本地会话与 Python 单元格；远程 exec-host（SSH）与 R 等非 Python 内核暂不支持。

## 构建

源码在 `src/client.js`、`src/execution.js`、`src/host/` 与 `src/kernel/runner.py`。构建脚本 `scripts/build.mjs` 会：

- 把 `src/execution.js` 以及 `vendor/katex.min.js`（KaTeX 0.16.22，MIT，许可证见 `vendor/KATEX-LICENSE.txt`）内嵌进 `lib/client.js`；
- 把 `src/host/` 复制到 `lib/host/`，生成 `lib/index.js` 宿主入口；
- 把 `src/kernel/runner.py` 复制到 `lib/kernel/runner.py`。

```sh
node scripts/build.mjs
```

运行测试（需要 Node 20+ 与已安装的 `jsdom` devDependency）：

```sh
npm test
```

测试覆盖宿主路由授权、环境探测、常驻 Python 执行器（状态保持、输出、错误、中断、重启、富显示）、写回与版本冲突、客户端 NDJSON 解析与工具栏渲染。

`test/fixtures/execute-demo.ipynb` 可用于右侧预览的手工复核。

`package.json` 的 `files` 只包含运行时文件（`lib/`、`locale/`、`icon.svg`、`cordis.patch.yml`、`README.md`），`src/`、`scripts/`、`vendor/`、`test/` 随源码仓库保存。

## 已知限制

- 仅支持 Python 代码单元格；不支持编辑单元格源码、插入或删除单元格。
- 仅本机执行；远程执行主机/SSH 会话暂不支持。
- 不支持真实 Jupyter 内核协议（ZMQ）、widgets、comm、交互式 `input()` 与调试器；无 IPython 的环境中仅提供基础执行与兼容显示接口。
- `text/html` 输出只做去标签的纯文本回退或提示，不执行 Notebook 中的脚本或 HTML。数学公式支持 KaTeX 语法；`\href` 等需要 trust 的命令不执行，非法 LaTeX 以红色报错形式原样显示。公式渲染依赖 DSH 页面自带的 KaTeX 样式（与聊天数学公式同一套）。
- 不解析 embedded attachment 图片；图片引用只显示替代文本。
- 仅在 DSH 内置右侧文档预览中生效；`dsh-file-explorer-kit` 的「文件」页签有自己的内联文本预览，不受此插件影响。
- 非常大的 Notebook 需等待文本分页读完才会渲染（期间显示加载提示）。
- 切换环境会在下一次执行时关闭旧内核并启动新内核（命名空间与执行计数重置）；空闲内核 30 分钟后自动关闭。
