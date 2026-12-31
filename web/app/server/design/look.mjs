// What is done with what the model saw: a stranger's two seconds held against the design, a choice between two made both
// ways round, and repairs carried out by code. The model's words never reach the page or the person: they become a named
// fault, a letter A or B, or a change from a fixed list with its size decided here. Pure.
import { contrast, distance, hslOf, lifted, readable, standsOut, toHex } from './color.mjs'
import { GROUPS } from './drawing.mjs'
import { SLOTS } from './idea.mjs'
import { smallest } from './layout.mjs'
import { behind, least } from './measure.mjs'
import { tokensOf } from './words.mjs'

const NOTHING = /^(?:|no|none|nothing|n\/?a|empty|not? .{0,30}|nothing .{0,30})[.!]?$/i

const stem = (word) => word.toLowerCase().replace(/(?:es|s)$/, '')
/**
 * Whether the stranger named the thing that was to be drawn, by its name alone: true, or null when only a reader can say
 * (a "pastry" may be a croissant; steps.mjs asks design_same). thing: the drawing's own name for it (take-names.mjs).
 */
export function namedIt(drawn, thing) {
  const said = (drawn.match(/[\p{L}'’-]+/gu) ?? []).map(stem)
  return Boolean(thing) && said.includes(stem(thing)) ? true : null
}
/**
 * Why a drawing goes, in words for the log, or null when it stays: nobody knows it, it was taken for another thing, or a part of
 * it is wrong. No figure is better than a wrong one. seen: the stranger's; same: whether it is what was meant (null: nobody said).
 */
export function drawingWrong(seen, same = null) {
  if (!seen) return null
  if (seen.known === 'nobody' || (seen.known !== 'nothing' && /^(?:unclear|unsure|not sure)\b/i.test(seen.drawn ?? ''))) return 'nobody would know what it is'
  if (same === false) return `it looks like ${String(seen.drawn).slice(0, 60)}`
  return seen.wrong && !NOTHING.test(seen.wrong) ? `it is drawn wrong: ${seen.wrong.slice(0, 80)}` : null
}

/**
 * How a design stands with somebody who would have to use it: 2 as it is, 1 nearly, 0 no; and why, for the log. A thing off the subject
 * is a no whatever else was said; so is one cut past telling, or words something runs through. Nobody asked, or no answer: 1.
 */
export function standing(judged) {
  if (!judged) return { stands: 1, why: '' }
  const said = (key) => Boolean(judged[key]) && !NOTHING.test(judged[key])
  if (!judged.fits) return { stands: 0, why: `off the subject: ${judged.why || judged.what}`.slice(0, 100) }
  const bad = ['cut', 'crossed'].find(said), weak = ['unreadable', 'readBack'].find(said), at = { yes: 2, nearly: 1, no: 0 }[judged.hang]
  return { stands: bad ? 0 : weak ? Math.min(1, at) : at, why: bad || weak ? `${bad ?? weak}: ${judged[bad ?? weak]}`.slice(0, 100) : judged.why.slice(0, 100) }
}

/** A stranger's answer against the design: { misses: [sentences], failed }. No answer is no miss. */
export function strangerSays(seen, { words, idea }) {
  if (!seen) return { misses: [], failed: false }
  const misses = []
  const head = tokensOf(words.find((word) => word.level === 'headline')?.text)
  const first = new Set(tokensOf(seen.first))
  const found = head.filter((token) => first.has(token)).length
  const headline = head.length > 0 && found < head.length / 2
  if (headline) misses.push(`"${seen.first.slice(0, 60)}" is read before the headline`)
  const unclear = idea.move !== 'type' && /^(?:unclear|unsure|not sure|nothing|none|)\b/i.test(seen.drawn) && (!seen.drawn || /unclear|unsure|not sure|^nothing|^none/i.test(seen.drawn))
  if (unclear) misses.push('nobody can tell what is drawn')
  if (!NOTHING.test(seen.hard)) misses.push(`hard to read: ${seen.hard.slice(0, 80)}`)
  const broken = !NOTHING.test(seen.broken)
  if (broken) misses.push(`looks wrong: ${seen.broken.slice(0, 100)}`)
  return { misses, failed: (headline && (unclear || broken)) || (unclear && broken) }
}

/**
 * The best of several from pairs judged both ways round. pairs: [{ a, b, ab: pick, ba: pick }], a and b indexes into
 * `candidates`, ab the answer with a shown first. A choice that changes when they change places is a tie, and code's
 * boldness breaks it. → { best, ready, weakest }
 */
export function chooseBest(candidates, pairs) {
  const wins = candidates.map(() => 0)
  let clear = 0
  for (const { a, b, ab, ba } of pairs) {
    const first = ab ? (ab.better === 'A' ? a : b) : null
    const second = ba ? (ba.better === 'A' ? b : a) : null
    if (first !== null && first === second) { wins[first] += 1; clear += 1 } else { wins[a] += 0.5; wins[b] += 0.5 }
  }
  const order = candidates.map((_, i) => i).sort((x, y) => wins[y] - wins[x] || candidates[y].boldness - candidates[x].boldness)
  const best = order[0]
  const about = pairs.flatMap(({ a, b, ab, ba }) => [ab && { won: ab.better === 'A' ? a : b, ...ab }, ba && { won: ba.better === 'A' ? b : a, ...ba }]).filter((each) => each && each.won === best)
  return { best, clear, ready: about.length > 0 && about.every((each) => each.ready), weakest: about.map((each) => each.weakest).find(Boolean) ?? '' }
}

/** Whether a new version takes the old one's place: only when it is chosen both ways round. ab: old shown first. */
export const newWins = (ab, ba) => ab?.better === 'B' && ba?.better === 'A'
/** Whether the old one is chosen both ways round. */
export const oldWins = (ab, ba) => ab?.better === 'A' && ba?.better === 'B'

const WAYS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0], ['higher', 0, -1], ['lower', 0, 1], ['top', 0, -1], ['bottom', 0, 1]]
const wayOf = (how) => { const found = WAYS.map(([word, x, y]) => ({ at: how.toLowerCase().search(new RegExp(`\\b${word}\\b`)), x, y })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at)[0]; return found ?? null }
const slotOf = (how) => { const found = SLOTS.map((slot) => ({ slot, at: how.toLowerCase().search(new RegExp(`\\b${slot}\\b(?!\\s+(?:thing|group|drawing|color\\b))`)) })).filter(({ at }) => at >= 0).sort((a, b) => b.at - a.at)[0]; return found?.slot ?? null }
const times = (value, by, min, max) => Math.min(max, Math.max(min, value * by))

/**
 * Repairs carried out: { change (for composeDesign), redraw: { group, repair } | null, did: [what was done] }. What would
 * make a design safer (a smaller headline), take out their words or can't be read is not done.
 */
export function carryOut(repairs, version, design) {
  const old = version.change ?? {}
  const change = { sizes: { ...old.sizes }, moves: { ...old.moves }, wordColors: old.wordColors ? { ...old.wordColors } : undefined, art: Object.fromEntries(Object.entries(old.art ?? {}).map(([group, how]) => [group, { ...how }])), gone: [...(old.gone ?? [])] }
  let redraw = null
  const did = []
  const { width: W, height: H } = design.page
  for (const { part, do: verb, how } of repairs ?? []) {
    const word = part === 'headline' ? version.words.find((w) => w.level === 'headline') : version.words.find((w) => String(w.n) === part)
    const item = word && version.made.set.items.find((each) => each.n === word.n)
    if (word && item) {
      if (verb === 'larger' || (verb === 'smaller' && word.level !== 'headline')) change.sizes[word.level] = times(change.sizes[word.level] ?? 1, verb === 'larger' ? 1.22 : 0.86, 0.7, 1.6)
      else if (verb === 'move' && wayOf(how)) { const way = wayOf(how), was = change.moves[word.n] ?? { x: 0, y: 0 }; change.moves[word.n] = { x: was.x + way.x * W * 0.08, y: was.y + way.y * H * 0.07 } }
      else if (verb === 'closer' || verb === 'apart') {
        const others = version.made.set.items.filter((each) => each.n !== word.n && each.level !== 'headline')
        if (!others.length) continue
        const near = others.sort((a, b) => Math.abs(a.ink.y - item.ink.y) - Math.abs(b.ink.y - item.ink.y))[0]
        const toward = Math.sign(near.ink.y - item.ink.y) || 1
        const was = change.moves[word.n] ?? { x: 0, y: 0 }
        change.moves[word.n] = { x: was.x, y: was.y + (verb === 'closer' ? 1 : -1) * toward * H * 0.05 }
      } else if (verb === 'recolor' && slotOf(how) && slotOf(how) !== 'page') change.wordColors = { ...change.wordColors, [word.n]: slotOf(how) }
      else if (verb === 'remove' && word.by === 'ours') change.gone.push(word.n)
      else continue
      did.push(`${verb} ${word.level}`)
      continue
    }
    if (!GROUPS.includes(part) || !version.made.parts.some((each) => each.group.startsWith(part))) continue
    const own = (change.art[part] ??= {})
    if (verb === 'redraw') { if (redraw) continue; redraw = { group: part, repair: how || 'draw it better' } }
    else if (verb === 'larger') own.scale = times(own.scale ?? 1, 1.22, 0.6, 2)
    else if (verb === 'smaller' && part !== 'main') own.scale = times(own.scale ?? 1, 0.84, 0.6, 2)
    else if (verb === 'move' && wayOf(how)) { const way = wayOf(how); own.dx = (own.dx ?? 0) + way.x * W * 0.08; own.dy = (own.dy ?? 0) + way.y * H * 0.08 }
    else if (verb === 'recolor' && slotOf(how)) { const base = Object.keys(version.made.parts.find((each) => each.group.startsWith(part)).tokens)[0]?.replace(/-(?:dark|light)$/, ''); if (!base || base === slotOf(how)) continue; own.swap = { ...own.swap, [base]: slotOf(how) } }
    else if (verb === 'remove' && part !== 'main') own.gone = true
    else continue
    did.push(`${verb} ${part}`)
  }
  return { change, redraw, did }
}

/**
 * A color for each piece of words that does not read on what is really behind it, by lightness alone: { [n]: hex } or
 * null when nothing needs one. bare: the picture without words.
 */
export function readOn(made, faults, bare, design) {
  const scale = bare.width / design.page.width
  const out = {}
  // one color for all of a list, when there is one that reads on everything behind it: never line by line
  const wrong = new Set(faults.filter(({ id }) => id === 'contrast').map(({ part }) => part))
  for (const level of ['second', 'small']) {
    const items = made.set.items.filter((item) => item.level === level)
    if (items.length < 2 || !items.some((item) => wrong.has(String(item.n)))) continue
    const backs = items.flatMap((item) => behind(bare, item.ink, scale).filter(({ share }) => share > 0.04).map(({ rgb }) => toHex(rgb)))
    const need = Math.max(...items.map((item) => least(item, design))) + 0.1
    const [color] = [items[0].color, made.colors.words, made.colors.page].map((each) => readable(each, backs, need)).filter(Boolean)
    if (color) for (const item of items) { out[item.n] = color; wrong.delete(String(item.n)) }
  }
  for (const fault of faults.filter(({ id, part }) => id === 'contrast' && wrong.has(part))) {
    const item = made.set.items.find((each) => String(each.n) === fault.part)
    if (!item) continue
    const backs = behind(bare, item.ink, scale).filter(({ share }) => share > 0.04).map(({ rgb }) => toHex(rgb))
    const need = item.size >= smallest(design).made * 1.5 ? 3.1 : 4.6
    const tries = [readable(item.color, backs, need), readable(made.colors.page, backs, need), readable(made.colors.words, backs, need)].filter(Boolean)
    if (tries.length) out[item.n] = tries[0]
    else if (backs.length) { const best = ['#ffffff', '#111111'].sort((a, b) => Math.min(...backs.map((back) => contrast(b, back))) - Math.min(...backs.map((back) => contrast(a, back))))[0]; if (Math.min(...backs.map((back) => contrast(best, back))) > Math.min(...backs.map((back) => contrast(item.color, back))) + 0.5) out[item.n] = best }
  }
  return Object.keys(out).length ? out : null
}

/**
 * What would make a drawing seen that can hardly be: [{ tint }, { lift } or { ground }], what is tried first at the front. The color
 * that is lost becomes one of the design's own; or all its colors go lighter or darker, as little as does it; then a plain round ground behind it, in a color of the design's that it
 * stands out on. seen: hardToSee's (measure.mjs).
 */
export function seeIt(seen, made, design) {
  const lost = seen.colors.filter(({ share }) => share > 0.06)
  if (!lost.length) return []
  const steps = [0.14, 0.2, 0.27, 0.35, 0.44, 0.55]
  const lifts = steps.flatMap((step) => [step, -step]).filter((by) => lost.every(({ rgb, back }) => standsOut(lifted(rgb, by), back)))
  const from = lost[0].rgb, slots = ['main', 'second', 'loud', 'words'].filter((slot) => distance(made.colors[slot], from) > 60 && lost.every(({ rgb, back }) => standsOut(lifted(made.colors[slot], hslOf(rgb).l - hslOf(from).l), back)))
  const out = [...slots.slice(0, 2).map((slot) => ({ tint: { from, slot } })), ...lifts.slice(0, 2).map((lift) => ({ lift }))]
  const main = made.parts.find(({ group }) => group === 'main')
  const fill = ['words', 'loud', 'second', 'main'].find((slot) => lost.every(({ rgb, back }) => standsOut(rgb, made.colors[slot]) && standsOut(made.colors[slot], back)))
  if (main && fill) {
    const { width: W, height: H } = design.page, [x1, y1, x2, y2] = [Math.max(0, main.full[0]), Math.max(0, main.full[1]), Math.min(W, main.full[2]), Math.min(H, main.full[3])]
    out.push({ ground: { x: (x1 + x2) / 2, y: (y1 + y2) / 2, r: Math.max(x2 - x1, y2 - y1) * 0.56, fill } })
  }
  return out
}

/** How many pieces of words have some of the drawing behind them. bare: the picture without words. */
export function onDrawing(made, bare, design) {
  const scale = bare.width / design.page.width, paper = made.colors.page
  return made.set.items.filter((item) => item.level !== 'headline' && behind(bare, item.ink, scale).reduce((sum, { rgb, share }) => sum + (contrast(toHex(rgb), paper) > 1.12 ? share : 0), 0) > 0.15).length
}
