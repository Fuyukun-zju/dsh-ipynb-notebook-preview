import path from 'node:path'

export class NotebookError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'NotebookError'
    this.code = code
    this.status = status
  }
}

export function joinSource(source) {
  if (Array.isArray(source)) return source.join('')
  return typeof source === 'string' ? source : ''
}

function isAbsoluteNotebookPath(candidate) {
  return typeof candidate === 'string'
    && candidate.length > 0
    && !candidate.includes('\0')
    && path.isAbsolute(candidate)
    && /\.ipynb$/i.test(candidate)
}

/**
 * Resolve a Session-authorized local notebook path and verify containment in one of its roots.
 */
export async function authorizeNotebook(ctx, input, signal) {
  const sessionId = input && typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
  const notebookPath = input && typeof input.notebookPath === 'string' ? input.notebookPath.trim() : ''
  if (sessionId === '') throw new NotebookError('request/bad-session', '缺少会话身份，无法授权 Notebook 执行。', 400)
  if (!isAbsoluteNotebookPath(notebookPath)) {
    throw new NotebookError('request/bad-path', 'Notebook 路径必须是以 .ipynb 结尾的绝对路径。', 400)
  }
  const workspaceFiles = ctx.get('workspaceFiles')
  if (!workspaceFiles || typeof workspaceFiles.scopeOf !== 'function') {
    throw new NotebookError('request/unavailable', '当前 DSH 未提供工作区文件服务，无法执行 Notebook。', 503)
  }
  let scope
  try {
    scope = await workspaceFiles.scopeOf(sessionId, signal)
  } catch (error) {
    throw new NotebookError('session/invalid', '无法校验当前会话：' + cleanMessage(error), 403)
  }
  if (!scope) throw new NotebookError('session/not-found', '找不到当前会话，无法执行 Notebook。', 404)
  const localRoots = (scope.roots || []).filter((root) => root && root.host && root.host.kind === 'local')
  if (localRoots.length === 0) {
    throw new NotebookError('execution/remote-host-unsupported', '当前暂不支持在远程执行主机上运行 Notebook。', 400)
  }
  const fs = ctx.get('fs')
  let contained = false
  let normalizedPath = path.resolve(notebookPath)
  if (fs && typeof fs.resolve === 'function' && typeof fs.contains === 'function') {
    let target
    try {
      target = await fs.resolve(notebookPath, { signal })
    } catch (error) {
      throw new NotebookError('notebook/not-found', '无法解析 Notebook 路径：' + cleanMessage(error), 404)
    }
    for (const root of localRoots) {
      try {
        const rootTarget = await fs.resolve(root.rootDir, { signal })
        if (fs.contains(rootTarget, target)) {
          contained = true
          if (typeof fs.processPath === 'function') normalizedPath = fs.processPath(target)
          break
        }
      } catch { /* try next root */ }
    }
  } else {
    const resolved = path.resolve(notebookPath)
    for (const root of localRoots) {
      const rootDir = path.resolve(root.rootDir)
      const relative = path.relative(rootDir, resolved)
      if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
        contained = true
        break
      }
    }
  }
  if (!contained) {
    throw new NotebookError('notebook/outside-workspace', 'Notebook 不在当前会话的工作区范围内，拒绝执行。', 403)
  }
  return { sessionId, notebookPath: normalizedPath, roots: localRoots.map((root) => root.rootDir) }
}

function cleanMessage(error) {
  return error && typeof error.message === 'string' ? error.message : String(error)
}

function detectIndent(raw) {
  const match = /\n([ \t]+)"/.exec(raw)
  if (match && match[1].length > 0 && match[1].length <= 10) return match[1]
  return ' '
}

function serializeNotebook(notebook, format) {
  if (format.compact) {
    let compact = JSON.stringify(notebook)
    if (format.trailingNewline) compact += format.eol
    return compact
  }
  let text = JSON.stringify(notebook, null, format.indent)
  if (format.eol !== '\n') text = text.replace(/\n/g, format.eol)
  if (format.trailingNewline && !text.endsWith('\n')) text += format.eol
  return text
}

export async function readNotebookFile(ctx, notebookPath, options = {}) {
  const { signal } = options
  const fs = ctx.get('fs')
  if (!fs) throw new NotebookError('request/unavailable', '当前 DSH 未提供文件系统服务。', 503)
  let target
  try {
    target = await fs.resolve(notebookPath, { signal })
  } catch (error) {
    throw new NotebookError('notebook/not-found', '无法解析 Notebook 路径：' + cleanMessage(error), 404)
  }
  let info
  try {
    info = await fs.stat(target, signal)
  } catch (error) {
    throw new NotebookError('notebook/not-found', '无法读取 Notebook：' + cleanMessage(error), 404)
  }
  if (!info) throw new NotebookError('notebook/not-found', 'Notebook 文件不存在。', 404)
  if (info.type !== 'file') throw new NotebookError('notebook/not-file', '目标不是普通文件。', 400)
  let rawText
  try {
    rawText = await fs.readText(target, signal)
  } catch (error) {
    throw new NotebookError('notebook/read-failed', '读取 Notebook 失败：' + cleanMessage(error), 400)
  }
  let notebook
  try {
    notebook = JSON.parse(rawText)
  } catch (error) {
    throw new NotebookError('notebook/invalid', 'Notebook JSON 解析失败：' + cleanMessage(error), 400)
  }
  if (!notebook || typeof notebook !== 'object' || !Array.isArray(notebook.cells)) {
    throw new NotebookError('notebook/invalid', 'Notebook 缺少 cells 数组。', 400)
  }
  return {
    target,
    version: info.version,
    rawText,
    notebook,
    format: {
      compact: !rawText.includes('\n'),
      indent: detectIndent(rawText),
      eol: rawText.includes('\r\n') ? '\r\n' : '\n',
      trailingNewline: rawText.endsWith('\n'),
    },
  }
}

export function notebookLanguage(notebook) {
  try {
    const metadata = notebook && notebook.metadata ? notebook.metadata : {}
    if (metadata.language_info && typeof metadata.language_info.name === 'string') return metadata.language_info.name
    if (metadata.kernelspec && typeof metadata.kernelspec.language === 'string') return metadata.kernelspec.language
    if (metadata.kernelspec && typeof metadata.kernelspec.name === 'string') return metadata.kernelspec.name
  } catch { /* fall through */ }
  return ''
}

export function assertPythonNotebook(notebook) {
  const language = notebookLanguage(notebook)
  if (language !== '' && !/python/i.test(language)) {
    throw new NotebookError('notebook/notpython', '当前仅支持执行 Python 代码单元格。', 400)
  }
}

export function validateExecuteCell(notebook, request) {
  const { cellIndex, cellId, cellSource } = request
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= notebook.cells.length) {
    throw new NotebookError('notebook/cell-not-found', '找不到指定的 Notebook 单元格。', 400)
  }
  const cell = notebook.cells[cellIndex]
  if (!cell || typeof cell !== 'object') throw new NotebookError('notebook/cell-not-found', '目标单元格无效。', 400)
  if (cell.cell_type !== 'code') throw new NotebookError('notebook/not-code', '只能执行 code 类型的单元格。', 400)
  const source = joinSource(cell.source)
  if (typeof cellId === 'string' && cellId !== '' && typeof cell.id === 'string' && cell.id !== cellId) {
    throw new NotebookError('notebook/stale', 'Notebook 文件已更新，请重新加载预览后再执行。', 409)
  }
  if (typeof cellSource === 'string' && cellSource !== source) {
    throw new NotebookError('notebook/stale', '单元格内容已更新，请重新加载预览后再执行。', 409)
  }
  return { cell, source }
}

function sandboxPolicyFor(ctx, sessionId) {
  const policyService = ctx.get('sandboxPolicy')
  const sessions = ctx.get('sessions')
  if (!policyService || typeof policyService.resolve !== 'function' || !sessions || typeof sessions.get !== 'function') return undefined
  const live = sessions.get(sessionId)
  if (!live) return undefined
  try {
    return policyService.resolve({ session: live })
  } catch {
    return undefined
  }
}

/**
 * Persist one cell's outputs and execution count, guarded by the current file version.
 */
export async function saveCellOutputs(ctx, request) {
  const { notebookPath, sessionId, cellIndex, cellId, cellSource, outputs, executionCount, signal } = request
  let file
  try {
    file = await readNotebookFile(ctx, notebookPath, { signal })
    const { cell } = validateExecuteCell(file.notebook, { cellIndex, cellId, cellSource })
    if (request.expectedOutputs !== undefined || request.expectedExecutionCount !== undefined) {
      const currentOutputs = Array.isArray(cell.outputs) ? cell.outputs : []
      const expectedOutputs = Array.isArray(request.expectedOutputs) ? request.expectedOutputs : []
      const currentCount = cell.execution_count === undefined ? null : cell.execution_count
      const expectedCount = request.expectedExecutionCount === undefined ? null : request.expectedExecutionCount
      if (JSON.stringify(currentOutputs) !== JSON.stringify(expectedOutputs) || currentCount !== expectedCount) {
        return { saved: false, code: 'notebook/stale', message: '目标单元格在执行期间被外部修改，输出未保存；请刷新预览后重试。' }
      }
    }
    cell.outputs = Array.isArray(outputs) ? outputs : []
    cell.execution_count = Number.isInteger(executionCount) ? executionCount : null
    const text = serializeNotebook(file.notebook, file.format)
    const outcome = await ctx.get('fs').writeText(
      file.target,
      text,
      { kind: 'replaceIfVersion', version: file.version },
      signal,
      sandboxPolicyFor(ctx, sessionId),
    )
    return { saved: true, version: outcome.version }
  } catch (error) {
    if (error instanceof NotebookError) {
      return { saved: false, code: error.code, message: error.message }
    }
    const code = error && typeof error.code === 'string' ? error.code : ''
    if (code === 'FS_STALE_VERSION') {
      return { saved: false, code: 'notebook/stale', message: 'Notebook 文件在执行期间被修改，输出未保存；请刷新预览后重试。' }
    }
    return { saved: false, code: 'save/failed', message: '保存执行输出失败：' + cleanMessage(error) }
  }
}

export const internals = { detectIndent, serializeNotebook, sandboxPolicyFor, notebookLanguage }
