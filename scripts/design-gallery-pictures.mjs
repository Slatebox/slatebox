// The small still pictures of the finished pages (web/app/server/design/ready), for the gallery on the start page, in the library and in
// Ask Slatebox: each page in its sample words, drawn by the server's own painter, and the list a browser reads. Run it again when a
// template, its sample words or the painter's fonts change (scripts/design-gallery.test.mjs says when):
//
//   SLATEBOX_DESIGN=1 node --import ./scripts/one-engine.mjs scripts/design-gallery-pictures.mjs [folder for large ones to look at]
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pictureOf } from '../web/app/server/design/picture.mjs'
import { galleryRows, pageOf } from '../web/app/server/design/ready/gallery.mjs'

const APP = fileURLToPath(new URL('../web/app/', import.meta.url))
export const PICTURES = join(APP, 'public/finished'), LIST = join(APP, 'imports/api/common/make/ready-list.mjs')
const WIDTH = { wide: 480 }, NOW = new Date('2026-12-26T12:00:00Z')

/** One template's row in the list, and its page. v: what it is made of, so a picture that is behind is seen (and fetched again). */
export async function rowOf({ id }) {
  const made = await pageOf({ template: id, now: NOW }), first = made.notes[0]
  // (the month at the top of a newsletter is the reader's own)
  const own = made.notes.filter((note) => !note.style.page || note === first).map(({ text, x, y, width, height, style }) => [text, x, y, width, height, style])
  return { made, row: { id, family: made.facts.family, name: made.facts.name, is: made.facts.is, w: first.width, h: first.height, v: createHash('sha1').update(JSON.stringify(own)).digest('hex').slice(0, 8) } }
}
/** A place for a photo is an empty field on the page; on its small picture a plain sign says what goes there. */
async function framed(sharp, png, notes, page) {
  const { width, height } = await sharp(png).metadata(), k = width / page.width
  const signs = notes.filter(({ style }) => style.design?.slot === 'picture' && !style.artwork).map((note) => {
    const s = Math.min(note.width, note.height) * k * 0.3, x = (note.x + note.width / 2) * k - s / 2, y = (note.y + note.height / 2) * k - s / 2
    return `<g transform="translate(${x} ${y}) scale(${s / 100})" fill="none" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"><rect x="3" y="13" width="94" height="74" rx="9"/><circle cx="30" cy="38" r="8"/><path d="M6 78 36 54l18 14 20-24 21 26"/></g>`
  })
  return signs.length ? sharp(png).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${signs.join('')}</svg>`) }]).png().toBuffer() : png
}
export const listSource = (rows) => `// Written by scripts/design-gallery-pictures.mjs: the finished pages as a browser shows them, a small picture of each. The pages\n// themselves stay on the server.\nexport const READY_PAGES = Object.freeze([\n${rows.map((row) => `  ${JSON.stringify(row)},`).join('\n')}\n])\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sharp = createRequire(join(APP, 'package.json'))('sharp'), large = process.argv[2], rows = [], files = new Set()
  mkdirSync(PICTURES, { recursive: true })
  if (large) mkdirSync(large, { recursive: true })
  for (const facts of galleryRows()) {
    const { made, row } = await rowOf(facts), file = `${row.id.replace('/', '-')}.webp`, page = made.record.page
    // (a card is shown by its front, a newsletter by its first page)
    const front = made.notes.filter((note, i) => i === 0 || note.style.design?.page === made.notes[0].ids[0]), png = await (await pictureOf(front, page))({ width: 960 })
    const shown = await framed(sharp, png, front, page)
    writeFileSync(join(PICTURES, file), await sharp(shown).resize({ width: page.width > page.height ? WIDTH.wide : 400 }).webp({ quality: 82 }).toBuffer())
    if (large) writeFileSync(join(large, `${row.id.replace('/', '-')}.png`), await sharp(shown).resize({ width: 640 }).png().toBuffer())
    console.log(row.id, made.faults.length ? made.faults.join('; ') : 'no fault', `${made.record.arrangement}`)
    rows.push(row); files.add(file)
  }
  for (const file of existsSync(PICTURES) ? readdirSync(PICTURES) : []) if (!files.has(file)) rmSync(join(PICTURES, file))
  writeFileSync(LIST, listSource(rows))
  console.log(`${rows.length} pictures`)
}
