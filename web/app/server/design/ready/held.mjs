// The last look at a page's words before anybody sees it, by code alone. First what can be put right here: a choice of two dishes
// written as two, a day that is an end and reads as a beginning, a certificate named for a number, a question nobody asked under
// thanks or a closed door, accents a phone left off. Then what the page still owes: a number, a day, a phone, an address or a
// name of theirs that stands nowhere on it. A page that owes one is not shown (make.mjs), and the request is made the usual way.
//
//   heldTo(content, family, ctx)  the content with that put right
//   owedOn(texts, design)         what of theirs is missing on a finished page: [said]
//   unreadable(built, about)      why its letters or its empty half make it no page to give, or null
import { leftOut, put, textsIn } from './guard.mjs'
import { headingFor } from './award.mjs'
import { plain } from './kinds.mjs'

const textOf = (value) => (typeof value === 'string' ? value.trim() : '')
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ---- a choice ------------------------------------------------------------------------------------------------------------------------

const OR = '(?:or|o|u|ou|oder)'
/** "lentejas o ensalada" is one course to choose, not two dishes. */
function choices(sections, words) {
  const said = plain(words)
  return sections.map((section) => {
    const items = []
    for (const item of section.items ?? []) {
      const last = items.at(-1), [a, b] = [textOf(last?.name), textOf(item?.name)]
      const link = a && b && !last.more && !item.more && (!textOf(last.price) || textOf(last.price) === textOf(item.price) || !textOf(item.price)) && new RegExp(`(?<![\\p{L}\\d])${escaped(plain(a))} (${OR}) ${escaped(plain(b))}(?![\\p{L}\\d])`, 'u').exec(said)?.[1]
      if (link && a.length + b.length < 40) items[items.length - 1] = { ...last, name: `${a} ${link} ${/^\p{Lu}\p{Ll}/u.test(b) && !words.includes(b) ? b[0].toLowerCase() + b.slice(1) : b}` }
      else items.push(item)
    }
    return { ...section, items }
  })
}

// ---- a day that is an end ------------------------------------------------------------------------------------------------------------

const DAY_WORD = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|lunes|martes|miercoles|jueves|viernes|sabado|domingo|segunda|terca|quarta|quinta|sexta|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag'
const MONTH_WORD = 'jan\\w*|feb\\w*|mar\\w*|apr\\w*|may|mai|mayo|maio|jun\\w*|jul\\w*|aug\\w*|ago\\w*|sep\\w*|oct\\w*|okt\\w*|out\\w*|nov\\w*|dec\\w*|dez\\w*|dic\\w*|ene\\w*|abr\\w*|avr\\w*|fev\\w*|aout'
const ONLY_A_DAY = new RegExp(`^(?:(?:the|on|el|le|der|den|dem|am|de|do|of|${DAY_WORD}|${MONTH_WORD}|\\d{1,2}(?:st|nd|rd|th|er|o)?|20\\d\\d) ?)+$`)
const END = `(until|till|til|through|by|hasta|ate|jusqu ?au|jusqu a|bis zum|bis)(?: (?:el|the|o|le|den|dem|dia))?`
const AS_SAID = { until: 'Until', till: 'Until', til: 'Until', through: 'Through', by: 'By', hasta: 'Hasta el', ate: 'Até', 'jusqu au': 'Jusqu’au', jusquau: 'Jusqu’au', 'jusqu a': 'Jusqu’à', 'bis zum': 'Bis zum', bis: 'Bis' }
/** "January 7" by itself, where they said "until Thursday January 7": the day a thing ends reads as the day it is. */
function untilSaid(text, words) {
  const flat = (said) => plain(said).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim(), own = flat(text)
  if (!own || !/\d/.test(own) || !ONLY_A_DAY.test(own)) return null
  const found = new RegExp(`(?<![\\p{L}\\d])${END}(?: (?:${DAY_WORD}))? ${escaped(own)}(?![\\p{L}\\d])`, 'u').exec(flat(words))
  return found ? `${AS_SAID[found[1]] ?? found[1]} ${/^(?:the|el|le|den|dem) /.test(own) ? text.trim().replace(/^\S+ /, '') : text.trim()}` : null
}

// ---- a question nobody asked ---------------------------------------------------------------------------------------------------------

const NO_QUESTION = /\b(?:thank(?:s|ing)?|closed|closing|closure|lost|missing|cancell?ed|postponed|sorry|gracias|agradec\w+|cerrad[oa]s?|perdid[oa]|suspendid[oa]|obrigad[oa]s?|fechad[oa]|merci|remerci\w+|ferm[eé]e?s?|perdue?|annul[eé]e?|danke\w*|bedanken|geschlossen|vermisst|abgesagt|verloren)\b/

// ---- accents -------------------------------------------------------------------------------------------------------------------------

// words that are never written without, whatever stands beside them; a word that may be another one is not here
const ACCENTS = {
  es: 'jamón menú día días café cafés móvil teléfono sábado sábados miércoles música próximo próxima próximos último última público página páginas años cumpleaños niño niños niña niñas mañana mañanas español española también fútbol médico número números árbol jardín corazón salón limón melón camión balón así aquí allí después además autobús inglés francés sofá bebé champiñón piña montaña baño otoño pequeño pequeña pequeños tamaño compañía jabón ratón colchón sillón turrón roscón dominó rápido fácil difícil céntimos básico económico gratuíto artesanía panadería peluquería cafetería librería frutería lavandería carnicería sesión inscripción atención dirección educación',
  pt: 'não você vocês café sábado sábados terça almoço preço preços crianças criança música próximo próxima próximos também inglês português promoção inscrição educação atenção direção pão pães feijão limão verão São avó número amanhã páscoa cardápio horário',
  fr: 'école écoles fête fêtes crème entrée théâtre février août décembre café réduit réservé soirée soirées année première gâteau gâteaux musée numéro téléphone élève élèves été bébé vélo vélos médecin poésie bibliothèque pâtisserie dîner déjeuner goûter',
}
const BARE = Object.fromEntries(Object.entries(ACCENTS).map(([lang, words]) => [lang, new Map(words.split(' ').map((word) => [word.normalize('NFKD').replace(/\p{M}/gu, ''), word]))]))
const ENDS = { es: [[/([cs])ion$/, '$1ión']], pt: [[/cao$/, 'ção'], [/coes$/, 'ções']] }
const ACCENT = /[áéíóúàèùâêîôûãõçñüïë]/i
/** The accents a phone left off, where they typed none at all; a word they wrote with a capital is a name and stays as it is. */
function accented(text, lang, words) {
  const own = BARE[lang]
  if (!own || ACCENT.test(words)) return text
  return text.replace(/(?<![\p{L}\p{M}\d@./#_-])\p{L}{3,}(?![\p{L}\p{M}\d@/_-]|\.\p{L})/gu, (word) => {
    const low = word.toLowerCase(), typed = words.includes(low), next = own.get(low) ?? ENDS[lang]?.reduce((now, [form, to]) => now ?? (form.test(low) ? low.replace(form, to) : null), null)
    if (!next || next === low || !typed) return word
    return word === word.toUpperCase() ? next.toUpperCase() : word[0] === low[0] ? next : next[0].toUpperCase() + next.slice(1)
  })
}

// ---- the content ---------------------------------------------------------------------------------------------------------------------

/** ctx: { design, lang, keep: texts that stay letter for letter } */
export function heldTo(content, family, { design, lang = 'en', keep = new Set() }) {
  if (design.only) return content
  const out = structuredClone(content), words = String(design.words ?? ''), stays = (text) => keep.has(text) || (design.quoted ?? []).some((one) => String(one?.said ?? one).includes(text))
  if (family === 'list' && Array.isArray(out.sections)) out.sections = choices(out.sections, words)
  if (family === 'certificate' && /\d/.test(textOf(out.title)) && !stays(out.title)) {
    // "Certificate of 40 Years": what it is for is the line under the name
    const count = /\d[\d.,]* \p{L}+/u.exec(out.title)?.[0]
    out.title = headingFor(words, lang)
    if (count && !textsIn(out, family).some(({ text }) => plain(text).includes(plain(count)))) out.why = textOf(out.why) ? `${count}, ${out.why}` : count
  }
  if (['post', 'event'].includes(family) && !words.includes('?') && NO_QUESTION.test(plain(words))) for (const part of ['line', 'act']) if (/\?["”’)]*$/.test(textOf(out[part])) && !stays(out[part])) delete out[part]
  for (const { part, text } of textsIn(out, family)) {
    if (stays(text)) continue
    const own = /(?:^|\.)(?:value|day)$/.test(part) ? untilSaid(text, words) ?? text : text, next = accented(own, lang, words)
    if (next !== text) put(out, part, next)
  }
  return out
}

// ---- the page ------------------------------------------------------------------------------------------------------------------------

/**
 * What of theirs stands nowhere on a finished page and refuses it: numbers, prices, days, hours, phones, addresses. A turn of phrase may go, and
 * a name never refuses a page ("Thanks, Mom said it has to be green"): the reply names it. texts: what stands on it.
 * unheld: takes out what they want kept off it. apart: what was set aside on purpose and is told in the reply (taken back, of another matter, asked about).
 */
export const owedOn = (texts, design, unheld = (list) => list, apart = []) => {
  const aside = apart.map((text) => plain(text)).filter(Boolean)
  return unheld(leftOut(texts, design).filter(({ why }) => why !== 'something they said' && why !== 'a name of theirs').map(({ said }) => said)).filter((said) => !aside.some((text) => text.includes(plain(said))))
}

/** The least height of letters: read in the hand at 9 points, on a phone as wide as 390 points at 10, and from across a room, where they asked for that or it is a sign, at 16. */
const HAND = 12, PHONE = 10 / 390, SCREEN = 20 / 1920, WALL = 21
// (a cover, a card and a certificate are mostly quiet paper)
const AIRY = new Set(['cover', 'card', 'business', 'certificate'])
/** How many times the letters of a list may grow, the largest first. */
export const BIGGER = [1.9, 1.7, 1.5, 1.35, 1.2, 1.1, 1]
// (a list for people who asked for large letters)
const HUGE = [2.8, 2.5, 2.2]
const within = (list) => Math.max(...list) - Math.min(...list) < 0.6
/** Whether a list set larger still looks right: every price one size and every name, a price not much smaller than what it is of, no name broken that was whole, room between a line and the next, and between a name and its price. first: the same at its own size. */
function looksRight(made, first, oneprice, larger = 1.4) {
  const own = new Map(first.pages.flatMap(({ notes }) => notes.map((note) => [note.id, note.size]))), whole = new Map(first.pages.flatMap(({ notes }) => notes.map((note) => [note.id, note.rows?.length ?? 1])))
  return made.pages.every(({ notes }) => {
    const of = (end) => notes.filter((note) => note.words && end.test(note.id)), names = of(/_name$/), prices = of(/_price$/)
    if (names.some((note) => (note.rows?.length ?? 1) > whole.get(note.id)) || (names.length && !within(names.map(({ size }) => size))) || (prices.length && !within(prices.map(({ size }) => size)) && within(first.pages.flatMap((page) => page.notes.filter((note) => note.words && /_price$/.test(note.id)).map(({ size }) => size)))) || [...names, ...prices].some((note) => note.size < own.get(note.id) - 0.6) || (prices.length && Math.max(...prices.map(({ size }) => size)) < Math.min(...names.map(({ size }) => size)) * 0.8)) return false
    // (a heading stands nearer to its own list than to the one over it)
    const heads = notes.filter((note) => note.words && /^(?:section|s)\d+$/.test(note.id))
    if (heads.some((head) => {
      // (a heading in the middle of the page has its dishes at the left and its prices at the right: the width of its list counts, not its own)
      const number = head.id.match(/\d+$/)[0], items = notes.filter((note) => note.words && new RegExp(`^(?:item|s)${number}_`).test(note.id)), all = [head, ...items].map(({ ink }) => ink), left = Math.min(...all.map(({ x }) => x)), end = Math.max(...all.map(({ x, w }) => x + w), left + 200)
      const over = notes.filter((note) => note.words && note !== head && !items.includes(note) && note.ink.x < end && note.ink.x + note.ink.w > left && note.ink.y + note.ink.h <= head.ink.y + 1).sort((a, b) => b.ink.y + b.ink.h - a.ink.y - a.ink.h)[0], under = items.filter(({ ink }) => ink.y >= head.ink.y + head.ink.h - 1)
      if (!over || !under.length) return false
      return head.ink.y - over.ink.y - over.ink.h < (Math.min(...under.map(({ ink }) => ink.y)) - head.ink.y - head.ink.h) * (/^(?:item\d+|s\d+)_/.test(over.id) ? 1.5 : 1)
    })) return false
    // (whose list it is stays the largest on it)
    const host = notes.find((note) => note.id === 'host'), before = own.get('host') / Math.max(...first.pages.flatMap((page) => page.notes.filter((note) => note.words && /_name$/.test(note.id)).map(({ size }) => size)))
    if (host && names.length && host.size < Math.max(...names.map(({ size }) => size)) * Math.min(larger, before)) return false
    // (one price for all of it is no smaller than a dish)
    const line = notes.find((note) => note.id === 'line'), small = Math.max(...names.map(({ size }) => size))
    if (oneprice && line && names.length && line.size < small * 0.98) return false
    // (and under a line from side to side a name does not fill it from end to end, nor the page where there is none)
    const under = notes.some(({ id }) => /^section\d+_line$/.test(id))
    if (heads.length && names.some((name) => (name.rows?.length ?? 1) < 2 && name.ink.w > (under ? name.w * 0.86 : made.page.width * 0.78))) return false
    const rows = names.map((name) => { const id = name.id.replace(/_name$/, ''), own = notes.filter((note) => note.words && note.id.startsWith(`${id}_`)); return { name, price: prices.find((note) => note.id === `${id}_price`), top: Math.min(...own.map(({ ink }) => ink.y)), end: Math.max(...own.map(({ ink }) => ink.y + ink.h)) } })
    return rows.every(({ name, price, top }) => {
      const above = rows.filter((other) => other.end <= top + 1 && Math.abs(other.name.ink.x - name.ink.x) < name.ink.w).map(({ end }) => end), beside = price && price.ink.y < name.ink.y + name.ink.h * 0.8 && price.ink.x > name.ink.x
      return (!above.length || top - Math.max(...above) >= name.size * 0.5) && (!beside || price.ink.x - name.ink.x - name.ink.w >= name.size * 1.1)
    })
  })
}
const sizeOf = (made, end = /_name$/) => Math.min(...made.pages.flatMap(({ notes }) => notes.filter((note) => note.words && end.test(note.id)).map(({ size }) => size)))
/** How much is amiss on one that does not look right: a dish larger than the name over them, names of several sizes, a name in more lines than before. */
const amiss = (made, first) => {
  const whole = new Map(first.pages.flatMap(({ notes }) => notes.map((note) => [note.id, note.rows?.length ?? 1])))
  return made.pages.reduce((sum, { notes }) => {
    const names = notes.filter((note) => note.words && /_name$/.test(note.id)), host = notes.find((note) => note.id === 'host')
    return sum + (names.length ? (host && host.size < Math.max(...names.map(({ size }) => size)) * 1.05 ? 4 : 0) + (within(names.map(({ size }) => size)) ? 0 : 2) + (names.some((note) => (note.rows?.length ?? 1) > whole.get(note.id)) ? 1 : 0) : 0)
  }, 0)
}
/**
 * laid: (times, prices) → a filled list, no price larger than prices. asked: they want large letters, so what looks better is chosen only
 * among sizes near the largest there is room for. usual: the same list arranged as without that wish; who asks for large letters never gets
 * smaller ones than without asking. was: the sizes of the names on the page that is changed; with as many of them as before they stay as large
 * as they are, when there is room (a new price makes the page neither smaller nor larger). Nothing ends smaller than at the list's own size.
 */
export function largest(laid, { asked = false, oneprice = false, list = false, usual = null, was = null } = {}) {
  const priced = (made) => made.pages.flatMap(({ notes }) => notes.filter((note) => note.words && /_price$/.test(note.id)).map(({ size }) => size))
  const fits = ({ pages }) => !pages.some(({ over, notes }) => over || notes.some(({ squeezed, id, rows }) => squeezed || (/_price$/.test(id) && rows?.length > 1)))
  const triesOf = (laid, sizes, larger) => {
    const first = laid(1), own = Math.max(0, ...priced(first))
    // (one long price has less room than the others: all are as large as it, or, where that is less than their own size, they stay at that and it alone is smaller, as before)
    const even = (big) => { const made = laid(big), sizes = priced(made); return sizes.length && !within(sizes) ? laid(big, Math.max(own, Math.min(...sizes))) : made }
    return { first, tries: sizes.map((big) => ({ big, made: even(big), first, larger })).filter(({ made }) => fits(made)) }
  }
  const steps = BIGGER.slice(0, -1), right = ({ made, first, larger }) => looksRight(made, first, oneprice, larger)
  // (letters as large as they asked for come nearer to the name over them; and a smaller list that looks right goes before a larger one that does not)
  const { first, tries } = triesOf(laid, [...(asked && list ? HUGE : []), ...steps], asked && list ? 1.2 : 1.4)
  if (was?.length) {
    const before = Math.min(...was), names = (made) => made.pages.flatMap(({ notes }) => notes.filter((note) => note.words && /_name$/.test(note.id))), off = (made) => Math.abs(sizeOf(made) - before)
    const [same] = [...tries.map(({ made }) => made), ...(fits(first) ? [first] : [])].filter((made) => names(made).length === was.length && off(made) <= before * 0.04).sort((a, b) => off(a) - off(b))
    if (same) return same
  }
  if (!asked || !list || !usual) {
    const near = asked ? tries.filter(({ big }) => big >= 1.35 && big >= tries[0].big * 0.75) : tries
    return (near.find(right) ?? (list ? tries.find(right) : null))?.made ?? (asked ? tries[0]?.made : null) ?? first
  }
  const before = triesOf(usual, steps, 1.2), unasked = before.tries.find((one) => right({ ...one, larger: 1.4 }))?.made ?? before.first, room = before.tries[0]?.made ?? before.first
  const least = Math.max(sizeOf(unasked) * 0.99, sizeOf(room) * 0.92), all = [...tries, ...before.tries, { made: unasked, first: before.first, larger: 1.4 }].map((one) => ({ ...one, size: sizeOf(one.made) })).filter(({ size }) => size >= least || !Number.isFinite(least)).sort((a, b) => b.size - a.size)
  return (all.find(right) ?? all.map((one) => ({ ...one, amiss: amiss(one.made, one.first) })).sort((a, b) => a.amiss - b.amiss || b.size - a.size)[0])?.made ?? first
}

/** built: { made: { page }, sheets: [{ sheet: { notes }, field }] }. big: read from afar. → why, or null */
export function unreadable({ made, sheets }, { family, big = false }) {
  const { page } = made, px = page.unit === 'px', scale = px ? 1 : Math.min(1, Math.sqrt((page.width * page.height) / (816 * 1056)))
  const words = sheets.flatMap(({ sheet }) => sheet.notes.filter((note) => note.words && !note.sample && String(note.text ?? '').trim())), sizes = words.map(({ style }) => Number(style.fontSize)).filter(Number.isFinite)
  // (a slide is on a screen of its own)
  const least = px ? page.width * (page.width > page.height * 1.2 ? SCREEN : PHONE) : HAND * scale * 0.88
  if (sizes.some((size) => size < least)) return `letters of ${Math.min(...sizes)} where ${Math.round(least)} can be read`
  // (what a list says and what an event is told by: the larger half of what stands there)
  if (big && !px && sizes.length) { const mid = [...sizes].sort((a, b) => a - b)[Math.floor(sizes.length / 2)]; if (mid < WALL * scale) return `letters of ${mid} for a page read from afar` }
  const empty = Math.max(0, ...sheets.map(({ field }) => (field ? field.w * field.h : 0)))
  return !AIRY.has(family) && empty > 0.4 ? `${Math.round(empty * 100)} % of it stands empty` : null
}
