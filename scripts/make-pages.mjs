// The finished designs of "What should we make?" as the pages they become, in anybody's words, without a browser: laid out by the
// engine's own rules for a page and drawn with the fonts the app serves. make-pages.test.mjs reads them for words on words; and
//   node --import ./scripts/one-engine.mjs scripts/make-pages.mjs [--all] <out folder> <kind> "<words>" ["<kind>" "<words>" …]
// draws each set as one picture to look at (the page asked for of every design, in a row; --all: every page of each).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { normalizeShapePath } from 'slateboxjs/shapes'
import { UNKNOWN, paintsAt } from '../web/app/imports/api/common/design/behind.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { contrast, hexRgb, layoutWords, lettersBox, luminance, pageStill, pageWords, placeOf } from './design-starters-still.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const hasWords = (o) => Boolean(String(o.text ?? '').trim())

/** A filled design's pages as they stand on a slate: [{ shape, at, notes }], the one asked for first. */
export async function pagesMade(made) {
  await pageWords()
  const { plans, pages } = pagedPlans(made.starter, { first: made.page })
  const slate = plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: true }).slate, { options: {}, nodes: [], associations: [] })
  const all = slate.nodes.map(({ options }) => options)
  return pages.map((id) => {
    const page = all.find((o) => o.id === id), place = (o) => ({ x: Number(o.x ?? o.xPos), y: Number(o.y ?? o.yPos) })
    const notes = all.filter((o) => o.id === id || o.pageId === id).map((o) => ({ ...o, xPos: place(o).x, yPos: place(o).y }))
    return { shape: made.starter.pages.find(({ shape }) => `${shape.id}_page` === id).shape, at: { id, ...place(page), width: page.width, height: page.height }, notes }
  })
}
/** What a shape paints, as a drawing of its own: its outline in its color. A gradient is not known. */
function shapeArt(o) {
  if (o.svgContent) return { svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }
  const name = o.shape === 'custom' ? 'custom' : String(o.shape ?? 'rectangle').toLowerCase()
  const fill = o.fillGradient ? 'url(#shade)' : /^#[0-9a-f]{6}$/i.test(o.backgroundColor ?? '') ? o.backgroundColor : 'none'
  const { d, aspect } = name === 'custom' ? normalizeShapePath(o.vectorPath) : { aspect: 1 }, [w, h] = aspect >= 1 ? [100, 100 / aspect] : [100 * aspect, 100]
  const mark = name === 'custom' ? `<path d="${d}" fill-rule="${o.fillRule || 'nonzero'}"` : /^(?:ellipse|circle)$/.test(name) ? '<circle cx="50" cy="50" r="50"' : '<rect width="100" height="100"'
  return { svg: `<svg viewBox="0 0 ${w} ${h}">${mark} fill="${fill}" opacity="${o.opacity ?? 1}"/></svg>`, fit: 'fill' }
}
/** The colors of a page at spots of it ([x, y] from its corner), as they are painted under a note: a hex, or null where it is not known. */
export function colorsAt({ at, notes }, o, spots) {
  const found = spots.map(() => undefined)
  for (const under of notes.slice(0, notes.indexOf(o) + 1).reverse()) { // (its own fill too: a sticker)
    if (!found.includes(undefined)) break
    const box = placeOf(under), turn = ((Number(under.rotate?.rotationAngle) || 0) * -Math.PI) / 180, open = found.flatMap((color, i) => (color === undefined ? [i] : []))
    const here = open.map((i) => { const [dx, dy] = [spots[i][0] + at.x - box.x - box.width / 2, spots[i][1] + at.y - box.y - box.height / 2]; return [(dx * Math.cos(turn) - dy * Math.sin(turn)) / box.width + 0.5, (dx * Math.sin(turn) + dy * Math.cos(turn)) / box.height + 0.5] })
    if (!here.some(([x, y]) => x >= 0 && y >= 0 && x <= 1 && y <= 1)) continue
    const paints = under.image ? here.map(() => UNKNOWN) : paintsAt(shapeArt(under), box, here)
    open.forEach((i, k) => { const [x, y] = here[k], paint = paints ? paints[k] : UNKNOWN; if (x >= 0 && y >= 0 && x <= 1 && y <= 1 && paint) found[i] = paint === UNKNOWN ? null : under.artwork?.tokens?.[paint.name] ?? paint.hex ?? null })
  }
  return found.map((color) => color ?? null)
}
const apart = (a, b) => hexRgb(a).reduce((sum, c, i) => sum + Math.abs(c - hexRgb(b)[i]), 0) > 60
/**
 * The lines of a page's words that lie on a color they cannot be read on, or across an edge between two colors, in words of their own.
 * A headline may cross an edge where it reads on both sides: some are drawn so (titles: true says those too).
 */
export function colorFaults({ at, notes }, { titles = false } = {}) {
  const out = [], largest = Math.max(0, ...notes.filter(hasWords).map((o) => Number(o.fontSize)))
  for (const o of notes.filter(hasWords)) {
    const ink = o.fontColor || o.foregroundColor, laid = layoutWords(o), box = placeOf(o), turn = ((Number(o.rotate?.rotationAngle) || 0) * Math.PI) / 180
    if (!/^#[0-9a-f]{6}$/i.test(ink ?? '')) continue
    for (const line of laid.lines.filter(({ text }) => text.trim())) {
      const n = Math.max(6, Math.ceil(line.width / (laid.size * 0.3))), tops = [0.62, 0.34, 0.04]
      const spots = tops.flatMap((up) => Array.from({ length: n }, (_, i) => {
        const [x, y] = [line.x + (line.width * (i + 0.5)) / n - box.width / 2, line.baseline - up * laid.size - box.height / 2]
        return [box.x - at.x + box.width / 2 + x * Math.cos(turn) - y * Math.sin(turn), box.y - at.y + box.height / 2 + x * Math.sin(turn) + y * Math.cos(turn)]
      }))
      const under = colorsAt({ at, notes }, o, spots), lost = under.filter((color) => color && contrast(luminance(...hexRgb(ink)), luminance(...hexRgb(color))) < 2)
      const cut = Array.from({ length: n }, (_, i) => under[i] && under[2 * n + i] && apart(under[i], under[2 * n + i])).filter(Boolean).length
      if (lost.length > spots.length * 0.05) out.push(`${o.id} “${line.text}” cannot be read on ${[...new Set(lost)].join(' and ')} (${Math.round((lost.length / spots.length) * 100)}% of it)`)
      else if (cut > n * 0.4 && (titles || o.fontSize < largest * 0.95)) out.push(`${o.id} “${line.text}” lies across an edge of color`)
    }
  }
  return out
}
/** The words of a page that stand on other words, that do not fit or leave the page, and that lie on a color they cannot be read on, in words of their own. */
export function wordFaults({ at, notes }) {
  const worded = notes.filter(hasWords), out = colorFaults({ at, notes })
  const boxes = new Map(worded.map((o) => [o, lettersBox(o, at)]))
  worded.forEach((o, i) => {
    const box = boxes.get(o), laid = layoutWords(o)
    if (laid.tooLong) out.push(`${o.id} “${o.text}” does not fit`)
    if (box.left < 0 || box.top < 0 || box.right > at.width || box.bottom > at.height) out.push(`${o.id} “${o.text}” leaves the page`)
    for (const other of worded.slice(i + 1)) {
      const b = boxes.get(other), [w, h] = [Math.min(box.right, b.right) - Math.max(box.left, b.left), Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top)]
      if (w > 1 && h > 1) out.push(`${o.id} “${o.text}” on ${other.id} “${other.text}” by ${Math.round(w)} x ${Math.round(h)}`)
    }
  })
  return out
}
export async function madeOf(kind, text, now = new Date()) {
  const { said, names } = startersFit(kind, text, now)
  return Promise.all(names.map(async (name) => ({ name, ...wordStarter(await loadStarter(name), kind, said) })))
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
/** Several sets as one picture. sets: [{ said, pages: [[name, page]] }] */
export async function contactSheet(sets, { high = 420 } = {}) {
  const sharp = require('sharp'), gap = 24, rows = []
  for (const { said, pages } of sets) {
    const cells = await Promise.all(pages.map(async ([name, page]) => {
      const width = Math.min(Math.round((high * page.at.width) / page.at.height), Math.round(high * 1.3))
      return { name, width, picture: await sharp(Buffer.from(pageStill(page)), { unlimited: true }).resize({ width }).png().toBuffer() }
    }))
    rows.push({ said, cells, width: cells.reduce((sum, { width }) => sum + width + gap, gap) })
  }
  const wide = Math.max(900, ...rows.map(({ width }) => width)), tall = high + 74, parts = []
  rows.forEach(({ said, cells }, r) => {
    parts.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="36"><text x="${gap}" y="26" font-family="Helvetica" font-size="17" fill="#222">${esc(said.slice(0, 190))}</text></svg>`), left: 0, top: r * tall })
    let x = gap
    for (const { name, width, picture } of cells) {
      parts.push({ input: picture, left: x, top: r * tall + 38 }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22"><text x="0" y="16" font-family="Helvetica" font-size="13" fill="#666">${esc(name)}</text></svg>`), left: x, top: r * tall + 40 + high })
      x += width + gap
    }
  })
  return sharp({ create: { width: wide, height: rows.length * tall, channels: 3, background: '#e9e9e4' } }).composite(parts).png().toBuffer()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), every = args[0] === '--all', [out, ...asked] = args.slice(every ? 1 : 0), sets = []
  for (let i = 0; i + 1 < asked.length; i += 2) {
    const made = await madeOf(asked[i], asked[i + 1])
    sets.push({ said: `${asked[i]}: ${asked[i + 1]}`, pages: (await Promise.all(made.map(async (one) => (await pagesMade(one)).slice(0, every ? 9 : 1).map((page) => [`${one.name} ${page.shape.id}`, page])))).flat() })
  }
  mkdirSync(out, { recursive: true })
  writeFileSync(`${out}/pages.png`, await contactSheet(sets))
  console.log(`${out}/pages.png`)
}
