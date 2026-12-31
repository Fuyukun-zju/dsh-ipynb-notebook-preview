import { spawn } from 'node:child_process'
import fs from 'node:fs'

const SENSITIVE_ENV = /KEY|PASSWORD|SECRET|TOKEN/i

/** Build a child environment without credential-shaped or harness-owned variables. */
export function scrubbedEnv(extra) {
  const env = {}
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    if (SENSITIVE_ENV.test(name) || name.toUpperCase().startsWith('DSH_')) continue
    env[name] = value
  }
  if (extra && typeof extra === 'object') {
    for (const [name, value] of Object.entries(extra)) {
      if (value !== undefined && value !== null) env[name] = String(value)
    }
  }
  return env
}

/** Run one bounded command without a shell and collect its output. */
export function runCommand(command, args, options = {}) {
  const { cwd, env, timeoutMs = 5000, maxOutputBytes = 65536, signal } = options
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false
    let aborted = false
    let child
    let timer = null
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimeout(timer)
      if (signal && onAbort) signal.removeEventListener('abort', onAbort)
      resolve(result)
    }
    const kill = () => {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }
    const onAbort = () => {
      aborted = true
      kill()
    }
    try {
      child = spawn(command, args, {
        cwd,
        env: env || scrubbedEnv(),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      resolve({ code: null, signal: null, stdout: '', stderr: '', timedOut: false, aborted: false, error })
      return
    }
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true
        kill()
      }, timeoutMs)
    }
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    child.stdout.on('data', (chunk) => {
      if (stdout.length >= maxOutputBytes) return
      stdout += chunk.toString('utf8').slice(0, maxOutputBytes - stdout.length)
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length >= maxOutputBytes) return
      stderr += chunk.toString('utf8').slice(0, maxOutputBytes - stderr.length)
    })
    child.on('error', (error) => {
      finish({ code: null, signal: null, stdout, stderr, timedOut, aborted, error })
    })
    child.on('close', (code, sig) => {
      finish({ code, signal: sig, stdout, stderr, timedOut, aborted })
    })
  })
}

/** Whether a path is a regular executable file. */
export async function isExecutableFile(candidate) {
  if (typeof candidate !== 'string' || candidate === '') return false
  try {
    const info = await fs.promises.stat(candidate)
    if (!info.isFile()) return false
    if (process.platform !== 'win32') await fs.promises.access(candidate, fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** Resolve an executable name on PATH without invoking a shell. */
export async function findOnPath(names, env = process.env) {
  const pathValue = env.PATH || env.Path || ''
  const dirs = pathValue.split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = dir.replace(/[\\/]+$/, '') + (process.platform === 'win32' ? '\\' : '/') + name
      if (await isExecutableFile(candidate)) return candidate
    }
  }
  return ''
}

export async function listDirectory(dir) {
  try {
    return await fs.promises.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

export async function readTextIfExists(file) {
  try {
    return await fs.promises.readFile(file, 'utf8')
  } catch {
    return ''
  }
}
