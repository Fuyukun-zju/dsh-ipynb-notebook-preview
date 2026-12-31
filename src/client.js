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

    /*__HTML_TOOLS__*/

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
    var imageLoadSequence = 0

    var ZH = {
      viewerLabel: 'Notebook',
      loading: '正在读取 Notebook…',
      parseError: '无法解析 Notebook JSON：{message}',
      invalidNotebook: '这不是有效的 Jupyter Notebook（缺少 cells 数组）。',
      meta: '{cells} 个单元格 · {code} 个代码 · {md} 个 Markdown',
      language: '语言：{language}',
      readOnly: '只读预览',
      empty: '这个 Notebook 没有单元格。',
      markdownPrompt: 'md',
      rawPrompt: 'raw',
      outputMore: '展开完整输出（{count} 字符）',
      outputMoreError: '展开完整报错（{count} 字符）',
      imageAlt: 'Notebook 输出图像',
      htmlUnsupported: '（HTML 输出未渲染）',
      unsupportedOutput: '（此输出类型暂不支持预览）',
      errorTitle: '报错',
    }

    var EN = {
      viewerLabel: 'Notebook',
      loading: 'Loading notebook…',
      parseError: 'Could not parse notebook JSON: {message}',
      invalidNotebook: 'This is not a valid Jupyter Notebook (missing cells array).',
      meta: '{cells} cells · {code} code · {md} markdown',
      language: 'Language: {language}',
      readOnly: 'Read-only preview',
      empty: 'This notebook has no cells.',
      markdownPrompt: 'md',
      rawPrompt: 'raw',
      outputMore: 'Show full output ({count} characters)',
      outputMoreError: 'Show full traceback ({count} characters)',
      imageAlt: 'Notebook output image',
      htmlUnsupported: '(HTML output not rendered)',
      unsupportedOutput: '(This output type cannot be previewed)',
      errorTitle: 'Error',
    }

    var CSS = [
      '.dsh-nb-root{box-sizing:border-box;min-width:0;padding:16px 20px 32px;color:var(--dsw-alias-label-primary);font-size:13.5px;line-height:1.6;overflow-wrap:anywhere;}',
      '.dsh-nb-state{padding:12px 0;font-size:12.5px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-error{padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.6;white-space:pre-wrap;word-break:break-word;}',
      '.dsh-nb-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin:0 0 14px;padding:0 0 10px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary);}',
      '.dsh-nb-badge{display:inline-flex;align-items:center;padding:0 6px;border-radius:var(--dsw-radius-xs);border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.dsh-nb-cell{display:flex;align-items:flex-start;gap:10px;margin:10px 0;min-width:0;}',
      '.dsh-nb-gutter{flex:none;width:56px;padding-top:9px;text-align:right;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:11px;line-height:18px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;user-select:none;}',
      '.dsh-nb-main{flex:1;min-width:0;}',
      '.dsh-nb-code{margin:0;padding:10px 12px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);overflow-x:auto;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:1.55;white-space:pre;tab-size:4;color:var(--dsw-alias-label-primary);}',
      '.dsh-nb-outputs{display:flex;flex-direction:column;gap:4px;margin-top:6px;}',
      '.dsh-nb-output{margin:0;padding:8px 10px;border-left:2px solid var(--dsw-alias-border-l2);border-radius:0 var(--dsw-radius-sm) var(--dsw-radius-sm) 0;background:var(--dsw-alias-bg-base);overflow-x:auto;}',
      '.dsh-nb-output-stderr{border-left-color:var(--dsw-alias-state-warn-primary);}',
      '.dsh-nb-output-error{border-left-color:var(--dsw-alias-state-error-primary);}',
      '.dsh-nb-output-error .dsh-nb-pre{color:var(--dsw-alias-state-error-primary);}',
      '.dsh-nb-output-html{padding:8px 10px;border-left:2px solid var(--dsw-alias-border-l2);border-radius:0 var(--dsw-radius-sm) var(--dsw-radius-sm) 0;background:var(--dsw-alias-bg-base);overflow-x:auto;}',
      '.dsh-nb-output-html>.dsh-nb-html-block{margin:0;}',
      '.dsh-nb-output-img{display:flex;justify-content:flex-start;padding:8px;background:#fff;border-left-color:var(--dsw-alias-border-l1);}',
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
      '.dsh-nb-html-block{margin:8px 0;max-width:100%;overflow-x:auto;}',
      '.dsh-nb-md>.dsh-nb-html-block:first-child{margin-top:0;}',
      '.dsh-nb-html-block>:first-child{margin-top:0;}',
      '.dsh-nb-html-block>:last-child{margin-bottom:0;}',
      '.dsh-nb-html-table{border-collapse:collapse;font-size:12.5px;line-height:1.5;max-width:100%;}',
      '.dsh-nb-html-table th,.dsh-nb-html-table td{padding:5px 9px;border:1px solid var(--dsw-alias-border-l1);vertical-align:top;text-align:inherit;}',
      '.dsh-nb-html-table th{background:var(--dsw-alias-bg-layer-2);font-weight:600;}',
      '.dsh-nb-html-img{display:inline-block;max-width:100%;height:auto;vertical-align:middle;}',
      '.dsh-nb-img-fallback{display:inline-block;padding:1px 6px;border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);color:var(--dsw-alias-label-tertiary);font-size:12px;}',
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
    // prices like "$5 and $10" as plain text. Images and inline HTML follow
    // the Markdown tokens so their destinations and attributes stay intact.
    var INLINE_RE = /((?<!\\)\$\$[\s\S]+?\$\$)|((?<!\\)\\\[[\s\S]+?\\\])|((?<!\\)\\\([\s\S]+?\\\))|((?<!\\)\$[^$\s](?:[^$\n]*[^$\s])?\$)|(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\n]+\*)|((?<![\w\\])_[^_\n]+_(?!\w))|(!\[[^\]\n]*\]\([^)\s]+\))|(\[[^\]\n]+\]\([^)\s]+\))|(<!--[\s\S]*?-->|<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\/?>)/g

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

    function parseInline(text, keyPrefix, ctx) {
      var source = String(text === null || text === undefined ? '' : text)
      var root = { tag: null, children: [], drop: false, literal: false }
      var stack = [root]
      var last = 0
      var index = 0
      var nodeIndex = 0
      var match
      function top() { return stack[stack.length - 1] }
      function pushTo(frame, item) {
        if (!frame || frame.drop) return
        if (Array.isArray(item)) {
          for (var i = 0; i < item.length; i += 1) pushTo(frame, item[i])
          return
        }
        if (item !== null && item !== undefined) frame.children.push(item)
      }
      function push(item) { pushTo(top(), item) }
      function handleHtmlToken(token) {
        var info = htmlTools.parseHtmlTagToken(token)
        if (!info) { push(token); return }
        if (info.kind === 'comment') return
        var frameNow = top()
        if (info.kind === 'close') {
          var found = -1
          for (var s = stack.length - 1; s > 0; s -= 1) {
            if (stack[s].tag === info.tag) { found = s; break }
          }
          if (found === -1) return
          while (stack.length - 1 > found) {
            var unclosed = stack.pop()
            var parent = top()
            if (!unclosed.drop) pushTo(parent, unclosed.children)
          }
          var frame = stack.pop()
          var target = top()
          if (frame.drop) return
          if (frame.unwrap) { pushTo(target, frame.children); return }
          pushTo(target, htmlTools.buildHtmlElement(frame.tag, frame.attrs, frame.children, ctx, frame.key, frame.parentTag))
          return
        }
        var tag = info.tag
        var parentTag = frameNow.tag || null
        var key = keyPrefix + '-h' + (nodeIndex++)
        if (htmlTools.isDropTag(tag)) {
          if (info.kind === 'open') stack.push({ tag: tag, drop: true, children: [] })
          return
        }
        if (!htmlTools.isAllowedTag(tag)) {
          if (info.kind === 'open') stack.push({ tag: tag, unwrap: true, children: [] })
          return
        }
        if (info.kind === 'void') {
          pushTo(frameNow, htmlTools.buildHtmlElement(tag, info.attrs, null, ctx, key, parentTag))
          return
        }
        stack.push({
          tag: tag, attrs: info.attrs, children: [], key: key, parentTag: parentTag,
          drop: false, unwrap: false, literal: tag === 'code' || tag === 'pre',
        })
      }
      // A fresh regex per call: recursive inline parsing must not disturb the
      // outer scan's lastIndex (a shared global regex would loop forever).
      var pattern = new RegExp(INLINE_RE.source, 'g')
      while ((match = pattern.exec(source)) !== null) {
        if (match.index > last) {
          var between = source.slice(last, match.index)
          var frameBefore = top()
          if (!frameBefore.drop) frameBefore.children.push(between)
        }
        var token = match[0]
        var key = keyPrefix + '-i' + (index++)
        var current = top()
        var isHtml = token.charAt(0) === '<'
        if (current.drop) {
          if (isHtml) {
            var dropInfo = htmlTools.parseHtmlTagToken(token)
            if (dropInfo && dropInfo.kind === 'close' && dropInfo.tag === current.tag) stack.pop()
          }
          last = match.index + token.length
          continue
        }
        if (current.literal) {
          if (isHtml) {
            var litInfo = htmlTools.parseHtmlTagToken(token)
            if (litInfo && litInfo.kind === 'close' && litInfo.tag === current.tag) {
              handleHtmlToken(token)
              last = match.index + token.length
              continue
            }
          }
          current.children.push(token)
          last = match.index + token.length
          continue
        }
        if (isHtml) {
          handleHtmlToken(token)
          last = match.index + token.length
          continue
        }
        if (token.slice(0, 2) === '$$') {
          var display = renderMath(token.slice(2, -2), true, key)
          if (display !== null) push(display)
        } else if (token.slice(0, 2) === '\\[') {
          var displayBracket = renderMath(token.slice(2, -2), true, key)
          if (displayBracket !== null) push(displayBracket)
        } else if (token.slice(0, 2) === '\\(') {
          var inlineParen = renderMath(token.slice(2, -2), false, key)
          if (inlineParen !== null) push(inlineParen)
        } else if (token.charAt(0) === '$') {
          var inlineMath = renderMath(token.slice(1, -1), false, key)
          if (inlineMath !== null) push(inlineMath)
        } else if (token.charAt(0) === '`') {
          push(h('code', { key: key, className: 'dsh-nb-inline-code' }, token.slice(1, -1)))
        } else if (token.slice(0, 2) === '**' || token.slice(0, 2) === '__') {
          push(h('strong', { key: key }, parseInline(token.slice(2, -2), key, ctx)))
        } else if (token.charAt(0) === '*' || token.charAt(0) === '_') {
          push(h('em', { key: key }, parseInline(token.slice(1, -1), key, ctx)))
        } else if (token.slice(0, 2) === '![') {
          var imageMatch = /^!\[([^\]\n]*)\]\(([^)\s]+)\)$/.exec(token)
          if (imageMatch) {
            var imageNode = htmlTools.renderMarkdownImage(imageMatch[1], imageMatch[2], key, ctx)
            if (imageNode !== null) push(imageNode)
            else push(imageMatch[1] || imageMatch[2])
          } else {
            push(token)
          }
        } else {
          var link = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(token)
          if (link && isSafeHref(link[2])) {
            push(h('a', {
              key: key, href: link[2], target: '_blank', rel: 'noreferrer noopener', className: 'dsh-nb-link',
            }, parseInline(link[1], key, ctx)))
          } else {
            push(token)
          }
        }
        last = match.index + token.length
      }
      if (last < source.length) {
        var endFrame = top()
        if (!endFrame.drop) endFrame.children.push(source.slice(last))
      }
      while (stack.length > 1) {
        var unclosedFrame = stack.pop()
        var unclosedParent = top()
        if (unclosedFrame.drop) continue
        if (unclosedFrame.unwrap) { pushTo(unclosedParent, unclosedFrame.children); continue }
        pushTo(unclosedParent, htmlTools.buildHtmlElement(unclosedFrame.tag, unclosedFrame.attrs, unclosedFrame.children, ctx, unclosedFrame.key, unclosedFrame.parentTag))
      }
      return root.children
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

    function parseList(lines, start, keyPrefix, counter, ctx) {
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
        }, parseInline(text, itemKey + '-i' + index, ctx))
      }))
      return { node: node, next: i, counter: counter }
    }

    function isBlockStart(line) {
      return /^\s*(```+|~~~+)/.test(line)
        || /^\s*\$\$/.test(line)
        || htmlTools.isHtmlBlockStart(line)
        || /^#{1,6}\s+/.test(line)
        || /^\s*>\s?/.test(line)
        || /^\s*([-*+]|\d+[.)])\s+/.test(line)
        || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)
    }

    function parseBlocks(lines, keyPrefix, ctx) {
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
        if (htmlTools.isHtmlBlockStart(line)) {
          var htmlBlock = htmlTools.collectHtmlBlock(lines, i)
          var htmlKey = nextKey()
          var htmlNode = htmlTools.renderHtmlBlock(htmlBlock.html, htmlKey, ctx)
          if (htmlNode !== null) blocks.push(htmlNode)
          i = htmlBlock.next
          continue
        }
        var heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
        if (heading) {
          var level = Math.min(6, heading[1].length)
          blocks.push(h('h' + level, {
            key: nextKey(), className: 'dsh-nb-md-h dsh-nb-md-h' + level,
          }, parseInline(heading[2], nextKey(), ctx)))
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
                return h('th', { key: schemaKey(tableKey, 'th', cellIndex) }, parseInline(cell, tableKey + '-th' + cellIndex, ctx))
              }))),
              h('tbody', null, rows.map(function (row, rowIndex) {
                return h('tr', { key: schemaKey(tableKey, 'tr', rowIndex) }, row.map(function (cell, cellIndex) {
                  return h('td', { key: schemaKey(tableKey, 'td', rowIndex + '-' + cellIndex) }, parseInline(cell, tableKey + '-td' + rowIndex + '-' + cellIndex, ctx))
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
          blocks.push(h('blockquote', { key: nextKey(), className: 'dsh-nb-quote' }, parseBlocks(quoteLines, nextKey(), ctx)))
          continue
        }
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
          var result = parseList(lines, i, keyPrefix, counter, ctx)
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
        blocks.push(h('p', { key: nextKey(), className: 'dsh-nb-md-p' }, parseInline(paragraph.join(' '), nextKey(), ctx)))
      }
      return blocks
    }

    function schemaKey(prefix, part, index) {
      return prefix + '-' + part + '-' + index
    }

    function renderMarkdown(text, keyPrefix, ctx) {
      var lines = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n').split('\n')
      return parseBlocks(lines, keyPrefix || 'md', ctx || {})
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

    function hasVisibleHtmlContent(node) {
      if (node === null || node === undefined || node === false) return false
      if (typeof node === 'string' || typeof node === 'number') return String(node).trim() !== ''
      if (Array.isArray(node)) return node.some(hasVisibleHtmlContent)
      if (typeof node !== 'object') return false
      if (node.type === 'img' || node.type === 'svg' || node.type === 'canvas' || node.type === 'video' || node.type === 'hr') return true
      if (node.type === 'table' || node.type === 'thead' || node.type === 'tbody' || node.type === 'tr' || node.type === 'td' || node.type === 'th') {
        return hasVisibleHtmlContent(node.children || [])
      }
      return hasVisibleHtmlContent(node.children || [])
    }

    function renderOutput(out, index, t, ctx) {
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
        var renderedHtml = false
        if (typeof data['text/html'] === 'string') {
          var htmlSource = joinSource(data['text/html'])
          if (htmlSource.trim() !== '') {
            var htmlNode = htmlTools.renderHtmlBlock(htmlSource, key + '-html', ctx || {})
            if (htmlNode !== null && hasVisibleHtmlContent(htmlNode)) {
              parts.push(h('div', { key: key + '-html', className: 'dsh-nb-output dsh-nb-output-html' }, htmlNode))
              renderedHtml = true
            }
          }
        }
        if (!renderedHtml) {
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
      }
      if (parts.length === 0) {
        parts.push(h('div', { key: key + '-empty', className: 'dsh-nb-note' }, t('unsupportedOutput')))
      }
      return h(React.Fragment, { key: key }, parts)
    }

    function renderOutputs(outputs, t, ctx) {
      if (!Array.isArray(outputs) || outputs.length === 0) return null
      return h('div', { className: 'dsh-nb-outputs' }, outputs.map(function (out, index) {
        return renderOutput(out, index, t, ctx)
      }))
    }

    function renderCell(cell, index, t, ctx) {
      var kind = cell && typeof cell.cell_type === 'string' ? cell.cell_type : 'code'
      var source = joinSource(cell && cell.source)
      if (kind === 'markdown') {
        return h('div', { key: 'cell-' + index, className: 'dsh-nb-cell dsh-nb-cell-md' },
          h('div', { className: 'dsh-nb-gutter' }, t('markdownPrompt')),
          h('div', { className: 'dsh-nb-main dsh-nb-md' }, renderMarkdown(source, 'md-' + index, ctx)))
      }
      if (kind === 'raw') {
        return h('div', { key: 'cell-' + index, className: 'dsh-nb-cell dsh-nb-cell-raw' },
          h('div', { className: 'dsh-nb-gutter' }, t('rawPrompt')),
          h('div', { className: 'dsh-nb-main' }, h('pre', { className: 'dsh-nb-code' }, source)))
      }
      var count = cell ? cell.execution_count : null
      var prompt = 'In [' + (count === null || count === undefined ? ' ' : count) + ']:'
      return h('div', { key: 'cell-' + index, className: 'dsh-nb-cell dsh-nb-cell-code' },
        h('div', { className: 'dsh-nb-gutter' }, prompt),
        h('div', { className: 'dsh-nb-main' },
          h('pre', { className: 'dsh-nb-code' }, source),
          renderOutputs(cell && cell.outputs, t, ctx)))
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
      var renderCtx = React.useMemo(function () {
        var load = ++imageLoadSequence
        return { resolveImage: htmlTools.createImageResolver(absolutePath, baseUri, load) }
      }, [absolutePath, baseUri, eof])
      var parsed = React.useMemo(function () {
        if (!eof) return { status: 'loading' }
        return parseNotebookText(text)
      }, [text, eof])

      if (!content || content.kind !== 'text') return null
      if (parsed.status === 'loading') {
        return h('div', { className: 'dsh-nb-root', 'data-ipynb-preview': '' },
          h('div', { className: 'dsh-nb-state' }, t('loading')))
      }
      if (parsed.status !== 'ready') {
        var message = parsed.status === 'invalid' ? t('invalidNotebook') : t('parseError', { message: parsed.message || '' })
        return h('div', { className: 'dsh-nb-root', 'data-ipynb-preview': '' },
          h('div', { className: 'dsh-nb-error', role: 'alert' }, message))
      }
      var notebook = parsed.notebook
      var cells = notebook.cells
      var codeCount = 0
      var mdCount = 0
      for (var i = 0; i < cells.length; i += 1) {
        var kind = cells[i] && cells[i].cell_type
        if (kind === 'code') codeCount += 1
        else if (kind === 'markdown') mdCount += 1
      }
      var language = languageOf(notebook)
      var metaChildren = [
        h('span', { key: 'meta' }, t('meta', { cells: cells.length, code: codeCount, md: mdCount })),
      ]
      if (language !== '') metaChildren.push(h('span', { key: 'lang' }, t('language', { language: language })))
      metaChildren.push(h('span', { key: 'ro', className: 'dsh-nb-badge' }, t('readOnly')))

      var body
      if (cells.length === 0) {
        body = h('div', { className: 'dsh-nb-state' }, t('empty'))
      } else {
        body = cells.map(function (cell, index) { return renderCell(cell, index, t, renderCtx) })
      }
      return h('div', { className: 'dsh-nb-root', 'data-ipynb-preview': '' },
        h('div', { className: 'dsh-nb-meta' }, metaChildren),
        body)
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
      resolveLocalImageUrl: htmlTools.resolveLocalImageUrl,
      createImageResolver: htmlTools.createImageResolver,
      renderHtmlBlock: htmlTools.renderHtmlBlock,
      sanitizeHtmlStyle: htmlTools.sanitizeHtmlStyle,
      resolveHtmlImageSource: htmlTools.resolveHtmlImageSource,
      renderMarkdownImage: htmlTools.renderMarkdownImage,
      isHtmlBlockStart: htmlTools.isHtmlBlockStart,
      collectHtmlBlock: htmlTools.collectHtmlBlock,
      parseHtmlTagToken: htmlTools.parseHtmlTagToken,
      buildHtmlElement: htmlTools.buildHtmlElement,
    }
    return module.exports
  },
})
