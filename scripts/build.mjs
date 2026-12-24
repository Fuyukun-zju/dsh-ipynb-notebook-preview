import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcPath = path.join(root, 'src', 'client.js')
const katexPath = process.env.KATEX_JS || path.join(root, 'vendor', 'katex.min.js')
const outPath = path.join(root, 'lib', 'client.js')

const src = fs.readFileSync(srcPath, 'utf8')
const katex = fs.readFileSync(katexPath, 'utf8')
const marker = '/*__KATEX_JS__*/'
if (!src.includes(marker)) throw new Error('src/client.js is missing the KaTeX marker ' + marker)
if (katex.includes(marker)) throw new Error('unexpected marker inside katex.min.js')

const out = src.replace(marker, () => katex)
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, out, 'utf8')
console.log(`built ${path.relative(root, outPath)} (${out.length} bytes)`)
