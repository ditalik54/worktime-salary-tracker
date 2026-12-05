// Android packaging (aapt) silently un-gzips assets whose name ends in ".gz" and drops the
// extension, so the WebView would get 404 for them. PGlite's btree_gist extension bundle is
// such a file: give every .gz asset another extension and update the references to it.
import fs from 'node:fs'
import path from 'node:path'

const dir = path.resolve(process.argv[2] ?? 'dist-android', 'assets')
const renamed = []
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith('.gz')) continue
  const to = f.replace(/\.gz$/, '.gzbin')
  fs.renameSync(path.join(dir, f), path.join(dir, to))
  renamed.push([f, to])
}
if (renamed.length) {
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js')) continue
    const p = path.join(dir, f)
    let s = fs.readFileSync(p, 'utf8')
    let changed = false
    for (const [from, to] of renamed) {
      if (s.includes(from)) {
        s = s.split(from).join(to)
        changed = true
      }
    }
    if (changed) fs.writeFileSync(p, s)
  }
}
console.log(renamed.length ? `renamed for Android: ${renamed.map(([a, b]) => `${a} -> ${b}`).join(', ')}` : 'no .gz assets')
