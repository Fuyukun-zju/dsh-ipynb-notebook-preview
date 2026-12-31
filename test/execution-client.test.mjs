import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://dsh.example/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.DOMParser = dom.window.DOMParser
globalThis.localStorage = dom.window.localStorage

let capturedModule
dom.window.__ModuleLoader__ = { load(definition) { capturedModule = definition } }
vm.runInThisContext(fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), { filename: 'lib/client.js' })

const ReactMock = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(Infinity) } },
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

function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return }
  if (typeof node !== 'object') return
  if (typeof node.type === 'string') visit(node)
  if (Array.isArray(node.children)) for (const child of node.children) walk(child, visit)
}
function findAll(nodes, predicate) { const found = []; walk(nodes, (node) => { if (predicate(node)) found.push(node) }); return found }
function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children || [])
}

test('parses session addresses and builds API URLs', () => {
  const parse = internals.parseSessionAddress
  assert.deepEqual(parse('dsh-resource://file/session/s1/work/docs/a%20b.ipynb'), { sessionId: 's1', path: 'work/docs/a b.ipynb', hostId: undefined })
  assert.deepEqual(parse('dsh-resource://file/session/s1//home/u/n.ipynb?host=dev-01'), { sessionId: 's1', path: '/home/u/n.ipynb', hostId: 'dev-01' })
  assert.equal(parse('dsh-resource://file/absolute/home/u/n.ipynb'), null)
  assert.equal(parse('https://example.com/n.ipynb'), null)
  assert.equal(parse('dsh-resource://file/session/s1/%E0%A4%A.ipynb'), null)
  assert.equal(internals.resolveApiUrl('api/ipynb-preview/execute', 'https://dsh.example/sub/'), 'https://dsh.example/sub/api/ipynb-preview/execute')
  assert.equal(internals.resolveApiUrl('/api/ipynb-preview/environments', 'dsh-app://app/'), 'dsh-app://app/api/ipynb-preview/environments')
  assert.equal(internals.isAbsolutePathInput('/usr/bin/python3'), true)
  assert.equal(internals.isAbsolutePathInput('C:\\Python\\python.exe'), true)
  assert.equal(internals.isAbsolutePathInput('python3'), false)
  assert.equal(internals.isAbsolutePathInput('relative/python'), false)
  assert.equal(internals.isPythonNotebook('python'), true)
  assert.equal(internals.isPythonNotebook('Python 3'), true)
  assert.equal(internals.isPythonNotebook(''), true)
  assert.equal(internals.isPythonNotebook('R'), false)
})

test('merges stream events into Jupyter-shaped cell outputs', () => {
  const apply = internals.applyOutputEvent
  let outputs = apply([], { type: 'stream', name: 'stdout', text: 'a' })
  outputs = apply(outputs, { type: 'stream', name: 'stdout', text: 'b\n' })
  outputs = apply(outputs, { type: 'stream', name: 'stderr', text: 'warn\n' })
  outputs = apply(outputs, { type: 'execute_result', execution_count: 2, data: { 'text/plain': '42' }, metadata: {} })
  outputs = apply(outputs, { type: 'display_data', data: { 'image/png': 'AAAA' }, metadata: {} })
  outputs = apply(outputs, { type: 'error', ename: 'ValueError', evalue: 'bad', traceback: ['ValueError: bad\n'] })
  assert.deepEqual(outputs[0], { output_type: 'stream', name: 'stdout', text: 'ab\n' })
  assert.deepEqual(outputs[1], { output_type: 'stream', name: 'stderr', text: 'warn\n' })
  assert.deepEqual(outputs[2], { output_type: 'execute_result', execution_count: 2, data: { 'text/plain': '42' }, metadata: {} })
  assert.equal(outputs[3].data['image/png'], 'AAAA')
  assert.deepEqual(outputs[4], { output_type: 'error', ename: 'ValueError', evalue: 'bad', traceback: ['ValueError: bad\n'] })
  assert.deepEqual(apply(outputs, { type: 'clear_output', wait: false }), [])
})

test('executeCell streams NDJSON events and reports API failures', async () => {
  const originalFetch = globalThis.fetch
  const encoder = new TextEncoder()
  let seenUrl = ''
  let seenInit = null
  try {
    globalThis.fetch = async (url, init) => {
      seenUrl = String(url)
      seenInit = init
      const lines = [
        { type: 'started', execution_count: 3 },
        { type: 'stream', name: 'stdout', text: 'hi\n' },
        { type: 'execute_result', data: { 'text/plain': '7' }, metadata: {}, execution_count: 3 },
        { type: 'saved', version: 'v2' },
        { type: 'done', status: 'ok', execution_count: 3, duration_ms: 12 },
      ].map((event) => JSON.stringify(event) + '\n').join('')
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(lines.slice(0, 30)))
          controller.enqueue(encoder.encode(lines.slice(30)))
          controller.close()
        },
      })
      return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson' } })
    }
    const events = []
    const finished = await internals.executeCell({
      sessionId: 's1', notebookPath: '/work/n.ipynb', environmentPath: '/usr/bin/python3',
      cellIndex: 2, cellId: 'cell-id', cellSource: 'print("hi")', persist: true,
      baseUri: 'https://dsh.example/sub/', onEvent: (event) => events.push(event),
    })
    assert.equal(seenUrl, 'https://dsh.example/sub/api/ipynb-preview/execute')
    assert.equal(seenInit.method, 'POST')
    assert.deepEqual(JSON.parse(seenInit.body), {
      sessionId: 's1', notebookPath: '/work/n.ipynb', environmentPath: '/usr/bin/python3',
      cellIndex: 2, cellSource: 'print("hi")', persist: true, cellId: 'cell-id',
    })
    assert.equal(events.length, 5)
    assert.equal(finished.type, 'done')
    assert.equal(finished.execution_count, 3)

    globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 'notebook/stale', message: '单元格内容已更新' } }), { status: 409, headers: { 'content-type': 'application/json' } })
    await assert.rejects(
      () => internals.executeCell({ sessionId: 's1', notebookPath: '/work/n.ipynb', environmentPath: '/usr/bin/python3', cellIndex: 0, cellSource: 'x', baseUri: 'https://dsh.example/' }),
      (error) => error.code === 'notebook/stale' && error.status === 409 && error.message.includes('单元格'),
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('fetchEnvironments encodes custom paths and refresh requests', async () => {
  const originalFetch = globalThis.fetch
  let seenUrl = ''
  try {
    globalThis.fetch = async (url) => {
      seenUrl = String(url)
      return new Response(JSON.stringify({
        environments: [{ pythonPath: '/usr/bin/python3', label: 'Python 3.12 · system', kind: 'system', version: '3.12.3', hasIPython: false }],
        recommendedEnvironmentPath: '/usr/bin/python3', errors: [],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const result = await internals.fetchEnvironments({
      sessionId: 's1', notebookPath: '/work/a b.ipynb', customPaths: ['/opt/a/python', '/opt/b/python'], refresh: true, baseUri: 'https://dsh.example/sub/',
    })
    const url = new URL(seenUrl)
    assert.equal(url.origin + url.pathname, 'https://dsh.example/sub/api/ipynb-preview/environments')
    assert.equal(url.searchParams.get('sessionId'), 's1')
    assert.equal(url.searchParams.get('notebookPath'), '/work/a b.ipynb')
    assert.equal(url.searchParams.get('refresh'), '1')
    assert.deepEqual(url.searchParams.getAll('customPath'), ['/opt/a/python', '/opt/b/python'])
    assert.equal(result.recommendedEnvironmentPath, '/usr/bin/python3')
    assert.equal(result.environments.length, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('persists custom environments, selection, persist toggle and first-run confirmation', () => {
  const keys = internals.STORAGE_KEYS
  for (const key of Object.values(keys)) localStorage.removeItem(key)
  localStorage.removeItem(keys.ENV_KEY_PREFIX + '/work/n.ipynb')
  try {
    assert.deepEqual(internals.saveCustomEnvironments(['/opt/a/python', '/opt/b/python', '/opt/a/python', ' ']), ['/opt/a/python', '/opt/b/python'])
    assert.deepEqual(internals.loadCustomEnvironments(), ['/opt/a/python', '/opt/b/python'])
    assert.equal(internals.getSelectedEnvironment('/work/n.ipynb'), '')
    internals.setSelectedEnvironment('/work/n.ipynb', '/opt/b/python')
    assert.equal(internals.getSelectedEnvironment('/work/n.ipynb'), '/opt/b/python')
    assert.equal(internals.getPersistOutputs(), true)
    internals.setPersistOutputs(false)
    assert.equal(internals.getPersistOutputs(), false)
    internals.setPersistOutputs(true)
    assert.equal(internals.getPersistOutputs(), true)
    assert.equal(internals.isRunConfirmed(), false)
    internals.setRunConfirmed()
    assert.equal(internals.isRunConfirmed(), true)
  } finally {
    for (const key of Object.values(keys)) localStorage.removeItem(key)
    localStorage.removeItem(keys.ENV_KEY_PREFIX + '/work/n.ipynb')
  }
})

test('NotebookBody shows execution toolbar and disables execution for non-Python notebooks', () => {
  const notebook = {
    cells: [{ cell_type: 'code', metadata: {}, execution_count: null, source: ['print(1)'], outputs: [] }],
    metadata: { language_info: { name: 'python' } },
    nbformat: 4, nbformat_minor: 5,
  }
  const props = {
    content: { kind: 'text', text: JSON.stringify(notebook), pages: [], eof: true },
    resourceAddress: 'dsh-resource://file/session/s1/work/docs/notebook.ipynb',
    useResource() { return { value: { absolutePath: '/work/docs/notebook.ipynb' } } },
  }
  const output = internals.NotebookBody(props)
  assert.equal(findAll(output, (node) => node.props.className === 'dsh-nb-toolbar').length, 1)
  assert.equal(findAll(output, (node) => node.type === 'select').length, 1)
  const buttons = findAll(output, (node) => node.type === 'button').map(textOf)
  for (const label of ['运行全部', '中断', '重启内核', '添加解释器…']) {
    assert.equal(buttons.includes(label), true, 'missing button ' + label)
  }
  assert.equal(findAll(output, (node) => node.props.className === 'dsh-nb-run').length, 1)
  assert.equal(textOf(output).includes('写回输出'), true)
  const rNotebook = { ...notebook, metadata: { language_info: { name: 'R' } } }
  const rOutput = internals.NotebookBody({ ...props, content: { kind: 'text', text: JSON.stringify(rNotebook), pages: [], eof: true } })
  assert.equal(textOf(rOutput).includes(internals.ZH.pythonOnly), true)
  assert.equal(findAll(rOutput, (node) => node.props.className === 'dsh-nb-run').length, 0)
})
