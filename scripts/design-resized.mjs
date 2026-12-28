// Every finished design of "What should we make?" in every size a page can have, laid out by what "a story of this" does (design/act.mjs
// `sizes`), and what is wrong with any of them. design-resized.test.mjs holds all of them to it; and
//   node --import ./scripts/one-engine.mjs scripts/design-resized.mjs <out folder> [--only <starter>] [--sizes post,story,…]
// draws them, one picture a starter, and says what it found.
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { boxOf, kindOf, optionsOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { gridOf } from '../web/app/imports/api/common/design/paint-grid.mjs'
import { SIZES, pageChange } from '../web/app/imports/api/common/design/sizes.mjs'
import { MAKE } from '../web/app/imports/api/common/make/list.mjs'
import { saidOf } from '../web/app/imports/api/common/make/said.mjs'
import { loadStarter, pagedPlans, starterNames, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { lettersBox, pageWords } from './design-starters-still.mjs'
import { contactSheet, wordFaults } from './make-pages.mjs'

const NOW = new Date(2026, 11, 24)
/** What people say for each kind; the empty one is the design as it was drawn. */
export const SAID = {
  invitation: ['', 'Wren and Otis, September 18, 6 to 8 pm, in the orchard, reply to 555 0142 by May 1', 'Theo is turning six, March 7, 2 to 4 pm, 31 Alder Street, RSVP to 555 0142 by May 1'],
  flyer: ['', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street'],
  poster: ['', 'Science fair, Thursday February 11, 6 to 8 pm, Maple Hill School gym'],
  menu: ['', 'Rosie: soup 9, bread 4, lamb 22'], card: ['', 'Thank you card for Beatriz, for the sofa, from Leo'],
  'business-card': ['', 'Ana Ruiz, photographer, 555 0142, ana@example.com, River North'],
  post: ['', 'We open Saturday, March 6, at 9 am, Fern Cafe'], story: ['', 'The new menu starts Monday'],
}
export const KINDS = MAKE.filter(({ id }) => starterNames(id).length).map(({ id }) => id)
export const slateOf = (plans) => plans.reduce((slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: true }).slate, { options: {}, nodes: [], associations: [] })
/** A page as the checks read it: its notes in the order they are painted. */
export const drawnAs = (nodes, page) => ({ at: { id: page.id, ...page.box }, shape: { id: page.id }, notes: optionsOf(nodes).filter((o) => o.id === page.id || o.pageId === page.id).map((o) => ({ ...o, xPos: boxOf(o).x, yPos: boxOf(o).y })) })
/** A design in one kind's words, on a slate: { nodes, pages }. */
export async function designOn(kind, name, text) {
  const one = wordStarter(await loadStarter(name), kind, saidOf(text, NOW, kind)), nodes = slateOf(pagedPlans(one.starter, { first: one.page }).plans).nodes
  return { nodes, pages: readPages(nodes) }
}
/** The same page in another size, beside it (under a name of its own: a size the design has already is not made twice). */
export function resized({ nodes, pages }, page, size) {
  const out = runDesignAction('sizes', { sizes: [{ kind: size.id, name: `${size.name} again`, page: pageChange(size), width: 0, height: 0 }] }, { slate: { nodes }, pages, target: { ids: [page.id], page: page.id } })
  if (!out.ops) return { say: out.say }
  const { nodes: now } = applyPlanToJSON({ options: {}, nodes: structuredClone(nodes), associations: [] }, { message: 'Another size', operations: out.ops }, { requireMatches: true }).slate
  return { nodes: now, page: readPages(now).find(({ id }) => id === out.pages[0]) }
}

/** Whether two drawings touch as they are drawn: the boxes of two round ones may lie over each other at a corner where neither paints. */
const painted = (a, b, by) => {
  if (kindOf(a) !== 'drawing' || kindOf(b) !== 'drawing') return true
  const [p, q] = [boxOf(a), boxOf(b)], [one, two] = [[a, p], [b, q]].map(([o, box]) => gridOf({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, box))
  if (!one || !two) return true
  const on = (x, y) => { const c = Math.floor(((x - q.x) / q.width) * two.n), r = Math.floor(((y - q.y) / q.height) * two.n); return c >= 0 && r >= 0 && c < two.n && r < two.n && two.at[r * two.n + c] !== null }
  return one.at.some((paint, i) => paint !== null && [[0, 0], [by, 0], [-by, 0], [0, by], [0, -by]].some(([dx, dy]) => on(p.x + (((i % one.n) + 0.5) / one.n) * p.width + dx, p.y + ((Math.floor(i / one.n) + 0.5) / one.n) * p.height + dy)))
}
const touch = (a, b, by) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > -by && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > -by
/** What stood on or against another shape and has come loose from it, and words nearer to the edge than a page's quiet edge. */
export function placeFaults(was, now, faults = []) {
  const twin = new Map(was.parts.map((o, i) => [o.id, now.parts.filter(({ partName }) => partName !== 'Panel')[i]])), short = Math.min(now.box.width, now.box.height), scale = short / Math.min(was.box.width, was.box.height)
  const shapes = was.parts.filter((o) => ['drawing', 'note', 'photo'].includes(kindOf(o)))
  for (const [i, a] of shapes.entries()) for (const b of shapes.slice(i + 1)) if (touch(boxOf(a), boxOf(b), 0.5) && painted(a, b, Math.min(was.box.width, was.box.height) * 0.008) && !touch(boxOf(twin.get(a.id)), boxOf(twin.get(b.id)), 1 + scale)) faults.push(`${a.partName} came loose from ${b.partName}`)
  // a drawing that was cut by the edge of its page, and now ends in a straight line somewhere inside it (one that grows faint there does not)
  const soft = (o, side) => String(o.svgContent ?? '').includes(`<mask id="soft-${side}-`)
  const panel = now.parts.find(({ partName }) => partName === 'Panel'), on = panel ? boxOf(panel) : now.box, half = short * 0.015
  for (const a of was.parts.filter((o) => kindOf(o) === 'drawing')) {
    const [b, c] = [boxOf(a), boxOf(twin.get(a.id))], grid = gridOf({ svg: a.svgContent, fit: a.artwork?.fit, align: a.artwork?.align }, b)
    // (a band drawn from side to side of its page stays one)
    for (const [start, long, one, two] of [['x', 'width', 'left', 'right'], ['y', 'height', 'top', 'bottom']]) {
      const spans = (box, page, by) => box[start] - page[start] <= by && page[start] + page[long] - box[start] - box[long] <= by
      if ((grid?.ends[one] || grid?.ends[two]) && grid.ink[long] > 0.99 && spans(b, was.box, was.box.width * 0.012) && !spans(c, now.box, half) && !spans(c, on, half) && !soft(twin.get(a.id), one) && !soft(twin.get(a.id), two)) faults.push(`${a.partName} no longer reaches from side to side`)
    }
    for (const [side, start, long] of [['left', 'x', 'width'], ['right', 'x', 'width'], ['top', 'y', 'height'], ['bottom', 'y', 'height']]) {
      if (!grid?.ends[side]) continue
      const far = side === 'right' || side === 'bottom', edge = (box) => box[start] + (far ? box[long] : 0), out = (box, page) => (far ? edge(box) - edge(page) : edge(page) - edge(box))
      if (out(b, was.box) > -was.box.width * 0.012 && out(c, now.box) < -half && Math.abs(out(c, on)) > half && !soft(twin.get(a.id), side)) faults.push(`${a.partName} ends in a line inside the page (${side})`)
    }
  }
  const { at, notes } = drawnAs([{ options: now.options }, ...now.parts.map((options) => ({ options }))], now), old = drawnAs([{ options: was.options }, ...was.parts.map((options) => ({ options }))], was)
  for (const o of notes.filter((one) => String(one.text ?? '').trim())) {
    const gap = (page, box) => Math.min(box.left, box.top, page.width - box.right, page.height - box.bottom) / Math.min(page.width, page.height)
    const near = gap(at, lettersBox(o, at)), before = gap(old.at, lettersBox(old.notes.find(({ partName }) => partName === o.partName), old.at))
    if (near < Math.min(0.03, before * 0.9)) faults.push(`“${o.text}” is ${(near * 100).toFixed(1)}% from the edge (it was ${(before * 100).toFixed(1)}%)`)
  }
  return faults
}
/** Every design in every size: { kind, name, text, size, was, now, faults }. */
export async function* allPairs({ kinds = KINDS, only = null, sizes = SIZES, said = SAID, everyPage = false } = {}) {
  await pageWords()
  for (const kind of kinds) for (const name of starterNames(kind).filter((one) => !only || only.includes(one))) for (const text of said[kind] ?? ['']) {
    const made = await designOn(kind, name, text)
    for (const was of everyPage ? made.pages : made.pages.slice(0, 1)) for (const size of sizes) {
      const { page: now, nodes, say } = resized(made, was, size)
      if (!now) { yield { kind, name, text, size, was, now: null, from: drawnAs(made.nodes, was), faults: [say] }; continue }
      const drawn = drawnAs(nodes, now)
      yield { kind, name, text, size, was, now, drawn, from: drawnAs(made.nodes, was), faults: placeFaults(was, now, wordFaults(drawn)) }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [out, ...rest] = process.argv.slice(2), of = (flag) => (rest.includes(flag) ? rest[rest.indexOf(flag) + 1].split(',') : null)
  const only = of('--only'), names = of('--sizes'), kinds = of('--kinds') ?? KINDS, draw = !rest.includes('--no-pictures'), rows = new Map()
  let all = 0, bad = 0
  mkdirSync(out, { recursive: true })
  for await (const one of allPairs({ kinds, only, sizes: names ? SIZES.filter(({ id }) => names.includes(id)) : SIZES, everyPage: rest.includes('--every-page') })) {
    all += 1
    const key = `${one.kind} ${one.name} ${one.was.name}: ${one.text || 'as it was drawn'}`
    if (one.faults.length) { bad += 1; console.log(`${one.kind} ${one.name} ${one.was.name} “${one.text.slice(0, 12)}” ${one.size.id}: ${one.faults.map((fault) => fault.replace(/\n/g, '/')).join('; ')}`) }
    if (!draw) continue
    if (!rows.has(key)) rows.set(key, [['as it is', one.from]])
    if (one.now) rows.get(key).push([`${one.faults.length ? 'X ' : ''}${one.size.id}`, one.drawn])
  }
  console.log(`${bad} of ${all} pages with faults`)
  const sets = [...rows].map(([said, pages]) => ({ said, pages }))
  // (the page it was made from first)
  for (let i = 0; i < sets.length; i += 6) writeFileSync(`${out}/${String(i / 6).padStart(2, '0')}.png`, await contactSheet(sets.slice(i, i + 6), { high: Number(of('--high')?.[0]) || 300 }))
}
