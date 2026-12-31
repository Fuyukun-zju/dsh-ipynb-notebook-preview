/* HTML utilities for Markdown cells. Injected into the client factory by scripts/build.mjs. */
var htmlTools = (function () {
  var h = React.createElement

  var VOID_TAGS = {
    area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1,
    link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1,
  }

  var ALLOWED_TAGS = {
    a: 1, abbr: 1, b: 1, blockquote: 1, br: 1, caption: 1, center: 1, code: 1,
    col: 1, colgroup: 1, dd: 1, del: 1, details: 1, div: 1, dl: 1, dt: 1,
    em: 1, figcaption: 1, figure: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1,
    hr: 1, i: 1, img: 1, ins: 1, li: 1, mark: 1, ol: 1, p: 1, pre: 1, s: 1,
    small: 1, span: 1, strong: 1, sub: 1, summary: 1, sup: 1, table: 1,
    tbody: 1, td: 1, tfoot: 1, th: 1, thead: 1, tr: 1, u: 1, ul: 1,
  }

  var DROP_TAGS = {
    applet: 1, audio: 1, base: 1, button: 1, canvas: 1, embed: 1, form: 1,
    frame: 1, frameset: 1, head: 1, iframe: 1, input: 1, link: 1, math: 1,
    meta: 1, object: 1, optgroup: 1, option: 1, script: 1, select: 1,
    source: 1, style: 1, svg: 1, template: 1, textarea: 1, title: 1, track: 1,
    video: 1,
  }

  var BLOCK_TAGS = {
    address: 1, article: 1, aside: 1, base: 1, basefont: 1, blockquote: 1,
    body: 1, caption: 1, center: 1, col: 1, colgroup: 1, dd: 1, details: 1,
    dialog: 1, dir: 1, div: 1, dl: 1, dt: 1, fieldset: 1, figcaption: 1,
    figure: 1, footer: 1, form: 1, frame: 1, frameset: 1, h1: 1, h2: 1,
    h3: 1, h4: 1, h5: 1, h6: 1, head: 1, header: 1, hr: 1, html: 1,
    iframe: 1, legend: 1, li: 1, link: 1, main: 1, menu: 1, menuitem: 1,
    nav: 1, noframes: 1, ol: 1, optgroup: 1, option: 1, p: 1, param: 1,
    pre: 1, script: 1, search: 1, section: 1, style: 1, summary: 1,
    table: 1, tbody: 1, td: 1, textarea: 1, tfoot: 1, th: 1, thead: 1,
    title: 1, tr: 1, track: 1, ul: 1,
  }

  var GLOBAL_ATTRS = { align: 1, dir: 1, lang: 1, style: 1, title: 1 }

  var TAG_ATTRS = {
    a: { href: 1 },
    img: { src: 1, alt: 1, width: 1, height: 1 },
    table: { border: 1, cellpadding: 1, cellspacing: 1, width: 1, height: 1 },
    td: { colspan: 1, rowspan: 1, scope: 1, headers: 1, width: 1, height: 1, valign: 1 },
    th: { colspan: 1, rowspan: 1, scope: 1, headers: 1, width: 1, height: 1, valign: 1 },
    tr: { valign: 1, height: 1 },
    col: { span: 1, width: 1 },
    colgroup: { span: 1, width: 1 },
    ol: { start: 1, type: 1 },
    li: { value: 1 },
    details: { open: 1 },
  }

  var SAFE_STYLE_PROPS = {
    'background': 1, 'background-color': 1, 'border': 1, 'border-bottom': 1,
    'border-collapse': 1, 'border-color': 1, 'border-left': 1, 'border-radius': 1,
    'border-right': 1, 'border-spacing': 1, 'border-style': 1, 'border-top': 1,
    'border-width': 1, 'clear': 1, 'color': 1, 'display': 1, 'float': 1,
    'font-size': 1, 'font-style': 1, 'font-weight': 1, 'height': 1,
    'letter-spacing': 1, 'line-height': 1, 'list-style-type': 1, 'margin': 1,
    'margin-bottom': 1, 'margin-left': 1, 'margin-right': 1, 'margin-top': 1,
    'max-height': 1, 'max-width': 1, 'min-height': 1, 'min-width': 1,
    'overflow': 1, 'overflow-x': 1, 'overflow-y': 1, 'padding': 1,
    'padding-bottom': 1, 'padding-left': 1, 'padding-right': 1, 'padding-top': 1,
    'text-align': 1, 'text-decoration': 1, 'vertical-align': 1, 'white-space': 1,
    'width': 1, 'word-break': 1,
  }

  var STRUCTURAL_TAGS = { colgroup: 1, table: 1, tbody: 1, tfoot: 1, thead: 1, tr: 1 }

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key)
  }

  function isSafeHref(href) {
    return /^(https?:|mailto:|#)/i.test(href)
  }

  function normalizeHtmlAttrs(attrs) {
    var map = {}
    if (!attrs) return map
    if (typeof attrs.length === 'number') {
      for (var i = 0; i < attrs.length; i += 1) {
        var item = attrs[i]
        if (!item || typeof item.name !== 'string') continue
        map[item.name.toLowerCase()] = item.value === null || item.value === undefined ? '' : String(item.value)
      }
      return map
    }
    if (typeof attrs === 'object') {
      for (var key in attrs) {
        if (has(attrs, key)) {
          var value = attrs[key]
          map[key.toLowerCase()] = value === null || value === undefined ? '' : String(value)
        }
      }
    }
    return map
  }

  function readDomAttributes(el) {
    var attrs = []
    if (!el || !el.attributes) return attrs
    for (var i = 0; i < el.attributes.length; i += 1) {
      var attr = el.attributes[i]
      attrs.push({ name: attr.name.toLowerCase(), value: attr.value })
    }
    return attrs
  }

  function isAllowedAttr(tag, name) {
    if (has(GLOBAL_ATTRS, name)) return true
    var perTag = TAG_ATTRS[tag]
    return !!perTag && has(perTag, name)
  }

  function isSafeCssValue(prop, value) {
    if (!value || value.length > 200) return false
    if (/[<>{}"'\x60\\]/.test(value)) return false
    if (/(?:url|expression|import|javascript|behavior|binding)\s*\(/i.test(value)) return false
    if (value.indexOf('@') !== -1) return false
    if (prop === 'display' && !/^(?:block|inline|inline-block|flex|inline-flex|table|table-cell|table-row|none)$/i.test(value)) return false
    if (prop === 'float' && !/^(?:left|right|none)$/i.test(value)) return false
    if (prop === 'white-space' && !/^(?:normal|nowrap|pre|pre-wrap|pre-line)$/i.test(value)) return false
    if (prop === 'overflow' || prop === 'overflow-x' || prop === 'overflow-y') {
      if (!/^(?:visible|hidden|clip|scroll|auto)$/i.test(value)) return false
    }
    if (!/^[#%(),.\w\s+\-/*]+$/.test(value)) return false
    return true
  }

  function sanitizeHtmlStyle(value) {
    var style = {}
    var source = value === null || value === undefined ? '' : String(value)
    if (source === '' || source.length > 2000) return style
    var declarations = source.split(';')
    for (var i = 0; i < declarations.length; i += 1) {
      var declaration = declarations[i]
      var colon = declaration.indexOf(':')
      if (colon <= 0) continue
      var prop = declaration.slice(0, colon).trim().toLowerCase()
      var val = declaration.slice(colon + 1).trim()
      if (!has(SAFE_STYLE_PROPS, prop)) continue
      if (!isSafeCssValue(prop, val)) continue
      var reactProp = prop.replace(/-([a-z])/g, function (whole, letter) { return letter.toUpperCase() })
      style[reactProp] = val
    }
    return style
  }

  function mergeStyle(target, source) {
    if (!source) return target
    for (var key in source) {
      if (has(source, key)) target[key] = source[key]
    }
    return target
  }

  function htmlCssDimension(value) {
    var v = value === null || value === undefined ? '' : String(value).trim()
    if (v === '') return ''
    if (/^\d+(?:\.\d+)?$/.test(v)) return v === '0' ? '0' : v + 'px'
    if (/^\d+(?:\.\d+)?(?:%|px|em|rem|pt|cm|mm|in|vw|vh)$/i.test(v)) return v
    return ''
  }

  function applyHtmlAlignment(style, tag, value) {
    var align = value === null || value === undefined ? '' : String(value).trim().toLowerCase()
    if (align === '') return
    if (tag === 'table') {
      if (align === 'left') {
        style.marginLeft = '0'
        style.marginRight = 'auto'
      } else if (align === 'center') {
        style.marginLeft = 'auto'
        style.marginRight = 'auto'
      } else if (align === 'right') {
        style.marginLeft = 'auto'
        style.marginRight = '0'
      }
      return
    }
    if (tag === 'img') {
      if (align === 'left') style.float = 'left'
      else if (align === 'right') style.float = 'right'
      else if (align === 'center') {
        style.display = 'block'
        style.marginLeft = 'auto'
        style.marginRight = 'auto'
      }
      return
    }
    if (align === 'left' || align === 'center' || align === 'right' || align === 'justify') {
      style.textAlign = align
    }
  }

  function safeDataImageUrl(url) {
    if (!/^data:image\/(?:png|jpe?g|gif|webp|bmp|svg\+xml)(?:;[a-z0-9=._+-]+)*,/i.test(url)) return ''
    return url
  }

  function isAllowedResolvedImageUrl(url) {
    return /^(?:https?:|dsh-app:\/\/app\/)/i.test(url) || /^data:image\//i.test(url)
  }

  function resolveHtmlImageSource(src, ctx) {
    var raw = src === null || src === undefined ? '' : String(src).trim()
    if (raw === '') return ''
    var data = safeDataImageUrl(raw)
    if (data !== '') return data
    if (/^(?:https?:)?\/\//i.test(raw)) return ''
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) && !/^[a-zA-Z]:[\\/]/.test(raw)) return ''
    if (ctx && typeof ctx.resolveImage === 'function') {
      try {
        var resolved = ctx.resolveImage(raw)
        if (typeof resolved === 'string' && isAllowedResolvedImageUrl(resolved)) return resolved
      } catch (err) { /* unresolved images stay as alt text */ }
    }
    return ''
  }

  function isAbsoluteWorkspacePath(value) {
    return value.charAt(0) === '/' || /^[A-Za-z]:[\\/]/.test(value) || value.slice(0, 2) === '\\\\'
  }

  function pathPartsOf(value) {
    var path = String(value === null || value === undefined ? '' : value)
    var trimmed = path.replace(/[/\\]+$/, '')
    if (trimmed === '') return { directory: '', name: path }
    var cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1
    return { directory: trimmed.slice(0, cut), name: trimmed.slice(cut) }
  }

  function fileMediaUrl(base, path, load) {
    if (typeof base !== 'string') return ''
    if (!/^https?:/.test(base) && base.indexOf('dsh-app://app/') !== 0) return ''
    if (!isAbsoluteWorkspacePath(path)) return ''
    if (/^[/\\]{2}/.test(path)) return ''
    if (/[\u0000-\u001f\u007f]/.test(path)) return ''
    try {
      var url = new URL('api/file?path=' + encodeURIComponent(path), base)
      var href = url.href
      if (load !== undefined && load !== null && load !== '') href += '&load=' + encodeURIComponent(String(load))
      return href
    } catch (err) {
      return ''
    }
  }

  function resolveLocalImageUrl(destination, absolutePath, base, load) {
    var raw = destination === null || destination === undefined ? '' : String(destination)
    var suffix = raw.search(/[?#]/)
    var path
    try {
      path = decodeURIComponent(suffix === -1 ? raw : raw.slice(0, suffix))
    } catch (err) {
      return ''
    }
    if (path.length === 0) return ''
    var windowsDrive = /^[a-z]:[/\\]/i.test(path)
    if (!windowsDrive && /^[a-z][a-z\d+.-]*:/i.test(path)) return ''
    if (!isAbsoluteWorkspacePath(path)) {
      if (typeof absolutePath !== 'string' || absolutePath === '') return ''
      path = pathPartsOf(absolutePath).directory + path
    }
    return fileMediaUrl(base, path, load)
  }

  function createImageResolver(absolutePath, base, load) {
    return function (destination) {
      return resolveLocalImageUrl(destination, absolutePath, base, load)
    }
  }

  function renderMarkdownImage(alt, destination, key, ctx) {
    var src = resolveHtmlImageSource(destination, ctx)
    if (src === '') return null
    return h('img', {
      key: key,
      className: 'dsh-nb-html-img dsh-nb-md-img',
      src: src,
      alt: alt === null || alt === undefined ? '' : String(alt),
      loading: 'lazy',
      decoding: 'async',
      style: { maxWidth: '100%', height: 'auto' },
    })
  }

  function buildHtmlElement(rawTag, attrs, children, ctx, key, parentTag) {
    if (has(DROP_TAGS, rawTag)) return null
    if (!has(ALLOWED_TAGS, rawTag)) return children || []
    var tag = rawTag === 'center' ? 'div' : rawTag
    var map = normalizeHtmlAttrs(attrs)
    var props = { key: key }
    var style = {}
    var className = ''

    if (rawTag === 'center') style.textAlign = 'center'
    if (typeof map.align === 'string') applyHtmlAlignment(style, rawTag, map.align)
    if (isAllowedAttr(rawTag, 'width')) {
      var width = htmlCssDimension(map.width)
      if (width !== '') style.width = width
    }
    if (isAllowedAttr(rawTag, 'height')) {
      var height = htmlCssDimension(map.height)
      if (height !== '') style.height = height
    }
    if (typeof map.valign === 'string') {
      var valign = map.valign.toLowerCase()
      if (valign === 'top' || valign === 'middle' || valign === 'bottom' || valign === 'baseline') style.verticalAlign = valign
    }
    if (typeof map.style === 'string' && isAllowedAttr(rawTag, 'style')) {
      mergeStyle(style, sanitizeHtmlStyle(map.style))
    }

    if (rawTag === 'a') {
      var href = typeof map.href === 'string' ? map.href.trim() : ''
      if (!isSafeHref(href)) return children || []
      props.href = href
      props.target = '_blank'
      props.rel = 'noreferrer noopener'
      className = 'dsh-nb-link'
    }

    if (rawTag === 'img') {
      var src = resolveHtmlImageSource(map.src, ctx)
      var alt = typeof map.alt === 'string' ? map.alt : ''
      if (src === '') {
        if (alt === '') return null
        return h('span', {
          key: key,
          className: 'dsh-nb-img-fallback',
          title: typeof map.title === 'string' ? map.title : undefined,
        }, alt)
      }
      var imgProps = {
        key: key,
        className: 'dsh-nb-html-img',
        src: src,
        alt: alt,
        loading: 'lazy',
        decoding: 'async',
      }
      if (typeof map.title === 'string') imgProps.title = map.title
      if (!style.maxWidth) style.maxWidth = '100%'
      if (Object.keys(style).length > 0) imgProps.style = style
      return h('img', imgProps)
    }

    if (rawTag === 'table') {
      className = 'dsh-nb-html-table'
      var numericTableAttrs = {
        border: 'border',
        cellpadding: 'cellPadding',
        cellspacing: 'cellSpacing',
      }
      for (var attrName in numericTableAttrs) {
        if (!has(numericTableAttrs, attrName)) continue
        var rawValue = map[attrName]
        if (typeof rawValue === 'string' && /^\d+(?:\.\d+)?$/.test(rawValue)) {
          props[numericTableAttrs[attrName]] = Number(rawValue)
        }
      }
    } else if (rawTag === 'pre') {
      className = 'dsh-nb-md-code'
    } else if (rawTag === 'code' && parentTag !== 'pre') {
      className = 'dsh-nb-inline-code'
    } else if (rawTag === 'hr') {
      className = 'dsh-nb-hr'
    }

    if (rawTag === 'td' || rawTag === 'th') {
      if (typeof map.colspan === 'string' && /^\d+$/.test(map.colspan)) {
        var colSpan = parseInt(map.colspan, 10)
        if (colSpan > 0) props.colSpan = Math.min(colSpan, 1000)
      }
      if (typeof map.rowspan === 'string' && /^\d+$/.test(map.rowspan)) {
        var rowSpan = parseInt(map.rowspan, 10)
        if (rowSpan > 0) props.rowSpan = Math.min(rowSpan, 1000)
      }
      if (typeof map.scope === 'string' && /^(?:row|col|rowgroup|colgroup)$/i.test(map.scope)) {
        props.scope = map.scope.toLowerCase()
      }
      if (typeof map.headers === 'string' && /^[A-Za-z0-9_\-\s]+$/.test(map.headers)) {
        props.headers = map.headers
      }
    }

    if (rawTag === 'ol') {
      if (typeof map.start === 'string' && /^-?\d+$/.test(map.start)) props.start = parseInt(map.start, 10)
      if (typeof map.type === 'string' && /^[1aAiI]$/.test(map.type)) props.type = map.type
    }
    if (rawTag === 'li' && typeof map.value === 'string' && /^-?\d+$/.test(map.value)) {
      props.value = parseInt(map.value, 10)
    }
    if ((rawTag === 'col' || rawTag === 'colgroup') && typeof map.span === 'string' && /^\d+$/.test(map.span)) {
      props.span = parseInt(map.span, 10)
    }
    if (rawTag === 'details' && has(map, 'open')) props.open = true

    if (typeof map.title === 'string') props.title = map.title
    if (typeof map.dir === 'string' && /^(?:ltr|rtl|auto)$/i.test(map.dir)) props.dir = map.dir.toLowerCase()
    if (typeof map.lang === 'string' && /^[A-Za-z0-9-]+$/.test(map.lang)) props.lang = map.lang

    if (className !== '') props.className = className
    if (Object.keys(style).length > 0) props.style = style
    if (has(VOID_TAGS, rawTag)) return h(tag, props)
    return h(tag, props, children || [])
  }

  function parseHtmlTagToken(token) {
    if (token.slice(0, 4) === '<!--') return { kind: 'comment' }
    if (token.slice(0, 2) === '</') {
      var close = /^<\/\s*([A-Za-z][A-Za-z0-9-]*)/.exec(token)
      if (!close) return null
      return { kind: 'close', tag: close[1].toLowerCase() }
    }
    var raw = /^<\s*([A-Za-z][A-Za-z0-9-]*)/.exec(token)
    if (!raw) return null
    var rawTag = raw[1].toLowerCase()
    if (has(DROP_TAGS, rawTag)) {
      return { kind: has(VOID_TAGS, rawTag) ? 'void' : 'open', tag: rawTag, attrs: [] }
    }
    if (typeof document === 'undefined' || !document.createElement) return null
    try {
      var template = document.createElement('template')
      template.innerHTML = token
      var el = template.content && template.content.firstElementChild
      if (!el) return null
      var tag = el.tagName.toLowerCase()
      return {
        kind: has(VOID_TAGS, tag) || /\/\s*>$/.test(token) ? 'void' : 'open',
        tag: tag,
        attrs: readDomAttributes(el),
      }
    } catch (err) {
      return null
    }
  }

  function isHtmlBlockStart(line) {
    var trimmed = String(line === null || line === undefined ? '' : line).replace(/^\s*/, '')
    if (trimmed === '') return false
    if (trimmed.slice(0, 2) === '<!--' || trimmed.slice(0, 2) === '<!' || trimmed.slice(0, 2) === '<?') return true
    var match = /^<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s|\/?>|$)/.exec(trimmed)
    if (!match) return false
    return has(BLOCK_TAGS, match[1].toLowerCase())
  }

  function countTagDepth(line, tag) {
    var pattern = new RegExp('<\\/?\\s*' + tag + '\\b[^>]*>', 'gi')
    var depth = 0
    var match
    while ((match = pattern.exec(line)) !== null) {
      var token = match[0]
      if (token.charAt(1) === '/') depth -= 1
      else if (/\/\s*>$/.test(token)) continue
      else depth += 1
    }
    return depth
  }

  function collectHtmlBlock(lines, start) {
    var first = String(lines[start] || '')
    var trimmed = first.replace(/^\s*/, '')
    var end = -1
    var i
    if (trimmed.slice(0, 4) === '<!--') {
      for (i = start; i < lines.length; i += 1) {
        var commentText = i === start ? trimmed : lines[i]
        if (commentText.indexOf('-->') !== -1) { end = i + 1; break }
      }
    } else if (trimmed.slice(0, 2) === '<?') {
      for (i = start; i < lines.length; i += 1) {
        var piText = i === start ? trimmed : lines[i]
        if (piText.indexOf('?>') !== -1) { end = i + 1; break }
      }
    } else if (trimmed.slice(0, 9) === '<![CDATA[') {
      for (i = start; i < lines.length; i += 1) {
        var cdataText = i === start ? trimmed : lines[i]
        if (cdataText.indexOf(']]>') !== -1) { end = i + 1; break }
      }
    } else if (trimmed.slice(0, 2) === '<!') {
      for (i = start; i < lines.length; i += 1) {
        var declText = i === start ? trimmed : lines[i]
        if (declText.indexOf('>') !== -1) { end = i + 1; break }
      }
    } else {
      var root = /^<([A-Za-z][A-Za-z0-9-]*)\b/.exec(trimmed)
      if (!root) {
        var plainEnd = start + 1
        while (plainEnd < lines.length && !/^\s*$/.test(lines[plainEnd])) plainEnd += 1
        end = plainEnd
      } else {
        var rootTag = root[1].toLowerCase()
        if (has(VOID_TAGS, rootTag)) {
          end = start + 1
        } else {
          var depth = 0
          for (i = start; i < lines.length; i += 1) {
            depth += countTagDepth(lines[i], rootTag)
            if (depth <= 0) { end = i + 1; break }
          }
          if (end === -1) {
            var fallbackEnd = start + 1
            while (fallbackEnd < lines.length && !/^\s*$/.test(lines[fallbackEnd])) fallbackEnd += 1
            end = fallbackEnd
          }
        }
      }
    }
    if (end === -1) {
      var blankEnd = start + 1
      while (blankEnd < lines.length && !/^\s*$/.test(lines[blankEnd])) blankEnd += 1
      end = blankEnd
    }
    return { html: lines.slice(start, end).join('\n'), next: end }
  }

  function parseHtmlFragment(html) {
    if (typeof DOMParser === 'undefined') return null
    try {
      var doc = new DOMParser().parseFromString('<!doctype html><html><body>' + String(html) + '</body></html>', 'text/html')
      return doc && doc.body ? doc.body : null
    } catch (err) {
      return null
    }
  }

  function convertDomChildren(node, ctx, state, parentTag) {
    var out = []
    var children = node && node.childNodes ? node.childNodes : []
    for (var i = 0; i < children.length; i += 1) {
      var child = children[i]
      if (child && child.nodeType === 3 && has(STRUCTURAL_TAGS, parentTag) && /^\s*$/.test(child.nodeValue || '')) continue
      var converted = convertDomNode(child, ctx, state, parentTag)
      if (converted === null || converted === undefined) continue
      if (Array.isArray(converted)) {
        for (var j = 0; j < converted.length; j += 1) {
          if (converted[j] !== null && converted[j] !== undefined) out.push(converted[j])
        }
      } else {
        out.push(converted)
      }
    }
    return out
  }

  function convertDomNode(node, ctx, state, parentTag) {
    if (!node) return null
    if (node.nodeType === 3) return node.nodeValue || ''
    if (node.nodeType !== 1) return null
    var tag = node.tagName.toLowerCase()
    if (has(DROP_TAGS, tag)) return null
    if (!has(ALLOWED_TAGS, tag)) return convertDomChildren(node, ctx, state, tag)
    var attrs = readDomAttributes(node)
    var children = has(VOID_TAGS, tag) ? null : convertDomChildren(node, ctx, state, tag)
    var key = state.prefix + '-h' + (state.counter++)
    return buildHtmlElement(tag, attrs, children, ctx, key, parentTag)
  }

  function renderHtmlBlock(html, key, ctx) {
    var body = parseHtmlFragment(html)
    if (!body) return h('p', { key: key, className: 'dsh-nb-md-p' }, String(html))
    var state = { prefix: key, counter: 0 }
    var children = convertDomChildren(body, ctx || {}, state, null)
    if (children.length === 0) return null
    return h('div', { key: key, className: 'dsh-nb-html-block', 'data-ipynb-html': '' }, children)
  }

  return {
    collectHtmlBlock: collectHtmlBlock,
    createImageResolver: createImageResolver,
    isAllowedTag: function (tag) { return has(ALLOWED_TAGS, tag) },
    isDropTag: function (tag) { return has(DROP_TAGS, tag) },
    isHtmlBlockStart: isHtmlBlockStart,
    parseHtmlTagToken: parseHtmlTagToken,
    renderHtmlBlock: renderHtmlBlock,
    renderMarkdownImage: renderMarkdownImage,
    resolveHtmlImageSource: resolveHtmlImageSource,
    resolveLocalImageUrl: resolveLocalImageUrl,
    sanitizeHtmlStyle: sanitizeHtmlStyle,
    buildHtmlElement: buildHtmlElement,
  }
})()
