// The rules every design starter keeps (web/app/imports/api/common/library-designs), in one place: checkStarter answers
// everything wrong with one starter, in words, so whoever draws the next set can run it before the set joins, and
// design-starters.test.mjs holds every starter that has joined to the same list. Measured without a browser
// (design-starters-still.mjs); design-starters.spec.mjs checks the drawn letters and the mouse with the real canvas.
import { createRequire } from 'node:module'
import { KINDS, fontStack } from '../web/app/imports/api/common/library-designs/kit.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import {
  SHORT, SMALLEST_WORDS, paintOf, face, faceOf, holds, isHeadline, isServed, layoutWords, leastContrast, lettersBox, pagesOf, pageStill, paintOrder, pixels, placeOf, readAt, versions, wanted,
} from './design-starters-still.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')

export const hasWords = (o) => Boolean(String(o.text || '').trim())
/** A starter drawn as the library stores it: { slate, pages }. */
export function drawStarter(starter) {
  const { slate } = librarySlateContent(starter, applyPlanToJSON)
  return { slate, pages: pagesOf(slate, starter) }
}
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
/** How far two boxes are from each other: 0 when they touch. */
const gap = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom))
const n0 = (n) => Math.round(n)
/** Two colors an eye tells apart. */
const far = (a, b) => a.reduce((sum, c, i) => sum + Math.abs(c - b[i]), 0) > 60
/** A point of a note's own space, on its page. */
function onPage(o, at, [x, y], way = 1) {
  const p = placeOf(o)
  const turn = (way * (Number(o.rotate?.rotationAngle) || 0) * Math.PI) / 180
  const [dx, dy] = [x - p.width / 2, y - p.height / 2]
  return [p.x - at.x + p.width / 2 + dx * Math.cos(turn) - dy * Math.sin(turn), p.y - at.y + p.height / 2 + dx * Math.sin(turn) + dy * Math.cos(turn)]
}
/** A point of the page, in a note's own space. */
function inNote(o, at, [px, py]) {
  const p = placeOf(o)
  const [x, y] = onPage(o, at, [px - (p.x - at.x), py - (p.y - at.y)], -1)
  return [x - (p.x - at.x), y - (p.y - at.y)]
}

/** One page, one group: it moves whole, and alone. */
function groupFaults(slate, pages) {
  const out = []
  const pageOfGroup = new Map()
  for (const { at, notes } of pages) {
    const groups = new Set(notes.map((o) => o.groupId || 'none'))
    if (groups.size !== 1 || groups.has('none')) out.push(`${at.id}: its notes are in ${groups.size} groups (${[...groups].join(', ')}), not one`)
    for (const g of groups) {
      if (pageOfGroup.has(g)) out.push(`group ${g} spans ${pageOfGroup.get(g)} and ${at.id}`)
      pageOfGroup.set(g, at.id)
    }
    for (const o of notes) if (o.isLocked || o.locked) out.push(`${o.id} is locked: it would stay behind when its page moves`)
  }
  for (const { options: o } of slate.nodes) if (/_(label|hint)$/.test(o.id) && o.groupId) out.push(`${o.id} is in a group: a copied page would carry it`)
  return out
}

/** The page is its first note, at the page's size; everything else is on it, in the order it was drawn. */
function placeFaults(starter, slate, pages) {
  const out = []
  const ids = starter.plans().flatMap((plan) => plan.operations.flatMap((op) => op.ids))
  if (JSON.stringify(slate.nodes.map((n) => n.options.id)) !== JSON.stringify(ids)) out.push('the slate does not keep the order it was drawn in')
  const painted = paintOrder(slate.nodes.map((n) => n.options)).map((o) => o.id)
  const moved = painted.findIndex((id, i) => id !== ids[i])
  if (moved >= 0) out.push(`${painted[moved]}: the canvas puts it behind ${ids[moved]} when the slate opens, since it wholly holds a smaller note drawn before it`)
  for (const { at, shape, notes } of pages) {
    const [paper, ...rest] = notes
    if (paper.id !== `${at.id}_page` || JSON.stringify(placeOf(paper)) !== JSON.stringify({ x: at.x, y: at.y, width: shape.width, height: shape.height })) out.push(`${at.id}: its first note is not the page`)
    for (const o of rest) {
      const p = placeOf(o)
      if (p.x < at.x || p.y < at.y || p.x + p.width > at.x + at.width || p.y + p.height > at.y + at.height) out.push(`${o.id} reaches off its page`)
    }
  }
  return out
}

/** The share of a line of several words its note leaves free: browsers measure the same letters up to about 1% apart. */
const SPARE = 0.015

/** Words as made, 60% longer, and as ordinary names, other languages and very short words. */
function wordFaults({ at, shape, notes }) {
  const out = []
  const worded = notes.filter(hasWords)
  const { safe, margin, width, height, small, least = SMALLEST_WORDS } = shape
  const made = new Map(worded.map((o) => [o.id, lettersBox(o, at)]))
  const largestOther = Math.max(0, ...worded.filter((o) => o.sbRole !== 'title').map((o) => Number(o.fontSize)))
  for (const note of worded) {
    if (note.fontSize < small) out.push(`${note.id}: ${note.fontSize} px words, at least ${small} on a ${at.id}`)
    if (note.shape !== 'custom' || !note.textBox && note.sbRole !== 'badge') out.push(`${note.id}: not made with words() or badge(), so the canvas grows it over what is below it`)
    for (const [what, o] of versions(note)) {
      const laid = layoutWords(o)
      const name = `${note.id}, ${what}`
      const box = lettersBox(o, at)
      if (what === 'as made' && laid.scale < 1) out.push(`${name}: the canvas shrinks it to ${laid.scale.toFixed(2)}, ${o.width} x ${o.height} is too small (needs ${laid.height} high)`)
      if (what === 'as made') {
        const tight = laid.lines.filter((l) => l.text.includes(' ') && l.room - l.width < l.width * SPARE)
        if (tight.length) out.push(`${name}: “${tight[0].text}” has ${(tight[0].room - tight[0].width).toFixed(0)} px to spare, at least ${Math.ceil(tight[0].width * SPARE)}, or a browser that measures it a little wider breaks the line`)
      }
      if (laid.size < least) out.push(`${name}: shrinks to ${laid.size.toFixed(1)} px, at least ${least.toFixed(1)}`)
      if (isHeadline(note) && laid.size <= largestOther) out.push(`${name}: shrinks to ${laid.size.toFixed(0)} px, no longer the largest words (${largestOther})`)
      if (!o.rotate?.rotationAngle) {
        const p = placeOf(o)
        const [left, top] = [p.x - at.x, p.y - at.y]
        if (box.left < left - 1 || box.top < top - 1 || box.right > left + p.width + 1 || box.bottom > top + p.height + 1) out.push(`${name}: a letter is outside its note, ${[box.left - left, box.top - top, box.right - left, box.bottom - top].map(n0)} of ${n0(p.width)} x ${n0(p.height)}`)
      }
      if (note.sbRole === 'badge') {
        const [cx, cy] = [o.width / 2, o.height / 2]
        const past = laid.lines.some((l) => [[l.x, l.y + l.height * 0.2], [l.x + l.width, l.y + l.height * 0.2], [l.x, l.y + l.height * 0.85], [l.x + l.width, l.y + l.height * 0.85]].some(([x, y]) => Math.hypot((x - cx) / cx, (y - cy) / cy) > 0.98))
        if (past) out.push(`${name}: reaches past the edge of its sticker`)
      }
      if (box.left < margin || box.right > width - margin) out.push(`${name}: ${n0(box.left)} to ${n0(box.right)} across, the page's margin is ${margin}`)
      if (box.top < safe.top || box.bottom > height - safe.bottom) out.push(`${name}: ${n0(box.top)} to ${n0(box.bottom)} down, words keep within ${safe.top} to ${height - safe.bottom}`)
      for (const other of worded) {
        if (other === note) continue
        // the others as made; and, for the two longer versions, as long as this one
        const same = versions(other).find(([w]) => w === what)
        const theirs = same && !what.startsWith('“') ? lettersBox(same[1], at) : made.get(other.id)
        if ((what.startsWith('“') || note.id < other.id) && !apart(box, theirs)) out.push(`${name}: prints over ${other.id}`)
      }
      if (SHORT.some((text) => what === `“${text}”`)) {
        const near = worded.filter((other) => other !== note).map((other) => made.get(other.id))
        const [then, now] = [made.get(note.id), box].map((b) => Math.min(...near.map((other) => gap(b, other))))
        // against its neighbors, or in the middle of the room between them
        const allowed = then + (note.textYAlign === 'middle' ? 1 : 0.6) * note.fontSize
        if (near.length && now > allowed) out.push(`${name}: ${n0(now)} px from the nearest words (${n0(then)} as made): hold it against them with valign, or it leaves a hole`)
      }
    }
  }
  return out
}

/**
 * A note's whole box takes the click, so where it reaches past its lines (by more than a near miss) there is only the page or a plain shape larger
 * than the box, or the same flat color its words stand on, never the lines of a drawing or other words. And a press brings a note to the front of the drawing, unless it wholly
 * holds a smaller one: a note under words holds one, or the press covers them until the slate is opened again.
 */
async function clickFaults({ at, notes }) {
  const out = []
  const covers = new Map(await Promise.all(notes.slice(1).filter((o) => !hasWords(o) || o.sbRole === 'badge').map(async (o) => [o, await paintOf(o, at)])))
  const linesOf = (o) => layoutWords(o).lines.map((l) => ({ left: l.x, right: l.x + l.width, top: l.y, bottom: l.y + l.height }))
  const area = (o) => o.width * o.height
  for (const [i, o] of notes.entries()) {
    if (!hasWords(o) || o.sbRole === 'badge') continue
    const lines = linesOf(o)
    const [across, down] = [Math.min(40, 0.8 * o.fontSize), Math.min(24, 0.5 * o.fontSize)]
    const under = notes.slice(1, i).reverse()
    // the color of a drawing right behind the words, the one most of their points have
    const flat = new Map()
    const flatOf = (u) => {
      if (!flat.has(u)) {
        const seen = new Map()
        for (const l of lines) for (let x = l.left; x < l.right; x += 12) for (let y = l.top; y < l.bottom; y += 12) { const c = String(covers.get(u)(...onPage(o, at, [x, y]))); seen.set(c, (seen.get(c) || 0) + 1) }
        flat.set(u, [...seen].sort((a, b) => b[1] - a[1])[0]?.[0])
      }
      return flat.get(u)
    }
    const taken = new Map()
    let points = 0
    for (let x = 6; x < o.width; x += 12) {
      for (let y = 6; y < o.height; y += 12) {
        points++
        if (lines.some((l) => x >= l.left - across && x <= l.right + across && y >= l.top - down && y <= l.bottom + down)) continue
        const [px, py] = onPage(o, at, [x, y])
        const hit = under.find((u) => (covers.has(u) ? covers.get(u)(px, py) : linesOf(u).some((l) => { const p = placeOf(u); return px >= p.x - at.x + l.left && px <= p.x - at.x + l.right && py >= p.y - at.y + l.top && py <= p.y - at.y + l.bottom })))
        if (hit?.svgContent && String(covers.get(hit)(px, py)) === flatOf(hit)) continue
        if (hit && (hit.svgContent || hasWords(hit) || area(hit) <= area(o))) taken.set(hit, (taken.get(hit) || 0) + 1)
      }
    }
    // and no note drawn after these words has its box over them, so a click on a letter picks them
    for (const above of notes.slice(i + 1)) {
      const p = placeOf(above)
      let [all, lost] = [0, 0]
      for (const l of lines) for (let x = l.left; x < l.right; x += 10) for (let y = 0.8 * l.top + 0.2 * l.bottom; y < 0.2 * l.top + 0.8 * l.bottom; y += 6) {
        const [px, py] = onPage(o, at, [x, y])
        all++
        if (px >= p.x - at.x && px <= p.x - at.x + p.width && py >= p.y - at.y && py <= p.y - at.y + p.height) lost++
      }
      if (lost > all * 0.02) out.push(`${above.id}: its box lies over ${n0((lost / all) * 100)}% of the words of ${o.id}, so a click on them picks it. Draw it before them, or make it smaller`)
    }
    for (const [hit, count] of taken) if (count > points * 0.01) out.push(`${o.id}: its box reaches past its words over ${hit.id} (${n0((count / points) * 100)}% of the box), so a click there picks the words`)
  }
  for (const [i, u] of notes.entries()) {
    if (!covers.has(u) || notes.some((o) => o !== u && holds(placeOf(u), placeOf(o)))) continue
    for (const o of notes.slice(i + 1).filter(hasWords)) {
      let [all, hidden] = [0, 0]
      for (const l of linesOf(o)) {
        const [from, to] = [0.8 * l.top + 0.2 * l.bottom, 0.2 * l.top + 0.8 * l.bottom]
        for (let x = l.left; x < l.right; x += 10) for (let y = from; y < to; y += 10) { all++; if (covers.get(u)(...onPage(o, at, [x, y]))) hidden++ }
      }
      if (hidden > all * 0.02) out.push(`${u.id}: pressed, it comes in front of ${o.id} and covers ${n0((hidden / all) * 100)}% of it. Let it wholly hold one of the notes over it`)
    }
  }
  return out
}

/**
 * The same press, on the drawings: a note that comes in front of a drawing or a shape made to stand before it takes the picture
 * apart (a bowl in front of the noodles that hang into it), however few words are near.
 */
const PRESSED = 0.0005 // of the page: a square 27 px wide on a post, and more than two soft edges crossing
async function pressFaults({ at, notes }) {
  const out = []
  const seen = notes.slice(1).filter((o) => !hasWords(o) || o.sbRole === 'badge')
  const paint = new Map()
  const paintAt = async (o) => { if (!paint.has(o)) paint.set(o, await paintOf(o, at)); return paint.get(o) }
  const step = 4
  for (const [i, u] of seen.entries()) {
    if (notes.some((o) => o !== u && holds(placeOf(u), placeOf(o)))) continue
    const a = placeOf(u)
    const over = seen.slice(i + 1).filter((o) => { const b = placeOf(o); return Number(o.rotate?.rotationAngle) || Number(u.rotate?.rotationAngle) || (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) }).reverse()
    if (!over.length) continue
    const mine = await paintAt(u)
    const theirs = await Promise.all(over.map(paintAt))
    const hidden = new Map()
    for (let y = step / 2; y < at.height; y += step) {
      for (let x = step / 2; x < at.width; x += step) {
        const color = mine(x, y)
        if (!color) continue
        const top = theirs.findIndex((paints) => paints(x, y))
        if (top >= 0 && far(theirs[top](x, y), color)) hidden.set(over[top], (hidden.get(over[top]) || 0) + 1)
      }
    }
    for (const [o, count] of hidden) {
      const share = (count * step * step) / (at.width * at.height)
      if (share > PRESSED) out.push(`${u.id}: pressed, it comes in front of ${o.id}, over ${(share * 100).toFixed(2)}% of the page. Make the two one drawing, or let ${u.id} wholly hold a smaller note`)
    }
  }
  return out
}

/**
 * A drawing is cut by its note's box only where the page ends: anywhere else the cut shows as a flat side. One that is
 * meant (a portrait cut by its frame) is made in the drawing itself, with a clipPath.
 */
async function cutFaults({ at, notes }) {
  const out = []
  for (const o of notes.filter((n) => n.svgContent)) {
    const whole = await paintOf(o, at, 1, true)
    const { width, height } = placeOf(o)
    const cut = { top: 0, right: 0, bottom: 0, left: 0 }
    for (let y = 0.5; y < at.height; y++) {
      for (let x = 0.5; x < at.width; x++) {
        if (!whole(x, y)) continue
        const [nx, ny] = inNote(o, at, [x, y])
        if (ny < 0) cut.top++; else if (ny > height) cut.bottom++; else if (nx < 0) cut.left++; else if (nx > width) cut.right++
      }
    }
    // a round edge that only touches its box loses a pixel or two of its soft edge
    for (const [side, count] of Object.entries(cut)) if (count > 4) out.push(`${o.id}: its note cuts the drawing on the ${side}, inside the page (${count} square px are missing). Make the box larger there, or cut the drawing itself (a clipPath) where a flat side is meant`)
  }
  return out
}

/** Readable on what is behind them, at every length. */
async function contrastFaults(page) {
  const out = []
  const bare = await pixels(pageStill(page, { words: false }), readAt(page.at))
  for (const note of page.notes.filter(hasWords)) {
    for (const [what, o] of versions(note)) {
      const least = await leastContrast(bare, page, o)
      const need = wanted(o, page.at)
      if (least < need) out.push(`${note.id}, ${what}: ${least.toFixed(2)} to 1 on what is behind it, needs ${need}`)
    }
  }
  return out
}

function fontFaults(slate) {
  const out = []
  for (const { options: o } of slate.nodes) {
    if (!hasWords(o)) continue
    const used = faceOf(o)
    if (!isServed(used)) { out.push(`${o.id}: the app does not serve ${JSON.stringify(used)}`); continue }
    if (o.fontFamily !== fontStack(used.family)) out.push(`${o.id}: names no fallback for the letters ${used.family} lacks`)
    for (const letter of `éñüßÉÑÜ${o.text.replace(/\s/g, '')}`) if (!face(used).hasGlyphForCodePoint(letter.codePointAt(0))) out.push(`${o.id}: ${used.family} has no ${letter}`)
  }
  return out
}

/** Everything wrong with one starter (made with kit.mjs designStarter), in words; [] when it keeps every rule. */
export async function checkStarter(starter) {
  const { slate, pages } = drawStarter(starter)
  const out = [...groupFaults(slate, pages), ...placeFaults(starter, slate, pages), ...fontFaults(slate)]
  const kind = starter.kind || 'social'
  const pageIds = starter.pages.map((p) => p.shape.id).join()
  if (pageIds !== KINDS[kind]?.pages.join()) out.push(`its pages are ${pageIds}, not ${kind === 'social' ? 'a post, a story and a wide picture' : `those of ${kind}: ${KINDS[kind]?.pages.join()}`}`)
  if (slate.options.openOn !== `${pages[0].at.id}_page`) out.push('it names no page for a phone to open on')
  for (const page of pages) out.push(...wordFaults(page), ...await clickFaults(page), ...await pressFaults(page), ...await cutFaults(page), ...await contrastFaults(page))
  return out
}

// --- palettes: no two designs may look like the same one in other clothes ----------------------------------------------

/** A color in Lab, where equal distances look about equally far apart. */
function lab(rgb) {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92 })
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116))
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** The three colors a starter's first page is mostly made of, the most common first. */
export async function paletteOf(starter) {
  const [first] = drawStarter(starter).pages
  const data = await require('sharp')(Buffer.from(pageStill(first)), { unlimited: true }).resize(108, 135, { kernel: 'nearest' }).removeAlpha().raw().toBuffer()
  const counts = new Map()
  for (let i = 0; i < data.length; i += 3) { const key = `${data[i]},${data[i + 1]},${data[i + 2]}`; counts.set(key, (counts.get(key) || 0) + 1) }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key]) => lab(key.split(',').map(Number)))
}
/** How far apart two palettes are: the farthest either one's two main colors is from every color of the other. */
export function paletteGap(a, b) {
  const nearest = (color, others) => Math.min(...others.map((other) => Math.hypot(...color.map((v, i) => v - other[i]))))
  return Math.max(...a.slice(0, 2).map((color) => nearest(color, b)), ...b.slice(0, 2).map((color) => nearest(color, a)))
}
/** Two palettes nearer than this read as one. */
export const PALETTES_APART = 12
