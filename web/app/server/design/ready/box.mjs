// The box beside a newsletter's main story answers when, where, what it costs, what to bring and whom to ask, each in a few words. A
// fact stands under one of these only when its own words say that it is one: "The gate is next to the bakery" is no answer to
// "Where", and "volunteers" none to "For". What is no such answer is told as a sentence, and what is asked of the reader (helpers,
// volunteers, an answer by a day) has a place of its own, `ask`. Nothing is lost and nothing is added. Pure.
//
//   labelOf(value, about, design)   the label a fact may stand under, or null when it is a sentence
//   wants(text)                     whether it asks something of the reader
//   told(text, lang)                a clause of theirs as a sentence
//   sorted(content, { design })     a newsletter's facts, its ask and its sentences, each where it belongs
import { exactIn } from '../../exec/design-words.mjs'
import { monthsIn, weekdaysIn } from '../given.mjs'
import { tokensOf } from '../words.mjs'
import { sentencesOf } from './claims.mjs'
import { plain } from './kinds.mjs'

const words = (text) => String(text ?? '').trim().split(/\s+/)
// what makes a sentence of some words, in the five languages
const VERB = /(?<!\p{L})(?:is|are|was|were|am|be|been|has|have|had|will|can|could|must|should|need|needs|moves?|moved|opens?|opened|closes?|closed|starts?|started|begins?|got|won|lost|made|found|raised|served|changes?|welcomes?|joins?|joined|gets?|goes|comes|es|son|esta|estan|fue|hay|tiene|abre|cierra|empieza|sao|foi|tem|fica|est|sont|etait|ont|ouvre|commence|ist|sind|war|hat|haben|wird|beginnt|findet)(?!\p{L})/u
const HOUR = /\d{1,2}(?::\d\d)? ?(?:[ap]\.?m\b|uhr|h\b|o'clock)|\d{1,2}:\d\d|(?<!\p{L})(?:noon|midnight|mediodia|meio-dia|midi|mittags?)(?!\p{L})|\d{1,2}(?::\d\d)? ?(?:to|until|till|-|–|a|as|bis|à) ?\d{1,2}(?::\d\d)?/u, SPELL = /(?<!\p{L})(?:mornings?|afternoons?|evenings?|nights?|weekends?|weekdays?|daily|every day|fin de semana|fines de semana|week-end|wochenende)(?!\p{L})/u
const PLACE = /(?<!\p{L})(?:hall|park|library|gym|school|church|chapel|center|centre|room|theat(?:er|re)|cafe|club|lodge|field|garden|gardens|beach|lake|office|museum|house|barn|pavilion|kitchen|yard|lot|field|court|pool|station|salon|biblioteca|escuela|iglesia|parque|salon de actos|escola|igreja|praca|plaza|ecole|eglise|mairie|salle|schule|kirche|halle|turnhalle|gemeindehaus|garten)(?!\p{L})/u
const BEFORE = '(?:at|in|on|by|near|inside|outside|behind|from|to|into|en|junto a|frente a|no|na|em|au|aux|a|chez|dans|im|in der|am|bei|an der|auf dem)(?: (?:the|our|my|el|la|los|las|nuestr[oa]|o|os|as|nossa|nosso|le|les|l|notre|der|die|das|dem|den|unser\\w*))?'
const ASKED = /(?<!\p{L})(?:ask(?: for)?|call|text|write|e-?mail|contact|see|pregunta por|llama|escribe|fale com|ligue|contactez|appelez|fragt?|ruft?)(?!\p{L})/u, FOR_WHOM = /\d|(?<!\p{L})(?:ages?|grades?|beginners?|kids|children|adults|teens|seniors|families|students|parents|members|ninos|familias|adultos|criancas|enfants|familles|kinder|erwachsene|familien|anfanger)(?!\p{L})/u
const NEEDS = /^(?:(?:and|also|but) )?(?:(?:we|they|we're|i|the \p{L}+) )?(?:still |really |also )?(?:are )?(?:needs?|needed|looking for|in need of|wanted|want|seeking|necesitamos|se necesitan?|buscamos|precisamos|procuramos|(?:nous )?(?:avons besoin|cherchons)|(?:wir )?(?:brauchen|suchen))(?!\p{L})|(?<!\p{L})(?:needed|wanted|please|por favor|s'il vous plait|bitte)(?!\p{L})|^(?:volunteers?|drivers?|helpers?|donations?)(?!\p{L})/u
export const wants = (text) => NEEDS.test(plain(text))
// "our rowing club" is said to us: whose page it is, and no fact of it
export const WHOSE = /^(?:my|our|mis?|nuestr[oa]s?|meus?|minhas?|noss[oa]s?|mon|ma|mes|notre|nos|meine?[mnrs]?|unsere?[mnrs]?)\s/iu

export function labelOf(value, about, design) {
  const own = plain(value), said = plain(`${design.words}\n${design.known ?? ''}`), short = words(value).length <= 9 && !VERB.test(own), contact = exactIn(String(value)).found.some(({ kind }) => kind !== 'price')
  if (contact && words(value).length <= 9) return 'ask'
  // ("Volunteers" under "Sign up", when they said where to: complete.mjs sets it beside them)
  if (about === 'join' && words(value).length <= 3 && !VERB.test(own) && exactIn(design.words).found.some(({ kind }) => kind !== 'price')) return 'join'
  if (!short || WHOSE.test(value)) return null
  const day = weekdaysIn(value).size > 0 || monthsIn(value).size > 0, first = tokensOf(value)[0] ?? '', follows = (lead) => new RegExp(`(?<!\\p{L})(?:${lead})[^.;!?\\n]{0,40}?${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(said)
  if (about === 'price' ? /\d|free|gratis|gratuit|kostenlos/.test(own) : /[$€£]\s?\d|\d\s?(?:€|euros?|dollars?)/.test(String(value))) return 'price'
  if (about === 'bring' && follows('bring|trae[r]?|tragam?|apportez|bringt|mitbringen')) return 'bring'
  if (about === 'who' && FOR_WHOM.test(own) && !wants(value)) return 'who'
  if (about === 'ask' && ASKED.test(own) && !wants(value)) return 'ask'
  if (about === 'where' && !wants(value) && (PLACE.test(own) || /^\d{1,5}[a-z]? \p{L}/u.test(own) || new RegExp(`(?<!\\p{L})${BEFORE} ${own.replace(new RegExp(`^${BEFORE} `, 'u'), '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(said))) return 'where'
  if (day || HOUR.test(own) || (about === 'when' && SPELL.test(own))) return 'when'
  return null
}

/** "need helpers for the snack stand" → "We need helpers for the snack stand." */
export function told(text, lang = 'en') {
  let one = String(text).trim().replace(/^(?:and|also|but|y|e|et|und)\s+/i, '')
  if (lang === 'en') one = one.replace(/^(?:were|we're) (?=\p{L}+ing\b|looking\b)/iu, 'we are ').replace(/^(?=need\b|are looking\b|won\b|got\b|served\b|raised\b|found\b|have\b|moved\b)/i, 'we ').replace(/^looking for\b/i, 'we are looking for').replace(/^(volunteers|drivers|helpers)$/i, 'we need $1')
  return `${one[0].toUpperCase()}${one.slice(1)}${/[.!?]$/.test(one) ? '' : '.'}`
}
const LIGHT = new Set('the are was were has had our and for with your this that from have will what when come here there them they their then than into just only more some very about before after again each every need needs looking please welcome'.split(' '))
const stems = (text) => [...new Set((plain(text).match(/[\p{L}\d]{3,}/gu) ?? []).filter((word) => !LIGHT.has(word)).map((word) => word.replace(/(?:ing|ed|es|s)$/, '')))]
const textOf = (value) => (typeof value === 'string' ? value : '')

/** content: checked, of the family `news`. lead: letters its main story may have. */
export function sorted(content, { design, lang = 'en', lead = 480, ask = 120 }) {
  const out = { ...content, lead: { ...content.lead } }, on = () => stems([out.name, out.ask, textOf(out.lead.title), textOf(out.lead.body), ...(out.stories ?? []).flatMap(({ title, body }) => [textOf(title), textOf(body)])].map(textOf).join(' '))
  const facts = []
  for (const { about, value } of content.facts ?? []) {
    if (!textOf(value)) continue
    const label = labelOf(value, about, design)
    if (label) { if (!facts.some((one) => one.about === label && plain(one.value) === plain(value))) facts.push({ about: label, value }); continue }
    const own = stems(value), there = on()
    // (whose page it is stands at its top, and what a story tells already is not told twice)
    if (WHOSE.test(value) && !VERB.test(plain(value))) continue
    if (own.length && own.every((word) => there.includes(word))) continue
    const text = told(value, lang)
    if (wants(value) && !textOf(out.ask) && text.length <= ask) { out.ask = text; continue }
    const body = textOf(out.lead.body)
    if (!body || body.length + text.length < lead) out.lead.body = body ? `${body} ${text}` : text; else out.stories = [...out.stories ?? [], { title: words(value).slice(0, 5).join(' '), body: text, thing: '' }]
  }
  out.facts = facts
  // (a sentence that has nothing in it but what the ones before it said is said twice)
  const before = new Set(), once = sentencesOf(textOf(out.lead.body)).filter((one, i) => { const own = stems(one), twice = i > 0 && !/\?/.test(one) && own.length > 0 && own.every((word) => before.has(word)); for (const word of own) before.add(word); return !twice })
  if (once.length) out.lead.body = once.join(' ')
  // (what is asked stands in its own place, and not in the story as well)
  const wanted = stems(textOf(out.ask)), rest = sentencesOf(textOf(out.lead.body))
  if (wanted.length && rest.length > 1) out.lead.body = rest.filter((one) => { const said = stems(one); return !(said.length && said.every((word) => wanted.includes(word)) && wanted.every((word) => said.includes(word) || word.length < 4)) }).join(' ') || out.lead.body
  return out
}
