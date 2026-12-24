# 发布到 DSH 插件市场

npm 包名：`dsh-ipynb-notebook-preview`（已确认 npm 上未被占用；`dsh-ipynb-preview` 已被其他作者占用，故未使用）。
Cordis 条目 id：`ipynb-notebook-preview`。

## 只剩这三步需要你亲自做

1. 登录 npm 并发布（`prepack` 会自动先执行 `npm run build`）：

   ```powershell
   npm login
   npm publish --access public
   ```

2. 在 GitHub 网页新建一个空仓库（例如 `dsh-ipynb-notebook-preview`），然后把本目录推上去：
   本目录已初始化好 git 并生成了首个提交；填入你的 GitHub 用户名后执行：

   ```powershell
   git remote add origin https://github.com/<你的GitHub用户名>/dsh-ipynb-notebook-preview.git
   git push -u origin main
   ```

   可选：在 `package.json` 里补上 `repository` / `homepage` 字段后再提交一次。

3. 向 `awesome-dsh-plugin/awesome-dsh-plugin` 提 PR，在 README 的「Docs & Rendering」分类下加一行：

   ```markdown
   - [<你的GitHub用户名>/dsh-ipynb-notebook-preview](https://github.com/<你的GitHub用户名>/dsh-ipynb-notebook-preview) - 在右侧文档预览中渲染 Jupyter Notebook（.ipynb）：Markdown 与 KaTeX 数学公式、代码单元格、执行序号与文本/图片/报错输出；只读，不执行代码、不联网。
   ```

   合并后 dsh-market 与官方 Discover 索引会在约一天内自动收录。

## 已替你完成的准备

- 唯一化的包名、条目 id、client 模块 id 与文档渲染器 id：`dsh-ipynb-notebook-preview` / `ipynb-notebook-preview`。
- `LICENSE`（MIT，含内嵌 KaTeX 的 MIT 许可证 `vendor/KATEX-LICENSE.txt`）、`README.md`、`icon.svg`、`locale/zh.json`、`locale/en.json`。
- 可复现构建：`src/client.js` + `vendor/katex.min.js` → `scripts/build.mjs` → `lib/client.js`；`package.json` 的 `prepack` 会先构建。
- `cordis.patch.yml`、`package.json`（`dsh.bundle.patch`、`dsh.client`、`exports`、`files`、`engines.dsh`、keywords）。
- 本地 git 仓库与首个提交。
- 已用真实 `.ipynb` 与公式样例验证渲染（见 `_tools/test-ipynb.cjs` 与 `assignment13.ipynb` 实测）。
