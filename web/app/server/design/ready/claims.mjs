// What a page tells that the person never said. guard.mjs stops a number, a name, a day or an offer that is not theirs by its form;
// "The grass is ready" and "Thank you to all who set out chairs" have no such form, and are made up all the same. So every sentence
// that was written for them and holds a word of its own is read once more (ask.mjs askCheck), one by one, against what they said.
// Three things may stand: what they told, what is true whoever prints it ("Bring a friend"), and what everybody knows of the subject.
// Anything else leaves, and so does a sentence nobody could check. Nothing is written here. Pure.
//
//   openLines(content, family, design)    [{ n, part, text }] the sentences to be checked, numbered from 1
//   readCheck(answer, lines)              the ones that tell something new: [{ n, part, text, says }]
//   withoutLines(content, lines, family)  the content without those sentences
//
// The same call answers a second thing: whose a day, an hour or a place is. They told "the planning meeting is on April 2" too, and that is
// no day of the fair. Only what is not sure by itself (sure.mjs) is asked about, and the answer has to show the words it was read from.
//
//   openFacts(content, family, design)    [{ n, key, part, text }] the days, hours, places and streets that may be of something else
//   readFacts(answer, facts, design)      { other, open } what is of something else, and what nobody could say
import { newWords } from '../invented.mjs'
import { strangers, tokensOf } from '../words.mjs'
import { put, textsIn, without } from './guard.mjs'
import { plain } from './kinds.mjs'
import { STOP } from './marks.mjs'
import { isNews, isSure } from './sure.mjs'

/** The sentences of a text, each with its own mark. Which dot ends none ("Mr. Ruiz", "9 a.m. on") stands in marks.mjs alone. */
const BETWEEN = new RegExp(`(?<=(?:[!?…]|${STOP})["”’»)]?)\\s+`, 'iu')
export function sentencesOf(text) {
  // ("the concert at 7 p.m. bring chairs": what goes on in a small letter behind the hour is the same sentence)
  return String(text ?? '').split(BETWEEN).filter(Boolean).reduce((all, piece) => (/(?:\d ?[ap]\.m|(?<!\p{L})etc)\.$/iu.test(all.at(-1) ?? '') && /^\p{Ll}/u.test(piece) ? [...all.slice(0, -1), `${all.at(-1)} ${piece}`] : [...all, piece]), [])
}

// what a sentence of a few words can say with none of its own: "You are invited", "Happy birthday"
const FEW = 8
const own = (text, design) => !strangers(text, design).length || (text.split(/\s+/).length <= FEW && !newWords(text, design).length)

export function openLines(content, family, design) {
  const quoted = (design.quoted ?? []).map((one) => String(one?.said ?? one))
  const lines = textsIn(content, family).filter(({ part, spec }) => spec[2] === 'write' && !/(?:^|\.)thing$/.test(part) && !(family === 'news' && part === 'name'))
    .flatMap(({ part, text }) => sentencesOf(text).filter((one) => !own(one, design) && !quoted.some((said) => said.includes(one))).map((one) => ({ part, text: one })))
  return lines.map((one, i) => ({ n: i + 1, ...one }))
}

/**
 * What they told for this page and no line of it says, by the same reading: { nowhere: [words] } → the ones that are truly their words
 * and not all on the page. Whether something is there in other words only a reader can tell; that it was said, code can.
 */
export function readNowhere(answer, words, page) {
  const flat = (text) => tokensOf(text).join(' '), said = ` ${flat(words)} `, on = new Set(tokensOf(page))
  return [...new Set((Array.isArray(answer?.nowhere) ? answer.nowhere : []).filter((one) => typeof one === 'string').map((one) => one.replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '')))]
    .filter((one) => one.length > 2 && one.length <= 160 && flat(one) && said.includes(` ${flat(one)} `) && !tokensOf(one).every((word) => on.has(word))).slice(0, 8)
}

/** answer: { lines: [{ n, says, sort }] } or null. A line it says nothing of is one nobody has checked: it leaves too. */
export function readCheck(answer, lines) {
  const by = new Map((Array.isArray(answer?.lines) ? answer.lines : []).map((one) => [Number(one?.n), one]))
  return lines.filter(({ n }) => !['told', 'anybody', 'known'].includes(by.get(n)?.sort)).map((line) => ({ ...line, says: String(by.get(line.n)?.says ?? '').slice(0, 80) }))
}

export function withoutLines(content, lines, family) {
  const out = structuredClone(content), off = []
  for (const part of new Set(lines.map((one) => one.part))) {
    const text = textsIn(out, family).find((one) => one.part === part)?.text, gone = lines.filter((one) => one.part === part).map((one) => one.text)
    const left = sentencesOf(text).filter((one) => !gone.includes(one)).join(' ')
    if (left) put(out, part, left); else off.push({ part })
  }
  return without(out, off, family)
}

// (an address as well: "Our office is at 12 Main Street" is not where the picnic is)
const FACTS = new Set(['day', 'time', 'place', 'address'])
export function openFacts(content, family, design) {
  const words = `${design.words}\n${design.known ?? ''}`
  return textsIn(content, family).filter(({ part, text }) => FACTS.has(part) && !isSure(text, words) && !isNews(text, words)).map(({ part, text }, i) => ({ n: i + 1, key: part, part, text }))
}

/** answer: { facts: [{ n, from, of }] } or null. The words it was read from stand in the request, or the answer counts for nothing. */
export function readFacts(answer, facts, design) {
  const by = new Map((Array.isArray(answer?.facts) ? answer.facts : []).map((one) => [Number(one?.n), one])), said = plain(`${design.words}\n${design.known ?? ''}`)
  const read = facts.map((fact) => { const one = by.get(fact.n), from = plain(one?.from).replace(/^[.,;: ]+|[.,;: ]+$/g, ''); return { ...fact, from: String(one?.from ?? ''), of: from.length > 2 && said.includes(from) && ['page', 'other'].includes(one.of) ? one.of : 'open' } })
  return { other: read.filter(({ of }) => of === 'other'), open: read.filter(({ of }) => of === 'open') }
}
