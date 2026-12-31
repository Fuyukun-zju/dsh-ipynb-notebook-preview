import path from 'node:path'
import { clearEnvironmentCaches, discoverEnvironments, probeInterpreter } from './environments.js'
import {
  NotebookError, assertPythonNotebook, authorizeNotebook, readNotebookFile, saveCellOutputs, validateExecuteCell,
} from './notebook-file.js'

const MAX_BODY_BYTES = 64 * 1024
const IMMEDIATE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const STREAM_HEADERS = {
  'content-type': 'application/x-ndjson; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

function cleanMessage(error) {
  return error && typeof error.message === 'string' ? error.message : String(error)
}

export function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...IMMEDIATE_HEADERS, 'content-type': 'application/json; charset=utf-8' },
  })
}

export function errorResponse(status, code, message) {
  return jsonResponse(status, { error: { code, message } })
}

async function readJsonBody(request) {
  let text
  try {
    text = await request.text()
  } catch (error) {
    throw new NotebookError('request/unreadable', '无法读取请求内容：' + cleanMessage(error), 400)
  }
  if (text.length > MAX_BODY_BYTES) throw new NotebookError('request/too-large', '请求内容过大。', 413)
  if (text.trim() === '') throw new NotebookError('request/empty', '请求内容不能为空。', 400)
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw new NotebookError('request/invalid-json', '请求不是有效的 JSON。', 400)
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new NotebookError('request/invalid', '请求必须是 JSON 对象。', 400)
  }
  return value
}

async function validateEnvironment(environmentPath, signal) {
  if (typeof environmentPath !== 'string' || environmentPath.trim() === '' || !path.isAbsolute(environmentPath.trim())) {
    throw new NotebookError('environment/invalid', '环境解释器路径必须是绝对路径。', 400)
  }
  const resolved = path.resolve(environmentPath.trim())
  const probe = await probeInterpreter(resolved, { signal })
  if (!probe.ok) {
    throw new NotebookError('environment/invalid', '无法使用所选 Python 环境：' + probe.error, 400)
  }
  return resolved
}

async function handleEnvironments(ctx, request) {
  const url = new URL(request.url)
  const sessionId = url.searchParams.get('sessionId') || ''
  const notebookPath = url.searchParams.get('notebookPath') || ''
  const customPaths = url.searchParams.getAll('customPath')
  const refresh = url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true'
  const authorized = await authorizeNotebook(ctx, { sessionId, notebookPath }, request.signal)
  let kernelspecName = ''
  try {
    const file = await readNotebookFile(ctx, authorized.notebookPath, { signal: request.signal })
    const metadata = file.notebook && file.notebook.metadata
    if (metadata && metadata.kernelspec && typeof metadata.kernelspec.name === 'string') {
      kernelspecName = metadata.kernelspec.name
    }
  } catch { /* environment discovery still works without notebook metadata */ }
  if (refresh) clearEnvironmentCaches()
  const result = await discoverEnvironments({
    notebookPath: authorized.notebookPath,
    roots: authorized.roots,
    customPaths,
    kernelspecName,
    signal: request.signal,
  })
  return jsonResponse(200, result)
}

async function handleExecute(ctx, manager, request) {
  const body = await readJsonBody(request)
  const authorized = await authorizeNotebook(ctx, body, request.signal)
  const environmentPath = await validateEnvironment(body.environmentPath, request.signal)
  const file = await readNotebookFile(ctx, authorized.notebookPath, { signal: request.signal })
  assertPythonNotebook(file.notebook)
  const { cell, source } = validateExecuteCell(file.notebook, {
    cellIndex: body.cellIndex,
    cellId: typeof body.cellId === 'string' ? body.cellId : undefined,
    cellSource: typeof body.cellSource === 'string' ? body.cellSource : undefined,
  })
  const expectedOutputs = Array.isArray(cell.outputs) ? cell.outputs : []
  const expectedExecutionCount = cell.execution_count === undefined ? null : cell.execution_count
  const persist = body.persist !== false
  const lifetime = new AbortController()
  let closed = false
  const encoder = new TextEncoder()
  const onRequestAbort = () => lifetime.abort()
  if (request.signal) {
    if (request.signal.aborted) lifetime.abort()
    else request.signal.addEventListener('abort', onRequestAbort, { once: true })
  }
  const stream = new ReadableStream({
    start(controller) {
      const send = (event) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
        } catch {
          closed = true
        }
      }
      const run = async () => {
        try {
          const result = await manager.execute({
            sessionId: authorized.sessionId,
            notebookPath: authorized.notebookPath,
            environmentPath,
            cellSource: source,
            cellIndex: body.cellIndex,
            persist,
            signal: lifetime.signal,
          }, (event) => send(event))
          if (lifetime.signal.aborted) return
          if (persist) {
            const saved = await saveCellOutputs(ctx, {
              sessionId: authorized.sessionId,
              notebookPath: authorized.notebookPath,
              cellIndex: body.cellIndex,
              cellId: typeof body.cellId === 'string' ? body.cellId : undefined,
              cellSource: source,
              outputs: result.outputs,
              executionCount: result.executionCount,
              expectedOutputs,
              expectedExecutionCount,
              signal: lifetime.signal,
            })
            if (saved.saved) send({ type: 'saved', version: saved.version })
            else send({ type: 'warning', code: saved.code || 'save/failed', message: saved.message || '输出未保存。' })
          }
          send({
            type: 'done',
            status: result.status,
            execution_count: result.executionCount,
            duration_ms: result.durationMs,
            fatal: result.fatal === true,
            ...(result.fatal === true ? { message: result.message || '' } : {}),
          })
        } catch (error) {
          if (error && error.name === 'AbortError') return
          const message = cleanMessage(error)
          send({ type: 'error', ename: 'ExecutionError', evalue: message, traceback: [message + '\n'] })
          send({ type: 'done', status: 'error', execution_count: null, fatal: true, message })
        } finally {
          if (request.signal) request.signal.removeEventListener('abort', onRequestAbort)
          if (!closed) {
            closed = true
            try { controller.close() } catch { /* already cancelled */ }
          }
        }
      }
      run()
    },
    cancel() {
      closed = true
      lifetime.abort()
    },
  })
  return new Response(stream, { status: 200, headers: STREAM_HEADERS })
}

async function handleInterrupt(ctx, manager, request) {
  const body = await readJsonBody(request)
  const authorized = await authorizeNotebook(ctx, body, request.signal)
  const interrupted = manager.interrupt(authorized.sessionId, authorized.notebookPath)
  return jsonResponse(200, { ok: true, interrupted })
}

async function handleRestart(ctx, manager, request) {
  const body = await readJsonBody(request)
  const authorized = await authorizeNotebook(ctx, body, request.signal)
  if (typeof body.environmentPath === 'string' && body.environmentPath.trim() !== '') {
    await validateEnvironment(body.environmentPath, request.signal)
  }
  await manager.restart(authorized.sessionId, authorized.notebookPath)
  return jsonResponse(200, { ok: true })
}

async function handleShutdown(ctx, manager, request) {
  const body = await readJsonBody(request)
  const authorized = await authorizeNotebook(ctx, body, request.signal)
  await manager.shutdown(authorized.sessionId, authorized.notebookPath)
  return jsonResponse(200, { ok: true })
}

function guard(handler) {
  return async (request) => {
    try {
      return await handler(request)
    } catch (error) {
      if (error instanceof NotebookError) {
        return errorResponse(error.status, error.code, error.message)
      }
      return errorResponse(500, 'internal/error', cleanMessage(error))
    }
  }
}

export function createRouteHandlers(ctx, manager) {
  return {
    environments: guard((request) => handleEnvironments(ctx, request)),
    execute: guard((request) => handleExecute(ctx, manager, request)),
    interrupt: guard((request) => handleInterrupt(ctx, manager, request)),
    restart: guard((request) => handleRestart(ctx, manager, request)),
    shutdown: guard((request) => handleShutdown(ctx, manager, request)),
  }
}

export function registerRoutes(ctx, manager) {
  if (!ctx || !ctx.connection || !ctx.connection.fetch || typeof ctx.connection.fetch.register !== 'function') return
  const handlers = createRouteHandlers(ctx, manager)
  const routes = [
    ['/api/ipynb-preview/environments', ['GET'], handlers.environments],
    ['/api/ipynb-preview/execute', ['POST'], handlers.execute],
    ['/api/ipynb-preview/interrupt', ['POST'], handlers.interrupt],
    ['/api/ipynb-preview/restart', ['POST'], handlers.restart],
    ['/api/ipynb-preview/shutdown', ['POST'], handlers.shutdown],
  ]
  for (const [routePath, methods, fetch] of routes) {
    const register = () => ctx.connection.fetch.register({
      path: routePath,
      methods,
      requestBody: 'buffered',
      fetch,
    })
    if (typeof ctx.effect === 'function') ctx.effect(register, 'ipynb-preview: ' + routePath)
    else register()
  }
}

export const internals = { handleEnvironments, handleExecute, handleInterrupt, handleRestart, handleShutdown }
