import { spawn as spawnChild } from 'node:child_process'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { scrubbedEnv } from './process.js'

const SENTINEL = '\x1e'
const READY_TIMEOUT_MS = 10000
const IDLE_TIMEOUT_MS = 30 * 60 * 1000
const INTERRUPT_GRACE_MS = 5000
const STREAM_MAX_BYTES = 2 * 1024 * 1024
const RICH_MAX_BYTES = 8 * 1024 * 1024
const STDERR_TAIL_LIMIT = 8192

function abortError() {
  const error = new Error('execution aborted')
  error.name = 'AbortError'
  return error
}

function keyOf(sessionId, notebookPath) {
  return sessionId + '\0' + path.resolve(notebookPath)
}

function normalizeData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  const normalized = {}
  for (const [mime, value] of Object.entries(data)) {
    if (typeof mime !== 'string' || mime === '') continue
    if (typeof value === 'string' || (value !== null && typeof value === 'object')) normalized[mime] = value
  }
  return normalized
}

function normalizeMetadata(metadata) {
  return metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {}
}

function estimateBytes(value) {
  try {
    return Buffer.byteLength(JSON.stringify(value), 'utf8')
  } catch {
    return 0
  }
}

export class KernelManager {
  constructor(options = {}) {
    this.runnerPath = options.runnerPath || path.resolve(process.cwd(), 'lib/kernel/runner.py')
    this.logger = options.logger
    this.spawnImpl = options.spawnImpl || spawnChild
    this.idleTimeoutMs = options.idleTimeoutMs ?? IDLE_TIMEOUT_MS
    this.readyTimeoutMs = options.readyTimeoutMs ?? READY_TIMEOUT_MS
    this.interruptGraceMs = options.interruptGraceMs ?? INTERRUPT_GRACE_MS
    this.kernels = new Map()
    this.creating = new Map()
    this.requestSequence = 0
    this.disposed = false
  }

  async execute(request, onEvent) {
    if (this.disposed) throw new Error('执行服务已关闭')
    const kernel = await this.ensureKernel(request)
    return new Promise((resolve, reject) => {
      const job = {
        id: 'exec-' + (++this.requestSequence),
        code: request.cellSource,
        onEvent: typeof onEvent === 'function' ? onEvent : () => {},
        outputs: [],
        streamBytes: 0,
        richBytes: 0,
        truncationWarned: false,
        executionCount: null,
        startedAt: 0,
        fatal: false,
        errorMessage: '',
        settled: false,
        cancelled: false,
        resolve,
        reject,
        signal: request.signal,
      }
      const onAbort = () => {
        if (job.settled || job.cancelled) return
        job.cancelled = true
        const index = kernel.queue.indexOf(job)
        if (index !== -1) kernel.queue.splice(index, 1)
        if (kernel.current === job) this.interruptKernel(kernel)
        if (job.settled) return
        job.settled = true
        reject(abortError())
      }
      if (request.signal) {
        if (request.signal.aborted) {
          reject(abortError())
          return
        }
        request.signal.addEventListener('abort', onAbort, { once: true })
        job.cleanupAbort = () => request.signal.removeEventListener('abort', onAbort)
      }
      kernel.queue.push(job)
      this.pump(kernel)
    })
  }

  async ensureKernel(request) {
    const key = keyOf(request.sessionId, request.notebookPath)
    const environmentPath = path.resolve(request.environmentPath)
    const pending = this.creating.get(key)
    if (pending) await pending
    let kernel = this.kernels.get(key)
    if (kernel && (!kernel.alive || kernel.environmentPath !== environmentPath)) {
      await this.terminateKernel(kernel)
      this.kernels.delete(key)
      kernel = undefined
    }
    if (kernel) return kernel
    if (this.creating.has(key)) return this.creating.get(key)
    const creation = this.startKernel(key, request, environmentPath)
    this.creating.set(key, creation)
    try {
      kernel = await creation
      return kernel
    } finally {
      this.creating.delete(key)
    }
  }

  startKernel(key, request, environmentPath) {
    return new Promise((resolve, reject) => {
      let child
      try {
        child = this.spawnImpl(environmentPath, ['-u', this.runnerPath], {
          cwd: path.dirname(path.resolve(request.notebookPath)),
          env: scrubbedEnv({
            PYTHONUNBUFFERED: '1',
            PYTHONIOENCODING: 'utf-8',
            MPLBACKEND: 'Agg',
          }),
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          detached: process.platform !== 'win32',
        })
      } catch (error) {
        reject(error)
        return
      }
      const kernel = {
        key,
        sessionId: request.sessionId,
        notebookPath: request.notebookPath,
        environmentPath,
        child,
        alive: true,
        ready: false,
        mode: 'plain',
        pythonVersion: '',
        executable: '',
        queued: [],
        queue: [],
        current: null,
        outputCount: 0,
        executionCount: 0,
        stdoutBuffer: '',
        stdoutDecoder: new StringDecoder('utf8'),
        stderrDecoder: new StringDecoder('utf8'),
        stderrTail: '',
        idleTimer: null,
        readyTimer: null,
        interruptTimer: null,
        exited: false,
        terminated: false,
        disposed: false,
        readyResolve: null,
        readyReject: null,
      }
      this.kernels.set(key, kernel)
      const readyPromise = new Promise((resolveReady, rejectReady) => {
        kernel.readyResolve = resolveReady
        kernel.readyReject = rejectReady
      })
      const settleReady = (ok, error) => {
        if (kernel.readySettled) return
        kernel.readySettled = true
        if (kernel.readyTimer !== null) {
          clearTimeout(kernel.readyTimer)
          kernel.readyTimer = null
        }
        if (ok) kernel.readyResolve()
        else kernel.readyReject(error)
      }
      kernel.readyTimer = setTimeout(() => {
        settleReady(false, new Error('Python 执行器启动超时'))
        void this.terminateKernel(kernel)
      }, this.readyTimeoutMs)
      kernel.readyTimer.unref?.()

      child.stdout.on('data', (chunk) => this.handleStdout(kernel, chunk))
      child.stderr.on('data', (chunk) => this.handleStderr(kernel, chunk))
      child.on('error', (error) => {
        kernel.alive = false
        kernel.exited = true
        if (!kernel.readySettled) settleReady(false, error)
        this.handleExit(kernel, null, null, error)
      })
      child.on('exit', (code, signal) => {
        kernel.alive = false
        kernel.exited = true
        if (!kernel.readySettled) settleReady(false, new Error('Python 执行器在就绪前退出'))
        this.handleExit(kernel, code, signal, null)
      })

      readyPromise.then(() => resolve(kernel), (error) => {
        if (this.kernels.get(key) === kernel) this.kernels.delete(key)
        void this.terminateKernel(kernel)
        reject(error)
      })
    })
  }

  handleStdout(kernel, chunk) {
    kernel.stdoutBuffer += kernel.stdoutDecoder.write(chunk)
    for (;;) {
      const sentinelIndex = kernel.stdoutBuffer.indexOf(SENTINEL)
      if (sentinelIndex === -1) {
        if (kernel.stdoutBuffer !== '') {
          const raw = kernel.stdoutBuffer
          kernel.stdoutBuffer = ''
          this.forwardRawStream(kernel, 'stdout', raw)
        }
        break
      }
      if (sentinelIndex > 0) {
        const raw = kernel.stdoutBuffer.slice(0, sentinelIndex)
        kernel.stdoutBuffer = kernel.stdoutBuffer.slice(sentinelIndex)
        this.forwardRawStream(kernel, 'stdout', raw)
        continue
      }
      const newline = kernel.stdoutBuffer.indexOf('\n')
      if (newline === -1) break
      const line = kernel.stdoutBuffer.slice(1, newline)
      kernel.stdoutBuffer = kernel.stdoutBuffer.slice(newline + 1)
      if (line.trim() === '') continue
      let event
      try {
        event = JSON.parse(line)
      } catch {
        this.forwardRawStream(kernel, 'stdout', line + '\n')
        continue
      }
      this.handleEvent(kernel, event)
    }
  }

  handleStderr(kernel, chunk) {
    const text = kernel.stderrDecoder.write(chunk)
    if (text === '') return
    kernel.stderrTail = (kernel.stderrTail + text).slice(-STDERR_TAIL_LIMIT)
    this.forwardRawStream(kernel, 'stderr', text)
  }

  forwardRawStream(kernel, name, text) {
    const job = kernel.current
    if (!job || job.cancelled) return
    this.appendStream(job, name, text)
  }

  handleEvent(kernel, event) {
    if (!event || typeof event !== 'object') return
    const type = event.type
    if (type === 'ready') {
      kernel.ready = true
      kernel.mode = event.mode === 'ipython' ? 'ipython' : 'plain'
      kernel.pythonVersion = typeof event.python === 'string' ? event.python : ''
      kernel.executable = typeof event.executable === 'string' ? event.executable : ''
      if (!kernel.readySettled) {
        kernel.readySettled = true
        if (kernel.readyTimer !== null) clearTimeout(kernel.readyTimer)
        kernel.readyTimer = null
        kernel.readyResolve()
      }
      return
    }
    const job = this.findJob(kernel, event.id)
    if (!job) return
    if (type === 'done') {
      if (job.cancelled && !job.settled) return
      const status = event.status === 'error' ? 'error' : 'ok'
      const count = Number.isInteger(event.execution_count) ? event.execution_count : job.executionCount
      this.finishJob(kernel, job, status, count)
      return
    }
    if (job.cancelled) return
    if (type === 'started') {
      if (Number.isInteger(event.execution_count)) job.executionCount = event.execution_count
      job.startedAt = Date.now()
      this.emitJob(job, { type: 'started', execution_count: job.executionCount })
      return
    }
    if (type === 'stream') {
      const name = event.name === 'stderr' ? 'stderr' : 'stdout'
      this.appendStream(job, name, typeof event.text === 'string' ? event.text : '')
      return
    }
    if (type === 'display_data' || type === 'execute_result') {
      const data = normalizeData(event.data)
      const metadata = normalizeMetadata(event.metadata)
      const bytes = estimateBytes(data)
      if (job.richBytes + bytes > RICH_MAX_BYTES) {
        this.warnTruncated(job, '输出超过上限，部分富输出未保存或显示。')
        return
      }
      job.richBytes += bytes
      if (type === 'execute_result') {
        const executionCount = Number.isInteger(event.execution_count) ? event.execution_count : job.executionCount
        job.outputs.push({ output_type: 'execute_result', execution_count: executionCount, data, metadata })
        this.emitJob(job, { type: 'execute_result', data, metadata, execution_count: executionCount })
      } else {
        job.outputs.push({ output_type: 'display_data', data, metadata })
        this.emitJob(job, { type: 'display_data', data, metadata })
      }
      return
    }
    if (type === 'error') {
      const output = {
        output_type: 'error',
        ename: typeof event.ename === 'string' ? event.ename : 'Error',
        evalue: typeof event.evalue === 'string' ? event.evalue : '',
        traceback: Array.isArray(event.traceback) ? event.traceback.map(String) : [],
      }
      job.outputs.push(output)
      this.emitJob(job, { type: 'error', ename: output.ename, evalue: output.evalue, traceback: output.traceback })
      return
    }
    if (type === 'clear_output') {
      job.outputs = []
      job.streamBytes = 0
      job.richBytes = 0
      this.emitJob(job, { type: 'clear_output' })
      return
    }
  }

  emitJob(job, event) {
    if (!job || job.cancelled) return
    try {
      job.onEvent(event)
    } catch { /* stream consumer already closed */ }
  }

  findJob(kernel, id) {
    if (kernel.current && (!id || kernel.current.id === id)) return kernel.current
    if (id) return kernel.queue.find((job) => job.id === id)
    return kernel.current
  }

  appendStream(job, name, text) {
    if (!text) return
    if (job.cancelled) return
    const remaining = STREAM_MAX_BYTES - job.streamBytes
    if (remaining <= 0) {
      this.warnTruncated(job, '标准输出超过上限，后续内容已截断。')
      return
    }
    let value = text
    if (value.length > remaining) {
      value = value.slice(0, remaining)
      this.warnTruncated(job, '标准输出超过上限，后续内容已截断。')
    }
    job.streamBytes += value.length
    const last = job.outputs[job.outputs.length - 1]
    if (last && last.output_type === 'stream' && last.name === name) {
      last.text += value
    } else {
      job.outputs.push({ output_type: 'stream', name, text: value })
    }
    this.emitJob(job, { type: 'stream', name, text: value })
  }

  warnTruncated(job, message) {
    if (job.truncationWarned) return
    job.truncationWarned = true
    this.emitJob(job, { type: 'warning', code: 'output/truncated', message })
  }

  pump(kernel) {
    if (kernel.current || kernel.queue.length === 0 || !kernel.alive || kernel.terminated || this.disposed) return
    while (kernel.queue.length > 0) {
      const job = kernel.queue.shift()
      if (job.cancelled) continue
      kernel.current = job
      if (kernel.idleTimer !== null) {
        clearTimeout(kernel.idleTimer)
        kernel.idleTimer = null
      }
      job.startedAt = Date.now()
      const message = JSON.stringify({ type: 'execute', id: job.id, code: job.code }) + '\n'
      try {
        kernel.child.stdin.write(message)
      } catch (error) {
        this.failJob(kernel, job, '无法向 Python 执行器发送执行请求：' + (error && error.message ? error.message : String(error)))
      }
      return
    }
  }

  finishJob(kernel, job, status, executionCount) {
    if (kernel.interruptTimer !== null) {
      clearTimeout(kernel.interruptTimer)
      kernel.interruptTimer = null
    }
    if (job.settled) {
      if (kernel.current === job) kernel.current = null
      if (typeof job.cleanupAbort === 'function') job.cleanupAbort()
      this.scheduleIdle(kernel)
      this.pump(kernel)
      return
    }
    job.settled = true
    if (typeof job.cleanupAbort === 'function') job.cleanupAbort()
    if (Number.isInteger(executionCount)) {
      kernel.executionCount = executionCount
      job.executionCount = executionCount
    }
    if (kernel.current === job) kernel.current = null
    const result = {
      status,
      executionCount: Number.isInteger(job.executionCount) ? job.executionCount : kernel.executionCount,
      outputs: job.outputs,
      durationMs: Math.max(0, Date.now() - job.startedAt),
      fatal: job.fatal === true,
      message: job.errorMessage || '',
    }
    if (!job.cancelled) job.resolve(result)
    this.scheduleIdle(kernel)
    this.pump(kernel)
  }

  failJob(kernel, job, message) {
    if (!job || job.settled) return
    job.fatal = true
    job.errorMessage = message
    if (!job.cancelled) {
      const output = { output_type: 'error', ename: 'KernelError', evalue: message, traceback: [message + '\n'] }
      job.outputs.push(output)
      this.emitJob(job, { type: 'error', ename: output.ename, evalue: output.evalue, traceback: output.traceback })
    }
    if (job.cancelled) {
      job.settled = true
      if (kernel.current === job) kernel.current = null
      if (typeof job.cleanupAbort === 'function') job.cleanupAbort()
      this.scheduleIdle(kernel)
      this.pump(kernel)
      return
    }
    this.finishJob(kernel, job, 'error', kernel.executionCount)
  }

  handleExit(kernel, code, signal, error) {
    if (kernel.exitHandled) return
    kernel.exitHandled = true
    kernel.alive = false
    kernel.exited = true
    if (kernel.idleTimer !== null) clearTimeout(kernel.idleTimer)
    if (kernel.readyTimer !== null) clearTimeout(kernel.readyTimer)
    if (kernel.interruptTimer !== null) clearTimeout(kernel.interruptTimer)
    kernel.idleTimer = null
    kernel.readyTimer = null
    kernel.interruptTimer = null
    if (this.kernels.get(kernel.key) === kernel) this.kernels.delete(kernel.key)
    const detail = (kernel.stderrTail || '').trim()
    const suffix = detail !== '' ? '：' + detail.split('\n').slice(-1)[0] : ''
    const message = error
      ? 'Python 执行器启动失败：' + (error.message || String(error))
      : 'Python 执行器已退出' + (typeof code === 'number' ? '（退出码 ' + code + '）' : signal ? '（信号 ' + signal + '）' : '') + suffix
    const current = kernel.current
    if (current) {
      if (current.settled) {
        if (kernel.current === current) kernel.current = null
        if (typeof current.cleanupAbort === 'function') current.cleanupAbort()
      } else {
        this.failJob(kernel, current, message)
      }
    }
    const queued = kernel.queue.splice(0)
    for (const job of queued) {
      if (job.settled) continue
      job.settled = true
      if (typeof job.cleanupAbort === 'function') job.cleanupAbort()
      if (!job.cancelled) job.reject(new Error(message))
    }
  }

  scheduleIdle(kernel) {
    if (kernel.terminated || kernel.current || kernel.queue.length > 0) return
    if (kernel.idleTimer !== null) clearTimeout(kernel.idleTimer)
    if (!(this.idleTimeoutMs > 0)) return
    kernel.idleTimer = setTimeout(() => {
      kernel.idleTimer = null
      if (kernel.current || kernel.queue.length > 0) return
      void this.shutdownKernel(kernel.key)
    }, this.idleTimeoutMs)
    kernel.idleTimer.unref?.()
  }

  interruptKernel(kernel) {
    if (!kernel || !kernel.alive || !kernel.current) return false
    try {
      kernel.child.stdin.write(JSON.stringify({ type: 'interrupt' }) + '\n')
    } catch {
      return false
    }
    if (process.platform !== 'win32') {
      // SIGINT wakes Python out of blocking calls such as time.sleep, while the
      // protocol message lets a pure-Python loop check interruption itself.
      try {
        if (kernel.child.pid) process.kill(-kernel.child.pid, 'SIGINT')
        else kernel.child.kill('SIGINT')
      } catch {
        try { kernel.child.kill('SIGINT') } catch { /* already gone */ }
      }
    }
    if (kernel.interruptTimer !== null) clearTimeout(kernel.interruptTimer)
    const current = kernel.current
    kernel.interruptTimer = setTimeout(() => {
      kernel.interruptTimer = null
      if (kernel.current === current && kernel.alive) {
        void this.terminateKernel(kernel)
      }
    }, this.interruptGraceMs)
    kernel.interruptTimer.unref?.()
    return true
  }

  interrupt(sessionId, notebookPath) {
    const kernel = this.kernels.get(keyOf(sessionId, notebookPath))
    if (!kernel) return false
    return this.interruptKernel(kernel)
  }

  async restart(sessionId, notebookPath) {
    const key = keyOf(sessionId, notebookPath)
    const kernel = this.kernels.get(key)
    if (kernel) {
      await this.terminateKernel(kernel)
      if (this.kernels.get(key) === kernel) this.kernels.delete(key)
    }
    return true
  }

  async shutdownKernel(key) {
    const kernel = this.kernels.get(key)
    if (!kernel) return
    await this.terminateKernel(kernel)
    if (this.kernels.get(key) === kernel) this.kernels.delete(key)
  }

  async shutdown(sessionId, notebookPath) {
    await this.shutdownKernel(keyOf(sessionId, notebookPath))
    return true
  }

  async terminateKernel(kernel) {
    if (!kernel || kernel.terminated) {
      if (kernel && kernel.exitPromise) await kernel.exitPromise
      return
    }
    kernel.terminated = true
    kernel.disposed = true
    if (kernel.idleTimer !== null) clearTimeout(kernel.idleTimer)
    if (kernel.readyTimer !== null) clearTimeout(kernel.readyTimer)
    if (kernel.interruptTimer !== null) clearTimeout(kernel.interruptTimer)
    kernel.idleTimer = null
    kernel.readyTimer = null
    kernel.interruptTimer = null
    if (!kernel.exited) {
      const exitPromise = new Promise((resolve) => {
        if (kernel.exited) resolve()
        else kernel.child.once('exit', () => resolve())
      })
      kernel.exitPromise = exitPromise
      try { kernel.child.stdin.write(JSON.stringify({ type: 'shutdown' }) + '\n') } catch { /* ignore */ }
      try {
        if (process.platform !== 'win32' && kernel.child.pid) process.kill(-kernel.child.pid, 'SIGTERM')
        else kernel.child.kill('SIGTERM')
      } catch {
        try { kernel.child.kill('SIGTERM') } catch { /* already gone */ }
      }
      await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 500))])
      if (!kernel.exited) {
        try {
          if (process.platform !== 'win32' && kernel.child.pid) process.kill(-kernel.child.pid, 'SIGKILL')
          else kernel.child.kill('SIGKILL')
        } catch {
          try { kernel.child.kill('SIGKILL') } catch { /* already gone */ }
        }
        await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 1000))])
      }
      try { kernel.child.stdin.end() } catch { /* ignore */ }
    }
  }

  async dispose() {
    if (this.disposed) return
    this.disposed = true
    const kernels = Array.from(this.kernels.values())
    this.kernels.clear()
    await Promise.allSettled(kernels.map((kernel) => this.terminateKernel(kernel)))
  }
}

export const internals = {
  SENTINEL,
  READY_TIMEOUT_MS,
  IDLE_TIMEOUT_MS,
  STREAM_MAX_BYTES,
  RICH_MAX_BYTES,
  keyOf,
}
