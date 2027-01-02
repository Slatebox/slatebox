// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Two things in one request: "a poster for the paddle, and on top of that a shift plan: Ann gate, Tom canoes". How people join the second
// one on, and what it is, no list of words can say: the agent that reads all of the request says which of its words belong to another thing and
// what that is called (ask.mjs ANOTHER). Here code holds it to the request: those words, and what was made out of them, are on no page, and the reply
// names the thing. What a reader of the page has to know is never taken off by it. Pure.
//
//   takenApart(words, entries, { printed, own })     { words, things, gone }: what is left for the page, the names for the reply, what went
//   withoutIts(content, family, gone, rest)          { content, off }: the page's own parts without what speaks of it, and what was cut from each
//   bothWays(off, gone, things)                      what was cut and the agent had written of their words all the same: the reply names it
//   speaksOf(told)                                   { some, only }: whether a drawn text speaks of it, and of nothing else
//   saysMore(words, placed)                          whether a request says more than a page by rule has sure places for
import { AND_MORE, PAID, REACH, forGuests, inTheFood, piecesAt } from '../../../imports/api/common/make/pair.mjs'
import { tokensOf } from '../words.mjs'
import { put, textsIn, without } from './guard.mjs'
import { plain } from './kinds.mjs'
import { withoutOpening } from './opening.mjs'
import { namesPaper } from './sure.mjs'

const MOST = 6
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]")
/** Where those very words stand in a text: only the room between them and a capital may differ. */
function standsAt(text, words, { after = 0, before = Infinity } = {}) {
  const own = words.trim().replace(/^[\s,;:.!?–—-]+|[\s,;:.!?–—-]+$/g, '').split(/\s+/).filter(Boolean)
  if (!own.length || own.join('').length < 2) return null
  const all = [...text.matchAll(new RegExp(`(?<![\\p{L}\\d])${own.map(literal).join('\\s+')}(?![\\p{L}\\d])`, 'giu'))].map((found) => ({ from: found.index, to: found.index + found[0].length })).filter(({ from, to }) => from >= after && to <= before)
  return all.length ? { ...(before < Infinity ? all.at(-1) : all[0]), once: all.length === 1 } : null
}
/** The pieces of an entry where they stand together: "Saturday" of the plan is not the Saturday of the page before it. Found from the first piece that stands there once. */
function piecesIn(text, given) {
  const pieces = piecesAt(given).map((one) => one.text).filter((one) => tokensOf(one).length), sure = pieces.findIndex((one) => standsAt(text, one)?.once), start = sure < 0 ? 0 : sure, spots = []
  let after = 0
  for (const piece of pieces.slice(start)) { const spot = standsAt(text, piece, { after }); if (spot) { spots.push(spot); after = spot.to } }
  let before = spots[0]?.from ?? 0
  for (const piece of pieces.slice(0, start).reverse()) { const spot = standsAt(text, piece, { before }); if (spot) { spots.unshift(spot); before = spot.from } }
  return spots
}
/**
 * Which pieces of an entry stay on the page: what is in the food, wherever it stands; how to reach the host, what a guest pays and who may come only
 * behind the other thing's own list, and a number or an amount only when the page as it was written has it or it is the only one there.
 */
function staying(pieces, said) {
  const behind = pieces.length - [...pieces].reverse().findIndex((one) => !forGuests(one)), onlyOne = (sort) => pieces.filter((one) => sort.test(one)).length === 1
  const fits = (one, sort) => !sort.test(one) || onlyOne(sort) || tokensOf(one).filter((word) => /\d/.test(word)).every((word) => said.has(word))
  return pieces.map((one, i) => i > 0 && (inTheFood(one) || (behind <= pieces.length && i >= behind && forGuests(one) && fits(one, REACH) && fits(one, PAID))))
}
/** A day, an hour, a place or a price that the page has in its own line and that stands only in what goes: as they wrote it, or null. */
function ownWords(value, gone, rest) {
  const flat = (text) => ` ${tokensOf(text).join(' ')} `, words = tokensOf(value)
  if (!words.length || flat(rest).includes(flat(value)) || words.every((word) => tokensOf(rest).includes(word))) return null
  const spot = standsAt(gone, value)
  if (spot) return gone.slice(spot.from, spot.to)
  const piece = piecesAt(gone).map(({ text }) => text.trim()).find((text) => words.every((word) => tokensOf(text).includes(word)))
  return piece ?? null
}

const JOINER = new RegExp(`(?:[\\s,;:–—-]|(?<!\\p{L})(?:${AND_MORE})(?!\\p{L}))+$`, 'iu'), JOINS = new RegExp(`^(?:[\\s,;:.!?–—-]|(?:${AND_MORE})(?!\\p{L}))+`, 'iu'), BEGINS = new RegExp(`^\\s*(?:${AND_MORE})(?!\\p{L})`, 'iu')
/** What stood before the other thing, without the words that only joined it on: "..., and on top of that", "While you're at it,". said: the page as the agent wrote it. */
function withoutJoin(before, said) {
  const left = before.replace(JOINER, ''), from = Math.max(...[...left.matchAll(/[.!?\n](?=\s|$)|[,;:(]\s|\s[–—-]\s/g)].map(({ index, 0: mark }) => index + mark.length), 0), tail = left.slice(from)
  if (!from || !tail.trim() || tail.trim().split(/\s+/).length > 7 || /\d/.test(tail)) return left
  const own = tokensOf(tail).filter((word) => word.length > 3)
  // (a sentence or a clause that led to it and nothing else, and of which the page says nothing)
  if (forGuests(tail) || own.some((word) => said.has(word)) || !(BEGINS.test(tail) || /[.!?\n]\s*$/.test(left.slice(0, from)))) return left
  return left.slice(0, from).replace(/[\s,;:(–—-]+$/, '')
}

/** A name as the reply says it: what the agent calls it, in their language, or the beginning of their own words where that says a number or an address they never gave. */
function nameOf(called, gone, words) {
  const said = String(called ?? '').replace(/[<>\s]+/g, ' ').trim().replace(/[.,;:!?]+$/, ''), all = new Set(tokensOf(words))
  if (said.length > 2 && said.length <= 60 && !REACH.test(said) && tokensOf(said).every((word) => !/\d/.test(word) || all.has(word))) return said
  const [head] = gone.replace(JOINS, '').split(/\s*[:(\n]|[.!?](?=\s|$)/)
  return head.trim().split(/\s+/).slice(0, 9).join(' ')
}

/**
 * entries: [{ called, words }] as the agent gave them. printed: the lines it wrote for the page; own: the day, the hour, the place and the price it gave lines of their own. An entry counts only in the very words of the
 * request (whole, or piece by piece where the agent left a word out between them), never for a page that is made here anyway (made), and never when nothing would be left to make a page of. part: one of several messages, which may
 * hold nothing else.
 */
export function takenApart(words, entries, { printed = [], own = [], made = () => false, part = false } = {}) {
  const all = String(words ?? ''), things = [], gone = [], said = new Set(printed.flatMap((text) => tokensOf(text)))
  let left = all
  for (const entry of (Array.isArray(entries) ? entries : []).slice(0, MOST)) {
    const given = typeof entry?.words === 'string' ? entry.words : '', called = typeof entry?.called === 'string' ? entry.called : ''
    if (!given.trim() || made(called || given)) continue
    const whole = standsAt(left, given), spots = whole ? [whole] : piecesIn(left, given)
    if (!spots.length) continue
    let rest = left
    const went = [], inside = spots.map(({ from, to }) => piecesAt(left.slice(from, to))), stays = staying(inside.flat().map(({ text }) => text), said)
    for (let n = spots.length - 1; n >= 0; n -= 1) {
      const { from, to } = spots[n], first = inside.slice(0, n).flat().length, text = rest.slice(from, to), stay = inside[n].filter((_, i) => stays[first + i])
      const before = withoutJoin(rest.slice(0, from), said), behind = rest.slice(to), after = before.trim() ? behind : behind.replace(JOINS, '')
      // (what its readers have to know stays where it stood, without the thing before it)
      const kept = stay.map((piece) => piece.text.trim()).join(', ')
      went.unshift(stay.reduceRight((all, piece) => `${all.slice(0, piece.from)} ${all.slice(piece.to)}`, text))
      rest = `${before}${kept && before.trim() ? (/[.!?:]$/.test(before.trim()) ? ' ' : ', ') : ''}${kept}${/^[\p{L}\d]/u.test(after) && (before || kept) ? ' ' : ''}${after}`
    }
    // (the mark may reach too far: "..., and a rota: Ann gate. It starts at 6 pm at Mill Pond")
    for (const value of own) {
      const theirs = ownWords(value, went.join(' '), rest)
      if (theirs) rest = `${rest.trim().replace(/[,;:]$/, '')}${/[.!?]$/.test(rest.trim()) ? ' ' : ', '}${theirs}`
    }
    rest = rest.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;!?])/g, '$1').replace(/([,;:])(?=[.!?])/g, '').trim()
    // a page of nothing is no page: then the agent took the page itself for the other thing
    if (!part && (!tokensOf(withoutOpening(rest).words).some((word) => word.length > 3 || /\d/.test(word)) || rest.split(/\s+/).length < 3)) continue
    left = rest
    const its = went.join(' ').replace(/\s+/g, ' ').trim()
    gone.push(its)
    const name = nameOf(called, its, all)
    if (name && !things.some((one) => plain(one) === plain(name))) things.push(name)
  }
  return { words: left, things, gone }
}

// ("Come and play" and "You are invited" speak of no plan, though it says "and" and "are": a short word counts as a name, and a number always)
const countsIn = (text) => { const names = new Set((text.match(/(?<!\p{L})\p{Lu}\p{L}+/gu) ?? []).flatMap((word) => tokensOf(plain(word)))); return (word) => word.length > 3 || /\d/.test(word) || (word.length > 2 && names.has(word) && !LITTLE.test(word)) }
const LITTLE = new RegExp(`^(?:${AND_MORE})$`, 'iu')
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 2 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) < 7)
const PIECES = /(?<=[.!?;])\s+|\s*[,;•|]\s+|\s+[–—-]\s+|\s+(?:&|and|und|y|et|e|ed)\s+(?=\p{Lu})/u
/** What the agent made of those words all the same: a line goes as far as it speaks of them, and is kept where it does not. left: every word that may stand on the page. */
export function withoutIts(content, family, gone, left) {
  const counts = countsIn(gone.join('\n')), may = [...new Set(tokensOf(plain(left)))], its = new Set(tokensOf(plain(gone.join('\n'))).filter((word) => counts(word) && !may.some((one) => near(one, word))))
  if (!its.size) return { content, off: [] }
  const speaks = (text) => tokensOf(plain(text)).some((word) => its.has(word))
  // (an hour in figures is no word of the plan's because the plan has figures too, and a host may be called like a helper)
  const own = (part, text) => (/^(?:day|time|place|address|price)$/.test(part) ? !tokensOf(plain(text)).some((word) => its.has(word) && !/\d/.test(word)) : part === 'host' && tokensOf(plain(text)).some((word) => word.length > 2 && !its.has(word)))
  const out = structuredClone(content), off = []
  for (const { part, text } of textsIn(content, family)) {
    if (/(?:^|\.)thing$/.test(part) || !speaks(text) || own(part, text)) continue
    const pieces = text.split(PIECES).filter(Boolean), stays = pieces.filter((piece) => !speaks(piece)), rest = stays.length && stays.some((piece) => tokensOf(piece).some((word) => word.length > 2)) ? stays.join(', ').replace(/[:,;\s]+$/, '') : ''
    off.push({ part, text, cut: rest ? pieces.filter(speaks) : [text] })
    if (rest) put(out, part, rest[0].toUpperCase() + rest.slice(1)); else put(out, part, null)
  }
  return { content: without(out, [], family), off }
}

/** Their own pieces of the mark that a line cut from the page spoke of, where neither says the other thing's own name: the agent had it on the page and among the other thing's words. */
export function bothWays(off, gone, things) {
  const names = tokensOf(plain(things.join('\n'))).filter((word) => word.length > 3), named = (text) => tokensOf(plain(text)).some((word) => names.some((one) => near(one, word)))
  const counts = countsIn(gone.join('\n')), pieces = gone.flatMap((text) => piecesAt(text)).map(({ text }) => text.replace(JOINS, '').trim().replace(/[.!?,;:]+$/, '')).filter((text) => text && !named(text))
  const lines = off.flatMap(({ cut }) => cut).filter((text) => !named(text)).map((text) => tokensOf(plain(text)).filter(counts))
  return [...new Set(pieces.filter((piece) => tokensOf(plain(piece)).some((word) => counts(word) && lines.some((line) => line.some((one) => near(one, word))))))]
}

/** For what was drawn: some, whether a text speaks of the other thing, and only, whether it says nothing else. told: what takenApart gave. */
export function speaksOf({ words, things, gone }) {
  const counts = countsIn(gone.join('\n')), may = tokensOf(plain(words)), all = tokensOf(plain([...gone, ...things].join('\n'))), its = tokensOf(plain(gone.join('\n'))).filter((word) => counts(word) && !may.some((one) => near(one, word)))
  const some = (text) => tokensOf(plain(text)).some((word) => its.some((one) => near(one, word)))
  return { some, only: (text) => Boolean(text) && some(text) && tokensOf(plain(text)).every((word) => !(word.length > 2 || /\d/.test(word)) || all.some((one) => near(one, word))) }
}

/** Whether a request by rule says more than what the page has sure places for: then somebody is asked whether it belongs to another thing. placed: what those places hold. */
export function saysMore(words, placed) {
  const on = tokensOf(plain(placed.join('\n')))
  return tokensOf(plain(withoutOpening(String(words ?? '')).words)).some((word) => word.length > 3 && !namesPaper(word) && !on.some((one) => near(one, word)))
}

/**
 * For our log, of a design the agent drew itself: how many marks of another thing it set, and how many of them stand in the request word for
 * word, so that they can be used. Never a word of theirs. null when it set none.
 */
export function marksSaid(design) {
  const marks = Array.isArray(design.another) ? design.another : []
  return marks.length ? `another thing beside a drawn ${design.label}: marked ${marks.length}, word for word ${takenApart(design.words, marks).gone.length}` : null
}
