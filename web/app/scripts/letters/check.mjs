// Whether a server image draws every script it should, in pictures and PDFs (docs/export.md). It runs at the end
// of an image's build, where its first drawing also writes the font list the renderer reads from then on (its
// fontconfig is newer than the system's, and without a list of its own it reads every font again for each
// picture: some 55 ms). On a built image:
//
//   docker run --rm --network none --entrypoint node IMAGE /docker/check-letters.mjs                        (Cloud)
//   docker run --rm --network none --entrypoint node IMAGE /opt/slatebox/libexec/check-letters.mjs      (self-host)
//
// It draws each script's letters with the app's own renderer, regular and bold, and looks at them: a letter no font
// holds comes out as an empty box, a frame with a small code in it. Exit 0: all are drawn. --out FILE keeps the sheet.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SAMPLES = Object.freeze({
  'Chinese, Simplified': '快速启动计划 团队会议 门',
  'Chinese, Traditional': '團隊會議 繁體中文 門戶',
  Japanese: '日本語のテキスト 直す 東京',
  Korean: '안녕하세요 세계',
  Arabic: 'مهرجان الخريف پچگ',
  Hebrew: 'שלום לכולם',
  Thai: 'สวัสดีชาวโลก น้ำ',
  Devanagari: 'नमस्ते दुनिया ॐ ऽ ॲ',
  Bengali: 'বাংলা ভাষা',
  Tamil: 'தமிழ் மொழி',
  Telugu: 'తెలుగు భాష',
  Gujarati: 'ગુજરાતી',
  Gurmukhi: 'ਪੰਜਾਬੀ',
  Kannada: 'ಕನ್ನಡ',
  Malayalam: 'മലയാളം',
  Sinhala: 'සිංහල',
  Khmer: 'ភាសាខ្មែរ',
  Lao: 'ພາສາລາວ',
  Myanmar: 'မြန်မာ',
  Armenian: 'Հայերեն',
  Georgian: 'ქართული',
  Ethiopic: 'አማርኛ',
  Cyrillic: 'Привіт Ґ Ѣ Ѫ Ԥ Ꙋ ᲀ Ӂ Ұ',
  Greek: 'Ελληνικά ᾧ Ϙ',
  Signs: '✓ ✔ ✗ ✘ ★ ☆ → ⇒ ⚠ ♥ ⌘ ⏎ ① ∑ ≤ 𝛼',
})
/** Emoji, as the renderer is given them (render-svg.mjs): each a picture in its own colors. */
export const EMOJI = Object.freeze(['🚀', '🎉', '✅', '❤️', '⚠️', '👩‍💻', '👍🏽', '1️⃣', '🇯🇵', '🫶'])

const SIZE = 64
/** Whether a drawn letter is an empty box: ink along all four of its sides. */
export function isBox({ data, width, height, channels }) {
  const ink = (x, y) => data[(y * width + x) * channels] < 128
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (ink(x, y)) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  if (right < 0) return true
  const [wide, tall] = [right - left + 1, bottom - top + 1]
  if (wide < SIZE / 4 || tall < SIZE / 2) return false
  const row = (y) => { let n = 0; for (let x = left; x <= right; x++) n += ink(x, y); return n / wide }
  const column = (x) => { let n = 0; for (let y = top; y <= bottom; y++) n += ink(x, y); return n / tall }
  // (a frame's edge may fall between two rows of points)
  const edge = (at, a, b) => Math.max(at(a), at(b)) > 0.95
  return edge(row, top, top + 1) && edge(row, bottom, bottom - 1) && edge(column, left, left + 1) && edge(column, right, right - 1)
}

const HOMES = ['/opt/bundle/bundle/programs/server/npm', '/opt/slatebox/app/bundle/programs/server/npm', fileURLToPath(new URL('../..', import.meta.url))]
export function sharpOf(home = HOMES.find((dir) => existsSync(join(dir, 'node_modules/sharp/package.json')))) {
  if (!home) throw new Error('The app\'s renderer (sharp) was not found.')
  return createRequire(join(home, 'package.json'))('sharp')
}

const letters = (text) => Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text), (part) => part.segment).filter((letter) => letter.trim())
const svg = (width, height, inner) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${inner}</svg>`)

/** What is not drawn: ['Thai 400: ก', ...]. */
export async function undrawn(sharp) {
  const out = []
  const cell = SIZE * 3
  for (const [name, text] of Object.entries(SAMPLES)) for (const weight of [400, 700]) {
    const all = letters(text)
    const { data, info } = await sharp(svg(cell * all.length, cell, all.map((letter, i) => `<text x="${cell * i + SIZE}" y="${SIZE * 2}" font-size="${SIZE}" font-weight="${weight}" font-family="sans-serif">${letter}</text>`).join(''))).raw().toBuffer({ resolveWithObject: true })
    all.forEach((letter, i) => {
      const part = Buffer.alloc(cell * cell)
      for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) part[y * cell + x] = data[(y * info.width + cell * i + x) * info.channels]
      if (isBox({ data: part, width: cell, height: cell, channels: 1 })) out.push(`${name} ${weight}: ${letter}`)
    })
  }
  for (const letter of EMOJI) {
    const { data, info } = await sharp({ text: { text: `<span font_family="emoji" font_size="${109 * 1024}">${letter}</span>`, rgba: true, dpi: 72 } }).raw().toBuffer({ resolveWithObject: true })
    // One picture (the parts of a joined one would stand side by side), with color in it.
    let color = 0
    for (let i = 0; i < data.length; i += info.channels) if (data[i + 3] > 128 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 60) color += 1
    if (info.width > info.height * 1.3 || color < 200) out.push(`Emoji: ${letter}`)
  }
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sharp = sharpOf()
  const missing = await undrawn(sharp)
  if (missing.length) {
    console.error(`Not drawn (${missing.length}):\n${missing.join('\n')}`)
    process.exit(1)
  }
  const rows = Object.entries(SAMPLES)
  const sheet = svg(1100, rows.length * 40 + 20, rows.map(([name, text], i) => `<text x="10" y="${35 + i * 40}" font-size="14" font-family="sans-serif">${name}</text><text x="180" y="${35 + i * 40}" font-size="24" font-family="sans-serif">${text}</text><text x="640" y="${35 + i * 40}" font-size="24" font-weight="700" font-family="sans-serif">${text}</text>`).join(''))
  const at = process.argv.indexOf('--out')
  if (at > 0) writeFileSync(process.argv[at + 1], await sharp(sheet).png().toBuffer())
  // A picture's own process, as the app starts one: what the fonts add to it.
  const time = () => {
    const made = spawnSync(process.execPath, ['--input-type=module', '-e', `import { sharpOf } from ${JSON.stringify(import.meta.url)}; const sharp = sharpOf(); const start = performance.now(); await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40"><text y="30" font-size="24">Hello</text></svg>')).png().toBuffer(); process.stdout.write(String(Math.round(performance.now() - start)))`], { encoding: 'utf8' })
    return Number(made.stdout)
  }
  console.log(`All ${rows.length} scripts and ${EMOJI.length} emoji are drawn. A line of plain words takes ${Math.min(time(), time(), time())} ms in a new process.`)
}
