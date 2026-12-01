/**
 * One-off: rasterise the home page's Selected work line art to WebP.
 *
 * The SVGs in public/images/assets/svg are traced outlines of 150–220KB each. Drawn inline
 * and moved on scroll they cost a repaint per frame; as images they are composited once.
 * Each is filled with PALETTE.paper (the beige it is drawn in on the night) (read from lib/palette.ts so the two never drift)
 * and exported at 2x its largest display size (a 2560×1440 viewport, see NinaroHome).
 *
 *   node scripts/rasterise-art.mjs
 */
import { readFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const require = createRequire(path.join(root, 'package.json'))
const sharp = require('sharp')

const palette = readFileSync(path.join(root, 'lib/palette.ts'), 'utf8')
const TINT = palette.match(/\bpaper:\s*'(#[0-9A-Fa-f]{6})'/)?.[1]
if (!TINT) throw new Error('PIGMENT.paper not found in lib/palette.ts')

/* Largest display size at 2560×1440, doubled. `width` or `height` sets the long side. */
const ART = [
  { name: 'dragon', width: 2048 }, // 40vw
  { name: 'bull', width: 3150 }, // 61.5vw
  { name: 'sword', height: 2592 }, // 90% of a 1440px band
]

const outDir = path.join(root, 'public/images/assets/art')
mkdirSync(outDir, { recursive: true })

for (const { name, width, height } of ART) {
  const src = readFileSync(path.join(root, `public/images/assets/svg/${name}.svg`), 'utf8')
  // The paths carry no fill (black by default): give every path the tint.
  const svg = src.replace(/\sfill="[^"]*"/g, '').replace(/<path\b/g, `<path fill="${TINT}"`)
  const vb = svg.match(/viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number)
  const scale = width ? width / vb[2] : height / vb[3]
  const out = path.join(outDir, `${name}.webp`)
  const info = await sharp(Buffer.from(svg), { density: 72 * scale })
    .resize(width ? { width } : { height })
    .webp({ quality: 90, alphaQuality: 100, effort: 6 })
    .toFile(out)
  console.log(`${name}.webp  ${info.width}×${info.height}  ${(info.size / 1024).toFixed(0)}KB`)
}
