// Comprueba que todas las claves usadas con t('…') existen en el diccionario (también las que se forman con prefijo).
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p] })
const files = walk('src').filter(f => /\.tsx?$/.test(f))
const dict = readFileSync('src/lib/i18n.ts', 'utf8')
const keys = new Set([...dict.matchAll(/^\s+'?([\w.]+)'?: \[/gm)].map(m => m[1]))
const missing = new Set()
for (const f of files) {
  const src = readFileSync(f, 'utf8')
  for (const m of src.matchAll(/\bt\('([\w.]+)'(\s*\+)?/g)) {
    const ok = m[2] ? [...keys].some(k => k.startsWith(m[1])) : keys.has(m[1])
    if (!ok) missing.add(`${m[1]} (${f})`)
  }
}
const bad = [...dict.matchAll(/^\s+'?([\w.]+)'?: \[(.*)\],$/gm)].filter(m => (m[2].match(/', '|', "|", '/g) || []).length !== 2).map(m => m[1])
if (missing.size || bad.length) { console.error('Faltan claves:', [...missing], '\nNo tienen 3 idiomas:', bad); process.exit(1) }
console.log(`i18n OK: ${keys.size} claves en 3 idiomas`)
