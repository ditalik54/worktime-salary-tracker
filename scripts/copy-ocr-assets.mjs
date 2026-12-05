// Copies the text-recognition engine (tesseract.js worker + WASM core) and the
// English / Swedish / Ukrainian language data into public/ocr, so the site serves
// them itself: screenshots are read in the browser, nothing goes to a third-party CDN.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = join(root, 'node_modules')
const out = join(root, 'public', 'ocr')
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].map((n) => [`tesseract.js-core/${n}.wasm.js`, `core/${n}.wasm.js`]),
  ...['eng', 'swe', 'ukr'].map((l) => [`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `lang/${l}.traineddata.gz`]),
]
export function copyOcrAssets() {
  for (const [from, to] of files) {
    const dst = join(out, to)
    if (existsSync(dst)) continue
    mkdirSync(dirname(dst), { recursive: true })
    copyFileSync(join(nm, from), dst)
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) copyOcrAssets()
