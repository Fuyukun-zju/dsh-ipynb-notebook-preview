/**
 * dsh-ipynb-notebook-preview — Client half.
 *
 * Registers a `text-pages` document renderer for `.ipynb` through the built-in
 * `ctx.documentPreviews` registry and supplies its body component in the
 * `sidebar.right.tab.document` keyed slot. Read-only: parses the notebook JSON
 * already loaded by the document preview, executes nothing, and makes no
 * network requests.
 */
window.__ModuleLoader__.load({
  id: 'dsh-ipynb-notebook-preview',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')
    var h = React.createElement

    /*__EXECUTION_TOOLS__*/
    // KaTeX (MIT) is embedded by scripts/build.mjs; the page already ships the
    // matching KaTeX stylesheet and fonts for chat math, so only the renderer
    // JS is needed here to produce `.katex` markup.
    var katex = (function () {
      var module = { exports: {} }
      var exports = module.exports
      /*__KATEX_JS__*/
      return module.exports
    })()

    var BODY_ID = 'dsh-ipynb-notebook-preview/notebook'
    var NS = 'ipynbNotebookPreview'
    var CSS_TAG_ID = 'dsh-ipynb-notebook-preview/style'

    var ZH = {
      viewerLabel: 'Notebook',
      loading: '正在读取 Notebook…',
      parseError: '无法解析 Notebook JSON：{message}',
      invalidNotebook: '这不是有效的 Jupyter Notebook（缺少 cells 数组）。',
      meta: '{cells} 个单元格 · {code} 个代码 · {md} 个 Markdown',
      language: '语言：{language}',
      readOnly: '源码只读',
      empty: '这个 Notebook 没有单元格。',
      markdownPrompt: 'md',
      rawPrompt: 'raw',
      outputMore: '展开完整输出（{count} 字符）',
      outputMoreError: '展开完整报错（{count} 字符）',
      imageAlt: 'Notebook 输出图像',
      htmlUnsupported: '（HTML 输出未渲染）',
      unsupportedOutput: '（此输出类型暂不支持预览）',
      errorTitle: '报错',
      environmentLabel: '环境',
      environmentLoading: '正在发现 Python 环境…',
      environmentPlaceholder: '选择 Python 环境',
      environmentRefresh: '刷新环境',
      environmentAdd: '添加解释器…',
      environmentAddPlaceholder: '输入 Python 解释器绝对路径',
      environmentAddConfirm: '添加',
      environmentAddCancel: '取消',
      environmentRemove: '移除',
      environmentNone: '未找到可用的 Python 环境，请检查 PATH 或添加自定义解释器。',
      environmentInvalidPath: '请输入解释器的绝对路径。',
      environmentNotice: '环境提示：{message}',
      runCell: '运行',
      runAll: '运行全部',
      interrupt: '中断',
      restart: '重启内核',
      persistOutputs: '写回输出',
      kernelIdle: '内核空闲',
      kernelRunning: '正在执行单元格 {index}…',
      runningAll: '正在运行全部单元格…',
      interruptUnavailable: '当前没有正在执行的单元格。',
      kernelRestarted: '内核已重启',
      executionUnavailablePath: '无法定位当前 Notebook 的会话文件地址，不能执行单元格。',
      executionUnavailableHost: '暂不支持在远程执行主机上运行 Notebook。',
      pythonOnly: '当前仅支持执行 Python 代码单元格。',
      confirmTitle: '在所选环境运行 Notebook？',
      confirmBody: '代码将在本机以你的用户权限执行，可读写本机文件并访问网络。执行结束后默认会把输出与执行计数写回该 Notebook 文件（可在工具栏关闭“写回输出”）。所选环境：{environment}',
      confirmRun: '运行',
      confirmCancel: '取消',
      cellRunning: '运行中…',
      cellError: '执行失败',
      cellWarning: '提示：{message}',
      missingEnvironment: '请先选择一个可用的 Python 环境。',
      streamIncomplete: '执行流意外结束，未收到完成信号。',
      errorStale: 'Notebook 文件或目标单元格已更新，请重新加载预览后重试。',
      errorOutside: 'Notebook 不在当前会话的工作区范围内。',
      errorNotCode: '只能执行 code 类型的单元格。',
      errorNotPython: '当前仅支持执行 Python 代码单元格。',
      errorNotFound: 'Notebook 文件不存在或已被删除。',
      errorInvalidNotebook: 'Notebook 文件内容无效。',
      errorSession: '无法校验当前会话或会话不存在。',
      errorRemoteHost: '暂不支持在远程执行主机上运行 Notebook。',
      errorEnvironmentInvalid: '所选 Python 环境不可用，请刷新环境或重新选择。',
      errorBadRequest: '请求参数无效。',
      errorUnavailable: '当前 DSH 缺少执行所需的服务。',
      errorSaveFailed: '保存执行输出失败。',
    }

    var EN = {
      viewerLabel: 'Notebook',
      loading: 'Loading notebook…',
      parseError: 'Could not parse notebook JSON: {message}',
      invalidNotebook: 'This is not a valid Jupyter Notebook (missing cells array).',
      meta: '{cells} cells · {code} code · {md} markdown',
      language: 'Language: {language}',
      readOnly: 'Source read-only',
      empty: 'This notebook has no cells.',
      markdownPrompt: 'md',
      rawPrompt: 'raw',
      outputMore: 'Show full output ({count} characters)',
      outputMoreError: 'Show full traceback ({count} characters)',
      imageAlt: 'Notebook output image',
      htmlUnsupported: '(HTML output not rendered)',
      unsupportedOutput: '(This output type cannot be previewed)',
      errorTitle: 'Error',
      environmentLabel: 'Environment',
      environmentLoading: 'Discovering Python environments…',
      environmentPlaceholder: 'Choose a Python environment',
      environmentRefresh: 'Refresh environments',
      environmentAdd: 'Add interpreter…',
      environmentAddPlaceholder: 'Absolute path to a Python interpreter',
      environmentAddConfirm: 'Add',
      environmentAddCancel: 'Cancel',
      environmentRemove: 'Remove',
      environmentNone: 'No Python environment found. Check PATH or add a custom interpreter.',
      environmentInvalidPath: 'Enter an absolute path to an interpreter.',
      environmentNotice: 'Environment notice: {message}',
      runCell: 'Run',
      runAll: 'Run all',
      interrupt: 'Interrupt',
      restart: 'Restart kernel',
      persistOutputs: 'Save outputs',
      kernelIdle: 'Kernel idle',
      kernelRunning: 'Running cell {index}…',
      runningAll: 'Running all code cells…',
      interruptUnavailable: 'No cell is currently running.',
      kernelRestarted: 'Kernel restarted',
      executionUnavailablePath: 'Cannot locate this notebook\'s session file address; execution is unavailable.',
      executionUnavailableHost: 'Running notebooks on a remote execution host is not supported yet.',
      pythonOnly: 'Only Python code cells can be executed.',
      confirmTitle: 'Run this notebook in the selected environment?',
      confirmBody: 'Code runs on this machine with your user permissions and can read or write local files and access the network. Outputs and execution counts are written back to the notebook file by default after each run (turn off "Save outputs" in the toolbar to change this). Selected environment: {environment}',
      confirmRun: 'Run',
      confirmCancel: 'Cancel',
      cellRunning: 'Running…',
      cellError: 'Execution failed',
      cellWarning: 'Notice: {message}',
      missingEnvironment: 'Choose an available Python environment first.',
      streamIncomplete: 'The execution stream ended without a completion event.',
      errorStale: 'The notebook or target cell changed; reload the preview and try again.',
      errorOutside: 'The notebook is outside this session workspace.',
      errorNotCode: 'Only code cells can be executed.',
      errorNotPython: 'Only Python code cells can be executed.',
      errorNotFound: 'The notebook file does not exist or was deleted.',
      errorInvalidNotebook: 'The notebook file is not valid.',
      errorSession: 'The current session could not be verified.',
      errorRemoteHost: 'Running notebooks on a remote execution host is not supported yet.',
      errorEnvironmentInvalid: 'The selected Python environment is unavailable; refresh environments or choose another.',
      errorBadRequest: 'Invalid request.',
      errorUnavailable: 'A required DSH service is unavailable for execution.',
      errorSaveFailed: 'Could not save execution outputs.',
    }

    var CSS = [
      '.dsh-nb-root{box-sizing:border-box;min-width:0;padding:16px 20px 32px;color:var(--dsw-alias-label-primary);font-size:13.5px;line-height:1.6;overflow-wrap:anywhere;}',
      '.dsh-nb-state{padding:12px 0;font-size:12.5px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-error{padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.6;white-space:pre-wrap;word-break:break-word;}',
      '.dsh-nb-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin:0 0 14px;padding:0 0 10px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-badge{display:inline-flex;align-items:center;padding:0 6px;border-radius:var(--dsw-radius-xs);border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.dsh-nb-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 10px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.4;}',
      '.dsh-nb-env-field{display:flex;align-items:center;gap:5px;flex:1 1 220px;min-width:0;}',
      '.dsh-nb-toolbar-label{flex:none;font-size:11.5px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-nb-env-select{flex:1;min-width:0;max-width:100%;height:26px;padding:0 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;}',
      '.dsh-nb-btn{height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;line-height:24px;white-space:nowrap;cursor:pointer;}',
      '.dsh-nb-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);}',
      '.dsh-nb-btn:disabled{opacity:.5;cursor:default;}',
      '.dsh-nb-btn-primary{border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-nb-check{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--dsw-alias-label-secondary);cursor:pointer;user-select:none;white-space:nowrap;}',
      '.dsh-nb-check input{accent-color:var(--dsw-alias-brand-primary);}',
      '.dsh-nb-toolbar-status{font-size:11.5px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-toolbar-note{flex:1 1 100%;margin:0;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-warning{margin:0 0 10px;padding:6px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-warn-primary);font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;}',
      '.dsh-nb-custom-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 10px;}',
      '.dsh-nb-custom-list{flex:1 1 100%;display:flex;flex-direction:column;gap:4px;}',
      '.dsh-nb-custom-item{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--dsw-alias-label-secondary);}',
      '.dsh-nb-custom-path{min-width:0;overflow-wrap:anywhere;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);}',
      '.dsh-nb-input{flex:1 1 220px;min-width:0;height:26px;padding:0 7px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;}',
      '.dsh-nb-confirm-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 28%,transparent);}',
      '.dsh-nb-confirm{width:100%;max-width:420px;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 8px 32px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);}',
      '.dsh-nb-confirm-title{margin:0 0 8px;font-size:14px;font-weight:600;}',
      '.dsh-nb-confirm-body{margin:0 0 14px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}',
      '.dsh-nb-confirm-actions{display:flex;justify-content:flex-end;gap:8px;}',
      '.dsh-nb-cell-running .dsh-nb-code{border-color:var(--dsw-alias-brand-primary);}',
      '.dsh-nb-run{margin-top:4px;height:20px;padding:0 5px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);font-size:10.5px;line-height:18px;cursor:pointer;white-space:nowrap;}',
      '.dsh-nb-run:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}',
      '.dsh-nb-run:disabled{opacity:.5;cursor:default;}',
      '.dsh-nb-cell-status{display:flex;align-items:center;gap:6px;margin-top:4px;font-size:11.5px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-cell-error{color:var(--dsw-alias-state-error-primary);}',
      '.dsh-nb-cell{display:flex;align-items:flex-start;gap:10px;margin:10px 0;min-width:0;}',
      '.dsh-nb-gutter{flex:none;width:56px;padding-top:9px;text-align:right;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:11px;line-height:18px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;user-select:none;}',
      '.dsh-nb-main{flex:1;min-width:0;}',
      '.dsh-nb-code{margin:0;padding:10px 12px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);overflow-x:auto;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:1.55;white-space:pre;tab-size:4;color:var(--dsw-alias-label-primary);}',
      '.dsh-nb-outputs{display:flex;flex-direction:column;gap:4px;margin-top:6px;}',
      '.dsh-nb-output{margin:0;padding:8px 10px;border-left:2px solid var(--dsw-alias-border-l2);border-radius:0 var(--dsw-radius-sm) var(--dsw-radius-sm) 0;background:var(--dsw-alias-bg-base);overflow-x:auto;}',
      '.dsh-nb-output-stderr{border-left-color:var(--dsw-alias-state-warn-primary);}',
      '.dsh-nb-output-error{border-left-color:var(--dsw-alias-state-error-primary);}',
      '.dsh-nb-output-error .dsh-nb-pre{color:var(--dsw-alias-state-error-primary);}',
      '.dsh-nb-output-img{display:flex;justify-content:flex-start;padding:8px;background:var(--dsw-alias-bg-base);border-left-color:var(--dsw-alias-border-l1);}',
      '.dsh-nb-img{display:block;max-width:100%;height:auto;border-radius:var(--dsw-radius-xs);}',
      '.dsh-nb-pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);}',
      '.dsh-nb-details{font-size:11.5px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-summary{cursor:pointer;user-select:none;padding:1px 0;}',
      '.dsh-nb-details>.dsh-nb-pre{margin-top:6px;}',
      '.dsh-nb-note{font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-md>:first-child{margin-top:0;}',
      '.dsh-nb-md h1,.dsh-nb-md h2,.dsh-nb-md h3,.dsh-nb-md h4,.dsh-nb-md h5,.dsh-nb-md h6{margin:16px 0 6px;line-height:1.35;font-weight:600;color:var(--dsw-alias-label-primary);}',
      '.dsh-nb-md h1{font-size:1.55em;padding-bottom:4px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-nb-md h2{font-size:1.3em;padding-bottom:3px;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-nb-md h3{font-size:1.14em;}',
      '.dsh-nb-md h4{font-size:1.02em;}',
      '.dsh-nb-md h5,.dsh-nb-md h6{font-size:.96em;color:var(--dsw-alias-label-secondary);}',
      '.dsh-nb-md p{margin:8px 0;}',
      '.dsh-nb-md ul,.dsh-nb-md ol{margin:8px 0;padding-left:1.5em;}',
      '.dsh-nb-md li{margin:3px 0;}',
      '.dsh-nb-md blockquote{margin:8px 0;padding:2px 12px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);}',
      '.dsh-nb-inline-code{padding:1px 5px;border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:.9em;}',
      '.dsh-nb-md-code{margin:10px 0;padding:10px 12px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);overflow:auto;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:1.55;white-space:pre;}',
      '.dsh-nb-hr{margin:14px 0;border:none;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.dsh-nb-table-wrap{margin:10px 0;overflow-x:auto;}',
      '.dsh-nb-table{border-collapse:collapse;font-size:12.5px;line-height:1.5;}',
      '.dsh-nb-table th,.dsh-nb-table td{padding:5px 9px;border:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top;}',
      '.dsh-nb-table th{background:var(--dsw-alias-bg-layer-2);font-weight:600;}',
      '.dsh-nb-link{color:var(--dsw-alias-brand-primary);text-decoration:underline;text-underline-offset:2px;}',
      '.dsh-nb-math{display:inline-block;max-width:100%;vertical-align:middle;overflow-x:auto;overflow-y:hidden;}',
      '.dsh-nb-math .katex{font-size:1.02em;}',
      '.dsh-nb-math-display{display:block;margin:10px 0;padding:4px 0;overflow-x:auto;overflow-y:hidden;text-align:center;}',
      '.dsh-nb-math-display .katex-display{margin:0;}',
      '.dsh-nb-math-error{color:var(--dsw-alias-state-error-primary);}',
    ].join('')

    /* ────────────────────────── 文本 / Markdown 工具 ────────────────────────── */

    function joinSource(source) {
      if (Array.isArray(source)) return source.join('')
      return typeof source === 'string' ? source : ''
    }

    function stripAnsi(text) {
      return String(text === null || text === undefined ? '' : text).replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    }

    function stripHtml(html) {
      return String(html === null || html === undefined ? '' : html)
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
    }

    // Math alternatives come first so their contents are never parsed as
    // Markdown emphasis (e.g. `_` inside `$F_1$`). Single-dollar math requires
    // a non-space character after `$` and before the closing `$`, which keeps
    // prices like "$5 and $10" as plain text.
    var INLINE_RE = /((?<!\\)\$\$[\s\S]+?\$\$)|((?<!\\)\\\[[\s\S]+?\\\])|((?<!\\)\\\([\s\S]+?\\\))|((?<!\\)\$[^$\s](?:[^$\n]*[^$\s])?\$)|(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\n]+\*)|((?<![\w\\])_[^_\n]+_(?!\w))|(\[[^\]\n]+\]\([^)\s]+\))/g

    function renderMath(tex, displayMode, key) {
      var source = String(tex === null || tex === undefined ? '' : tex).trim()
      if (source === '') return null
      if (!katex || typeof katex.renderToString !== 'function') {
        return h('code', { key: key, className: 'dsh-nb-inline-code' }, source)
      }
      try {
        var html = katex.renderToString(source, {
          displayMode: displayMode === true,
          throwOnError: false,
          strict: 'ignore',
          trust: false,
          output: 'html',
        })
        return h('span', {
          key: key,
          className: 'dsh-nb-math' + (displayMode ? ' dsh-nb-math-display' : ''),
          dangerouslySetInnerHTML: { __html: html },
        })
      } catch (err) {
        return h('code', { key: key, className: 'dsh-nb-inline-code dsh-nb-math-error' }, source)
      }
    }

    function isSafeHref(href) {
      return /^(https?:|mailto:|#)/i.test(href)
    }

    function parseInline(text, keyPrefix) {
      var out = []
      var source = String(text === null || text === undefined ? '' : text)
      var last = 0
      var index = 0
      var match
      // A fresh regex per call: recursive inline parsing must not disturb the
      // outer scan's lastIndex (a shared global regex would loop forever).
      var pattern = new RegExp(INLINE_RE.source, 'g')
      while ((match = pattern.exec(source)) !== null) {
        if (match.index > last) out.push(source.slice(last, match.index))
        var token = match[0]
        var key = keyPrefix + '-i' + (index++)
        if (token.slice(0, 2) === '$$') {
          var display = renderMath(token.slice(2, -2), true, key)
          if (display !== null) out.push(display)
        } else if (token.slice(0, 2) === '\\[') {
          var displayBracket = renderMath(token.slice(2, -2), true, key)
          if (displayBracket !== null) out.push(displayBracket)
        } else if (token.slice(0, 2) === '\\(') {
          var inlineParen = renderMath(token.slice(2, -2), false, key)
          if (inlineParen !== null) out.push(inlineParen)
        } else if (token.charAt(0) === '$') {
          var inlineMath = renderMath(token.slice(1, -1), false, key)
          if (inlineMath !== null) out.push(inlineMath)
        } else if (token.charAt(0) === '`') {
          out.push(h('code', { key: key, className: 'dsh-nb-inline-code' }, token.slice(1, -1)))
        } else if (token.slice(0, 2) === '**' || token.slice(0, 2) === '__') {
          out.push(h('strong', { key: key }, parseInline(token.slice(2, -2), key)))
        } else if (token.charAt(0) === '*' || token.charAt(0) === '_') {
          out.push(h('em', { key: key }, parseInline(token.slice(1, -1), key)))
        } else {
          var link = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(token)
          if (link && isSafeHref(link[2])) {
            out.push(h('a', {
              key: key, href: link[2], target: '_blank', rel: 'noreferrer noopener', className: 'dsh-nb-link',
            }, parseInline(link[1], key)))
          } else {
            out.push(token)
          }
        }
        last = match.index + token.length
      }
      if (last < source.length) out.push(source.slice(last))
      return out
    }

    function listItemMatch(line) {
      var match = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
      if (!match) return null
      return {
        indent: match[1].replace(/\t/g, '    ').length,
        ordered: /\d/.test(match[2]),
        text: match[3],
      }
    }

    function splitTableRow(line) {
      var trimmed = line.trim()
      if (trimmed.charAt(0) === '|') trimmed = trimmed.slice(1)
      if (trimmed.length > 0 && trimmed.charAt(trimmed.length - 1) === '|') trimmed = trimmed.slice(0, -1)
      return trimmed.split('|').map(function (cell) { return cell.trim() })
    }

    function parseList(lines, start, keyPrefix, counter) {
      var first = listItemMatch(lines[start])
      var baseIndent = first.indent
      var ordered = first.ordered
      var items = []
      var i = start
      while (i < lines.length) {
        var match = listItemMatch(lines[i])
        if (match) {
          if (match.indent < baseIndent) break
          if (match.indent === baseIndent && match.ordered !== ordered) break
          items.push({ indent: match.indent, text: match.text, extra: [] })
          i += 1
          continue
        }
        if (/^\s*$/.test(lines[i])) {
          var j = i + 1
          while (j < lines.length && /^\s*$/.test(lines[j])) j += 1
          if (j < lines.length && (listItemMatch(lines[j]) || /^\s+/.test(lines[j]))) {
            i = j
            continue
          }
          break
        }
        if (items.length > 0 && /^\s+/.test(lines[i])) {
          items[items.length - 1].extra.push(lines[i].trim())
          i += 1
          continue
        }
        break
      }
      var tag = ordered ? 'ol' : 'ul'
      var itemKey = keyPrefix + '-l' + (counter++)
      var node = h(tag, { key: itemKey, className: 'dsh-nb-list' }, items.map(function (item, index) {
        var text = item.text + (item.extra.length ? ' ' + item.extra.join(' ') : '')
        var nested = item.indent > baseIndent
        return h('li', {
          key: itemKey + '-i' + index,
          style: nested ? { marginLeft: Math.min(48, (item.indent - baseIndent) * 4) + 'px' } : undefined,
        }, parseInline(text, itemKey + '-i' + index))
      }))
      return { node: node, next: i, counter: counter }
    }

    function isBlockStart(line) {
      return /^\s*(```+|~~~+)/.test(line)
        || /^\s*\$\$/.test(line)
        || /^#{1,6}\s+/.test(line)
        || /^\s*>\s?/.test(line)
        || /^\s*([-*+]|\d+[.)])\s+/.test(line)
        || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)
    }

    function parseBlocks(lines, keyPrefix) {
      var blocks = []
      var i = 0
      var counter = 0
      function nextKey() { return keyPrefix + '-b' + (counter++) }
      while (i < lines.length) {
        var line = lines[i]
        if (/^\s*$/.test(line)) {
          i += 1
          continue
        }
        if (/^\s*\$\$/.test(line)) {
          var mathRest = line.trim().slice(2)
          var mathLines = []
          var mathClosed = false
          var sameLineClose = mathRest.indexOf('$$')
          if (sameLineClose >= 0) {
            mathLines.push(mathRest.slice(0, sameLineClose))
            mathClosed = true
            i += 1
          } else {
            if (mathRest !== '') mathLines.push(mathRest)
            i += 1
            while (i < lines.length) {
              var closeIndex = lines[i].indexOf('$$')
              if (closeIndex >= 0) {
                mathLines.push(lines[i].slice(0, closeIndex))
                i += 1
                mathClosed = true
                break
              }
              mathLines.push(lines[i])
              i += 1
            }
          }
          var mathKey = nextKey()
          if (mathClosed) {
            var mathNode = renderMath(mathLines.join('\n'), true, mathKey)
            if (mathNode !== null) blocks.push(mathNode)
          } else {
            blocks.push(h('pre', { key: mathKey, className: 'dsh-nb-md-code' }, '$$' + mathLines.join('\n')))
          }
          continue
        }
        var fence = /^\s*(```+|~~~+)\s*([\w+-]*)\s*$/.exec(line)
        if (fence) {
          var fenceChar = fence[1].charAt(0)
          var closing = new RegExp('^\\s*' + fenceChar + '{3,}\\s*$')
          var buf = []
          i += 1
          while (i < lines.length && !closing.test(lines[i])) {
            buf.push(lines[i])
            i += 1
          }
          if (i < lines.length) i += 1
          blocks.push(h('pre', { key: nextKey(), className: 'dsh-nb-md-code' },
            h('code', null, buf.join('\n'))))
          continue
        }
        var heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
        if (heading) {
          var level = Math.min(6, heading[1].length)
          blocks.push(h('h' + level, {
            key: nextKey(), className: 'dsh-nb-md-h dsh-nb-md-h' + level,
          }, parseInline(heading[2], nextKey())))
          i += 1
          continue
        }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
          blocks.push(h('hr', { key: nextKey(), className: 'dsh-nb-hr' }))
          i += 1
          continue
        }
        if (line.indexOf('|') >= 0 && i + 1 < lines.length
          && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
          var header = splitTableRow(line)
          i += 2
          var rows = []
          while (i < lines.length && lines[i].indexOf('|') >= 0 && !/^\s*$/.test(lines[i])) {
            rows.push(splitTableRow(lines[i]))
            i += 1
          }
          var tableKey = nextKey()
          blocks.push(h('div', { key: tableKey, className: 'dsh-nb-table-wrap' },
            h('table', { className: 'dsh-nb-table' },
              h('thead', null, h('tr', null, header.map(function (cell, cellIndex) {
                return h('th', { key: schemaKey(tableKey, 'th', cellIndex) }, parseInline(cell, tableKey + '-th' + cellIndex))
              }))),
              h('tbody', null, rows.map(function (row, rowIndex) {
                return h('tr', { key: schemaKey(tableKey, 'tr', rowIndex) }, row.map(function (cell, cellIndex) {
                  return h('td', { key: schemaKey(tableKey, 'td', rowIndex + '-' + cellIndex) }, parseInline(cell, tableKey + '-td' + rowIndex + '-' + cellIndex))
                }))
              })))))
          continue
        }
        if (/^\s*>\s?/.test(line)) {
          var quoteLines = []
          while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
            quoteLines.push(lines[i].replace(/^\s*>\s?/, ''))
            i += 1
          }
          blocks.push(h('blockquote', { key: nextKey(), className: 'dsh-nb-quote' }, parseBlocks(quoteLines, nextKey())))
          continue
        }
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
          var result = parseList(lines, i, keyPrefix, counter)
          counter = result.counter + 1
          blocks.push(result.node)
          i = result.next
          continue
        }
        var paragraph = [line]
        i += 1
        while (i < lines.length && !/^\s*$/.test(lines[i]) && !isBlockStart(lines[i])) {
          paragraph.push(lines[i])
          i += 1
        }
        blocks.push(h('p', { key: nextKey(), className: 'dsh-nb-md-p' }, parseInline(paragraph.join(' '), nextKey())))
      }
      return blocks
    }

    function schemaKey(prefix, part, index) {
      return prefix + '-' + part + '-' + index
    }

    function renderMarkdown(text, keyPrefix) {
      var lines = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n').split('\n')
      return parseBlocks(lines, keyPrefix || 'md')
    }

    /* ────────────────────────── Notebook 解析与渲染 ────────────────────────── */

    function fallbackText(key, params) {
      var dict = ZH
      var template = dict[key]
      if (typeof template !== 'string') return key
      if (params && typeof params === 'object') {
        return template.replace(/\{(\w+)\}/g, function (whole, name) {
          return Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole
        })
      }
      return template
    }

    function makeTranslator(props) {
      if (props && typeof props.t === 'function') {
        return function (key, params) {
          try {
            var value = props.t(key, params)
            return typeof value === 'string' && value !== '' ? value : fallbackText(key, params)
          } catch (err) {
            return fallbackText(key, params)
          }
        }
      }
      return fallbackText
    }

    function renderPre(text, t, key, isError) {
      var value = String(text === null || text === undefined ? '' : text).replace(/\s+$/, '')
      if (value === '') return null
      var lines = value.split('\n').length
      var long = value.length > 1500 || lines > 24
      if (!long) return h('pre', { className: 'dsh-nb-pre' }, value)
      var summaryKey = isError ? 'outputMoreError' : 'outputMore'
      return h('details', { key: key, className: 'dsh-nb-details' },
        h('summary', { className: 'dsh-nb-summary' }, t(summaryKey, { count: value.length })),
        h('pre', { className: 'dsh-nb-pre' }, value))
    }

    function localizeError(error, t) {
      var code = error && typeof error.code === 'string' ? error.code : ''
      var keys = {
        'notebook/stale': 'errorStale',
        'notebook/outside-workspace': 'errorOutside',
        'notebook/not-code': 'errorNotCode',
        'notebook/notpython': 'errorNotPython',
        'notebook/not-found': 'errorNotFound',
        'notebook/not-file': 'errorNotFound',
        'notebook/invalid': 'errorInvalidNotebook',
        'session/not-found': 'errorSession',
        'session/invalid': 'errorSession',
        'execution/remote-host-unsupported': 'errorRemoteHost',
        'environment/invalid': 'errorEnvironmentInvalid',
        'request/bad-session': 'errorBadRequest',
        'request/bad-path': 'errorBadRequest',
        'request/invalid': 'errorBadRequest',
        'request/unavailable': 'errorUnavailable',
        'save/failed': 'errorSaveFailed',
      }
      if (keys[code]) return t(keys[code])
      return error && error.message ? error.message : String(error)
    }

    function localizeEnvironmentErrors(errors, t) {
      return (Array.isArray(errors) ? errors : []).map(function (message) {
        if (typeof message !== 'string') return String(message)
        if (message.indexOf('未找到可用的 Python 解释器') === 0) return t('environmentNone')
        if (message.indexOf('自定义解释器路径必须是绝对路径') === 0) return t('environmentInvalidPath')
        if (message.indexOf('无法使用 ') === 0) return t('errorEnvironmentInvalid')
        return message
      })
    }

    function renderOutput(out, index, t) {
      if (!out || typeof out !== 'object') return null
      var key = 'out-' + index
      var type = out.output_type
      if (type === 'stream') {
        var streamText = joinSource(out.text)
        var stderr = out.name === 'stderr'
        return h('div', {
          key: key, className: 'dsh-nb-output' + (stderr ? ' dsh-nb-output-stderr' : ''),
        }, renderPre(streamText, t, key + '-pre', stderr))
      }
      if (type === 'error') {
        var trace = Array.isArray(out.traceback) && out.traceback.length > 0
          ? out.traceback.join('\n')
          : String(out.ename || t('errorTitle')) + ': ' + String(out.evalue || '')
        return h('div', { key: key, className: 'dsh-nb-output dsh-nb-output-error' },
          renderPre(stripAnsi(trace), t, key + '-pre', true))
      }
      var data = out.data && typeof out.data === 'object' ? out.data : {}
      var images = []
      if (typeof data['image/png'] === 'string' && data['image/png'] !== '') {
        images.push(h('img', {
          key: key + '-png', className: 'dsh-nb-img', alt: t('imageAlt'),
          src: 'data:image/png;base64,' + data['image/png'].replace(/\s+/g, ''),
        }))
      } else if (typeof data['image/jpeg'] === 'string' && data['image/jpeg'] !== '') {
        images.push(h('img', {
          key: key + '-jpeg', className: 'dsh-nb-img', alt: t('imageAlt'),
          src: 'data:image/jpeg;base64,' + data['image/jpeg'].replace(/\s+/g, ''),
        }))
      } else if (typeof data['image/svg+xml'] === 'string' && data['image/svg+xml'] !== '') {
        images.push(h('img', {
          key: key + '-svg', className: 'dsh-nb-img', alt: t('imageAlt'),
          src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(joinSource(data['image/svg+xml'])),
        }))
      }
      var parts = []
      if (images.length > 0) {
        parts.push(h('div', { key: key + '-img', className: 'dsh-nb-output dsh-nb-output-img' }, images))
      }
      if (images.length === 0) {
        var plain = null
        if (typeof data['text/plain'] === 'string') {
          plain = joinSource(data['text/plain'])
        } else if (typeof data['application/json'] === 'string') {
          plain = data['application/json']
        } else if (data['application/json'] !== undefined) {
          try { plain = JSON.stringify(data['application/json'], null, 2) } catch (err) { plain = String(data['application/json']) }
        } else if (typeof data['text/markdown'] === 'string') {
          plain = joinSource(data['text/markdown'])
        } else if (typeof data['text/html'] === 'string') {
          var stripped = stripHtml(data['text/html']).trim()
          if (stripped !== '') plain = stripped
          else parts.push(h('div', { key: key + '-html', className: 'dsh-nb-note' }, t('htmlUnsupported')))
        }
        if (plain !== null && plain !== '') {
          parts.push(h('div', { key: key + '-text', className: 'dsh-nb-output' },
            renderPre(plain, t, key + '-text-pre', false)))
        }
      }
      if (parts.length === 0) {
        parts.push(h('div', { key: key + '-empty', className: 'dsh-nb-note' }, t('unsupportedOutput')))
      }
      return h(React.Fragment, { key: key }, parts)
    }

    function renderOutputs(outputs, t) {
      if (!Array.isArray(outputs) || outputs.length === 0) return null
      return h('div', { className: 'dsh-nb-outputs' }, outputs.map(function (out, index) {
        return renderOutput(out, index, t)
      }))
    }

    function renderCell(cell, index, t, options) {
      options = options || {}
      var kind = cell && typeof cell.cell_type === 'string' ? cell.cell_type : 'code'
      var source = joinSource(cell && cell.source)
      if (kind === 'markdown') {
        return h('div', { key: 'cell-' + index, className: 'dsh-nb-cell dsh-nb-cell-md' },
          h('div', { className: 'dsh-nb-gutter' }, t('markdownPrompt')),
          h('div', { className: 'dsh-nb-main dsh-nb-md' }, renderMarkdown(source, 'md-' + index)))
      }
      if (kind === 'raw') {
        return h('div', { key: 'cell-' + index, className: 'dsh-nb-cell dsh-nb-cell-raw' },
          h('div', { className: 'dsh-nb-gutter' }, t('rawPrompt')),
          h('div', { className: 'dsh-nb-main' }, h('pre', { className: 'dsh-nb-code' }, source)))
      }
      var execution = options.execution || null
      var count = execution && execution.executionCount !== undefined && execution.executionCount !== null
        ? execution.executionCount
        : (cell ? cell.execution_count : null)
      var prompt = 'In [' + (count === null || count === undefined ? ' ' : count) + ']:'
      var running = !!(execution && execution.status === 'running')
      var outputs = execution && Array.isArray(execution.outputs) ? execution.outputs : (cell && cell.outputs)
      var gutterChildren = [h('div', { key: 'prompt', className: 'dsh-nb-prompt' }, prompt)]
      if (options.executionEnabled) {
        gutterChildren.push(h('button', {
          key: 'run',
          type: 'button',
          className: 'dsh-nb-run',
          disabled: !options.canRun || !!options.globalBusy || running,
          title: t('runCell'),
          'aria-label': t('runCell') + ' ' + (index + 1),
          onClick: function () { if (typeof options.onRun === 'function') options.onRun(index) },
        }, running ? t('cellRunning') : t('runCell')))
      }
      var mainChildren = [h('pre', { key: 'code', className: 'dsh-nb-code' }, source)]
      if (execution && running) {
        mainChildren.push(h('div', { key: 'running', className: 'dsh-nb-cell-status' }, t('cellRunning')))
      } else if (execution && execution.status === 'error') {
        mainChildren.push(h('div', { key: 'error-status', className: 'dsh-nb-cell-status dsh-nb-cell-error' }, t('cellError')))
      }
      if (execution && typeof execution.warning === 'string' && execution.warning !== '') {
        mainChildren.push(h('div', { key: 'warning', className: 'dsh-nb-warning' }, t('cellWarning', { message: execution.warning })))
      }
      mainChildren.push(h('div', { key: 'outputs' }, renderOutputs(outputs, t)))
      return h('div', { key: 'cell-' + index, className: 'dsh-nb-cell dsh-nb-cell-code' + (running ? ' dsh-nb-cell-running' : '') },
        h('div', { className: 'dsh-nb-gutter' }, gutterChildren),
        h('div', { className: 'dsh-nb-main' },
          mainChildren))
    }

    function languageOf(notebook) {
      try {
        var metadata = notebook && notebook.metadata ? notebook.metadata : {}
        if (metadata.language_info && typeof metadata.language_info.name === 'string') return metadata.language_info.name
        if (metadata.kernelspec && typeof metadata.kernelspec.language === 'string') return metadata.kernelspec.language
        if (metadata.kernelspec && typeof metadata.kernelspec.name === 'string') return metadata.kernelspec.name
      } catch (err) { /* fall through */ }
      return ''
    }

    function parseNotebookText(text) {
      try {
        var notebook = JSON.parse(text)
        if (!notebook || typeof notebook !== 'object' || !Array.isArray(notebook.cells)) {
          return { status: 'invalid' }
        }
        return { status: 'ready', notebook: notebook }
      } catch (err) {
        return { status: 'error', message: err && err.message ? err.message : String(err) }
      }
    }

    function isPythonNotebook(language) {
      if (!language) return true
      return /python/i.test(String(language))
    }

    function isAbsolutePathInput(value) {
      return typeof value === 'string' && (value.charAt(0) === '/' || /^[A-Za-z]:[\\/]/.test(value))
    }

    function NotebookBody(props) {
      var content = props.content
      var text = content && content.kind === 'text' ? content.text : ''
    var eof = !!(content && content.kind === 'text' && content.eof)
    var t = makeTranslator(props)
      var resourceAddress = props && typeof props.resourceAddress === 'string' ? props.resourceAddress : ''
      var absolutePath = ''
      if (props && typeof props.useResource === 'function') {
        try {
          var resourceSnapshot = props.useResource(resourceAddress)
          if (resourceSnapshot && resourceSnapshot.value && typeof resourceSnapshot.value.absolutePath === 'string') {
            absolutePath = resourceSnapshot.value.absolutePath
          }
        } catch (err) { /* metadata may be unavailable until the file read settles */ }
      }
      var baseUri = typeof document !== 'undefined' && typeof document.baseURI === 'string' ? document.baseURI : ''
      var addressInfo = React.useMemo(function () {
        return executionTools.parseSessionAddress(resourceAddress)
      }, [resourceAddress])
      var sessionId = addressInfo && addressInfo.sessionId ? addressInfo.sessionId : ''
      var remoteHostId = addressInfo && addressInfo.hostId ? addressInfo.hostId : ''
      var canLocate = absolutePath !== '' && sessionId !== '' && remoteHostId === ''

      var envStateTuple = React.useState(function () {
        return { status: canLocate ? 'loading' : 'idle', environments: [], recommended: '', errors: [] }
      })
      var envState = envStateTuple[0]
      var setEnvState = envStateTuple[1]
      var selectedTuple = React.useState('')
      var selectedEnv = selectedTuple[0]
      var setSelectedEnv = selectedTuple[1]
      var refreshTuple = React.useState(0)
      var envRefreshToken = refreshTuple[0]
      var setEnvRefreshToken = refreshTuple[1]
      var customOpenTuple = React.useState(false)
      var customOpen = customOpenTuple[0]
      var setCustomOpen = customOpenTuple[1]
      var customInputTuple = React.useState('')
      var customInput = customInputTuple[0]
      var setCustomInput = customInputTuple[1]
      var busyTuple = React.useState(null)
      var busyCell = busyTuple[0]
      var setBusyCell = busyTuple[1]
      var runAllTuple = React.useState(false)
      var runAllBusy = runAllTuple[0]
      var setRunAllBusy = runAllTuple[1]
      var cellStatesTuple = React.useState(function () { return {} })
      var cellStates = cellStatesTuple[0]
      var setCellStates = cellStatesTuple[1]
      var fatalTuple = React.useState('')
      var fatalError = fatalTuple[0]
      var setFatalError = fatalTuple[1]
      var noticeTuple = React.useState('')
      var kernelNotice = noticeTuple[0]
      var setKernelNotice = noticeTuple[1]
      var persistTuple = React.useState(function () { return executionTools.getPersistOutputs() })
      var persistOutputs = persistTuple[0]
      var setPersistOutputsState = persistTuple[1]
      var confirmTuple = React.useState(false)
      var confirmOpen = confirmTuple[0]
      var setConfirmOpen = confirmTuple[1]
      var abortRef = React.useRef(null)
      var pendingRef = React.useRef(null)
      var runningRef = React.useRef(false)
      var stopAllRef = React.useRef(false)
      var pendingSelectRef = React.useRef('')
      var refreshRef = React.useRef(false)
      var mountedRef = React.useRef(true)

      var parsed = React.useMemo(function () {
        if (!eof) return { status: 'loading' }
        return parseNotebookText(text)
      }, [text, eof])

      React.useEffect(function () {
        mountedRef.current = true
        return function () {
          mountedRef.current = false
          if (abortRef.current) {
            try { abortRef.current.abort() } catch (err) { /* ignore */ }
          }
        }
      }, [])

      React.useEffect(function () {
        if (!eof || !canLocate) return undefined
        var cancelled = false
        var controller = new AbortController()
        var force = refreshRef.current
        refreshRef.current = false
        setEnvState(function (prev) {
          return Object.assign({}, prev, { status: 'loading' })
        })
        executionTools.fetchEnvironments({
          sessionId: sessionId,
          notebookPath: absolutePath,
          customPaths: executionTools.loadCustomEnvironments(),
          refresh: force,
          baseUri: baseUri,
          signal: controller.signal,
        }).then(function (data) {
          if (cancelled || !mountedRef.current) return
          var environments = data && Array.isArray(data.environments) ? data.environments : []
          var saved = executionTools.getSelectedEnvironment(absolutePath)
          var pending = pendingSelectRef.current
          pendingSelectRef.current = ''
          var chosen = ''
          if (pending && environments.some(function (env) { return env.pythonPath === pending })) chosen = pending
          else if (saved && environments.some(function (env) { return env.pythonPath === saved })) chosen = saved
          else if (data && data.recommendedEnvironmentPath && environments.some(function (env) { return env.pythonPath === data.recommendedEnvironmentPath })) chosen = data.recommendedEnvironmentPath
          else if (environments.length > 0) chosen = environments[0].pythonPath
          setEnvState({
            status: 'ready',
            environments: environments,
            recommended: data && data.recommendedEnvironmentPath ? data.recommendedEnvironmentPath : '',
            errors: data && Array.isArray(data.errors) ? data.errors : [],
          })
          setSelectedEnv(chosen)
          if (chosen) executionTools.setSelectedEnvironment(absolutePath, chosen)
        }).catch(function (error) {
          if (cancelled || !mountedRef.current || (error && error.name === 'AbortError')) return
          setSelectedEnv('')
          setEnvState({
            status: 'error',
            environments: [],
            recommended: '',
            errors: [localizeError(error, t)],
          })
        })
        return function () {
          cancelled = true
          controller.abort()
        }
      }, [eof, canLocate, sessionId, absolutePath, baseUri, envRefreshToken])

      React.useEffect(function () {
        if (!parsed || parsed.status !== 'ready') return
        setCellStates(function (prev) {
          var keys = Object.keys(prev)
          if (keys.length === 0) return prev
          var next = null
          for (var k = 0; k < keys.length; k += 1) {
            var index = Number(keys[k])
            var state = prev[keys[k]]
            var cell = parsed.notebook.cells[index]
            if (!state || !state.saved || !cell || state.status === 'running') continue
            var fileOutputs = Array.isArray(cell.outputs) ? cell.outputs : []
            var sameOutputs = false
            try {
              sameOutputs = JSON.stringify(fileOutputs) === JSON.stringify(state.outputs || [])
            } catch (err) { sameOutputs = false }
            if (sameOutputs && cell.execution_count === state.executionCount) {
              if (!next) next = Object.assign({}, prev)
              delete next[keys[k]]
            }
          }
          return next || prev
        })
      }, [parsed])

      function updateCell(index, updater) {
        setCellStates(function (prev) {
          var current = prev[index] || { outputs: [], status: 'idle' }
          var next = updater(current)
          if (next === current) return prev
          var copy = Object.assign({}, prev)
          copy[index] = next
          return copy
        })
      }

      function handleEvent(index, event) {
        if (!event || typeof event !== 'object') return
        if (event.type === 'warning') {
          if (typeof event.message === 'string' && event.message !== '') {
            updateCell(index, function (cur) { return Object.assign({}, cur, { warning: event.message }) })
          }
          return
        }
        if (event.type === 'saved') {
          updateCell(index, function (cur) { return Object.assign({}, cur, { saved: true }) })
          return
        }
        if (event.type === 'started') {
          updateCell(index, function (cur) {
            return Object.assign({}, cur, {
              status: 'running',
              executionCount: typeof event.execution_count === 'number' ? event.execution_count : cur.executionCount,
            })
          })
          return
        }
        if (event.type === 'done') {
          updateCell(index, function (cur) {
            return Object.assign({}, cur, {
              status: event.status === 'error' ? 'error' : 'done',
              executionCount: typeof event.execution_count === 'number' ? event.execution_count : cur.executionCount,
            })
          })
          return
        }
        updateCell(index, function (cur) {
          var nextCount = cur.executionCount
          if (event.type === 'execute_result' && typeof event.execution_count === 'number') nextCount = event.execution_count
          return Object.assign({}, cur, {
            outputs: executionTools.applyOutputEvent(cur.outputs || [], event),
            executionCount: nextCount,
          })
        })
      }

      var notebook = parsed.status === 'ready' ? parsed.notebook : null
      var cells = notebook ? notebook.cells : []
      var language = notebook ? languageOf(notebook) : ''
      var isPython = isPythonNotebook(language)
      var environments = envState.environments || []
      var canExecute = canLocate && isPython && envState.status === 'ready' && environments.length > 0 && selectedEnv !== ''
      var executionUnavailableReason = ''
      if (!canLocate) executionUnavailableReason = remoteHostId ? t('executionUnavailableHost') : t('executionUnavailablePath')
      else if (parsed.status === 'ready' && !isPython) executionUnavailableReason = t('pythonOnly')

      function selectedLabel() {
        for (var e = 0; e < environments.length; e += 1) {
          if (environments[e].pythonPath === selectedEnv) return environments[e].label
        }
        return selectedEnv
      }

      async function executeCellNow(index) {
        if (!canExecute || !selectedEnv) {
          setFatalError(t('missingEnvironment'))
          return false
        }
        var cell = cells[index]
        var source = joinSource(cell && cell.source)
        var cellId = cell && typeof cell.id === 'string' ? cell.id : undefined
        var controller = new AbortController()
        abortRef.current = controller
        setBusyCell(index)
        setFatalError('')
        setKernelNotice('')
        updateCell(index, function (cur) {
          return { outputs: [], status: 'running', executionCount: cur.executionCount, warning: '', saved: false }
        })
        try {
          var done = await executionTools.executeCell({
            sessionId: sessionId,
            notebookPath: absolutePath,
            environmentPath: selectedEnv,
            cellIndex: index,
            cellId: cellId,
            cellSource: source,
            persist: persistOutputs,
            baseUri: baseUri,
            signal: controller.signal,
            onEvent: function (event) { handleEvent(index, event) },
          })
          if (!done || typeof done !== 'object') {
            var incomplete = t('streamIncomplete')
            setFatalError(incomplete)
            updateCell(index, function (cur) {
              return Object.assign({}, cur, { status: 'error', warning: incomplete })
            })
            return false
          }
          if (done.fatal === true) {
            var fatalMessage = typeof done.message === 'string' && done.message !== '' ? done.message : t('cellError')
            setFatalError(fatalMessage)
            updateCell(index, function (cur) {
              return Object.assign({}, cur, { status: 'error', warning: fatalMessage })
            })
            return false
          }
          return true
        } catch (error) {
          if (error && error.name === 'AbortError') {
            updateCell(index, function (cur) {
              return cur.status === 'running' ? Object.assign({}, cur, { status: 'error' }) : cur
            })
            return false
          }
          var message = localizeError(error, t)
          setFatalError(message)
          updateCell(index, function (cur) {
            return Object.assign({}, cur, { status: 'error', warning: message })
          })
          return false
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          setBusyCell(null)
        }
      }

      function runCell(index) {
        if (runningRef.current) return
        if (!canExecute) {
          setFatalError(executionUnavailableReason || t('missingEnvironment'))
          return
        }
        if (!executionTools.isRunConfirmed()) {
          pendingRef.current = { kind: 'cell', index: index }
          setConfirmOpen(true)
          return
        }
        runningRef.current = true
        stopAllRef.current = false
        executeCellNow(index).then(function () { runningRef.current = false }, function () { runningRef.current = false })
      }

      function runAll() {
        if (runningRef.current) return
        if (!canExecute) {
          setFatalError(executionUnavailableReason || t('missingEnvironment'))
          return
        }
        if (!executionTools.isRunConfirmed()) {
          pendingRef.current = { kind: 'all' }
          setConfirmOpen(true)
          return
        }
        runningRef.current = true
        stopAllRef.current = false
        setRunAllBusy(true)
        setFatalError('')
        Promise.resolve().then(async function () {
          try {
            for (var i = 0; i < cells.length; i += 1) {
              if (stopAllRef.current) break
              var cell = cells[i]
              if (!cell || cell.cell_type !== 'code') continue
              var ok = await executeCellNow(i)
              if (!ok || stopAllRef.current) break
            }
          } finally {
            runningRef.current = false
            stopAllRef.current = false
            setRunAllBusy(false)
            setBusyCell(null)
          }
        })
      }

      function handleInterrupt() {
        if (!canLocate || !sessionId) return
        stopAllRef.current = true
        executionTools.interruptCell({
          sessionId: sessionId,
          notebookPath: absolutePath,
          baseUri: baseUri,
        }).then(function (response) {
          if (response && response.interrupted === false) setKernelNotice(t('interruptUnavailable'))
        }).catch(function (error) {
          setFatalError(localizeError(error, t))
        })
      }

      function handleRestart() {
        if (!canLocate || !sessionId || !selectedEnv) return
        setFatalError('')
        stopAllRef.current = true
        var controller = abortRef.current
        if (controller) {
          try { controller.abort() } catch (err) { /* ignore */ }
        }
        executionTools.restartKernel({
          sessionId: sessionId,
          notebookPath: absolutePath,
          environmentPath: selectedEnv,
          baseUri: baseUri,
        }).then(function () {
          setKernelNotice(t('kernelRestarted'))
        }).catch(function (error) {
          setFatalError(localizeError(error, t))
        })
      }

      function handleConfirmRun() {
        executionTools.setRunConfirmed()
        setConfirmOpen(false)
        var pending = pendingRef.current
        pendingRef.current = null
        if (pending && pending.kind === 'cell') runCell(pending.index)
        else if (pending && pending.kind === 'all') runAll()
      }

      function handleCancelRun() {
        pendingRef.current = null
        setConfirmOpen(false)
      }

      function handleRefreshEnvironments() {
        refreshRef.current = true
        setEnvRefreshToken(function (value) { return value + 1 })
      }

      function handleAddCustomEnvironment() {
        var value = String(customInput || '').trim()
        if (!isAbsolutePathInput(value)) {
          setFatalError(t('environmentInvalidPath'))
          return
        }
        var list = executionTools.loadCustomEnvironments()
        if (list.indexOf(value) === -1) list.push(value)
        executionTools.saveCustomEnvironments(list)
        pendingSelectRef.current = value
        refreshRef.current = true
        setCustomInput('')
        setCustomOpen(false)
        setFatalError('')
        setEnvRefreshToken(function (token) { return token + 1 })
      }

      function handleRemoveCustomEnvironment(pathToRemove) {
        var next = executionTools.loadCustomEnvironments().filter(function (item) { return item !== pathToRemove })
        executionTools.saveCustomEnvironments(next)
        pendingSelectRef.current = ''
        if (selectedEnv === pathToRemove) {
          setSelectedEnv('')
          if (absolutePath) executionTools.setSelectedEnvironment(absolutePath, '')
        }
        refreshRef.current = true
        setKernelNotice('')
        setFatalError('')
        setEnvRefreshToken(function (token) { return token + 1 })
      }

      function handleEnvironmentChange(event) {
        var value = event && event.target ? event.target.value : ''
        setSelectedEnv(value)
        setKernelNotice('')
        setFatalError('')
        if (absolutePath) executionTools.setSelectedEnvironment(absolutePath, value)
      }

      function handlePersistChange(event) {
        var checked = !!(event && event.target && event.target.checked)
        setPersistOutputsState(checked)
        executionTools.setPersistOutputs(checked)
      }

      if (!content || content.kind !== 'text') return null
      if (parsed.status === 'loading') {
        return h('div', { className: 'dsh-nb-root', 'data-ipynb-preview': '' },
          h('div', { className: 'dsh-nb-state' }, t('loading')))
      }
      if (parsed.status !== 'ready') {
        var parseMessage = parsed.status === 'invalid' ? t('invalidNotebook') : t('parseError', { message: parsed.message || '' })
        return h('div', { className: 'dsh-nb-root', 'data-ipynb-preview': '' },
          h('div', { className: 'dsh-nb-error', role: 'alert' }, parseMessage))
      }
      var codeCount = 0
      var mdCount = 0
      for (var i = 0; i < cells.length; i += 1) {
        var kind = cells[i] && cells[i].cell_type
        if (kind === 'code') codeCount += 1
        else if (kind === 'markdown') mdCount += 1
      }
      var metaChildren = [
        h('span', { key: 'meta' }, t('meta', { cells: cells.length, code: codeCount, md: mdCount })),
      ]
      if (language !== '') metaChildren.push(h('span', { key: 'lang' }, t('language', { language: language })))
      metaChildren.push(h('span', { key: 'ro', className: 'dsh-nb-badge' }, t('readOnly')))

      var customPaths = executionTools.loadCustomEnvironments()
      var envOptions = [h('option', { key: '__placeholder', value: '' }, t('environmentPlaceholder'))]
      for (var eIndex = 0; eIndex < environments.length; eIndex += 1) {
        var env = environments[eIndex]
        envOptions.push(h('option', {
          key: env.pythonPath,
          value: env.pythonPath,
          title: env.pythonPath,
        }, env.label + (env.hasIPython ? ' · IPython' : '')))
      }
      var envBusy = envState.status === 'loading' || busyCell !== null || runAllBusy
      var toolbarChildren = [
        h('label', { key: 'env', className: 'dsh-nb-env-field' },
          h('span', { className: 'dsh-nb-toolbar-label' }, t('environmentLabel')),
          h('select', {
            className: 'dsh-nb-env-select',
            value: selectedEnv,
            disabled: !canLocate || !isPython || envBusy,
            'aria-label': t('environmentLabel'),
            title: selectedEnv || '',
            onChange: handleEnvironmentChange,
          }, envOptions)),
        h('button', {
          key: 'refresh-env',
          type: 'button',
          className: 'dsh-nb-btn',
          disabled: !canLocate || envState.status === 'loading' || busyCell !== null || runAllBusy,
          title: t('environmentRefresh'),
          'aria-label': t('environmentRefresh'),
          onClick: handleRefreshEnvironments,
        }, '↻'),
        h('button', {
          key: 'add-env',
          type: 'button',
          className: 'dsh-nb-btn',
          disabled: !canLocate || !isPython || envBusy,
          onClick: function () { setCustomOpen(function (open) { return !open }) },
        }, t('environmentAdd')),
        h('button', {
          key: 'run-all',
          type: 'button',
          className: 'dsh-nb-btn dsh-nb-btn-primary',
          disabled: !canExecute || busyCell !== null || runAllBusy,
          onClick: runAll,
        }, t('runAll')),
        h('button', {
          key: 'interrupt',
          type: 'button',
          className: 'dsh-nb-btn',
          disabled: busyCell === null && !runAllBusy,
          onClick: handleInterrupt,
        }, t('interrupt')),
        h('button', {
          key: 'restart',
          type: 'button',
          className: 'dsh-nb-btn',
          disabled: !canLocate || !isPython || !selectedEnv || envState.status !== 'ready',
          onClick: handleRestart,
        }, t('restart')),
        h('label', { key: 'persist', className: 'dsh-nb-check' },
          h('input', {
            type: 'checkbox',
            checked: persistOutputs,
            disabled: busyCell !== null || runAllBusy,
            onChange: handlePersistChange,
          }),
          t('persistOutputs')),
      ]
      var statusText = ''
      if (runAllBusy) statusText = t('runningAll')
      else if (busyCell !== null) statusText = t('kernelRunning', { index: busyCell + 1 })
      else if (envState.status === 'loading') statusText = t('environmentLoading')
      else if (kernelNotice) statusText = kernelNotice
      else if (canExecute) statusText = t('kernelIdle')
      if (statusText !== '') toolbarChildren.push(h('span', { key: 'status', className: 'dsh-nb-toolbar-status', role: 'status', 'aria-live': 'polite' }, statusText))
      if (executionUnavailableReason !== '') {
        toolbarChildren.push(h('p', { key: 'unavailable', className: 'dsh-nb-toolbar-note' }, executionUnavailableReason))
      }
      if (canLocate && isPython && envState.status === 'ready' && environments.length === 0 && envState.errors.length === 0) {
        toolbarChildren.push(h('p', { key: 'no-env', className: 'dsh-nb-toolbar-note' }, t('environmentNone')))
      }
      if (envState.status !== 'loading' && envState.errors.length > 0) {
        toolbarChildren.push(h('p', { key: 'env-errors', className: 'dsh-nb-toolbar-note' }, t('environmentNotice', { message: localizeEnvironmentErrors(envState.errors, t).join('; ') })))
      }
      var toolbar = h('div', { className: 'dsh-nb-toolbar' }, toolbarChildren)
      var customRow = null
      if (customOpen) {
        customRow = h('div', { className: 'dsh-nb-custom-row' },
          h('input', {
            className: 'dsh-nb-input',
            type: 'text',
            value: customInput,
            placeholder: t('environmentAddPlaceholder'),
            'aria-label': t('environmentAddPlaceholder'),
            onChange: function (event) { setCustomInput(event && event.target ? event.target.value : '') },
            onKeyDown: function (event) {
              if (event && event.key === 'Enter') {
                event.preventDefault()
                handleAddCustomEnvironment()
              }
            },
          }),
          h('button', { type: 'button', className: 'dsh-nb-btn dsh-nb-btn-primary', onClick: handleAddCustomEnvironment }, t('environmentAddConfirm')),
          h('button', { type: 'button', className: 'dsh-nb-btn', onClick: function () { setCustomOpen(false); setCustomInput('') } }, t('environmentAddCancel')),
          customPaths.length > 0
            ? h('div', { className: 'dsh-nb-custom-list' }, customPaths.map(function (customPath) {
              return h('div', { key: customPath, className: 'dsh-nb-custom-item' },
                h('span', { className: 'dsh-nb-custom-path', title: customPath }, customPath),
                h('button', {
                  type: 'button',
                  className: 'dsh-nb-btn',
                  'aria-label': t('environmentRemove') + ' ' + customPath,
                  onClick: function () { handleRemoveCustomEnvironment(customPath) },
                }, t('environmentRemove')))
            }))
            : null)
      }
      var body
      if (cells.length === 0) {
        body = h('div', { className: 'dsh-nb-state' }, t('empty'))
      } else {
        body = cells.map(function (cell, index) {
          return renderCell(cell, index, t, {
            execution: cellStates[index],
            executionEnabled: canLocate && isPython,
            canRun: canExecute,
            globalBusy: runAllBusy || busyCell !== null,
            onRun: runCell,
          })
        })
      }
      var confirmDialog = null
      if (confirmOpen) {
        confirmDialog = h('div', {
          className: 'dsh-nb-confirm-overlay',
          onMouseDown: function (event) {
            if (event && event.target === event.currentTarget) handleCancelRun()
          },
        },
          h('div', {
            className: 'dsh-nb-confirm',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('confirmTitle'),
            onKeyDown: function (event) {
              if (event && event.key === 'Escape') {
                event.preventDefault()
                handleCancelRun()
              }
            },
          },
            h('div', { className: 'dsh-nb-confirm-title' }, t('confirmTitle')),
            h('div', { className: 'dsh-nb-confirm-body' }, t('confirmBody', { environment: selectedLabel() })),
            h('div', { className: 'dsh-nb-confirm-actions' },
              h('button', { type: 'button', className: 'dsh-nb-btn', onClick: handleCancelRun }, t('confirmCancel')),
              h('button', { type: 'button', className: 'dsh-nb-btn dsh-nb-btn-primary', onClick: handleConfirmRun, autoFocus: true }, t('confirmRun')))))
      }
      var rootChildren = [
        h('div', { key: 'meta', className: 'dsh-nb-meta' }, metaChildren),
        h('div', { key: 'toolbar', className: 'dsh-nb-toolbar-wrap' }, toolbar),
      ]
      if (customRow) rootChildren.push(h('div', { key: 'custom', className: 'dsh-nb-custom-wrap' }, customRow))
      if (fatalError) rootChildren.push(h('div', { key: 'fatal', className: 'dsh-nb-warning', role: 'alert' }, fatalError))
      rootChildren.push(h('div', { key: 'body' }, body))
      if (confirmDialog) rootChildren.push(h('div', { key: 'confirm' }, confirmDialog))
      return h('div', { className: 'dsh-nb-root', 'data-ipynb-preview': '' }, rootChildren)
    }

    /* ────────────────────────── 样式与装配 ────────────────────────── */

    function ensureStyle() {
      if (typeof document === 'undefined' || !document.head) return function () {}
      var existing = document.getElementById(CSS_TAG_ID)
      if (existing) {
        existing.textContent = CSS
        return function () {}
      }
      var tag = document.createElement('style')
      tag.id = CSS_TAG_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
      return function () {
        if (tag.parentNode) tag.parentNode.removeChild(tag)
      }
    }

    function apply(ctx) {
      var locale = ctx.locale
      if (locale && typeof locale.register === 'function') {
        try {
          ctx.effect(function () {
            return locale.register(NS, { zh: ZH, en: EN })
          }, 'ipynb-preview: dictionaries')
        } catch (err) { /* dictionary is optional; fallback text stays usable */ }
      }

      function viewerTitle() {
        try {
          if (locale && typeof locale.bind === 'function') {
            var dict = locale.bind(NS)
            if (typeof dict === 'function') {
              var value = dict('viewerLabel')
              if (typeof value === 'string' && value !== '') return value
            }
          }
        } catch (err) { /* fall through */ }
        return 'Notebook'
      }

      ctx.effect(function () {
        return ctx.documentPreviews.register({
          id: BODY_ID,
          extensions: ['ipynb'],
          priority: 'extension',
          title: viewerTitle,
          loading: 'text-pages',
          wrap: false,
        })
      }, 'ipynb-preview: metadata')

      ctx.effect(function () {
        return ctx.slots.inject('sidebar.right.tab.document', function () {
          return ctx.slots.register({
            name: 'sidebar.right.tab.document',
            key: BODY_ID,
            locale: NS,
          }, NotebookBody)
        })
      }, 'ipynb-preview: document body')

      ctx.effect(function () {
        return ensureStyle()
      }, 'ipynb-preview: style')
    }

    exports.apply = apply
    exports.inject = ['slots', 'locale', 'documentPreviews']
    exports.__internals = {
      BODY_ID: BODY_ID,
      NS: NS,
      ZH: ZH,
      EN: EN,
      parseNotebookText: parseNotebookText,
      renderMarkdown: renderMarkdown,
      renderMath: renderMath,
      renderCell: renderCell,
      renderOutput: renderOutput,
      languageOf: languageOf,
      stripAnsi: stripAnsi,
      stripHtml: stripHtml,
      parseInline: parseInline,
      NotebookBody: NotebookBody,
      parseSessionAddress: executionTools.parseSessionAddress,
      resolveApiUrl: executionTools.resolveApiUrl,
      applyOutputEvent: executionTools.applyOutputEvent,
      fetchEnvironments: executionTools.fetchEnvironments,
      executeCell: executionTools.executeCell,
      STORAGE_KEYS: executionTools.STORAGE_KEYS,
      isPythonNotebook: isPythonNotebook,
      isAbsolutePathInput: isAbsolutePathInput,
      loadCustomEnvironments: executionTools.loadCustomEnvironments,
      saveCustomEnvironments: executionTools.saveCustomEnvironments,
      getSelectedEnvironment: executionTools.getSelectedEnvironment,
      setSelectedEnvironment: executionTools.setSelectedEnvironment,
      getPersistOutputs: executionTools.getPersistOutputs,
      setPersistOutputs: executionTools.setPersistOutputs,
      isRunConfirmed: executionTools.isRunConfirmed,
      setRunConfirmed: executionTools.setRunConfirmed,
    }
    return module.exports
  },
})
