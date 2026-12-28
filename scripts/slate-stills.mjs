// The small drawings of the library's ready-made boards that are slates (a sprint plan, a SWOT, a flowchart): one static SVG
// each, drawn from the slate's own notes, lines and colors, its words as bars. With catalog-loops.mjs's stills for the smart
// boards, every ready-made board on "What should we make?" shows its picture at once: nothing to fetch and draw first.
//
//   node --import ./scripts/one-engine.mjs scripts/slate-stills.mjs            write the files (web/app/public/library/<slug>-still.svg)
//   node --import ./scripts/one-engine.mjs scripts/slate-stills.mjs --check    exit 1 when a file differs (slate-stills.test.mjs holds the same)
import { readFileSync, writeFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { SECURITY_TEMPLATES } from '../web/app/imports/api/common/security/templates.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { SHELL_BOARD, drawnSlate } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { securityTemplateContent } from '../web/app/server/library/security-pack.mjs'

const W = 320, H = 180, PAD = 8
const n1 = (value) => Math.round(value * 10) / 10

/** Every ready-made slate that is a board (neither a design nor an infographic): [slug, its slate]. */
export const boardSlates = () => [
  ...LIBRARY_SLATES.filter((entry) => entry.category !== 'make' && entry.format !== 'infographic').map((entry) => [entry.slug, () => librarySlateContent(entry, applyPlanToJSON).slate]),
  ...SECURITY_TEMPLATES.map((entry) => [entry.slug, () => securityTemplateContent(entry, applyPlanToJSON).slate]),
]

/** A slate as its drawing. */
export function slateStill(slate) {
  const { box, notes, lines } = drawnSlate({ ...slatePreview(slate), options: slate.options }, { ...SHELL_BOARD, maxNotes: 400, maxLines: 400, maxPath: 60000, maxTotalText: 60000 })
  const scale = Math.min((W - 2 * PAD) / (box.maxX - box.minX), (H - 2 * PAD) / (box.maxY - box.minY))
  const x0 = (W - (box.maxX - box.minX) * scale) / 2, y0 = (H - (box.maxY - box.minY) * scale) / 2
  const at = (note) => ({ x: x0 + (note.x - box.minX) * scale, y: y0 + (note.y - box.minY) * scale, w: note.w * scale, h: note.h * scale })
  const draw = (note) => {
    const { x, y, w, h } = at(note), seen = note.fill !== 'transparent', edge = note.strokeWidth > 0 && note.stroke !== 'transparent' && note.stroke !== 'none'
    const small = w < 12 && h < 12 && !note.text
    const shape = !seen && !edge ? '' : small || /ellipse|circle/.test(note.shape) ? `<ellipse cx="${n1(x + w / 2)}" cy="${n1(y + h / 2)}" rx="${n1(w / 2)}" ry="${n1(h / 2)}"` : `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(Math.min(2, h / 4))}"`
    const body = shape && `${shape} fill="${seen ? note.fill : 'none'}"${edge ? ` stroke="${note.stroke}" stroke-width=".7"` : ''}/>`
    // the words: a bar for each line they take, as wide as they are, at most four
    const size = Math.max(1.6, note.fontSize * scale * .5), step = Math.max(size * 1.9, note.fontSize * scale * 1.3), room = w - Math.min(6, w * .2)
    const each = note.text.split('\n').flatMap((line) => { const wide = line.trim().length * note.fontSize * scale * .52; return wide < 1 ? [] : [...Array.from({ length: Math.min(4, Math.floor(wide / room)) }, () => room), wide % room] }).filter((wide) => wide > 2)
    const most = Math.max(1, Math.min(4, Math.floor((h - 1) / step))), bars = each.slice(0, most)
    const top = note.alignY === 'top' ? y + Math.min(3, h * .15) : note.alignY === 'bottom' ? y + h - bars.length * step : y + (h - bars.length * step) / 2 + (step - size) / 2
    return body + bars.map((wide, i) => `<rect x="${n1(note.alignX === 'left' ? x + (w - room) / 2 : note.alignX === 'right' ? x + w - (w - room) / 2 - wide : x + (w - wide) / 2)}" y="${n1(top + i * step)}" width="${n1(wide)}" height="${n1(size)}" rx="${n1(size / 2)}" fill="${note.color}" opacity=".62"/>`).join('')
  }
  const under = notes.filter((note) => note.under), over = notes.filter((note) => !note.under)
  const paths = lines.length ? `<g transform="translate(${n1(x0 - box.minX * scale)} ${n1(y0 - box.minY * scale)}) scale(${scale.toFixed(4)})" fill="none">${lines.map((line) => `<path d="${line.d.replace(/-?\d+\.\d+/g, (value) => String(Math.round(Number(value))))}" stroke="${line.color}" stroke-width="${n1(Math.max(line.width, 1 / scale))}"/>`).join('')}</g>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#f3f1e8"/>${under.map(draw).join('')}${paths}${over.map(draw).join('')}</svg>\n`
}

export const stillFile = (slug) => new URL(`../web/app/public/library/${slug}-still.svg`, import.meta.url)

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const check = process.argv.includes('--check'), stale = []
  for (const [slug, slate] of boardSlates()) {
    const text = slateStill(slate())
    if (!check) writeFileSync(stillFile(slug), text)
    else if (readFileSync(stillFile(slug), { encoding: 'utf8', flag: 'a+' }) !== text) stale.push(slug)
  }
  if (stale.length) { console.error(`Out of date: ${stale.join(', ')}`); process.exit(1) }
  console.log(check ? 'Every drawing is up to date.' : 'Written.')
}
