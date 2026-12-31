# 发布到 DSH 插件市场

npm 包名：`dsh-ipynb-notebook-preview`（已确认 npm 上未被占用；`dsh-ipynb-preview` 已被其他作者占用，故未使用）。
Cordis 条目 id：`ipynb-notebook-preview`。

## 只剩这三步需要你亲自做

1. 登录 npm 并发布（`prepack` 会自动先执行 `npm run build`）：

   ```powershell
   npm login
   npm publish --access public
   ```

2. 仓库已就位：<https://github.com/Fuyukun-zju/dsh-ipynb-notebook-preview>（`package.json` 的 `repository` / `homepage` / `bugs` 已填好，`origin` 已设置并推送 `main`）。

3. 向 `awesome-dsh-plugin/awesome-dsh-plugin` 提 PR，在 README 的「Docs & Rendering」分类下加一行：

   ```markdown
   - [Fuyukun-zju/dsh-ipynb-notebook-preview](https://github.com/Fuyukun-zju/dsh-ipynb-notebook-preview) - 在右侧文档预览中渲染并执行 Jupyter Notebook（.ipynb）：Markdown 与 KaTeX 数学公式、代码单元格、Python 环境选择、单元格运行/中断/重启、富输出与报错，以及执行结果写回。
   ```

   合并后 dsh-market 与官方 Discover 索引会在约一天内自动收录。

## 已替你完成的准备

- 唯一化的包名、条目 id、client 模块 id 与文档渲染器 id：`dsh-ipynb-notebook-preview` / `ipynb-notebook-preview`。
- `LICENSE`（MIT，含内嵌 KaTeX 的 MIT 许可证 `vendor/KATEX-LICENSE.txt`）、`README.md`、`icon.svg`、`locale/zh.json`、`locale/en.json`。
- 可复现构建：`src/client.js` + `src/execution.js` + `vendor/katex.min.js` → `lib/client.js`，`src/host/` → `lib/host/` 与 `lib/index.js`，`src/kernel/runner.py` → `lib/kernel/runner.py`；`package.json` 的 `prepack` 会先构建。
- `cordis.patch.yml`、`package.json`（`dsh.bundle.patch`、`dsh.client`、`exports`、`files`、`engines.dsh`、keywords）。
- 本地 git 仓库与首个提交。
- 已用真实 `.ipynb` 与公式样例验证渲染（见 `_tools/test-ipynb.cjs` 与 `assignment13.ipynb` 实测）。
