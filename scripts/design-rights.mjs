// What a design may be used for, by what is in it: every font, starter, drawing and picture source of the design studio,
// each read from the license file or the record beside it. docs/design-rights.md is written from this, never by hand.
//   node scripts/design-rights.mjs           says what the page would hold
//   node scripts/design-rights.mjs --write   writes the two lists of docs/design-rights.md again
// scripts/design-rights.test.mjs fails when a font has no license it knows, a drawing is not ours, a picture source gives
// anything but CC0 or the public domain mark, or the page is not the one this writes.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { FAMILIES } from '../web/app/imports/api/common/design/fonts/catalog.mjs'

const at = (path) => new URL(`../${path}`, import.meta.url)
const read = (path) => readFileSync(at(path), 'utf8')
const one = (text) => text.replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim()
const FONTS = 'web/app/public/fonts'
/** The licenses a font may have here, each by words of its own that let a document made with the font be used for anything. */
const LICENSES = [
  { name: 'SIL Open Font License 1.1', is: /SIL OPEN FONT LICENSE Version 1\.1/i, free: /requirement for fonts to remain under this license does not apply to any document created using the/i },
  { name: 'Apache License 2.0', is: /Apache License Version 2\.0/i, free: /perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license/i },
]

/** Every family the app offers: { name, file, license, by, starters }; a font of the device has no file. */
export function fontRights() {
  const recorded = new Map(JSON.parse(read(`${FONTS}/lib/SOURCES.json`)).map((row) => [row.family, row]))
  return FAMILIES.map(({ name, slug, set, designer }) => {
    if (set === 'system') return { name, file: null, license: null, by: designer ?? null }
    const file = [`${FONTS}/lib/${slug}`, `${FONTS}/${slug}`].flatMap((folder) => [`${folder}/OFL.txt`, `${folder}/LICENSE.txt`]).find((path) => existsSync(at(path)))
    if (!file) throw new Error(`${name} has no license file.`)
    const text = one(read(file)), license = LICENSES.find(({ is }) => is.test(text))
    if (!license?.free.test(text)) throw new Error(`${name}: ${file} is no license this list knows.`)
    const row = recorded.get(name)
    if (row && row.license !== license.name) throw new Error(`${name}: SOURCES.json says ${row.license}, its file says ${license.name}.`)
    return { name, file, license: license.name, by: one(row?.copyright ?? /Copyright.+?(?=\. |This Font Software| with Reserved|$)/.exec(text)?.[0] ?? '') }
  })
}

/** Every drawing in a finished design or on the front door: { where, name, author, source, license }. */
export function drawingRights() {
  const starters = JSON.parse(read('web/app/imports/api/common/library-designs/CREDITS.json'))
  const rows = Object.entries(starters.starters).flatMap(([slug, { drawings }]) => Object.entries(drawings ?? {}).map(([name, row]) => ({ where: slug, name, ...row })))
  const door = 'web/app/imports/ui/components/make/CREDITS.json'
  return [...rows, ...(existsSync(at(door)) ? Object.entries(JSON.parse(read(door)).drawings).map(([name, row]) => ({ where: 'make', name, ...row })) : [])]
}
export const starterFonts = () => [...new Set(Object.values(JSON.parse(read('web/app/imports/api/common/library-designs/CREDITS.json')).starters).flatMap(({ fonts }) => fonts))].sort()

const cell = (text) => String(text).replaceAll('|', '\\|')
function lists() {
  const fonts = fontRights().sort((a, b) => a.name.localeCompare(b.name)), used = new Set(starterFonts()), drawings = drawingRights()
  const served = fonts.filter(({ file }) => file), device = fonts.filter(({ file }) => !file)
  const count = (license) => served.filter((font) => font.license === license).length
  return {
    fonts: [`${served.length} families: ${LICENSES.map(({ name }) => `${count(name)} under the ${name}`).join(', ')}. ${device.map(({ name }) => name).join(', ')} are not ours to give: each device draws them with its own copy.`, '',
      '| Font | Copyright, as its record says | License | License file |', '| --- | --- | --- | --- |',
      ...served.map(({ name, by, license, file }) => `| ${name}${used.has(name) ? ' *' : ''} | ${cell(by.replace(/ ?\(?https?:\/\/\S+/g, '').slice(0, 140))} | ${license} | \`${file.replace(`${FONTS}/`, '')}\` |`), '', '\\* used by a finished design.'].join('\n'),
    drawings: `${drawings.length} drawings in ${new Set(drawings.map(({ where }) => where)).size} places, every one drawn in code by Slatebox, from no other work, under the MIT License.`,
  }
}
const PAGE = 'docs/design-rights.md'
export function pageNow() { const text = read(PAGE); return { text, next: Object.entries(lists()).reduce((page, [name, list]) => page.replace(new RegExp(`(<!-- ${name} -->\\n)[\\s\\S]*?(\\n<!-- /${name} -->)`), (_, open, close) => `${open}${list}${close}`), text) } }

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--write')) { writeFileSync(at(PAGE), pageNow().next); console.log(`${PAGE} written`) } else console.log(Object.values(lists()).join('\n\n'))
}
