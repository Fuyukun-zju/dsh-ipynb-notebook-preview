import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcPath = path.join(root, 'src', 'client.js')
const execPath = path.join(root, 'src', 'execution.js')
const katexPath = process.env.KATEX_JS || path.join(root, 'vendor', 'katex.min.js')
const outPath = path.join(root, 'lib', 'client.js')
const hostSrc = path.join(root, 'src', 'host')
const hostOut = path.join(root, 'lib', 'host')
const runnerSrc = path.join(root, 'src', 'kernel', 'runner.py')
const runnerOut = path.join(root, 'lib', 'kernel', 'runner.py')
const hostEntryOut = path.join(root, 'lib', 'index.js')

let src = fs.readFileSync(srcPath, 'utf8')
const execution = fs.readFileSync(execPath, 'utf8')
const katex = fs.readFileSync(katexPath, 'utf8')
const execMarker = '/*__EXECUTION_TOOLS__*/'
const marker = '/*__KATEX_JS__*/'
if (!src.includes(execMarker)) throw new Error('src/client.js is missing the execution marker ' + execMarker)
if (!src.includes(marker)) throw new Error('src/client.js is missing the KaTeX marker ' + marker)
if (execution.includes(execMarker)) throw new Error('unexpected marker inside src/execution.js')
if (katex.includes(marker)) throw new Error('unexpected marker inside katex.min.js')

src = src.replace(execMarker, () => execution)
const out = src.replace(marker, () => katex)
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, out, 'utf8')

fs.rmSync(hostOut, { recursive: true, force: true })
fs.mkdirSync(hostOut, { recursive: true })
for (const entry of fs.readdirSync(hostSrc, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.js')) continue
  fs.copyFileSync(path.join(hostSrc, entry.name), path.join(hostOut, entry.name))
}
fs.rmSync(path.join(root, 'lib', 'kernel'), { recursive: true, force: true })
fs.mkdirSync(path.dirname(runnerOut), { recursive: true })
fs.copyFileSync(runnerSrc, runnerOut)
fs.writeFileSync(hostEntryOut, "export * from './host/index.js'\n", 'utf8')

console.log(`built ${path.relative(root, outPath)} (${out.length} bytes), host, and runner`)
