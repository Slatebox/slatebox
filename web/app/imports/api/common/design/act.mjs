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
//   → { card, props }, { need }, { ask, choices }, { say }   a card, the brand kit or the team's logo, a question, or an answer with nothing changed
import { notOurs } from '../brand-apply.mjs'
import { contrast } from '../note-style.mjs'
import { designDrawingOf } from '../design-art/brief.mjs'
import { findFonts, fontNamed, goesWith } from './fonts/find.mjs'
import { asLight, colorsOf, lightOf, lighter, paletteNamed, readableStill, repaint, threePalettes } from './palettes.mjs'
import { cutTo, fadedSides, fadedTo, unfaded } from './behind.mjs'
import { boxFor, insideBox, keepsSides, lying, mirrored, photoShape, reshaped, shapeOn, shapeValue, turnOf, turnedPart } from './photo-shapes.mjs'
import { LINES, PATTERN, boxOf, isLogo, kindOf, optionsOf, readPages, setOf, sizesOf, spoken, sizeWords, stampPage, thingsSaid, wordAt, wordsOf } from './pages.mjs'
import { differing } from './differ.mjs'
import { PANEL, VEIL, linesOn, partsChanged, pieceOf, sizeMark, sizesRenamed } from './piece.mjs'
import { refit, sameShape } from './refit.mjs'
import { CONTACT, bareContacts, dayFirst, isDayFirst, pieceOn, capital, daysIn, daysOn, meantOf, pairOn, partIs, placeInside, placeOn, readFacts, isSite, replyAnew, replyOn, replyTo, same, sameKind, timeAnew, timesIn, timesOn } from './facts.mjs'
import { gridOf, isPlain, stretchedTo } from './paint-grid.mjs'
import { HEADLINE_GAVE, ON_A_PLATE, inkOf as lettersOf, lineOn, logosOn, lostIn, readsStill, roomSaid, safeOf, foldsOf, groundUnder, setterOf } from './room.mjs'
import { photosPlan } from '../photos/photos.mjs'
import { alone } from './alone.mjs'
import { writtenLike } from './heard.mjs'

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
  if (notes.length === 2 && notes.every((o) => kindOf(o) === 'words')) return `${called([notes[0]])} and ${called([notes[1]])}`
  if (notes.length !== 1) return `${notes.length} things`
  const [o] = notes, kind = kindOf(o)
  return kind === 'words' ? quoted(wordsOf(o).slice(0, 60)) : kind === 'drawing' ? String(o.artwork?.title ?? '').toLowerCase().replace(/^(?:an?|the) /, 'the ').replace(/^(?!the )(?=.)/, 'the ') || 'the drawing' : kind === 'photo' ? 'the photo' : kind === 'page' ? 'the page' : 'the note'
}
const open = (notes) => notes.filter((o) => !o.isLocked)
const lockedOn = (page) => [page.options, ...page.parts].filter((o) => o.isLocked)
const NOT_A_PHOTO = { say: 'Choose a photo first: only a photo takes a shape, a mirror or a turn in its frame.' }
/** The photo among the notes a change is aimed at: never the page it is on, a drawing or words (an agent names what it likes). */
const photoOf = (notes) => notes.find((o) => kindOf(o) === 'photo')
const NO_PHOTO = { say: 'There is no photo in that place yet. Add one first.' }
const LOCKED = { say: 'That is locked, so I left it. Unlock it first.' }

/** What a design is called in a reply, by its own largest words: "Open day". Null when they are long, or it has none. */
function titleOn(page) {
  const words = page.parts.filter((o) => kindOf(o) === 'words'), most = Math.max(...words.map((o) => Number(o.fontSize) || 0)), top = words.filter((o) => Number(o.fontSize) > most * 0.95).sort((a, b) => Number(a.yPos) - Number(b.yPos))
  // ("Wren" and "& Otis" are two notes and one headline)
  if (top.length > 2 || (top.length === 2 && !/^(?:&|and|und|y)\s/iu.test(wordsOf(top[1]).trim()))) return null
  const text = top.map(wordsOf).join(' ').replace(/\s+/g, ' ').trim().replace(/[.!:,]+$/, '')
  return /\p{L}{2}/u.test(text) && text.length <= 40 ? text : null
}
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
/** The empty sides of a box with an outline of its own stay on the page, as they were made to (server/design/layout.mjs); its letters stay where they are. */
function keptOn(size, at, { x, y, width, height }, was = { x: 0, y: 0 }) {
  const inside = (n, from, long, most) => (long <= most ? within(n, from, from + most - long) : n), now = { x: round(inside(x, at.x, width, size.width)), y: round(inside(y, at.y, height, size.height)) }
  const off = { x: round(was.x + x - now.x), y: round(was.y + y - now.y) }
  return now.x === x && now.y === y ? null : { ...now, textOffset: off }
}
/** A note as refit.mjs reads it: what it is, where its letters or its paint are, and how its words are set at another size. */
function partOf(o, page, print = false) {
  const box = boxOf(o), kind = kindOf(o), art = kind === 'drawing', words = wordsOf(o) && !filled(o), grid = art && !o.rotate?.rotationAngle ? gridOf({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align, tokens: o.artwork?.tokens }, box) : null
  // (a side that grows faint is one the drawing was cut at)
  const faint = art ? fadedSides(o.svgContent) : []
  return {
    id: o.id, box, art, said: Boolean(wordsOf(o)), ...(print && wordsOf(o) && { print: PRINT, letter: Number(o.fontSize) || 14 }), keeps: isLogo(o) || (kind === 'photo' && keepsSides(o)), stretch: (kind === 'photo' && !isLogo(o) && !keepsSides(o)) || (kind === 'note' && !o.svgContent), words: words ? (['left', 'right'].includes(o.textXAlign) ? o.textXAlign : 'middle') : null,
    ...(words && { ink: lettersOf(o), set: setterOf(o), folds: () => foldsOf(o), ...(o.textXAlign !== 'left' && { left: setterOf({ ...o, textXAlign: 'left' }) }), trims: !o.textBox, size: Number(o.fontSize) || 14, color: o.fontColor || o.foregroundColor }), ...(kind === 'note' && { fill: o.fillGradient ? null : o.backgroundColor }),
    ...(grid && { grid, runsOff: grid.ends, ink: { x: box.x + box.width * grid.ink.x, y: box.y + box.height * grid.ink.y, width: box.width * grid.ink.width, height: box.height * grid.ink.height }, elastic: box.width > page.box.width * 0.95 && box.height > page.box.height * 0.95 && isPlain(o.svgContent), ...(faint.length > 0 && { cutAt: Object.fromEntries(faint.map((side) => [side, true])) }) }),
  }
}
/** The least size words are set in on a page of this size while there is room: 8 points on paper, and as much of a screen. */
const leastOn = ({ width, height, page }) => (page.unit === 'px' ? Math.sqrt(width * height) / 45 : 32 / 3)
/** The least size of letters in print: 6 points. */
const PRINT = 8
const WHEN = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\d\s?[ap]\.?m\b|\d:\d\d|o['’]clock/i
/** Which words of a page would have to go for a small one, the least important first: never the headline, nor when and where it is. None of them goes: a size without room for them is not made, and the answer names them. */
function spare(page) {
  const words = page.parts.filter((o) => wordsOf(o)), most = Math.max(...words.map((o) => Number(o.fontSize) || 0))
  const needed = (o) => Number(o.fontSize) >= most * 0.9 || /^(?:day|date|time|place|where|when|opens|name|title|what|back)\b/i.test(o.partName ?? '') || (WHEN.test(wordsOf(o)) && !/\b(?:reply|rsvp|ask|tell|say yes|by)\b/i.test(wordsOf(o)))
  const calls = (o) => Number(/\d{3}|@|\.\w{2,}\b/.test(wordsOf(o)))
  // (who it is from goes after what is only told besides, and what somebody has to know to come goes last)
  const from = (o) => Number(/^(?:shop|team|school|host|brand|by|from)\b/i.test(o.partName ?? '')), comes = (o) => Number(/\bfrom (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|\d)|\d+\s+(?:\S+\s+){1,3}(?:st|street|rd|road|ave|avenue|lane|ln|row|drive|dr|way|square|place|court)\b/i.test(wordsOf(o)))
  return words.filter((o) => !needed(o)).sort((a, b) => comes(a) - comes(b) || calls(a) + from(a) - calls(b) - from(b) || Number(a.fontSize) - Number(b.fontSize) || b.yPos - a.yPos)
}
/** The sides on which a drawing ends in a straight line at the edge of its panel. */
const cutAt = ({ grid, ink }, panel) => grid && panel && { ...(grid.ends.right && Math.abs(ink.x + ink.width - panel.x - panel.width) < 2 && { right: true }), ...(grid.ends.left && Math.abs(ink.x - panel.x) < 2 && { left: true }) }
/**
 * The operations that give a page and its parts another size, at a place. ids: what each note is called there. In steps, one for each way
 * tried, for a list that asks this of every size while somebody types; whether: only if a line has no room, not which ones ({ left }).
 */
function* resizing(page, size, at, newId, ids = (id) => id, group = page.options.groupId, { whether = false } = {}) {
  const of = (list) => list.map((o) => partOf(o, page, size.page.unit !== 'px'))
  // (bands, patterns and lines of ours are no picture to stand beside the words. Where there is one, the words may go another way, and the dots of their rows are left out)
  const drawn = page.parts.some((o) => ['drawing', 'photo'].includes(kindOf(o)) && ![PATTERN, LINES].includes(o.partName)), ours = page.parts.some((o) => [PATTERN, LINES].includes(o.partName))
  const dots = drawn && !sameShape(page.box, size) ? page.parts.filter((o) => o.partName === LINES && !o.isLocked) : []
  if (dots.length) page = { ...page, parts: page.parts.filter((o) => !dots.includes(o)) } // eslint-disable-line no-param-reassign
  // (a panel made for the shape it had is made again for this one, or goes along as what it is)
  const old = page.parts.filter((o) => o.partName === PANEL && !o.isLocked), rest = page.parts.filter((o) => !old.includes(o))
  const by = { paper: page.options.fillGradient ? null : page.options.backgroundColor, least: leastOn(size), split: drawn || !ours }
  // (a design that stood on its panel as a card is that card's page; a picture cut at its panel's edge is cut there still)
  const was = old[0] && boxOf(old[0]), card = was && rest.length > 0 && rest.every((o) => { const b = boxOf(o); return b.x >= was.x - 2 && b.y >= was.y - 2 && b.x + b.width <= was.x + was.width + 2 && b.y + b.height <= was.y + was.height + 2 })
  const from = card ? was : { ...page.box }
  let laid = refit(from, size, was && !card ? of(rest).map((one) => ({ ...one, cutAt: { ...one.cutAt, ...cutAt(one, was) } })) : of(rest), by)
  const anew = laid.panel || !old.length || !laid.faults
  if (anew) page = { ...page, box: from, parts: rest } // eslint-disable-line no-param-reassign
  else laid = refit({ ...page.box }, size, of(page.parts), { ...by, split: false })
  // on paper no letters are smaller than print can show. What has no room there is looked for only to be named: nothing somebody wrote is left out
  let left = []
  if (size.page.unit !== 'px' && (laid.wrong || laid.strays) && !(old.length && !anew)) {
    const could = spare(page), worse = (one) => one.wrong * 2 + (one.strays ? 1 : 0)
    // (as few as can be: one, then two of them, until the rest stands well)
    for (let n = 1; n <= Math.min(could.length, 6) && worse(laid); n += 1) {
      yield
      const without = could.slice(0, n), next = refit(page.box, size, of(page.parts.filter((o) => !without.includes(o))), by)
      if (worse(next) < worse(laid)) { laid = next; left = without }
      if (whether && left.length) return { left }
    }
    // (and none that would have fitted after all)
    for (const one of [...left].reverse()) if (left.length > 1) {
      const without = left.filter((o) => o !== one), next = refit(page.box, size, of(page.parts.filter((o) => !without.includes(o))), by)
      if (worse(next) <= worse(laid)) { laid = next; left = without }
    }
    // (words that would still stand on each other: one of the two goes, never the headline nor the day)
    const head = Math.max(...page.parts.map((o) => (wordsOf(o) ? Number(o.fontSize) || 0 : 0)))
    for (const one of page.parts.filter((o) => laid.over.includes(o.id) && Number(o.fontSize) < head * 0.9 && !/^(?:day|date|time)\b/i.test(o.partName ?? '')).reverse()) {
      yield
      const next = laid.over.length ? refit(page.box, size, of(page.parts.filter((o) => o !== one && !left.includes(o))), by) : laid
      if (worse(next) < worse(laid)) { laid = next; left = [...left, one] }
      if (whether && left.length) return { left }
    }
  }
  if (left.length) page = { ...page, parts: page.parts.filter((o) => !left.includes(o)) } // eslint-disable-line no-param-reassign
  if (whether) return { left, huddled: Boolean(laid.huddled) }
  const { boxes, scale, moved } = laid
  // (a drawing cut at a side before, which does not reach the edge of its page there now either, is faint there still)
  const cuts = new Map(of(page.parts).filter((one) => one.cutAt).map((one) => [one.id, one.cutAt]))
  for (const box of boxes) if (cuts.has(box.id) && !box.soft) {
    const x = box.x - page.box.x, y = box.y - page.box.y, open = { left: x > 1, top: y > 1, right: x + box.width < size.width - 1, bottom: y + box.height < size.height - 1 }, sides = Object.keys(cuts.get(box.id)).filter((side) => open[side])
    if (sides.length) box.soft = Object.fromEntries(sides.map((side) => [side, 0.17]))
  }
  const notes = new Map(page.parts.map((o) => [o.id, o])), inks = moved ? readableStill(page, boxes) : new Map()
  const sized = size.page
  return {
    scale, moved, left: left.map((o) => wordsOf(o).replace(/\s+/g, ' ')), huddled: Boolean(laid.huddled),
    ops: [
      update([ids(page.id)], { x: at.x, y: at.y, page: { ...sized, bleed: sized.unit === 'px' ? null : sized.unit === 'mm' ? 3 : 0.125, margin: null, safe: sized.unit === 'px' && sized.h / sized.w > 1.7 ? 'story' : null } }),
      ...boxes.map((box) => {
        const o = notes.get(box.id)
        const changes = { x: round(box.x - page.box.x + at.x), y: round(box.y - page.box.y + at.y), width: round(box.width), height: round(box.height) }
        if (wordsOf(o) && Number(o.fontSize)) { changes.fontSize = round(within(Number(o.fontSize) * box.scale, 4, 500)); Object.assign(changes, offsetBy(o, box.scale), o.textBox && keptOn(size, at, changes, offsetBy(o, box.scale)?.textOffset)) }
        if (box.flush) changes.textXAlign = 'left'
        if (box.text) changes.text = box.text
        if (inks.has(box.id)) changes.foregroundColor = inks.get(box.id)
        if (Number(o.borderWidth) > 0) changes.borderWidth = round(within(Number(o.borderWidth) * scale, 0.5, 100))
        if (box.stretched) { const art = stretchedTo({ svg: unfaded(o.svgContent), fit: o.artwork?.fit, align: o.artwork?.align }, boxOf(o), box, box.stretched); if (art) changes.artwork = { ...art, align: 'xMidYMid', ...(o.artwork?.tokens && { tokens: o.artwork.tokens }) } }
        if (box.crop) { // the part of a drawing that would hang off the page is cut away; what cannot be cut hangs off it
          const svg = cutTo({ svg: unfaded(o.svgContent), fit: o.artwork?.fit, align: o.artwork?.align }, { width: box.width / box.crop[2], height: box.height / box.crop[3] }, box.crop)
          if (svg) changes.artwork = { svg, fit: o.artwork?.fit ?? 'meet', align: o.artwork?.align ?? 'xMidYMid', ...(o.artwork?.tokens && { tokens: o.artwork.tokens }) }
          else [changes.x, changes.y, changes.width, changes.height] = [changes.x - (box.width / box.crop[2]) * box.crop[0], changes.y - (box.height / box.crop[3]) * box.crop[1], box.width / box.crop[2], box.height / box.crop[3]].map((n) => round(n))
        }
        if (!changes.artwork && !box.soft && fadedSides(o.svgContent).length) changes.artwork = { svg: unfaded(o.svgContent), fit: o.artwork?.fit ?? 'meet', align: o.artwork?.align ?? 'xMidYMid', ...(o.artwork?.tokens && { tokens: o.artwork.tokens }) }
        if (box.soft && o.svgContent) { const svg = fadedTo(changes.artwork?.svg ?? o.svgContent, box.soft); if (svg) changes.artwork = { fit: o.artwork?.fit ?? 'meet', align: o.artwork?.align ?? 'xMidYMid', ...(o.artwork?.tokens && { tokens: o.artwork.tokens }), ...changes.artwork, svg } }
        if (kindOf(o) === 'photo' && !isLogo(o)) { const crop = coverCrop(o, box), shape = reshaped(o, box); if (crop) changes.design = { crop }; if (shape) changes.shape = shape }
        return update([ids(box.id)], changes)
      }),
      ...((anew && old.length) || left.length || dots.length ? [{ kind: 'delete_nodes', target: { ids: [...(anew ? old : []), ...left, ...dots].map((o) => ids(o.id)) } }] : []),
    ],
  }
}
const resizeOps = (...asked) => { const steps = resizing(...asked); for (;;) { const { done, value } = steps.next(); if (done) return value } }
export const asPage = ({ width, height, said = '' }) => (/px$/.test(said) ? { unit: 'px', w: Math.round(width), h: Math.round(height) } : /^A\d/.test(said) || /mm$/.test(said) ? { unit: 'mm', w: Math.round((width * 25.4) / 96), h: Math.round((height * 25.4) / 96) } : { unit: 'in', w: round(width / 96, 3), h: round(height / 96, 3) })
const UNIT = { px: 1, in: 96, mm: 96 / 25.4 }
export const inBox = (page) => ({ width: page.w * UNIT[page.unit], height: page.h * UNIT[page.unit], page })

/** The part of a photo that fills a frame without squashing it, about the middle it shows now, turned and mirrored as it is. */
export function coverCrop(o, frame, closer = 1) {
  const W = Number(o.imageOrigWidth), H = Number(o.imageOrigHeight)
  if (!(W > 0 && H > 0 && frame.width > 0 && frame.height > 0)) return null
  const now = o.imageCrop, across = (frame.width / frame.height) * (H / W)
  const most = across > 1 ? [1, 1 / across] : [across, 1]
  const [w, h] = most.map((n) => within(n / closer, 0.02, 1))
  const cx = now ? now.x + now.w / 2 : 0.5, cy = now ? now.y + now.h / 2 : 0.5
  if (now?.rotate) { const part = turnedPart({ W, H }, frame, { middle: { x: cx, y: cy }, width: w * W, rotate: now.rotate }), down = (n) => Math.floor(n * 1e5) / 1e5; return { x: round(part.x, 5), y: round(part.y, 5), w: down(part.w), h: down(part.h), ...lying(now) } }
  return { x: round(within(cx - w / 2, 0, 1 - w), 5), y: round(within(cy - h / 2, 0, 1 - h), 5), w: round(w, 5), h: round(h, 5), ...lying(now ?? {}) }
}
/** How closely a photo is cropped: 1 shows as much as the frame can. */
export function cropCloser(o) {
  const all = coverCrop({ ...o, imageCrop: null }, boxOf(o))
  return all && o.imageCrop ? round(Math.max(1, Math.max(all.w / o.imageCrop.w, all.h / o.imageCrop.h)), 3) : 1
}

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
// (against what the words stand on, a drawing too, not the paper of the page; large letters are read at less, as everywhere)
const measured = (ink, o, page) => {
  const under = groundUnder(page, o), behind = under?.sort((a, b) => contrast(ink, a) - contrast(ink, b))[0]
  return !behind || contrast(ink, behind) >= (Number(o.fontSize) >= 32 ? 3 : 4.5) ? '' : ` It is hard to read on the ${colorWord(behind).toLowerCase()} behind it. “Undo” takes it back.`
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
function alsoOn(pages, page, { was, text, from = null, to = null, part = null }) {
  const ops = [], names = []
  for (const mate of page ? setOf(pages, page).filter(({ id }) => id !== page.id) : []) {
    const words = mate.parts.filter((o) => wordsOf(o) && !o.isLocked && (!part || same(o.partName) === same(part)))
    const whole = words.filter((o) => same(o.text) === same(was)), held = whole.length || from === null ? [] : words.filter((o) => wordAt(o.text, from) >= 0)
    const next = whole.length ? whole.map((o) => [o, text]) : held.length === 1 ? held.map((o) => { const at = wordAt(o.text, from); return [o, String(o.text).slice(0, at) + to + String(o.text).slice(at + from.length)] }) : []
    for (const [o, words_] of next) ops.push(saying(o, words_, mate))
    if (next.length) names.push(mate.name.toLowerCase())
  }
  return { ops, say: saysToo(names) }
}
/**
 * New colors for a page and for the pages that go with it in the same color: its other sizes, its back, its inside. They are one
 * design to whoever asks. A page with colors of its own keeps them, and the reply says so. paint(page) → its operations. → { ops, say, along: the same said before anything is chosen }
 */
function onSizes({ pages, page, only }, paint) {
  let ops = paint(page).slice(0, MOST)
  if (!ops.length || only) return { ops, say: '', along: '' }
  const now = colorsOf(page), done = [], kept = []
  for (const size of setOf(pages, page).filter(({ id }) => id !== page.id)) {
    const colors = colorsOf(size), more = merged([...ops, ...paint(size)])
    if (colors.paper !== now.paper || size.options.isLocked || more.length > MOST) kept.push(size.name)
    else { ops = more; done.push(size.name) }
  }
  const the = (names) => names.length > 2 ? 'the other pages' : `the ${listed([...new Set(names.map(spoken))])}`
  const keep = kept.length ? ` ${Cap(the(kept))} ${kept.length > 1 ? 'keep their' : 'keeps its'} own colors.` : ''
  return { ops, say: `${done.length ? ` So ${done.length > 1 ? 'are' : 'is'} ${the(done)}.` : ''}${keep}`, along: `${done.length ? ` ${Cap(the(done))} ${done.length > 1 ? 'change' : 'changes'} with it.` : ''}${keep}` }
}
const listed = (names, and = 'and the') => (names.length > 1 ? `${names.slice(0, -1).join(', the '.replace('the ', and === 'and' ? '' : 'the '))} ${and} ${names.at(-1)}` : names[0])
/** " The story says so too.", for the pages a change went to as well. */
function saysToo(names) {
  const named = [...new Set(names.map(spoken))]
  return named.length ? ` The ${named.length > 2 ? 'other pages say' : `${named.join(' and the ')} ${named.length > 1 ? 'say' : 'says'}`} so too.` : ''
}
/** " June 12 is a Saturday, not a Sunday.", when words changed by hand say a day no calendar has. */
function wrongDay(text, now) {
  const [day] = daysIn(text), read = day?.weekday ? readFacts(day.text, now) : null
  return read?.day?.doubt ? ` ${read.day.doubt}` : ''
}
/** A few words with these in them. */
function around3(text, said) {
  const words = wordsOf({ text }).split(' '), at = words.findIndex((word) => wordAt(word, said.split(' ')[0]) >= 0)
  return words.slice(Math.max(0, at - 1), at + said.split(' ').length + 1).join(' ')
}

/** The number of the house by itself, large on the front of a card: it goes with its address. [[note, text, page]] */
function doorNumber(mates, was, next) {
  const [old, now] = [was, next].map((text) => /^(\d{1,5}[a-z]?) \p{Lu}/mu.exec(String(text))?.[1])
  return !old || !now || old === now ? [] : mates.flatMap((mate) => mate.parts.filter((o) => partIs(o, 'number') && !o.isLocked && wordsOf(o) === old).map((o) => [o, now, mate]))
}

/**
 * The lines of a design that its pages say otherwise (differ.mjs), said alike: as this page says them, or as text does. mates: only on
 * these pages. → { ops, texts } the lines as they are said now
 */
export function agreeing(pages, page, { lines = differing(pages, page), text = null, mates = null } = {}) {
  const ops = [], texts = []
  for (const { o, others } of lines) {
    const next = others.find((one) => one.text === text)?.o.text ?? String(o.text), was = String(o.text)
    let done = 0
    const put = (one, words, on) => { if (one.isLocked || String(one.text) === words) return; ops.push(saying(one, words, on)); done += 1 }
    if (!mates) put(o, next, page)
    for (const other of others) if (!mates || mates.includes(other.page.id)) put(other.o, next, other.page)
    for (const [number, now, on] of partIs(o, FACT.place) ? doorNumber([page, ...setOf(pages, page).filter(({ id }) => id !== page.id)], next === was ? others[0].o.text : was, next) : []) put(number, now, on)
    if (done) texts.push(oneLine(next))
  }
  return { ops, texts }
}

const FACT = { day: 'day|date', time: 'time|hours', place: 'place|venue|location|address|where', reply: 'reply|rsvp|contact|phone' }
const CALLED = { day: 'date', time: 'time', place: 'place', reply: 'reply line' }
/** The one place on a page a fact stands, as { o, index, text }, { several }, or null. */
function factOn(page, kind, said) {
  if (kind === 'day') return meantOf(daysOn(page, { dated: said?.full }), FACT.day)
  if (kind === 'place') return placeOn(page)
  if (kind === 'reply') return replyOn(page, said?.contact, said?.own)
  const times = timesOn(page), { of } = said
  // whose time it is: "dinner is at 7" is not the wedding's three o'clock
  const near = of ? times.filter(({ o, index }) => { const word = wordAt(o.text, of); return word >= 0 && (index > word ? !times.some((other) => other.o === o && other.index > word && other.index < index) : !times.some((other) => other.o === o && other.index > word)) }) : []
  const about = of && !near.length && page.parts.some((o) => wordsOf(o) && wordAt(o.text, of) >= 0)
  const whole = times.filter(({ part }) => !part), meant = near.length ? near : !of || (about && times.length === 1) ? (whole.length ? whole : times) : []
  if (times.length && !meant.length) return { other: times[0] }
  return meantOf(meant, FACT.time)
}
/** What a fact is once it is changed: { next } the piece as it will stand, { ask, choices } or { say }. */
/** A date in the order they say it ("14 March", "March 14"), or the page's own where they say neither ("the 14th of March"); in another language it is their words, with the year the page had. */
function ordered(line, said, was) {
  if (said.theirs) { const year = said.year ?? /(?<!\d)20\d\d(?!\d)/.exec(was)?.[0]; return `${said.theirs}${year && !said.theirs.includes(year) ? `${/ de /i.test(said.theirs) ? ' de' : ''} ${year}` : ''}` }
  // (on a page in another language no English weekday is put beside their day)
  if (/\d/.test(was) && /\p{L}{3}/u.test(was) && !daysIn(was).length) { const year = said.year ?? /(?<!\d)20\d\d(?!\d)/.exec(was)?.[0], bare = `${said.bare}${year ? `, ${year}` : ''}`; return ['day', 'of'].includes(said.order) ? dayFirst(bare) : bare }
  return said.order === 'day' || said.order !== 'month' && (isDayFirst(was) || said.order === 'of' && !daysIn(was).length) ? dayFirst(line) : line
}
/** What to say for another start: with am or pm where "it starts at 5" would only be asked again. */
function startsAt(was, clock, said, around) {
  const open = timeAnew(was, { from: clock }, around)
  if (!open?.which) return [`it starts at ${clock}`]
  return said.half ? [`it starts at ${clock} ${said.half}m`] : open.choices
}
function factAnew(kind, said, found, now, around = '') {
  const was = found.text
  if (kind === 'time') {
    if (said.of && !said.to && found.to && !said.from) return null
    // (another time for a start and an end both: which of them is not ours to say)
    if (found.to && said.from && !said.to && !said.side) return { ask: `It says ${was}. Is ${said.from} when it starts, or the only time?`, choices: [...startsAt(was, said.from, said, around), `change “${was}” to “${said.from}”`] }
    const out = timeAnew(was, said, around)
    // ("at 5 sharp", of a line that has no such word yet)
    const sharp = said.sharp && !/^\s*(?:sharp|on the dot)(?!\p{L})/iu.test(String(found.o.text).slice(found.index + was.length)) ? ` ${said.sharp}` : ''
    // (said of the start alone, of a time that has an end: behind the start)
    const [first] = sharp && found.to && !said.to && out?.text ? timesIn(out.text, true) : []
    if (first?.to) return { next: `${out.text.replace(first.from, () => `${first.from}${sharp}`)}${said.zone ?? timesIn(was, true)[0]?.zone ?? ''}` }
    return out?.text ? { next: `${out.text}${said.zone ?? timesIn(was, true)[0]?.zone ?? ''}${sharp}` } : out ?? { ask: 'What time is that?' }
  }
  if (kind === 'day') {
    if (said.which) return { ask: `It says ${was}. ${said.line} of which month?`, choices: said.which.map((one) => `change the date to ${one}`) }
    if (!said.full && !found.only) return { ask: `It says ${was}. Which ${said.line.replace(/^(?:Next|This|Every|Each)(?= )/, (word) => word.toLowerCase())}? Say the date with it.` }
    // ("Open mic every Thursday": a capital only where a line starts)
    if (!said.full) return { next: !partIs(found.o, FACT.day) && /[\p{L}\d,]\s*$/u.test(String(found.o.text).slice(0, found.index)) ? said.line.replace(/^(?:Next|This|Every|Each)(?= )/, (word) => word.toLowerCase()) : said.line }
    const bare = !found.weekday && !found.only
    // (a page that says the year keeps saying it: the one it had, or the next when that day is over)
    if (found.year && !said.year) {
      const had = Number(/\d{4}/.exec(found.year)[0]), [month, n] = said.bare.split(' '), over = new Date(`${month} ${parseInt(n, 10)}, ${had}`) < new Date(now.getFullYear(), now.getMonth(), now.getDate())
      const day = readFacts(`${said.bare}, ${over ? had + 1 : had}`, now)?.day
      if (day?.full && !said.theirs) return { next: ordered(`${bare ? day.bare : day.line}, ${day.year}`, said, was) }
    }
    return { next: ordered(`${bare ? said.bare : said.line}${said.year ? `, ${said.year}` : ''}`, said, was) }
  }
  // ("1422 Maple Ave, not 1420": the town behind the street was not what was wrong)
  if (kind === 'place' && said.not) {
    const [street] = /(?<![\p{L}\d])\d{1,5}[a-z]? [^,\n]+/u.exec(was) ?? []
    if (street && street !== was && /^\d{1,5}[a-z]? [^,\n]+$/u.test(said.text) && street.toLowerCase().includes(said.not.toLowerCase())) return { next: was.replace(street, () => said.text) }
    // ("St. Paul, not Minneapolis": the street was not)
    const at = street ? was.toLowerCase().indexOf(said.not.toLowerCase(), was.indexOf(street) + street.length) : -1
    if (at > 0 && !/^\d/.test(said.text) && !said.text.includes('\n') && !/[\p{L}\d]/u.test(was.charAt(at - 1) + was.charAt(at + said.not.length))) return { next: was.slice(0, at) + said.text + was.slice(at + said.not.length) }
  }
  if (kind === 'place') { const lines = was.split('\n'); return /^\d/.test(said.text) && lines.length > 1 && /^\d/.test(lines.at(-1)) ? { next: [...lines.slice(0, -1), said.text].join('\n') } : { next: said.text } }
  return { next: replyAnew(was, said) }
}
// ("7.30pm" and "7:30 pm" are one time)
const LATE = /^\s?(?:till|til|until|to|[-–—])\s?(?:late|close|closing|dusk|sunset|dark)(?!\p{L})/iu
const sameClock = (text) => String(text).toLowerCase().replace(/[.:\s]/g, '')
const oneLine = (text) => String(text).replace(/,?\s*\n\s*/g, (gap) => (gap.startsWith(',') ? ', ' : kindOfBreak(text))).trim()
const kindOfBreak = (text) => (/\n\d/.test(text) ? ', ' : ' ')
const plainly = (kind, text) => (kind === 'time' || kind === 'day' ? oneLine(text) : quoted(oneLine(text)))
/** The words a fact is put on a page with, where it had none. */
const A_DAY = /^(?:sun|mon|tues?|wed|thu(?:rs?)?|fri|sat|(?:sun|mon|tues|wednes|thurs|fri|satur)days?)\.?$/i
const factWords = {
  day: (said, page) => ordered(`${said.line}${said.year ? `, ${said.year}` : ''}`, said, page?.parts.map((o) => (partIs(o, FACT.day) ? wordsOf(o) : '')).join(' ') ?? ''),
  time: (said) => (said.from ? [said.from, said.to].filter(Boolean).join(' to ').replace(/^(\d{1,2}(?::\d\d)?|(?:half past |quarter past |quarter to )?(?!noon|midnight)\p{L}+(?: thirty| fifteen)?(?: o['’]clock)?)$/iu, 'at $1') + (said.zone ?? '') + (said.sharp ? ` ${said.sharp}` : '') : null), // (in their own words; a 7 on its own line says nothing: "at 7")
  place: (said) => said.text,
  reply: (said, page) => said.text ?? (said.own || page && bareContacts(page) ? said.contact : null) ?? `${replyTo(said.contact)}${said.by ? ` ${said.by}` : ''}`,
}

/**
 * Facts said of a page ("it starts at 7", "June 12 at 3 pm", "reply to 555 0142"): what stands there of each is changed, on this page
 * and wherever the same stands on the ones that go with it, and nothing else. What it has no place for yet is `missing`: whoever has
 * the design's own places (starters.mjs moreSaid) puts it there, else (slots: false) it is a line of its own. All of it or nothing.
 */
function factsOn({ facts, page, pages, slots, newId, on = null, now = new Date() }) {
  const where = on ? `, on the ${on}` : ''
  if (facts.quiet) return { say: 'All right, it stays off. Say it when you know, and I will add it.' }
  if (facts.day?.none) return { say: `There is no ${facts.day.none}, so I left the date. Which day is it?` }
  const mates = [page, ...setOf(pages, page).filter(({ id }) => id !== page.id)], texts = new Map(), said = [], names = new Set(), other = [], missing = {}, first = []
  const at = (one) => ({ ...one, parts: one.parts.map((o) => (texts.has(o.id) ? { ...o, text: texts.get(o.id) } : o)) })
  const put = ({ o, index, text }, next) => { const lead = next && /(?:^|\s)at $/i.test(String(o.text).slice(0, index)) && / to |–|-/.test(next) && !/ to |–|-/.test(text) ? 3 : 0; texts.set(o.id, `${String(o.text).slice(0, index - lead)}${lead && index === lead ? next : next}${String(o.text).slice(index + text.length)}`) }
  if (facts.names) {
    const pair = pairOn(page)
    if (!pair) return { ask: 'I do not see two names on the page.', choices: [`change “${wordsOf(thingsSaid(page, 'the headline')[0] ?? page.parts.find((o) => wordsOf(o)) ?? {}).slice(0, 40)}” to “${facts.names.join(' and ')}”`] }
    if (pair.names.every((name, i) => same(name) === same(facts.names[i]))) return { say: `It says ${facts.names.join(' and ')} already.` }
    for (const mate of mates) for (const o of mate.parts.filter((one) => kindOf(one) === 'words')) {
      // both at once, so that two who trade places do
      const text = String(o.text).replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${pair.names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\p{N}])`, 'gu'), (name) => facts.names[same(name) === same(pair.names[0]) ? 0 : 1])
      if (text === o.text) continue
      if (o.isLocked) return LOCKED
      texts.set(o.id, text)
      if (mate !== page) names.add(mate.name)
      else first.push(o.id)
    }
    said.push(`It is ${facts.names.join(' and ')} now${where}.`)
  }
  const sizes = sizesOf(pages, page)
  let already = null
  for (const kind of ['day', 'time', 'place', 'reply']) {
    const asked = facts[kind]
    if (!asked) continue
    // ("1pm till late", and now "2 to 6": the late goes with it)
    const whole = (one) => { const more = kind === 'time' && asked.to && one?.text && !one.several && LATE.exec(String(one.o.text).slice(one.index + one.text.length))?.[0]; return more ? { ...one, text: one.text + more, comma: /^\s+\d/.test(String(one.o.text).slice(one.index + one.text.length + more.length)) } : one }
    const found = whole(factOn(at(page), kind, asked)), around = kind === 'time' ? at(page).parts.map((o) => o.text ?? '').join('\n') : ''
    // a fact as another size of this page says it, in the place the design has for it
    const own = (mate) => { const one = kind === 'day' ? meantOf(daysOn(at(mate), { dated: asked.full }), FACT.day) : kind === 'time' ? meantOf(timesOn(at(mate)), FACT.time) : kind === 'place' ? placeOn(at(mate)) : replyOn(at(mate), asked.contact, asked.own); return one?.o && !one.several && partIs(one.o, FACT[kind]) ? one : null }
    if (found?.other) {
      const { of } = asked, clock = clockWords(asked.from ?? asked.to) ?? asked.from ?? asked.to
      return { ask: `The page does not say when ${of === 'doors' ? 'the doors open' : `${/^(?:dinner|lunch|brunch|breakfast)$/.test(of) ? '' : 'the '}${of} ${/s$/.test(of) ? 'are' : 'is'}`}. Its time is ${found.other.text}, and I left it.`, choices: [`add “${Cap(of)} at ${clock}”`, ...startsAt(found.other.text, clock, asked, around)] }
    }
    // ("saturday 9-2" where a line says the hours of several days: which of them it is about is theirs to say, word for word)
    if (kind === 'day' && !asked.full && found && !found.several) {
      const line = oneLine(wordsOf(found.o)), rest = line.replace(oneLine(found.text), ' '), of = (words) => new Set([...words.toLowerCase().matchAll(/(?<!\p{L})(mon|tue|wed|thu|fri|sat|sun)(?:s|rs?|nes|ur)?(?:days?)?(?!\p{L})/gu)].map(([, day]) => day))
      if (of(rest).size) {
        const [day] = of(asked.line), was = new RegExp(`(?<!\\p{L})${day}[^,;.]*`, 'iu').exec(line)?.[0]?.trim(), next = [asked.line, facts.time && (clockWords(facts.time.from) ?? facts.time.from), facts.time?.to && `to ${facts.time.to}`].filter(Boolean).join(' ')
        return { ask: 'That line says more than one day, so I left it.', choices: [`change “${was ?? found.text}” to “${next}”`] }
      }
    }
    if (found?.several) return { ask: `There are ${found.several.length} ${CALLED[kind]}s on the page. Which one?`, choices: found.several.slice(0, 3).map(({ text }) => `change “${oneLine(text).slice(0, 60)}” to “${oneLine(kind === 'time' && asked.from ? clockWords(asked.from) ?? asked.from : factWords[kind](asked) ?? '').slice(0, 60)}”`) }
    // ("the place is jump city": a name, or what they think of it)
    if (asked.ask) { const text = oneLine(asked.text), was = found ? oneLine(found.text) : ''; if (same(text) !== same(was)) return { ask: `Should the ${CALLED[kind]} say ${quoted(text)}?`, choices: [was ? `change “${was}” to “${text}”` : `add “${text}”`] } }
    // ("Apply at Rosie's Diner, 200 Main St", or an email, and then a number to call: both are how to)
    // (and a website beside a line that says how to reply is a line of its own)
    // ("RSVP by May 1" beside a website is no "example.com by May 1")
    if (!found || kind === 'reply' && !asked.contact && isSite(found.text) && CONTACT.exec(found.text)?.[0] === found.text.trim() || kind === 'reply' && isSite(asked.contact) && !sameKind(found.text, asked.contact) || kind === 'reply' && asked.contact && (CONTACT.test(found.text) ? /^(?:call|text|ring|phone|e-?mail)(?!\p{L})/iu.test(asked.text ?? '') && !sameKind(found.text, asked.contact) : /\d/.test(found.text))) {
      if (kind === 'time' && asked.of) return { ask: `The page does not say when ${asked.of === 'doors' ? 'the doors open' : asked.of} ${asked.of === 'doors' ? '' : 'is'}`.trim() + '.', choices: [`add “${Cap(asked.of)} at ${clockWords(asked.from ?? asked.to) ?? asked.from}”`] }
      const words = factWords[kind](asked, at(page))
      // ("its at the White Hart", where one line says it all, the old place too: never a second place beside it)
      if (kind === 'place' && !found) { const old = placeInside(at(page)); if (old) return { ask: `It says ${quoted(oneLine(old))} already, in one line with the rest, so I left it.`, choices: [`change “${oneLine(old)}” to “${oneLine(asked.text)}”`] } }
      if (!words) return { ask: 'The page does not say when it starts.', choices: [`it is 3 to ${asked.to}`] }
      // ("saturday 9-2" beside other hours: "9 to 2" without its day says something else)
      missing[kind] = kind === 'time' && facts.day && !facts.day.full && !missing.day ? `${facts.day.line} ${words.replace(/^at (?=\d)/, '')}` : words
      continue
    }
    if (found.o.isLocked) return LOCKED
    const out = factAnew(kind, asked, found, now, around)
    if (!out?.next) return out ?? { ask: 'What time is that?' }
    if (same(out.next) === same(found.text) || kind === 'time' && sameClock(out.next) === sameClock(found.text)) {
      // (changed on this page by hand before: a size of it that still says the old one is told now)
      const old = sizes.flatMap((mate) => { const one = own(mate); return one && same(one.text) !== same(found.text) && !one.o.isLocked ? [[mate, one]] : [] })
      for (const [, one] of old) put(one, found.text)
      if (old.length) said.push(`It says ${plainly(kind, found.text)} already, and now the ${listed([...new Set(old.map(([mate]) => spoken(mate.name)))])} ${old.length > 1 ? 'do' : 'does'} too.`)
      else already = `It says ${plainly(kind, found.text)} already.`
      continue
    }
    put(found, `${out.next}${found.comma ? ',' : ''}`)
    first.push(found.o.id)
    if (kind === 'place') for (const [o, text, mate] of doorNumber(mates, found.text, out.next)) { texts.set(o.id, text); if (mate !== page) names.add(mate.name) }
    // the same words elsewhere on it, and on the pages that go with it
    for (const mate of mates) {
      const seen = kind === 'time' ? timesOn(at(mate)).map(whole) : kind === 'day' ? daysOn(at(mate), { dated: asked.full }) : mate === page ? [] : [kind === 'place' ? placeOn(at(mate)) : replyOn(at(mate), asked.contact, asked.own)].filter((one) => one && !one.several)
      const there = seen.filter((one) => !(mate === page && one.o.id === found.o.id))
      for (const one of there.filter(({ text }) => same(text) === same(found.text))) { if (one.o.isLocked) { other.push('What is locked stayed as it was.'); continue } put(one, `${out.next}${one.comma ? ',' : ''}`); if (mate !== page) names.add(mate.name) }
      const differs = mate !== page && !there.some(({ text }) => same(text) === same(found.text)) && there.find(({ o }) => partIs(o, FACT[kind]))
      // (another size of this page, where this one was changed by hand before: it says the new one as well)
      const stale = differs && sizes.includes(mate) && own(mate)
      if (stale && !stale.o.isLocked) { put(stale, out.next); names.add(mate.name) } else if (differs) other.push(`The ${spoken(mate.name)} says ${plainly(kind, differs.text)}, and I left it.`)
      // a weekday in the headline that is not the new one's
      const [, old] = /^(\p{L}+day)(?:,|$)/u.exec(found.text) ?? [], headed = kind === 'day' && old && mate === page && !new RegExp(old, 'i').test(out.next) && at(page).parts.find((o) => o.id !== found.o.id && kindOf(o) === 'words' && wordAt(o.text, old) >= 0)
      if (headed) other.push(`${quoted(wordsOf(headed))} still says ${old}.`)
    }
    said.push(`${plainly(kind, found.text)} is ${plainly(kind, out.next)} now${where}.`)
    if (asked.doubt) other.push(asked.doubt)
  }
  if (!texts.size && !Object.keys(missing).length) return { say: already ?? 'It says that already.' }
  const byId = new Map(mates.flatMap((mate) => mate.parts.map((o) => [o.id, [o, mate]])))
  const ops = [...texts].map(([id, text]) => { const [o, mate] = byId.get(id); return saying(o, text, at(mate)) })
  const told = [...said, ...(names.size ? [saysToo([...names]).trim()] : []), ...new Set(other)]
  if (!Object.keys(missing).length) return { ops, notes: first, say: told.join(' ') }
  if (missing.day && facts.day.doubt) told.push(facts.day.doubt)
  // (one more way to reply is a line of its own: the design's own place for it is taken)
  if (slots && !(missing.reply && replyOn(at(page)))) return { ops, notes: first, say: told.join(' '), missing }
  return linesFor(missing, { ops, told, first, page, pages, mates, texts, newId })
}
/** Facts a page has no place for: a time after the day, the others as lines of their own. */
function linesFor(missing, { ops, told, first, page, pages, mates, texts, newId }) {
  const at = (one) => ({ ...one, parts: one.parts.map((o) => (texts.has(o.id) ? { ...o, text: texts.get(o.id) } : o)) })
  const rest = { ...missing }, out = [...ops], notes = [...first], day = missing.time && meantOf(daysOn(at(page)), FACT.day)
  if (day && !day.several && !day.only && !day.o.isLocked && !/\n/.test(day.o.text)) {
    const text = `${String(day.o.text).trimEnd()}${/^\d+(?::\d\d)?(?: ?[ap]\.?m\.?)?$|^(?:noon|midnight)$/i.test(missing.time) ? ' at ' : /^at /.test(missing.time) ? ' ' : ', '}${missing.time}`, too = alsoOn(pages.map(at), at(page), { was: day.o.text, text })
    texts.set(day.o.id, text)
    for (const op of too.ops) texts.set(op.target.ids[0], op.changes.text)
    const from = new Set(texts.keys()), byId = new Map(mates.flatMap((mate) => mate.parts.map((o) => [o.id, [o, mate]])))
    out.splice(0, out.length, ...[...from].map((id) => { const [o, mate] = byId.get(id); return saying(o, texts.get(id), at(mate)) }))
    told.push(`Added: ${quoted(oneLine(text))}.${too.say}`)
    notes.push(day.o.id)
    delete rest.time
  }
  if (Object.keys(rest).length) {
    const lines = Object.entries(rest).map(([kind, text]) => (kind === 'time' ? capital(text) : text)), added = addedLine(lines.join('\n'), { page: at(page), pages: pages.map(at), newId })
    if (!added) return { say: `There is no room for ${listed(lines.map((line) => quoted(oneLine(line))), 'and')} on the page. Take something out, or make some words smaller, and say it again.` }
    out.push(...added.ops)
    notes.push(added.notes[0])
    told.push(`Added ${listed(lines.map((line) => quoted(oneLine(line))), 'and')}.${added.say}`)
  }
  return { ops: out, notes, say: told.join(' ') }
}
/**
 * A line of its own, in the page's own column and letters, where there is room for it (room.mjs), and on the pages that say the same
 * things in another size. → { ops, notes, say } or null when this page has no room.
 */
function addedLine(text, { page, pages, newId, by = null, side = 'under', only = false }) {
  const mates = only ? [] : sizesOf(pages, page)
  const ops = [], notes = [], on = [], full = [], moved = []
  let gave = false
  for (const one of [page, ...mates]) {
    const beside = by && one !== page ? one.parts.find((o) => kindOf(o) === 'words' && same(o.text) === same(by.text)) : by
    const spot = lineOn(one, text, { ...(beside && { by: beside }), side })
    if (!spot || spot.long) { if (one === page) return null; full.push(one.name); continue }
    const id = newId(), { like } = spot, colors = like ? null : colorsOf(one)
    ops.push(...stampPage(one), ...spot.moves.map(([o, changes]) => update([o.id], changes)), { kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text, ...spot.box, style: {
      backgroundColor: 'transparent', borderWidth: 0, foregroundColor: like ? inkOf(like) : colors.ink, fontSize: spot.size, ...(like?.fontFamily && { fontFamily: like.fontFamily }), ...(like?.fontWeight && { fontWeight: like.fontWeight }), ...(like?.lineHeight && /\n/.test(text) && { lineHeight: like.lineHeight }), textXAlign: like?.textXAlign ?? 'middle', textYAlign: 'middle', ...(one.options.groupId && { groupId: one.options.groupId }), design: { page: one.id, part: 'Words' } } })
    notes.push(id)
    if (spot.headline) gave = true
    else if (spot.moves.length) moved.push(spot.moves.some(([, changes]) => changes.fontSize))
    if (one !== page) on.push(one.name)
  }
  const pagesSaid = (names) => { const list = [...new Set(names.map(spoken))]; return list.length > 2 ? 'other pages' : list.join(' and the ') }, many = (names) => new Set(names.map(spoken)).size > 1
  return { ops, notes, say: `${on.length ? ` The ${pagesSaid(on)} ${many(on) ? 'have' : 'has'} it too.` : ''}${full.length ? ` There is no room for it on the ${pagesSaid(full)}.` : ''}${moved.length ? roomSaid(moved.some(Boolean)) : ''}${gave ? HEADLINE_GAVE : ''}` }
}

/** "Salad 8" on a menu: one more dish under the last, its price where the prices stand, on each of its sizes. Null when it is no dish. */
function dishOn(text, mates, newId) {
  const [, name, price] = /^(\D{2,60}?)[,:]? ([$€£]? ?\d{1,4}(?:[.,]\d{1,2})?)$/u.exec(text) ?? [], ops = [], notes = []
  if (!name || /(?:^| )(?:at|from|until|by|age|ages|room|for|no|over|under)$/i.test(name)) return null
  for (const page of mates) {
    const part = (kind, n) => page.parts.find((o) => same(o.partName) === `${kind} ${n}` && wordsOf(o))
    const rows = page.parts.flatMap((o) => { const n = wordsOf(o) && /^dish (\d+)$/i.exec(o.partName ?? '')?.[1]; return n && part('price', n) ? [{ n: Number(n), dish: o, price: part('price', n) }] : [] }).sort((a, b) => a.n - b.n)
    if (rows.length < 2) return null
    const [before, last] = rows.slice(-2), step = boxOf(last.dish).y - boxOf(before.dish).y, taken = page.parts.filter((o) => wordsOf(o)).map((o) => lettersOf(o))
    const next = [last.dish, last.price].map((o) => { const ink = lettersOf(o); return { ...ink, y: ink.y + step } })
    if (step <= 0 || next.some((ink) => ink.y + ink.height > page.box.y + page.box.height * 0.95 || taken.some((other) => meets(other, ink)))) return { say: `The list has no room for ${quoted(`${capital(name)} ${price}`)}, so I left it off. Take a dish out, and say it again.` }
    const sign = /^\s*([$€£] ?)/.exec(last.price.text)?.[1] ?? '', ids = [newId(), newId()]
    ops.push(...stampPage(page), { kind: 'duplicate_nodes', target: { ids: [last.dish.id, last.price.id] }, offset: { x: 0, y: round(step) }, ids },
      update([ids[0]], { text: capital(name), design: { page: page.id, part: `Dish ${last.n + 1}`, slot: null } }), update([ids[1]], { text: /^\d/.test(price) ? `${sign}${price}` : price, design: { page: page.id, part: `Price ${last.n + 1}`, slot: null } }))
    notes.push(ids[0])
  }
  const others = [...new Set(mates.slice(1).map(({ name: called }) => spoken(called)))]
  return { ops, notes: notes.slice(0, 1), say: `Added ${quoted(capital(name))} at ${price}.${others.length ? ` The ${others.length > 2 ? 'other pages have' : `${others.join(' and the ')} ${others.length > 1 ? 'have' : 'has'}`} it too.` : ''}` }
}

/** Why a page is not made in a size, or null: a line of it would not be large enough to print, or it is a slice of its picture with small words in the middle. */
const noRoomIn = ({ left, huddled }) => (left.length ? `is too small for every line of this page: there is no room for ${listed(left.map(quoted), 'and')} in letters large enough to print.` : huddled ? 'cuts this picture to a strip, with small words in the middle.' : null)

/** Why this page takes no other size at all, or null. */
function stuckIn(page) {
  const stuck = lockedOn(page)
  if (stuck.length) return `${stuck[0] === page.options ? 'The page' : Cap(called([stuck[0]]))} is locked, and another size moves everything. Unlock ${stuck.length === 1 ? 'it' : `the ${stuck.length} locked things`} first, or say “make a ${page.size.w === page.size.h ? 'story' : 'square post'} of it” for a copy in another size.`
  return page.parts.length + 3 > MOST ? `This page has ${page.parts.length} parts, more than I can lay out again in one step. Group or remove a few first.` : null
}
const isNow = (page, size) => Math.abs(size.width - page.box.width) < 1 && Math.abs(size.height - page.box.height) < 1
/** Why this page is not made in a size, in the few words the page's bar has room for, or null: the answer a press gives (size, below), before it. */
export function sizeRefused(page, { unit, w, h }) {
  const size = inBox({ unit, w, h })
  if (isNow(page, size)) return null
  const stuck = stuckIn(page)
  if (stuck) return stuck
  const { left, huddled } = resizeOps(page, size, page.box, () => 'n')
  const line = (text) => quoted(text.length > 32 ? `${text.slice(0, 30).trimEnd()}…` : text)
  return left.length ? `Too small for ${line(left[0])}${left.length > 1 ? ` and ${left.length - 1} more line${left.length > 2 ? 's' : ''}` : ''}. Choose another size.` : huddled ? 'It cuts this picture to a strip. Choose another size.' : null
}
/** The same for a whole list of sizes, in steps: { all: the reason when it is one for every size, by: { [size id]: a few words for its row } }. */
export function* sizesRefused(page, sizes) {
  const all = stuckIn(page), by = {}
  if (!all) for (const { id, unit, w, h } of sizes) {
    const size = inBox({ unit, w, h })
    yield
    if (isNow(page, size)) continue
    const { left, huddled } = yield* resizing(page, size, page.box, () => 'n', undefined, undefined, { whether: true })
    if (left.length) by[id] = 'Too small for every line'
    else if (huddled) by[id] = 'Cuts this picture to a strip'
  }
  return { all, by }
}

const ACTS = {
  start: ({ input }) => ({ run: { kind: 'start', ...input } }),
  pick: ({ input }) => ({ run: { kind: 'pick', ...input } }),
  more: ({ input }) => ({ run: { kind: 'more', ...input } }),
  undo: () => ({ run: { kind: 'undo' } }),
  look: ({ input, page }) => ({ run: { kind: 'look', feel: input.feel ?? 'another look', page: page.id } }),

  size({ input, page, pages, nodes, newId }) {
    const mate = input.name && setOf(pages, page).find((one) => one.id !== page.id && same(one.name) === same(input.name))
    if (mate) return { say: `There is a ${input.name.toLowerCase()} of it already, beside it. This page is still the ${spoken(page.name)}: say “copy the ${input.name.toLowerCase()}” for another one.` }
    const size = input.turn
      ? ((input.turn === 'wide') === page.size.w > page.size.h ? null : inBox({ ...page.size, w: page.size.h, h: page.size.w }))
      : input.page ? inBox(input.page) : inBox(asPage(input))
    if (!size || isNow(page, size)) return { say: `It is ${sizeWords(page.size)} already.` }
    const stuck = stuckIn(page)
    if (stuck) return { say: stuck }
    const mine = [page.id, ...page.parts.map((o) => o.id)]
    const hits = optionsOf(nodes).some((o) => !mine.includes(o.id) && !o.isComment && meets(boxOf(o), { ...page.box, width: size.width, height: size.height }))
    const at = hits ? besidePage(nodes, page, size, mine) : { x: page.box.x, y: page.box.y }
    const laid = resizeOps(page, size, at, newId)
    const no = noRoomIn(laid)
    if (no) return { small: true, say: `${sizeWords(size.page)} ${no} So the page is as it was.` }
    if (input.name) laid.ops[0].changes.page = { ...laid.ops[0].changes.page, name: input.name }
    return { ops: [...stampPage(page), ...laid.ops, ...(input.name ? sizesRenamed(pages, page, input.name) : [])], pages: [page.id],
      say: `${input.name ? `A ${input.name.toLowerCase()}, ` : ''}${sizeWords(size.page)}${input.name ? '' : ' now'}.${laid.moved ? ' The shape changed, so I laid the words out again.' : ''}${hits ? ' It stands beside your notes, where it has room.' : ''}`, ...(laid.moved && { lands: 'keep' }) }
  },
  sizes({ input, page, pages, nodes, newId }) {
    if (input.unknown) return { ask: `How big is ${/^[aeiou]/i.test(input.unknown) ? 'an' : 'a'} ${input.unknown}? Say its size, like 5 x 7 in, and I make it with the rest.`, open: input }
    // (one of the size asked for is there already: a second would be the same page again. A press names the page it wants, and a sentence only its size: `once`)
    const mateOf = (one) => { const { width, height } = inBox(one.page ?? asPage(one)); return setOf(pages, page).find((mate) => (input.once || same(mate.name) === same(one.name)) && Math.abs(mate.box.width - width) < 1 && Math.abs(mate.box.height - height) < 1) }
    const there = (one) => Boolean(mateOf(one)), key = (one) => `${same(one.name)}${input.once ? ` ${one.said}` : ''}`, a = (one) => one.as ?? `${/^[aeiou]/i.test(one.name) ? 'an' : 'a'} ${one.name.toLowerCase()}`
    const wanted = input.sizes.filter((one, i, all) => !there(one) && all.findIndex((other) => key(other) === key(one)) === i), had = input.sizes.filter(there)
    // (what was changed by hand on this page since: the one that is there says it too now, so nobody hands on the old day)
    const stale = agreeing(pages, page, { mates: had.map((one) => mateOf(one).id) })
    const already = had.length ? `There is ${listed(had.map(a), 'and')} of it already` : '', now = stale.texts.length ? `, and ${had.length > 1 ? 'they say' : 'it says'} ${stale.texts.length > 3 ? 'what this page says' : listed(stale.texts.map(quoted), 'and')} now too` : ''
    if (!wanted.length) return stale.ops.length ? { ops: stale.ops, say: `${already}${now}.` } : { say: `${already}. Say “copy the ${spoken(mateOf(had[0]).name)}” for another one.` }
    const ops = [...stampPage(page), ...stale.ops], made = [], all = linesOn(nodes, pages), piece = pieceOf(all, all.find(({ id }) => id === page.id) ?? page)
    const set = page.set ?? page.id
    let after = { ...page, box: { ...page.box } }
    const taken = [...nodes], less = [], fit = []
    for (const one of wanted) {
      const i = fit.length
      const size = inBox(one.page ?? asPage(one)), at = besidePage(taken, after, size)
      const ids = new Map([page.id, ...page.parts.map((o) => o.id)].map((id) => [id, newId()])), group = page.options.groupId ? newId() : undefined
      // (the order the notes are stacked in is the order their copies are named in)
      const stacked = optionsOf(nodes).filter((o) => ids.has(o.id)).map((o) => o.id)
      const laid = resizeOps(page, size, at, newId, (id) => ids.get(id), group), no = noRoomIn(laid)
      if (no) { less.push([one, no]); continue }
      if (!page.set && !fit.length) ops.push(update([page.id], { page: { set: {} } }))
      fit.push(one)
      ops.push({ kind: 'duplicate_nodes', target: { ids: stacked }, offset: { x: at.x - page.box.x, y: at.y - page.box.y }, ids: stacked.map((id) => ids.get(id)) }, ...ownGroup(page, ids, () => group))
      laid.ops[0].changes.page = { ...laid.ops[0].changes.page, name: one.name, set, index: Math.max(...setOf(pages, page).map((one) => one.index)) + i + 1 }
      // (whoever opens its link is not shown the same piece in every size: piece.mjs)
      const box = { ...at, width: size.width, height: size.height }
      laid.ops[0].changes.design = { part: sizeMark({ ...page, box, parts: partsChanged(page.parts, laid.ops, (id) => ids.get(id)) }, piece) }
      ops.push(...laid.ops)
      after = { ...after, box: { ...after.box, ...at, width: size.width, height: size.height } }
      taken.push({ options: { id: ids.get(page.id), xPos: at.x, yPos: at.y, width: size.width, height: size.height } })
      made.push(ids.get(page.id))
    }
    const title = titleOn(page), not = less.map(([one, why]) => `${Cap(a(one))} ${why}`).join(' '), names = less.map(([one]) => one.name.toLowerCase())
    if (!made.length) return { small: names, say: `${not} So I made ${less.length > 1 ? 'none' : 'no other page'}.${already ? ` ${already}${now}.` : ''}`, ...(stale.ops.length && { ops: stale.ops }) }
    return { ops, pages: made, lands: 'keep', long: true, ...(less.length && { small: names }), say: `${Cap(listed(fit.map(a), 'and'))}${title ? ` of “${title}”` : ''}, beside yours. ${less.length ? `${not} So I didn’t make ${less.length > 1 ? 'those' : 'that one'}. ` : ''}${already ? `${already}${now || `, so I left ${had.length > 1 ? 'those' : 'that'}`}. ` : ''}The first page stays as it is.` }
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
  renamePage({ input, page, pages }) {
    const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!name) return { say: 'What should the page be called?' }
    if (name === page.name) return { say: `It is called ${name} already.` }
    return { ops: [...stampPage(page), update([page.id], { page: { name } }), ...sizesRenamed(pages, page, name)], say: `The page is called ${name} now.` }
  },
  copyPage({ page, nodes, newId }) {
    const at = besidePage(nodes, page, page.box), ids = new Map([page.id, ...page.parts.map((o) => o.id)].map((id) => [id, newId()]))
    const stacked = optionsOf(nodes).filter((o) => ids.has(o.id)).map((o) => o.id)
    return { ops: [...stampPage(page), { kind: 'duplicate_nodes', target: { ids: stacked }, offset: { x: round(at.x - page.box.x), y: round(at.y - page.box.y) }, ids: stacked.map((id) => ids.get(id)) }, ...ownGroup(page, ids, newId),
      // (somebody wants it twice: the second is no size of anything)
      ...(page.options.partName ? [update([ids.get(page.id)], { design: { part: null } })] : [])], say: 'A copy, beside it.' }
  },
  removePage({ page }) {
    const stuck = lockedOn(page)
    if (stuck.length) return { say: `${stuck[0] === page.options ? 'The page' : Cap(called([stuck[0]]))} is locked, so I left the page. Unlock ${stuck.length === 1 ? 'it' : `the ${stuck.length} locked things on it`} first.` }
    return { ops: [{ kind: 'delete_nodes', target: { ids: [page.id, ...page.parts.map((o) => o.id)] } }], say: `The ${spoken(page.name)} is gone${page.parts.length ? `, with the ${page.parts.length === 1 ? 'one thing' : `${page.parts.length} things`} on it` : ''}.` }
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

  words({ input, notes, page, pages, slots = false, newId, now }) {
    if (input.told) return input.told
    if (input.none) return { say: `There is no ${input.none} here, so I changed nothing. This page is the ${page.name.toLowerCase()}${setOf(pages, page).length > 1 ? `, and with it ${setOf(pages, page).length > 2 ? 'are' : 'is'} the ${listed(setOf(pages, page).filter(({ id }) => id !== page.id).map(({ name }) => (/^A\d/.test(name) ? name : name.toLowerCase())))}` : ''}.` }
    if (input.facts) return factsOn({ facts: input.facts, page, pages, slots, newId, on: input.page, now })
    const [on] = notes
    if (!on) return { say: 'Which words?' }
    // ("change saturday to sat": a day has its capital, however it was typed)
    if (input.from && input.to && A_DAY.test(input.from) && A_DAY.test(input.to)) input = { ...input, to: capital(input.to) }
    if (on.isLocked) return LOCKED
    if (input.whole) {
      if (notes.length > 1) return { ask: `Those are ${notes.length} pieces: ${listed(notes.slice(0, 3).map((o) => quoted(wordsOf(o))), 'and')}. Say it of one of them.`, choices: [`change “${wordsOf(on).slice(0, 40)}” to “${input.to.slice(0, 40)}”`] }
      // ("the headline should say Big car boot sale", of words that also say when it is: only what stands before that is the headline)
      const facts = input.head ? [...daysIn(on.text), ...timesIn(on.text)] : [], more = [...daysIn(input.to), ...timesIn(input.to)].length > 0, last = Math.max(0, ...facts.map(({ index, text }) => index + text.length))
      if (facts.length && more && /\p{L}{2}/u.test(String(on.text).slice(last))) return { ask: 'Those words also say when it is and where. Say one thing at a time.', choices: [`change “${oneLine(String(on.text).slice(last)).slice(0, 40)}” to “…”`] }
      if (facts.length && !more) {
        const head = String(on.text).slice(0, Math.min(...facts.map(({ index }) => index))).replace(/[\s,;:.–-]+$/u, '').replace(/(?: (?:on|at|from|this|every|next|the|am|le|el|il|um|à|a las))+$/iu, '')
        if (!/\p{L}{2}/u.test(head)) return { ask: `Those words also say when it is. Say which of them to change: change “…” to “${input.to.slice(0, 40)}”.` }
        const text = input.to + String(on.text).slice(head.length), also = alsoOn(pages, page, { was: on.text, text, from: head, to: input.to })
        return { ops: [saying(on, text, page), ...also.ops], notes: [on.id], say: `${quoted(oneLine(head))} is ${quoted(input.to)} now.${also.say}` }
      }
      const too = alsoOn(pages, page, { was: on.text, text: input.to, ...(input.of && { part: on.partName }) })
      return { ops: [saying(on, input.to, page), ...too.ops], notes: [on.id], say: input.of ? `${quoted(input.of)} is ${input.to} now.${too.say}` : `It says ${quoted(input.to)} now.${too.say}` }
    }
    if (input.many) return { ask: `${quoted(input.from)} is there ${input.many} times. Say it with a word or two beside it.`, choices: [`change “${around3(on.text, input.from)}” to …`] }
    // one date for another: the weekday beside it is the new one's
    const [day] = input.word ? [] : daysIn(input.from), next = day && !day.only && same(day.text) === same(input.from) ? readFacts(input.to, now) : null
    if (next?.day?.full && Object.keys(next).length === 1 && daysIn(on.text).some(({ text }) => wordAt(text, input.from) >= 0 && !(/\d ?,/.test(text) && same(text) !== same(input.from)) && same(meantOf(daysOn(page), 'day|date')?.text) === same(text))) return factsOn({ facts: { day: next.day }, page, pages, slots, newId, now })
    const hit = input.word ? alone(input.from, 'u').exec(on.text) ?? alone(input.from, 'iu').exec(on.text) : null, at = input.word ? hit?.index ?? -1 : wordAt(on.text, input.from)
    if (at < 0) return { say: `I do not see ${quoted(input.from)} there.` }
    if (input.word && same(input.from) === same(input.to)) return { say: `It says ${quoted(input.to)} already.` }
    if (input.word) {
      const [was] = hit, said = /^\p{Lu}/u.test(was) ? capital(writtenLike(oneLine(was), input.to)) : input.to, breaks = was.match(/\s+/g) ?? [], words = said.split(/\s+/)
      // (a line that breaks between the words breaks there still, where there are as many of them)
      const to = breaks.length && words.length === breaks.length + 1 ? words.map((word, i) => word + (breaks[i] ?? '')).join('') : said, text = String(on.text).slice(0, at) + to + String(on.text).slice(at + was.length)
      const too = alsoOn(pages, page, { was: on.text, text, from: input.from, to })
      return { ops: [saying(on, text, page), ...too.ops], notes: [on.id], say: `${quoted(oneLine(was))} is ${quoted(oneLine(to))} now.${too.say}${wrongDay(text, now)}` }
    }
    // the same words wherever they stand: on this page, and on the ones that go with it
    const old = String(on.text).slice(at, at + input.from.length), ops = [], names = [], changed = []
    const swapped = (text) => { let out = '', rest = String(text), k; while ((k = wordAt(rest, input.from)) >= 0) { const hit = new RegExp(`^${input.from.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['‘’]/g, "['‘’]").replace(/\s+/g, '\\s+')}`, 'iu').exec(rest.slice(k))[0]; out += rest.slice(0, k) + (/^\p{Lu}/u.test(hit) && /^\p{Ll}/u.test(input.from) ? capital(input.to) : input.to); rest = rest.slice(k + hit.length) } return out + rest }
    let kept = 0
    for (const mate of [page, ...setOf(pages, page).filter(({ id }) => id !== page?.id)].filter(Boolean)) {
      const mine = mate === page ? notes : mate.parts.filter((o) => wordsOf(o) && kindOf(o) === 'words' && wordAt(o.text, input.from) >= 0 && (/^\p{Lu}/u.test(input.from) && !/^\d/.test(input.from) || same(o.text) === same(on.text)))
      for (const o of mine) { if (o.isLocked) { kept += 1; continue } ops.push(saying(o, swapped(o.text), mate)); changed.push(o.id) }
      if (mate !== page && mine.some((o) => !o.isLocked)) names.push(mate.name.toLowerCase())
    }
    if (!page) for (const o of notes) if (!o.isLocked) { ops.push(update([o.id], { text: swapped(o.text) })); changed.push(o.id) }
    for (const [o, text, mate] of page && ops.length ? doorNumber([page, ...setOf(pages, page).filter(({ id }) => id !== page.id)], on.text, swapped(on.text)) : []) { ops.push(saying(o, text, mate)); if (mate !== page) names.push(mate.name.toLowerCase()) }
    if (!ops.length) return LOCKED
    return { ops, notes: changed.slice(0, 1), say: `${quoted(old.replace(/\s+/g, ' '))} is ${quoted(/^\p{Lu}/u.test(old) && /^\p{Ll}/u.test(input.from) ? capital(input.to) : input.to)} now${input.page ? `, on the ${input.page}` : ''}.${saysToo(names)}${wrongDay(swapped(on.text), now)}${kept ? ' What is locked stayed as it was.' : ''}` }
  },
  rewrite({ input, notes, page, pages }) {
    if (!input.takes) return open(notes).length ? { agent: { does: 'rewrite', how: input.how } } : LOCKED
    const free = new Map(open(notes).map((o) => [o.id, o]))
    const takes = input.takes.map((take, i) => ({ id: `take-${i + 1}`, name: take.name, ops: take.words.filter((one) => free.has(one.id)).flatMap((one) => [saying(free.get(one.id), one.text, page), ...alsoOn(pages, page, { was: free.get(one.id).text, text: one.text }).ops]), words: take.words.map((one) => one.text) })).filter(({ ops }) => ops.length)
    return takes.length ? { takes, say: `${takes.length === 3 ? 'Three ways' : 'Here is a way'} to say it, beside yours. Yours stays as it is until you choose.` } : LOCKED
  },
  addWords({ input, page, pages, newId }) {
    if (!input.text) return { agent: { does: 'addWords', what: input.what, side: input.side ?? null } }
    const named = input.by && !/^(?:it|this)$/i.test(input.by) ? thingsSaid(page, input.by)[0] : null, side = input.side === 'above' ? 'above' : 'under'
    if (input.by && !named && !/^(?:it|this)$/i.test(input.by)) return { say: `I do not see ${input.by} on the page, so I left it. Say “add ${quoted(input.text).slice(1, -1)}” without it and I find the place.`.replace(/“add (.+)” without/, 'add “$1” without') }
    if (page.parts.some((o) => same(o.text) === same(input.text))) return { say: `It says ${quoted(input.text)} already.` }
    const dish = !input.by && !input.only && dishOn(input.text, [page, ...setOf(pages, page).filter((mate) => mate.id !== page.id)], newId)
    if (dish) return dish
    const added = addedLine(input.text, { page, pages, newId, by: named, side, only: input.only })
    if (!added) return { say: `The page has no room for ${quoted(input.text)}, so I left it off. Take something out, or make some words smaller, and say it again.` }
    const others = setOf(pages, page).some((mate) => mate.id !== page.id && mate.parts.some((o) => wordsOf(o)))
    return { notes: added.notes.slice(0, 1), ops: added.ops, say: `Added ${quoted(input.text)}${others && added.notes.length === 1 && !/no room/.test(added.say) ? `, on the ${spoken(page.name)} only` : ''}.${added.say}` }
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
  textSize({ input, notes, page, pages }) {
    const free = open(notes).filter((o) => wordsOf(o))
    if (!free.length) return notes.length ? LOCKED : { say: 'Which words?' }
    if (page && (input.all || free.length > 1) && allWords(page).every((o) => free.includes(o))) return everyWord({ input, page, pages, free: allWords(page).length ? allWords(page) : free })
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
      if (grow <= 1.04 && input.stand && Number(free[0].fontWeight) < 700 && fontHasBold(free[0])) return { ops: [update([free[0].id], { fontWeight: 700 })], say: `${Cap(called(free))}: bold now. It is as big as this page has room for.` }
      if (grow <= 1.04) return { say: `It is as big as this page has room for. ${input.stand ? 'Another color helps: say “make the headline red”.' : 'Take something out, or give the page a larger size.'}` }
    } else if (page && grow > 1 && free.length > 1 && !input.size) { const least = 1.04; while (grow > least && crowded(free, page, grow)) grow -= 0.02; if (grow <= least) return { say: 'They are as big as this page has room for. Take something out, or give the page a larger size.' } }
    const most = grow < next / now - 0.001
    return { ops: free.map((o) => update([o.id], grownTo(o, grow, page, way))).concat(way === 'push' ? [...pushedBy(free[0], page, grow)].filter(([, d]) => d > 0.5).map(([o, d]) => update([o.id], { y: round(boxOf(o).y + d) })) : []), say: most ? `${Cap(called(free))}: bigger, as far as the page has room.` : `${Cap(called(free))}: ${next > now ? 'bigger' : 'smaller'}, from ${Math.round(now)} to ${Math.round(next)}.`, slider: { label: ['Smaller', 'Bigger'], from: round(Math.max(4, now * 0.5)), to: round(now * 2.2), value: next, key: 'size', step: next > 40 ? 1 : 0.5, input: {} } }
  },
  textStyle({ input, notes }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const { spacing, more, thing, ...style } = input
    const ids = free.map((o) => o.id)
    if (spacing === 'letters') { const next = round(within((Number(free[0].letterSpacing) || 0) + (more ? 0.05 : -0.03), -0.1, 1), 3); return { ops: [update(ids, { letterSpacing: next })], say: `${Cap(called(free))}: ${more ? 'more' : 'less'} space between the letters.` } }
    if (spacing === 'lines') { const next = round(within((Number(free[0].lineHeight) || 1.3) + (more ? 0.2 : -0.15), 0.8, 3), 2); return { ops: [update(ids, { lineHeight: next })], say: `${Cap(called(free))}: ${more ? 'more' : 'less'} space between the lines.` } }
    const said = style.textTransform === 'uppercase' ? 'all capitals' : style.textTransform === 'lowercase' ? 'all lowercase' : style.fontStyle === 'italic' ? 'italic' : style.fontWeight >= 600 ? 'bold' : 'plain'
    return { ops: [update(ids, style)], say: `${Cap(called(free))}: ${said} now.` }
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
    if (hex) return { ops: merged(set(hex)), say: `${Cap(called(free))}: ${input.said ?? (input.as ? `the color of ${input.as}` : input.shift ?? colorWord(hex).toLowerCase())}.${page && !filled(one) && wordsOf(one) ? measured(hex, one, page) : ''}` }
    const { paper, ink, others } = page ? colorsOf(page) : { paper: '#ffffff', ink: '#141414', others: ['#c8372d', '#2b62b8', '#2f7d4f'] }
    const pool = [...new Set([...others, ink, '#c8372d', '#2b62b8', '#2f7d4f'])].filter((c) => c !== now && (filled(one) || contrast(c, paper) >= 3)).slice(0, 3)
    return { say: 'Three colors, beside yours. Yours stays as it is until you choose.', takes: pool.map((c) => ({ id: c, name: colorWord(c), ops: merged(set(c)) })) }
  },
  colors({ input, page, pages }) {
    // ("make it pink" is the page and its words: a drawing of an orange cat stays orange unless they say so)
    const palette = input.palette ? paletteNamed(input.palette) : input.colors ? fromColors(input.colors, page) : null
    // (a dark page that turns another dark color takes only its own shades along, wherever they are)
    const keeps = input.colors && !input.all && !palette.shades ? page.parts.filter((o) => isPicture(o) && !o.isLocked) : [], held = (one) => (keeps.length ? { ...one, parts: one.parts.map((o) => (isPicture(o) ? { ...o, isLocked: true } : o)) } : one)
    const paint = (wanted) => onSizes({ pages, page, only: input.only }, (one) => repaint(held(one), wanted))
    if (palette && keeps.length) { const { ops, say } = paint(palette), them = keeps.length > 1 ? 'The drawings keep their' : 'The drawing keeps its'; return ops.length ? { ops, say: `${colorsSaid(input)} now, the page and its words.${say} ${them} own colors${lostOn(keeps, palette.paper) ? ', and is hard to see there' : ''}. To change ${keeps.length > 1 ? 'them' : 'it'} too, say “make everything ${input.said ?? colorWord(input.colors[0]).toLowerCase()}”.` } : { say: 'It has those colors already.' } }
    if (palette) {
      // (what was colored: of a page that is only words and drawings made for it. A ready-made one has shapes that turn with it)
      const { ops, say } = paint(palette), drawn = page.parts.filter(isPicture), turned_ = ops.some((op) => op.changes.artwork && drawn.some((o) => op.target.ids.includes(o.id))), all = input.colors && drawn.length + page.parts.filter((o) => kindOf(o) === 'words').length === page.parts.length
      return ops.length ? { ops, say: `${palette.name ? `${palette.name} colors` : colorsSaid(input)} now${all ? `, the page and its words${turned_ ? ', and the drawing with it' : ''}` : ''}.${say}${all ? drawn.length && !turned_ ? ' The drawing keeps its own colors.' : '' : ' Photos keep their own.'}` } : { say: 'It has those colors already.' }
    }
    const takes = threePalettes(page, { feel: input.feel ?? null, skip: input.skip ?? [] }).map((one) => ({ id: one.id, name: one.name, ...paint(one) })).filter(({ ops }) => ops.length)
    return { takes, say: `${takes.length === 3 ? 'Three' : 'These'}, beside yours. Yours stays as it is until you choose.${takes[0]?.along ?? ''}` }
  },
  brand({ input, page, pages, kit }) {
    if (!kit) return { need: 'brand' }
    if (kit.notOurs) return { say: `${notOurs('brand')} Say its colors instead, like “make it dark blue and white”.` }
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
  background({ input, page, pages }) {
    if (page.options.isLocked) return LOCKED
    const colors = colorsOf(page), paint = (one) => repaint(one, { paper: input.color, ink: lightOf(input.color) > 0.5 ? '#141414' : '#ffffff' }, { only: 'paper' })
    const { ops, say } = onSizes({ pages, page, only: input.only }, paint)
    const inked = paint(page).filter(({ changes }) => changes.foregroundColor).reduce((sum, { target }) => sum + target.ids.length, 0)
    return ops.length ? { ops, say: `On ${input.said ?? 'that color'} now.${say}${inked ? ` I changed the color of ${several(inked, 'line')} so ${inked === 1 ? 'it stays' : 'they stay'} readable.` : ''}` } : { say: `It is ${colorWord(colors.paper)} already.` }
  },

  findPicture: ({ input }) => ({ card: 'pictures', props: { query: input.query } }),
  ownPhoto({ input, page, pages, nodes, logo, newId }) {
    // (the design's own place for a logo, when it has one that is empty)
    const place = input.logo && page.parts.find((o) => o.slot === 'logo' && !o.isLocked)
    // the logo in their team's brand kit goes on at once, with which one it is; without one, or for another, they choose a file
    if (input.logo && !input.file && logo === undefined) return { need: 'logo' }
    if (input.logo && !input.file && logo) {
      const waits = (o) => o.slot === 'logo' && !o.image
      if (page.parts.some((o) => isLogo(o) && !waits(o))) return { say: 'There is a logo on it already. Drag it where you want it, or say “choose a logo file” for another.' }
      if (!place && page.parts.some(waits)) return { say: 'The place for your logo is locked, so I left it. Unlock it first.' }
      const photo = { ...logo, alt: 'Logo' }, there = place && (lostIn(page, place, logo.inks) ? logo.plated : photo)
      const on = place ? { lost: !there, places: [{ boxes: [], into: [place.id], photo: there }], say: `Your logo is on the ${spoken(page.name)}${there?.plate ? ON_A_PLATE : ''}.` } : logosOn(pages, page.id, photo, (box, one) => besidePage(nodes, one, box))
      if (on.lost) return { need: 'logo' }
      // (squeezed in, it would spoil both: it is left off, and talk.mjs looks whether a smaller headline would make room)
      if (on.none) return { need: 'room', say: 'There is no quiet place for your logo here, so I left it off. Take something out, or make some words smaller, and say it again.' }
      // (its picture is named here: what else a sentence asks for, another size of the page, speaks of it before it is on the slate)
      // (a page out of the library is made one the canvas knows, or the logo is not found on it the next time and stays when the page is moved)
      const stands = pages.filter(({ id }) => on.places.some((one) => one.page === id || (one.into.length && id === page.id)))
      return { ops: [...stands.flatMap((one) => stampPage(one)), ...on.places.flatMap((one) => photosPlan([{ ...one.photo, alt: 'Logo' }], one).operations.map((op) => (op.kind === 'add_nodes' ? { ...op, ids: [newId()] } : op)))], say: `${on.say} It is “${logo.name}” from your team’s brand kit.${logo.faint ? ' It may be hard to see on that color.' : ''} For another one, press Undo and say “choose a logo file”.` }
    }
    return { card: 'photos', props: { page: page.id, ...(input.behind && { behind: true }), ...(input.logo && { logo: true }), ...(place && { note: place.id }) } }
  },
  swap: ({ input, notes }) => (notes[0]?.isLocked ? LOCKED : { card: input.other ? 'pictures' : 'photos', props: { note: notes[0].id, ...(input.other && { query: input.other }) } }),
  crop({ input, notes }) {
    const [o] = notes
    if (!o || o.isLocked) return LOCKED
    const box = boxOf(o), now = cropCloser(o)
    if (!coverCrop(o, box)) return { say: 'I cannot tell how large that picture is. Press Crop above it and drag.' }
    if (input.shape) {
      const next = insideBox(input.from ?? box, { square: [1, 1], portrait: [4, 5], landscape: [3, 2], wide: [16, 9] }[input.shape])
      // (a square is one with four corners: a circle, a heart or an arch gives way, and rounded or torn edges are drawn for the new box)
      const worn = shapeOn(o), shape = photoShape(worn)?.sides ? 'rectangle' : reshaped(o, next)
      return { ops: [update([o.id], { ...next, ...(shape && { shape }), design: { crop: coverCrop(o, next, now) } })], say: `Cropped to a ${input.shape === 'wide' ? 'wide picture' : input.shape}.` }
    }
    const step = { little: 1.12, some: 1.3, lot: 1.7 }[input.much] ?? 1.3
    const next = round(within(input.closer ?? (input.by === 'wider' ? now / step : now * step), 1, 4), 2)
    if (next === now || JSON.stringify(coverCrop(o, box, next)) === JSON.stringify(o.imageCrop)) return { say: 'It shows all it can. A smaller frame shows more of the picture around it.' }
    return { ops: [update([o.id], { design: { crop: coverCrop(o, box, next) } })], say: `Cropped ${next > now ? 'closer' : 'wider'}.`, slider: { label: ['Wider', 'Closer'], from: 1, to: 4, value: next, key: 'closer', step: 0.02, input: {} } }
  },
  // from: the box it had when its crop was opened, so that one shape after another is each as large as it can be
  photoShape({ input, notes }) {
    const o = photoOf(notes), one = photoShape(input.shape)
    if (!o) return NOT_A_PHOTO
    if (o.isLocked) return LOCKED
    if (!one) return null
    const box = boxOf(o), next = boxFor(one.id, input.from ?? box), moved = ['x', 'y', 'width', 'height'].some((key) => Math.abs(next[key] - box[key]) > 0.1)
    if (shapeOn(o) === one.id && !moved) return { say: `The photo ${one.is} already.` }
    const crop = o.image ? coverCrop(o, next, cropCloser(o)) : null
    return { ops: [update([o.id], { x: round(next.x), y: round(next.y), width: round(next.width), height: round(next.height), shape: shapeValue(one.id, next), ...(crop && { design: { crop } }) })], say: `The photo ${one.is} now.` }
  },
  mirror({ input, notes }) {
    const o = photoOf(notes), down = input.way === 'down'
    if (!o) return NOT_A_PHOTO
    if (o.isLocked) return LOCKED
    if (!o.image) return NO_PHOTO
    const crop = mirrored(o.imageCrop ?? coverCrop(o, boxOf(o)) ?? { x: 0, y: 0, w: 1, h: 1 }, down), on = crop[down ? 'flipY' : 'flipX']
    return { ops: [update([o.id], { design: { crop } })], say: on ? `Mirrored the photo, ${down ? 'top to bottom' : 'left to right'}.` : `The photo is not mirrored ${down ? 'top to bottom ' : ''}any more.` }
  },
  // the photo turns inside its frame, and the frame stays as it is; a frame that is itself turned is put straight first
  straighten({ input, notes }) {
    const o = photoOf(notes)
    if (!o) return NOT_A_PHOTO
    if (o.isLocked) return LOCKED
    if (input.plain && Number(o.rotate?.rotationAngle ?? o.rotationAngle ?? 0)) return ACTS.turn({ input: { to: 0 }, notes: [o] })
    if (!o.image) return NO_PHOTO
    const box = boxOf(o), now = turnOf(o.imageCrop?.rotate ?? 0), next = round(within(input.to ?? now + (input.by ?? 2), -45, 45))
    if (next === now) return { say: now ? 'That is as far as it turns.' : 'It is level with its frame already.' }
    const crop = coverCrop({ ...o, imageCrop: { ...(o.imageCrop ?? coverCrop(o, box)), rotate: next } }, box, cropCloser(o))
    if (!crop) return { say: 'I cannot tell how large that picture is. Press Crop above it and move Straighten.' }
    const by = Math.abs(round(next - now))
    return { ops: [update([o.id], { design: { crop } })], say: next === 0 ? 'The photo is level with its frame again.' : `Turned the photo ${by} ${by === 1 ? 'degree' : 'degrees'} to the ${next > now ? 'right' : 'left'} inside its frame.${input.loose ? ' Move the slider until it is level.' : ''}`, slider: { label: ['Left', 'Right'], from: -45, to: 45, value: next, key: 'to', step: 0.5, input: {} } }
  },
  fillPage({ notes, page, newId }) {
    const [o] = notes
    if (!o || o.isLocked) return LOCKED
    if (!page) return { say: 'It is not on a page.' }
    const box = { x: page.box.x, y: page.box.y, width: page.box.width, height: page.box.height }, crop = coverCrop(o, box)
    const words = page.parts.filter((one) => kindOf(one) === 'words' && !filled(one)), base = [...stampPage(page), update([o.id], { ...box, rotationAngle: 0, ...(shapeOn(o) !== 'plain' && { shape: 'rectangle' }), ...(crop && { design: { crop } }) })]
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
    return { ops: [update(free.map((o) => o.id), { opacity: next })], say: next < now ? `Faded ${called(free)} to ${Math.round(next * 100)}%.` : `${Cap(called(free))}: ${Math.round(next * 100)}% solid now.`, slider: { label: ['Fainter', 'Solid'], from: 0.1, to: 1, value: next, key: 'to', step: 0.05, input: {} } }
  },
  draw: ({ input }) => ({ agent: { does: 'draw', describe: input.describe } }),
  // the Swap panel opens on it (components/design/SwapPanel.jsx): `to` is another thing, `how` the same one another way
  redraw: ({ input }) => ({ agent: { does: 'redraw', how: input.how || (input.to ? `as ${input.to}` : 'another way'), ...(input.to && { to: input.to }) } }),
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
    if (input.place) { const out = inOrder(free, input.place, page); if (out.ops || !input.spot) return out }
    let dx = 0, dy = 0
    if (input.spot) {
      const edge = Math.min(frame.width, frame.height) * 0.06, [ax, ay] = input.spot
      if (ax !== null) dx = frame.x + edge + (frame.width - 2 * edge - box.width) * ax - box.x
      if (ay !== null) dy = frame.y + edge + (frame.height - 2 * edge - box.height) * ay - box.y
    } else [dx, dy] = stepOf(input, frame)
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return { say: 'It is there already.' }
    const next = { ...box, x: box.x + dx, y: box.y + dy }
    const over = page ? page.parts.filter((o) => !notes.includes(o) && kindOf(o) !== 'note' && !(boxOf(o).width > page.box.width * 0.9) && !meets(boxOf(o), box) && meets(boxOf(o), next)) : []
    return shift(free, [dx, dy], `Moved ${called(free)}${input.way ? ` ${input.way}` : ''}.${over.length ? ` It touches ${called([over[0]])} now.` : ''}`)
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
    return { ops, say: `${Cap(called(free))}: ${by > 1 ? 'bigger' : 'smaller'} now.${wide ? ' It runs past the page, and is cut off there.' : ''}`, slider: { label: ['Smaller', 'Bigger'], from: round(now * 0.4), to: round(now * 2.5), value: round(now * by), key: 'width', step: 1, input: {} } }
  },
  turn({ input, notes }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const now = Number(free[0].rotate?.rotationAngle ?? free[0].rotationAngle ?? 0), next = round(input.to ?? now + input.by)
    if (next === now) return { say: 'It is straight already.' }
    return { ops: [update(free.map((o) => o.id), { rotationAngle: ((next + 540) % 360) - 180 })], say: next === 0 ? `${Cap(called(free))}: straight now.` : `Turned ${called(free)} ${Math.abs(round(next - now))} degrees.`, slider: { label: ['Left', 'Right'], from: -45, to: 45, value: within(next, -45, 45), key: 'to', step: 1, input: {} } }
  },
  order({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    const ids = free.map((o) => o.id)
    if (['front', 'front of'].includes(input.to)) return { ops: [update(ids, { order: 'front' })], say: `${Cap(called(free))}: in front now.` }
    return { ops: page ? behind(ids, page) : [update(ids, { order: 'back' })], say: `${Cap(called(free))}: behind ${input.than ? `${input.than} now` : 'everything else on the page'}.` }
  },
  align({ input, notes, page }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    if (free.length > 1 && !input.page) {
      const box = around(free), side = input.side ?? (box.height > box.width ? 'left' : 'top')
      return { ops: [{ kind: 'arrange_nodes', target: { ids: free.map((o) => o.id) }, layout: `align-${side}` }], say: `Lined up ${called(free)} ${['middle', 'center'].includes(side) ? 'through the middle' : `on the ${side}`}.` }
    }
    if (!page) return { say: 'Select two or more things to line up.' }
    // (a line of words: its letters are what is seen, not the box they stand in)
    const [one] = free, edge = page.box.width * 0.06
    if (free.length === 1 && wordsOf(one) && !filled(one) && !(one.rotate?.rotationAngle || one.rotationAngle)) {
      const side = { left: 'left', right: 'right' }[input.side] ?? 'middle', is = { ...one, textXAlign: side }, ink = lettersOf(is), x = side === 'left' ? page.box.x + edge : side === 'right' ? page.box.x + page.box.width - edge - ink.width : page.box.x + (page.box.width - ink.width) / 2, dx = x - ink.x
      const same = (one.textXAlign ?? 'middle') === side && Math.abs(dx) < Math.max(1, page.box.width * 0.004), name = Cap(called(free)), where = side === 'middle' ? 'in the middle of the page' : `on the ${side} of the page`
      if (same) return { say: `${name} is ${where} already, side to side.${side === 'middle' ? ' To move it up or down, say “move the headline up”.' : ''}` }
      return { ops: [update([one.id], { x: round(boxOf(one).x + dx), textXAlign: side })], say: `${name}: ${where}${side === 'middle' ? ', side to side' : ''}.` }
    }
    const box = around(free)
    const dx = input.side === 'left' ? page.box.x + edge - box.x : input.side === 'right' ? page.box.x + page.box.width - edge - box.x - box.width : page.box.x + (page.box.width - box.width) / 2 - box.x
    return Math.abs(dx) < 1 ? { say: 'It is there already.' } : shift(free, [dx, 0], `${Cap(called(free))}: ${input.side === 'center' ? 'in the middle of the page, side to side' : `on the ${input.side} of the page`}.`)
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
  remove({ input, notes, named, page, pages }) {
    const free = open(notes)
    if (!free.length) return LOCKED
    // "take out the time" of a line that says the day too: the time alone
    const [o] = free, piece = free.length !== 1 || !page ? [] : input.words ? [{ o, index: wordAt(o.text, input.words), text: String(o.text).slice(wordAt(o.text, input.words)).slice(0, input.words.length) }].filter(({ index }) => index >= 0) : input.piece ? pieceOn(page, input.piece).filter((one) => one.o.id === o.id) : [], there = input.page ? ` That was on the ${input.page}.` : ''
    if (piece.length === 1) {
      const all = String(o.text), [{ index, text: gone }] = piece
      const before = all.slice(0, index).replace(/(?:[ \t]*[,·|–-]|(?:^|[ \t]+|(?<=\n))(?:at|from|on))*[ \t]*$/i, ''), after = all.slice(index + gone.length).replace(/^[ \t]*(?:[,·|–-]|(?:at|from)(?= ))[ \t]*/i, before.trim() ? (/^\s*$/.test(all.slice(index + gone.length)) ? '' : ' ') : '')
      const text = `${before}${input.words ? after.replace(/^\s*[.,;!]/, '') : after}`.replace(/^\s+|\s+$/g, '')
      if (/[\p{L}\p{N}]/u.test(text)) { const too = alsoOn(pages, page, { was: o.text, text }); return { ops: [saying(o, text, page), ...too.ops], notes: [o.id], say: `${plainly(input.piece, gone)} is gone. It says ${quoted(oneLine(text))} now.${there}${too.say}` } }
    }
    // (a dish goes with its price)
    const dish = free.length > 1 && free.every((one) => /^(?:dish|about|price) \d+$/i.test(one.partName ?? '')) ? free.find((one) => /^dish/i.test(one.partName)) : null
    const still = page && (dish || free.length === 1) && kindOf(o) === 'words' ? setOf(pages, page).filter((mate) => mate.id !== page.id && mate.parts.some((one) => kindOf(one) === 'words' && same(one.text) === same(o.text))).map(({ name }) => spoken(name)) : []
    const stays = still.length ? ` The ${still.length > 2 ? 'other pages' : listed([...new Set(still)])} still ${new Set(still).size > 1 ? 'have' : 'has'} it.` : ''
    return { ops: [{ kind: 'delete_nodes', target: { ids: free.map((o) => o.id) } }], say: `${dish ? `${quoted(wordsOf(dish))} with its price` : Cap(called(free))} ${dish || free.length === 1 ? 'is' : 'are'} gone.${stays}`, ...(named && { lands: 'keep' }) }
  },

  // chose: which page nobody named was taken, for the reply to say (say.mjs handedOver)
  check: ({ input, page }) => ({ card: 'check', chose: input.chose, props: { page: page.id, ...(input.print && { print: true }) } }),
  download: ({ input, page }) => ({ card: 'download', chose: input.chose, props: { page: page.id, ...(input.as && { format: input.as }) } }),
  print: ({ input, page }) => ({ card: 'download', chose: input.chose, props: { page: page.id, format: 'pdf', print: true, ...(input.perSheet && { perSheet: input.perSheet }) } }),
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
  const each = Math.min(within(box.width / was / size, 0.5, 0.7), Math.max(0.42, eachOf(text))), lines = Number(o.lineHeight) || 1.3
  // (as wide as its longest line takes inside the note, so that a line one letter longer is still one line at its size)
  const needs = Math.max(lengthOf(text, size, each), (Math.max(...text.split('\n').map((line) => line.length)) * size * each + 10) / 0.92 + 1)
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
// (a badge is a shape of its own size, and its words are set to it)
const fontHasBold = (o) => (fontNamed(String(o.fontFamily ?? '').split(',')[0].replace(/['"]/g, ''))?.weights ?? []).some((weight) => weight >= 700)
const allWords = (page) => open(page.parts).filter((o) => kindOf(o) === 'words' && !filled(o))
/** "Make the words bigger": all of them, on every page of the design, each page as far as it has room inside its own margin. */
function everyWord({ input, page, pages, free }) {
  const first = Number(free[0].fontSize) || 14, by = input.size ? input.size / first : input.times ?? (input.by === 'smaller' ? 1 / shareOf(input) : shareOf(input)), ops = [], done = [], full = []
  let least = by, value = first
  for (const one of [page, ...setOf(pages, page).filter(({ id }) => id !== page.id)]) {
    const words = one === page ? free : allWords(one)
    if (!words.length) continue
    const grown = largerOn(one, words, by)
    if (!grown.size) { full.push(one); continue }
    for (const [o, { changes, grow }] of grown) { ops.push(update([o.id], changes)); if (o === free[0]) value = round(first * grow) }
    least = Math.min(least, grown.size < words.length ? 1 : Math.min(...[...grown.values()].map(({ grow }) => grow)))
    done.push(one)
  }
  const on = (list) => listed(list.map(sizedShort)), larger = by > 1
  if (!done.length) return { say: `They are as big as ${full.length > 1 ? 'these pages have' : 'this page has'} room for. Take something out, or give the page a larger size.` }
  const say = `The words are ${larger ? 'bigger' : 'smaller'}${done.length + full.length > 1 ? ` on the ${on(done)}` : ''}${larger && least < by - 0.001 ? `, as far as ${done.length > 1 ? 'each page' : full.length ? 'it' : 'the page'} has room` : ''}.${full.length ? ` The ${on(full)} ${full.length > 1 ? 'have' : 'has'} no room for bigger ones, so ${full.length > 1 ? 'they stay as they are' : 'it stays as it is'}.` : ''}`
  return { ops, say, long: true, ...(done.includes(page) && { slider: { label: ['Smaller', 'Bigger'], from: round(Math.max(4, first * 0.5)), to: round(first * 2.2), value, key: 'size', step: value > 40 ? 1 : 0.5, input: { all: true } } }) }
}
/** The words of a page made larger (or smaller): all alike as far as they fit, then those of one size with more room, together. → Map: note → { grow, changes } */
function largerOn(page, words, by) {
  const grows = new Map(words.map((o) => [o, by]))
  if (by <= 1) return new Map(words.map((o) => [o, { grow: by, changes: grownTo(o, by, page) }]))
  let best = null
  // the most that fits, found by halves
  const most = (list, least) => {
    let low = least, high = by, grow = by
    for (let i = 0; i < 6; i += 1) {
      for (const o of list) grows.set(o, grow)
      const laid = spread(page, grows)
      if (laid) { best = laid; low = grow; if (grow === by) return } else high = grow
      grow = (low + high) / 2
    }
    for (const o of list) grows.set(o, low)
  }
  most(words, 1)
  const all = grows.get(words[0]), sizes = [...new Set(words.map((o) => Number(o.fontSize) || 14))].sort((a, b) => a - b)
  if (all < by) for (const size of sizes) most(words.filter((o) => (Number(o.fontSize) || 14) === size), all)
  // (less than a twentieth more is nothing anybody sees)
  return best && Math.max(...grows.values()) >= 1.05 ? new Map(words.map((o) => [o, { grow: grows.get(o), changes: best.get(o) }])) : new Map()
}
/** Where the letters are, by a box they are known to fit: when they seem to need more lines than it is high, it is their width that is judged too large. */
function lettersAt(o) {
  const ink = lettersOf(o), box = boxOf(o), high = (Number(o.fontSize) || 14) * (Number(o.lineHeight) || 1.3)
  if (ink.height < high || ink.height < box.height * 1.15 || String(o.text).split('\n').length * high > ink.height) return ink
  const more = box.width, wide = lettersOf(o, { ...box, x: box.x - more * ({ left: 0, right: 1 }[o.textXAlign] ?? 0.5), width: box.width + more }), width = Math.min(wide.width, box.width - 14)
  return { ...wide, x: o.textXAlign === 'right' ? wide.x + wide.width - width : o.textXAlign === 'left' ? wide.x : wide.x + (wide.width - width) / 2, width }
}
/**
 * Words at new sizes. Lines that stand close together or side by side are one block, which grows as one; blocks that would run into each
 * other move apart, down and then up. → Map: note → changes, or null: no room
 */
function spread(page, grows) {
  const all = page.parts.filter((o) => wordsOf(o)), was = all.map((o) => lettersAt(o)), safe = safeOf(page), foot = (box) => box.y + box.height, size = (i) => Number(all[i].fontSize) || 14
  const next = all.map((o) => (grows.has(o) ? grownTo(o, grows.get(o), page) : {})), now = all.map((o, i) => lettersAt(withBox(o, next[i]))), d = all.map(() => 0), free = all.map((_, i) => i).filter((i) => grows.has(all[i]))
  // (a line that would break where it did not)
  if (free.some((i) => { const from = boxOf(all[i]).width, to = next[i].width ?? from; return to < from * grows.get(all[i]) * 0.99 && now[i].width * 1.06 + 14 > to })) return null
  const put = (list, by) => { for (const i of list) { d[i] += by; now[i] = { ...now[i], y: now[i].y + by } } }
  const blocks = []
  for (const i of [...free].sort((p, q) => was[p].y - was[q].y)) { const block = blocks.at(-1); if (block && was[i].y < Math.max(...block.map((k) => foot(was[k]) + Math.min(size(k), size(i)) * 0.7))) block.push(i); else blocks.push([i]) }
  for (const block of blocks) {
    const top = Math.min(...block.map((i) => was[i].y)), middle = (top + Math.max(...block.map((i) => foot(was[i])))) / 2, by = Math.max(...block.map((i) => grows.get(all[i])))
    for (const i of block) { const at = was[i].y + was[i].height / 2; put([i], middle + (at - middle) * by - now[i].y - now[i].height / 2) }
  }
  // (blocks keep half of the space there was between them)
  const gap = (above, under_) => { const had = was[under_].y - foot(was[above]); return Math.min(had, Math.max(air(all[above]), air(all[under_]), had * 0.55)) }, beside = (i, k) => across(now[i], now[k]) || across(was[i], was[k])
  blocks.forEach((block, n) => { const need = Math.max(0, ...block.map((i) => Math.min(was[i].y, safe.y + size(i) * 0.09) - now[i].y), ...block.flatMap((i) => blocks.slice(0, n).flat().filter((k) => beside(i, k)).map((k) => foot(now[k]) + gap(k, i) - now[i].y))); if (need > 0) put(block, need) })
  blocks.toReversed().forEach((block, m) => { const over = Math.max(0, ...block.flatMap((i) => [foot(now[i]) - Math.max(safe.bottom - size(i) * 0.1, foot(was[i])), ...blocks.slice(blocks.length - m).flat().filter((k) => beside(i, k)).map((k) => foot(now[i]) + gap(i, k) - now[k].y)])); if (over > 0) put(block, -over) })
  if (misplaced(free.map((i) => all[i]), all, was, now, page)) return null
  return new Map(free.map((i) => [all[i], { ...next[i], ...(Math.abs(d[i]) > 0.5 && { y: round((next[i].y ?? boxOf(all[i]).y) + d[i]) }) }]))
}
/** A note with changes on it, its place said both ways a note may say it. */
const withBox = (o, { x, y, ...changes }) => ({ ...o, ...changes, ...(x !== undefined && { x, xPos: x }), ...(y !== undefined && { y, yPos: y }) })
const sizedShort = ({ name }) => spoken(name).replace(/^letter(?=$| )/, 'Letter page')
/** What a piece of words becomes when its letters grow. */
function grownTo(o, asked, page, way = 'middle') {
  const grow = Math.min(asked, Math.max(1, 500 / (Number(o.fontSize) || 14)))
  const size = round(within((Number(o.fontSize) || 14) * grow, 4, 500), 1), box = grownBox(o, grow, page)
  const height = round(Math.max(box.height * (grow > 1 ? grow : 1), size * 1.35)), wider = box.width > boxOf(o).width + 1
  return { fontSize: size, ...offsetBy(o, grow), ...(wider && { x: round(box.x), width: round(box.width) }), ...(height > box.height + 1 && { height, y: round(box.y - (height - box.height) * UPWARD[way]) }) }
}
const air = (o) => (Number(o.fontSize) || 14) * 0.25
const across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width
/** Whether letters that grew are nearer to the edge than the page's margin and than they were, on other words, or on a color they cannot be read on. */
function misplaced(free, words, was, now, page) {
  const safe = safeOf(page), past = (a) => [safe.x - a.x, safe.y - a.y, a.x + a.width - safe.right, a.y + a.height - safe.bottom]
  // (how wide letters are is near, not exact: larger ones keep a little more off the edge)
  const wide = (i) => (now[i].width > was[i].width + 0.5 ? { ...now[i], x: now[i].x - (words[i].textXAlign === 'left' ? 0 : now[i].width * 0.03), width: now[i].width * 1.06 } : now[i])
  return words.some((o, i) => free.includes(o) && (past(wide(i)).some((d, side) => d > -0.08 * (Number(o.fontSize) || 14) && d > past(was[i])[side] + 0.25)
    // (two lines keep a little air between them, or as much as they had)
    || words.some((_, k) => k !== i && meets({ ...now[i], y: now[i].y - air(o), height: now[i].height + 2 * air(o) }, now[k]) && deep(now[i], now[k]) > Math.max(-air(o), across(was[i], was[k]) ? deep(was[i], was[k]) : -air(o)) + 1)))
    || words.some((o, i) => free.includes(o) && !readsStill(page, { letters: now[i], was: was[i], ink: inkOf(o), size: Number(o.fontSize) || 14 }))
}
function outgrown(free, words, grow, page, way) {
  const was = words.map((o) => lettersAt(o))
  return misplaced(free, words, was, words.map((o, i) => (free.includes(o) ? lettersAt(withBox(o, grownTo(o, grow, page, way))) : was[i])), page)
}
/** A piece of words' box when they grow: wider by as much, from the side they stand on, as far as the page goes; else a line would break, or be drawn small again. */
function grownBox(o, grow, page) {
  const box = boxOf(o)
  if (!page || grow <= 1 || o.rotate?.rotationAngle || o.rotationAngle) return box
  // (one set from the left grows to the right, so only as far as the page goes on that side, inside its margin: a box keeps 7 about its words)
  const side = o.textXAlign, safe = safeOf(page), room = side === 'left' ? safe.right + 7 - box.x : side === 'right' ? box.x + box.width - safe.x + 7 : page.box.width
  const width = Math.min(box.width * grow, Math.max(box.width, room)), more = width - box.width
  // (its words keep a share of their box clear at each side, so a wider one starts that much sooner: as widened does)
  const x = box.x - (side === 'left' ? more * insetOf(o) : side === 'right' ? more * (1 - insetOf(o)) : more / 2)
  return { ...box, width, x: within(x, Math.min(box.x, page.box.x), Math.max(box.x, page.box.x + page.box.width - width)) }
}
// How much of what a piece gains in height goes over the place it had
const UPWARD = { middle: 0.5, up: 1, down: 0, push: 0 }
/** The words that stand under a piece, in its column. */
const under = (one, page) => { const box = boxOf(one), foot = box.y + box.height; return page.parts.filter((o) => o.id !== one.id && !o.isLocked && wordsOf(o) && !filled(o) && boxOf(o).y + boxOf(o).height > foot + 1 && boxOf(o).x < box.x + box.width && box.x < boxOf(o).x + boxOf(o).width) }
/**
 * How far down each of them goes when the piece grows over them: lines that stand together go together, and the space there was between
 * two of them gives way first, down to half of it. → Map: note → how far
 */
function pushedBy(one, page, grow) {
  const list = under(one, page).map((o) => ({ o, at: lettersAt(o) })).sort((a, b) => a.at.y - b.at.y), foot = (at) => at.y + at.height, size = (o) => Number(o.fontSize) || 14
  const own = lettersAt(one), grown = { o: one, at: own, to: { ...own, height: own.height + boxOf(one).height * (grow - 1) } }, blocks = [[grown]], moves = new Map()
  for (const item of list) { const block = blocks.at(-1); if (blocks.length > 1 && item.at.y < Math.max(...block.map(({ o, at }) => foot(at) + Math.min(size(o), size(item.o)) * 0.7))) block.push(item); else blocks.push([item]) }
  blocks.slice(1).forEach((block, n) => {
    const above = blocks.slice(0, n + 1).flat()
    const by = Math.max(0, ...block.flatMap(({ o, at }) => above.map((up) => { const had = at.y - foot(up.at); return foot(up.to) + Math.min(had, Math.max(air(up.o), air(o), had * 0.55)) - at.y })))
    for (const item of block) { item.to = { ...item.at, y: item.at.y + by }; moves.set(item.o, by) }
  })
  return moves
}
/** How far two boxes lie over each other, up and down. */
const deep = (a, b) => Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
/** Whether pieces of words that stood clear of each other run into one another, or up to the page's edge, once these have grown. */
function crowded(free, page, grow, way = 'middle') {
  const ids = new Set(free.map((o) => o.id)), words = page.parts.filter((o) => wordsOf(o) && !filled(o)).slice(0, 80)
  const moves = way === 'push' ? pushedBy(free[0], page, grow) : null, pushed = moves && new Map([...moves].map(([o, d]) => [o.id, d]))
  if (pushed && !pushed.size) return true
  const ink = (o, by) => {
    if (by > 1 && pushed?.has(o.id)) { const now = ink(o, 1); return { ...now, y: now.y + pushed.get(o.id) } }
    const box = boxOf(o), g = ids.has(o.id) ? by : 1, size = (Number(o.fontSize) || 14) * g, rows = String(o.text).split('\n').length, tall = Math.min(box.height * g, rows * size * (Number(o.lineHeight) || 1.2)), wide = grownBox(o, g, page)
    const high = box.height * g, start = box.y - (high - box.height) * UPWARD[way], room = high * 0.04 + 8, top = o.textYAlign === 'top' ? start + room : o.textYAlign === 'bottom' ? start + high - room - tall : start + (high - tall) / 2
    return { x: wide.x + wide.width * 0.06, y: top + (Number(o.textOffset?.y) || 0) * g + (tall / rows) * 0.1, width: wide.width * 0.88, height: tall - (tall / rows) * 0.12, over: box.width * g > wide.width * 1.005 && (/\n/.test(String(o.text)) || String(o.text).length * size * 0.5 > wide.width * 0.8) }
  }
  const was = words.map((o) => ink(o, 1)), now = words.map((o) => ink(o, grow)), clear = page.box.height * 0.025, head = page.box.y + clear, foot = page.box.y + page.box.height - clear
  return now.some((a, i) => ((ids.has(words[i].id) || pushed?.has(words[i].id)) && ((a.y < head && a.y < was[i].y - 1) || (a.over && !was[i].over) || (a.y + a.height > foot && was[i].y + was[i].height <= foot))) || now.some((b, k) => k > i && (ids.has(words[i].id) || ids.has(words[k].id)) && meets(a, b) && deep(a, b) > (meets(was[i], was[k]) ? deep(was[i], was[k]) : 0) + 1.5))
    || (grow > 1 && way !== 'push' && outgrown(free, words, grow, page, way))
    // (what is moved down is not moved onto a picture)
    || Boolean(moves) && [...moves].some(([o, d]) => { const at = lettersAt(o); return d > 0.5 && !readsStill(page, { letters: { ...at, y: at.y + d }, was: at, ink: inkOf(o), size: Number(o.fontSize) || 14 }) })
}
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
/**
 * One line of a page in another place among the others ("put the date first"): the lines trade places in the room they had, with the
 * same spaces between them, each at its own edge. Where that would lie over a picture or off the page: where there is room beside its
 * neighbor, or nothing moves and the reply says so. place: { first } | { last } | { above: id } | { below: id } | { swap: id }
 */
function inOrder([o], place, page) {
  const other = place.above ?? place.below ?? place.swap, mine = (one) => kindOf(one) === 'words' && wordsOf(one) && !filled(one) && !one.isLocked
  const rows = page.parts.filter(mine).map((one) => ({ o: one, ink: lettersOf(one) })).sort((a, b) => a.ink.y - b.ink.y), at = rows.findIndex((row) => row.o.id === o.id), by = other ? rows.findIndex((row) => row.o.id === other) : -1
  if (at < 0 || other && by < 0) return LOCKED
  const said = quoted(wordsOf(o)), than = other ? quoted(wordsOf(rows[by].o)) : null, next = rows.filter((_, i) => i !== at)
  if (place.swap) { next.splice(0, next.length, ...rows); [next[at], next[by]] = [rows[by], rows[at]] } else next.splice(place.first ? 0 : place.last ? next.length : next.findIndex((row) => row.o.id === other) + (place.below ? 1 : 0), 0, rows[at])
  if (next.every((row, i) => row === rows[i])) return { say: `${said} is ${place.first ? 'first' : place.last ? 'last' : `${place.below ? 'under' : 'above'} ${than}`} already.` }
  const done = `${said} is ${place.first ? 'first' : place.last ? 'last' : place.swap ? 'where' : place.below ? 'under' : 'above'}${place.swap ? ` ${than} was` : than ? ` ${than}` : ''} now${place.swap ? ', and the other way round' : ''}.`
  const safe = safeOf(page), fits = (moves) => {
    const boxes = rows.map((row) => { const [dx, dy] = moves.get(row) ?? [0, 0]; return { ...row.ink, x: row.ink.x + dx, y: row.ink.y + dy, row } })
    return boxes.every((box, i) => { const was = box.row.ink, moved = moves.has(box.row)
      // (large letters may stand higher or lower than the margin; a small line in their place would be cut off)
      return !moved || box.y >= Math.min(safe.y, was.y) - 1 && box.y + box.height <= Math.max(safe.bottom, was.y + was.height) + 1
        && readsStill(page, { letters: { x: box.x, y: box.y, width: box.width, height: box.height }, was, ink: inkOf(box.row.o), size: Number(box.row.o.fontSize) || 14 })
        && boxes.every((two, j) => i === j || !meets(box, two)) })
  }
  const edge = (row, to) => { const side = row.o.textXAlign ?? 'middle'; return side !== (to.o.textXAlign ?? 'middle') ? 0 : side === 'left' ? to.ink.x - row.ink.x : side === 'right' ? to.ink.x + to.ink.width - row.ink.x - row.ink.width : to.ink.x + to.ink.width / 2 - row.ink.x - row.ink.width / 2 }
  const apart_ = rows.slice(1).map((row, i) => row.ink.y - rows[i].ink.y - rows[i].ink.height), moves = new Map()
  let y = rows[0].ink.y
  next.forEach((row, i) => { const dx = row === rows[at] || place.swap && row === rows[by] ? edge(row, rows[i]) : 0, dy = y - row.ink.y; if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moves.set(row, [dx, dy]); y += row.ink.height + (apart_[i] ?? 0) })
  const tries = [apart_.every((gap) => gap > -2) ? moves : null]
  // on its own, right beside the line it goes to
  const to = place.swap ? null : next[next.indexOf(rows[at]) + (place.last || place.below ? -1 : 1)], gap = Math.max(rows[at].ink.height * 0.6, 8)
  if (to) tries.push(new Map([[rows[at], [edge(rows[at], to), (place.last || place.below ? to.ink.y + to.ink.height + gap : to.ink.y - gap - rows[at].ink.height) - rows[at].ink.y]]]))
  // at the top, and the lines under it as far down as it takes, no further
  if (place.first) {
    const down = new Map([[rows[at], [edge(rows[at], to), Math.max(rows[0].ink.y, safe.y) - rows[at].ink.y]]]), put = []
    for (const row of next) {
      const dy = down.get(row)?.[1] ?? Math.max(0, ...put.filter(({ one }) => across(one.ink, row.ink) && (one === rows[at] || one.ink.y + one.ink.height <= row.ink.y)).map(({ one, foot }) => foot + (one === rows[at] ? Math.max(gap, (Number(row.o.fontSize) || 14) * 0.25) : Math.min(row.ink.y - one.ink.y - one.ink.height, 4)) - row.ink.y))
      if (dy && row !== rows[at]) down.set(row, [0, dy])
      put.push({ one: row, foot: row.ink.y + dy + row.ink.height })
    }
    tries.push(down)
  }
  if (place.first || place.last) tries.push(new Map([[rows[at], [0, place.first ? safe.y - rows[at].ink.y : safe.bottom - rows[at].ink.height - rows[at].ink.y]]]))
  const way = tries.find((one) => one && fits(one))
  if (!way) return { say: `There is no room for ${said} there, so nothing moved. Make some words smaller, or drag it where you want it.` }
  return { ops: [...way].map(([row, [dx, dy]]) => { const b = boxOf(row.o); return update([row.o.id], { x: round(b.x + dx), y: round(b.y + dy) }) }), notes: [o.id], say: `${done}${way.size > (place.swap ? 2 : 1) ? ' The other lines moved to make room.' : ''}` }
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
  // (black is black, and not a dark gray)
  const to = lightOf(hex) < 0.09 && contrast(hex, '#ffffff') > 14 ? hex : asLight(hex, Math.min(0.34, Math.max(0.12, lightOf(paper))))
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

/** The colors somebody asked for, by the words they said: "Blue", "Dark green and cream". */
function colorsSaid({ said, colors }) {
  if (said && !said.includes('#')) return Cap(said)
  const names = [...new Set(colors.map((hex) => colorWord(hex).toLowerCase()))]
  return Cap(names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])
}

// a drawing made for a design, by its layer or with no name at all; the shapes of a ready-made page have names of their own and belong to its look
const isPicture = (o) => kindOf(o) === 'drawing' && /^(?:|drawing|small drawing|in front|behind)$/i.test(String(o.partName ?? '').trim())
/** Whether the largest color of a drawing is nearly the page's. */
const lostOn = (drawings, paper) => drawings.every((o) => { const { main } = o.artwork?.tokens ?? {}; return HEX.test(main ?? '') && contrast(main, paper) < 1.25 })

let made = 0
const freshId = () => globalThis.crypto?.randomUUID?.() ?? `design-${Date.now().toString(36)}-${(made += 1)}`
const PAGE_ACTS = new Set(['size', 'sizes', 'addPage', 'copyPage', 'renamePage', 'removePage', 'pageOrder', 'addWords', 'colors', 'look', 'brand', 'background', 'check', 'download', 'print', 'sendOut', 'present', 'ownPhoto'])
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
  // (a page laid out again, or its words made larger, may take several plans: still one step to undo)
  if (out?.long && out.ops?.length > MOST && out.ops.length <= MOST * 6) return { ...out, plans: Array.from({ length: Math.ceil(out.ops.length / MOST) }, (_, i) => out.ops.slice(i * MOST, (i + 1) * MOST)) }
  return out && out.ops?.length > MOST ? { say: 'That is more than one step. Ask for a part of it at a time.' } : out
}
export default ACTS
