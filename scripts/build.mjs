import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcPath = path.join(root, 'src', 'client.js')
const htmlPath = path.join(root, 'src', 'html.js')
const katexPath = process.env.KATEX_JS || path.join(root, 'vendor', 'katex.min.js')
const outPath = path.join(root, 'lib', 'client.js')

let src = fs.readFileSync(srcPath, 'utf8')
const html = fs.readFileSync(htmlPath, 'utf8')
const katex = fs.readFileSync(katexPath, 'utf8')
const htmlMarker = '/*__HTML_TOOLS__*/'
const marker = '/*__KATEX_JS__*/'
if (!src.includes(htmlMarker)) throw new Error('src/client.js is missing the HTML marker ' + htmlMarker)
if (!src.includes(marker)) throw new Error('src/client.js is missing the KaTeX marker ' + marker)
if (html.includes(htmlMarker)) throw new Error('unexpected marker inside src/html.js')
if (katex.includes(marker)) throw new Error('unexpected marker inside katex.min.js')

src = src.replace(htmlMarker, () => html)
const out = src.replace(marker, () => katex)
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, out, 'utf8')
console.log(`built ${path.relative(root, outPath)} (${out.length} bytes)`)
