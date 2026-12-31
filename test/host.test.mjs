import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { KernelManager } from '../lib/host/kernels.js'
import { createRouteHandlers } from '../lib/host/routes.js'
import { clearEnvironmentCaches, discoverEnvironments, probeInterpreter } from '../lib/host/environments.js'
import { saveCellOutputs } from '../lib/host/notebook-file.js'
import * as hostPlugin from '../lib/index.js'

const runnerPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'kernel', 'runner.py')

function findPython() {
  const candidates = process.env.PYTHON ? [process.env.PYTHON] : process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']
  for (const command of candidates) {
    try {
      const output = execFileSync(command, ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8', timeout: 5000 }).trim()
      if (output) return output
    } catch { /* try next */ }
  }
  return ''
}

const pythonPath = findPython()

function hashText(text) {
  return crypto.createHash('sha256').update(text).digest('hex')
}

function makeFakeFs(overrides = {}) {
  return {
    async resolve(p) {
      return { targetKey: path.resolve(p), displayPath: path.resolve(p) }
    },
    async stat(target) {
      try {
        const info = await fsp.stat(target.targetKey)
        if (info.isFile()) {
          const bytes = await fsp.readFile(target.targetKey)
          return { version: hashText(bytes), type: 'file', size: info.size }
        }
        return { version: String(info.mtimeMs), type: info.isDirectory() ? 'directory' : 'other' }
      } catch {
        return undefined
      }
    },
    async readText(target) {
      return fsp.readFile(target.targetKey, 'utf8')
    },
    async writeText(target, content, expected) {
      if (expected && expected.kind === 'replaceIfVersion') {
        const current = await this.stat(target)
        if (!current || current.version !== expected.version) {
          const error = new Error('stale version')
          error.code = 'FS_STALE_VERSION'
          throw error
        }
      }
      await fsp.writeFile(target.targetKey, content, 'utf8')
      const next = await this.stat(target)
      return { operation: 'update', version: next.version, before: null, after: content }
    },
    contains(parent, child) {
      const relative = path.relative(parent.targetKey, child.targetKey)
      return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
    },
    processPath(target) {
      return target.targetKey
    },
    ...overrides,
  }
}

function makeCtx(rootDir, sessions = { s1: rootDir }, fsImpl) {
  const fs = fsImpl || makeFakeFs()
  return {
    get(name) {
      if (name === 'fs') return fs
      if (name === 'workspaceFiles') {
        return {
          async scopeOf(sessionId) {
            if (!(sessionId in sessions)) return undefined
            return {
              sessionId,
              roots: [{ host: { kind: 'local' }, rootDir: sessions[sessionId] }],
            }
          },
        }
      }
      return undefined
    },
  }
}

function makeTempNotebook(marker = 'ipynb-host-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), marker))
  const notebookPath = path.join(dir, 'demo.ipynb')
  return { dir, notebookPath }
}

function writeNotebook(notebookPath, notebook, indent = 2) {
  const text = JSON.stringify(notebook, null, indent) + '\n'
  fs.writeFileSync(notebookPath, text, 'utf8')
  return text
}

const basicNotebook = () => ({
  cells: [
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['x = 2\n', 'print("hi")\n', 'x * 21'] },
    { cell_type: 'markdown', metadata: {}, source: ['# title'] },
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['y = 3'] },
  ],
  metadata: { kernelspec: { name: 'python3', language: 'python' }, language_info: { name: 'python' } },
  nbformat: 4,
  nbformat_minor: 5,
})

function parseNdjson(text) {
  return text.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line))
}

test('host plugin entry registers the execution routes', () => {
  assert.equal(hostPlugin.name, 'ipynb-preview')
  assert.equal(typeof hostPlugin.apply, 'function')
  const registered = []
  const fakeCtx = {
    logger: { warn() {}, info() {}, error() {} },
    effect(fn) { fn() },
    inject(deps, callback) {
      assert.deepEqual(deps, ['connection'])
      callback({
        effect(fn) { fn() },
        connection: {
          fetch: {
            register(route) {
              registered.push(route.path)
              return () => {}
            },
          },
        },
      })
    },
  }
  hostPlugin.apply(fakeCtx)
  assert.deepEqual(registered.sort(), [
    '/api/ipynb-preview/environments',
    '/api/ipynb-preview/execute',
    '/api/ipynb-preview/interrupt',
    '/api/ipynb-preview/restart',
    '/api/ipynb-preview/shutdown',
  ])
})

test('kernel manager executes cells with persistent state, outputs, errors and restart', { skip: pythonPath === '' }, async () => {
  const { dir, notebookPath } = makeTempNotebook()
  writeNotebook(notebookPath, basicNotebook())
  const manager = new KernelManager({ runnerPath, idleTimeoutMs: 0 })
  try {
    const request = (code) => ({ sessionId: 's1', notebookPath, environmentPath: pythonPath, cellSource: code })
    const events = []
    const first = await manager.execute(request('x = 5'), (event) => events.push(event))
    assert.equal(first.status, 'ok')
    assert.equal(first.executionCount, 1)
    assert.deepEqual(first.outputs, [])

    const second = await manager.execute(request('print("hello")\nx * 2'), (event) => events.push(event))
    assert.equal(second.status, 'ok')
    assert.equal(second.executionCount, 2)
    assert.deepEqual(second.outputs[0], { output_type: 'stream', name: 'stdout', text: 'hello\n' })
    assert.equal(second.outputs[1].output_type, 'execute_result')
    assert.equal(second.outputs[1].data['text/plain'], '10')
    assert.ok(events.some((event) => event.type === 'stream' && event.text === 'hello\n'))

    const display = await manager.execute(request('from IPython.display import display, HTML\ndisplay(HTML("<b>rich</b>"))'), () => {})
    assert.equal(display.status, 'ok')
    const displayOutput = display.outputs.find((output) => output.output_type === 'display_data')
    assert.ok(displayOutput)
    assert.equal(displayOutput.data['text/html'], '<b>rich</b>')

    const failed = await manager.execute(request('1 / 0'), () => {})
    assert.equal(failed.status, 'error')
    assert.equal(failed.outputs[0].output_type, 'error')
    assert.equal(failed.outputs[0].ename, 'ZeroDivisionError')
    assert.ok(failed.outputs[0].traceback.join('').includes('ZeroDivisionError'))

    let sawStart
    const started = new Promise((resolve) => { sawStart = resolve })
    const running = manager.execute(request('import time\nprint("start", flush=True)\ntime.sleep(30)'), (event) => {
      if (event.type === 'stream' && event.text.includes('start')) sawStart()
    })
    await started
    assert.equal(manager.interrupt('s1', notebookPath), true)
    const interrupted = await running
    assert.equal(interrupted.status, 'error')
    assert.equal(interrupted.outputs[interrupted.outputs.length - 1].ename, 'KeyboardInterrupt')

    const stillAlive = await manager.execute(request('x'), () => {})
    assert.equal(stillAlive.status, 'ok')
    assert.equal(stillAlive.outputs[0].data['text/plain'], '5')

    await manager.restart('s1', notebookPath)
    const fresh = await manager.execute(request('"x" in globals()'), () => {})
    assert.equal(fresh.status, 'ok')
    assert.equal(fresh.executionCount, 1)
    assert.equal(fresh.outputs[0].data['text/plain'], 'False')
  } finally {
    await manager.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('environment discovery returns system Python and reports invalid custom paths', { timeout: 20000 }, async () => {
  clearEnvironmentCaches()
  const { dir, notebookPath } = makeTempNotebook()
  writeNotebook(notebookPath, basicNotebook())
  try {
    const result = await discoverEnvironments({
      notebookPath,
      roots: [dir],
      customPaths: ['relative/python', '/no/such/python'],
      kernelspecName: 'python3',
    })
    assert.ok(Array.isArray(result.environments))
    assert.ok(result.environments.length >= 1)
    for (const env of result.environments) {
      assert.equal(typeof env.pythonPath, 'string')
      assert.equal(typeof env.version, 'string')
      assert.equal(typeof env.label, 'string')
      assert.ok(env.pythonPath.startsWith('/') || /^[A-Za-z]:/.test(env.pythonPath))
    }
    assert.ok(result.recommendedEnvironmentPath)
    assert.ok(result.errors.some((message) => message.includes('相对路径') || message.includes('绝对路径')))
    assert.ok(result.errors.some((message) => message.includes('/no/such/python')))
    const bad = await probeInterpreter('/no/such/python')
    assert.equal(bad.ok, false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('routes validate workspace, execute, save outputs, and reject stale requests', { skip: pythonPath === '' }, async () => {
  const { dir, notebookPath } = makeTempNotebook()
  const original = writeNotebook(notebookPath, basicNotebook())
  const manager = new KernelManager({ runnerPath, idleTimeoutMs: 0 })
  const handlers = createRouteHandlers(makeCtx(dir), manager)
  try {
    const envResponse = await handlers.environments(new Request(
      'http://localhost/api/ipynb-preview/environments?sessionId=s1&notebookPath=' + encodeURIComponent(notebookPath),
    ))
    assert.equal(envResponse.status, 200)
    const envData = await envResponse.json()
    assert.ok(envData.environments.length >= 1)

    const execute = (overrides = {}) => handlers.execute(new Request('http://localhost/api/ipynb-preview/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId: 's1',
        notebookPath,
        environmentPath: pythonPath,
        cellIndex: 0,
        cellSource: 'x = 2\nprint("hi")\nx * 21',
        persist: true,
        ...overrides,
      }),
    }))

    const response = await execute()
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'application/x-ndjson; charset=utf-8')
    const events = parseNdjson(await response.text())
    assert.deepEqual(events.map((event) => event.type), ['started', 'stream', 'execute_result', 'saved', 'done'])
    assert.equal(events[events.length - 1].status, 'ok')
    assert.equal(events[events.length - 1].execution_count, 1)

    const saved = JSON.parse(fs.readFileSync(notebookPath, 'utf8'))
    assert.equal(saved.cells[0].execution_count, 1)
    assert.deepEqual(saved.cells[0].outputs, [
      { output_type: 'stream', name: 'stdout', text: 'hi\n' },
      { output_type: 'execute_result', execution_count: 1, data: { 'text/plain': '42' }, metadata: {} },
    ])
    assert.deepEqual(saved.cells[1], basicNotebook().cells[1])
    const savedText = fs.readFileSync(notebookPath, 'utf8')
    assert.ok(savedText.endsWith('\n'))
    assert.ok(savedText.includes('\n  "cells"'))

    const stale = await execute({ cellSource: 'x = 999' })
    assert.equal(stale.status, 409)
    assert.equal((await stale.json()).error.code, 'notebook/stale')

    const notCode = await execute({ cellIndex: 1, cellSource: '# title' })
    assert.equal(notCode.status, 400)
    assert.equal((await notCode.json()).error.code, 'notebook/not-code')

    const outside = await execute({ notebookPath: '/etc/passwd.ipynb' })
    assert.equal(outside.status, 403)
    assert.equal((await outside.json()).error.code, 'notebook/outside-workspace')

    const unknownSession = await execute({ sessionId: 'missing' })
    assert.equal(unknownSession.status, 404)
    assert.equal((await unknownSession.json()).error.code, 'session/not-found')

    const invalidEnv = await execute({ environmentPath: '/no/such/python' })
    assert.equal(invalidEnv.status, 400)
    assert.equal((await invalidEnv.json()).error.code, 'environment/invalid')

    const noPersist = await execute({
      cellIndex: 2,
      cellSource: 'y = 3',
      persist: false,
    })
    assert.equal(noPersist.status, 200)
    const noPersistEvents = parseNdjson(await noPersist.text())
    assert.equal(noPersistEvents.some((event) => event.type === 'saved'), false)
    assert.equal(fs.readFileSync(notebookPath, 'utf8'), savedText)

    const interruptIdle = await handlers.interrupt(new Request('http://localhost/api/ipynb-preview/interrupt', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 's1', notebookPath }),
    }))
    assert.equal(interruptIdle.status, 200)
    assert.equal((await interruptIdle.json()).interrupted, false)

    const restart = await handlers.restart(new Request('http://localhost/api/ipynb-preview/restart', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 's1', notebookPath, environmentPath: pythonPath }),
    }))
    assert.equal(restart.status, 200)
    const shutdown = await handlers.shutdown(new Request('http://localhost/api/ipynb-preview/shutdown', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 's1', notebookPath }),
    }))
    assert.equal(shutdown.status, 200)
  } finally {
    await manager.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('saveCellOutputs refuses stale cells and version conflicts without overwriting', async () => {
  const { dir, notebookPath } = makeTempNotebook()
  const original = writeNotebook(notebookPath, basicNotebook())
  try {
    const ctx = makeCtx(dir)
    const staleSource = await saveCellOutputs(ctx, {
      sessionId: 's1',
      notebookPath,
      cellIndex: 0,
      cellSource: 'different source',
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'x' }],
      executionCount: 1,
    })
    assert.equal(staleSource.saved, false)
    assert.equal(staleSource.code, 'notebook/stale')
    assert.equal(fs.readFileSync(notebookPath, 'utf8'), original)

    let failOnce = true
    const conflictFs = makeFakeFs({
      async writeText(target, content, expected) {
        if (failOnce) {
          failOnce = false
          const error = new Error('stale version')
          error.code = 'FS_STALE_VERSION'
          throw error
        }
        return makeFakeFs().writeText(target, content, expected)
      },
    })
    const conflictCtx = makeCtx(dir, { s1: dir }, conflictFs)
    const conflict = await saveCellOutputs(conflictCtx, {
      sessionId: 's1',
      notebookPath,
      cellIndex: 0,
      cellSource: 'x = 2\nprint("hi")\nx * 21',
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'x' }],
      executionCount: 1,
    })
    assert.equal(conflict.saved, false)
    assert.equal(conflict.code, 'notebook/stale')
    assert.equal(fs.readFileSync(notebookPath, 'utf8'), original)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('saveCellOutputs keeps a single-line notebook compact', async () => {
  const { dir, notebookPath } = makeTempNotebook()
  const notebook = basicNotebook()
  const compact = JSON.stringify(notebook)
  fs.writeFileSync(notebookPath, compact, 'utf8')
  try {
    const result = await saveCellOutputs(makeCtx(dir), {
      sessionId: 's1',
      notebookPath,
      cellIndex: 0,
      cellSource: 'x = 2\nprint("hi")\nx * 21',
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'hi\n' }],
      executionCount: 1,
      expectedOutputs: [],
      expectedExecutionCount: null,
    })
    assert.equal(result.saved, true)
    const text = fs.readFileSync(notebookPath, 'utf8')
    assert.equal(text.includes('\n'), false)
    const saved = JSON.parse(text)
    assert.equal(saved.cells[0].execution_count, 1)
    assert.equal(saved.cells[0].outputs[0].text, 'hi\n')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('routes reject non-Python notebooks', { skip: pythonPath === '' }, async () => {
  const { dir, notebookPath } = makeTempNotebook()
  const notebook = basicNotebook()
  notebook.metadata = { language_info: { name: 'R' }, kernelspec: { name: 'ir', language: 'R' } }
  writeNotebook(notebookPath, notebook)
  const manager = new KernelManager({ runnerPath, idleTimeoutMs: 0 })
  const handlers = createRouteHandlers(makeCtx(dir), manager)
  try {
    const response = await handlers.execute(new Request('http://localhost/api/ipynb-preview/execute', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 's1',
        notebookPath,
        environmentPath: pythonPath,
        cellIndex: 0,
        cellSource: 'x = 2\nprint("hi")\nx * 21',
        persist: true,
      }),
    }))
    assert.equal(response.status, 400)
    assert.equal((await response.json()).error.code, 'notebook/notpython')
  } finally {
    await manager.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('saveCellOutputs refuses when the target cell outputs changed during execution', async () => {
  const { dir, notebookPath } = makeTempNotebook()
  writeNotebook(notebookPath, basicNotebook())
  try {
    const modified = basicNotebook()
    modified.cells[0].outputs = [{ output_type: 'stream', name: 'stdout', text: 'external\n' }]
    modified.cells[0].execution_count = 7
    const modifiedText = writeNotebook(notebookPath, modified)
    const result = await saveCellOutputs(makeCtx(dir), {
      sessionId: 's1',
      notebookPath,
      cellIndex: 0,
      cellSource: 'x = 2\nprint("hi")\nx * 21',
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'ours\n' }],
      executionCount: 1,
      expectedOutputs: [],
      expectedExecutionCount: null,
    })
    assert.equal(result.saved, false)
    assert.equal(result.code, 'notebook/stale')
    assert.equal(fs.readFileSync(notebookPath, 'utf8'), modifiedText)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('execute stream marks kernel startup failures as fatal', { skip: pythonPath === '' }, async () => {
  const { dir, notebookPath } = makeTempNotebook()
  writeNotebook(notebookPath, basicNotebook())
  const manager = new KernelManager({ runnerPath: path.join(dir, 'missing-runner.py'), idleTimeoutMs: 0 })
  const handlers = createRouteHandlers(makeCtx(dir), manager)
  try {
    const response = await handlers.execute(new Request('http://localhost/api/ipynb-preview/execute', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 's1',
        notebookPath,
        environmentPath: pythonPath,
        cellIndex: 0,
        cellSource: 'x = 2\nprint("hi")\nx * 21',
        persist: true,
      }),
    }))
    assert.equal(response.status, 200)
    const events = parseNdjson(await response.text())
    const done = events[events.length - 1]
    assert.equal(done.type, 'done')
    assert.equal(done.status, 'error')
    assert.equal(done.fatal, true)
    assert.ok(typeof done.message === 'string' && done.message.length > 0)
    assert.ok(events.some((event) => event.type === 'error' && event.ename === 'ExecutionError'))
    assert.equal(JSON.parse(fs.readFileSync(notebookPath, 'utf8')).cells[0].outputs.length, 0)
  } finally {
    await manager.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
