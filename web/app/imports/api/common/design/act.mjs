// What each design action does, worked out from the notes on the slate: the operations a hand control would make, or what has
// to happen first. Pure and never writes: whoever calls it puts `ops` on the slate as one step to undo.
//
//   act(id, input, { slate, target, by, kit, check, can })
//     slate   { nodes } as stored; target { ids, page }; kit the team's brand kit (brandKitFrom), when it has been read;
//     check   slateboxjs/design's checkPage; can: { cutOut, printFile } what this Slatebox has
//   → { ops, say, lands?, slider?, pages? }        on the slate at once (lands 'keep' waits for Keep)
//   → { takes: [{ id, name, ops }], say }          beside the page, to choose from
//   → { run: { kind, … } }                         a design drawn again, or a choice between three
//   → { agent: { does } }                          words or a drawing somebody has to think of
//   → { card, props }, { need }, { ask, choices }, { say }   a card, the brand kit, a question, or an answer with nothing changed
import { contrast } from '../note-style.mjs'
import { designDrawingOf } from '../design-art/brief.mjs'
import { findFonts, fontNamed, goesWith } from './fonts/find.mjs'
import { asLight, colorsOf, lightOf, lighter, paletteNamed, readableStill, repaint, threePalettes } from './palettes.mjs'
import { cutTo, paintsAt } from './behind.mjs'
import { boxOf, kindOf, optionsOf, readPages, setOf, sizeWords, stampPage, thingsSaid, wordAt, wordsOf } from './pages.mjs'
import { refit } from './refit.mjs'
import { alone } from './alone.mjs'

const MOST = 50
const round = (n, places = 1) => Math.round(n * 10 ** places) / 10 ** places
const update = (ids, changes) => ({ kind: 'update_nodes', target: { ids }, changes })
const within = (n, low, high) => Math.min(high, Math.max(low, n))
const several = (count, one, many = `${one}s`) => (count === 1 ? `the ${one}` : `${count} ${many}`)
const Cap = (text) => text[0].toUpperCase() + text.slice(1)
const inkOf = (o) => o.fontColor ?? o.foregroundColor
const filled = (o) => !['', 'transparent', 'none'].includes(String(o.backgroundColor ?? '').toLowerCase())
const shares = { little: 1.12, some: 1.25, lot: 1.6 }
/** How much bigger: a little, some or a lot. Some, when nobody said. */
const shareOf = ({ much }) => shares[much] ?? shares.some
const quoted = (text) => `“${text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text}”`

/** What it is called in a reply: "the names", "the photo", "3 things". */
function called(notes) {
  if (notes.length !== 1) return `${notes.length} things`
  const [o] = notes, kind = kindOf(o)
  return kind === 'words' ? quoted(wordsOf(o).slice(0, 60)) : kind === 'drawing' ? String(o.artwork?.title ?? '').toLowerCase().replace(/^(?:an?|the) /, 'the ').replace(/^(?!the )(?=.)/, 'the ') || 'the drawing' : kind === 'photo' ? 'the photo' : kind === 'page' ? 'the page' : 'the note'
}
const open = (notes) => notes.filter((o) => !o.isLocked)
const lockedOn = (page) => [page.options, ...page.parts].filter((o) => o.isLocked)
const LOCKED = { say: 'That is locked, so I left it. Unlock it first.' }

/** Clear of every note: the place right of this box, on its own row, for a box this size. */
export function besidePage(nodes, page, { width, height }, but = []) {
  const others = optionsOf(nodes).filter((o) => !o.isComment && !but.includes(o.id)).map(boxOf)
  const gap = Math.max(48, Math.round(page.box.width * 0.1))
  let x = page.box.x + page.box.width + gap
  for (let i = 0; i <= others.length; i += 1) {
    const hit = others.filter((b) => x < b.x + b.width + gap / 2 && x + width + gap / 2 > b.x && page.box.y < b.y + b.height && page.box.y + height > b.y)
    if (!hit.length) break
    x = Math.max(...hit.map((b) => b.x + b.width)) + gap
  }
  return { x: round(x), y: page.box.y }
}

/** Words set a step off their place in the box (a tall headline near an edge) stay as far off, in their own size. */
const offsetBy = (o, by) => (o.textOffset ? { textOffset: { x: round((Number(o.textOffset.x) || 0) * by), y: round((Number(o.textOffset.y) || 0) * by) } } : null)
const PANEL = 'Panel'
const RIGHT = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((y) => [0.998, y])
/** Whether something is drawn at the right edge of a drawing's box, so it would end there in a straight line. Not known is yes (lines, a rope, are not read). */
function runsOff(o) {
  if (/stroke[=:]/.test(o.svgContent ?? '')) return true
  const paints = paintsAt({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, boxOf(o), RIGHT)
  return !paints || paints.some(Boolean)
}
/** A shade of the page's own color behind a picture that ends in a straight line inside the page: the line is the panel's edge then. */
function panelOps(page, panel, at, newId, on, group) {
  const paper = page.options.backgroundColor
  if (!panel || !/^#[0-9a-f]{6}$/i.test(paper ?? '')) return []
  const id = newId()
  return [{ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', x: round(panel.x - page.box.x + at.x), y: round(panel.y - page.box.y + at.y), width: round(panel.width), height: round(panel.height),
    style: { backgroundColor: lighter(paper, lightOf(paper) < 0.3 ? 0.05 : -0.06), borderWidth: 0, ...(group && { groupId: group }), design: { page: on, part: PANEL } } }, ...behind([id], { id: on })]
}
/** The operations that give a page and its parts another size, at a place. ids: what each note is called there. */
function resizeOps(page, size, at, newId, ids = (id) => id, group = page.options.groupId) {
  const of = (list) => list.map((o) => ({ id: o.id, box: boxOf(o), stretch: kindOf(o) === 'photo' || (kindOf(o) === 'note' && !o.svgContent), words: wordsOf(o) && !filled(o) ? (['left', 'right'].includes(o.textXAlign) ? o.textXAlign : 'middle') : null, art: kindOf(o) === 'drawing', ...(kindOf(o) === 'drawing' && { runsOff: runsOff(o) }) }))
  // (a panel made for the shape it had is made again for this one, or goes along as what it is)
  const old = page.parts.filter((o) => o.partName === PANEL && !o.isLocked), rest = page.parts.filter((o) => !old.includes(o))
  let laid = refit({ ...page.box }, size, of(rest))
  if (laid.panel || !old.length) page = { ...page, parts: rest } // eslint-disable-line no-param-reassign
  else laid = refit({ ...page.box }, size, of(page.parts), { split: false })
  const { boxes, scale, moved, panel } = laid
  const by = new Map(page.parts.map((o) => [o.id, o])), inks = moved ? readableStill(page, boxes) : new Map()
  const sized = size.page
  return {
    scale, moved,
    ops: [
      update([ids(page.id)], { x: at.x, y: at.y, page: { ...sized, bleed: sized.unit === 'px' ? null : sized.unit === 'mm' ? 3 : 0.125, margin: null, safe: sized.unit === 'px' && sized.h / sized.w > 1.7 ? 'story' : null } }),
      ...boxes.map((box) => {
        const o = by.get(box.id)
        const changes = { x: round(box.x - page.box.x + at.x), y: round(box.y - page.box.y + at.y), width: round(box.width), height: round(box.height) }
        if (wordsOf(o) && Number(o.fontSize)) { changes.fontSize = round(within(Number(o.fontSize) * scale, 4, 500)); Object.assign(changes, offsetBy(o, scale)) }
        if (inks.has(box.id)) changes.foregroundColor = inks.get(box.id)
        if (Number(o.borderWidth) > 0) changes.borderWidth = round(within(Number(o.borderWidth) * scale, 0.5, 100))
        if (box.crop) { // the part of a drawing that would hang off the page is cut away; what cannot be cut hangs off it
          const svg = cutTo({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, { width: box.width / box.crop[2], height: box.height / box.crop[3] }, box.crop)
          if (svg) changes.artwork = { svg, fit: o.artwork?.fit ?? 'meet', align: o.artwork?.align ?? 'xMidYMid', ...(o.artwork?.tokens && { tokens: o.artwork.tokens }) }
          else [changes.x, changes.y, changes.width, changes.height] = [changes.x - (box.width / box.crop[2]) * box.crop[0], changes.y - (box.height / box.crop[3]) * box.crop[1], box.width / box.crop[2], box.height / box.crop[3]].map((n) => round(n))
        }
        if (kindOf(o) === 'photo') { const crop = coverCrop(o, box); if (crop) changes.design = { crop } }
        return update([ids(box.id)], changes)
      }),
      ...(panel && old.length ? [{ kind: 'delete_nodes', target: { ids: old.map((o) => ids(o.id)) } }] : []),
      ...panelOps(page, panel, at, newId, ids(page.id), group),
    ],
  }
}
const asPage = ({ width, height, said = '' }) => (/px$/.test(said) ? { unit: 'px', w: Math.round(width), h: Math.round(height) } : /^A\d/.test(said) || /mm$/.test(said) ? { unit: 'mm', w: Math.round((width * 25.4) / 96), h: Math.round((height * 25.4) / 96) } : { unit: 'in', w: round(width / 96, 3), h: round(height / 96, 3) })
const UNIT = { px: 1, in: 96, mm: 96 / 25.4 }
const inBox = (page) => ({ width: page.w * UNIT[page.unit], height: page.h * UNIT[page.unit], page })

/** The part of a photo that fills a frame without squashing it, about the middle it shows now. */
export function coverCrop(o, frame, closer = 1) {
  const W = Number(o.imageOrigWidth), H = Number(o.imageOrigHeight)
  if (!(W > 0 && H > 0 && frame.width > 0 && frame.height > 0)) return null
  const now = o.imageCrop, across = (frame.width / frame.height) * (H / W)
  const most = across > 1 ? [1, 1 / across] : [across, 1]
  const [w, h] = most.map((n) => within(n / closer, 0.02, 1))
  const cx = now ? now.x + now.w / 2 : 0.5, cy = now ? now.y + now.h / 2 : 0.5
  return { x: round(within(cx - w / 2, 0, 1 - w), 5), y: round(within(cy - h / 2, 0, 1 - h), 5), w: round(w, 5), h: round(h, 5) }
}
/** How closely a photo is cropped: 1 shows as much as the frame can. */
export function cropCloser(o) {
  const all = coverCrop({ ...o, imageCrop: null }, boxOf(o))
  return all && o.imageCrop ? round(Math.max(1, Math.max(all.w / o.imageCrop.w, all.h / o.imageCrop.h)), 3) : 1
}

const CLOCK = /\b(?:(?:half past|quarter (?:past|to)) )?\d{1,2}(?::\d{2})?\s?(?:[ap]\.?m\.?)|\b\d{1,2}:\d{2}\b|\bnoon\b|\bmidnight\b|\b(?<=\bat )\d{1,2}\b/i
const CLOCKS = new RegExp(CLOCK.source, 'gi')
// "Dinner at 7": the time of a part of the day, not of the day itself
const PART_OF_IT = /\b(?:dinner|lunch|brunch|breakfast|supper|drinks|cake|dancing|speeches|doors|show|reception|music|after-?party)(?: (?:open|opens|starts|begins|is|are))?(?: at| from|:)? $/i
const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
/** A time as it is written on a page, from how it was said: "three" → "3", "half past six pm" → "6:30 pm". Never am or pm they did not say. */
export function clockWords(said) {
  const text = String(said).toLowerCase().replace(/ o['’]clock/, '').trim()
  if (/^(?:noon|midnight)$/.test(text)) return text
  const half = /^half past (.+)$/.exec(text), past = /^quarter past (.+)$/.exec(text), to = /^quarter to (.+)$/.exec(text)
  const part = /([ap])\.?m\.?$/.exec(text)?.[1]
  const [first, second] = (half ?? past ?? to ?? [, text])[1].replace(/\s?[ap]\.?m\.?$/, '').trim().split(/[ :]/)
  let hour = NUMBER[first] ?? Number(first)
  if (!(hour >= 0 && hour <= 23)) return null
  const minutes = half ? '30' : past ? '15' : to ? '45' : second === 'thirty' ? '30' : second === 'fifteen' ? '15' : /^\d{2}$/.test(second ?? '') ? second : ''
  if (to) hour = hour === 1 ? 12 : hour - 1
  return `${hour}${minutes && minutes !== '00' ? `:${minutes}` : ''}${part ? ` ${part}m` : ''}`
}

const nearFonts = (name, count = 3, skip = []) => {
  const own = fontNamed(name)
  const pool = [...(own ? findFonts('', { feeling: own.feel }) : []), ...goesWith(name).filter(({ as }) => as === 'heading').map((one) => fontNamed(one.name)), ...findFonts('elegant'), ...findFonts('clean')]
  const out = []
  for (const font of pool) if (font && font.name !== own?.name && font.set !== 'system' && !skip.includes(font.name) && !out.includes(font.name)) out.push(font.name)
  return out.slice(0, count)
}
const measured = (ink, behind) => {
  const how = contrast(ink, behind)
  return how >= 4.5 ? '' : ` It is hard to read on ${lightOf(behind) > 0.5 ? 'that light' : 'that dark'} color.`
}

/** A drawing in one color, its shades with it. */
function drawingIn(o, hex) {
  const drawing = designDrawingOf(o)
  if (!drawing) return null
  const main = drawing.tokens.main ?? Object.values(drawing.tokens)[0]
  if (!main) return null
  const base = lightOf(main)
  const tokens = Object.fromEntries(Object.entries(drawing.tokens).map(([name, value]) => [name, /^(?:main|accent|color\d*)(?:-|$)/.test(name) || value === main ? (value === main ? hex : lighter(hex, (lightOf(value) - base) * 0.9)) : value]))
  return update([o.id], { artwork: { svg: drawing.svg, fit: o.artwork?.fit ?? 'meet', align: o.artwork?.align ?? 'xMidYMid', tokens } })
}
/** A copied page moves with its own parts, not with the page it was copied from: a copy keeps the group of the first page otherwise. */
const ownGroup = (page, ids, newId) => (page.options.groupId ? [update([page.options, ...page.parts].filter((o) => o.groupId === page.options.groupId).map((o) => ids.get(o.id)), { groupId: newId() })] : [])
const HAND = {
  cutOut: 'Cutting the background out is not on this Slatebox yet. Crop it closer, or use a picture with a plain background.',
}

/**
 * New words said on the pages that go with this one too: the story beside an invitation, the back of a card. was: the words as they
 * stood, or the piece of them that changed (from → to). → { ops, say }, nothing when no other page has them.
 */
function alsoOn(pages, page, { was, text, from = null, to = null }) {
  const same = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  const ops = [], names = []
  for (const mate of page ? setOf(pages, page).filter(({ id }) => id !== page.id) : []) {
    const words = mate.parts.filter((o) => wordsOf(o) && !o.isLocked)
    const whole = words.filter((o) => same(o.text) === same(was)), held = whole.length || from === null ? [] : words.filter((o) => wordAt(o.text, from) >= 0)
    const next = whole.length ? whole.map((o) => [o, text]) : held.length === 1 ? held.map((o) => { const at = wordAt(o.text, from); return [o, String(o.text).slice(0, at) + to + String(o.text).slice(at + from.length)] }) : []
    for (const [o, words_] of next) ops.push(saying(o, words_, mate))
    if (next.length) names.push(mate.name.toLowerCase())
  }
  const named = [...new Set(names)]
  return { ops, say: named.length ? ` The ${named.length > 2 ? 'other pages say' : `${named.join(' and the ')} ${named.length > 1 ? 'say' : 'says'}`} so too.` : '' }
}

const ACTS = {
  start: ({ input }) => ({ run: { kind: 'start', ...input } }),
  pick: ({ input }) => ({ run: { kind: 'pick', ...input } }),
  more: ({ input }) => ({ run: { kind: 'more', ...input } }),
  undo: () => ({ run: { kind: 'undo' } }),
  look: ({ input, page }) => ({ run: { kind: 'look', feel: input.feel ?? 'another look', page: page.id } }),

  size({ input, page, nodes, newId }) {
    const size = input.turn
      ? ((input.turn === 'wide') === page.size.w > page.size.h ? null : inBox({ ...page.size, w: page.size.h, h: page.size.w }))
      : input.page ? inBox(input.page) : inBox(asPage(input))
    if (!size || (Math.abs(size.width - page.box.width) < 1 && Math.abs(size.height - page.box.height) < 1)) return { say: `It is ${sizeWords(page.size)} already.` }
    const stuck = lockedOn(page)
    if (stuck.length) return { say: `${stuck[0] === page.options ? 'The page' : Cap(called([stuck[0]]))} is locked, and another size moves everything. Unlock ${stuck.length === 1 ? 'it' : `the ${stuck.length} locked things`} first, or say “make a ${page.size.w === page.size.h ? 'story' : 'square post'} of it” for a copy in another size.` }
    if (page.parts.length + 3 > MOST) return { say: `This page has ${page.parts.length} parts, more than I can lay out again in one step. Group or remove a few first.` }
    const mine = [page.id, ...page.parts.map((o) => o.id)]
    const hits = optionsOf(nodes).some((o) => !mine.includes(o.id) && !o.isComment && meets(boxOf(o), { ...page.box, width: size.width, height: size.height }))
    const at = hits ? besidePage(nodes, page, size, mine) : { x: page.box.x, y: page.box.y }
    const laid = resizeOps(page, size, at, newId)
    return { ops: [...stampPage(page), ...laid.ops], pages: [page.id],
      say: `${sizeWords(size.page)} now.${laid.moved ? ' The shape changed, so I laid the words out again.' : ''}${hits ? ' It stands beside your notes, where it has room.' : ''}`, ...(laid.moved && { lands: 'keep' }) }
  },
  sizes({ input, page, pages, nodes, newId }) {
    if ((page.parts.length + 6) * input.sizes.length + 2 > MOST) return { say: `That is more than I can lay out in one step: this page has ${page.parts.length} parts. Ask for one of them at a time.` }
    const ops = [...stampPage(page)], made = []
    const set = page.set ?? page.id
    if (!page.set) ops.push(update([page.id], { page: { set: {} } }))
    let after = { ...page, box: { ...page.box } }
    const taken = [...nodes]
    for (const [i, one] of input.sizes.entries()) {
      const size = inBox(one.page ?? asPage(one)), at = besidePage(taken, after, size)
      const ids = new Map([page.id, ...page.parts.map((o) => o.id)].map((id) => [id, newId()])), group = page.options.groupId ? newId() : undefined
      // (the order the notes are stacked in is the order their copies are named in)
      const stacked = optionsOf(nodes).filter((o) => ids.has(o.id)).map((o) => o.id)
      ops.push({ kind: 'duplicate_nodes', target: { ids: stacked }, offset: { x: at.x - page.box.x, y: at.y - page.box.y }, ids: stacked.map((id) => ids.get(id)) }, ...ownGroup(page, ids, () => group))
      const laid = resizeOps(page, size, at, newId, (id) => ids.get(id), group)
      laid.ops[0].changes.page = { ...laid.ops[0].changes.page, name: one.name, set, index: Math.max(...setOf(pages, page).map((one) => one.index)) + i + 1 }
      ops.push(...laid.ops)
      after = { ...after, box: { ...after.box, ...at, width: size.width, height: size.height } }
      taken.push({ options: { id: ids.get(page.id), xPos: at.x, yPos: at.y, width: size.width, height: size.height } })
      made.push(ids.get(page.id))
    }
    const names = input.sizes.map(({ name }) => `a ${name.toLowerCase()}`)
    return { ops, pages: made, lands: 'keep', say: `${Cap(names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])}, beside yours. The first page stays as it is.` }
  },
  addPage({ input, page, pages, nodes, newId }) {
    if (input.about) return { agent: { does: 'addPage', about: input.about, back: input.back ?? false } }
    const mates = setOf(pages, page), last = mates.at(-1)
    const at = besidePage(nodes, last, page.box), id = newId()
    const name = input.back ? 'Back' : `Page ${mates.length + 1}`
    return { pages: [id], ops: [...stampPage(page), ...(page.set ? [] : [update([page.id], { page: { set: {} } })]),
      { kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', x: at.x, y: at.y, width: page.box.width, height: page.box.height, style: { backgroundColor: page.options.backgroundColor, borderWidth: 0, role: 'background', page: { ...page.size, name, set: page.set ?? page.id, index: last.index + 1 } } }],
    say: `${input.back ? 'An empty back' : 'An empty page'}, the same size. Say what goes on it.` }
  },
  copyPage({ page, nodes, newId }) {
    const at = besidePage(nodes, page, page.box), ids = new Map([page.id, ...page.parts.map((o) => o.id)].map((id) => [id, newId()]))
    const stacked = optionsOf(nodes).filter((o) => ids.has(o.id)).map((o) => o.id)
    return { ops: [...stampPage(page), { kind: 'duplicate_nodes', target: { ids: stacked }, offset: { x: round(at.x - page.box.x), y: round(at.y - page.box.y) }, ids: stacked.map((id) => ids.get(id)) }, ...ownGroup(page, ids, newId)], say: 'A copy, beside it.' }
  },
  removePage({ page }) {
    const stuck = lockedOn(page)
    if (stuck.length) return { say: `${stuck[0] === page.options ? 'The page' : Cap(called([stuck[0]]))} is locked, so I left the page. Unlock ${stuck.length === 1 ? 'it' : `the ${stuck.length} locked things on it`} first.` }
    return { ops: [{ kind: 'delete_nodes', target: { ids: [page.id, ...page.parts.map((o) => o.id)] } }], say: `The ${page.name.toLowerCase()} is gone${page.parts.length ? `, with the ${page.parts.length === 1 ? 'one thing' : `${page.parts.length} things`} on it` : ''}.` }
  },
  pageOrder({ input, page, pages }) {
    const mates = setOf(pages, page)
    if (mates.length < 2) return { say: 'There is only one page.' }
    const to = input.to < 0 ? mates.length : Math.min(input.to, mates.length)
    const next = mates.filter((one) => one.id !== page.id)
    next.splice(to - 1, 0, page)
    if (next.every((one, i) => one.id === mates[i].id)) return { say: 'It is there already.' }
    // the places they stand in stay; the pages trade them, each with its own width
    const row = mates.every(({ box }) => Math.abs(box.y - mates[0].box.y) < 4)
    const gaps = mates.slice(1).map(({ box }, i) => box.x - mates[i].box.x - mates[i].box.width)
    let x = mates[0].box.x
    return { say: `It is page ${to} now.`, ops: next.flatMap((one, i) => {
      const at = row ? { x: round(x) } : {}
      x += one.box.width + (gaps[i] ?? 0)
      return [update([one.id], { page: { index: i }, ...(at.x !== undefined && at.x !== one.box.x && at) })]
    }) }
  },

  words({ input, notes, page, pages }) {
    if (input.clock) {
      const said = clockWords(input.clock)
      if (!said) return { say: 'What time is that?' }
      const times = page.parts.filter((o) => wordsOf(o)).flatMap((o) => [...String(o.text).matchAll(CLOCKS)].map((match) => ({ o, at: match.index, was: match[0] }))).sort((x, y) => (Number(y.o.fontSize) || 0) - (Number(x.o.fontSize) || 0))
      const { of } = input, more = of && `${Cap(of)} at ${said}`
      // whose time it is: "dinner is at 7" is not the wedding's three o'clock
      const near = of ? times.filter(({ o, at }) => { const word = wordAt(o.text, of); return word >= 0 && (at > word ? !times.some((other) => other.o === o && other.at > word && other.at < at) : !times.some((other) => other.o === o && other.at > word)) }) : []
      const about = of && !near.length && page.parts.some((o) => wordsOf(o) && wordAt(o.text, of) >= 0)
      const whole = times.filter(({ o, at }) => !PART_OF_IT.test(String(o.text).slice(0, at)))
      const meant = near.length ? near : !of || (about && times.length === 1) ? (whole.length ? whole : times) : []
      if (times.length && !meant.length) return { ask: `The page does not say when ${/^doors$/.test(of) ? 'the doors open' : `${/^(?:dinner|lunch|brunch|breakfast)$/.test(of) ? '' : 'the '}${of} is`}. Its time is ${times[0].was}, and I left it.`, choices: [`add “${more}”`, `it starts at ${said}`] }
      if (new Set(meant.map(({ was }) => was.toLowerCase())).size > 1) return { ask: `There are ${meant.length} times on the page. Which one?`, choices: meant.slice(0, 3).map(({ was }) => `change “${was}” to “${said}”`) }
      const [time] = meant, on = time?.o
      if (on?.isLocked) return LOCKED
      if (!on) {
        const day = thingsSaid(page, 'the date')[0]
        if (of || !day) return { ask: day ? `There is no time on the page yet. Where does ${of} go?` : 'There is no day or time on the page yet. Where does it go?', choices: [`add “${more || said}” under the ${day ? 'date' : 'headline'}`] }
        if (day.isLocked) return LOCKED
        const text = `${String(day.text).trimEnd()} at ${said}`
        const too = alsoOn(pages, page, { was: day.text, text })
        return { ops: [saying(day, text, page), ...too.ops], notes: [day.id], say: `Added: ${quoted(text)}.${too.say}` }
      }
      const { was, at } = time, half = /([ap]\.?m\.?)$/i.exec(was)?.[1]
      const next = /m$|noon|midnight/.test(said) || !half ? said : `${said}${/\s[ap]/i.test(was) ? ' ' : ''}${half}`
      if (was === next) return { say: `It says ${was} already.` }
      const text = String(on.text).slice(0, at) + next + String(on.text).slice(at + was.length), too = alsoOn(pages, page, { was: on.text, text, from: was, to: next })
      return { ops: [saying(on, text, page), ...too.ops], notes: [on.id], say: `${was} is ${next} now.${too.say}` }
    }
    const [on] = notes
    if (!on) return { say: 'Which words?' }
    if (on.isLocked) return LOCKED
    if (input.whole) { const too = alsoOn(pages, page, { was: on.text, text: input.to }); return { ops: [saying(on, input.to, page), ...too.ops], notes: [on.id], say: `It says ${quoted(input.to)} now.${too.say}` } }
    const at = input.word ? alone(input.from, 'u').exec(on.text)?.index ?? -1 : wordAt(on.text, input.from)
    if (at < 0) return { say: `I do not see ${quoted(input.from)} there.` }
    const text = String(on.text).slice(0, at) + input.to + String(on.text).slice(at + input.from.length)
    const too = alsoOn(pages, page, { was: on.text, text, from: input.from, to: input.to })
    return { ops: [saying(on, text, page), ...too.ops], notes: [on.id], say: `${quoted(String(on.text).slice(at, at + input.from.length))} is ${quoted(input.to)} now.${too.say}` }
  },
  rewrite({ input, notes, page, pages }) {
    if (!input.takes) return open(notes).length ? { agent: { does: 'rewrite', how: input.how } } : LOCKED
    const free = new Map(open(notes).map((o) => [o.id, o]))
    const takes = input.takes.map((take, i) => ({ id: `take-${i + 1}`, name: take.name, ops: take.words.filter((one) => free.has(one.id)).flatMap((one) => [saying(free.get(one.id), one.text, page), ...alsoOn(pages, page, { was: free.get(one.id).text, text: one.text }).ops]), words: take.words.map((one) => one.text) })).filter(({ ops }) => ops.length)
    return takes.length ? { takes, say: `${takes.length === 3 ? 'Three ways' : 'Here is a way'} to say it, beside yours. Yours stays as it is until you choose.` } : LOCKED
  },
  addWords({ input, page, pages, newId }) {
    if (!input.text) return { agent: { does: 'addWords', what: input.what, side: input.side ?? null } }
    const words = page.parts.filter((o) => kindOf(o) === 'words')
    const named = input.by && !/^(?:it|this)$/i.test(input.by) ? thingsSaid(page, input.by)[0] : null
    const by = named ?? [...words].sort((a, b) => boxOf(b).y - boxOf(a).y)[0]
    const size = by ? Number(by.fontSize) || 14 : round(page.box.width / 24)
    const near = by ? boxOf(by) : { x: page.box.x + page.box.width * 0.1, y: page.box.y + page.box.height * 0.45, width: page.box.width * 0.8, height: 0 }
    const needs = lengthOf(input.text, size, 0.6)
    let { x, width } = by && input.side === 'beside' ? { x: near.x, width: page.box.width * 0.8 } : widened(by ? { ...near, x: near.x + insetOf(by) * near.width, width: near.width * (1 - 2 * insetOf(by)) } : near, by?.textXAlign, needs, page)
    // (a plan makes no note under 20 high: slateboxjs/operations)
    const height = Math.max(20, round(size * 1.7 * Math.max(1, Math.ceil(needs / width))))
    const gap = size * 0.4, foot = page.box.y + page.box.height * 0.975
    let y = input.side === 'above' ? near.y - height - gap : near.y + near.height + gap
    const step = input.side === 'above' ? -1 : 1
    // (what the words beside them lie on already is no hindrance)
    const solid = page.parts.filter((o) => kindOf(o) !== 'note' && !(boxOf(o).width > page.box.width * 0.9) && (o === by || kindOf(o) === 'words' || !meets(boxOf(o), near))).map(boxOf)
    for (let i = 0; i < 40; i += 1) {
      const hit = solid.find((b) => meets(b, { x, y, width, height }))
      if (!hit) break
      y = step > 0 ? hit.y + hit.height + gap : hit.y - height - gap
    }
    let full = y < page.box.y || y + height > (step > 0 ? foot : page.box.y + page.box.height), up = null
    if (full && by && step > 0) {
      // no room under the last line: it, and the lines right above it, make room by going up together
      const last = [by, ...under(by, page)].sort((a, b) => boxOf(b).y + boxOf(b).height - boxOf(a).y - boxOf(a).height)[0]
      up = raised(last, boxOf(last).y + boxOf(last).height + gap + height - foot, page, { x, y: foot - height, width, height })
      if (up) { y = foot - height; full = false }
    }
    // nor there: beside the last line, where that is free
    const row = full && by && step > 0 ? [near.x + near.width + gap, near.x - gap - needs].map((at) => ({ x: at, y: near.y + (near.height - height) / 2, width: needs, height })).find((b) => needs < page.box.width * 0.6 && b.x >= page.box.x + page.box.width * 0.04 && b.x + needs <= page.box.x + page.box.width * 0.96 && b.y >= page.box.y && b.y + height <= page.box.y + page.box.height && !solid.some((one) => meets(one, b))) : null
    if (row) {
      ;({ x, y, width } = row)
      full = false
    } else if (full) {
      y = within(near.y + near.height + gap, page.box.y, page.box.y + page.box.height - height)
      full = solid.some((b) => meets(b, { x, y, width, height }))
    }
    const id = newId(), colors = colorsOf(page)
    return { notes: [id], ops: [...stampPage(page), ...(up ?? []), { kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: input.text, x: round(x), y: round(y), width: round(width), height, style: {
      backgroundColor: 'transparent', borderWidth: 0, foregroundColor: by ? inkOf(by) : colors.ink, fontSize: size, ...(by?.fontFamily && { fontFamily: by.fontFamily }), ...(by?.fontWeight && { fontWeight: by.fontWeight }), textXAlign: by?.textXAlign ?? 'middle', textYAlign: 'middle', ...(page.options.groupId && { groupId: page.options.groupId }), design: { page: page.id, part: 'Words' } } }],
    say: `Added ${quoted(input.text)}${setOf(pages, page).some((mate) => mate.id !== page.id && mate.parts.some((o) => wordsOf(o))) ? `, on the ${page.name.toLowerCase()} only` : ''}.${full ? ' The page is full there, so it lies over something. Move it, or take something out.' : ''}` }
  },
  font({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    if (input.as) {
      const [from] = page ? thingsSaid(page, input.as).filter((o) => !free.includes(o)) : []
      if (!from) return { say: `Which font is that? I do not see ${input.as}.` }
      return { ops: [update(free.map((o) => o.id), { fontFamily: from.fontFamily, ...(from.fontWeight && { fontWeight: from.fontWeight }) })], say: `Set in ${from.fontFamily}, as ${input.as}.` }
    }
    if (input.font) return free.every((o) => o.fontFamily === input.font) ? { say: `It is ${input.font} already.` } : { ops: [update(free.map((o) => o.id), { fontFamily: input.font })], say: `${free.length > 2 && page && page.parts.every((o) => kindOf(o) !== 'words' || free.includes(o)) ? 'Every word on the page' : Cap(called(free))}, set in ${input.font}.` }
    const names = input.like ? findFonts(input.like).map(({ name }) => name).filter((name) => name !== free[0].fontFamily && !(input.skip ?? []).includes(name)).slice(0, 3) : nearFonts(free[0].fontFamily, 3, input.skip)
    return { say: 'Three fonts, beside yours. Yours stays as it is until you choose.', takes: names.map((name) => ({ id: name, name, ops: [update(free.map((o) => o.id), { fontFamily: name })] })) }
  },
  textSize({ input, notes, page }) {
    const free = open(notes).filter((o) => wordsOf(o))
    if (!free.length) return notes.length ? LOCKED : { say: 'Which words?' }
    const now = Number(free[0].fontSize) || 14
    const by = input.size ? input.size / now : input.times ?? (input.by === 'smaller' ? 1 / shareOf(input) : shareOf(input))
    const next = round(within(now * by, 4, 500), !input.size && now >= 24 ? 0 : 1) // a big size is a whole number, as people say it
    if (next === now) return { say: `It is ${now} already.` }
    // several pieces at once grow as far as they fit: past that they would run over each other, or the canvas would draw them smaller again
    let grow = next / now, way = 'middle'
    // one piece grows both ways, else up, else down, else it moves what stands under it down
    if (page && grow > 1.04 && free.length === 1 && !input.size) {
      let best = 0
      for (const one of ['middle', 'up', 'down', 'push']) { let by = next / now; while (by > 1.04 && crowded(free, page, by, one)) by -= 0.02; if (by > best + 0.03) { best = by; way = one } }
      grow = best
      if (grow <= 1.04) return { say: 'It is as big as this page has room for. Take something out, or give the page a larger size.' }
    } else if (page && grow > 1 && free.length > 1 && !input.size) { const least = 1.04; while (grow > least && crowded(free, page, grow)) grow -= 0.02; if (grow <= least) return { say: 'They are as big as this page has room for. Take something out, or give the page a larger size.' } }
    const most = grow < next / now - 0.001
    return { ops: free.map((o) => {
      const size = round(within((Number(o.fontSize) || 14) * grow, 4, 500), 1), box = grownBox(o, grow, page)
      const height = round(Math.max(box.height * (grow > 1 ? grow : 1), size * 1.35)), wider = box.width > boxOf(o).width + 1
      return update([o.id], { fontSize: size, ...offsetBy(o, grow), ...(wider && { x: round(box.x), width: round(box.width) }), ...(height > box.height + 1 && { height, y: round(box.y - (height - box.height) * UPWARD[way]) }) })
    }).concat(way === 'push' ? under(free[0], page).map((o) => update([o.id], { y: round(boxOf(o).y + boxOf(free[0]).height * (grow - 1)) })) : []), say: most ? `${Cap(called(free))}: bigger, as far as the page has room.` : `${Cap(called(free))}: ${next > now ? 'bigger' : 'smaller'}, from ${now} to ${next}.`, slider: { label: ['Smaller', 'Bigger'], from: round(Math.max(4, now * 0.5)), to: round(now * 2.2), value: next, key: 'size', step: next > 40 ? 1 : 0.5, input: {} } }
  },
  textStyle({ input, notes }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const { spacing, more, thing, ...style } = input
    const ids = free.map((o) => o.id)
    if (spacing === 'letters') { const next = round(within((Number(free[0].letterSpacing) || 0) + (more ? 0.05 : -0.03), -0.1, 1), 3); return { ops: [update(ids, { letterSpacing: next })], say: `${more ? 'More' : 'Less'} space between the letters.` } }
    if (spacing === 'lines') { const next = round(within((Number(free[0].lineHeight) || 1.3) + (more ? 0.2 : -0.15), 0.8, 3), 2); return { ops: [update(ids, { lineHeight: next })], say: `${more ? 'More' : 'Less'} space between the lines.` } }
    const said = style.textTransform === 'uppercase' ? 'All capitals' : style.textTransform === 'lowercase' ? 'All lowercase' : style.fontStyle === 'italic' ? 'Italic' : style.fontWeight >= 600 ? 'Bold' : 'Plain'
    return { ops: [update(ids, style)], say: `${said} now.` }
  },
  fitWords({ notes, page }) {
    const free = open(notes).filter((o) => wordsOf(o))
    if (!free.length) return notes.length ? LOCKED : { say: 'There are no words to fit.' }
    return { ops: [...(page ? stampPage(page) : []), update(free.map((o) => o.id), { design: { fit: 'shrink' } })], say: `${free.length === 1 ? 'The words shrink' : `All ${free.length} pieces of text shrink`} to fit ${free.length === 1 ? 'their box' : 'their boxes'}.` }
  },
  color({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const set = (hex) => free.map((o) => (designDrawingOf(o) && !wordsOf(o) ? drawingIn(o, hex) : filled(o) ? update([o.id], { backgroundColor: hex, ...(wordsOf(o) && contrast(inkOf(o) ?? '#000000', hex) < 4.5 && { foregroundColor: lightOf(hex) > 0.5 ? '#141414' : '#ffffff' }) }) : update([o.id], { foregroundColor: hex }))).filter(Boolean)
    const [one] = free, now = filled(one) ? one.backgroundColor : inkOf(one)
    let hex = input.color
    if (input.shift) hex = lighter(now, input.shift === 'darker' ? -0.12 : 0.12)
    if (input.as) {
      const [from] = page ? thingsSaid(page, input.as) : []
      const drawing = from && designDrawingOf(from)
      hex = from ? drawing ? drawing.tokens.accent ?? drawing.tokens.main ?? Object.values(drawing.tokens)[0] : filled(from) ? from.backgroundColor : inkOf(from) : null
      if (!hex) return { say: `Which color is that? I do not see ${input.as}.` }
    }
    if (hex) return { ops: merged(set(hex)), say: `${Cap(called(free))}: ${input.said ?? (input.as ? `the color of ${input.as}` : input.shift ?? colorWord(hex).toLowerCase())}.${page && !filled(one) && wordsOf(one) ? measured(hex, colorsOf(page).paper) : ''}` }
    const { paper, ink, others } = page ? colorsOf(page) : { paper: '#ffffff', ink: '#141414', others: ['#c8372d', '#2b62b8', '#2f7d4f'] }
    const pool = [...new Set([...others, ink, '#c8372d', '#2b62b8', '#2f7d4f'])].filter((c) => c !== now && (filled(one) || contrast(c, paper) >= 3)).slice(0, 3)
    return { say: 'Three colors, beside yours. Yours stays as it is until you choose.', takes: pool.map((c) => ({ id: c, name: colorWord(c), ops: merged(set(c)) })) }
  },
  colors({ input, page }) {
    const palette = input.palette ? paletteNamed(input.palette) : input.colors ? fromColors(input.colors, page) : null
    if (palette) { const ops = repaint(page, palette); return ops.length ? { ops: ops.slice(0, MOST), say: `${palette.name ? `${palette.name} colors` : 'In your colors'} now. Photos keep their own.` } : { say: 'It has those colors already.' } }
    const takes = threePalettes(page, { feel: input.feel ?? null, skip: input.skip ?? [] }).map((one) => ({ id: one.id, name: one.name, ops: repaint(page, one).slice(0, MOST) })).filter(({ ops }) => ops.length)
    return { takes, say: `${takes.length === 3 ? 'Three' : 'These'}, beside yours. Yours stays as it is until you choose.` }
  },
  brand({ input, page, pages, kit }) {
    if (!kit) return { need: 'brand' }
    if (!kit.hasKit || !kit.style) return { ask: 'I do not have your brand yet. Give me your website and I will read it, or go on without.', choices: ['Go on without'], need: 'website' }
    const { style } = kit, all = input.all ? pages : [page], ops = []
    for (const one of all) {
      const now = colorsOf(one)
      const paper = style.background ?? style.note?.backgroundColor ?? '#ffffff', accent = style.heading?.backgroundColor ?? style.note?.backgroundColor ?? now.others[0] ?? '#141414'
      const ink = [style.note?.foregroundColor, style.heading?.backgroundColor, '#141414', '#ffffff'].find((hex) => hex && contrast(hex, paper) >= 4.5)
      ops.push(...repaint(one, { paper, ink, accent, accent2: style.note?.backgroundColor ?? accent, soft: lighter(accent, lightOf(accent) > 0.5 ? -0.15 : 0.3) }))
      const heads = thingsSaid(one, 'the names'), rest = one.parts.filter((o) => kindOf(o) === 'words' && !heads.includes(o))
      const font = (list, name) => { const ids = open(list).filter((o) => name && o.fontFamily !== name).map((o) => o.id); if (ids.length) ops.push(update(ids, { fontFamily: name })) }
      font(heads, style.headingFont ?? style.noteFont)
      font(rest, style.noteFont)
    }
    if (!ops.length) return { say: 'It has your brand already.' }
    if (ops.length > MOST) return { say: 'That is more than one step. Ask for one page at a time.' }
    return { ops, say: `Your brand's colors${style.headingFont || style.noteFont ? ' and fonts' : ''}, on ${all.length === 1 ? 'the page' : `${all.length} pages`}.`, ...(all.length > 1 && { lands: 'keep' }) }
  },
  background({ input, page }) {
    if (page.options.isLocked) return LOCKED
    const colors = colorsOf(page)
    const ops = repaint(page, { paper: input.color, ink: lightOf(input.color) > 0.5 ? '#141414' : '#ffffff' }, { only: 'paper' })
    const inked = ops.filter(({ changes }) => changes.foregroundColor).reduce((sum, { target }) => sum + target.ids.length, 0)
    return ops.length ? { ops, say: `On ${input.said ?? 'that color'} now.${inked ? ` I changed the color of ${several(inked, 'line')} so ${inked === 1 ? 'it stays' : 'they stay'} readable.` : ''}` } : { say: `It is ${colorWord(colors.paper)} already.` }
  },

  findPicture: ({ input }) => ({ card: 'pictures', props: { query: input.query } }),
  ownPhoto: ({ input, page }) => ({ card: 'photos', props: { page: page.id, ...(input.behind && { behind: true }) } }),
  swap: ({ input, notes }) => (notes[0]?.isLocked ? LOCKED : { card: input.other ? 'pictures' : 'photos', props: { note: notes[0].id, ...(input.other && { query: input.other }) } }),
  crop({ input, notes }) {
    const [o] = notes
    if (!o || o.isLocked) return LOCKED
    const box = boxOf(o), now = cropCloser(o)
    if (!coverCrop(o, box)) return { say: 'I cannot tell how large that picture is. Press Crop above it and drag.' }
    if (input.shape) {
      const [a, b] = { square: [1, 1], portrait: [4, 5], landscape: [3, 2], wide: [16, 9] }[input.shape]
      const width = Math.min(box.width, (box.height * a) / b), height = (width * b) / a
      const next = { x: round(box.x + (box.width - width) / 2), y: round(box.y + (box.height - height) / 2), width: round(width), height: round(height) }
      return { ops: [update([o.id], { ...next, design: { crop: coverCrop(o, next, now) } })], say: `Cropped to a ${input.shape === 'wide' ? 'wide picture' : input.shape}.` }
    }
    const step = { little: 1.12, some: 1.3, lot: 1.7 }[input.much] ?? 1.3
    const next = round(within(input.closer ?? (input.by === 'wider' ? now / step : now * step), 1, 4), 2)
    if (next === now) return { say: 'It shows all it can. A smaller frame shows more of the picture around it.' }
    return { ops: [update([o.id], { design: { crop: coverCrop(o, box, next) } })], say: `Cropped ${next > now ? 'closer' : 'wider'}.`, slider: { label: ['Wider', 'Closer'], from: 1, to: 4, value: next, key: 'closer', step: 0.02, input: {} } }
  },
  fillPage({ notes, page, newId }) {
    const [o] = notes
    if (!o || o.isLocked) return LOCKED
    if (!page) return { say: 'It is not on a page.' }
    const box = { x: page.box.x, y: page.box.y, width: page.box.width, height: page.box.height }, crop = coverCrop(o, box)
    const words = page.parts.filter((one) => kindOf(one) === 'words' && !filled(one)), base = [...stampPage(page), update([o.id], { ...box, rotationAngle: 0, ...(crop && { design: { crop } }) })]
    const veil = words.length ? veilFor(words, page) : null, had = page.parts.find(isVeil)
    // the words were chosen for the page's color: a layer of it between them and the photo lets them read on any photo
    if (!veil || had) return { ops: [...base, ...(had ? [update([had.id], { order: 'back' })] : []), ...behind([o.id], page)], say: `It fills the page, behind everything else.${words.length && !had ? ' Check that the words still read well on it.' : ''}` }
    const id = newId()
    return { ops: [...base, { kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', ...box, style: { backgroundColor: page.options.backgroundColor, opacity: veil.share, borderWidth: 0, role: 'backdrop', ...(page.options.groupId && { groupId: page.options.groupId }), design: { page: page.id, part: VEIL } } }, update([id], { order: 'back' }), ...behind([o.id], page)], say: 'It fills the page, behind everything else, with some of the page\'s color over it so the words read. Take that layer away if you like the photo clear.' + (veil.sure ? '' : ' Check that all of them do.') }
  },
  cutOut: ({ notes, can }) => (notes[0]?.isLocked ? LOCKED : can?.cutOut ? { run: { kind: 'cutOut', note: notes[0].id } } : { say: HAND.cutOut }),
  fade({ input, notes }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const now = Number(free[0].opacity ?? 1), step = { little: 0.12, some: 0.35, lot: 0.6 }[input.much] ?? 0.25
    const next = round(within(input.to ?? (input.less ? now + 0.25 : now - step), 0.1, 1), 2)
    if (next === now) return { say: now === 1 ? 'It is solid already.' : 'It is as faint as I would make it.' }
    return { ops: [update(free.map((o) => o.id), { opacity: next })], say: next < now ? `Faded to ${Math.round(next * 100)}%.` : `${Math.round(next * 100)}% solid now.`, slider: { label: ['Fainter', 'Solid'], from: 0.1, to: 1, value: next, key: 'to', step: 0.05, input: {} } }
  },
  draw: ({ input }) => ({ agent: { does: 'draw', describe: input.describe } }),
  redraw: ({ input }) => ({ agent: { does: 'redraw', how: input.how || 'another way' } }),
  recolorDrawing({ input, notes, page }) {
    const free = open(notes).filter((o) => designDrawingOf(o))
    if (!free.length) return notes.some((o) => o.isLocked) ? LOCKED : { say: 'That drawing has no colors to change. Ask me to draw it again.' }
    const hex = input.color ?? (page ? [colorsOf(page).others.find((c) => c !== free[0].artwork?.tokens?.main), colorsOf(page).ink].find(Boolean) : null)
    const ops = hex ? free.map((o) => drawingIn(o, hex)).filter(Boolean) : []
    return ops.length ? { ops, say: `${Cap(called(free))}: ${input.said ?? 'in the page’s own colors'} now, its shades with it.` } : { say: 'That drawing has no colors to change. Ask me to draw it again.' }
  },

  move({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const box = around(free), frame = page?.box ?? { x: box.x - 400, y: box.y - 400, width: 800 + box.width, height: 800 + box.height }
    if (kindOf(free[0]) === 'page') return input.way && page ? shift(open([page.options, ...page.parts]), stepOf(input, frame), `Moved the page ${input.way}.`) : { say: 'Drag the page where you want it.' }
    let dx = 0, dy = 0
    if (input.spot) {
      const edge = Math.min(frame.width, frame.height) * 0.06, [ax, ay] = input.spot
      if (ax !== null) dx = frame.x + edge + (frame.width - 2 * edge - box.width) * ax - box.x
      if (ay !== null) dy = frame.y + edge + (frame.height - 2 * edge - box.height) * ay - box.y
    } else [dx, dy] = stepOf(input, frame)
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return { say: 'It is there already.' }
    const next = { ...box, x: box.x + dx, y: box.y + dy }
    const over = page ? page.parts.filter((o) => !notes.includes(o) && kindOf(o) !== 'note' && !(boxOf(o).width > page.box.width * 0.9) && !meets(boxOf(o), box) && meets(boxOf(o), next)) : []
    return shift(free, [dx, dy], `Moved${input.way ? ` ${input.way}` : ''}.${over.length ? ` It touches ${called([over[0]])} now.` : ''}`)
  },
  resize({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const now = boxOf(free[0]).width
    const by = input.width ? input.width / now : input.times ?? (input.by === 'smaller' ? 1 / shareOf(input) : shareOf(input))
    if (kindOf(free[0]) === 'page') return { say: `The page is ${sizeWords(page.size)}. Say another size (“make it ${page.size.unit === 'px' ? 'a story' : page.size.unit === 'mm' ? 'A4' : '11 x 17'}”), or what on it should be ${by > 1 ? 'bigger' : 'smaller'} (“make the names ${by > 1 ? 'bigger' : 'smaller'}”).` }
    const all = around(free), cx = all.x + all.width / 2, cy = all.y + all.height / 2
    const ops = free.map((o) => { const b = boxOf(o); return update([o.id], { x: round(cx + (b.x - cx) * by), y: round(cy + (b.y - cy) * by), width: round(b.width * by), height: round(b.height * by), ...(wordsOf(o) && { fontSize: round((Number(o.fontSize) || 14) * by) }) }) })
    const wide = page && all.width * by > page.box.width * 1.02
    return { ops, say: `${by > 1 ? 'Bigger' : 'Smaller'} now.${wide ? ' It runs past the page, and is cut off there.' : ''}`, slider: { label: ['Smaller', 'Bigger'], from: round(now * 0.4), to: round(now * 2.5), value: round(now * by), key: 'width', step: 1, input: {} } }
  },
  turn({ input, notes }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const now = Number(free[0].rotate?.rotationAngle ?? free[0].rotationAngle ?? 0), next = round(input.to ?? now + input.by)
    if (next === now) return { say: 'It is straight already.' }
    return { ops: [update(free.map((o) => o.id), { rotationAngle: ((next + 540) % 360) - 180 })], say: next === 0 ? 'Straight now.' : `Turned ${Math.abs(round(next - now))} degrees.`, slider: { label: ['Left', 'Right'], from: -45, to: 45, value: within(next, -45, 45), key: 'to', step: 1, input: {} } }
  },
  order({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const ids = free.map((o) => o.id)
    if (['front', 'front of'].includes(input.to)) return { ops: [update(ids, { order: 'front' })], say: 'In front now.' }
    return { ops: page ? behind(ids, page) : [update(ids, { order: 'back' })], say: input.than ? `Behind ${input.than} now.` : 'Behind everything else on the page.' }
  },
  align({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    if (free.length > 1 && !input.page) {
      const box = around(free), side = input.side ?? (box.height > box.width ? 'left' : 'top')
      return { ops: [{ kind: 'arrange_nodes', target: { ids: free.map((o) => o.id) }, layout: `align-${side}` }], say: `Lined up ${['middle', 'center'].includes(side) ? 'through the middle' : `on the ${side}`}.` }
    }
    if (!page) return { say: 'Select two or more things to line up.' }
    const box = around(free), edge = page.box.width * 0.06
    const dx = input.side === 'left' ? page.box.x + edge - box.x : input.side === 'right' ? page.box.x + page.box.width - edge - box.x - box.width : page.box.x + (page.box.width - box.width) / 2 - box.x
    return Math.abs(dx) < 1 ? { say: 'It is there already.' } : shift(free, [dx, 0], input.side === 'center' ? 'In the middle of the page, side to side.' : `On the ${input.side} of the page.`)
  },
  space({ input, notes }) {
    const free = open(notes)
    if (free.length < 3) return { say: 'Select three or more things to space evenly.' }
    const box = around(free), down = input.way ? input.way === 'down' : box.height > box.width
    return { ops: [{ kind: 'arrange_nodes', target: { ids: free.map((o) => o.id) }, layout: down ? 'distribute-vertical' : 'distribute-horizontal' }], say: `Even spaces ${down ? 'down' : 'across'}.` }
  },
  group({ input, notes, page, newId }) {
    const ids = notes.map((o) => o.id)
    if (input.off) return notes.some((o) => o.groupId) ? { ops: [...(page ? stampPage(page) : []), update(ids, { groupId: null })], say: 'They move on their own now.' } : { say: 'They are not in a group.' }
    return ids.length < 2 ? { say: 'Select two or more things to group.' } : { ops: [...(page ? stampPage(page) : []), update(ids, { groupId: newId() })], say: `${ids.length} things move as one now.` }
  },
  lock: ({ input, notes }) => ({ ops: [update(notes.map((o) => o.id), { locked: !input.off })], say: input.off ? 'Unlocked.' : notes.some((o) => kindOf(o) === 'page') ? 'The page and everything on it stay as they are until you unlock it.' : `${Cap(called(notes))} ${notes.length === 1 ? 'stays where it is until you unlock it' : 'stay where they are until you unlock them'}.` }),
  copyThing({ input, notes, page }) {
    const box = around(notes), gap = 12, side = input.side ?? 'right'
    // no side named and no room beside it on the page: a step down and across, so the copy is on the page and can be seen
    const room = input.side || !page || box.x + box.width * 2 + gap <= page.box.x + page.box.width
    const offset = !room ? [24, 24] : { right: [box.width + gap, 0], left: [-box.width - gap, 0], bottom: [0, box.height + gap], top: [0, -box.height - gap] }[side]
    return kindOf(notes[0]) === 'page' && page ? null : { ops: [{ kind: 'duplicate_nodes', target: { ids: notes.map((o) => o.id) }, offset: { x: round(offset[0]), y: round(offset[1]) } }], say: room ? 'Another one, beside it.' : 'Another one, just over it.' }
  },
  remove({ notes, named }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    return { ops: [{ kind: 'delete_nodes', target: { ids: free.map((o) => o.id) } }], say: `${Cap(called(free))} ${free.length === 1 ? 'is' : 'are'} gone.`, ...(named && { lands: 'keep' }) }
  },

  check: ({ page }) => ({ card: 'check', props: { page: page.id } }),
  download: ({ input, page }) => ({ card: 'download', props: { page: page.id, ...(input.as && { format: input.as }) } }),
  print: ({ input, page }) => ({ card: 'download', props: { page: page.id, format: 'pdf', print: true, ...(input.perSheet && { perSheet: input.perSheet }) } }),
  share: ({ input }) => ({ card: 'share', props: { ...(input.anyone && { anyone: true }) } }),
  present: ({ page, pages }) => ({ card: 'present', props: { pages: setOf(pages, page).map(({ id }) => id) } }),
  sendOut: ({ input, page }) => ({ card: 'send', props: { page: page.id, to: input.to ?? 'Canva' } }),
}

/** About how long the longest line of these words is, and the space a note keeps at its sides. */
const lengthOf = (text, size, each) => Math.max(...String(text).split('\n').map((line) => line.length)) * size * each + size * 1.4
// (a letter's width by its kind, as a share of the size: "Ana & Bo" is one line where eight wide letters would be two)
const WIDTHS = [[/[ilj.,:;'’|!1tfr\s()-]/u, 0.34], [/[mwMW@]/u, 0.88], [/&/u, 0.75], [/\p{Lu}/u, 0.64]]
const eachOf = (text) => { const all = [...String(text).replace(/\n/g, '')]; return all.reduce((sum, letter) => sum + (WIDTHS.find(([kind]) => kind.test(letter))?.[1] ?? 0.56), 0) / Math.max(1, all.length) }
const insetOf = (o) => Number(o.textBox?.x) || 0
/** A box as wide as its words need, from the side they stand on, inside the page's margin and clear of what it must not reach. */
function widened(box, side, needs, page, { inset = 0, clear = [] } = {}) {
  const margin = Math.min(page.box.width * 0.06, Math.max(0, box.x - page.box.x), Math.max(0, page.box.x + page.box.width - box.x - box.width))
  const middle = box.x + box.width / 2, beside = clear.filter((b) => b.y < box.y + box.height - 2 && box.y < b.y + b.height - 2 && !meets(b, box))
  const from = Math.max(page.box.x + margin, ...beside.filter((b) => b.x + b.width <= box.x + 1).map((b) => b.x + b.width + 4))
  const to = Math.min(page.box.x + page.box.width - margin, ...beside.filter((b) => b.x >= box.x + box.width - 1).map((b) => b.x - 4))
  const room = side === 'left' ? to - box.x : side === 'right' ? box.x + box.width - from : 2 * Math.min(middle - from, to - middle)
  const width = Math.max(box.width, Math.min(needs, room))
  // (a design's words keep a share of their box clear at each side: a wider one starts that much sooner, and the letters stay in line)
  const more = (width - box.width) * inset, x = side === 'left' ? box.x - more : side === 'right' ? box.x + box.width - width + more : middle - width / 2
  return { width, x: Math.max(page.box.x, Math.min(page.box.x + page.box.width - width, x)) }
}
/** How many lines words take in a width, a line broken only between words; Infinity when one word alone is too long. */
function linesIn(text, wide) {
  let rows = 0
  for (const line of String(text).split('\n')) {
    let at = 0
    rows += 1
    for (const word of line.split(' ')) { if (word.length > wide) return Infinity; if (at && at + 1 + word.length > wide) { rows += 1; at = word.length } else at += (at ? 1 : 0) + word.length }
  }
  return rows
}
/**
 * Other words in a piece's place. Longer ones get a wider box, then a higher one, as far as there is room, and only then a
 * smaller size: left to the canvas they are broken into lines at the old size and squeezed, a headline off its page.
 */
function saying(o, text, page) {
  const box = boxOf(o), size = Number(o.fontSize) || 14, was = Math.max(1, ...String(o.text).split('\n').map((line) => line.length))
  if (!page || filled(o) || o.rotate?.rotationAngle || o.rotationAngle || text.length <= String(o.text).length) return update([o.id], { text })
  const each = Math.min(within(box.width / was / size, 0.5, 0.7), Math.max(0.42, eachOf(text))), needs = lengthOf(text, size, each), lines = Number(o.lineHeight) || 1.3
  if (needs <= box.width) return update([o.id], { text })
  const others = page.parts.filter((p) => p.id !== o.id && ['words', 'photo'].includes(kindOf(p))), clear = others.map((p) => (wordsOf(p) ? letters(p) : boxOf(p)))
  const { x, width } = widened(box, o.textXAlign, needs, page, { inset: insetOf(o), clear: others.map(boxOf) })
  const rows = (at) => linesIn(text, (width * 0.92 - 10) / (at * each)), tall = (at) => rows(at) * at * lines + 10
  const middle = box.y + box.height / 2, inWay = clear.filter((b) => b.x < x + width && x < b.x + b.width)
  // a picture beside the words, over or under them, is not grown onto (one they lie on already is no hindrance)
  const art = page.parts.filter((p) => kindOf(p) === 'drawing').map(boxOf).filter((b) => b.x < x + width && x < b.x + b.width && (b.y > middle || b.y + b.height < middle))
  const roomUnder = Math.max(0, Math.min(Infinity, ...art.filter((b) => b.y > middle).map((b) => b.y)) - box.y - box.height), roomOver = Math.max(0, box.y - Math.max(-Infinity, ...art.filter((b) => b.y < middle).map((b) => b.y + b.height)))
  const down = Math.min(roomUnder, Math.min(page.box.y + page.box.height * 0.975, ...inWay.filter((b) => b.y + b.height / 2 > middle).map((b) => b.y)) - box.y - box.height)
  const over = Math.min(roomOver, box.y - Math.max(page.box.y + page.box.height * 0.025, ...inWay.filter((b) => b.y + b.height / 2 <= middle).map((b) => b.y + b.height)))
  const more = Math.max(0, Math.min(tall(size), 1e5) - box.height), below = within(more, 0, Math.max(0, down)), above = within(more - below, 0, Math.max(0, over)), height = box.height + below + above
  // (a big line's box may reach past the line under it already: its words are set from the middle, so that much goes at both ends)
  const free = Math.max(height * 0.5, height + 2 * Math.min(0, down, over))
  let fits = size
  while (fits > size * 0.4 && rows(fits) > 1 && tall(fits) > free) fits *= 0.97
  return update([o.id], { text, ...(fits < size && { fontSize: round(fits), ...offsetBy(o, fits / size) }), ...(width > box.width + 1 && { x: round(x), width: round(width) }), ...(below + above > 1 && { y: round(box.y - above), height: round(height) }) })
}
/** Where the letters are in a piece's box, up and down: a big line's box goes well past them. */
function letters(o) {
  const box = boxOf(o), size = Number(o.fontSize) || 14, line = size * (Number(o.lineHeight) || 1.2)
  const rows = Math.max(String(o.text).split('\n').length, Math.floor((String(o.text).length * size * 0.45) / Math.max(1, box.width)))
  const height = Math.max(1, Math.min(box.height, rows * line) - line * 0.2), room = Math.max(0, box.height - height)
  return { ...box, y: box.y + (o.textYAlign === 'top' ? 0 : o.textYAlign === 'bottom' ? room : room / 2) + (Number(o.textOffset?.y) || 0), height }
}
/** A piece of words and the lines close above it, moved up by this much with whatever words are in their way, so that a place is free under it; null when the page has no room for that. */
function raised(last, by, page, place) {
  if (by <= 0) return null
  const words = page.parts.filter((o) => kindOf(o) === 'words' && !filled(o)), others = page.parts.filter((o) => kindOf(o) === 'photo' || (kindOf(o) === 'words' && filled(o))).map(boxOf)
  const size = Number(last.fontSize) || 14, going = new Set([last]), across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width
  for (let more = true; more;) {
    more = false
    for (const o of words) {
      if (going.has(o)) continue
      const at = letters(o)
      if (![...going].some((g) => { const b = letters(g), space = b.y - at.y - at.height; return across(at, b) && at.y < b.y && (space < (Number(g.fontSize) || 14) * 0.9 || space < by + 2) })) continue
      if (Number(o.fontSize) > size * 3) { if ([...going].some((g) => across(at, letters(g)) && at.y < letters(g).y && letters(g).y - at.y - at.height < by + 2)) return null; continue } // a headline stays where it is
      going.add(o)
      more = true
    }
  }
  const top = page.box.y + page.box.height * 0.025, still = [...others, ...words.filter((o) => !going.has(o)).map(letters)]
  if (still.some((b) => meets(b, place))) return null
  for (const o of going) { const now = { ...boxOf(o), y: boxOf(o).y - by }; if (o.isLocked || letters(o).y - by < top || others.some((b) => meets(b, now) && !meets(b, boxOf(o)))) return null }
  return [...going].map((o) => update([o.id], { y: round(boxOf(o).y - by) }))
}

/** A piece of words' box when they grow: wider by as much, from the side they stand on, as far as the page goes; else a line would break, or be drawn small again. */
function grownBox(o, grow, page) {
  const box = boxOf(o)
  if (!page || grow <= 1 || o.rotate?.rotationAngle || o.rotationAngle) return box
  // (one set from the left grows to the right, so only as far as the page goes on that side)
  const side = o.textXAlign, room = side === 'left' ? page.box.x + page.box.width - box.x : side === 'right' ? box.x + box.width - page.box.x : page.box.width
  const width = Math.min(box.width * grow, Math.max(box.width, room)), more = width - box.width
  const x = box.x - (side === 'left' ? 0 : side === 'right' ? more : more / 2)
  return { ...box, width, x: within(x, Math.min(box.x, page.box.x), Math.max(box.x, page.box.x + page.box.width - width)) }
}
// How much of what a piece gains in height goes over the place it had
const UPWARD = { middle: 0.5, up: 1, down: 0, push: 0 }
/** The words that stand under a piece, in its column. */
const under = (one, page) => { const box = boxOf(one), foot = box.y + box.height; return page.parts.filter((o) => o.id !== one.id && !o.isLocked && wordsOf(o) && !filled(o) && boxOf(o).y + boxOf(o).height > foot + 1 && boxOf(o).x < box.x + box.width && box.x < boxOf(o).x + boxOf(o).width) }
/** How far two boxes lie over each other, up and down. */
const deep = (a, b) => Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
/** Whether pieces of words that stood clear of each other run into one another, or up to the page's edge, once these have grown. */
function crowded(free, page, grow, way = 'middle') {
  const ids = new Set(free.map((o) => o.id)), words = page.parts.filter((o) => wordsOf(o) && !filled(o)).slice(0, 80)
  const pushed = way === 'push' ? new Set(under(free[0], page).map((o) => o.id)) : null
  if (pushed && !pushed.size) return true
  const ink = (o, by) => {
    if (by > 1 && pushed?.has(o.id)) { const now = ink(o, 1); return { ...now, y: now.y + boxOf(free[0]).height * (by - 1) } }
    const box = boxOf(o), g = ids.has(o.id) ? by : 1, size = (Number(o.fontSize) || 14) * g, rows = String(o.text).split('\n').length, tall = Math.min(box.height * g, rows * size * (Number(o.lineHeight) || 1.2)), wide = grownBox(o, g, page)
    const high = box.height * g, start = box.y - (high - box.height) * UPWARD[way], room = high * 0.04 + 8, top = o.textYAlign === 'top' ? start + room : o.textYAlign === 'bottom' ? start + high - room - tall : start + (high - tall) / 2
    return { x: wide.x + wide.width * 0.06, y: top + (Number(o.textOffset?.y) || 0) * g + (tall / rows) * 0.1, width: wide.width * 0.88, height: tall - (tall / rows) * 0.12, over: box.width * g > wide.width * 1.005 && (/\n/.test(String(o.text)) || String(o.text).length * size * 0.5 > wide.width * 0.8) }
  }
  const was = words.map((o) => ink(o, 1)), now = words.map((o) => ink(o, grow)), clear = page.box.height * 0.025, head = page.box.y + clear, foot = page.box.y + page.box.height - clear
  return now.some((a, i) => ((ids.has(words[i].id) || pushed?.has(words[i].id)) && ((a.y < head && a.y < was[i].y - 1) || (a.over && !was[i].over) || (a.y + a.height > foot && was[i].y + was[i].height <= foot))) || now.some((b, k) => k > i && (ids.has(words[i].id) || ids.has(words[k].id)) && meets(a, b) && deep(a, b) > (meets(was[i], was[k]) ? deep(was[i], was[k]) : 0) + 1.5))
}
const VEIL = 'Color over the photo'
const isVeil = (o) => o.partName === VEIL
const HEX = /^#[0-9a-f]{6}$/i
/** How much of the page's color has to lie over a photo, however dark or light, for these words to read on it, and whether they are sure to. */
function veilFor(words, page) {
  const paper = page.options.backgroundColor, inks = [...new Set(words.map((o) => String(o.fontColor ?? o.foregroundColor ?? '')))]
  if (!HEX.test(paper ?? '') || !inks.every((ink) => HEX.test(ink))) return null
  const over = (hex, share) => `#${[1, 3, 5].map((i) => Math.round(parseInt(paper.slice(i, i + 2), 16) * share + parseInt(hex.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`
  // 4.5 to 1 wherever a small line may lie, on black and on white alike (a night sky under dark words was read by nobody at 3 to 1), and 3 to 1 there for large ones
  const large = words.every((o) => (Number(o.fontSize) || 14) >= 48 * Math.max(1, page.box.width / 816)), ends = large ? 3 : 4.5
  const least = (end) => { for (let share = 0.4; share <= 0.81; share += 0.05) if (inks.every((ink) => [['#000000', end], ['#808080', 4.5], ['#ffffff', end]].every(([photo, by]) => contrast(ink, over(photo, share)) >= by))) return Math.round(share * 100) / 100 }
  const sure = least(ends)
  return sure ? { share: sure, sure: true } : { share: least(3) ?? 0.7, sure: false }
}
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
function around(notes) {
  const boxes = notes.map(boxOf), x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}
const stepOf = ({ way, much }, frame) => { const by = { little: 0.025, some: 0.06, lot: 0.18 }[much] ?? 0.06, d = Math.round(Math.min(frame.width, frame.height) * by); return { up: [0, -d], down: [0, d], left: [-d, 0], right: [d, 0] }[way] }
const shift = (notes, [dx, dy], say) => ({ ops: notes.map((o) => { const b = boxOf(o); return update([o.id], { x: round(b.x + dx), y: round(b.y + dy) }) }), say })
/** Behind everything on the page, and still on it: the page goes to the very back, under them. */
const behind = (ids, page) => [update(ids, { order: 'back' }), update([page.id], { order: 'back' })]
/** Changes that are the same for several notes, as one operation. */
function merged(ops) {
  const by = new Map()
  for (const op of ops) { const key = JSON.stringify(op.changes); if (by.has(key)) by.get(key).target.ids.push(...op.target.ids); else by.set(key, { ...op, target: { ids: [...op.target.ids] } }) }
  return [...by.values()]
}
/** One color for a dark page ("in green"): the page and what is a shade of it turn, as dark as they were, and the rest stays. Else null. */
function inOneColor([hex, more], { paper, ink }) {
  if (more || lightOf(paper) >= 0.45 || lightOf(hex) > 0.5) return null
  const to = asLight(hex, Math.min(0.34, Math.max(0.12, lightOf(paper))))
  return { paper: to, ink: [ink, '#ffffff'].find((one) => contrast(one, to) >= 4.5) ?? ink, shades: true }
}
/** The colors somebody named, as a palette: the lightest is the page's, unless one was asked for alone. */
function fromColors(colors, page) {
  const now = colorsOf(page), one = inOneColor(colors, now)
  if (one) return one
  const sorted = [...new Set(colors)].sort((a, b) => lightOf(b) - lightOf(a))
  if (sorted.length === 1) {
    const [paper] = sorted, light = lightOf(paper) > 0.5, away = (by) => lighter(paper, light ? -by : by)
    const ink = [away(0.6), light ? '#141414' : '#ffffff', light ? '#000000' : '#fffdf6'].find((hex) => contrast(hex, paper) >= 4.5) ?? (contrast('#141414', paper) > contrast('#ffffff', paper) ? '#141414' : '#ffffff')
    return { paper, ink, accent: away(0.34), accent2: away(0.46), soft: away(0.16) }
  }
  sorted.sort((a, b) => lightOf(b) - lightOf(a))
  const paper = sorted[0], rest = sorted.slice(1)
  const ink = [...rest].reverse().find((hex) => contrast(hex, paper) >= 4.5) ?? '#141414'
  return { paper, ink, accent: rest[0] ?? now.others[0] ?? ink, accent2: rest[1] ?? lighter(rest[0] ?? ink, 0.15), soft: lighter(rest[0] ?? paper, 0.25) }
}
const HUES = [['Red', 12], ['Orange', 40], ['Yellow', 66], ['Green', 165], ['Teal', 195], ['Blue', 250], ['Purple', 290], ['Pink', 345], ['Red', 361]]
/** A color as a word: "Dark green". */
export function colorWord(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), top = Math.max(r, g, b), low = Math.min(r, g, b), light = (top + low) / 2
  if (top - low < 0.08) return light < 0.18 ? 'Black' : light > 0.93 ? 'White' : 'Gray'
  const h = ((top === r ? (g - b) / (top - low) : top === g ? (b - r) / (top - low) + 2 : (r - g) / (top - low) + 4) * 60 + 360) % 360
  const name = HUES.find(([, to]) => h < to)[0]
  return light < 0.28 ? `Dark ${name.toLowerCase()}` : light > 0.75 ? `Light ${name.toLowerCase()}` : name
}

let made = 0
const freshId = () => globalThis.crypto?.randomUUID?.() ?? `design-${Date.now().toString(36)}-${(made += 1)}`
const PAGE_ACTS = new Set(['size', 'sizes', 'addPage', 'copyPage', 'removePage', 'pageOrder', 'addWords', 'colors', 'look', 'brand', 'background', 'check', 'download', 'print', 'sendOut', 'present', 'ownPhoto'])
const NO_NOTE = new Set(['start', 'pick', 'more', 'undo', 'share', 'draw', 'findPicture'])

/** What is locked stays as it is, whatever is done around it, and the reply says so. */
function withoutLocked(out, nodes, painted = false) {
  const locked = new Set(optionsOf(nodes).filter((o) => o.isLocked).map((o) => o.id))
  if (!out || !locked.size) return out
  // (`page` and `design` only say what a note is, which a lock does not stop)
  const quiet = ({ kind, changes }) => kind === 'update_nodes' && Object.keys(changes).every((key) => ['page', 'design', 'order'].includes(key))
  const changes = ({ kind }) => ['update_nodes', 'delete_nodes', 'arrange_nodes'].includes(kind)
  const free = (ops) => ops.flatMap((op) => { if (!changes(op) || quiet(op) || !op.target?.ids?.some((id) => locked.has(id))) return [op]; const ids = op.target.ids.filter((id) => !locked.has(id)); return ids.length ? [{ ...op, target: { ...op.target, ids } }] : [] })
  const real = (ops) => ops.some((op) => !quiet(op)) // (a stamp alone changes nothing to be seen)
  if (out.ops) {
    const ops = free(out.ops)
    // (a page painted another color leaves what is locked on it out by itself: palettes.mjs)
    if (painted && ops.length && real(ops) && ops.length === out.ops.length) return { ...out, say: `${out.say} What is locked stayed as it was.` }
    if (ops.length === out.ops.length && ops.every((op, i) => op === out.ops[i])) return out
    return real(ops) ? { ...out, ops, say: `${out.say} What is locked stayed as it was.` } : LOCKED
  }
  if (!out.takes) return out
  const takes = out.takes.map((take) => ({ ...take, ops: free(take.ops) })).filter(({ ops }) => real(ops))
  return takes.length ? { ...out, takes } : LOCKED
}

export function act(id, input = {}, { slate, target = null, named = false, newId = freshId, ...ctx } = {}) {
  const run = ACTS[id]
  if (!run) return null
  const nodes = slate?.nodes ?? [], pages = ctx.pages ?? readPages(nodes)
  const page = pages.find((one) => one.id === target?.page) ?? pages.find((one) => target?.ids?.includes(one.id)) ?? pages.find((one) => one.parts.some((o) => target?.ids?.includes(o.id))) ?? (pages.length === 1 && !target?.ids?.length ? pages[0] : null)
  if (PAGE_ACTS.has(id) && !page) return { ask: 'Which page? Select it on the slate.', choices: [] }
  const wanted = new Set(target?.ids ?? [])
  const notes = optionsOf(nodes).filter((o) => wanted.has(o.id))
  if (id === 'resize' && !notes.length && page) { const way = input.by === 'smaller' || input.times < 1 ? 'smaller' : 'bigger'; return { ask: `What should be ${way}? Press it on the page, or choose.`, choices: [`make the headline ${way}`, `make the text ${way}`] } }
  if (!PAGE_ACTS.has(id) && !NO_NOTE.has(id) && !notes.length && !input.clock) return { ask: 'Which one? Select it on the slate.', choices: [] }
  const out = id === 'lock' ? run({ input, nodes, pages, page, notes, named, newId, ...ctx }) : withoutLocked(run({ input, nodes, pages, page, notes, named, newId, ...ctx }), nodes, ['colors', 'background', 'look', 'brand'].includes(id) && lockedOn(page).length > 0)
  // a photo that fills a frame only looks right once the page is one the canvas knows; `design` needs it too
  return out && out.ops?.length > MOST ? { say: 'That is more than one step. Ask for a part of it at a time.' } : out
}
export default ACTS
