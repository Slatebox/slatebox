// What somebody answers to "Take it off or leave it on?" (held-question.mjs). A press decides. In typed words the value stays only when they
// clearly say so ("leave it on", "please don't take it off"); a yes, a no, or anything else about it takes it off, and the reply says that it did and
// how it comes back. So the one mistake there can be is told. Words about something else change nothing, and the question stays open. Pure.
import { speaksOfIt, sortOf, sortsIn, standsIn } from './held-back.mjs'
import { CHANGE } from '../ask-pane.mjs'
import { INSTEAD, againIn, askedIn, beginsAnswer, clausesIn, fineSo, namesAnother, namesIt, offeredIn, onlyAnswers, onlyBegins, oneOfSome, onlySoundsBack, plainlyIn, pressedIn, putsBack, questionSaid, soundsBack, speaksAgainst, staysIn, tookIn } from './held-question.mjs'

export { againSaid, askedIn, offerSaid, staysSaid, tookSaid } from './held-question.mjs'
/** What stands there though it may not be wanted, because nobody could say: they are asked. page: what the finished page says. */
export const unsureSaid = (values, lang, page = null) => questionSaid(page === null ? values : values.filter((value) => standsIn({ value, sort: sortOf(value) }, page)), lang)

// ("write that there is no parking": words for the page, not about what stands there)
const FOR_PAGE = /^(?:(?:please|bitte|por favor|and|can you|could you) )*(?:write|say|add|mention|print|call it|name it|schreib\p{L}*|escribe|pon|añade|écris|ajoute|escreve|escreva|adiciona)(?!\p{L})/iu
// ("that is only for you", "nobody needs it")
const WHOSE = /(?<!\p{L})(?:only|just|between us|nobody|no one|nur|bloß|niemand\p{L}*|unter uns|solo|sólo|nadie|entre nosotros|juste|seulement|personne|entre nous|só|apenas|somente|ninguém|entre nós|no)(?!\p{L})/iu
// ("nobody should have it", "nur für euch", "the number has to go": never read as "it stays", whatever an agent makes of it)
const NOBODY = /(?<!\p{L})(?:nobody|no one|niemand\p{L}*|nadie|personne|ninguém|between us|unter uns|entre nosotros|entre nous|entre nós|(?:only|just|nur|bloß|solo|sólo|juste|seulement|só|apenas|somente) (?:for|für|para|pour|pra)|(?:has|have|needs?) to go|(?:must|should|can) go)(?!\p{L})/iu
/**
 * What typed words say about one value that was asked about: 'no' (it stays), 'yes' (it goes) or 'open' (they are about something else, or nobody can
 * tell). fresh: they were asked nothing else since; more: that reply asked something else besides; several: it asked about more than this value.
 */
function readOf(text, value, { fresh, more, several }) {
  const one = { value, sort: sortOf(value) }, parts = clausesIn(text), plain = parts.map((part) => plainlyIn(part, value))
  if (plain.includes('yes')) return 'yes'
  if (plain.includes('no')) return parts.some((part, i) => !plain[i] && !namesAnother(part, value) && speaksAgainst(part) && speaksOfIt(part)) ? 'yes' : 'no'
  // ("yes, the number", with an email asked about too: that one is still to be answered)
  const sorts = sortsIn(text)
  if (several && !standsIn(one, text) && ((sorts.length && !sorts.includes(one.sort)) || namesAnother(text, value))) return 'open'
  if (parts.some((part) => !FOR_PAGE.test(part) && (speaksAgainst(part) || WHOSE.test(part)) && speaksOfIt(part)) || (standsIn(one, text) && speaksAgainst(text))) return 'yes'
  return fresh && beginsAnswer(text) && !(more && (text.match(/[\p{L}\p{N}]+/gu) ?? []).length > 2) ? 'yes' : 'open'
}
/** What was said now, of a page that is made again from all that was said (ask-pane.mjs wholeOf). */
export const newestIn = (said) => String(said ?? '').split(CHANGE).at(-1).trim()
/**
 * Every answer of a talk, oldest first, the newest message last: [{ value, may, said, press, back, clear, lang }]. may: 'yes' take it off, 'no' it
 * stays, 'open' as above. back: it was off and comes back. fine: they say it is good so. ask: they may want it again. sure: they say that it stays and nothing else, so an agent that reads them otherwise is wrong. clear: nothing in the words speaks against it, so an agent that reads that it stays is
 * right. history: the turns before it, { message, reply }.
 */
export function answersIn(history, message) {
  const turns = [...(history ?? []), { message }], asked = new Map(), gone = new Map(), out = []
  turns.forEach(({ message: said, reply: then }, i) => {
    const reply = turns[i - 1]?.reply, now = askedIn(reply), took = tookIn(reply) ?? offeredIn(reply), text = newestIn(said), press = pressedIn(text), again = againIn(then)
    for (const value of now?.values ?? []) asked.set(value, now.lang)
    for (const value of took?.values ?? []) { asked.delete(value); gone.set(value, took.lang) }
    const say = (value, may, lang, more = {}) => { out.push({ value, may, said: text, lang, clear: !speaksAgainst(text) && !NOBODY.test(text), ...(may === 'no' && onlyAnswers(text, [value]) && { sure: true }), ...more }); if (may === 'yes' || may === 'no') asked.delete(value); if (may === 'yes') gone.set(value, lang); if (may === 'no') gone.delete(value) }
    // (one step back in the page: what the reply says is so)
    if (again) { for (const value of again.values) say(value, 'no', again.lang, { press: true, back: true }); return }
    if (press) { for (const value of press.values) say(value, press.may === 'yes' ? 'yes' : 'no', press.lang, { press: true, ...((press.may === 'back' || gone.has(value)) && { back: true }) }); return }
    // (what was made of it is what that reply says, by whomever it was read so: the next message starts from there)
    const settled = new Set()
    for (const [done, may] of [[tookIn(then), 'yes'], [staysIn(then), 'no']]) for (const value of done?.values ?? []) if (asked.has(value)) { say(value, may, done.lang, { press: true }); settled.add(value) }
    for (const [value, lang] of [...gone].filter(([value]) => !settled.has(value))) {
      // (three ways: all they say is to put it back, and it is; it sounds like that, and they are asked; all else, it stays off. Later on "it" alone may be anything)
      const fresh = took?.values.includes(value), wants = putsBack(text, value), names = namesIt(text, value)
      if (wants && (fresh || names) && !oneOfSome(text, value, [...gone.keys()])) say(value, 'no', lang, { back: true })
      else say(value, 'open', lang, { back: true, ...(fineSo(text, [value]) ? { fine: true } : (wants || soundsBack(text, value) || (names && !speaksAgainst(text) && !NOBODY.test(text) && !INSTEAD.test(text))) && { ask: true, ...((fresh || names) && onlySoundsBack(text, [value]) && { alone: true }) }) })
    }
    const more = (String(reply ?? '').replace(/“[^“”]*”/g, '').match(/[?？]/g) ?? []).length > 1
    for (const [value, lang] of [...asked]) say(value, readOf(text, value, { more, several: now?.values.length > 1, fresh: Boolean(now?.values.includes(value)) || !/[?？]["”’)]*\s*$/.test(String(reply ?? '')) }), lang)
  })
  return out
}
/** What the newest message answers. */
export const answersNow = (history, message) => answersIn(history, message).slice(answersIn((history ?? []).slice(0, -1), history?.at(-1)?.message ?? '').length)
/** What the newest message's own words ask to have back, or may ask for: what of it is not on the page then is asked about. */
export const maybeBack = (history, message) => [...new Set(answersNow(history, message).filter(({ ask, back, may }) => back && (may === 'no' || (ask && may === 'open'))).map(({ value }) => value))]
/** The newest message's answers, when it is an answer and nothing else, so that no agent has to read it: { may, values, lang } or null. may 'ask': they are asked whether it is to come back. */
export function answerNow(history, message) {
  const text = String(message ?? '').trim(), mine = text.includes(CHANGE) ? [] : answersNow(history, text)
  // (what is put back has to be written again: that is for who makes the page)
  // (it sounds like that and is about nothing else: they are asked)
  const alone = mine.filter((one) => one.alone)
  if (alone.length && mine.every((one) => one.back)) return { may: 'ask', values: alone.map(({ value }) => value), lang: alone[0].lang }
  if (!mine.length || mine.some(({ back, press, may }) => back && !(press && may === 'yes'))) return null
  const [{ lang }] = mine, values = mine.map(({ value }) => value), only = mine[0].press || onlyBegins(text) || clausesIn(text).every((part) => onlyBegins(part) || values.every((value) => plainlyIn(part, value)))
  if (!only) return null
  return mine.every(({ may }) => may === 'no') ? { may: 'no', values, lang } : mine.every(({ may }) => may === 'yes') ? { may: 'yes', values, lang } : null
}
