import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  findOnPath, isExecutableFile, listDirectory, readTextIfExists, runCommand, scrubbedEnv,
} from './process.js'

const PROBE_SCRIPT = [
  'import json, sys, importlib.util',
  'info = {',
  '  "executable": sys.executable,',
  '  "version": ".".join(str(part) for part in sys.version_info[:3]),',
  '  "prefix": sys.prefix,',
  '  "hasIPython": importlib.util.find_spec("IPython") is not None,',
  '  "hasMatplotlib": importlib.util.find_spec("matplotlib") is not None,',
  '  "hasJupyter": importlib.util.find_spec("jupyter_client") is not None,',
  '}',
  'print(json.dumps(info))',
].join('\n')

const PROBE_TIMEOUT_MS = 5000
const DISCOVERY_CACHE_MS = 60000
const MAX_CANDIDATES = 48
const HAS_IPYTHON_CACHE_MS = 60000

const probeCache = new Map()
const discoveryCache = new Map()

function cleanErrorMessage(error) {
  return error && typeof error.message === 'string' ? error.message : String(error)
}

export async function probeInterpreter(pythonPath, options = {}) {
  const { signal, timeoutMs = PROBE_TIMEOUT_MS, force = false } = options
  const key = path.resolve(pythonPath)
  const cached = probeCache.get(key)
  if (!force && cached && Date.now() - cached.at < HAS_IPYTHON_CACHE_MS) {
    if (cached.info) return { ok: true, info: cached.info }
    return { ok: false, error: cached.error }
  }
  if (!(await isExecutableFile(key))) {
    const error = 'not an executable file'
    probeCache.set(key, { at: Date.now(), error })
    return { ok: false, error }
  }
  const result = await runCommand(key, ['-c', PROBE_SCRIPT], {
    timeoutMs,
    maxOutputBytes: 65536,
    env: scrubbedEnv({ PYTHONIOENCODING: 'utf-8' }),
    signal,
  })
  if (result.timedOut) {
    const error = 'probe timed out'
    probeCache.set(key, { at: Date.now(), error })
    return { ok: false, error }
  }
  if (result.error) {
    const error = cleanErrorMessage(result.error)
    probeCache.set(key, { at: Date.now(), error })
    return { ok: false, error }
  }
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-1)[0] || 'probe failed'
    const error = detail
    probeCache.set(key, { at: Date.now(), error })
    return { ok: false, error }
  }
  const lines = result.stdout.trim().split('\n')
  let parsed
  try {
    parsed = JSON.parse(lines[lines.length - 1])
  } catch {
    const error = 'probe returned invalid JSON'
    probeCache.set(key, { at: Date.now(), error })
    return { ok: false, error }
  }
  if (!parsed || typeof parsed.executable !== 'string') {
    const error = 'probe returned no executable'
    probeCache.set(key, { at: Date.now(), error })
    return { ok: false, error }
  }
  const info = {
    executable: path.resolve(parsed.executable),
    version: typeof parsed.version === 'string' ? parsed.version : '',
    prefix: typeof parsed.prefix === 'string' ? parsed.prefix : '',
    hasIPython: parsed.hasIPython === true,
    hasMatplotlib: parsed.hasMatplotlib === true,
    hasJupyter: parsed.hasJupyter === true,
  }
  probeCache.set(key, { at: Date.now(), info })
  return { ok: true, info }
}

function envPythonCandidates(envDir) {
  if (!envDir) return []
  if (process.platform === 'win32') {
    return [path.join(envDir, 'Scripts', 'python.exe'), path.join(envDir, 'python.exe')]
  }
  return [path.join(envDir, 'bin', 'python'), path.join(envDir, 'bin', 'python3')]
}

async function pythonInDir(envDir) {
  for (const candidate of envPythonCandidates(envDir)) {
    if (await isExecutableFile(candidate)) return candidate
  }
  return ''
}

function baseName(target) {
  const normalized = String(target || '').replace(/[\\/]+$/, '')
  const index = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  return index === -1 ? normalized : normalized.slice(index + 1)
}

function addCandidate(list, seen, pythonPath, kind, extra = {}) {
  if (!pythonPath || typeof pythonPath !== 'string') return
  const resolved = path.resolve(pythonPath)
  if (seen.has(resolved)) return
  seen.add(resolved)
  list.push({ pythonPath: resolved, kind, ...extra })
}

function workspaceVenvDirs(notebookPath, roots) {
  const dirs = []
  const rootSet = new Set((roots || []).map((root) => path.resolve(root)))
  let current = path.dirname(path.resolve(notebookPath))
  for (let depth = 0; depth < 6; depth += 1) {
    for (const name of ['.venv', 'venv', 'env', '.env']) dirs.push(path.join(current, name))
    if (rootSet.has(current)) break
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
    if (depth >= 5) break
  }
  return dirs
}

async function gatherCandidates(request) {
  const { notebookPath, roots, customPaths, kernelspecName } = request
  const candidates = []
  const seen = new Set()
  const errors = []

  for (const raw of customPaths || []) {
    if (typeof raw !== 'string' || raw.trim() === '') continue
    if (!path.isAbsolute(raw.trim())) {
      errors.push('自定义解释器路径必须是绝对路径：' + raw.trim())
      continue
    }
    addCandidate(candidates, seen, raw.trim(), 'custom')
  }

  for (const dir of workspaceVenvDirs(notebookPath, roots)) {
    const python = await pythonInDir(dir)
    if (python) addCandidate(candidates, seen, python, 'workspace-venv', { envName: baseName(dir), envDir: dir })
  }

  if (process.env.VIRTUAL_ENV) {
    const python = await pythonInDir(process.env.VIRTUAL_ENV)
    if (python) addCandidate(candidates, seen, python, 'active', { envName: baseName(process.env.VIRTUAL_ENV), envDir: process.env.VIRTUAL_ENV })
  }
  if (process.env.CONDA_PREFIX) {
    const python = await pythonInDir(process.env.CONDA_PREFIX)
    if (python) addCandidate(candidates, seen, python, 'conda', { envName: baseName(process.env.CONDA_PREFIX), envDir: process.env.CONDA_PREFIX })
  }

  const home = os.homedir()
  const condaRoots = [
    path.join(home, '.conda', 'envs'),
    path.join(home, 'miniconda3', 'envs'),
    path.join(home, 'anaconda3', 'envs'),
    path.join(home, 'miniforge3', 'envs'),
    path.join(home, 'mambaforge', 'envs'),
    '/opt/conda/envs',
  ]
  const condaEnvs = new Map()
  for (const root of condaRoots) {
    for (const entry of await listDirectory(root)) {
      if (!entry.isDirectory()) continue
      const envDir = path.join(root, entry.name)
      condaEnvs.set(envDir, entry.name)
    }
  }
  for (const command of ['conda', 'mamba', 'micromamba']) {
    const bin = await findOnPath(process.platform === 'win32' ? [command + '.exe', command + '.bat', command] : [command])
    if (!bin) continue
    const result = await runCommand(bin, ['env', 'list', '--json'], { timeoutMs: 5000, maxOutputBytes: 262144 })
    if (result.code !== 0 || result.error) continue
    try {
      const parsed = JSON.parse(result.stdout)
      for (const envDir of Array.isArray(parsed.envs) ? parsed.envs : []) {
        if (typeof envDir === 'string' && envDir !== '') condaEnvs.set(envDir, baseName(envDir))
      }
    } catch { /* ignore malformed conda output */ }
    break
  }
  for (const [envDir, name] of condaEnvs) {
    const python = await pythonInDir(envDir)
    if (python) addCandidate(candidates, seen, python, 'conda', { envName: name, envDir })
  }

  const venvRoots = [
    path.join(home, '.virtualenvs'),
    path.join(home, '.local', 'share', 'virtualenvs'),
  ]
  for (const root of venvRoots) {
    for (const entry of await listDirectory(root)) {
      if (!entry.isDirectory()) continue
      const envDir = path.join(root, entry.name)
      const python = await pythonInDir(envDir)
      if (python) addCandidate(candidates, seen, python, 'venv', { envName: entry.name, envDir })
    }
  }
  for (const entry of await listDirectory(path.join(home, '.pyenv', 'versions'))) {
    if (!entry.isDirectory()) continue
    const envDir = path.join(home, '.pyenv', 'versions', entry.name)
    const python = await pythonInDir(envDir)
    if (python) addCandidate(candidates, seen, python, 'venv', { envName: 'pyenv: ' + entry.name, envDir })
  }

  const pathNames = process.platform === 'win32'
    ? ['python.exe', 'python3.exe']
    : ['python3', 'python']
  const pathDirs = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  for (const dir of pathDirs) {
    for (const name of pathNames) {
      const candidate = path.join(dir, name)
      if (await isExecutableFile(candidate)) addCandidate(candidates, seen, candidate, 'system', { envName: 'system' })
    }
  }
  if (process.platform === 'win32') {
    const pyLauncher = await findOnPath(['py.exe', 'py'])
    if (pyLauncher) {
      const listed = await runCommand(pyLauncher, ['-0p'], { timeoutMs: 3000, maxOutputBytes: 32768 })
      if (listed.code === 0) {
        for (const line of listed.stdout.split(/\r?\n/)) {
          const match = /^\s*-?\S*\s+(.+)$/.exec(line)
          if (match && /[\\/]/.test(match[1])) addCandidate(candidates, seen, match[1].trim(), 'system', { envName: 'py launcher' })
        }
      }
    }
  }

  const kernelspecRoots = [
    path.join(home, '.local', 'share', 'jupyter', 'kernels'),
    '/usr/local/share/jupyter/kernels',
    '/usr/share/jupyter/kernels',
  ]
  for (const extra of String(process.env.JUPYTER_PATH || '').split(path.delimiter).filter(Boolean)) {
    kernelspecRoots.push(path.join(extra, 'kernels'))
  }
  for (const prefix of new Set([
    process.env.CONDA_PREFIX, process.env.VIRTUAL_ENV, path.dirname(path.dirname(process.execPath)), '/usr/local', '/usr',
  ].filter(Boolean))) {
    kernelspecRoots.push(path.join(prefix, 'share', 'jupyter', 'kernels'))
  }
  const seenKernelRoots = new Set()
  for (const kernelRoot of kernelspecRoots) {
    const normalizedRoot = path.resolve(kernelRoot)
    if (seenKernelRoots.has(normalizedRoot)) continue
    seenKernelRoots.add(normalizedRoot)
    for (const entry of await listDirectory(normalizedRoot)) {
      if (!entry.isDirectory()) continue
      const kernelJsonPath = path.join(normalizedRoot, entry.name, 'kernel.json')
      const raw = await readTextIfExists(kernelJsonPath)
      if (!raw) continue
      let spec
      try { spec = JSON.parse(raw) } catch { continue }
      if (!spec || !Array.isArray(spec.argv) || spec.argv.length === 0) continue
      const argv = spec.argv.filter((item) => typeof item === 'string')
      const pythonArg = argv.find((item) => /python(?:\.exe)?$/i.test(baseName(item))) || ''
      if (!pythonArg || !path.isAbsolute(pythonArg)) continue
      const displayName = typeof spec.display_name === 'string' && spec.display_name !== '' ? spec.display_name : entry.name
      addCandidate(candidates, seen, pythonArg, 'kernelspec', { envName: displayName, kernelspecName: entry.name })
    }
  }

  return { candidates: candidates.slice(0, MAX_CANDIDATES), errors, kernelspecName }
}

async function probeAll(candidates, errors, signal) {
  const results = new Array(candidates.length)
  let next = 0
  const worker = async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= candidates.length) return
      const candidate = candidates[index]
      const probe = await probeInterpreter(candidate.pythonPath, { signal })
      if (!probe.ok) {
        if (candidate.kind === 'custom') errors.push('无法使用 ' + candidate.pythonPath + '：' + probe.error)
        results[index] = null
        continue
      }
      results[index] = { candidate, info: probe.info }
    }
  }
  const workers = []
  for (let i = 0; i < Math.min(4, candidates.length); i += 1) workers.push(worker())
  await Promise.all(workers)
  return results.filter(Boolean)
}

const KIND_PRIORITY = { 'workspace-venv': 0, active: 1, conda: 2, kernelspec: 3, venv: 4, system: 5, custom: 6 }

export function labelForEnvironment(candidate, info) {
  const version = info.version ? 'Python ' + info.version : 'Python'
  const suffix = candidate.kind === 'workspace-venv'
    ? (candidate.envName || '.venv') + ' (workspace)'
    : candidate.kind === 'conda'
      ? 'conda: ' + (candidate.envName || 'base')
      : candidate.kind === 'active'
        ? '当前环境: ' + (candidate.envName || 'venv')
        : candidate.kind === 'kernelspec'
          ? (candidate.envName || 'kernelspec')
          : candidate.kind === 'custom'
            ? '自定义'
            : candidate.kind === 'venv'
              ? (candidate.envName || 'venv')
              : 'system'
  return version + ' · ' + suffix
}

function cacheKey(request) {
  return [request.notebookPath, (request.roots || []).join('|'), (request.customPaths || []).join('|'), request.kernelspecName || ''].join('\0')
}

export async function discoverEnvironments(request) {
  const { signal } = request
  const key = cacheKey(request)
  const cached = discoveryCache.get(key)
  if (cached && Date.now() - cached.at < DISCOVERY_CACHE_MS) return cached.value
  const gathered = await gatherCandidates(request)
  const errors = gathered.errors.slice()
  const probed = await probeAll(gathered.candidates, errors, signal)
  const byExecutable = new Map()
  for (const item of probed) {
    const existing = byExecutable.get(item.info.executable)
    const rank = KIND_PRIORITY[item.candidate.kind] ?? 99
    if (!existing || rank < existing.rank) {
      byExecutable.set(item.info.executable, {
        item: { candidate: item.candidate, info: item.info },
        rank,
      })
    } else if (item.candidate.kernelspecName && !existing.item.candidate.kernelspecName) {
      existing.item.candidate.kernelspecName = item.candidate.kernelspecName
    }
  }
  const environments = Array.from(byExecutable.values())
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank
      return a.item.info.executable.localeCompare(b.item.info.executable)
    })
    .map(({ item }) => ({
      pythonPath: item.info.executable,
      label: labelForEnvironment(item.candidate, item.info),
      kind: item.candidate.kind,
      version: item.info.version,
      prefix: item.info.prefix,
      hasIPython: item.info.hasIPython,
      hasMatplotlib: item.info.hasMatplotlib,
      hasJupyter: item.info.hasJupyter,
      kernelspecName: item.candidate.kernelspecName || undefined,
    }))
  const matchingKernelspec = gathered.kernelspecName
    ? environments.find((env) => env.kernelspecName === gathered.kernelspecName)
    : undefined
  const recommended = environments.find((env) => env.kind === 'workspace-venv')
    || matchingKernelspec
    || environments.find((env) => env.kind === 'active')
    || environments.find((env) => env.kind === 'conda')
    || environments.find((env) => env.kind === 'system')
    || environments[0]
  if (environments.length === 0 && errors.length === 0) {
    errors.push('未找到可用的 Python 解释器，请检查 PATH 或添加自定义解释器路径。')
  }
  const value = {
    environments,
    recommendedEnvironmentPath: recommended ? recommended.pythonPath : '',
    errors,
  }
  discoveryCache.set(key, { at: Date.now(), value })
  if (discoveryCache.size > 32) {
    const oldest = discoveryCache.keys().next().value
    discoveryCache.delete(oldest)
  }
  return value
}

export function clearEnvironmentCaches() {
  discoveryCache.clear()
  probeCache.clear()
}

export const internals = {
  PROBE_SCRIPT,
  gatherCandidates,
  envPythonCandidates,
  workspaceVenvDirs,
  labelForEnvironment,
}
