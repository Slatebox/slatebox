// What somebody asked to keep off a page, for the two ways a design is made: from a template (ready/make.mjs) and drawn by the
// conversation's agent (exec/conversation.mjs). Which things those are: imports/api/common/design/held-back.mjs. Pure.
import { alsoHeld, heldBack, heldIn, offPage, openOn, sortOf, standsIn, unheld } from '../../imports/api/common/design/held-back.mjs'

import { offerSaid, onlyAnswers, onlySoundsBack, speaksAgainst, tookSaid } from '../../imports/api/common/design/held-question.mjs'
import { CHANGE } from '../../imports/api/common/ask-pane.mjs'
import { againSaid, answersNow, maybeBack, staysSaid } from '../../imports/api/common/design/held-asked.mjs'
export { answerNow, answersIn, offerSaid, staysSaid, tookSaid, unsureSaid } from '../../imports/api/common/design/held-asked.mjs'

/** All they wrote to us, the request last, as they wrote it. */
export function toldIn(design) {
  const source = design.gave?.source ?? design.gave
  return [...(source?.earlier ?? []), ...(design.heard ?? source?.turns ?? design.turns ?? [design.words])].filter((text) => typeof text === 'string')
}
/** answer: { keepOff, mayPrint } as the agent gave them, or null. before: what was kept off the page this one is made from. */
export function heldFor(design, answer = null, before = []) {
  const source = design.gave?.source ?? design.gave
  return heldBack({ messages: toldIn(design), keepOff: answer?.keepOff, mayPrint: answer?.mayPrint, before, answers: design.answers, beside: [source?.files, source?.told, source?.site, ...(source?.slate ?? []).map(({ text }) => text)].filter(Boolean) })
}
/** The design as its page owes it to them: without what they keep off. (The agent goes on reading all of it.) */
export function unheldIn(design, held) {
  if (!held) return design
  const list = (texts) => texts?.map((text) => unheld(text, held)).filter(Boolean), words = unheld(design.words, held), turns = list(design.turns)
  // (nothing else said: a change of a page that stands there)
  return { ...design, ...(words && { words }), ...(turns?.length && { turns }), ...(design.apart && { apart: list(design.apart) }), ...(design.its && { its: list(design.its) }), ...(design.over && { over: list(design.over) }) }
}
/** What is named as left off, without what they wanted off: that is said in a line of its own. */
export const leftBeside = (list, held) => (held ? [...new Set(list.map((text) => unheld(text, held)).filter((text) => /\p{L}{2}|\d/u.test(text)))] : list)

const HELD = {
  en: (list) => `Kept off the page, as you asked: ${list}.`, es: (list) => `No está en la página, como pediste: ${list}.`, pt: (list) => `Fora da página, como você pediu: ${list}.`,
  fr: (list) => `Laissé hors de la page, comme demandé : ${list}.`, de: (list) => `Wie gewünscht nicht auf der Seite: ${list}.`,
}
/**
 * What stands on a page though a sentence of theirs may ask to keep it off, and nobody named it: the agent is asked about that very value, and its answer
 * counts. texts: what the page says. from: the first message whose wishes are open. ask(open): the answers, each 'yes', 'no' or null, or null when none
 * came. Without an answer it stays where it is, and the reply asks them (unsureSaid). Nothing is asked where no such value and no such sentence is.
 * → { held, off: [{ value, sort }] what has to leave the page, unsure: [the values that stay with nobody to say so] }
 */
export async function mayStand({ texts, messages, held, ask, from = 0 }) {
  // (an answer about one value is no wish about another: "please don't take it off", "put it back")
  // (nor were their earlier answers. A preview changed further brings all they said along in one message, a line each)
  const now = held?.stays ?? [], maybe = held?.maybe ?? []
  const answers = new Set((held?.answered ?? []).filter(({ value, said }) => onlyAnswers(said, [value]) || onlySoundsBack(said, [value]) || (maybe.includes(value) && !speaksAgainst(said))).flatMap(({ said }) => said.split('\n')).map((line) => line.trim()).filter(Boolean))
  const told = answers.size ? messages.map((text) => String(text ?? '').split('\n').map((line) => (answers.has(line.replace(CHANGE.trim(), '').trim()) ? '' : line)).join('\n')) : messages
  const left = (openOn({ texts, messages: told, held, from }) ?? []).filter(({ value }) => !now.includes(value)), open = left.length ? left : null
  // (asked before and not answered: the question stays)
  const still = (done = []) => (held?.asked ?? []).filter((value) => standsIn({ value, sort: sortOf(value) }, texts.join('\n')) && !done.includes(value))
  if (!open) return { held, off: [], unsure: still() }
  let said = await ask({ values: open, messages })
  // (asked once more about what it left open; what nobody can say stays, and the reply asks them)
  if (!open.every((_, i) => said?.[i])) { const again = await ask({ values: open, messages }); said = open.map((_, i) => said?.[i] ?? again?.[i] ?? null) }
  const off = open.filter((_, i) => said[i] === 'no'), unsure = open.filter((_, i) => !said[i]).map(({ value }) => value)
  return { held: alsoHeld(held, off), off, unsure: [...new Set([...unsure, ...still(open.filter((_, i) => said[i]).map(({ value }) => value))])] }
}
/** What was kept off, for the reply. on: what this page is made of; what was held back for something else is not brought up. page: what it says: nothing that stands there is said to be off. shown: all it says, where page is only what still has some of it. */
export function heldSaid(held, lang, { on = '', taken = [], page = '', shown = page } = {}) {
  // (what this message took off is said with the way back)
  const took = held?.took ?? [], now = tookSaid(took.filter((value) => !(page && standsIn({ value, sort: sortOf(value) }, page))), lang)
  const values = [...(held?.values ?? []).filter((one) => standsIn(one, on)).map(({ value }) => value), ...taken].filter((value) => !took.includes(value) && !held?.maybe?.includes(value)).filter((value, i, all) => all.indexOf(value) === i && !(page && (held?.values ?? []).some((one) => one.value === value && standsIn(one, page))))
  const there = (list) => (list ?? []).filter((value) => standsIn({ value, sort: sortOf(value) }, shown)), backs = there(held?.backs)
  return [now, againSaid(backs, lang), staysSaid(there(held?.stays).filter((value) => !backs.includes(value)), lang), values.length ? (HELD[lang] ?? HELD.en)(values.slice(0, 4).map((value) => `“${value}”`).join(', ')) : '',
    // (never "as you asked" to somebody who may have asked for the opposite)
    // (nor silence, where it was plainly asked for and whoever wrote the page left it out)
    offerSaid([...(held?.maybe ?? []), ...(held?.backs ?? [])].filter((value) => !standsIn({ value, sort: sortOf(value) }, shown)), lang)].filter(Boolean).join(' ')
}
const NOT_THERE = {
  en: (list, more) => `Not on the page: ${list}. Tell me if you want ${more ? 'them' : 'it'} there.`, es: (list, more) => `No está en la página: ${list}. Dime si ${more ? 'los' : 'lo'} quieres ahí.`, pt: (list, more) => `Não está na página: ${list}. Diga se quer ${more ? 'que apareçam' : 'que apareça'}.`,
  fr: (list) => `Pas sur la page : ${list}. Dites-moi s’il le faut.`, de: (list) => `Nicht auf der Seite: ${list}. Sag mir, wenn es drauf soll.`,
}
/** What somebody may want off and whoever wrote the page left out without a word: it was never on it, so no question was asked. on: what the page is made of. */
export const leftOutQuietly = ({ on, messages, held }) => (openOn({ texts: [on], messages, held }) ?? []).filter((one) => !(held?.values ?? []).some(({ value }) => standsIn(one, value) || value === one.value))
/** ... and the line that says so, never about something the page has, in whatever lines it stands there. */
export function notThereSaid(values, lang, page) {
  const parts = (text) => String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [], there = new Set(parts(page)), off = values.filter(({ value }) => !parts(value).every((part) => there.has(part)))
  return off.length ? (NOT_THERE[lang] ?? NOT_THERE.en)(off.slice(0, 4).map(({ value }) => `“${value}”`).join(', '), off.length > 1) : ''
}
/** What the newest message says of the values that were asked about: { off, open }, for whoever changes the page. stands: what the agent read as wanted there. */
export function answeredNow(history, message, stands = []) {
  const mine = answersNow(history, message), of = (may) => [...new Set(mine.filter((one) => one.may === may && !(one.back && may === 'open')).map(({ value }) => value))].filter((value) => !stands.includes(value))
  return { off: of('yes').filter((value) => mine.some((one) => one.value === value && one.may === 'yes' && !one.back)), open: of('open'), maybe: maybeBack(history, message) }
}
/** A drawing's writes without it. → { writes, taken: [what stood there], stays: [the texts that have it still] } */
export function offWrites(writes, shareId, held, known) {
  const taken = new Set(), stays = [], walk = (value, key) => {
    if (typeof value === 'string') { if (!['text', 'texts'].includes(key)) return value; const had = heldIn(value, held, known); if (!had.length) return value; const left = offPage(value, held, known); if (heldIn(left, held, known).length) stays.push(left); for (const { value: one } of had) taken.add(one); return left }
    if (Array.isArray(value)) return value.map((item) => walk(item, key === 'texts' ? key : null))
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, item]) => [name, walk(item, name)])) : value
  }
  const out = held ? writes.map((write) => (write?.method !== 'slates.applyOperations' || write.input?.shareId !== shareId ? write : {
    ...write,
    ...(Array.isArray(write.input?.plan?.operations) && { input: { ...write.input, plan: { ...write.input.plan, operations: walk(write.input.plan.operations, null) } } }),
    ...(Array.isArray(write.body?.operations) && { body: { ...write.body, operations: walk(write.body.operations, null) } }),
  })) : writes
  return { writes: taken.size ? out : writes, taken: [...taken], stays }
}
