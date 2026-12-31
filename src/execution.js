/* Client-side execution helpers. Injected into the client factory by scripts/build.mjs. */
var executionTools = (function () {
  var ENV_KEY_PREFIX = 'dsh-ipynb-preview:environment:'
  var CUSTOM_ENVS_KEY = 'dsh-ipynb-preview:custom-environments'
  var PERSIST_KEY = 'dsh-ipynb-preview:persist-outputs'
  var CONFIRMED_KEY = 'dsh-ipynb-preview:run-confirmed'
  var API_PREFIX = 'api/ipynb-preview/'

  function storageGet(key) {
    try {
      if (typeof localStorage === 'undefined') return null
      return localStorage.getItem(key)
    } catch (err) {
      return null
    }
  }

  function storageSet(key, value) {
    try {
      if (typeof localStorage === 'undefined') return
      if (value === null || value === undefined) localStorage.removeItem(key)
      else localStorage.setItem(key, String(value))
    } catch (err) { /* storage may be unavailable */ }
  }

  function parseSessionAddress(address) {
    var prefix = 'dsh-resource://file/'
    if (typeof address !== 'string' || address.indexOf(prefix) !== 0) return null
    var end = address.search(/[?#]/)
    var body = address.slice(prefix.length, end === -1 ? undefined : end)
    var parts = body.split('/')
    if (parts[0] !== 'session') return null
    var rest = parts.slice(1)
    var id = rest[0]
    var segments = rest.slice(1)
    if (!id || segments.length === 0) return null
    var hostId
    if (end !== -1 && address[end] === '?') {
      var hash = address.indexOf('#', end + 1)
      var query = address.slice(end + 1, hash === -1 ? undefined : hash)
      var pairs = query.split('&')
      for (var i = 0; i < pairs.length; i += 1) {
        if (pairs[i].indexOf('host=') !== 0) continue
        try {
          var decodedHost = decodeURIComponent(pairs[i].slice(5))
          if (decodedHost !== '') hostId = decodedHost
        } catch (err) { /* invalid host encoding */ }
      }
    }
    try {
      return {
        sessionId: decodeURIComponent(id),
        path: segments.map(decodeURIComponent).join('/'),
        hostId: hostId,
      }
    } catch (err) {
      return null
    }
  }

  function resolveApiUrl(pathname, baseUri) {
    var base = baseUri
    if (!base && typeof document !== 'undefined' && typeof document.baseURI === 'string') base = document.baseURI
    if (!base) base = 'http://localhost/'
    var relative = String(pathname).replace(/^\/+/, '')
    return new URL(relative, base).href
  }

  function getFetch() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.__DSH_TRANSPORT__ && typeof globalThis.__DSH_TRANSPORT__.fetch === 'function') {
        return globalThis.__DSH_TRANSPORT__.fetch
      }
    } catch (err) { /* ignore */ }
    if (typeof fetch === 'function') return fetch
    return null
  }

  async function parseErrorResponse(response) {
    var text = ''
    try { text = await response.text() } catch (err) { /* ignore */ }
    var data = null
    try { data = text ? JSON.parse(text) : null } catch (err) { /* ignore */ }
    var message = data && data.error && typeof data.error.message === 'string'
      ? data.error.message
      : '请求失败（HTTP ' + response.status + '）'
    var error = new Error(message)
    error.name = 'ApiError'
    error.status = response.status
    if (data && data.error && typeof data.error.code === 'string') error.code = data.error.code
    return error
  }

  async function requestJson(url, init) {
    var send = getFetch()
    if (!send) throw new Error('当前页面不支持网络请求')
    var response = await send(url, init)
    if (!response.ok) throw await parseErrorResponse(response)
    var text = await response.text()
    if (!text) return null
    try {
      return JSON.parse(text)
    } catch (err) {
      return null
    }
  }

  async function fetchEnvironments(options) {
    var send = getFetch()
    if (!send) throw new Error('当前页面不支持网络请求')
    var url = new URL(resolveApiUrl(API_PREFIX + 'environments', options.baseUri))
    url.searchParams.set('sessionId', options.sessionId)
    url.searchParams.set('notebookPath', options.notebookPath)
    if (options.refresh) url.searchParams.set('refresh', '1')
    var customPaths = Array.isArray(options.customPaths) ? options.customPaths : []
    for (var i = 0; i < customPaths.length; i += 1) {
      if (typeof customPaths[i] === 'string' && customPaths[i] !== '') url.searchParams.append('customPath', customPaths[i])
    }
    var response = await send(url.href, { method: 'GET', signal: options.signal })
    if (!response.ok) throw await parseErrorResponse(response)
    return response.json()
  }

  async function readNdjsonResponse(response, onEvent) {
    var lastDone = null
    var handleLine = function (line) {
      var trimmed = String(line).trim()
      if (trimmed === '') return
      var event
      try { event = JSON.parse(trimmed) } catch (err) { return }
      if (!event || typeof event !== 'object') return
      if (typeof onEvent === 'function') {
        try { onEvent(event) } catch (err) { /* UI handler error must not stop reading */ }
      }
      if (event.type === 'done') lastDone = event
    }
    if (!response.body || typeof response.body.getReader !== 'function') {
      var text = await response.text()
      var lines = text.split('\n')
      for (var i = 0; i < lines.length; i += 1) handleLine(lines[i])
      return lastDone
    }
    var reader = response.body.getReader()
    var decoder = new TextDecoder()
    var buffer = ''
    for (;;) {
      var chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      var newline = buffer.indexOf('\n')
      while (newline !== -1) {
        var line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        handleLine(line)
        newline = buffer.indexOf('\n')
      }
    }
    buffer += decoder.decode()
    if (buffer !== '') handleLine(buffer)
    return lastDone
  }

  async function executeCell(options) {
    var send = getFetch()
    if (!send) throw new Error('当前页面不支持网络请求')
    var payload = {
      sessionId: options.sessionId,
      notebookPath: options.notebookPath,
      environmentPath: options.environmentPath,
      cellIndex: options.cellIndex,
      cellSource: options.cellSource,
      persist: options.persist !== false,
    }
    if (typeof options.cellId === 'string' && options.cellId !== '') payload.cellId = options.cellId
    var response = await send(resolveApiUrl(API_PREFIX + 'execute', options.baseUri), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: options.signal,
    })
    if (!response.ok) throw await parseErrorResponse(response)
    return readNdjsonResponse(response, options.onEvent)
  }

  async function interruptCell(options) {
    return requestJson(resolveApiUrl(API_PREFIX + 'interrupt', options.baseUri), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: options.sessionId, notebookPath: options.notebookPath }),
      signal: options.signal,
    })
  }

  async function restartKernel(options) {
    var payload = { sessionId: options.sessionId, notebookPath: options.notebookPath }
    if (typeof options.environmentPath === 'string' && options.environmentPath !== '') payload.environmentPath = options.environmentPath
    return requestJson(resolveApiUrl(API_PREFIX + 'restart', options.baseUri), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: options.signal,
    })
  }

  async function shutdownKernel(options) {
    return requestJson(resolveApiUrl(API_PREFIX + 'shutdown', options.baseUri), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: options.sessionId, notebookPath: options.notebookPath }),
      signal: options.signal,
    })
  }

  function loadCustomEnvironments() {
    var raw = storageGet(CUSTOM_ENVS_KEY)
    if (!raw) return []
    try {
      var parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.filter(function (item) { return typeof item === 'string' && item !== '' })
    } catch (err) {
      return []
    }
  }

  function saveCustomEnvironments(list) {
    var unique = []
    var seen = {}
    for (var i = 0; i < (list || []).length; i += 1) {
      var item = typeof list[i] === 'string' ? list[i].trim() : ''
      if (item === '' || seen[item]) continue
      seen[item] = true
      unique.push(item)
    }
    storageSet(CUSTOM_ENVS_KEY, JSON.stringify(unique))
    return unique
  }

  function getSelectedEnvironment(notebookPath) {
    return storageGet(ENV_KEY_PREFIX + notebookPath) || ''
  }

  function setSelectedEnvironment(notebookPath, pythonPath) {
    storageSet(ENV_KEY_PREFIX + notebookPath, pythonPath)
  }

  function getPersistOutputs() {
    var raw = storageGet(PERSIST_KEY)
    return raw !== '0' && raw !== 'false'
  }

  function setPersistOutputs(enabled) {
    storageSet(PERSIST_KEY, enabled ? '1' : '0')
  }

  function isRunConfirmed() {
    return storageGet(CONFIRMED_KEY) === '1'
  }

  function setRunConfirmed() {
    storageSet(CONFIRMED_KEY, '1')
  }

  function normalizeData(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    var normalized = {}
    Object.keys(data).forEach(function (mime) {
      var value = data[mime]
      if (typeof value === 'string' || (value !== null && typeof value === 'object')) normalized[mime] = value
    })
    return normalized
  }

  function applyOutputEvent(outputs, event) {
    var list = Array.isArray(outputs) ? outputs.slice() : []
    if (!event || typeof event !== 'object') return list
    if (event.type === 'clear_output') return []
    if (event.type === 'stream') {
      var name = event.name === 'stderr' ? 'stderr' : 'stdout'
      var text = typeof event.text === 'string' ? event.text : ''
      if (text === '') return list
      var last = list[list.length - 1]
      if (last && last.output_type === 'stream' && last.name === name) {
        list[list.length - 1] = { output_type: 'stream', name: name, text: (last.text || '') + text }
      } else {
        list.push({ output_type: 'stream', name: name, text: text })
      }
      return list
    }
    if (event.type === 'display_data') {
      list.push({ output_type: 'display_data', data: normalizeData(event.data), metadata: event.metadata && typeof event.metadata === 'object' ? event.metadata : {} })
      return list
    }
    if (event.type === 'execute_result') {
      list.push({
        output_type: 'execute_result',
        execution_count: Number.isInteger(event.execution_count) ? event.execution_count : null,
        data: normalizeData(event.data),
        metadata: event.metadata && typeof event.metadata === 'object' ? event.metadata : {},
      })
      return list
    }
    if (event.type === 'error') {
      list.push({
        output_type: 'error',
        ename: typeof event.ename === 'string' ? event.ename : 'Error',
        evalue: typeof event.evalue === 'string' ? event.evalue : '',
        traceback: Array.isArray(event.traceback) ? event.traceback.map(String) : [],
      })
      return list
    }
    return list
  }

  return {
    STORAGE_KEYS: { ENV_KEY_PREFIX: ENV_KEY_PREFIX, CUSTOM_ENVS_KEY: CUSTOM_ENVS_KEY, PERSIST_KEY: PERSIST_KEY, CONFIRMED_KEY: CONFIRMED_KEY },
    parseSessionAddress: parseSessionAddress,
    resolveApiUrl: resolveApiUrl,
    fetchEnvironments: fetchEnvironments,
    executeCell: executeCell,
    interruptCell: interruptCell,
    restartKernel: restartKernel,
    shutdownKernel: shutdownKernel,
    loadCustomEnvironments: loadCustomEnvironments,
    saveCustomEnvironments: saveCustomEnvironments,
    getSelectedEnvironment: getSelectedEnvironment,
    setSelectedEnvironment: setSelectedEnvironment,
    getPersistOutputs: getPersistOutputs,
    setPersistOutputs: setPersistOutputs,
    isRunConfirmed: isRunConfirmed,
    setRunConfirmed: setRunConfirmed,
    applyOutputEvent: applyOutputEvent,
    normalizeData: normalizeData,
    readNdjsonResponse: readNdjsonResponse,
  }
})()
