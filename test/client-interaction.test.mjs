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
dom.window.__ModuleLoader__ = {
  load(definition) {
    capturedModule = definition
  },
}
vm.runInThisContext(fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), { filename: 'lib/client.js' })

let active = null

function depsChanged(previous, next) {
  if (!previous || !next || previous.length !== next.length) return true
  for (let i = 0; i < previous.length; i += 1) {
    if (!Object.is(previous[i], next[i])) return true
  }
  return false
}

const ReactMock = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) {
    return { type, props: props || {}, children: children.flat(Infinity) }
  },
  useMemo(factory, deps) {
    const harness = active
    const index = harness.hookIndex++
    const previous = harness.memo[index]
    if (!previous || depsChanged(previous.deps, deps)) {
      harness.memo[index] = { value: factory(), deps: deps || [] }
    }
    return harness.memo[index].value
  },
  useState(initial) {
    const harness = active
    const index = harness.hookIndex++
    if (!(index in harness.state)) harness.state[index] = typeof initial === 'function' ? initial() : initial
    const setState = (value) => {
      const next = typeof value === 'function' ? value(harness.state[index]) : value
      if (!Object.is(next, harness.state[index])) {
        harness.state[index] = next
        harness.schedule()
      }
    }
    return [harness.state[index], setState]
  },
  useRef(initial) {
    const harness = active
    const index = harness.hookIndex++
    if (!(index in harness.refs)) harness.refs[index] = { current: initial }
    return harness.refs[index]
  },
  useEffect(fn, deps) {
    const harness = active
    const index = harness.hookIndex++
    const previous = harness.effects[index]
    if (!previous || depsChanged(previous.deps, deps)) {
      if (previous) harness.effects[index] = { deps: deps || [], cleanup: previous.cleanup }
      else harness.effects[index] = { deps: deps || [], cleanup: undefined }
      harness.pendingEffects.push({ index, fn })
    }
  },
}

const plugin = capturedModule.factory((name) => {
  if (name === 'react') return ReactMock
  throw new Error('unexpected require: ' + name)
})
const internals = plugin.__internals

function createHarness(props) {
  const harness = {
    hookIndex: 0,
    state: [],
    memo: [],
    refs: [],
    effects: [],
    pendingEffects: [],
    props,
    tree: null,
    scheduled: false,
    rendering: false,
    dirty: false,
    schedule() {
      harness.dirty = true
      if (harness.scheduled || harness.rendering) return
      harness.scheduled = true
      queueMicrotask(() => {
        harness.scheduled = false
        harness.flush()
      })
    },
    flush() {
      if (harness.rendering) {
        harness.dirty = true
        return
      }
      harness.rendering = true
      try {
        let guard = 0
        do {
          harness.dirty = false
          harness.hookIndex = 0
          harness.pendingEffects = []
          harness.tree = internals.NotebookBody(harness.props)
          const pending = harness.pendingEffects
          harness.pendingEffects = []
          for (const item of pending) {
            const previous = harness.effects[item.index]
            if (previous && typeof previous.cleanup === 'function') previous.cleanup()
            const cleanup = item.fn()
            harness.effects[item.index] = {
              deps: harness.effects[item.index].deps,
              cleanup: typeof cleanup === 'function' ? cleanup : undefined,
            }
          }
          guard += 1
        } while (harness.dirty && guard < 30)
      } finally {
        harness.rendering = false
      }
    },
  }
  active = harness
  harness.flush()
  return harness
}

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

function findButton(tree, label) {
  return findAll(tree, (node) => node.type === 'button' && textOf(node).includes(label))[0]
}

async function waitFor(predicate, timeoutMs = 2000) {
  const started = Date.now()
  for (;;) {
    const value = await predicate()
    if (value) return value
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timed out')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

function ndjson(events) {
  const encoder = new TextEncoder()
  const text = events.map((event) => JSON.stringify(event) + '\n').join('')
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(text.slice(0, 40)))
      controller.enqueue(encoder.encode(text.slice(40)))
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson' } })
}

function makeNotebook() {
  return {
    cells: [{ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['print("hello")'] }],
    metadata: { language_info: { name: 'python' }, kernelspec: { name: 'python3', language: 'python' } },
    nbformat: 4,
    nbformat_minor: 5,
  }
}

function makeProps() {
  const notebook = makeNotebook()
  return {
    content: { kind: 'text', text: JSON.stringify(notebook), pages: [], eof: true },
    resourceAddress: 'dsh-resource://file/session/s1/work/docs/notebook.ipynb',
    useResource() {
      return { value: { absolutePath: '/work/docs/notebook.ipynb' } }
    },
  }
}

test('NotebookBody runs a cell through the confirm flow, shows outputs, and persists choices', async () => {
  const originalFetch = globalThis.fetch
  const encoder = new TextEncoder()
  const calls = []
  for (const key of Object.values(internals.STORAGE_KEYS)) localStorage.removeItem(key)
  localStorage.removeItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb')
  try {
    globalThis.fetch = async (url, init) => {
      const href = String(url)
      calls.push({ href, init })
      if (href.includes('/environments')) {
        return new Response(JSON.stringify({
          environments: [
            { pythonPath: '/opt/python/a', label: 'Python 3.12 · system', kind: 'system', version: '3.12.3', hasIPython: false },
            { pythonPath: '/opt/python/b', label: 'Python 3.11 · conda: envb', kind: 'conda', version: '3.11.8', hasIPython: true },
          ],
          recommendedEnvironmentPath: '/opt/python/a',
          errors: [],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (href.includes('/execute')) {
        return ndjson([
          { type: 'started', execution_count: 1 },
          { type: 'stream', name: 'stdout', text: 'hello\n' },
          { type: 'execute_result', data: { 'text/plain': '42' }, metadata: {}, execution_count: 1 },
          { type: 'saved', version: 'v2' },
          { type: 'done', status: 'ok', execution_count: 1, duration_ms: 8 },
        ])
      }
      throw new Error('unexpected fetch ' + href)
    }
    const harness = createHarness(makeProps())
    await waitFor(() => findAll(harness.tree, (node) => node.type === 'select')[0]?.props.value === '/opt/python/a')
    const select = findAll(harness.tree, (node) => node.type === 'select')[0]
    assert.equal(select.props.disabled, false)
    const runButton = findAll(harness.tree, (node) => node.props.className === 'dsh-nb-run')[0]
    assert.equal(runButton.props.disabled, false)

    runButton.props.onClick()
    await waitFor(() => findAll(harness.tree, (node) => node.props.role === 'dialog').length === 1)
    const dialog = findAll(harness.tree, (node) => node.props.role === 'dialog')[0]
    assert.equal(textOf(dialog).includes('/opt/python/a') || textOf(dialog).includes('Python 3.12'), true)
    const confirmButton = findButton(dialog, '运行')
    confirmButton.props.onClick()
    await waitFor(() => textOf(harness.tree).includes('hello') && textOf(harness.tree).includes('42'))
    await waitFor(() => calls.some((call) => call.href.includes('/execute')))
    const executeCall = calls.find((call) => call.href.includes('/execute'))
    const payload = JSON.parse(executeCall.init.body)
    assert.equal(payload.sessionId, 's1')
    assert.equal(payload.notebookPath, '/work/docs/notebook.ipynb')
    assert.equal(payload.environmentPath, '/opt/python/a')
    assert.equal(payload.cellIndex, 0)
    assert.equal(payload.cellSource, 'print("hello")')
    assert.equal(payload.persist, true)
    assert.equal(textOf(harness.tree).includes('In [1]:'), true)
    assert.equal(findAll(harness.tree, (node) => node.props.role === 'dialog').length, 0)

    // Second run skips the confirmation dialog now that the notebook was acknowledged.
    const secondRun = findAll(harness.tree, (node) => node.props.className === 'dsh-nb-run')[0]
    secondRun.props.onClick()
    await waitFor(() => calls.filter((call) => call.href.includes('/execute')).length === 2)
    assert.equal(findAll(harness.tree, (node) => node.props.role === 'dialog').length, 0)

    // Environment selection and the persist toggle are stored per notebook.
    select.props.onChange({ target: { value: '/opt/python/b' } })
    await waitFor(() => findAll(harness.tree, (node) => node.type === 'select')[0].props.value === '/opt/python/b')
    assert.equal(localStorage.getItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb'), '/opt/python/b')
    const checkbox = findAll(harness.tree, (node) => node.type === 'input' && node.props.type === 'checkbox')[0]
    checkbox.props.onChange({ target: { checked: false } })
    await waitFor(() => localStorage.getItem(internals.STORAGE_KEYS.PERSIST_KEY) === '0')
    assert.equal(internals.getPersistOutputs(), false)
  } finally {
    globalThis.fetch = originalFetch
    for (const key of Object.values(internals.STORAGE_KEYS)) localStorage.removeItem(key)
    localStorage.removeItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb')
  }
})

test('NotebookBody shows API failures and survives environment fetch errors', async () => {
  const originalFetch = globalThis.fetch
  for (const key of Object.values(internals.STORAGE_KEYS)) localStorage.removeItem(key)
  localStorage.removeItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb')
  localStorage.setItem(internals.STORAGE_KEYS.CONFIRMED_KEY, '1')
  let executeCount = 0
  try {
    globalThis.fetch = async (url) => {
      const href = String(url)
      if (href.includes('/environments')) {
        return new Response(JSON.stringify({
          environments: [{ pythonPath: '/opt/python/a', label: 'Python 3.12 · system', kind: 'system', version: '3.12.3', hasIPython: false }],
          recommendedEnvironmentPath: '/opt/python/a',
          errors: ['probe warning'],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (href.includes('/execute')) {
        executeCount += 1
        return new Response(JSON.stringify({ error: { code: 'notebook/stale', message: '单元格内容已更新，请重新加载预览后再执行。' } }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        })
      }
      throw new Error('unexpected fetch ' + href)
    }
    const harness = createHarness(makeProps())
    await waitFor(() => findAll(harness.tree, (node) => node.type === 'select')[0]?.props.value === '/opt/python/a')
    assert.equal(textOf(harness.tree).includes('probe warning'), true)
    const runButton = findAll(harness.tree, (node) => node.props.className === 'dsh-nb-run')[0]
    runButton.props.onClick()
    await waitFor(() => executeCount === 1 && textOf(harness.tree).includes(internals.ZH.errorStale))
    assert.equal(findAll(harness.tree, (node) => node.props.role === 'alert').length, 1)
    assert.equal(findAll(harness.tree, (node) => node.props.className && node.props.className.includes('dsh-nb-cell-error')).length, 1)
  } finally {
    globalThis.fetch = originalFetch
    for (const key of Object.values(internals.STORAGE_KEYS)) localStorage.removeItem(key)
    localStorage.removeItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb')
  }
})

test('NotebookBody stops run-all on fatal kernel failures and treats missing done as failure', async () => {
  const originalFetch = globalThis.fetch
  for (const key of Object.values(internals.STORAGE_KEYS)) localStorage.removeItem(key)
  localStorage.removeItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb')
  localStorage.setItem(internals.STORAGE_KEYS.CONFIRMED_KEY, '1')
  let executeCount = 0
  try {
    globalThis.fetch = async (url) => {
      const href = String(url)
      if (href.includes('/environments')) {
        return new Response(JSON.stringify({
          environments: [{ pythonPath: '/opt/python/a', label: 'Python 3.12 · system', kind: 'system', version: '3.12.3', hasIPython: false }],
          recommendedEnvironmentPath: '/opt/python/a',
          errors: [],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (href.includes('/execute')) {
        executeCount += 1
        return ndjson([
          { type: 'started', execution_count: 1 },
          { type: 'error', ename: 'KernelError', evalue: 'Python 执行器已退出', traceback: ['Python 执行器已退出\n'] },
          { type: 'done', status: 'error', execution_count: 1, fatal: true, message: 'Python 执行器已退出' },
        ])
      }
      throw new Error('unexpected fetch ' + href)
    }
    const notebook = makeNotebook()
    notebook.cells.push({ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['print(2)'] })
    const props = makeProps()
    props.content = { kind: 'text', text: JSON.stringify(notebook), pages: [], eof: true }
    const harness = createHarness(props)
    await waitFor(() => findAll(harness.tree, (node) => node.type === 'select')[0]?.props.value === '/opt/python/a')
    const runAllButton = findButton(harness.tree, '运行全部')
    runAllButton.props.onClick()
    await waitFor(() => executeCount === 1 && textOf(harness.tree).includes('Python 执行器已退出'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    assert.equal(executeCount, 1)
    assert.equal(findAll(harness.tree, (node) => node.props.role === 'alert').length >= 1, true)

    // A stream that ends without a done event must not leave the cell stuck in "running".
    globalThis.fetch = async (url) => {
      const href = String(url)
      if (href.includes('/environments')) {
        return new Response(JSON.stringify({
          environments: [{ pythonPath: '/opt/python/a', label: 'Python 3.12 · system', kind: 'system', version: '3.12.3', hasIPython: false }],
          recommendedEnvironmentPath: '/opt/python/a',
          errors: [],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (href.includes('/execute')) return ndjson([{ type: 'started', execution_count: 1 }])
      throw new Error('unexpected fetch ' + href)
    }
    const secondHarness = createHarness(makeProps())
    await waitFor(() => findAll(secondHarness.tree, (node) => node.type === 'select')[0]?.props.value === '/opt/python/a')
    const runButton = findAll(secondHarness.tree, (node) => node.props.className === 'dsh-nb-run')[0]
    runButton.props.onClick()
    await waitFor(() => textOf(secondHarness.tree).includes(internals.ZH.streamIncomplete))
    assert.equal(findAll(secondHarness.tree, (node) => node.props.className && node.props.className.includes('dsh-nb-cell-error')).length, 1)
    const retryButton = findAll(secondHarness.tree, (node) => node.props.className === 'dsh-nb-run')[0]
    assert.equal(retryButton.props.disabled, false)
  } finally {
    globalThis.fetch = originalFetch
    for (const key of Object.values(internals.STORAGE_KEYS)) localStorage.removeItem(key)
    localStorage.removeItem(internals.STORAGE_KEYS.ENV_KEY_PREFIX + '/work/docs/notebook.ipynb')
  }
})
