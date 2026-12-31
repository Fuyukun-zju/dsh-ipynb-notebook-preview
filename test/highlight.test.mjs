import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

let capturedModule
globalThis.window = {
  __ModuleLoader__: {
    load(definition) { capturedModule = definition },
  },
}
vm.runInThisContext(fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), { filename: 'lib/client.js' })

const ReactMock = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) {
    return { type, props: props || {}, children: children.flat(Infinity) }
  },
  useMemo(factory) { return factory() },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  useRef(initial) { return { current: initial } },
  useEffect() {},
}

const plugin = capturedModule.factory((name) => {
  if (name === 'react') return ReactMock
  throw new Error('unexpected require: ' + name)
})
const internals = plugin.__internals
const fence = String.fromCharCode(96).repeat(3)

function walkAllNodes(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const item of node) walkAllNodes(item, visit)
    return
  }
  if (typeof node !== 'object') return
  visit(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkAllNodes(child, visit)
  }
}

function findAll(nodes, predicate) {
  const found = []
  walkAllNodes(nodes, (node) => { if (predicate(node)) found.push(node) })
  return found
}

test('maps notebook languages and fence hints to code viewer paths', () => {
  const map = internals.codeLanguageExtension
  assert.equal(map('python'), 'py')
  assert.equal(map('Python 3'), 'py')
  assert.equal(map('python3.12'), 'py')
  assert.equal(map('R'), 'r')
  assert.equal(map('JavaScript'), 'js')
  assert.equal(map('bash'), 'sh')
  assert.equal(map('C++'), 'cpp')
  assert.equal(map('C#'), 'cs')
  assert.equal(map('julia'), 'jl')
  assert.equal(map('text'), '')
  assert.equal(map('plaintext'), '')
  assert.equal(map('unknown-language'), '')
  assert.equal(map(null), '')
  assert.equal(map(''), '')
})

test('code cells and markdown fences request the shared code.viewer factory', () => {
  const factory = () => ({ type: 'div', props: {}, children: [] })
  const notebook = {
    cells: [
      { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['print(1)'] },
      { cell_type: 'markdown', metadata: {}, source: [fence + 'python\nprint(2)\n' + fence] },
      { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['print(3)'] },
    ],
    metadata: { language_info: { name: 'python' } },
    nbformat: 4,
    nbformat_minor: 5,
  }
  const props = {
    content: { kind: 'text', text: JSON.stringify(notebook), pages: [], eof: true },
    resourceAddress: 'dsh-resource://file/session/s1/work/docs/notebook.ipynb',
    renderFactorySlot: factory,
    wrap: true,
  }
  const output = internals.NotebookBody(props)
  const highlighted = findAll(output, (node) => node.type === internals.CodeWithHighlight).map((node) => node.props)
  assert.equal(highlighted.length, 3)
  assert.equal(highlighted[0].code, 'print(1)')
  assert.equal(highlighted[0].path, 'cell-0.py')
  assert.equal(highlighted[0].wrap, true)
  assert.equal(highlighted[0].renderFactorySlot, factory)
  assert.equal(highlighted[1].code, 'print(2)')
  assert.equal(highlighted[1].path, 'snippet.py')
  assert.equal(highlighted[1].className, 'dsh-nb-md-code-viewer')
  assert.equal(highlighted[1].renderFactorySlot, factory)
  assert.equal(highlighted[2].path, 'cell-2.py')

  const rCell = internals.renderCell(
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['x <- 1'] },
    1,
    (key) => internals.ZH[key] || key,
    { language: 'R', renderFactorySlot: factory },
  )
  const rHighlighted = findAll(rCell, (node) => node.type === internals.CodeWithHighlight).map((node) => node.props)
  assert.equal(rHighlighted.length, 1)
  assert.equal(rHighlighted[0].path, 'cell-1.r')

  const plainFence = internals.renderMarkdown(fence + 'python\nprint(9)\n' + fence, 'md-plain')
  assert.equal(findAll(plainFence, (node) => node.props.className === 'dsh-nb-md-code').length, 1)
  const unknownFence = internals.renderMarkdown(fence + 'unknown-lang\nfoo\n' + fence, 'md-unknown', { renderFactorySlot: factory })
  assert.equal(findAll(unknownFence, (node) => node.props.className === 'dsh-nb-md-code').length, 1)
  const noFactoryFence = internals.renderMarkdown(fence + 'python\nprint(9)\n' + fence, 'md-no-factory')
  assert.equal(findAll(noFactoryFence, (node) => node.props.className === 'dsh-nb-md-code').length, 1)
})

test('createCodeViewerElement uses the factory and falls back for unavailable or failing instances', () => {
  const fallback = { type: 'pre', props: { className: 'dsh-nb-code' }, children: ['x = 1'] }
  const calls = []
  let failureHandler = null
  const factory = (name, input, options) => {
    calls.push({ name, input, options })
    failureHandler = input.onLoadFailure
    return { type: 'div', props: { 'data-stub-code-viewer': '' }, children: [input.code] }
  }
  const props = {
    code: 'x = 1',
    path: 'cell-0.py',
    wrap: true,
    className: 'dsh-nb-code-viewer',
    fallback,
    renderFactorySlot: factory,
  }
  const rendered = internals.createCodeViewerElement(props, () => {})
  assert.equal(rendered.type, 'div')
  assert.equal(rendered.props.className, 'dsh-nb-code-viewer')
  assert.equal(rendered.props['data-ipynb-code-viewer'], '')
  assert.equal(rendered.children[0].props['data-stub-code-viewer'], '')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'code.viewer')
  assert.equal(calls[0].input.code, 'x = 1')
  assert.equal(calls[0].input.path, 'cell-0.py')
  assert.equal(calls[0].input.wrap, true)
  assert.equal(calls[0].input.partial, false)
  assert.equal(calls[0].options.fallback, fallback)
  assert.equal(typeof failureHandler, 'function')

  assert.equal(internals.createCodeViewerElement({ ...props, renderFactorySlot: null }, () => {}), fallback)
  assert.equal(internals.createCodeViewerElement({ ...props, code: '' }, () => {}), fallback)
  assert.equal(internals.createCodeViewerElement({ ...props, renderFactorySlot() { throw new Error('slot disposed') } }, () => {}), fallback)
  assert.equal(internals.createCodeViewerElement({ ...props, renderFactorySlot() { return null } }, () => {}), fallback)

  const direct = internals.CodeWithHighlight(props)
  assert.equal(direct.props.className, 'dsh-nb-code-viewer')
})

test('keeps the document preview scrollport scrollable when code viewers are embedded', () => {
  assert.equal(internals.CSS.includes('div[data-textpreview-body]:has([data-ipynb-preview]){display:block;overflow:auto;}'), true)
})
