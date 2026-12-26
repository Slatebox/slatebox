// What a change does to what is there already, in one or two plain lines for its card, beside Keep: read from the slate before
// and after, never from what the agent says it did. Only what was there counts: what is added is listed by the card itself.
// Pure.
import { swapWill, thingLabel, titleOf } from './design/swap.mjs'

const wordsOf = (o) => String(o?.text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
// (its own last period goes: the line around it has one)
const cut = (text, most = 60) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text.replace(/([^.])\.$/, '$1'))
const json = JSON.stringify
const COLORS = ['backgroundColor', 'foregroundColor', 'borderColor', 'gradient', 'fill', 'stroke']
const LETTERING = ['fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'textXAlign', 'textYAlign', 'textCase', 'letterSpacing', 'lineHeight', 'underline']
const at = (o) => [o.x ?? o.xPos, o.y ?? o.yPos].map((n) => Math.round(Number(n) || 0))
const size = (o) => [o.width, o.height].map((n) => Math.round(Number(n) || 0))
const some = (keys, a, b) => keys.some((key) => json(a[key] ?? null) !== json(b[key] ?? null))
const pictureOf = (o) => o.artwork?.svg ?? o.svgContent ?? o.image ?? null

/** A note by what it is or says: The heading, “Doors at 7”, The drawing. */
function named(o) {
  const part = String(o.partName ?? '').trim().toLowerCase()
  if (/^(?:title|headline|heading)$/.test(part)) return 'The heading'
  if (part && part.length < 24 && !/\d/.test(part)) return `The ${part}`
  const words = wordsOf(o)
  if (words) return `“${cut(words, 36)}”`
  if (o.artwork) return `The ${thingLabel(titleOf(o)).replace(/^./, (c) => c.toLowerCase())}`
  if (pictureOf(o)) return 'The picture'
  return o.page || o.pageId === o.id ? 'The page' : 'A note'
}

// each kind of change, in the order it is said: one of them by name, several by their number
const SAYS = [
  ['reworded', ({ was, now }) => (wordsOf(was) ? wordsOf(now) ? `${named(was).startsWith('“') || named(was) === 'A note' ? 'It' : named(was)} says “${cut(wordsOf(now))}” instead of “${cut(wordsOf(was))}”.` : `The words “${cut(wordsOf(was))}” are taken out.` : `A note without words says “${cut(wordsOf(now))}”.`), (n) => `${n} notes say something else.`],
  ['redrawn', ({ was, now }) => swapWill(titleOf(was), titleOf(now)), (n) => `${n} drawings are drawn another way.`],
  ['removed', ({ was }) => `${named(was)} is taken out.`, (n) => `${n} notes are taken out.`],
  ['recolored', ({ was }) => `${named(was)} gets other colors.`, (n) => `${n} notes get other colors.`],
  ['lettered', ({ was }) => `${named(was)} gets other lettering.`, (n) => `${n} notes get other lettering.`],
  ['resized', ({ was, now }) => `${named(was)} gets ${size(now)[0] * size(now)[1] > size(was)[0] * size(was)[1] ? 'larger' : 'smaller'}.`, (n) => `${n} notes change size.`],
  ['moved', ({ was }) => `${named(was)} moves.`, (n) => `${n} notes move.`],
  ['styled', ({ was }) => `${named(was)} looks different.`, (n) => `${n} notes look different.`],
]

function kindOf(was, now) {
  if (!now) return 'removed'
  if (wordsOf(was) !== wordsOf(now)) return 'reworded'
  if (pictureOf(was) !== pictureOf(now)) return 'redrawn'
  if (some(COLORS, was, now) || json(was.artwork?.tokens ?? null) !== json(now.artwork?.tokens ?? null)) return 'recolored'
  if (some(LETTERING, was, now)) return 'lettered'
  if (json(size(was)) !== json(size(now))) return 'resized'
  if (json(at(was)) !== json(at(now))) return 'moved'
  return 'styled'
}

/** The notes that were there and are another way after, or gone: [{ was, now or null }]. */
export function changedNotes(before, after) {
  const next = new Map((after ?? []).map((node) => [node?.options?.id, node?.options]))
  return (before ?? []).map((node) => node?.options).filter((o) => o?.id && !o.isComment).map((was) => ({ was, now: next.get(was.id) ?? null }))
    .filter(({ was, now }) => !now || json(was) !== json(now))
}

/** → [] when nothing that was there changes; one line, or two. before, after: the slate's notes. */
export function whatChanged(before, after) {
  const kinds = new Map()
  for (const one of changedNotes(before, after)) { const kind = kindOf(one.was, one.now); kinds.set(kind, [...(kinds.get(kind) ?? []), one]) }
  const lines = SAYS.filter(([kind]) => kinds.has(kind)).map(([kind, single, several]) => { const all = kinds.get(kind); return all.length === 1 ? single(all[0]) : several(all.length) })
  if (lines.length < 3) return lines
  const rest = [...kinds.values()].reduce((sum, all) => sum + all.length, 0) - (kinds.get(SAYS.filter(([kind]) => kinds.has(kind))[0][0]).length)
  return [lines[0], `${rest} other notes change too.`]
}
