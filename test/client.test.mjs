import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://dsh.example/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.DOMParser = dom.window.DOMParser

let capturedModule
dom.window.__ModuleLoader__ = {
  load(definition) {
    capturedModule = definition
  },
}

vm.runInThisContext(fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), { filename: 'lib/client.js' })

const ReactMock = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) {
    return { type, props: props || {}, children: children.flat(Infinity) }
  },
  useMemo(factory) {
    return factory()
  },
}

const plugin = capturedModule.factory((name) => {
  if (name === 'react') return ReactMock
  throw new Error('unexpected require: ' + name)
})
const internals = plugin.__internals

const fence = String.fromCharCode(96).repeat(3)

function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  if (typeof node !== 'object') return
  if (typeof node.type === 'string') visit(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) walk(child, visit)
  }
}

function findAll(nodes, predicate) {
  const found = []
  walk(nodes, (node) => {
    if (predicate(node)) found.push(node)
  })
  return found
}

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children || [])
}

function imageCtx(documentPath, base, load) {
  return { resolveImage: internals.createImageResolver(documentPath, base, load) }
}

const HTML_IMAGE = '<p align="left"><img src="./images/compile_execute_flow.svg" alt="GE 编译与执行关系图" width="82%"></p>'
const HTML_TABLE = '<div align="left"> <table style="margin-left: 0; margin-right: auto;"> <thead> <tr><th>模式</th><th>特点</th><th>局限 / 优势</th></tr> </thead> <tbody> <tr><td><strong>Eager 模式</strong>（即时执行）</td><td>每个计算操作下发后<strong>立即执行</strong></td><td>调试直观，但只能看到单算子，缺乏全局视角，难以做整图优化</td></tr> <tr><td><strong>图模式</strong></td><td>将所有计算操作构造成一张<strong>计算图</strong>，以图的形式下发执行</td><td>具备<strong>图的全局视角</strong>，可有效简化和优化整图，从而获得更优执行性能</td></tr> </tbody> </table> </div>'

test('renders the user image example with relative file resolution', () => {
  const output = internals.renderMarkdown(HTML_IMAGE, 'md-0', imageCtx('/work/docs/notebook.ipynb', 'https://dsh.example/', 7))
  const blocks = findAll(output, (node) => node.props.className === 'dsh-nb-html-block')
  assert.equal(blocks.length, 1)
  const paragraph = findAll(output, (node) => node.type === 'p')[0]
  assert.equal(paragraph.props.style.textAlign, 'left')
  const image = findAll(output, (node) => node.type === 'img')[0]
  assert.equal(image.props.alt, 'GE 编译与执行关系图')
  assert.equal(image.props.src, 'https://dsh.example/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2Fcompile_execute_flow.svg&load=7')
  assert.deepEqual(image.props.style, { width: '82%', maxWidth: '100%' })
  assert.equal(textOf(output).includes('<img'), false)
})

test('renders the user HTML table example with styles and nested strong tags', () => {
  const output = internals.renderMarkdown(HTML_TABLE, 'md-1', imageCtx('/work/docs/notebook.ipynb', 'https://dsh.example/', 1))
  const tables = findAll(output, (node) => node.type === 'table')
  assert.equal(tables.length, 1)
  assert.equal(tables[0].props.className, 'dsh-nb-html-table')
  assert.deepEqual(tables[0].props.style, { marginLeft: '0', marginRight: 'auto' })
  const outer = findAll(output, (node) => node.type === 'div' && node.props.style && node.props.style.textAlign === 'left')[0]
  assert.ok(outer)
  const headers = findAll(tables[0], (node) => node.type === 'th').map(textOf)
  assert.deepEqual(headers, ['模式', '特点', '局限 / 优势'])
  const strongs = findAll(tables[0], (node) => node.type === 'strong').map(textOf)
  assert.deepEqual(strongs, ['Eager 模式', '立即执行', '图模式', '计算图', '图的全局视角'])
  const cells = findAll(tables[0], (node) => node.type === 'td').map(textOf)
  assert.equal(cells.length, 6)
  assert.equal(cells[0], 'Eager 模式（即时执行）')
  assert.equal(textOf(output).includes('<table'), false)
})

test('supports inline HTML while keeping Markdown emphasis and math inside', () => {
  const source = '前 <strong>粗体</strong> 与 <em>斜体</em> 和 **Markdown**<br><span style="color: red; background-image: url(javascript:alert(1))">安全</span>'
  const output = internals.renderMarkdown(source, 'md-inline', imageCtx('/work/docs/notebook.ipynb', 'https://dsh.example/', 1))
  assert.equal(findAll(output, (node) => node.type === 'strong').length, 2)
  assert.equal(findAll(output, (node) => node.type === 'em').length, 1)
  assert.equal(findAll(output, (node) => node.type === 'br').length, 1)
  const span = findAll(output, (node) => node.type === 'span' && node.props.style)[0]
  assert.deepEqual(span.props.style, { color: 'red' })
  assert.equal(JSON.stringify(output).includes('javascript:'), false)
})

test('supports inline images and Markdown image syntax with the same resolver', () => {
  const ctx = imageCtx('/work/docs/notebook.ipynb', 'https://dsh.example/', 2)
  const inline = internals.renderMarkdown('<span>图 <img src="./images/a.svg" width="50%"></span>', 'md-inline-img', ctx)
  const inlineImg = findAll(inline, (node) => node.type === 'img')[0]
  assert.equal(inlineImg.props.src, 'https://dsh.example/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2Fa.svg&load=2')
  assert.deepEqual(inlineImg.props.style, { width: '50%', maxWidth: '100%' })

  const markdown = internals.renderMarkdown('![示意图](./images/b.svg)', 'md-md-img', ctx)
  const mdImg = findAll(markdown, (node) => node.type === 'img')[0]
  assert.equal(mdImg.props.alt, '示意图')
  assert.equal(mdImg.props.src, 'https://dsh.example/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2Fb.svg&load=2')
  assert.deepEqual(mdImg.props.style, { maxWidth: '100%', height: 'auto' })

  const unresolved = internals.renderMarkdown('![仅替代文本](./images/missing.svg)', 'md-md-missing', {})
  assert.equal(findAll(unresolved, (node) => node.type === 'img').length, 0)
  assert.equal(textOf(unresolved).includes('仅替代文本'), true)
})

test('does not treat code fences, math, or autolinks as HTML blocks', () => {
  const fenced = internals.renderMarkdown(fence + 'html\n<div>literal</div>\n' + fence, 'md-fence')
  assert.equal(findAll(fenced, (node) => node.props.className === 'dsh-nb-html-block').length, 0)
  assert.equal(textOf(fenced), '<div>literal</div>')

  const math = internals.renderMarkdown('$x < y$', 'md-math')
  assert.equal(findAll(math, (node) => node.props.className === 'dsh-nb-html-block').length, 0)
  assert.equal(findAll(math, (node) => node.type === 'span' && node.props.className === 'dsh-nb-math').length, 1)

  const autolink = internals.renderMarkdown('before <https://example.com> after', 'md-auto')
  assert.equal(findAll(autolink, (node) => node.props.className === 'dsh-nb-html-block').length, 0)
  assert.equal(textOf(autolink).includes('<https://example.com>'), true)
})

test('collects multi-line HTML blocks with blank lines and recovers from unclosed tags', () => {
  const source = '<div>\nline 1\n\nline 2\n</div>\n\nafter'
  const output = internals.renderMarkdown(source, 'md-multi')
  assert.equal(findAll(output, (node) => node.props.className === 'dsh-nb-html-block').length, 1)
  assert.equal(textOf(output).includes('line 1'), true)
  assert.equal(textOf(output).includes('line 2'), true)
  assert.equal(textOf(output).includes('after'), true)

  const unclosed = internals.renderMarkdown('<div>\nhello\n\nafter', 'md-unclosed')
  assert.equal(findAll(unclosed, (node) => node.props.className === 'dsh-nb-html-block').length, 1)
  assert.equal(textOf(unclosed).includes('after'), true)
})

test('resolves local paths and blocks unsafe image destinations', () => {
  const resolve = internals.resolveLocalImageUrl
  assert.equal(
    resolve('./images/a%20b.svg?v=1#frag', '/work/docs/notebook.ipynb', 'https://dsh.example/', 4),
    'https://dsh.example/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2Fa%20b.svg&load=4',
  )
  assert.equal(
    resolve('./images/%E4%B8%AD%E6%96%87.png', '/work/docs/notebook.ipynb', 'https://dsh.example/'),
    'https://dsh.example/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2F%E4%B8%AD%E6%96%87.png',
  )
  assert.equal(resolve('/tmp/a.png', '', 'https://dsh.example/'), 'https://dsh.example/api/file?path=%2Ftmp%2Fa.png')
  assert.equal(resolve('./a.png', '', 'https://dsh.example/'), '')
  assert.equal(resolve('./%E0%A4%A.png', '/work/docs/notebook.ipynb', 'https://dsh.example/'), '')
  assert.equal(resolve('javascript:alert(1)', '/work/docs/notebook.ipynb', 'https://dsh.example/'), '')
  assert.equal(resolve('https://evil.example/a.png', '/work/docs/notebook.ipynb', 'https://dsh.example/'), '')
  assert.equal(resolve('//evil.example/a.png', '/work/docs/notebook.ipynb', 'https://dsh.example/'), '')
  assert.equal(resolve('\\\\server\\share\\a.png', '', 'https://dsh.example/'), '')
  assert.equal(resolve('/tmp/a.png', '', 'file:///tmp/index.html'), '')
  assert.equal(
    resolve('./images/a.svg', '/work/docs/notebook.ipynb', 'dsh-app://app/', 9),
    'dsh-app://app/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2Fa.svg&load=9',
  )
})

test('drops scripts, event handlers, unsafe links, and dangerous styles', () => {
  const source = '<div onclick="alert(1)">'
    + '<script>window.pwned = true</script>'
    + '<style>body { display: none }</style>'
    + '<iframe src="https://evil.example">frame fallback</iframe>'
    + '<img src="javascript:alert(1)" onerror="alert(1)">'
    + '<a href="javascript:alert(1)">bad link</a>'
    + '<span style="color: red; background: url(javascript:alert(1)); position: fixed; width: expression(alert(1))">safe</span>'
    + '</div>'
  const output = internals.renderMarkdown(source, 'md-xss', imageCtx('/work/docs/notebook.ipynb', 'https://dsh.example/', 1))
  const json = JSON.stringify(output)
  for (const forbidden of ['onclick', 'onerror', 'javascript:', 'window.pwned', 'evil.example', 'expression', 'position', 'url(']) {
    assert.equal(json.includes(forbidden), false, 'unexpected ' + forbidden)
  }
  assert.equal(findAll(output, (node) => node.type === 'script').length, 0)
  assert.equal(findAll(output, (node) => node.type === 'iframe').length, 0)
  assert.equal(findAll(output, (node) => node.type === 'a').length, 0)
  assert.equal(textOf(output).includes('bad link'), true)
  const span = findAll(output, (node) => node.type === 'span' && node.props.style)[0]
  assert.deepEqual(span.props.style, { color: 'red' })
})

test('keeps existing Markdown, tables, and KaTeX rendering behavior', () => {
  const source = '# Title\n\n- item **bold**\n\n> quote\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n$$x^2 + y^2$$'
  const output = internals.renderMarkdown(source, 'md-regression')
  assert.equal(findAll(output, (node) => node.type === 'h1' && textOf(node) === 'Title').length, 1)
  assert.equal(findAll(output, (node) => node.type === 'li' && textOf(node) === 'item bold').length, 1)
  assert.equal(findAll(output, (node) => node.type === 'blockquote' && textOf(node) === 'quote').length, 1)
  assert.equal(findAll(output, (node) => node.type === 'table' && node.props.className === 'dsh-nb-table').length, 1)
  const math = findAll(output, (node) => node.type === 'span' && node.props.className && node.props.className.includes('dsh-nb-math-display'))
  assert.equal(math.length, 1)
  assert.equal(typeof math[0].props.dangerouslySetInnerHTML.__html, 'string')
})

test('NotebookBody reads the document path through useResource for relative images', () => {
  const notebook = {
    cells: [
      { cell_type: 'markdown', metadata: {}, source: [HTML_IMAGE] },
      { cell_type: 'code', metadata: {}, execution_count: 1, source: ['print(1)'], outputs: [] },
    ],
    metadata: { language_info: { name: 'python' } },
    nbformat: 4,
    nbformat_minor: 5,
  }
  const props = {
    content: { kind: 'text', text: JSON.stringify(notebook), pages: [], eof: true },
    resourceAddress: 'dsh-resource://file/session/s1/work/docs/notebook.ipynb',
    useResource(address) {
      assert.equal(address, 'dsh-resource://file/session/s1/work/docs/notebook.ipynb')
      return { value: { absolutePath: '/work/docs/notebook.ipynb' } }
    },
  }
  const output = internals.NotebookBody(props)
  const image = findAll(output, (node) => node.type === 'img')[0]
  assert.ok(image)
  assert.equal(image.props.src, 'https://dsh.example/api/file?path=%2Fwork%2Fdocs%2F.%2Fimages%2Fcompile_execute_flow.svg&load=1')
  assert.equal(findAll(output, (node) => node.props.className === 'dsh-nb-meta').length, 1)
})

test('renders safe HTML outputs while dropping scripts and preserving fallback', () => {
  const t = (key) => (internals.ZH && typeof internals.ZH[key] === 'string' ? internals.ZH[key] : key)
  const ctx = imageCtx('/work/docs/notebook.ipynb', 'https://dsh.example/', 1)
  const output = internals.renderOutput({
    output_type: 'display_data',
    data: {
      'text/html': '<table><thead><tr><th>模式</th></tr></thead><tbody><tr><td><strong>Eager</strong></td></tr></tbody></table><script>window.pwned = true</script>',
      'text/plain': 'fallback text',
    },
    metadata: {},
  }, 0, t, ctx)
  assert.equal(findAll(output, (node) => node.type === 'table').length, 1)
  assert.equal(findAll(output, (node) => node.props.className && node.props.className.includes('dsh-nb-output-html')).length, 1)
  assert.equal(findAll(output, (node) => node.type === 'script').length, 0)
  assert.equal(textOf(output).includes('<table'), false)
  assert.equal(JSON.stringify(output).includes('window.pwned'), false)

  const fallback = internals.renderOutput({
    output_type: 'display_data',
    data: { 'text/html': '<script>bad()</script>', 'text/plain': 'safe plain' },
    metadata: {},
  }, 1, t, ctx)
  assert.equal(textOf(fallback).includes('safe plain'), true)
  assert.equal(JSON.stringify(fallback).includes('bad()'), false)

  const emptyHtml = internals.renderOutput({
    output_type: 'display_data',
    data: { 'text/html': '<div id="plotly"></div><script>bad()</script>', 'text/plain': 'plotly fallback' },
    metadata: {},
  }, 2, t, ctx)
  assert.equal(textOf(emptyHtml).includes('plotly fallback'), true)
  assert.equal(JSON.stringify(emptyHtml).includes('bad()'), false)
})
