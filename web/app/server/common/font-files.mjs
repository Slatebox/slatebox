// The canvas's own font files (public/fonts, listed in fonts.css and lib/<family>.css), as the server's drawings read them:
// the infographic exports embed them (infographics/export.mjs) and the server's pictures draw words with
// them (note-fonts.mjs). Nothing is fetched.
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/** The folder holding public/fonts: settings first, then the Meteor bundle's web folder, then the source tree. */
export function fontsDirCandidates({ setting = null, cwd = process.cwd(), serverDir = globalThis.__meteor_bootstrap__?.serverDir } = {}) {
  const out = []
  if (setting) out.push(resolve(setting))
  if (serverDir) out.push(resolve(serverDir, '..', 'web.browser', 'app', 'fonts'))
  out.push(resolve(cwd, '..', 'web.browser', 'app', 'fonts'))
  for (let dir = cwd; ; dir = dirname(dir)) {
    out.push(join(dir, 'public', 'fonts'), join(dir, 'web', 'app', 'public', 'fonts'))
    if (dirname(dir) === dir) break
  }
  return out
}
export function findFontsDir(options) {
  return fontsDirCandidates(options).find((dir) => existsSync(join(dir, 'fonts.css'))) || null
}

const parseRanges = (text) => String(text || '').split(',').map((part) => part.trim().replace(/^U\+/i, '')).filter(Boolean).map((part) => {
  const [a, b] = part.split('-')
  const lo = parseInt(a, 16)
  return [lo, b ? parseInt(b, 16) : lo]
}).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))

/** The @font-face rules of a stylesheet, `file` as it is written there: [{ family, style, min, max, file, ranges }]. */
export function parseFontFaces(css) {
  const faces = []
  for (const block of String(css || '').match(/@font-face\s*\{[^}]*\}/g) || []) {
    const prop = (name) => block.match(new RegExp(`${name}\\s*:\\s*([^;}]+)`))?.[1]?.trim() || ''
    const family = prop('font-family').replace(/^['"]|['"]$/g, '')
    const file = prop('src').match(/url\(['"]?([^'")]+)['"]?\)/)?.[1] || ''
    if (!family || !file || !/\.woff2$/.test(file) || file.includes('..') || file.startsWith('/')) continue
    const [min, max = min] = prop('font-weight').split(/\s+/).map(Number)
    faces.push({ family, style: prop('font-style') === 'italic' ? 'italic' : 'normal', min: min || 400, max: max || min || 400, file, ranges: parseRanges(prop('unicode-range')) })
  }
  return faces
}

/** Whether a face's file holds a character. */
export const covers = (face, code) => !face.ranges.length || face.ranges.some(([a, b]) => code >= a && code <= b)

/**
 * The face file for a used font: same family and style, the weight inside its range (or the
 * nearest), the file whose ranges hold most of the characters. → { face, missing } | null
 */
export function pickFace(faces, used) {
  const same = faces.filter((face) => face.family === used.family && face.style === used.style)
  const pool = same.length ? same : faces.filter((face) => face.family === used.family)
  if (!pool.length) return null
  const distance = (face) => (used.weight >= face.min && used.weight <= face.max ? 0 : Math.min(Math.abs(used.weight - face.min), Math.abs(used.weight - face.max)))
  const best = Math.min(...pool.map(distance))
  const near = pool.filter((face) => distance(face) === best)
  const codes = [...String(used.characters || '')].map((ch) => ch.codePointAt(0))
  const score = (face) => codes.filter((code) => covers(face, code)).length
  const face = near.reduce((a, b) => (score(b) > score(a) ? b : a))
  const missing = codes.filter((code) => !covers(face, code)).map((code) => String.fromCodePoint(code)).join('')
  return { face, missing }
}
